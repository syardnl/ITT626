<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('report_exports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete(); // the Manager who asked; only they may download
            $table->string('format', 10);                                     // pdf | xlsx
            $table->json('filters');
            $table->string('status', 20);                                     // queued | running | ready | failed
            $table->string('path')->nullable();                               // random name on the private reports disk
            $table->timestamp('generated_at')->nullable();
            $table->string('error', 500)->nullable();
            $table->timestamps();
            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('report_exports');
    }
};
