<?php

namespace App\Http\Controllers\Api;

use App\Enums\AuditAction;
use App\Http\Controllers\Controller;
use App\Http\Requests\Reports\StoreReportExportRequest;
use App\Jobs\GenerateReportExport;
use App\Models\ReportExport;
use App\Services\Audit\AuditTrail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * PDF and Excel exports of the operations report (design §11). Each Manager sees and downloads only
 * their own exports; anyone else's is concealed as 404.
 */
class ReportExportController extends Controller
{
    public const LIST_SIZE = 20;

    public function store(StoreReportExportRequest $request, AuditTrail $audit): JsonResponse
    {
        $export = ReportExport::create([
            'user_id' => $request->user()->id,
            'format' => $request->fileFormat(),
            'filters' => $request->filters()->toArray(),
            'status' => ReportExport::QUEUED,
        ]);
        $audit->record(AuditAction::ReportExportRequested, $export, metadata: ['format' => $export->format, 'filters' => $export->filters]);
        GenerateReportExport::dispatch($export);

        return response()->json(['data' => $export->refresh()->toApi()], 202);
    }

    public function index(Request $request): JsonResponse
    {
        $exports = ReportExport::query()->whereBelongsTo($request->user())->latest()->latest('id')->limit(self::LIST_SIZE)->get();

        return response()->json(['data' => $exports->map->toApi()->all()]);
    }

    public function show(Request $request, int $export): JsonResponse
    {
        return response()->json(['data' => $this->own($request, $export)->toApi()]);
    }

    public function download(Request $request, int $export): StreamedResponse
    {
        $export = $this->own($request, $export);
        abort_unless($export->status === ReportExport::READY && Storage::disk(ReportExport::DISK)->exists($export->path), 404);

        return Storage::disk(ReportExport::DISK)->download($export->path, $export->downloadName(), [
            'Content-Type' => $export->format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function own(Request $request, int $id): ReportExport
    {
        return ReportExport::query()->whereBelongsTo($request->user())->findOrFail($id);
    }
}
