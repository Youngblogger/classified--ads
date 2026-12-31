'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Eye,
  Flag,
  Info,
  Loader2,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  TriangleAlert,
  UserCheck,
  Users,
  UserX,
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
  { value: 'all', label: 'All Users', description: 'Everyone registered on iList.', icon: Users },
  { value: 'unverified', label: 'Regular Users', description: 'Users who are not verified.', icon: UserX },
  { value: 'verified', label: 'Verified Users', description: 'Accounts with verified status.', icon: UserCheck },
  { value: 'admins', label: 'Administrators', description: 'Users with administrative access.', icon: Shield },
] as const;

const TYPE_OPTIONS = [
  { value: 'info', label: 'Information', description: 'General updates and platform news.', icon: Info, selected: 'border-sky-300 bg-sky-50 ring-1 ring-sky-200', iconWrap: 'bg-sky-100 text-sky-700', dot: 'bg-sky-500' },
  { value: 'success', label: 'Success', description: 'Positive updates and achievements.', icon: CheckCircle2, selected: 'border-emerald-300 bg-emerald-50 ring-1 ring-emerald-200', iconWrap: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  { value: 'warning', label: 'Warning', description: 'Important notices requiring attention.', icon: TriangleAlert, selected: 'border-amber-300 bg-amber-50 ring-1 ring-amber-200', iconWrap: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
] as const;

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
  const [recipientCounts, setRecipientCounts] = useState<Partial<Record<string, number>> | null>(null);
  const [countsLoading, setCountsLoading] = useState(false);
  const [countsError, setCountsError] = useState<string | null>(null);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);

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

  const fetchRecipientCounts = async () => {
    try {
      setCountsLoading(true);
      setCountsError(null);
      const res = await adminApi.getBroadcastRecipientCounts();
      if ((res as any)?.error) throw new Error((res as any).error?.message || 'Failed to load recipient estimates');
      const counts = (res as any)?.data?.counts ?? (res as any)?.counts;
      if (!counts || typeof counts !== 'object') throw new Error('Invalid recipient estimate response');
      setRecipientCounts({
        all: Number(counts.all ?? 0),
        unverified: Number(counts.unverified ?? 0),
        verified: Number(counts.verified ?? 0),
        admins: Number(counts.admins ?? 0),
      });
    } catch (err: any) {
      setRecipientCounts(null);
      setCountsError(err?.message || 'Failed to load recipient estimates');
    } finally {
      setCountsLoading(false);
    }
  };

  const openCompose = () => {
    setComposeForm({ title: '', message: '', recipient_type: 'all', type: 'info' });
    setComposeError(null);
    setRecipientCounts(null);
    setCountsError(null);
    setConfirmSendOpen(false);
    setComposeOpen(true);
    void fetchRecipientCounts();
  };

  const selectedRecipientCount = recipientCounts ? recipientCounts[composeForm.recipient_type] : null;
  const recipientEstimateReady = !countsLoading && !countsError && typeof selectedRecipientCount === 'number';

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
    if (countsLoading) {
      setComposeError('Please wait for recipient estimate to load.');
      return;
    }
    if (countsError || !recipientEstimateReady) {
      setComposeError('Recipient estimate is unavailable. Please retry before sending.');
      return;
    }
    setConfirmSendOpen(true);
  };

  const confirmSend = async () => {
    setComposeError(null);
    const title = composeForm.title.trim();
    const message = composeForm.message.trim();
    if (!title || !message || !recipientEstimateReady) return;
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
      setConfirmSendOpen(false);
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
      {composeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-3">
          <div className="absolute inset-0 bg-slate-900/45" onClick={() => { if (!sending) { setComposeOpen(false); setConfirmSendOpen(false); } }} />
          <div className="relative flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl sm:h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-1.5rem)] sm:rounded-2xl sm:border sm:border-slate-200">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-100">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-slate-900">Create Announcement</h2>
                  <p className="mt-1 text-sm text-slate-500">Compose and distribute an announcement to your selected audience.</p>
                </div>
              </div>
              <button type="button" onClick={() => { if (!sending) { setComposeOpen(false); setConfirmSendOpen(false); } }} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form id="admin-announcement-form" onSubmit={handleSend} className="flex min-h-0 flex-1 flex-col" noValidate>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                {composeError && (
                  <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                    {composeError}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
                  <div className="space-y-5">
                    <div>
                      <label htmlFor="announcement-title" className="block text-sm font-medium text-slate-700">Announcement Title <span className="text-red-500">*</span></label>
                      <input id="announcement-title" type="text" maxLength={255} value={composeForm.title} onChange={(e) => setComposeForm((prev) => ({ ...prev, title: e.target.value }))} className="mt-1.5 block h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100" placeholder="Enter a clear announcement title" />
                      <p className="mt-1.5 text-xs text-slate-400">Use a short, specific title users can understand at a glance.</p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor="announcement-message" className="block text-sm font-medium text-slate-700">Announcement Message <span className="text-red-500">*</span></label>
                        <span className={`text-xs font-medium ${composeForm.message.length > 1000 ? 'text-red-600' : composeForm.message.length >= 900 ? 'text-amber-600' : 'text-slate-400'}`}>{composeForm.message.length}/1000</span>
                      </div>
                      <textarea id="announcement-message" rows={6} maxLength={1000} value={composeForm.message} onChange={(e) => setComposeForm((prev) => ({ ...prev, message: e.target.value.slice(0, 1000) }))} className="mt-1.5 block min-h-[150px] w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm leading-6 text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100" placeholder="Write your announcement here. Share important updates, platform news or information with your audience..." />
                      <p className="mt-1.5 text-xs text-slate-400">This message will be shown in the iList notification centre for the selected audience.</p>
                    </div>

                    <div>
                      <div className="mb-3">
                        <h3 className="text-sm font-medium text-slate-900">Target Audience</h3>
                        <p className="mt-1 text-sm text-slate-500">Choose who should receive this announcement.</p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {AUDIENCE_OPTIONS.map((option) => {
                          const Icon = option.icon;
                          const active = composeForm.recipient_type === option.value;
                          return (
                            <button key={option.value} type="button" onClick={() => setComposeForm((prev) => ({ ...prev, recipient_type: option.value }))} className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition ${active ? 'border-sky-300 bg-sky-50/70 ring-1 ring-sky-200' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`} aria-pressed={active}>
                              <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${active ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}>
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-slate-900">{option.label}</span>
                                  <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${active ? 'border-sky-600 bg-sky-600' : 'border-slate-300 bg-white'}`}>
                                    {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                                  </span>
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">{option.description}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-slate-900">Estimated Recipients</p>
                            <p className="mt-1 text-xs text-slate-500">Users who will receive this announcement.</p>
                          </div>
                          <div className="text-right">
                            {countsLoading ? (
                              <div className="inline-flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /><span>Calculating...</span></div>
                            ) : countsError ? (
                              <div className="text-sm font-medium text-red-600">Unavailable</div>
                            ) : (
                              <div className="text-lg font-semibold tracking-tight text-slate-900">
                                {(selectedRecipientCount ?? 0).toLocaleString()}
                                <span className="ml-1 text-sm font-medium text-slate-500">{(selectedRecipientCount ?? 0) === 1 ? 'user' : 'users'}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        {countsError ? (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-100 bg-red-50 px-3 py-2">
                            <p className="text-xs text-red-700">{countsError}</p>
                            <button type="button" onClick={() => void fetchRecipientCounts()} className="text-xs font-medium text-red-700 underline underline-offset-2 hover:text-red-800">Retry</button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <div className="mb-3">
                        <h3 className="text-sm font-medium text-slate-900">Notification Style</h3>
                        <p className="mt-1 text-sm text-slate-500">Choose the visual priority of this announcement.</p>
                      </div>
                      <div className="space-y-3">
                        {TYPE_OPTIONS.map((option) => {
                          const Icon = option.icon;
                          const active = composeForm.type === option.value;
                          return (
                            <button key={option.value} type="button" onClick={() => setComposeForm((prev) => ({ ...prev, type: option.value }))} className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition ${active ? option.selected : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`} aria-pressed={active}>
                              <span className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${option.iconWrap}`}><Icon className="h-4 w-4" /></span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center justify-between gap-3">
                                  <span className="text-sm font-medium text-slate-900">{option.label}</span>
                                  <span className={`h-2.5 w-2.5 rounded-full ${active ? option.dot : 'bg-slate-200'}`} />
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">{option.description}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-3">
                        <h3 className="text-sm font-medium text-slate-900">Preview</h3>
                        <p className="mt-1 text-sm text-slate-500">How this announcement will appear in the notification centre.</p>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="flex items-start gap-3">
                            <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${composeForm.type === 'success' ? 'bg-emerald-100 text-emerald-700' : composeForm.type === 'warning' ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'}`}>
                              {composeForm.type === 'success' ? <CheckCircle2 className="h-5 w-5" /> : composeForm.type === 'warning' ? <TriangleAlert className="h-5 w-5" /> : <Info className="h-5 w-5" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${composeForm.type === 'success' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : composeForm.type === 'warning' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>Announcement</span>
                                <span className="text-[11px] text-slate-400">Just now</span>
                              </div>
                              <p className="mt-2 text-sm font-semibold text-slate-900 break-words">{composeForm.title.trim() || 'Announcement title'}</p>
                              <p className="mt-1 text-sm leading-6 text-slate-600 whitespace-pre-wrap break-words">{composeForm.message.trim() || 'Your announcement message will appear here. Use this preview to confirm the tone and clarity before sending.'}</p>
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                          <Bell className="h-3.5 w-3.5" />
                          <span>Preview only. No notification is created until you send.</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-slate-500">Your announcement will be delivered to <span className="font-medium text-slate-700">{(AUDIENCE_OPTIONS.find((o) => o.value === composeForm.recipient_type)?.label || 'All Users').toLowerCase()}</span>.</p>
                  <div className="flex items-center justify-end gap-3">
                    <button type="button" onClick={() => { if (!sending) { setComposeOpen(false); setConfirmSendOpen(false); } }} disabled={sending} className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                    <button type="submit" disabled={sending || !recipientEstimateReady || !composeForm.title.trim() || !composeForm.message.trim()} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50">
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {sending ? 'Sending...' : 'Send Announcement'}
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {confirmSendOpen && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/20 p-4">
                <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-100"><Send className="h-4 w-4" /></div>
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">Send this announcement?</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-500">
                        <span className="font-medium text-slate-700">{composeForm.title.trim() || 'Untitled announcement'}</span> will be sent to <span className="font-medium text-slate-700">{AUDIENCE_OPTIONS.find((o) => o.value === composeForm.recipient_type)?.label || 'All Users'}</span>.
                      </p>
                      <p className="mt-2 text-sm text-slate-500">Estimated recipients: <span className="font-medium text-slate-700">{typeof selectedRecipientCount === 'number' ? selectedRecipientCount.toLocaleString() : 'Unavailable'}</span></p>
                    </div>
                  </div>
                  <div className="mt-5 flex items-center justify-end gap-3">
                    <button type="button" onClick={() => setConfirmSendOpen(false)} disabled={sending} className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Go Back</button>
                    <button type="button" onClick={confirmSend} disabled={sending || !recipientEstimateReady} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50">
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {sending ? 'Sending...' : 'Confirm & Send'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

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
