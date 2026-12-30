<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class AdViewEvent extends Model
{
    protected $fillable = [
        'ad_id',
        'visitor_id',
        'first_seen_at',
    ];

    protected $casts = [
        'first_seen_at' => 'datetime',
    ];

    /**
     * Record a view if this visitor has not viewed the ad in the last 24 hours.
     * Returns true when a new view should be counted.
     */
    public static function record(int $adId, string $visitorId): bool
    {
        $now = now();
        $cutoff = $now->copy()->subHours(24);

        $event = self::firstOrNew([
            'ad_id' => $adId,
            'visitor_id' => $visitorId,
        ]);

        if ($event->exists) {
            if ($event->first_seen_at->gt($cutoff)) {
                return false;
            }

            $event->first_seen_at = $now;
            $event->updated_at = $now;
            $event->save();

            return true;
        }

        $event->first_seen_at = $now;
        $event->created_at = $now;
        $event->updated_at = $now;

        try {
            $event->save();

            return true;
        } catch (UniqueConstraintViolationException $e) {
            // Concurrent request inserted the same visitor/ad row first.
            $event = self::where('ad_id', $adId)
                ->where('visitor_id', $visitorId)
                ->lockForUpdate()
                ->first();

            if (!$event) {
                throw $e;
            }

            if ($event->first_seen_at->gt($cutoff)) {
                return false;
            }

            $event->first_seen_at = $now;
            $event->updated_at = $now;
            $event->save();

            return true;
        }
    }
}
