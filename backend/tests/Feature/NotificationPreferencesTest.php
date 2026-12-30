<?php

namespace Tests\Feature;

use App\Models\Notification;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class NotificationPreferencesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::fake();
        config(['app.socket_url' => 'http://localhost:3001']);
    }

    private function authHeaders(User $user): array
    {
        return ['Authorization' => 'Bearer ' . $user->createToken('test')->plainTextToken];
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
            ],
        ]);

        $notification = NotificationService::send($user->id, 'account_verified', 'Verified', 'Done');
        $this->assertNotNull($notification);
        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/emit-notification'));

        $this->assertNull(NotificationService::send($user->id, 'new_favorite', 'Saved', 'Fav'));
    }
}
