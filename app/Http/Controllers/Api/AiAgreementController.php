<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Reports\ReportFiltersRequest;
use App\Services\Reports\AiAgreement;
use Illuminate\Http\JsonResponse;

/** The AI agreement report (design §10): the date range only; other report filters do not apply. */
class AiAgreementController extends Controller
{
    public function __invoke(ReportFiltersRequest $request, AiAgreement $agreement): JsonResponse
    {
        return response()->json(['data' => $agreement->build($request->filters())]);
    }
}
