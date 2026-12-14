<?php

namespace App\Providers;

use App\Services\Ai\AiProvider;
use App\Services\Ai\ClaudeProvider;
use App\Services\Ai\FakeProvider;
use App\Services\Ai\GeminiProvider;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // AI_PROVIDER=none never reaches here: suggestions are marked unavailable without a job.
        $this->app->bind(AiProvider::class, fn ($app) => match (config('ai.provider')) {
            'gemini' => $app->make(GeminiProvider::class),
            'claude' => $app->make(ClaudeProvider::class),
            default => $app->make(FakeProvider::class),
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}
