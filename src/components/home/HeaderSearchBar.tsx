'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { http } from '@/lib/http-client';
import {
  Search, MapPin, X, ChevronDown, Loader2, Clock, TrendingUp,
  ArrowRight, Package,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getAdImageUrl } from '@/lib/utils';
import { getCategoryIcon } from '@/lib/categoryIcons';
import { safeArray, safeSlice } from '@/lib/safe-data';
import type { ApiCategory } from './headerUtils';

const RECENT_SEARCHES_KEY = 'ilist_recent_searches';
const MAX_RECENT_SEARCHES = 5;

const PLACEHOLDER_EXAMPLES = [
  'iPhones and smartphones',
  'Android phones and accessories',
  'Laptops and MacBooks',
  'Desktop computers',
  'Smart TVs and entertainment',
  'Gaming consoles and accessories',
  'Cameras and photography equipment',
  'Tablets and iPads',
  'Smartwatches and gadgets',
  'Cars for sale',
  'Tokunbo cars',
  'Nigerian-used cars',
  'SUVs and crossovers',
  'Motorcycles and scooters',
  'Trucks and commercial vehicles',
  'Vehicle spare parts',
  'Car accessories',
  'Houses for sale',
  'Apartments for rent',
  'Land and plots for sale',
  'Short-let apartments',
  'Office spaces',
  'Commercial properties',
  'Self-contained apartments',
  "Men's fashion",
  "Women's fashion",
  'Shoes and sneakers',
  'Bags and accessories',
  'Watches and jewellery',
  'Beauty and skincare products',
  "Children's clothing",
  'Sofas and living room furniture',
  'Beds and mattresses',
  'Kitchen appliances',
  'Refrigerators and freezers',
  'Washing machines',
  'Home decorations',
  'Generators and inverters',
  'Remote jobs',
  'Full-time jobs',
  'Part-time jobs',
  'Freelance services',
  'Web development services',
  'Graphics design services',
  'Professional services',
  'Sports and fitness equipment',
  'Musical instruments',
  'Baby products',
  'Books and educational materials',
  'Agricultural equipment',
  'Pets and pet accessories',
  'Business equipment',
  'Industrial machinery',
];

interface HeaderSearchBarProps {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  selectedCategorySlug: string;
  setSelectedCategorySlug: (value: string) => void;
  selectedLocationState: string;
  showSearchDropdown: boolean;
  setShowSearchDropdown: (value: boolean) => void;
  searchResults: any;
  isSearching: boolean;
  recentSearches: string[];
  setRecentSearches: (value: string[]) => void;
  apiCategories: ApiCategory[];
  searchRef: React.RefObject<HTMLDivElement>;
  searchTimeoutRef: React.MutableRefObject<NodeJS.Timeout | null>;
  onOpenLocationModal: () => void;
  onPerformSearch: (query: string) => Promise<void>;
  onSaveRecentSearch: (term: string) => void;
  onSearch: () => void;
  onSearchResultClick: (type: 'ad' | 'category', item: any) => void;
  onRecentSearchClick: (term: string) => void;
  onRemoveRecentSearch: (e: React.MouseEvent, term: string) => void;
}

export default function HeaderSearchBar({
  searchQuery,
  setSearchQuery,
  selectedCategorySlug,
  setSelectedCategorySlug,
  selectedLocationState,
  showSearchDropdown,
  setShowSearchDropdown,
  searchResults,
  isSearching,
  recentSearches,
  setRecentSearches,
  apiCategories,
  searchRef,
  searchTimeoutRef,
  onOpenLocationModal,
  onPerformSearch,
  onSaveRecentSearch,
  onSearch,
  onSearchResultClick,
  onRecentSearchClick,
  onRemoveRecentSearch,
}: HeaderSearchBarProps) {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const [placeholderKey, setPlaceholderKey] = useState(0);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isFocused, setIsFocused] = useState(false);
  const [isPlaceholderVisible, setIsPlaceholderVisible] = useState(true);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [navCategories, setNavCategories] = useState<any[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const categoryCloseTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const openCategories = () => {
    if (categoryCloseTimeoutRef.current) {
      clearTimeout(categoryCloseTimeoutRef.current);
      categoryCloseTimeoutRef.current = null;
    }
    setCategoriesOpen(true);
  };

  const scheduleCloseCategories = () => {
    if (categoryCloseTimeoutRef.current) clearTimeout(categoryCloseTimeoutRef.current);
    categoryCloseTimeoutRef.current = setTimeout(() => {
      setCategoriesOpen(false);
      categoryCloseTimeoutRef.current = null;
    }, 180);
  };
  useEffect(() => {
    if (!categoriesOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCategoriesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [categoriesOpen]);

  useEffect(() => {
    return () => {
      if (categoryCloseTimeoutRef.current) clearTimeout(categoryCloseTimeoutRef.current);
    };
  }, []);
  useEffect(() => {
    http.get('/categories').then((res) => {
      if (Array.isArray(res.data?.data)) setNavCategories(res.data.data.slice(0, 12));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    const prefersReduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || isFocused || searchQuery) return;
    const interval = setInterval(() => {
      setIsPlaceholderVisible(false);
      setTimeout(() => {
        setPlaceholderIndex((prev) => (prev + 1) % PLACEHOLDER_EXAMPLES.length);
        setPlaceholderKey((prev) => prev + 1);
        setIsPlaceholderVisible(true);
      }, 300);
    }, 2700);
    return () => clearInterval(interval);
  }, [isFocused, searchQuery]);

  useEffect(() => {
    const saved = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (saved) {
      try {
        setRecentSearches(JSON.parse(saved));
      } catch {
        setRecentSearches([]);
      }
    }
  }, [setRecentSearches]);

  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      onPerformSearch(searchQuery);
    }, 300);
    
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchQuery, onPerformSearch, searchTimeoutRef]);

  return (
    <div
      className="w-full bg-[#3db83a] border border-[#3db83a] rounded-[16px] shadow-[0_4px_16px_rgba(15,23,42,0.08)] p-px transition-shadow duration-200 hover:shadow-[0_6px_20px_rgba(15,23,42,0.10)]"
    >
        <div className="relative flex w-full items-center gap-0 bg-white rounded-[15px]" ref={searchRef}>
          <div
            className="hidden md:flex items-center relative"
            ref={dropdownRef}
            onMouseEnter={openCategories}
            onMouseLeave={scheduleCloseCategories}
          >
            <button
              type="button"
              onClick={() => setCategoriesOpen((p) => !p)}
              className="h-[50px] min-w-[70px] shrink-0 px-3 inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-l-xl"
              aria-expanded={categoriesOpen}
              aria-haspopup="true"
            >
              All Categories <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${categoriesOpen ? 'rotate-180' : ''}`} />
            </button>
            {categoriesOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-[316px] bg-white rounded-xl shadow-lg border border-slate-100 p-2 z-[9999]">
                {navCategories.map((c: any) => (
                  <a key={c.id} href={`/ads?category=${encodeURIComponent(c.slug)}`} className="block px-3 py-2 text-sm text-slate-700 hover:bg-primary-50">{c.name}</a>
                ))}
              </div>
            )}
          </div>
          <div className="relative group flex-1 min-w-[300px] md:flex-1 md:min-w-0 md:ml-0 lg:flex-1 lg:w-auto lg:ml-0">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <Search className="w-5 h-5 text-slate-400 group-focus-within:text-primary-600 transition-colors" />
          </div>
          <div className="relative w-full">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(true);
              }}
              onFocus={() => { setShowSearchDropdown(true); setIsFocused(true); }}
              onBlur={() => setIsFocused(false)}
              onKeyDown={(e) => e.key === 'Enter' && onSearch()}
               className="w-full h-[50px] pl-9 pr-12 bg-slate-50/70 rounded-l-xl rounded-r-none border border-gray-200/70 hover:border-primary-300 focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 text-[15px] font-medium text-slate-900 placeholder:text-slate-400 transition-all duration-200"
              autoComplete="off"
              autoCorrect="off"
              spellCheck="false"
              aria-label="Search listings"
            />
              {!searchQuery && (
                <span 
                  className="absolute left-9 top-1/2 -translate-y-1/2 text-[15px] font-medium text-slate-400 pointer-events-none pr-10 truncate max-w-[calc(100%-3rem)]"
                >
                  Find...{' '}
                  {isMounted ? (
                    <span 
                      key={placeholderKey}
                      aria-hidden="true"
                      className={`inline-block text-[15px] font-semibold text-slate-500 transition-opacity duration-300 ${
                        isPlaceholderVisible ? 'opacity-100' : 'opacity-0'
                      }`}
                    >
                      {PLACEHOLDER_EXAMPLES[placeholderIndex]}
                    </span>
                  ) : null}
                </span>
              )}
          </div>
          {isSearching && (
            <div className="absolute inset-y-0 right-3 flex items-center">
              <Loader2 className="w-5 h-5 text-primary-600 animate-spin" />
            </div>
          )}
          {searchQuery && !isSearching && (
            <button
              onClick={() => setSearchQuery('')}
              type="button"
              className="absolute inset-y-0 right-2 my-auto h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenLocationModal}
          className="h-[50px] min-w-0 md:min-w-[44px] lg:min-w-[150px] max-w-[180px] px-2 md:px-2.5 lg:px-3 inline-flex items-center gap-2 rounded-none border border-gray-200/70 bg-slate-50/70 text-slate-700 hover:border-primary-300 hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-primary-100 focus:border-primary-500 transition-colors shrink-0"
          aria-label={`Choose your location. Current location: ${selectedLocationState}`}
          title={selectedLocationState}
        >
          <MapPin className="w-4 h-4 text-primary-600 flex-shrink-0" />
          <span className="hidden md:inline text-sm font-medium truncate">{selectedLocationState}</span>
          <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0 ml-auto hidden sm:block" />
        </button>

        <button
          onClick={onSearch}
          type="button"
          className="h-[50px] px-3 lg:px-5 inline-flex items-center justify-center gap-2 rounded-none bg-primary-600 text-white text-sm font-semibold shadow-sm hover:bg-primary-700 active:bg-primary-800 transition-colors shrink-0"
          aria-label="Search listings"
        >
          <Search className="w-4 h-4" />
          <span className="hidden md:inline">Search</span>
        </button>
      </div>
  
      {/* Search Dropdown */}
      {showSearchDropdown && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-100 z-[9999] overflow-hidden animate-fade-in">
          <div className="max-h-[420px] overflow-y-auto custom-scrollbar">
            {searchQuery.length >= 2 && searchResults ? (
              <>
          
                    {safeArray(searchResults?.ads).length > 0 && (
                  <div className="p-3">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 py-2 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-accent-600 rounded-full"></span>
                      ADS
                    </p>
                    {safeSlice(safeArray(searchResults?.ads), 0, 5).map((ad: any) => (
                      <button
                        key={ad.id}
                        onClick={() => onSearchResultClick('ad', ad)}
                        className="w-full flex items-center gap-3 px-3 py-3 hover:bg-primary-50 rounded-xl transition-colors text-left"
                      >
                        {getAdImageUrl(ad) ? (
                          <div className="relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 shadow-sm">
                            <Image src={getAdImageUrl(ad)} alt="" fill sizes="48px" className="object-cover" />
                          </div>
                        ) : (
                          <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center">
                            <Package className="w-6 h-6 text-slate-400" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{ad.title}</p>
                          <p className="text-sm font-bold text-primary-600">â‚¦{ad.price?.toLocaleString()}</p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-slate-300" />
                      </button>
                    ))}
                  </div>
                )}
            
                    {safeArray(searchResults?.categories).length > 0 && (
                  <div className="p-3 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 py-2 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-accent-600 rounded-full"></span>
                      CATEGORIES
                    </p>
                    {safeSlice(safeArray(searchResults?.categories), 0, 5).map((cat: any) => (
                      <button
                        key={cat.id}
                        onClick={() => onSearchResultClick('category', cat)}
                        className="w-full flex items-center gap-3 px-3 py-3 hover:bg-accent-50 rounded-xl transition-colors text-left"
                      >
                        {(() => { const Icon = getCategoryIcon(cat.icon); return <Icon className="w-5 h-5 text-primary-600" />; })()}
                        <span className="text-sm text-slate-700 flex-1">{cat.name}</span>
                        <ArrowRight className="w-4 h-4 text-slate-300" />
                      </button>
                    ))}
                  </div>
                )}
            
                 {safeArray(searchResults?.ads).length > 0 || safeArray(searchResults?.categories).length > 0 ? (
                  <div className="border-t border-slate-100 p-2">
                    <button
                      onClick={() => {
                        onSaveRecentSearch(searchQuery.trim());
                        setShowSearchDropdown(false);
                        router.push(`/ads?q=${encodeURIComponent(searchQuery)}`);
                      }}
                      className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-xl transition-colors"
                    >
                      View all results for &quot;{searchQuery}&quot;
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="p-8 text-center">
                    <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3">
                      <Search className="w-8 h-8 text-slate-300" />
                    </div>
                    <p className="text-sm text-slate-500">No results found for &quot;{searchQuery}&quot;</p>
                    <button
                      onClick={() => {
                        onSaveRecentSearch(searchQuery.trim());
                        setShowSearchDropdown(false);
                        router.push(`/ads?q=${encodeURIComponent(searchQuery)}`);
                      }}
                      className="mt-3 text-sm text-primary-600 hover:text-primary-700 font-medium"
                    >
                      View all ads
                    </button>
                  </div>
                )}
              </>
            ) : searchQuery.length < 2 ? (
              <div className="p-3">
                {recentSearches.length > 0 && (
                  <div className="mb-3">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 py-2 flex items-center gap-2">
                      <Clock className="w-3 h-3" />
                      Recent Searches
                    </p>
                    {recentSearches.map((term, idx) => (
                      <button
                        key={idx}
                        onClick={() => onRecentSearchClick(term)}
                        className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 rounded-xl transition-colors text-left"
                      >
                        <Clock className="w-4 h-4 text-slate-400" />
                        <span className="text-sm text-slate-700 flex-1">{term}</span>
                        <button
                          onClick={(e) => onRemoveRecentSearch(e, term)}
                          className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <X className="w-3 h-3 text-slate-400" />
                        </button>
                      </button>
                    ))}
                  </div>
                )}
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 py-2 flex items-center gap-2">
                    <TrendingUp className="w-3 h-3" />
                    Trending
                  </p>
                  {['iPhone 15', 'Toyota Camry', 'Laptop', 'House for rent', 'Samsung Galaxy'].map((term) => (
                    <button
                      key={term}
                      onClick={() => {
                        setSearchQuery(term);
                        setShowSearchDropdown(true);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 rounded-xl transition-colors text-left"
                    >
                      <TrendingUp className="w-4 h-4 text-slate-400" />
                      <span className="text-sm text-slate-700">{term}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
