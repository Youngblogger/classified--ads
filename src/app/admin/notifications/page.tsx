'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  CheckCheck,
  Eye,
  Flag,
  Info,
  Loader2,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import {
  assertOk,
  formatDateTime,
  formatRelativeTime,
  getErrorMessage,
} from '@/lib/admin-utils';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FieldLabel,
  Modal,
  PageHeader,
  Pagination,
  RowActions,
  StatusBadge,
  TableSkeleton,
  inputClass,
  selectClass,
  type PaginationMeta,
  type RowAction,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

interface AdminAlert {
  id: number;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  data?: {
    reference_type?: string | null;
    reference_id?: number | string | null;
  };
}

interface BroadcastRecord {
  id: number;
  title: string;
  message: string;
  type?: string;
  target?: string;
  status?: string;
  recipients_count?: number;
  read_count?: number;
  sent_at?: string | null;
  created_at?: string;
  creator?: { id?: number; name?: string } | null;
}

const AUDIENCE_OPTIONS = [
  { value: 'all', label: 'All users' },
  { value: 'users', label: 'Regular users' },
  { value: 'verified', label: 'Verified users' },
  { value: 'admins', label: 'Admins only' },
];

const TYPE_OPTIONS = [
  { value: 'info', label: 'Information' },
  { value: 'success', label: 'Success' },
  { value: 'warning', label: 'Warning' },
];

function audienceLabel(target?: string | null): string {
  switch (target) {
    case 'users':
      return 'Regular users';
    case 'admins':
      return 'Admins only';
    case 'specific':
      return 'Verified users';
    case 'all':
    default:
      return 'All users';
  }
}

function formatAlertTitle(title: string): string {
  if (!title) return 'Notification';
  if (!title.includes('_')) return title;
  return title
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function isActionableAlert(alert: AdminAlert): boolean {
  const refType = String(alert.data?.reference_type || alert.type || '').toLowerCase();
  return refType.includes('report') || refType.includes('ad');
}

function AlertIcon({ type }: { type: string }) {
  const value = (type || '').toLowerCase();
  if (value.includes('report')) {
    return (
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
        <Flag className="h-4 w-4" />
      </span>
    );
  }
  if (value.includes('ad')) {
    return (
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
        <Megaphone className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
      <Info className="h-4 w-4" />
    </span>
  );
}

export default function NotificationsPage() {
  const router = useRouter();

  // Admin alerts state
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [alertFilter, setAlertFilter] = useState<'all' | 'unread'>('all');
  const [alertBusyId, setAlertBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  // Broadcasts state
  const [broadcasts, setBroadcasts] = useState<BroadcastRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [broadcastsLoading, setBroadcastsLoading] = useState(true);
  const [broadcastsError, setBroadcastsError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');

  // Compose modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeForm, setComposeForm] = useState({
    title: '',
    message: '',
    recipient_type: 'all',
    type: 'info',
  });
  const [composeError, setComposeError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Details modal
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Confirm / row actions
  const [confirm, setConfirm] = useState<{ type: 'resend' | 'delete'; broadcast: BroadcastRecord } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [actionId, setActionId] = useState<number | null>(null);

  const alertsRequestRef = useRef(0);
  const broadcastsRequestRef = useRef(0);
  const detailRequestRef = useRef(0);

  const loadAlerts = useCallback(async (silent = false) => {
    const requestId = ++alertsRequestRef.current;
    if (!silent) setAlertsLoading(true);
    setAlertsError(null);
    try {
      const res = await adminApi.getAdminNotifications();
      const payload = assertOk(res);
      if (requestId !== alertsRequestRef.current) return;
      const list: AdminAlert[] = Array.isArray(payload?.data) ? payload.data : [];
      setAlerts(list);
      setUnreadCount(
        typeof payload?.unread_count === 'number'
          ? payload.unread_count
          : list.filter((a) => !a.is_read).length
      );
    } catch (err) {
      if (requestId !== alertsRequestRef.current) return;
      setAlertsError(getErrorMessage(err, 'Unable to load notifications.'));
    } finally {
      if (requestId === alertsRequestRef.current) setAlertsLoading(false);
    }
  }, []);

  const loadBroadcasts = useCallback(async () => {
    const requestId = ++broadcastsRequestRef.current;
    setBroadcastsLoading(true);
    setBroadcastsError(null);
    try {
      const params: Record<string, any> = { page, per_page: 20 };
      if (statusFilter !== 'all') params.status = statusFilter;
      const res = await adminApi.getBroadcasts(params);
      const payload = assertOk(res);
      if (requestId !== broadcastsRequestRef.current) return;
      setBroadcasts(Array.isArray(payload?.data) ? payload.data : []);
      setMeta(payload?.meta || null);
    } catch (err) {
      if (requestId !== broadcastsRequestRef.current) return;
      setBroadcastsError(getErrorMessage(err, 'Unable to load announcements.'));
      setBroadcasts([]);
      setMeta(null);
    } finally {
      if (requestId === broadcastsRequestRef.current) setBroadcastsLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    loadBroadcasts();
  }, [loadBroadcasts]);

  const filteredAlerts = useMemo(
    () => (alertFilter === 'unread' ? alerts.filter((a) => !a.is_read) : alerts),
    [alerts, alertFilter]
  );

  const openAlert = async (alert: AdminAlert) => {
    if (!alert.is_read) {
      setAlertBusyId(alert.id);
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, is_read: true } : a)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        assertOk(await adminApi.markNotificationRead(alert.id));
      } catch {
        setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, is_read: false } : a)));
        setUnreadCount((c) => c + 1);
      } finally {
        setAlertBusyId(null);
      }
    }
    const refType = String(alert.data?.reference_type || alert.type || '').toLowerCase();
    const refId = alert.data?.reference_id;
    if (refType.includes('report')) {
      router.push(refId ? `/admin/reports?view=${refId}` : '/admin/reports');
    } else if (refType.includes('ad')) {
      router.push(refId ? `/admin/ads?view=${refId}` : '/admin/ads?status=pending');
    }
  };

  const handleMarkAlertRead = async (alert: AdminAlert) => {
    if (alert.is_read) return;
    setAlertBusyId(alert.id);
    setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, is_read: true } : a)));
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      assertOk(await adminApi.markNotificationRead(alert.id));
    } catch (err) {
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, is_read: false } : a)));
      setUnreadCount((c) => c + 1);
      toast.error(getErrorMessage(err, 'Unable to mark notification as read.'));
    } finally {
      setAlertBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    const previousAlerts = alerts;
    const previousUnread = unreadCount;
    setAlerts((prev) => prev.map((a) => ({ ...a, is_read: true })));
    setUnreadCount(0);
    try {
      assertOk(await adminApi.markAllNotificationsRead());
      toast.success('All notifications marked as read');
    } catch (err) {
      setAlerts(previousAlerts);
      setUnreadCount(previousUnread);
      toast.error(getErrorMessage(err, 'Unable to mark notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  };

  const openCompose = () => {
    setComposeForm({ title: '', message: '', recipient_type: 'all', type: 'info' });
    setComposeError(null);
    setComposeOpen(true);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposeError(null);
    const title = composeForm.title.trim();
    const message = composeForm.message.trim();
    if (!title) {
      setComposeError('Title is required.');
      return;
    }
    if (!message) {
      setComposeError('Message is required.');
      return;
    }
    setSending(true);
    try {
      const res = await adminApi.createBroadcast({
        title,
        message,
        recipient_type: composeForm.recipient_type,
        type: composeForm.type,
      });
      const payload = assertOk(res);
      const recipientCount = payload?.recipient_count ?? payload?.broadcast?.recipients_count;
      toast.success(
        recipientCount !== undefined
          ? `Announcement sent to ${recipientCount} recipient${recipientCount === 1 ? '' : 's'}`
          : 'Announcement sent'
      );
      setComposeOpen(false);
      setPage(1);
      await loadBroadcasts();
    } catch (err) {
      setComposeError(getErrorMessage(err, 'Unable to send announcement.'));
    } finally {
      setSending(false);
    }
  };

  const openDetail = async (broadcast: BroadcastRecord) => {
    const requestId = ++detailRequestRef.current;
    setDetailId(broadcast.id);
    setDetail(broadcast);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const res = await adminApi.getBroadcast(broadcast.id);
      const payload = assertOk(res);
      if (requestId !== detailRequestRef.current) return;
      if (payload) setDetail(payload);
    } catch (err) {
      if (requestId !== detailRequestRef.current) return;
      setDetailError(getErrorMessage(err, 'Unable to load announcement details.'));
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    detailRequestRef.current++;
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
  };

  const executeConfirm = async () => {
    if (!confirm) return;
    const { type, broadcast } = confirm;
    setConfirmLoading(true);
    setActionId(broadcast.id);
    try {
      if (type === 'resend') {
        assertOk(await adminApi.resendBroadcast(broadcast.id));
        toast.success('Announcement resent');
      } else {
        assertOk(await adminApi.deleteBroadcast(broadcast.id));
        toast.success('Announcement deleted');
        if (detailId === broadcast.id) closeDetail();
      }
      setConfirm(null);
      await loadBroadcasts();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed. Please try again.'));
    } finally {
      setConfirmLoading(false);
      setActionId(null);
    }
  };

  const buildBroadcastActions = (broadcast: BroadcastRecord): RowAction[] => [
    { label: 'View details', icon: Eye, onClick: () => openDetail(broadcast) },
    {
      label: 'Resend',
      icon: RefreshCw,
      tone: 'warning',
      disabled: actionId === broadcast.id,
      onClick: () => setConfirm({ type: 'resend', broadcast }),
    },
    {
      label: 'Delete',
      icon: Trash2,
      tone: 'danger',
      disabled: actionId === broadcast.id,
      onClick: () => setConfirm({ type: 'delete', broadcast }),
    },
  ];

  const detailRecipients = Array.isArray(detail?.notifications) ? detail.notifications : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Stay on top of platform activity and send announcements to your users."
        actions={
          <button
            type="button"
            onClick={openCompose}
            className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            New Announcement
          </button>
        }
      />

      {/* Admin system alerts */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <Bell className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">System Alerts</h2>
              <p className="text-xs text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}` : 'You are all caught up'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(['all', 'unread'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setAlertFilter(f)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition ${
                    alertFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {markingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}
                Mark all as read
              </button>
            )}
          </div>
        </div>

        {alertsLoading ? (
          <TableSkeleton rows={4} cols={3} />
        ) : alertsError ? (
          <div className="p-4">
            <ErrorState message={alertsError} onRetry={() => loadAlerts()} />
          </div>
        ) : filteredAlerts.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={alertFilter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description="Alerts for new ads, reports and other admin events will appear here."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredAlerts.map((alert) => (
              <li
                key={alert.id}
                className={`flex items-start gap-3 px-5 py-4 transition sm:px-6 ${
                  !alert.is_read ? 'bg-primary-50/40' : 'hover:bg-slate-50/60'
                }`}
              >
                <AlertIcon type={alert.type} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{formatAlertTitle(alert.title)}</p>
                    {!alert.is_read && (
                      <span className="rounded-full bg-primary-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-700">
                        New
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{alert.message}</p>
                  <p className="mt-1 text-xs text-slate-400">{formatRelativeTime(alert.created_at)}</p>
                </div>
                <div className="flex flex-shrink-0 flex-col items-end gap-1.5">
                  {isActionableAlert(alert) ? (
                    <button
                      type="button"
                      onClick={() => openAlert(alert)}
                      className="rounded-lg border border-primary-200 bg-white px-3 py-1.5 text-xs font-medium text-primary-700 shadow-sm hover:bg-primary-50"
                    >
                      View
                    </button>
                  ) : null}
                  {!alert.is_read && (
                    <button
                      type="button"
                      disabled={alertBusyId === alert.id}
                      onClick={() => handleMarkAlertRead(alert)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                    >
                      {alertBusyId === alert.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Mark read
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Announcements */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Megaphone className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Announcements</h2>
              <p className="text-xs text-slate-500">Platform-wide messages sent to iList users</p>
            </div>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter announcements by status"
            className={`${selectClass} w-full sm:w-auto`}
          >
            <option value="all">All statuses</option>
            <option value="sent">Sent</option>
            <option value="draft">Draft</option>
            <option value="scheduled">Scheduled</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {broadcastsLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : broadcastsError ? (
          <div className="p-4">
            <ErrorState message={broadcastsError} onRetry={loadBroadcasts} />
          </div>
        ) : broadcasts.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title="No announcements yet"
            description="Send your first announcement to keep users informed about marketplace news and updates."
            action={
              <button
                type="button"
                onClick={openCompose}
                className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
              >
                <Plus className="h-4 w-4" />
                New Announcement
              </button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3.5 sm:px-5">Announcement</th>
                    <th className="px-3 py-3.5">Audience</th>
                    <th className="px-3 py-3.5">Delivery</th>
                    <th className="px-3 py-3.5">Status</th>
                    <th className="px-3 py-3.5">Sent</th>
                    <th className="px-4 py-3.5 text-right sm:px-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {broadcasts.map((broadcast) => {
                    const total = Number(broadcast.recipients_count ?? 0);
                    const read = Number(broadcast.read_count ?? 0);
                    const percent = total > 0 ? Math.min(100, Math.round((read / total) * 100)) : 0;
                    return (
                      <tr key={broadcast.id} className="text-sm transition hover:bg-slate-50/60">
                        <td className="max-w-[300px] px-4 py-3.5 sm:px-5">
                          <button
                            type="button"
                            onClick={() => openDetail(broadcast)}
                            className="block max-w-full truncate text-left font-medium text-slate-900 hover:text-primary-700"
                            title={broadcast.title}
                          >
                            {broadcast.title}
                          </button>
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{broadcast.message}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5">
                          <span className="inline-flex items-center gap-1.5 text-slate-600">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            {audienceLabel(broadcast.target)}
                          </span>
                        </td>
                        <td className="px-3 py-3.5">
                          <p className="whitespace-nowrap text-xs text-slate-600">
                            {total} recipient{total === 1 ? '' : 's'} · {read} read
                          </p>
                          <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <StatusBadge status={broadcast.status || 'draft'} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-slate-500">
                          {formatDateTime(broadcast.sent_at || broadcast.created_at)}
                        </td>
                        <td className="px-4 py-3.5 text-right sm:px-5">
                          <RowActions
                            actions={buildBroadcastActions(broadcast)}
                            ariaLabel={`Actions for ${broadcast.title}`}
                            triggerLabel="Action"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} disabled={broadcastsLoading} />
          </>
        )}
      </section>

      {/* Compose modal */}
      <Modal
        open={composeOpen}
        onClose={() => {
          if (!sending) setComposeOpen(false);
        }}
        title="New announcement"
        subtitle="Notify users directly in their iList notification centre"
        maxWidth="max-w-xl"
        footer={
          <>
            <button
              type="button"
              disabled={sending}
              onClick={() => setComposeOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-announcement-form"
              disabled={sending}
              className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send Announcement
            </button>
          </>
        }
      >
        <form id="admin-announcement-form" onSubmit={handleSend} className="space-y-4" noValidate>
          {composeError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {composeError}
            </div>
          )}
          <div>
            <FieldLabel htmlFor="announcement-title">Title</FieldLabel>
            <input
              id="announcement-title"
              type="text"
              value={composeForm.title}
              onChange={(e) => setComposeForm((prev) => ({ ...prev, title: e.target.value }))}
              className={inputClass}
              placeholder="e.g. Scheduled maintenance this weekend"
              maxLength={255}
              required
            />
          </div>
          <div>
            <FieldLabel htmlFor="announcement-message">Message</FieldLabel>
            <textarea
              id="announcement-message"
              rows={5}
              value={composeForm.message}
              onChange={(e) => setComposeForm((prev) => ({ ...prev, message: e.target.value }))}
              className={inputClass}
              placeholder="Write the message users will receive..."
              maxLength={1000}
              required
            />
            <p className="mt-1 text-right text-xs text-slate-400">{composeForm.message.length}/1000</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="announcement-audience">Audience</FieldLabel>
              <select
                id="announcement-audience"
                value={composeForm.recipient_type}
                onChange={(e) => setComposeForm((prev) => ({ ...prev, recipient_type: e.target.value }))}
                className={selectClass}
              >
                {AUDIENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="announcement-type">Notification type</FieldLabel>
              <select
                id="announcement-type"
                value={composeForm.type}
                onChange={(e) => setComposeForm((prev) => ({ ...prev, type: e.target.value }))}
                className={selectClass}
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
            <TriangleAlert className="mr-1.5 inline h-3.5 w-3.5" />
            Announcements are delivered immediately as in-app notifications and may also trigger an email to
            non-admin recipients.
          </p>
        </form>
      </Modal>

      {/* Broadcast detail modal */}
      <Modal
        open={detailId !== null}
        onClose={closeDetail}
        title={detail?.title || 'Announcement details'}
        subtitle={detail ? audienceLabel(detail.target) : undefined}
        maxWidth="max-w-2xl"
        footer={
          detail ? (
            <div className="flex w-full flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirm({ type: 'resend', broadcast: detail })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
                Resend
              </button>
              <button
                type="button"
                onClick={() => setConfirm({ type: 'delete', broadcast: detail })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
              <button
                type="button"
                onClick={closeDetail}
                className="ml-auto rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        {detailError ? (
          <ErrorState message={detailError} />
        ) : detail ? (
          <div className="space-y-5">
            {detailLoading && (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading delivery details...
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.status || 'draft'} />
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                {audienceLabel(detail.target)}
              </span>
              {detail.type && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-600">
                  {detail.type}
                </span>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
              {detail.message}
            </div>

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 p-3">
                <dt className="text-xs text-slate-500">Recipients</dt>
                <dd className="mt-1 text-xl font-bold text-slate-900">{detail.recipients_count ?? 0}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <dt className="text-xs text-slate-500">Read</dt>
                <dd className="mt-1 text-xl font-bold text-slate-900">{detail.read_count ?? 0}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <dt className="text-xs text-slate-500">Sent at</dt>
                <dd className="mt-1 text-sm font-medium text-slate-800">
                  {formatDateTime(detail.sent_at || detail.created_at)}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <dt className="text-xs text-slate-500">Created by</dt>
                <dd className="mt-1 truncate text-sm font-medium text-slate-800">
                  {detail.creator?.name || 'Admin'}
                </dd>
              </div>
            </dl>

            {detailRecipients.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-900">
                  Recipients ({detailRecipients.length})
                </h4>
                <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {detailRecipients.slice(0, 50).map((n: any, index: number) => (
                    <li key={n.id || index} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">{n.user?.name || `User #${n.user_id}`}</p>
                        {n.user?.email && <p className="truncate text-xs text-slate-400">{n.user.email}</p>}
                      </div>
                      <span
                        className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          n.read_at ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {n.read_at ? 'Read' : 'Unread'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Confirm dialog */}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.type === 'resend' ? 'Resend announcement' : 'Delete announcement'}
        description={
          confirm?.type === 'resend' ? (
            <>
              Resend <span className="font-medium text-slate-800">{confirm?.broadcast.title}</span> to{' '}
              {audienceLabel(confirm?.broadcast.target).toLowerCase()}? Recipients will receive a new notification.
            </>
          ) : (
            <>
              Delete <span className="font-medium text-slate-800">{confirm?.broadcast.title}</span>? This will also
              remove the notifications delivered to recipients and cannot be undone.
            </>
          )
        }
        confirmLabel={confirm?.type === 'resend' ? 'Resend' : 'Delete Announcement'}
        tone={confirm?.type === 'resend' ? 'warning' : 'danger'}
        loading={confirmLoading}
        onCancel={() => {
          if (!confirmLoading) setConfirm(null);
        }}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
