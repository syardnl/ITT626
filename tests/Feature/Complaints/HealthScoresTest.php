<?php

use App\Enums\LocationType;
use App\Enums\Role;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

require_once __DIR__.'/helpers.php';

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));
    $this->setup = complaintsSetup();
    $this->manager = account(Role::Manager, ['name' => 'Maya Manager']);
});

/** Rina reports $count Complaints at the Location (the Block A lift unless given); their ids. */
function reportHealth(int $count = 1, ?Location $location = null, string $category = 'lift'): array
{
    test()->actingAs(test()->setup['rina']);

    return collect(range(1, $count))->map(fn () => submitComplaint(complaintBody([
        'location_id' => ($location ?? test()->setup['lift'])->id,
        'category_id' => Category::where('key', $category)->value('id'),
    ]))->assertCreated()->json('data.id'))->all();
}

/** No endpoint sets these directly: the Manager's Priority override and a completed repair are set up in the database. */
function makeCritical(array $ids): void
{
    DB::table('complaints')->whereIn('id', $ids)->update(['priority' => 'critical']);
}

function completeRepair(int $complaintId, float $hours, int $cycle = 1): void
{
    $started = CarbonImmutable::parse(DB::table('repair_cycles')->where('complaint_id', $complaintId)->where('number', $cycle)->value('started_at'), 'UTC');
    DB::table('repair_cycles')->where('complaint_id', $complaintId)->where('number', $cycle)
        ->update(['resolved_at' => $started->addSeconds((int) ($hours * 3600))]);
}

function calculateHealth(): string
{
    Artisan::call('health:calculate');

    return Artisan::output();
}

function health(?User $as = null): array
{
    test()->actingAs($as ?? test()->manager);

    return test()->getJson('/api/v1/health')->assertOk()->json('data');
}

/** The latest snapshot of one group, by name ("A" for Block A, or "Shared Areas"). */
function healthOf(string $name): ?array
{
    return collect(health())->firstWhere('name', $name)['latest'];
}

it('scores each active Block and the Shared Areas, with insufficient data when there are no Complaints', function () {
    place(LocationType::Block, null, 'C', active: false);

    expect(calculateHealth())->toContain('Scored 2 groups');
    $groups = health();

    expect(array_column($groups, 'name'))->toBe(['A', 'Shared Areas'])
        ->and($groups[0]['block'])->toBe(['id' => $this->setup['block']->id, 'code' => 'A', 'name' => 'A'])
        ->and($groups[1]['block'])->toBeNull()
        ->and($groups[0]['latest'])->toMatchArray([
            'snapshot_date' => '2026-12-01', 'score' => null, 'insufficient_data' => true, 'formula_version' => 1,
        ])
        ->and($groups[0]['latest']['components'])->toBe([
            'complaints' => 0, 'critical_complaints' => 0, 'active_recurring_problems' => 0, 'completed_repairs' => 0,
            'average_resolution_hours' => null, 'breached_complaints' => 0,
            'penalties' => ['volume' => 0, 'critical' => 0, 'recurring' => 0, 'resolution' => 0, 'breach' => 0],
        ]);
});

it('takes one point per Complaint for volume, capped at 20', function () {
    reportHealth(4);
    calculateHealth();
    expect(healthOf('A'))->toMatchArray(['score' => 96, 'insufficient_data' => false])
        ->and(healthOf('A')['components']['penalties']['volume'])->toEqual(4);

    reportHealth(21);
    calculateHealth();
    expect(healthOf('A')['components']['complaints'])->toBe(25)
        ->and(healthOf('A')['components']['penalties']['volume'])->toEqual(20)
        ->and(healthOf('A')['score'])->toEqual(80);
});

it('takes five points per Critical Complaint, capped at 20', function () {
    makeCritical(reportHealth(2));
    calculateHealth();
    // 100 - 2 (volume) - 10 (critical)
    expect(healthOf('A')['components'])->toMatchArray(['critical_complaints' => 2])
        ->and(healthOf('A')['components']['penalties']['critical'])->toEqual(10)
        ->and(healthOf('A')['score'])->toEqual(88);

    makeCritical(reportHealth(3));
    calculateHealth();
    // 100 - 5 (volume) - 20 (critical: 25, capped)
    expect(healthOf('A')['components']['penalties']['critical'])->toEqual(20)
        ->and(healthOf('A')['score'])->toEqual(75);
});

it('takes five points per active Recurring Problem, capped at 20, leaving out dismissed and inactive flags', function () {
    $block = $this->setup['block'];
    $areas = collect(range(1, 6))->map(fn (int $n) => place(LocationType::CommonArea, $block, "A-AREA-{$n}"));
    reportHealth(3, $areas[0]);
    Artisan::call('complaints:detect-recurring');
    calculateHealth();
    // 100 - 3 (volume) - 5 (recurring)
    expect(healthOf('A')['components']['active_recurring_problems'])->toBe(1)
        ->and(healthOf('A')['components']['penalties']['recurring'])->toEqual(5)
        ->and(healthOf('A')['score'])->toEqual(92);

    // Acknowledged still counts; dismissed does not.
    $this->actingAs($this->manager);
    $flag = $this->getJson('/api/v1/recurring-flags')->json('data.0.id');
    $this->postJson("/api/v1/recurring-flags/{$flag}/dismiss", ['reason' => 'Vandalism, not a fault.'])->assertOk();
    calculateHealth();
    expect(healthOf('A')['components']['active_recurring_problems'])->toBe(0);

    $areas->slice(1)->each(fn (Location $area) => reportHealth(3, $area));
    Artisan::call('complaints:detect-recurring');
    calculateHealth();
    // Five active groups (the dismissed one aside): 25, capped at 20.
    expect(healthOf('A')['components']['active_recurring_problems'])->toBe(5)
        ->and(healthOf('A')['components']['penalties']['recurring'])->toEqual(20);

    // A flag whose group falls below three in 90 days is inactive and no longer counts.
    $this->travel(91)->days();
    Artisan::call('complaints:detect-recurring');
    calculateHealth();
    expect(healthOf('A')['components']['active_recurring_problems'])->toBe(0);
});

it('takes 20 points × average repair hours / 72 from completed repairs only, capped at 20', function () {
    [$first, $second, $open] = reportHealth(3);
    completeRepair($first, 12);
    completeRepair($second, 24);
    calculateHealth();
    // Average 18 hours of the two completed repairs: 20 × 18 / 72 = 5. 100 - 3 - 5.
    expect(healthOf('A')['components'])->toMatchArray(['completed_repairs' => 2, 'average_resolution_hours' => 18])
        ->and(healthOf('A')['components']['penalties']['resolution'])->toEqual(5)
        ->and(healthOf('A')['score'])->toEqual(92);

    completeRepair($open, 300);
    calculateHealth();
    // Average 112 hours: 31.1, capped at 20.
    expect(healthOf('A')['components']['penalties']['resolution'])->toEqual(20);
});

it('counts each repair of a returned Complaint toward the resolution average', function () {
    [$id] = reportHealth();
    completeRepair($id, 10);
    DB::table('repair_cycles')->insert(['complaint_id' => $id, 'number' => 2, 'started_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    completeRepair($id, 26, cycle: 2);
    calculateHealth();

    // (10 + 26) / 2 = 18 hours: 5 points.
    expect(healthOf('A')['components'])->toMatchArray(['completed_repairs' => 2, 'average_resolution_hours' => 18])
        ->and(healthOf('A')['components']['penalties']['resolution'])->toEqual(5);
});

it('takes 20 points × breached Complaints / Complaints, counting a Complaint once, capped at 20', function () {
    // Low priority: the Response target is 3 days. Four days later both are breached.
    $late = reportHealth(2);
    $this->travel(4)->days();
    reportHealth(2);
    Artisan::call('complaints:check-sla');
    calculateHealth();
    // 2 of 4 breached: 20 × 2 / 4 = 10. 100 - 4 - 10.
    expect(DB::table('sla_breaches')->whereIn('complaint_id', $late)->count())->toBe(2)
        ->and(healthOf('A')['components']['breached_complaints'])->toBe(2)
        ->and(healthOf('A')['components']['penalties']['breach'])->toEqual(10)
        ->and(healthOf('A')['score'])->toEqual(86);

    // Three more days: the late pair also miss Resolution (two breaches each, still counted once), and the rest miss Response.
    $this->travel(5)->days();
    Artisan::call('complaints:check-sla');
    calculateHealth();
    expect(DB::table('sla_breaches')->whereIn('complaint_id', $late)->count())->toBe(4)
        ->and(healthOf('A')['components']['breached_complaints'])->toBe(4)
        ->and(healthOf('A')['components']['penalties']['breach'])->toEqual(20);
});

it('counts Complaints inside a Block toward it and Property-level Common Areas toward the Shared Areas, none twice', function () {
    $corridor = place(LocationType::CommonArea, $this->setup['floor'], 'A-01-CORRIDOR');
    $blockB = place(LocationType::Block, null, 'B');
    $liftB = place(LocationType::CommonArea, $blockB, 'B-LIFT-1');

    reportHealth(1, $this->setup['lift']);   // Common Area on the Block
    reportHealth(1, $corridor);              // Common Area on a Floor
    test()->actingAs($this->setup['rina']);
    submitComplaint(complaintBody(['my_unit' => true]))->assertCreated();   // her Unit
    reportHealth(2, $this->setup['pool']);   // Shared Area
    reportHealth(1, $liftB);
    calculateHealth();

    expect(array_column(health(), 'name'))->toBe(['A', 'B', 'Shared Areas'])
        ->and(healthOf('A')['components']['complaints'])->toBe(3)
        ->and(healthOf('B')['components']['complaints'])->toBe(1)
        ->and(healthOf('Shared Areas')['components']['complaints'])->toBe(2)
        ->and(healthOf('Shared Areas')['score'])->toEqual(98);
});

it('looks back 90 days only', function () {
    reportHealth(2);
    $this->travel(91)->days();
    reportHealth(1);
    calculateHealth();

    expect(healthOf('A')['components']['complaints'])->toBe(1);
});

it('overwrites the same day on a re-run and keeps one snapshot per day for the trend', function () {
    reportHealth(1);
    calculateHealth();
    reportHealth(1);
    calculateHealth();
    expect(DB::table('health_snapshots')->where('block_id', $this->setup['block']->id)->count())->toBe(1)
        ->and(healthOf('A')['score'])->toEqual(98);

    $this->travel(1)->days();
    calculateHealth();
    $a = collect(health())->firstWhere('name', 'A');

    expect($a['trend'])->toBe([
        ['snapshot_date' => '2026-12-01', 'score' => 98],
        ['snapshot_date' => '2026-12-02', 'score' => 98],
    ])->and($a['latest']['snapshot_date'])->toBe('2026-12-02');
});

it('returns the last 90 snapshots of each group, oldest first', function () {
    foreach (range(1, 95) as $day) {
        calculateHealth();
        $this->travel(1)->days();
    }

    $trend = collect(health())->firstWhere('name', 'A')['trend'];
    expect($trend)->toHaveCount(90)
        ->and($trend[0]['snapshot_date'])->toBe('2026-12-06')
        ->and(end($trend)['snapshot_date'])->toBe('2027-03-05');
});

it('runs nightly right after recurring detection', function () {
    reportHealth(3);
    $event = collect(app(Schedule::class)->events())
        ->first(fn (Event $event) => str_contains($event->command ?? '', 'complaints:detect-recurring'));

    expect($event->expression)->toBe('0 1 * * *');

    // Detection itself runs in its own process when scheduled; here it is run first, then the chained step.
    Artisan::call('complaints:detect-recurring');
    $event->callAfterCallbacks(app());

    expect(healthOf('A')['components']['active_recurring_problems'])->toBe(1);
});

it('lets the Administrator read the Health Scores', function () {
    calculateHealth();

    expect(health(account(Role::Administrator)))->toHaveCount(2);
});
