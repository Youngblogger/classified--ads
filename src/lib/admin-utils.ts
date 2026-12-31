/**
 * Small helpers shared by the redesigned admin dashboard pages.
 */

export function assertOk<T = any>(res: any): T {
  if (!res || res.error || (typeof res.status === 'number' && res.status >= 400)) {
    throw new Error(res?.error || res?.statusText || 'Request failed');
  }
  return (res.data ?? res) as T;
}

export function getErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}

export function formatMoney(amount: number | string | null | undefined, _currency = 'NGN'): string {
  const numeric = typeof amount === 'string' ? parseFloat(amount) : Number(amount);
  if (!Number.isFinite(numeric)) return '—';
  // iList marketplace uses Nigerian Naira.
  const code = 'NGN';
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 0,
    }).format(numeric);
  } catch {
    return `₦${numeric.toLocaleString('en-US')}`;
  }
}

export function formatDate(date?: string | Date | null): string {
  if (!date) return '—';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
}

export function formatDateTime(date?: string | Date | null): string {
  if (!date) return '—';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export function formatRelativeTime(date?: string | Date | null): string {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return formatDate(d);
}

export function getInitials(name?: string | null): string {
  const safe = (name || '').trim();
  if (!safe) return 'A';
  return safe
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'A';
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const AD_STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  pending: 'Pending',
  rejected: 'Rejected',
  removed: 'Removed by Admin',
  sold: 'Sold',
  paused: 'Deactivated',
  expired: 'Expired',
  suspended: 'Suspended',
  draft: 'Draft',
};

export const REPORT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  reviewed: 'Under Review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

export const USER_STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  suspended: 'Suspended',
  banned: 'Banned',
};
