<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdAppeal extends Model
{
    protected $fillable = [
        'ad_id',
        'user_id',
        'moderation_action_id',
        'status',
        'reason',
        'additional_explanation',
        'admin_response',
        'reviewed_by_admin_id',
        'reviewed_at',
    ];

    protected $casts = [
        'reviewed_at' => 'datetime',
    ];

    public function ad(): BelongsTo
    {
        return $this->belongsTo(Ad::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function moderationAction(): BelongsTo
    {
        return $this->belongsTo(AdModerationAction::class, 'moderation_action_id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by_admin_id');
    }
}
