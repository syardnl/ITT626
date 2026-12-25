<?php

namespace Database\Seeders;

use App\Enums\Availability;
use App\Enums\LocationType;
use App\Enums\ResidentType;
use App\Enums\Role;
use App\Enums\TechnicianType;
use App\Models\Location;
use App\Models\Property;
use App\Models\Skill;
use App\Models\Technician;
use App\Models\User;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * Local demonstration data only: the sample Location tree, one active account
 * per role plus a second Resident (resident2@demo.test), all with the password
 * "demo-password", a Technician profile, three sample Complaints still Reported and
 * one at each later Phase 3 stage (DemoWorkflowSeeder), a Recurring Problem with today's
 * Health Scores (DemoMonitoringSeeder), last month's history for the reports (DemoHistorySeeder),
 * and AI suggestions and a summary from the FakeProvider (DemoAiSeeder).
 * Run with `php artisan db:seed --class=DemoSeeder`.
 */
class DemoSeeder extends Seeder
{
    public const PASSWORD = 'demo-password';

    public function run(): void
    {
        if (app()->isProduction() && ! config('app.allow_demo_data')) {
            throw new RuntimeException('DemoSeeder creates accounts with known passwords and must not run in production. Set ALLOW_DEMO_DATA=true only for a hosted demo.');
        }

        $this->call(ReferenceSeeder::class);

        $this->call(DemoLocationSeeder::class);
        $unit = Location::where('code', 'A-01-01')->firstOrFail();

        $this->account(Role::Resident, 'Rina Resident', ['unit_id' => $unit->id, 'resident_type' => ResidentType::Tenant]);
        // A neighbour in Block A, so Following has someone to show it.
        $this->account(Role::Resident, 'Nadia Neighbour', [
            'unit_id' => Location::where('code', 'A-02-03')->firstOrFail()->id, 'resident_type' => ResidentType::Owner,
        ], email: 'resident2@demo.test');
        $this->account(Role::Manager, 'Mariam Manager');
        $technician = $this->account(Role::Technician, 'Tariq Technician');
        $this->account(Role::Administrator, 'Adam Administrator');

        $profile = Technician::updateOrCreate(['user_id' => $technician->id], [
            'type' => TechnicianType::InHouse,
            'availability' => Availability::Available,
            'max_tasks' => 5,
            'home_block_id' => Location::where('code', 'A')->where('type', LocationType::Block)->firstOrFail()->id,
        ]);
        $profile->skills()->sync(Skill::whereHas('category', fn ($category) => $category->whereIn('key', ['plumbing', 'electrical']))->pluck('id'));

        // Demo AI data comes only from the FakeProvider: AI is off while Complaints are submitted, so
        // no job is queued for a real provider, and DemoAiSeeder fills the suggestions in afterwards.
        $provider = config('ai.provider');
        config(['ai.provider' => 'none']);
        try {
            $this->call(DemoComplaintSeeder::class);
            $this->call(DemoWorkflowSeeder::class);
            $this->call(DemoMonitoringSeeder::class);
            // Last, so today's Recurring Problem and Health Scores are worked out from today's samples only.
            $this->call(DemoHistorySeeder::class);
        } finally {
            config(['ai.provider' => $provider]);
        }
        $this->call(DemoAiSeeder::class);
    }

    private function account(Role $role, string $name, array $attributes = [], ?string $email = null): User
    {
        $user = User::updateOrCreate(
            ['email' => $email ?? "{$role->value}@demo.test"],
            ['property_id' => Property::current()->id, 'name' => $name, 'password' => self::PASSWORD, 'active' => true, ...$attributes],
        );

        $user->assignRole($role);

        return $user;
    }
}
