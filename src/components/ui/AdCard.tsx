'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { Ad } from '@/types';
import { formatPrice } from '@/lib/utils';
import { getAdCardImage } from '@/lib/image';
import { memo, useEffect, useState } from 'react';
import { subscribeWatermark } from '@/lib/image';
import { SafeImage } from './SafeImage';
import { formatAdLocation } from '@/lib/location';
import VerifiedSellerBadge, { TopSellerBadge, NewSellerBadge } from '@/components/verification/VerifiedSellerBadge';

interface AdCardProps {
  ad: Ad;
  priority?: boolean;
}

function AdCardComponent({ ad, priority = false }: AdCardProps) {
  const fallbackImage = 'https://placehold.co/400x300/e2e8f0/94a3b8?text=No+Image';
  const [, forceRender] = useState(0);

  useEffect(() => subscribeWatermark(() => forceRender(n => n + 1)), []);

  if (!ad || typeof ad !== 'object') {
    if (process.env.NODE_ENV === 'development') {
      console.warn('[AdCard] Received invalid ad object — skipping:', ad);
    }
    return null;
  }

  if (!ad.id) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('[AdCard] Ad missing `id` — skipping:', ad);
    }
    return null;
  }

  // Prefer the medium derivative (aspect-ratio preserved, display-sized) via
  // getAdCardImage; fall back to original/thumbnail for images lacking medium_url.
  // width/height are the ORIGINAL dimensions (same aspect ratio as the medium).
  const cardImage = getAdCardImage(ad);
  const imageUrl = cardImage?.url || fallbackImage;
  const imgWidth = cardImage?.width;
  const imgHeight = cardImage?.height;
  const hasDims = !!(imgWidth && imgHeight);
  // Constrained (dims known): SafeImage reserves the aspect ratio and fills the
  // box with object-contain (no crop). Without dims: keep the previous natural
  // h-auto behaviour so legacy images without dimensions still render full-width.
  const imageClassName = hasDims
    ? "block group-hover:scale-[1.02]"
    : "w-full h-auto block transition-all duration-300 group-hover:scale-[1.02]";

  const safeTitle = ad.title || 'Ad listing';
  const safeId = ad.id;
  const safeSlug = ad.slug && ad.slug !== 'undefined' ? ad.slug : `ad-${safeId}`;
  const safeHref = `/ad/${encodeURIComponent(safeSlug)}`;

  const getLocationDisplay = () => formatAdLocation(ad as any);

  const description = (ad as any).short_description || (ad.description ? ad.description.substring(0, 120) : '');

  const sellerUser = (ad as any).user;
  const isVerifiedSeller = typeof sellerUser?.is_verified_seller === 'boolean'
    ? !!sellerUser.is_verified_seller
    : !!sellerUser?.is_verified;
  const isTopSeller = !!sellerUser?.is_top_seller;
  const reviewsCount = sellerUser?.reviews_count ?? sellerUser?.review_count;
  const createdAt = sellerUser?.created_at;
  const isNewSeller = typeof sellerUser?.is_new_seller === 'boolean'
    ? sellerUser.is_new_seller
    : (
        reviewsCount !== undefined && reviewsCount !== null && Number(reviewsCount) === 0 &&
        typeof createdAt === 'string' && createdAt.length > 0 &&
        (Date.now() - new Date(createdAt).getTime()) <= 30 * 24 * 60 * 60 * 1000
      );

  return (
    <Link
      href={safeHref}
      className="flex flex-col bg-white rounded-[5px] overflow-hidden border border-gray-200/70 hover:border-gray-300 hover:shadow-lg transition-all duration-200 group"
    >
      <div className="relative w-full overflow-hidden bg-gray-100 rounded-t-[5px] leading-[0]">
        <SafeImage
          src={imageUrl || fallbackImage}
          alt={safeTitle}
          className={imageClassName}
          containerClassName="w-full"
          loading={priority ? 'eager' : 'lazy'}
          objectFit="contain"
          width={imgWidth}
          height={imgHeight}
        />
        {(isTopSeller || isNewSeller) && (
          <div className="absolute top-1.5 left-1.5 z-10 flex flex-col items-start gap-1 max-w-[calc(100%-3.5rem)]">
            {isTopSeller && <TopSellerBadge size="sm" />}
            {isNewSeller && <NewSellerBadge size="sm" />}
          </div>
        )}
        {isVerifiedSeller && (
          <div className="absolute top-1.5 right-1.5 z-10">
            <VerifiedSellerBadge size="sm" />
          </div>
        )}
      </div>
      <div className="flex-1 p-2.5">
        <div className="flex items-center justify-between flex-wrap gap-1 mb-1">
          <p className="text-[16px] sm:text-[17px] font-bold text-primary-600 leading-tight whitespace-nowrap">
            {formatPrice(ad.price, ad.currency)}
          </p>
          {ad.negotiable && (
            <span className="text-[10px] font-medium text-emerald-600 bg-emerald-50 border border-emerald-200/50 px-1.5 py-0.5 rounded-[4px] whitespace-nowrap">
              Negotiable
            </span>
          )}
        </div>
        <h3 className="text-[13px] sm:text-[14px] font-medium text-gray-900 leading-[1.35] line-clamp-2 min-h-[2.7em]">
          {safeTitle}
        </h3>
        {description && (
          <p className="text-[11px] sm:text-[12px] font-normal text-gray-500 leading-relaxed line-clamp-2 mt-0.5">
            {description}
          </p>
        )}
        <div className="flex items-center gap-1 mt-1.5">
          {getLocationDisplay() && (
            <div className="flex items-center gap-1 text-[11px] sm:text-[12px] font-normal text-gray-400 min-w-0">
              <MapPin className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{getLocationDisplay()}</span>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

const AdCard = memo(AdCardComponent, (prevProps, nextProps) => {
  if (!prevProps.ad || !nextProps.ad) return false;
  const pa = prevProps.ad as any;
  const na = nextProps.ad as any;
  if (prevProps.ad.id !== nextProps.ad.id) return false;
  if (prevProps.priority !== nextProps.priority) return false;
  if (pa.is_featured !== na.is_featured) return false;
  if (prevProps.ad.status !== nextProps.ad.status) return false;
  if (prevProps.ad.price !== nextProps.ad.price) return false;
  if (prevProps.ad.title !== nextProps.ad.title) return false;
  // Re-render when the card image (medium URL + original dims) changes.
  const prevCard = getAdCardImage(prevProps.ad);
  const nextCard = getAdCardImage(nextProps.ad);
  if ((prevCard?.url ?? null) !== (nextCard?.url ?? null)) return false;
  if (prevCard?.width !== nextCard?.width || prevCard?.height !== nextCard?.height) return false;
  return true;
});

AdCard.displayName = 'AdCard';

export default AdCard;
