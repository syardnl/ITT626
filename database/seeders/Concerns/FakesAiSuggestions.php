<?php

namespace Database\Seeders\Concerns;

use App\Jobs\SuggestComplaintClassification;
use App\Models\AiSuggestion;
use App\Models\Complaint;
use App\Services\Ai\FakeProvider;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Date;

/**
 * Demo AI Suggestions come from the FakeProvider only, so seeding never calls a real AI service:
 * DemoSeeder submits with AI off (each suggestion "unavailable"), and this turns those into fake
 * suggestions made at the given time. One already made is left alone, so a re-run changes nothing.
 */
trait FakesAiSuggestions
{
    protected function fakeSuggestion(Complaint $complaint, CarbonInterface $at, bool $fail = false): void
    {
        $suggestion = $complaint->latestAiSuggestion()->first();
        if ($suggestion === null || $suggestion->status !== AiSuggestion::UNAVAILABLE) {
            return;
        }

        $was = Date::hasTestNow() ? Date::now() : null;
        Date::setTestNow($at);
        try {
            if ($fail) {
                $suggestion->update(['status' => AiSuggestion::FAILED, 'error' => 'The AI service could not be reached (demo).', 'generated_at' => now()]);

                return;
            }
            $suggestion->update(['status' => AiSuggestion::PENDING]);
            (new SuggestComplaintClassification($suggestion))->handle(new FakeProvider);
        } finally {
            Date::setTestNow($was);
        }
    }
}
