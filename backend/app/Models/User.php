<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    protected $appends = ['avatar_url', 'full_avatar_url', 'verification_progress', 'review_display_name'];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'first_name',
        'last_name',
        'review_display_name',
        'email',
        'password',
        'role',
        'status',
        'avatar',
        'avatar_public_id',
        'google_avatar',
        'facebook_avatar',
        'phone',
        'location',
        'location_id',
        'state',
        'city',
        'bio',
        'gender',
        'website',
        'twitter',
        'instagram',
        'verified',
        'email_verified_at',
        'is_verified_seller',
        'seller_verified_at',
        'is_top_seller',
        'top_seller_since',
        'banned_at',
        'suspended_at',
        'ban_reason',
        'profile_completed',
        'notification_settings',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'verified' => 'boolean',
            'is_verified_seller' => 'boolean',
            'seller_verified_at' => 'datetime',
            'is_top_seller' => 'boolean',
            'top_seller_since' => 'datetime',
            'notification_settings' => 'array',
        ];
    }

    public function sellerBadgeActions()
    {
        return $this->hasMany(\App\Models\SellerBadgeAction::class);
    }

    public function scopeEligibleForTopSeller($query)
    {
        $minReviews = (int) config('services.top_seller.min_reviews', 10);
        $minRating = (float) config('services.top_seller.min_average_rating', 4.5);
        $minActiveAds = (int) config('services.top_seller.min_active_ads', 1);

        return $query
            ->where('status', '!=', 'banned')
            ->where(function ($q) {
                $q->where('status', '!=', 'suspended')
                  ->whereNull('suspended_at')
                  ->whereNull('banned_at');
            })
            ->whereRaw('(select count(*) from reviews where reviews.target_user_id = users.id) >= ?', [$minReviews])
            ->whereRaw('(select avg(rating) from reviews where reviews.target_user_id = users.id) >= ?', [$minRating])
            ->where(function ($q) use ($minActiveAds) {
                $q->whereRaw('(select count(*) from ads where ads.user_id = users.id and ads.status = ?) >= ?', ['active', $minActiveAds])
                  ->orWhereRaw('(select count(*) from ads where ads.user_id = users.id) >= ?', [$minActiveAds]);
            });
    }

    public function topSellerMetrics(): array
    {
        $reviewsQuery = \App\Models\Review::where('target_user_id', $this->id);
        $reviewsCount = (int) $reviewsQuery->count();
        $averageRating = $reviewsCount > 0 ? round((float) $reviewsQuery->avg('rating'), 2) : 0.0;

        $activeAdsCount = (int) $this->ads()->where('status', 'active')->count();
        $totalAdsCount = (int) $this->ads()->count();
        $isSuspended = ($this->status === 'suspended') || !empty($this->suspended_at) || !empty($this->banned_at);

        // Only use reliably measurable metrics in this codebase.
        // Response rate and completed transaction counts are not reliably tracked.
        $thresholds = [
            'min_reviews' => (int) config('services.top_seller.min_reviews', 10),
            'min_average_rating' => (float) config('services.top_seller.min_average_rating', 4.5),
            'min_active_ads' => (int) config('services.top_seller.min_active_ads', 1),
        ];

        $meets = [
            'reviews' => $reviewsCount >= $thresholds['min_reviews'],
            'rating' => $averageRating >= $thresholds['min_average_rating'],
            'not_suspended' => !$isSuspended,
            'active_account' => $this->status !== 'banned',
            'has_marketplace_activity' => $activeAdsCount >= $thresholds['min_active_ads'] || $totalAdsCount >= $thresholds['min_active_ads'],
        ];

        $eligible = !in_array(false, $meets, true);

        return [
            'eligible' => $eligible,
            'thresholds' => $thresholds,
            'metrics' => [
                'reviews_count' => $reviewsCount,
                'average_rating' => $averageRating,
                'active_ads_count' => $activeAdsCount,
                'total_ads_count' => $totalAdsCount,
                'is_suspended' => $isSuspended,
                'account_status' => $this->status,
            ],
            'meets' => $meets,
            'limitations' => [
                'response_rate_not_tracked' => true,
                'completed_transactions_not_tracked' => true,
            ],
        ];
    }

    public function notificationSettings(): array
    {
        $defaults = [
            'email_notifications' => true,
            'push_notifications' => true,
            'ad_activity' => true,
            'new_message' => true,
            'new_view' => true,
            'new_favorite' => true,
            'marketing_emails' => false,
        ];

        $stored = $this->notification_settings ?? [];

        if (!array_key_exists('marketing_emails', $stored) && array_key_exists('marketing_email', $stored)) {
            $stored['marketing_emails'] = (bool) $stored['marketing_email'];
        }

        if (!array_key_exists('ad_activity', $stored)) {
            $legacy = [];
            foreach (['ad_approved', 'ad_rejected', 'ad_expiring'] as $legacyKey) {
                if (array_key_exists($legacyKey, $stored)) {
                    $legacy[] = (bool) $stored[$legacyKey];
                }
            }
            if ($legacy !== []) {
                $stored['ad_activity'] = !in_array(false, $legacy, true);
            }
        }

        $settings = array_merge($defaults, $stored);

        return [
            'email_notifications' => (bool) $settings['email_notifications'],
            'push_notifications' => (bool) $settings['push_notifications'],
            'ad_activity' => (bool) $settings['ad_activity'],
            'new_message' => (bool) $settings['new_message'],
            'new_view' => (bool) $settings['new_view'],
            'new_favorite' => (bool) $settings['new_favorite'],
            'marketing_emails' => (bool) $settings['marketing_emails'],
        ];
    }

    public function notifications()
    {
        return $this->hasMany(\App\Models\Notification::class);
    }

    public function favorites()
    {
        return $this->hasMany(\App\Models\Favorite::class);
    }

    public function ads()
    {
        return $this->hasMany(\App\Models\Ad::class);
    }

    public function givenReviews()
    {
        return $this->hasMany(\App\Models\Review::class, 'user_id');
    }

    public function receivedReviews()
    {
        return $this->hasMany(\App\Models\Review::class, 'target_user_id');
    }

    public function conversations()
    {
        return $this->hasMany(\App\Models\Conversation::class, 'sender_id')
            ->orWhere('receiver_id', $this->id);
    }

    public function followers()
    {
        return $this->hasMany(\App\Models\Follow::class, 'following_id');
    }

    public function following()
    {
        return $this->hasMany(\App\Models\Follow::class, 'follower_id');
    }

    public function savedSearches()
    {
        return $this->hasMany(\App\Models\SavedSearch::class);
    }

    public function verifications()
    {
        return $this->hasMany(\App\Models\UserVerification::class);
    }

    public function verifiedVerifications()
    {
        return $this->verifications()->where('status', 'approved');
    }

    public function followersCount(): int
    {
        return \App\Models\Follow::where('following_id', $this->id)->count();
    }

    public function followingCount(): int
    {
        return \App\Models\Follow::where('follower_id', $this->id)->count();
    }

    public function isFollowedBy(int $userId): bool
    {
        return \App\Models\Follow::where('follower_id', $userId)
            ->where('following_id', $this->id)
            ->exists();
    }

    public function emailVerification()
    {
        return $this->hasOne(\App\Models\EmailVerification::class);
    }

    /**
     * Legacy accounts were marked verified with `verified = true` only, while newer
     * accounts (OTP and Google) also set `email_verified_at`. Treat either as verified
     * so existing accounts are never forced to verify again.
     */
    public function isVerifiedAccount(): bool
    {
        return $this->role === 'admin'
            || (bool) $this->verified
            || !empty($this->email_verified_at)
            || (bool) ($this->emailVerification && $this->emailVerification->is_verified);
    }

    public function isEmailVerified(): bool
    {
        return $this->isVerifiedAccount();
    }

    public function hasVerifiedEmail(): bool
    {
        return $this->isVerifiedAccount();
    }

    public function getAvatarUrlAttribute()
    {
        return $this->avatar ?: $this->google_avatar ?: $this->facebook_avatar;
    }
    
    public function getFullAvatarUrlAttribute(): ?string
    {
        $avatar = $this->avatar ?: $this->google_avatar ?: $this->facebook_avatar;
        
        if (!$avatar) return null;
        
        if (str_starts_with($avatar, 'http://') || str_starts_with($avatar, 'https://')) {
            return $avatar;
        }
        
        $baseUrl = rtrim(config('app.url'), '/');
        if (!str_starts_with($avatar, '/')) {
            $avatar = '/' . $avatar;
        }
        
        return $baseUrl . $avatar;
    }

    // Recently Viewed Categories
    public function recentlyViewedCategories()
    {
        return $this->belongsToMany(Category::class, 'category_views', 'user_id', 'category_id')
            ->withPivot('viewed_at')
            ->orderByPivot('viewed_at', 'desc');
    }

    public function viewedCategories()
    {
        return $this->hasMany(CategoryView::class);
    }

    public function getVerificationProgressAttribute(): array
    {
        try {
            $phoneVerified = UserVerification::isUserVerified($this->id, 'phone');
            $emailVerified = UserVerification::isUserVerified($this->id, 'email');
            $identityVerified = UserVerification::isUserVerified($this->id, 'identity');

            $completed = 0;
            if ($phoneVerified) $completed++;
            if ($emailVerified) $completed++;
            if ($identityVerified) $completed++;

            return [
                'phone_verified' => $phoneVerified,
                'email_verified' => $emailVerified,
                'identity_verified' => $identityVerified,
                'completed' => $completed,
                'total' => 3,
                'is_full_verified_seller' => $completed === 3,
            ];
        } catch (\Exception $e) {
            return [
                'phone_verified' => false,
                'email_verified' => false,
                'identity_verified' => false,
                'completed' => 0,
                'total' => 3,
                'is_full_verified_seller' => false,
            ];
        }
    }

    public function getReviewDisplayNameAttribute(): string
    {
        $explicit = $this->attributes['review_display_name'] ?? null;
        if (is_string($explicit) && trim($explicit) !== '') {
            $normalized = \App\Services\ReviewerNameUtility::normalize($explicit);
            if ($normalized !== 'Anonymous User') {
                return $normalized;
            }
        }

        $first = trim((string) ($this->attributes['first_name'] ?? ''));
        $last = trim((string) ($this->attributes['last_name'] ?? ''));
        $combined = trim($first . ' ' . $last);
        if ($combined !== '') {
            $formatted = \App\Services\ReviewerNameUtility::formatDisplayName($combined);
            if ($formatted !== '') {
                return $formatted;
            }
            return \App\Services\ReviewerNameUtility::normalize($combined);
        }

        $name = $this->attributes['name'] ?? null;
        $formatted = \App\Services\ReviewerNameUtility::formatDisplayName($name);
        return $formatted !== ''
            ? $formatted
            : \App\Services\ReviewerNameUtility::normalize($name);
    }

    public function getFirstNameAttribute(): ?string
    {
        return $this->attributes['first_name'] ?? null;
    }

    public function getLastNameAttribute(): ?string
    {
        return $this->attributes['last_name'] ?? null;
    }

    public function getDisplayNameAttribute(): string
    {
        return $this->review_display_name;
    }

}
