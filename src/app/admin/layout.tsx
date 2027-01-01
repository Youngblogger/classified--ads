'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import NextImage from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronDown,
  Eye,
  EyeOff,
  Flag,
  FolderTree,
  LayoutDashboard,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Gavel,
  Users,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAdminAuthStore } from '@/lib/admin-store';
import { api, adminApi, adminApiClient } from '@/lib/api';
import { setCookie } from '@/lib/cookies';
import { formatRelativeTime } from '@/lib/admin-utils';

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
  badgeKey?: 'pendingAds' | 'reports' | 'notifications' | 'appeals';
}

const MAIN_NAV: NavItem[] = [
  { name: 'Dashboard', href: '/admin', icon: LayoutDashboard, exact: true },
  { name: 'Advertisements', href: '/admin/ads', icon: Megaphone, badgeKey: 'pendingAds' },
  { name: 'Ad Appeals', href: '/admin/appeals', icon: Gavel, badgeKey: 'appeals' },
  { name: 'Users', href: '/admin/users', icon: Users },
  { name: 'Categories', href: '/admin/categories', icon: FolderTree },
  { name: 'Reports & Complaints', href: '/admin/reports', icon: Flag, badgeKey: 'reports' },
  { name: 'Seller Verification & Badges', href: '/admin/verifications', icon: ShieldCheck },
  { name: 'Notifications', href: '/admin/notifications', icon: Bell, badgeKey: 'notifications' },
];

const MANAGEMENT_NAV: NavItem[] = [
  { name: 'Content Management', href: '/admin/content', icon: Layers },
  { name: 'General Settings', href: '/admin/settings', icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/ads': 'Advertisements',
  '/admin/appeals': 'Ad Appeals',
  '/admin/users': 'Users',
  '/admin/categories': 'Categories',
  '/admin/reports': 'Reports & Complaints',
  '/admin/notifications': 'Notifications',
  '/admin/content': 'Content Management',
  '/admin/settings': 'General Settings',
  '/admin/search': 'Search',
  '/admin/ads-moderation': 'Ad Moderation',
  '/admin/ads/approval': 'Ad Approval Settings',
  '/admin/subcategories': 'Subcategories',
  '/admin/category-fields': 'Category Fields',
  '/admin/reviews': 'Reviews Management',
  '/admin/verifications': 'Seller Verification & Badges',
  '/admin/banners': 'Banners & Ads',
  '/admin/watermark': 'Watermark Settings',
  '/admin/fonts': 'Custom Fonts',
  '/admin/broadcasts': 'Broadcasts',
  '/admin/social': 'Social Posts',
  '/admin/social-settings': 'Social Settings',
  '/admin/analytics': 'Analytics',
  '/admin/search-analytics': 'Search Analytics',
  '/admin/messages': 'Messages',
};

function resolvePageTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  const match = Object.keys(PAGE_TITLES)
    .filter((key) => key !== '/admin' && pathname.startsWith(`${key}/`))
    .sort((a, b) => b.length - a.length)[0];
  return match ? PAGE_TITLES[match] : 'Admin';
}

interface AdminLayoutProps {
  children: React.ReactNode;
}

interface AdminAlert {
  id: number;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  reference_type?: string | null;
  reference_id?: number | string | null;
  data?: Record<string, any>;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    logout: adminLogout,
    user: storeUser,
    token,
    setUser: setAdminUser,
    login: adminLogin,
  } = useAdminAuthStore();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AdminAlert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [verifiedUser, setVerifiedUser] = useState<typeof storeUser>(null);
  const [initialTokenChecked, setInitialTokenChecked] = useState(false);
  const [counts, setCounts] = useState({ pendingAds: 0, unresolvedReports: 0, pendingAppeals: 0 });
  const [globalSearch, setGlobalSearch] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notificationsFetchedRef = useRef(false);

  // Admin inactivity timeout - 2 hours (7,200,000 ms)
  const ADMIN_INACTIVITY_TIMEOUT = 2 * 60 * 60 * 1000;

  const handleLogout = useCallback(async () => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    try {
      if (token) {
        await adminApiClient.post('/secure-control-9ja/auth/logout', undefined, { admin: true });
      }
    } catch (e) {
      console.log('Logout API error:', e);
    }

    adminLogout();
    window.location.href = '/admin';
  }, [token, adminLogout]);

  const resetInactivityTimer = useCallback(() => {
    if (!isVerified) return;

    localStorage.setItem('admin_last_activity', String(Date.now()));

    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
    }

    inactivityTimerRef.current = setTimeout(() => {
      handleLogout();
    }, ADMIN_INACTIVITY_TIMEOUT);
  }, [isVerified, ADMIN_INACTIVITY_TIMEOUT, handleLogout]);

  useEffect(() => {
    if (!isVerified) return;

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];

    const handleActivity = () => {
      resetInactivityTimer();
    };

    events.forEach((event) => {
      window.addEventListener(event, handleActivity, { passive: true });
    });

    resetInactivityTimer();

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
    };
  }, [isVerified, resetInactivityTimer]);

  // Login form state - MUST be before any early returns
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPassword, setLoginShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginRemember, setLoginRemember] = useState(false);
  const [isHttps, setIsHttps] = useState(false);

  useEffect(() => {
    try {
      const remembered = localStorage.getItem('admin-remember-email');
      if (remembered) {
        setLoginEmail(remembered);
        setLoginRemember(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsHttps(window.location.protocol === 'https:');
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);

    try {
      const response = await api.post('/secure-control-9ja/auth/login', {
        login: loginEmail,
        password: loginPassword,
      });

      const resData = response?.data || response;
      const success = !!(resData?.success || resData?.token);
      const adminToken = resData?.token || resData?.access_token || '';
      const user = resData?.user || null;

      if (success && adminToken && user) {
        localStorage.setItem('admin_token', adminToken);
        localStorage.setItem('admin_user', JSON.stringify(user));

        setCookie('admin_token', adminToken, 7);

        try {
          if (loginRemember && loginEmail) localStorage.setItem('admin-remember-email', loginEmail);
          else localStorage.removeItem('admin-remember-email');
        } catch {}

        adminLogin(user, adminToken);
        setIsVerified(true);
        setVerifiedUser(user);

        window.location.href = '/admin';
        return;
      }

      setLoginError(resData?.message || resData?.error || 'Login failed');
    } catch (err: any) {
      const errData = err?.response?.data || err?.data || {};
      const errMsg = errData?.message || err?.message || 'Login failed';
      const retryAfter = errData?.retry_after;

      if (retryAfter) {
        const minutes = Math.ceil(retryAfter / 60);
        setLoginError(`Too many attempts. Please try again in ${minutes} minute(s).`);
      } else if (errMsg?.includes('Invalid credentials')) {
        const remaining = errData?.attempts_remaining;
        setLoginError(
          remaining !== undefined
            ? `Incorrect email or password. ${remaining} attempt(s) remaining.`
            : 'Incorrect email or password'
        );
      } else if (err?.response?.status === 403) {
        setLoginError(errMsg || 'Access denied. Admin privileges required.');
      } else {
        setLoginError(errMsg);
      }
    } finally {
      setLoginLoading(false);
    }
  };

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Verify auth with backend on mount / navigation
  useEffect(() => {
    const checkAuth = async () => {
      const store = useAdminAuthStore.getState();
      let adminToken: string | null = null;
      let userData: any = null;

      if (store.token && store.user) {
        adminToken = store.token;
        userData = store.user;
      } else {
        adminToken = localStorage.getItem('admin_token');
        try {
          const raw = localStorage.getItem('admin_user');
          userData = raw ? JSON.parse(raw) : null;
        } catch {}
      }

      if (adminToken && userData) {
        setAdminUser(userData);
        setVerifiedUser(userData);
        setIsVerified(true);

        try {
          const resp = await adminApiClient.get('/secure-control-9ja/auth/me', { admin: true });
          if (resp?.status === 401 || resp?.status === 403) {
            adminLogout();
            setIsVerified(false);
            setVerifiedUser(null);
            setLoginError(
              resp.status === 401
                ? 'Your session has expired. Please sign in again to continue.'
                : (resp?.data?.message || 'Access denied. Admin privileges required.')
            );
          } else {
            const respData = resp?.data || resp;
            const profile = respData?.user || respData?.data?.user || respData;
            if (profile?.role !== 'admin') {
              adminLogout();
              setIsVerified(false);
              setVerifiedUser(null);
            }
          }
        } catch {}
      }

      setInitialTokenChecked(true);
      setAuthChecked(true);
    };

    checkAuth();
  }, [pathname, adminLogout, setAdminUser]);

  // Fetch admin notifications and sidebar counters
  const fetchAdminNotifications = useCallback(async () => {
    try {
      if (!notificationsFetchedRef.current) setNotificationsLoading(true);
      const res = await adminApi.getAdminNotifications();
      if (!res.error) {
        const payload = res.data as any;
        const list: AdminAlert[] = Array.isArray(payload?.data) ? payload.data : [];
        setNotifications(list.slice(0, 10));
        const unread =
          typeof payload?.unread_count === 'number'
            ? payload.unread_count
            : list.filter((n) => !n.is_read).length;
        setUnreadCount(unread);
      }
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
    } finally {
      notificationsFetchedRef.current = true;
      setNotificationsLoading(false);
    }
  }, []);

  const fetchSidebarCounts = useCallback(async () => {
    try {
      const res = await adminApi.getDashboard();
      if (!res.error) {
        const stats = (res.data as any)?.stats || {};
        setCounts({
          pendingAds: Number(stats.pending_ads || 0),
          unresolvedReports: Number(stats.unresolved_reports || 0),
          pendingAppeals: Number(stats.pending_appeals || 0),
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!isVerified || !verifiedUser) return;

    fetchAdminNotifications();
    const interval = setInterval(fetchAdminNotifications, 15000);
    return () => clearInterval(interval);
  }, [isVerified, verifiedUser, fetchAdminNotifications]);

  useEffect(() => {
    if (!isVerified || !verifiedUser) return;
    fetchSidebarCounts();
    const interval = setInterval(fetchSidebarCounts, 30000);
    return () => clearInterval(interval);
  }, [isVerified, verifiedUser, pathname, fetchSidebarCounts]);

  // Close mobile drawer on navigation
  useEffect(() => {
    setSidebarOpen(false);
    setMobileSearchOpen(false);
  }, [pathname]);

  const handleMarkAllRead = async () => {
    const previous = notifications;
    const previousUnread = unreadCount;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      const res = await adminApi.markAllNotificationsRead();
      if (res.error) throw new Error(res.error);
    } catch {
      setNotifications(previous);
      setUnreadCount(previousUnread);
    }
  };

  const handleNotificationClick = async (notification: AdminAlert) => {
    setNotificationsOpen(false);
    if (!notification.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      adminApi.markNotificationRead(notification.id).catch(() => {});
    }
    const refType = String(notification.reference_type || notification.data?.reference_type || notification.type || '').toLowerCase();
    const refId = notification.reference_id ?? notification.data?.reference_id;
    if (refType.includes('report')) {
      router.push(refId ? `/admin/reports?view=${refId}` : '/admin/reports');
    } else if (refType.includes('appeal')) {
      router.push(refId ? `/admin/appeals?appeal=${refId}` : '/admin/appeals');
    } else if (refType.includes('ad')) {
      if (notification.type === 'new_ad_pending' && !refId) {
        router.push('/admin/ads?status=pending');
      } else {
        router.push(refId ? `/admin/ads?view=${refId}` : '/admin/ads?status=pending');
      }
    } else {
      router.push('/admin/notifications');
    }
  };

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const query = globalSearch.trim();
    if (!query) return;
    setMobileSearchOpen(false);
    router.push(`/admin/search?q=${encodeURIComponent(query)}`);
  };

  // Show loading while verifying auth
  if (!initialTokenChecked || !authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-full max-w-md space-y-4 p-8">
          <div className="mx-auto h-16 w-16 animate-pulse rounded-2xl bg-slate-200" />
          <div className="mx-auto h-8 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
        </div>
      </div>
    );
  }

  // Show login form if not authenticated
  if (!isVerified) {
    const featureHighlights = [
      { label: 'Real-time Analytics' },
      { label: 'User Management' },
      { label: 'Content Moderation' },
      { label: 'Powerful Controls' },
    ];

    return (
      <div className="min-h-screen bg-slate-100 lg:h-screen lg:overflow-hidden">
        <div className="grid min-h-screen lg:h-screen lg:grid-cols-2">
          {/* Left branding panel */}
          <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#0f3d2a] via-[#14553a] to-[#0b2f22] px-8 py-8 text-white lg:flex lg:h-screen lg:flex-col lg:justify-between xl:px-12 xl:py-10">
            <div className="absolute inset-0">
              <div className="absolute -left-20 -top-20 h-72 w-72 rounded-full bg-white/5 blur-3xl" />
              <div className="absolute right-0 top-1/4 h-80 w-80 rounded-full bg-primary-400/10 blur-3xl" />
              <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-emerald-300/10 blur-3xl" />
              <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/10 to-transparent" />
            </div>

            <div className="relative">
              <div className="inline-flex items-center">
                <NextImage
                  src="/icons/iList-white.png"
                  alt="iList logo"
                  width={120}
                  height={36}
                  priority
                  className="h-7 w-auto object-contain"
                />
              </div>

              <div className="mt-8 max-w-xl">
                <h1 className="text-4xl font-bold tracking-tight text-white xl:text-5xl">
                  Admin Dashboard
                </h1>
                <p className="mt-3 text-lg font-medium text-emerald-50/95 xl:text-xl">
                  Manage your marketplace with ease.
                </p>
                <p className="mt-4 max-w-lg text-sm leading-6 text-emerald-50/75 xl:text-base xl:leading-7">
                  Monitor activities, manage users, moderate advertisements and keep your marketplace safe and trusted.
                </p>

                <div className="mt-8 grid gap-3 sm:grid-cols-2">
                  {featureHighlights.map((feature) => (
                    <div key={feature.label} className="flex items-center gap-3 rounded-[2px] border border-white/10 bg-white/5 px-4 py-2.5 backdrop-blur-sm">
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[2px] bg-sky-400/15 text-sky-200 ring-1 ring-sky-300/20">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <span className="text-sm font-medium text-white/90">{feature.label}</span>
                    </div>
                  ))}
                </div>

              </div>
            </div>

            <div className="relative mt-8 max-w-xl">
              <p className="text-xs text-emerald-50/50">© {new Date().getFullYear()} iList. Authorized access only.</p>
            </div>
          </div>

          {/* Right login panel */}
          <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB] px-4 py-6 sm:px-6 lg:h-screen lg:overflow-hidden lg:px-10 lg:py-4">
            <div className="w-full max-w-md">
              {/* Mobile branding */}
              <div className="mb-5 lg:hidden">
                <div className="inline-flex items-center">
                  <NextImage
                    src="/icons/iList-logo.png"
                    alt="iList logo"
                    width={100}
                    height={30}
                    priority
                    className="h-6 w-auto object-contain"
                  />
                </div>
                <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">Admin Dashboard</h1>
                <p className="mt-1.5 text-sm leading-6 text-slate-600">Manage your marketplace with ease.</p>
              </div>

              <div className="rounded-[2px] border border-slate-200 bg-white p-6 shadow-[0_8px_30px_rgba(15,23,42,0.06)] sm:p-7">
                <div className="mb-5">
                  <div className="mb-4 flex justify-center">
                    <NextImage
                      src="/icons/iList-logo.png"
                      alt="iList logo"
                      width={100}
                      height={30}
                      priority
                      className="h-7 w-auto object-contain"
                    />
                  </div>
                  <h2 className="text-center text-2xl font-bold tracking-tight text-slate-900">Sign In to Admin Panel</h2>
                  <p className="mt-1.5 text-center text-sm leading-6 text-slate-500">Enter your credentials to access the admin dashboard.</p>
                </div>

                <form onSubmit={handleLogin} className="space-y-4" autoComplete="off">
                  {/* Decoy fields to reduce browser autofill/suggestions */}
                  <input type="text" name="admin-email-prevent-autofill" autoComplete="username" tabIndex={-1} aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" readOnly />
                  <input type="password" name="admin-password-prevent-autofill" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" readOnly />

                  {loginError && (
                    <div className="flex items-start gap-3 rounded-[2px] border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700" role="alert">
                      <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0" />
                      <p className="text-sm font-medium leading-5">{loginError}</p>
                    </div>
                  )}

                  <div>
                    <label htmlFor="admin-login-email" className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Admin Credential
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                      <input
                        id="admin-login-email"
                        type="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="w-full rounded-[2px] border border-slate-300 bg-white py-3 pl-11 pr-4 text-[15px] font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 transition focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/15"
                        placeholder="Admin Credential"
                        required
                        autoComplete="off"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="admin-login-password" className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                      <input
                        id="admin-login-password"
                        type={loginShowPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full rounded-[2px] border border-slate-300 bg-white py-3 pl-11 pr-11 text-[15px] font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 transition focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/15"
                        placeholder="Enter your password"
                        required
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        onClick={() => setLoginShowPassword(!loginShowPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-[2px] p-1 text-slate-400 transition hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                        aria-label={loginShowPassword ? 'Hide password' : 'Show password'}
                      >
                        {loginShowPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        checked={loginRemember}
                        onChange={(e) => setLoginRemember(e.target.checked)}
                        className="h-4 w-4 rounded-[2px] border-slate-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span>Remember me</span>
                    </label>
                    <Link href="/auth/reset-password" className="text-sm font-medium text-primary-700 transition hover:text-primary-800 hover:underline">
                      Forgot password?
                    </Link>
                  </div>

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-[2px] bg-primary-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                  >
                    {loginLoading ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                        Signing in...
                      </>
                    ) : (
                      <>
                        <LogIn className="h-4 w-4" aria-hidden="true" />
                        Sign In
                      </>
                    )}
                  </button>
                </form>

                <div className="mt-5 rounded-[2px] border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[2px] bg-white text-primary-700 ring-1 ring-slate-200">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">Authorized administrators only</p>
                      <p className="mt-0.5 text-xs leading-5 text-slate-500">Keep your account secure.</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex justify-center">
                <div className="inline-flex max-w-full items-center gap-3 rounded-md border border-sky-100 bg-sky-50/80 px-4 py-2.5">
                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white text-sky-600 ring-1 ring-sky-100">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-5 text-slate-800">Secure Admin Access</p>
                    <p className="text-xs leading-5 text-slate-500">
                      {isHttps ? 'Encrypted connection · Your data is protected.' : 'Protected administrator sign-in.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3 text-center">
                <a href="/" className="text-sm font-medium text-slate-500 transition hover:text-slate-700">
                  ← Back to Homepage
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const admin = verifiedUser;
  const adminName = admin?.name || 'Admin';
  const adminInitial = adminName.trim().charAt(0).toUpperCase() || 'A';
  const pageTitle = resolvePageTitle(pathname);
  const currentYear = new Date().getFullYear();

  const getBadgeValue = (key?: NavItem['badgeKey']) => {
    if (key === 'pendingAds') return counts.pendingAds;
    if (key === 'reports') return counts.unresolvedReports;
    if (key === 'appeals') return counts.pendingAppeals;
    if (key === 'notifications') return unreadCount;
    return 0;
  };

  const renderNavItem = (item: NavItem) => {
    const isActive = item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
    const badge = getBadgeValue(item.badgeKey);
    return (
      <Link
        key={item.name}
        href={item.href}
        onClick={() => setSidebarOpen(false)}
        aria-current={isActive ? 'page' : undefined}
        className={`group flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
          isActive
            ? 'bg-primary-500 text-white shadow-md shadow-primary-500/20'
            : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
        }`}
      >
        <item.icon className={`h-4 w-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'}`} />
        <span className="flex-1 truncate">{item.name}</span>
        {badge > 0 && (
          <span
            className={`min-w-[20px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold leading-none ${
              isActive ? 'bg-white text-primary-700' : 'bg-rose-500 text-white'
            }`}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[240px] flex-col bg-[#0f172a] transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Admin navigation"
      >
        {/* Logo */}
        <div className="flex items-center justify-between px-4 pb-2.5 pt-3.5">
          <Link href="/admin" className="flex flex-col gap-1" onClick={() => setSidebarOpen(false)}>
            <NextImage
              src="/icons/iList-white.png"
              alt="iList"
              width={110}
              height={34}
              className="h-7 w-auto"
              priority
            />
            <span className="text-[10px] font-medium tracking-wide text-slate-400">Buy · Sell · Connect</span>
          </Link>
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2">
          <p className="px-3 pb-1.5 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Main
          </p>
          <div className="space-y-0.5">{MAIN_NAV.map(renderNavItem)}</div>

          <p className="px-3 pb-1.5 pt-3.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Management
          </p>
          <div className="space-y-0.5">{MANAGEMENT_NAV.map(renderNavItem)}</div>
        </nav>

        {/* Admin badge + footer */}
        <div className="px-3 pb-3 pt-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-center">
            <span className="mx-auto mb-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-primary-500 text-white">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <p className="text-xs font-semibold text-white">iList Admin</p>
            <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
              Manage your marketplace efficiently and keep it safe for everyone.
            </p>
          </div>
          <p className="mt-2.5 text-center text-[10px] text-slate-500">
            © {currentYear} iList. All rights reserved.
          </p>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:pl-[240px]">
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex h-14 items-center gap-2.5 px-3 sm:gap-3 sm:px-5 lg:px-6">
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link href="/admin" className="flex items-center text-base font-bold tracking-tight text-slate-900 lg:hidden" aria-label="iList admin home">
              i<span className="text-primary-600">List</span>
            </Link>

            <h1 className="truncate text-base font-semibold text-slate-900">{pageTitle}</h1>

            {/* Global search */}
            <form onSubmit={handleGlobalSearch} className="ml-auto hidden max-w-sm flex-1 md:block" role="search">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search ads, users, or reports..."
                  aria-label="Search ads, users, or reports"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                />
              </div>
            </form>

            <div className="ml-auto flex items-center gap-1 sm:gap-1.5 md:ml-0">
              <button
                type="button"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="Search"
              >
                <Search className="h-5 w-5" />
              </button>

              {/* Notifications */}
              <div className="relative" ref={notificationsRef}>
                <button
                  type="button"
                  className="relative rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100"
                  onClick={() => setNotificationsOpen((v) => !v)}
                  aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                  aria-expanded={notificationsOpen}
                >
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-xs font-medium text-primary-600 hover:text-primary-700"
                        >
                          Mark all as read
                        </button>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                      {notificationsLoading ? (
                        <div className="px-4 py-8 text-center">
                          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
                        </div>
                      ) : notifications.length === 0 ? (
                        <div className="px-4 py-10 text-center text-slate-500">
                          <Bell className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                          <p className="text-sm font-medium text-slate-600">No notifications yet</p>
                          <p className="mt-1 text-xs text-slate-400">
                            You&apos;ll receive alerts for new ads, reports, and more
                          </p>
                        </div>
                      ) : (
                        notifications.map((notification) => (
                          <button
                            key={notification.id}
                            type="button"
                            onClick={() => handleNotificationClick(notification)}
                            className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 ${
                              !notification.is_read ? 'bg-primary-50/60' : ''
                            }`}
                          >
                            <span
                              className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${
                                !notification.is_read ? 'bg-primary-500' : 'bg-transparent'
                              }`}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-slate-900">
                                {notification.title}
                              </span>
                              <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">
                                {notification.message}
                              </span>
                              <span className="mt-1 block text-[11px] text-slate-400">
                                {formatRelativeTime(notification.created_at)}
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                    <Link
                      href="/admin/notifications"
                      onClick={() => setNotificationsOpen(false)}
                      className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-primary-600 hover:bg-slate-50"
                    >
                      View all notifications
                    </Link>
                  </div>
                )}
              </div>

              {/* User menu */}
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  className="flex items-center gap-1.5 rounded-lg p-1 pr-1.5 transition hover:bg-slate-100"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  aria-label="Admin account menu"
                  aria-expanded={userMenuOpen}
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-500 text-xs font-semibold text-white ring-2 ring-primary-100 ring-offset-1 ring-offset-white">
                    {adminInitial}
                  </span>
                  <span className="hidden whitespace-nowrap text-[13px] font-medium text-slate-700 sm:block">
                    {adminName}
                  </span>
                  <ChevronDown className="hidden h-4 w-4 text-slate-400 sm:block" />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                    <div className="border-b border-slate-100 px-4 py-3">
                      <p className="truncate text-sm font-semibold text-slate-900">{adminName}</p>
                      <p className="truncate text-xs text-slate-500">{admin?.email || 'admin@ilist.ng'}</p>
                      <span className="mt-2 inline-flex items-center rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary-700 ring-1 ring-inset ring-primary-600/20">
                        Admin
                      </span>
                    </div>
                    <Link
                      href="/admin/settings"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Settings className="h-4 w-4 text-slate-400" />
                      General Settings
                    </Link>
                    <Link
                      href="/admin/content"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Layers className="h-4 w-4 text-slate-400" />
                      Content Management
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-2.5 text-left text-sm text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mobile search row */}
          {mobileSearchOpen && (
            <form onSubmit={handleGlobalSearch} className="border-t border-slate-100 px-3 py-2.5 md:hidden" role="search">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search ads, users, or reports..."
                  aria-label="Search ads, users, or reports"
                  autoFocus
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                />
              </div>
            </form>
          )}
        </header>

        {/* Page content */}
        <main className="mx-auto w-full max-w-[1800px] px-3 py-3 sm:px-5 sm:py-3 lg:px-6 lg:py-3">{children}</main>
      </div>
    </div>
  );
}
