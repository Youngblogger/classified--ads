<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;

use App\Services\OtpService;
use App\Services\ReferralService;
use App\Services\AdminEmailNotificationService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Redirect;
use Illuminate\Support\Facades\Validator;
use Laravel\Sanctum\Sanctum;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    public function __construct(
        private OtpService $otpService,
        private ReferralService $referralService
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
            'first_name' => 'nullable|string|max:100',
            'last_name' => 'nullable|string|max:100',
            'name' => 'nullable|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'password' => 'required|string|min:8|confirmed',
            'phone' => 'nullable|string|max:20',
            'referral_code' => 'nullable|string|max:20',
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        $referralCode = $request->input('referral_code');

        $firstName = $request->input('first_name');
        $lastName = $request->input('last_name');
        $name = $request->input('name');

        // Build display name from first_name/last_name if provided,
        // otherwise fall back to the legacy name field
        if ($firstName || $lastName) {
            $displayName = trim(($firstName ?? '') . ' ' . ($lastName ?? ''));
        } elseif ($name) {
            $displayName = $name;
        } else {
            $displayName = 'User';
        }

        $user = User::create([
            'name' => $displayName,
            'first_name' => $firstName ?: null,
            'last_name' => $lastName ?: null,
            'email' => $request->email,
            'password' => Hash::make($request->password),
            'phone' => $request->phone,
        ]);

        if ($referralCode) {
            $this->referralService->applyReferralCode($referralCode, $user->id);
        }

        // Send email notification to admin about new user registration
        try {
            AdminEmailNotificationService::newUserRegistered($user);
        } catch (\Exception $e) {
            // Log error but don't fail the request
        }

        $token = $user->createToken('auth_token', ['*'], now()->addHours(24))->plainTextToken;

        return response()->json([
            'user' => $user,
            'token' => $token,
            'token_expires_at' => now()->addHours(24)->toIso8601String(),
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

        if (!Auth::attempt([$loginField => $request->login, 'password' => $request->password])) {
            return response()->json(['message' => 'Invalid credentials'], 401);
        }

        $user = Auth::user();
        
        // Check if user's email is verified (skip for admin users)
        $isVerified = $user->role === 'admin' || $user->isEmailVerified();
        
        // If not verified, generate OTP and require verification
        if (!$isVerified) {
            // Generate OTP for unverified users trying to login
            $otpData = $this->otpService->createOrUpdateVerification($user);
            
            try {
                $this->otpService->sendOtpEmail($user, $otpData['otp']);
            } catch (\Exception $e) {
                \Illuminate\Support\Facades\Log::error('OTP email failed: ' . $e->getMessage());
            }
            
            // Return requires_verification flag
            return response()->json([
                'message' => 'Please verify your email to continue.',
                'requires_verification' => true,
                'email' => $user->email,
                'user_id' => $user->id,
                'expires_at' => $otpData['expires_at']->toIso8601String(),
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
                'email' => $user->email,
                'phone' => $user->phone,
                'avatar' => $user->avatar,
                'avatar_url' => $user->avatar,
                'google_avatar' => $user->google_avatar,
                'facebook_avatar' => $user->facebook_avatar,
                'role' => $user->role,
                'status' => $user->status,
                'verified' => $user->verified,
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
        $validator = Validator::make($request->all(), [
            'first_name' => 'nullable|string|max:100',
            'last_name' => 'nullable|string|max:100',
            'name' => 'nullable|string|max:255',
            'review_display_name' => 'nullable|string|max:30',
            'phone' => 'nullable|string|max:30',
            'location' => 'nullable|string|max:255',
            'location_id' => 'nullable|integer',
        ]);

        if ($validator->fails()) {
            return response()->json(['success' => false, 'message' => 'Validation failed', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        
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
            $user->review_display_name = $request->review_display_name;
        }
        if ($request->has('phone')) {
            $user->phone = $request->phone;
        }
        if ($request->has('location')) {
            $user->location = $request->location;
        }
        if ($request->has('location_id')) {
            $user->location_id = $request->location_id;
        }
        $user->save();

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

            return response()->json([
                'success' => true,
                'message' => 'Avatar updated successfully',
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'avatar' => $user->avatar,
                    'avatar_url' => $user->avatar,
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

        // Delete user's wallet if exists
        if ($user->wallet) {
            $user->wallet->delete();
        }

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
        $appUrl = config('app.frontend_url');

        if (!$googleClientId) {
            return response()->json(['message' => 'Google OAuth not configured'], 500);
        }

        // Check for One Tap JWT credential
        $credential = $request->input('credential');
        
        if ($credential) {
            // Handle Google One Tap credential
            try {
                // Decode the JWT payload (without verification for now - we'll verify the audience)
                $parts = explode('.', $credential);
                if (count($parts) !== 3) {
                    return response()->json(['message' => 'Invalid credential format'], 400);
                }
                
                $payload = json_decode(base64_decode($parts[1]), true);
                
                if (!$payload || !isset($payload['email'])) {
                    return response()->json(['message' => 'Invalid credential payload'], 400);
                }
                
                // Verify audience matches our client ID
                if (isset($payload['aud']) && $payload['aud'] !== $googleClientId) {
                    return response()->json(['message' => 'Invalid credential audience'], 400);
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

            } catch (\Exception $e) {
                return response()->json(['message' => 'Google credential validation failed: ' . $e->getMessage()], 401);
            }
        }

        // GET request - return redirect URL (legacy OAuth flow)
        if ($request->isMethod('GET')) {
            $redirectUri = rtrim($appUrl, '/') . '/auth/google/callback';
            $state = bin2hex(random_bytes(16));
            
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

            return response()->json(['url' => $url]);
        }

        // POST request - handle callback with authorization code
        $code = $request->input('code');
        $error = $request->input('error');

        $callbackUrl = rtrim($appUrl, '/') . '/auth/google/callback';

        if ($error) {
            return response()->json(['message' => $error], 400);
        }

        if (!$code) {
            return response()->json(['message' => 'Authorization code required'], 400);
        }

        // Exchange code for tokens
        $client = new \GuzzleHttp\Client();
        $redirectUri = $callbackUrl;

        try {
            $response = $client->post('https://oauth2.googleapis.com/token', [
                'form_params' => [
                    'client_id' => $googleClientId,
                    'client_secret' => $googleClientSecret,
                    'code' => $code,
                    'grant_type' => 'authorization_code',
                    'redirect_uri' => $redirectUri,
                ]
            ]);

            $tokenData = json_decode($response->getBody()->getContents(), true);
            $accessToken = $tokenData['access_token'] ?? null;
            if (!$accessToken) {
                return response()->json(['message' => 'Failed to obtain Google access token'], 401);
            }

            // Get user info from Google
            $userResponse = $client->get('https://www.googleapis.com/oauth2/v2/userinfo', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $accessToken,
                ]
            ]);

            $googleUser = json_decode($userResponse->getBody()->getContents(), true);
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

        } catch (\Exception $e) {
            return response()->json(['message' => 'Google OAuth failed: ' . $e->getMessage()], 401);
        }
    }

    public function facebook(Request $request)
    {
        $facebookClientId = config('services.facebook.client_id');
        $facebookClientSecret = config('services.facebook.client_secret');
        $appUrl = config('app.frontend_url');

        if (!$facebookClientId) {
            return response()->json(['message' => 'Facebook OAuth not configured'], 500);
        }

        // GET request - return redirect URL
        if ($request->isMethod('GET')) {
            $redirectUri = rtrim($appUrl, '/') . '/auth/facebook/callback';
            $state = bin2hex(random_bytes(16));
            
            session(['facebook_oauth_state' => $state]);
            
            $params = http_build_query([
                'client_id' => $facebookClientId,
                'redirect_uri' => $redirectUri,
                'response_type' => 'code',
                'scope' => 'email,public_profile',
                'state' => $state,
            ]);

            $url = 'https://www.facebook.com/v18.0/dialog/oauth?' . $params;

            return response()->json(['url' => $url]);
        }

        // POST request - handle callback with authorization code
        $code = $request->input('code');
        $error = $request->input('error');

        $callbackUrl = rtrim($appUrl, '/') . '/auth/facebook/callback';

        if ($error) {
            return response()->json(['message' => $error], 400);
        }

        if (!$code) {
            return response()->json(['message' => 'Authorization code required'], 400);
        }

        // Exchange code for tokens
        $client = new \GuzzleHttp\Client();
        $redirectUri = $callbackUrl;

        try {
            // Exchange code for access token
            $response = $client->post('https://graph.facebook.com/v18.0/oauth/access_token', [
                'query' => [
                    'client_id' => $facebookClientId,
                    'client_secret' => $facebookClientSecret,
                    'code' => $code,
                    'redirect_uri' => $redirectUri,
                ]
            ]);

            $tokenData = json_decode($response->getBody()->getContents(), true);
            $accessToken = $tokenData['access_token'] ?? null;

            if (!$accessToken) {
                return response()->json(['message' => 'Failed to get access token from Facebook'], 400);
            }

            // Get user info from Facebook
            $userResponse = $client->get('https://graph.facebook.com/me', [
                'query' => [
                    'fields' => 'id,name,email,picture',
                    'access_token' => $accessToken,
                ]
            ]);

            $facebookUser = json_decode($userResponse->getBody()->getContents(), true);

            if (!isset($facebookUser['email'])) {
                return response()->json(['message' => 'Email permission required'], 400);
            }

            // Find or create user
            $user = User::where('email', $facebookUser['email'])->first();
            $facebookAvatar = $facebookUser['picture']['data']['url'] ?? null;
            $facebookName = $facebookUser['name'] ?? null;
            $facebookFirstName = null;
            $facebookLastName = null;
            if ($facebookName) {
                $nameParts = preg_split('/\s+/', trim($facebookName), 2);
                $facebookFirstName = $nameParts[0] ?? null;
                $facebookLastName = $nameParts[1] ?? null;
            }

            if (!$user) {
                $user = User::create([
                    'name' => $facebookName ?: 'Facebook User',
                    'first_name' => $facebookFirstName ?: null,
                    'last_name' => $facebookLastName ?: null,
                    'email' => $facebookUser['email'],
                    'password' => Hash::make(bin2hex(random_bytes(16))),
                    'facebook_avatar' => $facebookAvatar,
                ]);
            } else {
                $updateData = [];
                // Update Facebook avatar if changed
                if ($facebookAvatar && $user->facebook_avatar !== $facebookAvatar) {
                    $updateData['facebook_avatar'] = $facebookAvatar;
                }
                if (!$user->first_name && $facebookFirstName) {
                    $updateData['first_name'] = $facebookFirstName;
                }
                if (!$user->last_name && $facebookLastName) {
                    $updateData['last_name'] = $facebookLastName;
                }
                $existingNameIsEmailDerived = !$user->name || $user->name === $facebookUser['email'] || $user->name === strstr($facebookUser['email'], '@', true);
                if ($existingNameIsEmailDerived && $facebookName) {
                    $updateData['name'] = $facebookName;
                } elseif (!$user->name && $facebookName) {
                    $updateData['name'] = $facebookName;
                }
                if (!empty($updateData)) {
                    $user->update($updateData);
                }
            }

            $token = $user->createToken('facebook_token')->plainTextToken;

            return response()->json([
                'user' => [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'facebook_avatar' => $user->facebook_avatar,
                    'avatar' => $user->avatar,
                    'avatar_url' => $user->avatar,
                ],
                'token' => $token,
            ]);

        } catch (\Exception $e) {
            return response()->json(['message' => 'Facebook OAuth failed: ' . $e->getMessage()], 401);
        }
    }
}
