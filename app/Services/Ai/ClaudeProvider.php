<?php

namespace App\Services\Ai;

use Anthropic\Client;
use Anthropic\Core\Exceptions\AnthropicException;
use GuzzleHttp\Client as GuzzleClient;
use Psr\Http\Client\ClientInterface;

/**
 * Claude through the official PHP SDK (ADR 0007), with the shared prompts. A suggestion is
 * constrained by a JSON schema (category id from the active list, one of the four Priorities) and
 * still validated by the caller. Server-side refusal fallbacks let another model answer if this
 * one declines.
 */
class ClaudeProvider implements AiProvider
{
    public const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

    public function __construct(private readonly ?ClientInterface $transporter = null) {}

    public function suggestClassification(ClassificationInput $input): ClassificationAnswer
    {
        [$text, $model] = $this->ask(ClassificationPrompt::SYSTEM, ClassificationPrompt::user($input), [
            'type' => 'object',
            'properties' => [
                'category_id' => ['type' => 'integer', 'enum' => $input->categoryIds()],
                'priority' => ['type' => 'string', 'enum' => ClassificationPrompt::PRIORITIES],
                'explanation' => ['type' => 'string'],
            ],
            'required' => ['category_id', 'priority', 'explanation'],
            'additionalProperties' => false,
        ]);
        $answer = json_decode($text, true);
        if (! is_array($answer)) {
            throw new AiFailed('The AI answer was not valid JSON.');
        }

        return new ClassificationAnswer($answer['category_id'] ?? null, $answer['priority'] ?? null, $answer['explanation'] ?? null, $model);
    }

    public function summarizeReport(SummaryInput $input): SummaryAnswer
    {
        [$text, $model] = $this->ask(SummaryPrompt::SYSTEM, SummaryPrompt::user($input));

        return new SummaryAnswer($text, $model);
    }

    /**
     * @param  ?array<string, mixed>  $schema  JSON schema the answer must follow; null for prose
     * @return array{0: string, 1: string} the answer's text and the model that wrote it
     */
    private function ask(string $system, string $user, ?array $schema = null): array
    {
        try {
            $message = $this->client()->beta->messages->create(
                maxTokens: 4000,
                model: config('ai.models.claude'),
                system: $system,
                messages: [['role' => 'user', 'content' => $user]],
                outputConfig: ['effort' => 'low', ...($schema ? ['format' => ['type' => 'json_schema', 'schema' => $schema]] : [])],
                fallbacks: 'default',
                betas: [self::FALLBACK_BETA],
            );
        } catch (AnthropicException $exception) {
            throw new AiFailed('The AI service could not be reached ('.class_basename($exception).').', previous: $exception);
        }

        if ($message->stopReason !== 'end_turn') {
            throw new AiFailed("The AI gave no answer (stopped: {$message->stopReason}).");
        }
        $text = collect($message->content)->where('type', 'text')->pluck('text')->implode('');

        return [$text, $message->model];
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
