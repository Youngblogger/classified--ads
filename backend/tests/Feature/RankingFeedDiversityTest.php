<?php

namespace Tests\Feature;

use App\Models\Ad;
use App\Models\Category;
use App\Models\Location;
use App\Models\User;
use App\Services\RankingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

/**
 * Targeted tests for the discovery feed ranking/pagination logic,
 * focusing on seller diversity and pagination integrity.
 *
 * Covers RankingService::getRankedFeed -> paginateRankedResults -> applySellerDiversity.
 */
class RankingFeedDiversityTest extends TestCase
{
    use RefreshDatabase;

    private RankingService $service;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        $this->service = app(RankingService::class);
    }

    private function makeCategory(): Category
    {
        return Category::create(['name' => 'Electronics', 'slug' => 'electronics-' . uniqid()]);
    }

    private function makeLocation(): Location
    {
        return Location::create(['name' => 'Lagos', 'slug' => 'lagos-' . uniqid()]);
    }

    /**
     * Create an active, candidate-eligible ad for a user.
     * created_at controls the recency rank (newest = highest rank) when
     * engagement/quality are equal across ads.
     */
    private function makeAd(User $user, Category $category, Location $location, \DateTimeInterface $createdAt, array $overrides = []): Ad
    {
        $ad = Ad::create(array_merge([
            'user_id' => $user->id,
            'category_id' => $category->id,
            'location_id' => $location->id,
            'title' => 'Test listing ' . fake()->unique()->numerify('######'),
            'slug' => 'test-' . fake()->unique()->numerify('######') . '-' . uniqid(),
            'description' => 'A test listing used for ranking diversity tests.',
            'price' => 1000,
            'currency' => 'NGN',
            'condition' => 'good',
            'status' => 'active',
            'is_seeded' => true,
            'processing_status' => 'completed',
            'views' => 0,
            'clicks_count' => 0,
            'share_count' => 0,
            'quality_score' => 100,
        ], $overrides));

        // created_at is not mass-assignable; set directly to control recency ordering.
        $ad->created_at = $createdAt;
        $ad->save();

        return $ad;
    }

    /**
     * Fetch a page of the ranked feed and return [ids, meta].
     */
    private function fetchFeed(int $page, int $perPage): array
    {
        $result = $this->service->getRankedFeed([
            'page' => $page,
            'per_page' => $perPage,
        ]);

        $ids = collect($result['data'])->map(fn ($ad) => (int) $ad->id)->all();

        return [$ids, $result['meta']];
    }

    private function sellers(array $ids): array
    {
        return Ad::whereIn('id', $ids)->pluck('user_id')->unique()->values()->all();
    }

    private function maxPerSellerOnPage(array $ids): array
    {
        $counts = Ad::whereIn('id', $ids)->pluck('user_id')->countBy()->values()->all();
        rsort($counts);
        return $counts;
    }

    // -----------------------------------------------------------------------
    // 1. No more than two ads from one seller per page (when sufficient sellers)
    // -----------------------------------------------------------------------
    public function test_page_never_shows_more_than_two_ads_from_one_seller_when_sellers_sufficient(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // 5 sellers x 3 ads = 15 ads, evenly distributed so every page has enough sellers.
        $ads = [];
        for ($s = 0; $s < 5; $s++) {
            $user = User::factory()->create();
            for ($i = 0; $i < 3; $i++) {
                $ads[] = $this->makeAd($user, $category, $location, now()->subHours($s * 10 + $i));
            }
        }

        // perPage=5, 5 sellers -> each page should have at most 1 per seller (<= 2).
        [$ids, $meta] = $this->fetchFeed(1, 5);
        $this->assertCount(5, $ids);
        $max = $this->maxPerSellerOnPage($ids);
        $this->assertLessThanOrEqual(2, $max[0] ?? 0, 'Page 1 has more than 2 ads from one seller.');

        // Verify across all pages as well.
        $seen = [];
        for ($p = 1; $p <= $meta['last_page']; $p++) {
            [$pageIds] = $this->fetchFeed($p, 5);
            $pageMax = $this->maxPerSellerOnPage($pageIds);
            $this->assertLessThanOrEqual(2, $pageMax[0] ?? 0, "Page {$p} has more than 2 ads from one seller.");
            foreach ($pageIds as $id) {
                $this->assertArrayNotHasKey($id, $seen, "Ad {$id} duplicated on page {$p}.");
                $seen[$id] = true;
            }
        }
    }

    // -----------------------------------------------------------------------
    // 2. Ads from multiple sellers appear together
    // -----------------------------------------------------------------------
    public function test_page_includes_ads_from_multiple_sellers(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // 6 sellers, one ad each, plus extra ads to fill the page.
        $users = [];
        for ($s = 0; $s < 6; $s++) {
            $users[] = User::factory()->create();
        }
        foreach ($users as $idx => $user) {
            $this->makeAd($user, $category, $location, now()->subHours($idx));
        }

        [$ids] = $this->fetchFeed(1, 10);
        $distinctSellers = count($this->sellers($ids));

        $this->assertGreaterThan(1, $distinctSellers, 'Page does not contain ads from multiple sellers.');
        $this->assertGreaterThanOrEqual(3, $distinctSellers, 'Expected a diverse mix of sellers on the page.');
    }

    // -----------------------------------------------------------------------
    // 3. Pagination returns the expected number of ads
    // -----------------------------------------------------------------------
    public function test_pagination_returns_expected_number_of_ads(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // 5 sellers x 4 ads = 20 ads, perPage=5 -> exactly 4 full pages.
        for ($s = 0; $s < 5; $s++) {
            $user = User::factory()->create();
            for ($i = 0; $i < 4; $i++) {
                $this->makeAd($user, $category, $location, now()->subHours($s * 100 + $i));
            }
        }

        [$ids, $meta] = $this->fetchFeed(1, 5);
        $this->assertCount(5, $ids);
        $this->assertSame(5, $meta['per_page']);
        $this->assertSame(20, $meta['total']);
        $this->assertSame(4, $meta['last_page']);

        [$ids2] = $this->fetchFeed(2, 5);
        $this->assertCount(5, $ids2);
        [$ids3] = $this->fetchFeed(3, 5);
        $this->assertCount(5, $ids3);
        [$ids4] = $this->fetchFeed(4, 5);
        $this->assertCount(5, $ids4);
    }

    // -----------------------------------------------------------------------
    // 4. Pagination metadata remains accurate
    // -----------------------------------------------------------------------
    public function test_pagination_metadata_is_accurate(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        for ($s = 0; $s < 4; $s++) {
            $user = User::factory()->create();
            for ($i = 0; $i < 3; $i++) {
                $this->makeAd($user, $category, $location, now()->subHours($s * 50 + $i));
            }
        }

        [$ids, $meta] = $this->fetchFeed(2, 5);
        $this->assertSame(2, $meta['current_page']);
        $this->assertSame(5, $meta['per_page']);
        $this->assertSame(12, $meta['total']);
        $this->assertSame(3, $meta['last_page']);
        $this->assertCount(5, $ids);

        // Last page returns the remainder, not a full page.
        [$lastIds, $lastMeta] = $this->fetchFeed(3, 5);
        $this->assertSame(3, $lastMeta['current_page']);
        $this->assertCount(2, $lastIds); // 12 total, 10 on pages 1-2
    }

    // -----------------------------------------------------------------------
    // 5. No duplicates across pages
    // -----------------------------------------------------------------------
    public function test_no_duplicates_across_pages(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // Concentrated sellers (the case that previously leaked duplicates at page boundaries).
        $dominant = User::factory()->create();
        for ($i = 0; $i < 6; $i++) {
            $this->makeAd($dominant, $category, $location, now()->subHours($i));
        }
        foreach (range(1, 4) as $i) {
            $user = User::factory()->create();
            $this->makeAd($user, $category, $location, now()->subHours(100 + $i));
        }

        $perPage = 5;
        $seen = [];
        $total = 0;
        for ($p = 1; $p <= 4; $p++) {
            [$ids, $meta] = $this->fetchFeed($p, $perPage);
            $this->assertSame($p, $meta['current_page']);
            foreach ($ids as $id) {
                $this->assertArrayNotHasKey($id, $seen, "Ad {$id} appears on more than one page (page {$p}).");
                $seen[$id] = true;
                $total++;
            }
        }
        // All eligible ads should be surfaced exactly once across pages (6 dominant + 4 others = 10).
        $this->assertSame(10, $total, 'Not all ads were surfaced exactly once across pages.');
    }

    // -----------------------------------------------------------------------
    // 6. Feed remains valid when there are fewer sellers than the diversity limit
    // -----------------------------------------------------------------------
    public function test_feed_remains_valid_with_fewer_sellers_than_diversity_limit(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // Only 2 sellers -> cannot honour a max-2 cap while filling a page of 5,
        // but the feed must still return full pages without duplicates.
        $sellerA = User::factory()->create();
        $sellerB = User::factory()->create();
        for ($i = 0; $i < 6; $i++) {
            $this->makeAd($sellerA, $category, $location, now()->subHours($i));
            $this->makeAd($sellerB, $category, $location, now()->subHours(100 + $i));
        }

        $perPage = 5;
        $seen = [];
        for ($p = 1; $p <= 3; $p++) {
            [$ids, $meta] = $this->fetchFeed($p, $perPage);
            $this->assertSame($p, $meta['current_page']);
            $this->assertLessThanOrEqual($perPage, count($ids));
            if ($p < 3) {
                $this->assertCount($perPage, $ids, 'Page ' . $p . ' should be full when ads remain.');
            }
            foreach ($ids as $id) {
                $this->assertArrayNotHasKey($id, $seen, "Ad {$id} duplicated across pages (page {$p}).");
                $seen[$id] = true;
            }
        }
        $this->assertSame(12, count($seen), 'All 12 ads should be surfaced exactly once.');
    }

    // -----------------------------------------------------------------------
    // 7. Empty feed returns correctly
    // -----------------------------------------------------------------------
    public function test_empty_feed_returns_correctly(): void
    {
        [$ids, $meta] = $this->fetchFeed(1, 20);

        $this->assertSame([], $ids);
        $this->assertSame(0, $meta['total']);
        $this->assertSame(1, $meta['current_page']);
        $this->assertSame(1, $meta['last_page']);
        $this->assertSame(20, $meta['per_page']);
    }

    // -----------------------------------------------------------------------
    // Extra: filters are respected (category filter narrows candidates)
    // -----------------------------------------------------------------------
    public function test_category_filter_limits_feed(): void
    {
        $catA = $this->makeCategory();
        $catB = $this->makeCategory();
        $location = $this->makeLocation();

        for ($i = 0; $i < 5; $i++) {
            $this->makeAd(User::factory()->create(), $catA, $location, now()->subHours($i));
        }
        for ($i = 0; $i < 5; $i++) {
            $this->makeAd(User::factory()->create(), $catB, $location, now()->subHours(100 + $i));
        }

        $result = $this->service->getRankedFeed(['page' => 1, 'per_page' => 20, 'category_id' => $catA->id]);
        $ids = collect($result['data'])->pluck('id')->all();

        $this->assertCount(5, $ids);
        $this->assertSame(5, $result['meta']['total']);
        $this->assertSame(1, $result['meta']['last_page']);
    }

    // -----------------------------------------------------------------------
    // 8. Regression: normal user-posted active ads (is_seeded=false,
    //    processing_status='pending') must appear in the discovery feed.
    //    fetchCandidates previously excluded them, returning an empty feed.
    // -----------------------------------------------------------------------
    public function test_pending_non_seeded_ads_are_included_in_feed(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // 6 sellers x 2 ads = 12 ads, mirroring real user-posted data.
        // 6 sellers lets the max-2-per-seller cap be satisfied on a single page.
        for ($s = 0; $s < 6; $s++) {
            $user = User::factory()->create();
            for ($i = 0; $i < 2; $i++) {
                $this->makeAd($user, $category, $location, now()->subHours($s * 100 + $i), [
                    'is_seeded' => false,
                    'processing_status' => 'pending',
                ]);
            }
        }

        [$ids, $meta] = $this->fetchFeed(1, 20);

        $this->assertSame(12, $meta['total'], 'Pending non-seeded ads must be candidates.');
        $this->assertCount(12, $ids, 'All pending non-seeded ads should be returned.');
        $this->assertLessThanOrEqual(2, $this->maxPerSellerOnPage($ids)[0] ?? 0);
    }

    // -----------------------------------------------------------------------
    // 9. Regression: unequal ad counts per seller (one prolific seller with 8
    //    ads, twenty others with 4 each = 88 ads) must not bunch the prolific
    //    seller's surplus ads onto a single page. The old round-robin bunched
    //    them on the last page(s) once the other sellers exhausted; this is
    //    feasible (8 <= 88 * 2/20) so no page may exceed 2/seller.
    // -----------------------------------------------------------------------
    public function test_unequal_ad_counts_per_seller_do_not_cluster(): void
    {
        $category = $this->makeCategory();
        $location = $this->makeLocation();

        // 1 prolific seller (8 ads) + 20 others (4 ads each) = 8 + 80 = 88 ads.
        // 21 sellers x cap 2 = 42 >= perPage 20, and 8 <= 88*2/20, so the cap
        // is feasible and no page may exceed 2/seller.
        $prolific = User::factory()->create();
        for ($i = 0; $i < 8; $i++) {
            $this->makeAd($prolific, $category, $location, now()->subHours($i), [
                'is_seeded' => false,
                'processing_status' => 'pending',
            ]);
        }
        for ($s = 0; $s < 20; $s++) {
            $user = User::factory()->create();
            for ($i = 0; $i < 4; $i++) {
                $this->makeAd($user, $category, $location, now()->subHours(1000 + $s * 10 + $i), [
                    'is_seeded' => false,
                    'processing_status' => 'pending',
                ]);
            }
        }

        $perPage = 20;
        $seen = [];
        $total = 0;
        for ($p = 1; $p <= 5; $p++) {
            [$ids, $meta] = $this->fetchFeed($p, $perPage);
            $this->assertLessThanOrEqual(2, $this->maxPerSellerOnPage($ids)[0] ?? 0, "Page {$p} has more than 2 ads from one seller.");
            foreach ($ids as $id) {
                $this->assertArrayNotHasKey($id, $seen, "Ad {$id} duplicated across pages (page {$p}).");
                $seen[$id] = true;
                $total++;
            }
        }
        $this->assertSame(88, $meta['total']);
        $this->assertSame(88, $total, 'All 88 ads should be surfaced exactly once across pages.');
        $this->assertCount(88, $seen);
    }
}
