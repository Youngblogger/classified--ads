'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAdminAuthStore } from '@/lib/admin-store';
import { adminApiClient, adminSellerBadgeApi } from '@/lib/api';
import { formatSellerName } from '@/lib/name-format';
import toast from 'react-hot-toast';
import {
  AlertTriangle, Award, BadgeCheck, Calendar, CheckCircle, ChevronLeft, ChevronRight,
  Clock, Eye, FileText, Loader2, Mail, Phone, RefreshCw, Search, Shield, ShieldCheck, User, X, XCircle
} from 'lucide-react';

const STEALTH_PREFIX = '/secure-control-9ja';

type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'resubmission_required' | 'revoked';
type VerificationType = 'phone' | 'email' | 'identity';

interface VerificationUser {
  id: number;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  is_verified_seller?: boolean;
}

interface Verification {
  id: number;
  user: VerificationUser;
  type: VerificationType;
  status: VerificationStatus;
  document_url?: string;
  document_type?: string;
  document_number?: string;
  document_front?: string;
  document_back?: string;
  document_selfie?: string;
  rejection_reason?: string;
  reason?: string;
  created_at: string;
  updated_at?: string;
  verified_at?: string;
}

interface VerificationStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  resubmission_required?: number;
}

interface TopSellerMetrics {
  eligible: boolean;
  thresholds: { min_reviews: number; min_average_rating: number; min_active_ads: number };
  metrics: {
    reviews_count: number;
    average_rating: number;
    active_ads_count: number;
    total_ads_count: number;
    is_suspended: boolean;
    account_status: string;
  };
  meets: Record<string, boolean>;
  limitations?: Record<string, boolean>;
}

interface TopSellerCandidate {
  id: number;
  name: string;
  email: string;
  phone?: string;
  is_top_seller: boolean;
  top_seller_since?: string | null;
  is_verified_seller: boolean;
  status: string;
  created_at?: string;
  metrics: TopSellerMetrics;
}

interface BadgeHistoryItem {
  id: number;
  action: string;
  reason?: string | null;
  created_at: string;
  admin?: { id: number; name: string; email: string } | null;
  metadata?: any;
}

const statusColors: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  approved: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
  resubmission_required: 'bg-orange-100 text-orange-700',
  revoked: 'bg-slate-200 text-slate-700',
};

function StatusPill({ status }: { status: string }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[status] || 'bg-slate-100 text-slate-700'}`}>{status.replace('_', ' ')}</span>;
}

function StatCard({ label, value, tone = 'slate' }: { label: string; value: number | string; tone?: 'slate' | 'green' | 'yellow' | 'red' | 'blue' }) {
  const tones: any = { slate: 'bg-white border-slate-200', green: 'bg-green-50 border-green-200', yellow: 'bg-yellow-50 border-yellow-200', red: 'bg-red-50 border-red-200', blue: 'bg-blue-50 border-blue-200' };
  return (
    <div className={`rounded-xl border p-4 ${tones[tone] || tones.slate}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

export default function VerificationsPage() {
  useAdminAuthStore();
  const [tab, setTab] = useState<'identity' | 'top-sellers'>('identity');

  // Identity verification state
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [stats, setStats] = useState<VerificationStats>({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [docVerification, setDocVerification] = useState<Verification | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Verification | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<Verification | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  // Top seller state
  const [tsLoading, setTsLoading] = useState(false);
  const [tsRows, setTsRows] = useState<TopSellerCandidate[]>([]);
  const [tsPage, setTsPage] = useState(1);
  const [tsLastPage, setTsLastPage] = useState(1);
  const [tsFilter, setTsFilter] = useState<'all' | 'qualified' | 'eligible'>('all');
  const [tsSearch, setTsSearch] = useState('');
  const [tsActionId, setTsActionId] = useState<number | null>(null);
  const [selectedTs, setSelectedTs] = useState<TopSellerCandidate | null>(null);
  const [tsHistory, setTsHistory] = useState<BadgeHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [tsRevokeTarget, setTsRevokeTarget] = useState<TopSellerCandidate | null>(null);
  const [tsRevokeReason, setTsRevokeReason] = useState('');
  const [tsStats, setTsStats] = useState({ total_top_sellers: 0, eligible_without_badge: 0, sellers_requiring_review: 0, no_longer_qualify_but_still_have_badge: 0 });

  const fetchVerifications = async () => {
    try {
      setLoading(true);
      const params: Record<string, any> = { page, per_page: 15 };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (typeFilter !== 'all') params.type = typeFilter;
      const [listRes, statsRes] = await Promise.all([
        adminApiClient.get(`${STEALTH_PREFIX}/verifications`, { params }),
        adminApiClient.get(`${STEALTH_PREFIX}/verifications/stats`),
      ]);
      const data = (listRes.data as any) || {};
      const rows = (data.data || []) as Verification[];
      setVerifications(rows);
      setTotalPages(data.last_page || 1);
      const statsData = (statsRes.data as any) || {};
      setStats(statsData.data || statsData);
    } catch (error) {
      console.error('Failed to fetch verifications:', error);
      toast.error('Failed to load verifications');
      setVerifications([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchTopSellerStats = async () => {
    try {
      const res = await adminSellerBadgeApi.getTopSellerStats();
      const payload: any = (res as any)?.data ?? res;
      if (payload && typeof payload === 'object') {
        setTsStats({
          total_top_sellers: Number(payload.total_top_sellers || 0),
          eligible_without_badge: Number(payload.eligible_without_badge || 0),
          sellers_requiring_review: Number(payload.sellers_requiring_review || 0),
          no_longer_qualify_but_still_have_badge: Number(payload.no_longer_qualify_but_still_have_badge || 0),
        });
      }
    } catch (e) {
      // keep previous stats; table still works
      console.error('Failed to fetch top seller stats:', e);
    }
  };

  const fetchTopSellers = async () => {
    try {
      setTsLoading(true);
      const [res] = await Promise.all([
        adminSellerBadgeApi.getTopSellerCandidates({ page: tsPage, per_page: 15, filter: tsFilter === 'all' ? undefined : tsFilter, search: tsSearch || undefined }),
        fetchTopSellerStats(),
      ]);
      const payload: any = (res as any)?.data ?? res;
      const rows = payload?.data || payload?.data?.data || [];
      // Laravel paginator may come through as payload.data (array) with meta on payload
      const list = Array.isArray(rows) ? rows : (Array.isArray(payload) ? payload : []);
      setTsRows(list);
      setTsLastPage(payload?.last_page || payload?.meta?.last_page || 1);
    } catch (e: any) {
      console.error('Failed to fetch top seller candidates:', e);
      toast.error(e?.message || 'Failed to load top seller candidates');
      setTsRows([]);
    } finally {
      setTsLoading(false);
    }
  };

  useEffect(() => { fetchVerifications(); }, [statusFilter, typeFilter, page]); // eslint-disable-line
  useEffect(() => { setPage(1); }, [statusFilter, typeFilter]);
  useEffect(() => { if (tab === 'top-sellers') fetchTopSellers(); }, [tab, tsPage, tsFilter]); // eslint-disable-line

  const filteredVerifications = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return verifications;
    return verifications.filter(v =>
      (v.user?.name || '').toLowerCase().includes(q) ||
      (v.user?.email || '').toLowerCase().includes(q) ||
      (v.user?.phone || '').toLowerCase().includes(q) ||
      String(v.id).includes(q)
    );
  }, [verifications, search]);

  const approveVerification = async (v: Verification) => {
    setActionLoading(v.id);
    try {
      await adminApiClient.post(`${STEALTH_PREFIX}/verifications/${v.id}/approve`);
      toast.success('Verification approved');
      await fetchVerifications();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to approve verification');
    } finally {
      setActionLoading(null);
    }
  };

  const rejectVerification = async () => {
    if (!rejectTarget || !rejectReason.trim()) { toast.error('Rejection reason is required'); return; }
    setActionLoading(rejectTarget.id);
    try {
      await adminApiClient.post(`${STEALTH_PREFIX}/verifications/${rejectTarget.id}/reject`, { reason: rejectReason.trim() });
      toast.success('Verification rejected');
      setRejectTarget(null); setRejectReason('');
      await fetchVerifications();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to reject verification');
    } finally {
      setActionLoading(null);
    }
  };

  const revokeVerification = async () => {
    if (!revokeTarget) return;
    setActionLoading(revokeTarget.id);
    try {
      await adminApiClient.post(`${STEALTH_PREFIX}/verifications/${revokeTarget.id}/revoke`, { reason: revokeReason.trim() || undefined });
      toast.success('Verification revoked');
      setRevokeTarget(null); setRevokeReason('');
      await fetchVerifications();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to revoke verification');
    } finally {
      setActionLoading(null);
    }
  };

  const loadHistory = async (userId: number) => {
    setHistoryLoading(true);
    try {
      const res = await adminSellerBadgeApi.getTopSellerHistory(userId);
      const payload: any = (res as any)?.data ?? res;
      setTsHistory(payload?.history || []);
      // update selected metrics snapshot
      if (payload?.metrics && selectedTs && selectedTs.id === userId) {
        setSelectedTs({ ...selectedTs, metrics: payload.metrics, is_top_seller: !!payload.is_top_seller });
      }
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load badge history');
      setTsHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const evaluateTopSeller = async (row: TopSellerCandidate) => {
    setTsActionId(row.id);
    try {
      const res = await adminSellerBadgeApi.evaluateTopSeller(row.id);
      const payload: any = (res as any)?.data ?? res;
      toast.success('Eligibility evaluated');
      await fetchTopSellers();
      if (selectedTs?.id === row.id) {
        setSelectedTs({ ...row, is_top_seller: !!payload?.is_top_seller, metrics: payload?.metrics || row.metrics });
        await loadHistory(row.id);
      }
    } catch (e: any) {
      toast.error(e?.message || 'Failed to evaluate seller');
    } finally { setTsActionId(null); }
  };

  const grantTopSeller = async (row: TopSellerCandidate) => {
    if (!window.confirm(`Grant Top Seller badge to "${row.name}"? This is only allowed when eligibility checks pass.`)) return;
    setTsActionId(row.id);
    try {
      const res = await adminSellerBadgeApi.grantTopSeller(row.id);
      const payload: any = (res as any)?.data ?? res;
      if ((res as any)?.error) throw new Error((res as any).error?.message || (res as any).error || 'Grant failed');
      toast.success(payload?.message || 'Top Seller badge granted');
      await fetchTopSellers();
      if (selectedTs?.id === row.id) await loadHistory(row.id);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to grant Top Seller badge');
    } finally { setTsActionId(null); }
  };

  const revokeTopSeller = async () => {
    if (!tsRevokeTarget) return;
    if (!tsRevokeReason.trim()) { toast.error('Revocation reason is required'); return; }
    setTsActionId(tsRevokeTarget.id);
    try {
      const res = await adminSellerBadgeApi.revokeTopSeller(tsRevokeTarget.id, tsRevokeReason.trim());
      const payload: any = (res as any)?.data ?? res;
      toast.success(payload?.message || 'Top Seller badge revoked');
      setTsRevokeTarget(null); setTsRevokeReason('');
      await fetchTopSellers();
      if (selectedTs?.id === tsRevokeTarget.id) await loadHistory(tsRevokeTarget.id);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to revoke Top Seller badge');
    } finally { setTsActionId(null); }
  };

  const topSellerStats = useMemo(() => ({
    qualified: tsStats.total_top_sellers,
    eligible: tsStats.eligible_without_badge,
    reviewNeeded: tsStats.sellers_requiring_review,
    noLongerQualify: tsStats.no_longer_qualify_but_still_have_badge,
  }), [tsStats]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Seller Verification & Badges</h1>
        <p className="mt-1 text-sm text-slate-500">Manage identity verification and Top Seller trust badges from one place.</p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button onClick={() => setTab('identity')} className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px ${tab === 'identity' ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
          <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Identity Verification</span>
        </button>
        <button onClick={() => setTab('top-sellers')} className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px ${tab === 'top-sellers' ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
          <span className="inline-flex items-center gap-2"><Award className="h-4 w-4" />Top Sellers</span>
        </button>
      </div>

      {tab === 'identity' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label="Total" value={stats.total || 0} />
            <StatCard label="Pending" value={stats.pending || 0} tone="yellow" />
            <StatCard label="Approved" value={stats.approved || 0} tone="green" />
            <StatCard label="Rejected" value={stats.rejected || 0} tone="red" />
            <StatCard label="Revoked" value={(verifications.filter(v => v.status === 'revoked').length) || 0} tone="slate" />
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-2">
              {['pending','approved','rejected','revoked','all'].map(s => (
                <button key={s} onClick={() => setStatusFilter(s)} className={`rounded-lg px-3 py-2 text-sm font-medium ${statusFilter===s ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{s[0].toUpperCase()+s.slice(1)}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="all">All types</option>
                <option value="identity">Identity</option>
                <option value="phone">Phone</option>
                <option value="email">Email</option>
              </select>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search seller..." className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm md:w-64" />
              </div>
              <button onClick={fetchVerifications} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"><RefreshCw className="h-4 w-4" />Refresh</button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {loading ? (
              <div className="p-6 space-y-3">{Array.from({length:6}).map((_,i)=><div key={i} className="h-12 animate-pulse rounded bg-slate-100" />)}</div>
            ) : filteredVerifications.length === 0 ? (
              <div className="p-12 text-center">
                <Shield className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 font-medium text-slate-700">No verification requests found</p>
                <p className="mt-1 text-sm text-slate-500">Try changing the filter or search.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Seller</th>
                      <th className="px-4 py-3 font-semibold">Type</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Submitted</th>
                      <th className="px-4 py-3 font-semibold">Details</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredVerifications.map(v => (
                      <tr key={v.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-semibold overflow-hidden">
                              {v.user?.avatar ? <img src={v.user.avatar} alt="" className="h-full w-full object-cover" /> : (formatSellerName(v.user as any)?.[0] || 'U')}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">{formatSellerName(v.user as any) || 'Unknown'}</p>
                              <p className="text-xs text-slate-500 truncate">{v.user?.email || 'No email'}{v.user?.phone ? ` · ${v.user.phone}` : ''}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize text-slate-700">{v.type}</td>
                        <td className="px-4 py-3"><StatusPill status={v.status} /></td>
                        <td className="px-4 py-3 text-slate-600">{new Date(v.created_at).toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <button onClick={() => setDocVerification(v)} className="inline-flex items-center gap-1 text-primary-700 hover:text-primary-800 font-medium"><Eye className="h-4 w-4" />View</button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            {v.status === 'pending' && (
                              <>
                                <button disabled={actionLoading===v.id} onClick={() => approveVerification(v)} className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50">Approve</button>
                                <button disabled={actionLoading===v.id} onClick={() => { setRejectTarget(v); setRejectReason(''); }} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">Reject</button>
                              </>
                            )}
                            {v.status === 'approved' && (
                              <button disabled={actionLoading===v.id} onClick={() => { setRevokeTarget(v); setRevokeReason(''); }} className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50">Revoke</button>
                            )}
                            {v.status !== 'pending' && v.status !== 'approved' && <span className="text-xs text-slate-400">No actions</span>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm">
                <span className="text-slate-500">Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  <button disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} className="rounded border px-3 py-1.5 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                  <button disabled={page>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))} className="rounded border px-3 py-1.5 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {tab === 'top-sellers' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Total Top Sellers" value={topSellerStats.qualified} tone="green" />
            <StatCard label="Eligible (Not Granted)" value={topSellerStats.eligible} tone="blue" />
            <StatCard label="Needs Admin Review" value={topSellerStats.reviewNeeded} tone="yellow" />
            <StatCard label="No Longer Qualify" value={topSellerStats.noLongerQualify} tone="red" />
          </div>
          <p className="text-xs text-slate-500 -mt-2">Statistics are database-wide totals (not affected by pagination, search, or filters).</p>

          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-2">
              {([['all','All'],['qualified','Top Sellers'],['eligible','Eligible Candidates']] as const).map(([v,l]) => (
                <button key={v} onClick={() => { setTsFilter(v); setTsPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-medium ${tsFilter===v ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{l}</button>
              ))}
            </div>
            <div className="flex gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={tsSearch} onChange={e=>setTsSearch(e.target.value)} onKeyDown={e=>{ if(e.key==='Enter'){ setTsPage(1); fetchTopSellers(); } }} placeholder="Search seller..." className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm md:w-64" />
              </div>
              <button onClick={() => { setTsPage(1); fetchTopSellers(); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"><RefreshCw className="h-4 w-4" />Refresh</button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {tsLoading ? (
              <div className="p-6 space-y-3">{Array.from({length:6}).map((_,i)=><div key={i} className="h-12 animate-pulse rounded bg-slate-100" />)}</div>
            ) : tsRows.length === 0 ? (
              <div className="p-12 text-center">
                <Award className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 font-medium text-slate-700">No sellers found</p>
                <p className="mt-1 text-sm text-slate-500">Try a different filter or search.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Seller</th>
                      <th className="px-4 py-3 font-semibold">Rating / Reviews</th>
                      <th className="px-4 py-3 font-semibold">Ads</th>
                      <th className="px-4 py-3 font-semibold">Account</th>
                      <th className="px-4 py-3 font-semibold">Top Seller</th>
                      <th className="px-4 py-3 font-semibold">Eligibility</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tsRows.map(row => {
                      const m = row.metrics?.metrics;
                      const eligible = !!row.metrics?.eligible;
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-9 w-9 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-semibold">{(row.name || 'U')[0]}</div>
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 truncate">{row.name}</p>
                                <p className="text-xs text-slate-500 truncate">{row.email}{row.phone ? ` · ${row.phone}` : ''}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <div className="font-medium">{m?.average_rating?.toFixed?.(2) ?? '0.00'} / 5</div>
                            <div className="text-xs text-slate-500">{m?.reviews_count ?? 0} reviews</div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <div>{m?.active_ads_count ?? 0} active</div>
                            <div className="text-xs text-slate-500">{m?.total_ads_count ?? 0} total</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${row.status === 'active' ? 'bg-green-100 text-green-700' : row.status === 'suspended' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700'}`}>{row.status || 'unknown'}</span>
                          </td>
                          <td className="px-4 py-3">
                            {row.is_top_seller ? <span className="inline-flex items-center gap-1 rounded-[3px] bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800"><Award className="h-3.5 w-3.5" />Top Seller</span> : <span className="text-xs text-slate-500">Not granted</span>}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${eligible ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{eligible ? 'Eligible' : 'Not eligible'}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-2 flex-wrap">
                              <button onClick={() => { setSelectedTs(row); loadHistory(row.id); }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">View Performance</button>
                              <button disabled={tsActionId===row.id} onClick={() => evaluateTopSeller(row)} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50">Evaluate</button>
                              {!row.is_top_seller && (
                                <button disabled={tsActionId===row.id || !eligible} onClick={() => grantTopSeller(row)} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50">Grant</button>
                              )}
                              {row.is_top_seller && (
                                <button disabled={tsActionId===row.id} onClick={() => { setTsRevokeTarget(row); setTsRevokeReason(''); }} className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50">Revoke</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {tsLastPage > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm">
                <span className="text-slate-500">Page {tsPage} of {tsLastPage}</span>
                <div className="flex gap-2">
                  <button disabled={tsPage<=1} onClick={()=>setTsPage(p=>Math.max(1,p-1))} className="rounded border px-3 py-1.5 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                  <button disabled={tsPage>=tsLastPage} onClick={()=>setTsPage(p=>Math.min(tsLastPage,p+1))} className="rounded border px-3 py-1.5 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                </div>
              </div>
            )}
          </div>
          <p className="text-xs text-slate-500">Top Seller eligibility uses real metrics only (reviews, rating, account standing, activity). Response rate and completed transactions are not tracked in the current system and are not fabricated.</p>
        </div>
      )}
      {/* Verification details modal */}
      {docVerification && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Verification Details</h3>
                <p className="text-sm text-slate-500">{formatSellerName(docVerification.user as any)} · {docVerification.type}</p>
              </div>
              <button onClick={() => setDocVerification(null)} className="rounded-lg p-2 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 px-5 py-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div><p className="text-slate-500">Seller</p><p className="font-medium text-slate-900">{formatSellerName(docVerification.user as any)}</p></div>
                <div><p className="text-slate-500">Status</p><div className="mt-1"><StatusPill status={docVerification.status} /></div></div>
                <div><p className="text-slate-500">Email</p><p className="font-medium text-slate-900">{docVerification.user?.email || '—'}</p></div>
                <div><p className="text-slate-500">Phone</p><p className="font-medium text-slate-900">{docVerification.user?.phone || '—'}</p></div>
                <div><p className="text-slate-500">Submitted</p><p className="font-medium text-slate-900">{new Date(docVerification.created_at).toLocaleString()}</p></div>
                <div><p className="text-slate-500">Document type</p><p className="font-medium text-slate-900">{docVerification.document_type || '—'}</p></div>
              </div>
              {(docVerification.rejection_reason || docVerification.reason) && (
                <div className="rounded-lg bg-red-50 border border-red-100 p-3">
                  <p className="text-xs font-semibold text-red-700">Reason</p>
                  <p className="mt-1 text-red-700">{docVerification.rejection_reason || docVerification.reason}</p>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[['Front', docVerification.document_front], ['Back', docVerification.document_back], ['Selfie', docVerification.document_selfie]].map(([label, url]) => (
                  <div key={String(label)} className="rounded-lg border border-slate-200 p-3">
                    <p className="mb-2 text-xs font-medium text-slate-500">{label}</p>
                    {url ? <a href={String(url)} target="_blank" rel="noreferrer" className="text-primary-700 underline break-all">Open document</a> : <p className="text-slate-400">Not provided</p>}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              {docVerification.status === 'pending' && (
                <>
                  <button onClick={() => { setDocVerification(null); approveVerification(docVerification); }} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Approve</button>
                  <button onClick={() => { setRejectTarget(docVerification); setRejectReason(''); setDocVerification(null); }} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">Reject</button>
                </>
              )}
              {docVerification.status === 'approved' && (
                <button onClick={() => { setRevokeTarget(docVerification); setRevokeReason(''); setDocVerification(null); }} className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">Revoke</button>
              )}
              <button onClick={() => setDocVerification(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Reject modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            <div className="border-b px-5 py-4">
              <h3 className="text-lg font-semibold text-slate-900">Reject Verification</h3>
              <p className="text-sm text-slate-500">Provide a reason for rejecting {formatSellerName(rejectTarget.user as any)}&apos;s verification.</p>
            </div>
            <div className="px-5 py-4">
              <label className="block text-sm font-medium text-slate-700 mb-1">Reason</label>
              <textarea value={rejectReason} onChange={e=>setRejectReason(e.target.value)} rows={4} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Explain why this verification was rejected..." />
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <button onClick={() => { setRejectTarget(null); setRejectReason(''); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50">Cancel</button>
              <button disabled={actionLoading===rejectTarget.id} onClick={rejectVerification} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{actionLoading===rejectTarget.id ? 'Rejecting...' : 'Reject Verification'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke verification modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            <div className="border-b px-5 py-4">
              <h3 className="text-lg font-semibold text-slate-900">Revoke Verification</h3>
              <p className="text-sm text-slate-500">This will remove the approved verification status for {formatSellerName(revokeTarget.user as any)}.</p>
            </div>
            <div className="px-5 py-4">
              <label className="block text-sm font-medium text-slate-700 mb-1">Reason (optional but recommended)</label>
              <textarea value={revokeReason} onChange={e=>setRevokeReason(e.target.value)} rows={4} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Reason for revocation..." />
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <button onClick={() => { setRevokeTarget(null); setRevokeReason(''); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50">Cancel</button>
              <button disabled={actionLoading===revokeTarget.id} onClick={revokeVerification} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{actionLoading===revokeTarget.id ? 'Revoking...' : 'Revoke Verification'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Top seller details modal */}
      {selectedTs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Top Seller Performance</h3>
                <p className="text-sm text-slate-500">{selectedTs.name} · {selectedTs.email}</p>
              </div>
              <button onClick={() => { setSelectedTs(null); setTsHistory([]); }} className="rounded-lg p-2 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-5 px-5 py-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard label="Avg Rating" value={(selectedTs.metrics?.metrics?.average_rating ?? 0).toFixed(2)} />
                <StatCard label="Reviews" value={selectedTs.metrics?.metrics?.reviews_count ?? 0} />
                <StatCard label="Active Ads" value={selectedTs.metrics?.metrics?.active_ads_count ?? 0} />
                <StatCard label="Total Ads" value={selectedTs.metrics?.metrics?.total_ads_count ?? 0} />
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-slate-900">Eligibility</h4>
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${selectedTs.metrics?.eligible ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{selectedTs.metrics?.eligible ? 'Eligible' : 'Not eligible'}</span>
                </div>
                <div className="mt-3 grid gap-2 text-sm md:grid-cols-2">
                  {Object.entries(selectedTs.metrics?.meets || {}).map(([k,v]) => (
                    <div key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span className="text-slate-700 capitalize">{k.replaceAll('_',' ')}</span>
                      <span className={`font-semibold ${v ? 'text-emerald-700' : 'text-red-600'}`}>{v ? 'Pass' : 'Fail'}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 text-xs text-slate-500 space-y-1">
                  <p>Thresholds: min reviews {selectedTs.metrics?.thresholds?.min_reviews}, min rating {selectedTs.metrics?.thresholds?.min_average_rating}, min active ads {selectedTs.metrics?.thresholds?.min_active_ads}.</p>
                  <p>Unavailable metrics (not fabricated): response rate, completed transactions.</p>
                  <p>Account status: {selectedTs.metrics?.metrics?.account_status || 'unknown'} {selectedTs.metrics?.metrics?.is_suspended ? '(suspended)' : ''}</p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-slate-900">Badge History</h4>
                  <button onClick={() => loadHistory(selectedTs.id)} className="text-sm text-primary-700 hover:underline">Refresh</button>
                </div>
                {historyLoading ? (
                  <div className="mt-3 space-y-2">{Array.from({length:3}).map((_,i)=><div key={i} className="h-10 animate-pulse rounded bg-slate-100" />)}</div>
                ) : tsHistory.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">No badge history yet.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {tsHistory.map(h => (
                      <div key={h.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 capitalize">{h.action.replaceAll('_',' ')}</span>
                          <span className="text-xs text-slate-500">{new Date(h.created_at).toLocaleString()}</span>
                        </div>
                        <p className="text-slate-600 mt-1">By: {h.admin?.name || h.admin?.email || 'System/Admin'}{h.reason ? ` · Reason: ${h.reason}` : ''}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <button onClick={() => evaluateTopSeller(selectedTs)} className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100">Evaluate Eligibility</button>
              {!selectedTs.is_top_seller && <button disabled={!selectedTs.metrics?.eligible} onClick={() => grantTopSeller(selectedTs)} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50">Grant Top Seller</button>}
              {selectedTs.is_top_seller && <button onClick={() => { setTsRevokeTarget(selectedTs); setTsRevokeReason(''); }} className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">Revoke Badge</button>}
              <button onClick={() => { setSelectedTs(null); setTsHistory([]); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Top seller revoke modal */}
      {tsRevokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            <div className="border-b px-5 py-4">
              <h3 className="text-lg font-semibold text-slate-900">Revoke Top Seller Badge</h3>
              <p className="text-sm text-slate-500">Revoking will remove the Top Seller badge from {tsRevokeTarget.name}.</p>
            </div>
            <div className="px-5 py-4">
              <label className="block text-sm font-medium text-slate-700 mb-1">Reason (required)</label>
              <textarea value={tsRevokeReason} onChange={e=>setTsRevokeReason(e.target.value)} rows={4} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Explain why the badge is being revoked..." />
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <button onClick={() => { setTsRevokeTarget(null); setTsRevokeReason(''); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50">Cancel</button>
              <button disabled={tsActionId===tsRevokeTarget.id} onClick={revokeTopSeller} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{tsActionId===tsRevokeTarget.id ? 'Revoking...' : 'Revoke Badge'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
