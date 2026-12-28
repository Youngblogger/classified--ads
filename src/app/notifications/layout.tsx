'use client';

import { useEffect } from 'react';
import { Bell } from 'lucide-react';
import { useAuthStore, useUIStore } from '@/lib/store';
import { useAuthContext } from '@/components/providers/AuthProvider';
import { saveRedirectPath } from '@/lib/require-auth';
import ResponsiveHeader from '@/components/home/ResponsiveHeader';
import Footer from '@/components/layout/Footer';

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  const { user: authUser, token, hasHydrated } = useAuthStore();
  const { authState } = useAuthContext();

  // Loading gate — mirrors the dashboard layout's auth handling.
  const authLoading = !hasHydrated || (authState === 'loading' && !authUser);

  useEffect(() => {
    if (!hasHydrated) return;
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Loading your notifications...</p>
        </div>
      </div>
    );
  }

  const isAuthenticated = authState === 'authenticated' || (!!authUser && !!token);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="bg-white rounded-2xl shadow-card p-8 max-w-sm w-full text-center">
          <div className="w-12 h-12 bg-primary-50 rounded-full flex items-center justify-center mx-auto mb-3">
            <Bell className="w-6 h-6 text-primary-600" />
          </div>
          <h2 className="text-base font-semibold text-gray-900 mb-1">Sign in required</h2>
          <p className="text-sm text-gray-500 mb-4">
            Please sign in to view your notifications.
          </p>
          <button
            onClick={() => useUIStore.getState().toggleLoginModal()}
            className="w-full min-h-[44px] px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors"
          >
            Log in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <ResponsiveHeader variant="default" />
      {/* Spacer for the fixed header: MobileHeader (top row + search) measures
          ~134px on mobile and renders no spacer of its own. */}
      <div className="h-[134px] md:h-20" />
      <main className="flex-1 w-full min-w-0 overflow-x-hidden max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-20 md:pb-10">
        {children}
      </main>
      <Footer />
    </div>
  );
}
