'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  ImageOff,
  Loader2,
  Megaphone,
  PauseCircle,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { getAdImageUrl } from '@/lib/utils';
import {
  assertOk,
  formatDate,
  formatDateTime,
  formatMoney,
  getErrorMessage,
} from '@/lib/admin-utils';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Pagination,
  RowActions,
  StatusBadge,
  TableSkeleton,
  selectClass,
  type PaginationMeta,
  type RowAction,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

const STATUS_TABS = [
  { key: 'all', label: 'All Reports' },
  { key: 'pending', label: 'Pending' },
  { key: 'reviewed', label: 'Under Review' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'dismissed', label: 'Dismissed' },
];

const VALID_STATUSES = new Set(STATUS_TABS.map((t) => t.key));

interface ReportRecord {
  id: number;
  reason?: string;
  description?: string | null;
  status?: string;
  created_at?: string;
  updated_at?: string;
  reviewed_at?: string | null;
  user_id?: number;
  ad_id?: number;
  reporter_name?: string | null;
  reporter_email?: string | null;
  reporter_avatar?: string | null;
  ad_title?: string | null;
  ad_slug?: string | null;
  ad_price?: string | number | null;
  ad_currency?: string | null;
  ad_status?: string | null;
  ad_image?: string | null;
  seller_name?: string | null;
  reporter?: string | null;
  ad?: {
    id?: number;
    title?: string | null;
    price?: string | number | null;
    currency?: string | null;
    status?: string | null;
    image?: string | null;
    seller?: string | null;
  };
}

function ReportsPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-56 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-80 animate-pulse rounded bg-slate-200/70" />
      </div>
      <div className="h-10 w-full max-w-lg animate-pulse rounded-xl bg-slate-200" />
      <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200/70" />
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <TableSkeleton rows={6} cols={7} />
      </div>
    </div>
  );
}

function reportReasonLabel(reason?: string | null): string {
  if (!reason) return '—';
  return reason
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function reportAd(report: ReportRecord) {
  return {
    id: report.ad?.id ?? report.ad_id,
    title: report.ad?.title || report.ad_title || 'Advertisement unavailable',
    price: report.ad?.price ?? report.ad_price,
    currency: report.ad?.currency || report.ad_currency || 'NGN',
    status: report.ad?.status || report.ad_status || null,
    image: report.ad?.image || report.ad_image || null,
    seller: report.ad?.seller || report.seller_name || null,
  };
}

function ReportThumb({ url, className = 'h-12 w-12' }: { url?: string | null; className?: string }) {
  const src = url ? getAdImageUrl(url) : '';
  return (
    <span className={`${className} flex flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <ImageOff className="h-4 w-4" />
      )}
    </span>
  );
}

function ReportsContent() {
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();

  const [status, setStatus] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ReportRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [actionId, setActionId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{
    type: 'resolve' | 'dismiss' | 'deactivate' | 'delete';
    report: ReportRecord;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const requestIdRef = useRef(0);
  const detailRequestRef = useRef(0);
  const reportsRef = useRef<ReportRecord[]>([]);
  reportsRef.current = reports;

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const params = new URLSearchParams(searchParamsString);
    const nextStatus = params.get('status') || 'all';
    setStatus(VALID_STATUSES.has(nextStatus) ? nextStatus : 'all');
    const nextSearch = params.get('search') || '';
    setSearchInput(nextSearch);
    setSearch(nextSearch);
    setPage(1);
    const viewId = params.get('view');
    if (viewId && Number.isFinite(Number(viewId))) {
      openDetail(Number(viewId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParamsString]);

  const loadReports = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = { page, per_page: 20 };
      if (status !== 'all') params.status = status;
      if (search) params.search = search;

      const res = await adminApi.getReports(params);
      const payload = assertOk(res);
      if (requestId !== requestIdRef.current) return;
      const list: ReportRecord[] = Array.isArray(payload?.data) ? payload.data : [];
      setReports(list);
      setMeta(payload?.meta || null);
      if (payload?.status_counts) setCounts(payload.status_counts);
      if (detailRequestRef.current && detailId && detailLoading) {
        const found = list.find((r) => r.id === detailId);
        if (found) setDetail((prev) => prev || found);
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(getErrorMessage(err, 'Unable to load reports.'));
      setReports([]);
      setMeta(null);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, status, search]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const openDetail = useCallback(async (id: number) => {
    const requestId = ++detailRequestRef.current;
    setDetailId(id);
    setDetailError(null);
    setDetailLoading(true);
    const existing = reportsRef.current.find((r) => r.id === id) || null;
    setDetail(existing);
    try {
      // If we don't have the report loaded (e.g. deep link from a notification), fetch it.
      if (!existing) {
        const res = await adminApi.getReports({ per_page: 100 });
        const payload = assertOk(res);
        if (requestId !== detailRequestRef.current) return;
        const list: ReportRecord[] = Array.isArray(payload?.data) ? payload.data : [];
        const found = list.find((r) => r.id === id) || null;
        if (found) {
          setDetail(found);
        } else {
          setDetailError('This report could not be found. It may have been removed.');
        }
      }
    } catch (err) {
      if (requestId !== detailRequestRef.current) return;
      if (!existing) setDetailError(getErrorMessage(err, 'Unable to load this report.'));
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }, []);

  const closeDetail = () => {
    detailRequestRef.current++;
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
  };

  const refreshAfterChange = async (updated: ReportRecord | null, id: number) => {
    await loadReports();
    if (detailId === id) {
      if (updated) setDetail(updated);
      else openDetail(id);
    }
  };

  const setReportStatus = async (report: ReportRecord, action: 'review' | 'resolve' | 'dismiss') => {
    setActionId(report.id);
    try {
      if (action === 'review') {
        assertOk(await adminApi.reviewReport(report.id));
        toast.success('Report marked as under review');
      } else if (action === 'resolve') {
        assertOk(await adminApi.resolveReport(report.id));
        toast.success('Report resolved');
      } else {
        assertOk(await adminApi.dismissReport(report.id));
        toast.success('Report dismissed');
      }
      const nextStatus = action === 'review' ? 'reviewed' : action === 'resolve' ? 'resolved' : 'dismissed';
      const updated: ReportRecord = { ...report, status: nextStatus, reviewed_at: new Date().toISOString() };
      setDetail((prev) => (prev && prev.id === report.id ? { ...prev, ...updated } : prev));
      await loadReports();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update report status.'));
    } finally {
      setActionId(null);
    }
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    const { type, report } = confirm;
    setConfirmLoading(true);
    try {
      if (type === 'resolve') {
        assertOk(await adminApi.resolveReport(report.id));
        toast.success('Report resolved');
      } else if (type === 'dismiss') {
        assertOk(await adminApi.dismissReport(report.id));
        toast.success('Report dismissed');
      } else if (type === 'deactivate') {
        const ad = reportAd(report);
        if (!ad.id) throw new Error('Advertisement not found');
        assertOk(await adminApi.deactivateAd(ad.id));
        toast.success('Reported advertisement deactivated');
        if (detail && detail.id === report.id) {
          setDetail({ ...detail, ad_status: 'paused', ad: detail.ad ? { ...detail.ad, status: 'paused' } : detail.ad });
        }
      } else if (type === 'delete') {
        const ad = reportAd(report);
        if (!ad.id) throw new Error('Advertisement not found');
        assertOk(await adminApi.deleteAd(ad.id));
        toast.success('Reported advertisement deleted');
      }
      setConfirm(null);
      await loadReports();
      if (type === 'resolve' || type === 'dismiss') {
        const nextStatus = type === 'resolve' ? 'resolved' : 'dismissed';
        setDetail((prev) =>
          prev && prev.id === report.id ? { ...prev, status: nextStatus, reviewed_at: new Date().toISOString() } : prev
        );
      } else if (type === 'delete') {
        if (detailId === report.id) closeDetail();
      } else if (detailId === report.id) {
        openDetail(report.id);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed. Please try again.'));
    } finally {
      setConfirmLoading(false);
    }
  };

  const buildActions = (report: ReportRecord): RowAction[] => {
    const ad = reportAd(report);
    const statusValue = report.status || 'pending';
    return [
      { label: 'View details', icon: Eye, onClick: () => openDetail(report.id) },
      {
        label: 'Mark under review',
        icon: Clock,
        tone: 'warning',
        hidden: statusValue !== 'pending',
        disabled: actionId === report.id,
        onClick: () => setReportStatus(report, 'review'),
      },
      {
        label: 'Mark resolved',
        icon: CheckCircle2,
        tone: 'success',
        hidden: statusValue === 'resolved' || statusValue === 'dismissed',
        disabled: actionId === report.id,
        onClick: () => setConfirm({ type: 'resolve', report }),
      },
      {
        label: 'Dismiss report',
        icon: XCircle,
        hidden: statusValue === 'resolved' || statusValue === 'dismissed',
        disabled: actionId === report.id,
        onClick: () => setConfirm({ type: 'dismiss', report }),
      },
      {
        label: 'View advertisement',
        icon: Megaphone,
        hidden: !ad.id,
        onClick: () => {
          if (ad.id) window.location.assign(`/admin/ads?view=${ad.id}`);
        },
      },
      {
        label: 'Deactivate ad',
        icon: PauseCircle,
        tone: 'warning',
        hidden: !ad.id || ad.status !== 'active',
        onClick: () => setConfirm({ type: 'deactivate', report }),
      },
      {
        label: 'Delete ad',
        icon: Trash2,
        tone: 'danger',
        hidden: !ad.id,
        onClick: () => setConfirm({ type: 'delete', report }),
      },
    ];
  };

  const clearFilters = () => {
    setStatus('all');
    setSearchInput('');
    setSearch('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(status !== 'all' || search);

  const detailAd = detail ? reportAd(detail) : null;
  const detailReporter = detail?.reporter_name || detail?.reporter || 'Unknown reporter';
  const detailActions = useMemo(() => {
    if (!detail) return null;
    const statusValue = detail.status || 'pending';
    const busy = actionId === detail.id;
    return (
      <div className="flex w-full flex-wrap items-center gap-2">
        {statusValue === 'pending' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setReportStatus(detail, 'review')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
            Mark Under Review
          </button>
        )}
        {statusValue !== 'resolved' && statusValue !== 'dismissed' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirm({ type: 'resolve', report: detail })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Resolve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirm({ type: 'dismiss', report: detail })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              Dismiss
            </button>
          </>
        )}
        <button
          type="button"
          onClick={closeDetail}
          className="ml-auto rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Close
        </button>
      </div>
    );
  }, [detail, actionId]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Complaints"
        description="Review reported advertisements and take appropriate action."
      />

      {/* Status tabs */}
      <div className="overflow-x-auto">
        <div
          className="inline-flex min-w-max gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          role="tablist"
          aria-label="Filter reports by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = status === tab.key;
            const count = counts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatus(tab.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-primary-500 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
                {typeof count === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by ad title, reporter, reason..."
              aria-label="Search reports"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
              className={`${selectClass} w-full min-w-[150px] sm:hidden`}
            >
              {STATUS_TABS.map((tab) => (
                <option key={tab.key} value={tab.key}>
                  {tab.label}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : error ? (
          <div className="p-4">
            <ErrorState message={error} onRetry={loadReports} />
          </div>
        ) : reports.length === 0 ? (
          <EmptyState
            icon={Flag}
            title="No reports found"
            description={
              hasActiveFilters
                ? 'Try adjusting your search or filters to see more reports.'
                : 'Reported advertisements will appear here for review.'
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  Reset filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3.5 sm:px-5">Report ID</th>
                    <th className="px-3 py-3.5">Reported Ad</th>
                    <th className="px-3 py-3.5">Reporter</th>
                    <th className="px-3 py-3.5">Reason</th>
                    <th className="px-3 py-3.5">Date</th>
                    <th className="px-3 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right sm:px-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.map((report) => {
                    const ad = reportAd(report);
                    return (
                      <tr key={report.id} className="text-sm transition hover:bg-slate-50/60">
                        <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-700 sm:px-5">
                          #{report.id}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex items-center gap-3">
                            <ReportThumb url={ad.image} />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => openDetail(report.id)}
                                className="block max-w-[210px] truncate text-left font-medium text-slate-900 hover:text-primary-700"
                                title={ad.title}
                              >
                                {ad.title}
                              </button>
                              <p className="mt-0.5 text-xs text-slate-400">
                                {ad.seller ? `Seller: ${ad.seller}` : 'Unknown seller'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-[150px] px-3 py-3.5">
                          <p className="truncate text-slate-700">{detailReporterName(report)}</p>
                          {report.reporter_email && (
                            <p className="truncate text-xs text-slate-400">{report.reporter_email}</p>
                          )}
                        </td>
                        <td className="max-w-[150px] px-3 py-3.5">
                          <p className="truncate text-slate-700" title={report.reason || ''}>
                            {reportReasonLabel(report.reason)}
                          </p>
                          {report.description && (
                            <p className="truncate text-xs text-slate-400" title={report.description}>
                              {report.description}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-slate-500">{formatDate(report.created_at)}</td>
                        <td className="px-3 py-3.5">
                          <StatusBadge status={report.status} />
                        </td>
                        <td className="px-4 py-3.5 text-right sm:px-5">
                          <RowActions
                            actions={buildActions(report)}
                            ariaLabel={`Actions for report #${report.id}`}
                            triggerLabel="Action"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} disabled={loading} />
          </>
        )}
      </div>

      {/* Detail modal */}
      <Modal
        open={detailId !== null}
        onClose={closeDetail}
        title={detail ? `Report #${detail.id}` : detailId ? `Report #${detailId}` : 'Report details'}
        subtitle={detail ? `Submitted ${formatDateTime(detail.created_at)}` : undefined}
        maxWidth="max-w-3xl"
        footer={detailActions}
      >
        {detailLoading && !detail ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm">Loading report details...</p>
          </div>
        ) : detailError && !detail ? (
          <ErrorState message={detailError} onRetry={() => detailId && openDetail(detailId)} />
        ) : detail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.status} />
              {detailLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
              {detail.reviewed_at && (
                <span className="text-xs text-slate-500">
                  Last reviewed {formatDateTime(detail.reviewed_at)}
                </span>
              )}
            </div>

            {detailAd && (
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Reported Advertisement
                </p>
                <div className="flex flex-col gap-4 sm:flex-row">
                  <ReportThumb url={detailAd.image} className="h-24 w-24" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{detailAd.title}</h3>
                      {detailAd.status && <StatusBadge status={detailAd.status} />}
                    </div>
                    <p className="mt-1 text-lg font-bold text-primary-700">
                      {formatMoney(detailAd.price, detailAd.currency || 'NGN')}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Seller: {detailAd.seller || 'Unknown seller'}
                      {detailAd.id ? ` · Ad #${detailAd.id}` : ''}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {detailAd.id && (
                        <>
                          <Link
                            href={`/admin/ads?view=${detailAd.id}`}
                            onClick={closeDetail}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-3 py-1.5 text-xs font-medium text-primary-700 hover:bg-primary-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect advertisement
                          </Link>
                          {detailAd.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => setConfirm({ type: 'deactivate', report: detail })}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              Deactivate ad
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirm({ type: 'delete', report: detail })}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete ad
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Reported By</p>
                <p className="font-medium text-slate-900">{detailReporter}</p>
                {detail.reporter_email && <p className="mt-0.5 text-sm text-slate-500">{detail.reporter_email}</p>}
                {detail.user_id && (
                  <Link
                    href={`/admin/users?view=${detail.user_id}`}
                    onClick={closeDetail}
                    className="mt-2 inline-flex text-xs font-medium text-primary-600 hover:text-primary-700"
                  >
                    View reporter profile →
                  </Link>
                )}
              </div>
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Reason</p>
                <p className="font-medium capitalize text-slate-900">{reportReasonLabel(detail.reason)}</p>
                <p className="mt-1 text-xs text-slate-500">Reported {formatDateTime(detail.created_at)}</p>
              </div>
            </div>

            {detail.description ? (
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-900">Additional details</p>
                <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-700">
                  {detail.description}
                </p>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                No additional details were provided by the reporter.
              </p>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Confirmation dialog */}
      <ConfirmDialog
        open={!!confirm}
        title={
          confirm?.type === 'resolve'
            ? 'Resolve report'
            : confirm?.type === 'dismiss'
            ? 'Dismiss report'
            : confirm?.type === 'deactivate'
            ? 'Deactivate reported advertisement'
            : 'Delete reported advertisement'
        }
        description={
          confirm?.type === 'resolve' ? (
            <>Mark report #{confirm.report.id} as resolved? This indicates the issue has been actioned.</>
          ) : confirm?.type === 'dismiss' ? (
            <>Dismiss report #{confirm?.report.id}? Use this when the report does not violate our policies.</>
          ) : confirm?.type === 'deactivate' ? (
            <>
              Deactivate <span className="font-medium text-slate-800">{confirm && reportAd(confirm.report).title}</span>?
              The listing will be hidden from the marketplace.
            </>
          ) : (
            <>
              Permanently delete{' '}
              <span className="font-medium text-slate-800">{confirm && reportAd(confirm.report).title}</span>? This
              cannot be undone.
            </>
          )
        }
        confirmLabel={
          confirm?.type === 'resolve'
            ? 'Resolve Report'
            : confirm?.type === 'dismiss'
            ? 'Dismiss Report'
            : confirm?.type === 'deactivate'
            ? 'Deactivate Ad'
            : 'Delete Ad'
        }
        tone={confirm?.type === 'resolve' ? 'primary' : confirm?.type === 'deactivate' ? 'warning' : 'danger'}
        loading={confirmLoading}
        onCancel={() => {
          if (!confirmLoading) setConfirm(null);
        }}
        onConfirm={handleConfirm}
      />
    </div>
  );
}

function detailReporterName(report: ReportRecord): string {
  return report.reporter_name || report.reporter || 'Unknown reporter';
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<ReportsPageSkeleton />}>
      <ReportsContent />
    </Suspense>
  );
}
