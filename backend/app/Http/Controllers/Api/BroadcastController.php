<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Broadcast;
use App\Models\User;
use App\Models\Notification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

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

    public function recipientCounts(Request $request)
    {
        $types = ['all', 'unverified', 'verified', 'admins'];
        $counts = [];
        foreach ($types as $type) {
            $counts[$type] = $this->recipientQuery($type)->count();
        }

        return response()->json([
            'counts' => $counts,
        ]);
    }

    public function show($id)
    {
        $broadcast = Broadcast::with('creator')->findOrFail($id);

        $notifications = Notification::with('user')
            ->where('type', 'broadcast')
            ->orderBy('created_at', 'desc')
            ->get()
            ->filter(fn ($notification) => (int) ($notification->data['broadcast_id'] ?? 0) === (int) $id)
            ->take(100)
            ->values();

        return response()->json(array_merge($broadcast->toArray(), [
            'notifications' => $notifications,
        ]));
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'message' => 'required|string|max:1000',
            'recipient_type' => 'required|in:all,users,admins,verified,unverified',
            'type' => 'sometimes|in:info,warning,success,error',
        ]);

        $recipients = $this->resolveRecipients($validated['recipient_type']);

        $broadcast = DB::transaction(function () use ($request, $validated, $recipients) {
            $broadcast = Broadcast::create([
                'created_by' => $request->user()->id,
                'title' => $validated['title'],
                'message' => $validated['message'],
                'type' => $validated['type'] ?? 'info',
                'target' => $validated['recipient_type'] === 'verified' ? 'specific' : $validated['recipient_type'],
                'status' => 'sent',
                'sent_at' => now(),
                'target_users' => $validated['recipient_type'] === 'verified'
                    ? $recipients->pluck('id')->values()->all()
                    : null,
                'recipients_count' => $recipients->count(),
            ]);

            $this->deliverToRecipients($broadcast, $recipients);

            return $broadcast->fresh();
        });

        return response()->json([
            'message' => 'Broadcast sent',
            'broadcast' => $broadcast,
            'recipient_count' => $broadcast->recipients_count,
            'emails_sent' => $this->lastEmailsSent,
        ], 201);
    }

    public function resend($id)
    {
        $broadcast = Broadcast::findOrFail($id);

        $recipients = $this->resolveBroadcastRecipients($broadcast);

        DB::transaction(function () use ($broadcast, $recipients) {
            $broadcast->update([
                'status' => 'sent',
                'sent_at' => now(),
                'recipients_count' => $recipients->count(),
            ]);

            $this->deliverToRecipients($broadcast, $recipients);
        });

        return response()->json([
            'message' => 'Broadcast resent',
            'broadcast' => $broadcast->fresh(),
            'recipient_count' => $recipients->count(),
            'emails_sent' => $this->lastEmailsSent,
        ]);
    }

    public function destroy($id)
    {
        $broadcast = Broadcast::findOrFail($id);

        DB::transaction(function () use ($broadcast, $id) {
            // Delete related notifications (filter in PHP for portability across DB drivers).
            $notificationIds = Notification::where('type', 'broadcast')
                ->get()
                ->filter(fn ($notification) => (int) ($notification->data['broadcast_id'] ?? 0) === (int) $id)
                ->pluck('id');
            Notification::whereIn('id', $notificationIds)->delete();

            $broadcast->delete();
        });

        return response()->json(['message' => 'Broadcast deleted']);
    }

    protected int $lastEmailsSent = 0;

    protected function recipientQuery(string $recipientType)
    {
        $query = User::query();

        switch ($recipientType) {
            case 'admins':
                $query->where('role', 'admin');
                break;
            case 'verified':
                $query->whereNotNull('email_verified_at');
                break;
            case 'unverified':
                $query->whereNull('email_verified_at')->where('role', '!=', 'admin');
                break;
            case 'users':
                $query->where('role', 'user');
                break;
            // 'all' - no filter
        }

        return $query;
    }

    protected function resolveRecipients(string $recipientType)
    {
        return $this->recipientQuery($recipientType)->get();
    }

    protected function resolveBroadcastRecipients(Broadcast $broadcast)
    {
        if ($broadcast->target === 'specific') {
            $ids = is_array($broadcast->target_users) ? $broadcast->target_users : [];

            return User::whereIn('id', $ids)->get();
        }

        return $this->resolveRecipients($broadcast->target);
    }

    protected function deliverToRecipients(Broadcast $broadcast, $recipients): void
    {
        $emailsSent = 0;

        foreach ($recipients as $user) {
            \App\Services\NotificationService::send(
                $user->id,
                'broadcast',
                $broadcast->title,
                $broadcast->message,
                ['broadcast_id' => $broadcast->id],
                false
            );

            if ($user->role !== 'admin' && \App\Services\NotificationService::sendMarketingEmail($user, $broadcast->title, $broadcast->message)) {
                $emailsSent++;
            }
        }

        $this->lastEmailsSent = $emailsSent;
    }
}
