<?php

namespace App\Console\Commands;

use App\Services\Health\HealthCalculation;
use Illuminate\Console\Command;

/** Nightly Health Score snapshots (design §6.5, §11); see HealthCalculation. Chained after recurring detection in routes/console.php. */
class CalculateHealthScores extends Command
{
    protected $signature = 'health:calculate';

    protected $description = 'Store today\'s Health Score snapshot for each Block and the Shared Areas';

    public function handle(HealthCalculation $calculation): int
    {
        $this->info("Scored {$calculation->run()} groups.");

        return self::SUCCESS;
    }
}
