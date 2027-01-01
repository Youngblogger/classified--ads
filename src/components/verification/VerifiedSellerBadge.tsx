'use client';

import { Award, ShieldCheck } from 'lucide-react';

type BadgeSize = 'sm' | 'md' | 'lg';

const iconSizes: Record<BadgeSize, string> = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-4.5 w-4.5',
};

const textSizes: Record<BadgeSize, string> = {
  sm: 'text-[10px]',
  md: 'text-[11px]',
  lg: 'text-xs',
};

export default function VerifiedSellerBadge({
  size = 'md',
  showLabel = true,
  className = '',
}: {
  size?: BadgeSize;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-sky-700 whitespace-nowrap ${textSizes[size]} ${className}`}
      title="Identity checked and approved by iList."
      aria-label="Verified Seller: Identity checked and approved by iList."
    >
      <ShieldCheck className={`${iconSizes[size]} flex-shrink-0`} aria-hidden="true" />
      {showLabel && <span>Verified Seller</span>}
    </span>
  );
}

export function TopSellerBadge({
  size = 'md',
  showLabel = true,
  className = '',
}: {
  size?: BadgeSize;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 whitespace-nowrap ${textSizes[size]} ${className}`}
      title="Recognized for consistently good marketplace performance."
      aria-label="Top Seller: Recognized for consistently good marketplace performance."
    >
      <Award className={`${iconSizes[size]} flex-shrink-0`} aria-hidden="true" />
      {showLabel && <span>Top Seller</span>}
    </span>
  );
}
