'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { X, Loader2, Info } from 'lucide-react';
import { useAuthStore } from '@/lib/store';
import { sellerReviewsApi } from '@/lib/api';
import { BACKEND_URL } from '@/lib/config';
import { formatSellerName, getUserInitials } from '@/lib/name-format';

interface RateSellerModalProps {
  seller: {
    id: number | string;
    name: string;
    review_display_name?: string | null;
    avatar?: string | null;
    full_avatar_url?: string | null;
    google_avatar?: string | null;
    facebook_avatar?: string | null;
    is_verified_seller?: boolean;
    is_top_seller?: boolean;
  };
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (summary?: { average_rating: number; total_reviews: number; my_rating?: number }) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

function getProfileImage(seller: RateSellerModalProps['seller']): string | null {
  const s: any = seller;
  const sources = [s.full_avatar_url, s.avatar_url, s.profile_image, s.avatar, s.google_avatar, s.facebook_avatar];
  const img = sources.find((v) => v && typeof v === 'string' && v.trim() !== '');
  if (!img) return null;
  if (img.startsWith('http://') || img.startsWith('https://')) return img;
  if (img.startsWith('/storage/')) return `${BACKEND_URL}${img}`;
  return `${BACKEND_URL}/storage/${img}`;
}

function Star({ filled, onClick, onEnter, onLeave, disabled }: { filled: boolean; onClick: () => void; onEnter: () => void; onLeave: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      disabled={disabled}
      className={`p-1 transition-transform ${disabled ? 'cursor-not-allowed opacity-60' : 'hover:scale-110 active:scale-95'}`}
      aria-label="rate star"
    >
      <svg width="38" height="38" viewBox="0 0 24 24" className={filled ? 'text-rating-star' : 'text-rating-empty'} aria-hidden="true">
        <path
          d="M12 2.8l2.95 5.98 6.6.96-4.78 4.66 1.13 6.58L12 17.87 6.1 20.98l1.13-6.58L2.45 9.74l6.6-.96L12 2.8z"
          fill={filled ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

export default function RateSellerModal({ seller, isOpen, onClose, onSuccess }: RateSellerModalProps) {
  const { user, isAuthenticated } = useAuthStore();
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [canRate, setCanRate] = useState<boolean | null>(null);
  const [eligibilityReason, setEligibilityReason] = useState('');
  const [existingReview, setExistingReview] = useState<any>(null);
  const [success, setSuccess] = useState<{ average_rating: number; total_reviews: number } | null>(null);
  const [imgError, setImgError] = useState(false);

  const sellerId = Number(seller.id);
  const displayName = formatSellerName(seller as any) || 'Seller';
  const avatar = getProfileImage(seller);

  useEffect(() => {
    if (!isOpen) return;
    setRating(0);
    setHoverRating(0);
    setError('');
    setCanRate(null);
    setEligibilityReason('');
    setExistingReview(null);
    setSuccess(null);
    setImgError(false);

    const check = async () => {
      if (!isAuthenticated || !user) {
        setCanRate(false);
        setEligibilityReason('Please log in to rate this seller.');
        return;
      }
      if (Number(user.id) === sellerId) {
        setCanRate(false);
        setEligibilityReason('You cannot rate yourself.');
        return;
      }
      try {
        const eligibility = await sellerReviewsApi.canReview(sellerId);
        const data = (eligibility.data as any)?.data;
        const allowed = !!data?.can_review;
        setCanRate(allowed);
        setEligibilityReason(allowed ? '' : (data?.reason || 'You cannot rate this seller right now.'));
        // fetch existing review (may exist) so we can update instead of duplicate
        try {
          const mine = await sellerReviewsApi.getMyReview(sellerId);
          const existing = (mine.data as any)?.data;
          if (existing) {
            setExistingReview(existing);
            setRating(Number(existing.rating) || 0);
            // allow updating even if can_review was false due to "already reviewed" messaging
            setCanRate(true);
            setEligibilityReason('');
          }
        } catch {
          // no existing review
        }
      } catch (err: any) {
        setCanRate(false);
        if (err?.response?.status === 401) setEligibilityReason('Session expired. Please log in again.');
        else setEligibilityReason(err?.response?.data?.message || 'Unable to check rating eligibility. Please try again.');
      }
    };
    check();
  }, [isOpen, sellerId, isAuthenticated, user]);

  if (!isOpen) return null;

  const activeRating = hoverRating || rating;

  const handleSubmit = async () => {
    if (rating < 1 || rating > 5) {
      setError('Please select a rating.');
      return;
    }
    if (!isAuthenticated || !user) {
      setError('Please log in to rate this seller.');
      return;
    }
    if (Number(user.id) === sellerId) {
      setError('You cannot rate yourself.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      if (existingReview) {
        await sellerReviewsApi.updateReview(existingReview.id, { rating });
      } else {
        await sellerReviewsApi.submitReview(sellerId, { rating });
      }
      // authoritative summary
      const profileRes = await sellerReviewsApi.getSellerProfile(sellerId);
      const payload = (profileRes.data as any)?.data ?? profileRes.data;
      const summary = {
        average_rating: Number(payload?.rating?.average_rating ?? 0),
        total_reviews: Number(payload?.rating?.total_reviews ?? 0),
      };
      const result = { ...summary, my_rating: rating };
      setSuccess(summary);
      onSuccess?.(result);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'Failed to submit rating. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-[rgba(16,24,40,0.45)]" onClick={isSubmitting ? undefined : onClose} />
      <div className="relative w-full sm:max-w-[560px] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-gray-100 overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-gray-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-start gap-3 pr-8">
            <div className="w-11 h-11 rounded-full bg-primary-50 border border-primary-100 flex items-center justify-center flex-shrink-0">
              <svg width="22" height="22" viewBox="0 0 24 24" className="text-primary-600 fill-primary-600" aria-hidden="true">
                <path d="M12 2.8l2.95 5.98 6.6.96-4.78 4.66 1.13 6.58L12 17.87 6.1 20.98l1.13-6.58L2.45 9.74l6.6-.96L12 2.8z" />
              </svg>
            </div>
            <div>
              <h2 className="text-[24px] leading-tight font-bold text-ink-primary">Rate Seller</h2>
              <p className="mt-1 text-sm text-ink-secondary">Your rating helps other buyers make better decisions.</p>
            </div>
          </div>
        </div>

        {success ? (
          <div className="px-6 py-8 text-center">
            <div className="relative mx-auto w-20 h-20 mb-5">
              <div className="absolute inset-0 rounded-full bg-primary-100 animate-ping opacity-30" />
              <div className="absolute -inset-2 rounded-full bg-primary-50" />
              <div className="relative w-20 h-20 rounded-full bg-primary-500 flex items-center justify-center shadow-sm">
                <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M20 7L9.5 17.5 4 12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
            <h3 className="text-[28px] font-bold text-ink-primary">Rating Submitted!</h3>
            <p className="mt-2 text-sm text-ink-secondary max-w-sm mx-auto">Thank you for helping build a safer, more trusted marketplace on iList.</p>

            <div className="mt-6 mx-auto max-w-sm rounded-xl border border-gray-100 bg-surface-soft p-4 text-left">
              <div className="flex items-center gap-3">
                <div className="relative w-11 h-11 rounded-full overflow-hidden bg-primary-100 flex-shrink-0">
                  {avatar && !imgError ? (
                    <Image src={avatar} alt={displayName} fill sizes="44px" className="object-cover" onError={() => setImgError(true)} />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-primary-700 font-semibold text-sm">{getUserInitials(seller as any) || 'U'}</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-primary truncate" title={displayName}>{displayName}</p>
                  <div className="mt-1 flex items-center gap-1.5 text-sm text-ink-secondary">
                    <svg width="15" height="15" viewBox="0 0 24 24" className="text-rating-star fill-rating-star flex-shrink-0" aria-hidden="true"><path d="M12 2.8l2.95 5.98 6.6.96-4.78 4.66 1.13 6.58L12 17.87 6.1 20.98l1.13-6.58L2.45 9.74l6.6-.96L12 2.8z" /></svg>
                    <span className="font-medium text-ink-primary">{Number(success.average_rating || 0).toFixed(1)}</span>
                    <span className="text-gray-300">•</span>
                    <span>{success.total_reviews.toLocaleString()} review{success.total_reviews === 1 ? '' : 's'}</span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full inline-flex items-center justify-center rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-semibold text-[15px] px-6 py-3 transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500/30"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="px-6 py-5">
              {/* Seller info */}
              <div className="flex items-center gap-3 pb-5 border-b border-gray-100">
                <div className="relative w-12 h-12 rounded-full overflow-hidden bg-primary-100 flex-shrink-0">
                  {avatar && !imgError ? (
                    <Image src={avatar} alt={displayName} fill sizes="48px" className="object-cover" onError={() => setImgError(true)} />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-primary-700 font-semibold">{getUserInitials(seller as any) || 'U'}</div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-ink-primary truncate" title={displayName}>{displayName}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {seller.is_verified_seller && (
                      <span className="inline-flex items-center gap-1 rounded-[3px] border border-sky-200 bg-sky-50 text-sky-700 px-2 py-0.5 text-[10px] font-semibold">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2.5l7 2.8v5.2c0 4.6-2.9 8.7-7 10.5-4.1-1.8-7-5.9-7-10.5V5.3l7-2.8z" fill="#0ea5e9" /><path d="M9.2 12.2l1.8 1.8 3.8-4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        Verified Seller
                      </span>
                    )}
                    {seller.is_top_seller && (
                      <span className="inline-flex items-center gap-1 rounded-[3px] border border-amber-200 bg-amber-50 text-amber-800 px-2 py-0.5 text-[10px] font-semibold">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="9" r="5.5" fill="#f59e0b" /><path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5" fill="#d97706" /><path d="M12 6.7l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 8.8l2-.3.9-1.8z" fill="#fff" /></svg>
                        TOP SELLER
                      </span>
                    )}
                    {!seller.is_verified_seller && !seller.is_top_seller && (
                      <span className="text-xs text-ink-muted">Share your experience with this seller</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Rating interaction */}
              <div className="pt-5">
                <p className="text-sm font-medium text-ink-primary mb-3">How would you rate this seller?</p>
                <div className="flex items-center gap-1" onMouseLeave={() => setHoverRating(0)}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      filled={star <= activeRating}
                      onClick={() => { setRating(star); setError(''); }}
                      onEnter={() => setHoverRating(star)}
                      onLeave={() => {}}
                      disabled={isSubmitting || canRate === false}
                    />
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="text-sm text-ink-secondary">
                    <span className="font-semibold text-ink-primary">{(activeRating || 0).toFixed(1)} / 5</span>
                    <span className="mx-2 text-gray-300">·</span>
                    <span>{activeRating ? RATING_LABELS[activeRating] : 'Select a rating'}</span>
                  </p>
                  {existingReview && (
                    <span className="text-xs text-primary-700 bg-primary-50 border border-primary-100 px-2 py-1 rounded-full">Updating your rating</span>
                  )}
                </div>
              </div>

              {/* Info box */}
              <div className="mt-5 rounded-xl border border-primary-100 bg-primary-50/70 px-4 py-3 flex gap-3">
                <div className="mt-0.5 text-primary-600 flex-shrink-0">
                  <Info className="w-4 h-4" />
                </div>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  A higher rating helps build trust in the seller and supports a safer marketplace for everyone.
                </p>
              </div>

              {canRate === false && eligibilityReason && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  {eligibilityReason}
                </div>
              )}

              {error && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-100 bg-white flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-semibold text-ink-primary hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting || rating < 1 || canRate === false}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary-500/30 min-w-[150px]"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {isSubmitting ? 'Submitting...' : (existingReview ? 'Update Rating' : 'Submit Rating')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
