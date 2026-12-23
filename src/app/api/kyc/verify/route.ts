import { NextRequest, NextResponse } from 'next/server';
import { RateLimiter, getClientIp } from '@/lib/rate-limiter';
import { fetchLaravel } from '@/lib/laravel-proxy';

const kycVerifyLimiter = new RateLimiter({ windowMs: 3600000, max: 10 });

export const dynamic = 'force-dynamic';

/**
 * Legacy KYC self-verification endpoint is now backed by Laravel verification records.
 * Approval is performed by Laravel admin review, never by self-asserted client approval.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rateCheck = await kycVerifyLimiter.check(ip);
  if (!rateCheck.success) {
    return NextResponse.json(
      { error: kycVerifyLimiter.getMessage() },
      { status: kycVerifyLimiter.getStatusCode(), headers: { 'Retry-After': String(Math.ceil((rateCheck.resetTime - Date.now()) / 1000)) } }
    );
  }

  let verificationId: any;
  try {
    ({ verificationId } = await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!verificationId) {
    return NextResponse.json({ error: 'Missing verificationId' }, { status: 400 });
  }

  const result = await fetchLaravel(request, '/verifications', { method: 'GET' });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.data?.message || 'Unauthorized' },
      { status: result.status },
    );
  }

  const verifications = result.data || {};
  const candidates = [
    verifications.identity?.verification,
    verifications.phone?.verification,
    verifications.email?.verification,
  ].filter(Boolean);

  const verification = candidates.find((v: any) => String(v.id) === String(verificationId));
  if (!verification) {
    return NextResponse.json({ error: 'Verification request not found' }, { status: 404 });
  }

  const status = String(verification.status || 'pending').toLowerCase();
  const isApproved = status === 'approved' || status === 'verified';

  return NextResponse.json({
    success: true,
    data: {
      status: isApproved ? 'verified' : status === 'rejected' ? 'rejected' : 'pending',
      fraud_score: verification.fraud_score ?? null,
      signals: [],
      message: isApproved
        ? 'Identity verified successfully.'
        : status === 'rejected'
          ? 'Verification was rejected by an administrator.'
          : 'Verification is pending administrator review.',
    },
  });
}
