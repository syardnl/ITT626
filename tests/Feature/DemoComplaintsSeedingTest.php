<?php

use App\Enums\ComplaintStatus;
use App\Enums\Role;
use App\Models\Complaint;
use App\Models\User;
use Database\Seeders\DemoSeeder;
use Database\Seeders\ReferenceSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

beforeEach(fn () => Storage::fake('evidence'));

function demoAccount(string $email): User
{
    return User::where('email', $email)->firstOrFail();
}

/** Today's sample Complaints the office can see, keyed by Location code; last month's history (DemoHistorySeeder) is left out. */
function demoComplaintsByLocation(): array
{
    test()->actingAs(demoAccount('manager@demo.test'));

    return collect(todaysDemoComplaints())->keyBy('location.code')->all();
}

/** The Complaints reported today, as the office lists them. */
function todaysDemoComplaints(): array
{
    $today = now()->startOfDay()->utc()->format('Y-m-d\TH:i:s\Z');

    return collect(test()->getJson('/api/v1/complaints?per_page=100')->assertOk()->json('data'))
        ->filter(fn (array $complaint) => $complaint['created_at'] >= $today)->values()->all();
}

it('creates no Complaints from the reference seed', function () {
    $this->seed(ReferenceSeeder::class);
    $this->actingAs(account(Role::Manager));

    $this->getJson('/api/v1/complaints')->assertOk()->assertJsonPath('meta.total', 0);
});

it('adds a second demo Resident in Block A who can sign in', function () {
    $this->seed(DemoSeeder::class);

    $this->postJson('/api/v1/auth/login', ['email' => 'resident2@demo.test', 'password' => DemoSeeder::PASSWORD])
        ->assertOk()->assertJsonPath('data.role', 'resident');
    $this->getJson('/api/v1/me')->assertJsonPath('data.unit.code', fn (string $code) => str_starts_with($code, 'A-'))
        ->assertJsonPath('data.unit.code', fn (string $code) => $code !== 'A-01-01');
});

it('seeds three sample Complaints by the demo Resident: on their Unit, a Block A lift and a Shared Area', function () {
    $this->seed(DemoSeeder::class);

    // Block A lift 2 holds the second Resident's Recurring Problem reports (DemoMonitoringSeeder).
    $reported = collect(demoComplaintsByLocation())->where('status', 'reported')->except('A-LIFT-2');
    expect($reported->keys()->all())->toEqualCanonicalizing(['A-01-01', 'A-LIFT-1', 'POOL']);

    $this->actingAs(demoAccount('resident@demo.test'));
    $mine = collect($this->getJson('/api/v1/complaints?per_page=100')->assertOk()->json('data'))->where('status', 'reported');
    expect($mine)->toHaveCount(3)
        ->and($mine->pluck('reference_no')->every(fn ($ref) => preg_match('/^CMP-\d{4}-\d{4,}$/', $ref)))->toBeTrue()
        ->and($mine->pluck('reference_no')->unique())->toHaveCount(3);
});

it('gives each sample Complaint a photo the reporter can open', function () {
    $this->seed(DemoSeeder::class);
    $this->actingAs(demoAccount('resident@demo.test'));

    foreach ($this->getJson('/api/v1/complaints?per_page=100')->json('data') as $complaint) {
        $detail = $this->getJson("/api/v1/complaints/{$complaint['id']}")->assertOk()->json('data');
        expect($detail['evidence'])->not->toBeEmpty()
            ->and($detail['timeline'][0])->toMatchArray(['type' => 'status', 'to_status' => 'reported']);

        $this->get($detail['evidence'][0]['url'])->assertOk()->assertHeader('Content-Type', 'image/jpeg');
    }
});

it('has the second demo Resident following the Block A lift Complaint', function () {
    $this->seed(DemoSeeder::class);
    $lift = demoComplaintsByLocation()['A-LIFT-1'];

    $this->actingAs(demoAccount('resident2@demo.test'));
    $following = $this->getJson('/api/v1/complaints?scope=following')->assertOk()->json('data');

    expect(collect($following)->pluck('id')->all())->toBe([$lift['id']])
        ->and($following[0]['following'])->toBeTrue();
});

it('can be re-run without duplicating the sample Complaints, photos or followers', function () {
    $this->seed(DemoSeeder::class);
    $first = demoComplaintsByLocation();

    $this->seed(DemoSeeder::class);

    expect(demoComplaintsByLocation())->toBe($first)
        // Today: 11 report photos and a Before and an After for each of 3 completed repairs (17);
        // last month: 13 report photos and a Before and an After for each of 10 completed repairs (33).
        ->and(Storage::disk('evidence')->allFiles())->toHaveCount(50);
    $this->actingAs(demoAccount('resident2@demo.test'));
    $this->getJson('/api/v1/complaints?scope=following')->assertJsonPath('meta.total', 1);
});

it('can be re-run after the followed lift Complaint is Closed', function () {
    $this->seed(DemoSeeder::class);
    // No endpoint closes a Complaint until Phase 3, so the status is set directly.
    Complaint::findOrFail(demoComplaintsByLocation()['A-LIFT-1']['id'])->update(['status' => ComplaintStatus::Closed]);

    $this->seed(DemoSeeder::class);

    expect(demoComplaintsByLocation())->toHaveCount(9);   // 9 Locations; A-LIFT-2 holds three
});

it('seeds a Complaint at each Phase 3 stage, moved there through the workflow', function () {
    $this->seed(DemoSeeder::class);
    $byLocation = demoComplaintsByLocation();

    expect(collect($byLocation)->map(fn (array $complaint) => $complaint['status'])->only(['A-01-CORRIDOR', 'A-TANK', 'A-LOBBY', 'A-STAIR', 'CARPARK'])->all())->toEqual([
        'A-01-CORRIDOR' => 'under_review', 'A-TANK' => 'in_progress', 'A-LOBBY' => 'pending_verification', 'A-STAIR' => 'resolved', 'CARPARK' => 'closed',
    ]);

    $closed = $this->getJson("/api/v1/complaints/{$byLocation['CARPARK']['id']}")->assertOk()->json('data');
    expect(collect($closed['timeline'])->where('type', 'status')->pluck('to_status')->all())
        ->toBe(['reported', 'under_review', 'assigned', 'in_progress', 'pending_verification', 'resolved', 'closed'])
        ->and($closed['rating'])->toMatchArray(['score' => 5])
        ->and($closed['maintenance_records'][0])->toMatchArray(['attempt' => 1, 'verification_outcome' => 'approved', 'expense_total' => '45.00'])
        ->and(collect($closed['evidence'])->pluck('type')->all())->toBe(['report_photo', 'before_photo', 'after_photo']);
});

it('shows the demo Technician their tasks and the demo Resident a repair to confirm', function () {
    $this->seed(DemoSeeder::class);
    $byLocation = demoComplaintsByLocation();

    $this->actingAs(demoAccount('technician@demo.test'));
    $today = array_column($byLocation, 'id');
    $tasks = array_map(fn (array $list) => array_values(array_filter($list, fn (array $task) => in_array($task['id'], $today, true))),
        $this->getJson('/api/v1/technician/tasks')->assertOk()->json('data'));
    expect(array_column($tasks['in_progress'], 'id'))->toBe([$byLocation['A-TANK']['id']])
        ->and(array_column($tasks['completed'], 'id'))->toEqualCanonicalizing([$byLocation['A-LOBBY']['id'], $byLocation['A-STAIR']['id'], $byLocation['CARPARK']['id']]);

    $this->actingAs(demoAccount('resident@demo.test'));
    $this->getJson("/api/v1/complaints/{$byLocation['A-STAIR']['id']}")->assertOk()->assertJsonPath('data.can_confirm_resolution', true);
});

it('adds nothing when re-run after the workflow stages are seeded', function () {
    $this->seed(DemoSeeder::class);
    $counts = fn () => [
        DB::table('complaints')->count(), DB::table('complaint_status_history')->count(), DB::table('complaint_assignments')->count(),
        DB::table('maintenance_records')->count(), DB::table('ratings')->count(), DB::table('complaint_comments')->count(), DB::table('audit_logs')->count(),
        DB::table('repair_cycles')->count(), DB::table('sla_breaches')->count(), DB::table('notifications')->count(),
        DB::table('recurring_flags')->count(), DB::table('health_snapshots')->count(),
    ];
    $first = $counts();

    $this->seed(DemoSeeder::class);

    expect($counts())->toBe($first);
});

it('gives every demo Complaint its SLA deadlines from the real submission, not back-dated', function () {
    $this->freezeSecond();
    $this->seed(DemoSeeder::class);
    $this->actingAs(demoAccount('manager@demo.test'));

    foreach (todaysDemoComplaints() as $complaint) {
        $cycle = $this->getJson("/api/v1/complaints/{$complaint['id']}")->assertOk()->json('data.repair_cycles.0');

        expect($cycle['started_at'])->toBe(now()->utc()->format('Y-m-d\TH:i:s\Z'))
            ->and($cycle['response_due_at'])->not->toBeNull()
            ->and($cycle['resolution_due_at'])->not->toBeNull();
    }

    $closed = $this->getJson('/api/v1/complaints/'.demoComplaintsByLocation()['CARPARK']['id'])->json('data.repair_cycles.0');
    expect($closed['responded_at'])->not->toBeNull()->and($closed['resolved_at'])->not->toBeNull();
});

it('raises a Recurring Problem at Block A lift 2 from three Complaints', function () {
    $this->seed(DemoSeeder::class);
    $this->actingAs(demoAccount('manager@demo.test'));

    $flags = $this->getJson('/api/v1/recurring-flags')->assertOk()->json('data');

    expect($flags)->toHaveCount(1)
        ->and($flags[0])->toMatchArray([
            'status' => 'open', 'active' => true, 'complaint_count' => 3,
            'location' => ['id' => $flags[0]['location']['id'], 'code' => 'A-LIFT-2', 'name' => 'Block A lift 2'],
        ])
        ->and($flags[0]['category']['name'])->toBe('Lift')
        ->and(array_column($flags[0]['complaints'], 'title'))->toBe(['Lift 2 doors close too fast', 'Lift 2 stops between floors', 'Lift 2 jerks hard when it starts']);
});

it('stores today\'s Health Scores, counting the Recurring Problem toward Block A', function () {
    $this->seed(DemoSeeder::class);
    $this->actingAs(demoAccount('manager@demo.test'));

    $groups = collect($this->getJson('/api/v1/health')->assertOk()->json('data'))->keyBy('name');

    expect($groups->keys()->all())->toBe(['Block A', 'Block B', 'Shared Areas'])
        ->and($groups->pluck('latest.snapshot_date')->unique()->all())->toBe([now()->toDateString()])
        ->and($groups['Block A']['latest']['components'])->toMatchArray(['complaints' => 9, 'active_recurring_problems' => 1])
        ->and($groups['Block A']['latest']['score'])->toBeGreaterThan(0)->toBeLessThan(100)
        ->and($groups['Shared Areas']['latest']['components']['complaints'])->toBe(2)
        ->and($groups['Block B']['latest']['insufficient_data'])->toBeTrue();
});

it('leaves the demo accounts notifications to read and fills the Manager dashboard', function () {
    $this->seed(DemoSeeder::class);

    foreach (['manager@demo.test', 'technician@demo.test', 'resident@demo.test'] as $email) {
        $this->actingAs(demoAccount($email));
        expect($this->getJson('/api/v1/notifications')->assertOk()->json('meta.unread_count'))->toBeGreaterThan(0, $email);
    }

    $this->actingAs(demoAccount('manager@demo.test'));
    $dashboard = $this->getJson('/api/v1/dashboard')->assertOk()->json('data');
    // Last month's history (DemoHistorySeeder) adds one Pending Verification and one Resolved Complaint.
    expect($dashboard['kpis'])->toMatchArray(['awaiting_review' => 6, 'pending_verification' => 2, 'resolved_awaiting_resident' => 2])
        ->and($dashboard['actions']['open_recurring_flags']['total'])->toBe(1)
        ->and($dashboard['cost_by_category'])->not->toBeEmpty();
});
