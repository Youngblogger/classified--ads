import { NextRequest, NextResponse } from 'next/server';
import { fetchLaravel, proxyToLaravel } from '@/lib/laravel-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { follower_id, following_id } = body || {};
  if (!follower_id || !following_id) {
    return NextResponse.json({ error: 'follower_id and following_id are required' }, { status: 400 });
  }

  if (String(follower_id) === String(following_id)) {
    return NextResponse.json({ error: 'Cannot follow yourself' }, { status: 400 });
  }

  // Determine current follow state from Laravel, then toggle via Laravel follow/unfollow.
  const check = await fetchLaravel(
    request,
    '/follow/check',
    { method: 'GET', searchParams: new URLSearchParams({ following_id: String(following_id) }) },
  );

  if (!check.ok) return NextResponse.json(check.data, { status: check.status });

  const isFollowing = Boolean(check.data?.is_following);

  const result = await proxyToLaravel(request, isFollowing ? '/unfollow' : '/follow', {
    method: isFollowing ? 'DELETE' : 'POST',
    body: { following_id },
    searchParams: new URLSearchParams({ following_id: String(following_id) }),
    transform: (payload) => ({ status: payload?.is_following ? 'followed' : 'unfollowed', ...payload }),
  });

  return result;
}
