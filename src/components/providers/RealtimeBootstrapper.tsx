'use client';

import { useRealtimeAds, useRealtimeHomepage } from '@/hooks/useRealtime';

export default function RealtimeBootstrapper() {
  useRealtimeAds();
  useRealtimeHomepage();

  return null;
}
