<?php

namespace App\Providers;

use Illuminate\Foundation\Support\Providers\EventServiceProvider as ServiceProvider;
use App\Events\AdSaved;
use App\Events\AdShared;
use App\Listeners\TrackAdSave;
use App\Listeners\TrackAdShare;
use App\Listeners\InvalidateAdCache;

class EventServiceProvider extends ServiceProvider
{
    protected $listen = [
        AdSaved::class => [
            TrackAdSave::class,
            [InvalidateAdCache::class, 'handleAdSaved'],
        ],
        AdShared::class => [
            TrackAdShare::class,
        ],
    ];

    public function boot(): void
    {
        //
    }
}
