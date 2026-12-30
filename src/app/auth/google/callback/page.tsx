'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { http } from '@/lib/http-client';
import { useAuthStore } from '@/lib/store';
import { GOOGLE_OAUTH_STATE_KEY } from '@/lib/google-oauth';

export default function GoogleCallbackPage() {
  const searchParams = useSearchParams();
  const [error, setError] = useState('');
  const handledRef = useRef(false);

  useEffect(() => {
    // React StrictMode invokes effects twice in development. Only process the
    // single-use authorization code once so the code exchange isn't duplicated.
    if (handledRef.current) return;
    handledRef.current = true;

    const code = searchParams.get('code');
    const state = searchParams.get('state') || '';
    const providerError = searchParams.get('error');
    const expectedState = typeof window !== 'undefined'
      ? sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY)
      : null;

    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
    }

    if (providerError) {
      setError(providerError === 'access_denied' ? 'Google sign-in was cancelled.' : providerError);
      return;
    }

    if (!code) {
      setError('Missing Google authorization code.');
      return;
    }

    if (!state || !expectedState || state !== expectedState) {
      setError('Invalid or expired Google sign-in request. Please try again.');
      return;
    }

    http.post('/auth/google', { code, state }).then((response) => {
      if (response.status >= 200 && response.status < 300 && response.data?.token && response.data?.user) {
        useAuthStore.getState().login(response.data.user, response.data.token);
        window.location.replace('/');
        return;
      }
      setError((response.data as any)?.message || 'Google sign-in failed.');
    }).catch((reason) => {
      setError(reason instanceof Error ? reason.message : 'Google sign-in failed.');
    });
  }, [searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#F5F7FA' }}>
      <p className="text-sm text-gray-500">{error || 'Completing Google sign-in...'}</p>
    </div>
  );
}
