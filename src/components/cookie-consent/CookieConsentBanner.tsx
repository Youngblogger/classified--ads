'use client';

import Link from 'next/link';
import { Cookie } from 'lucide-react';

interface CookieConsentBannerProps {
  visible: boolean;
  onAcceptAll: () => void;
  onRejectNonEssential: () => void;
  onOpenSettings: () => void;
}

export default function CookieConsentBanner({
  visible,
  onAcceptAll,
  onRejectNonEssential,
  onOpenSettings,
}: CookieConsentBannerProps) {
  if (!visible) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-[72px] z-[120] md:bottom-0"
      role="dialog"
      aria-live="polite"
      aria-label="Cookie consent"
    >
      <div className="border-t border-slate-200 bg-white shadow-[0_-2px_16px_rgba(0,0,0,0.08)]">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="flex min-w-0 items-start gap-3 lg:items-center">
            <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[2px] bg-primary-50 text-primary-600 lg:mt-0">
              <Cookie className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="min-w-0 text-[13px] leading-5 text-slate-700 sm:text-sm">
              <span className="font-semibold text-slate-900">We use cookies.</span>{' '}
              We use cookies to improve your experience on iList, understand how our marketplace is used, and keep the platform secure.
              You can manage your preferences at any time.{' '}
              <Link href="/privacy-policy" className="font-medium text-primary-700 underline-offset-2 hover:underline">
                Privacy Policy
              </Link>
              <span className="mx-1 text-slate-400">·</span>
              <Link href="/cookie-policy" className="font-medium text-primary-700 underline-offset-2 hover:underline">
                Cookie Policy
              </Link>
            </p>
          </div>

          <div className="flex flex-shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex min-h-[40px] items-center justify-center rounded-[2px] border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              Cookie settings
            </button>
            <button
              type="button"
              onClick={onRejectNonEssential}
              className="inline-flex min-h-[40px] items-center justify-center rounded-[2px] border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={onAcceptAll}
              className="inline-flex min-h-[40px] items-center justify-center rounded-[2px] bg-primary-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-1"
            >
              Accept cookies
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
