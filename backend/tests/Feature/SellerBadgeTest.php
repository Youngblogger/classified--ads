<?php

namespace Tests\Feature;

use App\Models\Review;
use App\Models\SellerBadgeAction;
use App\Models\User;
use App\Models\UserVerification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class SellerBadgeTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();

        $this->admin = User::factory()->create([
            'email' => 'admin@example.com',
            'role' => 'admin',
            'verified' => true,
            'email_verified_at' => now(),
        ]);

        $this->seller = User::factory()->create([
            'email' => 'seller@example.com',
            'role' => 'user',
            'verified' => true,
            'email_verified_at' => now(),
            'phone' => '08000000000',
            'is_verified_seller' => false,
            'is_top_seller' => false,
            'status' => 'active',
        ]);
    }

    private function actingAsAdmin()
    {
        $token = $this->admin->createToken('admin-test')->plainTextToken;
        return $this->withHeader('Authorization', 'Bearer ' . $token);
    }

    private function actingAsUser(User $user)
    {
        $token = $user->createToken('user-test')->plainTextToken;
        return $this->withHeader('Authorization', 'Bearer ' . $token);
    }

    public function test_identity_approval_grants_verified_seller_only_when_email_and_phone_verified(): void
    {
        // Email and phone must be verified, then admin-approved identity grants Verified Seller.
        UserVerification::create([
            'user_id' => $this->seller->id,
            'type' => 'email',
            'status' => 'approved',
            'verified_at' => now(),
        ]);
        UserVerification::create([
            'user_id' => $this->seller->id,
            'type' => 'phone',
            'status' => 'approved',
            'verified_at' => now(),
        ]);
        $identity = UserVerification::create([
            'user_id' => $this->seller->id,
            'type' => 'identity',
            'status' => 'pending',
            'document_type' => 'nin',
            'document_number' => '12345678901',
        ]);

        $res = $this->actingAsAdmin()->postJson("/api/secure-control-9ja/verifications/{$identity->id}/approve");
        $res->assertOk();

        $this->seller->refresh();
        $this->assertTrue((bool) $this->seller->is_verified_seller);
        $this->assertNotNull($this->seller->seller_verified_at);
    }

    public function test_email_or_phone_only_does_not_grant_verified_seller(): void
    {
        // Only email verified (from setup), no phone/identity approved records.
        $identity = UserVerification::create([
            'user_id' => $this->seller->id,
            'type' => 'identity',
            'status' => 'pending',
            'document_type' => 'nin',
            'document_number' => '12345678901',
        ]);

        $res = $this->actingAsAdmin()->postJson("/api/secure-control-9ja/verifications/{$identity->id}/approve");
        $res->assertOk();

        $this->seller->refresh();
        $this->assertFalse((bool) $this->seller->is_verified_seller);
    }

    public function test_admin_can_revoke_verification_and_badge_is_removed(): void
    {
        UserVerification::create(['user_id' => $this->seller->id, 'type' => 'phone', 'status' => 'approved', 'verified_at' => now()]);
        $identity = UserVerification::create(['user_id' => $this->seller->id, 'type' => 'identity', 'status' => 'approved', 'verified_at' => now(), 'document_type' => 'nin', 'document_number' => '123']);
        $this->seller->update(['is_verified_seller' => true, 'seller_verified_at' => now()]);

        $res = $this->actingAsAdmin()->postJson("/api/secure-control-9ja/verifications/{$identity->id}/revoke", [
            'reason' => 'Invalid document',
        ]);
        $res->assertOk();

        $this->seller->refresh();
        $identity->refresh();
        $this->assertFalse((bool) $this->seller->is_verified_seller);
        $this->assertSame('revoked', $identity->status);
        $this->assertDatabaseHas('seller_badge_actions', [
            'user_id' => $this->seller->id,
            'badge_type' => 'verified_seller',
            'action' => 'revoked',
        ]);
    }

    public function test_non_admin_cannot_grant_or_revoke_top_seller(): void
    {
        $res = $this->actingAsUser($this->seller)->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/grant");
        $res->assertStatus(403);
    }

    public function test_top_seller_requires_real_eligibility_and_can_be_revoked(): void
    {
        // Not eligible (no reviews)
        $res = $this->actingAsAdmin()->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/grant");
        $res->assertStatus(422);

        // Make eligible with real reviews.
        for ($i = 0; $i < 10; $i++) {
            $reviewer = User::factory()->create();
            Review::create([
                'user_id' => $reviewer->id,
                'target_user_id' => $this->seller->id,
                'rating' => 5,
                'comment' => 'Great seller ' . $i,
            ]);
        }
        // Needs at least one ad activity metric (active or total). Create a minimal active ad.
        $category = \App\Models\Category::create(['name' => 'Phones', 'slug' => 'phones-ts', 'is_active' => true]);
        $location = \App\Models\Location::create(['name' => 'Lagos', 'slug' => 'lagos-ts', 'is_active' => true]);
        \App\Models\Ad::create([
            'user_id' => $this->seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test Ad',
            'slug' => 'test-ad-ts',
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);

        $grant = $this->actingAsAdmin()->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/grant");
        $grant->assertOk();
        $this->seller->refresh();
        $this->assertTrue((bool) $this->seller->is_top_seller);

        $revoke = $this->actingAsAdmin()->postJson("/api/secure-control-9ja/seller-badges/top-seller/{$this->seller->id}/revoke", ['reason' => 'Policy issue']);
        $revoke->assertOk();
        $this->seller->refresh();
        $this->assertFalse((bool) $this->seller->is_top_seller);
        $this->assertDatabaseHas('seller_badge_actions', [
            'user_id' => $this->seller->id,
            'badge_type' => 'top_seller',
            'action' => 'revoked',
        ]);
    }

    public function test_reassessment_revokes_ineligible_top_seller_and_records_history(): void
    {
        $this->seller->update(['is_top_seller' => true, 'top_seller_since' => now()->subDays(10)]);

        $this->artisan('top-seller:reassess')->assertExitCode(0);

        $this->seller->refresh();
        $this->assertFalse((bool) $this->seller->is_top_seller);
        $this->assertNull($this->seller->top_seller_since);
        $this->assertDatabaseHas('seller_badge_actions', [
            'user_id' => $this->seller->id,
            'badge_type' => 'top_seller',
            'action' => 'revoked',
            'reason' => 'Automatically revoked: no longer meets Top Seller eligibility criteria.',
        ]);
    }

    public function test_reassessment_keeps_qualified_top_seller(): void
    {
        $this->seller->update(['is_top_seller' => true, 'top_seller_since' => now()->subDays(10)]);

        for ($i = 0; $i < 10; $i++) {
            $reviewer = User::factory()->create();
            Review::create([
                'user_id' => $reviewer->id,
                'target_user_id' => $this->seller->id,
                'rating' => 5,
                'comment' => 'Great seller ' . $i,
            ]);
        }
        $category = \App\Models\Category::create(['name' => 'Phones2', 'slug' => 'phones-ts2', 'is_active' => true]);
        $location = \App\Models\Location::create(['name' => 'Lagos2', 'slug' => 'lagos-ts2', 'is_active' => true]);
        \App\Models\Ad::create([
            'user_id' => $this->seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test Ad 2',
            'slug' => 'test-ad-ts2',
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);

        $this->artisan('top-seller:reassess')->assertExitCode(0);

        $this->seller->refresh();
        $this->assertTrue((bool) $this->seller->is_top_seller);
        $this->assertDatabaseMissing('seller_badge_actions', [
            'user_id' => $this->seller->id,
            'badge_type' => 'top_seller',
            'action' => 'revoked',
            'reason' => 'Automatically revoked: no longer meets Top Seller eligibility criteria.',
        ]);
    }

    public function test_reassessment_does_not_auto_award_new_candidates_and_is_idempotent(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $reviewer = User::factory()->create();
            Review::create([
                'user_id' => $reviewer->id,
                'target_user_id' => $this->seller->id,
                'rating' => 5,
                'comment' => 'Nice ' . $i,
            ]);
        }
        $category = \App\Models\Category::create(['name' => 'Phones3', 'slug' => 'phones-ts3', 'is_active' => true]);
        $location = \App\Models\Location::create(['name' => 'Lagos3', 'slug' => 'lagos-ts3', 'is_active' => true]);
        \App\Models\Ad::create([
            'user_id' => $this->seller->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test Ad 3',
            'slug' => 'test-ad-ts3',
            'description' => 'desc',
            'price' => 1000,
            'status' => 'active',
        ]);

        $this->artisan('top-seller:reassess')->assertExitCode(0);
        $this->seller->refresh();
        $this->assertFalse((bool) $this->seller->is_top_seller);

        $this->seller->update(['is_top_seller' => true, 'top_seller_since' => now()->subDays(5)]);
        Review::where('target_user_id', $this->seller->id)->delete();

        $this->artisan('top-seller:reassess')->assertExitCode(0);
        $this->artisan('top-seller:reassess')->assertExitCode(0);

        $this->seller->refresh();
        $this->assertFalse((bool) $this->seller->is_top_seller);
        $this->assertSame(1, SellerBadgeAction::where('user_id', $this->seller->id)
            ->where('badge_type', 'top_seller')
            ->where('action', 'revoked')
            ->where('reason', 'Automatically revoked: no longer meets Top Seller eligibility criteria.')
            ->count());
    }
}
