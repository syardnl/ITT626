<?php

namespace App\Services\Ai;

/** A provider's raw answer, before validation against active Categories and the four Priorities. */
final readonly class ClassificationAnswer
{
    public function __construct(
        public mixed $categoryId,
        public mixed $priority,
        public mixed $explanation,
        public string $model,
    ) {}
}
