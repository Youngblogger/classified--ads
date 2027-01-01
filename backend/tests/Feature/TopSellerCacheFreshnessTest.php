<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\Category;
use App\Models\Location;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class TopSellerCacheFreshnessTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.top_seller.min_reviews' => 1]);
        config(['services.top_seller.min_average_rating' => 4.0]);
        config(['services.top_seller.min_active_ads' => 0]);

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'status' => 'active',
            'verified' => true,
            'email_verified_at' => now(),
        ]);
        $this->seller = User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'verified' => true,
            'email_verified_at' => now(),
            'is_top_seller' => false,
        ]);
    }

    private function actingAsAdmin()
    {
        $token = $this->admin->createToken('admin-test')->plainTextToken;
        return $this->withHeader('Authorization', 'Bearer ' . $token);
    }

    private function makeEligibleSeller(): void
    {
        $reviewer = User::factory()->create(['role' => 'user', 'status' => 'active']);
        Review::create([
            'user_id' => $reviewer->id,
            'target_user_id' => $this->seller->id,
            'rating' => 5,
            'comment' => 'Great',
        ]);
    }

    private function makeAdForSeller(): Ad
    {
        $category = Category::create(['name' => 'Cat ' . Str::random(4), 'slug' => 'cat-' . Str::lower(Str::random(6)), 'is_active' => true]);
        $location = Location::create(['name' => 'Lagos', 'slug' => 'lagos-' . Str::lower(Str::random(6)), 'is_active' => true]);
        return Ad::create([
            'user_id' => $this->seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Seller Ad',
            'slug' => 'seller-ad-' . Str::lower(Str::random(6)),
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);
    }

    public function test_public_ad_feeds_and_ranking_use_no_store_cache_headers(): void
    {
        $this->makeAdForSeller();

        $ads = $this->get('/api/ads?limit=10');
        $ads->assertOk();
        $this->assertStringContainsString('no-store', (string) $ads->headers->get('Cache-Control'));
        $this->assertSame('0', (string) $ads->headers->get('X-Cache-TTL'));

        $featured = $this->get('/api/ads/featured');
        $featured->assertOk();
        $this->assertStringContainsString('no-store', (string) $featured->headers->get('Cache-Control'));

        $recent = $this->get('/api/ads/recent');
        $recent->assertOk();
        $this->assertStringContainsString('no-store', (string) $recent->headers->get('Cache-Control'));

        $ranking = $this->get('/api/ads/ranking');
        $ranking->assertOk();
        $this->assertStringContainsString('no-store', (string) $ranking->headers->get('Cache-Control'));
    }

    public function test_grant_top_seller_reflects_immediately_in_ad_feed(): void
    {
        $this->makeEligibleSeller();
        $ad = $this->makeAdForSeller();

        $before = $this->getJson('/api/ads?limit=10')->assertOk();
        $beforeItem = collect($before->json('data'))->firstWhere('id', $ad->id);
        $this->assertNotNull($beforeItem);
        $this->assertFalse((bool) ($beforeItem['user']['is_top_seller'] ?? true));

        $this->actingAsAdmin()->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/grant", [
            'reason' => 'Eligible',
        ])->assertOk()->assertJson(['is_top_seller' => true]);

        $after = $this->getJson('/api/ads?limit=10')->assertOk();
        $afterItem = collect($after->json('data'))->firstWhere('id', $ad->id);
        $this->assertNotNull($afterItem);
        $this->assertTrue((bool) ($afterItem['user']['is_top_seller'] ?? false));
    }

    public function test_revoke_top_seller_reflects_immediately_in_ad_feed(): void
    {
        $this->makeEligibleSeller();
        $this->seller->update(['is_top_seller' => true, 'top_seller_since' => now()]);
        $ad = $this->makeAdForSeller();

        $before = $this->getJson('/api/ads?limit=10')->assertOk();
        $beforeItem = collect($before->json('data'))->firstWhere('id', $ad->id);
        $this->assertTrue((bool) ($beforeItem['user']['is_top_seller'] ?? false));

        $this->actingAsAdmin()->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/revoke", [
            'reason' => 'No longer eligible',
        ])->assertOk()->assertJson(['is_top_seller' => false]);

        $after = $this->getJson('/api/ads?limit=10')->assertOk();
        $afterItem = collect($after->json('data'))->firstWhere('id', $ad->id);
        $this->assertFalse((bool) ($afterItem['user']['is_top_seller'] ?? true));
    }

    public function test_failed_grant_does_not_change_status(): void
    {
        $ad = $this->makeAdForSeller();

        $this->actingAsAdmin()->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/grant", [
            'reason' => 'Try anyway',
        ])->assertStatus(422);

        $this->seller->refresh();
        $this->assertFalse((bool) $this->seller->is_top_seller);

        $after = $this->getJson('/api/ads?limit=10')->assertOk();
        $afterItem = collect($after->json('data'))->firstWhere('id', $ad->id);
        $this->assertFalse((bool) ($afterItem['user']['is_top_seller'] ?? true));
    }

    public function test_evaluate_auto_revoke_updates_status_immediately_in_feed(): void
    {
        $this->seller->update(['is_top_seller' => true, 'top_seller_since' => now()]);
        $ad = $this->makeAdForSeller();

        $this->actingAsAdmin()->getJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/evaluate")
            ->assertOk()
            ->assertJson(['is_top_seller' => false]);

        $after = $this->getJson('/api/ads?limit=10')->assertOk();
        $afterItem = collect($after->json('data'))->firstWhere('id', $ad->id);
        $this->assertFalse((bool) ($afterItem['user']['is_top_seller'] ?? true));
    }
}
