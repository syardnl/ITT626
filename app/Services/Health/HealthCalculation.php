<?php

namespace App\Services\Health;

use App\Enums\LocationType;
use App\Enums\Priority;
use App\Models\Complaint;
use App\Models\HealthSnapshot;
use App\Models\Location;
use App\Models\RecurringFlag;
use App\Models\RepairCycle;
use App\Models\SlaBreach;
use App\Services\Locations\LocationGroups;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Nightly Health Score snapshots (design §6.5, §11), run after Recurring Problem detection. Scores
 * each active Block and the Shared Areas over the Complaints reported in the last 90 days. A
 * Complaint at a Floor, Unit or Common Area inside a Block counts toward that Block; one at a
 * Property-level Common Area counts toward the Shared Areas; none counts twice.
 */
class HealthCalculation
{
    public const WINDOW_DAYS = 90;

    /** @return int the number of groups scored */
    public function run(): int
    {
        $groupOf = LocationGroups::ofEachLocation();
        $complaints = Complaint::query()
            ->where('created_at', '>=', now()->subDays(self::WINDOW_DAYS))
            ->get(['id', 'location_id', 'priority'])
            ->groupBy(fn (Complaint $complaint) => $groupOf[$complaint->location_id] ?? LocationGroups::NONE);
        $ids = $complaints->flatten()->pluck('id');

        $breached = SlaBreach::query()->whereIn('complaint_id', $ids)->distinct()->pluck('complaint_id')->flip();
        $repairHours = RepairCycle::query()->whereIn('complaint_id', $ids)->whereNotNull('resolved_at')
            ->get(['complaint_id', 'started_at', 'resolved_at'])
            ->groupBy('complaint_id')
            ->map(fn (Collection $cycles) => $cycles->map(fn (RepairCycle $cycle) => $cycle->started_at->diffInSeconds($cycle->resolved_at) / 3600)->all());
        $recurring = RecurringFlag::query()->activeProblem()->pluck('location_id')
            ->countBy(fn (int $locationId) => $groupOf[$locationId] ?? LocationGroups::NONE);

        $today = now()->toDateString();
        $groups = Location::query()->where('type', LocationType::Block)->where('active', true)->pluck('id')
            ->map(fn (int $id) => HealthSnapshot::groupKey($id))->push(HealthSnapshot::SHARED_AREAS);

        DB::transaction(function () use ($groups, $complaints, $breached, $repairHours, $recurring, $today) {
            foreach ($groups as $key) {
                $inGroup = $complaints->get($key, collect());
                $result = HealthFormula::score(
                    complaints: $inGroup->count(),
                    critical: $inGroup->where('priority', Priority::Critical)->count(),
                    activeRecurring: $recurring->get($key, 0),
                    repairHours: $inGroup->flatMap(fn (Complaint $complaint) => $repairHours->get($complaint->id, []))->values()->all(),
                    breached: $inGroup->filter(fn (Complaint $complaint) => $breached->has($complaint->id))->count(),
                );

                HealthSnapshot::query()->updateOrCreate(
                    ['group_key' => $key, 'snapshot_date' => $today],
                    [
                        'block_id' => LocationGroups::blockIdOf($key),
                        'score' => $result['score'],
                        'components' => $result['components'],
                        'formula_version' => HealthFormula::VERSION,
                    ],
                );
            }
        });

        return $groups->count();
    }
}
