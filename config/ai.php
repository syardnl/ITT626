<?php

/*
 * AI suggestions and summaries (design §10, ADR 0007). Advisory only: nothing in the workflow
 * reads them. `none` turns AI off; `fake` gives deterministic keyword-based answers for tests and
 * offline demos; `gemini` calls Google's Gemini API; `claude` calls the Anthropic API.
 */
return [
    'provider' => env('AI_PROVIDER', 'none'),

    'models' => [
        'gemini' => env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
        'claude' => env('CLAUDE_MODEL', 'claude-opus-5-5'),
    ],

    // Seconds per attempt; connection errors, rate limits and overloads are retried twice.
    'timeout' => (float) env('AI_TIMEOUT', 30),

    // From Google AI Studio. Never commit it.
    'gemini_api_key' => env('GEMINI_API_KEY'),

    // Leave empty to use an `ant auth login` profile on a developer machine.
    'anthropic_api_key' => env('ANTHROPIC_API_KEY'),
];
