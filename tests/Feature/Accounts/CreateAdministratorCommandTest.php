<?php

use App\Enums\Role;
use App\Models\User;
use App\Notifications\PasswordLink;
use Database\Seeders\ReferenceSeeder;
use Illuminate\Support\Facades\Notification;

beforeEach(function () {
    Notification::fake();
    $this->seed(ReferenceSeeder::class);
});

it('creates an active Administrator without a password and emails a set-password link', function () {
    $this->artisan('app:create-admin', ['email' => 'boss@example.test', '--name' => 'Aina Admin'])
        ->assertSuccessful();

    $user = User::firstWhere('email', 'boss@example.test');
    expect($user->name)->toBe('Aina Admin')
        ->and($user->active)->toBeTrue()
        ->and($user->password)->toBeNull()
        ->and($user->hasRole(Role::Administrator))->toBeTrue();
    Notification::assertSentTo($user, PasswordLink::class);
});

it('refuses an email that is taken or not an email', function (string $email) {
    $this->artisan('app:create-admin', ['email' => 'boss@example.test'])->assertSuccessful();

    $this->artisan('app:create-admin', ['email' => $email])->assertFailed();

    expect(User::count())->toBe(1);
})->with(['taken' => 'boss@example.test', 'not an email' => 'not-an-email']);
