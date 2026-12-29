'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { Ad } from '@/types';
import { formatPrice } from '@/lib/utils';
import { getAdCardImage } from '@/lib/image';
import { memo, useEffect, useState } from 'react';
import { subscribeWatermark } from '@/lib/image';
import { SafeImage } from './SafeImage';
import VerifiedSellerBadge from '@/components/verification/VerifiedSellerBadge';
import { formatSellerName } from '@/lib/name-format';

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

  const getLocationDisplay = () => {
    const stateName = ad.state || (typeof ad.location === 'object' ? ad.location?.name : ad.location) || '';
    if (stateName && ad.lga) return `${stateName}, ${ad.lga}`;
    return '';
  };

  const description = (ad as any).short_description || (ad.description ? ad.description.substring(0, 120) : '');

  return (
    <Link
      href={safeHref}
      className="flex flex-col bg-white rounded-xl overflow-hidden border border-gray-200/70 hover:border-gray-300 hover:shadow-lg transition-all duration-200 group"
    >
      <div className="relative w-full overflow-hidden bg-gray-100 rounded-t-xl leading-[0]">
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
        {(ad as any).user?.is_verified && (
          <div className="absolute top-1.5 right-1.5 z-10">
            <VerifiedSellerBadge size="sm" />
          </div>
        )}
      </div>
      <div className="flex-1 p-2.5">
        <div className="flex items-center justify-between flex-wrap gap-0.5 mb-1">
          <p className="text-sm font-bold text-primary-600 leading-tight">
            {formatPrice(ad.price, ad.currency)}
          </p>
          {ad.negotiable && (
            <span className="text-[10px] font-medium text-emerald-600 bg-emerald-50 border border-emerald-200/50 px-1.5 py-0.5 rounded-[4px] whitespace-nowrap">
              Negotiable
            </span>
          )}
        </div>
        <h3 className="font-medium text-gray-900 text-xs leading-snug line-clamp-2">
          {safeTitle}
        </h3>
        {description && (
          <p className="text-[11px] text-gray-500 leading-relaxed line-clamp-2 mt-0.5">
            {description}
          </p>
        )}
        <div className="flex items-center justify-between gap-1 mt-1.5">
          {getLocationDisplay() && (
            <div className="flex items-center gap-1 text-[11px] text-gray-400 min-w-0">
              <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
              <span className="truncate">{getLocationDisplay()}</span>
            </div>
          )}
          {ad.user?.name && (
            <div className="flex items-center gap-1 text-[11px] text-gray-500 min-w-0">
              {(ad as any).user?.is_verified && (
                <VerifiedSellerBadge size="sm" />
              )}
              <span className="truncate">{formatSellerName(ad.user)}</span>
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
