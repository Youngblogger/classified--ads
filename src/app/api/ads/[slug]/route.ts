import { NextRequest } from 'next/server';
import { proxyToLaravel } from '@/lib/laravel-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  return proxyToLaravel(request, `/ads/${encodeURIComponent(params.slug)}`, {
    method: 'GET',
    transform: (payload) => {
      if (payload?.error || payload?.message === 'Ad not found') {
        return { data: null, message: 'Ad not found' };
      }
      const record = payload?.data || payload;
      if (!record) return { data: null, message: 'Ad not found' };
      return {
        data: {
          ...record,
          user: record.user || record.seller || null,
          category: record.category || null,
        },
      };
    },
  });
}
