<?php

namespace App\Services;

use App\Models\DailyAnalytic;
use App\Models\Ad;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class AnalyticsService
{
    protected const METRIC_TYPES = [
        'ad_views',
        'ad_clicks',
        'ad_shares',
        'ad_saves',
        'ads_created',
        'ads_approved',
        'ads_rejected',
    ];

    public function increment(string $metricType, int $value = 1, ?string $date = null): void
    {
        if (!in_array($metricType, self::METRIC_TYPES)) {
            Log::warning('Invalid metric type attempted', ['metric' => $metricType]);
            return;
        }

        $targetDate = $date ?? now()->toDateString();

        $updated = DB::table('daily_analytics')
            ->where('date', $targetDate)
            ->where('metric_type', $metricType)
            ->increment('value', $value);

        if (!$updated) {
            DB::table('daily_analytics')->insertOrIgnore([
                'date' => $targetDate,
                'metric_type' => $metricType,
                'value' => $value,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            // If a concurrent request inserted the row first, add to it.
            DB::table('daily_analytics')
                ->where('date', $targetDate)
                ->where('metric_type', $metricType)
                ->where('value', $value)
                ->where('created_at', '>=', now()->subSeconds(2))
                ->update(['value' => DB::raw('value + ' . (int) $value), 'updated_at' => now()]);
        }
    }

    public function getSummary(?string $startDate = null, ?string $endDate = null): array
    {
        $start = $startDate ? now()->parse($startDate) : now()->subDays(30);
        $end = $endDate ? now()->parse($endDate) : now();

        $metrics = DailyAnalytic::whereBetween('date', [$start->toDateString(), $end->toDateString()])
            ->get()
            ->groupBy('metric_type')
            ->map(function ($items) {
                return $items->sum('value');
            })
            ->toArray();

        $totalAds = Ad::whereBetween('created_at', [$start, $end])->count();
        $activeAds = Ad::where('status', 'active')->count();

        return [
            'period' => [
                'start' => $start->toDateString(),
                'end' => $end->toDateString(),
            ],
            'ads' => [
                'new_in_period' => $totalAds,
                'currently_active' => $activeAds,
            ],
            'engagement' => [
                'views' => $metrics['ad_views'] ?? 0,
                'shares' => $metrics['ad_shares'] ?? 0,
                'saves' => $metrics['ad_saves'] ?? 0,
            ],
        ];
    }

    public function getTrends(string $metricType, int $days = 30): array
    {
        if (!in_array($metricType, self::METRIC_TYPES)) {
            return ['error' => 'Invalid metric type'];
        }

        $startDate = now()->subDays($days)->toDateString();

        $trends = DailyAnalytic::where('metric_type', $metricType)
            ->where('date', '>=', $startDate)
            ->orderBy('date')
            ->get();

        $fullRange = [];
        $current = now()->subDays($days);
        $end = now();

        while ($current <= $end) {
            $dateStr = $current->toDateString();
            $matching = $trends->firstWhere('date', $dateStr);
            $fullRange[] = [
                'date' => $dateStr,
                'value' => $matching ? $matching->value : 0,
            ];
            $current->addDay();
        }

        $values = array_column($fullRange, 'value');
        $total = array_sum($values);
        $avg = count($values) > 0 ? round($total / count($values), 2) : 0;
        $max = !empty($values) ? max($values) : 0;

        return [
            'metric' => $metricType,
            'period_days' => $days,
            'total' => $total,
            'average' => $avg,
            'peak' => $max,
            'data' => $fullRange,
        ];
    }

}
