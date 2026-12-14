<?php

namespace App\Models;

use App\Services\Reports\ReportFilters;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An AI-written management summary of the operations report for one set of filters (design §10).
 * Built only from the report's aggregated numbers; labelled AI-generated for a Manager to review.
 */
class AiSummary extends Model
{
    public const PENDING = 'pending';

    public const SUCCEEDED = 'succeeded';

    public const FAILED = 'failed';

    public const UNAVAILABLE = 'unavailable';

    public const TEXT_LIMIT = 4000;

    protected $fillable = ['requested_by', 'filters', 'filters_key', 'report', 'status', 'text', 'model', 'error', 'generated_at'];

    protected function casts(): array
    {
        return ['filters' => 'array', 'report' => 'array', 'generated_at' => 'datetime'];
    }

    public static function keyFor(ReportFilters $filters): string
    {
        return sha1(json_encode($filters->toArray()));
    }

    /** The latest summary asked for with exactly these filters, by any Manager. */
    public function scopeLatestFor(Builder $query, ReportFilters $filters): void
    {
        $query->where('filters_key', self::keyFor($filters))->latest('id');
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function reportFilters(): ReportFilters
    {
        return ReportFilters::fromArray($this->filters);
    }

    public function toApi(): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'filters' => $this->filters,
            'text' => $this->status === self::SUCCEEDED ? $this->text : null,
            'model' => $this->model,
            'requested_by' => ['id' => $this->requester->id, 'name' => $this->requester->name],
            'requested_at' => $this->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
            'generated_at' => $this->generated_at?->utc()->format('Y-m-d\TH:i:s\Z'),
            'error' => $this->status === self::FAILED ? $this->error : null,
        ];
    }
}
