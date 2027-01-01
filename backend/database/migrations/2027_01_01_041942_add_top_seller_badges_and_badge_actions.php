<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'is_top_seller')) {
                $table->boolean('is_top_seller')->default(false)->after('is_verified_seller');
            }
            if (!Schema::hasColumn('users', 'top_seller_since')) {
                $table->timestamp('top_seller_since')->nullable()->after('is_top_seller');
            }
        });

        if (!Schema::hasTable('seller_badge_actions')) {
            Schema::create('seller_badge_actions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->string('badge_type', 32); // verified_seller | top_seller
                $table->string('action', 32); // approved | rejected | revoked | qualified | disqualified | evaluated
                $table->foreignId('admin_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('reason')->nullable();
                $table->json('metadata')->nullable();
                $table->timestamps();

                $table->index(['user_id', 'badge_type']);
                $table->index(['badge_type', 'action']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('seller_badge_actions');

        Schema::table('users', function (Blueprint $table) {
            $cols = [];
            if (Schema::hasColumn('users', 'top_seller_since')) $cols[] = 'top_seller_since';
            if (Schema::hasColumn('users', 'is_top_seller')) $cols[] = 'is_top_seller';
            if (!empty($cols)) $table->dropColumn($cols);
        });
    }
};
