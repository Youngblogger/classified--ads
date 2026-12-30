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
            $alreadyNotified = Notification::where('user_id', $ad->user_id)
                ->where('type', 'ad_expiring')
                ->where('created_at', '>=', $now->copy()->subDays(3))
                ->whereJsonContains('data', ['ad_id' => $ad->id])
                ->exists();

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
