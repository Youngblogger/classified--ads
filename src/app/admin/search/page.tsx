'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Flag,
  Loader2,
  Megaphone,
  Search,
  Users,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { getAdCardImage } from '@/lib/utils';
import {
  assertOk,
  formatDate,
  formatMoney,
  getErrorMessage,
  getInitials,
} from '@/lib/admin-utils';
import {
  EmptyState,
  ErrorState,
  PageHeader,
  StatusBadge,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

function SearchSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-7 w-40 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-72 animate-pulse rounded bg-slate-200/70" />
      </div>
      <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200" />
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ))}
      </div>
    </div>
  );
}

function SearchContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);

  const [ads, setAds] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(initialQuery);
    setQuery(initialQuery);
  }, [initialQuery]);

  const runSearch = useCallback(async (term: string) => {
    const q = term.trim();
    if (!q) {
      setAds([]);
      setUsers([]);
      setReports([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [adsRes, usersRes, reportsRes] = await Promise.all([
        adminApi.getAds({ search: q, per_page: 5 }),
        adminApi.getUsers({ search: q, per_page: 5 }),
        adminApi.getReports({ search: q, per_page: 5 }),
      ]);
      const adsPayload = assertOk(adsRes);
      const usersPayload = assertOk(usersRes);
      const reportsPayload = assertOk(reportsRes);
      setAds(Array.isArray(adsPayload?.data) ? adsPayload.data : []);
      setUsers(Array.isArray(usersPayload?.data) ? usersPayload.data : []);
      setReports(Array.isArray(reportsPayload?.data) ? reportsPayload.data : []);
    } catch (err) {
      setError(getErrorMessage(err, 'Search failed. Please try again.'));
      setAds([]);
      setUsers([]);
      setReports([]);
      toast.error('Search failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    runSearch(query);
  }, [query, runSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setQuery(q);
    router.replace(`/admin/search?q=${encodeURIComponent(q)}`);
  };

  const total = ads.length + users.length + reports.length;
  const encodedQuery = encodeURIComponent(query);

  return (
    <div className="space-y-6">
      <PageHeader title="Search" description="Search across advertisements, users and reports." />

      <form onSubmit={handleSubmit} role="search">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search ads, users, or reports..."
            aria-label="Search ads, users, or reports"
            className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-12 pr-24 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
          />
          <button
            type="submit"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700"
          >
            Search
          </button>
        </div>
      </form>

      {!query ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white">
          <EmptyState
            icon={Search}
            title="Start searching"
            description="Enter a keyword to find matching advertisements, users or reports."
          />
        </div>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
          <p className="text-sm">Searching for “{query}”...</p>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => runSearch(query)} />
      ) : total === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <EmptyState
            icon={Search}
            title={`No results for “${query}”`}
            description="Try a different keyword or check your spelling."
          />
        </div>
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-slate-500">
            Found <span className="font-semibold text-slate-800">{total}</span> result{total === 1 ? '' : 's'} for{' '}
            <span className="font-semibold text-slate-800">“{query}”</span>
          </p>

          {/* Advertisements */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <Megaphone className="h-4 w-4" />
                </span>
                <h2 className="text-base font-semibold text-slate-900">Advertisements</h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {ads.length}
                </span>
              </div>
              <Link
                href={`/admin/ads?search=${encodedQuery}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700"
              >
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {ads.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">No matching advertisements.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {ads.map((ad) => {
                  const image = getAdCardImage(ad)?.url || '';
                  return (
                    <li key={ad.id} className="flex items-center gap-3 px-5 py-3.5">
                      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                        {image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={image} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <Megaphone className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/admin/ads?view=${ad.id}`}
                          className="block truncate text-sm font-medium text-slate-900 hover:text-primary-700"
                        >
                          {ad.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatMoney(ad.price, ad.currency)} · {ad.user?.name || 'Unknown seller'} ·{' '}
                          {formatDate(ad.created_at)}
                        </p>
                      </div>
                      <StatusBadge status={ad.status} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Users */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Users className="h-4 w-4" />
                </span>
                <h2 className="text-base font-semibold text-slate-900">Users</h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {users.length}
                </span>
              </div>
              <Link
                href={`/admin/users?search=${encodedQuery}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700"
              >
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {users.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">No matching users.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {users.map((user) => (
                  <li key={user.id} className="flex items-center gap-3 px-5 py-3.5">
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700">
                      {getInitials(user.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/users?view=${user.id}`}
                        className="block truncate text-sm font-medium text-slate-900 hover:text-primary-700"
                      >
                        {user.name}
                      </Link>
                      <p className="truncate text-xs text-slate-500">{user.email}</p>
                    </div>
                    <StatusBadge status={user.status || 'active'} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Reports */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                  <Flag className="h-4 w-4" />
                </span>
                <h2 className="text-base font-semibold text-slate-900">Reports</h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {reports.length}
                </span>
              </div>
              <Link
                href={`/admin/reports?search=${encodedQuery}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:text-primary-700"
              >
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {reports.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">No matching reports.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {reports.map((report) => (
                  <li key={report.id} className="flex items-center gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/reports?view=${report.id}`}
                        className="block truncate text-sm font-medium text-slate-900 hover:text-primary-700"
                      >
                        #{report.id} · {report.ad_title || report.ad?.title || 'Reported advertisement'}
                      </Link>
                      <p className="truncate text-xs text-slate-500">
                        Reporter: {report.reporter_name || report.reporter || 'Unknown'} ·{' '}
                        {formatDate(report.created_at)}
                      </p>
                    </div>
                    <StatusBadge status={report.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default function AdminSearchPage() {
  return (
    <Suspense fallback={<SearchSkeleton />}>
      <SearchContent />
    </Suspense>
  );
}
