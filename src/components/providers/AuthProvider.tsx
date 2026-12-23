'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { http } from '@/lib/http-client';
import { useAuthStore, useGlobalStore, hydrationComplete } from '@/lib/store';
import type { User } from '@/types';

const LOCATION_RESET_TIMEOUT = 5 * 60 * 1000;
const AUTH_INIT_TIMEOUT = 5000;

export type AuthState = 'loading' | 'authenticated' | 'guest';

interface AuthContextValue {
  authState: AuthState;
  user: User | null;
}

const AuthContext = createContext<AuthContextValue>({ authState: 'loading', user: null });

export const useAuthContext = () => useContext(AuthContext);

function clearLaravelAuthStorage() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('authToken');
  localStorage.removeItem('user-auth-storage');
  document.cookie = 'token=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;SameSite=Lax';
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [user, setUser] = useState<User | null>(null);
  const inactivityTimer = useRef<NodeJS.Timeout | null>(null);
  const initializedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const finishInit = useCallback((state: 'authenticated' | 'guest', nextUser?: User | null) => {
    if (!mountedRef.current) return;
    setAuthState(state);
    setUser(nextUser || null);
  }, []);

  const resetLocation = useCallback(() => {
    const globalStore = useGlobalStore.getState();
    if (globalStore.selectedLocation) globalStore.setSelectedLocation(null);
  }, []);

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimer.current) {
      clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
    }
  }, []);

  const startInactivityTimer = useCallback(() => {
    clearInactivityTimer();
    inactivityTimer.current = setTimeout(resetLocation, LOCATION_RESET_TIMEOUT);
  }, [clearInactivityTimer, resetLocation]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
    const handleActivity = () => startInactivityTimer();
    startInactivityTimer();
    events.forEach(event => window.addEventListener(event, handleActivity, { passive: true }));
    return () => {
      clearInactivityTimer();
      events.forEach(event => window.removeEventListener(event, handleActivity));
    };
  }, [clearInactivityTimer, startInactivityTimer]);

  useEffect(() => {
    if (authState !== 'loading') return;
    const timer = setTimeout(() => {
      if (authState === 'loading' && mountedRef.current) finishInit('guest');
    }, AUTH_INIT_TIMEOUT);
    return () => clearTimeout(timer);
  }, [authState, finishInit]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    let cancelled = false;

    async function initialize() {
      try {
        await hydrationComplete;
      } catch {}
      if (!mountedRef.current || cancelled) return;

      const token = typeof window !== 'undefined'
        ? localStorage.getItem('authToken')
        : null;
      if (!token) {
        useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: false });
        finishInit('guest');
        return;
      }

      try {
        const response = await http.get<User>('/auth/me');
        if (!mountedRef.current || cancelled) return;
        if (response.status === 200 && response.data) {
          useAuthStore.getState().login(response.data, token);
          finishInit('authenticated', response.data);
        } else {
          clearLaravelAuthStorage();
          useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: false });
          finishInit('guest');
        }
      } catch {
        if (mountedRef.current && !cancelled) {
          clearLaravelAuthStorage();
          useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: false });
          finishInit('guest');
        }
      }
    }

    initialize();
    return () => {
      cancelled = true;
      initializedRef.current = false;
    };
  }, [finishInit]);

  useEffect(() => {
    if (authState === 'guest') {
      const timer = setTimeout(() => {
        const { selectedLocation, setSelectedLocation } = useGlobalStore.getState();
        if (selectedLocation) setSelectedLocation(null);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [authState]);

  return (
    <AuthContext.Provider value={{ authState, user }}>
      {children}
    </AuthContext.Provider>
  );
}
