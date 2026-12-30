<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Broadcast;
use App\Models\User;
use App\Models\Notification;
use Illuminate\Http\Request;

class BroadcastController extends Controller
{
    public function index(Request $request)
    {
        $query = Broadcast::query();

        if ($request->status) {
            $query->where('status', $request->status);
        }

        $broadcasts = $query->orderBy('created_at', 'desc')->paginate(20);

        return response()->json($broadcasts);
    }

    public function show($id)
    {
        $broadcast = Broadcast::with('creator')->findOrFail($id);

        $notifications = Notification::with('user')
            ->where('type', 'broadcast')
            ->where('data->broadcast_id', (int) $id)
            ->orderBy('created_at', 'desc')
            ->limit(100)
            ->get();

        return response()->json(array_merge($broadcast->toArray(), [
            'notifications' => $notifications,
        ]));
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'message' => 'required|string|max:1000',
            'recipient_type' => 'required|in:all,users,admins,verified',
            'type' => 'sometimes|in:info,warning,success,error',
        ]);

        $broadcast = Broadcast::create([
            'created_by' => $request->user()->id,
            'title' => $validated['title'],
            'message' => $validated['message'],
            'type' => $validated['type'] ?? 'info',
            'target' => $validated['recipient_type'] === 'verified' ? 'specific' : $validated['recipient_type'],
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        // Get recipients
        $query = User::query();
        
        switch ($validated['recipient_type']) {
            case 'admins':
                $query->where('role', 'admin');
                break;
            case 'verified':
                $query->whereNotNull('email_verified_at');
                break;
            case 'users':
                $query->where('role', 'user');
                break;
            // 'all' - no filter
        }

        $recipients = $query->get();

        if ($validated['recipient_type'] === 'verified') {
            $broadcast->update(['target_users' => $recipients->pluck('id')->values()->all()]);
        }

        $count = 0;
        $emailsSent = 0;

        foreach ($recipients as $user) {
            \App\Services\NotificationService::send(
                $user->id,
                'broadcast',
                $validated['title'],
                $validated['message'],
                ['broadcast_id' => $broadcast->id],
                false
            );
            $count++;

            if ($user->role !== 'admin' && \App\Services\NotificationService::sendMarketingEmail($user, $validated['title'], $validated['message'])) {
                $emailsSent++;
            }
        }

        $broadcast->update(['recipients_count' => $count]);

        return response()->json([
            'message' => 'Broadcast sent',
            'broadcast' => $broadcast,
            'recipient_count' => $count,
            'emails_sent' => $emailsSent,
        ], 201);
    }

    public function resend($id)
    {
        $broadcast = Broadcast::findOrFail($id);

        $broadcast->update([
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        return response()->json(['message' => 'Broadcast resent', 'broadcast' => $broadcast]);
    }

    public function destroy($id)
    {
        $broadcast = Broadcast::findOrFail($id);
        
        // Delete related notifications
        Notification::where('data->broadcast_id', $id)->delete();
        
        $broadcast->delete();

        return response()->json(['message' => 'Broadcast deleted']);
    }
}
