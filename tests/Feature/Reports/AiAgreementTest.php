<?php

use App\Models\AiSuggestion;
use App\Models\Category;
use Carbon\CarbonImmutable;

require_once __DIR__.'/../Complaints/helpers.php';

/**
 * November 2026, all reported on 10 Nov 08:00 UTC and classified at 10:00 UTC unless said otherwise.
 * "Now" is 1 Dec, so the default report covers November.
 *
 *  a  suggestions: plumbing/high 08:30, lift/low 09:00 (model-a), plumbing/high 11:00; Manager lift/low   → both agree
 *  b  lift/high; Manager lift/low                                                                       → Category only
 *  c  plumbing/low; Manager lift/low                                                                    → Priority only
 *  d  plumbing/high; Manager lift/low                                                                   → neither
 *  e  lift/low generated at 10:00, the same second as the decision (model-c)                           → after the decision
 *  f  failed only                                                                                       → failed or unavailable
 *  g  unavailable only                                                                                  → failed or unavailable
 *  h  no suggestion at all                                                                              → no suggestion
 *  i  lift/low; Manager lift/low, then reclassified plumbing/high on 12 Nov                             → both agree (first decision)
 *  j  classified in October, reclassified in November                                                  → outside the range
 *  k  reported in November, never classified                                                           → not yet classified
 */
beforeEach(function () {
    config(['ai.provider' => 'none']);
    $this->travelTo(CarbonImmutable::parse('2026-10-01 08:00:00', 'UTC'));
    $this->setup = assignmentSetup();   // its own Complaint is classified in October

    $this->travelTo(CarbonImmutable::parse('2026-10-20 08:00:00', 'UTC'));
    $j = reportedWith($this->setup, [['succeeded', 'lift', 'low', '2026-10-20 09:00:00', 'model-b']]);
    classifyAt($this->setup, $j, 'lift', 'low', '2026-10-20 10:00:00');
    classifyAt($this->setup, $j, 'plumbing', 'high', '2026-11-12 10:00:00', review: false);

    $this->travelTo(CarbonImmutable::parse('2026-11-10 08:00:00', 'UTC'));
    $cases = [
        'a' => [[['succeeded', 'plumbing', 'high', '08:30'], ['succeeded', 'lift', 'low', '09:00', 'model-a'], ['succeeded', 'plumbing', 'high', '11:00']]],
        'b' => [[['succeeded', 'lift', 'high', '09:00']]],
        'c' => [[['succeeded', 'plumbing', 'low', '09:00']]],
        'd' => [[['succeeded', 'plumbing', 'high', '09:00']]],
        'e' => [[['succeeded', 'lift', 'low', '10:00', 'model-c']]],
        'f' => [[['failed', null, null, '09:00']]],
        'g' => [[['unavailable', null, null, null]]],
        'h' => [[]],
        'i' => [[['succeeded', 'lift', 'low', '09:00']]],
    ];
    $ids = [];
    foreach ($cases as $name => [$suggestions]) {
        $this->travelTo(CarbonImmutable::parse('2026-11-10 08:00:00', 'UTC'));
        $ids[$name] = reportedWith($this->setup, array_map(fn ($s) => [$s[0], $s[1], $s[2], $s[3] ? "2026-11-10 {$s[3]}:00" : null, $s[4] ?? 'model-b'], $suggestions));
    }
    foreach ($ids as $id) {
        classifyAt($this->setup, $id, 'lift', 'low', '2026-11-10 10:00:00');
    }
    classifyAt($this->setup, $ids['i'], 'plumbing', 'high', '2026-11-12 10:00:00', review: false);

    $this->travelTo(CarbonImmutable::parse('2026-11-15 08:00:00', 'UTC'));
    reportedWith($this->setup, []);   // k

    $this->travelTo(CarbonImmutable::parse('2026-12-01 08:00:00', 'UTC'));
    test()->actingAs($this->setup['manager']);
});

/**
 * Rina reports at the lift; the automatic suggestion is replaced by $suggestions:
 * [status, category key, priority, generated_at UTC, model]. Returns the Complaint id.
 */
function reportedWith(array $setup, array $suggestions): int
{
    test()->actingAs($setup['rina']);
    $id = submitComplaint(complaintBody(['location_id' => $setup['lift']->id]))->assertCreated()->json('data.id');
    AiSuggestion::where('complaint_id', $id)->delete();
    foreach ($suggestions as [$status, $category, $priority, $at, $model]) {
        AiSuggestion::create([
            'complaint_id' => $id, 'status' => $status,
            'suggested_category_id' => $category ? Category::where('key', $category)->value('id') : null,
            'suggested_priority' => $priority, 'model' => $status === 'succeeded' ? ($model ?? 'model-b') : null,
            'generated_at' => $at ? CarbonImmutable::parse($at, 'UTC') : null,
        ]);
    }

    return $id;
}

/** The Manager classifies at $at (UTC), beginning review first unless it already began. */
function classifyAt(array $setup, int $id, string $category, string $priority, string $at, bool $review = true): void
{
    test()->travelTo(CarbonImmutable::parse($at, 'UTC'));
    test()->actingAs($setup['manager']);
    if ($review) {
        test()->postJson("/api/v1/complaints/{$id}/review", ['version' => loadedVersion($id)])->assertOk();
    }
    test()->patchJson("/api/v1/complaints/{$id}/classification", [
        'category_id' => Category::where('key', $category)->value('id'), 'priority' => $priority, 'priority_reason' => 'Checked on site.', 'version' => loadedVersion($id),
    ])->assertOk();
}

function agreementReport(array $query = [])
{
    return test()->getJson('/api/v1/reports/ai-agreement?'.http_build_query($query));
}

it('compares the latest suggestion before the first classification, for the last month by default', function () {
    agreementReport()->assertOk()
        ->assertJsonPath('data.filters', ['from' => '2026-11-01', 'to' => '2026-11-30', 'timezone' => 'Asia/Kuala_Lumpur'])
        ->assertJsonPath('data.classified', 9)
        ->assertJsonPath('data.sample', 5);
});

it('gives Category, Priority and both agreement as counts and percentages of the sample', function () {
    expect(agreementReport()->json('data.agreement'))->toEqual([
        'category' => ['count' => 3, 'percent' => 60.0],   // a, b, i
        'priority' => ['count' => 3, 'percent' => 60.0],   // a, c, i
        'both' => ['count' => 2, 'percent' => 40.0],       // a, i
    ]);
});

it('counts exclusions by reason, a suggestion at the decision time counting as after it', function () {
    expect(agreementReport()->json('data.excluded'))->toBe([
        'total' => 4, 'no_suggestion' => 1, 'failed_or_unavailable' => 2, 'after_decision' => 1,
    ]);
});

it('reports coverage, the not yet classified and the models compared', function () {
    $report = agreementReport()->json('data');

    expect($report['coverage'])->toEqual(['count' => 5, 'percent' => 55.6])
        ->and($report['not_yet_classified'])->toBe(1)
        ->and($report['models'])->toBe(['model-a', 'model-b']);
});

it('uses the first classification date, so a later reclassification moves nothing', function () {
    $october = agreementReport(['from' => '2026-10-01', 'to' => '2026-10-31'])->json('data');

    expect($october['classified'])->toBe(2)   // assignmentSetup's Complaint and j
        ->and($october['sample'])->toBe(1)
        ->and($october['agreement']['both'])->toEqual(['count' => 1, 'percent' => 100.0]);
});

it('gives no percentages when nothing can be compared', function () {
    agreementReport(['from' => '2026-12-01', 'to' => '2026-12-01'])->assertOk()
        ->assertJsonPath('data.sample', 0)
        ->assertJsonPath('data.agreement.both', ['count' => 0, 'percent' => null])
        ->assertJsonPath('data.coverage', ['count' => 0, 'percent' => null]);
});

it('refuses a range that ends before it starts', function () {
    agreementReport(['from' => '2026-11-30', 'to' => '2026-11-01'])->assertUnprocessable()->assertJsonValidationErrors('to');
});
