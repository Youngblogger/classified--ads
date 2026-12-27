<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Invalidate any outstanding legacy codes before removing plaintext storage.
        DB::table('email_verifications')->update([
            'otp' => null,
            'otp_hash' => null,
            'otp_expires_at' => null,
            'attempts' => 0,
            'last_attempt_at' => null,
            'resend_cooldown_until' => null,
        ]);

        Schema::table('email_verifications', function (Blueprint $table) {
            $table->timestamp('otp_issued_at')->nullable()->after('otp_expires_at');
            $table->unsignedInteger('resend_count')->default(0)->after('resend_cooldown_until');
            $table->timestamp('last_resend_at')->nullable()->after('resend_count');
            $table->timestamp('resend_locked_until')->nullable()->after('last_resend_at');
        });

        if (Schema::hasColumn('email_verifications', 'otp')) {
            Schema::table('email_verifications', function (Blueprint $table) {
                $table->dropColumn('otp');
            });
        }

        Schema::table('email_verifications', function (Blueprint $table) {
            $table->unique('user_id', 'email_verifications_user_id_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('email_verifications', function (Blueprint $table) {
            $table->dropUnique('email_verifications_user_id_unique');
        });

        Schema::table('email_verifications', function (Blueprint $table) {
            $table->string('otp')->nullable()->after('user_id');
            $table->dropColumn([
                'otp_issued_at',
                'resend_count',
                'last_resend_at',
                'resend_locked_until',
            ]);
        });
    }
};
