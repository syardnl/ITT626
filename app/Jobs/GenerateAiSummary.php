<?php

namespace App\Jobs;

use App\Models\AiSummary;
use App\Services\Ai\AiFailed;
use App\Services\Ai\AiProvider;
use App\Services\Ai\SummaryInput;
use App\Services\Reports\ReportBuilder;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Str;
use Throwable;

/**
 * Builds the report for the summary's filters, sends only its aggregated numbers to the AI
 * provider and stores the text. The numbers sent are kept with the summary, so anyone can check
 * what it was based on. Whatever goes wrong is stored on the summary. The provider retries
 * connection errors itself, so the job runs once.
 */
class GenerateAiSummary implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 150;

    public function __construct(public AiSummary $summary) {}

    public function handle(ReportBuilder $builder, AiProvider $provider): void
    {
        $summary = $this->summary;
        if ($summary->status !== AiSummary::PENDING) {
            return;
        }

        try {
            $input = SummaryInput::fromReport($builder->build($summary->reportFilters()));
            $summary->update(['report' => $input->data]);
            $answer = $provider->summarizeReport($input);

            $text = trim($answer->text);
            if ($text === '') {
                throw new AiFailed('The AI returned an empty summary.');
            }
            $summary->update([
                'status' => AiSummary::SUCCEEDED,
                'text' => Str::limit($text, AiSummary::TEXT_LIMIT - 1, '…'),
                'model' => Str::limit($answer->model, 100, ''),
                'generated_at' => now(),
                'error' => null,
            ]);
        } catch (Throwable $exception) {
            report($exception);
            $summary->update([
                'status' => AiSummary::FAILED,
                'error' => $exception instanceof AiFailed ? Str::limit($exception->getMessage(), 300, '') : 'The AI summary could not be written.',
                'generated_at' => now(),
            ]);
        }
    }
}
