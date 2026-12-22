'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { http } from '@/lib/http-client';
import { useAuthStore } from '@/lib/store';

export default function FacebookCallbackPage() {
  const searchParams = useSearchParams();
  const [error, setError] = useState('');

  useEffect(() => {
    const code = searchParams.get('code');
    const providerError = searchParams.get('error');
    if (providerError || !code) {
      setError(providerError || 'Missing Facebook authorization code.');
      return;
    }

    http.post('/auth/facebook', { code }).then((response) => {
      if (response.status >= 200 && response.status < 300 && response.data?.token) {
        useAuthStore.getState().login(response.data.user, response.data.token);
        window.location.replace('/');
        return;
      }
      setError((response.data as any)?.message || 'Facebook sign-in failed.');
    }).catch((reason) => {
      setError(reason instanceof Error ? reason.message : 'Facebook sign-in failed.');
    });
  }, [searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#F5F7FA' }}>
      <p className="text-sm text-gray-500">{error || 'Completing Facebook sign-in...'}</p>
    </div>
  );
}
