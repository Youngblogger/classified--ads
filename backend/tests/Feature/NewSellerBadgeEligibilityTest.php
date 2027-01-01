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

class NewSellerBadgeEligibilityTest extends TestCase
{
    use RefreshDatabase;

    private function makeCategory(): Category
    {
        return Category::create(['name' => 'Cat ' . Str::random(4), 'slug' => 'cat-' . Str::lower(Str::random(6)), 'is_active' => true]);
    }

    private function makeLocation(): Location
    {
        return Location::create(['name' => 'Lagos', 'slug' => 'lagos-' . Str::lower(Str::random(6)), 'is_active' => true]);
    }

    private function makeAdForSeller(User $seller): Ad
    {
        return Ad::create([
            'user_id' => $seller->id,
            'category_id' => $this->makeCategory()->id,
            'location_id' => $this->makeLocation()->id,
            'title' => 'Ad ' . Str::random(4),
            'slug' => 'ad-' . Str::lower(Str::random(8)),
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);
    }

    private function sellerWithAgeDays(int $daysAgo): User
    {
        return User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'created_at' => now()->subDays($daysAgo),
            'updated_at' => now()->subDays($daysAgo),
        ]);
    }

    private function getSellerPayloadForAd(Ad $ad): array
    {
        $res = $this->getJson('/api/ads?limit=50');
        $res->assertOk();
        $item = collect($res->json('data'))->firstWhere('id', $ad->id);
        $this->assertNotNull($item, 'Ad not found in listing response');
        return $item['user'];
    }

    public function test_new_account_zero_reviews_is_new_seller(): void
    {
        $seller = $this->sellerWithAgeDays(0);
        $ad = $this->makeAdForSeller($seller);
        $user = $this->getSellerPayloadForAd($ad);
        $this->assertTrue($user['is_new_seller']);
        $this->assertSame(0, $user['reviews_count']);
    }

    public function test_account_15_days_zero_reviews_is_new_seller(): void
    {
        $seller = $this->sellerWithAgeDays(15);
        $ad = $this->makeAdForSeller($seller);
        $this->assertTrue($this->getSellerPayloadForAd($ad)['is_new_seller']);
    }

    public function test_account_30_days_zero_reviews_is_new_seller(): void
    {
        $seller = $this->sellerWithAgeDays(30);
        $ad = $this->makeAdForSeller($seller);
        $this->assertTrue($this->getSellerPayloadForAd($ad)['is_new_seller']);
    }

    public function test_account_31_days_zero_reviews_is_not_new_seller(): void
    {
        $seller = $this->sellerWithAgeDays(31);
        $ad = $this->makeAdForSeller($seller);
        $this->assertFalse($this->getSellerPayloadForAd($ad)['is_new_seller']);
    }

    public function test_account_two_years_zero_reviews_is_not_new_seller(): void
    {
        $seller = $this->sellerWithAgeDays(730);
        $ad = $this->makeAdForSeller($seller);
        $this->assertFalse($this->getSellerPayloadForAd($ad)['is_new_seller']);
    }

    public function test_new_account_with_one_review_is_not_new_seller(): void
    {
        $seller = $this->sellerWithAgeDays(5);
        $reviewer = User::factory()->create();
        Review::create(['user_id' => $reviewer->id, 'target_user_id' => $seller->id, 'rating' => 5, 'comment' => 'ok']);
        $ad = $this->makeAdForSeller($seller);
        $user = $this->getSellerPayloadForAd($ad);
        $this->assertFalse($user['is_new_seller']);
        $this->assertSame(1, $user['reviews_count']);
    }
}
