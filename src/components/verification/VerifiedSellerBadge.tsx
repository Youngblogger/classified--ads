'use client';

import { Crown, ShieldCheck } from 'lucide-react';

type BadgeSize = 'sm' | 'md' | 'lg';

const iconSizes: Record<BadgeSize, string> = {
  sm: 'h-3 w-3',
  md: 'h-4 w-4',
  lg: 'h-4.5 w-4.5',
};

const textSizes: Record<BadgeSize, string> = {
  sm: 'text-[9px] sm:text-[10px] leading-none',
  md: 'text-[10px] sm:text-[11px] leading-none',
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
      className={`inline-flex items-center gap-1 rounded-[3px] border border-sky-200 bg-sky-50 px-2 py-0.5 font-semibold text-sky-700 whitespace-nowrap ${textSizes[size]} ${className}`}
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
  const sizePad = size === 'sm' ? 'px-1.5 py-0.5 gap-0.5' : 'px-2 py-0.5 gap-1';

  return (
    <span
      className={`inline-flex items-center ${sizePad} rounded-[3px] border border-amber-300 bg-gradient-to-r from-amber-100 to-yellow-50 font-bold tracking-[0.01em] text-amber-900 whitespace-nowrap shadow-[0_1px_2px_rgba(245,158,11,0.15)] ${textSizes[size]} ${className}`}
      title="Officially approved Top Seller on iList."
      aria-label="TOP SELLER: Officially approved Top Seller on iList."
    >
      <Crown className={`${iconSizes[size]} flex-shrink-0 text-amber-600`} aria-hidden="true" />
      {showLabel && <span className="uppercase">TOP SELLER</span>}
    </span>
  );
}

export function NewSellerBadge({
  size = 'md',
  showLabel = true,
  className = '',
}: {
  size?: BadgeSize;
  showLabel?: boolean;
  className?: string;
}) {
  const sizePad = size === 'sm' ? 'px-1.5 py-0.5 gap-0.5' : 'px-2 py-0.5 gap-1';

  return (
    <span
      className={`inline-flex items-center ${sizePad} rounded-[3px] border border-slate-200 bg-slate-50 font-semibold tracking-[0.01em] text-slate-600 whitespace-nowrap ${textSizes[size]} ${className}`}
      title="New seller with no reviews yet."
      aria-label="New Seller"
    >
      {showLabel && <span>New Seller</span>}
    </span>
  );
}
