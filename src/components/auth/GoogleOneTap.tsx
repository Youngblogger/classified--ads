'use client';

import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/lib/store';
import { http } from '@/lib/http-client';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            context?: string;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          prompt: (momentListener?: (res: {
            isNotDisplayed?: () => boolean;
            isSkippedMoment?: () => boolean;
            isDismissedMoment?: () => boolean;
            getNotDisplayedReason?: () => string;
            getSkippedMomentReason?: () => string;
            getDismissedMomentReason?: () => string;
          }) => void) => void;
          cancel: () => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

const SCRIPT_ID = 'google-gsi-script';
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

function loadGsiScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.google?.accounts?.id) {
      resolve(true);
      return;
    }
    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export default function GoogleOneTap() {
  const { isAuthenticated, login } = useAuthStore();
  const initializedRef = useRef(false);
  const promptCalledRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isAuthenticated) return;
    if (initializedRef.current) return;

    let cancelled = false;

    const init = async () => {
      if (!GOOGLE_CLIENT_ID) {
        console.error('Google One Tap is disabled: NEXT_PUBLIC_GOOGLE_CLIENT_ID is not configured.');
        return;
      }

      const loaded = await loadGsiScript();
      if (cancelled || initializedRef.current) return;
      initializedRef.current = true;

      if (!loaded || !window.google?.accounts?.id) return;

      const gw = window.google.accounts.id;

      const handleCredential = async (response: { credential: string }) => {
        try {
          // Same-origin proxy path (like every other http-client call) —
          // avoids cross-origin requests from the popup callback.
          const res = await http.post('/auth/google', { credential: response.credential });

          if (res.status !== 200 || !res.data?.token || !res.data?.user) {
            throw new Error((res.data as any)?.message || 'Google login failed');
          }

          login(res.data.user, res.data.token);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Google login failed';
          console.error('Google One Tap error:', msg);
        }
      };

      gw.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleCredential,
        auto_select: false,
        cancel_on_tap_outside: false,
        context: 'signin',
        // use_fedcm_for_prompt intentionally unset: current Chrome expects
        // the FedCM prompt path (the app's fedcm-patch softens widget mode).
      });

      if (!promptCalledRef.current) {
        promptCalledRef.current = true;
        gw.prompt((notification) => {
          // Surface why Google did/didn't show the popup (DevTools console).
          // eslint-disable-next-line no-console
          console.info('[GoogleOneTap] prompt moment:', {
            isNotDisplayed: notification.isNotDisplayed?.(),
            notDisplayedReason: notification.getNotDisplayedReason?.(),
            isSkippedMoment: notification.isSkippedMoment?.(),
            skippedMomentReason: notification.getSkippedMomentReason?.(),
            isDismissedMoment: notification.isDismissedMoment?.(),
            dismissedMomentReason: notification.getDismissedMomentReason?.(),
          });
        });
      }
    };

    init();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, login]);

  return null;
}