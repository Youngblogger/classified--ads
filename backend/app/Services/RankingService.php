<?php

namespace App\Services;

use App\Models\Ad;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class RankingService
{
    const CACHE_TTL = 300;
    const CACHE_PREFIX = 'ranking:feed:';

    const WEIGHT_RECENCY = 0.30;
    const WEIGHT_ENGAGEMENT = 0.40;
    const WEIGHT_LOCATION = 0.15;
    const WEIGHT_QUALITY = 0.15;

    private CacheService $cacheService;

    public function __construct(CacheService $cacheService)
    {
        $this->cacheService = $cacheService;
    }

    public function getRankedFeed(array $params = []): array
    {
        $page = max((int) ($params['page'] ?? 1), 1);
        $perPage = min((int) ($params['per_page'] ?? 20), 50);
        $categoryId = $params['category_id'] ?? null;
        $locationId = $params['location_id'] ?? null;
        $userId = $params['user_id'] ?? null;

        $cacheKey = $this->buildCacheKey($params);

        $cached = Cache::get($cacheKey);
        if ($cached) {
            return $this->paginateRankedResults($cached, $page, $perPage);
        }

        $ads = $this->fetchCandidates($categoryId, $locationId);
        $ranked = $this->rankAds($ads, $userId, $locationId);

        Cache::put($cacheKey, $ranked, self::CACHE_TTL);

        return $this->paginateRankedResults($ranked, $page, $perPage);
    }

    public function invalidateFeedCache(?string $categorySlug = null): void
    {
        if ($categorySlug) {
            Cache::forget(self::CACHE_PREFIX . "category:{$categorySlug}");
        }
        $keys = Cache::get(self::CACHE_PREFIX . 'keys', []);
        foreach ($keys as $key) {
            Cache::forget($key);
        }
        Cache::forget(self::CACHE_PREFIX . 'keys');
    }

    private function buildCacheKey(array $params): string
    {
        $parts = [];
        if (!empty($params['category_id'])) $parts[] = 'cat:' . $params['category_id'];
        if (!empty($params['location_id'])) $parts[] = 'loc:' . $params['location_id'];
        $key = self::CACHE_PREFIX . (empty($parts) ? 'home' : implode('_', $parts));

        $keys = Cache::get(self::CACHE_PREFIX . 'keys', []);
        if (!in_array($key, $keys)) {
            $keys[] = $key;
            Cache::put(self::CACHE_PREFIX . 'keys', $keys, 3600);
        }

        return $key;
    }

    private function fetchCandidates(?int $categoryId, ?int $locationId): iterable
    {
        // Include every active (published) ad. Previously this restricted candidates
        // to seeded ads or ads with processing_status='completed', which excluded
        // all normal user-posted ads (processing_status='pending') and made the
        // discovery feed return zero results. status='active' already gates visibility.
        $query = Ad::with(['images', 'category', 'location', 'user'])
            ->active();

        if ($categoryId) {
            $query->where('category_id', $categoryId);
        }

        if ($locationId) {
            $query->where('location_id', $locationId);
        }

        $allAds = $query->select([
            'id', 'user_id', 'category_id', 'location_id', 'title', 'slug', 'price',
            'views', 'clicks_count', 'share_count', 'is_featured', 'is_verified',
            'verification_status', 'quality_score', 'created_at', 'updated_at',
        ])->limit(200)->get();

        return $allAds;
    }

    private function rankAds(iterable $ads, ?int $userId, ?int $userLocationId): array
    {
        $maxViews = 1;
        $maxClicks = 1;
        $maxSaves = 1;

        foreach ($ads as $ad) {
            $maxViews = max($maxViews, (int) $ad->views);
            $maxClicks = max($maxClicks, (int) $ad->clicks_count);
        }

        $savedCounts = [];
        if ($userId) {
            $adIds = $ads->pluck('id')->toArray();
            $savedCounts = DB::table('saved_ads')
                ->whereIn('ad_id', $adIds)
                ->groupBy('ad_id')
                ->selectRaw('ad_id, COUNT(*) as count')
                ->pluck('count', 'ad_id')
                ->toArray();
            $maxSaves = empty($savedCounts) ? 1 : max(1, max($savedCounts));
        }

        $ranked = [];

        foreach ($ads as $ad) {
            $score = 0;

            // 1. Recency score (30%)
            $hoursSinceCreation = max(1, now()->diffInHours($ad->created_at));
            $recencyScore = max(0, 1 - log($hoursSinceCreation + 1) / log(8760));
            $score += $recencyScore * self::WEIGHT_RECENCY;

            // 2. Engagement score (40%)
            $viewsNorm = min(1, (int) $ad->views / $maxViews);
            $clicksNorm = min(1, (int) $ad->clicks_count / $maxClicks);
            $savesNorm = min(1, ($savedCounts[$ad->id] ?? 0) / $maxSaves);
            $engagementScore = ($viewsNorm * 0.4) + ($clicksNorm * 0.35) + ($savesNorm * 0.25);
            $score += $engagementScore * self::WEIGHT_ENGAGEMENT;

            // 3. Location relevance (15%)
            $locationScore = 0;
            if ($userLocationId && $ad->location_id) {
                $locationScore = $ad->location_id === $userLocationId ? 1.0 : 0.3;
            } else {
                $locationScore = 0.5;
            }
            $score += $locationScore * self::WEIGHT_LOCATION;

            // 4. Quality score (15%)
            $qualityScore = 0.5;
            if ($ad->quality_score !== null) {
                $qualityScore = min(1, max(0, (float) $ad->quality_score / 100));
            }
            if ($ad->is_verified || $ad->verification_status === 'verified') {
                $qualityScore = min(1, $qualityScore + 0.2);
            }
            if ($ad->is_featured) {
                $qualityScore = min(1, $qualityScore + 0.1);
            }
            $score += $qualityScore * self::WEIGHT_QUALITY;

            $ranked[] = [
                'score' => round($score, 4),
                'ad' => $ad,
            ];
        }

        usort($ranked, fn($a, $b) => $b['score'] <=> $a['score']);

        return $ranked;
    }

private function paginateRankedResults(array $ranked, int $page, int $perPage): array
{
    $total = count($ranked);
    if ($total === 0) {
        return [
            'data' => [],
            'meta' => [
                'current_page' => $page,
                'per_page' => $perPage,
                'total' => 0,
                'last_page' => 1,
            ],
        ];
    }

    // Diversify the FULL ranked list once so pagination slices never overlap.
    // Diversifying per page would re-include items already shown on earlier pages.
    $diversified = $this->diversifyRanked($ranked, 2, $perPage);

    $offset = ($page - 1) * $perPage;
    $items = array_slice($diversified, $offset, $perPage);

    $results = array_map(fn ($item) => $item['ad'], $items);

    return [
        'data' => $results,
        'meta' => [
            'current_page' => $page,
            'per_page' => $perPage,
            'total' => $total,
            'last_page' => max(1, (int) ceil($total / $perPage)),
        ],
    ];
}

/**
 * Reorder the full ranked list so no single seller dominates a page, while
 * preserving every ad and keeping a deterministic order.
 *
 * Window-aware greedy interleave: at each step pick the eligible seller with
 * the highest-ranked remaining ad, where "eligible" means the seller has not
 * already appeared $maxPerSeller times in the current sliding window of the
 * last $perPage items. This guarantees no page (any contiguous $perPage slice)
 * holds more than $maxPerSeller ads from one seller whenever that is feasible,
 * and never drops an ad. When feasibility is impossible (fewer sellers than a
 * page can hold under the cap), the cap is relaxed so pages still fill.
 */
private function diversifyRanked(array $ranked, int $maxPerSeller = 2, int $perPage = 20): array
{
    $total = count($ranked);
    if ($total <= 1) {
        return $ranked;
    }

    $queues = [];
    $sellerOrder = [];
    foreach ($ranked as $item) {
        $sellerId = $item['ad']->user_id ?? null;
        if (!isset($queues[$sellerId])) {
            $queues[$sellerId] = [];
            $sellerOrder[] = $sellerId;
        }
        $queues[$sellerId][] = $item;
    }
    $sellerPos = array_flip($sellerOrder);

    $pointers = array_fill_keys(array_keys($queues), 0);
    $window = array_fill_keys(array_keys($queues), 0);
    $recent = []; // seller ids in the last $perPage items, oldest first

    $result = [];
    while (count($result) < $total) {
        $best = null;
        $bestScore = null;
        $bestRemaining = null;
        $bestPos = null;

        foreach ($sellerOrder as $sid) {
            $ptr = $pointers[$sid];
            if ($ptr >= count($queues[$sid])) {
                continue; // exhausted
            }
            if ($window[$sid] >= $maxPerSeller) {
                continue; // would exceed the cap in the current window
            }
            $score = $queues[$sid][$ptr]['score'];
            $remaining = count($queues[$sid]) - $ptr;
            $pos = $sellerPos[$sid];

            $better = false;
            if ($best === null) {
                $better = true;
            } elseif ($score > $bestScore) {
                $better = true;
            } elseif ($score === $bestScore && $remaining > $bestRemaining) {
                $better = true;
            } elseif ($score === $bestScore && $remaining === $bestRemaining && $pos < $bestPos) {
                $better = true;
            }
            if ($better) {
                $best = $sid;
                $bestScore = $score;
                $bestRemaining = $remaining;
                $bestPos = $pos;
            }
        }

        if ($best === null) {
            // No eligible seller under the cap but ads remain (infeasible, e.g.
            // fewer sellers than a page needs under the cap): relax the cap.
            foreach ($sellerOrder as $sid) {
                if ($pointers[$sid] < count($queues[$sid])) {
                    $best = $sid;
                    break;
                }
            }
            if ($best === null) {
                break; // all emitted
            }
        }

        $item = $queues[$best][$pointers[$best]++];
        $result[] = $item;
        $window[$best]++;
        $recent[] = $best;
        if (count($recent) > $perPage) {
            $leaving = array_shift($recent);
            $window[$leaving] = max(0, $window[$leaving] - 1);
        }
    }

    return $result;
}

    public function computeAdsQualityScore(int $adId): void
    {
        $ad = Ad::find($adId);
        if (!$ad) return;

        $score = 50;

        if ($ad->images()->count() >= 3) $score += 15;
        elseif ($ad->images()->count() >= 1) $score += 5;

        if (!empty($ad->description) && strlen($ad->description) > 100) $score += 10;
        if (!empty($ad->short_description)) $score += 5;
        if (!empty($ad->attributes) && count($ad->attributes) > 0) $score += 5;
        if ($ad->is_verified) $score += 10;
        if (!empty($ad->phone) || !empty($ad->whatsapp)) $score += 5;

        $score = min(100, max(0, $score));

        $ad->quality_score = $score;
        $ad->saveQuietly();
    }
}
