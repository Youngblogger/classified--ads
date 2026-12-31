'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  Megaphone,
  Settings,
  Users,
  XCircle,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { getAdCardImage, getAdImageUrl, getAdThumbnailUrl } from '@/lib/utils';
import { SafeImage } from '@/components/ui/SafeImage';
import {
  assertOk,
  formatDate,
  formatMoney,
  formatRelativeTime,
  getErrorMessage,
  getInitials,
} from '@/lib/admin-utils';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  StatCard,
  StatusBadge,
  inputClass,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

interface DashboardStats {
  total_users?: number;
  total_ads?: number;
  active_ads?: number;
  pending_ads?: number;
  rejected_ads?: number;
  sold_ads?: number;
  new_users_today?: number;
  new_ads_today?: number;
  suspended_users?: number;
  banned_users?: number;
  unresolved_reports?: number;
}

interface DashboardData {
  stats: DashboardStats;
  recent_ads: any[];
  recent_users: any[];
  pending_ads: any[];
  recent_reports: any[];
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('Your ad does not meet our listing guidelines.');
  const [rejecting, setRejecting] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getDashboard();
      const d = assertOk(res);
      setData({
        stats: d?.stats || {},
        recent_ads: Array.isArray(d?.recent_ads) ? d.recent_ads : [],
        recent_users: Array.isArray(d?.recent_users) ? d.recent_users : [],
        pending_ads: Array.isArray(d?.pending_ads) ? d.pending_ads : [],
        recent_reports: Array.isArray(d?.recent_reports) ? d.recent_reports : [],
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleApprove = async (adId: number) => {
    setActionLoading(adId);
    try {
      const res = await adminApi.approveAd(adId);
      assertOk(res);
      toast.success('Advertisement approved and published');
      await load(true);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to approve advertisement'));
    } finally {
      setActionLoading(null);
    }
  };

  const openReject = (ad: any) => {
    setRejectReason('Your ad does not meet our listing guidelines.');
    setRejectTarget(ad);
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    setRejecting(true);
    try {
      const res = await adminApi.rejectAd(rejectTarget.id, rejectReason.trim() || 'Rejected by admin');
      assertOk(res);
      toast.success('Advertisement rejected');
      setRejectTarget(null);
      await load(true);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to reject advertisement'));
    } finally {
      setRejecting(false);
    }
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="space-y-4">
        <PageHeading />
        <ErrorState message={error} onRetry={() => load()} />
      </div>
    );
  }

  const stats = data?.stats || {};
  const recentAds = data?.recent_ads || [];
  const recentUsers = data?.recent_users || [];
  const pendingAds = data?.pending_ads || [];
  const recentReports = data?.recent_reports || [];

  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="space-y-2">
      <PageHeading todayLabel={todayLabel} />

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total Advertisements"
          value={(stats.total_ads ?? 0).toLocaleString()}
          icon={Megaphone}
          tone="blue"
          hint={`${stats.new_ads_today ?? 0} new today`}
          href="/admin/ads"
        />
        <StatCard
          label="Active Ads"
          value={(stats.active_ads ?? 0).toLocaleString()}
          icon={CheckCircle2}
          tone="green"
          hint={`${stats.sold_ads ?? 0} marked as sold`}
          href="/admin/ads?status=active"
        />
        <StatCard
          label="Pending Ads"
          value={(stats.pending_ads ?? 0).toLocaleString()}
          icon={Clock}
          tone="amber"
          hint="Awaiting moderation"
          href="/admin/ads?status=pending"
        />
        <StatCard
          label="Total Users"
          value={(stats.total_users ?? 0).toLocaleString()}
          icon={Users}
          tone="violet"
          hint={`${stats.new_users_today ?? 0} new today`}
          href="/admin/users"
        />
        <StatCard
          label="Suspended Users"
          value={(stats.suspended_users ?? 0).toLocaleString()}
          icon={Ban}
          tone="red"
          hint={`${stats.banned_users ?? 0} banned account${(stats.banned_users ?? 0) === 1 ? '' : 's'}`}
          href="/admin/users?status=suspended"
        />
        <StatCard
          label="Unresolved Reports"
          value={(stats.unresolved_reports ?? 0).toLocaleString()}
          icon={AlertTriangle}
          tone="teal"
          hint="Pending & under review"
          href="/admin/reports"
        />
      </div>

      {/* Recent ads + recent users */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm xl:col-span-8">
          <div className="flex items-center justify-between gap-3 px-4 py-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                <Megaphone className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-slate-900">Recent Advertisements</h2>
            </div>
            <Link
              href="/admin/ads"
              className="inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-primary-600 hover:text-primary-700"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentAds.length === 0 ? (
            <EmptyState
              compact
              icon={Megaphone}
              title="No advertisements yet"
              description="New listings will appear here as sellers post them."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/70 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-1">Advertisement</th>
                    <th className="px-2.5 py-1">Price</th>
                    <th className="hidden px-2.5 py-1 md:table-cell">Date</th>
                    <th className="px-2.5 py-1">Status</th>
                    <th className="px-4 py-1 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentAds.map((ad) => {
                    const primaryImg = ad?.images?.find((img: any) => img?.is_primary) || ad?.images?.[0] || ad?.image || ad?.image_url;
                    const image = getAdThumbnailUrl(primaryImg, ad?.id) || getAdCardImage(ad)?.url || getAdImageUrl(primaryImg, ad?.id) || '';
                    const seller = ad.user?.name || 'Unknown seller';
                    return (
                      <tr key={ad.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-1">
                          <div className="flex items-center gap-2.5">
                            <div className="h-8 w-8 flex-shrink-0 overflow-hidden rounded-md bg-slate-100">
                              {image ? (
                                <SafeImage
                                  src={image}
                                  alt={ad.title || 'Ad image'}
                                  containerClassName="h-full w-full"
                                  className="h-full w-full object-cover"
                                  width={32}
                                  height={32}
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-slate-400">
                                  {(ad.title || 'Ad').slice(0, 1).toUpperCase()}
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="max-w-[260px] truncate text-[13px] font-medium leading-4 text-slate-900" title={ad.title}>
                                {ad.title}
                              </p>
                              <p className="max-w-[260px] truncate text-[11px] leading-4 text-slate-500">
                                {seller}
                                {ad.category?.name ? ` · ${ad.category.name}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1 text-[13px] font-medium text-slate-700">
                          {formatMoney(ad.price, ad.currency)}
                        </td>
                        <td className="hidden whitespace-nowrap px-2.5 py-1 text-xs text-slate-500 md:table-cell">
                          {formatDate(ad.created_at)}
                        </td>
                        <td className="px-2.5 py-1">
                          <StatusBadge status={ad.status} />
                        </td>
                        <td className="px-4 py-1 text-right">
                          <Link
                            href={`/admin/ads?view=${ad.id}`}
                            className="inline-flex items-center rounded-lg border border-primary-200 bg-white px-2.5 py-1 text-xs font-medium text-primary-700 shadow-sm hover:bg-primary-50"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white shadow-sm xl:col-span-4">
          <div className="flex items-center justify-between gap-3 px-4 py-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Users className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-slate-900">Recent Users</h2>
            </div>
            <Link
              href="/admin/users"
              className="inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-primary-600 hover:text-primary-700"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentUsers.length === 0 ? (
            <EmptyState compact icon={Users} title="No users yet" description="New registrations will show up here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[280px] text-left">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/70 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-1">User</th>
                    <th className="px-4 py-1 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentUsers.map((user) => {
                    const avatar = user.full_avatar_url || user.avatar_url || user.avatar;
                    return (
                      <tr key={user.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-1">
                          <div className="flex items-center gap-2">
                            {avatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={avatar} alt="" className="h-7 w-7 flex-shrink-0 rounded-full object-cover" loading="lazy" />
                            ) : (
                              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-[11px] font-semibold text-primary-700">
                                {getInitials(user.name)}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="max-w-[140px] truncate text-[13px] font-medium leading-4 text-slate-900">{user.name}</p>
                              <p className="max-w-[140px] truncate text-[11px] leading-4 text-slate-500">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-1 text-right">
                          <StatusBadge status={user.status || 'active'} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Pending moderation + recent reports + quick actions */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm xl:col-span-4">
          <div className="flex items-center justify-between gap-3 px-4 py-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Clock className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-slate-900">Pending Moderation</h2>
            </div>
            <Link
              href="/admin/ads?status=pending"
              className="inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-primary-600 hover:text-primary-700"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {pendingAds.length === 0 ? (
            <EmptyState
              compact
              icon={CheckCircle2}
              title="All caught up"
              description="There are no advertisements waiting for moderation."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingAds.map((ad) => {
                const image = getAdCardImage(ad)?.url || '';
                const busy = actionLoading === ad.id;
                return (
                  <li key={ad.id} className="flex gap-2.5 px-4 py-1">
                    <Link
                      href={`/admin/ads?view=${ad.id}`}
                      className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100"
                    >
                      {image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={image} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : null}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/ads?view=${ad.id}`}
                        className="block truncate text-[13px] font-medium leading-4 text-slate-900 hover:text-primary-700"
                      >
                        {ad.title}
                      </Link>
                      <p className="text-xs font-semibold leading-4 text-slate-700">{formatMoney(ad.price, ad.currency)}</p>
                      <p
                        className="truncate text-[11px] leading-4 text-slate-500"
                        title={`By ${ad.user?.name || 'Unknown seller'} · ${formatRelativeTime(ad.created_at)}`}
                      >
                        By {ad.user?.name || 'Unknown seller'} · {formatRelativeTime(ad.created_at)}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0 flex-col justify-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApprove(ad.id)}
                        className="inline-flex items-center justify-center gap-1 rounded-md bg-primary-500 px-2 py-0.5 text-[11px] font-semibold leading-4 text-white transition hover:bg-primary-600 disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openReject(ad)}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-semibold leading-4 text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                      >
                        <XCircle className="h-3 w-3" />
                        Reject
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white shadow-sm xl:col-span-5">
          <div className="flex items-center justify-between gap-3 px-4 py-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                <Flag className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-slate-900">Recent Reports</h2>
            </div>
            <Link
              href="/admin/reports"
              className="inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-primary-600 hover:text-primary-700"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentReports.length === 0 ? (
            <EmptyState
              compact
              icon={Flag}
              title="No reports"
              description="Reported advertisements will appear here for review."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentReports.map((report) => (
                <li key={report.id} className="flex items-center gap-2.5 px-4 py-1">
                  <div className="h-8 w-8 flex-shrink-0 overflow-hidden rounded-lg bg-slate-100">
                    {report.ad_image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={getAdImageUrl(report.ad_image)}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-slate-400">
                        <Flag className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-[13px] font-medium leading-4 text-slate-900"
                      title={report.ad_title || 'Reported advertisement'}
                    >
                      {report.ad_title || 'Reported advertisement'}
                    </p>
                    <p
                      className="truncate text-[11px] leading-4 text-slate-500"
                      title={`By: ${report.reporter_name || 'Unknown user'} · ${formatDate(report.created_at)} · Reason: ${report.reason}`}
                    >
                      By: {report.reporter_name || 'Unknown user'} · {formatDate(report.created_at)} · Reason:{' '}
                      {report.reason}
                    </p>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    <StatusBadge status={report.status} />
                    <Link
                      href={`/admin/reports?view=${report.id}`}
                      className="inline-flex items-center rounded-lg border border-primary-200 bg-white px-2.5 py-1 text-xs font-medium text-primary-700 shadow-sm hover:bg-primary-50"
                    >
                      View
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white shadow-sm md:col-span-2 xl:col-span-3">
          <div className="flex items-center gap-2 px-4 py-1.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-sm font-semibold text-slate-900">Quick Actions</h2>
          </div>
          <div className="grid grid-cols-2 gap-2 px-4 pb-3.5 xl:grid-cols-2">
            <Link
              href="/admin/ads"
              className="flex flex-col items-center gap-1.5 rounded-xl bg-emerald-50 p-2.5 text-center ring-1 ring-inset ring-emerald-100 transition hover:bg-emerald-100/70"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-emerald-600 shadow-sm">
                <Megaphone className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium text-slate-800">Manage Ads</span>
            </Link>
            <Link
              href="/admin/users"
              className="flex flex-col items-center gap-1.5 rounded-xl bg-sky-50 p-2.5 text-center ring-1 ring-inset ring-sky-100 transition hover:bg-sky-100/70"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-sky-600 shadow-sm">
                <Users className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium text-slate-800">Manage Users</span>
            </Link>
            <Link
              href="/admin/reports"
              className="flex flex-col items-center gap-1.5 rounded-xl bg-violet-50 p-2.5 text-center ring-1 ring-inset ring-violet-100 transition hover:bg-violet-100/70"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-violet-600 shadow-sm">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium text-slate-800">View Reports</span>
            </Link>
            <Link
              href="/admin/settings"
              className="flex flex-col items-center gap-1.5 rounded-xl bg-amber-50 p-2.5 text-center ring-1 ring-inset ring-amber-100 transition hover:bg-amber-100/70"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-amber-600 shadow-sm">
                <Settings className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium text-slate-800">Settings</span>
            </Link>
          </div>
        </section>
      </div>

      {/* Reject confirmation modal */}
      <ConfirmDialog
        open={!!rejectTarget}
        title="Reject advertisement"
        description={
          <>
            Reject <span className="font-medium text-slate-800">{rejectTarget?.title}</span>? The seller will be
            notified with the reason below.
          </>
        }
        confirmLabel="Reject Ad"
        tone="danger"
        loading={rejecting}
        onCancel={() => {
          if (!rejecting) setRejectTarget(null);
        }}
        onConfirm={handleReject}
      >
        <div>
          <label htmlFor="reject-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
            Reason for rejection
          </label>
          <textarea
            id="reject-reason"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            rows={3}
            className={inputClass}
            placeholder="Explain why this advertisement is being rejected"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

function PageHeading({ todayLabel }: { todayLabel?: string }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-[17px] font-bold leading-6 tracking-tight text-slate-900">Welcome back, Admin!</h1>
        <p className="text-xs leading-4 text-slate-500">Here&apos;s what&apos;s happening on iList today.</p>
      </div>
      {todayLabel && (
        <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-sm">
          <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
          {todayLabel}
        </span>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex items-center justify-between">
        <div className="space-y-1.5">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-3.5 w-64 animate-pulse rounded bg-slate-200/70" />
        </div>
        <div className="hidden h-7 w-36 animate-pulse rounded-lg bg-slate-200 sm:block" />
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-[88px] animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white xl:col-span-8" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white xl:col-span-4" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white xl:col-span-4" />
        ))}
      </div>
    </div>
  );
}
