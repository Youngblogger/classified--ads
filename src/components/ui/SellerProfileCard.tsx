'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { CheckCircle, UserPlus, Loader2, UserMinus } from 'lucide-react';
import { useAuthStore } from '@/lib/store';
import { BACKEND_URL } from '@/lib/config';
import { followApi } from '@/lib/api';
import toast from 'react-hot-toast';
import VerifiedSellerBadge from '@/components/verification/VerifiedSellerBadge';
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
    created_at?: string;
    joined_date?: string;
    member_since?: string;
    rating?: number;
    phone?: string;
    is_verified?: boolean;
  };
  size?: 'sm' | 'md' | 'lg';
  showHoverEffect?: boolean;
  className?: string;
  showFollowButton?: boolean;
  showJoinedDate?: boolean;
  showPhone?: boolean;
  showLocation?: boolean;
}

function formatDate(dateString?: string): string {
  if (!dateString) return 'Recently';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const now = new Date();
  // Cap at current date to prevent future dates
  const safeDate = date > now ? now : date;
  return safeDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatFollowers(count?: number): string {
  if (!count || count === 0) return '0 followers';
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M followers`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}K followers`;
  }
  return `${count.toLocaleString()} follower${count === 1 ? '' : 's'}`;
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
  
  const image = imageSources.find(img => img && typeof img === 'string' && img.trim() !== '');
  if (!image) return null;
  
  if (image.startsWith('http://') || image.startsWith('https://')) {
    return image;
  }
  if (image.startsWith('/storage/')) {
    return `${BACKEND_URL}${image}`;
  }
  return `${BACKEND_URL}/storage/${image}`;
}

function VerifiedBadge({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizes = {
    sm: 14,
    md: 16,
    lg: 18,
  };
  
  return (
    <svg
      width={sizes[size]}
      height={sizes[size]}
      viewBox="0 0 24 24"
      fill="none"
      className="flex-shrink-0"
    >
      <path
        d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"
        fill="#1d9bf0"
      />
    </svg>
  );
}

function StarRating({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const sizes = { sm: 12, md: 14 };
  const fullStars = Math.floor(rating);
  
  return (
    <div className="flex items-center gap-0.5">
      {[...Array(5)].map((_, i) => (
        <svg
          key={i}
          width={sizes[size]}
          height={sizes[size]}
          viewBox="0 0 24 24"
          className={i < fullStars ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300 fill-gray-300'}
        >
          <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
        </svg>
      ))}
      <span className="text-xs text-gray-500 ml-1">{rating.toFixed(1)}</span>
    </div>
  );
}

function SellerInitials({ name, size = 45 }: { name: string; size?: number }) {
  const initials = name
    .split(' ')
    .map(n => n[0])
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
  className = ''
}: SellerProfileCardProps) {
  const { user, isAuthenticated } = useAuthStore();
  const [isFollowing, setIsFollowing] = useState(seller.is_following || false);
  const [followersCount, setFollowersCount] = useState(seller.followers_count || 0);
  const [isLoading, setIsLoading] = useState(false);
  const [imgError, setImgError] = useState(false);
  const followRequestSeq = useRef(0);
  
  const sellerAny = seller as any;
  const sellerId = seller.id != null && seller.id !== '' ? String(seller.id) : null;
  const currentUserId = user?.id != null ? String(user.id) : null;
  const isOwnProfile = currentUserId !== null && sellerId !== null && currentUserId === sellerId;
  const profileImage = getProfileImage(seller);
  const joinedDate = sellerAny.joined_date || formatDate(sellerAny.created_at || sellerAny.member_since);
  
  const sizes = {
    sm: { image: 36, name: 13, title: 12, date: 10 },
    md: { image: 45, name: 15, title: 14, date: 12 },
    lg: { image: 56, name: 16, title: 15, date: 13 },
  };
  
  const currentSizes = sizes[size];

  const fetchFollowState = useCallback(async () => {
    if (!sellerId || isOwnProfile) return;
    const seqAtStart = followRequestSeq.current;
    try {
      const res = await followApi.getUserStats(sellerId);
      if (seqAtStart !== followRequestSeq.current) return;
      const data = (res as any)?.data as any;
      if (data) {
        if (typeof data.followers_count === 'number') setFollowersCount(data.followers_count);
        if (typeof data.is_following === 'boolean') setIsFollowing(data.is_following);
      }
    } catch {
      // Follow stats fetch failed — keep default state
    }
  }, [sellerId, isOwnProfile]);

  useEffect(() => {
    fetchFollowState();
  }, [fetchFollowState]);

  const handleFollow = async () => {
    if (isLoading) return;
    if (!isAuthenticated) {
      toast.error('Please login to follow sellers');
      return;
    }
    if (!sellerId) {
      toast.error('Invalid seller');
      return;
    }
    if (isOwnProfile) {
      toast.error("You can't follow yourself");
      return;
    }

    const previousState = isFollowing;
    const previousCount = followersCount;
    const nextState = !isFollowing;
    const seq = ++followRequestSeq.current;

    // Instant UI feedback (no waiting spinner)
    setIsFollowing(nextState);
    setFollowersCount((c) => (nextState ? c + 1 : Math.max(0, c - 1)));
    setIsLoading(true);

    try {
      const res = await followApi.toggleFollow(sellerId);
      const resultData = (res as any)?.data as any;
      const status = resultData?.status;

      if (status === 'followed' || status === 'unfollowed') {
        const followed = status === 'followed';
        setIsFollowing(followed);
        if (typeof resultData?.followers_count === 'number') {
          setFollowersCount(resultData.followers_count);
        }

        // Sync authoritative count/state in background (source of truth)
        void (async () => {
          try {
            const statsRes = await followApi.getUserStats(sellerId);
            if (seq !== followRequestSeq.current) return; // ignore stale response
            const stats = (statsRes as any)?.data as any;
            if (stats && typeof stats.followers_count === 'number') {
              setFollowersCount(stats.followers_count);
            }
            if (typeof stats?.is_following === 'boolean') {
              setIsFollowing(stats.is_following);
            }
          } catch {
            // keep optimistic/response state if stats refresh fails
          }
        })();

        toast.success(followed ? `Following ${formatSellerName(seller)}` : `Unfollowed ${formatSellerName(seller)}`);
      } else {
        setIsFollowing(previousState);
        setFollowersCount(previousCount);
        const errMsg = (res as any)?.error?.message || resultData?.message || 'Failed to update follow status';
        toast.error(errMsg);
      }
    } catch {
      setIsFollowing(previousState);
      setFollowersCount(previousCount);
      toast.error('Failed to update follow status');
    } finally {
      if (seq === followRequestSeq.current) setIsLoading(false);
    }
  };

  return (
    <div
      className={`
        bg-white rounded-xl border border-gray-100 p-3 sm:p-4
        ${showHoverEffect ? 'hover:shadow-md transition-shadow duration-200' : ''}
        ${className}
      `}
    >
      <div className="flex items-start gap-2 sm:gap-3">
        {/* Profile Image with decorative gradient border ring */}
        {sellerId ? (
          <Link
            href={`/seller/${sellerId}`}
            className="relative flex-shrink-0 rounded-full p-[2px] bg-gradient-to-br from-primary-500 via-primary-400 to-primary-600 shadow-sm transition-shadow hover:shadow-md"
            style={{ width: currentSizes.image, height: currentSizes.image }}
            aria-label={`View ${formatSellerName(seller) || 'seller'}'s profile`}
          >
            <div className="relative w-full h-full rounded-full overflow-hidden bg-white ring-1 ring-white/80">
              {profileImage && !imgError ? (
                <Image
                  src={profileImage}
                  alt={formatSellerName(seller)}
                  fill
                  sizes="56px"
                  className="rounded-full object-cover"
                  onError={() => setImgError(true)}
                />
              ) : null}
              {(!profileImage || imgError) && (
                <SellerInitials name={getUserInitials(seller) || 'U'} size={currentSizes.image - 4} />
              )}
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
                  alt={formatSellerName(seller)}
                  fill
                  sizes="56px"
                  className="rounded-full object-cover"
                  onError={() => setImgError(true)}
                />
              ) : null}
              {(!profileImage || imgError) && (
                <SellerInitials name={getUserInitials(seller) || 'U'} size={currentSizes.image - 4} />
              )}
            </div>
          </div>
        )}
        
        {/* Right side - Name and Follow button */}
        <div className="flex-1 min-w-0">
          {/* Line 1: Name + Follow Button (same row) */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {sellerId ? (
                <Link
                  href={`/seller/${sellerId}`}
                  className="font-bold text-dark truncate hover:text-primary-600 hover:underline"
                  style={{ fontSize: currentSizes.name }}
                >
                  {formatSellerName(seller) || 'Unknown Seller'}
                </Link>
              ) : (
                <span
                  className="font-bold text-dark truncate"
                  style={{ fontSize: currentSizes.name }}
                >
                  {formatSellerName(seller) || 'Unknown Seller'}
                </span>
              )}
              {((seller as any).is_verified_seller || seller.verified) && <VerifiedSellerBadge size={size === 'sm' ? 'sm' : 'md'} />}

            </div>
            
            {/* Follow Button - inline with name */}
            {showFollowButton && sellerId && !isOwnProfile && (
              <button
                onClick={handleFollow}
                className={`
                  flex items-center gap-1 px-2.5 py-1 rounded-[7px] text-[11px] font-bold transition-all duration-200 shadow-sm hover:shadow-md flex-shrink-0 cursor-pointer
                  ${isFollowing 
                    ? 'bg-accent-600 text-white border border-accent-600 hover:bg-red-500 hover:border-red-500 group' 
                    : 'bg-gray-100 text-gray-700 hover:bg-accent-600 hover:text-white border border-gray-300'
                  }
                `}
              >
                {isFollowing ? (
                  <>
                    <UserMinus className="w-2.5 h-2.5 group-hover:block hidden" />
                    <CheckCircle className="w-2.5 h-2.5 block group-hover:hidden" />
                    <span className="group-hover:hidden">Following</span>
                    <span className="hidden group-hover:inline">Unfollow</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-2.5 h-2.5" />
                    <span>Follow</span>
                  </>
                )}
              </button>
            )}
          </div>
          
          {/* Line 2: Followers count */}
          <div className="flex items-center gap-x-3 gap-y-1 mt-0.5">
            <span className="text-xs text-gray-500">
              {followersCount > 0 ? formatFollowers(followersCount) : '0 followers'}
            </span>
          </div>
          
          {/* Rating (if available) */}
          {(seller as any).rating !== undefined && (seller as any).rating > 0 && (
            <div className="mt-1">
              <StarRating rating={(seller as any).rating} size={size === 'lg' ? 'md' : 'sm'} />
            </div>
          )}
          
          {/* Joined Date with Location */}
          {showJoinedDate && (
            <div className="text-xs text-gray-400 mt-1">
              {seller.location && <span>{seller.location}</span>}
              {seller.location && <span className="mx-1">·</span>}
              <span>Joined {joinedDate}</span>
            </div>
          )}
          
          {/* Location */}
          {showLocation && seller.location && (
            <div className="text-xs text-gray-500 mt-1 flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {seller.location}
            </div>
          )}
          
          {/* Phone */}
          {showPhone && seller.phone && (
            <div className="text-xs text-gray-500 mt-1 flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
              {seller.phone}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
