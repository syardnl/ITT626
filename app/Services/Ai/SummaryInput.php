<?php

namespace App\Services\Ai;

use App\Enums\LocationType;
use App\Models\Location;

/**
 * What an AI provider may see of an operations report (design §10, story 25): its scope and
 * aggregated numbers only. Technicians become "Technician 1, 2…", a Unit filter becomes "one
 * residential unit", and Recurring Problems are counted by Category without their locations.
 * Never a Complaint's words, a person's name or a Unit number.
 */
final readonly class SummaryInput
{
    /** @param array<string, mixed> $data */
    public function __construct(public array $data) {}

    /** @param array<string, mixed> $report a ReportBuilder::build() result */
    public static function fromReport(array $report): self
    {
        $filters = $report['filters'];
        $location = $filters['location_id'] ? Location::find($filters['location_id']) : null;
        $rows = fn (array $items, string $value) => array_map(fn (array $row) => ['name' => $row['name'], $value => $row[$value]], $items);

        return new self([
            'scope' => [
                'from' => $filters['from'],
                'to' => $filters['to'],
                'timezone' => $filters['timezone'],
                'location' => $location ? ($location->type === LocationType::Unit ? 'one residential unit' : $location->name) : 'whole estate',
                'category' => $filters['category'] ?? 'all Categories',
                'technician' => $filters['technician_id'] ? 'one Technician only' : 'all Technicians',
            ],
            'complaints' => [
                'reported' => $report['summary']['total'],
                'open' => $report['summary']['open'],
                'closed' => $report['summary']['closed'],
                'by_status' => collect($report['summary']['by_status'])->mapWithKeys(fn (array $row) => [$row['label'] => $row['count']])->all(),
            ],
            'by_category' => $rows($report['by_category'], 'count'),
            'by_block' => $rows($report['by_block'], 'count'),
            'hours_to_response' => $report['durations']['response'],
            'hours_to_resolution' => $report['durations']['resolution'],
            'sla_compliance_percent' => [
                'response' => $report['sla_compliance']['response'],
                'resolution' => $report['sla_compliance']['resolution'],
            ],
            'workload' => [
                'complaints_assigned' => $report['workload']['complaints_assigned'],
                'technicians' => array_map(fn (array $row, int $index) => [
                    'technician' => 'Technician '.($index + 1),
                    'assigned' => $row['assigned'], 'completed' => $row['completed'], 'returned' => $row['returned'],
                ], $report['workload']['technicians'], array_keys($report['workload']['technicians'])),
            ],
            'maintenance_cost' => [
                'currency' => $report['costs']['currency'],
                'total' => $report['costs']['total'],
                'by_category' => $rows($report['costs']['by_category'], 'total'),
            ],
            'recurring_problems' => [
                'raised' => $report['recurring_flags']['total'],
                'by_status' => $report['recurring_flags']['by_status'],
                'by_category' => collect($report['recurring_flags']['items'])->countBy('category')->all(),
            ],
            'health_scores' => array_map(fn (array $row) => [
                'name' => $row['name'], 'score_at_end' => $row['score_at_end'], 'change' => $row['change'],
            ], $report['health']),
        ]);
    }
}
