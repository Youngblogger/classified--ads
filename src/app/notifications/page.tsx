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

  const handleDeleteAllClick = () => {
    if (loading) return;
    if (notifications.length === 0) {
      toast('No notifications to delete');
      return;
    }
    setConfirmDeleteAll(true);
  };

  const deleteAllNotifications = async () => {
    if (notifications.length === 0) {
      setConfirmDeleteAll(false);
      toast('No notifications to delete');
      return;
    }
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

  const noNotificationsToDelete = loading || notifications.length === 0;

  const emptyTitle =
    readFilter === 'unread'
      ? 'No unread notifications'
      : readFilter === 'read'
        ? 'No read notifications yet'
        : 'No notifications yet';
  const emptyDescription =
    readFilter === 'unread'
      ? "You don't have any unread notifications at the moment."
      : readFilter === 'read'
        ? "You don't have any read notifications at the moment."
        : "You don't have any notifications at the moment.";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="mt-1 text-sm text-gray-500">
            {unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
              : 'All caught up!'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={markAllAsRead}
            disabled={markAllBusy || unreadCount === 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {markAllBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Mark all as read</span>
            <span className="sm:hidden">Mark all read</span>
          </button>
          <button
            type="button"
            onClick={handleDeleteAllClick}
            disabled={loading}
            aria-disabled={noNotificationsToDelete}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-all duration-200 ${
              noNotificationsToDelete
                ? 'cursor-not-allowed border-gray-100 bg-gray-50 text-red-300 opacity-30 hover:bg-gray-50'
                : 'border-gray-200 bg-white text-red-600 hover:bg-red-50'
            } disabled:cursor-wait`}
          >
            <Trash2 className="h-4 w-4" />
            <span className="hidden sm:inline">Delete all</span>
            <span className="sm:hidden">Clear</span>
          </button>
          <Link
            href="/dashboard/notifications/preferences"
            aria-label="Notification preferences"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Preferences</span>
          </Link>
        </div>
      </div>

      {/* Read/unread filter + list */}
      <div className="rounded-xl border border-gray-200 bg-white">
        <div
          className="flex items-center gap-1 overflow-x-auto rounded-t-xl border-b border-gray-100 px-3"
          role="tablist"
          aria-label="Filter notifications"
        >
          {READ_FILTERS.map((option) => {
            const active = readFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setReadFilter(option.value)}
                className={`-mb-px min-h-[44px] whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors ${
                  active
                    ? 'border-primary-600 text-primary-700'
                    : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="divide-y divide-gray-100" aria-label="Loading notifications">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-start gap-3 p-4 sm:px-5">
                <div className="mt-1.5 h-2 w-2 flex-shrink-0 animate-pulse rounded-full bg-gray-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 animate-pulse rounded bg-gray-200" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-5 py-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
              <AlertTriangle className="h-6 w-6 text-red-500" />
            </div>
            <h2 className="mb-1 text-base font-semibold text-gray-900">
              Couldn&apos;t load notifications
            </h2>
            <p className="mb-4 text-sm text-gray-500">{error}</p>
            <button
              type="button"
              onClick={() => fetchPage(readFilter, 1, false)}
              className="min-h-[44px] rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-700"
            >
              Try again
            </button>
          </div>
        ) : notifications.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
              <Bell className="h-6 w-6 text-gray-400" />
            </div>
            <h2 className="mb-1 text-base font-semibold text-gray-900">{emptyTitle}</h2>
            <p className="text-sm text-gray-500">{emptyDescription}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {notifications.map((notification) => {
              const unread = isNotificationUnread(notification);
              const relativeTime = formatNotificationRelativeTime(
                getNotificationDateValue(notification)
              );
              const busy = busyId === notification.id;
              const deleting = deletingId === notification.id;

              return (
                <div
                  key={notification.id}
                  className={`flex items-start gap-2 p-4 transition-colors hover:bg-gray-50 sm:gap-3 sm:px-5 ${
                    unread ? 'bg-primary-50/40' : ''
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${
                      unread ? 'bg-primary-600' : 'bg-transparent'
                    }`}
                  >
                    {unread && <span className="sr-only">Unread</span>}
                  </span>
                  <Link href={`/notifications/${notification.id}`} className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p
                        className={`break-words text-sm leading-snug text-gray-900 ${
                          unread ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {notification.title}
                      </p>
                      {relativeTime && (
                        <span className="mt-0.5 flex-shrink-0 whitespace-nowrap text-[11px] text-gray-400">
                          {relativeTime}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 break-words text-sm text-gray-500">
                      {notification.message}
                    </p>
                    <span className="mt-1.5 inline-block text-[11px] text-gray-400">
                      {getNotificationTypeLabel(notification.type)}
                    </span>
                  </Link>
                  <div className="flex flex-shrink-0 items-center gap-0.5">
                    {unread ? (
                      <button
                        type="button"
                        onClick={() => markAsRead(notification)}
                        disabled={busy}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-gray-400 transition-colors hover:bg-primary-50 hover:text-primary-600 disabled:opacity-50"
                        title="Mark as read"
                        aria-label="Mark as read"
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle className="h-4 w-4" />
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markAsUnread(notification)}
                        disabled={busy}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-gray-400 transition-colors hover:bg-primary-50 hover:text-primary-600 disabled:opacity-50"
                        title="Mark as unread"
                        aria-label="Mark as unread"
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <MailOpen className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteNotification(notification)}
                      disabled={deleting}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      title="Delete"
                      aria-label="Delete notification"
                    >
                      {deleting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && !error && notifications.length > 0 && page < lastPage && (
          <div className="border-t border-gray-100 p-2 text-center">
            <button
              type="button"
              onClick={() => fetchPage(readFilter, page + 1, true)}
              disabled={loadingMore}
              className="min-h-[44px] w-full rounded-lg px-5 py-2 text-sm font-medium text-primary-600 transition-colors hover:bg-primary-50 disabled:opacity-50"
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
