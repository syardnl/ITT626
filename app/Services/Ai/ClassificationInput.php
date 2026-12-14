<?php

namespace App\Services\Ai;

use App\Enums\LocationType;
use App\Models\Category;
use App\Models\Complaint;
use App\Models\Location;

/**
 * Everything an AI provider may see about a Complaint (design §10): its words and impact answers,
 * where it is in general terms, and the active Categories. Never the reporter, their Unit number,
 * contact details or photos. Email addresses and phone numbers typed into the text are masked.
 */
final readonly class ClassificationInput
{
    /** @param list<array{id: int, name: string, default_priority: string}> $categories */
    public function __construct(
        public string $title,
        public string $description,
        public string $location,
        public string $urgency,
        public bool $safetyRisk,
        public string $affectedUnits,
        public bool $essentialServiceDown,
        public array $categories,
    ) {}

    public static function fromComplaint(Complaint $complaint): self
    {
        return new self(
            self::mask($complaint->title),
            self::mask($complaint->description),
            self::describe($complaint->location),
            $complaint->urgency->value,
            $complaint->safety_risk,
            $complaint->affected_units->value,
            $complaint->essential_service_down,
            Category::query()->active()->orderBy('id')->get(['id', 'name', 'default_priority'])
                ->map(fn (Category $category) => ['id' => $category->id, 'name' => $category->name, 'default_priority' => $category->default_priority->value])
                ->all(),
        );
    }

    /** @return list<int> */
    public function categoryIds(): array
    {
        return array_column($this->categories, 'id');
    }

    /** A Unit is only "inside a residential unit"; a Common Area keeps its name, which is not personal. */
    private static function describe(Location $location): string
    {
        $block = $location->blockId() ? Location::find($location->blockId())?->name : null;

        return match (true) {
            $location->type === LocationType::Unit => 'Inside a residential unit'.($block ? " in {$block}" : ''),
            $location->isSharedArea() => "{$location->name} (a shared area of the estate)",
            $location->type === LocationType::CommonArea => "{$location->name} (a common area".($block ? " in {$block}" : '').')',
            default => $location->name,
        };
    }

    private static function mask(string $text): string
    {
        $text = preg_replace('/[\w.+-]+@[\w-]+(\.[\w-]+)+/u', '[email removed]', $text);

        // Seven or more digits, allowing spaces, dashes and a leading +: phone numbers, IC numbers.
        return preg_replace('/\+?\d[\d\s-]{5,}\d/u', '[number removed]', $text);
    }
}
