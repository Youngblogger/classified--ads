<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\Api\NotificationResource;
use App\Models\Notification;
use App\Models\User;
use App\Services\CacheService;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function index(Request $request)
    {
        $perPage = min((int) $request->input('per_page', 20), 50);

        $query = $request->user()->notifications();

        if ($request->boolean('unread')) {
            $query->whereNull('read_at');
        }

        if ($request->boolean('read')) {
            $query->whereNotNull('read_at');
        }

        if ($request->filled('type') && $request->input('type') !== 'all') {
            $query->where('type', $request->input('type'));
        }

        $notifications = $query
            ->orderBy('created_at', 'desc')
            ->paginate($perPage);

        return NotificationResource::collection($notifications);
    }

    public function show(Request $request, $id)
    {
        $notification = $request->user()
            ->notifications()
            ->where('id', $id)
            ->firstOrFail();

        return response()->json(['data' => new NotificationResource($notification)]);
    }

    public function unread(Request $request)
    {
        $notifications = $request->user()
            ->notifications()
            ->whereNull('read_at')
            ->orderBy('created_at', 'desc')
            ->limit(20)
            ->get();

        return NotificationResource::collection($notifications);
    }

    public function unreadCount(Request $request)
    {
        $user = $request->user();
        $cacheKey = 'unread_count:' . $user->id;

        $count = CacheService::remember($cacheKey, CacheService::TTL_UNREAD_COUNT, function () use ($user) {
            return $user->notifications()->whereNull('read_at')->count();
        });

        return response()->json(['count' => $count])
            ->header('Cache-Control', 'private, max-age=60');
    }

    public function markAsRead(Request $request, $id)
    {
        $notification = $request->user()
            ->notifications()
            ->where('id', $id)
            ->firstOrFail();

        $notification->update(['read_at' => now()]);
        CacheService::clearUnreadCount($request->user()->id);

        return response()->json(['message' => 'Notification marked as read']);
    }

    public function markAsUnread(Request $request, $id)
    {
        $notification = $request->user()
            ->notifications()
            ->where('id', $id)
            ->firstOrFail();

        $notification->update(['read_at' => null]);
        CacheService::clearUnreadCount($request->user()->id);

        return response()->json(['message' => 'Notification marked as unread']);
    }

    public function markAllAsRead(Request $request)
    {
        $request->user()
            ->notifications()
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        CacheService::clearUnreadCount($request->user()->id);

        return response()->json(['message' => 'All notifications marked as read']);
    }

    public function destroy(Request $request, $id)
    {
        $notification = $request->user()
            ->notifications()
            ->where('id', $id)
            ->firstOrFail();

        $notification->delete();
        CacheService::clearUnreadCount($request->user()->id);

        return response()->json(['message' => 'Notification deleted']);
    }

    public function deleteAll(Request $request)
    {
        $request->user()
            ->notifications()
            ->delete();

        CacheService::clearUnreadCount($request->user()->id);

        return response()->json(['message' => 'All notifications deleted']);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'type' => 'required|string|max:100',
            'title' => 'required|string|max:255',
            'message' => 'required|string|max:2000',
            'data' => 'nullable|array',
        ]);

        // Only allow the authenticated user to create notifications for themselves.
        $notification = Notification::create([
            'user_id' => $request->user()->id,
            'type' => $validated['type'],
            'title' => $validated['title'],
            'message' => $validated['message'],
            'data' => $validated['data'] ?? null,
        ]);

        CacheService::clearUnreadCount($request->user()->id);

        return response()->json([
            'success' => true,
            'message' => 'Notification created',
            'data' => $notification,
        ], 201);
    }

    public function preferences(Request $request)
    {
        return response()->json([
            'data' => $request->user()->notification_settings ?? [],
        ]);
    }

    public function updatePreferences(Request $request)
    {
        $validated = $request->validate([
            'email_notifications' => 'sometimes|boolean',
            'push_notifications' => 'sometimes|boolean',
            'sms_notifications' => 'sometimes|boolean',
            'followed_sellers_email' => 'sometimes|boolean',
            'messages_email' => 'sometimes|boolean',
            'offers_email' => 'sometimes|boolean',
            'marketing_email' => 'sometimes|boolean',
        ]);

        $user = $request->user();
        $settings = array_merge($user->notification_settings ?? [], $validated);
        $user->update(['notification_settings' => $settings]);

        return response()->json([
            'success' => true,
            'message' => 'Notification preferences updated',
            'data' => $settings,
        ]);
    }
}
