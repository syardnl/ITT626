<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Dashboard\DashboardFigures;
use Illuminate\Http\JsonResponse;

/** The office dashboard: the Manager's home page, read-only for the Administrator. */
class DashboardController extends Controller
{
    public function __invoke(DashboardFigures $figures): JsonResponse
    {
        return response()->json(['data' => $figures->all()]);
    }
}
