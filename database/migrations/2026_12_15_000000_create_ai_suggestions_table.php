<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_suggestions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('complaint_id')->constrained()->restrictOnDelete();
            $table->string('status', 20);                         // pending | succeeded | failed | unavailable
            $table->foreignId('suggested_category_id')->nullable()->constrained('complaint_categories')->restrictOnDelete();
            $table->string('suggested_priority', 20)->nullable();
            $table->string('explanation', 400)->nullable();
            $table->string('model', 100)->nullable();
            $table->string('error', 300)->nullable();             // short reason, never complaint text
            $table->timestamp('generated_at')->nullable();
            $table->timestamps();
            $table->index(['complaint_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_suggestions');
    }
};
