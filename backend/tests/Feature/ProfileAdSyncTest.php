<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProfileAdSyncTest extends TestCase
{
    use RefreshDatabase;

    private function authHeaders(User $user): array
    {
        return ['Authorization' => 'Bearer ' . $user->createToken('test')->plainTextToken];
    }

    public function test_profile_edits_persist_and_appear_on_new_and_existing_ads(): void
    {
        $lagos = Location::create(['name' => 'Lagos', 'slug' => 'lagos']);
        $abuja = Location::create(['name' => 'Abuja', 'slug' => 'abuja']);
        $category = Category::create(['name' => 'Phones', 'slug' => 'phones']);

        $user = User::factory()->create([
            'email' => 'profile-sync@example.com',
            'name' => 'Old Name',
            'phone' => '08000000000',
            'verified' => true,
        ]);
        $headers = $this->authHeaders($user);

        // Save edits exactly like the profile page: multipart POST with profile fields.
        $profileResponse = $this->withHeaders($headers)->post('/api/auth/profile', [
            'name' => 'Ada Seller',
            'review_display_name' => 'Ada Deals',
            'email' => 'profile-sync@example.com',
            'phone' => '08012345678',
            'location' => 'lagos',
            'state' => 'Lagos',
            'city' => 'Ikeja',
            'gender' => 'female',
            'bio' => 'Trusted seller in Lagos',
            'website' => 'https://example.com',
            'twitter' => '@adadeals',
            'instagram' => '@adadeals',
        ]);

        $profileResponse->assertOk()->assertJsonPath('success', true);
        $this->assertSame('Ada Deals', $profileResponse->json('user.review_display_name'));
        $this->assertSame('08012345678', $profileResponse->json('user.phone'));
        $this->assertSame('lagos', $profileResponse->json('user.location'));
        $this->assertSame('Lagos', $profileResponse->json('user.state'));

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'name' => 'Ada Seller',
            'review_display_name' => 'Ada Deals',
            'phone' => '08012345678',
            'location' => 'lagos',
            'location_id' => $lagos->id,
            'state' => 'Lagos',
            'city' => 'Ikeja',
            'bio' => 'Trusted seller in Lagos',
            'gender' => 'female',
            'website' => 'https://example.com',
            'twitter' => '@adadeals',
            'instagram' => '@adadeals',
        ]);

        // The post-ad form submits the prefilled profile location/phone.
        $createResponse = $this->withHeaders($headers)->postJson('/api/ads', [
            'title' => 'iPhone 14 Pro',
            'description' => 'Clean iPhone in excellent condition with box and charger.',
            'price' => 850000,
            'category_id' => $category->id,
            'location_id' => 'lagos',
            'state' => 'Lagos',
            'lga' => 'Ikeja',
            'condition' => 'good',
            'phone' => '08012345678',
            'whatsapp' => '08012345678',
        ]);

        $createResponse->assertCreated();
        $slug = $createResponse->json('data.slug');

        $this->assertDatabaseHas('ads', [
            'slug' => $slug,
            'user_id' => $user->id,
            'location_id' => $lagos->id,
            'state' => 'Lagos',
            'phone' => '08012345678',
            'whatsapp' => '08012345678',
        ]);

        // Ad detail resolves seller display name, phone and profile location.
        $detail = $this->getJson('/api/ads/' . $slug);
        $detail->assertOk()
            ->assertJsonPath('data.user.review_display_name', 'Ada Deals')
            ->assertJsonPath('data.user.phone', '08012345678')
            ->assertJsonPath('data.user.location', 'Lagos')
            ->assertJsonPath('data.location.name', 'Lagos');

        // Updating profile again invalidates cached ad detail and updates seller info.
        $secondUpdate = $this->withHeaders($headers)->post('/api/auth/profile', [
            'name' => 'Ada Updated',
            'review_display_name' => 'Ada New',
            'email' => 'profile-sync@example.com',
            'phone' => '08098765432',
            'location' => 'abuja',
            'state' => 'Abuja',
        ]);

        $secondUpdate->assertOk();
        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'location' => 'abuja',
            'location_id' => $abuja->id,
            'state' => 'Abuja',
            'phone' => '08098765432',
        ]);

        $cachedDetail = $this->getJson('/api/ads/' . $slug);
        $cachedDetail->assertOk()
            ->assertJsonPath('data.user.review_display_name', 'Ada New')
            ->assertJsonPath('data.user.phone', '08098765432')
            ->assertJsonPath('data.user.location', 'Abuja');
    }

    public function test_ad_creation_falls_back_to_profile_phone_and_location_when_omitted(): void
    {
        $lagos = Location::create(['name' => 'Lagos', 'slug' => 'lagos']);
        $category = Category::create(['name' => 'Phones', 'slug' => 'phones']);

        $user = User::factory()->create([
            'email' => 'fallback@example.com',
            'name' => 'Fallback User',
            'phone' => '08055555555',
            'location' => 'lagos',
            'location_id' => $lagos->id,
            'state' => 'Lagos',
            'verified' => true,
        ]);

        $response = $this->withHeaders($this->authHeaders($user))->postJson('/api/ads', [
            'title' => 'Fallback Ad',
            'description' => 'This ad intentionally omits contact and location fields.',
            'price' => 5000,
            'category_id' => $category->id,
            'condition' => 'new',
        ]);

        $response->assertCreated();
        $slug = $response->json('data.slug');

        $this->assertDatabaseHas('ads', [
            'slug' => $slug,
            'user_id' => $user->id,
            'location_id' => $lagos->id,
            'state' => 'Lagos',
            'phone' => '08055555555',
            'whatsapp' => '08055555555',
        ]);
    }
}
