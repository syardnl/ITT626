<?php

use App\Enums\LocationType;
use App\Enums\Role;
use App\Models\Category;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Artisan;

require_once __DIR__.'/../Complaints/helpers.php';

/**
 * A known dataset, all Lift at A-LIFT-1 and Low priority (Response 3 days, Resolution 7 days)
 * unless said otherwise. "Now" is 1 Dec 2026 16:00 in Malaysia (08:00 UTC), so the default report
 * covers November.
 *
 *  X  22 Oct  Pending Verification (Tariq), RM 185.50: before November
 *  C  26 Nov  Reported, never reviewed: Response deadline (29 Nov) passed
 *  A  29 Nov  reviewed 2 h later, assigned to Una, reassigned to Tariq: Assigned
 *  B  29 Nov  reviewed 6 h later, Tariq; first repair (RM 40) returned by the Manager, second
 *             (RM 25) approved 24 h after reporting: Resolved
 *  R  1 Dec 04:00 Malaysia (30 Nov 20:00 UTC)  POOL, unclassified (Shared Areas)
 *  Q  1 Dec  Plumbing, Reported
 */
beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-22 08:00:00', 'UTC'));
    $setup = pendingVerificationSetup();
    $this->x = $setup['complaint'];

    $this->travelTo(CarbonImmutable::parse('2026-11-26 08:00:00', 'UTC'));
    $this->c = reportedFor($setup, $setup['lift'], 'lift');

    $this->travelTo(CarbonImmutable::parse('2026-11-29 08:00:00', 'UTC'));
    $this->a = reportedFor($setup, $setup['lift'], 'lift');
    $this->b = reportedFor($setup, $setup['lift'], 'lift');

    $this->travelTo(CarbonImmutable::parse('2026-11-29 10:00:00', 'UTC'));
    reviewAsLiftLow($setup, $this->a);
    assign($this->a, ['technician_id' => $setup['una']['id']])->assertOk();
    assign($this->a, ['technician_id' => $setup['tariq']['id'], 'reason' => 'Una is needed in Block B.'])->assertOk();

    $this->travelTo(CarbonImmutable::parse('2026-11-29 14:00:00', 'UTC'));
    reviewAsLiftLow($setup, $this->b);
    assign($this->b, ['technician_id' => $setup['tariq']['id']])->assertOk();
    test()->actingAs($setup['tariq']['user']);
    startWork($this->b)->assertOk();
    completeWork($this->b, completionBody(['expenses' => [['description' => 'Lift button', 'quantity' => 1, 'amount' => '40.00']]]))->assertOk();
    test()->actingAs($setup['manager']);
    verifyWork($this->b, ['decision' => 'return', 'reason' => 'Button still loose.'])->assertOk();
    test()->actingAs($setup['tariq']['user']);
    startWork($this->b)->assertOk();
    completeWork($this->b, completionBody(['expenses' => [['description' => 'Button bracket', 'quantity' => 1, 'amount' => '25.00']]]))->assertOk();

    $this->travelTo(CarbonImmutable::parse('2026-11-30 08:00:00', 'UTC'));
    test()->actingAs($setup['manager']);
    verifyWork($this->b, ['decision' => 'approve'])->assertOk();

    $this->travelTo(CarbonImmutable::parse('2026-11-30 20:00:00', 'UTC'));
    $this->r = reportedFor($setup, $setup['pool'], null);

    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));
    $this->q = reportedFor($setup, $setup['lift'], 'plumbing');

    $this->setup = $setup;
});

/** Rina reports at the Location, in the Category (null = unclassified); its id. */
function reportedFor(array $setup, $location, ?string $category): int
{
    test()->actingAs($setup['rina']);

    return submitComplaint(complaintBody([
        'location_id' => $location->id,
        'category_id' => $category ? Category::where('key', $category)->value('id') : null,
    ]))->assertCreated()->json('data.id');
}

/** The Manager begins review and classifies the Complaint as Lift, Low; the Manager stays signed in. */
function reviewAsLiftLow(array $setup, int $id): void
{
    test()->actingAs($setup['manager']);
    test()->postJson("/api/v1/complaints/{$id}/review", ['version' => loadedVersion($id)])->assertOk();
    test()->patchJson("/api/v1/complaints/{$id}/classification", [
        'category_id' => Category::where('key', 'lift')->value('id'), 'priority' => 'low', 'version' => loadedVersion($id),
    ])->assertOk();
}

function reportPreview(array $query = []): array
{
    test()->actingAs(test()->setup['manager']);

    return test()->getJson('/api/v1/reports?'.http_build_query($query))->assertOk()->json('data');
}

it('defaults to last calendar month and echoes the filters', function () {
    $data = reportPreview();

    expect($data['filters'])->toBe([
        'from' => '2026-11-01', 'to' => '2026-11-30', 'location_id' => null, 'category_id' => null, 'technician_id' => null,
        'timezone' => 'Asia/Kuala_Lumpur', 'location' => null, 'category' => null, 'technician' => null,
    ])->and($data['generated_at'])->toBe('2026-12-01T08:00:00Z');
});

it('counts the cohort by status, Category and Block', function () {
    $data = reportPreview();
    $byStatus = collect($data['summary']['by_status'])->pluck('count', 'status')->filter()->all();

    expect($data['summary'])->toMatchArray(['total' => 3, 'open' => 2, 'closed' => 0])
        ->and($byStatus)->toBe(['reported' => 1, 'assigned' => 1, 'resolved' => 1])
        ->and($data['by_category'])->toBe([['category_id' => Category::where('key', 'lift')->value('id'), 'name' => 'Lift', 'count' => 3]])
        ->and($data['by_block'])->toBe([
            ['block_id' => $this->setup['block']->id, 'name' => 'A', 'count' => 3],
            ['block_id' => $this->setup['blockB']->id, 'name' => 'B', 'count' => 0],
            ['block_id' => null, 'name' => 'Shared Areas', 'count' => 0],
        ]);
});

it('counts days in the Property timezone', function () {
    // R was reported at 04:00 on 1 Dec in Malaysia, which is still 30 Nov in UTC.
    expect(reportPreview(['from' => '2026-12-01', 'to' => '2026-12-01'])['summary']['total'])->toBe(2)
        ->and(reportPreview(['from' => '2026-11-30', 'to' => '2026-11-30'])['summary']['total'])->toBe(0);
});

it('reports average and median response and resolution times', function () {
    expect(reportPreview()['durations'])->toEqual([
        'response' => ['count' => 2, 'average_hours' => 4.0, 'median_hours' => 4.0],     // A 2 h, B 6 h
        'resolution' => ['count' => 1, 'average_hours' => 24.0, 'median_hours' => 24.0], // B
    ]);
});

it('reports compliance with its denominator, leaving out cases not yet due', function () {
    expect(reportPreview()['sla_compliance'])->toBe([
        // C's deadline passed unreviewed; A and B were reviewed in time.
        'response' => ['met' => 2, 'eligible' => 3, 'excluded_not_due' => 0, 'rate' => 66.7],
        // B resolved in time; A and C are not due until December.
        'resolution' => ['met' => 1, 'eligible' => 1, 'excluded_not_due' => 2, 'rate' => 100],
    ]);
});

it('counts each Technician\'s work, a reassigned Complaint once in the total', function () {
    expect(reportPreview()['workload'])->toBe([
        'complaints_assigned' => 2,
        'technicians' => [
            ['technician_id' => $this->setup['tariq']['id'], 'name' => 'Tariq Technician', 'assigned' => 2, 'completed' => 1, 'returned' => 1],
            ['technician_id' => $this->setup['una']['id'], 'name' => 'Una Other', 'assigned' => 1, 'completed' => 0, 'returned' => 0],
        ],
    ]);
});

it('counts cost only from approved repairs', function () {
    expect(reportPreview()['costs'])->toBe([
        'currency' => 'MYR',
        'total' => '25.00',
        'by_category' => [['category_id' => Category::where('key', 'lift')->value('id'), 'name' => 'Lift', 'total' => '25.00']],
    ]);
});

it('filters by Location, including everything beneath it', function () {
    expect(reportPreview(['location_id' => $this->setup['block']->id])['summary']['total'])->toBe(3)
        ->and(reportPreview(['location_id' => $this->setup['lift']->id])['summary']['total'])->toBe(3)
        ->and(reportPreview(['location_id' => $this->setup['pool']->id, 'to' => '2026-12-01', 'from' => '2026-11-01'])['summary']['total'])->toBe(1);

    $filtered = reportPreview(['location_id' => $this->setup['block']->id]);
    expect($filtered['filters']['location'])->toBe(['id' => $this->setup['block']->id, 'code' => 'A', 'name' => 'A'])
        ->and(array_column($filtered['health'], 'name'))->toBe(['A']);
});

it('filters by Category', function () {
    $data = reportPreview(['from' => '2026-11-01', 'to' => '2026-12-01', 'category_id' => Category::where('key', 'plumbing')->value('id')]);

    expect($data['summary']['total'])->toBe(1)
        ->and($data['filters']['category'])->toBe('Plumbing & Water Supply');
});

it('filters by Technician: their Complaints and their own figures', function () {
    $data = reportPreview(['technician_id' => $this->setup['una']['id']]);

    expect($data['summary']['total'])->toBe(1) // A
        ->and($data['filters']['technician'])->toBe('Una Other')
        ->and($data['workload'])->toBe([
            'complaints_assigned' => 1,
            'technicians' => [['technician_id' => $this->setup['una']['id'], 'name' => 'Una Other', 'assigned' => 1, 'completed' => 0, 'returned' => 0]],
        ])
        ->and($data['costs']['total'])->toBe('0.00');
});

it('lists Recurring Problem flags raised in the range', function () {
    $liftB = place(LocationType::CommonArea, $this->setup['blockB'], 'B-LIFT-1');
    $this->travelTo(CarbonImmutable::parse('2026-11-15 08:00:00', 'UTC'));
    foreach (range(1, 3) as $n) {
        reportedFor($this->setup, $liftB, 'lift');
    }
    Artisan::call('complaints:detect-recurring');
    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));

    $flags = reportPreview(['location_id' => $this->setup['blockB']->id])['recurring_flags'];

    expect($flags['total'])->toBe(1)
        ->and($flags['by_status'])->toBe(['open' => 1])
        ->and($flags['items'][0])->toMatchArray([
            'location' => ['code' => 'B-LIFT-1', 'name' => 'B-LIFT-1'], 'category' => 'Lift', 'status' => 'open',
            'complaint_count' => 3, 'raised_at' => '2026-11-15T08:00:00Z',
        ])
        ->and(reportPreview(['from' => '2026-10-01', 'to' => '2026-10-31', 'location_id' => $this->setup['blockB']->id])['recurring_flags']['total'])->toBe(0);
});

it('shows each group\'s Health Score at the end of the range and its change', function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-01 08:00:00', 'UTC'));
    Artisan::call('health:calculate');
    $this->travelTo(CarbonImmutable::parse('2026-11-30 08:00:00', 'UTC'));
    Artisan::call('health:calculate');
    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));

    $blockA = collect(reportPreview()['health'])->firstWhere('name', 'A');

    expect($blockA['snapshot_date'])->toBe('2026-11-30')
        ->and($blockA['score_at_end'])->not->toBeNull()
        ->and($blockA['score_at_start'])->not->toBeNull()
        ->and($blockA['change'])->toEqual(round($blockA['score_at_end'] - $blockA['score_at_start'], 2));
});

it('shows no Health Score where there is no snapshot', function () {
    expect(reportPreview()['health'])->each->toMatchArray(['score_at_end' => null, 'change' => null, 'snapshot_date' => null]);
});

it('refuses a range that runs backwards or spans more than 12 months', function () {
    $this->actingAs($this->setup['manager']);

    $this->getJson('/api/v1/reports?from=2026-11-30&to=2026-11-01')->assertUnprocessable()->assertJsonValidationErrors('to');
    $this->getJson('/api/v1/reports?from=2025-11-01&to=2026-11-01')->assertUnprocessable()->assertJsonValidationErrors('to');
    $this->getJson('/api/v1/reports?from=2025-11-02&to=2026-11-01')->assertOk();
    $this->getJson('/api/v1/reports?from=1-11-2026&to=2026-11-30')->assertUnprocessable()->assertJsonValidationErrors('from');
});

it('refuses unknown Locations, Categories and Technicians', function () {
    $this->actingAs($this->setup['manager']);

    $this->getJson('/api/v1/reports?location_id=999999&category_id=999999&technician_id=999999')
        ->assertUnprocessable()->assertJsonValidationErrors(['location_id', 'category_id', 'technician_id']);
});

it('is for Managers only', function (Role $role) {
    $this->actingAs(account($role));

    $this->getJson('/api/v1/reports')->assertForbidden();
})->with([Role::Administrator, Role::Technician, Role::Resident]);
