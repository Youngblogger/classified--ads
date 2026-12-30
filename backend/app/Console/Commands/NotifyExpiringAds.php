<?php

namespace App\Console\Commands;

use App\Models\Ad;
use App\Models\Notification;
use App\Services\NotificationService;
use Illuminate\Console\Command;

class NotifyExpiringAds extends Command
{
    protected $signature = 'ads:notify-expiring {--days=2 : Notify for ads expiring within this many days}';

    protected $description = 'Send in-app notifications for active ads that are about to expire';

    public function handle(): int
    {
        $days = max(1, (int) $this->option('days'));
        $now = now();
        $cutoff = $now->copy()->addDays($days);
        $sent = 0;

        $ads = Ad::where('status', 'active')
            ->whereNotNull('expires_at')
            ->where('expires_at', '>', $now)
            ->where('expires_at', '<=', $cutoff)
            ->get();

        foreach ($ads as $ad) {
            $expiryKey = \Carbon\Carbon::parse($ad->expires_at)->toIso8601String();

            // Treat each expiry cycle as its own notification. Repeated scheduler
            // runs for the same expiry are deduped, while a renewed ad with a new
            // expiry date can be notified again.
            $alreadyNotified = Notification::where('user_id', $ad->user_id)
                ->where('type', 'ad_expiring')
                ->whereJsonContains('data', ['ad_id' => $ad->id])
                ->get(['id', 'data'])
                ->contains(fn (Notification $notification) => ($notification->data['expires_at'] ?? null) === $expiryKey);

            if ($alreadyNotified) {
                continue;
            }

            if (NotificationService::adExpiring($ad)) {
                $sent++;
            }
        }

        $this->info("Sent {$sent} ad expiry notifications.");

        return self::SUCCESS;
    }
}
