<?php

namespace App\Services\Health;

/**
 * Health Score formula v1 (design §6.5): 100 less five penalties, each capped at 20, clamped to
 * 0–100. A ratio with nothing to measure counts as zero; no Complaints at all is insufficient data.
 */
final class HealthFormula
{
    public const VERSION = 1;

    public const CAP = 20;

    /** Hours of average repair time that reach the full resolution penalty. */
    public const RESOLUTION_HOURS_AT_CAP = 72;

    /**
     * @param  list<float>  $repairHours  the duration of each completed repair
     * @return array{score: ?float, components: array<string, mixed>}
     */
    public static function score(int $complaints, int $critical, int $activeRecurring, array $repairHours, int $breached): array
    {
        $averageHours = $repairHours === [] ? null : array_sum($repairHours) / count($repairHours);

        $penalties = [
            'volume' => min(self::CAP, $complaints),
            'critical' => min(self::CAP, 5 * $critical),
            'recurring' => min(self::CAP, 5 * $activeRecurring),
            'resolution' => $averageHours === null ? 0 : min(self::CAP, self::CAP * $averageHours / self::RESOLUTION_HOURS_AT_CAP),
            'breach' => $complaints === 0 ? 0 : min(self::CAP, self::CAP * $breached / $complaints),
        ];
        $penalties = array_map(fn ($penalty) => round((float) $penalty, 2), $penalties);

        return [
            'score' => $complaints === 0 ? null : round(max(0, min(100, 100 - array_sum($penalties))), 2),
            'components' => [
                'complaints' => $complaints,
                'critical_complaints' => $critical,
                'active_recurring_problems' => $activeRecurring,
                'completed_repairs' => count($repairHours),
                'average_resolution_hours' => $averageHours === null ? null : round($averageHours, 2),
                'breached_complaints' => $breached,
                'penalties' => $penalties,
            ],
        ];
    }
}
