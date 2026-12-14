<?php

namespace App\Services\Reports;

use App\Models\AiSuggestion;
use App\Models\ClassificationChange;
use App\Models\Complaint;

/**
 * How often the AI Suggestion matched the Manager's decision (design §10, stories 27–30), computed
 * on read. The sample is Complaints whose first classification falls in the range; each is compared
 * with the latest succeeded suggestion generated before that classification. It is agreement with
 * Manager decisions, not verified accuracy.
 */
class AiAgreement
{
    public const EXCLUSIONS = ['no_suggestion', 'failed_or_unavailable', 'after_decision'];

    public function build(ReportFilters $filters): array
    {
        // The first classification of each Complaint: the decision the suggestion was meant to inform.
        $firsts = ClassificationChange::query()
            ->whereIn('id', ClassificationChange::query()->selectRaw('MIN(id)')->groupBy('complaint_id'))
            ->where('created_at', '>=', $filters->startUtc())
            ->where('created_at', '<', $filters->endUtc())
            ->get(['id', 'complaint_id', 'to_category_id', 'to_priority', 'created_at']);

        $suggestions = AiSuggestion::query()->whereIn('complaint_id', $firsts->pluck('complaint_id'))
            ->orderBy('id')->get()->groupBy('complaint_id');

        $excluded = array_fill_keys(self::EXCLUSIONS, 0);
        $compared = collect();
        foreach ($firsts as $decision) {
            $rows = $suggestions->get($decision->complaint_id, collect());
            $succeeded = $rows->where('status', AiSuggestion::SUCCEEDED);
            $usable = $succeeded->filter(fn (AiSuggestion $suggestion) => $suggestion->generated_at < $decision->created_at)->last();

            match (true) {
                $usable !== null => $compared->push([
                    'category' => $usable->suggested_category_id === $decision->to_category_id,
                    'priority' => $usable->suggested_priority === $decision->to_priority,
                    'model' => $usable->model,
                ]),
                $succeeded->isNotEmpty() => $excluded['after_decision']++,
                $rows->isNotEmpty() => $excluded['failed_or_unavailable']++,
                default => $excluded['no_suggestion']++,
            };
        }

        $sample = $compared->count();
        $classified = $firsts->count();

        return [
            'filters' => ['from' => $filters->from, 'to' => $filters->to, 'timezone' => ReportFilters::timezone()],
            'classified' => $classified,
            'sample' => $sample,
            'agreement' => [
                'category' => self::share($compared->where('category', true)->count(), $sample),
                'priority' => self::share($compared->where('priority', true)->count(), $sample),
                'both' => self::share($compared->filter(fn (array $row) => $row['category'] && $row['priority'])->count(), $sample),
            ],
            'excluded' => ['total' => array_sum($excluded), ...$excluded],
            // Share of classified Complaints that had a usable suggestion in time.
            'coverage' => self::share($sample, $classified),
            // Reported in the range but nobody has classified them yet: not part of the sample.
            'not_yet_classified' => Complaint::query()
                ->where('created_at', '>=', $filters->startUtc())->where('created_at', '<', $filters->endUtc())
                ->whereDoesntHave('classificationChanges')->count(),
            'models' => $compared->pluck('model')->filter()->unique()->sort()->values()->all(),
        ];
    }

    /** @return array{count: int, percent: ?float} percent to one decimal place; null when the base is zero */
    private static function share(int $count, int $of): array
    {
        return ['count' => $count, 'percent' => $of === 0 ? null : round($count * 100 / $of, 1)];
    }
}
