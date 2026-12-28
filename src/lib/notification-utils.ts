import {
  Bell, ThumbsUp, ThumbsDown, AlertTriangle, CheckCircle, Clock,
  MessageSquare, Package, CreditCard, TrendingUp, Shield, Ban, FileText,
  Star, Megaphone, Heart, Wallet, Store, BadgeCheck, Sparkles, Eye,
  UserPlus, Search, ShieldAlert,
} from 'lucide-react';
import type { Notification } from '@/types';

/** Notification shape returned by the Laravel NotificationResource. */
export interface NotificationItem extends Omit<Notification, 'user_id'> {
  user_id?: number | string;
  data?: Record<string, any> | null;
}

export const NOTIFICATION_ICONS: Record<string, any> = {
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
  payment_success: CreditCard,
  payment_expired: Clock,
  promotion_activated: TrendingUp,
  promotion_expired: TrendingUp,
  boost_activated: TrendingUp,
  boost: TrendingUp,
  wallet_funding: Wallet,
  wallet_funded: Wallet,
  account_verified: Shield,
  account_suspended: AlertTriangle,
  account_banned: Ban,
  account_unsuspended: ThumbsUp,
  seller_verified: BadgeCheck,
  seller_verification_revoked: ShieldAlert,
  seller_badge_activated: BadgeCheck,
  business_badge_activated: BadgeCheck,
  verification_submitted: FileText,
  verification_approved: BadgeCheck,
  verification_rejected: ShieldAlert,
  verification_documents_requested: FileText,
  new_review: Star,
  review_received: Star,
  report_received: FileText,
  report_actioned: FileText,
  admin_broadcast: Megaphone,
  admin_login: Shield,
  new_favorite: Heart,
  system_notice: AlertTriangle,
  store_created: Store,
  store_verified: BadgeCheck,
  store_suspended: AlertTriangle,
  store_activated: CheckCircle,
  store_followed: UserPlus,
  saved_search_match: Search,
  new_view: Eye,
  welcome: Sparkles,
};

export const NOTIFICATION_COLORS: Record<string, string> = {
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
  payment_success: 'bg-emerald-100 text-emerald-600',
  payment_expired: 'bg-slate-100 text-slate-600',
  promotion_activated: 'bg-purple-100 text-purple-600',
  promotion_expired: 'bg-slate-100 text-slate-600',
  boost_activated: 'bg-purple-100 text-purple-600',
  boost: 'bg-purple-100 text-purple-600',
  wallet_funding: 'bg-emerald-100 text-emerald-600',
  wallet_funded: 'bg-emerald-100 text-emerald-600',
  account_verified: 'bg-emerald-100 text-emerald-600',
  account_suspended: 'bg-amber-100 text-amber-600',
  account_banned: 'bg-red-100 text-red-600',
  account_unsuspended: 'bg-emerald-100 text-emerald-600',
  seller_verified: 'bg-emerald-100 text-emerald-600',
  seller_verification_revoked: 'bg-amber-100 text-amber-600',
  seller_badge_activated: 'bg-emerald-100 text-emerald-600',
  business_badge_activated: 'bg-blue-100 text-blue-600',
  verification_submitted: 'bg-blue-100 text-blue-600',
  verification_approved: 'bg-emerald-100 text-emerald-600',
  verification_rejected: 'bg-red-100 text-red-600',
  verification_documents_requested: 'bg-amber-100 text-amber-600',
  new_review: 'bg-amber-100 text-amber-600',
  review_received: 'bg-amber-100 text-amber-600',
  report_received: 'bg-blue-100 text-blue-600',
  report_actioned: 'bg-blue-100 text-blue-600',
  admin_broadcast: 'bg-purple-100 text-purple-600',
  admin_login: 'bg-slate-100 text-slate-600',
  new_favorite: 'bg-red-100 text-red-600',
  system_notice: 'bg-slate-100 text-slate-600',
  store_created: 'bg-blue-100 text-blue-600',
  store_verified: 'bg-emerald-100 text-emerald-600',
  store_suspended: 'bg-red-100 text-red-600',
  store_activated: 'bg-emerald-100 text-emerald-600',
  store_followed: 'bg-blue-100 text-blue-600',
  saved_search_match: 'bg-violet-100 text-violet-600',
  new_view: 'bg-blue-100 text-blue-600',
  welcome: 'bg-violet-100 text-violet-600',
};

export function getNotificationIcon(type?: string): any {
  return (type && NOTIFICATION_ICONS[type]) || Bell;
}

export function getNotificationColor(type?: string): string {
  return (type && NOTIFICATION_COLORS[type]) || 'bg-slate-100 text-slate-600';
}

const TYPE_LABELS: Record<string, string> = {
  ad_approved: 'Ad Approved',
  ad_rejected: 'Ad Rejected',
  ad_deleted: 'Ad Removed',
  ad_published: 'Ad Published',
  ad_pending: 'Ad Pending Review',
  new_message: 'New Message',
  new_ad_followed: 'New Listing',
  new_favorite: 'Ad Saved',
  payment_received: 'Payment Received',
  payment_approved: 'Payment Approved',
  payment_rejected: 'Payment Rejected',
  payment_success: 'Payment Successful',
  payment_expired: 'Payment Expired',
  promotion_activated: 'Promotion Activated',
  promotion_expired: 'Promotion Expired',
  boost_activated: 'Boost Activated',
  boost: 'Boost',
  wallet_funding: 'Wallet Funding',
  wallet_funded: 'Wallet Funded',
  account_verified: 'Account Verified',
  account_suspended: 'Account Suspended',
  account_banned: 'Account Banned',
  account_unsuspended: 'Account Restored',
  seller_verified: 'Seller Verified',
  seller_verification_revoked: 'Verification Removed',
  seller_badge_activated: 'Seller Badge',
  business_badge_activated: 'Business Badge',
  verification_submitted: 'Verification Submitted',
  verification_approved: 'Verification Approved',
  verification_rejected: 'Verification Rejected',
  verification_documents_requested: 'Documents Requested',
  new_review: 'New Review',
  review_received: 'New Review',
  report_received: 'Report Received',
  report_actioned: 'Report Update',
  admin_broadcast: 'Announcement',
  system_notice: 'Notice',
  admin_login: 'Security Alert',
  store_created: 'Store Created',
  store_verified: 'Store Verified',
  store_suspended: 'Store Suspended',
  store_activated: 'Store Activated',
  store_followed: 'New Store Follower',
  saved_search_match: 'Saved Search Match',
  new_view: 'Ad View',
  welcome: 'Welcome',
};

export function getNotificationTypeLabel(type?: string): string {
  if (!type) return 'Notification';
  if (TYPE_LABELS[type]) return TYPE_LABELS[type];
  // Unknown types (e.g. legacy Laravel class names) — humanize snake_case,
  // and fall back to a generic label for fully-qualified class names.
  if (type.includes('\\')) {
    const short = type.split('\\').pop() || '';
    return short.replace(/([a-z])([A-Z])/g, '$1 $2').trim() || 'Notification';
  }
  return type
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isNotificationUnread(notif: Pick<NotificationItem, 'read_at' | 'is_read'>): boolean {
  return !notif.read_at;
}

/** ISO timestamp for a notification: the resource's created_at_iso wins over the humanised created_at. */
export function getNotificationDateValue(notif: Pick<NotificationItem, 'created_at' | 'created_at_iso'>): string {
  return notif.created_at_iso || notif.created_at || '';
}

export function formatNotificationRelativeTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  const hours = Math.floor(diffMs / 3600000);
  const days = Math.floor(diffMs / 86400000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 2) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return formatNotificationDate(value);
}

export function formatNotificationDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  const isThisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(isThisYear ? {} : { year: 'numeric' as const }),
  });
}

export function formatNotificationDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export interface NotificationAction {
  label: string;
  href: string;
}

/**
 * Resolve the contextual destination for a notification from its type and
 * the metadata the backend actually stored in `data`. Returns null when no
 * valid existing route can be built (never invents IDs or URLs).
 *
 * Note: `/ad/[slug]` only resolves by slug (backend `show` queries by slug
 * and active ads), so an ad_id alone must not be linked there — owner
 * destinations (/dashboard/my-ads, /ad/edit/[id]) are used instead.
 */
export function getNotificationAction(
  notif: Pick<NotificationItem, 'type' | 'data'>,
  currentUserId?: number | string | null,
): NotificationAction | null {
  const d = (notif.data ?? {}) as Record<string, any>;
  const slug = typeof d.ad_slug === 'string' && d.ad_slug ? d.ad_slug : null;
  const viewListing: NotificationAction | null = slug ? { label: 'View Listing', href: `/ad/${slug}` } : null;

  switch (notif.type) {
    case 'new_message':
      // Backend payloads carry sender/ad ids but no conversation_id, and
      // /dashboard/messages has no deep-link param — the inbox is the
      // valid destination.
      return { label: 'Open Conversation', href: '/dashboard/messages' };

    case 'ad_pending':
      // Not publicly visible yet, so link to the owner's listings.
      return { label: 'View My Listing', href: '/dashboard/my-ads' };

    case 'ad_rejected':
      return d.ad_id
        ? { label: 'Review Listing', href: `/ad/edit/${d.ad_id}` }
        : { label: 'View My Ads', href: '/dashboard/my-ads' };

    case 'ad_deleted':
      return { label: 'View My Ads', href: '/dashboard/my-ads' };

    case 'ad_approved':
    case 'ad_published':
      return viewListing ?? { label: 'View My Listing', href: '/dashboard/my-ads' };

    case 'new_review':
    case 'review_received': {
      // Recipient is the reviewed seller; their public reviews page exists.
      const uid = currentUserId ?? d.seller_id ?? d.user_id;
      return uid
        ? { label: 'View Reviews', href: `/seller/${uid}/reviews` }
        : { label: 'View Reviews', href: '/dashboard/reviews' };
    }

    case 'new_favorite':
      if (viewListing) return viewListing;
      return d.favoriter_id ? { label: 'View Profile', href: `/seller/${d.favoriter_id}` } : null;

    case 'new_ad_followed':
      if (viewListing) return viewListing;
      return d.seller_id ? { label: 'View Profile', href: `/seller/${d.seller_id}` } : null;

    case 'saved_search_match':
      return viewListing;

    case 'promotion_activated':
    case 'promotion_expired':
    case 'boost_activated':
    case 'boost':
      return slug
        ? { label: 'View Promoted Listing', href: `/ad/${slug}` }
        : { label: 'View Promoted Listing', href: '/dashboard/my-ads' };

    case 'payment_received':
    case 'payment_approved':
    case 'payment_rejected':
    case 'payment_success':
    case 'payment_expired':
    case 'wallet_funding':
    case 'wallet_funded':
      return { label: 'View Wallet', href: '/dashboard/wallet' };

    case 'store_created':
    case 'store_verified':
    case 'store_activated':
      return d.store_slug ? { label: 'View Store', href: `/store/${d.store_slug}` } : null;

    case 'store_followed':
      if (d.store_slug) return { label: 'View Store', href: `/store/${d.store_slug}` };
      return d.follower_id ? { label: 'View Profile', href: `/seller/${d.follower_id}` } : null;

    case 'verification_rejected':
    case 'verification_documents_requested':
      return { label: 'View Settings', href: '/dashboard/settings' };

    default:
      return null;
  }
}

// --- Cross-component sync -------------------------------------------------
// The header keeps its own notification state; pages dispatch this event
// after mutations so the badge/dropdown refresh immediately (and vice
// versa). `source` lets the originator skip its own echo refetch.

export const NOTIFICATIONS_CHANGED_EVENT = 'ilist:notifications-changed';

export interface NotificationsChangedDetail {
  source?: string;
}

export function dispatchNotificationsChanged(source?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<NotificationsChangedDetail>(NOTIFICATIONS_CHANGED_EVENT, {
      detail: { source },
    }),
  );
}

export function subscribeNotificationsChanged(
  handler: (detail: NotificationsChangedDetail) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<NotificationsChangedDetail>).detail ?? {};
    handler(detail);
  };
  window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, listener);
  return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, listener);
}
