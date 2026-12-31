'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Eye, Gavel, Loader2, RefreshCw, Search, ShieldAlert, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '@/lib/api';
import { assertOk, formatDate, formatDateTime, getErrorMessage } from '@/lib/admin-utils';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Pagination,
  StatCard,
  StatusBadge,
  TableSkeleton,
  selectClass,
  type PaginationMeta,
} from '@/components/admin/AdminUI';

type AppealStatus = 'all' | 'pending_review' | 'under_review' | 'approved' | 'rejected';

const STATUS_TABS: { key: AppealStatus; label: string }[] = [
  { key: 'all', label: 'All Appeals' },
  { key: 'pending_review', label: 'Pending' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

interface AppealRecord {
  id: number;
  status: string;
  reason?: string;
  additional_explanation?: string | null;
  admin_response?: string | null;
  created_at?: string;
  reviewed_at?: string | null;
  user?: { id?: number; name?: string; email?: string } | null;
  reviewer?: { id?: number; name?: string; email?: string } | null;
  ad?: {
    id?: number;
    title?: string;
    status?: string;
    removal_reason_primary?: string | null;
    removal_reason_secondary?: string | null;
    removal_explanation?: string | null;
    removed_at?: string | null;
    user?: { id?: number; name?: string; email?: string } | null;
    moderation_actions?: Array<{
      id: number;
      action_type: string;
      reason_primary?: string | null;
      reason_secondary?: string | null;
      explanation?: string | null;
      previous_status?: string | null;
      new_status?: string | null;
      created_at?: string;
      admin?: { id?: number; name?: string } | null;
    }>;
  } | null;
  moderation_action?: {
    id?: number;
    reason_primary?: string | null;
    reason_secondary?: string | null;
    explanation?: string | null;
    created_at?: string;
    admin?: { id?: number; name?: string } | null;
  } | null;
}

function reasonLabel(key?: string | null) {
  if (!key) return '—';
  const map: Record<string, string> = {
    misleading_false: 'Misleading or False Advertisement',
    community_guidelines: 'Violation of Community Guidelines',
    suspected_fraud: 'Suspected Fraudulent Activity',
    prohibited_item: 'Prohibited or Restricted Item',
    duplicate: 'Duplicate Advertisement',
    inappropriate_content: 'Inappropriate Content',
    incorrect_category: 'Incorrect Category',
    misleading_images: 'Misleading Images or Description',
    invalid_contact: 'Invalid Contact Information',
    other_policy_violation: 'Other Policy Violation',
  };
  return map[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function appealStatusLabel(status?: string) {
  const map: Record<string, string> = {
    pending_review: 'Pending Review',
    under_review: 'Under Review',
    approved: 'Approved',
    rejected: 'Rejected',
  };
  return map[status || ''] || (status || 'Unknown');
}

function AppealsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-80 animate-pulse rounded bg-slate-200/70" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[...Array(5)].map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />)}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <TableSkeleton rows={6} cols={7} />
      </div>
    </div>
  );
}

function AppealsContent() {
  const [appeals, setAppeals] = useState<AppealRecord[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending_review: 0, under_review: 0, approved: 0, rejected: 0 });
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [status, setStatus] = useState<AppealStatus>('all');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AppealRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reviewAction, setReviewAction] = useState<{ appeal: AppealRecord; status: 'under_review' | 'approved' | 'rejected' } | null>(null);
  const [adminResponse, setAdminResponse] = useState('');
  const [restoreAd, setRestoreAd] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadAppeals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: any = { page, per_page: 20 };
      if (status !== 'all') params.status = status;
      if (search) params.search = search;
      const res: any = await adminApi.getAdAppeals(params);
      const payload = res?.data || {};
      const items = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
      setAppeals(items);
      setMeta({
        current_page: payload.current_page || page,
        last_page: payload.last_page || 1,
        per_page: payload.per_page || 20,
        total: payload.total || items.length,
      });
      if (payload.status_counts) {
        setCounts((prev) => ({ ...prev, ...payload.status_counts }));
        setStatsLoaded(true);
      }
    } catch (e) {
      setError(getErrorMessage(e, 'Failed to load appeals'));
      setAppeals([]);
    } finally {
      setLoading(false);
    }
  }, [page, status, search]);

  useEffect(() => { void loadAppeals(); }, [loadAppeals]);

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setSearch(searchInput.trim()); }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const id = Number(new URLSearchParams(window.location.search).get('appeal') || 0);
    if (!id) return;
    (async () => {
      try {
        const res: any = await adminApi.getAdAppeal(id);
        const payload = res?.data?.data || res?.data || res;
        if (payload && payload.id) setSelected(payload);
      } catch {
        // ignore deep-link failure; list still loads
      }
    })();
  }, []);

  const openDetail = async (appeal: AppealRecord) => {
    setSelected(appeal);
    setDetailLoading(true);
    try {
      const res: any = await adminApi.getAdAppeal(appeal.id);
      const payload = res?.data?.data || res?.data || res;
      if (payload && payload.id) setSelected(payload);
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to load appeal details'));
    } finally {
      setDetailLoading(false);
    }
  };

  const openReview = (appeal: AppealRecord, nextStatus: 'under_review' | 'approved' | 'rejected') => {
    setReviewAction({ appeal, status: nextStatus });
    setAdminResponse('');
    setRestoreAd(false);
  };

  const submitReview = async () => {
    if (!reviewAction) return;
    if ((reviewAction.status === 'approved' || reviewAction.status === 'rejected') && !adminResponse.trim()) {
      toast.error('An admin response is required when approving or rejecting an appeal.');
      return;
    }
    setSubmitting(true);
    try {
      const res: any = await adminApi.reviewAdAppeal(reviewAction.appeal.id, {
        status: reviewAction.status,
        admin_response: adminResponse.trim() || undefined,
        restore_ad: reviewAction.status === 'approved' ? restoreAd : false,
      });
      assertOk(res);
      toast.success('Appeal updated successfully.');
      const id = reviewAction.appeal.id;
      setReviewAction(null);
      await loadAppeals();
      if (selected?.id === id) await openDetail({ ...selected, id });
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to update appeal'));
    } finally {
      setSubmitting(false);
    }
  };

  const summaryCards = useMemo(() => ([
    { label: 'Total Appeals', value: counts.all, icon: Gavel, tone: 'blue' as const },
    { label: 'Pending', value: counts.pending_review, icon: Clock, tone: 'amber' as const },
    { label: 'Under Review', value: counts.under_review, icon: Eye, tone: 'teal' as const },
    { label: 'Approved', value: counts.approved, icon: CheckCircle2, tone: 'green' as const },
    { label: 'Rejected', value: counts.rejected, icon: XCircle, tone: 'red' as const },
  ]), [counts]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ad Appeals"
        description="Review seller appeals for removed advertisements and record moderation decisions."
        actions={
          <button type="button" onClick={() => void loadAppeals()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {summaryCards.map((card) => (
          <StatCard key={card.label} label={card.label} value={card.value} icon={card.icon} tone={card.tone} loading={!statsLoaded && loading} />
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => {
            const active = status === tab.key;
            const count = tab.key === 'all' ? counts.all : counts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => { setStatus(tab.key); setPage(1); }}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${active ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'}`}
              >
                {tab.label}
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] ${active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'}`}>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by ad title, seller, or appeal ID..."
            className={`${selectClass} !pl-9`}
          />
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => void loadAppeals()} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Appeal</th>
                  <th className="px-4 py-3">Ad</th>
                  <th className="px-4 py-3">Seller</th>
                  <th className="px-4 py-3">Removal reason</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Reviewer</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="px-4 py-8"><TableSkeleton rows={5} cols={8} /></td></tr>
                ) : appeals.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-10"><EmptyState icon={Gavel} title="No appeals found" description="There are no appeals matching the current filters." /></td></tr>
                ) : appeals.map((appeal) => (
                  <tr key={appeal.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">#{appeal.id}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{appeal.ad?.title || 'Advertisement unavailable'}</div>
                      <div className="text-xs text-slate-500">Ad #{appeal.ad?.id ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900">{appeal.user?.name || appeal.ad?.user?.name || '—'}</div>
                      <div className="text-xs text-slate-500">{appeal.user?.email || appeal.ad?.user?.email || ''}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{reasonLabel(appeal.ad?.removal_reason_primary || appeal.moderation_action?.reason_primary)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(appeal.created_at)}</td>
                    <td className="px-4 py-3"><StatusBadge status={appeal.status} label={appealStatusLabel(appeal.status)} /></td>
                    <td className="px-4 py-3 text-slate-600">{appeal.reviewer?.name || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => void openDetail(appeal)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">View</button>
                        {appeal.status === 'pending_review' && (
                          <button type="button" onClick={() => openReview(appeal, 'under_review')} className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100">Mark Under Review</button>
                        )}
                        {(appeal.status === 'pending_review' || appeal.status === 'under_review') && (
                          <>
                            <button type="button" onClick={() => openReview(appeal, 'approved')} className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100">Approve</button>
                            <button type="button" onClick={() => openReview(appeal, 'rejected')} className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100">Reject</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && meta.last_page > 1 && (
            <div className="border-t border-slate-200 p-4">
              <Pagination meta={meta} onPageChange={setPage} />
            </div>
          )}
        </div>
      )}

      <Modal
        open={!!selected}
        onClose={() => { if (!detailLoading) setSelected(null); }}
        title={selected ? `Appeal #${selected.id}` : 'Appeal details'}
        subtitle={selected ? `${selected.ad?.title || 'Advertisement'} — ${appealStatusLabel(selected.status)}` : undefined}
        maxWidth="max-w-4xl"
      >
        {detailLoading && !selected ? (
          <div className="flex items-center gap-2 text-slate-600"><Loader2 className="h-4 w-4 animate-spin" /> Loading...</div>
        ) : selected && (
          <div className="space-y-5 text-sm">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="font-semibold text-slate-900">Original Moderation Decision</h3>
                <dl className="mt-3 space-y-2">
                  <div><dt className="text-slate-500">Ad</dt><dd className="font-medium text-slate-900">{selected.ad?.title || '—'} {selected.ad?.id ? `(ID #${selected.ad.id})` : ''}</dd></div>
                  <div><dt className="text-slate-500">Seller</dt><dd className="text-slate-900">{selected.ad?.user?.name || selected.user?.name || '—'} {selected.ad?.user?.email ? `(${selected.ad.user.email})` : ''}</dd></div>
                  <div><dt className="text-slate-500">Primary reason</dt><dd className="text-slate-900">{reasonLabel(selected.ad?.removal_reason_primary || selected.moderation_action?.reason_primary)}</dd></div>
                  {(selected.ad?.removal_reason_secondary || selected.moderation_action?.reason_secondary) && <div><dt className="text-slate-500">Secondary reason</dt><dd className="text-slate-900">{reasonLabel(selected.ad?.removal_reason_secondary || selected.moderation_action?.reason_secondary)}</dd></div>}
                  <div><dt className="text-slate-500">Admin explanation</dt><dd className="whitespace-pre-line text-slate-900">{selected.ad?.removal_explanation || selected.moderation_action?.explanation || 'No explanation provided.'}</dd></div>
                  <div><dt className="text-slate-500">Removed by</dt><dd className="text-slate-900">{selected.moderation_action?.admin?.name || 'Administrator'}</dd></div>
                  <div><dt className="text-slate-500">Removal date</dt><dd className="text-slate-900">{formatDateTime(selected.ad?.removed_at || selected.moderation_action?.created_at)}</dd></div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="font-semibold text-slate-900">Seller Appeal</h3>
                <dl className="mt-3 space-y-2">
                  <div><dt className="text-slate-500">Appeal status</dt><dd><StatusBadge status={selected.status} label={appealStatusLabel(selected.status)} /></dd></div>
                  <div><dt className="text-slate-500">Submitted</dt><dd className="text-slate-900">{formatDateTime(selected.created_at)}</dd></div>
                  <div><dt className="text-slate-500">Reason for review</dt><dd className="whitespace-pre-line text-slate-900">{selected.reason || '—'}</dd></div>
                  <div><dt className="text-slate-500">Additional information</dt><dd className="whitespace-pre-line text-slate-900">{selected.additional_explanation || 'None provided.'}</dd></div>
                  <div><dt className="text-slate-500">Admin response</dt><dd className="whitespace-pre-line text-slate-900">{selected.admin_response || 'No response yet.'}</dd></div>
                  <div><dt className="text-slate-500">Reviewed by</dt><dd className="text-slate-900">{selected.reviewer?.name || '—'}</dd></div>
                  <div><dt className="text-slate-500">Reviewed at</dt><dd className="text-slate-900">{selected.reviewed_at ? formatDateTime(selected.reviewed_at) : '—'}</dd></div>
                </dl>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold text-slate-900">Moderation history</h3>
              <div className="mt-3 space-y-2">
                {(selected.ad?.moderation_actions || []).length === 0 ? (
                  <p className="text-slate-500">No moderation history available.</p>
                ) : (
                  (selected.ad?.moderation_actions || []).map((action) => (
                    <div key={action.id} className="rounded-lg bg-slate-50 px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-slate-800">{action.action_type.replace(/_/g, ' ')}</p>
                        <p className="text-xs text-slate-500">{formatDateTime(action.created_at)}</p>
                      </div>
                      <p className="text-slate-600">
                        {action.reason_primary ? reasonLabel(action.reason_primary) : 'No reason'}{action.reason_secondary ? ` • Secondary: ${reasonLabel(action.reason_secondary)}` : ''}
                      </p>
                      {action.explanation && <p className="mt-1 whitespace-pre-line text-slate-600">{action.explanation}</p>}
                      <p className="mt-1 text-xs text-slate-500">By {action.admin?.name || 'System/Admin'}{action.previous_status || action.new_status ? ` • ${action.previous_status || '—'} → ${action.new_status || '—'}` : ''}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {(selected.status === 'pending_review' || selected.status === 'under_review') && (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {selected.status === 'pending_review' && (
                  <button type="button" onClick={() => openReview(selected, 'under_review')} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-800 hover:bg-amber-100">Mark Under Review</button>
                )}
                <button type="button" onClick={() => openReview(selected, 'approved')} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700">Approve Appeal</button>
                <button type="button" onClick={() => openReview(selected, 'rejected')} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700">Reject Appeal</button>
                {selected.ad?.id && (
                  <Link href={`/admin/ads?view=${selected.ad.id}`} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Open Ad in Ads Admin</Link>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!reviewAction}
        onClose={() => { if (!submitting) setReviewAction(null); }}
        title={reviewAction?.status === 'under_review' ? 'Mark appeal as under review' : reviewAction?.status === 'approved' ? 'Approve appeal' : 'Reject appeal'}
        subtitle={reviewAction ? `Appeal #${reviewAction.appeal.id} — ${reviewAction.appeal.ad?.title || 'Advertisement'}` : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" disabled={submitting} onClick={() => setReviewAction(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="button" disabled={submitting} onClick={() => void submitReview()} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 ${reviewAction?.status === 'approved' ? 'bg-emerald-600 hover:bg-emerald-700' : reviewAction?.status === 'rejected' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}`}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Confirm
            </button>
          </div>
        }
      >
        {reviewAction && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              {reviewAction.status === 'approved' && <p>Approving this appeal will notify the seller. The ad will <span className="font-semibold">not</span> be published automatically.</p>}
              {reviewAction.status === 'rejected' && <p>Rejecting this appeal will keep the advertisement removed and notify the seller.</p>}
              {reviewAction.status === 'under_review' && <p>This marks the appeal as under review. You can add an optional internal/admin response.</p>}
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Admin response {(reviewAction.status === 'approved' || reviewAction.status === 'rejected') && <span className="text-red-500">*</span>}
              </label>
              <textarea
                value={adminResponse}
                onChange={(e) => setAdminResponse(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="Explain the decision for the seller..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
              />
            </div>
            {reviewAction.status === 'approved' && (
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                <input type="checkbox" checked={restoreAd} onChange={(e) => setRestoreAd(e.target.checked)} className="mt-1" />
                <span>
                  <span className="block font-medium text-slate-800">Restore ad to pending moderation</span>
                  <span className="block text-slate-500">If selected, the ad moves to <code>pending</code> for normal moderation review. It will not go live automatically.</span>
                </span>
              </label>
            )}
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <p>This action records the reviewing administrator and timestamp. Original moderation history is preserved.</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function AdminAppealsPage() {
  return (
    <Suspense fallback={<AppealsSkeleton />}>
      <AppealsContent />
    </Suspense>
  );
}
