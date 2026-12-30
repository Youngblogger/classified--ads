<?php

namespace Tests\Feature;

use App\Jobs\CheckSavedSearchesJob;
use App\Jobs\NotifyFollowersOfNewAdJob;
use App\Jobs\SendNewAdEmailJob;
use App\Mail\NewAdFromFollowedSeller;
use App\Mail\NotificationEmail;
use App\Models\Ad;
use App\Models\Category;
use App\Models\Conversation;
use App\Models\Follow;
use App\Models\Location;
use App\Models\Notification;
use App\Models\SavedSearch;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class NotificationAuditTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Http::fake();
        Mail::fake();
        config([
            'app.name' => 'iList',
            'app.url' => 'https://ilist.test',
            'app.socket_url' => 'http://localhost:3001',
        ]);
    }

    private function authHeaders(User $user): array
    {
        return ['Authorization' => 'Bearer ' . $user->createToken('test')->plainTextToken];
    }

    private function createAd(User $owner, array $overrides = []): Ad
    {
        static $counter = 0;
        $counter++;

        return Ad::create(array_merge([
            'user_id' => $owner->id,
            'category_id' => 1,
            'location_id' => 1,
            'title' => 'Audit Ad ' . $counter,
            'slug' => 'audit-ad-' . $counter,
            'description' => 'Audit description',
            'price' => 1000,
            'currency' => 'NGN',
            'condition' => 'good',
            'status' => 'active',
        ], $overrides));
    }

    public function test_unread_endpoint_returns_count_and_hides_internal_markers(): void
    {
        $user = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);

        for ($i = 0; $i < 25; $i++) {
            Notification::create([
                'user_id' => $user->id,
                'type' => 'system_notice',
                'title' => "Notice {$i}",
                'message' => 'Body',
                'read_at' => null,
            ]);
        }
        Notification::create([
            'user_id' => $user->id,
            'type' => 'new_ad_followed_email',
            'title' => 'Internal marker',
            'message' => 'Should be hidden',
            'data' => ['ad_id' => 1],
            'read_at' => null,
        ]);

        $headers = $this->authHeaders($user);

        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread')
            ->assertOk()
            ->assertJsonPath('count', 25)
            ->assertJsonCount(20, 'data');

        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread-count')
            ->assertOk()
            ->assertJsonPath('count', 25);

        $this->withHeaders($headers)
            ->getJson('/api/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 25);
    }

    public function test_non_ad_and_ad_conversations_are_separate_and_notify_the_correct_recipient(): void
    {
        $buyer = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $seller = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $third = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $ad = $this->createAd($seller);
        $buyerHeaders = $this->authHeaders($buyer);
        $sellerHeaders = $this->authHeaders($seller);

        // Self-messaging is rejected and never creates a notification.
        $this->withHeaders($buyerHeaders)->postJson('/api/messages', [
            'receiver_id' => $buyer->id,
            'message' => 'Talking to myself',
        ])->assertStatus(400);

        // First non-ad conversation between buyer and seller.
        $first = $this->withHeaders($buyerHeaders)->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'message' => 'Hello without an ad',
        ])->assertCreated();
        $firstConversationId = $first->json('conversation_id');
        $this->assertNotNull($firstConversationId);

        // Reusing the same non-ad conversation must find the same row.
        $second = $this->withHeaders($buyerHeaders)->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'message' => 'Second non-ad message',
        ])->assertCreated();
        $this->assertSame($firstConversationId, $second->json('conversation_id'));

        // An ad conversation between the same users must be a different thread.
        $adMessage = $this->withHeaders($buyerHeaders)->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'ad_id' => $ad->id,
            'message' => 'Is this ad still available?',
        ])->assertCreated();
        $this->assertNotSame($firstConversationId, $adMessage->json('conversation_id'));

        // Sending again on the ad thread must reuse the ad conversation.
        $adMessage2 = $this->withHeaders($buyerHeaders)->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'ad_id' => $ad->id,
            'message' => 'Following up on the ad',
        ])->assertCreated();
        $this->assertSame($adMessage->json('conversation_id'), $adMessage2->json('conversation_id'));

        $this->assertSame(1, Conversation::where('sender_id', $buyer->id)
            ->where('receiver_id', $seller->id)
            ->whereNull('ad_id')
            ->count());
        $this->assertSame(1, Conversation::where('sender_id', $buyer->id)
            ->where('receiver_id', $seller->id)
            ->where('ad_id', $ad->id)
            ->count());

        // Seller received all four notifications; buyer and third user got none.
        $this->assertSame(4, Notification::where('user_id', $seller->id)->where('type', 'new_message')->count());
        $this->assertSame(0, Notification::where('user_id', $buyer->id)->where('type', 'new_message')->count());
        $this->assertSame(0, Notification::where('user_id', $third->id)->where('type', 'new_message')->count());

        // Seller replies on the non-ad thread; only the buyer is notified.
        $this->withHeaders($sellerHeaders)->postJson('/api/messages/' . $firstConversationId, [
            'content' => 'Hi buyer',
        ])->assertCreated();

        $this->assertSame(1, Notification::where('user_id', $buyer->id)->where('type', 'new_message')->count());
        $this->assertSame(0, Notification::where('user_id', $third->id)->count());
        $latest = Notification::where('user_id', $buyer->id)->where('type', 'new_message')->firstOrFail();
        $recipientMessage = $latest->message;
        $this->assertStringContainsString('Hi buyer', $recipientMessage);

        // Toggling new_message off via the preferences endpoint blocks the next message.
        $this->withHeaders($sellerHeaders)
            ->putJson('/api/notification-preferences', ['new_message' => false])
            ->assertOk()
            ->assertJsonPath('data.new_message', false);

        $buyer2 = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $this->withHeaders($this->authHeaders($buyer2))->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'message' => 'Blocked notification',
        ])->assertCreated();

        $this->assertSame(4, Notification::where('user_id', $seller->id)->where('type', 'new_message')->count());
    }

    public function test_views_are_deduplicated_per_viewer_per_ad_and_distinct_viewers_notify_separately(): void
    {
        $owner = User::factory()->create([
            'notification_settings' => [
                'new_view' => true,
                'email_notifications' => false,
                'push_notifications' => false,
            ],
        ]);
        $ad = $this->createAd($owner);
        $viewerA = User::factory()->create();
        $viewerB = User::factory()->create();

        $this->withHeaders($this->authHeaders($viewerA))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', true);
        $this->withHeaders($this->authHeaders($viewerA))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', false);

        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());

        $this->withHeaders($this->authHeaders($viewerB))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', true);

        $this->assertSame(2, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());

        // Two anonymous views from the same visitor count once; another guest counts separately.
        $this->withHeaders(['Authorization' => 'Bearer invalid', 'X-Visitor-Id' => 'guest-aaaaaaaa'])
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', true);
        $this->withHeaders(['Authorization' => 'Bearer invalid', 'X-Visitor-Id' => 'guest-aaaaaaaa'])
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', false);
        $this->withHeaders(['Authorization' => 'Bearer invalid', 'X-Visitor-Id' => 'guest-bbbbbbbb'])
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', true);

        $this->assertSame(4, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());

        // Owner viewing their own ad never notifies them.
        $this->withHeaders($this->authHeaders($owner))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk();
        $this->assertSame(4, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());
    }

    public function test_admin_approval_rejection_and_deactivation_are_audited_and_idempotent(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $owner = User::factory()->create([
            'notification_settings' => [
                'email_notifications' => true,
                'push_notifications' => false,
                'ad_activity' => true,
            ],
        ]);
        $adminHeaders = $this->authHeaders($admin);

        $pending = $this->createAd($owner, ['status' => 'pending']);
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $pending->id . '/approve')
            ->assertOk();
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $pending->id . '/approve')
            ->assertOk();

        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_approved')->count());
        $approved = Notification::where('user_id', $owner->id)->where('type', 'ad_approved')->firstOrFail();
        $this->assertStringContainsString('!', $approved->title);
        Mail::assertSent(NotificationEmail::class, 1);

        $toReject = $this->createAd($owner, ['status' => 'pending']);
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $toReject->id . '/reject', ['reason' => 'Bad photos'])
            ->assertOk();
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $toReject->id . '/reject', ['reason' => 'Bad photos'])
            ->assertOk();

        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_rejected')->count());
        $rejected = Notification::where('user_id', $owner->id)->where('type', 'ad_rejected')->firstOrFail();
        $this->assertStringContainsString('Bad photos', $rejected->message);
        Mail::assertSent(NotificationEmail::class, 2);

        $active = $this->createAd($owner, ['status' => 'active']);
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $active->id . '/deactivate')
            ->assertOk();
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $active->id . '/deactivate')
            ->assertOk();

        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_paused')->count());
        $this->assertSame('paused', $active->fresh()->status);

        // Ad Activity toggle blocks admin status notifications immediately.
        $owner->update(['notification_settings' => [
            'email_notifications' => true,
            'push_notifications' => false,
            'ad_activity' => false,
        ]]);
        $another = $this->createAd($owner, ['status' => 'pending']);
        $this->withHeaders($adminHeaders)
            ->postJson('/api/secure-control-9ja/ads/' . $another->id . '/reject', ['reason' => 'No reason'])
            ->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_rejected')->count());
        Mail::assertSent(NotificationEmail::class, 3);
    }

    public function test_seller_ad_status_actions_emit_status_notifications(): void
    {
        $owner = User::factory()->create([
            'notification_settings' => [
                'email_notifications' => false,
                'push_notifications' => false,
                'ad_activity' => true,
            ],
        ]);
        $ad = $this->createAd($owner, ['status' => 'active']);
        $headers = $this->authHeaders($owner);

        $this->withHeaders($headers)->postJson('/api/ads/' . $ad->id . '/pause')->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_paused')->count());

        $this->withHeaders($headers)->postJson('/api/ads/' . $ad->id . '/reactivate')->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_reactivated')->count());

        $this->withHeaders($headers)->postJson('/api/ads/' . $ad->id . '/close')->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_closed')->count());

        $this->withHeaders($headers)->postJson('/api/ads/' . $ad->id . '/renew')->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_pending')->count());

        $owner->update(['notification_settings' => [
            'email_notifications' => false,
            'push_notifications' => false,
            'ad_activity' => false,
        ]]);
        $this->withHeaders($headers)->postJson('/api/ads/' . $ad->id . '/close')->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'ad_closed')->count());
    }

    public function test_expiring_ads_command_skips_expired_and_far_ads_and_notifies_new_expiry_cycle(): void
    {
        $owner = User::factory()->create([
            'notification_settings' => ['ad_activity' => true, 'email_notifications' => false],
        ]);

        $this->createAd($owner, ['expires_at' => now()->subHour()]);
        $this->createAd($owner, ['expires_at' => now()->addDays(3)]);
        $expiring = $this->createAd($owner, ['expires_at' => now()->addDay()]);

        $this->artisan('ads:notify-expiring --days=2')->assertExitCode(0);
        $this->artisan('ads:notify-expiring --days=2')->assertExitCode(0);
        $this->assertSame(1, Notification::where('type', 'ad_expiring')->count());
        $this->assertSame($expiring->id, Notification::where('type', 'ad_expiring')->first()->ad_id);

        // Renewing the ad with a later expiry creates a new notification cycle.
        $newExpiry = now()->addDays(2)->subHour();
        $expiring->update(['expires_at' => $newExpiry]);
        $this->artisan('ads:notify-expiring --days=2')->assertExitCode(0);
        $this->artisan('ads:notify-expiring --days=2')->assertExitCode(0);

        $expiryNotifications = Notification::where('type', 'ad_expiring')->get();
        $this->assertCount(2, $expiryNotifications);
        $this->assertCount(2, $expiryNotifications->pluck('data.expires_at')->unique());
    }

    public function test_email_branding_content_and_failure_are_isolated(): void
    {
        $user = User::factory()->create([
            'notification_settings' => [
                'email_notifications' => true,
                'push_notifications' => false,
            ],
        ]);

        $notification = NotificationService::send($user->id, 'ad_approved', 'Ad Approved!', 'Your ad is live.', [
            'ad_slug' => 'my-test-ad',
        ]);
        $this->assertNotNull($notification);

        Mail::assertSent(NotificationEmail::class, function (NotificationEmail $mail) use ($user) {
            $mail->assertHasSubject('Ad Approved!');
            $html = $mail->render();
            return $mail->hasTo($user->email)
                && str_contains($html, 'iList')
                && str_contains($html, 'Ad Approved!')
                && str_contains($html, 'Your ad is live.')
                && str_contains($html, 'https://ilist.test/ad/my-test-ad');
        });

        // SMTP failure must not prevent the in-app notification from being stored.
        Mail::shouldReceive('to')
            ->once()
            ->andThrow(new \RuntimeException('SMTP connection refused'));

        $stillCreated = NotificationService::send($user->id, 'new_message', 'New Message', 'Hello');
        $this->assertNotNull($stillCreated);
        $this->assertSame(1, Notification::where('user_id', $user->id)->where('type', 'new_message')->count());
    }

    public function test_follower_jobs_dedupe_and_hide_internal_email_marker(): void
    {
        $seller = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $follower = User::factory()->create([
            'email_verified_at' => now(),
            'notification_settings' => [
                'email_notifications' => true,
                'push_notifications' => false,
            ],
        ]);
        $emailOffFollower = User::factory()->create([
            'email_verified_at' => now(),
            'notification_settings' => [
                'email_notifications' => false,
                'push_notifications' => false,
            ],
        ]);
        Follow::create(['follower_id' => $follower->id, 'following_id' => $seller->id]);
        Follow::create(['follower_id' => $emailOffFollower->id, 'following_id' => $seller->id]);

        $ad = $this->createAd($seller);

        (new NotifyFollowersOfNewAdJob($ad->id, $seller->id))->handle();
        (new NotifyFollowersOfNewAdJob($ad->id, $seller->id))->handle();

        $this->assertSame(1, Notification::where('user_id', $follower->id)->where('type', 'new_ad_followed')->count());
        $this->assertSame(1, Notification::where('user_id', $follower->id)->where('type', 'new_ad_followed_email')->count());
        Mail::assertQueued(NewAdFromFollowedSeller::class, 1);
        Mail::assertNotSent(NotificationEmail::class);

        // Running the email job again uses the marker and sends nothing new.
        (new SendNewAdEmailJob($follower->id, $ad->id))->handle();
        Mail::assertQueued(NewAdFromFollowedSeller::class, 1);

        // Email preference off: in-app still arrives, email does not.
        $this->assertSame(1, Notification::where('user_id', $emailOffFollower->id)->where('type', 'new_ad_followed')->count());
        $this->assertSame(0, Notification::where('user_id', $emailOffFollower->id)->where('type', 'new_ad_followed_email')->count());

        // The internal marker must not appear in the unread list/count.
        $headers = $this->authHeaders($follower);
        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread')
            ->assertOk()
            ->assertJsonPath('count', 1)
            ->assertJsonPath('data.0.type', 'new_ad_followed');
    }

    public function test_admin_broadcast_gates_marketing_email_but_delivers_in_app_notifications(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $optedIn = User::factory()->create([
            'role' => 'user',
            'notification_settings' => [
                'email_notifications' => true,
                'push_notifications' => false,
                'marketing_emails' => true,
            ],
        ]);
        $optedOut = User::factory()->create([
            'role' => 'user',
            'notification_settings' => [
                'email_notifications' => true,
                'push_notifications' => false,
                'marketing_emails' => false,
            ],
        ]);
        $emailOff = User::factory()->create([
            'role' => 'user',
            'notification_settings' => [
                'email_notifications' => false,
                'push_notifications' => false,
                'marketing_emails' => true,
            ],
        ]);

        $this->withHeaders($this->authHeaders($admin))
            ->postJson('/api/secure-control-9ja/broadcast', [
                'title' => 'Weekend deals',
                'message' => 'Check out this week specials',
                'recipient_type' => 'users',
            ])
            ->assertOk();

        foreach ([$optedIn, $optedOut, $emailOff] as $user) {
            $this->assertSame(1, Notification::where('user_id', $user->id)->where('type', 'broadcast')->count());
        }
        Mail::assertSent(NotificationEmail::class, 1);
        Mail::assertSent(NotificationEmail::class, fn (NotificationEmail $mail) => $mail->hasTo($optedIn->email));
    }

    public function test_instant_saved_search_flags_are_independent_and_deduplicated(): void
    {
        $seller = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $inAppUser = User::factory()->create([
            'notification_settings' => ['email_notifications' => true, 'push_notifications' => false],
        ]);
        $emailOnlyUser = User::factory()->create([
            'notification_settings' => ['email_notifications' => true, 'push_notifications' => false],
        ]);
        $offUser = User::factory()->create([
            'notification_settings' => ['email_notifications' => true, 'push_notifications' => false],
        ]);

        SavedSearch::create([
            'user_id' => $inAppUser->id,
            'name' => 'In-app only',
            'search_params' => ['keyword' => 'Audit Ad'],
            'frequency' => 'instant',
            'notify_in_app' => true,
            'notify_email' => false,
        ]);
        SavedSearch::create([
            'user_id' => $emailOnlyUser->id,
            'name' => 'Email only',
            'search_params' => ['keyword' => 'Audit Ad'],
            'frequency' => 'instant',
            'notify_in_app' => false,
            'notify_email' => true,
        ]);
        SavedSearch::create([
            'user_id' => $offUser->id,
            'name' => 'Disabled',
            'search_params' => ['keyword' => 'Audit Ad'],
            'frequency' => 'instant',
            'notify_in_app' => false,
            'notify_email' => false,
        ]);

        $ad = $this->createAd($seller, ['title' => 'Audit Ad Saved Search']);

        (new CheckSavedSearchesJob($ad->id))->handle();
        (new CheckSavedSearchesJob($ad->id))->handle();

        $this->assertSame(1, Notification::where('user_id', $inAppUser->id)
            ->where('type', 'saved_search_match')->count());
        $this->assertSame(0, Notification::where('user_id', $emailOnlyUser->id)
            ->where('type', 'saved_search_match')->count());
        $this->assertSame(1, Notification::where('user_id', $emailOnlyUser->id)
            ->where('type', 'saved_search_match_email')->count());
        $this->assertSame(0, Notification::where('user_id', $offUser->id)->count());

        Mail::assertSent(NotificationEmail::class, 1);
        Mail::assertSent(NotificationEmail::class, fn (NotificationEmail $mail) => $mail->hasTo($emailOnlyUser->email));

        // Hidden email marker must not appear in unread list/count and must
        // survive "delete all" so it can keep deduplicating delivery.
        $headers = $this->authHeaders($emailOnlyUser);
        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread')
            ->assertOk()
            ->assertJsonPath('count', 0)
            ->assertJsonCount(0, 'data');

        $this->withHeaders($headers)
            ->postJson('/api/notifications/delete-all')
            ->assertOk();

        $this->assertSame(1, Notification::where('user_id', $emailOnlyUser->id)
            ->where('type', 'saved_search_match_email')->count());
    }

    public function test_email_only_daily_saved_search_digest_is_processed_once(): void
    {
        $seller = User::factory()->create([
            'notification_settings' => ['email_notifications' => false, 'push_notifications' => false],
        ]);
        $user = User::factory()->create([
            'notification_settings' => ['email_notifications' => true, 'push_notifications' => false],
        ]);

        $search = SavedSearch::create([
            'user_id' => $user->id,
            'name' => 'Daily digest',
            'search_params' => ['keyword' => 'Digest Ad'],
            'frequency' => 'daily',
            'notify_in_app' => false,
            'notify_email' => true,
        ]);

        $this->createAd($seller, ['title' => 'Digest Ad Daily']);

        $this->artisan('saved-searches:process')->assertExitCode(0);
        $this->artisan('saved-searches:process')->assertExitCode(0);

        $this->assertSame(0, Notification::where('user_id', $user->id)
            ->where('type', 'saved_search_digest')->count());
        $this->assertNotNull($search->fresh()->last_notified_at);
        Mail::assertSent(NotificationEmail::class, 1);
        Mail::assertSent(NotificationEmail::class, fn (NotificationEmail $mail) => $mail->hasTo($user->email));
    }

    public function test_ad_creation_notifies_seller_that_the_ad_is_live(): void
    {
        $owner = User::factory()->create([
            'notification_settings' => [
                'email_notifications' => false,
                'push_notifications' => false,
                'ad_activity' => true,
            ],
        ]);
        $category = Category::create(['name' => 'Audit Category', 'slug' => 'audit-category']);
        $location = Location::create(['name' => 'Audit Location', 'slug' => 'audit-location']);

        $response = $this->withHeaders($this->authHeaders($owner))->postJson('/api/ads', [
            'title' => 'Freshly Created Audit Ad',
            'description' => 'Created through the public endpoint',
            'price' => 2500,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'condition' => 'good',
            'phone' => '08012345678',
        ])->assertCreated();

        $adId = $response->json('data.id');
        $this->assertNotNull($adId);
        $this->assertSame(1, Notification::where('user_id', $owner->id)
            ->where('type', 'ad_published')->count());
        $this->assertSame($adId, Notification::where('user_id', $owner->id)
            ->where('type', 'ad_published')->firstOrFail()->ad_id);
    }
}
