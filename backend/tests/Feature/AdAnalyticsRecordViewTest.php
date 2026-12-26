<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\AdAnalytic;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdAnalyticsRecordViewTest extends TestCase
{
    use RefreshDatabase;

    private function makeAd(): Ad
    {
        $user = User::factory()->create();
        $category = Category::create([
            'name' => 'Electronics',
            'slug' => 'electronics',
        ]);
        $location = Location::create([
            'name' => 'Lagos',
            'slug' => 'lagos',
        ]);

        return Ad::create([
            'user_id' => $user->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test phone charger',
            'slug' => 'test-phone-charger-' . uniqid(),
            'description' => 'A test phone charger',
            'price' => 1000,
        ]);
    }

    public function test_first_view_creates_analytics_record(): void
    {
        $ad = $this->makeAd();

        AdAnalytic::recordView($ad->id, null, 'guest-1');

        $record = AdAnalytic::where('ad_id', $ad->id)->first();

        $this->assertNotNull($record);
        $this->assertSame(1, (int) $record->views);
        $this->assertSame(1, AdAnalytic::where('ad_id', $ad->id)->count());
    }

    public function test_repeated_views_increment_existing_record(): void
    {
        $ad = $this->makeAd();

        AdAnalytic::recordView($ad->id, null, 'guest-1');
        AdAnalytic::recordView($ad->id, null, 'guest-1');
        AdAnalytic::recordView($ad->id, null, 'guest-1');

        $this->assertCount(1, AdAnalytic::where('ad_id', $ad->id)->get());
        $this->assertSame(1, (int) AdAnalytic::where('ad_id', $ad->id)->sum('views'));

        AdAnalytic::recordView($ad->id, null, 'guest-2');
        AdAnalytic::recordView($ad->id, null, 'guest-3');

        $this->assertCount(1, AdAnalytic::where('ad_id', $ad->id)->get());
        $this->assertSame(3, (int) AdAnalytic::where('ad_id', $ad->id)->sum('views'));
    }

    public function test_view_increment_preserves_other_analytics_fields(): void
    {
        $ad = $this->makeAd();

        AdAnalytic::recordFavorite($ad->id);
        AdAnalytic::recordView($ad->id, null, 'guest-1');

        $record = AdAnalytic::where('ad_id', $ad->id)->first();

        $this->assertSame(1, (int) $record->views);
        $this->assertSame(1, (int) $record->favorites);
    }
}