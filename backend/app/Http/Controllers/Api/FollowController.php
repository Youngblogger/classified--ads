<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ad;
use App\Models\Follow;
use App\Models\User;
use App\Services\NotificationService;
use App\Services\ReviewerNameUtility;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class FollowController extends Controller
{
    private function resolveAuthenticatedUser(Request $request): ?User
    {
        $sanctumUser = $request->user();
        if ($sanctumUser instanceof User) {
            return $sanctumUser;
        }

        $token = $request->bearerToken();
        if (!$token) {
            return null;
        }

        // Try Sanctum personal access token manually (in case route is not behind auth.api)
        try {
            $accessToken = \Laravel\Sanctum\PersonalAccessToken::findToken($token);
            if ($accessToken && $accessToken->tokenable instanceof User) {
                $tokenable = $accessToken->tokenable;
                if (!$tokenable->banned_at && !$tokenable->suspended_at && $tokenable->role !== 'admin') {
                    $accessToken->last_used_at = now();
                    $accessToken->save();
                    $request->setUserResolver(fn () => $tokenable);
                    return $tokenable;
                }
            }
        } catch (\Throwable $e) {
            // ignore and try Laravel verification
        }

        return $this->resolveSupabaseUser($token, $request);
    }

    private function resolveSupabaseUser(string $token, Request $request): ?User
    {
        $supabaseUrl = rtrim((string) (env('SUPABASE_URL') ?: env('NEXT_PUBLIC_SUPABASE_URL') ?: config('services.supabase.url')), '/');
        $supabaseAnonKey = (string) (env('SUPABASE_ANON_KEY') ?: env('NEXT_PUBLIC_SUPABASE_ANON_KEY') ?: config('services.supabase.anon_key'));

        if ($supabaseUrl === '' || $supabaseAnonKey === '') {
            return null;
        }

        try {
            $response = Http::timeout(5)
                ->withHeaders([
                    'Authorization' => 'Bearer ' . $token,
                    'apikey' => $supabaseAnonKey,
                ])
                ->get($supabaseUrl . '/auth/v1/user');

            if (!$response->successful()) {
                return null;
            }

            $payload = $response->json();
            $email = is_array($payload) ? ($payload['email'] ?? null) : null;
            if (!is_string($email) || trim($email) === '') {
                return null;
            }

            // Only map to an existing verified local account. Never create placeholder users.
            $user = User::whereRaw('LOWER(email) = ?', [strtolower(trim($email))])->first();
            if (!$user) {
                return null;
            }
            if ($user->banned_at || $user->suspended_at || $user->role === 'admin') {
                return null;
            }

            $request->setUserResolver(fn () => $user);
            return $user;
        } catch (\Throwable $e) {
            Log::warning('Follow auth Supabase verification failed', ['error' => $e->getMessage()]);
            return null;
        }
    }

    private function resolveTargetUserId($rawUserId): ?int
    {
        if ($rawUserId === null || $rawUserId === '') {
            return null;
        }
        if (is_int($rawUserId) || (is_string($rawUserId) && ctype_digit($rawUserId)) || (is_numeric($rawUserId) && (int)$rawUserId == $rawUserId)) {
            $id = (int) $rawUserId;
            return $id > 0 ? $id : null;
        }
        // Do not hash arbitrary external IDs into local integer IDs.
        return null;
    }

    private function requireAuthUser(Request $request): array
    {
        $user = $this->resolveAuthenticatedUser($request);
        if (!$user) {
            return [null, response()->json([
                'success' => false,
                'message' => 'Unauthenticated. Please login.',
            ], 401)];
        }
        return [$user, null];
    }

    public function follow(Request $request)
    {
        $request->validate([
            'following_id' => 'required',
        ]);

        [$user, $errorResponse] = $this->requireAuthUser($request);
        if ($errorResponse) return $errorResponse;

        $followerId = (int) $user->id;
        $followingId = $this->resolveTargetUserId($request->input('following_id'));
        if (!$followingId) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid following_id',
            ], 400);
        }

        $target = User::find($followingId);
        if (!$target) {
            return response()->json([
                'success' => false,
                'message' => 'User not found',
            ], 404);
        }

        if ($followerId === $followingId) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot follow yourself',
            ], 400);
        }

        $existingFollow = Follow::where('follower_id', $followerId)
            ->where('following_id', $followingId)
            ->first();

        if ($existingFollow) {
            return response()->json([
                'success' => true,
                'is_following' => true,
                'followers_count' => Follow::getFollowersCount($followingId),
                'following_count' => Follow::getFollowingCount($followerId),
                'message' => 'Already following',
            ]);
        }

        try {
            $follow = Follow::create([
                'follower_id' => $followerId,
                'following_id' => $followingId,
            ]);
        } catch (\Illuminate\Database\QueryException $e) {
            // Unique constraint race: treat as already-following.
            $follow = Follow::where('follower_id', $followerId)
                ->where('following_id', $followingId)
                ->first();
            if (!$follow) throw $e;
        }

        Log::info('User followed', [
            'follower_id' => $followerId,
            'following_id' => $followingId,
            'follow_id' => $follow->id ?? null,
        ]);

        return response()->json([
            'success' => true,
            'is_following' => true,
            'followers_count' => Follow::getFollowersCount($followingId),
            'following_count' => Follow::getFollowingCount($followerId),
            'message' => 'Following successfully',
        ]);
    }

    public function unfollow(Request $request)
    {
        $request->validate([
            'following_id' => 'required',
        ]);

        [$user, $errorResponse] = $this->requireAuthUser($request);
        if ($errorResponse) return $errorResponse;

        $followerId = (int) $user->id;
        $followingId = $this->resolveTargetUserId($request->input('following_id'));
        if (!$followingId) {
            return response()->json(['success' => false, 'message' => 'Invalid following_id'], 400);
        }

        if ($followerId === $followingId) {
            return response()->json(['success' => false, 'message' => 'You cannot follow yourself'], 400);
        }

        $follow = Follow::where('follower_id', $followerId)
            ->where('following_id', $followingId)
            ->first();

        if (!$follow) {
            return response()->json([
                'success' => true,
                'is_following' => false,
                'followers_count' => Follow::getFollowersCount($followingId),
                'following_count' => Follow::getFollowingCount($followerId),
                'message' => 'Already not following',
            ]);
        }

        $follow->delete();

        return response()->json([
            'success' => true,
            'is_following' => false,
            'followers_count' => Follow::getFollowersCount($followingId),
            'following_count' => Follow::getFollowingCount($followerId),
            'message' => 'Unfollowed successfully',
        ]);
    }

    public function checkFollow(Request $request)
    {
        $authUser = $this->resolveAuthenticatedUser($request);
        $rawFollowingId = $request->input('following_id');
        $followingId = $this->resolveTargetUserId($rawFollowingId);

        if (!$followingId) {
            return response()->json([
                'is_following' => false,
                'followers_count' => 0,
                'following_count' => 0,
            ], 200);
        }

$isFollowing = $authUser ? Follow::isFollowing((int) $authUser->id, $followingId) : false;

        return response()->json([
            'is_following' => $isFollowing,
            'followers_count' => Follow::getFollowersCount($followingId),
            'following_count' => $authUser ? Follow::getFollowingCount((int) $authUser->id) : 0,
        ]);
    }

    public function followers(Request $request, $userId)
    {
        $targetId = $this->resolveTargetUserId($userId);
        if (!$targetId) {
            return response()->json(['message' => 'Invalid user id'], 400);
        }
        User::findOrFail($targetId);
        $followers = Follow::where('following_id', $targetId)
            ->with('follower:id,name,avatar,google_avatar,facebook_avatar,verified')
            ->orderBy('created_at', 'desc')
            ->paginate(20);

        return response()->json($followers);
    }

    public function following(Request $request, $userId)
    {
        $targetId = $this->resolveTargetUserId($userId);
        if (!$targetId) {
            return response()->json(['message' => 'Invalid user id'], 400);
        }
        User::findOrFail($targetId);
        $following = Follow::where('follower_id', $targetId)
            ->with('following:id,name,avatar,google_avatar,facebook_avatar,verified')
            ->orderBy('created_at', 'desc')
            ->paginate(20);

        return response()->json($following);
    }

    public function followingFeed(Request $request)
    {
        [$user, $errorResponse] = $this->requireAuthUser($request);
        if ($errorResponse) return $errorResponse;
        $userId = (int) $user->id;

        $followingIds = Follow::where('follower_id', $userId)
            ->pluck('following_id')
            ->toArray();

        if (empty($followingIds)) {
            return response()->json([
                'data' => [],
                'message' => 'You are not following anyone yet'
            ]);
        }

        $ads = Ad::with(['user:id,name,avatar,google_avatar,facebook_avatar,verified', 'images', 'category', 'location'])
            ->whereIn('user_id', $followingIds)
            ->where('status', 'active')
            ->orderBy('created_at', 'desc')
            ->paginate(20);

        return response()->json($ads);
    }

    public function suggestedSellers(Request $request)
    {
        [$user, $errorResponse] = $this->requireAuthUser($request);
        if ($errorResponse) return $errorResponse;
        $userId = (int) $user->id;

        $followingIds = Follow::where('follower_id', $userId)
            ->pluck('following_id')
            ->toArray();

        $followingIds[] = $userId;

        $sellers = User::whereNotIn('id', $followingIds)
            ->withCount('ads')
            ->whereHas('ads', function ($query) {
                $query->where('status', 'active');
            })
            ->orderBy('ads_count', 'desc')
            ->limit(10)
            ->get()
            ->map(function ($seller) {
                return [
                    'id' => $seller->id,
                    'name' => $seller->name,
                    'avatar' => $seller->avatar_url,
                    'verified' => $seller->verified,
                    'ads_count' => $seller->ads_count,
                    'followers_count' => Follow::getFollowersCount($seller->id),
                    'is_following' => false,
                ];
            });

        return response()->json(['data' => $sellers]);
    }

    public function userStats(Request $request, $userId)
    {
        $targetId = $this->resolveTargetUserId($userId);
        if (!$targetId) {
            return response()->json(['message' => 'Invalid user id'], 400);
        }

        $user = User::find($targetId);
        if (!$user) {
            return response()->json(['message' => 'User not found'], 404);
        }

        $followersCount = Follow::getFollowersCount($targetId);
        $followingCount = Follow::getFollowingCount($targetId);
        $adsCount = Ad::where('user_id', $targetId)->where('status', 'active')->count();

        $authUser = $this->resolveAuthenticatedUser($request);
        $isFollowing = $authUser ? Follow::isFollowing((int) $authUser->id, $targetId) : false;

        return response()->json([
            'followers_count' => $followersCount,
            'following_count' => $followingCount,
            'ads_count' => $adsCount,
            'is_following' => $isFollowing,
        ]);
    }
}
