'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Droplets,
  FileImage,
  Loader2,
  Megaphone,
  Save,
  Settings,
  Share2,
  Type,
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { assertOk, getErrorMessage } from '@/lib/admin-utils';
import {
  ErrorState,
  FieldLabel,
  PageHeader,
  TableSkeleton,
  inputClass,
} from '@/components/admin/AdminUI';
import toast from 'react-hot-toast';

interface PlatformSettings {
  auto_approval_enabled: boolean;
  approval_duration_minutes: number;
  max_images_per_ad: number;
  ad_expiration_days: number;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  auto_approval_enabled: false,
  approval_duration_minutes: 2,
  max_images_per_ad: 10,
  ad_expiration_days: 30,
};

function parseBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  }
  return false;
}

function normalizeSettings(raw: Record<string, any>): PlatformSettings {
  const duration = Number(raw.approval_duration_minutes);
  const maxImages = Number(raw.max_images_per_ad);
  const expiration = Number(raw.ad_expiration_days);
  return {
    auto_approval_enabled: parseBoolean(raw.auto_approval_enabled),
    approval_duration_minutes: Number.isFinite(duration) && duration >= 0 ? duration : DEFAULT_SETTINGS.approval_duration_minutes,
    max_images_per_ad: Number.isFinite(maxImages) && maxImages >= 1 ? maxImages : DEFAULT_SETTINGS.max_images_per_ad,
    ad_expiration_days: Number.isFinite(expiration) && expiration >= 1 ? expiration : DEFAULT_SETTINGS.ad_expiration_days,
  };
}

const RELATED_SETTINGS = [
  {
    title: 'Watermark Settings',
    description: 'Control the watermark applied to uploaded ad images.',
    href: '/admin/watermark',
    icon: Droplets,
    tone: 'bg-sky-50 text-sky-600',
  },
  {
    title: 'Custom Fonts',
    description: 'Manage custom typography available to the marketplace.',
    href: '/admin/fonts',
    icon: Type,
    tone: 'bg-violet-50 text-violet-600',
  },
  {
    title: 'Banners & Ads',
    description: 'Manage promotional banners displayed on the homepage.',
    href: '/admin/banners',
    icon: FileImage,
    tone: 'bg-amber-50 text-amber-600',
  },
  {
    title: 'Social Settings',
    description: 'Configure connected social channels and auto-posting.',
    href: '/admin/social-settings',
    icon: Share2,
    tone: 'bg-emerald-50 text-emerald-600',
  },
  {
    title: 'Approval Queue',
    description: 'Review pending ads alongside approval settings and activity.',
    href: '/admin/ads/approval',
    icon: Clock,
    tone: 'bg-rose-50 text-rose-600',
  },
  {
    title: 'Content Management',
    description: 'Browse all content, moderation and platform tooling.',
    href: '/admin/content',
    icon: Megaphone,
    tone: 'bg-primary-50 text-primary-600',
  },
];

export default function GeneralSettingsPage() {
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [savedSettings, setSavedSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getSettings();
      const raw = assertOk(res);
      const normalized = normalizeSettings(raw && typeof raw === 'object' ? raw : {});
      setSettings(normalized);
      setSavedSettings(normalized);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const validate = (values: PlatformSettings): boolean => {
    const nextErrors: Record<string, string> = {};
    if (
      !Number.isFinite(values.approval_duration_minutes) ||
      values.approval_duration_minutes < 0 ||
      values.approval_duration_minutes > 1440
    ) {
      nextErrors.approval_duration_minutes = 'Must be between 0 and 1440 minutes.';
    }
    if (!Number.isFinite(values.max_images_per_ad) || values.max_images_per_ad < 1 || values.max_images_per_ad > 50) {
      nextErrors.max_images_per_ad = 'Must be between 1 and 50 images.';
    }
    if (!Number.isFinite(values.ad_expiration_days) || values.ad_expiration_days < 1 || values.ad_expiration_days > 365) {
      nextErrors.ad_expiration_days = 'Must be between 1 and 365 days.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const isDirty =
    settings.auto_approval_enabled !== savedSettings.auto_approval_enabled ||
    settings.approval_duration_minutes !== savedSettings.approval_duration_minutes ||
    settings.max_images_per_ad !== savedSettings.max_images_per_ad ||
    settings.ad_expiration_days !== savedSettings.ad_expiration_days;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(false);
    if (!validate(settings)) return;
    setSaving(true);
    try {
      const payload = {
        auto_approval_enabled: settings.auto_approval_enabled,
        approval_duration_minutes: settings.approval_duration_minutes,
        max_images_per_ad: settings.max_images_per_ad,
        ad_expiration_days: settings.ad_expiration_days,
      };
      assertOk(await adminApi.updateSettings(payload));
      const res = await adminApi.getSettings();
      const raw = assertOk(res);
      const normalized = normalizeSettings(raw && typeof raw === 'object' ? raw : payload);
      setSettings(normalized);
      setSavedSettings(normalized);
      setSavedNotice(true);
      toast.success('Settings saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to save settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSettings(savedSettings);
    setErrors({});
    setSavedNotice(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="General Settings"
        description="Configure advertisement posting and approval rules for iList."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-2">
          <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4 sm:px-6">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <Settings className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Advertisement Approval & Posting</h2>
              <p className="text-xs text-slate-500">
                These settings are used by the ad posting and auto-approval workflow.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="p-5">
              <TableSkeleton rows={4} cols={3} />
            </div>
          ) : error ? (
            <div className="p-4">
              <ErrorState message={error} onRetry={loadSettings} />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6 p-5 sm:p-6" noValidate>
              {savedNotice && !isDirty && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Your settings have been saved and are now active.
                </div>
              )}

              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900">Auto-approval of new ads</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    When enabled, newly submitted ads are automatically approved after the selected review
                    delay instead of waiting for manual moderation.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.auto_approval_enabled}
                  aria-label="Toggle auto-approval of new ads"
                  onClick={() => {
                    setSettings((prev) => ({ ...prev, auto_approval_enabled: !prev.auto_approval_enabled }));
                    setErrors((prev) => ({ ...prev }));
                    setSavedNotice(false);
                  }}
                  className={`relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 ${
                    settings.auto_approval_enabled ? 'bg-primary-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      settings.auto_approval_enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="setting-approval-duration">Review delay before auto-approval</FieldLabel>
                  <select
                    id="setting-approval-duration"
                    value={settings.approval_duration_minutes}
                    disabled={!settings.auto_approval_enabled}
                    onChange={(e) => {
                      setSettings((prev) => ({ ...prev, approval_duration_minutes: Number(e.target.value) }));
                      setSavedNotice(false);
                    }}
                    className={`${inputClass} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400`}
                  >
                    <option value={0}>Immediately</option>
                    <option value={1}>1 minute</option>
                    <option value={2}>2 minutes</option>
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>1 hour</option>
                    <option value={360}>6 hours</option>
                    <option value={720}>12 hours</option>
                    <option value={1440}>24 hours</option>
                  </select>
                  {errors.approval_duration_minutes && (
                    <p className="mt-1 text-xs text-rose-600">{errors.approval_duration_minutes}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    Delay between submission and automatic approval when auto-approval is enabled.
                  </p>
                </div>

                <div>
                  <FieldLabel htmlFor="setting-max-images">Maximum images per advertisement</FieldLabel>
                  <input
                    id="setting-max-images"
                    type="number"
                    min={1}
                    max={50}
                    value={settings.max_images_per_ad}
                    onChange={(e) => {
                      setSettings((prev) => ({ ...prev, max_images_per_ad: Number(e.target.value) }));
                      setSavedNotice(false);
                    }}
                    className={inputClass}
                  />
                  {errors.max_images_per_ad && (
                    <p className="mt-1 text-xs text-rose-600">{errors.max_images_per_ad}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">Allowed range: 1–50 images per listing.</p>
                </div>

                <div>
                  <FieldLabel htmlFor="setting-expiration">Advertisement expiry (days)</FieldLabel>
                  <input
                    id="setting-expiration"
                    type="number"
                    min={1}
                    max={365}
                    value={settings.ad_expiration_days}
                    onChange={(e) => {
                      setSettings((prev) => ({ ...prev, ad_expiration_days: Number(e.target.value) }));
                      setSavedNotice(false);
                    }}
                    className={inputClass}
                  />
                  {errors.ad_expiration_days && (
                    <p className="mt-1 text-xs text-rose-600">{errors.ad_expiration_days}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    Number of days before an active listing expires. Range: 1–365 days.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  disabled={!isDirty || saving}
                  onClick={handleReset}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Discard changes
                </button>
                <button
                  type="submit"
                  disabled={!isDirty || saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary-700 disabled:opacity-40"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save Settings
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">Related Settings</h2>
            <p className="mt-0.5 text-xs text-slate-500">Other configuration pages available in iList admin.</p>
          </div>
          <div className="divide-y divide-slate-100">
            {RELATED_SETTINGS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group flex items-start gap-3 px-5 py-3.5 transition hover:bg-slate-50"
              >
                <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                  <item.icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{item.title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{item.description}</span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 flex-shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-primary-500" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
