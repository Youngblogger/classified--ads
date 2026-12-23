'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Plus, Menu, LayoutGrid, ChevronDown } from 'lucide-react';
import { http } from '@/lib/http-client';
import { getCategoryIcon } from '@/lib/categoryIcons';
import { cn } from '@/lib/utils';

interface HeaderNavRowProps {
  variant: 'homepage' | 'default';
}

interface NavCategory {
  id: number;
  name: string;
  slug: string;
  icon?: string;
}

export default function HeaderNavRow({ variant }: HeaderNavRowProps) {
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [navCategories, setNavCategories] = useState<NavCategory[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (variant !== 'homepage' || navCategories.length > 0) return;
    let active = true;
    http.get('/categories')
      .then((res) => {
        if (active && Array.isArray(res.data?.data)) {
          setNavCategories(res.data.data.slice(0, 12));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [variant, navCategories.length]);

  useEffect(() => {
    if (!categoriesOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCategoriesOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCategoriesOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [categoriesOpen]);

  if (variant !== 'homepage') return null;

  return (
    <nav
      aria-label="Marketplace navigation"
      className="hidden md:flex items-center justify-between gap-4 h-11 border-t border-white/15"
    >
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setCategoriesOpen((prev) => !prev)}
          aria-expanded={categoriesOpen}
          aria-haspopup="true"
          className={cn(
            'inline-flex items-center gap-2 px-2.5 py-1.5 -ml-2.5 rounded-lg text-sm font-medium transition-colors',
            categoriesOpen ? 'bg-white/15 text-white' : 'text-white/90 hover:text-white hover:bg-white/10'
          )}
        >
          <Menu className="w-4 h-4" />
          All Categories
          <ChevronDown className={cn('w-3.5 h-3.5 text-white/70 transition-transform', categoriesOpen && 'rotate-180')} />
        </button>

        {categoriesOpen && (
          <div className="absolute left-0 top-full mt-1.5 w-64 bg-white rounded-xl shadow-dropdown border border-slate-100 p-2 z-[9999] animate-fade-in">
            <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Browse categories</p>
            <Link
              href="/ads"
              onClick={() => setCategoriesOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-800 hover:bg-primary-50 hover:text-primary-700 transition-colors"
            >
              <LayoutGrid className="w-4 h-4 text-primary-600" />
              All Ads
            </Link>
            {navCategories.length > 0 && <div className="my-1.5 border-t border-slate-100" />}
            {navCategories.map((cat) => {
              const Icon = getCategoryIcon(cat.icon);
              return (
                <Link
                  key={cat.id}
                  href={`/ads?category=${encodeURIComponent(cat.slug)}`}
                  onClick={() => setCategoriesOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-primary-50 hover:text-primary-700 transition-colors"
                >
                  <Icon className="w-4 h-4 text-primary-600 shrink-0" />
                  <span className="truncate">{cat.name}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <Link
        href="/post-ad"
        className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-white text-primary-700 hover:bg-primary-50 rounded-lg text-sm font-semibold shadow-sm transition-colors"
      >
        <Plus className="w-4 h-4" strokeWidth={2.5} />
        SELL
      </Link>
    </nav>
  );
}
