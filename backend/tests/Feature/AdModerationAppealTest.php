<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\AdAppeal;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use App\Services\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AdModerationAppealTest extends TestCase
{
    use RefreshDatabase;

    private User $seller;
    private User $otherUser;
    private User $admin;
    private Ad $ad;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();

        $this->seller = User::factory()->create([
            'email' => 'seller@example.com',
            'verified' => true,
            'email_verified_at' => now(),
        ]);
        $this->otherUser = User::factory()->create([
            'email' => 'other@example.com',
            'verified' => true,
            'email_verified_at' => now(),
        ]);
        $this->admin = User::factory()->create([
            'email' => 'admin@example.com',
            'role' => 'admin',
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        $category = Category::create(['name' => 'Phones', 'slug' => 'phones', 'is_active' => true]);
        $location = Location::create(['name' => 'Lagos', 'slug' => 'lagos', 'is_active' => true]);

        $this->ad = Ad::create([
            'user_id' => $this->seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test Phone',
            'slug' => 'test-phone-1',
            'description' => 'A test ad',
            'price' => 1000,
            'status' => 'active',
        ]);
    }

    private function headersFor(User $user): array
    {
        return ['Authorization' => 'Bearer ' . $user->createToken('test')->plainTextToken];
    }

    public function test_admin_can_remove_ad_with_reason_and_seller_is_notified(): void
    {
        $this->withoutMiddleware([
            \App\Http\Middleware\SecureAdminAuth::class,
            \App\Http\Middleware\AdminIpRestriction::class,
            \App\Http\Middleware\AdminRateLimiter::class,
        ]);

        $response = $this->actingAs($this->admin)->postJson('/api/secure-control-9ja/ads/' . $this->ad->id . '/remove', [
            'primary_reason' => 'suspected_fraud',
            'secondary_reason' => 'misleading_images',
            'explanation' => 'Suspicious listing details.',
        ]);

        $response->assertOk()->assertJsonPath('status', 'removed');

        $this->ad->refresh();
        $this->assertSame('removed', $this->ad->status);
        $this->assertSame('suspected_fraud', $this->ad->removal_reason_primary);
        $this->assertSame('misleading_images', $this->ad->removal_reason_secondary);
        $this->assertSame('Suspicious listing details.', $this->ad->removal_explanation);
        $this->assertSame($this->admin->id, $this->ad->removed_by_admin_id);
        $this->assertNotNull($this->ad->removed_at);

        $this->assertDatabaseHas('ad_moderation_actions', [
            'ad_id' => $this->ad->id,
            'admin_id' => $this->admin->id,
            'action_type' => 'removed',
            'reason_primary' => 'suspected_fraud',
            'new_status' => 'removed',
        ]);

        $this->assertDatabaseHas('notifications', [
            'user_id' => $this->seller->id,
            'type' => 'ad_removed',
        ]);

        $notification = \App\Models\Notification::where('user_id', $this->seller->id)->where('type', 'ad_removed')->first();
        $this->assertNotNull($notification);
        $this->assertStringContainsString('/dashboard/my-ads/' . $this->ad->id, (string) ($notification->data['action_url'] ?? ''));
    }

    public function test_owner_can_view_removed_ad_details_but_other_user_cannot(): void
    {
        $this->ad->update([
            'status' => 'removed',
            'removal_reason_primary' => 'duplicate',
            'removed_at' => now(),
        ]);

        $ownerRes = $this->withHeaders($this->headersFor($this->seller))->getJson('/api/my-ads/' . $this->ad->id);
        $ownerRes->assertOk()
            ->assertJsonPath('data.id', $this->ad->id)
            ->assertJsonPath('data.status', 'removed')
            ->assertJsonPath('data.removal_reason_primary', 'duplicate');

        $otherRes = $this->withHeaders($this->headersFor($this->otherUser))->getJson('/api/my-ads/' . $this->ad->id);
        $otherRes->assertStatus(404);
    }

    public function test_seller_can_submit_appeal_and_duplicate_pending_is_blocked(): void
    {
        $this->ad->update(['status' => 'removed', 'removal_reason_primary' => 'prohibited_item', 'removed_at' => now()]);

        $payload = [
            'reason' => 'This item is allowed and was misclassified.',
            'additional_explanation' => 'Please review again.',
        ];

        $first = $this->withHeaders($this->headersFor($this->seller))->postJson('/api/my-ads/' . $this->ad->id . '/appeals', $payload);
        $first->assertStatus(201)->assertJsonPath('data.status', 'pending_review');

        $second = $this->withHeaders($this->headersFor($this->seller))->postJson('/api/my-ads/' . $this->ad->id . '/appeals', $payload);
        $second->assertStatus(422);

        $this->assertSame(1, AdAppeal::where('ad_id', $this->ad->id)->count());
    }

    public function test_admin_approving_appeal_restores_to_pending_not_active(): void
    {
        $this->withoutMiddleware([
            \App\Http\Middleware\SecureAdminAuth::class,
            \App\Http\Middleware\AdminIpRestriction::class,
            \App\Http\Middleware\AdminRateLimiter::class,
        ]);

        $this->ad->update([
            'status' => 'removed',
            'removal_reason_primary' => 'other_policy_violation',
            'removed_at' => now(),
            'removed_by_admin_id' => $this->admin->id,
        ]);

        $appeal = AdAppeal::create([
            'ad_id' => $this->ad->id,
            'user_id' => $this->seller->id,
            'status' => 'pending_review',
            'reason' => 'Please review this decision.',
        ]);

        $res = $this->actingAs($this->admin)->postJson('/api/secure-control-9ja/ad-appeals/' . $appeal->id . '/review', [
            'status' => 'approved',
            'admin_response' => 'Approved after review.',
            'restore_ad' => true,
        ]);

        $res->assertOk()->assertJsonPath('success', true);

        $this->ad->refresh();
        $appeal->refresh();
        $this->assertSame('pending', $this->ad->status);
        $this->assertNotSame('active', $this->ad->status);
        $this->assertSame('approved', $appeal->status);
        $this->assertSame('Approved after review.', $appeal->admin_response);
        $this->assertSame($this->admin->id, $appeal->reviewed_by_admin_id);
        $this->assertNotNull($appeal->reviewed_at);
    }

    public function test_removed_ad_is_not_publicly_accessible(): void
    {
        $this->ad->update(['status' => 'removed', 'removal_reason_primary' => 'duplicate', 'removed_at' => now()]);

        $res = $this->getJson('/api/ads/' . $this->ad->slug);
        $res->assertStatus(404);
    }
}
