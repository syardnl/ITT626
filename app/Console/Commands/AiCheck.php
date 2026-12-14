<?php

namespace App\Console\Commands;

use App\Models\Category;
use App\Services\Ai\AiFailed;
use App\Services\Ai\AiProvider;
use App\Services\Ai\ClassificationInput;
use App\Services\Ai\SummaryInput;
use App\Services\Reports\ReportBuilder;
use App\Services\Reports\ReportFilters;
use Illuminate\Console\Command;

/**
 * Asks the configured AI provider for one suggestion (a made-up Complaint) and one summary (last
 * month's report), and prints both. Nothing is saved. Use it to check a real API key works (#72).
 */
class AiCheck extends Command
{
    protected $signature = 'ai:check';

    protected $description = 'Ask the configured AI provider for one suggestion and one summary, without saving anything';

    public function handle(AiProvider $provider, ReportBuilder $builder): int
    {
        $name = config('ai.provider');
        if ($name === 'none') {
            $this->error('AI is off (AI_PROVIDER=none). Set AI_PROVIDER=gemini or claude in .env, then run php artisan config:clear.');

            return self::FAILURE;
        }
        $this->info("Provider: {$name}".(isset(config('ai.models')[$name]) ? ', model '.config('ai.models')[$name] : ''));

        $ok = true;
        $this->line('');
        $this->line('<comment>1. Suggestion for a made-up Complaint: "Water leaking from the ceiling near the lift"</comment>');
        try {
            $answer = $provider->suggestClassification(new ClassificationInput(
                'Water leaking from the ceiling near the lift',
                'Water drips from the ceiling in front of lift 1 whenever it rains. The floor is slippery.',
                'Block A lobby (a common area in Block A)', 'medium', true, 'many', false,
                Category::query()->active()->orderBy('id')->get()
                    ->map(fn (Category $category) => ['id' => $category->id, 'name' => $category->name, 'default_priority' => $category->default_priority->value])->all(),
            ));
            $category = Category::find(filter_var($answer->categoryId, FILTER_VALIDATE_INT) ?: 0)?->name ?? "unknown id {$answer->categoryId}";
            $this->line("   Category: {$category}");
            $this->line('   Priority: '.json_encode($answer->priority));
            $this->line("   Why: {$answer->explanation}");
            $this->line("   Model: {$answer->model}");
        } catch (AiFailed $failure) {
            $ok = false;
            $this->error("   Failed: {$failure->getMessage()}");
        }

        $filters = new ReportFilters(...ReportFilters::defaultRange());
        $this->line('');
        $this->line("<comment>2. Summary of the report for {$filters->from} to {$filters->to}</comment>");
        try {
            $answer = $provider->summarizeReport(SummaryInput::fromReport($builder->build($filters)));
            $this->line(wordwrap(trim($answer->text), 100));
            $this->line('   ('.str_word_count($answer->text)." words, model {$answer->model})");
        } catch (AiFailed $failure) {
            $ok = false;
            $this->error("   Failed: {$failure->getMessage()}");
        }

        return $ok ? self::SUCCESS : self::FAILURE;
    }
}
