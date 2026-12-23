import { NextRequest, NextResponse } from 'next/server';
import { normalizeAds } from '@/lib/normalize-ad';
import { RateLimiter, getClientIp } from '@/lib/rate-limiter';
import { proxyToLaravel } from '@/lib/laravel-proxy';

const searchLimiter = new RateLimiter({ windowMs: 60000, max: 30 });

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rateCheck = await searchLimiter.check(ip);
  if (!rateCheck.success) {
    return NextResponse.json(
      { error: searchLimiter.getMessage() },
      { status: searchLimiter.getStatusCode(), headers: { 'Retry-After': String(Math.ceil((rateCheck.resetTime - Date.now()) / 1000)) } }
    );
  }

  const page = Math.max(1, parseInt(request.nextUrl.searchParams.get('page') || '1', 10));
  const perPage = Math.min(50, Math.max(1, parseInt(request.nextUrl.searchParams.get('per_page') || '20', 10)));

  return proxyToLaravel(request, '/search', {
    method: 'GET',
    transform: (payload) => {
      if (payload?.error) {
        return { data: [], meta: { total: 0, current_page: page, per_page: perPage, last_page: 0 }, error: payload.error };
      }
      const rows = payload?.data || [];
      const items = normalizeAds(rows);
      const total = payload?.meta?.total ?? items.length;
      const offset = (page - 1) * perPage;
      return {
        data: items,
        meta: {
          total,
          current_page: page,
          per_page: perPage,
          last_page: Math.ceil(total / perPage) || 1,
          from: offset + 1,
          to: Math.min(offset + perPage, total),
          engine: payload?.meta?.engine || 'laravel-mysql',
        },
      };
    },
  });
}
