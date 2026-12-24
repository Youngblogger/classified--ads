'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  Menu, ThumbsUp, ThumbsDown, AlertTriangle, CheckCircle, Clock,
  MessageSquare, Package, CreditCard, TrendingUp, Shield, Ban, FileText,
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

const NOTIFICATION_ICONS: Record<string, any> = {
  ad_approved: ThumbsUp,
  ad_rejected: ThumbsDown,
  ad_deleted: AlertTriangle,
  ad_published: CheckCircle,
  ad_pending: Clock,
  new_message: MessageSquare,
  new_ad_followed: Package,
  payment_received: CreditCard,
  payment_approved: CreditCard,
  payment_rejected: CreditCard,
  promotion_activated: TrendingUp,
  promotion_expired: TrendingUp,
  account_verified: Shield,
  account_suspended: AlertTriangle,
  account_banned: Ban,
  account_unsuspended: ThumbsUp,
  new_review: Star,
  review_received: Star,
  report_received: FileText,
  report_actioned: FileText,
  admin_broadcast: Megaphone,
  new_favorite: Heart,
  system_notice: AlertTriangle,
};

const NOTIFICATION_COLORS: Record<string, string> = {
  ad_approved: 'bg-emerald-100 text-emerald-600',
  ad_rejected: 'bg-red-100 text-red-600',
  ad_deleted: 'bg-red-100 text-red-600',
  ad_published: 'bg-emerald-100 text-emerald-600',
  ad_pending: 'bg-amber-100 text-amber-600',
  new_message: 'bg-blue-100 text-blue-600',
  new_ad_followed: 'bg-violet-100 text-violet-600',
  payment_received: 'bg-emerald-100 text-emerald-600',
  payment_approved: 'bg-emerald-100 text-emerald-600',
  payment_rejected: 'bg-red-100 text-red-600',
  promotion_activated: 'bg-purple-100 text-purple-600',
  promotion_expired: 'bg-slate-100 text-slate-600',
  account_verified: 'bg-emerald-100 text-emerald-600',
  account_suspended: 'bg-amber-100 text-amber-600',
  account_banned: 'bg-red-100 text-red-600',
  account_unsuspended: 'bg-emerald-100 text-emerald-600',
  new_review: 'bg-amber-100 text-amber-600',
  review_received: 'bg-amber-100 text-amber-600',
  report_received: 'bg-blue-100 text-blue-600',
  report_actioned: 'bg-blue-100 text-blue-600',
  admin_broadcast: 'bg-purple-100 text-purple-600',
  new_favorite: 'bg-red-100 text-red-600',
  system_notice: 'bg-slate-100 text-slate-600',
};

const RECENT_SEARCHES_KEY = 'ilist_recent_searches';
const MAX_RECENT_SEARCHES = 5;

export default function Header({ variant = 'homepage', onMenuToggle }: { variant?: 'homepage' | 'default' | 'home' | 'dashboard'; onMenuToggle?: () => void }) {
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
    setRecentNotifications(prev => {
      const safe = Array.isArray(prev) ? prev : [];
      return [notification, ...safe].slice(0, 10);
    });
    setUnreadCount(prev => prev + 1);
    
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

  useSocket({
    userId: user?.id,
    onNotification: handleNewNotification,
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
      fetchNotifications();
      fetchRecentMessages();
    }
  }, [authState, hasValidToken]);

  const fetchNotifications = async () => {
    try {
      const [countRes, unreadRes] = await Promise.all([
        api.get('/notifications/unread-count'),
        api.get('/notifications/unread'),
      ]);
      setUnreadCount(countRes?.data?.count || 0);
      const normalized = normalizeNotificationArray(unreadRes?.data);
      setRecentNotifications(normalized);
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
      setRecentNotifications([]);
    }
  };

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
      await notificationsApi.markAsRead(notificationId);
      setRecentNotifications(prev => {
        const safe = Array.isArray(prev) ? prev : [];
        return safe.map(n => n.id === notificationId ? { ...n, read_at: new Date().toISOString() } : n);
      });
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Failed to mark as read:', error);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setRecentNotifications(prev => {
        const safe = Array.isArray(prev) ? prev : [];
        return safe.map(n => ({ ...n, read_at: new Date().toISOString() }));
      });
      setUnreadCount(0);
    } catch (error) {
      console.error('Failed to mark all as read:', error);
    }
  };

  const handleNotificationClick = (notif: any) => {
    if (!notif.read_at) {
      handleMarkAsRead(notif.id);
    }
    
    switch (notif.type) {
      case 'ad_approved':
      case 'ad_rejected':
      case 'ad_deleted':
      case 'ad_published':
      case 'ad_pending':
        if (notif.data?.ad_slug) {
          router.push(`/ad/${notif.data.ad_slug}`);
        } else if (notif.data?.ad_id) {
          router.push(`/ad/${notif.data.ad_id}`);
        } else {
          router.push('/dashboard/my-ads');
        }
        break;
      case 'new_message':
        if (notif.data?.conversation_id) {
          router.push(`/dashboard/messages?conversation=${notif.data.conversation_id}`);
        } else {
          router.push('/dashboard/messages');
        }
        break;
      case 'payment_received':
      case 'payment_approved':
      case 'payment_rejected':
        router.push('/dashboard/payments');
        break;
      case 'promotion_activated':
      case 'promotion_expired':
        if (notif.data?.ad_id) {
          router.push(`/dashboard/my-ads?highlight=${notif.data.ad_id}`);
        } else {
          router.push('/dashboard/promotions');
        }
        break;
      case 'new_review':
      case 'review_received':
        if (notif.data?.ad_id) {
          router.push(`/ad/${notif.data.ad_id}`);
        } else {
          router.push('/dashboard/reviews');
        }
        break;
      case 'new_favorite':
      case 'new_ad_followed':
        if (notif.data?.ad_slug) {
          router.push(`/ad/${notif.data.ad_slug}`);
        } else if (notif.data?.ad_id) {
          router.push(`/ad/${notif.data.ad_id}`);
        }
        break;
      default:
        router.push('/dashboard/notifications');
    }
    setNotificationOpen(false);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-[100] w-full" style={{ backgroundColor: '#3db83a' }}>
      <div className="shadow-header" style={{ backgroundColor: '#3db83a' }}>
        <div className="container-app">
          {/* ROW 1 — Main Header */}
          <div className={cn('flex flex-wrap items-center justify-start gap-3 md:gap-5 md:justify-between', resolvedVariant === 'homepage' ? 'min-h-[68px] md:min-h-[82px] md:flex-wrap lg:flex-nowrap' : 'h-16')}>
            {/* Logo */}
            <Link href="/" className="flex-shrink-0 order-1 md:order-1 lg:order-1">
              <Image 
                src="/icons/iList-white.png" 
                alt="iList" 
                width={120} 
                height={40} 
                className="h-9 md:h-10 w-auto" 
                priority
              />
            </Link>

            {/* Search */}
            {resolvedVariant === 'homepage' && (
              <div className="hidden md:block flex-1 min-w-0 max-w-[1018px] pt-5 pb-2 order-2 md:order-3 lg:order-2 md:w-full md:basis-full lg:basis-auto">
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
              {resolvedVariant === 'default' && (
                <button
                  onClick={() => onMenuToggle?.()}
                  className="lg:hidden p-2 rounded-xl text-white"
                >
                  <Menu className="w-6 h-6" />
                </button>
              )}
              <HeaderActions
                isAuthenticatedUser={isAuthenticatedUser}
                user={user}
                isMounted={isMounted}
                notificationOpen={notificationOpen}
                setNotificationOpen={setNotificationOpen}
                chatOpen={chatOpen}
                setChatOpen={setChatOpen}
                profileMenuOpen={profileMenuOpen}
                setProfileMenuOpen={setProfileMenuOpen}
                notificationRef={notificationRef}
                chatRef={chatRef}
                profileRef={profileRef}
                unreadCount={unreadCount}
                recentNotifications={recentNotifications}
                recentMessages={recentMessages}
                unreadMessagesCount={unreadMessagesCount}
                isLoggingOut={isLoggingOut}
                toggleLoginModal={toggleLoginModal}
                onMarkAllAsRead={handleMarkAllAsRead}
                onNotificationClick={handleNotificationClick}
                onMessageClick={(conversation: any) => {
                  router.push(`/dashboard/messages?conversation=${conversation.id}`);
                  setChatOpen(false);
                }}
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
