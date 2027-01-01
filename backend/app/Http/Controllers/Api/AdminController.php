<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ad;
use App\Models\User;
use App\Models\Category;
use App\Models\Location;
use App\Models\Notification;
use App\Models\UserVerification;
use App\Services\NotificationService;
use App\Services\AdminEmailNotificationService;
use App\Services\CacheService;
use App\Services\AuditService;
use App\Services\ImageStorageService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AdminController extends Controller
{

    // Dashboard Stats
    public function dashboard()
    {
        // Auto-approve pending ads based on settings
        $this->autoApprovePendingAds();

        $stats = [
            'total_users' => User::count(),
            'total_ads' => Ad::count(),
            'active_ads' => Ad::where('status', 'active')->count(),
            'pending_ads' => Ad::where('status', 'pending')->count(),
            'rejected_ads' => Ad::where('status', 'rejected')->count(),
            'sold_ads' => Ad::where('status', 'sold')->count(),
            'flagged_ads' => Ad::where('verification_status', 'flagged')->count(),
            'processing_ads' => Ad::where('processing_status', 'processing')->count(),
            'total_views' => (int) Ad::sum('views'),
            'new_users_today' => User::whereDate('created_at', today())->count(),
            'new_ads_today' => Ad::whereDate('created_at', today())->count(),
            'suspended_users' => User::where('status', 'suspended')->count(),
            'banned_users' => User::where('status', 'banned')->count(),
            'unresolved_reports' => DB::table('reports')->whereIn('status', ['pending', 'reviewed'])->count(),
            'pending_appeals' => \App\Models\AdAppeal::whereIn('status', ['pending_review', 'under_review'])->count(),
        ];

        $recentAds = Ad::with(['user', 'category', 'location', 'images'])
            ->orderBy('created_at', 'desc')
            ->limit(5)
            ->get();

        $recentUsers = User::withCount('ads')
            ->orderBy('created_at', 'desc')
            ->limit(5)
            ->get();

        $pendingAds = Ad::with(['user', 'category', 'location', 'images'])
            ->where('status', 'pending')
            ->orderBy('created_at', 'desc')
            ->limit(3)
            ->get();

        $recentReports = DB::table('reports')
            ->leftJoin('users', 'reports.user_id', '=', 'users.id')
            ->leftJoin('ads', 'reports.ad_id', '=', 'ads.id')
            ->select(
                'reports.id',
                'reports.ad_id',
                'reports.user_id',
                'reports.reason',
                'reports.description',
                'reports.status',
                'reports.created_at',
                'users.name as reporter_name',
                'ads.title as ad_title',
                DB::raw("(select url from ad_images where ad_images.ad_id = ads.id order by is_primary desc, sort_order asc limit 1) as ad_image")
            )
            ->orderBy('reports.created_at', 'desc')
            ->limit(5)
            ->get();

        return response()->json([
            'stats' => $stats,
            'recent_ads' => $recentAds,
            'recent_users' => $recentUsers,
            'pending_ads' => $pendingAds,
            'recent_reports' => $recentReports,
        ]);
    }

    // Ads Management
    public function ads(Request $request)
    {
        // Auto-approve pending ads based on settings
        $this->autoApprovePendingAds();
        
        $query = Ad::with(['user', 'category', 'subcategory', 'location', 'images']);

        $applyCommonFilters = function ($q) use ($request) {
            if ($request->category_id) {
                $q->where('category_id', $request->category_id);
            }

            if ($request->user_id) {
                $q->where('user_id', $request->user_id);
            }

            if ($request->verification_status && $request->verification_status !== 'all') {
                $q->where('verification_status', $request->verification_status);
            }

            if ($request->processing_status && $request->processing_status !== 'all') {
                $q->where('processing_status', $request->processing_status);
            }

            if ($request->date_from) {
                $q->whereDate('created_at', '>=', $request->date_from);
            }

            if ($request->date_to) {
                $q->whereDate('created_at', '<=', $request->date_to);
            }

            if ($request->search) {
                $search = $request->search;
                $q->where(function ($sub) use ($search) {
                    $sub->where('title', 'like', '%' . $search . '%')
                        ->orWhere('description', 'like', '%' . $search . '%')
                        ->orWhereHas('user', function ($userQuery) use ($search) {
                            $userQuery->where('name', 'like', '%' . $search . '%')
                                ->orWhere('email', 'like', '%' . $search . '%');
                        });
                });
            }
        };

        $applyCommonFilters($query);

        $inactiveStatuses = ['paused', 'expired', 'suspended', 'draft'];

        if ($request->status && $request->status !== 'all') {
            if ($request->status === 'inactive') {
                $query->whereIn('status', $inactiveStatuses);
            } else {
                $query->where('status', $request->status);
            }
        }

        $perPage = (int) ($request->per_page ?: 20);
        $perPage = max(5, min($perPage, 100));

        $ads = $query->orderBy('created_at', 'desc')->paginate($perPage);

        $countsQuery = Ad::query();
        $applyCommonFilters($countsQuery);
        $rawCounts = $countsQuery->select('status', DB::raw('COUNT(*) as aggregate'))
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $statusCounts = [
            'all' => (int) $rawCounts->sum(),
            'active' => (int) ($rawCounts['active'] ?? 0),
            'pending' => (int) ($rawCounts['pending'] ?? 0),
            'rejected' => (int) ($rawCounts['rejected'] ?? 0),
            'removed' => (int) ($rawCounts['removed'] ?? 0),
            'sold' => (int) ($rawCounts['sold'] ?? 0),
            'inactive' => (int) collect($inactiveStatuses)->sum(fn ($status) => (int) ($rawCounts[$status] ?? 0)),
        ];

        return response()->json(array_merge($ads->toArray(), [
            'status_counts' => $statusCounts,
        ]));
    }

    // Auto-approve pending ads based on settings
    protected function autoApprovePendingAds(): void
    {
        try {
            $settings = DB::table('settings')->pluck('value', 'key')->toArray();
            $enabled = filter_var($settings['auto_approval_enabled'] ?? false, FILTER_VALIDATE_BOOLEAN);
            
            if (!$enabled) {
                return;
            }
            
            $durationMinutes = (int) ($settings['approval_duration_minutes'] ?? 2);
            
            // Skip if duration is 0 (handled in store)
            if ($durationMinutes === 0) {
                return;
            }
            
            $cutoffTime = now()->subMinutes($durationMinutes);
            
            // Find and auto-approve pending ads older than duration
            $pendingAds = Ad::where('status', 'pending')
                ->where('created_at', '<=', $cutoffTime)
                ->get();

            foreach ($pendingAds as $ad) {
                $updated = Ad::where('id', $ad->id)
                    ->where('status', 'pending')
                    ->update(['status' => 'active']);

                if ($updated === 0) {
                    continue;
                }

                $ad->status = 'active';
                NotificationService::adPublished($ad);
                NotificationService::notifyFollowersOfNewAd($ad);

                try {
                    \App\Jobs\CheckSavedSearchesJob::dispatch($ad->id);
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::warning('Failed to dispatch saved search check after auto-approval: ' . $e->getMessage());
                }
            }
        } catch (\Exception $e) {
            // Silently fail - don't break the main functionality
        }
    }

    public function flaggedAds(Request $request)
    {
        $query = Ad::with(['user', 'category', 'location', 'images'])
            ->where('verification_status', 'flagged');

        if ($request->search) {
            $query->where(function($q) use ($request) {
                $q->where('title', 'like', '%' . $request->search . '%')
                  ->orWhere('description', 'like', '%' . $request->search . '%');
            });
        }

        $ads = $query->orderBy('created_at', 'desc')->paginate(20);

        return response()->json($ads);
    }

    public function approveAd($id)
    {
        $ad = Ad::findOrFail($id);
        $wasStatus = $ad->status;
        $ad->update(['status' => 'active']);
        
        if ($wasStatus !== 'active') {
            NotificationService::adApproved($ad);
            NotificationService::notifyFollowersOfNewAd($ad);

            try {
                \App\Jobs\CheckSavedSearchesJob::dispatch($ad->id);
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::warning('Failed to dispatch saved search check after approval: ' . $e->getMessage());
            }
        }
        
        return response()->json(['message' => 'Ad approved', 'ad' => $ad]);
    }

    public function rejectAd(Request $request, $id)
    {
        $validated = $request->validate([
            'reason' => 'nullable|string|max:1000',
            'primary_reason' => 'nullable|string|max:100',
            'secondary_reason' => 'nullable|string|max:100',
            'explanation' => 'nullable|string|max:2000',
        ]);

        $ad = Ad::findOrFail($id);
        $primary = $validated['primary_reason'] ?? null;
        $secondary = $validated['secondary_reason'] ?? null;
        $explanation = trim((string) ($validated['explanation'] ?? ''));

        if ($primary && !\App\Support\AdModerationReasons::isValid($primary)) {
            return response()->json(['success' => false, 'message' => 'Invalid primary rejection reason.'], 422);
        }
        if ($secondary && !\App\Support\AdModerationReasons::isValid($secondary)) {
            return response()->json(['success' => false, 'message' => 'Invalid secondary rejection reason.'], 422);
        }

        $rejectionReason = trim((string) ($validated['reason'] ?? ''));
        if ($rejectionReason === '' && $primary) {
            $rejectionReason = \App\Support\AdModerationReasons::labelFor($primary) ?? $primary;
            if ($explanation !== '') {
                $rejectionReason .= '. ' . $explanation;
            }
        }
        if ($rejectionReason === '') {
            $rejectionReason = 'Your ad does not meet our listing guidelines.';
        }

        $alreadyRejected = $ad->status === 'rejected' && $ad->rejection_reason === $rejectionReason;
        $previousStatus = $ad->status;

        $ad->update([
            'status' => 'rejected',
            'rejection_reason' => $rejectionReason,
        ]);

        if (!$alreadyRejected) {
            \App\Models\AdModerationAction::create([
                'ad_id' => $ad->id,
                'admin_id' => $request->user()?->id,
                'action_type' => 'rejected',
                'reason_primary' => $primary,
                'reason_secondary' => $secondary ?: null,
                'explanation' => $explanation !== '' ? $explanation : ($validated['reason'] ?? null),
                'previous_status' => $previousStatus,
                'new_status' => 'rejected',
                'metadata' => ['ad_title' => $ad->title],
            ]);
            NotificationService::adRejected($ad, $rejectionReason);
        }

        return response()->json(['message' => 'Ad rejected', 'ad' => $ad->fresh()]);
    }

    public function verifyAd($id)
    {
        $ad = Ad::findOrFail($id);
        
        // Toggle verification status
        $newStatus = !$ad->is_verified;
        $ad->update([
            'verification_status' => $newStatus ? 'verified' : 'pending',
            'is_verified' => $newStatus,
        ]);
        
        return response()->json([
            'message' => $newStatus ? 'Ad verified' : 'Verification removed', 
            'ad' => $ad,
            'is_verified' => $newStatus
        ]);
    }

    public function reprocessAd($id)
    {
        $ad = Ad::findOrFail($id);
        $ad->update([
            'processing_status' => 'pending',
            'verification_status' => 'pending',
        ]);
        
        \App\Jobs\ProcessAdJob::dispatch($ad->id);
        
        return response()->json(['message' => 'Ad queued for reprocessing', 'ad' => $ad]);
    }

    public function deleteAd($id)
    {
        $ad = Ad::findOrFail($id);
        $ad->delete();
        NotificationService::adDeleted($ad, 'Your ad was removed by an administrator.');
        return response()->json(['success' => true, 'message' => 'Ad deleted']);
    }

    public function deactivateAd($id)
    {
        $ad = Ad::findOrFail($id);
        $wasPaused = $ad->status === 'paused';
        $ad->update(['status' => 'paused']);
        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);
        if (!$wasPaused) {
            NotificationService::adPaused($ad);
        }
        return response()->json(['success' => true, 'message' => 'Ad deactivated', 'status' => 'paused']);
    }

    public function suspendAd(Request $request, $id)
    {
        $ad = Ad::findOrFail($id);
        $wasSuspended = $ad->status === 'suspended';
        $validated = $request->validate([
            'reason' => 'nullable|string|max:500',
            'explanation' => 'nullable|string|max:2000',
        ]);
        $reason = trim((string) ($validated['reason'] ?? 'Suspended by administrator'));
        $explanation = trim((string) ($validated['explanation'] ?? ''));

        $previousStatus = $ad->status;
        $ad->update(['status' => 'suspended']);
        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);

        if (!$wasSuspended) {
            \App\Models\AdModerationAction::create([
                'ad_id' => $ad->id,
                'admin_id' => $request->user()?->id,
                'action_type' => 'suspended',
                'reason_primary' => $reason,
                'reason_secondary' => null,
                'explanation' => $explanation !== '' ? $explanation : null,
                'previous_status' => $previousStatus,
                'new_status' => 'suspended',
                'metadata' => [
                    'suspended_at' => now()->toIso8601String(),
                    'suspended_by' => $request->user()?->id,
                ],
            ]);
            NotificationService::adDeleted($ad, 'Your ad has been suspended by an administrator.' . ($reason ? ' Reason: ' . $reason : ''));
        }
        return response()->json(['success' => true, 'message' => 'Ad suspended', 'status' => 'suspended']);
    }

    public function activateAd(Request $request, $id)
    {
        $ad = Ad::findOrFail($id);
        $previousStatus = $ad->status;

        // Administrative suspension requires explicit restore that respects prior eligibility.
        if ($previousStatus === 'suspended') {
            $lastSuspension = \App\Models\AdModerationAction::where('ad_id', $ad->id)
                ->where('action_type', 'suspended')
                ->latest()
                ->first();

            $restoreStatus = $lastSuspension?->previous_status ?: 'active';

            // Do not auto-publish ads that were independently ineligible.
            if (in_array($restoreStatus, ['rejected', 'expired', 'pending', 'removed'], true)) {
                $newStatus = $restoreStatus;
            } else {
                $newStatus = 'active';
            }

            $ad->update(['status' => $newStatus]);
            CacheService::invalidateAdCache($ad->id, $ad->category?->slug);

            \App\Models\AdModerationAction::create([
                'ad_id' => $ad->id,
                'admin_id' => $request->user()?->id,
                'action_type' => 'suspension_restored',
                'reason_primary' => 'Administrative suspension removed',
                'reason_secondary' => null,
                'explanation' => null,
                'previous_status' => $previousStatus,
                'new_status' => $newStatus,
                'metadata' => [
                    'restored_at' => now()->toIso8601String(),
                    'restored_by' => $request->user()?->id,
                    'restored_to' => $newStatus,
                ],
            ]);

            return response()->json([
                'success' => true,
                'message' => $newStatus === 'active' ? 'Ad reactivated' : "Ad restored to {$newStatus} status",
                'status' => $newStatus,
            ]);
        }

        $ad->update(['status' => 'active']);
        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);
        return response()->json(['success' => true, 'message' => 'Ad activated', 'status' => 'active']);
    }

    public function removeAd(Request $request, $id)
    {
        $validated = $request->validate([
            'primary_reason' => 'required|string|max:100',
            'secondary_reason' => 'nullable|string|max:100',
            'explanation' => 'nullable|string|max:2000',
        ]);

        $primary = $validated['primary_reason'];
        $secondary = $validated['secondary_reason'] ?? null;
        $explanation = trim((string) ($validated['explanation'] ?? ''));

        if (!\App\Support\AdModerationReasons::isValid($primary)) {
            return response()->json(['success' => false, 'message' => 'Invalid primary removal reason.'], 422);
        }
        if ($secondary && !\App\Support\AdModerationReasons::isValid($secondary)) {
            return response()->json(['success' => false, 'message' => 'Invalid secondary removal reason.'], 422);
        }
        if ($secondary && $secondary === $primary) {
            return response()->json(['success' => false, 'message' => 'Secondary reason must be different from primary reason.'], 422);
        }

        $ad = Ad::with(['user', 'category'])->findOrFail($id);

        if ($ad->status === 'removed') {
            return response()->json([
                'success' => true,
                'message' => 'Ad is already removed.',
                'status' => 'removed',
                'ad' => $ad,
            ]);
        }

        $previousStatus = $ad->status;
        $adminId = $request->user()?->id;

        DB::transaction(function () use ($ad, $primary, $secondary, $explanation, $adminId, $previousStatus) {
            $ad->update([
                'status' => 'removed',
                'removal_reason_primary' => $primary,
                'removal_reason_secondary' => $secondary ?: null,
                'removal_explanation' => $explanation !== '' ? $explanation : null,
                'removed_by_admin_id' => $adminId,
                'removed_at' => now(),
                'previous_status_before_removal' => $previousStatus,
            ]);

            \App\Models\AdModerationAction::create([
                'ad_id' => $ad->id,
                'admin_id' => $adminId,
                'action_type' => 'removed',
                'reason_primary' => $primary,
                'reason_secondary' => $secondary ?: null,
                'explanation' => $explanation !== '' ? $explanation : null,
                'previous_status' => $previousStatus,
                'new_status' => 'removed',
                'metadata' => [
                    'ad_title' => $ad->title,
                ],
            ]);
        });

        CacheService::invalidateAdCache($ad->id, $ad->category?->slug);

        // Notify after commit; notification/email failures must not block removal.
        $freshAd = $ad->fresh(['user', 'category']);
        try {
            NotificationService::adRemoved($freshAd, $primary, $secondary, $explanation !== '' ? $explanation : null);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Ad removal notification failed', [
                'ad_id' => $ad->id,
                'error' => $e->getMessage(),
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Ad removed from listings',
            'status' => 'removed',
            'ad' => $freshAd,
        ]);
    }

    public function getAd($id)
    {
        $ad = Ad::with(['user', 'category', 'subcategory', 'location', 'images'])->findOrFail($id);
        return response()->json(['data' => $ad]);
    }

    public function updateAd(Request $request, $id)
    {
        $ad = Ad::findOrFail($id);
        
        $validated = $request->validate([
            'title' => 'sometimes|string|max:255',
            'description' => 'sometimes|string',
            'price' => 'sometimes|numeric',
            'category_id' => 'sometimes|exists:categories,id',
            'location_id' => 'sometimes|exists:locations,id',
            'state' => 'sometimes|nullable|string|max:100',
            'lga' => 'sometimes|nullable|string|max:100',
            'attributes' => 'sometimes|array',
            'edited_by_admin' => 'sometimes|boolean',
        ]);

        $validated['edited_by_admin'] = true;
        
        // Handle attributes - convert to JSON if array
        if (isset($validated['attributes']) && is_array($validated['attributes'])) {
            $validated['attributes'] = json_encode($validated['attributes']);
        } elseif (isset($request['attributes']) && is_array($request['attributes'])) {
            $validated['attributes'] = json_encode($request['attributes']);
        }
        
        // If location_id is provided, use it
        // Otherwise, try to find location by state/lga
        if (!isset($validated['location_id']) && isset($validated['state'])) {
            $stateLoc = Location::where('name', $validated['state'])->first();
            if ($stateLoc) {
                if (!empty($validated['lga'])) {
                    $lgaLoc = Location::where('parent_id', $stateLoc->id)
                        ->where('name', $validated['lga'])
                        ->first();
                    if ($lgaLoc) {
                        $validated['location_id'] = $lgaLoc->id;
                    }
                }
                // If no LGA found, use state as location
                if (!isset($validated['location_id'])) {
                    $validated['location_id'] = $stateLoc->id;
                }
            }
        }
        
        $ad->update($validated);
        
        // Reload relationships
        $ad->load(['category', 'subcategory', 'location', 'images', 'user']);
        
        // Build a clean response with all needed data
        $response = [
            'id' => $ad->id,
            'title' => $ad->title,
            'slug' => $ad->slug,
            'description' => $ad->description,
            'price' => $ad->price,
            'status' => $ad->status,
            'edited_by_admin' => true,
            'category' => $ad->category ? [
                'id' => $ad->category->id,
                'name' => $ad->category->name,
                'slug' => $ad->category->slug,
            ] : null,
            'subcategory' => $ad->subcategory ? [
                'id' => $ad->subcategory->id,
                'name' => $ad->subcategory->name,
                'slug' => $ad->subcategory->slug,
            ] : null,
            'location' => $ad->location ? [
                'id' => $ad->location->id,
                'name' => $ad->location->name,
            ] : null,
            'state' => $ad->state,
            'lga' => $ad->lga,
            'attributes' => $ad->attributes ? (is_string($ad->attributes) ? json_decode($ad->attributes, true) : $ad->attributes) : null,
            'images' => $ad->images->map(function($img) {
                return [
                    'id' => $img->id,
                    'url' => $img->url,
                    'display_url' => $img->display_url,
                    'thumbnail_url' => $img->thumbnail_url,
                    'full_url' => $img->full_url,
                    'full_thumbnail_url' => $img->full_thumbnail_url,
                    'is_primary' => $img->is_primary,
                ];
            }),
            'user' => $ad->user ? [
                'id' => $ad->user->id,
                'name' => $ad->user->name,
            ] : null,
        ];
        
        return response()->json([
            'success' => true,
            'message' => 'Ad updated',
            'data' => $response
        ]);
    }

    public function uploadImages(Request $request, $id)
    {
        $ad = Ad::findOrFail($id);

        $request->validate([
            'images' => 'required|array',
            'images.*' => 'image|mimes:jpeg,png,jpg,gif,webp|max:5120',
        ]);

        $maxImages = (int) (DB::table('settings')->where('key', 'max_images_per_ad')->value('value') ?: 6);
        $existingCount = $ad->images()->count();
        if ($existingCount + count($request->file('images')) > max(1, $maxImages)) {
            return response()->json([
                'success' => false,
                'message' => "This advertisement can have at most {$maxImages} images.",
            ], 422);
        }

        $storage = app(ImageStorageService::class);
        $uploadedImages = [];

        foreach ($request->file('images') as $imageFile) {
            $result = $storage->upload($imageFile, [
                'folder' => 'ads',
                'tags' => ['ad', 'ad_' . $ad->id],
                'check_rate_limit' => false,
            ]);

            $adImage = $ad->images()->create([
                'url' => $result['url'],
                'original_url' => $result['original_url'],
                'thumbnail_url' => $result['thumbnail_url'],
                'medium_url' => $result['medium_url'],
                'public_id' => $result['public_id'],
                'width' => $result['width'],
                'height' => $result['height'],
                'file_size' => $result['file_size'],
                'is_primary' => $ad->images()->count() === 0,
            ]);

            $uploadedImages[] = $adImage;
        }

        $ad->load('images');

        $images = $ad->images->map(function ($img) {
            return [
                'id' => $img->id,
                'url' => $img->url,
                'display_url' => $img->display_url,
                'thumbnail_url' => $img->thumbnail_url,
                'full_url' => $img->full_url,
                'full_thumbnail_url' => $img->full_thumbnail_url,
                'is_primary' => $img->is_primary,
            ];
        });

        return response()->json([
            'success' => true,
            'message' => 'Images uploaded',
            'images' => $images
        ]);
    }

    public function deleteImage($id, $imageId)
    {
        $ad = Ad::findOrFail($id);
        $image = $ad->images()->findOrFail($imageId);

        if ($image->public_id) {
            app(ImageStorageService::class)->delete($image->public_id);
        }

        $image->delete();

        if ($image->is_primary) {
            $firstImage = $ad->images()->first();
            if ($firstImage) {
                $firstImage->update(['is_primary' => true]);
            }
        }

        $ad->load('images');

        $images = $ad->images->map(function ($img) {
            return [
                'id' => $img->id,
                'url' => $img->url,
                'display_url' => $img->display_url,
                'thumbnail_url' => $img->thumbnail_url,
                'full_url' => $img->full_url,
                'full_thumbnail_url' => $img->full_thumbnail_url,
                'is_primary' => $img->is_primary,
            ];
        });

        return response()->json([
            'success' => true,
            'message' => 'Image deleted',
            'images' => $images
        ]);
    }

    public function updateImageOrder(Request $request, $id)
    {
        $ad = Ad::findOrFail($id);
        
        $validated = $request->validate([
            'image_ids' => 'required|array',
            'image_ids.*' => 'integer|exists:ad_images,id'
        ]);

        $ownedImageIds = $ad->images()->pluck('id')->map(fn ($imageId) => (int) $imageId)->all();
        $foreignImageIds = array_diff(array_map('intval', $validated['image_ids']), $ownedImageIds);
        if (!empty($foreignImageIds)) {
            throw ValidationException::withMessages([
                'image_ids' => ['One or more images do not belong to this advertisement.'],
            ]);
        }

        // Update order - first image becomes primary
        $firstImage = true;
        foreach ($validated['image_ids'] as $imageId) {
            $ad->images()->where('id', $imageId)->update([
                'is_primary' => $firstImage,
                'sort_order' => $firstImage ? 0 : array_search($imageId, $validated['image_ids']) + 1
            ]);
            $firstImage = false;
        }
        
        $ad->load('images');
        
        // Return full URLs
        $images = $ad->images->map(function ($img) {
            return [
                'id' => $img->id,
                'url' => $img->url,
                'display_url' => $img->display_url,
                'thumbnail_url' => $img->thumbnail_url,
                'full_url' => $img->full_url,
                'full_thumbnail_url' => $img->full_thumbnail_url,
                'is_primary' => $img->is_primary,
            ];
        });
        
        return response()->json([
            'success' => true,
            'message' => 'Image order updated',
            'images' => $images
        ]);
    }

    public function featureAd($id)
    {
        $ad = Ad::findOrFail($id);
        $ad->update(['is_featured' => !$ad->is_featured]);
        
        return response()->json([
            'message' => $ad->is_featured ? 'Ad featured' : 'Ad unfeatured',
            'ad' => $ad,
            'is_featured' => $ad->is_featured
        ]);
    }

    public function bulkDeleteAds(Request $request)
    {
        $validated = $request->validate([
            'ids' => 'required|array',
            'ids.*' => 'integer|exists:ads,id'
        ]);

        $ads = Ad::whereIn('id', $validated['ids'])->get();
        DB::transaction(function () use ($ads, $validated) {
            Ad::whereIn('id', $validated['ids'])->delete();
        });
        foreach ($ads as $ad) {
            NotificationService::adDeleted($ad, 'Your ad was removed by an administrator.');
        }

        return response()->json(['message' => 'Ads deleted successfully', 'count' => count($validated['ids'])]);
    }

    // Users Management
    public function users(Request $request)
    {
        $query = User::query()->withCount('ads');

        if ($request->search) {
            $search = $request->search;
            $query->where(function($q) use ($search) {
                $q->where('name', 'like', '%' . $search . '%')
                  ->orWhere('email', 'like', '%' . $search . '%')
                  ->orWhere('phone', 'like', '%' . $search . '%');
            });
        }

        if ($request->role && $request->role !== 'all') {
            $query->where('role', $request->role);
        }

        if ($request->status && $request->status !== 'all') {
            $query->where('status', $request->status);
        }

        $perPage = (int) ($request->per_page ?: 20);
        $perPage = max(5, min($perPage, 100));

        $users = $query->orderBy('created_at', 'desc')->paginate($perPage);

        return response()->json($users);
    }

    public function showUser($id)
    {
        $user = User::withCount('ads')->findOrFail($id);
        $ads = Ad::with(['category', 'location', 'images'])
            ->where('user_id', $user->id)
            ->orderBy('created_at', 'desc')
            ->limit(10)
            ->get();

        return response()->json([
            'user' => $user,
            'recent_ads' => $ads,
        ]);
    }

    public function updateUser(Request $request, $id)
    {
        $user = User::findOrFail($id);
        $currentAdminId = $request->user()?->id;
        $wasVerified = $user->verified;
        
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'email' => 'sometimes|email|max:255|unique:users,email,' . $id,
            'role' => 'sometimes|in:user,admin,moderator',
            'status' => 'sometimes|in:active,suspended,banned',
            'verified' => 'sometimes|boolean',
        ]);

        // Prevent an admin from demoting/deactivating themselves or removing the last admin.
        $newRole = $validated['role'] ?? $user->role;
        $newStatus = $validated['status'] ?? $user->status;
        if ($currentAdminId && (int) $currentAdminId === (int) $user->id) {
            if ($newRole !== 'admin' || $newStatus !== 'active') {
                return response()->json([
                    'success' => false,
                    'message' => 'You cannot change your own admin role or deactivate your own account.',
                ], 422);
            }
        }
        if ($user->role === 'admin' && $newStatus !== 'active') {
            return response()->json([
                'success' => false,
                'message' => 'Administrator accounts cannot be deactivated.',
            ], 422);
        }
        if ($user->role === 'admin' && $newRole !== 'admin' && User::where('role', 'admin')->count() <= 1) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot remove the last administrator account.',
            ], 422);
        }

        if ($newStatus === 'active') {
            $validated['suspended_at'] = null;
            $validated['banned_at'] = null;
            $validated['ban_reason'] = null;
        }

        $user->update($validated);

        if ($newStatus !== 'active') {
            $user->tokens()->delete();
        }
        
        if (isset($validated['verified']) && $validated['verified'] && !$wasVerified) {
            NotificationService::accountVerified($user);
        }
        
        return response()->json($user);
    }

    public function deleteUser(Request $request, $id)
    {
        $user = User::findOrFail($id);

        if ($request->user() && (int) $request->user()->id === (int) $user->id) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot delete your own account.',
            ], 422);
        }

        if ($user->role === 'admin') {
            if (User::where('role', 'admin')->count() <= 1) {
                return response()->json([
                    'success' => false,
                    'message' => 'Cannot delete the last administrator account.',
                ], 422);
            }

            return response()->json([
                'success' => false,
                'message' => 'Administrator accounts cannot be deleted from user management.',
            ], 422);
        }

        $user->tokens()->delete();
        $user->delete();
        return response()->json(['message' => 'User deleted']);
    }

    public function suspendUser(Request $request, $id)
    {
        $user = User::findOrFail($id);

        if ((int) ($request->user()?->id) === (int) $user->id || $user->role === 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Administrator accounts cannot be suspended.',
            ], 422);
        }

        $user->update([
            'status' => 'suspended',
            'suspended_at' => now(),
        ]);
        $user->tokens()->delete();
        
        NotificationService::accountSuspended($user);
        
        return response()->json(['message' => 'User suspended', 'user' => $user]);
    }

    public function banUser(Request $request, $id)
    {
        $request->validate([
            'reason' => 'nullable|string|max:500',
        ]);

        $user = User::findOrFail($id);

        if ((int) ($request->user()?->id) === (int) $user->id || $user->role === 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Administrator accounts cannot be banned.',
            ], 422);
        }

        $reason = trim((string) ($request->reason ?? '')) ?: 'Violation of terms';
        $user->update([
            'status' => 'banned',
            'banned_at' => now(),
            'ban_reason' => $reason,
        ]);
        $user->tokens()->delete();
        
        NotificationService::accountBanned($user, $reason);
        
        return response()->json(['message' => 'User banned', 'user' => $user]);
    }

    public function activateUser($id)
    {
        $user = User::findOrFail($id);
        $wasStatus = $user->status;
        $user->update([
            'status' => 'active',
            'suspended_at' => null,
            'banned_at' => null,
            'ban_reason' => null,
        ]);
        
        if ($wasStatus === 'suspended' || $wasStatus === 'banned') {
            NotificationService::accountUnsuspended($user);
        }
        
        return response()->json(['message' => 'User activated', 'user' => $user]);
    }

    // Categories Management
    public function categories(Request $request)
    {
        $all = Category::withCount(['ads', 'children'])
            ->with(['children' => function ($q) {
                $q->withCount(['ads', 'children'])->with(['children' => function ($qq) {
                    $qq->withCount(['ads', 'children'])->orderBy('sort_order')->orderBy('name');
                }])->orderBy('sort_order')->orderBy('name');
            }])
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        $parents = $all->whereNull('parent_id')->values();
        return response()->json([
            'tree' => $parents,
            'all' => $all,
        ]);
    }

    public function reorderCategories(Request $request)
    {
        $validated = $request->validate([
            'items' => 'required|array',
            'items.*.id' => 'required|exists:categories,id',
            'items.*.sort_order' => 'required|integer|min:0',
        ]);

        DB::transaction(function () use ($validated) {
            foreach ($validated['items'] as $item) {
                Category::where('id', $item['id'])->update(['sort_order' => $item['sort_order']]);
            }
        });

        CacheService::clearCategories();
        return response()->json(['message' => 'Categories reordered']);
    }

    public function createCategory(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'slug' => 'required|string|max:255|unique:categories',
            'icon' => 'nullable|string',
            'image' => 'nullable|string',
            'description' => 'nullable|string',
            'parent_id' => 'nullable|exists:categories,id',
            'is_active' => 'sometimes|boolean',
            'is_featured' => 'sometimes|boolean',
            'is_trending' => 'sometimes|boolean',
            'category_badge' => 'nullable|string|max:50',
            'sort_order' => 'sometimes|integer',
        ]);

        $category = Category::create($validated);
        CacheService::clearCategories();
        return response()->json($category, 201);
    }

    public function updateCategory(Request $request, $id)
    {
        $category = Category::findOrFail($id);
        
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'slug' => 'sometimes|string|max:255|unique:categories,slug,' . $id,
            'icon' => 'nullable|string',
            'image' => 'nullable|string',
            'description' => 'nullable|string',
            'parent_id' => 'sometimes|nullable|integer|exists:categories,id|not_in:' . $id,
            'is_active' => 'sometimes|boolean',
            'is_featured' => 'sometimes|boolean',
            'is_trending' => 'sometimes|boolean',
            'category_badge' => 'nullable|string|max:50',
            'sort_order' => 'sometimes|integer',
        ]);

        // Prevent category hierarchy cycles (e.g. assigning a descendant as parent).
        if (!empty($validated['parent_id'])) {
            $ancestorId = (int) $validated['parent_id'];
            $visited = [];
            while ($ancestorId && !isset($visited[$ancestorId])) {
                if ($ancestorId === (int) $category->id) {
                    throw ValidationException::withMessages([
                        'parent_id' => ['A category cannot be moved under itself or one of its subcategories.'],
                    ]);
                }
                $visited[$ancestorId] = true;
                $ancestorId = (int) (Category::where('id', $ancestorId)->value('parent_id') ?? 0);
            }
        }

        $category->update($validated);
        CacheService::clearCategories();
        return response()->json($category);
    }

    public function deleteCategory($id)
    {
        $category = Category::findOrFail($id);

        if ($category->children()->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete a category that has subcategories. Move or delete the subcategories first.',
            ], 422);
        }

        if ($category->ads()->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete a category that still has linked advertisements. Reassign or remove those ads first.',
            ], 422);
        }

        $category->delete();
        CacheService::clearCategories();
        return response()->json(['message' => 'Category deleted']);
    }

    public function uploadCategoryImage(Request $request)
    {
        $request->validate([
            'image' => 'required|image|mimes:jpeg,png,jpg,webp|max:2048',
        ]);

        $file = $request->file('image');
        $extension = $file->extension() ?: 'jpg';
        $filename = time() . '_' . Str::slug(pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME)) . '.' . $extension;
        $path = $file->storeAs('categories', $filename, 'public');

        return response()->json([
            'url' => Storage::url($path),
            'path' => $path,
        ]);
    }

    // Locations Management
    public function locations(Request $request)
    {
        $locations = Location::where('is_active', true)
            ->whereNull('parent_id')
            ->with(['children' => function ($query) {
                $query->where('is_active', true)->orderBy('name');
            }])
            ->orderBy('name')
            ->get()
            ->map(function ($state) {
                return [
                    'id' => $state->id,
                    'name' => $state->name,
                    'slug' => $state->slug,
                    'lgas' => $state->children->map(function ($lga) {
                        return [
                            'id' => $lga->id,
                            'name' => $lga->name
                        ];
                    })
                ];
            });
        
        return response()->json(['data' => $locations]);
    }

    public function createLocation(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'slug' => 'required|string|max:255|unique:locations',
            'parent_id' => 'nullable|exists:locations,id',
        ]);

        $location = Location::create($validated);
        return response()->json($location, 201);
    }

    public function updateLocation(Request $request, $id)
    {
        $location = Location::findOrFail($id);
        
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'slug' => 'sometimes|string|max:255|unique:locations,slug,' . $id,
            'is_active' => 'sometimes|boolean',
        ]);

        $location->update($validated);
        return response()->json($location);
    }

    public function deleteLocation($id)
    {
        $location = Location::findOrFail($id);
        $location->delete();
        return response()->json(['message' => 'Location deleted']);
    }

    // Reports
    public function reports(Request $request)
    {
        $buildQuery = function (bool $applyStatusFilter = true) use ($request) {
            $query = DB::table('reports')
                ->leftJoin('users', 'reports.user_id', '=', 'users.id')
                ->leftJoin('ads', 'reports.ad_id', '=', 'ads.id')
                ->leftJoin('users as sellers', 'ads.user_id', '=', 'sellers.id')
                ->select(
                    'reports.*',
                    'users.name as reporter_name',
                    'users.email as reporter_email',
                    'users.avatar as reporter_avatar',
                    'ads.title as ad_title',
                    'ads.slug as ad_slug',
                    'ads.price as ad_price',
                    'ads.currency as ad_currency',
                    'ads.status as ad_status',
                    'sellers.name as seller_name',
                    DB::raw("(select url from ad_images where ad_images.ad_id = ads.id order by is_primary desc, sort_order asc limit 1) as ad_image")
                );

            if ($applyStatusFilter && $request->status && $request->status !== 'all') {
                $requestedStatus = $request->status === 'under_review' ? 'reviewed' : $request->status;
                $query->where('reports.status', $requestedStatus);
            }

            if ($request->search) {
                $search = $request->search;
                $query->where(function ($sub) use ($search) {
                    $sub->where('reports.reason', 'like', '%' . $search . '%')
                        ->orWhere('reports.description', 'like', '%' . $search . '%')
                        ->orWhere('ads.title', 'like', '%' . $search . '%')
                        ->orWhere('users.name', 'like', '%' . $search . '%')
                        ->orWhere('users.email', 'like', '%' . $search . '%');
                });
            }

            return $query;
        };

        $perPage = (int) ($request->per_page ?: 20);
        $perPage = max(5, min($perPage, 100));

        $reports = $buildQuery()->orderBy('reports.created_at', 'desc')->paginate($perPage);

        $reports->setCollection(
            $reports->getCollection()->map(function ($report) {
                $row = (array) $report;
                $row['reporter'] = $row['reporter_name'] ?? null;
                $row['ad'] = [
                    'id' => $row['ad_id'] ?? null,
                    'title' => $row['ad_title'] ?? null,
                    'slug' => $row['ad_slug'] ?? null,
                    'price' => $row['ad_price'] ?? null,
                    'currency' => $row['ad_currency'] ?? null,
                    'status' => $row['ad_status'] ?? null,
                    'image' => $row['ad_image'] ?? null,
                    'seller' => $row['seller_name'] ?? null,
                ];
                return $row;
            })
        );

        $rawCounts = $buildQuery(false)
            ->reorder()
            ->select('reports.status', DB::raw('COUNT(*) as aggregate'))
            ->groupBy('reports.status')
            ->pluck('aggregate', 'reports.status');

        $statusCounts = [
            'all' => (int) $rawCounts->sum(),
            'pending' => (int) ($rawCounts['pending'] ?? 0),
            'reviewed' => (int) ($rawCounts['reviewed'] ?? 0),
            'resolved' => (int) ($rawCounts['resolved'] ?? 0),
            'dismissed' => (int) ($rawCounts['dismissed'] ?? 0),
        ];

        return response()->json(array_merge($reports->toArray(), [
            'status_counts' => $statusCounts,
        ]));
    }

    public function resolveReport(Request $request, $id)
    {
        $this->updateReportStatus($request, $id, 'resolved');
        return response()->json(['message' => 'Report resolved']);
    }

    public function reviewReport(Request $request, $id)
    {
        $this->updateReportStatus($request, $id, 'reviewed');
        return response()->json(['message' => 'Report marked as under review']);
    }

    public function dismissReport(Request $request, $id)
    {
        $this->updateReportStatus($request, $id, 'dismissed');
        return response()->json(['message' => 'Report dismissed']);
    }

    protected function updateReportStatus(Request $request, $id, string $status): void
    {
        $exists = DB::table('reports')->where('id', $id)->exists();
        if (!$exists) {
            abort(404, 'Report not found.');
        }

        DB::table('reports')->where('id', $id)->update([
            'status' => $status,
            'reviewed_by' => $request->user()?->id,
            'reviewed_at' => now(),
            'updated_at' => now(),
        ]);
    }

    // Analytics
    public function analytics(Request $request)
    {
        $days = match($request->period) {
            '7days' => 7,
            '30days' => 30,
            '90days' => 90,
            'year' => 365,
            default => 7,
        };
        
        $adsByDay = Ad::select(DB::raw('DATE(created_at) as date'), DB::raw('COUNT(*) as count'))
            ->where('created_at', '>=', now()->subDays($days))
            ->groupBy('date')
            ->orderBy('date')
            ->get();

        $usersByDay = User::select(DB::raw('DATE(created_at) as date'), DB::raw('COUNT(*) as count'))
            ->where('created_at', '>=', now()->subDays($days))
            ->groupBy('date')
            ->orderBy('date')
            ->get();

        $categoryStats = Category::withCount('ads')
            ->orderBy('ads_count', 'desc')
            ->limit(10)
            ->get();

        // Transform data for frontend charts
        $userGrowth = $usersByDay->map(function($item) {
            return [
                'name' => Carbon::parse($item->date)->format('M d'),
                'users' => (int) $item->count
            ];
        })->toArray();

        $adsPosted = $adsByDay->map(function($item) {
            return [
                'name' => Carbon::parse($item->date)->format('M d'),
                'ads' => (int) $item->count
            ];
        })->toArray();

        $categoryColorsArr = ['#0ea5e9', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b', '#6366f1', '#64748b', '#f97316', '#a855f7', '#3b82f6'];
        $categoryDistribution = $categoryStats->map(function($cat, $index) use ($categoryColorsArr) {
            return [
                'name' => $cat->name,
                'value' => (int) $cat->ads_count,
                'color' => $categoryColorsArr[$index % count($categoryColorsArr)]
            ];
        })->toArray();

        // Ad status distribution
        $adStatusCounts = Ad::select('status', DB::raw('COUNT(*) as count'))
            ->groupBy('status')
            ->get();
        
        $statusColors = [
            'active' => '#10b981',
            'pending' => '#f59e0b',
            'rejected' => '#ef4444',
            'expired' => '#6b7280',
        ];
        
        $adStatus = $adStatusCounts->map(function($status) use ($statusColors) {
            return [
                'name' => ucfirst($status->status),
                'value' => (int) $status->count,
                'color' => $statusColors[$status->status] ?? '#64748b'
            ];
        })->toArray();

        return response()->json([
            'user_growth' => $userGrowth,
            'ads_posted' => $adsPosted,
            'category_distribution' => $categoryDistribution,
            'ad_status' => $adStatus,
        ]);
    }

    // Top States by Ad Posts with Categories
    public function statesAnalytics(Request $request)
    {
        $validated = $request->validate([
            'limit' => 'sometimes|integer|min:1|max:100',
            'sort_by' => 'sometimes|string|in:total_ads',
            'sort_order' => 'sometimes|string|in:asc,desc',
        ]);
        $limit = (int) ($validated['limit'] ?? 20);
        $sortBy = $validated['sort_by'] ?? 'total_ads';
        $sortOrder = $validated['sort_order'] ?? 'desc';

        $statesData = Ad::select('locations.name as state_name', 'locations.id as location_id')
            ->join('locations', 'ads.location_id', '=', 'locations.id')
            ->where('ads.status', 'active')
            ->groupBy('locations.id', 'locations.name')
            ->selectRaw('COUNT(ads.id) as total_ads')
            ->orderBy('total_ads', 'desc')
            ->limit($limit)
            ->get();

        $result = [];
        foreach ($statesData as $state) {
            $topCategories = Ad::select('categories.name', 'categories.id')
                ->join('categories', 'ads.category_id', '=', 'categories.id')
                ->where('ads.location_id', $state->location_id)
                ->where('ads.status', 'active')
                ->groupBy('categories.id', 'categories.name')
                ->selectRaw('COUNT(ads.id) as ad_count')
                ->orderBy('ad_count', 'desc')
                ->limit(3)
                ->pluck('name')
                ->toArray();

            $result[] = [
                'state' => $state->state_name,
                'total_ads' => (int) $state->total_ads,
                'top_categories' => $topCategories,
            ];
        }

        if ($sortBy === 'total_ads') {
            usort($result, function ($a, $b) use ($sortOrder) {
                return $sortOrder === 'desc' ? $b['total_ads'] - $a['total_ads'] : $a['total_ads'] - $b['total_ads'];
            });
        }

        return response()->json($result);
    }

    // Messages (Admin view)
    public function messages()
    {
        $messages = DB::table('conversations')
            ->join('users as sender', 'conversations.sender_id', '=', 'sender.id')
            ->join('users as receiver', 'conversations.receiver_id', '=', 'receiver.id')
            ->select('conversations.*', 'sender.name as sender_name', 'receiver.name as receiver_name')
            ->orderBy('conversations.updated_at', 'desc')
            ->paginate(20);

        return response()->json($messages);
    }

    // Broadcast
    public function broadcast(Request $request)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'message' => 'required|string',
            'recipient_type' => 'required|in:all,users,admins',
        ]);

        // Get users to notify
        $users = User::query();
        
        if ($validated['recipient_type'] === 'admins') {
            $users->where('role', 'admin');
        } elseif ($validated['recipient_type'] === 'users') {
            $users->where('role', 'user');
        }
        
        $recipients = $users->get();
        $count = 0;
        
        foreach ($recipients as $user) {
            NotificationService::send(
                $user->id,
                'broadcast',
                $validated['title'],
                $validated['message'],
                ['broadcast' => true],
                false
            );

            if ($user->role !== 'admin') {
                NotificationService::sendMarketingEmail($user, $validated['title'], $validated['message']);
            }

            $count++;
        }
        
        return response()->json([
            'success' => true,
            'message' => 'Broadcast sent successfully',
            'recipients' => $count,
        ]);
    }

    // Settings
    public function settings()
    {
        $settings = DB::table('settings')->pluck('value', 'key');
        return response()->json($settings);
    }

    public function updateSettings(Request $request)
    {
        $validated = $request->validate([
            'auto_approval_enabled' => 'sometimes|boolean',
            'approval_duration_minutes' => 'sometimes|integer|min:0|max:1440',
            'max_images_per_ad' => 'sometimes|integer|min:1|max:50',
            'ad_expiration_days' => 'sometimes|integer|min:1|max:365',
        ]);

        DB::transaction(function () use ($validated) {
            foreach ($validated as $key => $value) {
                if (is_bool($value)) {
                    $value = $value ? '1' : '0';
                }

                DB::table('settings')->updateOrInsert(
                    ['key' => $key],
                    ['value' => $value, 'updated_at' => now()]
                );
            }
        });

        $settings = DB::table('settings')->pluck('value', 'key');

        return response()->json([
            'message' => 'Settings updated',
            'settings' => $settings,
        ]);
    }

    // Admin Notifications - Get recent admin-relevant notifications
    public function notifications(Request $request)
    {
        // Get notifications from admin_notifications table (only pending ads and reports)
        $notifications = \App\Models\AdminNotification::orderBy('created_at', 'desc')
            ->limit(20)
            ->get()
            ->map(function($notification) {
                return [
                    'id' => $notification->id,
                    'type' => $notification->type,
                    'title' => $notification->title,
                    'message' => $notification->message,
                    'is_read' => $notification->is_read,
                    'created_at' => $notification->created_at->toISOString(),
                    'data' => [
                        'reference_type' => $notification->reference_type,
                        'reference_id' => $notification->reference_id,
                    ],
                ];
            });
        
        // Get pending ads count for badge
        $pendingAdsCount = \App\Models\AdminNotification::where('type', 'new_ad_pending')
            ->where('is_read', false)
            ->count();

        $unreadCount = \App\Models\AdminNotification::where('is_read', false)->count();
        
        return response()->json([
            'data' => $notifications,
            'pending_ads_count' => $pendingAdsCount,
            'unread_count' => $unreadCount,
        ]);
    }
    
    // Mark admin notification as read
    public function markNotificationRead($id)
    {
        $notification = \App\Models\AdminNotification::findOrFail($id);
        $notification->update(['is_read' => true]);
        
        return response()->json(['success' => true]);
    }

    public function markAllNotificationsRead()
    {
        \App\Models\AdminNotification::where('is_read', false)->update(['is_read' => true]);

        return response()->json(['success' => true]);
    }

    // Verification Management
    public function verifications(Request $request)
    {
        $query = UserVerification::with(['user', 'verifiedBy']);

        if ($request->type) {
            $query->where('type', $request->type);
        }

        if ($request->status) {
            $query->where('status', $request->status);
        }

        $verifications = $query->orderBy('created_at', 'desc')
            ->paginate($request->input('per_page', 20));

        return response()->json($verifications);
    }

    public function verificationDetail($id)
    {
        $verification = UserVerification::with(['user', 'verifiedBy'])->findOrFail($id);
        return response()->json($verification);
    }

    public function approveVerification(Request $request, $id)
    {
        $verification = UserVerification::findOrFail($id);

        if ($verification->status !== 'pending') {
            return response()->json(['message' => 'Verification is not pending'], 400);
        }

        $admin = $request->user();
        $verification->approve($admin->id);

        $verification->user->refresh();
        if ($verification->user->verification_progress['is_full_verified_seller']) {
            $verification->user->update([
                'is_verified_seller' => true,
                'seller_verified_at' => now(),
            ]);
            NotificationService::sellerBadgeActivated($verification->user);
        }

        NotificationService::send(
            $verification->user_id,
            'verification_approved',
            'Verification Approved âœ…',
            "Your {$verification->type} verification has been approved!",
            ['type' => $verification->type]
        );

        AuditService::verificationApproved($verification->id, $admin->id, $verification->user_id, $verification->type);
        \App\Services\CacheService::forgetSellerAdDetailCaches((int) $verification->user_id);

        return response()->json(['message' => 'Verification approved', 'verification' => $verification]);
    }

    public function rejectVerification(Request $request, $id)
    {
        $request->validate(['reason' => 'required|string']);

        $verification = UserVerification::findOrFail($id);

        if ($verification->status !== 'pending') {
            return response()->json(['message' => 'Verification is not pending'], 400);
        }

        $admin = $request->user();
        $verification->reject($request->reason, $admin->id);

        $verification->user->update([
            'is_verified_seller' => false,
            'seller_verified_at' => null,
        ]);

        NotificationService::send(
            $verification->user_id,
            'verification_rejected',
            'Verification Rejected âŒ',
            "Your {$verification->type} verification was not approved. Reason: {$request->reason}",
            ['type' => $verification->type, 'reason' => $request->reason]
        );

        AuditService::verificationRejected($verification->id, $admin->id, $verification->user_id, $verification->type, $request->reason);
        \App\Services\CacheService::forgetSellerAdDetailCaches((int) $verification->user_id);

        return response()->json(['message' => 'Verification rejected', 'verification' => $verification]);
    }

    public function verificationStats(Request $request)
    {
        $stats = [
            'total' => UserVerification::count(),
            'pending' => UserVerification::where('status', 'pending')->count(),
            'approved' => UserVerification::where('status', 'approved')->count(),
            'rejected' => UserVerification::where('status', 'rejected')->count(),
            'by_type' => UserVerification::selectRaw('type, COUNT(*) as count')
                ->groupBy('type')
                ->pluck('count', 'type'),
            'pending_by_type' => UserVerification::where('status', 'pending')
                ->selectRaw('type, COUNT(*) as count')
                ->groupBy('type')
                ->pluck('count', 'type'),
        ];

        return response()->json($stats);
    }

    public function revokeVerification(Request $request, $id)
    {
        $request->validate(['reason' => 'nullable|string|max:500']);
        $verification = UserVerification::with('user')->findOrFail($id);
        $admin = $request->user();

        if ($verification->status !== 'approved') {
            return response()->json(['message' => 'Only approved verifications can be revoked'], 400);
        }

        $verification->update([
            'status' => 'revoked',
            'rejection_reason' => $request->reason ?: 'Revoked by administrator',
            'verified_by' => $admin->id,
        ]);

        $user = $verification->user;
        if ($user) {
            $user->refresh();
            $isFull = (bool) (($user->verification_progress['is_full_verified_seller'] ?? false));
            if (!$isFull || $verification->type === 'identity') {
                $user->update([
                    'is_verified_seller' => $isFull && $verification->type !== 'identity',
                    'seller_verified_at' => ($isFull && $verification->type !== 'identity') ? $user->seller_verified_at : null,
                ]);
            }

            \App\Models\SellerBadgeAction::create([
                'user_id' => $user->id,
                'badge_type' => 'verified_seller',
                'action' => 'revoked',
                'admin_id' => $admin->id,
                'reason' => $request->reason ?: 'Revoked by administrator',
                'metadata' => [
                    'verification_id' => $verification->id,
                    'verification_type' => $verification->type,
                ],
            ]);

            NotificationService::send(
                $user->id,
                'verification_revoked',
                'Verification Revoked',
                'Your ' . $verification->type . ' verification was revoked by an administrator.' . ($request->reason ? ' Reason: ' . $request->reason : ''),
                ['type' => $verification->type, 'reason' => $request->reason]
            );
        }

        AuditService::log(
            'verification_revoked',
            "Admin #{$admin->id} revoked {$verification->type} verification #{$verification->id} for user #{$verification->user_id}",
            $admin->id,
            ['reference_type' => 'verification', 'reference_id' => $verification->id, 'user_id' => $verification->user_id, 'type' => $verification->type, 'reason' => $request->reason]
        );
        \App\Services\CacheService::forgetSellerAdDetailCaches((int) $verification->user_id);

        return response()->json(['message' => 'Verification revoked', 'verification' => $verification->fresh()]);
    }

    public function topSellerStats(Request $request)
    {
        $base = User::query()->where('role', '!=', 'admin');

        $eligibleBase = (clone $base)->eligibleForTopSeller();
        $eligibleIds = (clone $eligibleBase)->select('users.id');

        $totalTopSellers = (clone $base)->where('is_top_seller', true)->count();
        $eligibleWithoutBadge = (clone $base)->where('is_top_seller', false)->whereIn('users.id', $eligibleIds)->count();
        $noLongerQualifyButStillHaveBadge = (clone $base)->where('is_top_seller', true)->whereNotIn('users.id', $eligibleIds)->count();

        return response()->json([
            'total_top_sellers' => $totalTopSellers,
            'eligible_without_badge' => $eligibleWithoutBadge,
            'sellers_requiring_review' => $eligibleWithoutBadge,
            'no_longer_qualify_but_still_have_badge' => $noLongerQualifyButStillHaveBadge,
        ]);
    }

    public function topSellerCandidates(Request $request)
    {
        $perPage = min((int) $request->input('per_page', 20), 100);
        $query = User::query()->where('role', '!=', 'admin');

        if ($request->search) {
            $s = $request->search;
            $query->where(function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")
                  ->orWhere('email', 'like', "%{$s}%")
                  ->orWhere('phone', 'like', "%{$s}%");
            });
        }

        if ($request->filter === 'qualified') {
            $query->where('is_top_seller', true);
        } elseif ($request->filter === 'eligible') {
            $query->where('is_top_seller', false);
        }

        $users = $query->latest()->paginate($perPage);

        $users->getCollection()->transform(function ($user) {
            $metrics = $user->topSellerMetrics();
            return [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone,
                'is_top_seller' => (bool) $user->is_top_seller,
                'top_seller_since' => $user->top_seller_since,
                'is_verified_seller' => (bool) $user->is_verified_seller,
                'status' => $user->status,
                'metrics' => $metrics,
            ];
        });

        return response()->json($users);
    }

    public function topSellerEvaluate(Request $request, $id)
    {
        $user = User::findOrFail($id);
        $metrics = $user->topSellerMetrics();

        if ($user->is_top_seller && !$metrics['eligible']) {
            DB::transaction(function () use ($user, $request, $metrics) {
                $user->update(['is_top_seller' => false, 'top_seller_since' => null]);
                \App\Models\SellerBadgeAction::create([
                    'user_id' => $user->id,
                    'badge_type' => 'top_seller',
                    'action' => 'disqualified',
                    'admin_id' => $request->user()?->id,
                    'reason' => 'No longer meets Top Seller criteria',
                    'metadata' => $metrics,
                ]);
            });

            // Invalidate after successful commit so feeds/details never serve stale Top Seller status.
            \App\Services\CacheService::invalidateTopSellerStatusCaches((int) $user->id);
            $metrics = $user->fresh()->topSellerMetrics();
        }

        return response()->json(['user_id' => $user->id, 'is_top_seller' => (bool) $user->fresh()->is_top_seller, 'metrics' => $metrics]);
    }

    public function grantTopSeller(Request $request, $id)
    {
        $user = User::findOrFail($id);
        $admin = $request->user();
        $metrics = $user->topSellerMetrics();

        if (!$metrics['eligible']) {
            return response()->json([
                'message' => 'Seller does not meet Top Seller eligibility criteria.',
                'metrics' => $metrics,
            ], 422);
        }

        $changed = false;
        if (!$user->is_top_seller) {
            DB::transaction(function () use ($user, $admin, $request, $metrics) {
                $user->update([
                    'is_top_seller' => true,
                    'top_seller_since' => now(),
                ]);

                \App\Models\SellerBadgeAction::create([
                    'user_id' => $user->id,
                    'badge_type' => 'top_seller',
                    'action' => 'qualified',
                    'admin_id' => $admin->id,
                    'reason' => $request->input('reason'),
                    'metadata' => $metrics,
                ]);

                AuditService::log(
                    'top_seller_granted',
                    "Admin #{$admin->id} granted Top Seller badge to user #{$user->id}",
                    $admin->id,
                    ['reference_type' => 'user', 'reference_id' => $user->id, 'metrics' => $metrics]
                );
            });

            // Invalidate after successful commit so feeds/details never serve stale Top Seller status.
            \App\Services\CacheService::invalidateTopSellerStatusCaches((int) $user->id);
            $changed = true;
        }

        return response()->json(['message' => 'Top Seller badge granted', 'is_top_seller' => true, 'metrics' => $user->fresh()->topSellerMetrics()]);
    }

    public function revokeTopSeller(Request $request, $id)
    {
        $request->validate(['reason' => 'nullable|string|max:500']);
        $user = User::findOrFail($id);
        $admin = $request->user();

        if ($user->is_top_seller) {
            $metrics = $user->topSellerMetrics();

            DB::transaction(function () use ($user, $admin, $request, $metrics) {
                $user->update([
                    'is_top_seller' => false,
                    'top_seller_since' => null,
                ]);

                \App\Models\SellerBadgeAction::create([
                    'user_id' => $user->id,
                    'badge_type' => 'top_seller',
                    'action' => 'revoked',
                    'admin_id' => $admin->id,
                    'reason' => $request->reason ?: 'Revoked by administrator',
                    'metadata' => $metrics,
                ]);

                AuditService::log(
                    'top_seller_revoked',
                    "Admin #{$admin->id} revoked Top Seller badge for user #{$user->id}",
                    $admin->id,
                    ['reference_type' => 'user', 'reference_id' => $user->id, 'reason' => $request->reason]
                );
            });

            // Invalidate after successful commit so feeds/details never serve stale Top Seller status.
            \App\Services\CacheService::invalidateTopSellerStatusCaches((int) $user->id);
        }

        return response()->json(['message' => 'Top Seller badge revoked', 'is_top_seller' => false]);
    }

    public function topSellerHistory($id)
    {
        $user = User::findOrFail($id);
        $history = \App\Models\SellerBadgeAction::where('user_id', $user->id)
            ->where('badge_type', 'top_seller')
            ->with('admin:id,name,email')
            ->latest()
            ->limit(100)
            ->get();

        return response()->json([
            'user_id' => $user->id,
            'is_top_seller' => (bool) $user->is_top_seller,
            'metrics' => $user->topSellerMetrics(),
            'history' => $history,
        ]);
    }

    public function moderationReasons()
    {
        return response()->json(['data' => \App\Support\AdModerationReasons::all()]);
    }

    public function appeals(Request $request)
    {
        $query = \App\Models\AdAppeal::with(['ad.images', 'ad.user', 'user', 'moderationAction', 'reviewer'])
            ->orderBy('created_at', 'desc');

        if ($request->status && $request->status !== 'all') {
            $query->where('status', $request->status);
        }
        if ($request->search) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->whereHas('ad', function ($adQ) use ($search) {
                    $adQ->where('title', 'like', '%' . $search . '%');
                })->orWhereHas('user', function ($uQ) use ($search) {
                    $uQ->where('name', 'like', '%' . $search . '%')->orWhere('email', 'like', '%' . $search . '%');
                });
            });
        }

        $perPage = max(5, min((int) ($request->per_page ?: 20), 100));
        $appeals = $query->paginate($perPage);

        $rawCounts = \App\Models\AdAppeal::query()
            ->selectRaw("COUNT(*) as total")
            ->selectRaw("SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) as pending_review")
            ->selectRaw("SUM(CASE WHEN status = 'under_review' THEN 1 ELSE 0 END) as under_review")
            ->selectRaw("SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved")
            ->selectRaw("SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected")
            ->first();

        $counts = [
            'all' => (int) ($rawCounts->total ?? 0),
            'pending_review' => (int) ($rawCounts->pending_review ?? 0),
            'under_review' => (int) ($rawCounts->under_review ?? 0),
            'approved' => (int) ($rawCounts->approved ?? 0),
            'rejected' => (int) ($rawCounts->rejected ?? 0),
        ];

        return response()->json(array_merge($appeals->toArray(), ['status_counts' => $counts]));
    }

    public function showAppeal($id)
    {
        $appeal = \App\Models\AdAppeal::with(['ad.images', 'ad.user', 'ad.category', 'ad.moderationActions.admin', 'user', 'moderationAction.admin', 'reviewer'])
            ->findOrFail($id);
        return response()->json(['data' => $appeal]);
    }

    public function reviewAppeal(Request $request, $id)
    {
        $validated = $request->validate([
            'status' => 'required|in:under_review,approved,rejected',
            'admin_response' => 'nullable|string|max:2000',
            'restore_ad' => 'sometimes|boolean',
        ]);

        $appeal = \App\Models\AdAppeal::with(['ad.user', 'ad.category'])->findOrFail($id);
        $admin = $request->user();
        $adminResponse = trim((string) ($validated['admin_response'] ?? ''));

        if ($appeal->status === 'approved' || $appeal->status === 'rejected') {
            return response()->json(['success' => false, 'message' => 'This appeal has already been resolved.'], 422);
        }

        DB::transaction(function () use ($appeal, $validated, $admin, $adminResponse) {
            $appeal->update([
                'status' => $validated['status'],
                'admin_response' => $adminResponse !== '' ? $adminResponse : null,
                'reviewed_by_admin_id' => $admin->id,
                'reviewed_at' => now(),
            ]);

            \App\Models\AdModerationAction::create([
                'ad_id' => $appeal->ad_id,
                'admin_id' => $admin->id,
                'action_type' => 'appeal_' . $validated['status'],
                'reason_primary' => $appeal->ad?->removal_reason_primary,
                'explanation' => $adminResponse !== '' ? $adminResponse : null,
                'previous_status' => $appeal->ad?->status,
                'new_status' => $appeal->ad?->status,
                'metadata' => [
                    'appeal_id' => $appeal->id,
                    'appeal_status' => $validated['status'],
                ],
            ]);

            // Only restore when explicitly requested and admin approved.
            if ($validated['status'] === 'approved' && !empty($validated['restore_ad']) && $appeal->ad) {
                $ad = $appeal->ad;
                $previous = $ad->previous_status_before_removal ?: 'pending';
                // Restored ads go to pending for moderation safety unless previously active and admin chose restore.
                $newStatus = 'pending';
                $ad->update([
                    'status' => $newStatus,
                    'rejection_reason' => null,
                ]);
                \App\Models\AdModerationAction::create([
                    'ad_id' => $ad->id,
                    'admin_id' => $admin->id,
                    'action_type' => 'restored_for_review',
                    'reason_primary' => $ad->removal_reason_primary,
                    'explanation' => 'Restored after appeal approval. Requires moderation review before going live.',
                    'previous_status' => 'removed',
                    'new_status' => $newStatus,
                    'metadata' => ['appeal_id' => $appeal->id, 'previous_status_before_removal' => $previous],
                ]);
            }
        });

        $freshAppeal = $appeal->fresh(['ad.user', 'user', 'reviewer']);

        try {
            NotificationService::adAppealDecision($freshAppeal);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Appeal decision notification failed', ['appeal_id' => $appeal->id, 'error' => $e->getMessage()]);
        }

        return response()->json(['success' => true, 'message' => 'Appeal updated.', 'data' => $freshAppeal]);
    }

}
