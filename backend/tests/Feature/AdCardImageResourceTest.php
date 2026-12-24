<?php

namespace Tests\Feature;

use App\Http\Resources\Api\AdListResource;
use App\Models\Ad;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

/**
 * Tests for the AdCard image pipeline contract exposed by AdListResource:
 *  - original image dimensions (width/height) are exposed per image (aspect-ratio
 *    preserved, NOT the 4:3 cover-cropped thumbnail dimensions);
 *  - medium_url (AR-preserved) is distinct from thumbnail_url (4:3 crop);
 *  - backward compatibility: legacy images without medium/dims still serialize.
 */
class AdCardImageResourceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    private function makeAdWithImage(array $imageOverrides = []): Ad
    {
        $user = User::factory()->create();
        $category = Category::create(['name' => 'Electronics', 'slug' => 'electronics-' . uniqid()]);
        $location = Location::create(['name' => 'Lagos', 'slug' => 'lagos-' . uniqid()]);

        $ad = Ad::create([
            'user_id' => $user->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test listing ' . uniqid(),
            'slug' => 'test-' . uniqid(),
            'description' => 'A test listing for image resource tests.',
            'short_description' => 'A test listing.',
            'price' => 1000,
            'currency' => 'NGN',
            'condition' => 'good',
            'status' => 'active',
            'is_seeded' => false,
            'processing_status' => 'completed',
            'views' => 0,
            'clicks_count' => 0,
            'share_count' => 0,
            'quality_score' => 100,
        ]);

        $ad->images()->create(array_merge([
            'url' => 'https://cdn.example.com/ads/1/original.jpg',        // original, AR preserved
            'medium_url' => 'https://cdn.example.com/ads/1/medium.jpg',   // AR preserved (~800w)
            'thumbnail_url' => 'https://cdn.example.com/ads/1/thumb.jpg', // 4:3 cover-cropped
            'width' => 1080,
            'height' => 1920,
            'is_primary' => true,
            'sort_order' => 0,
        ], $imageOverrides));

        $ad->load(['images', 'user', 'category', 'location']);

        return $ad;
    }

    public function test_listing_resource_exposes_original_dimensions_and_medium_url(): void
    {
        $ad = $this->makeAdWithImage();
        $arr = (new AdListResource($ad))->toArray(request());

        $img = $arr['images'][0];

        // Original dimensions are exposed (NOT the 4:3 thumbnail dims).
        $this->assertSame(1080, $img['width']);
        $this->assertSame(1920, $img['height']);

        // medium_url (AR-preserved) is distinct from the cropped thumbnail_url.
        $this->assertSame('https://cdn.example.com/ads/1/medium.jpg', $img['medium_url']);
        $this->assertSame('https://cdn.example.com/ads/1/thumb.jpg', $img['thumbnail_url']);
        $this->assertNotSame($img['medium_url'], $img['thumbnail_url']);

        // url is the original.
        $this->assertSame('https://cdn.example.com/ads/1/original.jpg', $img['url']);

        // Dimensions describe the original aspect ratio (1080/1920).
        $this->assertEqualsWithDelta(1080 / 1920, $img['width'] / $img['height'], 0.0001);

        // The single 'image' key also carries the dimensions.
        $this->assertSame(1080, $arr['image']['width']);
        $this->assertSame(1920, $arr['image']['height']);
        $this->assertSame('https://cdn.example.com/ads/1/medium.jpg', $arr['image']['medium_url']);
    }

    public function test_listing_resource_backward_compatible_without_medium_or_dims(): void
    {
        // Legacy/seeded image: only url, no medium/thumb/dims.
        $ad = $this->makeAdWithImage([
            'medium_url' => null,
            'thumbnail_url' => null,
            'width' => null,
            'height' => null,
        ]);
        $arr = (new AdListResource($ad))->toArray(request());
        $img = $arr['images'][0];

        $this->assertSame('https://cdn.example.com/ads/1/original.jpg', $img['url']);
        $this->assertNull($img['medium_url']);
        $this->assertNull($img['width']);
        $this->assertNull($img['height']);

        // Existing fields still present (backward compatible for consumers).
        $this->assertArrayHasKey('thumbnail_url', $img);
        $this->assertArrayHasKey('is_primary', $img);
        $this->assertArrayHasKey('id', $img);
    }

    public function test_ranking_endpoint_serves_dimensions_and_medium_url(): void
    {
        $ad = $this->makeAdWithImage();

        $response = $this->getJson('/api/ads/ranking?per_page=10');
        $response->assertOk();

        $images = $response->json('data.0.images');
        $this->assertNotEmpty($images);

        $img = $images[0];
        $this->assertSame(1080, $img['width']);
        $this->assertSame(1920, $img['height']);
        $this->assertSame('https://cdn.example.com/ads/1/medium.jpg', $img['medium_url']);
        $this->assertSame('https://cdn.example.com/ads/1/thumb.jpg', $img['thumbnail_url']);
    }
}
