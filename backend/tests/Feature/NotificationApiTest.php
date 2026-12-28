<?php

namespace Tests\Feature;

use App\Models\Notification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class NotificationApiTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private User $otherUser;

    private Notification $notification;

    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();

        $this->user = User::factory()->create([
            'email' => 'owner@example.com',
            'verified' => true,
            'email_verified_at' => now(),
        ]);
        $this->otherUser = User::factory()->create([
            'email' => 'other@example.com',
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        $this->notification = Notification::create([
            'user_id' => $this->user->id,
            'type' => 'ad_approved',
            'title' => 'Ad Approved!',
            'message' => 'Great news! Your ad has been approved and is now live.',
            'data' => ['ad_id' => 42, 'ad_slug' => 'test-ad', 'status' => 'approved'],
            'read_at' => null,
        ]);
    }

    private function headersFor(User $user): array
    {
        return ['Authorization' => 'Bearer ' . $user->createToken('test')->plainTextToken];
    }

    public function test_owner_can_view_single_notification_with_full_payload(): void
    {
        $response = $this->withHeaders($this->headersFor($this->user))
            ->getJson('/api/notifications/' . $this->notification->id);

        $response->assertOk()
            ->assertJsonPath('data.id', $this->notification->id)
            ->assertJsonPath('data.type', 'ad_approved')
            ->assertJsonPath('data.title', 'Ad Approved!')
            ->assertJsonPath('data.message', 'Great news! Your ad has been approved and is now live.')
            ->assertJsonPath('data.data.ad_slug', 'test-ad')
            ->assertJsonPath('data.is_read', false)
            ->assertJsonPath('data.read_at', null);
    }

    public function test_user_cannot_view_mark_or_delete_another_users_notification(): void
    {
        $headers = $this->headersFor($this->otherUser);
        $id = $this->notification->id;

        $this->withHeaders($headers)->getJson('/api/notifications/' . $id)->assertNotFound();
        $this->withHeaders($headers)->postJson('/api/notifications/' . $id . '/read')->assertNotFound();
        $this->withHeaders($headers)->postJson('/api/notifications/' . $id . '/unread')->assertNotFound();
        $this->withHeaders($headers)->deleteJson('/api/notifications/' . $id)->assertNotFound();

        $fresh = Notification::find($id);
        $this->assertNotNull($fresh);
        $this->assertNull($fresh->read_at);
    }

    public function test_unauthenticated_requests_are_rejected(): void
    {
        $id = $this->notification->id;

        $this->getJson('/api/notifications/' . $id)->assertUnauthorized();
        $this->postJson('/api/notifications/' . $id . '/read')->assertUnauthorized();
        $this->postJson('/api/notifications/' . $id . '/unread')->assertUnauthorized();
        $this->deleteJson('/api/notifications/' . $id)->assertUnauthorized();
        $this->getJson('/api/notifications')->assertUnauthorized();
    }

    public function test_read_and_unread_status_persist_and_unread_count_stays_accurate(): void
    {
        $headers = $this->headersFor($this->user);
        $id = $this->notification->id;

        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread-count')
            ->assertOk()
            ->assertJson(['count' => 1]);

        $this->withHeaders($headers)->postJson('/api/notifications/' . $id . '/read')->assertOk();
        $this->assertNotNull(Notification::find($id)->read_at);

        $this->withHeaders($headers)
            ->getJson('/api/notifications/' . $id)
            ->assertOk()
            ->assertJsonPath('data.is_read', true);

        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread-count')
            ->assertOk()
            ->assertJson(['count' => 0]);

        $this->withHeaders($headers)->postJson('/api/notifications/' . $id . '/unread')->assertOk();
        $this->assertNull(Notification::find($id)->read_at);

        $this->withHeaders($headers)
            ->getJson('/api/notifications/unread-count')
            ->assertOk()
            ->assertJson(['count' => 1]);
    }

    public function test_index_supports_unread_read_and_type_filters(): void
    {
        Notification::create([
            'user_id' => $this->user->id,
            'type' => 'new_message',
            'title' => 'New Message',
            'message' => 'You have a new message.',
            'data' => ['ad_slug' => 'test-ad', 'sender_id' => $this->otherUser->id],
            'read_at' => now(),
        ]);

        $headers = $this->headersFor($this->user);

        $unread = $this->withHeaders($headers)->getJson('/api/notifications?unread=true');
        $unread->assertOk()->assertJsonPath('meta.total', 1);
        $this->assertSame('ad_approved', $unread->json('data.0.type'));

        $read = $this->withHeaders($headers)->getJson('/api/notifications?read=true');
        $read->assertOk()->assertJsonPath('meta.total', 1);
        $this->assertSame('new_message', $read->json('data.0.type'));

        $byType = $this->withHeaders($headers)->getJson('/api/notifications?type=new_message');
        $byType->assertOk()->assertJsonPath('meta.total', 1);

        $this->withHeaders($headers)
            ->getJson('/api/notifications')
            ->assertOk()
            ->assertJsonPath('meta.total', 2);
    }

    public function test_owner_can_delete_notification_and_all_notifications(): void
    {
        $headers = $this->headersFor($this->user);

        $this->withHeaders($headers)
            ->deleteJson('/api/notifications/' . $this->notification->id)
            ->assertOk();
        $this->assertNull(Notification::find($this->notification->id));

        Notification::create([
            'user_id' => $this->user->id,
            'type' => 'system_notice',
            'title' => 'Notice',
            'message' => 'A system notice.',
            'read_at' => null,
        ]);
        // Another user's notification must survive delete-all.
        $otherNotification = Notification::create([
            'user_id' => $this->otherUser->id,
            'type' => 'system_notice',
            'title' => 'Other',
            'message' => 'Not yours.',
            'read_at' => null,
        ]);

        $this->withHeaders($headers)->postJson('/api/notifications/delete-all')->assertOk();

        $this->assertSame(0, Notification::where('user_id', $this->user->id)->count());
        $this->assertNotNull(Notification::find($otherNotification->id));
    }
}
