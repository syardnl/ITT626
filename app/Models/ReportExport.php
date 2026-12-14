<?php

namespace App\Models;

use App\Services\Reports\ReportFilters;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A PDF or Excel file of an operations report (design §11), generated in the background and kept
 * on the private reports disk. Only the Manager who asked for it may download it.
 */
class ReportExport extends Model
{
    public const DISK = 'reports';

    public const FORMATS = ['pdf', 'xlsx'];

    public const QUEUED = 'queued';

    public const RUNNING = 'running';

    public const READY = 'ready';

    public const FAILED = 'failed';

    protected $fillable = ['user_id', 'format', 'filters', 'status', 'path', 'generated_at', 'error'];

    protected function casts(): array
    {
        return ['filters' => 'array', 'generated_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function reportFilters(): ReportFilters
    {
        return ReportFilters::fromArray($this->filters);
    }

    /** The name the download is saved as, e.g. operations-report-2026-11-01-to-2026-11-30.pdf */
    public function downloadName(): string
    {
        return "operations-report-{$this->filters['from']}-to-{$this->filters['to']}.{$this->format}";
    }

    public function toApi(): array
    {
        return [
            'id' => $this->id,
            'format' => $this->format,
            'filters' => $this->filters,
            'status' => $this->status,
            'error' => $this->status === self::FAILED ? $this->error : null,
            'file_name' => $this->downloadName(),
            'created_at' => $this->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
            'generated_at' => $this->generated_at?->utc()->format('Y-m-d\TH:i:s\Z'),
        ];
    }
}
