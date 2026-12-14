<?php

namespace Database\Seeders;

use App\Jobs\GenerateAiSummary;
use App\Models\AiSuggestion;
use App\Models\AiSummary;
use App\Models\User;
use App\Services\Ai\FakeProvider;
use App\Services\Reports\ReportBuilder;
use App\Services\Reports\ReportFilters;
use Database\Seeders\Concerns\FakesAiSuggestions;
use Illuminate\Database\Seeder;

/**
 * Phase 5 demo AI data, all from the FakeProvider (#72): a suggestion for every demo Complaint still
 * without one, made a minute after it was reported, and an AI Summary of last month's report for the
 * dashboard. Nothing is added on a re-run. Called last by DemoSeeder.
 */
class DemoAiSeeder extends Seeder
{
    use FakesAiSuggestions;

    public function run(ReportBuilder $builder): void
    {
        AiSuggestion::query()->where('status', AiSuggestion::UNAVAILABLE)
            ->whereHas('complaint.reporter', fn ($reporter) => $reporter->where('email', 'like', '%@demo.test'))
            ->with('complaint')->orderBy('id')->get()
            ->each(fn (AiSuggestion $suggestion) => $this->fakeSuggestion($suggestion->complaint, $suggestion->complaint->created_at->addMinute()));

        $filters = new ReportFilters(...ReportFilters::defaultRange());
        if (AiSummary::query()->latestFor($filters)->exists()) {
            return;
        }
        $summary = AiSummary::create([
            'requested_by' => User::where('email', 'manager@demo.test')->firstOrFail()->id,
            'filters' => $filters->toArray(),
            'filters_key' => AiSummary::keyFor($filters),
            'status' => AiSummary::PENDING,
        ]);
        (new GenerateAiSummary($summary))->handle($builder, new FakeProvider);
    }
}
