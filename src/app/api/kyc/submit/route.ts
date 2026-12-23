import { NextRequest, NextResponse } from 'next/server';
import { RateLimiter, getClientIp } from '@/lib/rate-limiter';
import { proxyToLaravel } from '@/lib/laravel-proxy';

const kycSubmitLimiter = new RateLimiter({ windowMs: 3600000, max: 5 });

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rateCheck = await kycSubmitLimiter.check(ip);
  if (!rateCheck.success) {
    return NextResponse.json(
      { error: kycSubmitLimiter.getMessage() },
      { status: kycSubmitLimiter.getStatusCode(), headers: { 'Retry-After': String(Math.ceil((rateCheck.resetTime - Date.now()) / 1000)) } }
    );
  }

  try {
    const formData = await request.formData();
    const rawType = String(formData.get('document_type') || '');
    const validTypes = ['nin', 'voters_card', 'drivers_license', 'passport'];
    if (!validTypes.includes(rawType)) {
      return NextResponse.json({ error: 'Invalid document type' }, { status: 400 });
    }

    // Laravel validation uses driver_license; accept the legacy drivers_license spelling.
    const documentType = rawType === 'drivers_license' ? 'driver_license' : rawType;
    formData.set('document_type', documentType);

    return await proxyToLaravel(request, '/verifications/identity', {
      method: 'POST',
      body: formData,
      transform: (result) => ({
        success: result?.success !== false,
        data: {
          id: result?.verification?.id ?? null,
          status: result?.verification?.status ?? 'pending',
          message: result?.message || 'Verification document submitted successfully. Processing...',
        },
      }),
    });
  } catch (error: any) {
    console.error('[KYC Submit] Error:', error);
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }
}
