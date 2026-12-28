<?php

namespace App\Services;

use App\Mail\OtpVerificationMail;
use App\Models\EmailVerification;
use App\Models\Notification;
use App\Models\User;
use App\Models\UserVerification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class OtpService
{
    const OTP_LENGTH = 6;
    const OTP_EXPIRY_MINUTES = 5;
    const MAX_ATTEMPTS = 5;
    const RESEND_COOLDOWN_SECONDS = 30;
    const MAX_RESENDS = 5;
    const RESEND_LOCKOUT_SECONDS = 900; // 15 minutes
    const RESEND_CACHE_PREFIX = 'email_verification_resend:';
    const RESEND_LOCK_PREFIX = 'email_verification_resend_lock:';

    public function generateOtp(): string
    {
        return str_pad((string) random_int(0, 999999), self::OTP_LENGTH, '0', STR_PAD_LEFT);
    }

    /**
     * Keyed SHA-256 hash bound to APP_KEY. Only the hash is persisted; the
     * plaintext OTP is only ever held in memory for email delivery.
     */
    public function hashOtp(string $otp): string
    {
        return hash_hmac('sha256', $otp, (string) config('app.key'));
    }

    public function verifyOtp(string $otp, ?string $hashedOtp): bool
    {
        return is_string($hashedOtp)
            && $hashedOtp !== ''
            && hash_equals($this->hashOtp($otp), $hashedOtp);
    }

    /**
     * Issues a new OTP and invalidates any previous outstanding OTP for the user.
     * The returned plaintext OTP is for immediate email delivery only.
     */
    public function issueOtp(User $user): array
    {
        $otp = $this->generateOtp();
        $otpHash = $this->hashOtp($otp);
        $now = Carbon::now();
        $expiresAt = $now->copy()->addMinutes(self::OTP_EXPIRY_MINUTES);
        $cooldownUntil = $now->copy()->addSeconds(self::RESEND_COOLDOWN_SECONDS);

        EmailVerification::updateOrCreate(
            ['user_id' => $user->id],
            [
                'otp_hash' => $otpHash,
                'otp_issued_at' => $now,
                'otp_expires_at' => $expiresAt,
                'attempts' => 0,
                'last_attempt_at' => null,
                'resend_cooldown_until' => $cooldownUntil,
                'is_verified' => false,
                'verified_at' => null,
            ]
        );

        return [
            'otp' => $otp,
            'expires_at' => $expiresAt,
            'cooldown_until' => $cooldownUntil,
        ];
    }

    /**
     * Atomically validates a supplied OTP with a single-consumption guarantee.
     */
    public function validateOtp(User $user, string $otp): array
    {
        if ($user->isVerifiedAccount()) {
            // Used codes must never be accepted again or reissue a session token.
            return [
                'success' => false,
                'code' => 'already_verified',
                'error' => 'Your email is already verified. Please sign in instead.',
            ];
        }

        $verification = EmailVerification::where('user_id', $user->id)->first();

        if (!$verification || $verification->is_verified) {
            return [
                'success' => false,
                'code' => 'no_otp',
                'error' => 'No active verification code found. Please request a new code.',
            ];
        }

        if (empty($verification->otp_hash)) {
            return [
                'success' => false,
                'code' => 'otp_invalidated',
                'error' => 'This verification code is no longer valid. Please request a new code.',
            ];
        }

        if ($verification->isExpired()) {
            $this->invalidateOtp($user);

            return [
                'success' => false,
                'code' => 'otp_expired',
                'error' => 'This verification code has expired. Please request a new code.',
            ];
        }

        if ($verification->attempts >= self::MAX_ATTEMPTS) {
            $this->invalidateOtp($user);

            return [
                'success' => false,
                'code' => 'max_attempts',
                'error' => 'Too many incorrect attempts. Please request a new verification code.',
                'remaining_attempts' => 0,
            ];
        }

        if (!$this->verifyOtp($otp, $verification->otp_hash)) {
            return $this->recordFailedAttempt($verification);
        }

        // Single atomic update ensures only one concurrent request can consume the code.
        $consumed = EmailVerification::where('id', $verification->id)
            ->where('otp_hash', $verification->otp_hash)
            ->where('is_verified', false)
            ->where('otp_expires_at', '>', Carbon::now())
            ->where('attempts', '<', self::MAX_ATTEMPTS)
            ->update([
                'is_verified' => true,
                'verified_at' => Carbon::now(),
                'otp_hash' => null,
                'otp_issued_at' => null,
                'otp_expires_at' => null,
                'attempts' => 0,
                'last_attempt_at' => null,
                'resend_cooldown_until' => null,
                'resend_locked_until' => null,
            ]);

        if ($consumed !== 1) {
            return [
                'success' => false,
                'code' => 'otp_invalidated',
                'error' => 'This verification code is no longer valid. Please request a new code.',
            ];
        }

        DB::transaction(function () use ($user) {
            $user->update([
                'verified' => true,
                'email_verified_at' => $user->email_verified_at ?? Carbon::now(),
            ]);

            UserVerification::updateOrCreate(
                ['user_id' => $user->id, 'type' => 'email'],
                [
                    'status' => 'approved',
                    'verified_at' => Carbon::now(),
                ]
            );
        });

        $this->activateVerifiedSellerBadge($user->fresh());

        // First-time email verification: create the persistent welcome
        // notification and send the welcome email. These are best-effort
        // and never fail the verification itself.
        try {
            WelcomeAccountService::handleFirstTimeEmailVerification($user->fresh());
        } catch (\Throwable $e) {
            Log::error('Failed to create welcome notification/email after verification', [
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);
        }

        Log::info('Email verified successfully via OTP', ['user_id' => $user->id]);

        return [
            'success' => true,
            'message' => 'Your email has been verified successfully!',
        ];
    }

    /**
     * Atomically increments the attempt counter for a specific issued code.
     */
    private function recordFailedAttempt(EmailVerification $verification): array
    {
        $updated = EmailVerification::where('id', $verification->id)
            ->where('otp_hash', $verification->otp_hash)
            ->where('is_verified', false)
            ->where('attempts', '<', self::MAX_ATTEMPTS)
            ->increment('attempts', 1, ['last_attempt_at' => Carbon::now()]);

        if ($updated !== 1) {
            return [
                'success' => false,
                'code' => 'otp_invalidated',
                'error' => 'This verification code is no longer valid. Please request a new code.',
            ];
        }

        $attempts = (int) $verification->fresh()->attempts;
        $remaining = max(0, self::MAX_ATTEMPTS - $attempts);

        if ($remaining === 0) {
            // Immediately invalidate the code once the attempt budget is exhausted.
            EmailVerification::where('id', $verification->id)
                ->where('attempts', '>=', self::MAX_ATTEMPTS)
                ->update([
                    'otp_hash' => null,
                    'otp_issued_at' => null,
                    'otp_expires_at' => null,
                ]);

            return [
                'success' => false,
                'code' => 'max_attempts',
                'error' => 'Too many incorrect attempts. This code has been disabled. Please request a new verification code.',
                'remaining_attempts' => 0,
            ];
        }

        return [
            'success' => false,
            'code' => 'invalid_otp',
            'error' => "Incorrect verification code. {$remaining} attempt" . ($remaining === 1 ? '' : 's') . ' remaining.',
            'remaining_attempts' => $remaining,
        ];
    }

    /**
     * Enforces the user-scoped resend policy:
     *  - 30 second cooldown between requests
     *  - maximum 5 resends per cycle
     *  - 15 minute lockout after 5 resends, with automatic counter reset
     */
    public function resendOtp(User $user): array
    {
        if ($user->isVerifiedAccount()) {
            return [
                'success' => false,
                'code' => 'already_verified',
                'message' => 'If an unverified account exists with this email, a new verification code has been sent.',
                'silent' => true,
            ];
        }

        $cacheKey = self::RESEND_CACHE_PREFIX . $user->id;
        $lockKey = self::RESEND_LOCK_PREFIX . $user->id;

        return Cache::lock($lockKey, 10)->block(5, function () use ($user, $cacheKey) {
            $now = Carbon::now()->timestamp;
            $state = Cache::get($cacheKey);
            if (!is_array($state)) {
                $state = ['count' => 0, 'last' => 0, 'locked_until' => 0];
            }

            $verification = EmailVerification::where('user_id', $user->id)->first();
            if ($verification) {
                // Rehydrate from the database when cache was cleared, so the cooldown and
                // active lockout issued before/outside this process remain enforced.
                if ($verification->resend_locked_until && $verification->resend_locked_until->timestamp > $now) {
                    $state['count'] = max((int) ($state['count'] ?? 0), (int) $verification->resend_count);
                    $state['locked_until'] = max((int) ($state['locked_until'] ?? 0), $verification->resend_locked_until->timestamp);
                }
                $cooldownUntil = $verification->resend_cooldown_until ? $verification->resend_cooldown_until->timestamp : 0;
                if ($cooldownUntil > $now) {
                    $state['last'] = max((int) ($state['last'] ?? 0), $cooldownUntil - self::RESEND_COOLDOWN_SECONDS);
                }
            }

            if (!empty($state['locked_until']) && $state['locked_until'] > $now) {
                $remaining = $state['locked_until'] - $now;

                return [
                    'success' => false,
                    'code' => 'resend_locked',
                    'message' => 'Too many resend attempts. Please try again in ' . ceil($remaining / 60) . ' minutes.',
                    'cooldown_remaining' => $remaining,
                    'retry_after' => $remaining,
                    'locked' => true,
                ];
            }

            if ($state['count'] >= self::MAX_RESENDS) {
                $state['locked_until'] = $now + self::RESEND_LOCKOUT_SECONDS;
                Cache::put($cacheKey, $state, Carbon::now()->addSeconds(self::RESEND_LOCKOUT_SECONDS));
                $this->syncResendStateToDatabase($user, $state);

                $remaining = self::RESEND_LOCKOUT_SECONDS;

                return [
                    'success' => false,
                    'code' => 'resend_locked',
                    'message' => 'Maximum resend attempts reached. Please try again in 15 minutes.',
                    'cooldown_remaining' => $remaining,
                    'retry_after' => $remaining,
                    'locked' => true,
                ];
            }

            if ($state['last'] > 0 && ($now - $state['last']) < self::RESEND_COOLDOWN_SECONDS) {
                $remaining = self::RESEND_COOLDOWN_SECONDS - ($now - $state['last']);

                return [
                    'success' => false,
                    'code' => 'resend_cooldown',
                    'message' => "Please wait {$remaining} seconds before requesting another verification code.",
                    'cooldown_remaining' => $remaining,
                    'retry_after' => $remaining,
                ];
            }

            $state['count']++;
            $state['last'] = $now;
            $state['locked_until'] = 0;

            // Cache TTL refreshes on each request and expires 15 minutes after the last
            // activity, automatically resetting the counter once the lockout expires.
            Cache::put($cacheKey, $state, Carbon::now()->addSeconds(self::RESEND_LOCKOUT_SECONDS));

            $otpData = $this->issueOtp($user);
            $this->syncResendStateToDatabase($user, $state, $otpData['cooldown_until']);

            $this->sendOtpEmail($user, $otpData['otp']);

            return [
                'success' => true,
                'otp' => $otpData['otp'],
                'expires_at' => $otpData['expires_at'],
                'cooldown_remaining' => self::RESEND_COOLDOWN_SECONDS,
            ];
        }) ?: [
            'success' => false,
            'code' => 'resend_busy',
            'message' => 'Please try again in a moment.',
            'cooldown_remaining' => 5,
            'retry_after' => 5,
        ];
    }

    public function getResendState(User $user): array
    {
        $cacheKey = self::RESEND_CACHE_PREFIX . $user->id;
        $state = Cache::get($cacheKey, ['count' => 0, 'last' => 0, 'locked_until' => 0]);
        $now = Carbon::now()->timestamp;
        $verification = $user->emailVerification;

        $cooldownRemaining = 0;
        if ($verification && $verification->resend_cooldown_until && $verification->resend_cooldown_until->isFuture()) {
            $cooldownRemaining = (int) ceil($verification->resend_cooldown_until->timestamp - $now);
        }
        if (!empty($state['last'])) {
            $cacheCooldown = max(0, self::RESEND_COOLDOWN_SECONDS - ($now - $state['last']));
            $cooldownRemaining = max($cooldownRemaining, $cacheCooldown);
        }

        $lockedRemaining = !empty($state['locked_until']) ? max(0, $state['locked_until'] - $now) : 0;
        if ($lockedRemaining === 0 && $verification && $verification->resend_locked_until && $verification->resend_locked_until->isFuture()) {
            $lockedRemaining = (int) ceil($verification->resend_locked_until->timestamp - $now);
        }

        return [
            'can_resend' => $lockedRemaining === 0 && $cooldownRemaining === 0,
            'cooldown_remaining' => $lockedRemaining > 0 ? $lockedRemaining : $cooldownRemaining,
            'locked' => $lockedRemaining > 0,
            'locked_remaining' => $lockedRemaining,
            'resends_used' => (int) ($state['count'] ?? $verification?->resend_count ?? 0),
        ];
    }

    private function syncResendStateToDatabase(User $user, array $state, ?Carbon $cooldownUntil = null): void
    {
        EmailVerification::where('user_id', $user->id)->update([
            'resend_count' => (int) ($state['count'] ?? 0),
            'last_resend_at' => !empty($state['last']) ? Carbon::createFromTimestamp($state['last']) : null,
            'resend_locked_until' => !empty($state['locked_until'])
                ? Carbon::createFromTimestamp($state['locked_until'])
                : null,
            'resend_cooldown_until' => $cooldownUntil,
        ]);
    }

    public function invalidateOtp(User $user): void
    {
        EmailVerification::where('user_id', $user->id)->update([
            'otp_hash' => null,
            'otp_issued_at' => null,
            'otp_expires_at' => null,
            'attempts' => 0,
            'last_attempt_at' => null,
        ]);
    }

    public function sendOtpEmail(User $user, string $otp): void
    {
        Mail::to($user->email)->send(new OtpVerificationMail($user, $otp));

        // Never log the OTP itself.
        Log::info('Verification code email dispatched', ['user_id' => $user->id]);
    }

    private function activateVerifiedSellerBadge(User $user): void
    {
        try {
            $phoneVerified = UserVerification::isUserVerified($user->id, 'phone');
            $emailVerified = UserVerification::isUserVerified($user->id, 'email');
            $identityVerified = UserVerification::isUserVerified($user->id, 'identity');

            if ($phoneVerified && $emailVerified && $identityVerified && !$user->is_verified_seller) {
                $user->update([
                    'is_verified_seller' => true,
                    'seller_verified_at' => Carbon::now(),
                ]);

                Notification::create([
                    'user_id' => $user->id,
                    'type' => 'seller_badge_activated',
                    'title' => 'Verified Seller Badge Activated!',
                    'message' => 'Congratulations! You have completed all verification steps and your blue Verified Seller badge is now active.',
                    'data' => [],
                ]);
            }
        } catch (\Throwable $e) {
            Log::error('Failed to activate verified seller badge: ' . $e->getMessage(), ['user_id' => $user->id]);
        }
    }
}
