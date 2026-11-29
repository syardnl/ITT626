<?php

namespace Database\Seeders;

use App\Enums\AffectedUnits;
use App\Enums\Urgency;
use App\Models\User;
use App\Services\Complaints\ComplaintIntake;
use App\Services\Health\HealthCalculation;
use App\Services\Recurring\RecurringDetection;
use Database\Seeders\Concerns\SubmitsSampleComplaints;
use Illuminate\Database\Seeder;

/**
 * Phase 4 demo data. The second demo Resident reports Block A lift 2 three times through
 * ComplaintIntake, enough for a Recurring Problem, and the nightly jobs then run once: recurring
 * detection raises the flag and the Health calculation stores today's snapshots. Nothing is
 * back-dated: every Complaint has the SLA deadlines its submission gave it. A re-run finds the
 * Complaints by their Idempotency-Keys, updates the same flag and overwrites today's snapshots.
 * Called by DemoSeeder after the other demo Complaints exist.
 */
class DemoMonitoringSeeder extends Seeder
{
    use SubmitsSampleComplaints;

    private const LIFT_REPORTS = [
        ['demo-recurring-lift-1', 'Lift 2 doors close too fast', 'The doors of lift 2 snap shut before people can get in. They caught a child\'s bag this morning.'],
        ['demo-recurring-lift-2', 'Lift 2 stops between floors', 'Lift 2 stopped between floors 1 and 2 for a few minutes before moving again. It has happened twice today.'],
        ['demo-recurring-lift-3', 'Lift 2 jerks hard when it starts', 'Lift 2 jolts hard every time it starts moving, and it makes a loud grinding noise on the way up.'],
    ];

    public function run(ComplaintIntake $intake, RecurringDetection $detection, HealthCalculation $health): void
    {
        $neighbour = User::where('email', 'resident2@demo.test')->firstOrFail();

        foreach (self::LIFT_REPORTS as [$key, $title, $description]) {
            $this->submit($intake, $neighbour, $key, 'A-LIFT-2', 'lift', [
                'title' => $title, 'description' => $description,
                'urgency' => Urgency::Medium, 'safety_risk' => false, 'affected_units' => AffectedUnits::Many, 'essential_service_down' => false,
            ], [100, 116, 139]);
        }

        $detection->run();
        $health->run();
    }
}
