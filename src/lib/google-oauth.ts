import { http } from '@/lib/http-client';

export const GOOGLE_OAUTH_STATE_KEY = 'ilist_google_oauth_state';

interface GoogleOAuthStartResponse {
  url?: string;
  state?: string;
  message?: string;
}

/**
 * Starts the Laravel-owned Google OAuth authorization-code flow.
 * The state returned by the API is kept in sessionStorage so the callback
 * page can verify it before exchanging the authorization code.
 */
export async function startGoogleOAuth(fallbackMessage = 'Unable to start Google login.'): Promise<void> {
  const response = await http.get<GoogleOAuthStartResponse>('/auth/google', { cache: 'no-store' });
  const data = response.data && typeof response.data === 'object' ? response.data : {};

  if (response.status < 200 || response.status >= 300 || !data.url) {
    throw new Error(data.message || fallbackMessage);
  }

  let state = data.state || '';
  if (!state) {
    try {
      state = new URL(data.url).searchParams.get('state') || '';
    } catch {
      state = '';
    }
  }

  if (typeof window !== 'undefined') {
    if (state) {
      sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, state);
    } else {
      sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
    }
  }

  window.location.assign(data.url);
}
