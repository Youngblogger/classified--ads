'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Star, MapPin, Calendar, CheckCircle, MessageCircle, ChevronLeft, Loader2, UserPlus, UserMinus, BadgeCheck, ShoppingBag, Tag, Clock } from 'lucide-react';
import Image from 'next/image';
import ResponsiveHeader from '@/components/home/ResponsiveHeader';
import Footer from '@/components/layout/Footer';
import SellerRatingSummary from '@/components/reviews/SellerRatingSummary';
import SellerReviewCard from '@/components/reviews/SellerReviewCard';
import SellerReviewModal from '@/components/reviews/SellerReviewModal';
import SellerTrustCard from '@/components/verification/SellerTrustCard';
import FraudRiskIndicator from '@/components/verification/FraudRiskIndicator';
import { SafeImage } from '@/components/ui/SafeImage';
import { sellerReviewsApi, followApi } from '@/lib/api';
import { http } from '@/lib/http-client';
import { normalizeAds } from '@/lib/normalize-ad';
import { getAdCardImage } from '@/lib/image';
import { formatPrice } from '@/lib/utils';
import { formatSellerName } from '@/lib/name-format';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/lib/store';
import type { SellerProfile, SellerReview, Ad } from '@/types';

function formatAdDate(value?: string | null): string {
  if (!value) return 'Recently posted';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently posted';

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);

  if (diffSec < 60) return 'Posted just now';
  if (diffMin < 60) return `Posted ${diffMin} min ago`;
  if (diffHr < 24) return `Posted ${diffHr} hr ago`;
  if (diffDay < 7) return `Posted ${diffDay} day${diffDay === 1 ? '' : 's'} ago`;

  return `Posted ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function getAdLocation(ad: any): string {
  const stateName = ad?.state || (typeof ad?.location === 'object' ? ad?.location?.name : ad?.location) || '';
  const lga = ad?.lga || '';
  if (stateName && lga) return `${lga}, ${stateName}`;
  return stateName || lga || 'Location not specified';
}

function getAdCategory(ad: any): string {
  return ad?.category?.name || ad?.category_name || ad?.subcategory?.name || 'Uncategorized';
}

function getAdStatusLabel(ad: any): { label: string; className: string } | null {
  const status = String(ad?.status || ad?.listing_status || '').toLowerCase();
  if (!status || status === 'active') return null;
  const map: Record<string, { label: string; className: string }> = {
    pending: { label: 'Pending', className: 'bg-amber-50 text-amber-700 border-amber-200' },
    sold: { label: 'Sold', className: 'bg-slate-100 text-slate-700 border-slate-200' },
    expired: { label: 'Expired', className: 'bg-slate-100 text-slate-600 border-slate-200' },
    rejected: { label: 'Rejected', className: 'bg-red-50 text-red-700 border-red-200' },
    paused: { label: 'Paused', className: 'bg-slate-100 text-slate-600 border-slate-200' },
    draft: { label: 'Draft', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  };
  return map[status] || { label: status.charAt(0).toUpperCase() + status.slice(1), className: 'bg-slate-100 text-slate-600 border-slate-200' };
}

function SellerAdListItem({ ad }: { ad: Ad }) {
  const fallbackImage = 'https://placehold.co/400x300/e2e8f0/94a3b8?text=No+Image';
  const image = getAdCardImage(ad);
  const imageUrl = image?.url || fallbackImage;
  const safeTitle = ad?.title || 'Ad listing';
  const safeId = (ad as any)?.id;
  const safeSlug = (ad as any)?.slug && (ad as any).slug !== 'undefined' ? (ad as any).slug : `ad-${safeId}`;
  const href = `/ad/${encodeURIComponent(safeSlug)}`;
  const status = getAdStatusLabel(ad);
  const location = getAdLocation(ad);
  const category = getAdCategory(ad);
  const posted = formatAdDate((ad as any)?.created_at || (ad as any)?.createdAt);

  return (
    <Link
      href={href}
      className="group flex overflow-hidden rounded-[2px] border border-slate-200 bg-white transition hover:border-slate-300 hover:shadow-sm"
    >
      <div className="relative h-28 w-28 flex-shrink-0 overflow-hidden bg-slate-100 sm:h-36 sm:w-44 md:h-40 md:w-56">
        <SafeImage
          src={imageUrl}
          alt={safeTitle}
          className="h-full w-full transition duration-200 group-hover:scale-[1.02]"
          containerClassName="h-full w-full"
          loading="lazy"
          objectFit="cover"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-sm font-semibold leading-snug text-slate-900 line-clamp-2 group-hover:text-primary-700 sm:text-base">
            {safeTitle}
          </h3>
          {status && (
            <span className={`inline-flex flex-shrink-0 items-center rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium sm:px-2 sm:text-[11px] ${status.className}`}>
              {status.label}
            </span>
          )}
        </div>

        <p className="mt-1.5 text-base font-bold leading-tight text-primary-700 sm:mt-2 sm:text-xl">
          {formatPrice((ad as any).price, (ad as any).currency)}
          {(ad as any).negotiable && (
            <span className="ml-1.5 align-middle text-[11px] font-medium text-slate-500 sm:text-xs">(Negotiable)</span>
          )}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 sm:mt-3 sm:gap-x-4 sm:text-sm">
          <span className="inline-flex min-w-0 items-center gap-1">
            <Tag className="h-3.5 w-3.5 flex-shrink-0 text-slate-400 sm:h-4 sm:w-4" aria-hidden="true" />
            <span className="truncate">{category}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1">
            <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-slate-400 sm:h-4 sm:w-4" aria-hidden="true" />
            <span className="truncate">{location}</span>
          </span>
        </div>

        <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-slate-500 sm:mt-2 sm:text-xs">
          <Clock className="h-3.5 w-3.5 flex-shrink-0 text-slate-400" aria-hidden="true" />
          <span>{posted}</span>
        </div>
      </div>
    </Link>
  );
}

export default function SellerProfilePage() {
  const params = useParams();
  const sellerId = params.userId as string;
  const { isAuthenticated } = useAuthStore();

  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [reviews, setReviews] = useState<SellerReview[]>([]);
  const [ads, setAds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsMeta, setReviewsMeta] = useState<any>({});
  const [activeTab, setActiveTab] = useState<'reviews' | 'ads'>('reviews');
  const [reviewSort, setReviewSort] = useState('newest');
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [followLoading, setFollowLoading] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const { user } = useAuthStore();

  const fetchSellerProfile = useCallback(async () => {
    try {
      const profileRes = await sellerReviewsApi.getSellerProfile(Number(sellerId));
      setSeller((profileRes.data as any)?.data ?? null);
      
      const adsRes = await http.get('/ads', { params: { user_id: sellerId, status: 'active', limit: 50 } as any });
      if (adsRes.status >= 200 && adsRes.status < 300) {
        setAds(normalizeAds(adsRes.data?.data || []));
      }
    } catch (error: any) {
      console.error('Error fetching seller profile:', error);
      if (error?.response?.status === 404) {
        setSeller(null);
      }
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  const fetchReviews = useCallback(async () => {
    setReviewsLoading(true);
    try {
      const response = await sellerReviewsApi.getReviews(Number(sellerId), { sort: reviewSort });
      setReviews((response.data as any)?.data ?? []);
      setReviewsMeta((response.data as any)?.meta ?? {});
    } catch (error: any) {
      console.error('Error fetching reviews:', error);
      if (error?.response?.status !== 404) {
        setReviews([]);
      }
    } finally {
      setReviewsLoading(false);
    }
  }, [sellerId, reviewSort]);

  const fetchFollowStatus = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const response = await followApi.getUserStats(sellerId);
      const d = response.data as any;
      setIsFollowing(d.is_following ?? false);
      setFollowersCount(d.followers_count ?? 0);
      setFollowingCount(d.following_count ?? 0);
    } catch (error) {
      console.error('Error fetching follow status:', error);
    }
  }, [sellerId, isAuthenticated]);

  useEffect(() => {
    fetchSellerProfile();
    fetchFollowStatus();
  }, [sellerId, isAuthenticated, fetchSellerProfile, fetchFollowStatus]);

  useEffect(() => {
    const onInvalidate = () => { fetchSellerProfile(); fetchReviews(); };
    window.addEventListener('ilist:cache-invalidate', onInvalidate);
    return () => window.removeEventListener('ilist:cache-invalidate', onInvalidate);
  }, [fetchSellerProfile, fetchReviews]);

  useEffect(() => {
    if (seller) {
      fetchReviews();
    }
  }, [sellerId, reviewSort, refreshKey, seller, fetchReviews]);

  const handleFollow = async () => {
    if (!isAuthenticated) {
      toast.error('Please login to follow sellers');
      return;
    }
    
    if (String(user?.id) === String(sellerId)) {
      toast.error("You can't follow yourself");
      return;
    }
    
    setFollowLoading(true);
    const prevFollowing = isFollowing;
    const prevCount = followersCount;
    setIsFollowing(!isFollowing);
    setFollowersCount(c => isFollowing ? Math.max(0, c - 1) : c + 1);
    
    try {
      const response = await followApi.toggleFollow(sellerId);
      const result = (response.data as any)?.status;
      const payload = (response.data as any)?.data ?? {};
      if (result === 'followed' || result === 'unfollowed') {
        const followed = result === 'followed';
        setIsFollowing(followed);
        // The optimistic update already applied the delta; only overwrite with the
        // authoritative server count when provided to avoid double-applying it.
        if (typeof payload.followers_count === 'number') {
          setFollowersCount(payload.followers_count);
        }
        toast.success(followed ? `You're now following ${formatSellerName(seller?.seller)}` : `Unfollowed ${formatSellerName(seller?.seller)}`);
      } else {
        setIsFollowing(prevFollowing);
        setFollowersCount(prevCount);
        toast.error('Failed to update follow status');
      }
    } catch {
      setIsFollowing(prevFollowing);
      setFollowersCount(prevCount);
      toast.error('Failed to update follow status');
    } finally {
      setFollowLoading(false);
    }
  };

  const getAvatarUrl = (img: any): string => {
    if (!img) return '';
    let url = typeof img === 'string' ? img : img.url || img.avatar || img.google_avatar || img.facebook_avatar || '';
    if (!url) return '';
    if (url.startsWith('http')) return url;
    const baseUrl = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || '';
    return url.startsWith('/storage/') ? `${baseUrl}${url}` : `${baseUrl}/storage/${url}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <ResponsiveHeader variant="default" />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-[#4B5320] animate-spin" />
        </div>
        <Footer />
      </div>
    );
  }

  if (!seller) {
    return (
      <div className="min-h-screen flex flex-col">
        <ResponsiveHeader variant="default" />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <h2 className="text-xl font-bold text-dark mb-2">Seller Not Found</h2>
            <p className="text-gray-500 mb-4">The seller you&apos;re looking for doesn&apos;t exist.</p>
            <Link href="/" className="text-[#4B5320] hover:underline">
              Go back home
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const avatarUrl = getAvatarUrl(seller.seller?.avatar || seller.seller?.google_avatar || seller.seller?.facebook_avatar);
  const isOwnProfile = Boolean(isAuthenticated && user?.id && String(user.id) === String(sellerId));

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <ResponsiveHeader variant="default" />

      <main className="flex-1 w-full px-4 pt-[88px] md:pt-[152px] pb-6 md:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <Link href="/" className="inline-flex items-center gap-1 text-gray-500 hover:text-[#4B5320] mb-6 transition-colors">
            <ChevronLeft className="w-4 h-4" />
            <span className="text-sm">Back</span>
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-6">
              <div className="bg-white rounded-xl p-6 border border-gray-100">
                <div className="mb-6 flex items-center gap-4">
                  <div className="relative inline-block flex-shrink-0">
                    {avatarUrl && !avatarError ? (
                      <div className="rounded-full bg-gradient-to-br from-primary-500 via-primary-400 to-primary-600 p-[3px] shadow-md shadow-primary-500/20">
                        <div className="h-24 w-24 overflow-hidden rounded-full bg-white ring-2 ring-white">
                          <Image
                            src={avatarUrl}
                            alt={formatSellerName(seller?.seller) || 'Seller'}
                            width={96}
                            height={96}
                            className="h-full w-full rounded-full object-cover"
                            unoptimized
                            onError={() => setAvatarError(true)}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-full bg-gradient-to-br from-primary-500 via-primary-400 to-primary-600 p-[3px] shadow-md shadow-primary-500/20">
                        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-primary-50 ring-2 ring-white">
                          <span className="text-3xl font-bold text-primary-700">
                            {formatSellerName(seller?.seller)?.charAt(0)?.toUpperCase() || 'S'}
                          </span>
                        </div>
                      </div>
                    )}
                    {(seller.seller?.is_verified_seller || seller.seller?.verified) && (
                      <div className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#1d9bf0] shadow-lg" style={{ filter: 'drop-shadow(0 0 4px rgba(29,155,240,0.5))' }}>
                        <CheckCircle className="h-[18px] w-[18px] text-white" strokeWidth={2.5} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h1 className="flex items-center gap-1.5 text-xl font-bold text-dark">
                      <span className="truncate">{formatSellerName(seller?.seller)}</span>
                      {(seller.seller?.is_verified_seller || seller.seller?.verified) && (
                        <BadgeCheck className="h-5 w-5 flex-shrink-0 text-[#1d9bf0]" strokeWidth={2.5} style={{ filter: 'drop-shadow(0 0 3px rgba(29,155,240,0.5))' }} />
                      )}
                    </h1>
                    {(seller.seller?.is_verified_seller || seller.seller?.verified) && (
                      <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-[#1d9bf0]" style={{ filter: 'drop-shadow(0 0 2px rgba(29,155,240,0.3))' }}>
                        <BadgeCheck className="h-4 w-4" strokeWidth={2.5} />
                        Verified Seller
                      </span>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="font-medium text-gray-700">
                        {followersCount.toLocaleString()} follower{followersCount !== 1 ? 's' : ''}
                      </span>
                      <span className="text-gray-400">|</span>
                      <span className="text-gray-600">
                        {followingCount.toLocaleString()} following
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-sm">
                  {seller.seller?.location && (
                    <div className="flex items-center gap-2 text-gray-600">
                      <MapPin className="w-4 h-4" />
                      <span>{seller.seller.location}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-gray-600">
                    <Calendar className="w-4 h-4" />
                    <span>Member since {seller.member_since}</span>
                  </div>
                  <div className="flex items-center gap-2 text-gray-600">
                    <ShoppingBag className="w-4 h-4" />
                    <span>{seller.ads_count} active ads</span>
                  </div>
                  <div className="flex items-center gap-2 text-gray-600">
                    <Star className="w-4 h-4 text-amber-500" />
                    <span>{seller.rating?.average_rating > 0 ? `${seller.rating.average_rating.toFixed(1)} / 5` : 'No ratings yet'}</span>
                    <span className="text-gray-400">({seller.rating?.total_reviews || 0} reviews)</span>
                  </div>
                  <div className="pt-2">
                    <FraudRiskIndicator
                      seller={seller.seller || {}}
                      stats={{
                        total_reviews: seller.rating?.total_reviews,
                        active_ads: seller.ads_count,
                      }}
                      compact
                    />
                  </div>
                </div>

                <div className="mt-6">
                  <SellerTrustCard
                    seller={seller.seller || {}}
                    stats={{
                      average_rating: seller.rating?.average_rating,
                      total_reviews: seller.rating?.total_reviews,
                      active_ads: seller.ads_count,
                    }}
                  />
                </div>

                <div className="mt-6 space-y-3">
                  {user && String(user.id) !== String(sellerId) && (
                    <button
                      onClick={handleFollow}
                      disabled={followLoading}
                      className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-medium transition-all ${
                        isFollowing
                          ? 'bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-300'
                          : 'bg-primary-600 text-white hover:bg-primary-700'
                      } ${followLoading ? 'opacity-70 cursor-wait' : ''}`}
                    >
                      {followLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : isFollowing ? (
                        <>
                          <UserMinus className="w-5 h-5" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-5 h-5" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  )}
                  {!isOwnProfile && (
                    <button
                      onClick={() => setShowReviewModal(true)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-primary-600 text-white rounded-xl hover:bg-primary-700 transition-colors font-medium"
                    >
                      <MessageCircle className="w-5 h-5" />
                      Write a Review
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-2">
              <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
                <div className="flex border-b border-gray-100">
                  <button
                    onClick={() => setActiveTab('reviews')}
                    className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                      activeTab === 'reviews'
                        ? 'text-[#4B5320] border-b-2 border-[#4B5320]'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    Reviews ({seller.rating.total_reviews})
                  </button>
                  <button
                    onClick={() => setActiveTab('ads')}
                    className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                      activeTab === 'ads'
                        ? 'text-[#4B5320] border-b-2 border-[#4B5320]'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    Ads ({seller.ads_count})
                  </button>
                </div>

                <div className="p-4">
                  {activeTab === 'reviews' && (
                    <>
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-semibold text-dark">Customer Reviews</h3>
                        <select
                          value={reviewSort}
                          onChange={(e) => setReviewSort(e.target.value)}
                          className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#4B5320]/30"
                        >
                          <option value="newest">Newest First</option>
                          <option value="highest">Highest Rating</option>
                          <option value="lowest">Lowest Rating</option>
                        </select>
                      </div>

                      {reviewsLoading ? (
                        <div className="flex items-center justify-center py-12">
                          <Loader2 className="w-6 h-6 text-[#4B5320] animate-spin" />
                        </div>
                      ) : reviews.length === 0 ? (
                        <div className="text-center py-12">
                          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Star className="w-8 h-8 text-gray-300" />
                          </div>
                          <h3 className="text-lg font-semibold text-dark mb-2">No Reviews Yet</h3>
                          <p className="text-gray-500 mb-4">
                            {isOwnProfile
                              ? "You don't have any reviews yet."
                              : "This seller hasn't received any reviews."}
                          </p>
                          {!isOwnProfile && (
                            <button
                              onClick={() => setShowReviewModal(true)}
                              className="px-4 py-2 bg-[#4B5320] text-white rounded-lg hover:bg-[#3d4220] transition-colors"
                            >
                              Be the first to review
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {reviews.map((review) => (
                            <SellerReviewCard
                              key={review.id}
                              review={review}
                              onUpdate={() => setRefreshKey(k => k + 1)}
                            />
                          ))}

                          {reviewsMeta.last_page > 1 && (
                            <div className="flex justify-center gap-2 pt-4">
                              {Array.from({ length: reviewsMeta.last_page }, (_, i) => i + 1).map((page) => (
                                <button
                                  key={page}
                                  className={`w-10 h-10 rounded-lg font-medium transition-colors ${
                                    page === reviewsMeta.current_page
                                      ? 'bg-[#4B5320] text-white'
                                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                  }`}
                                >
                                  {page}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {activeTab === 'ads' && (
                    <>
                      {ads.length === 0 ? (
                        <div className="text-center py-12">
                          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <span className="text-3xl">📦</span>
                          </div>
                          <h3 className="text-lg font-semibold text-dark mb-2">No Active Ads</h3>
                          <p className="text-gray-500">This seller doesn&apos;t have any active ads.</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {ads.map((ad) => (
                            <SellerAdListItem key={ad.id} ad={ad} />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />

      <SellerReviewModal
        isOpen={showReviewModal && !isOwnProfile}
        onClose={() => setShowReviewModal(false)}
        sellerId={Number(sellerId)}
        sellerName={formatSellerName(seller?.seller) || 'this seller'}
        onSuccess={() => setRefreshKey(k => k + 1)}
      />
    </div>
  );
}
