'use client';

import Link from 'next/link';
import Image from 'next/image';
import {
  Bell, MessageSquare, User, ChevronDown, Check, BellOff,
  LayoutDashboard, Package, Plus, CreditCard, Settings, LogOut,
  ThumbsUp, ThumbsDown, AlertTriangle, CheckCircle, Clock,
  Star, Shield, Ban, FileText, Megaphone, Heart, TrendingUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { safeSlice } from '@/lib/safe-data';
import { getFullAvatarUrl } from './headerUtils';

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

function formatNotificationTime(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 2) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  
  const isThisYear = date.getFullYear() === now.getFullYear();
  if (isThisYear) {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

interface HeaderActionsProps {
  isAuthenticatedUser: boolean;
  user: any;
  isMounted: boolean;
  notificationOpen: boolean;
  setNotificationOpen: (value: boolean) => void;
  chatOpen: boolean;
  setChatOpen: (value: boolean) => void;
  profileMenuOpen: boolean;
  setProfileMenuOpen: (value: boolean) => void;
  notificationRef: React.RefObject<HTMLDivElement>;
  chatRef: React.RefObject<HTMLDivElement>;
  profileRef: React.RefObject<HTMLDivElement>;
  unreadCount: number;
  recentNotifications: any[];
  recentMessages: any[];
  unreadMessagesCount: number;
  isLoggingOut: boolean;
  toggleLoginModal: () => void;
  onMarkAllAsRead: () => void;
  onNotificationClick: (notif: any) => void;
  onMessageClick: (conversation: any) => void;
  onLogout: () => void;
}

export default function HeaderActions({
  isAuthenticatedUser,
  user,
  isMounted,
  notificationOpen,
  setNotificationOpen,
  chatOpen,
  setChatOpen,
  profileMenuOpen,
  setProfileMenuOpen,
  notificationRef,
  chatRef,
  profileRef,
  unreadCount,
  recentNotifications,
  recentMessages,
  unreadMessagesCount,
  isLoggingOut,
  toggleLoginModal,
  onMarkAllAsRead,
  onNotificationClick,
  onMessageClick,
  onLogout,
}: HeaderActionsProps) {
  return (
      <div className="hidden md:flex items-center gap-0.5">
        {(isAuthenticatedUser) ? (
          <>
            {/* Notifications Bell with Tabs */}
            <div className="relative" ref={notificationRef}>
              <button 
                onClick={() => setNotificationOpen(!notificationOpen)}
                className="p-2.5 rounded-xl relative hover:bg-white/10 transition-colors"
              >
                <Bell className="w-5 h-5 text-white" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-medium">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-dropdown border border-slate-100 animate-fade-in z-[9999]">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-semibold text-slate-900 text-sm">Notifications</h3>
                    {unreadCount > 0 && (
                      <button 
                        onClick={onMarkAllAsRead}
                        className="text-xs text-primary-600 hover:text-primary-700 flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto">
                    {!Array.isArray(recentNotifications) || recentNotifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-slate-500">
                        <BellOff className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                        No notifications
                      </div>
                    ) : (
                      safeSlice(recentNotifications, 0, 5).map((notif: any) => {
                        const IconComponent = NOTIFICATION_ICONS[notif.type] || Bell;
                        const iconColor = NOTIFICATION_COLORS[notif.type] || 'bg-slate-100 text-slate-600';
                        return (
                          <div 
                            key={notif.id}
                            onClick={() => onNotificationClick(notif)}
                            className={cn(
                              "px-4 py-3 hover:bg-slate-50 border-b border-slate-50 last:border-0 cursor-pointer transition-colors",
                              !notif.read_at && "bg-primary-50/50"
                            )}
                          >
                            <div className="flex items-start gap-3">
                              <div className={cn("w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0", iconColor)}>
                                <IconComponent className="w-5 h-5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-900">{notif.title}</p>
                                <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{notif.message}</p>
                                {notif.created_at && (
                                  <p className="text-xs text-slate-400 mt-1">
                                    {formatNotificationTime(notif.created_at)}
                                  </p>
                                )}
                              </div>
                              {!notif.read_at && (
                                <div className="w-2 h-2 bg-primary-500 rounded-full flex-shrink-0 mt-2"></div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="px-4 py-3 border-t border-slate-100">
                    <Link 
                      href="/dashboard/notifications"
                      className="block text-center text-sm text-primary-600 hover:text-primary-700 font-medium"
                      onClick={() => setNotificationOpen(false)}
                    >
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>
      
            <div className="relative" ref={chatRef}>
              <button
                onClick={() => setChatOpen(!chatOpen)}
                className="p-2.5 rounded-xl relative"
              >
                <MessageSquare className="w-5 h-5 text-white" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center font-medium">
                    {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                  </span>
                )}
              </button>

              {chatOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-dropdown border border-slate-100 animate-fade-in z-[9999]">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-slate-900">Messages</h3>
                      <Link
                        href="/dashboard/messages"
                        onClick={() => setChatOpen(false)}
                        className="text-xs text-primary-600 hover:text-primary-700 font-medium"
                      >
                        View all
                      </Link>
                    </div>
                  </div>

                  <div className="max-h-80 overflow-y-auto">
                    {recentMessages.length === 0 ? (
                      <div className="px-4 py-8 text-center text-slate-500">
                        <MessageSquare className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                        <p className="text-sm">No messages yet</p>
                        <p className="text-xs text-slate-400 mt-1">When buyers message you, they will appear here</p>
                      </div>
                    ) : (
                      safeSlice(recentMessages, 0, 5).map((conversation: any) => (
                        <div
                          key={conversation.id}
                          onClick={() => {
                            setChatOpen(false);
                            onMessageClick(conversation);
                          }}
                          className="px-4 py-3 hover:bg-slate-50 border-b border-slate-50 last:border-0 cursor-pointer transition-colors"
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center flex-shrink-0">
                              <User className="w-5 h-5 text-primary-600" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-medium text-slate-900 truncate">
                                  {conversation.sender?.name || conversation.receiver?.name || 'User'}
                                </p>
                                {conversation.unread_count > 0 && (
                                  <span className="bg-primary-600 text-white text-xs px-1.5 py-0.5 rounded-full ml-2">
                                    {conversation.unread_count}
                                  </span>
                                )}
                              </div>
                              {conversation.ad && (
                                <p className="text-xs text-primary-600 truncate">
                                  Re: {conversation.ad.title}
                                </p>
                              )}
                              <p className="text-xs text-slate-500 mt-0.5 truncate">
                                {conversation.last_message?.content || conversation.last_message?.substring(0, 50) || 'No messages yet'}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {recentMessages.length > 0 && (
                    <div className="px-4 py-3 border-t border-slate-100">
                      <Link
                        href="/dashboard/messages"
                        onClick={() => setChatOpen(false)}
                        className="block text-center text-sm text-primary-600 hover:text-primary-700 font-medium"
                      >
                        View all messages
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
      
            {/* User Menu */}
            <div className="relative ml-1" ref={profileRef}>
              <button
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-white/10 transition-colors"
              >
                <div className="relative w-9 h-9 rounded-full overflow-hidden bg-white/20 flex items-center justify-center ring-2 ring-white/45 shadow-sm transition-transform duration-200 hover:scale-[1.04]">
                  {(() => {
                    const avatarUrl = getFullAvatarUrl(user);
                    return avatarUrl ? (
                      <Image 
                        src={avatarUrl} 
                        alt={user?.name || 'User'} 
                        fill
                        sizes="36px"
                        className="object-cover"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          target.style.display = 'none';
                        }}
                      />
                    ) : (
                      <span className="text-white font-semibold text-sm tracking-tight">
                        {user?.name?.split(' ').map((n: string) => n.charAt(0)).join('').slice(0, 2).toUpperCase() || 'U'}
                      </span>
                    );
                  })()}
                </div>
                <span className="hidden lg:inline text-sm font-medium text-white/95 max-w-[130px] truncate">{user?.name?.split(' ')[0]}</span>
                <ChevronDown className="hidden lg:block w-3.5 h-3.5 text-white/75" />
              </button>

              {profileMenuOpen && (
                <div
                  className="absolute right-0 mt-2 w-52 py-1.5 bg-white dark:bg-gray-800 rounded-[7px] shadow-xl shadow-black/5 border border-gray-100 dark:border-gray-700 z-[9999] overflow-hidden animate-fade-in"
                  style={{ animation: 'fadeSlideIn 0.15s ease-out' }}
                >
                  <style>{`@keyframes fadeSlideIn { from { opacity: 0; transform: translateY(-6px) scale(0.96); } to { opacity: 1; transform: translateY(0) scale(1); } }`}</style>
                  <Link
                    href="/dashboard"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors"
                  >
                    <LayoutDashboard className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                    Dashboard
                  </Link>
                  <Link
                    href="/dashboard/my-ads"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors"
                  >
                    <Package className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                    My Ads
                  </Link>
                  <Link
                    href="/dashboard/wallet"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors"
                  >
                    <CreditCard className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                    Wallet
                  </Link>
                  <Link
                    href="/dashboard/settings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors"
                  >
                    <Settings className="w-4 h-4 text-gray-400 dark:text-gray-500" />
                    Settings
                  </Link>
                  <div className="mx-3 my-1 border-t border-gray-100 dark:border-gray-700" />
                  <button
                    onClick={onLogout}
                    disabled={isLoggingOut}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors w-full"
                  >
                    <LogOut className="w-4 h-4" />
                    {isLoggingOut ? 'Logging out...' : 'Logout'}
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <button
              onClick={toggleLoginModal}
              className="md:px-3 lg:px-4 md:py-2 lg:py-2 text-white hover:text-primary-100 font-medium transition-colors text-sm"
            >
              Login
            </button>
          </>
        )}
        <Link
          href="/post-ad"
          className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-primary-700 hover:bg-primary-50 rounded-lg text-sm font-semibold shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
          Sell
        </Link>
      </div>
  );
}
