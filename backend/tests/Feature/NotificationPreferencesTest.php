<?php

namespace Tests\Feature;

use App\Mail\NotificationEmail;
use App\Models\Ad;
use App\Models\Conversation;
use App\Models\Notification;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class NotificationPreferencesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::fake();
        Mail::fake();
        config(['app.socket_url' => 'http://localhost:3001']);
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
            'title' => 'Test Ad ' . $counter,
            'slug' => 'test-ad-' . $counter,
            'description' => 'Test description',
            'price' => 1000,
            'currency' => 'NGN',
            'condition' => 'good',
            'status' => 'active',
        ], $overrides));
    }

    public function test_preferences_defaults_and_updates_are_persisted(): void
    {
        $user = User::factory()->create();
        $headers = $this->authHeaders($user);

        $response = $this->withHeaders($headers)->getJson('/api/notification-preferences');
        $response->assertOk()
            ->assertJsonPath('data.ad_activity', true)
            ->assertJsonPath('data.email_notifications', true)
            ->assertJsonPath('data.marketing_emails', false);
        $this->assertArrayNotHasKey('frequency', $response->json('data'));

        $this->withHeaders($headers)->putJson('/api/notification-preferences', [
            'ad_activity' => false,
            'new_message' => false,
            'marketing_emails' => true,
            'push_notifications' => false,
        ])->assertOk()
            ->assertJsonPath('data.ad_activity', false)
            ->assertJsonPath('data.new_message', false)
            ->assertJsonPath('data.marketing_emails', true)
            ->assertJsonPath('data.push_notifications', false);

        $user->refresh();
        $this->assertFalse($user->notificationSettings()['ad_activity']);
        $this->assertFalse($user->notificationSettings()['new_message']);
        $this->assertTrue($user->notificationSettings()['marketing_emails']);

        $this->withHeaders($headers)->getJson('/api/notification-preferences')
            ->assertOk()
            ->assertJsonPath('data.ad_activity', false)
            ->assertJsonPath('data.new_message', false);
    }

    public function test_legacy_ad_and_marketing_keys_are_migrated_to_new_shape(): void
    {
        $user = User::factory()->create([
            'notification_settings' => [
                'ad_approved' => true,
                'ad_rejected' => false,
                'ad_expiring' => true,
                'marketing_email' => true,
            ],
        ]);
        $headers = $this->authHeaders($user);

        $this->withHeaders($headers)->getJson('/api/notification-preferences')
            ->assertOk()
            ->assertJsonPath('data.ad_activity', false)
            ->assertJsonPath('data.marketing_emails', true);
    }

    public function test_disabled_preferences_suppress_notifications_immediately(): void
    {
        $user = User::factory()->create([
            'notification_settings' => [
                'ad_activity' => false,
                'new_message' => true,
                'push_notifications' => false,
            ],
        ]);

        $this->assertNull(NotificationService::send($user->id, 'ad_approved', 'Approved', 'Message'));
        $this->assertNull(NotificationService::send($user->id, 'ad_rejected', 'Rejected', 'Message'));
        $this->assertNull(NotificationService::send($user->id, 'ad_expiring', 'Expiring', 'Message'));
        $this->assertSame(0, Notification::where('user_id', $user->id)->count());

        $notification = NotificationService::send($user->id, 'new_message', 'Message', 'Hello');
        $this->assertNotNull($notification);
        $this->assertSame(1, Notification::where('user_id', $user->id)->count());
        Http::assertNothingSent();
    }

    public function test_push_preference_controls_socket_emit_and_other_types_always_deliver(): void
    {
        $user = User::factory()->create([
            'notification_settings' => [
                'push_notifications' => true,
                'new_favorite' => false,
                'email_notifications' => false,
            ],
        ]);

        $notification = NotificationService::send($user->id, 'account_verified', 'Verified', 'Done');
        $this->assertNotNull($notification);
        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/emit-notification'));

        $this->assertNull(NotificationService::send($user->id, 'new_favorite', 'Saved', 'Fav'));
    }

    public function test_email_preference_controls_notification_emails(): void
    {
        $user = User::factory()->create([
            'notification_settings' => [
                'email_notifications' => true,
                'push_notifications' => false,
            ],
        ]);

        $notification = NotificationService::send($user->id, 'new_message', 'New Message', 'Hello there');
        $this->assertNotNull($notification);
        Mail::assertSent(NotificationEmail::class, fn ($mail) => $mail->hasTo($user->email));
        Http::assertNothingSent();

        Mail::fake();
        $user->update(['notification_settings' => [
            'email_notifications' => false,
            'push_notifications' => true,
        ]]);

        NotificationService::send($user->id, 'new_message', 'Another Message', 'Hello again');
        Mail::assertNothingSent();
        Http::assertSentCount(1);
    }

    public function test_new_message_notifies_recipient_and_respects_preference(): void
    {
        $seller = User::factory()->create();
        $buyer = User::factory()->create();
        $ad = $this->createAd($seller);

        $this->withHeaders($this->authHeaders($buyer))->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'ad_id' => $ad->id,
            'message' => 'Is this still available?',
        ])->assertCreated();

        $this->assertSame(1, Notification::where('user_id', $seller->id)->where('type', 'new_message')->count());
        $this->assertSame(0, Notification::where('user_id', $buyer->id)->where('type', 'new_message')->count());

        // Seller replies in the same conversation and the buyer gets notified.
        $conversation = Conversation::where('ad_id', $ad->id)->firstOrFail();
        $this->withHeaders($this->authHeaders($seller))->postJson('/api/messages/' . $conversation->id, [
            'content' => 'Yes it is available.',
        ])->assertCreated();

        $this->assertSame(1, Notification::where('user_id', $buyer->id)->where('type', 'new_message')->count());

        // Disabling new_message stops further message notifications immediately.
        $seller->update(['notification_settings' => ['new_message' => false]]);
        $buyer2 = User::factory()->create();
        $this->withHeaders($this->authHeaders($buyer2))->postJson('/api/messages', [
            'receiver_id' => $seller->id,
            'ad_id' => $ad->id,
            'message' => 'Second inquiry',
        ])->assertCreated();

        $this->assertSame(1, Notification::where('user_id', $seller->id)->where('type', 'new_message')->count());
    }

    public function test_new_view_notification_is_created_only_when_enabled_and_not_for_self_views(): void
    {
        $owner = User::factory()->create([
            'notification_settings' => ['new_view' => true, 'email_notifications' => false],
        ]);
        $viewer = User::factory()->create();
        $ad = $this->createAd($owner);

        $this->withHeaders($this->authHeaders($viewer))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', true);

        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());

        // Self-view does not notify the owner.
        $this->withHeaders($this->authHeaders($owner))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());

        // Disabling new_view stops notifications for new viewers.
        $owner->update(['notification_settings' => ['new_view' => false, 'email_notifications' => false]]);
        $viewer2 = User::factory()->create();
        $this->withHeaders($this->authHeaders($viewer2))
            ->postJson('/api/analytics/record-view/' . $ad->id)
            ->assertOk()
            ->assertJsonPath('counted', true);
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'new_view')->count());
    }

    public function test_new_favorite_works_for_both_favorite_and_saved_endpoints_and_respects_preference(): void
    {
        $owner = User::factory()->create([
            'notification_settings' => ['new_favorite' => true, 'email_notifications' => false],
        ]);
        $fan = User::factory()->create();
        $ad = $this->createAd($owner);

        $this->withHeaders($this->authHeaders($fan))
            ->postJson('/api/favorites', ['ad_id' => $ad->id])
            ->assertCreated();
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('type', 'new_favorite')->count());

        $fan2 = User::factory()->create();
        $this->withHeaders($this->authHeaders($fan2))
            ->postJson('/api/ads/' . $ad->id . '/save')
            ->assertOk();
        $this->assertSame(2, Notification::where('user_id', $owner->id)->where('type', 'new_favorite')->count());

        $owner->update(['notification_settings' => ['new_favorite' => false, 'email_notifications' => false]]);
        $fan3 = User::factory()->create();
        $this->withHeaders($this->authHeaders($fan3))
            ->postJson('/api/favorites', ['ad_id' => $ad->id])
            ->assertCreated();
        $this->assertSame(2, Notification::where('user_id', $owner->id)->where('type', 'new_favorite')->count());
    }

    public function test_expiring_ads_command_sends_notification_only_when_ad_activity_enabled(): void
    {
        $enabledOwner = User::factory()->create([
            'notification_settings' => ['ad_activity' => true, 'email_notifications' => false],
        ]);
        $disabledOwner = User::factory()->create([
            'notification_settings' => ['ad_activity' => false, 'email_notifications' => false],
        ]);

        $expiringAd = $this->createAd($enabledOwner, ['expires_at' => now()->addDay()]);
        $this->createAd($disabledOwner, ['expires_at' => now()->addDay()]);

        $this->artisan('ads:notify-expiring --days=2')->assertExitCode(0);

        $this->assertSame(1, Notification::where('user_id', $enabledOwner->id)->where('type', 'ad_expiring')->count());
        $this->assertSame(0, Notification::where('user_id', $disabledOwner->id)->where('type', 'ad_expiring')->count());

        // Running again should not duplicate the notice within the cooldown window.
        $this->artisan('ads:notify-expiring --days=2')->assertExitCode(0);
        $this->assertSame(1, Notification::where('user_id', $enabledOwner->id)->where('type', 'ad_expiring')->count());
        $this->assertSame($expiringAd->id, Notification::where('type', 'ad_expiring')->first()->ad_id);
    }

    public function test_marketing_email_preference_controls_broadcast_emails(): void
    {
        $optedIn = User::factory()->create([
            'role' => 'user',
            'notification_settings' => ['marketing_emails' => true, 'email_notifications' => true],
        ]);
        $optedOut = User::factory()->create([
            'role' => 'user',
            'notification_settings' => ['marketing_emails' => false, 'email_notifications' => true],
        ]);
        $emailOff = User::factory()->create([
            'role' => 'user',
            'notification_settings' => ['marketing_emails' => true, 'email_notifications' => false],
        ]);

        $this->assertTrue(NotificationService::sendMarketingEmail($optedIn, 'Offer', 'Promo'));
        $this->assertFalse(NotificationService::sendMarketingEmail($optedOut, 'Offer', 'Promo'));
        $this->assertFalse(NotificationService::sendMarketingEmail($emailOff, 'Offer', 'Promo'));

        Mail::assertSent(NotificationEmail::class, 1);
        Mail::assertSent(NotificationEmail::class, fn ($mail) => $mail->hasTo($optedIn->email));
    }
}
