<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Notification ids are random UUIDs, so they cannot tell apart two notifications made in
        // the same second. `seq` grows with every insert and gives the newest-first list a stable
        // order. Laravel's schema builder would make an auto-increment column the primary key,
        // so it is added with plain SQL (MariaDB allows AUTO_INCREMENT on a UNIQUE column).
        DB::statement('ALTER TABLE notifications ADD seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE AFTER id');
    }

    public function down(): void
    {
        Schema::table('notifications', function ($table) {
            $table->dropColumn('seq');
        });
    }
};
