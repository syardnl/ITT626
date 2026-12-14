<?php

namespace App\Jobs;

use App\Models\ReportExport;
use App\Services\Reports\ReportBuilder;
use App\Services\Reports\ReportFiles;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Builds an export's report with the same ReportBuilder as the preview and stores the file under a
 * random name on the private reports disk. A failure is stored on the export, never thrown back at
 * the Manager's request, so they see "failed" and can ask again.
 */
class GenerateReportExport implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 120;

    public function __construct(public ReportExport $export) {}

    public function handle(ReportBuilder $builder, ReportFiles $files): void
    {
        $export = $this->export;
        if ($export->status !== ReportExport::QUEUED) {
            return;
        }
        $export->update(['status' => ReportExport::RUNNING]);

        try {
            $report = $builder->build($export->reportFilters());
            $bytes = $files->render($export->format, $report, $export->user->name);
            $path = Str::random(40).'.'.$export->format;
            Storage::disk(ReportExport::DISK)->put($path, $bytes);

            $export->update(['status' => ReportExport::READY, 'path' => $path, 'generated_at' => now(), 'error' => null]);
        } catch (Throwable $exception) {
            report($exception);
            $export->update(['status' => ReportExport::FAILED, 'error' => 'The file could not be generated. Try again, or narrow the report.']);
        }
    }
}
