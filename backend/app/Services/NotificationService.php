<?php

namespace App\Services;

use App\Mail\NotificationEmail;
use App\Models\Ad;
use App\Models\Conversation;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class NotificationService
{
    protected static ?string $socketUrl = null;

    public static function preferenceKeyForType(string $type): ?string
    {
        return match ($type) {
            'ad_approved', 'ad_rejected', 'ad_expiring', 'ad_deleted', 'ad_removed', 'ad_published', 'ad_pending', 'ad_paused', 'ad_reactivated', 'ad_closed', 'ad_appeal_submitted', 'ad_appeal_decision' => 'ad_activity',
            'new_message' => 'new_message',
            'new_view' => 'new_view',
            'new_favorite' => 'new_favorite',
            'marketing', 'marketing_email', 'marketing_emails', 'promotion' => 'marketing_emails',
            default => null,
        };
    }

    public static function isTypeEnabled(User $user, string $type): bool
    {
        $preferenceKey = self::preferenceKeyForType($type);
        if ($preferenceKey === null) {
            return true;
        }

        $settings = $user->notificationSettings();

        return (bool) ($settings[$preferenceKey] ?? true);
    }

    public static function send($userId, $type, $title, $message, $data = null, bool $sendEmail = true, bool $sendInApp = true)
    {
        $user = User::find($userId);
        if (!$user || !self::isTypeEnabled($user, (string) $type)) {
            return null;
        }

        if (!$sendInApp && !$sendEmail) {
            return null;
        }

        $notification = null;
        $settings = $user->notificationSettings();
        $inAppEnabled = $sendInApp;
        $emailEnabled = $sendEmail && ($settings['email_notifications'] ?? true);

        if ($inAppEnabled) {
            $notification = Notification::create([
                'user_id' => $userId,
                'type' => $type,
                'title' => $title,
                'message' => $message,
                'data' => $data ?: null,
                'read_at' => null,
            ]);

            CacheService::clearUnreadCount($userId);
        }

        // Types with dedicated email jobs (and callers that send a separate
        // marketing email) handle their own email delivery.
        $emailSent = false;
        if ($emailEnabled && !in_array($type, ['new_ad_followed', 'new_ad_followed_email'], true)) {
            $emailSent = self::sendEmailNotification($user, (string) $title, (string) $message, is_array($data) ? $data : null);
        }

        if ($notification && ($settings['push_notifications'] ?? true)) {
            self::emitToSocket($userId, $notification);
        }

        // Email-only deliveries return true so callers can mark their own
        // delivery markers without creating a visible in-app notification.
        return $notification ?? ($emailSent ? true : null);
    }

    public static function sendEmailNotification(User $user, string $title, string $message, ?array $data = null): bool
    {
        if (!$user->email) {
            return false;
        }

        $actionUrl = $data['action_url'] ?? null;
        $actionLabel = $data['action_label'] ?? null;
        if (!is_string($actionUrl) || trim($actionUrl) === '') {
            $actionUrl = null;
            $slug = $data['ad_slug'] ?? null;
            if (is_string($slug) && $slug !== '') {
                $actionUrl = rtrim((string) config('app.url'), '/') . '/ad/' . $slug;
            }
        }

        try {
            Mail::to($user->email)->send(new NotificationEmail($title, $message, $actionUrl, $actionLabel));
            return true;
        } catch (\Throwable $e) {
            Log::error('Failed to send notification email', [
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);
            return false;
        }
    }

    public static function sendMarketingEmail(User $user, string $title, string $message): bool
    {
        $settings = $user->notificationSettings();

        if (!$settings['marketing_emails'] || !$settings['email_notifications']) {
            return false;
        }

        return self::sendEmailNotification($user, $title, $message);
    }

    protected static function emitToSocket($userId, $notification)
    {
        $socketUrl = config('app.socket_url', 'http://localhost:3001');
        
        try {
            Http::timeout(2)->post("{$socketUrl}/emit-notification", [
                'userId' => $userId,
                'notification' => [
                    'id' => $notification->id,
                    'type' => $notification->type,
                    'title' => $notification->title,
                    'message' => $notification->message,
                    'data' => $notification->data,
                    'created_at' => $notification->created_at->toISOString(),
                ],
            ]);
        } catch (\Throwable $e) {
            Log::warning('Failed to emit notification via socket: ' . $e->getMessage());
        }
    }

    public static function sendToAdOwner($ad, $type, $title, $message, $data = null)
    {
        return self::send($ad->user_id, $type, $title, $message, array_merge([
            'ad_id' => $ad->id,
            'ad_slug' => $ad->slug,
        ], $data ?: []));
    }

    // Ad Notifications
    public static function adApproved($ad)
    {
        return self::sendToAdOwner($ad, 'ad_approved', 'Ad Approved! 🎉', 
            "Great news! Your ad '{$ad->title}' has been approved and is now live on the marketplace.", [
                'status' => 'approved'
            ]);
    }

    public static function adRejected($ad, $reason = null)
    {
        $reasonText = $reason ?: 'Your ad does not meet our listing guidelines.';
        return self::sendToAdOwner($ad, 'ad_rejected', 'Ad Requires Attention', 
            "Your ad '{$ad->title}' was not approved. Reason: {$reasonText}", [
                'reason' => $reasonText
            ]);
    }

    public static function adDeleted($ad, $reason = null)
    {
        $reasonText = $reason ?: 'Your ad was removed for violating our terms of service.';
        return self::sendToAdOwner($ad, 'ad_deleted', 'Ad Removed', 
            "Your ad '{$ad->title}' has been removed. Reason: {$reasonText}", [
                'reason' => $reasonText
            ]);
    }

    public static function adRemoved($ad, string $primaryReasonKey, ?string $secondaryReasonKey = null, ?string $explanation = null)
    {
        $primaryLabel = \App\Support\AdModerationReasons::labelFor($primaryReasonKey) ?? $primaryReasonKey;
        $secondaryLabel = $secondaryReasonKey ? (\App\Support\AdModerationReasons::labelFor($secondaryReasonKey) ?? $secondaryReasonKey) : null;

        $messageLines = [
            "Your advertisement \"{$ad->title}\" has been removed by the iList moderation team.",
            "",
            "Reason: {$primaryLabel}.",
        ];
        if ($secondaryLabel) {
            $messageLines[] = "Secondary reason: {$secondaryLabel}.";
        }
        if ($explanation) {
            $messageLines[] = "";
            $messageLines[] = "Additional information:";
            $messageLines[] = $explanation;
        }
        $messageLines[] = "";
        $messageLines[] = "If you believe this decision was made incorrectly, you can request a review from our moderation team.";

        $actionUrl = rtrim((string) (config('app.frontend_url') ?: config('app.url')), '/') . '/dashboard/my-ads/' . $ad->id . '?tab=removed';

        return self::send($ad->user_id, 'ad_removed', 'Advertisement Removed',
            implode("\n", $messageLines),
            [
                'ad_id' => $ad->id,
                'ad_slug' => $ad->slug,
                'ad_title' => $ad->title,
                'primary_reason' => $primaryReasonKey,
                'primary_reason_label' => $primaryLabel,
                'secondary_reason' => $secondaryReasonKey,
                'secondary_reason_label' => $secondaryLabel,
                'explanation' => $explanation,
                'action_url' => $actionUrl,
                'action_label' => 'View Removal Details',
                'status' => 'removed',
            ],
            true,
            true
        );
    }

    public static function adAppealSubmitted($appeal)
    {
        $ad = $appeal->ad;
        $user = $appeal->user;
        if (!$ad || !$user) return null;

        $actionUrl = rtrim((string) (config('app.frontend_url') ?: config('app.url')), '/') . '/dashboard/my-ads/' . $ad->id . '?tab=removed';

        // Notify seller confirmation
        return self::send($user->id, 'ad_appeal_submitted', 'Review Request Submitted',
            "Your review request for \"{$ad->title}\" has been submitted successfully. Our moderation team will review your case.",
            [
                'ad_id' => $ad->id,
                'appeal_id' => $appeal->id,
                'action_url' => $actionUrl,
                'action_label' => 'View Details',
                'status' => $appeal->status,
            ]
        );
    }

    public static function notifyAdminsOfAppealSubmitted($appeal): void
    {
        $ad = $appeal->ad;
        $seller = $appeal->user;
        if (!$ad || !$seller) return;

        // Deduplicate: one admin notification per appeal.
        $exists = \App\Models\AdminNotification::where('type', 'ad_appeal_submitted')
            ->where('reference_type', 'ad_appeal')
            ->where('reference_id', $appeal->id)
            ->exists();
        if ($exists) return;

        $primaryReason = \App\Support\AdModerationReasons::labelFor($ad->removal_reason_primary) ?? $ad->removal_reason_primary ?? 'Not specified';
        $adminActionUrl = rtrim((string) (config('app.frontend_url') ?: config('app.url')), '/') . '/admin/appeals?appeal=' . $appeal->id;
        $title = 'New Advertisement Appeal Submitted';
        $message = "Seller: {$seller->name} ({$seller->email})\n"
            . "Advertisement: {$ad->title} (ID #{$ad->id})\n"
            . "Original removal reason: {$primaryReason}\n"
            . "Submitted: " . ($appeal->created_at?->format('Y-m-d H:i:s') ?? now()->format('Y-m-d H:i:s')) . "\n\n"
            . "Appeal explanation:\n" . (string) $appeal->reason;

        \App\Models\AdminNotification::create([
            'type' => 'ad_appeal_submitted',
            'title' => $title,
            'message' => $message,
            'reference_type' => 'ad_appeal',
            'reference_id' => $appeal->id,
            'is_read' => false,
        ]);

        $admins = \App\Models\User::where('role', 'admin')->where('status', 'active')->get();
        foreach ($admins as $admin) {
            try {
                if (!$admin->email) continue;
                self::sendEmailNotification(
                    $admin,
                    $title,
                    $message,
                    ['action_url' => $adminActionUrl, 'action_label' => 'Review Appeal']
                );
            } catch (\Throwable $e) {
                Log::warning('Admin appeal email notification failed', [
                    'appeal_id' => $appeal->id,
                    'admin_id' => $admin->id,
                    'error' => $e->getMessage(),
                ]);
            }
        }
    }

    public static function adAppealDecision($appeal)
    {
        $ad = $appeal->ad;
        $user = $appeal->user;
        if (!$ad || !$user) return null;

        $status = $appeal->status;
        $actionUrl = rtrim((string) (config('app.frontend_url') ?: config('app.url')), '/') . '/dashboard/my-ads/' . $ad->id . '?tab=removed';

        if ($status === 'approved') {
            $title = 'Appeal Approved';
            $message = "Good news! Your appeal for \"{$ad->title}\" was approved." .
                ($appeal->admin_response ? "\n\nModerator response:\n{$appeal->admin_response}" : '') .
                "\n\nIf your ad was restored, it may require moderation review before becoming publicly visible.";
        } elseif ($status === 'rejected') {
            $title = 'Appeal Rejected';
            $message = "Your appeal for \"{$ad->title}\" was reviewed and rejected." .
                ($appeal->admin_response ? "\n\nModerator response:\n{$appeal->admin_response}" : '') .
                "\n\nThe advertisement remains removed.";
        } else {
            $title = 'Appeal Update';
            $message = "Your appeal for \"{$ad->title}\" is now {$status}." .
                ($appeal->admin_response ? "\n\nModerator response:\n{$appeal->admin_response}" : '');
        }

        return self::send($user->id, 'ad_appeal_decision', $title, $message, [
            'ad_id' => $ad->id,
            'appeal_id' => $appeal->id,
            'appeal_status' => $status,
            'action_url' => $actionUrl,
            'action_label' => 'View Details',
            'admin_response' => $appeal->admin_response,
        ]);
    }

    public static function newMessageOnAd($ad, $sender, $messagePreview)
    {
        return self::sendToAdOwner($ad, 'new_message', 'New Message on Your Ad', 
            "You have a new message on '{$ad->title}': " . substr($messagePreview, 0, 50) . "...", [
                'sender_id' => $sender->id,
                'sender_name' => $sender->name
            ]);
    }

    public static function newMessage(Conversation $conversation, User $sender, string $messagePreview = '')
    {
        $recipientId = $conversation->sender_id === $sender->id
            ? $conversation->receiver_id
            : $conversation->sender_id;

        if (!$recipientId || $recipientId === $sender->id) {
            return null;
        }

        $ad = $conversation->ad_id ? Ad::find($conversation->ad_id) : null;
        $preview = trim($messagePreview);
        if ($preview === '') {
            $preview = 'You have a new message.';
        } elseif (mb_strlen($preview) > 80) {
            $preview = mb_substr($preview, 0, 80) . '...';
        }

        $title = 'New Message from ' . $sender->name;
        $message = $ad
            ? "{$sender->name} sent you a message about '{$ad->title}': {$preview}"
            : "{$sender->name} sent you a message: {$preview}";

        $data = [
            'conversation_id' => $conversation->id,
            'sender_id' => $sender->id,
            'sender_name' => $sender->name,
        ];

        if ($ad) {
            $data['ad_id'] = $ad->id;
            $data['ad_slug'] = $ad->slug;
            $data['ad_title'] = $ad->title;
        }

        return self::send($recipientId, 'new_message', $title, $message, $data);
    }

    // User Notifications
    public static function accountVerified($user)
    {
        return self::send($user->id, 'account_verified', 'Account Verified! ✅', 
            "Congratulations! Your account has been verified. You now have access to all features.", []);
    }

    public static function accountSuspended($user, $reason = null)
    {
        $reasonText = $reason ?: 'Your account has been suspended for violating our terms.';
        return self::send($user->id, 'account_suspended', 'Account Suspended ⚠️', 
            "Your account has been suspended. Reason: {$reasonText}", [
                'reason' => $reasonText
            ]);
    }

    public static function accountBanned($user, $reason = null)
    {
        $reasonText = $reason ?: 'Your account has been permanently banned for violating our terms.';
        return self::send($user->id, 'account_banned', 'Account Banned 🚫', 
            "Your account has been permanently banned. Reason: {$reasonText}", [
                'reason' => $reasonText
            ]);
    }

    public static function accountUnsuspended($user)
    {
        return self::send($user->id, 'account_unsuspended', 'Account Restored! 🎉', 
            "Your account has been restored. Welcome back!", []);
    }

    // Seller Verification Notifications
    public static function sellerVerified($user)
    {
        return self::send($user->id, 'seller_verified', 'Seller Verified! ✅', 
            "Congratulations! You are now a verified seller on iList. Your listings will display a blue verification badge.", []);
    }

    public static function sellerVerificationRevoked($user)
    {
        return self::send($user->id, 'seller_verification_revoked', 'Verification Removed ⚠️', 
            "Your verified seller status has been removed. Contact support if you have questions.", []);
    }

    // Review Notifications
    public static function newReview($review)
    {
        $reviewerName = $review->reviewer ? $review->reviewer->name : 'Someone';
        return self::send($review->target_user_id, 'new_review', 'New Review Received ⭐', 
            "{$reviewerName} left a {$review->rating}-star review on your ad.", [
                'review_id' => $review->id,
                'rating' => $review->rating
            ]);
    }

    public static function reviewReceived($review)
    {
        $reviewerName = $review->user ? $review->user->name : 'A buyer';
        $adTitle = $review->ad ? $review->ad->title : 'your ad';
        return self::send($review->target_user_id, 'review_received', 'New Review! ⭐', 
            "{$reviewerName} left a {$review->rating}-star review on '{$adTitle}'", [
                'review_id' => $review->id,
                'ad_id' => $review->ad_id,
                'rating' => $review->rating
            ]);
    }

    // Report Notifications
    public static function reportReceived($report)
    {
        return self::send($report->user_id, 'report_received', 'Report Received 📋', 
            "We have received your report and will review it shortly.", [
                'report_id' => $report->id
            ]);
    }

    public static function reportActioned($report, $action)
    {
        return self::send($report->user_id, 'report_actioned', 'Report Update 📋', 
            "Your report has been {$action}. Thank you for helping keep our marketplace safe.", [
                'report_id' => $report->id,
                'action' => $action
            ]);
    }

    // Admin Broadcast Notifications
    public static function adminBroadcast($userIds, $title, $message)
    {
        $notifications = [];
        foreach ($userIds as $userId) {
            $notifications[] = self::send($userId, 'admin_broadcast', $title, $message, [
                'broadcast' => true
            ]);
        }
        return $notifications;
    }

    public static function broadcastToAll($title, $message)
    {
        $userIds = User::where('role', '!=', 'admin')->pluck('id')->toArray();
        return self::broadcastToRole($userIds, $title, $message);
    }

    public static function broadcastToRole($userIds, $title, $message)
    {
        $notifications = [];
        foreach ($userIds as $userId) {
            $notifications[] = self::send($userId, 'admin_broadcast', $title, $message, [
                'broadcast' => true
            ]);
        }
        return $notifications;
    }

    // Favorite Notifications
    public static function newFavorite($ad, $user)
    {
        if ((int) $ad->user_id === (int) $user->id) {
            return null;
        }

        return self::sendToAdOwner($ad, 'new_favorite', 'Someone Saved Your Ad ❤️', 
            "A buyer saved your ad '{$ad->title}' to their favorites!", [
                'favoriter_id' => $user->id,
                'favoriter_name' => $user->name
            ]);
    }

    public static function newView(Ad $ad, ?User $viewer = null, ?string $visitorKey = null)
    {
        if ($viewer && (int) $viewer->id === (int) $ad->user_id) {
            return null;
        }

        $viewerName = $viewer?->name ?: 'Someone';

        return self::sendToAdOwner($ad, 'new_view', 'Your Ad Was Viewed', 
            "{$viewerName} viewed your ad '{$ad->title}'.", [
                'viewer_id' => $viewer?->id,
                'viewer_name' => $viewer?->name,
                'visitor_key' => $visitorKey,
            ]);
    }

    public static function adExpiring(Ad $ad)
    {
        $expiresAt = $ad->expires_at ? \Carbon\Carbon::parse($ad->expires_at) : null;
        $when = $expiresAt ? $expiresAt->format('M j, Y') : 'soon';

        return self::sendToAdOwner($ad, 'ad_expiring', 'Your Ad Is Expiring Soon', 
            "Your ad '{$ad->title}' will expire on {$when}. Renew it to keep it visible to buyers.", [
                'expires_at' => $expiresAt?->toIso8601String(),
            ]);
    }

    // Ad Status Notifications
    public static function adPaused($ad)
    {
        return self::sendToAdOwner($ad, 'ad_paused', 'Ad Paused',
            "Your ad '{$ad->title}' has been paused and is hidden from buyers.", [
                'status' => 'paused',
            ]);
    }

    public static function adReactivated($ad)
    {
        return self::sendToAdOwner($ad, 'ad_reactivated', 'Ad Reactivated',
            "Your ad '{$ad->title}' is active again and visible to buyers.", [
                'status' => 'active',
            ]);
    }

    public static function adClosed($ad)
    {
        return self::sendToAdOwner($ad, 'ad_closed', 'Ad Closed',
            "Your ad '{$ad->title}' has been marked as sold and closed.", [
                'status' => 'sold',
            ]);
    }

    public static function adPublished($ad)
    {
        return self::send($ad->user_id, 'ad_published', '🎉 Your Ad is Live!', 
            "Great news! Your ad '{$ad->title}' is now live and visible to buyers.", [
                'ad_id' => $ad->id,
                'ad_slug' => $ad->slug,
                'status' => 'published'
            ]);
    }

    public static function adPendingReview($ad)
    {
        return self::send($ad->user_id, 'ad_pending', '⏳ Ad Pending Review', 
            "Your ad '{$ad->title}' has been submitted and is awaiting admin approval. You'll be notified once it's reviewed.", [
                'ad_id' => $ad->id,
                'ad_slug' => $ad->slug,
                'status' => 'pending'
            ]);
    }

    public static function newAdFromFollowedSeller($ad, $follower)
    {
        return self::send($follower->id, 'new_ad_followed', '🆕 New Item from Seller You Follow', 
            "{$ad->user->name} just posted a new item: {$ad->title}", [
                'ad_id' => $ad->id,
                'ad_slug' => $ad->slug,
                'seller_id' => $ad->user_id,
                'seller_name' => $ad->user->name,
                'ad_title' => $ad->title,
                'ad_price' => $ad->price,
            ]);
    }

    public static function notifyFollowersOfNewAd($ad)
    {
        // Dispatch to queue for better performance (non-blocking)
        \App\Jobs\NotifyFollowersOfNewAdJob::dispatch($ad->id, $ad->user_id);
        
        return \App\Models\Follow::where('following_id', $ad->user_id)->count();
    }

    // Verification Notifications
    public static function verificationSubmitted($userId, $type)
    {
        return self::send($userId, 'verification_submitted', 'Verification Submitted 📋',
            "Your {$type} verification has been submitted for review.",
            ['type' => $type]
        );
    }

    public static function verificationApproved($userId, $type)
    {
        return self::send($userId, 'verification_approved', 'Verification Approved ✅',
            "Your {$type} verification has been approved!",
            ['type' => $type]
        );
    }

    public static function verificationRejected($userId, $type, $reason)
    {
        return self::send($userId, 'verification_rejected', 'Verification Rejected ❌',
            "Your {$type} verification was not approved. Reason: {$reason}",
            ['type' => $type, 'reason' => $reason]
        );
    }

    // Badge Notifications
    public static function sellerBadgeActivated($user)
    {
        return self::send($user->id, 'seller_badge_activated', '🔵 Verified Seller Badge Active!',
            "Congratulations! You've completed all verification steps. Your blue Verified Seller badge is now displayed across the marketplace.",
            ['badge' => 'verified_seller']
        );
    }

    public static function businessBadgeActivated($user, $businessName)
    {
        return self::send($user->id, 'business_badge_activated', '🏢 Verified Business Badge Active!',
            "Your business '{$businessName}' is now verified. Your Verified Business badge is displayed on your store and listings.",
            ['badge' => 'verified_business', 'business_name' => $businessName]
        );
    }

    public static function documentsRequested($userId, $type, $message)
    {
        return self::send($userId, 'verification_documents_requested', 'Additional Documents Required 📄',
            $message,
            ['type' => $type]
        );
    }

    // Saved Search Notifications
    public static function savedSearchMatch($user, $savedSearch, $ad)
    {
        return self::send($user->id, 'saved_search_match', 'New Ad Matching Your Search 🔍',
            "A new ad '{$ad->title}' matches your saved search '{$savedSearch->name}'.",
            [
                'saved_search_id' => $savedSearch->id,
                'saved_search_name' => $savedSearch->name,
                'ad_id' => $ad->id,
                'ad_slug' => $ad->slug,
                'ad_title' => $ad->title,
                'ad_price' => $ad->price,
            ]
        );
    }

    // System Notifications
    public static function systemNotice($userId, $title, $message)
    {
        return self::send($userId, 'system_notice', $title, $message, [
            'system' => true
        ]);
    }

    // Admin Notifications
    public static function adminLogin($user, $ip = null, $userAgent = null)
    {
        $location = $ip ? self::getLocationFromIp($ip) : 'Unknown location';
        
        return self::send($user->id, 'admin_login', 'Admin Login Detected', 
            "Your admin account was accessed from {$location}.", [
                'ip_address' => $ip,
                'user_agent' => $userAgent,
                'location' => $location,
                'timestamp' => now()->toISOString(),
            ]);
    }

    protected static function getLocationFromIp($ip)
    {
        // Simple location detection (you can integrate with a real IP geolocation service)
        if (in_array($ip, ['127.0.0.1', '::1', 'localhost'])) {
            return 'Localhost';
        }
        
        return 'IP: ' . $ip;
    }
}
