<?php

namespace App\Http\Controllers\Api;

use App\Enums\LocationType;
use App\Http\Controllers\Controller;
use App\Models\HealthSnapshot;
use App\Models\Location;
use Illuminate\Http\JsonResponse;

/** Health Scores for the office: each Block, then the Shared Areas, with the latest snapshot and the trend. */
class HealthController extends Controller
{
    private const TREND_SNAPSHOTS = 90;

    public function __invoke(): JsonResponse
    {
        $groups = Location::query()->where('type', LocationType::Block)->where('active', true)->orderBy('code')->get(['id', 'code', 'name'])
            ->map(fn (Location $block) => ['key' => HealthSnapshot::groupKey($block->id), 'block' => ['id' => $block->id, 'code' => $block->code, 'name' => $block->name], 'name' => $block->name])
            ->push(['key' => HealthSnapshot::SHARED_AREAS, 'block' => null, 'name' => 'Shared Areas']);

        return response()->json(['data' => $groups->map(function (array $group) {
            $snapshots = HealthSnapshot::query()->where('group_key', $group['key'])
                ->latest('snapshot_date')->limit(self::TREND_SNAPSHOTS)->get()->reverse()->values();
            $latest = $snapshots->last();

            return [
                ...$group,
                'latest' => $latest ? [
                    'snapshot_date' => $latest->snapshot_date->toDateString(),
                    'score' => $latest->score,
                    'insufficient_data' => $latest->score === null,
                    'formula_version' => $latest->formula_version,
                    'components' => $latest->components,
                ] : null,
                'trend' => $snapshots->map(fn (HealthSnapshot $snapshot) => [
                    'snapshot_date' => $snapshot->snapshot_date->toDateString(),
                    'score' => $snapshot->score,
                ])->all(),
            ];
        })->all()]);
    }
}
