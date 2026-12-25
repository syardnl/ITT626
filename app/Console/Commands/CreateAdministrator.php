<?php

namespace App\Console\Commands;

use App\Enums\Role;
use App\Models\User;
use App\Services\Accounts\AccountRegistry;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

/**
 * Creates the first Administrator on a fresh server, where no one can sign in yet. Like an
 * account made in the app, it starts without a password: a set-password link is emailed
 * (through the queue). The Administrator then creates every other account from the app.
 */
class CreateAdministrator extends Command
{
    protected $signature = 'app:create-admin {email : Where the set-password link is sent} {--name=Administrator : The name shown in the app}';

    protected $description = 'Create an Administrator account and email it a set-password link';

    public function handle(AccountRegistry $accounts): int
    {
        $email = (string) $this->argument('email');
        $name = (string) $this->option('name');

        $validator = Validator::make(['email' => $email, 'name' => $name], [
            'email' => ['required', 'email', 'max:255'],
            'name' => ['required', 'string', 'max:255'],
        ]);
        if ($validator->fails()) {
            $this->error($validator->errors()->first());

            return self::FAILURE;
        }
        if (User::where('email', $email)->exists()) {
            $this->error("An account with {$email} already exists.");

            return self::FAILURE;
        }

        $accounts->create(['name' => $name, 'email' => $email, 'role' => Role::Administrator->value]);

        $this->info("Administrator {$email} created. A set-password link is on its way by email.");
        $this->line('If it does not arrive, check that the queue worker is running and the MAIL_* settings in .env.');

        return self::SUCCESS;
    }
}
