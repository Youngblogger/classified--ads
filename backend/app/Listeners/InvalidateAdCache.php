<?php

namespace App\Listeners;

use App\Events\AdSaved;
use App\Services\CacheService;
use Illuminate\Events\Dispatcher;
use Illuminate\Support\Facades\Log;

class InvalidateAdCache
{
    public function handleAdSaved(AdSaved $event): void
    {
        CacheService::invalidateAdCache($event->ad->id, $event->ad->category?->slug);
        Log::debug('Cache invalidated: AdSaved', ['ad_id' => $event->ad->id]);
    }

    public function subscribe(Dispatcher $events): void
    {
        $events->listen(
            AdSaved::class,
            [self::class, 'handleAdSaved']
        );
    }
}
