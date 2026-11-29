<?php

use App\Enums\LocationType;
use App\Enums\Role;
use App\Models\Category;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Artisan;

require_once __DIR__.'/helpers.php';

/**
 * A known dataset, all Low priority (Response 3 days, Resolution 7 days), "now" 1 Dec 2026 16:00 in
 * Malaysia (08:00 UTC). The last 30 days run from 2 Nov to 1 Dec.
 *
 *  X  22 Oct  Lift  A-LIFT-1  Pending Verification (Tariq), expense RM 185.50 on 22 Oct; Resolution deadline passed
 *  C  26 Nov  Lift  A-LIFT-1  Reported, never reviewed: Response deadline (29 Nov) passed
 *  A  29 Nov  Lift  A-LIFT-1  reviewed at once, assigned to Una, reassigned to Tariq: Assigned
 *  B  29 Nov  Lift  A-LIFT-1  reviewed at once, Tariq, work completed with RM 40.00, approved: Resolved
 *  P   1 Dec  —     POOL      Reported, unclassified (Shared Areas)
 *  Q   1 Dec  Plumbing A-LIFT-1 Reported
 */
beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-10-22 08:00:00', 'UTC'));
    $setup = pendingVerificationSetup();
    $this->x = $setup['complaint'];

    $this->travelTo(CarbonImmutable::parse('2026-11-26 08:00:00', 'UTC'));
    $this->c = reportAs($setup, $setup['lift'], 'lift');

    $this->travelTo(CarbonImmutable::parse('2026-11-29 08:00:00', 'UTC'));
    $this->a = classifiedComplaint($setup);
    assign($this->a, ['technician_id' => $setup['una']['id']])->assertOk();
    assign($this->a, ['technician_id' => $setup['tariq']['id'], 'reason' => 'Una is needed in Block B.'])->assertOk();

    $this->b = classifiedComplaint($setup);
    assign($this->b, ['technician_id' => $setup['tariq']['id']])->assertOk();
    test()->actingAs($setup['tariq']['user']);
    startWork($this->b)->assertOk();
    completeWork($this->b, completionBody(['expenses' => [['description' => 'Lift button', 'quantity' => 1, 'amount' => '40.00']]]))->assertOk();
    test()->actingAs($setup['manager']);
    verifyWork($this->b, ['decision' => 'approve'])->assertOk();

    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));
    $this->p = reportAs($setup, $setup['pool'], null);
    $this->q = reportAs($setup, $setup['lift'], 'plumbing');

    $this->setup = $setup;
});

/** Rina reports at the Location, in the Category (null = unclassified); its id. */
function reportAs(array $setup, $location, ?string $category): int
{
    test()->actingAs($setup['rina']);

    return submitComplaint(complaintBody([
        'location_id' => $location->id,
        'category_id' => $category ? Category::where('key', $category)->value('id') : null,
    ]))->assertCreated()->json('data.id');
}

function dashboard($as): array
{
    test()->actingAs($as);

    return test()->getJson('/api/v1/dashboard')->assertOk()->json('data');
}

it('counts the KPIs', function () {
    expect(dashboard($this->setup['manager'])['kpis'])->toBe([
        'open' => 5,                        // X, C, A, P, Q
        'awaiting_review' => 3,             // C, P, Q
        'breached_open' => 2,               // X (Resolution), C (Response)
        'pending_verification' => 1,        // X
        'resolved_awaiting_resident' => 1,  // B
    ]);
});

it('charts the last 30 days by day, Category and Block, counting a reassigned Complaint once', function () {
    $data = dashboard($this->setup['manager']);
    $days = collect($data['complaints_per_day'])->pluck('count', 'date');

    expect($data['period'])->toBe(['days' => 30, 'from' => '2026-11-02', 'to' => '2026-12-01'])
        ->and($data['complaints_per_day'])->toHaveCount(30)
        ->and($days->filter()->all())->toBe(['2026-11-26' => 1, '2026-11-29' => 2, '2026-12-01' => 2])
        ->and($data['complaints_by_category'])->toBe([
            ['category_id' => Category::where('key', 'lift')->value('id'), 'name' => 'Lift', 'count' => 3],
            ['category_id' => Category::where('key', 'plumbing')->value('id'), 'name' => 'Plumbing & Water Supply', 'count' => 1],
            ['category_id' => null, 'name' => 'Unclassified', 'count' => 1],
        ])
        ->and($data['complaints_by_block'])->toBe([
            ['block_id' => $this->setup['block']->id, 'name' => 'A', 'count' => 4],
            ['block_id' => $this->setup['blockB']->id, 'name' => 'B', 'count' => 0],
            ['block_id' => null, 'name' => 'Shared Areas', 'count' => 1],
        ]);
});

it('counts days in the Property timezone', function () {
    // 30 Nov 20:00 UTC is 1 Dec 04:00 in Malaysia.
    $this->travelTo(CarbonImmutable::parse('2026-11-30 20:00:00', 'UTC'));
    reportAs($this->setup, $this->setup['pool'], null);
    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));

    $days = collect(dashboard($this->setup['manager'])['complaints_per_day'])->pluck('count', 'date');

    expect($days['2026-11-30'])->toBe(0)->and($days['2026-12-01'])->toBe(3);
});

it('reports Response and Resolution compliance with the denominator, leaving out cases not yet due', function () {
    expect(dashboard($this->setup['manager'])['sla_compliance'])->toBe([
        // Cycles started in the period: C, A, B, P, Q. Met: A and B; C's deadline passed; P and Q not yet due.
        'response' => ['met' => 2, 'eligible' => 3, 'excluded_not_due' => 2, 'rate' => 66.7],
        // Only B is resolved; A, C, P and Q are not due until December.
        'resolution' => ['met' => 1, 'eligible' => 1, 'excluded_not_due' => 4, 'rate' => 100],
    ]);
});

it('shows no compliance rate with nothing to measure', function () {
    $this->travel(60)->days();

    expect(dashboard($this->setup['manager'])['sla_compliance']['response'])
        ->toBe(['met' => 0, 'eligible' => 0, 'excluded_not_due' => 0, 'rate' => null]);
});

it('shows each Technician\'s Active Tasks against their maximum, and cost by Category', function () {
    $data = dashboard($this->setup['manager']);

    expect($data['workload'])->toBe([
        // Tariq: A only; X waits for verification and B is Resolved. Una lost A at reassignment.
        ['technician_id' => $this->setup['tariq']['id'], 'name' => 'Tariq Technician', 'availability' => 'available', 'active_tasks' => 1, 'max_tasks' => 5],
        ['technician_id' => $this->setup['una']['id'], 'name' => 'Una Other', 'availability' => 'available', 'active_tasks' => 0, 'max_tasks' => 5],
    ])->and($data['cost_by_category'])->toBe([
        // X's RM 185.50 was spent on 22 Oct, before the period.
        ['category_id' => Category::where('key', 'lift')->value('id'), 'name' => 'Lift', 'total' => '40.00', 'currency' => 'MYR'],
    ]);
});

it('leaves out a Technician whose account is deactivated', function () {
    $this->setup['una']['user']->forceFill(['active' => false])->save();

    expect(array_column(dashboard($this->setup['manager'])['workload'], 'name'))->toBe(['Tariq Technician']);
});

it('lists what needs action, with totals', function () {
    $actions = dashboard($this->setup['manager'])['actions'];

    expect($actions['awaiting_review']['total'])->toBe(3)
        ->and(array_column($actions['awaiting_review']['items'], 'id'))->toBe([$this->c, $this->p, $this->q])
        ->and($actions['awaiting_review']['items'][0])->toMatchArray([
            'status' => 'reported', 'priority' => 'low', 'location' => ['code' => 'A-LIFT-1', 'name' => 'A-LIFT-1'], 'created_at' => '2026-11-26T08:00:00Z',
        ])
        ->and($actions['awaiting_review']['items'][0])->toHaveKeys(['reference_no', 'title'])
        ->and($actions['breached']['total'])->toBe(2)
        ->and(array_column($actions['breached']['items'], 'id'))->toBe([$this->x, $this->c])
        ->and(array_column($actions['pending_verification']['items'], 'id'))->toBe([$this->x])
        ->and($actions['open_recurring_flags'])->toBe(['total' => 0, 'items' => []]);
});

it('lists open Recurring Problem flags, not decided ones', function () {
    $liftB = place(LocationType::CommonArea, $this->setup['blockB'], 'B-LIFT-1');
    foreach (range(1, 3) as $n) {
        reportAs($this->setup, $liftB, 'lift');
    }
    // A, B, C, Q at A-LIFT-1 also make a group: A, B and C are Lift.
    Artisan::call('complaints:detect-recurring');
    $this->actingAs($this->setup['manager']);
    $flags = collect($this->getJson('/api/v1/recurring-flags')->json('data'));
    $this->postJson("/api/v1/recurring-flags/{$flags->firstWhere('location.code', 'A-LIFT-1')['id']}/acknowledge", ['reason' => 'Lift contractor booked.'])->assertOk();

    $listed = dashboard($this->setup['manager'])['actions']['open_recurring_flags'];

    expect($listed['total'])->toBe(1)
        ->and($listed['items'][0])->toMatchArray([
            'id' => $flags->firstWhere('location.code', 'B-LIFT-1')['id'],
            'location' => ['code' => 'B-LIFT-1', 'name' => 'B-LIFT-1'], 'category' => 'Lift', 'complaint_count' => 3, 'active' => true,
        ]);
});

it('shows the Administrator the same figures', function () {
    $administrator = account(Role::Administrator);

    expect(dashboard($administrator))->toBe(dashboard($this->setup['manager']));
});
