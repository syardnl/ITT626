<?php

namespace App\Services\Ai;

use App\Models\Category;

/**
 * A stand-in for Claude with fixed keyword rules: used by tests and for a demo without an API
 * key. The answer is deterministic, so the same Complaint always gets the same suggestion.
 */
class FakeProvider implements AiProvider
{
    public const MODEL = 'fake-keywords-v1';

    /** Category key => words that point to it, checked in this order. */
    private const KEYWORDS = [
        'fire_safety' => ['fire', 'smoke', 'alarm', 'extinguisher', 'sprinkler'],
        'lift' => ['lift', 'elevator'],
        'plumbing' => ['leak', 'pipe', 'water', 'tap', 'drain', 'flood', 'toilet'],
        'electrical' => ['power', 'electric', 'socket', 'wiring', 'trip', 'switch'],
        'lighting' => ['light', 'lamp', 'bulb', 'dark'],
        'security' => ['gate', 'door access', 'cctv', 'guard', 'card'],
        'sanitation' => ['rubbish', 'garbage', 'smell', 'pest', 'cockroach', 'rat'],
        'structural' => ['crack', 'ceiling', 'wall', 'tile', 'roof'],
        'landscaping' => ['tree', 'grass', 'garden', 'plant'],
        'facilities' => ['pool', 'gym', 'playground', 'hall', 'bbq'],
    ];

    public function suggestClassification(ClassificationInput $input): ClassificationAnswer
    {
        $text = mb_strtolower("{$input->title} {$input->description}");
        $key = collect(self::KEYWORDS)->search(fn (array $words) => collect($words)->contains(fn (string $word) => str_contains($text, $word))) ?: 'facilities';
        $category = Category::query()->where('key', $key)->first();

        $priority = match (true) {
            $input->safetyRisk || $input->urgency === 'critical' => 'critical',
            $input->essentialServiceDown || $input->urgency === 'high' => 'high',
            $input->urgency === 'medium' || $input->affectedUnits !== 'one' => 'medium',
            default => 'low',
        };

        return new ClassificationAnswer(
            $category?->id,
            $priority,
            "Keyword match suggests {$category?->name}; urgency, safety and service answers suggest {$priority}.",
            self::MODEL,
        );
    }

    /** A fixed template filled with the report's numbers. */
    public function summarizeReport(SummaryInput $input): SummaryAnswer
    {
        $data = $input->data;
        $scope = $data['scope'];
        $sla = $data['sla_compliance_percent']['resolution']['rate'];
        $busiest = $data['by_category'][0]['name'] ?? null;

        return new SummaryAnswer(implode(' ', array_filter([
            "From {$scope['from']} to {$scope['to']} ({$scope['location']}, {$scope['category']}, {$scope['technician']}),",
            "{$data['complaints']['reported']} Complaints were reported and {$data['complaints']['open']} are still open.",
            $busiest ? "The most common Category was {$busiest}." : null,
            $sla === null ? 'No resolution deadline fell due, so SLA compliance cannot be judged yet.' : "{$sla}% of repairs due were resolved on time.",
            "Approved maintenance cost was {$data['maintenance_cost']['currency']} {$data['maintenance_cost']['total']},",
            "and {$data['recurring_problems']['raised']} recurring problems were raised.",
        ])), self::MODEL);
    }
}
