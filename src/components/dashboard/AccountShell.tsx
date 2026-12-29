'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  LogOut,
  MessageSquare,
  Package,
  Settings,
  User,
  type LucideIcon,
} from 'lucide-react';
import ResponsiveHeader from '@/components/home/ResponsiveHeader';
import { getFullAvatarUrl } from '@/components/home/headerUtils';
import { useAuthStore } from '@/lib/store';
import { formatSellerName, getUserInitials } from '@/lib/name-format';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

interface AccountNavItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

const primaryNavigation: AccountNavItem[] = [
  { name: 'My Ads', href: '/dashboard/my-ads', icon: Package },
  { name: 'Messages', href: '/dashboard/messages', icon: MessageSquare },
  { name: 'Notifications', href: '/notifications', icon: Bell },
  { name: 'My Profile', href: '/dashboard/profile', icon: User },
  { name: 'Settings', href: '/dashboard/settings', icon: Settings },
];

function isItemActive(pathname: string, href: string): boolean {
  switch (href) {
    case '/dashboard/my-ads':
      return (
        pathname === '/dashboard' ||
        pathname === '/dashboard/my-ads' ||
        pathname.startsWith('/dashboard/edit-ad')
      );
    case '/dashboard/messages':
      return pathname.startsWith('/dashboard/messages');
    case '/notifications':
      return pathname.startsWith('/notifications') || pathname.startsWith('/dashboard/notifications');
    case '/dashboard/profile':
      return pathname.startsWith('/dashboard/profile');
    case '/dashboard/settings':
      return pathname.startsWith('/dashboard/settings');
    default:
      return pathname === href;
  }
}

export default function AccountShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const { user, token, logout } = useAuthStore();
  const avatarUrl = getFullAvatarUrl(user);
  const displayName = user ? formatSellerName(user) : 'My Account';

  const handleLogout = async () => {
    try {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
    } catch {
      // Local logout should still succeed if the network request fails.
    }
    logout();
    useAuthStore.persist.clearStorage();

    if (typeof window !== 'undefined') {
      document.cookie = 'token=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;SameSite=Strict';
      localStorage.removeItem('authToken');
      localStorage.removeItem('user');
      sessionStorage.clear();
    }

    router.push('/');
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Compact desktop account navigation */}
      <aside className="fixed bottom-0 left-0 top-20 z-40 hidden w-60 flex-col border-r border-gray-200 bg-white lg:flex">
        <Link
          href="/dashboard/profile"
          className="flex items-center gap-3 border-b border-gray-100 px-5 py-5 transition-colors hover:bg-gray-50"
        >
          <div className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-100">
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                alt=""
                fill
                sizes="40px"
                className="object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-sm font-semibold text-primary-700">
                {getUserInitials(user) || 'U'}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-gray-900">{displayName}</p>
            <p className="truncate text-xs text-gray-500">{user?.email || 'View profile'}</p>
          </div>
        </Link>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Account">
          {primaryNavigation.map((item) => {
            const active = isItemActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] flex-shrink-0 ${active ? 'text-primary-600' : 'text-gray-400'}`}
                />
                {item.name}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-100 p-3">
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Logout
          </button>
        </div>
      </aside>

      <div className="lg:pl-60">
        <ResponsiveHeader variant="default" hideSearch />
        {/* Spacer for the fixed global header (search bar is hidden in the account area) */}
        <div className="h-14 md:h-20" />

        <main className="px-4 pb-24 pt-4 sm:px-6 md:pb-10 lg:px-8 lg:py-6">
          {/* Compact account navigation on mobile and tablet */}
          <nav
            aria-label="Account navigation"
            className="mb-4 grid grid-cols-5 overflow-hidden rounded-xl border border-gray-200 bg-white lg:hidden"
          >
            {primaryNavigation.map((item) => {
              const active = isItemActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[60px] flex-col items-center justify-center gap-1.5 border-b-2 px-1 py-2 text-center transition-colors ${
                    active
                      ? 'border-primary-600 bg-primary-50/60 text-primary-700'
                      : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="whitespace-nowrap text-[9px] font-medium leading-none tracking-tight sm:text-[11px]">
                    {item.name}
                  </span>
                </Link>
              );
            })}
          </nav>

          {children}
        </main>
      </div>
    </div>
  );
}
