<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ad_view_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ad_id')->constrained()->cascadeOnDelete();
            $table->string('visitor_id', 191);
            $table->timestamp('first_seen_at')->useCurrent();
            $table->timestamp('created_at')->useCurrent();
            $table->timestamp('updated_at')->nullable();

            $table->unique(['ad_id', 'visitor_id']);
            $table->index(['visitor_id', 'first_seen_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_view_events');
    }
};
