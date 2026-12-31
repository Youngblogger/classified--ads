'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronRight, Grid3X3, Search, X } from 'lucide-react';
import { getCategoryIcon } from '@/lib/categoryIcons';
import type { ApiCategory } from './headerUtils';

type Cat = ApiCategory & { children?: Cat[]; active_children?: Cat[] };

function getChildren(cat?: Cat | null): Cat[] {
  if (!cat) return [];
  const kids = (cat.active_children && cat.active_children.length ? cat.active_children : cat.children) || [];
  return Array.isArray(kids) ? (kids as Cat[]) : [];
}

type SearchResult = {
  path: string;
  name: string;
  slug: string;
  level: number;
};

function buildIndex(categories: Cat[]): SearchResult[] {
  const out: SearchResult[] = [];
  const walk = (nodes: Cat[], parents: string[]) => {
    for (const node of nodes) {
      const pathParts = [...parents, node.name];
      out.push({ path: pathParts.join(' ? '), name: node.name, slug: node.slug, level: pathParts.length });
      const kids = getChildren(node);
      if (kids.length) walk(kids, pathParts);
    }
  };
  walk(categories, []);
  return out;
}

interface Props {
  categories: Cat[];
  /** 'desktop' renders the header trigger+hover panels; 'mobile' renders click-to-expand panel */
  mode?: 'desktop' | 'mobile';
  onNavigate?: () => void;
  triggerClassName?: string;
  label?: string;
}

export default function AllCategoriesMegaMenu({
  categories,
  mode = 'desktop',
  onNavigate,
  triggerClassName,
  label = 'All Categories',
}: Props) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const openTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [activeMainId, setActiveMainId] = useState<number | null>(null);
  const [activeSubId, setActiveSubId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [mobilePath, setMobilePath] = useState<Cat[]>([]); // drilldown stack
  const [openDirection, setOpenDirection] = useState<'right' | 'left'>('right');

  const mains = useMemo(() => (Array.isArray(categories) ? categories : []), [categories]);
  const activeMain = useMemo(() => mains.find((c) => c.id === activeMainId) || null, [mains, activeMainId]);
  const subs = useMemo(() => getChildren(activeMain), [activeMain]);
  const activeSub = useMemo(() => subs.find((c) => c.id === activeSubId) || null, [subs, activeSubId]);
  const children = useMemo(() => getChildren(activeSub), [activeSub]);

  const index = useMemo(() => buildIndex(mains), [mains]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return index.filter((r) => r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q)).slice(0, 20);
  }, [index, query]);

  const clearTimers = () => {
    if (closeTimeoutRef.current) { clearTimeout(closeTimeoutRef.current); closeTimeoutRef.current = null; }
    if (openTimeoutRef.current) { clearTimeout(openTimeoutRef.current); openTimeoutRef.current = null; }
  };

  const openMenu = () => {
    clearTimers();
    setOpen(true);
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimeoutRef.current = setTimeout(() => {
      setOpen(false);
      setActiveMainId(null);
      setActiveSubId(null);
      setQuery('');
    }, 220);
  };

  const scheduleOpen = () => {
    clearTimers();
    openTimeoutRef.current = setTimeout(() => setOpen(true), 80);
  };

  const closeMenu = () => {
    clearTimers();
    setOpen(false);
    setActiveMainId(null);
    setActiveSubId(null);
    setQuery('');
    setMobilePath([]);
  };
  const closeMenuRef = useRef(closeMenu);
  closeMenuRef.current = closeMenu;

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) closeMenuRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenuRef.current();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Decide opening direction (desktop) to avoid viewport overflow.
  useEffect(() => {
    if (!open || mode !== 'desktop') return;
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceRight = window.innerWidth - rect.left;
    // need ~840px for 3 panels
    setOpenDirection(spaceRight < 860 ? 'left' : 'right');
  }, [open, mode, activeMainId, activeSubId]);

  useEffect(() => {
    if (open && mode === 'desktop') {
      // focus search after open for accessibility without stealing scroll oddly
      const t = setTimeout(() => searchInputRef.current?.focus({ preventScroll: true }), 60);
      return () => clearTimeout(t);
    }
  }, [open, mode]);

  const navigateTo = (slug: string) => {
    closeMenu();
    onNavigate?.();
    router.push(`/ads?category=${encodeURIComponent(slug)}`);
  };

  const onMainEnter = (cat: Cat) => {
    if (mode !== 'desktop') return;
    clearTimers();
    setActiveMainId(cat.id);
    setActiveSubId(null);
  };

  const onSubEnter = (cat: Cat) => {
    if (mode !== 'desktop') return;
    clearTimers();
    setActiveSubId(cat.id);
  };

  // Mobile drilldown
  const mobileCurrent = mobilePath.length === 0 ? { title: 'All Categories', items: mains } : { title: mobilePath[mobilePath.length - 1].name, items: getChildren(mobilePath[mobilePath.length - 1]) };
  const mobileDrill = (cat: Cat) => {
    const kids = getChildren(cat);
    if (kids.length > 0) {
      setMobilePath((p) => [...p, cat]);
    } else {
      navigateTo(cat.slug);
    }
  };
  const mobileBack = () => setMobilePath((p) => p.slice(0, -1));

  const showSubs = mode === 'desktop' && !!activeMain && subs.length > 0;
  const showChildren = mode === 'desktop' && !!activeSub && children.length > 0;

  const panelBase = 'bg-white border border-gray-200 shadow-[0_10px_30px_rgba(15,23,42,0.12)] rounded-[3px] overflow-visible';

  const renderSearch = (mobile = false) => (
    <div className={`p-2 border-b border-gray-100 ${mobile ? '' : ''}`}>
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          ref={mobile ? undefined : searchInputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search categories..."
          aria-label="Search categories"
          className="w-full h-9 pl-8 pr-8 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => { setQuery(''); searchInputRef.current?.focus(); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-gray-400 hover:text-gray-600"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  const renderSearchResults = () => {
    if (!query.trim()) return null;
    return (
      <div className="max-h-none overflow-visible py-1">
        {results.length === 0 ? (
          <div className="px-3 py-6 text-sm text-gray-500 text-center">No categories found for &quot;{query.trim()}&quot;</div>
        ) : (
          results.map((r) => (
            <button
              key={`${r.slug}-${r.path}`}
              type="button"
              onClick={() => navigateTo(r.slug)}
              className="w-full text-left px-3 py-2 hover:bg-primary-50 transition-colors"
            >
              <div className="text-sm font-medium text-gray-800 truncate">{r.name}</div>
              <div className="text-[11px] text-gray-500 truncate">{r.path}</div>
            </button>
          ))
        )}
      </div>
    );
  };

  const renderMainList = () => (
    <div className="max-h-none overflow-visible py-1">
      {mains.map((cat) => {
        const Icon = getCategoryIcon(cat.icon);
        const hasKids = getChildren(cat).length > 0;
        const active = activeMainId === cat.id;
        return (
          <div key={cat.id} onMouseEnter={() => onMainEnter(cat)}>
            <button
              type="button"
              onClick={() => navigateTo(cat.slug)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors ${active ? 'bg-primary-50 text-primary-700' : 'text-gray-700 hover:bg-primary-50 hover:text-primary-700'}`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-primary-600' : 'text-primary-600'}`} />
              <span className="truncate flex-1 text-left">{cat.name}</span>
              {hasKids && <ChevronRight className={`w-4 h-4 shrink-0 ${active ? 'text-primary-500' : 'text-gray-400'}`} />}
            </button>
          </div>
        );
      })}
    </div>
  );

  const renderSubList = () => (
    <div className="max-h-none overflow-visible py-1">
      <div className="px-3 py-2 border-b border-gray-100">
        <button type="button" onClick={() => activeMain && navigateTo(activeMain.slug)} className="text-xs font-semibold uppercase tracking-wider text-gray-500 hover:text-primary-700">
          {activeMain?.name}
        </button>
      </div>
      {subs.map((cat) => {
        const hasKids = getChildren(cat).length > 0;
        const active = activeSubId === cat.id;
        return (
          <div key={cat.id} onMouseEnter={() => onSubEnter(cat)}>
            <button
              type="button"
              onClick={() => navigateTo(cat.slug)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors ${active ? 'bg-primary-50 text-primary-700' : 'text-gray-700 hover:bg-primary-50 hover:text-primary-700'}`}
            >
              <span className="truncate flex-1 text-left">{cat.name}</span>
              {hasKids && <ChevronRight className={`w-4 h-4 shrink-0 ${active ? 'text-primary-500' : 'text-gray-400'}`} />}
            </button>
          </div>
        );
      })}
    </div>
  );

  const renderChildList = () => (
    <div className="max-h-none overflow-visible py-1">
      <div className="px-3 py-2 border-b border-gray-100">
        <button type="button" onClick={() => activeSub && navigateTo(activeSub.slug)} className="text-xs font-semibold uppercase tracking-wider text-gray-500 hover:text-primary-700">
          {activeSub?.name}
        </button>
      </div>
      {children.map((cat) => (
        <button
          key={cat.id}
          type="button"
          onClick={() => navigateTo(cat.slug)}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-primary-50 hover:text-primary-700 transition-colors"
        >
          <span className="truncate flex-1 text-left">{cat.name}</span>
        </button>
      ))}
    </div>
  );

  // MOBILE / click-to-expand mode
  if (mode === 'mobile') {
    return (
      <div className="relative" ref={rootRef}>
        <button
          type="button"
          onClick={() => { if (open) closeMenu(); else { setOpen(true); setMobilePath([]); setQuery(''); } }}
          aria-expanded={open}
          aria-haspopup="true"
          className={triggerClassName || 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-200'}
        >
          <Grid3X3 className="w-4 h-4" />
          {label}
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div className={`absolute left-0 top-full mt-2 w-[min(92vw,360px)] z-[9999] ${panelBase}`}>
            {renderSearch(true)}
            {query.trim() ? renderSearchResults() : (
              <div>
                <div className="px-3 py-2 border-b border-gray-100 flex items-center gap-2">
                  {mobilePath.length > 0 ? (
                    <button type="button" onClick={mobileBack} className="text-sm font-medium text-primary-700 hover:text-primary-800">
                      ? Back
                    </button>
                  ) : null}
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 truncate">{mobileCurrent.title}</span>
                </div>
                <div className="max-h-[55vh] overflow-y-auto py-1">
                  {mobileCurrent.items.map((cat) => {
                    const Icon = getCategoryIcon(cat.icon);
                    const hasKids = getChildren(cat).length > 0;
                    return (
                      <div key={cat.id} className="flex items-stretch">
                        <button
                          type="button"
                          onClick={() => navigateTo(cat.slug)}
                          className="flex-1 flex items-center gap-2.5 px-3 py-2.5 text-sm text-gray-700 hover:bg-primary-50 text-left min-w-0"
                        >
                          {mobilePath.length === 0 && <Icon className="w-4 h-4 text-primary-600 shrink-0" />}
                          <span className="truncate">{cat.name}</span>
                        </button>
                        {hasKids && (
                          <button
                            type="button"
                            aria-label={`Open ${cat.name} subcategories`}
                            onClick={() => mobileDrill(cat)}
                            className="px-3 border-l border-gray-100 text-gray-400 hover:text-primary-700 hover:bg-primary-50"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {mobileCurrent.items.length === 0 && (
                    <div className="px-3 py-6 text-sm text-gray-500 text-center">No subcategories</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // DESKTOP mode
  return (
    <div
      className="relative hidden md:flex items-center"
      ref={rootRef}
      onMouseEnter={openMenu}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        onClick={() => (open ? closeMenu() : openMenu())}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Browse all categories"
        className={triggerClassName || 'h-[50px] min-w-[70px] shrink-0 px-3 inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-l-xl transition-colors'}
      >
        <Grid3X3 className="w-4 h-4 text-slate-500" />
        <span className="whitespace-nowrap">{label}</span>
        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-[9999] flex items-start ${openDirection === 'right' ? 'left-0' : 'right-0'}`}
          onMouseEnter={openMenu}
          onMouseLeave={scheduleClose}
        >
          {/* Panel 1: Main */}
          <div className={`${panelBase} w-[280px] flex-shrink-0`}>
            {renderSearch()}
            {query.trim() ? renderSearchResults() : renderMainList()}
          </div>

          {/* Panel 2: Subcategories */}
          {showSubs && !query.trim() && (
            <div className={`${panelBase} w-[280px] flex-shrink-0 ml-0 border-l-0`}>
              {renderSubList()}
            </div>
          )}

          {/* Panel 3: Children */}
          {showChildren && !query.trim() && (
            <div className={`${panelBase} w-[280px] flex-shrink-0 ml-0 border-l-0`}>
              {renderChildList()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
