'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ImageIcon,
  MapPin,
  Eye,
  X,
  RefreshCw,
  Pencil,
  Trash2,
  ExternalLink,
  Search,
  Play,
  PauseCircle,
  Plus,
  CalendarDays,
  CheckCircle2,
  MoreHorizontal,
} from 'lucide-react';
import { adsApi } from '@/lib/api';
import { getAdThumbnailUrl, FALLBACK_IMAGE } from '@/lib/utils';
import { formatSellerName } from '@/lib/name-format';
import toast from 'react-hot-toast';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/store';
import { EmptyState } from '@/components/ui/EmptyState';
import { useCloseAd, useDeleteAd, usePauseAd, useReactivateAd, useRenewAd } from '@/hooks/mutations/useAdMutations';

type StatusFilter = 'all' | 'active' | 'pending' | 'rejected' | 'removed' | 'sold' | 'inactive';

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All Ads' },
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'removed', label: 'Removed' },
  { value: 'sold', label: 'Sold' },
  { value: 'inactive', label: 'Inactive' },
];

const statusConfig: Record<string, { label: string; dot: string; badge: string }> = {
  active: { label: 'Active', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700' },
  pending: { label: 'Pending', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700' },
  paused: { label: 'Paused', dot: 'bg-gray-400', badge: 'bg-gray-100 text-gray-600' },
  expired: { label: 'Expired', dot: 'bg-red-500', badge: 'bg-red-50 text-red-700' },
  sold: { label: 'Sold', dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-700' },
  rejected: { label: 'Rejected', dot: 'bg-red-500', badge: 'bg-red-50 text-red-700' },
  removed: { label: 'Removed by Admin', dot: 'bg-red-600', badge: 'bg-red-50 text-red-800' },
  suspended: { label: 'Suspended by Admin', dot: 'bg-red-500', badge: 'bg-red-50 text-red-700' },
};

function getStatusMeta(status?: string) {
  if (status && statusConfig[status]) return statusConfig[status];
  return {
    label: status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown',
    dot: 'bg-gray-400',
    badge: 'bg-gray-100 text-gray-600',
  };
}

function matchesStatusFilter(ad: any, filter: StatusFilter): boolean {
  const status = ad?.status || '';
  if (filter === 'all') return true;
  if (filter === 'active') return status === 'active';
  if (filter === 'pending') return status === 'pending';
  if (filter === 'rejected') return status === 'rejected';
  if (filter === 'removed') return status === 'removed';
  if (filter === 'sold') return status === 'sold';
  return !['active', 'pending', 'sold', 'rejected', 'removed'].includes(status);
}

const formatPrice = (price: number | string): string => {
  const numPrice = typeof price === 'number' ? price : parseFloat(String(price) || '0');
  return `₦${numPrice.toLocaleString('en-US')}`;
};

const formatDate = (dateString: string): string => {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

function getAdThumbnail(ad: any): string {
  let imageUrl = '';
  if (ad?.image) imageUrl = getAdThumbnailUrl(ad.image);
  if (!imageUrl && Array.isArray(ad?.images) && ad.images.length > 0) {
    const primaryImage = ad.images.find((img: any) => img?.is_primary) || ad.images[0];
    imageUrl = getAdThumbnailUrl(primaryImage);
  }
  if (!imageUrl && ad?.main_image) imageUrl = getAdThumbnailUrl(ad.main_image);
  if (!imageUrl && Array.isArray(ad?.slider_images) && ad.slider_images.length > 0) {
    imageUrl = getAdThumbnailUrl(ad.slider_images[0]);
  }
  return imageUrl || '';
}

function getAdLocation(ad: any): string {
  const state = ad?.state || ad?.location?.name || '';
  const lga = ad?.lga || '';
  return state && lga ? `${state}, ${lga}` : state || lga || 'N/A';
}

function MyAdsListSkeleton() {
  return (
    <div className="divide-y divide-gray-100" aria-label="Loading your ads">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-3 p-3 sm:gap-4 sm:p-4">
          <div className="h-20 w-20 flex-shrink-0 animate-pulse rounded-lg bg-gray-200 sm:h-24 sm:w-24" />
          <div className="flex flex-1 flex-col gap-2">
            <div className="h-4 w-2/3 animate-pulse rounded bg-gray-200" />
            <div className="h-4 w-24 animate-pulse rounded bg-gray-200" />
            <div className="mt-1 h-3 w-1/2 animate-pulse rounded bg-gray-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface ConfirmModalProps {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  confirmClassName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

function ConfirmModal({
  title,
  children,
  confirmLabel,
  busyLabel,
  busy,
  confirmClassName,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mb-6 text-sm text-gray-600">{children}</div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] flex-1 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[44px] flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${confirmClassName}`}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MyAdsPage() {
  const router = useRouter();
  const { user: authUser, hasHydrated } = useAuthStore();
  const currentUserId = authUser?.id;
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [ads, setAds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [deleteModal, setDeleteModal] = useState<{ show: boolean; adId: number | null; adSlug: string | null; adTitle: string | null }>({
    show: false,
    adId: null,
    adSlug: null,
    adTitle: null,
  });
  const [deleting, setDeleting] = useState(false);
  const [closeModal, setCloseModal] = useState<{ show: boolean; adId: number | null; adTitle: string | null }>({
    show: false,
    adId: null,
    adTitle: null,
  });
  const [closing, setClosing] = useState(false);
  const [renewModal, setRenewModal] = useState<{ show: boolean; adId: number | null; adTitle: string | null }>({
    show: false,
    adId: null,
    adTitle: null,
  });
  const [renewing, setRenewing] = useState(false);
  const [pauseModal, setPauseModal] = useState<{ show: boolean; adId: number | null; adTitle: string | null }>({
    show: false,
    adId: null,
    adTitle: null,
  });
  const [pausing, setPausing] = useState(false);
  const [reactivateModal, setReactivateModal] = useState<{ show: boolean; adId: number | null; adTitle: string | null }>({
    show: false,
    adId: null,
    adTitle: null,
  });
  const [reactivating, setReactivating] = useState(false);
  const [isInitialLoad, setIsInitialLoad] = useState(true);

  const closeAdMutation = useCloseAd();
  const deleteAdMutation = useDeleteAd();
  const pauseAdMutation = usePauseAd();
  const reactivateAdMutation = useReactivateAd();
  const renewAdMutation = useRenewAd();

  const fetchAds = useCallback(async () => {
    if (!hasHydrated || currentUserId === undefined) return;
    try {
      setLoading(true);
      const collected: any[] = [];
      let page = 1;
      let lastPage = 1;

      do {
        const res = await adsApi.getMyAds({ page, limit: 50 });
        const payload = res.data as any;
        const pageAds = payload?.data ?? [];
        collected.push(...pageAds);
        lastPage = payload?.meta?.last_page ?? 1;
        page += 1;
      } while (page <= lastPage && page <= 20);

      setAds(collected);
    } catch (error) {
      console.error('Failed to fetch ads:', error);
      setAds([]);
    } finally {
      setLoading(false);
      setIsInitialLoad(false);
    }
  }, [currentUserId, hasHydrated]);

  useEffect(() => {
    fetchAds();
  }, [fetchAds]);

  const countFor = useCallback(
    (filter: StatusFilter) => ads.filter((ad) => matchesStatusFilter(ad, filter)).length,
    [ads]
  );

  const query = searchQuery.trim().toLowerCase();
  const filteredAds = ads.filter((ad) => {
    if (!matchesStatusFilter(ad, statusFilter)) return false;
    if (!query) return true;
    const title = (ad.title || '').toLowerCase();
    const location = getAdLocation(ad).toLowerCase();
    return title.includes(query) || location.includes(query);
  });

  const handleDeleteClick = (adId: number, adSlug: string, adTitle: string) => {
    setDeleteModal({ show: true, adId, adSlug, adTitle });
  };

  const confirmDelete = async () => {
    if (!deleteModal.adId || !deleteModal.adSlug) return;
    setDeleting(true);
    const { adId, adSlug } = deleteModal;
    setDeleteModal({ show: false, adId: null, adSlug: null, adTitle: null });
    deleteAdMutation.mutate(
      { slug: adSlug, id: adId },
      {
        onSettled: () => {
          setDeleting(false);
          fetchAds();
        },
      }
    );
  };

  const handleCloseClick = (adId: number, adTitle: string) => {
    setCloseModal({ show: true, adId, adTitle });
  };

  const confirmClose = async () => {
    if (!closeModal.adId) return;
    setClosing(true);
    const adId = closeModal.adId;
    setCloseModal({ show: false, adId: null, adTitle: null });
    closeAdMutation.mutate(adId, {
      onSettled: () => {
        setClosing(false);
        fetchAds();
      },
    });
  };

  const handlePauseClick = (adId: number, adTitle: string) => {
    setPauseModal({ show: true, adId, adTitle });
  };

  const confirmPause = async () => {
    if (!pauseModal.adId) return;
    setPausing(true);
    const adId = pauseModal.adId;
    setPauseModal({ show: false, adId: null, adTitle: null });
    pauseAdMutation.mutate(adId, {
      onSettled: () => {
        setPausing(false);
        fetchAds();
      },
    });
  };

  const handleReactivateClick = (adId: number, adTitle: string) => {
    setReactivateModal({ show: true, adId, adTitle });
  };

  const confirmReactivate = async () => {
    if (!reactivateModal.adId) return;
    setReactivating(true);
    const adId = reactivateModal.adId;
    setReactivateModal({ show: false, adId: null, adTitle: null });
    reactivateAdMutation.mutate(adId, {
      onSettled: () => {
        setReactivating(false);
        fetchAds();
      },
    });
  };

  const handleRenewClick = (adId: number, adTitle: string) => {
    setRenewModal({ show: true, adId, adTitle });
  };

  const confirmRenew = async () => {
    if (!renewModal.adId) return;
    setRenewing(true);
    const adId = renewModal.adId;
    setRenewModal({ show: false, adId: null, adTitle: null });
    renewAdMutation.mutate(adId, {
      onSettled: () => {
        setRenewing(false);
        fetchAds();
      },
    });
  };

  if (isInitialLoad || !hasHydrated) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="h-8 w-40 animate-pulse rounded bg-gray-200" />
            <div className="mt-2 h-4 w-64 animate-pulse rounded bg-gray-100" />
          </div>
          <div className="h-11 w-full animate-pulse rounded-lg bg-gray-200 sm:w-40" />
        </div>
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-9 w-16 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
          <MyAdsListSkeleton />
        </div>
      </div>
    );
  }

  const fullName = authUser ? formatSellerName(authUser) : '';
  const firstName = fullName && fullName !== 'Anonymous User' ? fullName.split(' ')[0] : '';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      {/* Page heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-gray-900">My Ads</h1>
          <p className="mt-1 truncate text-[13px] text-gray-500 sm:text-sm" title={`Welcome back${firstName ? `, ${firstName}` : ''}. Manage your ads and post new ones.`}>
            Welcome back{firstName ? `, ${firstName.length > 16 ? `${firstName.slice(0, 16)}…` : firstName}` : ''}. Manage your ads and post new ones.
          </p>
        </div>
        <Link
          href="/dashboard/post-ad"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-700 sm:w-auto"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Post a Free Ad
        </Link>
      </div>

      {/* Filters + ads list */}
      <div className="rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 rounded-t-xl border-b border-gray-100 px-3 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4">
          <div
            className="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto sm:mx-0"
            role="tablist"
            aria-label="Filter ads by status"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`-mb-px min-h-[44px] whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors ${
                    active
                      ? 'border-primary-600 text-primary-700'
                      : 'border-transparent text-gray-500 hover:text-gray-900'
                  }`}
                >
                  {tab.label}
                  <span className={`ml-1 text-xs ${active ? 'text-primary-500' : 'text-gray-400'}`}>
                    ({countFor(tab.value)})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pb-2 sm:w-56 sm:pb-0">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search your ads..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search your ads"
                className="h-10 w-full rounded-lg border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-100"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <MyAdsListSkeleton />
        ) : filteredAds.length === 0 ? (
          <EmptyState
            icon="search"
            title={ads.length === 0 ? "You haven't posted any ads yet" : 'No ads found'}
            description={
              ads.length === 0
                ? 'Post your first ad and start selling on iList.'
                : searchQuery
                  ? `No results for "${searchQuery}"`
                  : `You don't have any ${statusFilter === 'all' ? '' : statusFilter + ' '}ads right now.`
            }
            actionLabel="Post a Free Ad"
            onAction={() => router.push('/dashboard/post-ad')}
          />
        ) : (
          <div className="divide-y divide-gray-100">
            {filteredAds.map((ad) => {
              const status = ad.status || '';
              const statusMeta = getStatusMeta(status);
              const isActive = status === 'active';
              const isPending = status === 'pending';
              const isPaused = status === 'paused';
              const isSold = status === 'sold';
              const isExpired = status === 'expired';
              const isRemoved = status === 'removed';
              const isRejected = status === 'rejected';
              const canClose = isActive;
              const canRenew = isSold || isExpired;
              const canDelete = !isActive && !isRemoved;
              const showMore = isActive || isPending || isPaused || isSold || isExpired || canDelete;
              const thumbnail = getAdThumbnail(ad);
              const detailsHref = `/dashboard/my-ads/${ad.id}`;
              const adHref = (isRemoved || isRejected) ? detailsHref : `/ad/${ad.slug || `ad-${ad.id}`}`;
              const location = getAdLocation(ad);
              const published = formatDate(ad.created_at);
              const menuOpen = openMenuId === ad.id;

              return (
                <div
                  key={ad.id}
                  className="flex gap-3 p-3 transition-colors hover:bg-gray-50/70 last:rounded-b-xl sm:gap-4 sm:p-4"
                >
                  {/* Thumbnail */}
                  <Link
                    href={adHref}
                    className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-gray-100 sm:h-24 sm:w-24"
                    aria-label={`View ${ad.title}`}
                  >
                    {thumbnail ? (
                      <Image
                        src={thumbnail}
                        alt={ad.title}
                        fill
                        sizes="96px"
                        className="object-cover"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          if (target.src !== FALLBACK_IMAGE) {
                            target.src = FALLBACK_IMAGE;
                          }
                        }}
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center">
                        <ImageIcon className="h-8 w-8 text-gray-400" />
                      </span>
                    )}
                  </Link>

                  {/* Details */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={adHref}
                          className="line-clamp-2 text-sm font-semibold leading-snug text-gray-900 transition-colors hover:text-primary-700 sm:text-[15px]"
                        >
                          {ad.title}
                        </Link>
                        <p className="mt-1 text-sm font-bold text-primary-700 sm:text-base">
                          {formatPrice(ad.price)}
                        </p>
                      </div>

                      <div className="flex flex-shrink-0 items-center gap-1">
                        <Link
                          href={`/ad/edit/${ad.id}`}
                          aria-label={`Edit ${ad.title}`}
                          className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl border border-primary-200 bg-primary-50 px-2 text-xs font-semibold text-primary-700 shadow-sm transition-all duration-200 hover:border-primary-300 hover:bg-primary-100 hover:shadow-md active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 sm:px-3"
                        >
                          <Pencil className="h-4 w-4" />
                          <span className="hidden sm:inline">Edit</span>
                        </Link>

                        {showMore && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setOpenMenuId(menuOpen ? null : ad.id)}
                              aria-label={`More actions for ${ad.title}`}
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50"
                            >
                              <MoreHorizontal className="h-5 w-5" />
                            </button>

                            {menuOpen && (
                              <>
                                <div
                                  className="fixed inset-0 z-10"
                                  onClick={() => setOpenMenuId(null)}
                                  aria-hidden="true"
                                />
                                <div
                                  role="menu"
                                  className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
                                >
                                  {isActive && (
                                    <Link
                                      href={adHref}
                                      role="menuitem"
                                      onClick={() => setOpenMenuId(null)}
                                      className="flex min-h-[40px] items-center gap-2.5 px-3 text-sm text-gray-700 hover:bg-gray-50"
                                    >
                                      <ExternalLink className="h-4 w-4 text-gray-400" />
                                      View ad
                                    </Link>
                                  )}
                                  {isActive && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handlePauseClick(ad.id, ad.title);
                                      }}
                                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-sm text-gray-700 hover:bg-gray-50"
                                    >
                                      <PauseCircle className="h-4 w-4 text-gray-400" />
                                      Pause
                                    </button>
                                  )}
                                  {isPaused && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handleReactivateClick(ad.id, ad.title);
                                      }}
                                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-sm text-gray-700 hover:bg-gray-50"
                                    >
                                      <Play className="h-4 w-4 text-gray-400" />
                                      Reactivate
                                    </button>
                                  )}
                                  {canRenew && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handleRenewClick(ad.id, ad.title);
                                      }}
                                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-sm text-gray-700 hover:bg-gray-50"
                                    >
                                      <RefreshCw className="h-4 w-4 text-gray-400" />
                                      Renew ad
                                    </button>
                                  )}
                                  {canClose && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handleCloseClick(ad.id, ad.title);
                                      }}
                                      className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-sm text-gray-700 hover:bg-gray-50"
                                    >
                                      <CheckCircle2 className="h-4 w-4 text-gray-400" />
                                      Mark as sold
                                    </button>
                                  )}
                                  {canDelete && (
                                    <>
                                      <div className="my-1 border-t border-gray-100" />
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          handleDeleteClick(ad.id, ad.slug || `ad-${ad.id}`, ad.title);
                                        }}
                                        className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-sm text-red-600 hover:bg-red-50"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                        Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Status + meta */}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gray-500">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusMeta.badge}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                        {statusMeta.label}
                      </span>
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
                        <span className="truncate">{location}</span>
                      </span>
                      {published && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <CalendarDays className="h-3.5 w-3.5 flex-shrink-0" />
                          {published}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Eye className="h-3.5 w-3.5 flex-shrink-0" />
                        {ad.views || 0} {Number(ad.views || 0) === 1 ? 'view' : 'views'}
                      </span>
                    </div>

                    {isPending && (
                      <p className="mt-1.5 text-[11px] text-amber-600">Awaiting admin approval</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete confirmation */}
      {deleteModal.show && (
        <ConfirmModal
          title="Delete Ad"
          confirmLabel="Delete"
          busyLabel="Deleting..."
          busy={deleting}
          confirmClassName="bg-red-600 hover:bg-red-700"
          onCancel={() => setDeleteModal({ show: false, adId: null, adSlug: null, adTitle: null })}
          onConfirm={confirmDelete}
        >
          <p>
            Are you sure you want to delete{' '}
            <span className="font-semibold text-gray-900">&quot;{deleteModal.adTitle}&quot;</span>?
            This action cannot be undone.
          </p>
        </ConfirmModal>
      )}

      {/* Mark as sold confirmation */}
      {closeModal.show && (
        <ConfirmModal
          title="Mark as Sold"
          confirmLabel="Mark as Sold"
          busyLabel="Updating..."
          busy={closing}
          confirmClassName="bg-primary-600 hover:bg-primary-700"
          onCancel={() => setCloseModal({ show: false, adId: null, adTitle: null })}
          onConfirm={confirmClose}
        >
          <p>
            Mark <span className="font-semibold text-gray-900">&quot;{closeModal.adTitle}&quot;</span>{' '}
            as sold?
          </p>
          <p className="mt-2 text-gray-500">The ad will be hidden from the marketplace.</p>
        </ConfirmModal>
      )}

      {/* Renew confirmation */}
      {renewModal.show && (
        <ConfirmModal
          title="Renew Ad"
          confirmLabel="Renew Ad"
          busyLabel="Renewing..."
          busy={renewing}
          confirmClassName="bg-primary-600 hover:bg-primary-700"
          onCancel={() => setRenewModal({ show: false, adId: null, adTitle: null })}
          onConfirm={confirmRenew}
        >
          <p>
            Renew <span className="font-semibold text-gray-900">&quot;{renewModal.adTitle}&quot;</span>?
          </p>
          <p className="mt-2 text-gray-500">
            The ad will be submitted for re-approval. Once approved, it will be visible again.
          </p>
        </ConfirmModal>
      )}

      {/* Pause confirmation */}
      {pauseModal.show && (
        <ConfirmModal
          title="Pause Ad"
          confirmLabel="Pause Ad"
          busyLabel="Pausing..."
          busy={pausing}
          confirmClassName="bg-primary-600 hover:bg-primary-700"
          onCancel={() => setPauseModal({ show: false, adId: null, adTitle: null })}
          onConfirm={confirmPause}
        >
          <p>
            Pause <span className="font-semibold text-gray-900">&quot;{pauseModal.adTitle}&quot;</span>?
          </p>
          <p className="mt-2 text-gray-500">
            The ad will be hidden from search results. You can reactivate it anytime.
          </p>
        </ConfirmModal>
      )}

      {/* Reactivate confirmation */}
      {reactivateModal.show && (
        <ConfirmModal
          title="Reactivate Ad"
          confirmLabel="Reactivate Ad"
          busyLabel="Reactivating..."
          busy={reactivating}
          confirmClassName="bg-primary-600 hover:bg-primary-700"
          onCancel={() => setReactivateModal({ show: false, adId: null, adTitle: null })}
          onConfirm={confirmReactivate}
        >
          <p>
            Reactivate{' '}
            <span className="font-semibold text-gray-900">&quot;{reactivateModal.adTitle}&quot;</span>?
          </p>
          <p className="mt-2 text-gray-500">The ad will become visible to buyers again immediately.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
