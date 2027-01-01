'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, UserPlus, UserMinus } from 'lucide-react';
import { followApi } from '@/lib/api';
import { showFollowPopup } from '@/components/ui/followPopup';
import { useAuthStore } from '@/lib/store';

export interface FollowButtonProps {
  userId: string | number | null | undefined;
  isFollowing: boolean;
  followersCount: number;
  onChange: (next: { isFollowing: boolean; followersCount: number }) => void;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  stopPropagation?: boolean;
}

export default function FollowButton({
  userId,
  isFollowing,
  followersCount,
  onChange,
  size = 'sm',
  fullWidth = false,
  className = '',
  stopPropagation = false,
}: FollowButtonProps) {
  const { user, isAuthenticated } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const reqSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const sellerId = userId != null && String(userId) !== '' ? String(userId) : null;
  const currentUserId = user?.id != null ? String(user.id) : null;
  const isOwnProfile = !!sellerId && !!currentUserId && sellerId === currentUserId;

  if (isOwnProfile) return null;

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation();
    if (loading) return;

    if (!isAuthenticated) {
      showFollowPopup('auth');
      return;
    }
    if (!sellerId) {
      showFollowPopup('follow-error');
      return;
    }

    const prevFollowing = isFollowing;
    const prevCount = followersCount;
    const nextFollowing = !isFollowing;
    const seq = ++reqSeq.current;

    setLoading(true);
    onChange({
      isFollowing: nextFollowing,
      followersCount: nextFollowing ? followersCount + 1 : Math.max(0, followersCount - 1),
    });

    try {
      const res = await followApi.toggleFollow(sellerId);
      if (seq !== reqSeq.current) return;

      const resultData = (res as any)?.data as any;
      const status = resultData?.status;

      if (status === 'followed' || status === 'unfollowed') {
        const followed = status === 'followed';
        const nextCount =
          typeof resultData?.followers_count === 'number'
            ? resultData.followers_count
            : followed
              ? prevCount + 1
              : Math.max(0, prevCount - 1);

        onChange({ isFollowing: followed, followersCount: nextCount });

        showFollowPopup(followed ? 'follow-success' : 'unfollow-success');

        // Background authoritative sync (keeps count/status accurate without blocking UI)
        void (async () => {
          try {
            const statsRes = await followApi.getUserStats(sellerId);
            if (seq !== reqSeq.current || !mounted.current) return;
            const stats = (statsRes as any)?.data as any;
            if (stats && typeof stats.followers_count === 'number') {
              onChange({
                isFollowing: typeof stats.is_following === 'boolean' ? stats.is_following : followed,
                followersCount: stats.followers_count,
              });
            }
          } catch {
            // keep confirmed response state
          }
        })();
      } else {
        onChange({ isFollowing: prevFollowing, followersCount: prevCount });
        showFollowPopup(prevFollowing ? 'unfollow-error' : 'follow-error');
      }
    } catch {
      if (seq !== reqSeq.current) return;
      onChange({ isFollowing: prevFollowing, followersCount: prevCount });
      showFollowPopup(prevFollowing ? 'unfollow-error' : 'follow-error');
    } finally {
      if (seq === reqSeq.current && mounted.current) setLoading(false);
    }
  };

  const showUnfollow = isFollowing && isHovered && !loading;

  const base =
    'inline-flex items-center justify-center gap-2 rounded-lg border font-semibold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed motion-reduce:transition-none';

  const sizeClasses =
    size === 'md'
      ? 'min-h-[42px] px-4 py-2 text-sm'
      : 'min-h-[32px] px-3 py-1.5 text-[12px]';

  const widthClass = fullWidth ? 'w-full' : '';

  const stateClasses = showUnfollow
    ? 'border-red-200 bg-red-50 text-red-600 hover:bg-red-100'
    : isFollowing
      ? 'border-primary-200 bg-primary-50 text-primary-700 hover:border-primary-300 hover:bg-primary-100'
      : 'border-primary-600 bg-primary-600 text-white hover:bg-primary-700 hover:border-primary-700 shadow-sm';

  const label = loading
    ? isFollowing
      ? 'Updating...'
      : 'Following...'
    : showUnfollow
      ? 'Unfollow'
      : isFollowing
        ? 'Following'
        : 'Follow';

  const Icon = loading
    ? Loader2
    : showUnfollow
      ? UserMinus
      : isFollowing
        ? Check
        : UserPlus;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={loading}
      aria-pressed={isFollowing}
      aria-label={showUnfollow ? 'Unfollow seller' : isFollowing ? 'Following seller' : 'Follow seller'}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onBlur={() => setIsHovered(false)}
      className={`${base} ${sizeClasses} ${widthClass} ${stateClasses} ${loading ? 'opacity-80' : 'active:scale-[0.98]'} ${className}`}
    >
      <Icon className={`${size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5'} ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

