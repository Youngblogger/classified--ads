<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Ad extends Model
{
    protected $fillable = [
        'user_id', 'category_id', 'subcategory_id', 'location_id', 'title', 'slug', 'description',
        'short_description', 'attributes', 'currency', 'condition', 'status', 'is_featured', 'is_verified',
        'views', 'clicks_count', 'whatsapp_clicks', 'share_count', 'phone', 'whatsapp', 'expires_at', 'lga', 'state',
        'tags', 'ai_summary', 'image_validation', 'verification_status', 'processing_status',
        'ai_category_id', 'ai_confidence', 'is_auto_categorized', 'rejection_reason', 'processed_at', 'price',
        'edited_by_admin', 'is_seeded', 'quality_score', 'is_flagged', 'quality_flags', 'last_quality_check', 'idempotency_key',
        'removal_reason_primary', 'removal_reason_secondary', 'removal_explanation', 'removed_by_admin_id', 'removed_at', 'previous_status_before_removal',
    ];

    protected $casts = [
        'is_featured' => 'boolean',
        'is_verified' => 'boolean',
        'price' => 'decimal:2',
        'tags' => 'array',
        'image_validation' => 'array',
        'attributes' => 'array',
        'quality_flags' => 'array',
        'is_flagged' => 'boolean',
        'removed_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function subcategory(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'subcategory_id');
    }

    public function aiCategory(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'ai_category_id');
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }

    public function images(): HasMany
    {
        return $this->hasMany(AdImage::class)->orderBy('sort_order')->orderBy('is_primary', 'desc');
    }

    public function favorites(): HasMany
    {
        return $this->hasMany(Favorite::class);
    }

    public function savedByUsers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'saved_ads')->withTimestamps();
    }

    public function savedByCurrentUsers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'saved_ads')->withTimestamps();
    }

    public function moderationActions(): HasMany
    {
        return $this->hasMany(AdModerationAction::class)->orderBy('created_at', 'desc');
    }

    public function appeals(): HasMany
    {
        return $this->hasMany(AdAppeal::class)->orderBy('created_at', 'desc');
    }

    public function removedByAdmin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'removed_by_admin_id');
    }

    public function latestModerationAction()
    {
        return $this->hasOne(AdModerationAction::class)->latestOfMany();
    }

    public function getStateAttribute($value)
    {
        if ($value) {
            return $value;
        }

        return $this->location ? $this->location->name : null;
    }

    public function scopeActive($query)
    {
        return $query->where('status', 'active');
    }

    public function scopePaused($query)
    {
        return $query->where('status', 'paused');
    }

    public function scopeSold($query)
    {
        return $query->where('status', 'sold');
    }

    public function scopeAvailable($query)
    {
        return $query->whereIn('status', ['active', 'paused']);
    }

    public function scopeFeatured($query)
    {
        return $query->where('is_featured', true);
    }

    public function scopeForListing($query)
    {
        return $query->with(['images', 'category', 'location', 'user'])
            ->active()
            ->orderBy('created_at', 'desc');
    }

    public function scopeByCategory($query, string $slug)
    {
        return $query->where(function ($q) use ($slug) {
            $q->whereHas('category', fn($category) => $category->where('slug', $slug))
              ->orWhereHas('subcategory', fn($subcategory) => $subcategory->where('slug', $slug))
              ->orWhereHas('category', function ($category) use ($slug) {
                  $category->whereHas('parent', fn($parent) => $parent->where('slug', $slug));
              });
        });
    }

    public function scopeBySubcategory($query, string $slug)
    {
        return $query->whereHas('subcategory', fn($q) => $q->where('slug', $slug));
    }

    public function scopeByLocation($query, string $slug)
    {
        return $query->whereHas('location', function ($location) use ($slug) {
            $location->where('slug', $slug)
                ->orWhere('slug', 'like', $slug . '-%');
        });
    }

    public function scopeSearch($query, string $term)
    {
        return $query->where(function($q) use ($term) {
            $q->where('title', 'like', "%{$term}%")
              ->orWhere('description', 'like', "%{$term}%");
        });
    }

    public function scopeDateRange($query, string $start, ?string $end = null)
    {
        $query->where('created_at', '>=', $start);
        if ($end) {
            $query->where('created_at', '<=', $end);
        }
        return $query;
    }
}
