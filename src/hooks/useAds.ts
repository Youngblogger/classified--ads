'use client';

import useSWR from 'swr';
import useSWRInfinite from 'swr/infinite';
import { useEffect, useMemo } from 'react';
import { http } from '@/lib/http-client';
import { useGlobalStore } from '@/lib/store';
import { useDebounce } from './useDebounce';
import { normalizeAd, normalizeAds } from '@/lib/normalize-ad';

// Laravel categories/locations use dynamic database IDs — never hardcode them.
// Resolve slugs and numeric IDs from the live taxonomy API instead.
type Taxonomy = {
  categories: any[];
  locations: any[];
  slugById: Map<number, string>;
  idBySlug: Map<string, number>;
  parentBySlug: Map<string, string | null>;
  locationSlugByName: Map<string, string>;
  locationSlugs: Set<string>;
};

let taxonomyPromise: Promise<Taxonomy> | null = null;
let taxonomyFetchedAt = 0;
const TAXONOMY_TTL = 5 * 60 * 1000;

function flattenCategories(nodes: any[], parentSlug: string | null = null): any[] {
  const out: any[] = [];
  for (const node of nodes || []) {
    if (!node || node.id == null) continue;
    out.push({ ...node, _parentSlug: parentSlug });
    const children = node.active_children || node.activeChildren || node.subcategories || [];
    out.push(...flattenCategories(children, node.slug));
  }
  return out;
}

function buildEmptyTaxonomy(): Taxonomy {
  return {
    categories: [],
    locations: [],
    slugById: new Map(),
    idBySlug: new Map(),
    parentBySlug: new Map(),
    locationSlugByName: new Map(),
    locationSlugs: new Set(),
  };
}

function buildTaxonomy(categories: any[], locations: any[]): Taxonomy {
  const flat = flattenCategories(categories);
  const taxonomy = buildEmptyTaxonomy();
  taxonomy.categories = flat;
  taxonomy.locations = locations || [];

  for (const cat of flat) {
    taxonomy.slugById.set(Number(cat.id), cat.slug);
    taxonomy.idBySlug.set(cat.slug, Number(cat.id));
    taxonomy.parentBySlug.set(cat.slug, cat._parentSlug ?? null);
  }
  for (const loc of taxonomy.locations) {
    if (!loc?.slug) continue;
    taxonomy.locationSlugs.add(String(loc.slug).toLowerCase());
    if (loc.name) taxonomy.locationSlugByName.set(String(loc.name).toLowerCase(), String(loc.slug));
  }
  return taxonomy;
}

function loadTaxonomy(): Promise<Taxonomy> {
  if (taxonomyPromise && Date.now() - taxonomyFetchedAt < TAXONOMY_TTL) {
    return taxonomyPromise;
  }
  taxonomyFetchedAt = Date.now();
  taxonomyPromise = Promise.all([http.get('/categories'), http.get('/locations')])
    .then(([catsRes, locsRes]) => {
      const taxonomy = buildTaxonomy(
        catsRes?.data?.data || [],
        locsRes?.data?.data || []
      );
      // Don't cache an empty taxonomy if the API was temporarily unavailable.
      if (taxonomy.categories.length === 0) {
        taxonomyPromise = null;
      }
      return taxonomy;
    })
    .catch(() => {
      taxonomyPromise = null;
      return buildEmptyTaxonomy();
    });
  return taxonomyPromise;
}

function slugifyLocation(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-');
}

async function buildBrowseParams(params: Record<string, any>): Promise<Record<string, string>> {
  const taxonomy = await loadTaxonomy();
  const out: Record<string, string> = {};

  const catFromId = params.category_id ? taxonomy.slugById.get(Number(params.category_id)) : undefined;
  const subFromId = params.subcategory_id ? taxonomy.slugById.get(Number(params.subcategory_id)) : undefined;
  const categorySlug = params.category || catFromId;
  const subcategorySlug = params.subcategory || subFromId;

  if (subcategorySlug) {
    const parentSlug = taxonomy.parentBySlug.get(subcategorySlug);
    out.category = parentSlug || categorySlug || subcategorySlug;
    out.subcategory = subcategorySlug;
  } else if (categorySlug) {
    out.category = categorySlug;
  } else if (params.category_id) {
    // Unknown ID — let Laravel decide instead of silently dropping the filter.
    out.category_id = String(params.category_id);
  }

  if (params.location) {
    const raw = String(params.location);
    const lower = raw.toLowerCase();
    out.location = taxonomy.locationSlugByName.get(lower)
      || (taxonomy.locationSlugs.has(lower) ? lower : slugifyLocation(raw));
  }
  if (params.lga) out.lga = String(params.lga);
  if (params.min_price) out.min_price = String(params.min_price);
  if (params.max_price) out.max_price = String(params.max_price);
  if (params.condition) out.condition = String(params.condition);
  if (params.sort_by) out.sort_by = String(params.sort_by);
  if (params.sort_order) out.sort_order = String(params.sort_order);
  for (const [k, v] of Object.entries(params)) {
    if (k.startsWith('attr_') && v !== '' && v != null) out[k] = String(v);
  }

  out.page = String(params.page || '1');
  out.limit = String(params.limit || params.per_page || '20');
  return out;
}

async function buildSearchParams(params: Record<string, any>): Promise<Record<string, string>> {
  const taxonomy = await loadTaxonomy();
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === '' || v == null) continue;
    out[k] = String(v);
  }

  // SearchService expects category_id / subcategory_id plus a location name or slug.
  const slug = params.category || (params.category_id ? taxonomy.slugById.get(Number(params.category_id)) : undefined);
  const subSlug = params.subcategory || (params.subcategory_id ? taxonomy.slugById.get(Number(params.subcategory_id)) : undefined);
  if (subSlug) {
    const parentSlug = taxonomy.parentBySlug.get(subSlug);
    const parentId = parentSlug ? taxonomy.idBySlug.get(parentSlug) : undefined;
    if (parentId) out.category_id = String(parentId);
    const subId = taxonomy.idBySlug.get(subSlug);
    if (subId) out.subcategory_id = String(subId);
    delete out.category;
    delete out.subcategory;
  } else if (slug) {
    const id = taxonomy.idBySlug.get(slug);
    if (id) out.category_id = String(id);
    delete out.category;
  }
  if (!out.subcategory_id) delete out.subcategory_id;

  if (params.location) {
    const raw = String(params.location);
    const lower = raw.toLowerCase();
    out.location = taxonomy.locationSlugByName.get(lower)
      || (taxonomy.locationSlugs.has(lower) ? lower : slugifyLocation(raw));
  }
  return out;
}

function throwIfHttpError(res: any, endpoint: string): void {
  if (res && typeof res.status === 'number' && (res.status < 200 || res.status >= 300)) {
    const message = res?.data?.message || `Backend request failed (${res.status}) for ${endpoint}`;
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
}

async function fetchFromLaravel(endpoint: string): Promise<any> {
  if (endpoint === 'categories_data') {
    const [catsRes] = await Promise.all([
      http.get('/categories'),
    ]);
    throwIfHttpError(catsRes, endpoint);
    const cats = (catsRes?.data?.data || []);
    return { data: cats, meta: null };
  }

  if (endpoint === 'locations_data') {
    const [locRes] = await Promise.all([
      http.get('/locations'),
    ]);
    throwIfHttpError(locRes, endpoint);
    return { data: (locRes?.data?.data || []) };
  }

  if (endpoint.startsWith('ads/featured')) {
    const res = await http.get('/ads/featured');
    throwIfHttpError(res, endpoint);
    return { data: normalizeAds(res?.data?.data || []), meta: null };
  }

  if (endpoint.startsWith('search/trending')) {
    const res = await http.get('/ads', { params: { limit: 20, order_by: 'views' } });
    throwIfHttpError(res, endpoint);
    return { data: normalizeAds(res?.data?.data || []), meta: null };
  }

  if (endpoint === 'homepage_data') {
    const [featuredRes, recentRes, catsRes] = await Promise.all([
      http.get('/ads/featured'),
      http.get('/ads/recent'),
      http.get('/categories'),
    ]);
    throwIfHttpError(featuredRes, endpoint);
    throwIfHttpError(recentRes, endpoint);
    throwIfHttpError(catsRes, endpoint);
    let featured = normalizeAds(featuredRes?.data?.data || []);
    let recent = normalizeAds(recentRes?.data?.data || []);
    const categories = (catsRes?.data?.data || []);

    return {
      data: {
        featured,
        recent,
        latest: recent,
        categories,
        banners: [],
      }
    };
  }

  if (endpoint.startsWith('ads?')) {
    const params = Object.fromEntries(new URLSearchParams(endpoint.replace('ads?', '')));
    const adParams = await buildBrowseParams(params);

    const res = await http.get('/ads', { params: adParams as any });
    throwIfHttpError(res, endpoint);
    const responseData = res?.data || { data: [], meta: null };
    const mapped = normalizeAds(responseData.data || []);

    return {
      data: mapped,
      meta: responseData.meta || { total: 0, current_page: 1, per_page: 20, last_page: 1 },
    };
  }

  if (endpoint.startsWith('ads/similar?')) {
    const params = Object.fromEntries(new URLSearchParams(endpoint.replace('ads/similar?', '')));
    const adId = params.ad_id;
    const limit = parseInt(params.limit || '8', 10);
    if (!adId) {
      return { data: [], meta: null };
    }
    const res = await http.get('/ads/similar', { params: { ad_id: adId, limit } as any });
    throwIfHttpError(res, endpoint);
    const ads = res?.data?.data || [];
    if (Array.isArray(ads) && ads.length > 0) {
      return { data: normalizeAds(ads), meta: null };
    }
    return { data: [], meta: null };
  }

    if (endpoint.startsWith('ads/ranking')) {
      const params = Object.fromEntries(new URLSearchParams(endpoint.replace('ads/ranking?', '')));
      const res = await http.get('/ads/ranking', { params: params as any });
      if (res.status < 200 || res.status >= 300) {
        // Fallback: ranking can fail transiently; serve the regular ads feed instead of breaking the homepage.
        const fallbackRes = await http.get('/ads', { params: { page: params.page || '1', per_page: params.per_page || '20', sort: 'newest' } as any });
        throwIfHttpError(fallbackRes, endpoint);
        const fallbackData = fallbackRes?.data || { data: [], meta: null };
        return {
          data: normalizeAds(fallbackData.data || []),
          meta: fallbackData.meta || { total: 0, current_page: 1, per_page: 20, last_page: 1 },
        };
      }
      const responseData = res?.data || { data: [], meta: null };
      const mapped = normalizeAds(responseData.data || []);
      return {
        data: mapped,
        meta: responseData.meta || { total: 0, current_page: 1, per_page: 20, last_page: 1 },
      };
    }

    if (endpoint.startsWith('ads/')) {
     const slug = endpoint.replace('ads/', '');
     if (slug && slug.length > 0 && !slug.includes('?')) {
       const startedAt = Date.now();
       if (process.env.NODE_ENV === 'development') console.groupCollapsed('[ILIST-AD-DEBUG] fetch ad', slug);
       try {
         const res = await http.get(`/ads/${slug}`);
         if (process.env.NODE_ENV === 'development') {
           console.log('[ILIST-AD-DEBUG] fetch ad result', { slug, status: res.status, durationMs: Date.now() - startedAt, hasData: !!res?.data?.data });
         }
         throwIfHttpError(res, endpoint);
         const raw = res?.data?.data || res?.data || null;
         const ad = raw?.id ? raw : null;
         if (process.env.NODE_ENV === 'development') console.groupEnd();
         if (ad) return { data: normalizeAd(ad, true) };
         return { data: null };
       } catch (e: any) {
         if (process.env.NODE_ENV === 'development') {
           console.log('[ILIST-AD-DEBUG] fetch ad error', { slug, status: e?.status, message: e?.message, durationMs: Date.now() - startedAt });
           console.groupEnd();
         }
         throw e;
       }
     }
    const params = Object.fromEntries(new URLSearchParams(slug));
    const res = await http.get('/ads', { params: params as any });
    const responseData = res?.data || { data: [], meta: null };
    return {
      data: normalizeAds(responseData.data || []),
      meta: responseData.meta || { total: 0, current_page: 1, per_page: 20, last_page: 1 },
    };
  }

  if (endpoint.startsWith('search?')) {
    const params = Object.fromEntries(new URLSearchParams(endpoint.replace('search?', '')));
    const hasQuery = !!params.q;
    if (hasQuery) {
      let responseData: any = { data: [], meta: null };
      try {
        const searchParams = await buildSearchParams(params);
        const res = await http.get('/search', { params: searchParams as any });
        throwIfHttpError(res, endpoint);
        responseData = res?.data || { data: [], meta: null };
      } catch (e: any) {
        if (e?.status) throw e;
        console.warn('[AdsFetch] Laravel search failed', e);
      }
      const mapped = normalizeAds(responseData.data || []);
      return {
        data: mapped,
        meta: responseData.meta || { total: 0, current_page: 1, per_page: 20, last_page: 1 },
        related_ads: normalizeAds(responseData.related_ads || []),
        autocomplete_suggestions: responseData.autocomplete_suggestions || [],
      };
    }
    // ads endpoint — /ads (AdListResource)
    console.debug('[AdsFetch] Using /ads endpoint (browsing)');
    const adParams = await buildBrowseParams(params);
    const res = await http.get('/ads', { params: adParams as any });
    throwIfHttpError(res, endpoint);
    const responseData = res?.data || { data: [], meta: null };
    return {
      data: normalizeAds(responseData.data || []),
      meta: responseData.meta || { total: 0, current_page: 1, per_page: 20, last_page: 1 },
      related_ads: [],
      autocomplete_suggestions: [],
    };
  }

  if (endpoint.startsWith('search/suggestions?')) {
    const q = new URLSearchParams(endpoint.replace('search/suggestions?', '')).get('q') || '';
    const res = await http.get('/search/suggestions', { params: { q } as any });
    throwIfHttpError(res, endpoint);
    return res?.data || { categories: [], ads: [] };
  }

  return { data: [], meta: null };
}

function isPermanentError(error: any): boolean {
  if (!error) return false;
  const status = error?.status;
  // Never retry 404 (not found) or authentication/authorization errors.
  return status === 404 || status === 401 || status === 403;
}

export function useAdsList(params: Record<string, any> = {}) {
  const queryString = new URLSearchParams(params).toString();
  const cacheKey = `ads?${queryString}`;

  const { data, error, isLoading, mutate, isValidating } = useSWR(
    cacheKey,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
      refreshInterval: 60000,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  return {
    ads: data?.data || [],
    meta: data?.meta || null,
    isLoading,
    isValidating,
    isError: !!error,
    error,
    mutate,
  };
}

export function useInfiniteAds(params: Record<string, any> = {}, pageSize: number = 20) {
  const getKey = (pageIndex: number, previousPageData: any) => {
    if (previousPageData && !previousPageData.data?.length) return null;
    return `ads?limit=${pageSize}&page=${pageIndex + 1}&${new URLSearchParams(params).toString()}`;
  };

  const { data, error, isLoading, isValidating, setSize, size, mutate } = useSWRInfinite(
    getKey,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
      revalidateFirstPage: true,
      refreshInterval: 30000,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  const ads = useMemo(
    () => data?.flatMap(page => page.data || []) || [],
    [data]
  );
  const total = data?.[0]?.meta?.total || 0;
  const hasMore = ads.length < total;
  const isLoadingMore: boolean = !!(isLoading || (size > 0 && data && typeof data[size - 1] === 'undefined'));

  return {
    ads,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    isValidating,
    isError: !!error,
    error,
    loadMore: () => setSize((s) => s + 1),
    mutate,
  };
}

export function useFreshAdsFeed(params: Record<string, any> = {}, pageSize: number = 20) {
  const getKey = (pageIndex: number, previousPageData: any) => {
    if (previousPageData && !previousPageData.data?.length) return null;
    const p: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) p[k] = String(v);
    p.page = String(pageIndex + 1);
    p.per_page = String(pageSize);
    p.sort_by = p.sort_by || 'created_at';
    p.sort_order = p.sort_order || 'desc';
    return `ads?${new URLSearchParams(p).toString()}`;
  };

  const { data, error, isLoading, isValidating, setSize, size, mutate } = useSWRInfinite(
    getKey,
    fetchFromLaravel,
    {
      revalidateOnFocus: true,
      dedupingInterval: 10000,
      revalidateFirstPage: true,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  const ads = useMemo(() => {
    const flat = data?.flatMap((page: any) => page.data || []) || [];
    const seen = new Set<number | string>();
    return flat.filter((ad: any) => {
      if (!ad || ad.id == null) return false;
      if (seen.has(ad.id)) return false;
      seen.add(ad.id);
      return true;
    });
  }, [data]);

  const total = data?.[0]?.meta?.total || 0;
  const lastPage = data?.[data.length - 1];
  const hasMore = ads.length < total && (lastPage?.data?.length ?? 0) > 0;
  const isLoadingMore: boolean = !!(isLoading || (size > 0 && data && typeof data[size - 1] === 'undefined'));

  return {
    ads,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    isValidating,
    isError: !!error,
    error,
    loadMore: () => setSize((s) => s + 1),
    mutate,
  };
}

export function useDiscoveryFeed(params: Record<string, any> = {}, pageSize: number = 20) {
  const getKey = (pageIndex: number, previousPageData: any) => {
    if (previousPageData && !previousPageData.data?.length) return null;
    const p: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) p[k] = String(v);
    p.page = String(pageIndex + 1);
    p.per_page = String(pageSize);
    return `ads/ranking?${new URLSearchParams(p).toString()}`;
  };

  const { data, error, isLoading, isValidating, setSize, size, mutate } = useSWRInfinite(
    getKey,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
      revalidateFirstPage: false,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  const ads = useMemo(() => {
    const flat = data?.flatMap(page => page.data || []) || [];
    const seen = new Set<number | string>();
    return flat.filter((ad: any) => {
      if (!ad || ad.id == null) return false;
      if (seen.has(ad.id)) return false;
      seen.add(ad.id);
      return true;
    });
  }, [data]);

  const total = data?.[0]?.meta?.total || 0;
  const lastPage = data?.[data.length - 1];
  const hasMore = ads.length < total && (lastPage?.data?.length ?? 0) > 0;
  const isLoadingMore: boolean = !!(isLoading || (size > 0 && data && typeof data[size - 1] === 'undefined'));

  return {
    ads,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    isValidating,
    isError: !!error,
    error,
    loadMore: () => setSize((s) => s + 1),
    mutate,
  };
}
export function useAdDetail(slug: string) {
  const { data, error, isLoading } = useSWR(
    slug ? `ads/${slug}` : null,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 15000,
      refreshInterval: 120000,
      keepPreviousData: true,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
      onLoadingSlow: (key) => { if (process.env.NODE_ENV === 'development') console.log('[ILIST-AD-DEBUG] loading slow', key); },
    }
  );

  if (process.env.NODE_ENV === 'development') {
    console.log('[ILIST-AD-DEBUG] useAdDetail', { slug, isLoading, hasData: !!data, hasError: !!error, errorStatus: (error as any)?.status });
  }

  return {
    ad: data?.data || null,
    isLoading,
    isError: !!error,
    error,
  };
}

export function useHomepage() {
  const { data, error, isLoading } = useSWR(
    'homepage_data',
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
      refreshInterval: 120000,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  return { data: data || {}, isLoading, isError: !!error, error };
}

export function useCategories() {
  const globalCategories = useGlobalStore((s) => s.categories);
  const setGlobalCategories = useGlobalStore((s) => s.setCategories);

  const { data, error, isLoading, mutate } = useSWR(
    'categories_data',
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 600000,
      revalidateIfStale: true,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  const live = data?.data || [];

  useEffect(() => {
    if (live.length > 0) {
      setGlobalCategories(live);
    }
  }, [live, setGlobalCategories]);

  const categories = live.length > 0 ? live : globalCategories;

  return { categories, isLoading: isLoading && !error && categories.length === 0, isError: !!error, mutate };
}

export function useLocations() {
  const { data, error, isLoading } = useSWR(
    'locations_data',
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 300000,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  return { locations: data?.data || [], isLoading, isError: !!error };
}

export function useTrendingAds() {
  const { data, error, isLoading } = useSWR(
    'search/trending',
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 120000,
      refreshInterval: 300000,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  return { trending: data?.data || [], isLoading, isError: !!error };
}

export function useSearch(query: string, params: Record<string, any> = {}) {
  const debouncedQuery = useDebounce(query, 400);

  const { data, error, isLoading } = useSWR(
    debouncedQuery ? `search?q=${encodeURIComponent(debouncedQuery)}&${new URLSearchParams(params).toString()}` : null,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
      errorRetryCount: 1,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  return {
    results: data?.data || [],
    meta: data?.meta || null,
    relatedAds: (data as any)?.related_ads || [],
    suggestions: (data as any)?.autocomplete_suggestions || [],
    isLoading,
    isError: !!error,
    query: debouncedQuery,
  };
}

export function useSearchSuggestions(query: string) {
  const debouncedQuery = useDebounce(query, 300);

  const { data, error, isLoading } = useSWR(
    debouncedQuery ? `search/suggestions?q=${encodeURIComponent(debouncedQuery)}` : null,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 15000,
      errorRetryCount: 1,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  return { suggestions: data || { categories: [], ads: [] }, isLoading, isError: !!error };
}

export function useSearchInfinite(params: Record<string, any> = {}, pageSize: number = 20, enabled: boolean = true) {
  const buildParams = (pageNum: number) => {
    const p: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) p[k] = String(v);
    p.page = String(pageNum);
    p.per_page = String(pageSize);
    return new URLSearchParams(p).toString();
  };

  const getKey = (pageIndex: number, previousPageData: any) => {
    if (!enabled) return null;
    if (previousPageData && !previousPageData.data?.length) return null;
    return `search?${buildParams(pageIndex + 1)}`;
  };

  const { data, error, isLoading, isValidating, setSize, size, mutate } = useSWRInfinite(
    getKey,
    fetchFromLaravel,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
      revalidateFirstPage: false,
      errorRetryCount: 2,
      shouldRetryOnError: (error) => !isPermanentError(error),
    }
  );

  const ads = useMemo(
    () => data?.flatMap(page => page.data || []) || [],
    [data]
  );
  const total = data?.[0]?.meta?.total || 0;
  const lastPage = data?.[data.length - 1];
  const hasMore = ads.length < total && (lastPage?.data?.length ?? 0) > 0;
  const isLoadingMore: boolean = !!(isLoading || (size > 0 && data && typeof data[size - 1] === 'undefined'));
  const fallbackLevel: number = data?.[0]?.meta?.fallback_level ?? 0;
  const searchQuery: string = data?.[0]?.meta?.query || '';
  const searchEngine: string = data?.[0]?.meta?.engine || '';

  return {
    ads, total, hasMore, isLoading, isLoadingMore, isValidating,
    isError: !!error, error, fallbackLevel, searchQuery, searchEngine,
    loadMore: () => setSize((s) => s + 1), mutate,
  };
}

export function useSimilarAds(adId: string | number | null, limit: number = 8) {
  const { data, error, isLoading, mutate } = useSWR(
    adId ? `ads/similar?ad_id=${adId}&limit=${limit}` : null,
    fetchFromLaravel,
    { revalidateOnFocus: false, dedupingInterval: 120000, keepPreviousData: true, errorRetryCount: 2, shouldRetryOnError: (error) => !isPermanentError(error) }
  );

  return { similarAds: data?.data || [], isLoading, isError: !!error, error, mutate };
}

export function useRecommendations(limit: number = 10) {
  const { data: homepageData, error: hpError, isLoading: hpLoading, mutate: hpMutate } = useSWR(
    'homepage_data',
    fetchFromLaravel,
    { revalidateOnFocus: false, dedupingInterval: 60000, keepPreviousData: true, errorRetryCount: 2, shouldRetryOnError: (error) => !isPermanentError(error) }
  );

  const { data: trendingData, error: trError, isLoading: trLoading, mutate: trMutate } = useSWR(
    'search/trending',
    fetchFromLaravel,
    { revalidateOnFocus: false, dedupingInterval: 120000, keepPreviousData: true, errorRetryCount: 2, shouldRetryOnError: (error) => !isPermanentError(error) }
  );

  const recommendations = useMemo(() => {
    const seen = new Set<number | string>();
    const result: any[] = [];

    const pushUnique = (items: any[]) => {
      if (!items || !Array.isArray(items)) return;
      for (const item of items) {
        if (!item || item.id == null) continue;
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        result.push(item);
      }
    };

    // Priority order: featured > trending > latest
    pushUnique(homepageData?.featured);
    pushUnique(trendingData?.data);
    pushUnique(homepageData?.latest);

    return result.slice(0, limit);
  }, [homepageData, trendingData, limit]);

  const isLoading = hpLoading || trLoading;
  const isError = !!hpError || !!trError;
  const error = hpError || trError;
  const mutate = () => Promise.all([hpMutate(), trMutate()]);

  return { recommendations, isLoading, isError, error, mutate };
}
