'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Search, Plus, ArrowUp, ArrowRight } from 'lucide-react';
import ResponsiveHeader from '@/components/home/ResponsiveHeader';
import RecommendationFeed from '@/components/marketplace/RecommendationFeed';
import EnterpriseSidebar from '@/components/home/EnterpriseSidebar';
import Footer from '@/components/layout/Footer';
import { AdMasonrySkeleton } from '@/components/ui/Skeleton';
import MasonryGrid from '@/components/ui/MasonryGrid';
import LoadMoreButton from '@/components/ui/LoadMoreButton';

import { useAuthStore } from '@/lib/store';
import { useCategories, useFreshAdsFeed } from '@/hooks/useAds';
import { useRealtimeHomepage } from '@/hooks/useRealtime';
import AdCard from '@/components/ui/AdCard';
import { safeArray } from '@/lib/safe-data';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import { EmptyState } from '@/components/ui/EmptyState';

const FALLBACK_IMG = '/fallback-category.svg';

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  'mobile-phones': 'mobile-phones',
  'phones-tablets': 'mobile-phones',
  'baby-kids': 'baby-kids',
  'home-furniture': 'home-furniture',
  'health-beauty': 'health-beauty',
  'jobs': 'jobs',
  'sports': 'sports',
  'sports-fitness': 'sports',
  'sports-outdoors': 'sports',
  'vehicles': 'vehicles',
  'pets': 'pets',
  'animals-pets': 'pets',
  'property': 'property',
  'services': 'services',
  'electronics': 'electronics',
  'fashion': 'fashion',
  'fashion-beauty': 'fashion',
  'agriculture-food': 'agriculture-food',
  'agriculture': 'agriculture-food',
  'agriculture-farming': 'agriculture-food',
  'commercial-equipment-tools': 'commercial-equipment-tools',
  'commercial-equipment': 'commercial-equipment-tools',
  'commercial-equipments': 'commercial-equipment-tools',
  'education-learning': 'education-learning',
  'hobbies-arts-entertainment': 'hobbies-arts-entertainment',
  'food-beverages': 'food-beverages',
  'food-drinks': 'food-beverages',
  'other': 'other-categories',
  'other-categories': 'other-categories',
  'others': 'other-categories',
};

function getCategoryImageSrc(slug: string) {
  const name = CATEGORY_IMAGE_MAP[slug] || slug;
  return `/categoryPictures/${name}.webp`;
}

function handleImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  (e.target as HTMLImageElement).src = FALLBACK_IMG;
}

function getCategoryAdCount(cat: any): number {
  const raw = cat?.ad_count ?? cat?.ads_count ?? cat?.listings_count ?? cat?.total_ads ?? 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function formatAdCount(count: number): string {
  if (count >= 1000000) {
    const v = count / 1000000;
    return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')}M+ ads`;
  }
  if (count >= 1000) {
    const v = count / 1000;
    return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')}k+ ads`;
  }
  if (count === 1) return '1 ad';
  return `${count} ads`;
}

function CategoryCardImage({ src, alt }: { src: string; alt: string }) {
  const [imgSrc, setImgSrc] = useState(src);

  useEffect(() => {
    setImgSrc(src);
  }, [src]);

  return (
    <Image
      src={imgSrc}
      alt={alt}
      width={400}
      height={300}
      sizes="(max-width: 639px) 50vw, (max-width: 767px) 33vw, (max-width: 1023px) 25vw, 12.5vw"
      className="h-full w-full rounded-[10px] object-cover transition-transform duration-200 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:transform-none"
      loading="lazy"
      onError={() => setImgSrc(FALLBACK_IMG)}
    />
  );
}

export default function HomePage() {
  const { isAuthenticated, user } = useAuthStore();
  const { categories: supabaseCategories, isLoading: catLoading, isError: catError, mutate: catMutate } = useCategories();
  useRealtimeHomepage();
  const ITEMS_PER_PAGE = 24;

  const {
    ads: recentAds,
    total,
    hasMore,
    isLoading,
    isValidating,
    isLoadingMore,
    isError: adsError,
    loadMore,
  } = useFreshAdsFeed({}, ITEMS_PER_PAGE);

  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 1200);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadMore = useCallback(() => {
    loadMore();
    setTimeout(() => {
      setShowBackToTop(true);
    }, 500);
  }, [loadMore]);

  const feedAds = recentAds;
  const topCategories = safeArray(supabaseCategories).filter((cat: any) => cat && !cat.parent_id).slice(0, 16);
  const desktopRemainder = topCategories.length % 8;
  const desktopOffset = desktopRemainder === 0 ? 0 : Math.floor((8 - desktopRemainder) / 2) + 1;
  const desktopLastRowStart = desktopRemainder === 0 ? -1 : Math.floor(topCategories.length / 8) * 8;
  const desktopOffsetClass =
    desktopOffset === 2 ? 'xl:col-start-2' :
    desktopOffset === 3 ? 'xl:col-start-3' :
    desktopOffset === 4 ? 'xl:col-start-4' :
    desktopOffset === 5 ? 'xl:col-start-5' : '';

  return (
    <div className="min-h-screen flex flex-col relative" style={{ backgroundColor: '#F5F7FA' }} suppressHydrationWarning>
      <ErrorBoundary>
        <ResponsiveHeader />
      </ErrorBoundary>
      <div className="flex flex-1 max-w-screen-2xl mx-auto w-full px-0 md:px-0 lg:px-0 mt-0 md:mt-0 lg:mt-0">
        <ErrorBoundary fallback={<div className="hidden lg:block w-[330px] flex-shrink-0" />}>
          <EnterpriseSidebar />
        </ErrorBoundary>
        <main className="flex-1 min-w-0 w-full relative pt-0">
          <ErrorBoundary>
          {/* Desktop Hero */}
          <section className="hidden md:block w-full overflow-visible mt-[120px] lg:mt-[74px]">
            <div className="relative rounded-b-[5px] rounded-br-[5px]" style={{ backgroundColor: '#173a38' }}>
              <div className="relative py-6">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="pl-6">
                    <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-white whitespace-nowrap">
                      Find Anything,{' '}
                      <span className="text-accent-400">Sell Everything</span>
                    </h1>
                    <p className="text-primary-100 text-sm mt-1">
                      Nigeria&apos;s trusted marketplace
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0 px-6">
                    <Link
                      href="/ads"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-white text-primary-600 rounded-lg text-sm font-medium hover:bg-primary-50 transition-colors"
                    >
                      <Search className="w-4 h-4" />
                      Browse Ads
                    </Link>
                    <Link
                      href="/post-ad"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-accent-600 text-white rounded-lg text-sm font-medium hover:bg-accent-700 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Post Free Ad
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop Category Grid */}
            <div className="mb-8 mt-6">
              {catError ? (
                <div className="text-center py-4 text-sm text-red-600">
                  Failed to load categories.{' '}
                  <button
                    onClick={async () => { await catMutate(); }}
                    className="text-primary-600 hover:text-primary-700 font-medium"
                  >
                    Retry
                  </button>
                </div>
              ) : catLoading ? (
                <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-[8px]">
                  {Array.from({ length: 16 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex flex-col bg-white rounded-[8px] border border-[#E8EDF0] overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-[#F2F8F5]" />
                      <div className="px-2.5 pt-2 pb-2 space-y-1.5">
                        <div className="h-3.5 bg-gray-200 rounded w-4/5" />
                        <div className="h-3.5 bg-gray-200 rounded w-2/3" />
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="h-3 bg-gray-200 rounded w-12" />
                          <div className="h-6 w-6 bg-gray-200 rounded-full" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-[8px]">
                  {topCategories.map((cat: any, index: number) => (
                    <Link
                      key={cat.id}
                      href={`/category/${cat.slug}`}
                      className={`group flex flex-col bg-white rounded-[8px] border border-[#E8EDF0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[#087F5B] hover:shadow-[0_10px_24px_rgba(15,23,42,0.08)] motion-reduce:transition-none motion-reduce:hover:transform-none ${index === desktopLastRowStart ? desktopOffsetClass : ''}`}
                    >
                      <div className="aspect-[6/5] overflow-hidden bg-transparent">
                        <CategoryCardImage
                          src={getCategoryImageSrc(cat.slug)}
                          alt={`${cat.name} category`}
                        />
                      </div>
                      <div className="flex flex-col gap-px px-2.5 pt-2 pb-0">
                        <span className="text-[12px] font-semibold leading-snug text-[#172033] line-clamp-1 xl:text-[13px]">
                          {cat.name}
                        </span>
                        <div className="mt-px flex items-center justify-between gap-2">
                          <span className="text-[10px] leading-none text-[#64748B]">
                            {formatAdCount(getCategoryAdCount(cat))}
                          </span>
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E5F7EF] text-[#087F5B] transition-colors duration-200 group-hover:bg-[#087F5B] group-hover:text-white" aria-hidden="true">
                            <ArrowRight className="h-3 w-3" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Mobile Hero */}
          <section className="block md:hidden mt-[120px] pt-[10px]">
            <div className="relative overflow-hidden rounded-b-[5px] mb-4" style={{ backgroundColor: '#173a38' }}>
              <div className="relative py-4">
                <h1 className="text-lg font-bold text-white px-4 whitespace-nowrap">
                  Find Anything,{' '}
                  <span className="text-accent-400">Sell Everything</span>
                </h1>
                <p className="text-primary-100 text-xs mt-0.5 mb-3 px-4">
                  Nigeria&apos;s trusted marketplace
                </p>
                <div className="flex gap-2 px-4">
                  <Link
                    href="/ads"
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-white text-primary-600 rounded-lg text-xs font-medium"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Browse Ads
                  </Link>
                  <Link
                    href="/post-ad"
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-accent-600 text-white rounded-lg text-xs font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Post Free Ad
                  </Link>
                </div>
              </div>
            </div>

            {/* Mobile Category Grid */}
            <div className="mb-4 px-1">
              {catError ? (
                <div className="text-center py-2 text-sm text-red-600">
                  Failed to load categories.{' '}
                  <button
                    onClick={async () => { await catMutate(); }}
                    className="text-primary-600 hover:text-primary-700 font-medium"
                  >
                    Retry
                  </button>
                </div>
              ) : catLoading ? (
                <div className="grid grid-cols-2 min-[480px]:grid-cols-3 gap-[8px]">
                  {Array.from({ length: 16 }).map((_, i) => (
                    <div key={i} className="flex flex-col bg-white rounded-[8px] border border-[#E8EDF0] overflow-hidden animate-pulse">
                      <div className="aspect-[4/3] bg-[#F2F8F5]" />
                      <div className="px-2.5 pt-2 pb-2 space-y-1.5">
                        <div className="h-3.5 bg-gray-200 rounded w-4/5" />
                        <div className="h-3.5 bg-gray-200 rounded w-2/3" />
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="h-3 bg-gray-200 rounded w-12" />
                          <div className="h-6 w-6 bg-gray-200 rounded-full" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 min-[480px]:grid-cols-3 gap-[8px]">
                  {topCategories.map((cat: any) => (
                    <Link
                      key={cat.id}
                      href={`/category/${cat.slug}`}
                      className="group flex flex-col bg-white rounded-[8px] border border-[#E8EDF0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden transition-all duration-200 ease-out active:scale-[0.99] hover:border-[#087F5B] hover:shadow-[0_10px_24px_rgba(15,23,42,0.08)] motion-reduce:transition-none motion-reduce:transform-none"
                    >
                      <div className="aspect-[6/5] overflow-hidden bg-transparent">
                        <CategoryCardImage
                          src={getCategoryImageSrc(cat.slug)}
                          alt={`${cat.name} category`}
                        />
                      </div>
                      <div className="flex flex-col gap-px px-2.5 pt-2 pb-0">
                        <span className="text-[12px] font-semibold leading-snug text-[#172033] line-clamp-1">
                          {cat.name}
                        </span>
                        <div className="mt-px flex items-center justify-between gap-2">
                          <span className="text-[10px] leading-none text-[#64748B]">
                            {formatAdCount(getCategoryAdCount(cat))}
                          </span>
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E5F7EF] text-[#087F5B] transition-colors duration-200 group-hover:bg-[#087F5B] group-hover:text-white" aria-hidden="true">
                            <ArrowRight className="h-3 w-3" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          <RecommendationFeed />

          {/* Fresh Listings Section */}
          <section className="w-full mb-6 px-1 sm:px-3 md:px-4">
            <div className="mb-3">
              <h2 className="text-sm font-bold text-gray-900">Fresh Listings</h2>
              <p className="text-[10px] text-gray-500">Latest ads from our community</p>
            </div>
          </section>

          {/* Unified Marketplace Feed */}
          <div className="w-full px-1 sm:px-3 md:px-4">
            {!adsError && recentAds.length === 0 && (isLoading || isValidating) ? (
              <AdMasonrySkeleton count={8} />
            ) : adsError ? (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="text-3xl">âš ï¸</span>
                </div>
                <h3 className="text-lg font-bold text-dark mb-2">Unable to load ads from server</h3>
                <p className="text-gray-500 mb-4">Please try again later.</p>
                <button 
                  onClick={() => window.location.reload()} 
                  className="inline-flex items-center gap-2 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg font-medium transition-colors text-sm"
                >
                  <span>Try Again</span>
                </button>
              </div>
            ) : recentAds.length > 0 ? (
              <>
                <MasonryGrid>
                  {feedAds.filter((ad: any) => {
                    if (!ad || !ad.id) {
                      if (process.env.NODE_ENV === 'development') {
                        console.warn('[HomePage] Skipping invalid ad in feed:', ad);
                      }
                      return false;
                    }
                    return true;
                  }).map((ad: any) => (
                    <AdCard key={`ad-${ad.id}`} ad={ad} priority={true} />
                  ))}
                </MasonryGrid>
                {!isLoading && !adsError && (
                  <LoadMoreButton
                    onClick={handleLoadMore}
                    loading={isLoadingMore}
                    hasMore={hasMore}
                  />
                )}
              </>
            ) : (
              <EmptyState icon="inbox" title="No ads yet" description="Be the first to post an ad in your area!" actionLabel="Post Your First Ad" onAction={() => window.location.href = '/post-ad'} />
            )}
          </div>

            </ErrorBoundary>
        </main>
      </div>

      {/* Back to Top Button */}
      {showBackToTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-6 right-6 z-50 hidden w-12 h-12 bg-white border-2 border-primary-500 text-primary-600 rounded-[2px] shadow-lg hover:shadow-xl hover:bg-primary-50 hover:scale-110 active:scale-95 transition-all duration-200 lg:flex items-center justify-center animate-fade-in"
          aria-label="Back to top"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      <Footer />
    </div>
  );
}











