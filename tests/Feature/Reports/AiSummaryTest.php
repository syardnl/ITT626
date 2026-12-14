<?php

use App\Enums\Role;
use App\Jobs\GenerateAiSummary;
use App\Models\AiSummary;
use App\Models\AuditLog;
use App\Models\Category;
use App\Services\Ai\AiFailed;
use App\Services\Ai\AiProvider;
use App\Services\Ai\ClassificationAnswer;
use App\Services\Ai\ClassificationInput;
use App\Services\Ai\FakeProvider;
use App\Services\Ai\GeminiProvider;
use App\Services\Ai\SummaryAnswer;
use App\Services\Ai\SummaryInput;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;

require_once __DIR__.'/../Complaints/helpers.php';

/**
 * November 2026: Rina's lift Complaint, classified, assigned to Tariq Technician and completed with
 * RM 185.50 of expenses awaiting verification. "Now" is 1 Dec, so the default report is November.
 */
beforeEach(function () {
    config(['ai.provider' => 'fake']);
    $this->travelTo(CarbonImmutable::parse('2026-11-10 08:00:00', 'UTC'));
    $this->setup = pendingVerificationSetup();
    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));
    test()->actingAs($this->setup['manager']);
});

function askForSummary(array $filters = [])
{
    return test()->postJson('/api/v1/reports/ai-summary', $filters);
}

function latestSummary(array $filters = [])
{
    return test()->getJson('/api/v1/reports/ai-summary?'.http_build_query($filters));
}

/** A provider whose summary is $answer, or throws it, and keeps what it was given. */
function summaryProvider(SummaryAnswer|Throwable $answer): object
{
    $provider = new class($answer) implements AiProvider
    {
        public ?SummaryInput $given = null;

        public function __construct(private SummaryAnswer|Throwable $answer) {}

        public function suggestClassification(ClassificationInput $input): ClassificationAnswer
        {
            return (new FakeProvider)->suggestClassification($input);
        }

        public function summarizeReport(SummaryInput $input): SummaryAnswer
        {
            $this->given = $input;
            if ($this->answer instanceof Throwable) {
                throw $this->answer;
            }

            return $this->answer;
        }
    };
    app()->instance(AiProvider::class, $provider);

    return $provider;
}

it('writes a summary of last month and shows it again for the same filters', function () {
    $asked = askForSummary()->assertAccepted()->json('data');

    expect($asked['status'])->toBe('succeeded')   // the test queue runs the job at once
        ->and($asked['filters'])->toMatchArray(['from' => '2026-11-01', 'to' => '2026-11-30'])
        ->and($asked['requested_by'])->toBe(['id' => $this->setup['manager']->id, 'name' => 'Maya Manager']);

    $shown = latestSummary(['from' => '2026-11-01', 'to' => '2026-11-30'])->assertOk()->json('data');
    expect($shown)->toMatchArray(['id' => $asked['id'], 'status' => 'succeeded', 'model' => FakeProvider::MODEL, 'error' => null])
        ->and($shown['text'])->toStartWith('From 2026-11-01 to 2026-11-30 (whole estate, all Categories, all Technicians), 1 Complaints were reported')
        ->and($shown['generated_at'])->toBe('2026-12-01T08:00:00Z');
});

it('shows the latest summary for exactly the same filters, from any Manager', function () {
    $first = askForSummary()->json('data.id');
    $this->actingAs(account(Role::Manager, ['name' => 'Second Manager']));
    $second = askForSummary()->json('data.id');
    $lift = Category::where('key', 'lift')->value('id');

    expect(latestSummary()->json('data.id'))->toBe($second)->not->toBe($first)
        ->and(latestSummary()->json('data.requested_by.name'))->toBe('Second Manager')
        ->and(latestSummary(['category_id' => $lift])->json('data'))->toBeNull();
});

it('sends only aggregated numbers, never names, Unit numbers or Complaint words', function () {
    $provider = summaryProvider(new SummaryAnswer('A short summary.', 'test-model'));

    askForSummary()->assertAccepted();
    $sent = json_encode($provider->given->data);

    expect($provider->given->data['workload']['technicians'][0])->toBe(['technician' => 'Technician 1', 'assigned' => 1, 'completed' => 0, 'returned' => 0])
        ->and($provider->given->data['maintenance_cost'])->toMatchArray(['currency' => 'MYR', 'total' => '0.00'])
        ->and($sent)->not->toContain('Tariq')
        ->and($sent)->not->toContain('Una')
        ->and($sent)->not->toContain('Rina')
        ->and($sent)->not->toContain('Maya')
        ->and($sent)->not->toContain('A-01-01')
        ->and($sent)->not->toContain('Lift not operating')
        ->and($sent)->not->toContain('@')
        // What was sent is kept with the summary.
        ->and(AiSummary::sole()->report)->toEqual($provider->given->data);
});

it('describes a Unit or Technician filter without naming them', function () {
    $provider = summaryProvider(new SummaryAnswer('A short summary.', 'test-model'));

    askForSummary(['location_id' => $this->setup['unit']->id, 'technician_id' => $this->setup['tariq']['id']])->assertAccepted();

    expect($provider->given->data['scope'])->toMatchArray(['location' => 'one residential unit', 'technician' => 'one Technician only']);
});

it('stores a failure without touching anything else', function (Throwable $failure, string $error) {
    summaryProvider($failure);

    askForSummary()->assertAccepted();

    expect(latestSummary()->json('data'))->toMatchArray(['status' => 'failed', 'text' => null, 'error' => $error]);
})->with([
    'the AI failed' => [new AiFailed('The AI service could not be reached (HTTP 503).'), 'The AI service could not be reached (HTTP 503).'],
    'something else' => [new RuntimeException('Secret details'), 'The AI summary could not be written.'],
]);

it('stores an empty answer as failed', function () {
    summaryProvider(new SummaryAnswer("  \n ", 'test-model'));

    askForSummary()->assertAccepted();

    expect(latestSummary()->json('data.error'))->toBe('The AI returned an empty summary.');
});

it('marks the summary unavailable when AI is off', function () {
    config(['ai.provider' => 'none']);
    $provider = summaryProvider(new SummaryAnswer('Never asked.', 'test-model'));

    askForSummary()->assertAccepted()->assertJsonPath('data.status', 'unavailable');
    expect($provider->given)->toBeNull();
});

it('audits the request with its filters', function () {
    $id = askForSummary()->json('data.id');

    $entry = AuditLog::query()->where('action', 'report.ai_summary_requested')->sole();
    expect($entry->target_id)->toBe($id)
        ->and($entry->metadata['filters'])->toMatchArray(['from' => '2026-11-01', 'to' => '2026-11-30']);
});

it('refuses a range that ends before it starts', function () {
    askForSummary(['from' => '2026-11-30', 'to' => '2026-11-01'])->assertUnprocessable()->assertJsonValidationErrors('to');
    expect(AiSummary::count())->toBe(0);
});

it('asks Gemini for prose built from the report data', function () {
    config(['ai.provider' => 'gemini', 'ai.gemini_api_key' => 'test-key', 'ai.models.gemini' => 'gemini-3.5-flash-lite']);
    Http::fake([GeminiProvider::ENDPOINT => Http::response([
        'id' => 'int_test', 'object' => 'interaction', 'model' => 'gemini-3.5-flash-lite', 'status' => 'completed',
        'steps' => [['type' => 'model_output', 'content' => [['type' => 'text', 'text' => 'In November the estate reported one Complaint.']]]],
    ])]);

    askForSummary()->assertAccepted();

    expect(latestSummary()->json('data'))->toMatchArray(['status' => 'succeeded', 'text' => 'In November the estate reported one Complaint.', 'model' => 'gemini-3.5-flash-lite']);
    Http::assertSent(fn ($request) => ! array_key_exists('response_format', $request->data())
        && $request->data()['store'] === false
        && str_contains($request->data()['system_instruction'], '150 to 250 words')
        && str_starts_with($request->data()['input'], "<report>\n")
        && ! str_contains($request->data()['input'], 'Tariq'));
});

it('answers at once with a pending summary while the job waits in the queue', function () {
    Queue::fake();

    askForSummary()->assertAccepted()->assertJsonPath('data.status', 'pending')->assertJsonPath('data.text', null);
    Queue::assertPushed(GenerateAiSummary::class);
});
