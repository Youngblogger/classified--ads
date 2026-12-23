import { NextRequest, NextResponse } from 'next/server';
import { fetchLaravel } from '@/lib/laravel-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const [statusResult, verificationsResult, meResult] = await Promise.all([
    fetchLaravel(request, '/verifications/status', { method: 'GET' }),
    fetchLaravel(request, '/verifications', { method: 'GET' }),
    fetchLaravel(request, '/auth/me', { method: 'GET' }),
  ]);

  if (!statusResult.ok) {
    return NextResponse.json(
      { error: statusResult.data?.message || 'Unauthorized' },
      { status: statusResult.status },
    );
  }

  const status = statusResult.data || {};
  const verifications = verificationsResult.data || {};
  const identity = verifications.identity?.verification || null;
  const isVerified = Boolean(
    status.is_verified_seller || status.is_identity_verified || status.is_verified_business,
  );
  const badgesCount = (status.badges || []).length;

  return NextResponse.json({
    success: true,
    data: {
      is_verified: isVerified,
      trust_score: Math.min(100, badgesCount * 25),
      verification: identity ? {
        id: identity.id,
        status: identity.status,
        document_type: identity.document_type,
        kyc_provider: identity.kyc_provider ?? 'laravel',
        fraud_score: identity.fraud_score ?? null,
        face_match_score: identity.face_match_score ?? null,
        created_at: identity.created_at,
        verified_at: identity.verified_at,
      } : null,
      verification_status: status,
      user_id: meResult.data?.user?.id ?? meResult.data?.id ?? null,
    },
  });
}
