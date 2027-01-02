'use client';

import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useAuthStore } from '@/lib/store';
import { BACKEND_URL } from '@/lib/config';
import { followApi } from '@/lib/api';
import FollowButton from '@/components/ui/FollowButton';
import { formatSellerName, getUserInitials } from '@/lib/name-format';

interface SellerProfileCardProps {
  seller: {
    id: number | string;
    name: string;
    review_display_name?: string | null;
    avatar?: string | null;
    full_avatar_url?: string | null;
    google_avatar?: string | null;
    facebook_avatar?: string | null;
    verified?: boolean;
    followers_count?: number;
    is_following?: boolean;
    location?: string;
    state?: string | null;
    city?: string | null;
    created_at?: string;
    joined_date?: string;
    member_since?: string;
    rating?: number;
    reviews_count?: number;
    phone?: string;
    is_verified?: boolean;
    is_verified_seller?: boolean;
    is_top_seller?: boolean;
  };
  size?: 'sm' | 'md' | 'lg';
  showHoverEffect?: boolean;
  className?: string;
  showFollowButton?: boolean;
  showJoinedDate?: boolean;
  showPhone?: boolean;
  showLocation?: boolean;
  showRateSellerButton?: boolean;
  isRatedByCurrentUser?: boolean;
  onRateSeller?: () => void;
}

function formatDate(dateString?: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const safeDate = date > now ? now : date;
  return safeDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function formatSellerLocation(seller: { state?: string | null; city?: string | null; location?: string | null }): string {
  const state = String(seller.state || '').trim();
  const city = String(seller.city || '').trim();
  const fallback = String(seller.location || '').trim();

  if (state && city) {
    if (state.toLowerCase() === city.toLowerCase()) return state;
    return `${state}, ${city}`;
  }
  if (state) return state;
  if (city) return city;
  return fallback;
}

function formatFollowers(count?: number): string {
  const n = Number(count || 0);
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function getProfileImage(seller: SellerProfileCardProps['seller']): string | null {
  const sellerAny = seller as any;
  const imageSources = [
    sellerAny.full_avatar_url,
    sellerAny.avatar_url,
    sellerAny.profile_image,
    sellerAny.avatar,
    sellerAny.google_avatar,
    sellerAny.facebook_avatar,
  ];

  const image = imageSources.find((img) => img && typeof img === 'string' && img.trim() !== '');
  if (!image) return null;

  if (image.startsWith('http://') || image.startsWith('https://')) return image;
  if (image.startsWith('/storage/')) return `${BACKEND_URL}${image}`;
  return `${BACKEND_URL}/storage/${image}`;
}

function VerifiedSellerPill({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[3px] border border-sky-200 bg-sky-50 text-sky-700 ${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'} font-semibold whitespace-nowrap`}
      title="Identity checked and approved by iList."
      aria-label="Verified Seller: Identity checked and approved by iList."
    >
      <svg width={compact ? 12 : 13} height={compact ? 12 : 13} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="flex-shrink-0">
        <path d="M12 2.5l7 2.8v5.2c0 4.6-2.9 8.7-7 10.5-4.1-1.8-7-5.9-7-10.5V5.3l7-2.8z" fill="#0ea5e9" />
        <path d="M9.2 12.2l1.8 1.8 3.8-4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>Verified Seller</span>
    </span>
  );
}

function TopSellerPill({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[3px] border border-amber-200 bg-amber-50 text-amber-800 ${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'} font-semibold whitespace-nowrap`}
      title="Recognized for consistently good marketplace performance."
      aria-label="Top Seller: Recognized for consistently good marketplace performance."
    >
      <svg width={compact ? 12 : 13} height={compact ? 12 : 13} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="flex-shrink-0">
        <circle cx="12" cy="9" r="5.5" fill="#f59e0b" />
        <path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5" fill="#d97706" />
        <path d="M12 6.7l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 8.8l2-.3.9-1.8z" fill="#fff" />
      </svg>
      <span>Top Seller</span>
    </span>
  );
}

function StarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" className="text-rating-star fill-rating-star flex-shrink-0" aria-hidden="true">
      <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 20v-1a4 4 0 00-4-4H5a4 4 0 00-4 4v1" />
      <circle cx="9" cy="7" r="4" strokeWidth={1.8} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M23 20v-1a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10m-11 9h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v11a2 2 0 002 2z" />
    </svg>
  );
}

function SellerInitials({ name, size = 45 }: { name: string; size?: number }) {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const fontSize = size * 0.4;
  return (
    <div
      className="bg-primary-500 text-white font-bold flex items-center justify-center rounded-full"
      style={{ width: size, height: size, fontSize }}
    >
      {initials}
    </div>
  );
}

export default function SellerProfileCard({
  seller,
  size = 'md',
  showHoverEffect = true,
  showFollowButton = false,
  showJoinedDate = true,
  showPhone = true,
  showLocation = true,
  showRateSellerButton = false,
  isRatedByCurrentUser = false,
  onRateSeller,
  className = '',
}: SellerProfileCardProps) {
  const { user } = useAuthStore();
  const [isFollowing, setIsFollowing] = useState(seller.is_following || false);
  const [followersCount, setFollowersCount] = useState(seller.followers_count || 0);
  const [imgError, setImgError] = useState(false);

  const sellerAny = seller as any;
  const sellerId = seller.id != null && seller.id !== '' ? String(seller.id) : null;
  const currentUserId = user?.id != null ? String(user.id) : null;
  const isOwnProfile = currentUserId !== null && sellerId !== null && currentUserId === sellerId;
  const profileImage = getProfileImage(seller);
  const joinedDate = sellerAny.joined_date || formatDate(sellerAny.created_at || sellerAny.member_since);

  const sizes = {
    sm: { image: 40, name: 14 },
    md: { image: 48, name: 15 },
    lg: { image: 56, name: 16 },
  } as const;
  const currentSizes = sizes[size];

  const fetchFollowState = useCallback(async () => {
    if (!sellerId || isOwnProfile) return;
    try {
      const res = await followApi.getUserStats(sellerId);
      const data = (res as any)?.data as any;
      if (data) {
        if (typeof data.followers_count === 'number') setFollowersCount(data.followers_count);
        if (typeof data.is_following === 'boolean') setIsFollowing(data.is_following);
      }
    } catch {
      // Keep default state.
    }
  }, [sellerId, isOwnProfile]);

  useEffect(() => {
    fetchFollowState();
  }, [fetchFollowState]);

  const reviewsCountRaw = (seller as any).reviews_count;
  const reviewsCount = Number(reviewsCountRaw ?? 0);
  const ratingValue = Number((seller as any).rating ?? 0);
  const hasReviews = reviewsCount > 0;
  const createdAt = (seller as any).created_at;
  const accountAgeDays = typeof createdAt === 'string' && createdAt
    ? (Date.now() - new Date(createdAt).getTime()) / (24 * 60 * 60 * 1000)
    : null;
  const isNewSeller = typeof (seller as any).is_new_seller === 'boolean'
    ? !!(seller as any).is_new_seller
    : (reviewsCountRaw !== undefined && reviewsCountRaw !== null && Number(reviewsCountRaw) === 0 && accountAgeDays !== null && accountAgeDays <= 30);
  const showNewSeller = isNewSeller;
  const displayName = formatSellerName(seller) || 'Unknown Seller';
  const locationText = formatSellerLocation(sellerAny);
  const followerLabel = `${formatFollowers(followersCount)} follower${Number(followersCount || 0) === 1 ? '' : 's'}`;

  return (
    <div
      className={`bg-white rounded-xl border border-gray-100 overflow-hidden ${showHoverEffect ? 'hover:shadow-md transition-shadow duration-200' : ''} ${className}`}
    >
      {/* Main seller information */}
      <div className="p-4">
        <div className="flex items-start gap-3">
          {sellerId ? (
            <Link
              href={`/seller/${sellerId}`}
              className="relative flex-shrink-0 rounded-full p-[2px] bg-gradient-to-br from-primary-500 via-primary-400 to-primary-600 shadow-sm transition-shadow hover:shadow-md"
              style={{ width: currentSizes.image, height: currentSizes.image }}
              aria-label={`View ${displayName}'s profile`}
            >
              <div className="relative w-full h-full rounded-full overflow-hidden bg-white ring-1 ring-white/80">
                {profileImage && !imgError ? (
                  <Image
                    src={profileImage}
                    alt={displayName}
                    fill
                    sizes="56px"
                    className="rounded-full object-cover"
                    onError={() => setImgError(true)}
                  />
                ) : null}
                {(!profileImage || imgError) && <SellerInitials name={getUserInitials(seller) || 'U'} size={currentSizes.image - 4} />}
              </div>
            </Link>
          ) : (
            <div
              className="relative flex-shrink-0 rounded-full p-[2px] bg-gradient-to-br from-primary-500 via-primary-400 to-primary-600 shadow-sm"
              style={{ width: currentSizes.image, height: currentSizes.image }}
            >
              <div className="relative w-full h-full rounded-full overflow-hidden bg-white ring-1 ring-white/80">
                {profileImage && !imgError ? (
                  <Image
                    src={profileImage}
                    alt={displayName}
                    fill
                    sizes="56px"
                    className="rounded-full object-cover"
                    onError={() => setImgError(true)}
                  />
                ) : null}
                {(!profileImage || imgError) && <SellerInitials name={getUserInitials(seller) || 'U'} size={currentSizes.image - 4} />}
              </div>
            </div>
          )}

          <div className="flex-1 min-w-0">
            {/* ROW 1 - Seller identity + Rate Seller */}
            <div className="flex items-center gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                {sellerId ? (
                  <Link
                    href={`/seller/${sellerId}`}
                    className="block font-semibold text-gray-900 truncate hover:text-primary-600 transition-colors"
                    style={{ fontSize: currentSizes.name, lineHeight: 1.25 }}
                    title={displayName}
                  >
                    {displayName}
                  </Link>
                ) : (
                  <span className="block font-semibold text-gray-900 truncate" style={{ fontSize: currentSizes.name, lineHeight: 1.25 }} title={displayName}>
                    {displayName}
                  </span>
                )}
              </div>

              {showRateSellerButton && onRateSeller && !isOwnProfile && (
                <button
                  type="button"
                  onClick={onRateSeller}
                  className="flex-shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-primary-500 bg-white px-2.5 py-1.5 text-[13px] font-medium text-primary-600 hover:bg-primary-50 hover:border-primary-600 transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:ring-offset-1"
                  aria-label={`${isRatedByCurrentUser ? 'Update rating for' : 'Rate seller'} ${displayName}`}
                  title={isRatedByCurrentUser ? 'Update Rating' : 'Rate Seller'}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" className="text-primary-500 fill-primary-500 flex-shrink-0" aria-hidden="true">
                    <path d="M12 2.8l2.95 5.98 6.6.96-4.78 4.66 1.13 6.58L12 17.87 6.1 20.98l1.13-6.58L2.45 9.74l6.6-.96L12 2.8z" />
                  </svg>
                  <span className="whitespace-nowrap">{isRatedByCurrentUser ? 'Update Rating' : 'Rate Seller'}</span>
                </button>
              )}
            </div>

            {/* ROW 2 - Verification badges */}
            {(seller.is_verified_seller || seller.is_top_seller) && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {seller.is_verified_seller && <VerifiedSellerPill compact={size === 'sm'} />}
                {seller.is_top_seller && <TopSellerPill compact={size === 'sm'} />}
              </div>
            )}

            {/* ROW 3 - Seller rating */}
            <div className="mt-3">
              {hasReviews ? (
                <div className="flex items-center gap-1.5 text-xs text-gray-600 min-w-0">
                  <StarIcon />
                  <span className="font-medium text-gray-900">{ratingValue.toFixed(1)}</span>
                  <span className="text-gray-300">·</span>
                  <span className="truncate text-gray-500">{reviewsCount.toLocaleString()} review{reviewsCount === 1 ? '' : 's'}</span>
                </div>
              ) : showNewSeller ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0">
                  <span className="inline-flex items-center rounded-[3px] bg-primary-50 border border-primary-200 px-2 py-0.5 text-[11px] font-medium text-primary-700">
                    New seller
                  </span>
                  <span className="text-gray-400">No reviews yet</span>
                </div>
              ) : (reviewsCountRaw !== undefined && reviewsCountRaw !== null && Number(reviewsCountRaw) === 0) ? (
                <div className="text-xs text-gray-400 min-w-0">No reviews yet</div>
              ) : null}
            </div>

            {/* ROW 4 - Membership date */}
            {showJoinedDate && joinedDate && (
              <div className="mt-3 flex items-center gap-1.5 text-xs text-gray-500 min-w-0">
                <CalendarIcon />
                <span className="truncate">Joined {joinedDate}</span>
              </div>
            )}

            {/* ROW 5 - Location */}
            {showLocation && locationText && (
              <div className={`${showJoinedDate && joinedDate ? 'mt-1.5' : 'mt-3'} flex items-center gap-1.5 text-xs text-gray-500 min-w-0`}>
                <LocationIcon />
                <span className="truncate">{locationText}</span>
              </div>
            )}

            {showPhone && seller.phone && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-gray-500 min-w-0">
                <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                <span className="truncate">{seller.phone}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Separate bottom action card */}
      <div className="border-t border-gray-200 bg-gray-100 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 min-w-0 text-sm text-gray-700">
            <UsersIcon />
            <span className="truncate font-semibold text-gray-800">{followerLabel}</span>
          </div>

          {showFollowButton && sellerId && !isOwnProfile && (
            <FollowButton
              userId={sellerId}
              isFollowing={isFollowing}
              followersCount={followersCount}
              onChange={({ isFollowing: next, followersCount: nextCount }) => {
                setIsFollowing(next);
                setFollowersCount(nextCount);
              }}
              size="sm"
              className="flex-shrink-0"
            />
          )}
        </div>
      </div>
    </div>
  );
}
