'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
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
const DESKTOP_PROMPT_DELAY_MS = 4000;
const MOBILE_PROMPT_DELAY_MS = 5000;
const SUPPRESS_KEY = 'google_one_tap_suppressed';
const DISMISSED_KEY = 'google_one_tap_dismissed_session';

function getPromptDelayMs() {
  if (typeof window === 'undefined') return DESKTOP_PROMPT_DELAY_MS;
  return window.matchMedia('(max-width: 767px)').matches ? MOBILE_PROMPT_DELAY_MS : DESKTOP_PROMPT_DELAY_MS;
}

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
  const pathname = usePathname();
  const initializedRef = useRef(false);
  const promptCalledRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isAuthenticated) return;
    if (initializedRef.current) return;

    // Do not show to users who explicitly logged out in this session, or after dismissal.
    if (sessionStorage.getItem('just_logged_out') === 'true') return;
    if (sessionStorage.getItem(SUPPRESS_KEY) === '1') return;
    if (sessionStorage.getItem(DISMISSED_KEY) === '1') return;

    // Avoid interfering with dedicated auth/admin screens.
    if (pathname === '/login' || pathname === '/register' || pathname.startsWith('/admin')) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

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
        // Enables Google automatic sign-in for returning authorized users (official GIS).
        auto_select: true,
        cancel_on_tap_outside: true,
        context: 'signin',
        // use_fedcm_for_prompt intentionally unset: current Chrome expects
        // the FedCM prompt path (the app's fedcm-patch softens widget mode).
      });

      if (!promptCalledRef.current) {
        promptCalledRef.current = true;
        gw.prompt((notification) => {
          const dismissed = notification.isDismissedMoment?.();
          const skipped = notification.isSkippedMoment?.();
          const notDisplayed = notification.isNotDisplayed?.();
          const reason =
            notification.getDismissedMomentReason?.() ||
            notification.getSkippedMomentReason?.() ||
            notification.getNotDisplayedReason?.() ||
            '';

          // Preserve suppression only when the user explicitly dismisses/closes the prompt.
          // Do NOT suppress the whole browsing session when Google temporarily cannot display One Tap.
          if (dismissed || skipped) {
            try { sessionStorage.setItem(DISMISSED_KEY, '1'); } catch {}
          }

          // eslint-disable-next-line no-console
          console.info('[GoogleOneTap] prompt moment:', {
            isNotDisplayed: notDisplayed,
            notDisplayedReason: notification.getNotDisplayedReason?.(),
            isSkippedMoment: skipped,
            skippedMomentReason: notification.getSkippedMomentReason?.(),
            isDismissedMoment: dismissed,
            dismissedMomentReason: notification.getDismissedMomentReason?.(),
            reason,
          });
        });
      }
    };

    timer = setTimeout(() => {
      void init();
    }, getPromptDelayMs());

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      // Best-effort cleanup; does not sign the user out.
      try {
        window.google?.accounts?.id?.cancel?.();
      } catch {
        // ignore
      }
    };
  }, [isAuthenticated, login, pathname]);

  return null;
}
