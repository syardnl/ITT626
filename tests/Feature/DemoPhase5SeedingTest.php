<?php

use App\Jobs\GenerateAiSummary;
use App\Jobs\SuggestComplaintClassification;
use App\Models\AiSuggestion;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\DemoSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;

/** 14 Dec 2026 in Malaysia, so last month is November. A real provider is configured but must never be called. */
beforeEach(function () {
    Storage::fake('evidence');
    Http::preventStrayRequests();
    config(['ai.provider' => 'gemini', 'ai.gemini_api_key' => 'must-not-be-used']);
    $this->travelTo(CarbonImmutable::parse('2026-12-14 04:00:00', 'UTC'));
});

function asDemoManager(): void
{
    test()->actingAs(User::where('email', 'manager@demo.test')->firstOrFail());
}

it('fills last month\'s report with history', function () {
    $this->seed(DemoSeeder::class);
    asDemoManager();

    $this->getJson('/api/v1/reports')->assertOk()
        ->assertJsonPath('data.filters.from', '2026-11-01')
        ->assertJsonPath('data.summary.total', 13)
        ->assertJsonPath('data.summary.open', 4)
        ->assertJsonPath('data.costs.total', '1070.00')
        ->assertJsonPath('data.workload.complaints_assigned', 12);
});

it('gives the demo Complaints fake AI suggestions that agree with the Manager in some cases, not others, and one failed', function () {
    $this->seed(DemoSeeder::class);
    asDemoManager();

    $agreement = $this->getJson('/api/v1/reports/ai-agreement')->assertOk()->json('data');
    expect($agreement['sample'])->toBe(11)
        ->and($agreement['agreement']['both'])->toEqual(['count' => 6, 'percent' => 54.5])
        ->and($agreement['agreement']['category']['count'])->toBe(9)
        ->and($agreement['agreement']['priority']['count'])->toBe(7)
        ->and($agreement['excluded'])->toMatchArray(['failed_or_unavailable' => 1, 'after_decision' => 0, 'no_suggestion' => 0])
        ->and($agreement['not_yet_classified'])->toBe(1)
        ->and($agreement['models'])->toBe(['fake-keywords-v1'])
        ->and(AiSuggestion::query()->whereIn('status', [AiSuggestion::PENDING, AiSuggestion::UNAVAILABLE])->count())->toBe(0);
});

it('shows an AI summary of last month on the dashboard', function () {
    $this->seed(DemoSeeder::class);
    asDemoManager();

    $summary = $this->getJson('/api/v1/reports/ai-summary')->assertOk()->json('data');
    expect($summary['status'])->toBe('succeeded')
        ->and($summary['model'])->toBe('fake-keywords-v1')
        ->and($summary['text'])->toStartWith('From 2026-11-01 to 2026-11-30 (whole estate, all Categories, all Technicians), 13 Complaints');
});

it('never queues a job for, or calls, a real AI provider', function () {
    Queue::fake([SuggestComplaintClassification::class, GenerateAiSummary::class]);

    $this->seed(DemoSeeder::class);

    Queue::assertNothingPushed();
    Http::assertNothingSent();
    expect(config('ai.provider'))->toBe('gemini');   // put back after seeding
});

it('adds nothing on a re-run', function () {
    $tables = ['complaints', 'ai_suggestions', 'ai_summaries', 'complaint_classification_changes', 'complaint_assignments', 'maintenance_records', 'evidence', 'ratings'];
    $this->seed(DemoSeeder::class);
    $before = collect($tables)->mapWithKeys(fn ($table) => [$table => DB::table($table)->count()])->all();

    $this->travel(1)->hours();
    $this->seed(DemoSeeder::class);

    expect(collect($tables)->mapWithKeys(fn ($table) => [$table => DB::table($table)->count()])->all())->toBe($before);
});
