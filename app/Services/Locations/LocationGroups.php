<?php

namespace App\Services\Locations;

use App\Enums\LocationType;
use App\Models\Location;

/**
 * Which reporting group each Location counts toward (design §6.5): the Block it is or sits in
 * (its Floors, Units and Common Areas), or the Shared Areas for a Common Area on the Property.
 * Each Location belongs to exactly one group, so nothing is counted twice.
 */
final class LocationGroups
{
    public const SHARED_AREAS = 'shared';

    public const NONE = 'none';

    public static function keyFor(?int $blockId): string
    {
        return $blockId === null ? self::SHARED_AREAS : "block:{$blockId}";
    }

    /** @return ?int the Block id in a key, or null for the Shared Areas */
    public static function blockIdOf(string $key): ?int
    {
        return $key === self::SHARED_AREAS ? null : (int) substr($key, strlen('block:'));
    }

    /**
     * Each Location's group key, from one read of the tree.
     *
     * @return array<int, string>
     */
    public static function ofEachLocation(): array
    {
        $locations = Location::query()->get(['id', 'parent_id', 'type'])->keyBy('id');
        $groups = [];

        foreach ($locations as $location) {
            $node = $location;
            while ($node && $node->type !== LocationType::Block && $node->parent_id !== null) {
                $node = $locations->get($node->parent_id);
            }

            $groups[$location->id] = match (true) {
                $node?->type === LocationType::Block => self::keyFor($node->id),
                $location->isSharedArea() => self::SHARED_AREAS,
                default => self::NONE,
            };
        }

        return $groups;
    }
}
