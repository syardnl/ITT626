<?php

namespace App\Services\Dashboard;

use App\Enums\ComplaintStatus;
use App\Enums\LocationType;
use App\Enums\Priority;
use App\Enums\RecurringFlagStatus;
use App\Models\Complaint;
use App\Models\Location;
use App\Models\Property;
use App\Models\RecurringFlag;
use App\Models\Technician;
use App\Services\Locations\LocationGroups;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * The office dashboard's figures (design §9, §11), each an SQL aggregate. "Last 30 days" is the 30
 * calendar days ending today in the Property's timezone. Every figure counts Complaints (or their
 * Repair Cycles, or expense lines), never Assignments, so a reassigned Complaint counts once.
 */
class DashboardFigures
{
    public const DAYS = 30;

    public const LIST_SIZE = 10;

    private string $timezone;

    private CarbonImmutable $from;

    public function __construct()
    {
        $this->timezone = Property::current()->timezone ?? 'Asia/Kuala_Lumpur';
        $this->from = CarbonImmutable::now($this->timezone)->startOfDay()->subDays(self::DAYS - 1);
    }

    public function all(): array
    {
        return [
            'period' => ['days' => self::DAYS, 'from' => $this->from->toDateString(), 'to' => CarbonImmutable::now($this->timezone)->toDateString()],
            'kpis' => $this->kpis(),
            'complaints_per_day' => $this->perDay(),
            'complaints_by_category' => $this->byCategory(),
            'complaints_by_block' => $this->byBlock(),
            'sla_compliance' => ['response' => $this->compliance('response'), 'resolution' => $this->compliance('resolution')],
            'workload' => $this->workload(),
            'cost_by_category' => $this->costByCategory(),
            'actions' => $this->actions(),
        ];
    }

    private function kpis(): array
    {
        $byStatus = Complaint::query()->toBase()->selectRaw('status, COUNT(*) AS total')->groupBy('status')->pluck('total', 'status');
        $count = fn (ComplaintStatus $status) => (int) ($byStatus[$status->value] ?? 0);

        return [
            'open' => (int) collect(ComplaintStatus::cases())->filter->isOpen()->sum(fn (ComplaintStatus $status) => $count($status)),
            'awaiting_review' => $count(ComplaintStatus::Reported),
            'breached_open' => Complaint::query()->slaBreached()->count(),
            'pending_verification' => $count(ComplaintStatus::PendingVerification),
            'resolved_awaiting_resident' => $count(ComplaintStatus::Resolved),
        ];
    }

    /** @return list<array{date: string, count: int}> every day of the period, zero where none were reported */
    private function perDay(): array
    {
        $local = $this->localDateSql('created_at');
        $counts = Complaint::query()->toBase()->where('created_at', '>=', $this->from->utc())
            ->selectRaw("{$local} AS day, COUNT(*) AS total")->groupByRaw($local)->pluck('total', 'day');

        return collect(range(0, self::DAYS - 1))->map(function (int $offset) use ($counts) {
            $day = $this->from->addDays($offset)->toDateString();

            return ['date' => $day, 'count' => (int) ($counts[$day] ?? 0)];
        })->all();
    }

    /** @return list<array{category_id: ?int, name: string, count: int}> most first; null is Unclassified */
    private function byCategory(): array
    {
        return DB::table('complaints')->leftJoin('complaint_categories', 'complaint_categories.id', '=', 'complaints.category_id')
            ->where('complaints.created_at', '>=', $this->from->utc())
            ->selectRaw('complaints.category_id, complaint_categories.name, COUNT(*) AS total')
            ->groupBy('complaints.category_id', 'complaint_categories.name')
            ->orderByDesc('total')->orderByRaw('complaint_categories.name IS NULL')->orderBy('complaint_categories.name')->get()
            ->map(fn ($row) => ['category_id' => $row->category_id === null ? null : (int) $row->category_id, 'name' => $row->name ?? 'Unclassified', 'count' => (int) $row->total])
            ->all();
    }

    /** @return list<array{block_id: ?int, name: string, count: int}> each Block by code, then the Shared Areas */
    private function byBlock(): array
    {
        $perLocation = Complaint::query()->toBase()->where('created_at', '>=', $this->from->utc())
            ->selectRaw('location_id, COUNT(*) AS total')->groupBy('location_id')->pluck('total', 'location_id');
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
     * Response or Resolution compliance over the Repair Cycles started in the period (design §11):
     * the denominator is the cycles whose milestone happened or whose deadline has passed; a cycle
     * still open and not yet due is left out. Met means the milestone came by the deadline.
     *
     * @return array{met: int, eligible: int, excluded_not_due: int, rate: ?float}
     */
    private function compliance(string $type): array
    {
        [$milestone, $due] = $type === 'response' ? ['responded_at', 'response_due_at'] : ['resolved_at', 'resolution_due_at'];
        $row = DB::table('repair_cycles')->where('started_at', '>=', $this->from->utc())->whereNotNull($due)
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

    /** @return list<array{technician_id: int, name: string, availability: string, active_tasks: int, max_tasks: int}> each Technician with an active account, busiest first */
    private function workload(): array
    {
        return Technician::query()->withActiveTasks()->with('user:id,name')
            ->whereHas('user', fn (Builder $user) => $user->where('active', true))->get()
            ->sortBy([fn ($a, $b) => $b->active_tasks / max(1, $b->max_tasks) <=> $a->active_tasks / max(1, $a->max_tasks), fn ($a, $b) => $a->user->name <=> $b->user->name])
            ->map(fn (Technician $technician) => [
                'technician_id' => $technician->id,
                'name' => $technician->user->name,
                'availability' => $technician->availability->value,
                'active_tasks' => (int) $technician->active_tasks,
                'max_tasks' => $technician->max_tasks,
            ])->values()->all();
    }

    /** @return list<array{category_id: ?int, name: string, total: string, currency: string}> by the Complete work date, highest first */
    private function costByCategory(): array
    {
        return DB::table('expenses')
            ->join('maintenance_records', 'maintenance_records.id', '=', 'expenses.maintenance_record_id')
            ->join('complaints', 'complaints.id', '=', 'maintenance_records.complaint_id')
            ->leftJoin('complaint_categories', 'complaint_categories.id', '=', 'complaints.category_id')
            ->where('maintenance_records.submitted_at', '>=', $this->from->utc())
            ->selectRaw('complaints.category_id, complaint_categories.name, expenses.currency, SUM(expenses.amount) AS total')
            ->groupBy('complaints.category_id', 'complaint_categories.name', 'expenses.currency')
            ->orderByDesc('total')->get()
            ->map(fn ($row) => [
                'category_id' => $row->category_id === null ? null : (int) $row->category_id,
                'name' => $row->name ?? 'Unclassified',
                'total' => number_format((float) $row->total, 2, '.', ''),
                'currency' => $row->currency,
            ])->all();
    }

    /** Each list: its `total` and up to ten `items`, the most urgent (then the oldest) first. */
    private function actions(): array
    {
        $list = fn (Builder $query) => [
            'total' => (clone $query)->count(),
            'items' => $query->with('location:id,code,name')->orderBy('created_at')->orderBy('id')->limit(self::LIST_SIZE)
                ->get(['id', 'reference_no', 'title', 'status', 'priority', 'location_id', 'created_at'])
                ->map(fn (Complaint $complaint) => [
                    'id' => $complaint->id,
                    'reference_no' => $complaint->reference_no,
                    'title' => $complaint->title,
                    'status' => $complaint->status->value,
                    'priority' => $complaint->priority->value,
                    'location' => ['code' => $complaint->location->code, 'name' => $complaint->location->name],
                    'created_at' => $complaint->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
                ])->all(),
        ];
        $mostUrgentFirst = fn (Builder $query) => $query->orderByRaw(Priority::severitySql('priority').' DESC');
        $flags = RecurringFlag::query()->current()->where('status', RecurringFlagStatus::Open);

        return [
            'awaiting_review' => $list($mostUrgentFirst(Complaint::query()->where('status', ComplaintStatus::Reported))),
            'breached' => $list($mostUrgentFirst(Complaint::query()->slaBreached())),
            'pending_verification' => $list(Complaint::query()->where('status', ComplaintStatus::PendingVerification)),
            'open_recurring_flags' => [
                'total' => (clone $flags)->count(),
                'items' => $flags->with(['location:id,code,name', 'category:id,name'])->latest('last_reported_at')->latest('id')->limit(self::LIST_SIZE)->get()
                    ->map(fn (RecurringFlag $flag) => [
                        'id' => $flag->id,
                        'location' => ['code' => $flag->location->code, 'name' => $flag->location->name],
                        'category' => $flag->category->name,
                        'complaint_count' => $flag->complaint_count,
                        'active' => $flag->active,
                        'last_reported_at' => $flag->last_reported_at->utc()->format('Y-m-d\TH:i:s\Z'),
                    ])->all(),
            ],
        ];
    }

    /**
     * SQL for a stored UTC timestamp's calendar date in the Property's timezone. It shifts by the
     * zone's current offset: MariaDB's named-zone tables may not be loaded, and the Property's zone
     * (Malaysia) keeps one offset all year. $column must be a trusted column name from code.
     */
    private function localDateSql(string $column): string
    {
        $offset = (int) CarbonImmutable::now($this->timezone)->utcOffset() * 60;

        return "DATE(DATE_ADD({$column}, INTERVAL {$offset} SECOND))";
    }
}
