'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft, Bell, CheckCircle, MailOpen, Loader2, AlertTriangle, Clock,
} from 'lucide-react';
import { notificationsApi } from '@/lib/api';
import { normalizeNotificationArray } from '@/lib/safe-data';
import { useAuthStore } from '@/lib/store';
import {
  type NotificationItem,
  getNotificationIcon,
  getNotificationColor,
  getNotificationTypeLabel,
  getNotificationAction,
  getNotificationDateValue,
  formatNotificationDateTime,
  formatNotificationRelativeTime,
  isNotificationUnread,
  dispatchNotificationsChanged,
} from '@/lib/notification-utils';
import toast from 'react-hot-toast';

const SOURCE = 'notifications-details';

interface LoadError {
  message: string;
  status: number;
}

export default function NotificationDetailsPage() {
  const params = useParams<{ id: string }>();
  const notificationId = params?.id;
  const currentUser = useAuthStore((state) => state.user);

  const [notification, setNotification] = useState<NotificationItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const [markBusy, setMarkBusy] = useState(false);

  // Guard against duplicate loads (e.g. React StrictMode double effects in
  // dev) firing the auto-mark-read POST twice for the same notification.
  const inFlightIdRef = useRef<string | null>(null);

  const loadNotification = useCallback(async () => {
    if (!notificationId || inFlightIdRef.current === notificationId) return;
    inFlightIdRef.current = notificationId;
    setLoading(true);
    setError(null);
    try {
      const res: any = await notificationsApi.getById(notificationId);
      if (res?.error || res?.status >= 400) {
        throw Object.assign(
          new Error(res?.error || res?.statusText || 'Failed to load notification'),
          { status: res?.status ?? 500 },
        );
      }
      const raw = Array.isArray(res?.data) ? res.data[0] : res?.data;
      const item = normalizeNotificationArray([raw])[0] as unknown as NotificationItem;
      setNotification(item);

      // Opening the details page marks the notification as read (persisted
      // by the API, so the status survives a refresh).
      if (item && isNotificationUnread(item)) {
        const markRes: any = await notificationsApi.markAsRead(item.id);
        if (markRes?.error || markRes?.status >= 400) {
          console.error('Failed to mark notification as read:', markRes?.error);
          toast.error('Failed to mark notification as read');
        } else {
          setNotification((prev) =>
            prev ? { ...prev, read_at: new Date().toISOString(), is_read: true } : prev,
          );
          dispatchNotificationsChanged(SOURCE);
        }
      }
    } catch (err) {
      console.error('Failed to load notification:', err);
      const status = (err as LoadError)?.status ?? 500;
      setError({
        status,
        message:
          status === 404
            ? 'This notification could not be found. It may have been deleted.'
            : err instanceof Error
              ? err.message
              : 'Failed to load notification',
      });
      setNotification(null);
    } finally {
      inFlightIdRef.current = null;
      setLoading(false);
    }
  }, [notificationId]);

  useEffect(() => {
    loadNotification();
  }, [loadNotification]);

  const toggleRead = async () => {
    if (!notification) return;
    const unread = isNotificationUnread(notification);
    setMarkBusy(true);
    try {
      const res: any = unread
        ? await notificationsApi.markAsRead(notification.id)
        : await notificationsApi.markAsUnread(notification.id);
      if (res?.error || res?.status >= 400) {
        throw new Error(res?.error || 'Failed to update notification');
      }
      setNotification((prev) =>
        prev
          ? unread
            ? { ...prev, read_at: new Date().toISOString(), is_read: true }
            : { ...prev, read_at: null, is_read: false }
          : prev,
      );
      dispatchNotificationsChanged(SOURCE);
    } catch (err) {
      console.error('Failed to update notification:', err);
      toast.error(unread ? 'Failed to mark notification as read' : 'Failed to mark notification as unread');
    } finally {
      setMarkBusy(false);
    }
  };

  const backLink = (
    <Link
      href="/notifications"
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:text-primary-700"
    >
      <ArrowLeft className="w-4 h-4" />
      Back to Notifications
    </Link>
  );

  if (loading) {
    return (
      <div className="space-y-4" aria-label="Loading notification">
        <div className="h-5 w-44 bg-gray-200 rounded animate-pulse" />
        <div className="bg-white rounded-2xl shadow-card p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-gray-200 animate-pulse" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 bg-gray-200 rounded animate-pulse" />
              <div className="h-3 w-1/3 bg-gray-200 rounded animate-pulse" />
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-3 w-full bg-gray-200 rounded animate-pulse" />
            <div className="h-3 w-full bg-gray-200 rounded animate-pulse" />
            <div className="h-3 w-2/3 bg-gray-200 rounded animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !notification) {
    return (
      <div className="space-y-4">
        {backLink}
        <div className="bg-white rounded-2xl shadow-card p-8 text-center">
          <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-3">
            {error?.status === 404 ? (
              <Bell className="w-6 h-6 text-gray-400" />
            ) : (
              <AlertTriangle className="w-6 h-6 text-red-500" />
            )}
          </div>
          <h1 className="text-base font-semibold text-gray-900 mb-1">
            {error?.status === 404 ? 'Notification not found' : "Couldn't load notification"}
          </h1>
          <p className="text-sm text-gray-500 mb-4">{error?.message ?? 'Something went wrong.'}</p>
          {error?.status !== 404 && (
            <button
              type="button"
              onClick={loadNotification}
              className="min-h-[44px] px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors"
            >
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  const IconComponent = getNotificationIcon(notification.type);
  const iconColor = getNotificationColor(notification.type);
  const unread = isNotificationUnread(notification);
  const dateValue = getNotificationDateValue(notification);
  const action = getNotificationAction(notification, currentUser?.id);

  return (
    <div className="space-y-4">
      {backLink}

      <article className="bg-white rounded-2xl shadow-card p-5 sm:p-8">
        <div className="flex items-start gap-3 sm:gap-4">
          <div className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${iconColor}`}>
            <IconComponent className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 leading-snug break-words">{notification.title}</h1>
            <div className="flex items-center gap-2 flex-wrap mt-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                {getNotificationTypeLabel(notification.type)}
              </span>
              {unread ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-50 text-primary-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />
                  Unread
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Read
                </span>
              )}
            </div>
            <p className="text-xs text-gray-400 mt-2 flex items-center gap-1.5 flex-wrap">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatNotificationDateTime(dateValue)}</span>
              <span>· {formatNotificationRelativeTime(dateValue)}</span>
            </p>
          </div>
        </div>

        <div className="border-t border-gray-100 mt-5 pt-5">
          <p className="text-base leading-relaxed text-gray-700 whitespace-pre-line break-words">{notification.message}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-6 pt-5 border-t border-gray-100">
          {action && (
            <Link
              href={action.href}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white text-sm sm:text-base font-medium rounded-xl transition-colors"
            >
              {action.label}
            </Link>
          )}
          <button
            type="button"
            onClick={toggleRead}
            disabled={markBusy}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-3 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors disabled:opacity-50"
          >
            {markBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : unread ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <MailOpen className="w-4 h-4" />
            )}
            {unread ? 'Mark as read' : 'Mark as unread'}
          </button>
        </div>
      </article>
    </div>
  );
}
