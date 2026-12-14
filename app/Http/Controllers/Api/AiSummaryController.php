<?php

namespace App\Http\Controllers\Api;

use App\Enums\AuditAction;
use App\Http\Controllers\Controller;
use App\Http\Requests\Reports\ReportFiltersRequest;
use App\Jobs\GenerateAiSummary;
use App\Models\AiSummary;
use App\Services\Audit\AuditTrail;
use Illuminate\Http\JsonResponse;

/**
 * The AI management summary of the report in view (design §10, stories 23–26). Asking writes a
 * new one in the background; the latest for the same filters is shown to every Manager.
 */
class AiSummaryController extends Controller
{
    public function store(ReportFiltersRequest $request, AuditTrail $audit): JsonResponse
    {
        $filters = $request->filters();
        $off = config('ai.provider') === 'none';
        $summary = AiSummary::create([
            'requested_by' => $request->user()->id,
            'filters' => $filters->toArray(),
            'filters_key' => AiSummary::keyFor($filters),
            'status' => $off ? AiSummary::UNAVAILABLE : AiSummary::PENDING,
        ]);
        $audit->record(AuditAction::AiSummaryRequested, $summary, metadata: ['filters' => $summary->filters]);
        if (! $off) {
            GenerateAiSummary::dispatch($summary);
        }

        return response()->json(['data' => $summary->refresh()->load('requester')->toApi()], 202);
    }

    public function show(ReportFiltersRequest $request): JsonResponse
    {
        $summary = AiSummary::query()->latestFor($request->filters())->with('requester')->first();

        return response()->json(['data' => $summary?->toApi()]);
    }
}
