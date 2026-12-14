<?php

namespace App\Services\Reports;

use App\Models\Property;
use Carbon\CarbonImmutable;

/**
 * The scope of an operations report (design §11): Complaints reported between two calendar dates
 * in the Property's timezone, both inclusive, optionally narrowed to a Location (and everything
 * beneath it), a Category and a Technician. Stored as an array on exports and AI summaries so a
 * report can be rebuilt with exactly the same scope.
 */
final readonly class ReportFilters
{
    public const MAX_MONTHS = 12;

    public function __construct(
        public string $from,
        public string $to,
        public ?int $locationId = null,
        public ?int $categoryId = null,
        public ?int $technicianId = null,
    ) {}

    public static function timezone(): string
    {
        return Property::current()->timezone ?? 'Asia/Kuala_Lumpur';
    }

    /** @return array{0: string, 1: string} the last full calendar month, as Y-m-d dates */
    public static function defaultRange(): array
    {
        $lastMonth = CarbonImmutable::now(self::timezone())->startOfMonth()->subMonth();

        return [$lastMonth->toDateString(), $lastMonth->endOfMonth()->toDateString()];
    }

    public static function fromArray(array $filters): self
    {
        return new self(
            $filters['from'],
            $filters['to'],
            isset($filters['location_id']) ? (int) $filters['location_id'] : null,
            isset($filters['category_id']) ? (int) $filters['category_id'] : null,
            isset($filters['technician_id']) ? (int) $filters['technician_id'] : null,
        );
    }

    /** @return array{from: string, to: string, location_id: ?int, category_id: ?int, technician_id: ?int} */
    public function toArray(): array
    {
        return [
            'from' => $this->from,
            'to' => $this->to,
            'location_id' => $this->locationId,
            'category_id' => $this->categoryId,
            'technician_id' => $this->technicianId,
        ];
    }

    /** Start of the first day, in UTC as stored. */
    public function startUtc(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->from, self::timezone())->startOfDay()->utc();
    }

    /** Start of the day after the last day, in UTC: the range is [startUtc, endUtc). */
    public function endUtc(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->to, self::timezone())->addDay()->startOfDay()->utc();
    }
}
