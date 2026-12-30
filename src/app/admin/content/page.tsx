'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  FileImage,
  Flag,
  FolderTree,
  Layers,
  ListChecks,
  MessageSquare,
  Megaphone,
  Search,
  Settings2,
  Share2,
  Star,
  Type,
  Droplets,
} from 'lucide-react';
import { PageHeader } from '@/components/admin/AdminUI';

const SECTIONS = [
  {
    title: 'Moderation & Listings',
    description: 'Review ads, verify accounts and keep listings trustworthy.',
    items: [
      {
        title: 'Ad Moderation Queue',
        description: 'Analyse flagged listings, fix issues and manage moderation actions.',
        href: '/admin/ads-moderation',
        icon: Flag,
        tone: 'bg-rose-50 text-rose-600',
      },
      {
        title: 'Ad Approval',
        description: 'Pending approval queue and auto-approval settings.',
        href: '/admin/ads/approval',
        icon: ListChecks,
        tone: 'bg-amber-50 text-amber-600',
      },
      {
        title: 'Verifications',
        description: 'Review user verification requests and documents.',
        href: '/admin/verifications',
        icon: BadgeCheck,
        tone: 'bg-sky-50 text-sky-600',
      },
      {
        title: 'Reviews Management',
        description: 'Moderate seller and buyer reviews across the marketplace.',
        href: '/admin/reviews',
        icon: Star,
        tone: 'bg-violet-50 text-violet-600',
      },
    ],
  },
  {
    title: 'Taxonomy & Site Content',
    description: 'Manage how listings are organised and what appears on the site.',
    items: [
      {
        title: 'Subcategories',
        description: 'View and organise subcategories across the category tree.',
        href: '/admin/subcategories',
        icon: FolderTree,
        tone: 'bg-emerald-50 text-emerald-600',
      },
      {
        title: 'Category Fields',
        description: 'Configure custom attributes shown when posting in each category.',
        href: '/admin/category-fields',
        icon: Settings2,
        tone: 'bg-primary-50 text-primary-600',
      },
      {
        title: 'Banners & Ads',
        description: 'Manage banner images displayed across the marketplace.',
        href: '/admin/banners',
        icon: FileImage,
        tone: 'bg-teal-50 text-teal-600',
      },
      {
        title: 'Watermark',
        description: 'Configure watermark appearance and processing for ad images.',
        href: '/admin/watermark',
        icon: Droplets,
        tone: 'bg-blue-50 text-blue-600',
      },
      {
        title: 'Custom Fonts',
        description: 'Upload and manage custom fonts used on the platform.',
        href: '/admin/fonts',
        icon: Type,
        tone: 'bg-indigo-50 text-indigo-600',
      },
    ],
  },
  {
    title: 'Communication & Insights',
    description: 'Reach users and understand what people search for.',
    items: [
      {
        title: 'Broadcasts',
        description: 'Legacy broadcast composer and message history.',
        href: '/admin/broadcasts',
        icon: Megaphone,
        tone: 'bg-amber-50 text-amber-600',
      },
      {
        title: 'Social Posts',
        description: 'Create and review social media posts for iList.',
        href: '/admin/social',
        icon: MessageSquare,
        tone: 'bg-sky-50 text-sky-600',
      },
      {
        title: 'Social Settings',
        description: 'Connect social accounts and configure auto-posting.',
        href: '/admin/social-settings',
        icon: Share2,
        tone: 'bg-emerald-50 text-emerald-600',
      },
      {
        title: 'Search Analytics',
        description: 'See what users are searching for on the marketplace.',
        href: '/admin/search-analytics',
        icon: Search,
        tone: 'bg-rose-50 text-rose-600',
      },
    ],
  },
];

export default function ContentManagementPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Content Management"
        description="Access existing content, moderation and platform tools in one place."
      />

      <div className="rounded-2xl border border-slate-200 bg-primary-50/50 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
            <Layers className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Your content toolkit</h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
              Every tool below is an existing iList admin feature. Use the main navigation for day-to-day
              moderation of advertisements, users, categories, reports and announcements.
            </p>
          </div>
        </div>
      </div>

      {SECTIONS.map((section) => (
        <section key={section.title}>
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900">{section.title}</h2>
            <p className="text-sm text-slate-500">{section.description}</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {section.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                <span className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                  <item.icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                    <ArrowRight className="h-4 w-4 flex-shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-primary-500" />
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-slate-500">{item.description}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
