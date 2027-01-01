<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class AdListTopSellerBadgeTest extends TestCase
{
    use RefreshDatabase;

    private function makeCategory(): Category
    {
        return Category::create([
            'name' => 'Cat ' . Str::random(5),
            'slug' => 'cat-' . Str::lower(Str::random(8)),
            'is_active' => true,
        ]);
    }

    private function makeLocation(): Location
    {
        return Location::create([
            'name' => 'Lagos',
            'slug' => 'lagos-' . Str::lower(Str::random(8)),
            'is_active' => true,
        ]);
    }

    public function test_ad_list_includes_seller_top_seller_status(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();
        $seller = User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'is_verified_seller' => true,
            'is_top_seller' => true,
            'top_seller_since' => now(),
        ]);

        $ad = Ad::create([
            'user_id' => $seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Top Seller Ad',
            'slug' => 'top-seller-ad-' . Str::lower(Str::random(6)),
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);

        $res = $this->getJson('/api/ads?limit=10');
        $res->assertOk();
        $item = collect($res->json('data'))->firstWhere('id', $ad->id);
        $this->assertNotNull($item);
        $this->assertTrue((bool) ($item['user']['is_top_seller'] ?? null));
    }

    public function test_ad_list_shows_non_top_seller_as_false(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();
        $seller = User::factory()->create([
            'role' => 'user',
            'status' => 'active',
            'is_top_seller' => false,
        ]);

        $ad = Ad::create([
            'user_id' => $seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Normal Ad',
            'slug' => 'normal-ad-' . Str::lower(Str::random(6)),
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);

        $res = $this->getJson('/api/ads?limit=10');
        $res->assertOk();
        $item = collect($res->json('data'))->firstWhere('id', $ad->id);
        $this->assertNotNull($item);
        $this->assertFalse((bool) ($item['user']['is_top_seller'] ?? true));
    }
}
