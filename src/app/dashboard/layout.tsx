'use client';

import { useEffect } from 'react';
import { useUIStore } from '@/lib/store';
import { useAuthStore } from '@/lib/store';
import { useAuthContext } from '@/components/providers/AuthProvider';
import { saveRedirectPath } from '@/lib/require-auth';
import AccountShell from '@/components/dashboard/AccountShell';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Get auth functions from store
  const { user: authUser, token, hasHydrated } = useAuthStore();
  const { authState } = useAuthContext();

  // Loading gate — show spinner while auth is being determined
  const authLoading = !hasHydrated || (authState === 'loading' && !authUser);

  // Show login modal if guest (only after both zustand hydration and authState resolved)
  useEffect(() => {
    if (!hasHydrated) return;
    // If Zustand already has auth, skip the loading gate (handles OAuth callback race)
    if (authState === 'loading' && authUser) return;
    if (authState === 'loading') return;
    const hasAuth = authState === 'authenticated' || !!authUser;
    if (!hasAuth) {
      saveRedirectPath(window.location.pathname + window.location.search);
      useUIStore.getState().toggleLoginModal();
    }
  }, [hasHydrated, authState, authUser]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Loading your account...</p>
        </div>
      </div>
    );
  }

  const isAuthenticated = authState === 'authenticated' || (!!authUser && !!token);
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <p className="text-sm text-gray-500">Please sign in to access your dashboard.</p>
      </div>
    );
  }

  return <AccountShell>{children}</AccountShell>;
}
