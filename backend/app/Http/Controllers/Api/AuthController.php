<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Location;
use App\Models\User;
use App\Models\UserVerification;
use App\Services\CacheService;
use App\Services\OtpService;
use App\Services\WelcomeAccountService;
use App\Services\AdminEmailNotificationService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    public function __construct(
        private OtpService $otpService
    ) {}
    public function forgotPassword(Request $request)
    {
        $request->validate(['email' => 'required|email']);

        $status = Password::broker()->sendResetLink(
            ['email' => $request->email],
            function ($user, $token) use ($request) {
                $frontendUrl = rtrim((string) config('app.frontend_url'), '/');
                $resetUrl = $frontendUrl . '/auth/reset-password?token=' . rawurlencode($token)
                    . '&email=' . rawurlencode($request->email);

                Mail::raw("Reset your iList password using this link:\n{$resetUrl}\n\nThis link may expire.", function ($message) use ($request) {
                    $message->to($request->email)->subject('Reset your iList password');
                });
            }
        );

        return response()->json([
            'message' => 'If the account exists, password reset instructions have been sent.',
        ], $status === Password::RESET_LINK_SENT ? 200 : 200);
    }

    public function resetPassword(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'token' => 'required|string',
            'password' => 'required|string|min:8|confirmed',
        ]);

        $status = Password::broker()->reset(
            [
                'email' => $request->email,
                'password' => $request->password,
                'password_confirmation' => $request->password_confirmation,
                'token' => $request->token,
            ],
            function (User $user, string $password) {
                $user->forceFill(['password' => Hash::make($password)])->save();
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json(['message' => 'The reset link is invalid or has expired.'], 422);
        }

        return response()->json(['message' => 'Password reset successfully.']);
    }

    public function register(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'first_name' => 'required|string|max:100',
            'last_name' => 'required|string|max:100',
            'name' => 'nullable|string|max:255',
            'email' => 'required|string|email|max:255',
            'password' => 'required|string|min:8|confirmed',
            'phone' => 'nullable|string|max:20',
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }


        $firstName = $request->input('first_name');
        $lastName = $request->input('last_name');
        $name = $request->input('name');

        // Build display name from first_name/last_name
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
                    'errors' => ['email' => ['The email has already been taken.']],
                ], 422);
            }

            // Preserve the existing unverified account and reissue verification.
            $existingUser->update([
                'name' => $displayName,
                'first_name' => $firstName ?: null,
                'last_name' => $lastName ?: null,
                'password' => Hash::make($request->password),
                'phone' => $request->phone,
            ]);
            $user = $existingUser;
        } else {
            $user = User::create([
                'name' => $displayName,
                'first_name' => $firstName ?: null,
                'last_name' => $lastName ?: null,
                'email' => $request->email,
                'password' => Hash::make($request->password),
                'phone' => $request->phone,
                'email_verified_at' => null,
                'verified' => false,
            ]);

            WelcomeAccountService::handleAccountRegistration($user);

            // Send email notification to admin about new user registration
            try {
                AdminEmailNotificationService::newUserRegistered($user);
            } catch (\Exception $e) {
                // Log error but don't fail the request
            }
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

        return response()->json([
            'success' => true,
            'requires_verification' => true,
            'email' => $user->email,
            'user_id' => $user->id,
            'email_sent' => true,
            'expires_at' => $otpData['expires_at']->toIso8601String(),
            'cooldown_remaining' => OtpService::RESEND_COOLDOWN_SECONDS,
            'message' => 'Account created. We have sent a 6-digit verification code to your email.',
        ], 201);
    }

    public function login(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'login' => 'required|string',
            'password' => 'required|string',
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        $loginField = filter_var($request->login, FILTER_VALIDATE_EMAIL) ? 'email' : 'phone';

        $user = User::where($loginField, $request->login)->first();

        if (!$user) {
            return response()->json([
                'message' => 'No account found with this email address. Please check your email or create a new account.',
            ], 401);
        }

        if (!Auth::attempt([$loginField => $request->login, 'password' => $request->password])) {
            return response()->json([
                'message' => 'Incorrect password. Please check your password and try again.',
            ], 401);
        }

        $user = Auth::user();
        
        // Check if user's email is verified (skip for admin users)
        $isVerified = $user->role === 'admin' || $user->hasVerifiedEmail();
        
        // If not verified, return requires_verification flag so frontend can show resend option
        if (!$isVerified) {
            // Return requires_verification flag
            return response()->json([
                'message' => 'Please verify your email to continue.',
                'requires_verification' => true,
                'email' => $user->email,
                'user_id' => $user->id,
            ], 200);
        }

        // Check if user is banned/suspended
        if ($user->status === 'banned' || $user->status === 'suspended') {
            Auth::logout();
            return response()->json([
                'message' => 'Your account has been ' . $user->status . '.',
                'code' => 'account_' . $user->status,
            ], 403);
        }

        // Create token with 24-hour expiration
        $token = $user->createToken('auth_token', ['*'], now()->addHours(24))->plainTextToken;
        
        // Calculate token expiration (24 hours from now)
        $tokenExpiresAt = now()->addHours(24)->toIso8601String();

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'display_name' => $user->display_name,
                'review_display_name' => $user->review_display_name,
                'email' => $user->email,
                'phone' => $user->phone,
                'avatar' => $user->avatar,
                'avatar_url' => $user->avatar,
                'google_avatar' => $user->google_avatar,
                'facebook_avatar' => $user->facebook_avatar,
                'role' => $user->role,
                'status' => $user->status,
                'verified' => $user->verified,
                'email_verified_at' => $user->email_verified_at,
            ],
            'token' => $token,
            'token_expires_at' => $tokenExpiresAt,
        ]);
    }

    public function logout(Request $request)
    {
        $bearerToken = $request->bearerToken();
        $accessToken = $bearerToken ? PersonalAccessToken::findToken($bearerToken) : null;
        if ($accessToken) {
            $accessToken->delete();
        }
        return response()->json(['message' => 'Logged out successfully']);
    }

    public function me(Request $request)
    {
        return response()->json($request->user());
    }

    public function updateProfile(Request $request)
    {
        $user = $request->user();

        $validator = Validator::make($request->all(), [
            'first_name' => 'nullable|string|max:100',
            'last_name' => 'nullable|string|max:100',
            'name' => 'nullable|string|max:255',
            'review_display_name' => 'nullable|string|max:30',
            'email' => [
                'nullable',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($user->id),
            ],
            'phone' => 'nullable|string|max:30',
            'location' => 'nullable|string|max:255',
            'location_id' => 'nullable|integer',
            'state' => 'nullable|string|max:100',
            'city' => 'nullable|string|max:100',
            'bio' => 'nullable|string|max:2000',
            'gender' => 'nullable|string|in:male,female,other',
            'website' => 'nullable|string|max:255',
            'twitter' => 'nullable|string|max:100',
            'instagram' => 'nullable|string|max:100',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        if ($request->has('first_name')) {
            $user->first_name = $request->first_name;
        }
        if ($request->has('last_name')) {
            $user->last_name = $request->last_name;
        }
        // Rebuild name from first/last if either was provided
        if ($request->has('first_name') || $request->has('last_name')) {
            $user->name = trim(($user->first_name ?? '') . ' ' . ($user->last_name ?? ''));
        } elseif ($request->has('name')) {
            $user->name = $request->name;
        }
        if ($request->has('review_display_name')) {
            $displayName = is_string($request->review_display_name)
                ? trim($request->review_display_name)
                : '';
            $user->review_display_name = $displayName !== '' ? $displayName : null;
        }
        if ($request->has('email')) {
            $email = trim((string) $request->email);
            if ($email !== '') {
                $user->email = $email;
            }
        }
        if ($request->has('phone')) {
            $phone = trim((string) $request->phone);
            $user->phone = $phone !== '' ? $phone : null;
        }

        $explicitState = null;
        $hasExplicitState = false;
        if ($request->has('state')) {
            $explicitState = trim((string) $request->state);
            $hasExplicitState = $explicitState !== '';
        }

        if ($request->has('location') || $request->has('location_id')) {
            $rawLocation = trim((string) $request->input('location', ''));
            $rawLocationId = $request->input('location_id');
            $location = null;

            if ($rawLocationId) {
                $location = Location::find($rawLocationId);
            }
            if (!$location && $rawLocation !== '') {
                $location = Location::where('slug', $rawLocation)
                    ->orWhereRaw('LOWER(name) = ?', [strtolower($rawLocation)])
                    ->first();
            }

            if ($location) {
                $user->location = $location->slug;
                $user->location_id = $location->id;
                if (!$hasExplicitState) {
                    $user->state = $location->name;
                }
            } else {
                if ($request->has('location')) {
                    $user->location = $rawLocation !== '' ? $rawLocation : null;
                }
                if ($request->has('location_id')) {
                    $user->location_id = $rawLocationId ?: null;
                }
                if ($request->has('location') && $rawLocation === '' && !$hasExplicitState) {
                    $user->state = null;
                }
            }
        }

        if ($hasExplicitState) {
            $user->state = $explicitState;
        }

        foreach (['city', 'bio', 'gender', 'website', 'twitter', 'instagram'] as $field) {
            if ($request->has($field)) {
                $value = trim((string) $request->input($field));
                $user->{$field} = $value !== '' ? $value : null;
            }
        }

        $user->save();
        $user->refresh();

        // Seller details are embedded in ad payloads, so drop cached ad detail
        // responses and public listing caches for this user's ads immediately.
        try {
            $ads = $user->ads()->select('id', 'slug', 'category_id')->with('category:id,slug')->get();
            foreach ($ads as $ad) {
                CacheService::clearAdDetail($ad->id);
                CacheService::forget('ad_detail_slug_' . $ad->slug);
                if ($ad->category?->slug) {
                    CacheService::clearCategoryPage($ad->category->slug);
                }
            }
            CacheService::clearHomepage();
        } catch (\Throwable $e) {
            Log::warning('Failed to invalidate ad caches after profile update', [
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);
        }

        return response()->json([
            'success' => true,
            'user' => $user,
        ]);
    }

    public function updateAvatar(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'avatar' => 'required|image|mimes:jpeg,png,jpg,gif,webp|max:2048',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'message' => $validator->errors()->first()], 422);
        }

        try {
            $user = $request->user();
            
              if ($request->hasFile('avatar')) {
                  $storage = app(\App\Services\ImageStorageService::class);
                  $file = $request->file('avatar');

                  $result = $storage->uploadAvatar($file, $user->id);

                  // delete old local avatar if applicable
                  if ($user->avatar_public_id) {
                      $storage->delete($user->avatar_public_id);
                  }

                  $user->update([
                      'avatar' => $result['url'],
                      'avatar_public_id' => $result['public_id'],
                  ]);
            }

            $user->refresh();

            return response()->json([
                'success' => true,
                'message' => 'Avatar updated successfully',
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'review_display_name' => $user->review_display_name,
                    'email' => $user->email,
                    'avatar' => $user->avatar,
                    'avatar_url' => $user->avatar,
                    'full_avatar_url' => $user->full_avatar_url,
                ],
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to upload avatar: ' . $e->getMessage(),
            ], 500);
        }
    }

    public function changePassword(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'current_password' => 'required|string',
            'new_password' => 'required|string|min:8|confirmed',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();

        if (!Hash::check($request->current_password, $user->password)) {
            return response()->json(['success' => false, 'message' => 'Current password is incorrect'], 400);
        }

        $user->update(['password' => Hash::make($request->new_password)]);

        return response()->json(['success' => true, 'message' => 'Password changed successfully']);
    }

    public function deleteAccount(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'password' => 'required|string',
            'confirm' => 'required|string|in:DELETE',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'message' => 'Please confirm account deletion'], 422);
        }

        $user = $request->user();

        if (!Hash::check($request->password, $user->password)) {
            return response()->json(['success' => false, 'message' => 'Incorrect password'], 400);
        }

        // Delete user's ads with images
        foreach ($user->ads as $ad) {
            foreach ($ad->images as $image) {
                if ($image->url && file_exists(public_path($image->url))) {
                    unlink(public_path($image->url));
                }
            }
            $ad->images()->delete();
            $ad->favorites()->delete();
            $ad->reports()->delete();
            $ad->delete();
        }

        // Delete user's favorites
        $user->favorites()->delete();

        // Delete user's conversations and messages
        $user->conversations()->delete();

        // Delete user's reviews
        $user->givenReviews()->delete();
        $user->receivedReviews()->delete();

        // Delete user's notifications
        $user->notifications()->delete();

        // Delete email verification
        if ($user->emailVerification) {
            $user->emailVerification->delete();
        }

        // Delete user's tokens
        $user->tokens()->delete();

        // Delete the user
        $user->delete();

        return response()->json(['success' => true, 'message' => 'Account deleted successfully']);
    }

    public function google(Request $request)
    {
        $googleClientId = config('services.google.client_id');
        $googleClientSecret = config('services.google.client_secret');
        $redirectUri = $this->googleRedirectUri();

        if (!$googleClientId) {
            return response()->json(['message' => 'Google OAuth not configured'], 500);
        }

        // Check for One Tap JWT credential
        $credential = $request->input('credential');

        if ($credential) {
            // Handle Google One Tap credential. Verify it with Google rather than
            // trusting the unverified JWT payload sent by the browser.
            try {
                if (!is_string($credential)) {
                    return response()->json(['message' => 'Invalid credential format'], 400);
                }

                $tokenInfoResponse = Http::timeout(10)
                    ->get('https://oauth2.googleapis.com/tokeninfo', [
                        'id_token' => $credential,
                    ]);

                if ($tokenInfoResponse->failed()) {
                    Log::warning('Google One Tap token verification failed', [
                        'status' => $tokenInfoResponse->status(),
                    ]);
                    return response()->json(['message' => 'Invalid Google credential'], 401);
                }

                $payload = $tokenInfoResponse->json();
                if (!is_array($payload) || empty($payload['email']) || empty($payload['sub'])) {
                    return response()->json(['message' => 'Invalid Google credential'], 401);
                }

                if (($payload['aud'] ?? null) !== $googleClientId) {
                    return response()->json(['message' => 'Invalid credential audience'], 400);
                }

                $issuer = $payload['iss'] ?? null;
                if (!in_array($issuer, ['accounts.google.com', 'https://accounts.google.com'], true)) {
                    return response()->json(['message' => 'Invalid credential issuer'], 401);
                }

                if (!filter_var($payload['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
                    return response()->json(['message' => 'Google account email is not verified'], 401);
                }

                if (!isset($payload['exp']) || (int) $payload['exp'] < now()->getTimestamp()) {
                    return response()->json(['message' => 'Google credential has expired'], 401);
                }

                $email = $payload['email'];
                $name = $payload['name'] ?? $payload['email'];
                $firstName = $payload['given_name'] ?? null;
                $lastName = $payload['family_name'] ?? null;
                $googleAvatar = $payload['picture'] ?? null;
                $googleId = $payload['sub'] ?? null;
                
                // Find or create user
                $user = User::where('email', $email)->first();
                
                if (!$user) {
                    $displayName = $name;
                    if ($firstName || $lastName) {
                        $displayName = trim(($firstName ?? '') . ' ' . ($lastName ?? ''));
                    }
                    $user = User::create([
                        'name' => $displayName,
                        'first_name' => $firstName ?: null,
                        'last_name' => $lastName ?: null,
                        'email' => $email,
                        'password' => Hash::make(bin2hex(random_bytes(16))),
                        'google_avatar' => $googleAvatar,
                        'email_verified_at' => now(),
                        'verified' => true,
                    ]);
                    WelcomeAccountService::handleAccountRegistration($user);
                } else {
                    $updateData = [];
                    if ($googleAvatar && $user->google_avatar !== $googleAvatar) {
                        $updateData['google_avatar'] = $googleAvatar;
                    }
                    if (!$user->email_verified_at) {
                        $updateData['email_verified_at'] = now();
                    }
                    if (!$user->verified) {
                        $updateData['verified'] = true;
                    }
                    // Update first/last name from Google if not already set
                    if (!$user->first_name && $firstName) {
                        $updateData['first_name'] = $firstName;
                    }
                    if (!$user->last_name && $lastName) {
                        $updateData['last_name'] = $lastName;
                    }
                    $existingNameIsEmailDerived = !$user->name || $user->name === $email || $user->name === strstr($email, '@', true);
                    $googleDisplayName = null;
                    if ($firstName && $lastName) {
                        $googleDisplayName = trim($firstName . ' ' . $lastName);
                    } elseif (isset($name) && $name && $name !== $email) {
                        $googleDisplayName = $name;
                    }
                    if ($existingNameIsEmailDerived && $googleDisplayName) {
                        $updateData['name'] = $googleDisplayName;
                    } elseif (!$user->name && isset($name) && $name) {
                        $updateData['name'] = $name;
                    }
                    if (!empty($updateData)) {
                        $user->update($updateData);
                    }
                }

                $token = $user->createToken('google_token')->plainTextToken;
                $user->refresh();

                return response()->json([
                    'user' => $user,
                    'token' => $token,
                ]);

            } catch (\Throwable $e) {
                Log::error('Google One Tap credential validation failed', ['exception' => $e->getMessage()]);
                return response()->json(['message' => 'Google credential validation failed'], 401);
            }
        }

        // GET request - return redirect URL (legacy OAuth flow)
        if ($request->isMethod('GET')) {
            $state = $this->createGoogleOAuthState();

            session(['google_oauth_state' => $state]);

            $params = http_build_query([
                'client_id' => $googleClientId,
                'redirect_uri' => $redirectUri,
                'response_type' => 'code',
                'scope' => 'openid email profile',
                'access_type' => 'online',
                'state' => $state,
            ]);

            $url = 'https://accounts.google.com/o/oauth2/auth?' . $params;

            return response()->json(['url' => $url, 'state' => $state]);
        }

        // POST request - handle callback with authorization code
        $code = $request->input('code');
        $error = $request->input('error');
        $state = $request->input('state');

        if ($error) {
            return response()->json(['message' => is_string($error) ? $error : 'Google authorization failed'], 400);
        }

        if (!$this->isValidGoogleOAuthState(is_string($state) ? $state : null)) {
            return response()->json(['message' => 'Invalid or expired Google sign-in request. Please try again.'], 400);
        }

        if ($request->hasSession()) {
            $sessionState = $request->session()->pull('google_oauth_state');
            if ($sessionState && !hash_equals((string) $sessionState, (string) $state)) {
                return response()->json(['message' => 'Google sign-in session could not be verified. Please try again.'], 400);
            }
        }

        if (!$code || !is_string($code)) {
            return response()->json(['message' => 'Authorization code required'], 400);
        }

        if (!$googleClientSecret) {
            Log::error('Google OAuth failed: GOOGLE_CLIENT_SECRET is not configured');
            return response()->json(['message' => 'Google OAuth is not fully configured'], 500);
        }

        // Exchange code for tokens using the exact same redirect URI as the authorization request.
        try {
            $response = Http::asForm()->timeout(15)->post('https://oauth2.googleapis.com/token', [
                'client_id' => $googleClientId,
                'client_secret' => $googleClientSecret,
                'code' => $code,
                'grant_type' => 'authorization_code',
                'redirect_uri' => $redirectUri,
            ]);

            if ($response->failed()) {
                Log::warning('Google token exchange failed', [
                    'status' => $response->status(),
                    'error' => $response->json('error'),
                ]);
                return response()->json(['message' => 'Failed to obtain Google access token'], 401);
            }

            $tokenData = $response->json();
            $accessToken = is_array($tokenData) ? ($tokenData['access_token'] ?? null) : null;
            if (!$accessToken) {
                return response()->json(['message' => 'Failed to obtain Google access token'], 401);
            }

            // Get user info from Google
            $userResponse = Http::withToken($accessToken)
                ->timeout(15)
                ->get('https://www.googleapis.com/oauth2/v2/userinfo');

            if ($userResponse->failed()) {
                Log::warning('Google user info request failed', ['status' => $userResponse->status()]);
                return response()->json(['message' => 'Failed to load Google account profile'], 401);
            }

            $googleUser = $userResponse->json();
            if (!is_array($googleUser)) {
                return response()->json(['message' => 'Failed to load Google account profile'], 401);
            }

            $email = $googleUser['email'] ?? null;
            $firstName = $googleUser['given_name'] ?? null;
            $lastName = $googleUser['family_name'] ?? null;
            if (!$email) {
                return response()->json(['message' => 'Google account email is required'], 422);
            }

            // Find or create user
            $user = User::where('email', $email)->first();
            $googleAvatar = $googleUser['picture'] ?? null;

            if (!$user) {
                $displayName = $googleUser['name'] ?? $email;
                if ($firstName || $lastName) {
                    $displayName = trim(($firstName ?? '') . ' ' . ($lastName ?? ''));
                }
                $user = User::create([
                    'name' => $displayName,
                    'first_name' => $firstName ?: null,
                    'last_name' => $lastName ?: null,
                    'email' => $email,
                    'password' => Hash::make(bin2hex(random_bytes(16))),
                    'google_avatar' => $googleAvatar,
                    'email_verified_at' => now(),
                    'verified' => true,
                ]);
                WelcomeAccountService::handleAccountRegistration($user);
            } else {
                $updateData = [];
                if ($googleAvatar && $user->google_avatar !== $googleAvatar) {
                    $updateData['google_avatar'] = $googleAvatar;
                }
                if (!$user->email_verified_at) {
                    $updateData['email_verified_at'] = now();
                }
                if (!$user->verified) {
                    $updateData['verified'] = true;
                }
                if (!$user->first_name && $firstName) {
                    $updateData['first_name'] = $firstName;
                }
                if (!$user->last_name && $lastName) {
                    $updateData['last_name'] = $lastName;
                }
                $existingNameIsEmailDerived = !$user->name || $user->name === $email || $user->name === strstr($email, '@', true);
                $googleDisplayName = null;
                if ($firstName && $lastName) {
                    $googleDisplayName = trim($firstName . ' ' . $lastName);
                } elseif (isset($googleUser['name']) && $googleUser['name'] && $googleUser['name'] !== $email) {
                    $googleDisplayName = $googleUser['name'];
                }
                if ($existingNameIsEmailDerived && $googleDisplayName) {
                    $updateData['name'] = $googleDisplayName;
                } elseif (!$user->name && isset($googleUser['name'])) {
                    $updateData['name'] = $googleUser['name'];
                }
                if (!empty($updateData)) {
                    $user->update($updateData);
                }
            }

            $token = $user->createToken('google_token')->plainTextToken;
            $user->refresh();

            return response()->json([
                'user' => $user,
                'token' => $token,
            ]);

        } catch (\Throwable $e) {
            Log::error('Google OAuth failed', ['exception' => $e->getMessage()]);
            return response()->json(['message' => 'Google OAuth failed'], 401);
        }
    }

    private function googleRedirectUri(): string
    {
        $configured = config('services.google.redirect_uri');
        if (is_string($configured) && trim($configured) !== '') {
            return trim($configured);
        }

        return rtrim((string) config('app.frontend_url'), '/') . '/auth/google/callback';
    }

    private function createGoogleOAuthState(): string
    {
        return Crypt::encryptString(json_encode([
            'nonce' => bin2hex(random_bytes(16)),
            'expires_at' => now()->addMinutes(15)->getTimestamp(),
        ], JSON_THROW_ON_ERROR));
    }

    private function isValidGoogleOAuthState(?string $state): bool
    {
        if (!$state) {
            return false;
        }

        try {
            $payload = json_decode(Crypt::decryptString($state), true, 512, JSON_THROW_ON_ERROR);
        } catch (\Throwable $e) {
            return false;
        }

        if (!is_array($payload) || empty($payload['nonce']) || !isset($payload['expires_at'])) {
            return false;
        }

        return is_numeric($payload['expires_at']) && (int) $payload['expires_at'] >= now()->getTimestamp();
    }
}
