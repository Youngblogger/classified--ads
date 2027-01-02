<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\Category;
use App\Models\Conversation;
use App\Models\Location;
use App\Models\Review;
use App\Models\User;
use App\Services\SellerRatingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SellerReviewTest extends TestCase
{
    use RefreshDatabase;

    private User $seller;
    private User $buyer;

    private function asUser(User $user)
    {
        $token = $user->createToken('test')->plainTextToken;
        return $this->withHeader('Authorization', 'Bearer ' . $token);
    }

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.top_seller.min_reviews' => 10]);
        config(['services.top_seller.min_average_rating' => 4.5]);
        config(['services.top_seller.min_active_ads' => 1]);

        $this->seller = User::factory()->create(['role' => 'user', 'status' => 'active', 'verified' => true, 'email_verified_at' => now()]);
        $this->buyer = User::factory()->create(['role' => 'user', 'status' => 'active', 'verified' => true, 'email_verified_at' => now()]);
    }

    private function makeChat(): void
    {
        Conversation::create([
            'sender_id' => $this->buyer->id,
            'receiver_id' => $this->seller->id,
        ]);
    }

    public function test_authenticated_buyer_can_submit_seller_review_and_rating_updates(): void
    {
        $this->makeChat();

        $res = $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", [
            'rating' => 5,
            'comment' => 'Great seller',
        ]);

        $res->assertCreated();
        $this->assertDatabaseHas('reviews', [
            'user_id' => $this->buyer->id,
            'target_user_id' => $this->seller->id,
            'rating' => 5,
        ]);

        $summary = SellerRatingService::getSummary($this->seller->id);
        $this->assertSame(5.0, (float) $summary['average_rating']);
        $this->assertSame(1, (int) $summary['total_reviews']);
    }

    public function test_unauthenticated_user_cannot_submit_review(): void
    {
        $res = $this->postJson("/api/sellers/{$this->seller->id}/reviews", [
            'rating' => 5,
            'comment' => 'Hi',
        ]);
        $res->assertStatus(401);
    }

    public function test_seller_cannot_review_self(): void
    {
        $res = $this->asUser($this->seller)->postJson("/api/sellers/{$this->seller->id}/reviews", [
            'rating' => 5,
            'comment' => 'Me',
        ]);
        $res->assertStatus(403);
    }

    public function test_duplicate_review_is_rejected(): void
    {
        $this->makeChat();
        $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", ['rating' => 4, 'comment' => 'One'])->assertCreated();
        $res = $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", ['rating' => 5, 'comment' => 'Two']);
        $res->assertStatus(409);
    }

    public function test_invalid_rating_is_rejected(): void
    {
        $this->makeChat();
        $res = $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", ['rating' => 6, 'comment' => 'Bad']);
        $res->assertStatus(422);
    }

    public function test_review_update_recalculates_average_and_delete_returns_to_new_seller(): void
    {
        $this->makeChat();
        $other = User::factory()->create(['role' => 'user', 'status' => 'active']);
        Conversation::create(['sender_id' => $other->id, 'receiver_id' => $this->seller->id]);

        $r1 = $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", ['rating' => 5, 'comment' => 'A'])->assertCreated();
        $this->asUser($other)->postJson("/api/sellers/{$this->seller->id}/reviews", ['rating' => 3, 'comment' => 'B'])->assertCreated();

        $summary = SellerRatingService::getSummary($this->seller->id);
        $this->assertSame(4.0, (float) $summary['average_rating']);
        $this->assertSame(2, (int) $summary['total_reviews']);

        $reviewId = Review::where('user_id', $this->buyer->id)->where('target_user_id', $this->seller->id)->value('id');
        $this->asUser($this->buyer)->putJson("/api/seller-reviews/{$reviewId}", ['rating' => 1, 'comment' => 'Updated'])->assertOk();

        $summary = SellerRatingService::getSummary($this->seller->id);
        $this->assertSame(2.0, (float) $summary['average_rating']);

        $this->asUser($this->buyer)->deleteJson("/api/seller-reviews/{$reviewId}")->assertOk();
        $this->asUser($other)->deleteJson('/api/seller-reviews/' . Review::where('user_id', $other->id)->where('target_user_id', $this->seller->id)->value('id'))->assertOk();

        $summary = SellerRatingService::getSummary($this->seller->id);
        $this->assertSame(0.0, (float) $summary['average_rating']);
        $this->assertSame(0, (int) $summary['total_reviews']);
    }

    public function test_user_cannot_edit_or_delete_someone_elses_review(): void
    {
        $this->makeChat();
        $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", ['rating' => 4, 'comment' => 'Mine'])->assertCreated();
        $reviewId = Review::where('user_id', $this->buyer->id)->value('id');

        $other = User::factory()->create();
        $this->asUser($other)->putJson("/api/seller-reviews/{$reviewId}", ['rating' => 1])->assertStatus(404);
        $this->asUser($other)->deleteJson("/api/seller-reviews/{$reviewId}")->assertStatus(404);
        $this->assertDatabaseHas('reviews', ['id' => $reviewId]);
    }

    public function test_rating_only_update_preserves_existing_written_comment(): void
    {
        $this->makeChat();
        $this->asUser($this->buyer)->postJson("/api/sellers/{$this->seller->id}/reviews", [
            'rating' => 4,
            'comment' => 'Original written review',
        ])->assertCreated();

        $reviewId = Review::where('user_id', $this->buyer->id)->where('target_user_id', $this->seller->id)->value('id');
        $this->assertNotNull($reviewId);

        $res = $this->asUser($this->buyer)->putJson("/api/seller-reviews/{$reviewId}", [
            'rating' => 5,
        ]);

        $res->assertOk();
        $this->assertDatabaseHas('reviews', [
            'id' => $reviewId,
            'user_id' => $this->buyer->id,
            'target_user_id' => $this->seller->id,
            'rating' => 5,
            'comment' => 'Original written review',
        ]);

        $summary = SellerRatingService::getSummary($this->seller->id);
        $this->assertSame(5.0, (float) $summary['average_rating']);
        $this->assertSame(1, (int) $summary['total_reviews']);
    }
}
