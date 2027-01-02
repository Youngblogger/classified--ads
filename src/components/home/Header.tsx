'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ThumbsUp, ThumbsDown, AlertTriangle, CheckCircle, Clock,
  MessageSquare, Package, Shield, Ban, FileText,
  Star, Megaphone, Heart, Bell,
} from 'lucide-react';
import { useAuthStore, useUIStore, useGlobalStore } from '@/lib/store';
import { useAuthContext } from '@/components/providers/AuthProvider';

import { http } from '@/lib/http-client';
import { api, authApi, notificationsApi, messagesApi } from '@/lib/api';
import { cn, getAdImageUrl } from '@/lib/utils';
import { safeArray, normalizeNotificationArray, safeSlice } from '@/lib/safe-data';

import toast from 'react-hot-toast';
import { useSocket } from '@/hooks/useSocket';

import HeaderSearchBar from './HeaderSearchBar';
import HeaderActions from './HeaderActions';
import HeaderNavRow from './HeaderNavRow';
import type { ApiCategory, ApiLocation } from './headerUtils';
import {
  NOTIFICATION_ICONS,
  NOTIFICATION_COLORS,
  dispatchNotificationsChanged,
  subscribeNotificationsChanged,
} from '@/lib/notification-utils';

const RECENT_SEARCHES_KEY = 'ilist_recent_searches';
const MAX_RECENT_SEARCHES = 5;

export default function Header({
  variant = 'homepage',
  hideSearch = false,
}: {
  variant?: 'homepage' | 'default' | 'home' | 'dashboard';
  hideSearch?: boolean;
}) {
  const resolvedVariant = variant === 'home' || variant === 'homepage' ? 'homepage' : 'default';
  const router = useRouter();
  const { user, logout, isAuthenticated } = useAuthStore();
  const { toggleLoginModal, toggleLocationModal } = useUIStore();
  const { selectedLocation } = useGlobalStore();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('');
  const [selectedLocationState, setSelectedLocationState] = useState<string>('All Nigeria');
  const [selectedLocationSlug, setSelectedLocationSlug] = useState<string | null>(null);
  const [selectedLGA, setSelectedLGA] = useState<string | null>(null);

  // Sync with global store on mount and when it changes
  useEffect(() => {
    if (selectedLocation) {
      // Display as "State, LGA" format
      const stateName = selectedLocation.name || '';
      const lgaName = selectedLocation.lga || '';
      setSelectedLocationState(lgaName ? `${stateName}, ${lgaName}` : stateName);
      setSelectedLocationSlug(selectedLocation.slug);
      setSelectedLGA(selectedLocation.lga || null);
    } else {
      setSelectedLocationState('All Nigeria');
      setSelectedLocationSlug(null);
      setSelectedLGA(null);
    }
  }, [selectedLocation]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [searchResults, setSearchResults] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState<any[]>([]);
  const [recentMessages, setRecentMessages] = useState<any[]>([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [apiCategories, setApiCategories] = useState<ApiCategory[]>([]);
  const [apiLocations, setApiLocations] = useState<ApiLocation[]>([]);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const lastUnreadCountRef = useRef<number | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [categoriesRes, locationsRes] = await Promise.all([
          http.get('/categories'),
          http.get('/locations'),
        ]);

        if (categoriesRes.data?.data) {
          setApiCategories(categoriesRes.data.data);
        }
        if (locationsRes.data?.data) {
          setApiLocations(locationsRes.data.data);
        }
      } catch (error) {
        console.error('Error fetching categories/locations:', error);
      }
    };
    
    fetchData();
  }, []);

  const { authState } = useAuthContext();
  const isAuthenticatedUser = authState === 'authenticated' || (isMounted && isAuthenticated);
  const isCompact = resolvedVariant === 'default';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
      if (notificationRef.current && !notificationRef.current.contains(e.target as Node)) {
        setNotificationOpen(false);
      }
      if (chatRef.current && !chatRef.current.contains(e.target as Node)) {
        setChatOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const saveRecentSearch = useCallback((term: string) => {
    if (!term.trim()) return;
    const updated = [term, ...recentSearches.filter(s => s !== term)].slice(0, MAX_RECENT_SEARCHES);
    setRecentSearches(updated);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  }, [recentSearches]);

  const performSearch = useCallback(async (query: string) => {
    if (query.length < 2) {
      setSearchResults(null);
      return;
    }
    
    setIsSearching(true);
    try {
      const response = await api.get(`/search?q=${encodeURIComponent(query)}`);
      const respData = response.data;
      const adsList = respData?.data || respData?.results || [];
      setSearchResults({
        ads: adsList.map((ad: any) => ({
          id: ad.id,
          title: ad.title,
          slug: ad.slug,
          price: ad.price,
          currency: ad.currency || 'NGN',
          thumbnail: getAdImageUrl(ad),
          location: ad.location?.name || ad.state || '',
        })),
        categories: [],
        locations: [],
        trending: respData?.trending || [],
        typo_correction: respData?.typo_correction || null,
      });
    } catch (error) {
      console.error('Search error:', error);
      setSearchResults(null);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleSearch = () => {
    if (searchQuery.trim()) {
      saveRecentSearch(searchQuery.trim());
      setShowSearchDropdown(false);
      const params = new URLSearchParams();
      params.append('q', searchQuery.trim());
      if (selectedCategorySlug) {
        params.append('category', selectedCategorySlug);
      }
      if (selectedLocationSlug) {
        params.append('location', selectedLocationSlug);
      }
      if (selectedLGA) {
        params.append('lga', selectedLGA);
      }
      router.push(`/ads?${params.toString()}`);
    }
  };

  const handleSearchResultClick = (type: 'ad' | 'category', item: any) => {
    saveRecentSearch(item.title || item.name);
    setShowSearchDropdown(false);
    setSearchQuery('');
    
    if (type === 'ad') {
      router.push(`/ad/${item.slug}`);
    } else {
      router.push(`/ads?category=${item.slug}`);
    }
  };

  const openLocationModal = () => {
    toggleLocationModal();
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      logout();
      
      // Clear all supabase-related localStorage
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.includes('supabase') || key.startsWith('sb-') || key.includes('auth') || key === 'authToken' || key === 'user' || key === 'admin_token' || key === 'admin_user')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(key => localStorage.removeItem(key));
      
      ['token', 'admin_token', 'sb:token', 'sb-refresh-token', 'ilist-supabase-auth-token'].forEach((name) => {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
      });
      
      sessionStorage.clear();
      sessionStorage.setItem('just_logged_out', 'true');
      
      await authApi.logout();
    } catch (error) {
      console.error('Logout error:', error);
    }
    
    setProfileMenuOpen(false);
    setIsLoggingOut(false);
    window.location.href = '/';
  };

  const handleRecentSearchClick = (term: string) => {
    setSearchQuery(term);
    saveRecentSearch(term);
    setShowSearchDropdown(false);
    router.push(`/ads?q=${encodeURIComponent(term)}`);
  };

  const removeRecentSearch = (e: React.MouseEvent, term: string) => {
    e.stopPropagation();
    const updated = recentSearches.filter(s => s !== term);
    setRecentSearches(updated);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  };

  const handleNewNotification = useCallback((notification: any) => {
    const key = notification?.id !== undefined && notification?.id !== null
      ? String(notification.id)
      : null;
    if (key) {
      if (notifiedIdsRef.current.has(key)) return;
      notifiedIdsRef.current.add(key);
    }

    setRecentNotifications(prev => {
      const safe = Array.isArray(prev) ? prev : [];
      if (key && safe.some((item: any) => String(item?.id) === key)) return safe;
      return [notification, ...safe].slice(0, 10);
    });
    const nextUnreadCount = (lastUnreadCountRef.current ?? 0) + 1;
    lastUnreadCountRef.current = nextUnreadCount;
    setUnreadCount(nextUnreadCount);
    // Let the mobile badge / notification centre sync without a reload.
    dispatchNotificationsChanged('header', { count: nextUnreadCount });

    const IconComponent = NOTIFICATION_ICONS[notification.type] || Bell;
    toast.custom(
      (t) => (
        <div
          className={`bg-white shadow-lg rounded-xl border border-slate-100 p-4 flex items-start gap-3 max-w-sm ${
            t.visible ? 'animate-enter' : 'animate-leave'
          }`}
        >
          <div className={`w-10 h-10 rounded-full ${NOTIFICATION_COLORS[notification.type] || 'bg-slate-100 text-slate-600'} flex items-center justify-center flex-shrink-0`}>
            <IconComponent className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-slate-900">{notification.title}</p>
            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{notification.message}</p>
          </div>
        </div>
      ),
      {
        duration: 5000,
        position: 'top-right',
      }
    );
  }, []);

  const handleNotificationsSync = useCallback((items: any[], count?: number) => {
    const normalized = normalizeNotificationArray(items);
    normalized.forEach((notification: any) => {
      if (notification?.id !== undefined && notification?.id !== null) {
        notifiedIdsRef.current.add(String(notification.id));
      }
    });
    setRecentNotifications(normalized);
    if (typeof count === 'number') {
      setUnreadCount(count);
      if (lastUnreadCountRef.current !== count) {
        lastUnreadCountRef.current = count;
        // Keep the mobile badge in sync without issuing another poll request.
        dispatchNotificationsChanged('header', { count });
      }
    }
  }, []);

  const handleUnreadCount = useCallback((count: number) => {
    setUnreadCount(count);
    if (lastUnreadCountRef.current !== count) {
      lastUnreadCountRef.current = count;
      dispatchNotificationsChanged('header', { count });
    }
  }, []);

  useEffect(() => {
    notifiedIdsRef.current.clear();
    lastUnreadCountRef.current = null;
    setRecentNotifications([]);
    setUnreadCount(0);
  }, [user?.id]);

  useSocket({
    userId: user?.id,
    onNotification: handleNewNotification,
    onNotificationsSync: handleNotificationsSync,
    onUnreadCount: handleUnreadCount,
  });

  const hasValidToken = useCallback(() => {
    if (typeof window === 'undefined') return false;
    let token: string | null = null;
    const stored = localStorage.getItem('user-auth-storage');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        token = parsed?.state?.token || null;
      } catch {}
    }
    if (!token) {
      const match = document.cookie.match(/(?:^|;\s*)token=([^;]+)/);
      token = match ? match[1] : null;
    }
    if (!token) return false;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.exp && payload.exp * 1000 < Date.now()) return false;
    } catch {}
    return true;
  }, []);

  useEffect(() => {
    if (authState === 'authenticated' && hasValidToken()) {
      fetchRecentMessages();
    }
  }, [authState, hasValidToken]);

  const fetchNotifications = async () => {
    try {
      const unreadRes = await api.get('/notifications/unread');
      const payload = unreadRes?.data;
      const rawItems = Array.isArray(payload?.data?.data)
        ? payload.data.data
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload)
            ? payload
            : [];
      const normalized = normalizeNotificationArray(rawItems);
      normalized.forEach((notification: any) => {
        if (notification?.id !== undefined && notification?.id !== null) {
          notifiedIdsRef.current.add(String(notification.id));
        }
      });
      setRecentNotifications(normalized);
      const count = typeof payload?.count === 'number'
        ? payload.count
        : typeof payload?.meta?.total === 'number'
          ? payload.meta.total
          : normalized.length;
      setUnreadCount(count);
      if (lastUnreadCountRef.current !== count) {
        lastUnreadCountRef.current = count;
        dispatchNotificationsChanged('header', { count });
      }
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
      setRecentNotifications([]);
    }
  };

  // Keep badge/dropdown in sync when notification pages mutate state.
  useEffect(() => {
    return subscribeNotificationsChanged(({ source }) => {
      if (source === 'header') return;
      if (authState === 'authenticated' && hasValidToken()) {
        fetchNotifications();
      }
    });
  }, [authState, hasValidToken]);

  const fetchRecentMessages = async () => {
    try {
      const res = await messagesApi.getConversations();
      const conversations = safeArray((res as any)?.data?.data ?? (res as any)?.data ?? []);
      setRecentMessages(safeSlice(conversations, 0, 5));
      const unreadCount = conversations.filter((c: any) => c.unread_count > 0).length;
      setUnreadMessagesCount(unreadCount);
    } catch (error) {
      console.error('Failed to fetch messages:', error);
    }
  };

  const handleMarkAsRead = async (notificationId: number) => {
    try {
      const res: any = await notificationsApi.markAsRead(notificationId);
      if (res?.error || res?.status >= 400) {
        console.error('Failed to mark as read:', res?.error || res?.statusText);
        toast.error('Failed to mark notification as read');
        return;
      }
      setRecentNotifications(prev => {
        const safe = Array.isArray(prev) ? prev : [];
        return safe.map(n => n.id === notificationId ? { ...n, read_at: new Date().toISOString(), is_read: true } : n);
      });
      const nextUnreadCount = Math.max(0, (lastUnreadCountRef.current ?? unreadCount) - 1);
      lastUnreadCountRef.current = nextUnreadCount;
      setUnreadCount(nextUnreadCount);
      dispatchNotificationsChanged('header', { count: nextUnreadCount });
    } catch (error) {
      console.error('Failed to mark as read:', error);
      toast.error('Failed to mark notification as read');
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const res: any = await notificationsApi.markAllAsRead();
      if (res?.error || res?.status >= 400) {
        console.error('Failed to mark all as read:', res?.error || res?.statusText);
        toast.error('Failed to mark all as read');
        return;
      }
      setRecentNotifications(prev => {
        const safe = Array.isArray(prev) ? prev : [];
        return safe.map(n => ({ ...n, read_at: new Date().toISOString(), is_read: true }));
      });
      setUnreadCount(0);
      lastUnreadCountRef.current = 0;
      dispatchNotificationsChanged('header', { count: 0 });
    } catch (error) {
      console.error('Failed to mark all as read:', error);
      toast.error('Failed to mark all as read');
    }
  };

  // Clicking a notification opens its dedicated details page (never a
  // type-based redirect). Contextual resource links live on that page.
  const handleNotificationClick = (notif: any) => {
    if (!notif.read_at) {
      handleMarkAsRead(notif.id);
    }
    setNotificationOpen(false);
    router.push(`/notifications/${notif.id}`);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-[100] w-full pt-[12px]" style={{ backgroundColor: '#087F5B' }}>
      <div className="shadow-header pb-0" style={{ backgroundColor: '#087F5B' }}>
        <div className="container-app">
          {/* ROW 1 — Main Header */}
          <div className={cn('flex flex-wrap items-center justify-start gap-3 md:gap-[15px] md:justify-between', resolvedVariant === 'homepage' ? 'min-h-[60px] md:min-h-[74px] md:flex-wrap lg:flex-nowrap' : 'h-16')}>
            {/* Logo */}
            <Link href="/" className="flex-shrink-0 order-1 md:order-1 lg:order-1">
              <Image 
                src="/icons/iList-white.png" 
                alt="iList" 
                width={96} 
                height={28} 
                className="h-5 md:h-6 w-auto" 
                priority
              />
            </Link>

            {/* Search */}
            {resolvedVariant === 'homepage' && !hideSearch && (
              <div className="hidden md:block flex-1 min-w-0 max-w-[1018px] pt-0 pb-[15px] order-2 md:order-3 lg:order-2 md:w-full md:basis-full lg:basis-auto">
                <HeaderSearchBar
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  selectedCategorySlug={selectedCategorySlug}
                  setSelectedCategorySlug={setSelectedCategorySlug}
                  selectedLocationState={selectedLocationState}
                  showSearchDropdown={showSearchDropdown}
                  setShowSearchDropdown={setShowSearchDropdown}
                  searchResults={searchResults}
                  isSearching={isSearching}
                  recentSearches={recentSearches}
                  setRecentSearches={setRecentSearches}
                  apiCategories={apiCategories}
                  searchRef={searchRef}
                  searchTimeoutRef={searchTimeoutRef}
                  onOpenLocationModal={openLocationModal}
                  onPerformSearch={performSearch}
                  onSaveRecentSearch={saveRecentSearch}
                  onSearch={handleSearch}
                  onSearchResultClick={handleSearchResultClick}
                  onRecentSearchClick={handleRecentSearchClick}
                  onRemoveRecentSearch={removeRecentSearch}
                />
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-2 shrink-0 order-3 md:order-2 lg:order-3">
              <HeaderActions
                isAuthenticatedUser={isAuthenticatedUser}
                user={user}
                isMounted={isMounted}
                notificationOpen={notificationOpen}
                setNotificationOpen={setNotificationOpen}
                profileMenuOpen={profileMenuOpen}
                setProfileMenuOpen={setProfileMenuOpen}
                notificationRef={notificationRef}
                profileRef={profileRef}
                unreadCount={unreadCount}
                recentNotifications={recentNotifications}
                isLoggingOut={isLoggingOut}
                toggleLoginModal={toggleLoginModal}
                onMarkAllAsRead={handleMarkAllAsRead}
                onNotificationClick={handleNotificationClick}
                onLogout={handleLogout}
              />
            </div>
          </div>

          {/* ROW 2 — Navigation and Selling Actions */}
          {!isCompact && (
            <HeaderNavRow variant={resolvedVariant} />
          )}
        </div>
      </div>
    </header>
  );
}
