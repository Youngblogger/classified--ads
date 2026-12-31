'use client';

import { useEffect, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { AD_STATUS_LABELS, REPORT_STATUS_LABELS, USER_STATUS_LABELS } from '@/lib/admin-utils';

/* ------------------------------------------------------------------ */
/*  Page header                                                        */
/* ------------------------------------------------------------------ */

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-0.5 text-[13px] text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Stat card                                                          */
/* ------------------------------------------------------------------ */

type Tone = 'blue' | 'green' | 'amber' | 'violet' | 'red' | 'teal';

const TONES: Record<Tone, { card: string; icon: string }> = {
  blue: { card: 'bg-sky-50/70 border-sky-100', icon: 'bg-sky-100 text-sky-600' },
  green: { card: 'bg-emerald-50/70 border-emerald-100', icon: 'bg-emerald-100 text-emerald-600' },
  amber: { card: 'bg-amber-50/70 border-amber-100', icon: 'bg-amber-100 text-amber-600' },
  violet: { card: 'bg-violet-50/70 border-violet-100', icon: 'bg-violet-100 text-violet-600' },
  red: { card: 'bg-rose-50/70 border-rose-100', icon: 'bg-rose-100 text-rose-600' },
  teal: { card: 'bg-teal-50/70 border-teal-100', icon: 'bg-teal-100 text-teal-600' },
};

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = 'blue',
  hint,
  href,
  loading = false,
}: {
  label: string;
  value: string | number;
  icon: ComponentType<{ className?: string }>;
  tone?: Tone;
  hint?: ReactNode;
  href?: string;
  loading?: boolean;
}) {
  const styles = TONES[tone];
  const body = (
    <>
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0">
          <p className="text-xs font-medium leading-4 text-slate-600">{label}</p>
          <p className="mt-0.5 text-[22px] font-bold leading-7 tracking-tight text-slate-900">
            {loading ? <span className="inline-block h-6 w-10 animate-pulse rounded bg-slate-200 align-middle" /> : value}
          </p>
        </div>
        <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg ${styles.icon}`}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      {hint && <p className="mt-1 text-xs leading-4 text-slate-500">{hint}</p>}
    </>
  );

  const className = `block rounded-xl border p-2.5 transition ${styles.card} ${
    href ? 'hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500' : ''
  }`;

  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  return <div className={className}>{body}</div>;
}

/* ------------------------------------------------------------------ */
/*  Status badge                                                       */
/* ------------------------------------------------------------------ */

const STATUS_STYLES: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  sent: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  verified: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  pending: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  reviewed: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  under_review: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  draft: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  scheduled: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  rejected: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  removed: 'bg-red-50 text-red-800 ring-red-700/20',
  banned: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  suspended: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  flagged: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  failed: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  sold: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  paused: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  expired: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  dismissed: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  cancelled: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

const STATUS_DOTS: Record<string, string> = {
  active: 'bg-emerald-500',
  approved: 'bg-emerald-500',
  resolved: 'bg-emerald-500',
  sent: 'bg-emerald-500',
  verified: 'bg-emerald-500',
  pending: 'bg-amber-500',
  reviewed: 'bg-amber-500',
  under_review: 'bg-amber-500',
  scheduled: 'bg-amber-500',
  rejected: 'bg-rose-500',
  removed: 'bg-red-600',
  banned: 'bg-rose-500',
  suspended: 'bg-rose-500',
  flagged: 'bg-rose-500',
  failed: 'bg-rose-500',
  sold: 'bg-sky-500',
  draft: 'bg-slate-400',
  paused: 'bg-slate-400',
  expired: 'bg-slate-400',
  dismissed: 'bg-slate-400',
  cancelled: 'bg-slate-400',
};

export function StatusBadge({ status, label }: { status?: string | null; label?: string }) {
  const key = (status || 'unknown').toLowerCase();
  const style = STATUS_STYLES[key] || 'bg-slate-100 text-slate-700 ring-slate-500/20';
  const dot = STATUS_DOTS[key] || 'bg-slate-400';
  const text =
    label ||
    AD_STATUS_LABELS[key] ||
    REPORT_STATUS_LABELS[key] ||
    USER_STATUS_LABELS[key] ||
    key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {text}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Empty / error states                                               */
/* ------------------------------------------------------------------ */

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center px-4 text-center ${
        compact ? 'py-7' : 'py-14'
      }`}
    >
      {Icon && (
        <span
          className={`flex items-center justify-center rounded-full bg-slate-100 text-slate-400 ${
            compact ? 'mb-2 h-9 w-9' : 'mb-3 h-12 w-12'
          }`}
        >
          <Icon className={compact ? 'h-4 w-4' : 'h-6 w-6'} />
        </span>
      )}
      <p className={`font-semibold text-slate-800 ${compact ? 'text-[13px]' : 'text-sm'}`}>{title}</p>
      {description && (
        <p className={`max-w-sm text-slate-500 ${compact ? 'mt-0.5 text-xs' : 'mt-1 text-sm'}`}>{description}</p>
      )}
      {action && <div className={compact ? 'mt-3' : 'mt-4'}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  message = 'We could not load this data. Please try again.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-100 bg-rose-50/60 px-4 py-12 text-center"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <div>
        <p className="text-sm font-semibold text-rose-800">Something went wrong</p>
        <p className="mt-1 text-sm text-rose-700/80">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-rose-700 shadow-sm ring-1 ring-rose-200 hover:bg-rose-50"
        >
          <RefreshCw className="h-4 w-4" />
          Try again
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Skeleton                                                           */
/* ------------------------------------------------------------------ */

export function TableSkeleton({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-slate-100" aria-hidden="true">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-4 px-5 py-4">
          {Array.from({ length: cols }).map((__, colIndex) => (
            <div
              key={colIndex}
              className={`h-4 animate-pulse rounded bg-slate-200 ${
                colIndex === 0 ? 'w-12' : colIndex === 1 ? 'flex-1 min-w-[120px]' : 'w-20'
              }`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 animate-pulse rounded-xl bg-slate-200" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100" />
            </div>
            <div className="h-8 w-20 animate-pulse rounded-lg bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Pagination                                                         */
/* ------------------------------------------------------------------ */

export interface PaginationMeta {
  total: number;
  per_page: number;
  current_page: number;
  last_page: number;
  from?: number;
  to?: number;
}

export function Pagination({
  meta,
  onPageChange,
  disabled = false,
}: {
  meta?: PaginationMeta | null;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  if (!meta || !meta.total) return null;
  const current = Number(meta.current_page) || 1;
  const last = Math.max(1, Number(meta.last_page) || 1);
  const from = meta.from && meta.from > 0 ? meta.from : (current - 1) * (meta.per_page || 20) + 1;
  const to = meta.to && meta.to > 0 ? meta.to : Math.min(current * (meta.per_page || 20), meta.total);

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:flex-row">
      <p className="text-sm text-slate-500">
        Showing <span className="font-medium text-slate-700">{from}</span>–
        <span className="font-medium text-slate-700">{to}</span> of{' '}
        <span className="font-medium text-slate-700">{meta.total}</span>
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(current - 1)}
          disabled={current <= 1 || disabled}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          Previous
        </button>
        <span className="px-2 text-sm text-slate-500">
          Page {current} of {last}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(current + 1)}
          disabled={current >= last || disabled}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Modal                                                              */
/* ------------------------------------------------------------------ */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'max-w-lg',
  hideClose = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
  hideClose?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
          </div>
          {!hideClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Confirm dialog                                                     */
/* ------------------------------------------------------------------ */

const CONFIRM_TONES = {
  danger: {
    icon: 'bg-rose-100 text-rose-600',
    button: 'bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-500',
  },
  warning: {
    icon: 'bg-amber-100 text-amber-600',
    button: 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500',
  },
  primary: {
    icon: 'bg-primary-100 text-primary-700',
    button: 'bg-primary-600 hover:bg-primary-700 focus-visible:ring-primary-500',
  },
} as const;

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: keyof typeof CONFIRM_TONES;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const styles = CONFIRM_TONES[tone];
  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onCancel}
      title={title}
      maxWidth="max-w-md"
      hideClose
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 ${styles.button}`}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex gap-4">
        <span className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full ${styles.icon}`}>
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          {description && <div className="text-sm leading-relaxed text-slate-600">{description}</div>}
          {children}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/*  Row action menu (portal positioned so tables never clip it)        */
/* ------------------------------------------------------------------ */

export interface RowAction {
  label: string;
  icon?: ComponentType<{ className?: string }>;
  onClick: () => void;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  hidden?: boolean;
  disabled?: boolean;
}

const ACTION_TONES: Record<string, string> = {
  default: 'text-slate-700 hover:bg-slate-50',
  success: 'text-emerald-700 hover:bg-emerald-50',
  warning: 'text-amber-700 hover:bg-amber-50',
  danger: 'text-rose-700 hover:bg-rose-50',
};

export function RowActions({
  actions,
  triggerLabel = 'View',
  ariaLabel = 'Open actions menu',
}: {
  actions: RowAction[];
  triggerLabel?: string;
  ariaLabel?: string;
}) {
  const visible = actions.filter((a) => !a.hidden);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 200;
    const menuHeight = Math.min(visible.length * 40 + 12, 320);
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < menuHeight + 12 && rect.top > menuHeight + 12) {
      setPosition({ bottom: window.innerHeight - rect.top + 6, left });
    } else {
      setPosition({ top: rect.bottom + 6, left });
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => setOpen(false);
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (visible.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-3 py-1.5 text-xs font-medium text-primary-700 shadow-sm transition hover:bg-primary-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        {triggerLabel}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open &&
        position &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: 200,
            }}
            className="z-[200] overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl"
          >
            {visible.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  disabled={action.disabled}
                  onClick={() => {
                    setOpen(false);
                    action.onClick();
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    ACTION_TONES[action.tone || 'default']
                  }`}
                >
                  {Icon ? <Icon className="h-4 w-4 flex-shrink-0" /> : <Check className="h-4 w-4 flex-shrink-0 opacity-0" />}
                  {action.label}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Small form primitives                                              */
/* ------------------------------------------------------------------ */

export const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20';

export const selectClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20';

export function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700">
      {children}
    </label>
  );
}
