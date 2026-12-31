import {
  Bell, ThumbsUp, ThumbsDown, AlertTriangle, CheckCircle, Clock,
  MessageSquare, Package, Shield, Ban, FileText,
  Star, Megaphone, Heart, BadgeCheck, Sparkles, Eye,
  Search, ShieldAlert,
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
  ad_removed: ShieldAlert,
  ad_published: CheckCircle,
  ad_pending: Clock,
  ad_paused: Clock,
  ad_reactivated: CheckCircle,
  ad_closed: CheckCircle,
  ad_appeal_submitted: FileText,
  ad_appeal_decision: CheckCircle,
  new_message: MessageSquare,
  new_ad_followed: Package,
  account_verified: Shield,
  account_suspended: AlertTriangle,
  account_banned: Ban,
  account_unsuspended: ThumbsUp,
  seller_verified: BadgeCheck,
  seller_verification_revoked: ShieldAlert,
  seller_badge_activated: BadgeCheck,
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
  saved_search_match: Search,
  new_view: Eye,
  welcome: Sparkles,
};

export const NOTIFICATION_COLORS: Record<string, string> = {
  ad_approved: 'bg-emerald-100 text-emerald-600',
  ad_rejected: 'bg-red-100 text-red-600',
  ad_deleted: 'bg-red-100 text-red-600',
  ad_removed: 'bg-red-100 text-red-600',
  ad_published: 'bg-emerald-100 text-emerald-600',
  ad_pending: 'bg-amber-100 text-amber-600',
  ad_paused: 'bg-amber-100 text-amber-600',
  ad_reactivated: 'bg-emerald-100 text-emerald-600',
  ad_closed: 'bg-slate-100 text-slate-600',
  ad_appeal_submitted: 'bg-amber-100 text-amber-600',
  ad_appeal_decision: 'bg-blue-100 text-blue-600',
  new_message: 'bg-blue-100 text-blue-600',
  new_ad_followed: 'bg-violet-100 text-violet-600',
  account_verified: 'bg-emerald-100 text-emerald-600',
  account_suspended: 'bg-amber-100 text-amber-600',
  account_banned: 'bg-red-100 text-red-600',
  account_unsuspended: 'bg-emerald-100 text-emerald-600',
  seller_verified: 'bg-emerald-100 text-emerald-600',
  seller_verification_revoked: 'bg-amber-100 text-amber-600',
  seller_badge_activated: 'bg-emerald-100 text-emerald-600',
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
  ad_removed: 'Ad Removed',
  ad_published: 'Ad Published',
  ad_pending: 'Ad Pending Review',
  ad_paused: 'Ad Paused',
  ad_reactivated: 'Ad Reactivated',
  ad_closed: 'Ad Closed',
  ad_appeal_submitted: 'Appeal Submitted',
  ad_appeal_decision: 'Appeal Decision',
  new_message: 'New Message',
  new_ad_followed: 'New Listing',
  new_favorite: 'Ad Saved',
  account_verified: 'Account Verified',
  account_suspended: 'Account Suspended',
  account_banned: 'Account Banned',
  account_unsuspended: 'Account Restored',
  seller_verified: 'Seller Verified',
  seller_verification_revoked: 'Verification Removed',
  seller_badge_activated: 'Seller Badge',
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
function normalizeActionHref(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const value = raw.trim();
  // Allow relative paths
  if (value.startsWith('/')) return value;
  // Convert absolute URLs to relative when possible so Next Link works cleanly
  try {
    const url = new URL(value);
    if (typeof window !== 'undefined' && url.origin !== window.location.origin) {
      // Still allow same-app absolute links if they point to a known path
      return url.pathname + url.search + url.hash;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export function getNotificationAction(
  notif: Pick<NotificationItem, 'type' | 'data'>,
  currentUserId?: number | string | null,
): NotificationAction | null {
  const d = (notif.data ?? {}) as Record<string, any>;
  const explicitHref = normalizeActionHref(d.action_url);
  const explicitLabel = typeof d.action_label === 'string' && d.action_label.trim() ? d.action_label.trim() : null;
  if (explicitHref) {
    return { label: explicitLabel || 'View Details', href: explicitHref };
  }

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
    case 'ad_paused':
    case 'ad_closed':
      return { label: 'View My Ads', href: '/dashboard/my-ads' };

    case 'ad_removed':
      return d.ad_id
        ? { label: 'View Removal Details', href: `/dashboard/my-ads/${d.ad_id}?tab=removed` }
        : { label: 'View My Ads', href: '/dashboard/my-ads?tab=removed' };

    case 'ad_appeal_submitted':
    case 'ad_appeal_decision':
      return d.ad_id
        ? { label: 'View Details', href: `/dashboard/my-ads/${d.ad_id}?tab=removed` }
        : { label: 'View My Ads', href: '/dashboard/my-ads?tab=removed' };

    case 'ad_approved':
    case 'ad_published':
    case 'ad_reactivated':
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
  count?: number;
}

export function dispatchNotificationsChanged(
  source?: string,
  detail?: Omit<NotificationsChangedDetail, 'source'>,
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<NotificationsChangedDetail>(NOTIFICATIONS_CHANGED_EVENT, {
      detail: { source, ...(detail ?? {}) },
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
