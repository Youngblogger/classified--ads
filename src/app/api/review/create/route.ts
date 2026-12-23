import { NextRequest, NextResponse } from 'next/server';
import { proxyToLaravel } from '@/lib/laravel-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 422 });
  }

  const { seller_id, listing_id, ad_id, rating, comment } = body || {};
  const resolvedAdId = listing_id || ad_id;

  if (!resolvedAdId) {
    return NextResponse.json({ error: 'Missing required field: listing_id or ad_id' }, { status: 422 });
  }
  if (rating === undefined || rating === null) {
    return NextResponse.json({ error: 'Missing required field: rating' }, { status: 422 });
  }
  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return NextResponse.json({ error: 'Rating must be an integer between 1 and 5' }, { status: 422 });
  }

  // Laravel owns user IDs and derives the target seller from the ad's owner.
  const payload: Record<string, any> = {
    ad_id: resolvedAdId,
    rating: numericRating,
    comment: comment?.trim() || null,
  };
  if (seller_id !== undefined && seller_id !== null) {
    payload.user_id = seller_id;
  }

  return proxyToLaravel(request, '/reviews', {
    method: 'POST',
    body: payload,
    transform: (result) => ({
      success: true,
      data: result?.review || result?.data || result,
      message: 'Review submitted successfully',
    }),
  });
}
