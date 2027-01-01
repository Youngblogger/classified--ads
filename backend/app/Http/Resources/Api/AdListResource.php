<?php

namespace App\Http\Resources\Api;

use Illuminate\Http\Resources\Json\JsonResource;

class AdListResource extends JsonResource
{
    public function toArray($request): array
    {
        $images = $this->relationLoaded('images') ? $this->images : collect();
        $image = $images->first();
        $category = $this->relationLoaded('category') ? $this->category : null;
        $location = $this->relationLoaded('location') ? $this->location : null;
        $user = $this->relationLoaded('user') ? $this->user : null;
        [$state, $lga] = $this->resolveAdLocation($location);

        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'title' => $this->title,
            'slug' => $this->slug,
            'price' => (float) $this->price,
            'currency' => $this->currency ?? 'NGN',
            'condition' => $this->condition,
            'negotiable' => (bool) $this->negotiable,
            'short_description' => $this->short_description ?: mb_substr(strip_tags($this->description ?? ''), 0, 120),
            'state' => $state,
            'lga' => $lga,
            'views' => $this->views,
            'created_at' => $this->created_at?->toIso8601String(),
            'is_verified' => (bool) $this->is_verified,
            'image' => $image ? [
                'id' => $image->id,
                'url' => $image->url,
                'original_url' => $image->original_url,
                'thumbnail_url' => $image->thumbnail,
                'full_thumbnail_url' => $image->full_thumbnail_url,
                'medium_url' => $image->medium_url,
                'full_url' => $image->full_url,
                'width' => $image->width,
                'height' => $image->height,
                'is_primary' => (bool) $image->is_primary,
            ] : null,
            'images' => $images->take(5)->map(fn ($img) => [
                'id' => $img->id,
                'url' => $img->url,
                'original_url' => $img->original_url,
                'thumbnail_url' => $img->thumbnail,
                'full_thumbnail_url' => $img->full_thumbnail_url,
                'medium_url' => $img->medium_url,
                'full_url' => $img->full_url,
                // Original upload dimensions (aspect ratio preserved; NOT the
                // 4:3 cover-cropped thumbnail dimensions). Additive field for
                // frontend aspect-ratio reservation; existing consumers unaffected.
                'width' => $img->width,
                'height' => $img->height,
                'is_primary' => (bool) $img->is_primary,
            ]),
            'image_url' => $image?->full_url ?? $image?->url ?? $image?->original_url,
            'images_count' => $images->count(),
            'category' => $category ? [
                'id' => $category->id,
                'name' => $category->name,
                'slug' => $category->slug,
            ] : null,
            'location' => $location ? [
                'id' => $location->id,
                'name' => $location->name,
                'slug' => $location->slug,
            ] : null,
            'user' => $user ? (function () use ($user) {
                $rating = \App\Services\SellerRatingService::getSummary($user->id);
                $reviewsCount = (int) ($rating['total_reviews'] ?? 0);
                $avg = $reviewsCount > 0 ? (float) ($rating['average_rating'] ?? 0) : null;
                $createdAt = $user->created_at;
                $accountAgeDays = $createdAt ? (int) floor($createdAt->diffInDays(now())) : null;
                $isNewSeller = $createdAt !== null && $accountAgeDays !== null && $accountAgeDays <= 30 && $reviewsCount === 0;

                return [
                    'id' => $user->id,
                    'name' => $user->name,
                    'review_display_name' => $user->review_display_name,
                    'avatar' => $user->full_avatar_url ?? $user->avatar_url,
                    'is_verified' => (bool) $user->email_verified_at,
                    'is_verified_seller' => (bool) ($user->is_verified_seller ?? $user->email_verified_at ?? false),
                    'is_top_seller' => (bool) ($user->is_top_seller ?? false),
                    'rating_avg' => $avg,
                    'reviews_count' => $reviewsCount,
                    'created_at' => $createdAt?->toIso8601String(),
                    'is_new_seller' => $isNewSeller,
                ];
            })() : null,
            'status' => $this->status,
            'rejection_reason' => $this->rejection_reason,
            'removal_reason_primary' => $this->removal_reason_primary,
            'removal_reason_primary_label' => \App\Support\AdModerationReasons::labelFor($this->removal_reason_primary),
            'removal_reason_secondary' => $this->removal_reason_secondary,
            'removal_explanation' => $this->removal_explanation,
            'removed_at' => $this->removed_at?->toIso8601String(),
            'freshness_score' => max(0, 100 - (now()->diffInHours($this->created_at) / 24)),
        ];
    }

    /**
     * Resolve display state/LGA from the ad's actual location relation/columns.
     * Handles cases where location_id points to a state or an LGA node.
     */
    private function resolveAdLocation($location): array
    {
        $state = is_string($this->state) ? trim($this->state) : $this->state;
        $lga = is_string($this->lga) ? trim($this->lga) : $this->lga;
        $state = $state !== '' ? $state : null;
        $lga = $lga !== '' ? $lga : null;

        if ($location) {
            if (!empty($location->parent_id)) {
                // Location record is an LGA/city node.
                $lga = $lga ?: ($location->name ?? null);
                $parent = $location->relationLoaded('parent') ? $location->parent : null;
                if ($parent && !empty($parent->name)) {
                    $state = $parent->name;
                } elseif (!$state) {
                    $state = null;
                }
            } else {
                // Location record is a state node.
                $state = $state ?: ($location->name ?? null);
            }
        }

        // Guard against bad data where state column accidentally contains the LGA name.
        if ($state && $lga && mb_strtolower($state) === mb_strtolower($lga)) {
            // If location gives us a parent state, prefer it; otherwise keep state only.
            if ($location && !empty($location->parent_id)) {
                $parent = $location->relationLoaded('parent') ? $location->parent : null;
                if ($parent && !empty($parent->name) && mb_strtolower($parent->name) !== mb_strtolower($lga)) {
                    $state = $parent->name;
                } else {
                    $lga = null;
                }
            } else {
                $lga = null;
            }
        }

        return [$state, $lga];
    }
}
