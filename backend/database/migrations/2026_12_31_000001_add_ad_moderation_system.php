<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ads')) {
            if (DB::getDriverName() === 'mysql') {
                DB::statement("ALTER TABLE ads MODIFY COLUMN status ENUM('pending','active','paused','sold','expired','rejected','draft','suspended','removed') DEFAULT 'pending'");
            }

            Schema::table('ads', function (Blueprint $table) {
                if (!Schema::hasColumn('ads', 'removal_reason_primary')) {
                    $table->string('removal_reason_primary')->nullable()->after('rejection_reason');
                }
                if (!Schema::hasColumn('ads', 'removal_reason_secondary')) {
                    $table->string('removal_reason_secondary')->nullable()->after('removal_reason_primary');
                }
                if (!Schema::hasColumn('ads', 'removal_explanation')) {
                    $table->text('removal_explanation')->nullable()->after('removal_reason_secondary');
                }
                if (!Schema::hasColumn('ads', 'removed_by_admin_id')) {
                    $table->unsignedBigInteger('removed_by_admin_id')->nullable()->after('removal_explanation');
                }
                if (!Schema::hasColumn('ads', 'removed_at')) {
                    $table->timestamp('removed_at')->nullable()->after('removed_by_admin_id');
                }
                if (!Schema::hasColumn('ads', 'previous_status_before_removal')) {
                    $table->string('previous_status_before_removal', 50)->nullable()->after('removed_at');
                }
            });
        }

        if (!Schema::hasTable('ad_moderation_actions')) {
            Schema::create('ad_moderation_actions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('ad_id')->constrained('ads')->cascadeOnDelete();
                $table->foreignId('admin_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('action_type', 50); // removed, rejected, restored, appeal_approved, appeal_rejected, etc.
                $table->string('reason_primary')->nullable();
                $table->string('reason_secondary')->nullable();
                $table->text('explanation')->nullable();
                $table->string('previous_status', 50)->nullable();
                $table->string('new_status', 50)->nullable();
                $table->json('metadata')->nullable();
                $table->timestamps();

                $table->index(['ad_id', 'created_at']);
                $table->index('action_type');
            });
        }

        if (!Schema::hasTable('ad_appeals')) {
            Schema::create('ad_appeals', function (Blueprint $table) {
                $table->id();
                $table->foreignId('ad_id')->constrained('ads')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->foreignId('moderation_action_id')->nullable()->constrained('ad_moderation_actions')->nullOnDelete();
                $table->string('status', 30)->default('pending_review'); // pending_review, under_review, approved, rejected
                $table->text('reason');
                $table->text('additional_explanation')->nullable();
                $table->text('admin_response')->nullable();
                $table->foreignId('reviewed_by_admin_id')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('reviewed_at')->nullable();
                $table->timestamps();

                $table->index(['ad_id', 'status']);
                $table->index(['user_id', 'status']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_appeals');
        Schema::dropIfExists('ad_moderation_actions');

        if (Schema::hasTable('ads')) {
            Schema::table('ads', function (Blueprint $table) {
                $columns = [
                    'removal_reason_primary',
                    'removal_reason_secondary',
                    'removal_explanation',
                    'removed_by_admin_id',
                    'removed_at',
                    'previous_status_before_removal',
                ];
                foreach ($columns as $column) {
                    if (Schema::hasColumn('ads', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });

            if (DB::getDriverName() === 'mysql') {
                DB::statement("UPDATE ads SET status = 'suspended' WHERE status = 'removed'");
                DB::statement("ALTER TABLE ads MODIFY COLUMN status ENUM('pending','active','paused','sold','expired','rejected','draft','suspended') DEFAULT 'pending'");
            }
        }
    }
};
