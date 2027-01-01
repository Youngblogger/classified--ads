<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\Api\AdListResource;
use App\Http\Resources\Api\AdDetailResource;
use App\Models\Ad;
use App\Models\AdImage;
use App\Services\AdminEmailNotificationService;
use App\Services\RecentlyViewedService;
use App\Services\CacheService;
use App\Services\SavedAdService;
use App\Services\ImageStorageService;
use App\Services\AdImageCacheService;
use App\Events\AdSaved;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AdController extends Controller
{
    public function index(Request $request)
    {
        try {
            $limit = min((int) $request->input('limit', 20), 50);
            $page = max((int) $request->input('page', 1), 1);

            $query = Ad::forListing();

            if ($request->category) {
                $query->byCategory($request->category);
            }
            if ($request->subcategory) {
                $query->bySubcategory($request->subcategory);
            }
            if ($request->category_id) {
                $query->where('category_id', $request->category_id);
            }
            if ($request->subcategory_id) {
                $query->where('subcategory_id', $request->subcategory_id);
            }
            if ($request->location) {
                $query->byLocation($request->location);
            }
            if ($request->min_price) {
                $query->where('price', '>=', $request->min_price);
            }
            if ($request->max_price) {
                $query->where('price', '<=', $request->max_price);
            }
            if ($request->condition) {
                $query->where('condition', $request->condition);
            }
            if ($request->lga) {
                $query->where('lga', $request->lga);
            }
            if ($request->search) {
                $query->search($request->search);
            }

            $query->reorder();
            if ($request->sort_by && $request->sort_order) {
                $allowedSortColumns = ['created_at', 'price', 'views'];
                $allowedSortOrders = ['asc', 'desc'];
                $sortBy = in_array($request->sort_by, $allowedSortColumns) ? $request->sort_by : 'created_at';
                $sortOrder = in_array($request->sort_order, $allowedSortOrders) ? $request->sort_order : 'desc';
                $query->orderBy($sortBy, $sortOrder);
            } else {
                $query->orderBy('created_at', 'desc');
            }

            $totalCount = (clone $query)->count();
            $lastPage = (int) ceil($totalCount / $limit);

            $allAds = $query->paginate($limit, ['*'], 'page', $page);

            return AdListResource::collection($allAds)
                ->response()
                ->setStatusCode(200)
                ->header('Cache-Control', 'private, max-age=0, must-revalidate');
        } catch (\Exception $e) {
            Log::error('Failed to fetch ads: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to load ads'], 500);
        }
    }

    public function recent(Request $request)
    {
        try {
            $limit = min((int) $request->input('limit', 20), 50);

            $ads = Ad::forListing()
                ->limit($limit)
                ->get();

            return AdListResource::collection($ads)
                ->response()
                ->header('Cache-Control', 'public, max-age=60, s-maxage=60');
        } catch (\Exception $e) {
            Log::error('Failed to fetch recent ads', ['error' => $e->getMessage()]);
            return response()->json(['error' => 'Failed to load recent ads'], 500);
        }
    }

    public function featured(Request $request)
    {
        try {
            $limit = min((int) $request->input('limit', 20), 50);

            $ads = Ad::forListing()
                ->featured()
                ->limit($limit)
                ->get();

            return AdListResource::collection($ads)
                ->response()
                ->header('Cache-Control', 'public, max-age=120, s-maxage=120');
        } catch (\Exception $e) {
            Log::error('Failed to fetch featured ads', ['error' => $e->getMessage()]);
            return response()->json(['error' => 'Failed to load featured ads'], 500);
        }
    }

    public function show(Request $request, $slug)
    {
        try {
            $cacheKey = 'ad_detail_slug_' . $slug;
            $cached = CacheService::get($cacheKey);
            if ($cached) {
                return response()->json(['data' => $cached])
                    ->header('Cache-Control', 'private, max-age=300');
            }

            $ad = Ad::with([
                'images' => fn($q) => $q->orderBy('sort_order')->orderBy('is_primary', 'desc'),
                'category.categoryFields',
                'location',
                'user',
            ])
                ->where('slug', $slug)
                ->active()
                ->first();

            if (!$ad) {
                return response()->json(['error' => 'Ad not found'], 404);
            }

$userId = $request->user()?->id;
              if ($userId) {
                  app(RecentlyViewedService::class)->trackView($userId, $ad->id);
              }

              $response = new AdDetailResource($ad);

            $responseData = $response->toArray($request);
            CacheService::put($cacheKey, $responseData, 60);

            return response()->json(['data' => $responseData])
                ->header('Cache-Control', 'private, max-age=60');
        } catch (\Exception $e) {
            Log::error('Failed to fetch ad: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to load ad'], 500);
        }
    }

    public function showById(Request $request, $id)
    {
        try {
            $ad = Ad::with(['images', 'category', 'location.parent', 'user'])
                ->find($id);

            if (!$ad) {
                return response()->json(['error' => 'Ad not found'], 404);
            }

            $user = $request->user();
            $isOwner = $user && (int) $user->id === (int) $ad->user_id;
            $isAdmin = $user && in_array($user->role ?? 'user', ['admin', 'moderator'], true);

            // Non-public statuses are only visible privately to owner/admin.
            if (!$isOwner && !$isAdmin && $ad->status !== 'active') {
                return response()->json(['error' => 'Ad not found'], 404);
            }

            return response()->json([
                'data' => new AdDetailResource($ad),
            ]);
        } catch (\Exception $e) {
            Log::error('Failed to fetch ad by ID: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to load ad'], 500);
        }
    }

    public function store(Request $request)
    {
        $startTime = microtime(true);

        try {
            $validated = $request->validate([
                'title' => 'required|string|max:255',
                'description' => 'required|string|max:5000',
                'price' => 'required|numeric|min:0',
                'currency' => 'nullable|string|in:NGN,USD,EUR,GBP',
                'category_id' => 'required|exists:categories,id',
                'location_id' => 'nullable',
                'state' => 'nullable|string|max:100',
                'lga' => 'nullable|string|max:100',
                'condition' => 'required|in:new,like_new,good,fair',
                'negotiable' => 'sometimes|in:0,1,true,false',
                'phone' => 'nullable|string|max:20',
                'whatsapp' => 'nullable|string|max:20',
                'attributes' => 'nullable|string',
                '_idempotency_key' => 'nullable|string|max:100',
            ]);

            // Server-side idempotency check (safe if column doesn't exist)
            if (!empty($validated['_idempotency_key'])) {
                try {
                    $existingAd = Ad::where('idempotency_key', $validated['_idempotency_key'])->first();
                    if ($existingAd) {
                        Log::info('Duplicate ad submission prevented by idempotency key', [
                            'idempotency_key' => $validated['_idempotency_key'],
                            'existing_ad_id' => $existingAd->id,
                            'user_id' => $request->user()?->id,
                        ]);
                        $existingAd->load(['images', 'category', 'location', 'user']);
                        return response()->json([
                            'message' => 'Ad already submitted',
                            'data' => new AdDetailResource($existingAd),
                        ], 200);
                    }
                } catch (\Exception $e) {
                    Log::warning('Idempotency key check failed (column may not exist yet)', [
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            $user = $request->user();

            $locationId = $this->resolveLocationId($validated['location_id'] ?? null)
                ?: ($user->location_id ?: $this->resolveLocationId($user->location ?? null));
            $stateName = $validated['state'] ?? null;
            if (!$stateName && $locationId) {
                $stateName = \App\Models\Location::find($locationId)?->name;
            }
            if (!$stateName && !empty($user->state)) {
                $stateName = $user->state;
            }

            $adPhone = trim((string) ($validated['phone'] ?? ''));
            if ($adPhone === '') {
                $adPhone = trim((string) ($user->phone ?? ''));
            }
            if ($adPhone === '') {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'phone' => ['A phone number is required.'],
                ]);
            }
            $adWhatsapp = trim((string) ($validated['whatsapp'] ?? ''));
            if ($adWhatsapp === '') {
                $adWhatsapp = $adPhone;
            }

            $attributes = $this->resolveAttributes($validated['attributes'] ?? null);

            $t0 = microtime(true);

            $ad = DB::transaction(function () use ($validated, $user, $locationId, $stateName, $adPhone, $adWhatsapp, $attributes, $request) {
                $ad = Ad::create([
                    'user_id' => $user->id,
                    'title' => $validated['title'],
                    'description' => $validated['description'],
                    'short_description' => substr($validated['description'], 0, 150),
                    'price' => $validated['price'],
                    'currency' => $validated['currency'] ?? 'NGN',
                    'category_id' => $validated['category_id'],
                    'location_id' => $locationId,
                    'state' => $stateName,
                    'lga' => $validated['lga'] ?? null,
                    'condition' => $validated['condition'],
                    'negotiable' => filter_var($validated['negotiable'] ?? false, FILTER_VALIDATE_BOOLEAN),
                    'phone' => $adPhone,
                    'whatsapp' => $adWhatsapp,
                    'slug' => Str::slug($validated['title']) . '-' . time(),
                    'status' => 'active',
                    'is_published' => true,
                    'idempotency_key' => $validated['_idempotency_key'] ?? null,
                ]);

                if ($attributes !== null) {
                    DB::table('ads')->where('id', $ad->id)->update(['attributes' => $attributes]);
                }

                if ($request->has('image_urls')) {
                    $rawImageUrls = $request->input('image_urls');
                    if (is_string($rawImageUrls)) {
                        // Global SanitizeInput middleware HTML-encodes string inputs
                        // (e.g. `"` -> `&quot;`), which breaks JSON payloads. Decode
                        // entities before parsing, mirroring resolveAttributes().
                        $imageUrls = json_decode($rawImageUrls, true);
                        if (!is_array($imageUrls)) {
                            $imageUrls = json_decode(
                                html_entity_decode($rawImageUrls, ENT_QUOTES | ENT_HTML5, 'UTF-8'),
                                true
                            );
                        }
                    } else {
                        $imageUrls = $rawImageUrls;
                    }
                    if (!is_array($imageUrls)) {
                        Log::warning('Ad store: invalid image_urls payload ignored', [
                            'ad_id' => $ad->id,
                        ]);
                        $imageUrls = [];
                    }
                     if (is_array($imageUrls)) {
                         foreach ($imageUrls as $index => $imageData) {
                             $mainUrl = is_string($imageData) ? $imageData : ($imageData['url'] ?? '');
                             if ($mainUrl === '') {
                                 throw new \RuntimeException('Image URL missing for ad image at index ' . $index);
                             }
                             $thumbnailUrl = is_string($imageData) ? $mainUrl : ($imageData['thumbnail_url'] ?? $mainUrl);
                             $mediumUrl = is_string($imageData) ? $mainUrl : ($imageData['medium_url'] ?? $mainUrl);
                             $originalUrl = is_string($imageData) ? $mainUrl : ($imageData['original_url'] ?? $mainUrl);
                             $publicId = is_string($imageData) ? null : ($imageData['public_id'] ?? ($imageData['storage_path'] ?? null));
                             $imageHash = is_string($imageData) ? null : ($imageData['image_hash'] ?? null);

                             try {
                                 AdImage::create([
                                     'ad_id' => $ad->id,
                                     'url' => $mainUrl,
                                     'original_url' => $originalUrl,
                                     'thumbnail_url' => $thumbnailUrl,
                                     'medium_url' => $mediumUrl,
                                     'public_id' => $publicId,
                                     'image_hash' => $imageHash,
                                     'is_primary' => $index === 0,
                                     'sort_order' => $index,
                                 ]);
                             } catch (\Exception $e) {
                                 Log::error('Ad store: AdImage persistence failed', [
                                     'ad_id' => $ad->id,
                                     'index' => $index,
                                     'error' => $e->getMessage(),
                                 ]);
                                 throw $e;
                             }
                         }
                     }
                }

                if ($request->hasFile('images')) {
                    $storage = app(ImageStorageService::class);
                    foreach ($request->file('images') as $index => $image) {
                        try {
                            $result = $storage->upload($image, [
                                'folder' => 'ads',
                                'ad_id' => $ad->id,
                                'user_id' => $user->id,
                                'tags' => ['ad', 'ad_' . $ad->id],
                                'check_rate_limit' => false,
                            ]);

                            AdImage::create([
                                'ad_id' => $ad->id,
                                'url' => $result['url'],
                                'original_url' => $result['original_url'],
                                'medium_url' => $result['medium_url'],
                                'thumbnail_url' => $result['thumbnail_url'],
                                'public_id' => $result['public_id'],
                                'width' => $result['width'],
                                'height' => $result['height'],
                                'file_size' => $result['file_size'],
                                'is_primary' => $index === 0,
                                'sort_order' => $index,
                            ]);
                         } catch (\Exception $e) {
                             Log::error('Ad store: image upload failed', [
                                 'ad_id' => $ad->id,
                                 'index' => $index,
                                 'error' => $e->getMessage(),
                             ]);
                             throw $e;
                         }
                    }
                }

                return $ad;
            });

            $t1 = microtime(true);
            Log::info('Ad created in DB', [
                'ad_id' => $ad->id,
                'db_time_ms' => round(($t1 - $t0) * 1000, 2),
            ]);

            $ad->load(['images', 'category', 'location', 'user']);

            $t2 = microtime(true);
            event(new AdSaved($ad));

            try {
                \App\Services\NotificationService::adPublished($ad);
            } catch (\Throwable $e) {
                Log::warning('Failed to notify seller about published ad: ' . $e->getMessage());
            }

            try {
                \App\Jobs\NotifyFollowersOfNewAdJob::dispatch($ad->id, $user->id);
                \App\Jobs\CheckSavedSearchesJob::dispatch($ad->id);
            } catch (\Exception $e) {
                Log::warning('Failed to dispatch notifications: ' . $e->getMessage());
            }

            $t3 = microtime(true);
            $totalTime = round(($t3 - $startTime) * 1000, 2);
            Log::info('Ad creation completed', [
                'ad_id' => $ad->id,
                'total_time_ms' => $totalTime,
                'event_time_ms' => round(($t3 - $t2) * 1000, 2),
                'num_images' => $ad->images->count(),
            ]);

            if ($totalTime > 3000) {
                Log::warning('Ad creation exceeded 3s threshold', [
                    'ad_id' => $ad->id,
                    'total_time_ms' => $totalTime,
                ]);
            }

            return response()->json([
                'message' => 'Ad created successfully and is now live!',
                'data' => new AdDetailResource($ad),
                'auto_approved' => true,
            ], 201);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json(['error' => 'Validation failed', 'errors' => $e->errors()], 422);
        } catch (\Exception $e) {
            Log::error('Failed to create ad: ' . $e->getMessage(), [
                'trace' => $e->getTraceAsString(),
                'request_time_ms' => round((microtime(true) - $startTime) * 1000, 2),
            ]);
            return response()->json(['error' => 'Failed to create ad. Please try again.'], 500);
        }
    }

    public function similarAds(Request $request)
    {
        try {
            $adId = (int) $request->input('ad_id');
            $limit = min((int) $request->input('limit', 8), 20);

            if (!$adId) {
                return response()->json(['error' => 'Ad ID is required'], 400);
            }

            $currentAd = Ad::select('id', 'category_id', 'subcategory_id', 'location_id')->find($adId);
            if (!$currentAd) {
                return response()->json(['error' => 'Ad not found'], 404);
            }

            $baseQuery = Ad::with(['images', 'category', 'location.parent'])
                ->active()
                ->where('id', '!=', $adId);

            $merged = collect();
            $relatedIds = [];

            if ($currentAd->subcategory_id) {
                $subcategoryMatch = (clone $baseQuery)
                    ->where('subcategory_id', $currentAd->subcategory_id)
                    ->orderBy('created_at', 'desc')
                    ->limit($limit)
                    ->get();
                $merged = $subcategoryMatch;
                $relatedIds = $merged->pluck('id')->toArray();

                if ($merged->count() < $limit) {
                    $remaining = $limit - $merged->count();
                    $categoryMatch = (clone $baseQuery)
                        ->whereNotIn('id', $relatedIds)
                        ->where('category_id', $currentAd->category_id)
                        ->orderBy('created_at', 'desc')
                        ->limit($remaining)
                        ->get();
                    $merged = $merged->merge($categoryMatch);
                    $relatedIds = $merged->pluck('id')->toArray();
                }
            } elseif ($currentAd->category_id) {
                $categoryMatch = (clone $baseQuery)
                    ->where('category_id', $currentAd->category_id)
                    ->orderBy('created_at', 'desc')
                    ->limit($limit)
                    ->get();
                $merged = $categoryMatch;
                $relatedIds = $merged->pluck('id')->toArray();
            }

            if ($merged->count() < $limit) {
                $remaining = $limit - $merged->count();
                $locationMatch = (clone $baseQuery)
                    ->whereNotIn('id', $relatedIds)
                    ->where('location_id', $currentAd->location_id)
                    ->orderBy('created_at', 'desc')
                    ->limit($remaining)
                    ->get();
                $merged = $merged->merge($locationMatch);
                $relatedIds = $merged->pluck('id')->toArray();
            }

            if ($merged->count() < $limit) {
                $remaining = $limit - $merged->count();
                $fallback = (clone $baseQuery)
                    ->whereNotIn('id', $relatedIds)
                    ->orderBy('created_at', 'desc')
                    ->limit($remaining)
                    ->get();
                $merged = $merged->merge($fallback);
            }

            return response()->json([
                'data' => AdListResource::collection($merged->values()),
            ])->header('Cache-Control', 'public, max-age=300, s-maxage=300');
        } catch (\Exception $e) {
            Log::error('Failed to fetch similar ads: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to load similar ads'], 500);
        }
    }

    public function myAds(Request $request)
    {
        try {
            $user = $request->user();
            if (!$user) {
                return response()->json(['error' => 'Unauthenticated'], 401);
            }
            $limit = min((int) $request->input('limit', 20), 50);
            $page = max((int) $request->input('page', 1), 1);

            $query = Ad::with(['images', 'category', 'location.parent', 'user'])
                ->where('user_id', $user->id)
                ->orderBy('created_at', 'desc');

            if ($request->input('status')) {
                $query->where('status', $request->input('status'));
            }

            $ads = $query->paginate($limit, ['*'], 'page', $page);

            return AdListResource::collection($ads);
        } catch (\Exception $e) {
            Log::error('Failed to fetch my ads: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to load ads'], 500);
        }
    }

    public function update(Request $request, $id)
    {
        try {
            $ad = Ad::where('id', $id)->where('user_id', $request->user()->id)->first();
            if (!$ad) {
                return response()->json(['error' => 'Ad not found or unauthorized'], 404);
            }

            $validated = $request->validate([
                'title' => 'sometimes|string|max:255',
                'description' => 'sometimes|string|max:5000',
                'price' => 'sometimes|numeric|min:0',
                'category_id' => 'sometimes|exists:categories,id',
                'condition' => 'sometimes|in:new,like_new,good,fair',
                'phone' => 'sometimes|string|max:20',
                'whatsapp' => 'nullable|string|max:20',
            ]);

            $ad->update($validated);
            event(new AdSaved($ad));

            return response()->json([
                'message' => 'Ad updated successfully',
                'data' => new AdDetailResource($ad->fresh()),
            ]);
        } catch (\Exception $e) {
            Log::error('Failed to update ad: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to update ad'], 500);
        }
    }

    public function updateById(Request $request, $id)
    {
        try {
            $ad = Ad::where('id', $id)->where('user_id', $request->user()->id)->first();
            if (!$ad) {
                return response()->json(['error' => 'Ad not found or unauthorized'], 404);
            }

            $validated = $request->validate([
                'title' => 'sometimes|string|max:255',
                'description' => 'sometimes|string|max:5000',
                'price' => 'sometimes|numeric|min:0',
                'negotiable' => 'sometimes|in:0,1,true,false,yes,no',
                'currency' => 'sometimes|string|in:NGN,USD,EUR,GBP',
                'category_id' => 'sometimes|exists:categories,id',
                'location_id' => 'sometimes|string|max:100',
                'condition' => 'sometimes|in:new,like_new,good,fair',
                'phone' => 'sometimes|string|max:20',
                'whatsapp' => 'nullable|string|max:20',
                // Status changes use the dedicated seller/admin lifecycle
                // endpoints so approval rules and notifications cannot be
                // bypassed through a regular ad edit.
                'is_featured' => 'sometimes|boolean',
                'removed_images' => 'sometimes|string',
                'images.*' => 'image|mimes:jpg,jpeg,png,webp,gif|max:5120',
            ]);

            $fillableData = array_intersect_key($validated, array_flip([
                'title', 'description', 'price', 'negotiable', 'currency',
                'category_id', 'condition', 'phone', 'whatsapp',
                'is_featured', 'state', 'lga',
            ]));

            if (isset($validated['negotiable'])) {
                $fillableData['negotiable'] = filter_var($validated['negotiable'], FILTER_VALIDATE_BOOLEAN);
            }
            if (isset($validated['location_id'])) {
                $fillableData['location_id'] = $this->resolveLocationId($validated['location_id']);
            }

            $ad->update($fillableData);

            if (isset($validated['removed_images'])) {
                $rawRemoved = $validated['removed_images'];
                $removedIds = is_string($rawRemoved) ? json_decode($rawRemoved, true) : $rawRemoved;
                if (!is_array($removedIds) && is_string($rawRemoved)) {
                    $removedIds = json_decode(
                        html_entity_decode($rawRemoved, ENT_QUOTES | ENT_HTML5, 'UTF-8'),
                        true
                    );
                }
                if (is_array($removedIds)) {
                    AdImage::where('ad_id', $ad->id)
                        ->whereIn('id', $removedIds)
                        ->each(function ($image) {
                            $this->deleteImageResources($image);
                            $image->delete();
                        });
                }
            }

            if ($request->hasFile('images')) {
                $this->handleImageUploads($request, $ad);
            }

            event(new AdSaved($ad));

            $ad->refresh()->load(['images', 'category', 'location', 'user']);

            return response()->json([
                'message' => 'Ad updated successfully',
                'data' => new AdDetailResource($ad),
            ]);
        } catch (\Illuminate\Validation\ValidationException $e) {
            return response()->json(['error' => 'Validation failed', 'errors' => $e->errors()], 422);
        } catch (\Exception $e) {
            Log::error('Failed to update ad: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to update ad'], 500);
        }
    }

    public function destroy(Request $request, $slug)
    {
        try {
            $ad = is_numeric($slug)
                ? Ad::where('id', $slug)->where('user_id', $request->user()->id)->first()
                : Ad::where('slug', $slug)->where('user_id', $request->user()->id)->first();

            if (!$ad) {
                return response()->json(['error' => 'Ad not found or unauthorized'], 404);
            }

            CacheService::invalidateAdCache($ad->id, $ad->category?->slug);

            $storage = app(ImageStorageService::class);
            foreach ($ad->images as $image) {
                if ($image->public_id) {
                    $storage->delete($image->public_id);
                }
            }

            $ad->delete();

            return response()->json(['message' => 'Ad deleted successfully']);
        } catch (\Exception $e) {
            Log::error('Failed to delete ad: ' . $e->getMessage());
            return response()->json(['error' => 'Failed to delete ad'], 500);
        }
    }

    public function closeAd(Request $request, int $id)
    {
        $user = $request->user();
        $ad = Ad::where('id', $id)->where('user_id', $user->id)->first();

        if (!$ad) {
            return response()->json(['error' => 'Ad not found or unauthorized'], 404);
        }
        if (!in_array($ad->status, ['active', 'pending'])) {
            return response()->json(['error' => 'Ad cannot be closed', 'current_status' => $ad->status], 400);
        }

        $ad->update(['status' => 'sold']);

        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);
        \App\Services\NotificationService::adClosed($ad);

        return response()->json([
            'success' => true,
            'message' => 'Ad closed successfully',
            'data' => ['status' => 'sold'],
        ]);
    }

    public function renewAd(Request $request, int $id)
    {
        $user = $request->user();
        $ad = Ad::where('id', $id)->where('user_id', $user->id)->first();

        if (!$ad) {
            return response()->json(['error' => 'Ad not found or unauthorized'], 404);
        }
        if (!in_array($ad->status, ['expired', 'sold'])) {
            return response()->json(['error' => 'Ad is already active', 'current_status' => $ad->status], 400);
        }

        $ad->update(['status' => 'pending']);
        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);
        \App\Services\NotificationService::adPendingReview($ad);

        return response()->json([
            'success' => true,
            'message' => 'Ad submitted for re-approval',
            'data' => ['status' => 'pending'],
        ]);
    }

    public function pauseAd(Request $request, int $id)
    {
        $user = $request->user();
        $ad = Ad::where('id', $id)->where('user_id', $user->id)->first();

        if (!$ad) {
            return response()->json(['error' => 'Ad not found or unauthorized'], 404);
        }
        if ($ad->status !== 'active') {
            return response()->json(['error' => 'Only active ads can be paused', 'current_status' => $ad->status], 400);
        }

        $ad->update(['status' => 'paused']);
        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);
        \App\Services\NotificationService::adPaused($ad);

        return response()->json([
            'success' => true,
            'message' => 'Ad paused successfully',
            'data' => ['status' => 'paused'],
        ]);
    }

    public function reactivateAd(Request $request, int $id)
    {
        $user = $request->user();
        $ad = Ad::where('id', $id)->where('user_id', $user->id)->first();

        if (!$ad) {
            return response()->json(['error' => 'Ad not found or unauthorized'], 404);
        }
        if ($ad->status !== 'paused') {
            return response()->json(['error' => 'Only paused ads can be reactivated', 'current_status' => $ad->status], 400);
        }

        $ad->update(['status' => 'active']);
        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);
        \App\Services\NotificationService::adReactivated($ad);

        return response()->json([
            'success' => true,
            'message' => 'Ad reactivated successfully',
            'data' => ['status' => 'active'],
        ]);
    }

    private function resolveLocationId($locationId): ?int
    {
        if (!$locationId) return null;
        if (is_numeric($locationId)) return (int) $locationId;

        $loc = \App\Models\Location::where('slug', $locationId)->first()
            ?? \App\Models\Location::where('name', $locationId)->first();
        return $loc?->id;
    }

    private function resolveAttributes($attributes): ?string
    {
        if (empty($attributes)) return null;
        try {
            $raw = html_entity_decode($attributes, ENT_QUOTES, 'UTF-8');
            $decoded = json_decode($raw, true);
            return is_array($decoded) ? json_encode($decoded) : null;
        } catch (\Exception $e) {
            return null;
        }
    }

    private function uploadAdImages(Request $request, Ad $ad, $user): void
    {
        $storage = app(ImageStorageService::class);

        foreach ($request->file('images') as $index => $image) {
            try {
                $result = $storage->upload($image, [
                    'folder' => 'ads',
                    'user_id' => $user->id,
                    'tags' => ['ad', 'ad_' . $ad->id],
                    'check_rate_limit' => false,
                ]);

                AdImage::create([
                    'ad_id' => $ad->id,
                    'url' => $result['url'],
                    'original_url' => $result['original_url'],
                    'thumbnail_url' => $result['thumbnail_url'],
                    'medium_url' => $result['medium_url'],
                    'public_id' => $result['public_id'],
                    'width' => $result['width'],
                    'height' => $result['height'],
                    'file_size' => $result['file_size'],
                    'is_primary' => $index === 0,
                    'sort_order' => $index,
                ]);
            } catch (\Exception $e) {
                Log::warning('Image upload failed', ['error' => $e->getMessage()]);
            }
        }
        app(AdImageCacheService::class)->invalidateAdCache($ad->id);
        CacheService::clearAdDetail($ad->id);
    }

    private function deleteImageResources($image): void
    {
        if ($image->public_id) {
            try {
                app(ImageStorageService::class)->delete($image->public_id);
            } catch (\Exception $e) {
                Log::warning('Failed to delete image: ' . $e->getMessage());
            }
        }
    }

    protected function checkAutoApproval(): array
    {
        try {
            $settings = DB::table('settings')->pluck('value', 'key')->toArray();
            $enabled = filter_var($settings['auto_approval_enabled'] ?? false, FILTER_VALIDATE_BOOLEAN);
            if (!$enabled) return ['should_auto_approve' => false, 'duration_minutes' => 0];

            $durationMinutes = (int) ($settings['approval_duration_minutes'] ?? 0);
            if ($durationMinutes === 0) return ['should_auto_approve' => true, 'duration_minutes' => $durationMinutes];

            return ['should_auto_approve' => false, 'duration_minutes' => $durationMinutes];
        } catch (\Exception $e) {
            return ['should_auto_approve' => false, 'duration_minutes' => 0];
        }
    }

    public function myAdShow(Request $request, $id)
    {
        $user = $request->user();
        $ad = Ad::with(['images', 'category', 'subcategory', 'location.parent', 'user', 'moderationActions.admin', 'appeals.reviewer'])
            ->where('id', $id)
            ->where('user_id', $user->id)
            ->first();

        if (!$ad) {
            return response()->json(['message' => 'Advertisement not found.'], 404);
        }

        $latestAppeal = $ad->appeals->first();

        return response()->json([
            'data' => [
                'id' => $ad->id,
                'title' => $ad->title,
                'slug' => $ad->slug,
                'status' => $ad->status,
                'price' => $ad->price,
                'currency' => $ad->currency,
                'description' => $ad->description,
                'created_at' => $ad->created_at,
                'updated_at' => $ad->updated_at,
                'expires_at' => $ad->expires_at,
                'rejection_reason' => $ad->rejection_reason,
                'removal_reason_primary' => $ad->removal_reason_primary,
                'removal_reason_primary_label' => \App\Support\AdModerationReasons::labelFor($ad->removal_reason_primary),
                'removal_reason_secondary' => $ad->removal_reason_secondary,
                'removal_reason_secondary_label' => \App\Support\AdModerationReasons::labelFor($ad->removal_reason_secondary),
                'removal_explanation' => $ad->removal_explanation,
                'removed_at' => $ad->removed_at,
                'category' => $ad->category ? ['id' => $ad->category->id, 'name' => $ad->category->name, 'slug' => $ad->category->slug] : null,
                'images' => $ad->images->map(fn($img) => [
                    'id' => $img->id,
                    'url' => $img->url,
                    'thumbnail_url' => $img->thumbnail_url,
                    'is_primary' => $img->is_primary,
                ])->values(),
                'moderation_actions' => $ad->moderationActions->take(10)->map(fn($a) => [
                    'id' => $a->id,
                    'action_type' => $a->action_type,
                    'reason_primary' => $a->reason_primary,
                    'reason_primary_label' => \App\Support\AdModerationReasons::labelFor($a->reason_primary),
                    'reason_secondary' => $a->reason_secondary,
                    'reason_secondary_label' => \App\Support\AdModerationReasons::labelFor($a->reason_secondary),
                    'explanation' => $a->explanation,
                    'previous_status' => $a->previous_status,
                    'new_status' => $a->new_status,
                    'created_at' => $a->created_at,
                ])->values(),
                'latest_appeal' => $latestAppeal ? [
                    'id' => $latestAppeal->id,
                    'status' => $latestAppeal->status,
                    'reason' => $latestAppeal->reason,
                    'additional_explanation' => $latestAppeal->additional_explanation,
                    'admin_response' => $latestAppeal->admin_response,
                    'created_at' => $latestAppeal->created_at,
                    'reviewed_at' => $latestAppeal->reviewed_at,
                ] : null,
                'can_appeal' => $ad->status === 'removed' && (!$latestAppeal || !in_array($latestAppeal->status, ['pending_review', 'under_review'])),
            ],
        ]);
    }

    public function submitAppeal(Request $request, $id)
    {
        $user = $request->user();
        $ad = Ad::where('id', $id)->where('user_id', $user->id)->firstOrFail();

        if ($ad->status !== 'removed') {
            return response()->json(['message' => 'Only advertisements removed by an administrator can be appealed.'], 422);
        }

        $validated = $request->validate([
            'reason' => 'required|string|max:2000',
            'additional_explanation' => 'nullable|string|max:4000',
        ]);

        $appeal = DB::transaction(function () use ($ad, $user, $validated) {
            $existingPending = \App\Models\AdAppeal::where('ad_id', $ad->id)
                ->where('user_id', $user->id)
                ->whereIn('status', ['pending_review', 'under_review'])
                ->lockForUpdate()
                ->exists();
            if ($existingPending) {
                abort(response()->json(['message' => 'You already have a pending review request for this advertisement.'], 422));
            }

            $latestRemovalAction = \App\Models\AdModerationAction::where('ad_id', $ad->id)
                ->where('action_type', 'removed')
                ->latest()
                ->first();

            return \App\Models\AdAppeal::create([
                'ad_id' => $ad->id,
                'user_id' => $user->id,
                'moderation_action_id' => $latestRemovalAction?->id,
                'status' => 'pending_review',
                'reason' => trim($validated['reason']),
                'additional_explanation' => trim((string)($validated['additional_explanation'] ?? '')) ?: null,
            ]);
        });

        try {
            $loadedAppeal = $appeal->load(['ad', 'user']);
            \App\Services\NotificationService::adAppealSubmitted($loadedAppeal);
            \App\Services\NotificationService::notifyAdminsOfAppealSubmitted($loadedAppeal);
        } catch (\Throwable $e) {
            Log::warning('Appeal submission notification failed', ['appeal_id' => $appeal->id, 'error' => $e->getMessage()]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Your review request has been submitted successfully.',
            'data' => $appeal->fresh(),
        ], 201);
    }

    public function myAdAppeals(Request $request, $id)
    {
        $user = $request->user();
        $ad = Ad::where('id', $id)->where('user_id', $user->id)->firstOrFail();
        $appeals = \App\Models\AdAppeal::where('ad_id', $ad->id)
            ->where('user_id', $user->id)
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json(['data' => $appeals]);
    }
}
