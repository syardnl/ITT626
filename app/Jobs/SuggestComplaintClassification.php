<?php

namespace App\Jobs;

use App\Enums\Priority;
use App\Models\AiSuggestion;
use App\Models\Category;
use App\Services\Ai\AiFailed;
use App\Services\Ai\AiProvider;
use App\Services\Ai\ClassificationInput;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Str;
use Throwable;

/**
 * Asks the AI provider for a Category and Priority after a Complaint is submitted, and stores the
 * answer only if the Category is active and the Priority is one of the four. Whatever goes wrong
 * is stored on the suggestion; it never touches the Complaint. The SDK itself retries connection
 * errors, rate limits and overloads, so the job runs once.
 */
class SuggestComplaintClassification implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 150;

    public function __construct(public AiSuggestion $suggestion) {}

    public function handle(AiProvider $provider): void
    {
        $suggestion = $this->suggestion;
        if ($suggestion->status !== AiSuggestion::PENDING) {
            return;
        }

        try {
            $input = ClassificationInput::fromComplaint($suggestion->complaint);
            $answer = $provider->suggestClassification($input);
            $suggestion->model = Str::limit($answer->model, 100, '');

            $categoryId = filter_var($answer->categoryId, FILTER_VALIDATE_INT);
            if ($categoryId === false || ! Category::query()->active()->whereKey($categoryId)->exists()) {
                throw new AiFailed('The AI suggested a Category that is not active.');
            }
            $priority = is_string($answer->priority) ? Priority::tryFrom($answer->priority) : null;
            if ($priority === null) {
                throw new AiFailed('The AI suggested a Priority that does not exist.');
            }
            $explanation = is_string($answer->explanation) ? trim($answer->explanation) : '';

            $suggestion->fill([
                'status' => AiSuggestion::SUCCEEDED,
                'suggested_category_id' => $categoryId,
                'suggested_priority' => $priority,
                'explanation' => $explanation === '' ? null : Str::limit($explanation, AiSuggestion::EXPLANATION_LIMIT - 1, '…'),
                'generated_at' => now(),
                'error' => null,
            ])->save();
        } catch (Throwable $exception) {
            report($exception);
            $suggestion->fill([
                'status' => AiSuggestion::FAILED,
                'error' => $exception instanceof AiFailed ? Str::limit($exception->getMessage(), 300, '') : 'The AI suggestion could not be made.',
                'generated_at' => now(),
            ])->save();
        }
    }
}
