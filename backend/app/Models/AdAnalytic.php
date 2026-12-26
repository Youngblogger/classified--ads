<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class AdAnalytic extends Model
{
    protected $fillable = [
        'ad_id', 'date', 'views', 'unique_views', 'favorites',
        'messages', 'phone_clicks', 'whatsapp_clicks', 'shares',
    ];

    protected $casts = [
        'date' => 'date',
        'views' => 'integer',
        'unique_views' => 'integer',
        'favorites' => 'integer',
        'messages' => 'integer',
        'phone_clicks' => 'integer',
        'whatsapp_clicks' => 'integer',
        'shares' => 'integer',
    ];

    public function ad(): BelongsTo
    {
        return $this->belongsTo(Ad::class);
    }

    private static function incrementStat(int $adId, string $column): void
    {
        $today = now()->toDateString();
        $defaults = [
            'views' => 0,
            'unique_views' => 0,
            'favorites' => 0,
            'messages' => 0,
            'phone_clicks' => 0,
            'whatsapp_clicks' => 0,
            'shares' => 0,
        ];

        $attributes = ['ad_id' => $adId, 'date' => $today] + $defaults;
        $attributes[$column] = 1;

        try {
            self::create($attributes);
            return;
        } catch (UniqueConstraintViolationException $e) {
            $record = self::where('ad_id', $adId)
                ->whereDate('date', $today)
                ->first();

            if (!$record) {
                throw $e;
            }

            $record->increment($column);
        }
    }

    public static function recordView(int $adId, ?int $userId = null, ?string $guestKey = null): bool
    {
        $visitorId = $userId !== null
            ? "user:{$userId}"
            : ($guestKey ? "guest:{$guestKey}" : null);

        if (!$visitorId) {
            return false;
        }

        return DB::transaction(function () use ($adId, $visitorId) {
            if (!AdViewEvent::record($adId, $visitorId)) {
                return false;
            }

            DB::table('ads')->where('id', $adId)->increment('views');
            self::incrementStat($adId, 'views');

            return true;
        });
    }

    public static function getTotalViews(int $adId): int
    {
        return (int) self::where('ad_id', $adId)->sum('views');
    }

    public static function recordUniqueView(int $adId): void
    {
        self::incrementStat($adId, 'unique_views');
    }

    public static function recordFavorite(int $adId): void
    {
        self::incrementStat($adId, 'favorites');
    }

    public static function recordUnfavorite(int $adId): void
    {
        self::where('ad_id', $adId)
            ->where('date', now()->toDateString())
            ->where('favorites', '>', 0)
            ->decrement('favorites');
    }

    public static function recordMessage(int $adId): void
    {
        self::incrementStat($adId, 'messages');
    }

    public static function recordPhoneClick(int $adId): void
    {
        self::incrementStat($adId, 'phone_clicks');
    }

    public static function recordWhatsAppClick(int $adId): void
    {
        self::incrementStat($adId, 'whatsapp_clicks');
    }

    public static function recordShare(int $adId): void
    {
        self::incrementStat($adId, 'shares');
    }

    public static function getAdStats(int $adId, string $startDate, string $endDate)
    {
        return self::where('ad_id', $adId)
            ->whereBetween('date', [$startDate, $endDate])
            ->orderBy('date')
            ->get();
    }

    public static function getAggregatedAdStats(int $adId): array
    {
        $stats = self::where('ad_id', $adId)
            ->selectRaw('
                COALESCE(SUM(views), 0) as total_views,
                COALESCE(SUM(unique_views), 0) as total_unique_views,
                COALESCE(SUM(favorites), 0) as total_favorites,
                COALESCE(SUM(messages), 0) as total_messages,
                COALESCE(SUM(phone_clicks), 0) as total_phone_clicks,
                COALESCE(SUM(whatsapp_clicks), 0) as total_whatsapp_clicks,
                COALESCE(SUM(shares), 0) as total_shares
            ')
            ->first();

        $totalClicks = $stats->total_phone_clicks + $stats->total_whatsapp_clicks;
        $stats->total_engagement_clicks = $totalClicks;
        $stats->ctr = $stats->total_views > 0
            ? round(($totalClicks / $stats->total_views) * 100, 2)
            : 0;

        return $stats->toArray();
    }

    public static function getTopPerforming(int $userId, int $limit = 10)
    {
        return self::join('ads', 'ad_analytics.ad_id', '=', 'ads.id')
            ->where('ads.user_id', $userId)
            ->selectRaw('
                ads.id, ads.title, ads.slug, ads.price, ads.created_at,
                COALESCE(SUM(ad_analytics.views), 0) as total_views,
                COALESCE(SUM(ad_analytics.unique_views), 0) as total_unique_views,
                COALESCE(SUM(ad_analytics.favorites), 0) as total_favorites,
                COALESCE(SUM(ad_analytics.messages), 0) as total_messages,
                COALESCE(SUM(ad_analytics.phone_clicks), 0) as total_phone_clicks,
                COALESCE(SUM(ad_analytics.whatsapp_clicks), 0) as total_whatsapp_clicks,
                COALESCE(SUM(ad_analytics.shares), 0) as total_shares
            ')
            ->groupBy('ads.id', 'ads.title', 'ads.slug', 'ads.price', 'ads.created_at')
            ->orderByDesc('total_views')
            ->limit($limit)
            ->get();
    }
}
