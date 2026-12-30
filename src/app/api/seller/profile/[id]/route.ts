import { NextRequest, NextResponse } from 'next/server';
import { fetchLaravel } from '@/lib/laravel-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const id = encodeURIComponent(params.id);
  const [profileResult, reviewsResult] = await Promise.all([
    fetchLaravel(request, `/sellers/${id}/profile`, { method: 'GET' }),
    fetchLaravel(request, `/sellers/${id}/reviews`, { method: 'GET', searchParams: new URLSearchParams({ per_page: '50' }) }),
  ]);

  if (!profileResult.ok || !profileResult.data?.seller) {
    return NextResponse.json({ error: 'Seller not found' }, { status: profileResult.status === 404 ? 404 : 502 });
  }

  const { seller, rating, ads_count, member_since } = profileResult.data;
  const reviews = Array.isArray(reviewsResult.data?.data) ? reviewsResult.data.data : [];
  const accountAgeDays = seller.created_at
    ? Math.max(0, Math.floor((Date.now() - new Date(seller.created_at).getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  return NextResponse.json({
    success: true,
    data: {
      seller: {
        id: seller.id,
        full_name: seller.name,
        name: seller.review_display_name || seller.name,
        review_display_name: seller.review_display_name || '',
        username: seller.review_display_name || seller.name,
        avatar_url: seller.avatar_url || seller.google_avatar || seller.facebook_avatar || null,
        phone: seller.phone,
        created_at: seller.created_at,
        member_since,
      },
      trust: {
        is_verified: Boolean(seller.verified),
        rating_avg: rating?.average_rating ?? 0,
        review_count: rating?.total_reviews ?? 0,
        completed_transactions: 0,
        response_rate: 0,
        account_age_days: accountAgeDays,
      },
      reviews: reviews.map((r: any) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        buyer: r.reviewer ? {
          id: r.reviewer.id,
          full_name: r.reviewer.name,
          review_display_name: r.reviewer.review_display_name || '',
          username: r.reviewer.review_display_name || r.reviewer.name,
          avatar_url: r.reviewer.full_avatar_url || r.reviewer.avatar_url || null,
        } : null,
        created_at: r.created_at,
      })),
      active_listings: ads_count ?? 0,
    },
  });
}
