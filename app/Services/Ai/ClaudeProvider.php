<?php

namespace App\Services\Ai;

use Anthropic\Client;
use Anthropic\Core\Exceptions\AnthropicException;
use GuzzleHttp\Client as GuzzleClient;
use Psr\Http\Client\ClientInterface;

/**
 * Claude through the official PHP SDK (ADR 0007), with the shared ClassificationPrompt. The answer
 * is constrained by a JSON schema (category id from the active list, one of the four Priorities)
 * and still validated by the caller. Server-side refusal fallbacks let another model answer if
 * this one declines.
 */
class ClaudeProvider implements AiProvider
{
    public const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

    public function __construct(private readonly ?ClientInterface $transporter = null) {}

    public function suggestClassification(ClassificationInput $input): ClassificationAnswer
    {
        try {
            $message = $this->client()->beta->messages->create(
                maxTokens: 4000,
                model: config('ai.models.claude'),
                system: ClassificationPrompt::SYSTEM,
                messages: [['role' => 'user', 'content' => ClassificationPrompt::user($input)]],
                outputConfig: [
                    'effort' => 'low',
                    'format' => [
                        'type' => 'json_schema',
                        'schema' => [
                            'type' => 'object',
                            'properties' => [
                                'category_id' => ['type' => 'integer', 'enum' => $input->categoryIds()],
                                'priority' => ['type' => 'string', 'enum' => ClassificationPrompt::PRIORITIES],
                                'explanation' => ['type' => 'string'],
                            ],
                            'required' => ['category_id', 'priority', 'explanation'],
                            'additionalProperties' => false,
                        ],
                    ],
                ],
                fallbacks: 'default',
                betas: [self::FALLBACK_BETA],
            );
        } catch (AnthropicException $exception) {
            throw new AiFailed('The AI service could not be reached ('.class_basename($exception).').', previous: $exception);
        }

        if ($message->stopReason !== 'end_turn') {
            throw new AiFailed("The AI gave no answer (stopped: {$message->stopReason}).");
        }
        $text = collect($message->content)->firstWhere('type', 'text')?->text;
        $answer = is_string($text) ? json_decode($text, true) : null;
        if (! is_array($answer)) {
            throw new AiFailed('The AI answer was not valid JSON.');
        }

        return new ClassificationAnswer($answer['category_id'] ?? null, $answer['priority'] ?? null, $answer['explanation'] ?? null, $message->model);
    }

    private function client(): Client
    {
        return new Client(
            apiKey: config('ai.anthropic_api_key') ?: null,
            requestOptions: [
                'transporter' => $this->transporter ?? new GuzzleClient(['timeout' => config('ai.timeout')]),
                'maxRetries' => 2,
            ],
        );
    }
}
