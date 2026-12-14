<?php

namespace App\Services\Ai;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Gemini through Google's Interactions REST API (ADR 0007), with the shared ClassificationPrompt.
 * The answer is constrained by a JSON schema and still validated by the caller. Requests are not
 * stored by Google (`store: false`); thinking is kept minimal, which suits a short classification.
 */
class GeminiProvider implements AiProvider
{
    public const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

    public function suggestClassification(ClassificationInput $input): ClassificationAnswer
    {
        $model = config('ai.models.gemini');
        $key = config('ai.gemini_api_key');
        if (! $key) {
            throw new AiFailed('No Gemini API key is set.');
        }

        try {
            $response = Http::withHeaders(['x-goog-api-key' => $key])
                ->acceptJson()
                ->timeout((int) config('ai.timeout'))
                // Two more tries for a dropped connection, a rate limit or a server error.
                ->retry(3, 1000, fn ($exception) => $exception instanceof ConnectionException
                    || ($exception instanceof RequestException && in_array($exception->response->status(), [429, 500, 502, 503, 504], true)), throw: false)
                ->post(self::ENDPOINT, [
                    'model' => $model,
                    'system_instruction' => ClassificationPrompt::SYSTEM,
                    'input' => ClassificationPrompt::user($input),
                    'store' => false,
                    'generation_config' => ['thinking_level' => 'minimal'],
                    'response_format' => [
                        'type' => 'text',
                        'mime_type' => 'application/json',
                        'schema' => [
                            'type' => 'object',
                            'properties' => [
                                // Strings, because enum is documented for strings; the caller checks the id.
                                'category_id' => ['type' => 'string', 'enum' => array_map('strval', $input->categoryIds())],
                                'priority' => ['type' => 'string', 'enum' => ClassificationPrompt::PRIORITIES],
                                'explanation' => ['type' => 'string'],
                            ],
                            'required' => ['category_id', 'priority', 'explanation'],
                        ],
                    ],
                ]);
        } catch (ConnectionException $exception) {
            throw new AiFailed('The AI service could not be reached (no connection).', previous: $exception);
        }

        return $this->answerFrom($response, $model);
    }

    private function answerFrom(Response $response, string $model): ClassificationAnswer
    {
        if ($response->failed()) {
            throw new AiFailed("The AI service could not be reached (HTTP {$response->status()}).");
        }
        $status = $response->json('status');
        if ($status !== 'completed') {
            throw new AiFailed('The AI gave no answer (status: '.(is_string($status) ? $status : 'unknown').').');
        }

        $text = collect($response->json('steps') ?? [])
            ->where('type', 'model_output')
            ->flatMap(fn ($step) => $step['content'] ?? [])
            ->where('type', 'text')
            ->pluck('text')
            ->implode('');
        $answer = json_decode($text, true);
        if (! is_array($answer)) {
            throw new AiFailed('The AI answer was not valid JSON.');
        }

        return new ClassificationAnswer(
            $answer['category_id'] ?? null,
            $answer['priority'] ?? null,
            $answer['explanation'] ?? null,
            is_string($response->json('model')) ? $response->json('model') : $model,
        );
    }
}
