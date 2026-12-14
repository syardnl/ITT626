<?php

namespace App\Services\Ai;

/**
 * Where advisory AI answers come from (design §10). Implementations return raw answers; callers
 * validate them. Any failure is thrown as an exception and never reaches the Complaint workflow.
 */
interface AiProvider
{
    /** @throws AiFailed */
    public function suggestClassification(ClassificationInput $input): ClassificationAnswer;

    /** @throws AiFailed */
    public function summarizeReport(SummaryInput $input): SummaryAnswer;
}
