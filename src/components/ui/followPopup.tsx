'use client';

import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { CheckCircle2, AlertCircle, LogIn, UserMinus, X } from 'lucide-react';

type FollowPopupVariant = 'follow-success' | 'unfollow-success' | 'follow-error' | 'unfollow-error' | 'auth';

const CONFIG: Record<
  FollowPopupVariant,
  {
    title: string;
    message: string;
    icon: typeof CheckCircle2;
    iconWrap: string;
    iconColor: string;
    accent: string;
    duration: number;
  }
> = {
  'follow-success': {
    title: 'Following!',
    message: "You're now following this seller.",
    icon: CheckCircle2,
    iconWrap: 'bg-emerald-50 ring-emerald-100',
    iconColor: 'text-emerald-600',
    accent: 'bg-emerald-500',
    duration: 2800,
  },
  'unfollow-success': {
    title: 'Unfollowed',
    message: "You've unfollowed this seller.",
    icon: UserMinus,
    iconWrap: 'bg-slate-100 ring-slate-200',
    iconColor: 'text-slate-700',
    accent: 'bg-primary-500',
    duration: 2800,
  },
  'follow-error': {
    title: "Couldn't Follow",
    message: "Couldn't follow this seller. Please try again.",
    icon: AlertCircle,
    iconWrap: 'bg-red-50 ring-red-100',
    iconColor: 'text-red-600',
    accent: 'bg-red-500',
    duration: 4000,
  },
  'unfollow-error': {
    title: "Couldn't Unfollow",
    message: "Couldn't unfollow this seller. Please try again.",
    icon: AlertCircle,
    iconWrap: 'bg-red-50 ring-red-100',
    iconColor: 'text-red-600',
    accent: 'bg-red-500',
    duration: 4000,
  },
  auth: {
    title: 'Sign In Required',
    message: 'Sign in to follow sellers.',
    icon: LogIn,
    iconWrap: 'bg-primary-50 ring-primary-100',
    iconColor: 'text-primary-600',
    accent: 'bg-primary-500',
    duration: 3000,
  },
};

export function showFollowPopup(variant: FollowPopupVariant) {
  // Prevent duplicate stacked follow popups
  toast.dismiss('follow-popup');
  const cfg = CONFIG[variant];
  const Icon = cfg.icon;

  return toast.custom(
    (t) => {
      const visible = t.visible;
      const node = (
        <div
          aria-live="polite"
          aria-atomic="true"
          className="pointer-events-none fixed inset-0 z-[10000] flex items-center justify-center px-4 sm:px-6"
        >
          {/* overlay (visual only, does not block page) */}
          <div
            className={`pointer-events-none absolute inset-0 bg-slate-900/20 transition-opacity duration-300 ease-out motion-reduce:transition-none ${
              visible ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {/* card */}
          <div
            role="status"
            className={`pointer-events-auto relative w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_20px_50px_-12px_rgba(0,0,0,0.25)] transition-all duration-300 ease-out motion-reduce:transition-none ${
              visible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-2 scale-[0.96] opacity-0'
            }`}
          >
            <div className={`h-1 w-full ${cfg.accent}`} />
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => toast.dismiss('follow-popup')}
              className="absolute right-3 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-start gap-4 px-5 py-5 pr-12">
              <div className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full ring-1 ${cfg.iconWrap}`}>
                <Icon className={`h-5 w-5 ${cfg.iconColor}`} aria-hidden="true" />
              </div>
              <div className="min-w-0 pt-0.5">
                <p className="text-[15px] font-semibold tracking-tight text-slate-900">{cfg.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-600">{cfg.message}</p>
              </div>
            </div>
          </div>
        </div>
      );

      if (typeof document === 'undefined') return node;
      return createPortal(node, document.body);
    },
    { id: 'follow-popup', duration: cfg.duration, position: 'top-center' }
  );
}
