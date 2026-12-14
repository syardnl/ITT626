<?php

namespace App\Services\Ai;

/** A provider's summary text, before the caller trims and checks it. */
final readonly class SummaryAnswer
{
    public function __construct(public string $text, public string $model) {}
}
