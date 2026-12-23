import { NextRequest, NextResponse } from 'next/server';
import { fetchLaravel } from '@/lib/laravel-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const id = encodeURIComponent(params.id);
  const result = await fetchLaravel(request, `/sellers/${id}/profile`, { method: 'GET' });

  if (!result.ok || !result.data?.seller) {
    return NextResponse.json({ error: 'User not found' }, { status: result.status === 404 ? 404 : 502 });
  }

  const { seller, rating, ads_count } = result.data;
  const accountAgeDays = seller.created_at
    ? Math.max(0, Math.floor((Date.now() - new Date(seller.created_at).getTime()) / (1000 * 60 * 60 * 24)))
    : 0;
  const average = rating?.average_rating ?? 0;
  const reviewCount = rating?.total_reviews ?? 0;
  // Simple Laravel-data trust score: verification + rating + review history + account age + activity.
  const trustScore = Math.min(100, Math.round(
    (seller.verified ? 30 : 0) +
    (average / 5) * 30 +
    Math.min(reviewCount, 20) +
    Math.min(accountAgeDays / 30, 10) +
    Math.min(ads_count ?? 0, 10),
  ));

  return NextResponse.json({
    success: true,
    data: {
      user_id: seller.id,
      full_name: seller.name,
      username: seller.review_display_name || seller.name,
      avatar_url: seller.avatar_url || seller.google_avatar || seller.facebook_avatar || null,
      is_verified: Boolean(seller.verified),
      trust_score: trustScore,
      rating_avg: average,
      review_count: reviewCount,
      completed_transactions: 0,
      response_rate: 0,
      account_age_days: accountAgeDays,
    },
  });
}
