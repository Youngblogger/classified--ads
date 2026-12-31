'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Calendar, CheckCircle2, Clock, FileText, Loader2, MessageSquare, ShieldX } from 'lucide-react';
import toast from 'react-hot-toast';
import { adsApi } from '@/lib/api';
import { useAuthStore } from '@/lib/store';

type Appeal = {
  id: number;
  status: string;
  reason: string;
  additional_explanation?: string | null;
  admin_response?: string | null;
  created_at?: string;
  reviewed_at?: string | null;
};

type ModerationAction = {
  id: number;
  action_type: string;
  reason_primary?: string | null;
  reason_primary_label?: string | null;
  reason_secondary?: string | null;
  reason_secondary_label?: string | null;
  explanation?: string | null;
  created_at?: string;
};

type AdDetail = {
  id: number;
  title: string;
  slug?: string;
  status: string;
  price?: number;
  description?: string;
  created_at?: string;
  removed_at?: string | null;
  removal_reason_primary?: string | null;
  removal_reason_primary_label?: string | null;
  removal_reason_secondary?: string | null;
  removal_reason_secondary_label?: string | null;
  removal_explanation?: string | null;
  rejection_reason?: string | null;
  images?: Array<{ id: number; url?: string; thumbnail_url?: string }>;
  moderation_actions?: ModerationAction[];
  latest_appeal?: Appeal | null;
  can_appeal?: boolean;
};

function formatDate(value?: string | null) {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    removed: 'bg-red-100 text-red-800',
    rejected: 'bg-red-100 text-red-700',
    active: 'bg-emerald-100 text-emerald-700',
    pending: 'bg-amber-100 text-amber-700',
    paused: 'bg-slate-100 text-slate-700',
    expired: 'bg-slate-100 text-slate-700',
    sold: 'bg-sky-100 text-sky-700',
  };
  return map[status] || 'bg-slate-100 text-slate-700';
}

function appealStatusLabel(status: string) {
  const map: Record<string, string> = {
    pending_review: 'Pending Review',
    under_review: 'Under Review',
    approved: 'Approved',
    rejected: 'Rejected',
  };
  return map[status] || status;
}

export default function MyAdDetailsPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, hasHydrated } = useAuthStore();
  const isAuthenticated = !!user;
  const authLoading = !hasHydrated;
  const id = params?.id;

  const [ad, setAd] = useState<AdDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [extra, setExtra] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showAppealForm, setShowAppealForm] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      const next = encodeURIComponent(`/dashboard/my-ads/${id || ''}${searchParams?.toString() ? `?${searchParams.toString()}` : ''}`);
      router.replace(`/auth/login?next=${next}`);
    }
  }, [authLoading, isAuthenticated, router, id, searchParams]);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res: any = await adsApi.getMyAd(id);
      if (res?.error || res?.status >= 400) {
        throw new Error(res?.error || res?.message || 'Failed to load advertisement details');
      }
      setAd(res?.data || null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load advertisement details');
      setAd(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated && id) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, id]);

  const submitAppeal = async () => {
    if (!ad) return;
    if (!reason.trim()) {
      toast.error('Please explain why you are requesting a review.');
      return;
    }
    setSubmitting(true);
    try {
      const res: any = await adsApi.submitAppeal(ad.id, {
        reason: reason.trim(),
        additional_explanation: extra.trim() || undefined,
      });
      if (res?.error || res?.status >= 400) {
        throw new Error(res?.error || res?.message || 'Failed to submit review request');
      }
      toast.success(res?.message || 'Your review request has been submitted.');
      setReason('');
      setExtra('');
      setShowAppealForm(false);
      await load();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to submit review request');
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-4xl p-4 sm:p-6">
        <div className="flex items-center gap-2 text-slate-600"><Loader2 className="h-5 w-5 animate-spin" /> Loading advertisement details...</div>
      </div>
    );
  }

  if (error || !ad) {
    return (
      <div className="mx-auto max-w-4xl p-4 sm:p-6">
        <Link href="/dashboard/my-ads" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Back to My Ads</Link>
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100"><AlertTriangle className="h-6 w-6 text-slate-500" /></div>
          <h1 className="text-lg font-semibold text-slate-900">Advertisement not found</h1>
          <p className="mt-2 text-sm text-slate-600">{error || "We couldn't find this advertisement. It may have been deleted or is no longer available."}</p>
        </div>
      </div>
    );
  }

  const isRemoved = ad.status === 'removed';
  const isRejected = ad.status === 'rejected';
  const isExpired = ad.status === 'expired';
  const isPaused = ad.status === 'paused' || ad.status === 'suspended' || ad.status === 'draft';
  const primaryReason = ad.removal_reason_primary_label || ad.removal_reason_primary;
  const secondaryReason = ad.removal_reason_secondary_label || ad.removal_reason_secondary;
  const image = ad.images?.[0]?.thumbnail_url || ad.images?.[0]?.url;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/dashboard/my-ads" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Back to My Ads</Link>
        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(ad.status)}`}>
          {isRemoved ? 'Removed by Admin' : ad.status.charAt(0).toUpperCase() + ad.status.slice(1)}
        </span>
      </div>

      <div className={`rounded-2xl border p-6 ${isRemoved ? 'border-red-200 bg-red-50/50' : isRejected ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200 bg-white'}`}>
        <div className="flex items-start gap-4">
          <div className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full ${isRemoved ? 'bg-red-100 text-red-600' : isRejected ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-600'}`}>
            {isRemoved ? <ShieldX className="h-6 w-6" /> : isRejected ? <AlertTriangle className="h-6 w-6" /> : <FileText className="h-6 w-6" />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold text-slate-900">
              {isRemoved ? 'Advertisement Removed' : isRejected ? 'Advertisement Not Approved' : isExpired ? 'Advertisement Expired' : isPaused ? 'Advertisement Inactive' : 'Advertisement Details'}
            </h1>
            <p className="mt-2 text-sm text-slate-700">
              {isRemoved && 'This advertisement is no longer available because it was removed by the iList moderation team.'}
              {isRejected && 'This advertisement was not approved. Please review the reason below and correct the listing if needed.'}
              {isExpired && 'This advertisement has expired and is no longer publicly available.'}
              {isPaused && !isRemoved && !isRejected && !isExpired && 'This advertisement is currently inactive.'}
              {!isRemoved && !isRejected && !isExpired && !isPaused && 'View the status and moderation details for this advertisement.'}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Advertisement information</h2>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt={ad.title} className="h-28 w-28 rounded-xl border border-slate-200 object-cover" />
          ) : (
            <div className="flex h-28 w-28 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400"><FileText className="h-8 w-8" /></div>
          )}
          <dl className="grid flex-1 grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Advertisement</dt><dd className="font-medium text-slate-900">{ad.title}</dd></div>
            <div><dt className="text-slate-500">Advertisement ID</dt><dd className="font-medium text-slate-900">#{ad.id}</dd></div>
            <div><dt className="text-slate-500">Status</dt><dd className="font-medium text-slate-900">{isRemoved ? 'Removed by Admin' : ad.status}</dd></div>
            <div><dt className="text-slate-500">Date</dt><dd className="font-medium text-slate-900">{formatDate(isRemoved ? ad.removed_at : ad.created_at)}</dd></div>
          </dl>
        </div>

        {isRemoved && (
          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
            <div><p className="text-slate-500">Primary removal reason</p><p className="font-medium text-slate-900">{primaryReason || 'Not specified'}</p></div>
            {secondaryReason && <div><p className="text-slate-500">Secondary reason</p><p className="font-medium text-slate-900">{secondaryReason}</p></div>}
            <div><p className="text-slate-500">Additional information from moderation team</p><p className="whitespace-pre-line text-slate-900">{ad.removal_explanation || 'No additional explanation was provided.'}</p></div>
          </div>
        )}

        {isRejected && (
          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
            <div><p className="text-slate-500">Reason</p><p className="whitespace-pre-line font-medium text-slate-900">{ad.rejection_reason || 'No reason was provided.'}</p></div>
            <p className="text-slate-600">You can edit and resubmit your advertisement from My Ads if it can be corrected.</p>
          </div>
        )}
      </div>

      {ad.latest_appeal && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Review request</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              ad.latest_appeal.status === 'approved' ? 'bg-emerald-100 text-emerald-700'
              : ad.latest_appeal.status === 'rejected' ? 'bg-red-100 text-red-700'
              : 'bg-amber-100 text-amber-800'
            }`}>{appealStatusLabel(ad.latest_appeal.status)}</span>
            <span className="text-slate-500">Submitted {formatDate(ad.latest_appeal.created_at)}</span>
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <div><p className="text-slate-500">Your reason</p><p className="whitespace-pre-line text-slate-900">{ad.latest_appeal.reason}</p></div>
            {ad.latest_appeal.additional_explanation && <div><p className="text-slate-500">Additional explanation</p><p className="whitespace-pre-line text-slate-900">{ad.latest_appeal.additional_explanation}</p></div>}
            {ad.latest_appeal.admin_response && <div><p className="text-slate-500">Moderation team response</p><p className="whitespace-pre-line text-slate-900">{ad.latest_appeal.admin_response}</p></div>}
          </div>
        </div>
      )}

      {isRemoved && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Request a review</h2>
          <p className="mt-1 text-sm text-slate-600">If you believe your advertisement was removed incorrectly, you can ask our moderation team to review the decision.</p>

          {!ad.can_appeal && ad.latest_appeal && ['pending_review','under_review'].includes(ad.latest_appeal.status) ? (
            <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              <div className="flex items-center gap-2 font-medium"><Clock className="h-4 w-4" /> Review request pending</div>
              <p className="mt-1">Your request has been submitted successfully. Our moderation team will review your case.</p>
            </div>
          ) : !showAppealForm ? (
            <button type="button" onClick={() => setShowAppealForm(true)} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
              <MessageSquare className="h-4 w-4" /> Request Review
            </button>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <p><span className="font-medium text-slate-700">Advertisement:</span> {ad.title}</p>
                <p><span className="font-medium text-slate-700">Advertisement ID:</span> #{ad.id}</p>
                <p><span className="font-medium text-slate-700">Original removal reason:</span> {primaryReason || 'Not specified'}</p>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Reason for requesting review <span className="text-red-500">*</span></label>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={2000} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400" placeholder="Explain why you believe this decision was incorrect..." />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Additional explanation (optional)</label>
                <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={3} maxLength={4000} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400" placeholder="Add any extra context for the moderation team..." />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={submitting} onClick={submitAppeal} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Submit Review Request
                </button>
                <button type="button" disabled={submitting} onClick={() => setShowAppealForm(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href="/dashboard/my-ads" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to My Ads</Link>
        <Link href="/contact" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Contact Support</Link>
      </div>
    </div>
  );
}
