<?php

namespace App\Console\Commands;

use App\Models\SellerBadgeAction;
use App\Models\User;
use App\Services\AuditService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ReassessTopSellers extends Command
{
    protected $signature = 'top-seller:reassess {--dry-run : Evaluate without making changes}';
    protected $description = 'Reassess existing Top Seller badges and revoke badges that no longer qualify.';

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $checked = 0;
        $revoked = 0;
        $skipped = 0;
        $errors = 0;

        User::query()
            ->where('is_top_seller', true)
            ->orderBy('id')
            ->chunkById(100, function ($users) use (&$checked, &$revoked, &$skipped, &$errors, $dryRun) {
                foreach ($users as $user) {
                    $checked++;
                    try {
                        $metrics = $user->topSellerMetrics();

                        if (!empty($metrics['eligible'])) {
                            $skipped++;
                            continue;
                        }

                        if ($dryRun) {
                            $this->line("[dry-run] would revoke user #{$user->id}");
                            $revoked++;
                            continue;
                        }

                        $didRevoke = DB::transaction(function () use ($user, $metrics) {
                            $fresh = User::query()->whereKey($user->id)->lockForUpdate()->first();
                            if (!$fresh || !$fresh->is_top_seller) {
                                return false; // already changed
                            }

                            $freshMetrics = $fresh->topSellerMetrics();
                            if (!empty($freshMetrics['eligible'])) {
                                return false; // now eligible; do not revoke
                            }

                            // Idempotency guard: don't create duplicate automatic revocation history.
                            $alreadyRevoked = SellerBadgeAction::where('user_id', $fresh->id)
                                ->where('badge_type', 'top_seller')
                                ->where('action', 'revoked')
                                ->where('reason', 'Automatically revoked: no longer meets Top Seller eligibility criteria.')
                                ->where('created_at', '>=', now()->subDay())
                                ->exists();
                            if ($alreadyRevoked) {
                                // Still ensure badge state is consistent without creating duplicate history.
                                $fresh->update(['is_top_seller' => false, 'top_seller_since' => null]);
                                return false;
                            }

                            $fresh->update([
                                'is_top_seller' => false,
                                'top_seller_since' => null,
                            ]);

                            SellerBadgeAction::create([
                                'user_id' => $fresh->id,
                                'badge_type' => 'top_seller',
                                'action' => 'revoked',
                                'admin_id' => null,
                                'reason' => 'Automatically revoked: no longer meets Top Seller eligibility criteria.',
                                'metadata' => [
                                    'source' => 'system_reassessment',
                                    'evaluated_at' => now()->toIso8601String(),
                                    'metrics' => $freshMetrics,
                                ],
                            ]);

                            AuditService::log(
                                'top_seller_auto_revoked',
                                "System revoked Top Seller badge for user #{$fresh->id} after scheduled reassessment.",
                                null,
                                ['reference_type' => 'user', 'reference_id' => $fresh->id, 'metrics' => $freshMetrics]
                            );

                            return true;
                        });

                        if ($didRevoke) {
                            $revoked++;
                            // Invalidate after successful commit so feeds/details never serve stale Top Seller status.
                            \App\Services\CacheService::invalidateTopSellerStatusCaches((int) $user->id);
                            $this->info("Revoked Top Seller badge for user #{$user->id}");
                        } else {
                            $skipped++;
                        }
                    } catch (\Throwable $e) {
                        $errors++;
                        Log::error('Top seller reassessment failed for user', [
                            'user_id' => $user->id,
                            'error' => $e->getMessage(),
                        ]);
                        $this->error("Failed user #{$user->id}: {$e->getMessage()}");
                        // Do not revoke on failure; continue.
                    }
                }
            });

        $this->info("Top seller reassessment complete. Checked: {$checked}, Revoked: {$revoked}, Skipped: {$skipped}, Errors: {$errors}");

        return self::SUCCESS;
    }
}
