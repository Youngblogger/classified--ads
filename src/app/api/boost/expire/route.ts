import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  // Boost expiration is handled by the Laravel scheduled command `boosts:expire`.
  // This endpoint is retained for backward compatibility and simply reports success.
  return NextResponse.json({ success: true, message: 'Boost expiration is handled by Laravel scheduler' });
}
