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
            'state' => $this->state,
            'lga' => $this->lga,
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
            'user' => $user ? [
                'id' => $user->id,
                'name' => $user->name,
                'review_display_name' => $user->review_display_name,
                'avatar' => $user->full_avatar_url ?? $user->avatar_url,
                'is_verified' => (bool) $user->email_verified_at,
            ] : null,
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
}
