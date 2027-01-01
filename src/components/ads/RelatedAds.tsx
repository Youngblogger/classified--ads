'use client';

import { AlertCircle } from 'lucide-react';
import { useSimilarAds } from '@/hooks/useAds';
import MasonryGrid from '@/components/ui/MasonryGrid';
import AdCard from '@/components/ui/AdCard';
import { EmptyState } from '@/components/ui/EmptyState';

interface RelatedAdsProps {
  currentAdId: string | number;
  categoryId?: number;
  subcategoryId?: number;
  locationId?: number;
}

export default function RelatedAds({ currentAdId }: RelatedAdsProps) {
  const { similarAds, isLoading, isError } = useSimilarAds(currentAdId);

  const ads = similarAds.filter((ad: any) => String(ad.id) !== String(currentAdId));

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl p-3 sm:p-4 md:p-6">
        <h3 className="text-base sm:text-lg font-bold text-dark mb-3 sm:mb-4">Similar Ads</h3>
        <div className="flex gap-2">
          <div className="flex-1 flex flex-col gap-2">
            <div className="animate-pulse bg-white rounded-[5px] overflow-hidden border border-gray-100">
              <div className="w-full h-44 bg-gray-200"></div>
              <div className="p-2.5 space-y-2">
                <div className="h-4 bg-gray-200 rounded w-1/2"></div>
                <div className="h-3 bg-gray-200 rounded w-3/4"></div>
              </div>
            </div>
            <div className="animate-pulse bg-white rounded-[5px] overflow-hidden border border-gray-100">
              <div className="w-full h-52 bg-gray-200"></div>
              <div className="p-2.5 space-y-2">
                <div className="h-4 bg-gray-200 rounded w-1/2"></div>
                <div className="h-3 bg-gray-200 rounded w-3/4"></div>
              </div>
            </div>
          </div>
          <div className="flex-1 flex-col gap-2 hidden sm:flex">
            <div className="animate-pulse bg-white rounded-[5px] overflow-hidden border border-gray-100">
              <div className="w-full h-36 bg-gray-200"></div>
              <div className="p-2.5 space-y-2">
                <div className="h-4 bg-gray-200 rounded w-1/2"></div>
                <div className="h-3 bg-gray-200 rounded w-3/4"></div>
              </div>
            </div>
            <div className="animate-pulse bg-white rounded-[5px] overflow-hidden border border-gray-100">
              <div className="w-full h-48 bg-gray-200"></div>
              <div className="p-2.5 space-y-2">
                <div className="h-4 bg-gray-200 rounded w-1/2"></div>
                <div className="h-3 bg-gray-200 rounded w-3/4"></div>
              </div>
            </div>
          </div>
          <div className="flex-1 flex-col gap-2 hidden lg:flex">
            <div className="animate-pulse bg-white rounded-[5px] overflow-hidden border border-gray-100">
              <div className="w-full h-44 bg-gray-200"></div>
              <div className="p-2.5 space-y-2">
                <div className="h-4 bg-gray-200 rounded w-1/2"></div>
                <div className="h-3 bg-gray-200 rounded w-3/4"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl p-3 sm:p-4 md:p-6 w-full overflow-hidden">
      <div className="flex items-center justify-between mb-3 sm:mb-4">
        <h3 className="text-base sm:text-lg font-bold text-dark">Similar Ads</h3>
        {ads.length > 0 && (
          <span className="text-xs sm:text-sm text-gray-500">{ads.length}+</span>
        )}
      </div>

      {isError && (
        <div className="flex items-center gap-2 text-red-500 text-xs sm:text-sm mb-3 sm:mb-4 p-2 sm:p-3 bg-red-50 rounded-lg">
          <AlertCircle className="w-3 h-3 sm:w-4 sm:h-4" />
          <span>Failed to load similar ads</span>
        </div>
      )}

      {ads.length === 0 && !isLoading ? (
        <EmptyState icon="search" title="No similar ads found" description="Check back later for related listings" className="py-8" />
      ) : (
        <MasonryGrid>
          {ads.map((ad: any) => (
            <AdCard key={ad.id} ad={ad} />
          ))}
        </MasonryGrid>
      )}
    </div>
  );
}
