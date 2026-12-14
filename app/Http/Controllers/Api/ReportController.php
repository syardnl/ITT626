<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Reports\ReportFiltersRequest;
use App\Services\Reports\ReportBuilder;
use Illuminate\Http\JsonResponse;

/** The Manager's operations report preview (design §11). */
class ReportController extends Controller
{
    public function __invoke(ReportFiltersRequest $request, ReportBuilder $builder): JsonResponse
    {
        return response()->json(['data' => $builder->build($request->filters())]);
    }
}
