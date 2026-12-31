'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, Clock, TrendingUp, ArrowRight, Loader2, ArrowLeft, MapPin, Sliders, Grid3X3, ChevronRight, ChevronLeft } from 'lucide-react';
import { useGlobalStore } from '@/lib/store';
import { api } from '@/lib/api';
import { parseQuery } from '@/lib/search-query';
import { getAdImageUrl } from '@/lib/utils';
import { SafeImage } from '@/components/ui/SafeImage';
import { http } from '@/lib/http-client';
import { getCategoryIcon } from '@/lib/categoryIcons';

const RECENT_SEARCHES_KEY = 'ilist_recent_searches_mobile';
const MAX_RECENT = 8;

interface SuggestionItem {
  type: 'ad' | 'category' | 'location';
  data: any;
}

interface MobileSearchPageProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function MobileSearchPage({ isOpen, onClose }: MobileSearchPageProps) {
  const router = useRouter();
  const { selectedLocation } = useGlobalStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionItem[] | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browsePath, setBrowsePath] = useState<any[]>([]);
  const [allCategories, setAllCategories] = useState<any[]>([]);
  const [catQuery, setCatQuery] = useState('');

  const parsed = parseQuery(query);

  useEffect(() => {
    const saved = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (saved) {
      try { setRecentSearches(JSON.parse(saved)); } catch { setRecentSearches([]); }
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
      setQuery('');
      setSuggestions(null);
      setHighlightedIndex(-1);
      setBrowseOpen(false);
      setBrowsePath([]);
      setCatQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || allCategories.length > 0) return;
    http.get('/categories').then((res) => {
      if (Array.isArray(res?.data?.data)) setAllCategories(res.data.data);
    }).catch(() => {});
  }, [isOpen, allCategories.length]);

  const saveRecentSearch = useCallback((term: string) => {
    if (!term.trim()) return;
    const updated = [term, ...recentSearches.filter(s => s !== term)].slice(0, MAX_RECENT);
    setRecentSearches(updated);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  }, [recentSearches]);

  const fetchSuggestions = useCallback(async (q: string) => {
    if (q.length < 2) { setSuggestions(null); return; }
    setIsSearching(true);
    try {
      const res = await api.get(`/search/suggestions?q=${encodeURIComponent(q)}`);
      const data = res?.data?.data || res?.data || { categories: [], ads: [], locations: [] };
      const items: SuggestionItem[] = [];
      (data.ads || []).slice(0, 4).forEach((a: any) => items.push({ type: 'ad', data: a }));
      (data.categories || []).slice(0, 4).forEach((c: any) => items.push({ type: 'category', data: c }));
      (data.locations || []).slice(0, 4).forEach((l: any) => items.push({ type: 'location', data: l }));
      setSuggestions(items.length > 0 ? items : null);
      setHighlightedIndex(-1);
    } catch {
      setSuggestions(null);
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => fetchSuggestions(query), 250);
    return () => { if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current); };
  }, [query, fetchSuggestions]);

  const handleSubmit = (term?: string) => {
    const searchTerm = (term || query).trim();
    if (!searchTerm) return;
    saveRecentSearch(searchTerm);
    onClose();
    const params = new URLSearchParams();
    params.append('q', parsed.keyword || searchTerm);
    if (selectedLocation?.slug) params.append('location', selectedLocation.slug);
    if (selectedLocation?.lga) params.append('lga', selectedLocation.lga);
    if (parsed.location && !selectedLocation?.slug) params.append('location', parsed.location);
    if (parsed.category) params.append('category', parsed.category);
    router.push(`/ads?${params.toString()}`);
  };

  const handleSuggestionClick = (item: SuggestionItem) => {
    const label = item.data.title || item.data.name || '';
    saveRecentSearch(label || query);
    onClose();
    if (item.type === 'ad' && item.data.slug) {
      router.push(`/ad/${item.data.slug}`);
    } else if (item.type === 'category') {
      router.push(`/ads?category=${item.data.slug}`);
    } else if (item.type === 'location') {
      router.push(`/ads?location=${item.data.slug || item.data.name?.toLowerCase()}`);
    }
  };

  const handleBack = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const items = suggestions || [];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev + 1) % Math.max(items.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev <= 0 ? Math.max(items.length - 1, 0) : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < items.length) {
        handleSuggestionClick(items[highlightedIndex]);
      } else {
        handleSubmit();
      }
    } else if (e.key === 'Escape') {
      handleBack();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleBack();
    };
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, handleBack]);

  const showParsedHint = parsed.keyword && parsed.keyword !== query && query.length >= 2;

  return (
    <div
      className={`fixed inset-0 z-[150] md:hidden transition-all duration-300 ease-out ${
        isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        className={`absolute inset-0 bg-white transition-all duration-300 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div
          className="px-4 pt-12 pb-3"
          style={{
            background: 'linear-gradient(135deg, #00B53F 0%, #009E38 50%, #008C31 100%)',
          }}
        >
          <div className="flex items-center gap-3">
            <button onClick={handleBack} className="p-1 -ml-1 active:bg-white/10 rounded-full transition-colors">
              <ArrowLeft className="w-6 h-6 text-white" />
            </button>
            <div className="flex-1 relative">
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search phones, cars, properties..."
                className="w-full pl-4 pr-10 py-2.5 bg-white/15 backdrop-blur-sm text-white placeholder-white/60 rounded-lg border border-white/20 focus:outline-none focus:ring-2 focus:ring-white/40 focus:border-transparent text-sm"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
              {query && (
                <button
                  onClick={() => { setQuery(''); setSuggestions(null); inputRef.current?.focus(); }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5"
                >
                  <X className="w-4 h-4 text-white/70" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-y-auto px-4 pb-6" style={{ height: 'calc(100vh - 60px)' }}>
          {isSearching ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 text-primary-600 animate-spin" />
            </div>
          ) : suggestions && suggestions.length > 0 ? (
            <div className="mt-3">
              {showParsedHint && (
                <div className="px-3 py-2 mb-2 bg-blue-50 rounded-lg">
                  <p className="text-xs text-blue-700 flex items-center gap-1.5">
                    <Sliders className="w-3 h-3" />
                    Searching <strong>&ldquo;{parsed.keyword}&rdquo;</strong>
                    {parsed.location && <span> in <strong>{parsed.location}</strong></span>}
                  </p>
                </div>
              )}

              {suggestions.some(s => s.type === 'ad') && (
                <div className="mb-4">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5 px-1">
                    <Search className="w-3 h-3" />
                    Products
                  </p>
                  {suggestions.filter(s => s.type === 'ad').map((item, idx) => (
                    <button
                      key={`ad-${item.data.id}`}
                      onClick={() => handleSuggestionClick(item)}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-colors text-left ${
                        idx === highlightedIndex ? 'bg-primary-50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <div className="w-12 h-12 bg-gray-100 rounded-xl flex-shrink-0 flex items-center justify-center overflow-hidden">
                        {getAdImageUrl(item.data) ? (
                          <SafeImage
                            src={getAdImageUrl(item.data)}
                            alt=""
                            className="object-cover w-full h-full"
                            containerClassName="w-full h-full"
                          />
                        ) : (
                          <Search className="w-5 h-5 text-gray-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{item.data.title}</p>
                        <p className="text-sm font-semibold text-primary-600">
                          ₦{(item.data.price || 0).toLocaleString()}
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {suggestions.some(s => s.type === 'category') && (
                <div className="mb-4">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5 px-1">
                    Categories
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.filter(s => s.type === 'category').map((item, idx) => (
                      <button
                        key={`cat-${item.data.id}`}
                        onClick={() => handleSuggestionClick(item)}
                        className="px-3 py-2 bg-gray-50 rounded-full text-sm text-gray-700 active:bg-gray-100 transition-colors"
                      >
                        {item.data.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {suggestions.some(s => s.type === 'location') && (
                <div className="mb-4">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5 px-1">
                    <MapPin className="w-3 h-3" />
                    Locations
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.filter(s => s.type === 'location').map((item, idx) => (
                      <button
                        key={`loc-${item.data.id}`}
                        onClick={() => handleSuggestionClick(item)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 rounded-full text-sm text-gray-700 active:bg-gray-100 transition-colors"
                      >
                        <MapPin className="w-3 h-3 text-gray-400" />
                        {item.data.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                onClick={() => handleSubmit()}
                className="w-full mt-2 py-3 text-sm font-medium text-primary-600 bg-primary-50 rounded-xl active:bg-primary-100 transition-colors"
              >
                View all results for &ldquo;{query}&rdquo;
              </button>
            </div>
          ) : suggestions && suggestions.length === 0 && query.length >= 2 ? (
            <div className="mt-6 py-12 text-center">
              <Search className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No results for &ldquo;{query}&rdquo;</p>
              <button
                onClick={() => handleSubmit()}
                className="mt-3 text-sm text-primary-600 font-medium active:text-primary-700"
              >
                Browse all listings
              </button>
            </div>
          ) : (
            <>
              <div className="mb-5 mt-3">
                <button
                  type="button"
                  onClick={() => { setBrowseOpen((v) => !v); setBrowsePath([]); setCatQuery(''); }}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-gray-200 bg-white text-left active:bg-gray-50"
                  aria-expanded={browseOpen}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center shrink-0">
                      <Grid3X3 className="w-4 h-4 text-primary-600" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-gray-900">All Categories</span>
                      <span className="block text-[11px] text-gray-500">Browse by category</span>
                    </span>
                  </span>
                  <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${browseOpen ? 'rotate-90' : ''}`} />
                </button>

                {browseOpen && (
                  <div className="mt-2 rounded-xl border border-gray-200 bg-white overflow-hidden">
                    <div className="p-2 border-b border-gray-100">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          value={catQuery}
                          onChange={(e) => setCatQuery(e.target.value)}
                          placeholder="Search categories..."
                          aria-label="Search categories"
                          className="w-full h-9 pl-8 pr-8 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400"
                        />
                        {catQuery && (
                          <button type="button" aria-label="Clear category search" onClick={() => setCatQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-gray-400">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {catQuery.trim() ? (() => {
                      const q = catQuery.trim().toLowerCase();
                      const out: { name: string; slug: string; path: string }[] = [];
                      const walk = (nodes: any[], parents: string[]) => {
                        for (const n of nodes || []) {
                          const p = [...parents, n.name];
                          if (n.name?.toLowerCase().includes(q) || p.join(' ').toLowerCase().includes(q)) out.push({ name: n.name, slug: n.slug, path: p.join(' → ') });
                          const kids = (n.active_children?.length ? n.active_children : n.children) || [];
                          if (kids.length) walk(kids, p);
                        }
                      };
                      walk(allCategories, []);
                      const results = out.slice(0, 30);
                      return (
                        <div className="max-h-[45vh] overflow-y-auto py-1">
                          {results.length === 0 ? <div className="px-3 py-6 text-sm text-gray-500 text-center">No categories found</div> : results.map((r) => (
                            <button key={`${r.slug}-${r.path}`} type="button" onClick={() => { onClose(); router.push(`/ads?category=${encodeURIComponent(r.slug)}`); }} className="w-full text-left px-3 py-2.5 hover:bg-primary-50 active:bg-primary-50">
                              <div className="text-sm font-medium text-gray-800 truncate">{r.name}</div>
                              <div className="text-[11px] text-gray-500 truncate">{r.path}</div>
                            </button>
                          ))}
                        </div>
                      );
                    })() : (() => {
                      const current = browsePath.length === 0 ? null : browsePath[browsePath.length - 1];
                      const items = browsePath.length === 0 ? allCategories : ((current?.active_children?.length ? current.active_children : current?.children) || []);
                      return (
                        <div>
                          <div className="px-3 py-2 border-b border-gray-100 flex items-center gap-2 min-h-[40px]">
                            {browsePath.length > 0 ? (
                              <button type="button" onClick={() => setBrowsePath((p) => p.slice(0, -1))} className="inline-flex items-center gap-1 text-sm font-medium text-primary-700">
                                <ChevronLeft className="w-4 h-4" /> Back
                              </button>
                            ) : null}
                            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 truncate">
                              {browsePath.length === 0 ? 'Main Categories' : current?.name}
                            </span>
                          </div>
                          <div className="max-h-[45vh] overflow-y-auto py-1">
                            {items.map((cat: any) => {
                              const kids = (cat.active_children?.length ? cat.active_children : cat.children) || [];
                              const Icon = getCategoryIcon(cat.icon);
                              return (
                                <div key={cat.id} className="flex items-stretch">
                                  <button type="button" onClick={() => { onClose(); router.push(`/ads?category=${encodeURIComponent(cat.slug)}`); }} className="flex-1 flex items-center gap-2.5 px-3 py-2.5 text-sm text-gray-700 hover:bg-primary-50 text-left min-w-0">
                                    {browsePath.length === 0 && <Icon className="w-4 h-4 text-primary-600 shrink-0" />}
                                    <span className="truncate">{cat.name}</span>
                                  </button>
                                  {kids.length > 0 && (
                                    <button type="button" aria-label={`Open ${cat.name}`} onClick={() => setBrowsePath((p) => [...p, cat])} className="px-3 border-l border-gray-100 text-gray-400 hover:text-primary-700 hover:bg-primary-50">
                                      <ChevronRight className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                            {items.length === 0 && <div className="px-3 py-6 text-sm text-gray-500 text-center">No subcategories</div>}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {recentSearches.length > 0 && (
                <div className="mb-5 mt-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                      <Clock className="w-3 h-3" />
                      Recent
                    </p>
                    <button
                      onClick={() => { setRecentSearches([]); localStorage.removeItem(RECENT_SEARCHES_KEY); }}
                      className="text-xs text-gray-400 active:text-gray-600"
                    >
                      Clear all
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map((term, i) => (
                      <button
                        key={i}
                        onClick={() => { setQuery(term); inputRef.current?.focus(); }}
                        className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 rounded-full text-sm text-gray-700 active:bg-gray-100 transition-colors"
                      >
                        <Clock className="w-3 h-3 text-gray-400" />
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-2">
                  <TrendingUp className="w-3 h-3" />
                  Trending
                </p>
                <div className="flex flex-wrap gap-2">
                  {['iPhone 16', 'Toyota Camry', 'Laptop', 'Generator', 'Land for Sale', 'Air conditioner', 'Samsung Galaxy', 'House for rent'].map((term, i) => (
                    <button
                      key={i}
                      onClick={() => { setQuery(term); inputRef.current?.focus(); }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 rounded-full text-sm text-gray-700 active:bg-gray-100 transition-colors"
                    >
                      <TrendingUp className="w-3 h-3 text-gray-400" />
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
