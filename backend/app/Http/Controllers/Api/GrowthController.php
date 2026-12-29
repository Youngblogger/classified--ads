<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ad;
use App\Services\SavedAdService;
use App\Services\RecentlyViewedService;
use App\Services\ShareService;
use Illuminate\Http\Request;

class GrowthController extends Controller
{
    public function trackClick(Request $request, int $id)
    {
        $ad = Ad::find($id);
        if (!$ad) {
            return response()->json(['error' => 'Ad not found'], 404);
        }

        $validated = $request->validate([
            'type' => 'required|in:phone,whatsapp',
        ]);

        if ($validated['type'] === 'whatsapp') {
            $ad->increment('whatsapp_clicks');
        } else {
            $ad->increment('clicks_count');
        }

        return response()->json(['success' => true]);
    }

    public function getShareLink(int $id, ShareService $shareService)
    {
        $ad = Ad::where('id', $id)->where('status', 'active')->first();

        if (!$ad) {
            return response()->json(['error' => 'Ad not found'], 404);
        }

        $shareData = $shareService->generateShareLink($ad);

        return response()->json([
            'data' => [
                'url' => $shareData['trackable_url'],
                'direct_url' => $shareData['direct_url'],
                'title' => $shareData['title'],
                'description' => $shareData['description'],
                'platforms' => [
                    'whatsapp' => $shareService->generateWhatsAppLink($ad),
                    'facebook' => $shareService->generateFacebookLink($ad),
                    'twitter' => $shareService->generateTwitterLink($ad),
                ],
            ],
        ]);
    }

    public function saveAd(Request $request, int $id, SavedAdService $savedAdService)
    {
        $result = $savedAdService->saveAd($request->user()->id, $id);

        if (!$result['success']) {
            $status = $result['code'] === 'already_saved' ? 409 : 404;

            return response()->json([
                'success' => false,
                'error' => $result['error'],
                'already_saved' => $result['already_saved'] ?? false,
            ], $status);
        }

        return response()->json([
            'success' => true,
            'message' => 'Ad saved successfully',
        ]);
    }

    public function unsaveAd(Request $request, int $id, SavedAdService $savedAdService)
    {
        $result = $savedAdService->unsaveAd($request->user()->id, $id);

        if (!$result['success']) {
            return response()->json(['error' => $result['error']], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Ad removed from saved',
        ]);
    }

    public function getSavedAds(Request $request, SavedAdService $savedAdService)
    {
        $limit = $request->input('limit', 20);
        $page = $request->input('page', 1);

        $result = $savedAdService->getSavedAds($request->user()->id, $limit, $page);

        return response()->json($result);
    }

    public function checkSavedStatus(Request $request, int $id, SavedAdService $savedAdService)
    {
        $isSaved = $savedAdService->isSaved($request->user()->id, $id);

        return response()->json(['data' => ['is_saved' => $isSaved]]);
    }

    public function getRecentlyViewed(Request $request, RecentlyViewedService $recentlyViewedService)
    {
        $limit = $request->input('limit', 10);

        $ads = $recentlyViewedService->getRecentlyViewed($request->user()->id, $limit);

        return response()->json([
            'data' => $ads,
        ]);
    }

    public function clearRecentlyViewed(Request $request, RecentlyViewedService $recentlyViewedService)
    {
        $recentlyViewedService->clearHistory($request->user()->id);

        return response()->json(['message' => 'Recently viewed cleared']);
    }
}
