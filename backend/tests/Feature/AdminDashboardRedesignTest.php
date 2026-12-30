<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\AdminNotification;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AdminDashboardRedesignTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $seller;
    private Category $category;
    private Location $location;
    private array $adminHeaders;

    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();
        Http::fake();
        Mail::fake();

        $this->category = Category::create([
            'name' => 'Vehicles',
            'slug' => 'vehicles',
            'is_active' => true,
            'sort_order' => 0,
        ]);

        $this->location = Location::create([
            'name' => 'Lagos',
            'slug' => 'lagos',
            'is_active' => true,
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin@example.com',
            'role' => 'admin',
            'status' => 'active',
        ]);

        $this->seller = User::factory()->create([
            'name' => 'Seller One',
            'email' => 'seller@example.com',
            'role' => 'user',
            'status' => 'active',
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        $this->adminHeaders = $this->authHeaders($this->admin);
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
            'category_id' => $this->category->id,
            'location_id' => $this->location->id,
            'title' => 'Test Ad ' . $counter,
            'slug' => 'test-ad-' . $counter,
            'description' => 'Test description',
            'price' => 1500,
            'currency' => 'NGN',
            'condition' => 'good',
            'status' => 'active',
        ], $overrides));
    }

    public function test_dashboard_returns_real_stats_and_pending_and_report_sections(): void
    {
        $this->createAd($this->seller, ['status' => 'pending', 'title' => 'Pending Toyota']);
        $activeAd = $this->createAd($this->seller, ['status' => 'active']);

        AdminNotification::create([
            'type' => 'new_ad_pending',
            'title' => 'New ad pending',
            'message' => 'A new ad is waiting',
            'reference_type' => 'ad',
            'reference_id' => $activeAd->id,
            'is_read' => false,
        ]);

        DB::table('reports')->insert([
            'user_id' => $this->seller->id,
            'ad_id' => $activeAd->id,
            'reason' => 'Spam',
            'description' => 'Looks like spam',
            'status' => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $response = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/dashboard')
            ->assertOk();

        $stats = $response->json('stats');
        $this->assertSame(2, $stats['total_ads']);
        $this->assertSame(1, $stats['active_ads']);
        $this->assertSame(1, $stats['pending_ads']);
        $this->assertArrayHasKey('rejected_ads', $stats);
        $this->assertArrayHasKey('sold_ads', $stats);
        $this->assertArrayHasKey('suspended_users', $stats);
        $this->assertArrayHasKey('banned_users', $stats);
        $this->assertSame(1, $stats['unresolved_reports']);

        $this->assertCount(1, $response->json('pending_ads'));
        $this->assertSame('Pending Toyota', $response->json('pending_ads.0.title'));
        $this->assertCount(1, $response->json('recent_reports'));
        $this->assertSame('Spam', $response->json('recent_reports.0.reason'));
        $this->assertArrayHasKey('images', $response->json('recent_ads.0'));
        $sellerRow = collect($response->json('recent_users'))->firstWhere('email', 'seller@example.com');
        $this->assertNotNull($sellerRow);
        $this->assertSame(2, $sellerRow['ads_count']);
    }

    public function test_ads_endpoint_supports_filters_and_returns_status_counts(): void
    {
        $this->createAd($this->seller, ['status' => 'pending', 'title' => 'Pending Honda']);
        $this->createAd($this->seller, ['status' => 'paused', 'title' => 'Paused Honda']);
        $this->createAd($this->seller, ['status' => 'expired', 'title' => 'Expired Honda']);
        $otherSeller = User::factory()->create(['name' => 'Other Seller', 'email' => 'other@example.com']);
        $this->createAd($otherSeller, ['status' => 'active', 'title' => 'Other Active']);

        $pending = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/ads?status=pending')
            ->assertOk();
        $this->assertSame(1, $pending->json('total'));
        $this->assertSame('Pending Honda', $pending->json('data.0.title'));
        $this->assertSame(4, $pending->json('status_counts.all'));
        $this->assertSame(1, $pending->json('status_counts.pending'));
        $this->assertSame(2, $pending->json('status_counts.inactive'));

        $inactive = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/ads?status=inactive&search=Honda')
            ->assertOk();
        $this->assertSame(2, $inactive->json('total'));

        $bySeller = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/ads?user_id=' . $otherSeller->id)
            ->assertOk();
        $this->assertSame(1, $bySeller->json('total'));
        $this->assertSame('Other Active', $bySeller->json('data.0.title'));

        $bySearch = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/ads?search=seller@example.com')
            ->assertOk();
        $this->assertSame(3, $bySearch->json('total'));
    }

    public function test_users_endpoint_filters_and_show_user_returns_recent_ads(): void
    {
        $this->createAd($this->seller, ['status' => 'active', 'title' => 'Seller Ad']);

        $suspended = User::factory()->create([
            'name' => 'Suspended Person',
            'email' => 'suspended@example.com',
            'status' => 'suspended',
        ]);

        $filtered = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/users?status=suspended')
            ->assertOk();
        $this->assertSame(1, $filtered->json('total'));
        $this->assertSame($suspended->id, $filtered->json('data.0.id'));

        $searched = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/users?search=seller@example.com&role=user')
            ->assertOk();
        $this->assertSame(1, $searched->json('total'));
        $this->assertSame(1, $searched->json('data.0.ads_count'));

        $profile = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/users/' . $this->seller->id)
            ->assertOk();
        $this->assertSame($this->seller->email, $profile->json('user.email'));
        $this->assertSame(1, $profile->json('user.ads_count'));
        $this->assertSame('Seller Ad', $profile->json('recent_ads.0.title'));
    }

    public function test_report_workflow_filters_and_status_transitions(): void
    {
        $ad = $this->createAd($this->seller, ['status' => 'active', 'title' => 'Reported Item']);
        $reportId = DB::table('reports')->insertGetId([
            'user_id' => $this->seller->id,
            'ad_id' => $ad->id,
            'reason' => 'Prohibited item',
            'description' => 'Not allowed',
            'status' => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $list = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/reports?search=Reported')
            ->assertOk();
        $this->assertSame(1, $list->json('total'));
        $this->assertSame('Reported Item', $list->json('data.0.ad.title'));
        $this->assertSame($this->seller->name, $list->json('data.0.reporter'));
        $this->assertSame(1, $list->json('status_counts.pending'));

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/reports/' . $reportId . '/review')
            ->assertOk();
        $this->assertSame('reviewed', DB::table('reports')->where('id', $reportId)->value('status'));

        $reviewed = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/reports?status=under_review')
            ->assertOk();
        $this->assertSame(1, $reviewed->json('total'));

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/reports/' . $reportId . '/resolve')
            ->assertOk();
        $row = DB::table('reports')->where('id', $reportId)->first();
        $this->assertSame('resolved', $row->status);
        $this->assertSame($this->admin->id, (int) $row->reviewed_by);
        $this->assertNotNull($row->reviewed_at);

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/reports/' . $reportId . '/dismiss')
            ->assertOk();
        $this->assertSame('dismissed', DB::table('reports')->where('id', $reportId)->value('status'));
    }

    public function test_category_parent_and_counts_can_be_managed(): void
    {
        $child = Category::create([
            'name' => 'Toyota',
            'slug' => 'toyota',
            'parent_id' => $this->category->id,
            'is_active' => true,
            'sort_order' => 1,
        ]);
        $this->createAd($this->seller, ['category_id' => $this->category->id]);

        $tree = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/categories')
            ->assertOk();
        $this->assertSame(1, $tree->json('tree.0.ads_count'));
        $this->assertSame(1, $tree->json('tree.0.children_count'));
        $this->assertSame(0, $tree->json('tree.0.children.0.children_count'));

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/categories/' . $child->id, ['parent_id' => null])
            ->assertOk();
        $this->assertNull($child->fresh()->parent_id);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/categories/' . $child->id, ['parent_id' => $child->id])
            ->assertStatus(422);
    }

    public function test_admin_notifications_unread_count_and_mark_all_read(): void
    {
        foreach ([1, 2] as $i) {
            AdminNotification::create([
                'type' => 'new_ad_pending',
                'title' => 'Pending ' . $i,
                'message' => 'Waiting',
                'is_read' => false,
            ]);
        }

        $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/notifications')
            ->assertOk()
            ->assertJsonPath('unread_count', 2)
            ->assertJsonPath('pending_ads_count', 2);

        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/notifications/read-all')
            ->assertOk();

        $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/notifications')
            ->assertOk()
            ->assertJsonPath('unread_count', 0);
    }

    public function test_broadcast_crud_and_verified_audience_mapping(): void
    {
        $send = $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts', [
                'title' => 'Welcome',
                'message' => 'Hello verified users',
                'recipient_type' => 'verified',
                'type' => 'success',
            ])
            ->assertCreated();

        $broadcastId = $send->json('broadcast.id');
        $this->assertSame('specific', $send->json('broadcast.target'));
        $this->assertSame(2, $send->json('recipient_count'));
        $this->assertSame(2, $send->json('broadcast.recipients_count'));
        $targetUsers = $send->json('broadcast.target_users');
        $this->assertContains($this->seller->id, $targetUsers);
        $this->assertContains($this->admin->id, $targetUsers);

        $list = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/broadcasts')
            ->assertOk();
        $this->assertSame(1, $list->json('total'));

        $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/broadcasts/' . $broadcastId)
            ->assertOk()
            ->assertJsonPath('title', 'Welcome');

        $this->withHeaders($this->adminHeaders)
            ->postJson('/api/secure-control-9ja/broadcasts/' . $broadcastId . '/resend')
            ->assertOk();

        $this->withHeaders($this->adminHeaders)
            ->deleteJson('/api/secure-control-9ja/broadcasts/' . $broadcastId)
            ->assertOk();
        $this->assertDatabaseMissing('broadcasts', ['id' => $broadcastId]);
    }

    public function test_settings_round_trip(): void
    {
        $this->withHeaders($this->adminHeaders)
            ->putJson('/api/secure-control-9ja/settings', [
                'auto_approval_enabled' => true,
                'approval_duration_minutes' => 5,
                'max_images_per_ad' => 8,
                'ad_expiration_days' => 45,
            ])
            ->assertOk();

        $settings = $this->withHeaders($this->adminHeaders)
            ->getJson('/api/secure-control-9ja/settings')
            ->assertOk()
            ->json();
        $this->assertSame('1', (string) $settings['auto_approval_enabled']);
        $this->assertSame(8, (int) $settings['max_images_per_ad']);
        $this->assertSame(5, (int) $settings['approval_duration_minutes']);
        $this->assertSame(45, (int) $settings['ad_expiration_days']);
    }
}
