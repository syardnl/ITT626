<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Health Scores (design §6.5): one dated snapshot per Block, and one for the Shared Areas
        // (block_id null). A unique index allows many NULLs, so group_key ("block:{id}" or "shared")
        // carries the one-row-per-group-per-day rule; a re-run the same day overwrites that row.
        Schema::create('health_snapshots', function (Blueprint $table) {
            $table->id();
            $table->string('group_key', 30);
            $table->foreignId('block_id')->nullable()->constrained('locations')->restrictOnDelete();
            $table->date('snapshot_date');
            $table->decimal('score', 5, 2)->nullable();  // null: insufficient data (no Complaints in the window)
            $table->json('components');
            $table->unsignedSmallInteger('formula_version');
            $table->timestamps();

            $table->unique(['group_key', 'snapshot_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('health_snapshots');
    }
};
