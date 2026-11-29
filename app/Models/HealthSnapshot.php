<?php

namespace App\Models;

use App\Services\Locations\LocationGroups;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One day's Health Score for a Block, or for the Shared Areas when block_id is null (design §6.5).
 * A null score means insufficient data: no Complaints in the window.
 */
class HealthSnapshot extends Model
{
    public const SHARED_AREAS = LocationGroups::SHARED_AREAS;

    protected $fillable = ['group_key', 'block_id', 'snapshot_date', 'score', 'components', 'formula_version'];

    protected function casts(): array
    {
        return [
            'snapshot_date' => 'date',
            'score' => 'float',
            'components' => 'array',
            'formula_version' => 'integer',
        ];
    }

    public static function groupKey(?int $blockId): string
    {
        return LocationGroups::keyFor($blockId);
    }

    public function block(): BelongsTo
    {
        return $this->belongsTo(Location::class, 'block_id');
    }
}
