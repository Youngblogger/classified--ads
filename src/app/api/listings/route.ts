import { NextRequest, NextResponse } from 'next/server';
import { listingLogger } from '@/lib/logger';
import { RateLimiter, getClientIp } from '@/lib/rate-limiter';

const listingLimiter = new RateLimiter({ windowMs: 60000, max: 60 });

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rateCheck = await listingLimiter.check(ip);
    if (!rateCheck.success) {
      return NextResponse.json(
        { error: listingLimiter.getMessage() },
        { status: listingLimiter.getStatusCode(), headers: { 'Retry-After': String(Math.ceil((rateCheck.resetTime - Date.now()) / 1000)) } }
      );
    }

    const incoming = new URL(request.url);
    const slug = incoming.searchParams.get('slug');
    const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000/api').replace(/\/$/, '');
    const laravelUrl = slug
      ? `${apiUrl}/ads/${encodeURIComponent(slug)}`
      : `${apiUrl}/ads?${incoming.searchParams.toString()}`;

    const upstream = await fetch(laravelUrl, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const text = await upstream.text();
    const body = text ? JSON.parse(text) : {};

    if (!upstream.ok) {
      return NextResponse.json(body, { status: upstream.status });
    }
    return NextResponse.json(body);
  } catch (e) {
    listingLogger.error('Listings API proxy error', { error: (e as Error)?.message });
    return NextResponse.json({ data: [], meta: null }, { status: 502 });
  }
}
