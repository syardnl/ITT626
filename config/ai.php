<?php

/*
 * AI suggestions and summaries (design §10, ADR 0007). Advisory only: nothing in the workflow
 * reads them. `none` turns AI off; `fake` gives deterministic keyword-based answers for tests and
 * offline demos; `claude` calls the Anthropic API.
 */
return [
    'provider' => env('AI_PROVIDER', 'none'),

    'model' => env('AI_MODEL', 'claude-opus-5-5'),

    // Seconds per attempt; the SDK retries connection errors, rate limits and overloads twice.
    'timeout' => (float) env('AI_TIMEOUT', 30),

    // Leave empty to use an `ant auth login` profile on a developer machine.
    'anthropic_api_key' => env('ANTHROPIC_API_KEY'),
];
