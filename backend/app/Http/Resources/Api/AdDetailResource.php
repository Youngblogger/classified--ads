<?php

namespace App\Http\Resources\Api;

use App\Models\CategoryField;
use Illuminate\Http\Resources\Json\JsonResource;

class AdDetailResource extends JsonResource
{
    public function toArray($request): array
    {
        $specs = $this->buildSpecifications();
        $location = $this->relationLoaded('location') ? $this->location : null;
        [$state, $lga] = $this->resolveAdLocation($location);

        return [
            'id' => $this->id,
            'title' => $this->title,
            'slug' => $this->slug,
            'description' => $this->description,
            'short_description' => $this->short_description,
            'price' => (float) $this->price,
            'currency' => $this->currency ?? 'NGN',
            'condition' => $this->condition,
            'status' => $this->status,
            'state' => $state,
            'lga' => $lga,
            'phone' => $this->phone,
            'whatsapp' => $this->whatsapp,
            'negotiable' => (bool) $this->negotiable,
            'views' => $this->views,
            'clicks_count' => $this->clicks_count,
            'share_count' => $this->share_count,
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
            'is_featured' => (bool) $this->is_featured,
            'is_verified' => (bool) $this->is_verified,
            'attributes' => $this->attributes ?? [],
            'specifications' => $specs,
            'images' => $this->relationLoaded('images')
                ? $this->images->map(fn ($img) => [
                    'id' => $img->id,
                    'url' => $img->url,
                    'thumbnail_url' => $img->thumbnail,
                    'medium_url' => $img->medium_url,
                    'is_primary' => (bool) $img->is_primary,
                    'sort_order' => $img->sort_order,
                ])
                : collect(),
            'category' => $this->whenLoaded('category', fn () => [
                'id' => $this->category->id,
                'name' => $this->category->name,
                'slug' => $this->category->slug,
                'parent_id' => $this->category->parent_id,
            ]),
            'location' => $this->whenLoaded('location', fn () => [
                'id' => $this->location->id,
                'name' => $this->location->name,
                'slug' => $this->location->slug,
            ]),
            'user' => $this->whenLoaded('user', function () {
                $rating = $this->userRatingSummary();
                $reviewsCount = (int) ($rating['reviews_count'] ?? 0);
                $createdAt = $this->user->created_at;
                $accountAgeDays = $createdAt ? (int) floor($createdAt->diffInDays(now())) : null;
                $isNewSeller = $createdAt !== null && $accountAgeDays !== null && $accountAgeDays <= 30 && $reviewsCount === 0;

                return [
                    'id' => $this->user->id,
                    'name' => $this->user->name,
                    'review_display_name' => $this->user->review_display_name,
                    'avatar' => $this->user->full_avatar_url ?? $this->user->avatar_url,
                    'full_avatar_url' => $this->user->full_avatar_url,
                    'google_avatar' => $this->user->google_avatar,
                    'facebook_avatar' => $this->user->facebook_avatar,
                    'avatar_url' => $this->user->avatar_url,
                    'phone' => $this->user->phone,
                    'location' => $this->userLocationName(),
                    'state' => $this->user->state,
                    'city' => $this->user->city,
                    'is_verified' => (bool) $this->user->email_verified_at,
                    'is_verified_seller' => (bool) ($this->user->is_verified_seller ?? false),
                    'is_top_seller' => (bool) ($this->user->is_top_seller ?? false),
                    'seller_verified_at' => $this->user->seller_verified_at?->toIso8601String(),
                    'top_seller_since' => $this->user->top_seller_since?->toIso8601String(),
                    ...$rating,
                    'created_at' => $createdAt?->toIso8601String(),
                    'is_new_seller' => $isNewSeller,
                ];
            }),
            'is_saved' => $this->is_saved ?? false,
            'freshness_score' => max(0, 100 - (now()->diffInHours($this->created_at) / 24)),
        ];
    }

    private function userRatingSummary(): array
    {
        $user = $this->user;
        if (!$user) {
            return ['rating_avg' => null, 'reviews_count' => 0];
        }

        $row = \App\Models\Review::where('target_user_id', $user->id)
            ->selectRaw('AVG(rating) as avg_rating, COUNT(*) as total_reviews')
            ->first();

        $count = (int) ($row->total_reviews ?? 0);
        $avg = $row && $row->avg_rating !== null ? round((float) $row->avg_rating, 1) : null;

        return [
            'rating_avg' => $count > 0 ? $avg : null,
            'reviews_count' => $count,
        ];
    }

    private function userLocationName(): ?string
    {
        $user = $this->user;
        if (!$user) {
            return null;
        }

        if (!empty($user->state)) {
            return $user->state;
        }

        if (!empty($user->location_id)) {
            $location = \App\Models\Location::find($user->location_id);
            if ($location) {
                return $location->name;
            }
        }

        if (!empty($user->location)) {
            return ucwords(str_replace('-', ' ', (string) $user->location));
        }

        return null;
    }

    private function buildSpecifications(): array
    {
        $attrs = $this->attributes;
        if (! $attrs || ! is_array($attrs)) {
            return [];
        }

        $category = $this->relationLoaded('category') ? $this->category : null;
        if (! $category) {
            return $this->flattenAttributes($attrs);
        }

        $fields = $category->relationLoaded('categoryFields')
            ? $category->categoryFields
            : CategoryField::where('category_id', $category->id)
                ->orderBy('group_name')
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get();

        if ($fields->isEmpty()) {
            return $this->flattenAttributes($attrs);
        }

        $fieldMap = $fields->keyBy('name');
        $specs = [];

        foreach ($fields as $field) {
            $value = $attrs[$field->name] ?? null;
            if ($value === null || $value === '' || $value === []) {
                continue;
            }
            $specs[] = [
                'name' => $field->name,
                'label' => $field->label,
                'value' => $this->formatValue($field, $value),
                'raw_value' => $value,
                'type' => $field->type,
                'options' => $field->options ?? [],
                'group_name' => $field->group_name,
                'sort_order' => $field->sort_order,
            ];
        }

        return $specs;
    }

    private function formatValue($field, $value): string
    {
        if ($field->type === 'boolean') {
            return $value ? 'Yes' : 'No';
        }

        if ($field->type === 'select' && ! empty($field->options) && is_string($value)) {
            $options = is_array($field->options) ? $field->options : json_decode($field->options, true) ?? [];
            $optionLabels = array_combine(
                array_map('strtolower', $options),
                $options
            );

            return $optionLabels[strtolower($value)] ?? $value;
        }

        if (is_array($value)) {
            return implode(', ', $value);
        }

        return (string) $value;
    }

    private function flattenAttributes(array $attrs): array
    {
        $specs = [];
        foreach ($attrs as $key => $value) {
            if ($value === null || $value === '' || $value === []) {
                continue;
            }
            $specs[] = [
                'name' => $key,
                'label' => $this->labelFromKey($key),
                'value' => is_array($value) ? implode(', ', $value) : (string) $value,
                'raw_value' => $value,
                'type' => is_bool($value) ? 'boolean' : (is_numeric($value) ? 'number' : 'text'),
                'options' => [],
                'group_name' => null,
                'sort_order' => 0,
            ];
        }

        return $specs;
    }

    private function labelFromKey(string $key): string
    {
        return str_replace('_', ' ', $key);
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
                $lga = $lga ?: ($location->name ?? null);
                $parent = $location->relationLoaded('parent') ? $location->parent : null;
                if ($parent && !empty($parent->name)) {
                    $state = $parent->name;
                } elseif (!$state) {
                    $state = null;
                }
            } else {
                $state = $state ?: ($location->name ?? null);
            }
        }

        if ($state && $lga && mb_strtolower($state) === mb_strtolower($lga)) {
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
