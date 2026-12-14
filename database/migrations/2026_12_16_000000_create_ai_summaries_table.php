<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_summaries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('requested_by')->constrained('users')->restrictOnDelete();
            $table->json('filters');
            $table->char('filters_key', 40);                      // sha1 of the filters, to find the latest for a scope
            $table->json('report')->nullable();                   // exactly what was sent to the AI
            $table->string('status', 20);                         // pending | succeeded | failed | unavailable
            $table->text('text')->nullable();
            $table->string('model', 100)->nullable();
            $table->string('error', 300)->nullable();
            $table->timestamp('generated_at')->nullable();
            $table->timestamps();
            $table->index(['filters_key', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_summaries');
    }
};
