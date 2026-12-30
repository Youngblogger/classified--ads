<?php

namespace App\Services;

use App\Mail\WelcomeEmail;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class WelcomeAccountService
{
    public const TYPE = 'welcome';

    public static function handleAccountRegistration(User $user): void
    {
        try {
            self::createWelcomeNotification($user);
        } catch (\Throwable $e) {
            Log::error('Failed to create welcome notification after registration', [
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);
        }
    }

    public static function handleFirstTimeEmailVerification(User $user): void
    {
        // The dashboard notification is normally created at registration, but
        // create it here too for older accounts or registrations that missed it.
        self::createWelcomeNotification($user);

        self::sendWelcomeEmail($user);
    }

    public static function createWelcomeNotification(User $user): bool
    {
        if (Notification::where('user_id', $user->id)
            ->where('type', self::TYPE)
            ->exists()) {
            return false;
        }

        Notification::create([
            'user_id' => $user->id,
            'type' => self::TYPE,
            'title' => "Welcome to iList Marketplace! \u{1F389}",
            'message' => "Welcome to iList Marketplace! Your account is ready.\n\nDiscover great deals, explore listings, connect with sellers, and enjoy buying and selling on iList.",
            'data' => ['action' => 'home'],
            'read_at' => null,
        ]);

        CacheService::clearUnreadCount($user->id);

        return true;
    }

    public static function sendWelcomeEmail(User $user): void
    {
        $mailer = config('mail.default');
        if (!$mailer || !array_key_exists($mailer, config('mail.mailers'))) {
            Log::warning('Welcome email not sent: no mailer is configured', ['user_id' => $user->id]);
            return;
        }

        try {
            Mail::to($user->email)->send(new WelcomeEmail);
        } catch (\Throwable $e) {
            Log::error('Failed to send welcome email for user ' . $user->id, [
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
