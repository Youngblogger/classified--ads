'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Bell, CheckCircle, MailOpen, Trash2, Loader2, Settings, AlertTriangle,
} from 'lucide-react';
import { notificationsApi } from '@/lib/api';
import { normalizeNotificationArray } from '@/lib/safe-data';
import {
  type NotificationItem,
  getNotificationIcon,
  getNotificationColor,
  getNotificationTypeLabel,
  getNotificationDateValue,
  formatNotificationRelativeTime,
  isNotificationUnread,
  dispatchNotificationsChanged,
  subscribeNotificationsChanged,
} from '@/lib/notification-utils';
import toast from 'react-hot-toast';

type ReadFilter = 'all' | 'unread' | 'read';

const READ_FILTERS: { value: ReadFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
];

const SOURCE = 'notifications-page';

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [markAllBusy, setMarkAllBusy] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deleteAllBusy, setDeleteAllBusy] = useState(false);

  const fetchUnreadCount = useCallback(async () => {
    const res: any = await notificationsApi.getUnreadCount();
    if (!res?.error && typeof res?.data?.count === 'number') {
      setUnreadCount(res.data.count);
    }
  }, []);

  const fetchPage = useCallback(async (filter: ReadFilter, pageNum: number, append: boolean) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setError(null);
    }
    try {
      const res: any = await notificationsApi.getList({
        page: pageNum,
        unread: filter === 'unread',
        read: filter === 'read',
      });
      if (res?.error || res?.status >= 400) {
        throw new Error(res?.error || res?.statusText || 'Failed to load notifications');
      }
      const payload = res?.data;
      const rawItems = Array.isArray(payload) ? payload : (payload?.data ?? []);
      const meta = Array.isArray(payload) ? null : (payload?.meta ?? null);
      const items = normalizeNotificationArray(rawItems) as unknown as NotificationItem[];
      setNotifications((prev) => {
        if (!append) return items;
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...items.filter((n) => !seen.has(n.id))];
      });
      setLastPage(meta?.last_page ?? pageNum);
      setPage(pageNum);
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
      if (!append) {
        setError(err instanceof Error ? err.message : 'Failed to load notifications');
        setNotifications([]);
      } else {
        toast.error('Failed to load more notifications');
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(readFilter, 1, false);
    fetchUnreadCount();
  }, [readFilter, fetchPage, fetchUnreadCount]);

  // Reflect mutations made elsewhere (e.g. header dropdown) without echoing our own.
  useEffect(() => {
    return subscribeNotificationsChanged(({ source }) => {
      if (source === SOURCE) return;
      fetchPage(readFilter, 1, false);
      fetchUnreadCount();
    });
  }, [fetchPage, fetchUnreadCount, readFilter]);

  const markAsRead = async (notification: NotificationItem) => {
    setBusyId(notification.id);
    try {
      const res: any = await notificationsApi.markAsRead(notification.id);
      if (res?.error || res?.status >= 400) throw new Error(res?.error || 'Failed to mark as read');
      const now = new Date().toISOString();
      setNotifications((prev) =>
        readFilter === 'unread'
          ? prev.filter((n) => n.id !== notification.id)
          : prev.map((n) => (n.id === notification.id ? { ...n, read_at: now, is_read: true } : n)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      dispatchNotificationsChanged(SOURCE);
    } catch (err) {
      console.error('Failed to mark as read:', err);
      toast.error('Failed to mark notification as read');
    } finally {
      setBusyId(null);
    }
  };

  const markAsUnread = async (notification: NotificationItem) => {
    setBusyId(notification.id);
    try {
      const res: any = await notificationsApi.markAsUnread(notification.id);
      if (res?.error || res?.status >= 400) throw new Error(res?.error || 'Failed to mark as unread');
      setNotifications((prev) =>
        readFilter === 'read'
          ? prev.filter((n) => n.id !== notification.id)
          : prev.map((n) => (n.id === notification.id ? { ...n, read_at: null, is_read: false } : n)),
      );
      setUnreadCount((prev) => prev + 1);
      dispatchNotificationsChanged(SOURCE);
    } catch (err) {
      console.error('Failed to mark as unread:', err);
      toast.error('Failed to mark notification as unread');
    } finally {
      setBusyId(null);
    }
  };

  const deleteNotification = async (notification: NotificationItem) => {
    setDeletingId(notification.id);
    try {
      const res: any = await notificationsApi.remove(String(notification.id));
      if (res?.error || res?.status >= 400) throw new Error(res?.error || 'Failed to delete notification');
      setNotifications((prev) => prev.filter((n) => n.id !== notification.id));
      if (isNotificationUnread(notification)) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
      toast.success('Notification deleted');
      dispatchNotificationsChanged(SOURCE);
    } catch (err) {
      console.error('Failed to delete notification:', err);
      toast.error('Failed to delete notification');
    } finally {
      setDeletingId(null);
    }
  };

  const markAllAsRead = async () => {
    if (unreadCount === 0) {
      toast('No unread notifications');
      return;
    }
    setMarkAllBusy(true);
    try {
      const res: any = await notificationsApi.markAllAsRead();
      if (res?.error || res?.status >= 400) throw new Error(res?.error || 'Failed to mark all as read');
      const now = new Date().toISOString();
      setNotifications((prev) =>
        readFilter === 'unread' ? [] : prev.map((n) => ({ ...n, read_at: n.read_at ?? now, is_read: true })),
      );
      setUnreadCount(0);
      toast.success('All notifications marked as read');
      dispatchNotificationsChanged(SOURCE);
    } catch (err) {
      console.error('Failed to mark all as read:', err);
      toast.error('Failed to mark all as read');
    } finally {
      setMarkAllBusy(false);
    }
  };

  const deleteAllNotifications = async () => {
    setDeleteAllBusy(true);
    try {
      const res: any = await notificationsApi.deleteAll();
      if (res?.error || res?.status >= 400) throw new Error(res?.error || 'Failed to delete all notifications');
      setNotifications([]);
      setUnreadCount(0);
      setLastPage(1);
      setConfirmDeleteAll(false);
      toast.success('All notifications deleted');
      dispatchNotificationsChanged(SOURCE);
    } catch (err) {
      console.error('Failed to delete all notifications:', err);
      toast.error('Failed to delete all notifications');
    } finally {
      setDeleteAllBusy(false);
    }
  };

  const emptyTitle =
    readFilter === 'unread'
      ? 'No unread notifications'
      : readFilter === 'read'
        ? 'No read notifications yet'
        : "You're all caught up!";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="text-gray-500 text-sm mt-1">
            {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}` : 'All caught up!'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={markAllAsRead}
            disabled={markAllBusy || unreadCount === 0}
            className="flex items-center gap-2 px-3 py-2 min-h-[44px] text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {markAllBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            Mark all as read
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteAll(true)}
            disabled={!loading && notifications.length === 0 && unreadCount === 0}
            className="flex items-center gap-2 px-3 py-2 min-h-[44px] text-sm font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
            Delete All
          </button>
          <Link
            href="/dashboard/notifications/preferences"
            className="flex items-center gap-2 px-3 py-2 min-h-[44px] text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
          >
            <Settings className="w-4 h-4" />
            Preferences
          </Link>
        </div>
      </div>

      {/* Read/unread filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {READ_FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setReadFilter(option.value)}
            aria-pressed={readFilter === option.value}
            className={`px-4 py-2 min-h-[40px] rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              readFilter === option.value
                ? 'bg-primary-600 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-card overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-4" aria-label="Loading notifications">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-gray-200 animate-pulse flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-3/4 bg-gray-200 rounded animate-pulse" />
                  <div className="h-2 w-1/2 bg-gray-200 rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-3">
              <AlertTriangle className="w-6 h-6 text-red-500" />
            </div>
            <h2 className="text-base font-semibold text-gray-900 mb-1">Couldn&apos;t load notifications</h2>
            <p className="text-sm text-gray-500 mb-4">{error}</p>
            <button
              type="button"
              onClick={() => fetchPage(readFilter, 1, false)}
              className="min-h-[44px] px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors"
            >
              Try again
            </button>
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-8 text-center">
            <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <Bell className="w-6 h-6 text-gray-400" />
            </div>
            <h2 className="text-base font-semibold text-gray-900 mb-1">{emptyTitle}</h2>
            <p className="text-sm text-gray-500">
              New notifications will appear here when there&apos;s something to share.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {notifications.map((notification) => {
              const IconComponent = getNotificationIcon(notification.type);
              const iconColor = getNotificationColor(notification.type);
              const unread = isNotificationUnread(notification);
              const relativeTime = formatNotificationRelativeTime(getNotificationDateValue(notification));
              const busy = busyId === notification.id;
              const deleting = deletingId === notification.id;

              return (
                <div
                  key={notification.id}
                  className={`flex items-start gap-2 p-3 sm:p-4 hover:bg-gray-50 transition-colors ${unread ? 'bg-primary-50/50' : ''}`}
                >
                  <Link
                    href={`/notifications/${notification.id}`}
                    className="flex items-start gap-3 flex-1 min-w-0"
                  >
                    <div className={`p-2 rounded-lg flex-shrink-0 ${iconColor}`}>
                      <IconComponent className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm break-words text-gray-900 ${unread ? 'font-semibold' : 'font-medium'}`}>
                        {notification.title}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2 break-words">{notification.message}</p>
                      <p className="text-[11px] text-gray-400 mt-1.5 flex items-center gap-1.5 flex-wrap">
                        {unread && <span className="w-1.5 h-1.5 rounded-full bg-primary-500 inline-block" aria-label="Unread" />}
                        <span>{getNotificationTypeLabel(notification.type)}</span>
                        {relativeTime && <span>· {relativeTime}</span>}
                      </p>
                    </div>
                  </Link>
                  <div className="flex items-center gap-0.5 flex-shrink-0">
                    {unread ? (
                      <button
                        type="button"
                        onClick={() => markAsRead(notification)}
                        disabled={busy}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors disabled:opacity-50"
                        title="Mark as read"
                        aria-label="Mark as read"
                      >
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markAsUnread(notification)}
                        disabled={busy}
                        className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors disabled:opacity-50"
                        title="Mark as unread"
                        aria-label="Mark as unread"
                      >
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MailOpen className="w-4 h-4" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteNotification(notification)}
                      disabled={deleting}
                      className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                      title="Delete"
                      aria-label="Delete notification"
                    >
                      {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && !error && notifications.length > 0 && page < lastPage && (
          <div className="p-3 text-center border-t border-gray-100">
            <button
              type="button"
              onClick={() => fetchPage(readFilter, page + 1, true)}
              disabled={loadingMore}
              className="min-h-[44px] px-5 py-2 text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-lg transition-colors disabled:opacity-50"
            >
              {loadingMore ? 'Loading...' : 'Load more'}
            </button>
          </div>
        )}
      </div>

      {/* Delete-all confirmation */}
      {confirmDeleteAll && (
        <div
          className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4"
          onClick={() => !deleteAllBusy && setConfirmDeleteAll(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Delete all notifications"
        >
          <div
            className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6 text-red-500" />
            </div>
            <h2 className="text-base font-semibold text-gray-900 mb-1">Delete all notifications?</h2>
            <p className="text-sm text-gray-500 mb-5">
              Are you sure you want to delete all notifications? This action cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                disabled={deleteAllBusy}
                className="flex-1 min-h-[44px] px-4 py-2.5 border border-gray-200 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={deleteAllNotifications}
                disabled={deleteAllBusy}
                className="flex-1 min-h-[44px] px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleteAllBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
