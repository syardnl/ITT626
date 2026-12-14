<?php

namespace App\Services\Reports;

use App\Enums\ComplaintStatus;
use App\Enums\LocationType;
use App\Models\Category;
use App\Models\HealthSnapshot;
use App\Models\Location;
use App\Models\MaintenanceRecord;
use App\Models\Technician;
use App\Services\Locations\LocationGroups;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The operations report (design §11) for one scope. The cohort is the Complaints reported in the
 * range that match the filters; every section is computed from that cohort, so the preview, both
 * export formats and the AI summary always show the same numbers. Figures count Complaints (or
 * their Repair Cycles, or expense lines), never Assignments, so a reassigned Complaint counts once.
 */
class ReportBuilder
{
    private ReportFilters $filters;

    /** @var ?list<int> the filter Location and everything beneath it; null when not filtered */
    private ?array $locationIds = null;

    public function build(ReportFilters $filters): array
    {
        $this->filters = $filters;
        $this->locationIds = $filters->locationId === null ? null : $this->selfAndDescendants($filters->locationId);

        return [
            'filters' => $this->describeFilters(),
            'generated_at' => now()->utc()->format('Y-m-d\TH:i:s\Z'),
            'summary' => $this->summary(),
            'by_category' => $this->byCategory(),
            'by_block' => $this->byBlock(),
            'durations' => ['response' => $this->duration('reviewed_at'), 'resolution' => $this->duration('resolved_at')],
            'sla_compliance' => ['response' => $this->compliance('response'), 'resolution' => $this->compliance('resolution')],
            'workload' => $this->workload(),
            'costs' => $this->costs(),
            'recurring_flags' => $this->recurringFlags(),
            'health' => $this->health(),
        ];
    }

    /** The cohort's Complaint rows, as a query on `complaints`. */
    private function cohort(): Builder
    {
        return DB::table('complaints')
            ->where('complaints.created_at', '>=', $this->filters->startUtc())
            ->where('complaints.created_at', '<', $this->filters->endUtc())
            ->when($this->locationIds !== null, fn (Builder $query) => $query->whereIn('complaints.location_id', $this->locationIds))
            ->when($this->filters->categoryId !== null, fn (Builder $query) => $query->where('complaints.category_id', $this->filters->categoryId))
            ->when($this->filters->technicianId !== null, fn (Builder $query) => $query->whereExists(fn (Builder $assigned) => $assigned
                ->from('complaint_assignments')->whereColumn('complaint_assignments.complaint_id', 'complaints.id')
                ->where('complaint_assignments.technician_id', $this->filters->technicianId)));
    }

    private function cohortIds(): Builder
    {
        return $this->cohort()->select('complaints.id');
    }

    private function describeFilters(): array
    {
        $location = $this->filters->locationId ? Location::find($this->filters->locationId, ['id', 'code', 'name']) : null;
        $technician = $this->filters->technicianId ? Technician::with('user:id,name')->find($this->filters->technicianId) : null;

        return [
            ...$this->filters->toArray(),
            'timezone' => ReportFilters::timezone(),
            'location' => $location ? ['id' => $location->id, 'code' => $location->code, 'name' => $location->name] : null,
            'category' => $this->filters->categoryId ? Category::whereKey($this->filters->categoryId)->value('name') : null,
            'technician' => $technician?->user->name,
        ];
    }

    private function summary(): array
    {
        $byStatus = $this->cohort()->selectRaw('status, COUNT(*) AS total')->groupBy('status')->pluck('total', 'status');
        $statuses = collect(ComplaintStatus::cases())->map(fn (ComplaintStatus $status) => [
            'status' => $status->value,
            'label' => $status->label(),
            'count' => (int) ($byStatus[$status->value] ?? 0),
        ]);

        return [
            'total' => (int) $statuses->sum('count'),
            'open' => (int) $statuses->filter(fn ($row) => ComplaintStatus::from($row['status'])->isOpen())->sum('count'),
            'closed' => (int) $statuses->firstWhere('status', ComplaintStatus::Closed->value)['count'],
            'by_status' => $statuses->values()->all(),
        ];
    }

    /** @return list<array{category_id: ?int, name: string, count: int}> most first; null is Unclassified */
    private function byCategory(): array
    {
        return $this->cohort()->leftJoin('complaint_categories', 'complaint_categories.id', '=', 'complaints.category_id')
            ->selectRaw('complaints.category_id, complaint_categories.name, COUNT(*) AS total')
            ->groupBy('complaints.category_id', 'complaint_categories.name')
            ->orderByDesc('total')->orderByRaw('complaint_categories.name IS NULL')->orderBy('complaint_categories.name')->get()
            ->map(fn ($row) => ['category_id' => $row->category_id === null ? null : (int) $row->category_id, 'name' => $row->name ?? 'Unclassified', 'count' => (int) $row->total])
            ->all();
    }

    /** @return list<array{block_id: ?int, name: string, count: int}> each Block by code, then the Shared Areas */
    private function byBlock(): array
    {
        $perLocation = $this->cohort()->selectRaw('location_id, COUNT(*) AS total')->groupBy('location_id')->pluck('total', 'location_id');
        $groupOf = LocationGroups::ofEachLocation();
        $perGroup = $perLocation->groupBy(fn ($total, $locationId) => $groupOf[$locationId] ?? LocationGroups::NONE, preserveKeys: true)
            ->map(fn ($totals) => (int) $totals->sum());

        return Location::query()->where('type', LocationType::Block)->orderBy('code')->get(['id', 'code', 'name', 'active'])
            ->filter(fn (Location $block) => $block->active || $perGroup->has(LocationGroups::keyFor($block->id)))
            ->map(fn (Location $block) => ['block_id' => $block->id, 'name' => $block->name, 'count' => $perGroup->get(LocationGroups::keyFor($block->id), 0)])
            ->push(['block_id' => null, 'name' => 'Shared Areas', 'count' => $perGroup->get(LocationGroups::SHARED_AREAS, 0)])
            ->values()->all();
    }

    /**
     * Hours from reporting to a milestone (review began, or Resolved), over the cohort's Complaints
     * that reached it.
     *
     * @return array{count: int, average_hours: ?float, median_hours: ?float}
     */
    private function duration(string $milestone): array
    {
        $seconds = $this->cohort()->whereNotNull("complaints.{$milestone}")
            ->selectRaw("TIMESTAMPDIFF(SECOND, complaints.created_at, complaints.{$milestone}) AS seconds")
            ->pluck('seconds')->map(fn ($value) => max(0, (int) $value))->sort()->values();

        if ($seconds->isEmpty()) {
            return ['count' => 0, 'average_hours' => null, 'median_hours' => null];
        }
        $middle = intdiv($seconds->count(), 2);
        $median = $seconds->count() % 2 === 1 ? $seconds[$middle] : ($seconds[$middle - 1] + $seconds[$middle]) / 2;

        return [
            'count' => $seconds->count(),
            'average_hours' => round($seconds->avg() / 3600, 2),
            'median_hours' => round($median / 3600, 2),
        ];
    }

    /**
     * Response or Resolution compliance over the cohort's Repair Cycles (design §11): the
     * denominator is the cycles whose milestone happened or whose deadline has passed; a cycle still
     * open and not yet due is left out. Met means the milestone came by the deadline.
     *
     * @return array{met: int, eligible: int, excluded_not_due: int, rate: ?float}
     */
    private function compliance(string $type): array
    {
        [$milestone, $due] = $type === 'response' ? ['responded_at', 'response_due_at'] : ['resolved_at', 'resolution_due_at'];
        $row = DB::table('repair_cycles')->whereIn('complaint_id', $this->cohortIds())->whereNotNull($due)
            ->selectRaw(
                "SUM(CASE WHEN {$milestone} IS NOT NULL OR {$due} < ? THEN 1 ELSE 0 END) AS eligible,
                 SUM(CASE WHEN {$milestone} IS NOT NULL AND {$milestone} <= {$due} THEN 1 ELSE 0 END) AS met,
                 SUM(CASE WHEN {$milestone} IS NULL AND {$due} >= ? THEN 1 ELSE 0 END) AS not_due",
                [now(), now()],
            )->first();
        $eligible = (int) $row->eligible;

        return [
            'met' => (int) $row->met,
            'eligible' => $eligible,
            'excluded_not_due' => (int) $row->not_due,
            'rate' => $eligible === 0 ? null : round(100 * $row->met / $eligible, 1),
        ];
    }

    /**
     * Each Technician who worked on the cohort: Complaints assigned (each once, however often it was
     * reassigned to them), Complaints whose work they completed and the office approved, and their
     * repairs a Manager returned. `complaints_assigned` is the number of distinct cohort Complaints
     * ever assigned, so a Complaint passed between Technicians counts once in the total.
     *
     * @return array{complaints_assigned: int, technicians: list<array{technician_id: int, name: string, assigned: int, completed: int, returned: int}>}
     */
    private function workload(): array
    {
        $assignments = DB::table('complaint_assignments')->whereIn('complaint_id', $this->cohortIds())
            ->when($this->filters->technicianId !== null, fn (Builder $query) => $query->where('technician_id', $this->filters->technicianId));
        $assigned = (clone $assignments)->selectRaw('technician_id, COUNT(DISTINCT complaint_id) AS total')->groupBy('technician_id')->pluck('total', 'technician_id');

        $records = DB::table('maintenance_records')->whereIn('complaint_id', $this->cohortIds())
            ->when($this->filters->technicianId !== null, fn (Builder $query) => $query->where('technician_id', $this->filters->technicianId));
        $completed = (clone $records)->where('verification_outcome', MaintenanceRecord::APPROVED)
            ->selectRaw('technician_id, COUNT(DISTINCT complaint_id) AS total')->groupBy('technician_id')->pluck('total', 'technician_id');
        $returned = (clone $records)->where('verification_outcome', MaintenanceRecord::RETURNED)
            ->selectRaw('technician_id, COUNT(*) AS total')->groupBy('technician_id')->pluck('total', 'technician_id');

        $technicians = Technician::with('user:id,name')->whereIn('id', $assigned->keys()->merge($completed->keys())->unique())->get()
            ->map(fn (Technician $technician) => [
                'technician_id' => $technician->id,
                'name' => $technician->user->name,
                'assigned' => (int) ($assigned[$technician->id] ?? 0),
                'completed' => (int) ($completed[$technician->id] ?? 0),
                'returned' => (int) ($returned[$technician->id] ?? 0),
            ])
            ->sortBy([fn ($a, $b) => $b['assigned'] <=> $a['assigned'], fn ($a, $b) => $a['name'] <=> $b['name']])
            ->values()->all();

        return [
            'complaints_assigned' => (int) $assignments->distinct()->count('complaint_id'),
            'technicians' => $technicians,
        ];
    }

    /**
     * Maintenance cost on the cohort's approved Maintenance Records (work the office accepted).
     *
     * @return array{currency: string, total: string, by_category: list<array{category_id: ?int, name: string, total: string}>}
     */
    private function costs(): array
    {
        $rows = DB::table('expenses')
            ->join('maintenance_records', 'maintenance_records.id', '=', 'expenses.maintenance_record_id')
            ->join('complaints', 'complaints.id', '=', 'maintenance_records.complaint_id')
            ->leftJoin('complaint_categories', 'complaint_categories.id', '=', 'complaints.category_id')
            ->whereIn('complaints.id', $this->cohortIds())
            ->where('maintenance_records.verification_outcome', MaintenanceRecord::APPROVED)
            ->when($this->filters->technicianId !== null, fn (Builder $query) => $query->where('maintenance_records.technician_id', $this->filters->technicianId))
            ->selectRaw('complaints.category_id, complaint_categories.name, SUM(expenses.amount) AS total')
            ->groupBy('complaints.category_id', 'complaint_categories.name')
            ->orderByDesc('total')->get();

        return [
            'currency' => 'MYR',
            'total' => $this->money($rows->sum(fn ($row) => (float) $row->total)),
            'by_category' => $rows->map(fn ($row) => [
                'category_id' => $row->category_id === null ? null : (int) $row->category_id,
                'name' => $row->name ?? 'Unclassified',
                'total' => $this->money((float) $row->total),
            ])->all(),
        ];
    }

    /**
     * Recurring Problem flags raised in the range at the filtered Location and Category. Flags are
     * not tied to a Technician, so that filter does not apply here.
     *
     * @return array{total: int, by_status: array<string, int>, items: list<array>}
     */
    private function recurringFlags(): array
    {
        $flags = DB::table('recurring_flags')
            ->join('locations', 'locations.id', '=', 'recurring_flags.location_id')
            ->join('complaint_categories', 'complaint_categories.id', '=', 'recurring_flags.category_id')
            ->where('recurring_flags.created_at', '>=', $this->filters->startUtc())
            ->where('recurring_flags.created_at', '<', $this->filters->endUtc())
            ->when($this->locationIds !== null, fn (Builder $query) => $query->whereIn('recurring_flags.location_id', $this->locationIds))
            ->when($this->filters->categoryId !== null, fn (Builder $query) => $query->where('recurring_flags.category_id', $this->filters->categoryId))
            ->orderBy('recurring_flags.created_at')->orderBy('recurring_flags.id')
            ->get(['recurring_flags.id', 'recurring_flags.status', 'recurring_flags.complaint_count', 'recurring_flags.created_at',
                'locations.code AS location_code', 'locations.name AS location_name', 'complaint_categories.name AS category']);

        return [
            'total' => $flags->count(),
            'by_status' => $flags->countBy('status')->all(),
            'items' => $flags->map(fn ($flag) => [
                'id' => (int) $flag->id,
                'location' => ['code' => $flag->location_code, 'name' => $flag->location_name],
                'category' => $flag->category,
                'status' => $flag->status,
                'complaint_count' => (int) $flag->complaint_count,
                'raised_at' => CarbonImmutable::parse($flag->created_at, 'UTC')->format('Y-m-d\TH:i:s\Z'),
            ])->all(),
        ];
    }

    /**
     * Each group's Health Score at the end of the range and its change since the start: the latest
     * snapshot on or before each date (or, for the start, the first one inside the range). With a
     * Location filter, only the group that Location belongs to.
     *
     * @return list<array{block_id: ?int, name: string, score_at_end: ?float, score_at_start: ?float, change: ?float, snapshot_date: ?string}>
     */
    private function health(): array
    {
        $groups = Location::query()->where('type', LocationType::Block)->orderBy('code')->get(['id', 'name', 'active'])
            ->map(fn (Location $block) => ['key' => LocationGroups::keyFor($block->id), 'block_id' => $block->id, 'name' => $block->name])
            ->push(['key' => LocationGroups::SHARED_AREAS, 'block_id' => null, 'name' => 'Shared Areas']);

        if ($this->filters->locationId !== null) {
            $key = LocationGroups::ofEachLocation()[$this->filters->locationId] ?? LocationGroups::NONE;
            $groups = $groups->where('key', $key);
        }

        $snapshots = HealthSnapshot::query()->whereIn('group_key', $groups->pluck('key'))
            ->where('snapshot_date', '<=', $this->filters->to)->orderBy('snapshot_date')->get(['group_key', 'snapshot_date', 'score'])
            ->groupBy('group_key');

        return $groups->map(function (array $group) use ($snapshots) {
            /** @var Collection $series */
            $series = $snapshots->get($group['key'], collect());
            $end = $series->last();
            $start = $series->filter(fn (HealthSnapshot $snapshot) => $snapshot->snapshot_date->toDateString() <= $this->filters->from)->last()
                ?? $series->first(fn (HealthSnapshot $snapshot) => $snapshot->snapshot_date->toDateString() >= $this->filters->from);

            return [
                'block_id' => $group['block_id'],
                'name' => $group['name'],
                'score_at_end' => $end?->score,
                'score_at_start' => $start?->score,
                'change' => $end?->score !== null && $start?->score !== null ? round($end->score - $start->score, 2) : null,
                'snapshot_date' => $end?->snapshot_date->toDateString(),
            ];
        })->values()->all();
    }

    /** @return list<int> */
    private function selfAndDescendants(int $locationId): array
    {
        $children = Location::query()->get(['id', 'parent_id'])->groupBy('parent_id');
        $ids = [];
        $queue = [$locationId];
        while ($queue) {
            $id = array_shift($queue);
            $ids[] = $id;
            foreach ($children->get($id, []) as $child) {
                $queue[] = $child->id;
            }
        }

        return $ids;
    }

    private function money(float $amount): string
    {
        return number_format($amount, 2, '.', '');
    }
}
