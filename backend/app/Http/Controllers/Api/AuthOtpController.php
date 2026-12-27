<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\UserVerification;
use App\Services\OtpService;
use App\Services\ReferralService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

class AuthOtpController extends Controller
{
    public function __construct(
        private OtpService $otpService,
        private ReferralService $referralService
    ) {}

    public function register(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'first_name' => 'nullable|string|max:100',
            'last_name' => 'nullable|string|max:100',
            'name' => 'nullable|string|max:255',
            'email' => 'required|email|max:255',
            'password' => ['required', 'confirmed', Password::min(8)->mixedCase()->numbers()],
            'phone' => 'nullable|string|max:20',
            'referral_code' => 'nullable|string|max:20',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        $firstName = $request->input('first_name');
        $lastName = $request->input('last_name');
        $name = $request->input('name');

        if ($firstName || $lastName) {
            $displayName = trim(($firstName ?? '') . ' ' . ($lastName ?? ''));
        } elseif ($name) {
            $displayName = $name;
        } else {
            $displayName = 'User';
        }

        $existingUser = User::where('email', $request->email)->first();

        if ($existingUser) {
            if ($existingUser->isVerifiedAccount()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Email is already registered',
                    'code' => 'email_exists',
                ], 409);
            }

            // Preserve the existing unverified account and its data; issue a fresh code.
            $user = $existingUser;
            $user->update(array_filter([
                'name' => ($firstName || $lastName) ? $displayName : null,
                'first_name' => $firstName ?: null,
                'last_name' => $lastName ?: null,
                'phone' => $request->input('phone') ?: null,
            ], fn ($value) => $value !== null));
        } else {
            $user = User::create([
                'name' => $displayName,
                'first_name' => $firstName ?: null,
                'last_name' => $lastName ?: null,
                'email' => $request->email,
                'password' => Hash::make($request->password),
                'phone' => $request->input('phone'),
                'role' => 'user',
                'status' => 'active',
                'email_verified_at' => null,
                'verified' => false,
            ]);
        }

        if ($request->filled('referral_code') && !$user->referred_by) {
            $this->referralService->applyReferralCode($request->input('referral_code'), $user->id);
        }

        UserVerification::updateOrCreate(
            ['user_id' => $user->id, 'type' => 'email'],
            ['status' => 'pending', 'verified_at' => null]
        );

        try {
            $otpData = $this->otpService->issueOtp($user);
            $this->otpService->sendOtpEmail($user, $otpData['otp']);
        } catch (\Throwable $e) {
            Log::error('Failed to dispatch OTP email during registration: ' . $e->getMessage(), [
                'user_id' => $user->id,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'We could not send your verification code. Please try requesting a new code.',
                'code' => 'otp_send_failed',
            ], 500);
        }

        Log::info('Registration OTP issued', ['user_id' => $user->id]);

        return response()->json([
            'success' => true,
            'requires_verification' => true,
            'message' => 'Account created. We have sent a 6-digit verification code to your email.',
            'user_id' => $user->id,
            'email' => $user->email,
            'expires_at' => $otpData['expires_at']->toIso8601String(),
            'cooldown_remaining' => OtpService::RESEND_COOLDOWN_SECONDS,
        ], 201);
    }

    public function verifyOtp(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|email|max:255',
            'otp' => ['required', 'string', 'size:6', 'regex:/^\d{6}$/'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter a valid 6-digit verification code.',
                'code' => 'validation_failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        $rateLimitKey = 'otp_verify:' . $request->ip();
        if (RateLimiter::tooManyAttempts($rateLimitKey, 10)) {
            return response()->json([
                'success' => false,
                'message' => 'Too many verification attempts. Please try again later.',
                'code' => 'too_many_attempts',
                'retry_after' => RateLimiter::availableIn($rateLimitKey),
            ], 429);
        }
        RateLimiter::hit($rateLimitKey, 60);

        $user = User::where('email', $request->email)->first();

        if (!$user) {
            // Do not disclose whether the email belongs to an account.
            return response()->json([
                'success' => false,
                'message' => 'Invalid or expired verification code. Please request a new code.',
                'code' => 'invalid_otp',
            ], 400);
        }

        $result = $this->otpService->validateOtp($user, $request->otp);

        if (!$result['success']) {
            return response()->json([
                'success' => false,
                'message' => $result['error'],
                'code' => $result['code'] ?? 'invalid_otp',
                'remaining_attempts' => $result['remaining_attempts'] ?? null,
            ], 400);
        }

        RateLimiter::clear($rateLimitKey);

        $referrerCode = $request->cookie('referrer');
        if ($referrerCode && !$user->referred_by) {
            $this->referralService->applyReferralCode($referrerCode, $user->id);
        }

        $user->refresh();
        $tokenExpiresAt = now()->addHours(24);
        $token = $user->createToken('auth_token', ['*'], $tokenExpiresAt)->plainTextToken;

        return response()->json([
            'success' => true,
            'message' => $result['message'],
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'display_name' => $user->display_name,
                'email' => $user->email,
                'role' => $user->role,
                'status' => $user->status,
                'verified' => true,
                'email_verified_at' => $user->email_verified_at,
            ],
            'token' => $token,
            'token_expires_at' => $tokenExpiresAt->toIso8601String(),
        ]);
    }

    public function resendOtp(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|email|max:255',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter a valid email address.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $user = User::where('email', $request->email)->first();

        // Generic response for unknown or already-verified addresses to avoid enumeration.
        if (!$user || $user->isVerifiedAccount()) {
            return response()->json([
                'success' => true,
                'message' => 'If an unverified account exists with this email, a new verification code has been sent.',
            ]);
        }

        $result = $this->otpService->resendOtp($user);

        if (!$result['success']) {
            return response()->json([
                'success' => false,
                'message' => $result['message'],
                'code' => $result['code'] ?? 'resend_failed',
                'cooldown_remaining' => $result['cooldown_remaining'] ?? 0,
                'retry_after' => $result['retry_after'] ?? ($result['cooldown_remaining'] ?? 0),
                'locked' => $result['locked'] ?? false,
            ], 429);
        }

        return response()->json([
            'success' => true,
            'message' => 'A new verification code has been sent to your email.',
            'cooldown_remaining' => $result['cooldown_remaining'],
            'expires_at' => $result['expires_at']->toIso8601String(),
        ]);
    }

    public function checkStatus(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|email|max:255',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter a valid email address.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $user = User::where('email', $request->email)->first();

        if (!$user || $user->isVerifiedAccount()) {
            return response()->json([
                'success' => true,
                'is_verified' => false,
                'has_active_otp' => false,
                'is_expired' => true,
                'can_resend' => true,
                'cooldown_remaining' => 0,
                'locked' => false,
                'remaining_attempts' => 0,
            ]);
        }

        $verification = $user->emailVerification;
        $resendState = $this->otpService->getResendState($user);

        return response()->json([
            'success' => true,
            'is_verified' => false,
            'has_active_otp' => (bool) ($verification && $verification->hasActiveOtp()),
            'is_expired' => !($verification && $verification->hasActiveOtp()),
            'can_resend' => $resendState['can_resend'],
            'cooldown_remaining' => $resendState['cooldown_remaining'],
            'locked' => $resendState['locked'],
            'remaining_attempts' => $verification ? max(0, OtpService::MAX_ATTEMPTS - (int) $verification->attempts) : 0,
            'expires_at' => $verification?->otp_expires_at?->toIso8601String(),
        ]);
    }
}
