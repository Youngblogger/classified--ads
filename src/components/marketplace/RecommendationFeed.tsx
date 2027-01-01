'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { MapPin, Sparkles, ChevronRight, ShoppingBag, ChevronLeft } from 'lucide-react';
import { useRecommendations } from '@/hooks/useAds';
import { getAdMainImage } from '@/lib/image';
import VerifiedSellerBadge, { TopSellerBadge, NewSellerBadge } from '@/components/verification/VerifiedSellerBadge';

const fallbackImage = '/fallback-category.svg';

function formatPrice(price: number): string {
  const numPrice = typeof price === 'number' ? price : Number(price);
  if (isNaN(numPrice)) return '₦0';
  return '₦' + numPrice.toLocaleString('en-US');
}

function RecommendCard({ item }: { item: any }) {
  const rawImageUrl = getAdMainImage(item);
  const imageUrl = (!rawImageUrl || rawImageUrl.includes('undefined') || rawImageUrl.includes('null')) ? fallbackImage : rawImageUrl;
  const isFeatured = !!(item.is_featured || item.featured);

  const sellerUser = item?.user || null;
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

  const locationStr = item.state || (typeof item.location === 'object' ? item.location?.name : item.location) || '';
  const categoryStr = item.category_name || (typeof item.category === 'object' ? item.category?.name : item.category) || item.category_slug || '';

  return (
    <Link
      href={`/ad/${encodeURIComponent(item.slug || `ad-${item.id}`)}`}
      className="group flex-shrink-0 w-[105px] sm:w-[150px] snap-start bg-white rounded-[7px] border border-gray-100 hover:border-primary-200 hover:shadow-lg hover:shadow-primary-500/5 transition-all duration-300 overflow-hidden"
    >
      <div className="relative h-[95px] sm:h-[140px] overflow-hidden bg-gray-50">
        <Image
          src={imageUrl}
          alt={item.title || 'Ad'}
          fill
          className="object-cover group-hover:scale-110 transition-transform duration-500"
          sizes="(max-width: 640px) 105px, 150px"
          loading="lazy"
          onError={(e) => { (e.target as HTMLImageElement).src = fallbackImage; }}
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" />
        <div className="absolute top-2 left-2 z-10 flex flex-col items-start gap-1 max-w-[calc(100%-3.5rem)]">
          {isFeatured && (
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 bg-gradient-to-r from-blue-500 to-blue-600 text-white text-[9px] font-bold rounded-full shadow-sm">
              <Sparkles className="w-2.5 h-2.5" />
              Featured
            </span>
          )}
          {isTopSeller && <TopSellerBadge size="sm" />}
          {isNewSeller && <NewSellerBadge size="sm" />}
        </div>
        {isVerifiedSeller && (
          <div className="absolute top-2 right-2 z-10">
            <VerifiedSellerBadge size="sm" />
          </div>
        )}
        <div className="absolute bottom-2 right-2">
          <div className="px-2 py-0.5 bg-white/95 backdrop-blur-sm rounded-[5px] text-[13px] sm:text-[15px] font-bold text-primary-600 shadow-sm whitespace-nowrap leading-tight">
            {formatPrice(item.price)}
          </div>
        </div>
      </div>
      <div className="px-2.5 py-2">
        <h3 className="text-[12px] sm:text-[13px] font-medium text-gray-900 line-clamp-2 leading-[1.35] min-h-[2.7em]">
          {item.title || 'Ad listing'}
        </h3>
        <div className="flex items-center gap-1 mt-1 text-[10px] sm:text-[11px] font-normal text-gray-500 min-w-0">
          <MapPin className="w-2.5 h-2.5 flex-shrink-0 text-gray-400" />
          <span className="truncate">{locationStr || 'Nigeria'}</span>
        </div>
      </div>
    </Link>
  );
}

export default function RecommendationFeed() {
  const { recommendations, isLoading, isError, error, mutate } = useRecommendations(10);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const rafRef = useRef<number | null>(null);

  const handleRetry = useCallback(async () => {
    setRetrying(true);
    try {
      await mutate();
    } finally {
      setRetrying(false);
    }
  }, [mutate]);

  const items = recommendations && recommendations.length > 0 ? [...recommendations, ...recommendations] : [];

  const step = useCallback(() => {
    const el = scrollRef.current;
    if (!el || paused) { rafRef.current = requestAnimationFrame(step); return; }
    el.scrollLeft += 0.5;
    if (el.scrollLeft >= el.scrollWidth / 2) {
      el.scrollLeft = 0;
    }
    rafRef.current = requestAnimationFrame(step);
  }, [paused]);

  useEffect(() => {
    if (isLoading || items.length === 0) return;
    rafRef.current = requestAnimationFrame(step);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [isLoading, items.length, step]);

  const scrollBy = (dir: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 220, behavior: 'smooth' });
  };

  if (!isLoading && !isError && (!recommendations || recommendations.length === 0)) {
    return null;
  }

  return (
    <section className="w-full mb-6">
      <div className="flex items-center justify-between mb-1.5 px-1">
        <div>
          <h2 className="text-sm font-bold text-gray-900">Recommended for you</h2>
          <p className="text-[10px] text-gray-500">Discover popular listings picked for you.</p>
        </div>
        <Link
          href="/ads"
          className="flex items-center gap-0.5 text-[11px] font-medium text-primary-600 hover:text-primary-700 transition-colors"
        >
          View all
          <ChevronRight className="w-3 h-3" />
        </Link>
      </div>

      {isError && (
        <div className="px-1 py-4 text-center border border-red-100 bg-red-50 rounded-lg">
          <p className="text-sm text-red-700 mb-2">Unable to load recommendations.</p>
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-100 rounded border border-red-200 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {retrying ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      <div className="relative">
        <button
          onClick={() => scrollBy(-1)}
          className="absolute left-1 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-white shadow border border-gray-200 flex items-center justify-center hover:bg-gray-50"
          aria-label="Previous"
        >
          <ChevronLeft className="w-4 h-4 text-gray-600" />
        </button>
        <div
          ref={scrollRef}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide px-8"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div key={`skel-${i}`} className="flex-shrink-0 w-[105px] sm:w-[150px] bg-white rounded-[7px] border border-gray-100 overflow-hidden animate-pulse">
                <div className="h-[95px] sm:h-[140px] bg-gray-200" />
                <div className="p-2.5 space-y-2">
                  <div className="h-3 bg-gray-200 rounded w-3/4" />
                  <div className="h-2 bg-gray-200 rounded w-1/2" />
                </div>
              </div>
            ))
          ) : (
            items.map((item: any, idx: number) => (
              <RecommendCard key={`rec-${item.id}-${idx}`} item={item} />
            ))
          )}
        </div>
        <button
          onClick={() => scrollBy(1)}
          className="absolute right-1 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-white shadow border border-gray-200 flex items-center justify-center hover:bg-gray-50"
          aria-label="Next"
        >
          <ChevronRight className="w-4 h-4 text-gray-600" />
        </button>
      </div>
    </section>
  );
}
