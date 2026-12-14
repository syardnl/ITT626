<?php

namespace App\Models;

use App\Enums\Priority;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An advisory AI Category and Priority for a Complaint (design §10). Only Managers see it, and
 * nothing in the workflow reads it. A Complaint may have several; the latest is shown.
 */
class AiSuggestion extends Model
{
    public const PENDING = 'pending';

    public const SUCCEEDED = 'succeeded';

    public const FAILED = 'failed';

    public const UNAVAILABLE = 'unavailable';

    public const EXPLANATION_LIMIT = 400;

    protected $fillable = ['complaint_id', 'status', 'suggested_category_id', 'suggested_priority', 'explanation', 'model', 'error', 'generated_at'];

    protected function casts(): array
    {
        return ['suggested_priority' => Priority::class, 'generated_at' => 'datetime'];
    }

    public function complaint(): BelongsTo
    {
        return $this->belongsTo(Complaint::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'suggested_category_id');
    }

    public function toApi(): array
    {
        return [
            'status' => $this->status,
            'category' => $this->category ? ['id' => $this->category->id, 'name' => $this->category->name] : null,
            'priority' => $this->suggested_priority?->value,
            'explanation' => $this->explanation,
            'model' => $this->model,
            'generated_at' => $this->generated_at?->utc()->format('Y-m-d\TH:i:s\Z'),
            'error' => $this->status === self::FAILED ? $this->error : null,
        ];
    }
}
