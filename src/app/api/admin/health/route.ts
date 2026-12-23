import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '');
  const res = await fetch(`${apiUrl}/health`, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  return NextResponse.json({ data: { ...data, status: 'ok' }, status: 'ok' }, { status: res.status });
}
