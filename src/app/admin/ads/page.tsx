'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Ban,
  CheckCircle2,
  Eye,
  Filter,
  ImageOff,
  Loader2,
  Megaphone,
  PauseCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  ShieldX,
  X,
  XCircle,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { getAdCardImage, getAdImageUrl } from '@/lib/utils';
import { SafeImage } from '@/components/ui/SafeImage';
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

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'pending', label: 'Pending' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'removed', label: 'Removed' },
  { key: 'sold', label: 'Sold' },
  { key: 'inactive', label: 'Inactive' },
];

const VALID_STATUSES = new Set(STATUS_TABS.map((t) => t.key));

const DATE_RANGES = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

function getDateParams(range: string) {
  const formatYmd = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const now = new Date();
  if (range === 'today') return { date_from: formatYmd(now), date_to: formatYmd(now) };
  if (range === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { date_from: formatYmd(start), date_to: formatYmd(now) };
  }
  if (range === '30d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    return { date_from: formatYmd(start), date_to: formatYmd(now) };
  }
  return {};
}

interface CategoryOption {
  id: number;
  name: string;
  parent_id?: number | null;
}

interface AdRecord {
  id: number;
  title: string;
  description?: string;
  price?: string | number;
  currency?: string;
  status?: string;
  rejection_reason?: string | null;
  state?: string;
  lga?: string;
  views?: number;
  created_at?: string;
  updated_at?: string;
  expires_at?: string | null;
  is_featured?: boolean;
  is_verified?: boolean;
  verification_status?: string;
  processing_status?: string;
  edited_by_admin?: boolean;
  category_id?: number | null;
  attributes?: Record<string, any> | null;
  category?: { id?: number; name?: string } | null;
  subcategory?: { id?: number; name?: string } | null;
  location?: { id?: number; name?: string } | null;
  user?: { id?: number; name?: string; email?: string; phone?: string } | null;
  images?: any[];
  image_url?: string;
  [key: string]: any;
}

function AdsPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-44 animate-pulse rounded bg-slate-200" />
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

function AdThumb({ ad, size = 'md' }: { ad: AdRecord; size?: 'sm' | 'md' | 'lg' }) {
  const url = getAdCardImage(ad)?.url || '';
  const hasImage = Boolean(url);
  const dims = size === 'sm' ? 'h-10 w-10' : size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  const px = size === 'sm' ? 40 : size === 'lg' ? 64 : 48;
  return (
    <span className={`${dims} flex flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400`}>
      {hasImage && url ? (
        <SafeImage src={url} alt={ad.title || 'Ad image'} containerClassName="h-full w-full" className="h-full w-full object-cover" width={px} height={px} loading="lazy" />
      ) : (
        <ImageOff className="h-4 w-4" />
      )}
    </span>
  );
}

function AdvertisementsContent() {
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();

  const initialStatusParam = searchParams.get('status') || 'all';
  const initialStatus = VALID_STATUSES.has(initialStatusParam) ? initialStatusParam : 'all';
  const initialSearch = searchParams.get('search') || '';
  const initialCategory = searchParams.get('category_id') || '';
  const initialDate = searchParams.get('date') || 'all';
  const initialUserId = searchParams.get('user_id') || '';
  const initialSeller = searchParams.get('seller') || '';

  const [status, setStatus] = useState(initialStatus);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [categoryId, setCategoryId] = useState(initialCategory);
  const [dateRange, setDateRange] = useState(initialDate);
  const [userId, setUserId] = useState(initialUserId);
  const [sellerName, setSellerName] = useState(initialSeller);
  const [page, setPage] = useState(1);

  const [ads, setAds] = useState<AdRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // Detail modal
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState(0);

  // Edit modal
  const [editTarget, setEditTarget] = useState<AdRecord | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    price: '',
    category_id: '',
    state: '',
    lga: '',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<AdRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // Delete / deactivate confirmation
  const [confirmState, setConfirmState] = useState<{
    type: 'delete' | 'deactivate';
    ad: AdRecord;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<AdRecord | null>(null);
  const [removePrimary, setRemovePrimary] = useState('');
  const [removeSecondary, setRemoveSecondary] = useState('');
  const [removeExplanation, setRemoveExplanation] = useState('');
  const [removeStep, setRemoveStep] = useState<'form' | 'confirm'>('form');
  const [removing, setRemoving] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const requestIdRef = useRef(0);
  const detailRequestRef = useRef(0);

  // Debounce search box
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // React to navigation/searchParams changes (global search, links with ?view= etc.)
  useEffect(() => {
    const params = new URLSearchParams(searchParamsString);
    const nextStatus = params.get('status') || 'all';
    setStatus(VALID_STATUSES.has(nextStatus) ? nextStatus : 'all');
    const nextSearch = params.get('search') || '';
    setSearchInput(nextSearch);
    setSearch(nextSearch);
    setCategoryId(params.get('category_id') || '');
    setDateRange(params.get('date') || 'all');
    setUserId(params.get('user_id') || '');
    setSellerName(params.get('seller') || '');
    setPage(1);
    const viewId = params.get('view');
    if (viewId && Number.isFinite(Number(viewId))) {
      openDetails(Number(viewId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParamsString]);

  const loadAds = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, any> = { page, per_page: 20 };
      if (status !== 'all') params.status = status;
      if (search) params.search = search;
      if (categoryId) params.category_id = categoryId;
      if (userId) params.user_id = userId;
      Object.assign(params, getDateParams(dateRange));

      const res = await adminApi.getAds(params);
      const payload = assertOk(res);
      if (requestId !== requestIdRef.current) return;
      setAds(Array.isArray(payload?.data) ? payload.data : []);
      setMeta(payload?.meta || null);
      if (payload?.status_counts) setCounts(payload.status_counts);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(getErrorMessage(err, 'Unable to load advertisements.'));
      setAds([]);
      setMeta(null);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [page, status, search, categoryId, userId, dateRange]);

  useEffect(() => {
    loadAds();
  }, [loadAds]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await adminApi.getCategories();
        const payload = assertOk(res);
        const all: CategoryOption[] = Array.isArray(payload?.all)
          ? payload.all
          : Array.isArray(payload)
          ? payload
          : [];
        if (!cancelled) {
          setCategories(all.map((c) => ({ id: Number(c.id), name: c.name, parent_id: c.parent_id })));
        }
      } catch {
        // category filter is optional; silently ignore failures here
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const categoryOptions = useMemo(() => {
    const byId = new Map<number, CategoryOption>();
    categories.forEach((c) => byId.set(c.id, c));
    const withLabel = categories.map((c) => {
      const parent = c.parent_id ? byId.get(Number(c.parent_id)) : null;
      const grandParent = parent?.parent_id ? byId.get(Number(parent.parent_id)) : null;
      const prefix = grandParent ? `${grandParent.name} / ${parent?.name} / ` : parent ? `${parent.name} / ` : '';
      return { id: c.id, label: `${prefix}${c.name}` };
    });
    return withLabel.sort((a, b) => a.label.localeCompare(b.label));
  }, [categories]);

  const openDetails = useCallback(async (id: number) => {
    const requestId = ++detailRequestRef.current;
    setDetailId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    setActiveImage(0);
    try {
      const res = await adminApi.getAd(id);
      const ad = assertOk(res);
      if (requestId !== detailRequestRef.current) return;
      setDetail(ad);
    } catch (err) {
      if (requestId !== detailRequestRef.current) return;
      setDetailError(getErrorMessage(err, 'Unable to load this advertisement.'));
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }, []);

  const closeDetails = () => {
    detailRequestRef.current++;
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
  };

  const refreshAfterAction = async (updatedId?: number) => {
    await loadAds();
    if (detailId && (!updatedId || detailId === updatedId)) {
      // if the ad was deleted, close the modal; otherwise refresh detail
      if (updatedId) {
        const exists = ads.some((a) => a.id === detailId);
        if (exists) openDetails(detailId);
      }
    }
  };

  const handleApprove = async (ad: AdRecord) => {
    setActionLoading(ad.id);
    try {
      assertOk(await adminApi.approveAd(ad.id));
      toast.success('Advertisement approved');
      await loadAds();
      if (detailId === ad.id) openDetails(ad.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to approve advertisement'));
    } finally {
      setActionLoading(null);
    }
  };

  const openReject = (ad: AdRecord) => {
    setRejectReason(ad.rejection_reason || 'Your ad does not meet our listing guidelines.');
    setRejectTarget(ad);
  };

  const REMOVAL_REASONS = [
    { key: 'misleading_false', label: 'Misleading or False Advertisement', description: 'The advertisement contains inaccurate, deceptive or misleading information.' },
    { key: 'community_guidelines', label: 'Violation of Community Guidelines', description: 'The advertisement violates iList community standards or posting policies.' },
    { key: 'suspected_fraud', label: 'Suspected Fraudulent Activity', description: 'The advertisement contains suspicious information or activity that may indicate potential fraud.' },
    { key: 'prohibited_item', label: 'Prohibited or Restricted Item', description: 'The advertisement promotes goods or services prohibited under iList policies.' },
    { key: 'duplicate', label: 'Duplicate Advertisement', description: 'The same or substantially similar advertisement has been posted multiple times.' },
    { key: 'inappropriate_content', label: 'Inappropriate Content', description: 'The advertisement contains offensive, abusive or inappropriate content.' },
    { key: 'incorrect_category', label: 'Incorrect Category', description: 'The advertisement has been posted under an unrelated or incorrect category.' },
    { key: 'misleading_images', label: 'Misleading Images or Description', description: "The advertisement's images or description do not accurately represent the advertised item or service." },
    { key: 'invalid_contact', label: 'Invalid Contact Information', description: 'The advertisement contains incorrect, misleading or unverifiable contact information.' },
    { key: 'other_policy_violation', label: 'Other Policy Violation', description: 'The advertisement violates another applicable iList policy.' },
  ];

  const openRemove = (ad: AdRecord) => {
    setRemoveTarget(ad);
    setRemovePrimary('');
    setRemoveSecondary('');
    setRemoveExplanation('');
    setRemoveStep('form');
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    if (!removePrimary) { toast.error('Select a primary removal reason.'); return; }
    setRemoving(true);
    try {
      assertOk(await adminApi.removeAd(removeTarget.id, {
        primary_reason: removePrimary,
        secondary_reason: removeSecondary || null,
        explanation: removeExplanation.trim() || null,
      }));
      toast.success('Advertisement removed. The seller has been notified.');
      const id = removeTarget.id;
      setRemoveTarget(null);
      setRemoveStep('form');
      await loadAds();
      if (detailId === id) openDetails(id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to remove advertisement'));
    } finally {
      setRemoving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    setRejecting(true);
    try {
      assertOk(await adminApi.rejectAd(rejectTarget.id, rejectReason.trim() || 'Rejected by admin'));
      toast.success('Advertisement rejected');
      const id = rejectTarget.id;
      setRejectTarget(null);
      await loadAds();
      if (detailId === id) openDetails(id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to reject advertisement'));
    } finally {
      setRejecting(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    const { type, ad } = confirmState;
    setConfirmLoading(true);
    try {
      if (type === 'delete') {
        assertOk(await adminApi.deleteAd(ad.id));
        toast.success('Advertisement deleted');
        if (detailId === ad.id) closeDetails();
      } else {
        assertOk(await adminApi.deactivateAd(ad.id));
        toast.success('Advertisement deactivated');
      }
      setConfirmState(null);
      await loadAds();
      if (type === 'deactivate' && detailId === ad.id) openDetails(ad.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed. Please try again.'));
    } finally {
      setConfirmLoading(false);
    }
  };

  const openEdit = (ad: AdRecord) => {
    setEditTarget(ad);
    setEditErrors({});
    setEditForm({
      title: ad.title || '',
      description: ad.description || '',
      price: ad.price !== undefined && ad.price !== null ? String(ad.price) : '',
      category_id: ad.category_id ? String(ad.category_id) : ad.category?.id ? String(ad.category.id) : '',
      state: ad.state || '',
      lga: ad.lga || '',
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const errors: Record<string, string> = {};
    if (!editForm.title.trim()) errors.title = 'Title is required';
    if (editForm.price === '' || Number.isNaN(Number(editForm.price)) || Number(editForm.price) < 0) {
      errors.price = 'Enter a valid price';
    }
    setEditErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setEditSaving(true);
    try {
      const payload: Record<string, any> = {
        title: editForm.title.trim(),
        description: editForm.description,
        price: Number(editForm.price),
        state: editForm.state.trim(),
        lga: editForm.lga.trim(),
      };
      if (editForm.category_id) payload.category_id = Number(editForm.category_id);
      assertOk(await adminApi.updateAd(editTarget.id, payload));
      toast.success('Advertisement updated');
      const id = editTarget.id;
      setEditTarget(null);
      await loadAds();
      if (detailId === id) openDetails(id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update advertisement'));
    } finally {
      setEditSaving(false);
    }
  };

  const clearFilters = () => {
    setStatus('all');
    setSearchInput('');
    setSearch('');
    setCategoryId('');
    setDateRange('all');
    setUserId('');
    setSellerName('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    status !== 'all' || search || categoryId || dateRange !== 'all' || userId
  );

  const buildActions = (ad: AdRecord): RowAction[] => {
    const isActive = ad.status === 'active';
    return [
      { label: 'View details', icon: Eye, onClick: () => openDetails(ad.id) },
      {
        label: 'Approve',
        icon: CheckCircle2,
        tone: 'success',
        hidden: isActive,
        disabled: actionLoading === ad.id,
        onClick: () => handleApprove(ad),
      },
      {
        label: 'Reject',
        icon: XCircle,
        tone: 'warning',
        hidden: ad.status === 'rejected' || ad.status === 'sold',
        disabled: actionLoading === ad.id,
        onClick: () => openReject(ad),
      },
      { label: 'Edit', icon: Pencil, onClick: () => openEdit(ad) },
      {
        label: 'Deactivate',
        icon: PauseCircle,
        tone: 'warning',
        hidden: !isActive,
        disabled: actionLoading === ad.id,
        onClick: () => setConfirmState({ type: 'deactivate', ad }),
      },
      {
        label: 'Suspend',
        icon: Ban,
        tone: 'danger',
        hidden: ad.status === 'suspended' || ad.status === 'removed',
        disabled: actionLoading === ad.id,
        onClick: async () => {
          const reason = window.prompt('Suspension reason (shown to seller):', 'Policy violation');
          if (reason === null) return;
          const trimmed = reason.trim();
          if (!trimmed) { toast.error('Suspension reason is required.'); return; }
          setActionLoading(ad.id);
          try {
            assertOk(await adminApi.suspendAd(ad.id, trimmed));
            toast.success('Advertisement suspended');
            await refreshAfterAction(ad.id);
          } catch (err) {
            toast.error(getErrorMessage(err, 'Could not suspend ad'));
          } finally {
            setActionLoading(null);
          }
        },
      },
      {
        label: 'Reactivate',
        icon: CheckCircle2,
        tone: 'default',
        hidden: ad.status !== 'suspended',
        disabled: actionLoading === ad.id,
        onClick: async () => {
          if (!window.confirm(`Reactivate "${ad.title}"? This removes the admin suspension and restores the ad only when eligible.`)) return;
          setActionLoading(ad.id);
          try {
            const res = await adminApi.activateAd(ad.id);
            assertOk(res);
            toast.success((res as any)?.data?.message || 'Advertisement reactivated');
            await refreshAfterAction(ad.id);
          } catch (err) {
            toast.error(getErrorMessage(err, 'Could not reactivate ad'));
          } finally {
            setActionLoading(null);
          }
        },
      },
      {
        label: 'Remove',
        icon: ShieldX,
        tone: 'danger',
        hidden: ad.status === 'removed',
        disabled: actionLoading === ad.id,
        onClick: () => openRemove(ad),
      },
      {
        label: 'Delete',
        icon: Trash2,
        tone: 'danger',
        disabled: actionLoading === ad.id,
        onClick: () => setConfirmState({ type: 'delete', ad }),
      },
    ];
  };

  const detailImages: string[] = useMemo(() => {
    if (!detail) return [];
    const raw = Array.isArray(detail.images) ? detail.images : [];
    const urls = raw.map((img) => getAdImageUrl(img)).filter(Boolean);
    if (urls.length === 0 && detail.image_url) urls.push(getAdImageUrl(detail.image_url));
    return Array.from(new Set(urls));
  }, [detail]);

  const detailAttributes = useMemo(() => {
    if (!detail?.attributes) return [] as [string, string][];
    const attrs = detail.attributes;
    if (Array.isArray(attrs) || typeof attrs !== 'object') return [];
    return Object.entries(attrs)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => [
        k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v),
      ] as [string, string]);
  }, [detail]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Advertisements"
        description="Review, moderate and manage every listing on iList."
        actions={
          <>
            <Link
              href="/admin/ads-moderation"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <ShieldCheck className="h-4 w-4 text-slate-400" />
              Moderation Queue
            </Link>
            <Link
              href="/admin/ads/approval"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <Settings2 className="h-4 w-4 text-slate-400" />
              Approval Settings
            </Link>
          </>
        }
      />

      {/* Status tabs */}
      <div className="overflow-x-auto">
        <div className="inline-flex min-w-max gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="tablist" aria-label="Filter advertisements by status">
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
                  active ? 'bg-primary-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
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

      {/* Filters + table card */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title or seller..."
              aria-label="Search advertisements by title or seller"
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

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 md:inline-flex">
              <Filter className="h-3.5 w-3.5" />
              Filters
            </span>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className={`${selectClass} w-full min-w-[150px] sm:w-auto`}
            >
              <option value="">All categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
            <select
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by date"
              className={`${selectClass} w-full min-w-[130px] sm:w-auto`}
            >
              {DATE_RANGES.map((range) => (
                <option key={range.value} value={range.value}>
                  {range.label}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {userId && (
          <div className="flex items-center gap-2 border-b border-slate-100 bg-primary-50/50 px-4 py-2.5 text-sm text-primary-800">
            <span>
              Showing advertisements by{' '}
              <span className="font-semibold">{sellerName || `user #${userId}`}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setUserId('');
                setSellerName('');
                setPage(1);
              }}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary-700 hover:bg-primary-100"
            >
              Clear <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : error ? (
          <div className="p-4">
            <ErrorState message={error} onRetry={loadAds} />
          </div>
        ) : ads.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title="No advertisements found"
            description={
              hasActiveFilters
                ? 'Try adjusting your search or filters to see more results.'
                : 'No listings have been posted yet.'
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
              <table className="w-full min-w-[900px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3.5 sm:px-5">Advertisement</th>
                    <th className="px-3 py-3.5">Category</th>
                    <th className="px-3 py-3.5">Price</th>
                    <th className="px-3 py-3.5">Seller</th>
                    <th className="px-3 py-3.5">Date</th>
                    <th className="px-3 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right sm:px-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ads.map((ad) => (
                    <tr key={ad.id} className="text-sm transition hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 sm:px-5">
                        <div className="flex items-center gap-3">
                          <AdThumb ad={ad} />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openDetails(ad.id)}
                              className="block max-w-[240px] truncate text-left font-medium text-slate-900 hover:text-primary-700"
                              title={ad.title}
                            >
                              {ad.title}
                            </button>
                            <p className="mt-0.5 text-xs text-slate-400">#{ad.id}</p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[150px] truncate px-3 py-3.5 text-slate-600" title={ad.category?.name || ''}>
                        {ad.category?.name || 'â€”'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 font-medium text-slate-700">
                        {formatMoney(ad.price, ad.currency)}
                      </td>
                      <td className="max-w-[160px] px-3 py-3.5">
                        <p className="truncate text-slate-700" title={ad.user?.name || ''}>
                          {ad.user?.name || 'Unknown'}
                        </p>
                        {ad.user?.email && (
                          <p className="truncate text-xs text-slate-400" title={ad.user.email}>
                            {ad.user.email}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-slate-500">{formatDate(ad.created_at)}</td>
                      <td className="px-3 py-3.5">
                        <StatusBadge status={ad.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right sm:px-5">
                        <RowActions actions={buildActions(ad)} ariaLabel={`Actions for ${ad.title}`} triggerLabel="Action" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} disabled={loading} />
          </>
        )}
      </div>

      {/* Ad detail modal */}
      <Modal
        open={detailId !== null}
        onClose={closeDetails}
        title={detail?.title || 'Advertisement details'}
        subtitle={detail ? `Advertisement #${detail.id}` : detailId ? `Advertisement #${detailId}` : undefined}
        maxWidth="max-w-4xl"
        footer={
          detail ? (
            <div className="flex w-full flex-wrap items-center gap-2">
              {detail.status !== 'active' && (
                <button
                  type="button"
                  disabled={actionLoading === detail.id}
                  onClick={() => handleApprove(detail)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
                >
                  {actionLoading === detail.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Approve
                </button>
              )}
              {detail.status !== 'rejected' && detail.status !== 'sold' && (
                <button
                  type="button"
                  onClick={() => openReject(detail)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
                >
                  <XCircle className="h-4 w-4" />
                  Reject
                </button>
              )}
              <button
                type="button"
                onClick={() => openEdit(detail)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" />
                Edit
              </button>
              {detail.status === 'active' && (
                <button
                  type="button"
                  onClick={() => setConfirmState({ type: 'deactivate', ad: detail })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50"
                >
                  <PauseCircle className="h-4 w-4" />
                  Deactivate
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmState({ type: 'delete', ad: detail })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
              <button
                type="button"
                onClick={closeDetails}
                className="ml-auto inline-flex items-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        {detailLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm">Loading advertisement details...</p>
          </div>
        ) : detailError ? (
          <ErrorState message={detailError} onRetry={() => detailId && openDetails(detailId)} />
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {detailImages.length > 0 ? (
                    <SafeImage
                      src={detailImages[Math.min(activeImage, detailImages.length - 1)]}
                      alt={detail.title || 'Ad image'}
                      containerClassName="h-full w-full"
                      className="h-full w-full object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <span className="flex flex-col items-center gap-2 text-slate-400">
                      <ImageOff className="h-8 w-8" />
                      <span className="text-xs">No images uploaded</span>
                    </span>
                  )}
                </div>
                {detailImages.length > 1 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {detailImages.map((url, index) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setActiveImage(index)}
                        className={`h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg border-2 ${
                          index === activeImage ? 'border-primary-500' : 'border-transparent'
                        }`}
                      >
                        <SafeImage src={url} alt="" containerClassName="h-full w-full" className="h-full w-full object-cover" width={56} height={56} loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={detail.status} />
                    {detail.is_featured && (
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20">
                        Featured
                      </span>
                    )}
                    {detail.is_verified && (
                      <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">
                        Verified
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-lg font-semibold text-slate-900">{detail.title}</h3>
                  <p className="mt-1 text-xl font-bold text-primary-700">
                    {formatMoney(detail.price, detail.currency)}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-slate-50 p-4 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Category</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{detail.category?.name || 'â€”'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Subcategory</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{detail.subcategory?.name || 'â€”'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Location</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {[detail.lga, detail.state].filter(Boolean).join(', ') || detail.location?.name || 'â€”'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Views</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{detail.views ?? 0}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Posted</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{formatDateTime(detail.created_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Expires</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{formatDateTime(detail.expires_at)}</dd>
                  </div>
                </dl>

                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Seller</p>
                  <p className="font-medium text-slate-900">{detail.user?.name || 'Unknown seller'}</p>
                  {detail.user?.email && <p className="mt-0.5 text-slate-500">{detail.user.email}</p>}
                  {detail.user?.phone && <p className="mt-0.5 text-slate-500">{detail.user.phone}</p>}
                  {detail.user?.id && (
                    <Link
                      href={`/admin/users?view=${detail.user.id}`}
                      className="mt-2 inline-flex text-xs font-medium text-primary-600 hover:text-primary-700"
                    >
                      View seller profile â†’
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {detail.status === 'rejected' && detail.rejection_reason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                <p className="font-semibold">Rejection reason</p>
                <p className="mt-1">{detail.rejection_reason}</p>
              </div>
            )}

            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-900">Description</h4>
              <p className="whitespace-pre-wrap rounded-xl border border-slate-200 p-4 text-sm leading-relaxed text-slate-700">
                {detail.description || 'No description provided.'}
              </p>
            </div>

            {detailAttributes.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-900">Attributes</h4>
                <dl className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2">
                  {detailAttributes.map(([key, value]) => (
                    <div key={key} className="flex justify-between gap-3 border-b border-slate-100 pb-2 last:border-b-0 sm:border-b-0 sm:pb-0">
                      <dt className="text-slate-500">{key}</dt>
                      <dd className="text-right font-medium text-slate-800">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {(detail.verification_status || detail.processing_status) && (
              <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                {detail.verification_status && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">
                    Verification: <span className="font-medium text-slate-700">{detail.verification_status}</span>
                  </span>
                )}
                {detail.processing_status && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">
                    Processing: <span className="font-medium text-slate-700">{detail.processing_status}</span>
                  </span>
                )}
                {detail.edited_by_admin && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">
                    Edited by admin
                  </span>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Edit modal */}
      <Modal
        open={!!editTarget}
        onClose={() => {
          if (!editSaving) setEditTarget(null);
        }}
        title="Edit advertisement"
        subtitle={editTarget ? `Advertisement #${editTarget.id}` : undefined}
        maxWidth="max-w-xl"
        footer={
          <>
            <button
              type="button"
              disabled={editSaving}
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-edit-ad-form"
              disabled={editSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {editSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save changes
            </button>
          </>
        }
      >
        <form id="admin-edit-ad-form" onSubmit={handleEditSubmit} className="space-y-4" noValidate>
          <div>
            <FieldLabel htmlFor="edit-ad-title">Title</FieldLabel>
            <input
              id="edit-ad-title"
              type="text"
              value={editForm.title}
              onChange={(e) => setEditForm((prev) => ({ ...prev, title: e.target.value }))}
              className={inputClass}
              maxLength={255}
            />
            {editErrors.title && <p className="mt-1 text-xs text-rose-600">{editErrors.title}</p>}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="edit-ad-price">Price</FieldLabel>
              <input
                id="edit-ad-price"
                type="number"
                min="0"
                step="0.01"
                value={editForm.price}
                onChange={(e) => setEditForm((prev) => ({ ...prev, price: e.target.value }))}
                className={inputClass}
              />
              {editErrors.price && <p className="mt-1 text-xs text-rose-600">{editErrors.price}</p>}
            </div>
            <div>
              <FieldLabel htmlFor="edit-ad-category">Category</FieldLabel>
              <select
                id="edit-ad-category"
                value={editForm.category_id}
                onChange={(e) => setEditForm((prev) => ({ ...prev, category_id: e.target.value }))}
                className={selectClass}
              >
                <option value="">Select category</option>
                {categoryOptions.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="edit-ad-state">State</FieldLabel>
              <input
                id="edit-ad-state"
                type="text"
                value={editForm.state}
                onChange={(e) => setEditForm((prev) => ({ ...prev, state: e.target.value }))}
                className={inputClass}
                maxLength={100}
              />
            </div>
            <div>
              <FieldLabel htmlFor="edit-ad-lga">LGA / City</FieldLabel>
              <input
                id="edit-ad-lga"
                type="text"
                value={editForm.lga}
                onChange={(e) => setEditForm((prev) => ({ ...prev, lga: e.target.value }))}
                className={inputClass}
                maxLength={100}
              />
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="edit-ad-description">Description</FieldLabel>
            <textarea
              id="edit-ad-description"
              rows={6}
              value={editForm.description}
              onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))}
              className={inputClass}
            />
          </div>
        </form>
      </Modal>

      {/* Reject dialog */}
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
          <label htmlFor="ads-reject-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
            Reason for rejection
          </label>
          <textarea
            id="ads-reject-reason"
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            className={inputClass}
            placeholder="Explain why this advertisement is being rejected"
          />
        </div>
      </ConfirmDialog>

      {/* Delete / deactivate confirmation */}
      <Modal
        open={!!removeTarget}
        title="Remove Advertisement"
        subtitle="Select a reason for removing this advertisement. The seller will be notified of this decision."
        onClose={() => {
          if (!removing) { setRemoveTarget(null); setRemoveStep('form'); }
        }}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={removing}
              onClick={() => { if (!removing) { if (removeStep === 'confirm') { setRemoveStep('form'); } else { setRemoveTarget(null); setRemoveStep('form'); } } }}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {removeStep === 'confirm' ? 'Back' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={removing || (removeStep === 'form' && !removePrimary)}
              onClick={() => {
                if (removeStep === 'form') {
                  if (!removePrimary) { toast.error('Select a primary removal reason.'); return; }
                  setRemoveStep('confirm');
                  return;
                }
                void handleRemove();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {removing ? 'Removing...' : (removeStep === 'form' ? 'Continue' : 'Confirm Removal')}
            </button>
          </div>
        }
      >
        {removeStep === 'form' ? (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Primary removal reason <span className="text-red-500">*</span></p>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {REMOVAL_REASONS.map((r) => (
                  <label key={r.key} className={`flex cursor-pointer gap-3 rounded-xl border px-3 py-2.5 text-sm ${removePrimary === r.key ? 'border-red-300 bg-red-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <input type="radio" name="removePrimary" className="mt-1" checked={removePrimary === r.key} onChange={() => setRemovePrimary(r.key)} />
                    <span>
                      <span className="block font-medium text-slate-800">{r.label}</span>
                      <span className="block text-xs text-slate-500">{r.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Secondary reason (optional)</label>
              <select value={removeSecondary} onChange={(e) => setRemoveSecondary(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-red-400">
                <option value="">None</option>
                {REMOVAL_REASONS.filter((r) => r.key !== removePrimary).map((r) => (
                  <option key={r.key} value={r.key}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Additional explanation (optional)</label>
              <textarea
                value={removeExplanation}
                onChange={(e) => setRemoveExplanation(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="Provide additional information to help the seller understand why this advertisement was removed..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-red-400"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <p><span className="font-medium text-slate-700">Advertisement:</span> <span className="text-slate-900">{removeTarget?.title}</span></p>
            <p><span className="font-medium text-slate-700">Primary reason:</span> <span className="text-slate-900">{REMOVAL_REASONS.find(r=>r.key===removePrimary)?.label || removePrimary}</span></p>
            <p><span className="font-medium text-slate-700">Secondary reason:</span> <span className="text-slate-900">{REMOVAL_REASONS.find(r=>r.key===removeSecondary)?.label || 'None'}</span></p>
            <p><span className="font-medium text-slate-700">Additional explanation:</span> <span className="text-slate-900 whitespace-pre-line">{removeExplanation.trim() || 'None'}</span></p>
            <p className="text-slate-600">The seller will receive an in-app notification and email.</p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.type === 'delete' ? 'Delete advertisement' : 'Deactivate advertisement'}
        description={
          confirmState?.type === 'delete' ? (
            <>
              Permanently delete <span className="font-medium text-slate-800">{confirmState.ad.title}</span>? This
              action cannot be undone and the seller will be notified.
            </>
          ) : (
            <>
              Deactivate <span className="font-medium text-slate-800">{confirmState?.ad.title}</span>? The listing
              will be hidden from the marketplace until it is approved again.
            </>
          )
        }
        confirmLabel={confirmState?.type === 'delete' ? 'Delete Ad' : 'Deactivate'}
        tone={confirmState?.type === 'delete' ? 'danger' : 'warning'}
        loading={confirmLoading}
        onCancel={() => {
          if (!confirmLoading) setConfirmState(null);
        }}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}

export default function AdvertisementsPage() {
  return (
    <Suspense fallback={<AdsPageSkeleton />}>
      <AdvertisementsContent />
    </Suspense>
  );
}

