'use client';

import { useEffect, useState } from 'react';
import { Cookie, Shield, SlidersHorizontal, BarChart3, Megaphone, X, Check } from 'lucide-react';
import type { CookieConsentPreferences } from '@/lib/cookie-consent';

interface CookiePreferencesModalProps {
  open: boolean;
  preferences: CookieConsentPreferences;
  status: 'loading' | 'decided' | 'pending';
  onClose: () => void;
  onAcceptAll: () => void;
  onRejectNonEssential: () => void;
  onSave: (preferences: CookieConsentPreferences) => void;
}

interface CategoryConfig {
  key: keyof CookieConsentPreferences;
  title: string;
  description: string;
  required?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  examples: string[];
}

const CATEGORIES: CategoryConfig[] = [
  {
    key: 'necessary',
    title: 'Strictly Necessary Cookies',
    description:
      'These cookies are essential for iList to work properly. They support sign-in, security, fraud prevention, and core marketplace features.',
    required: true,
    icon: Shield,
    examples: ['Authentication & sessions', 'Security & fraud prevention', 'CSRF protection', 'Network stability'],
  },
  {
    key: 'functional',
    title: 'Functional Cookies',
    description:
      'These cookies remember your choices so the marketplace feels more convenient and consistent.',
    required: false,
    icon: SlidersHorizontal,
    examples: ['Saved preferences', 'Language settings', 'Improved user experience'],
  },
  {
    key: 'analytics',
    title: 'Analytics Cookies',
    description:
      'These cookies help us understand how visitors use iList so we can improve performance and usability.',
    required: false,
    icon: BarChart3,
    examples: ['Usage statistics', 'Page performance', 'Visitor behaviour analysis'],
  },
  {
    key: 'advertising',
    title: 'Advertising Cookies',
    description:
      'These cookies are used for advertising measurement and to make advertising more relevant.',
    required: false,
    icon: Megaphone,
    examples: ['Ad measurement', 'Personalised advertising', 'Advertising performance tracking'],
  },
];

function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 ${
        checked ? 'border-primary-400 bg-primary-400' : 'border-slate-300 bg-slate-200'
      } ${disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function CookiePreferencesModal({
  open,
  preferences,
  status,
  onClose,
  onAcceptAll,
  onRejectNonEssential,
  onSave,
}: CookiePreferencesModalProps) {
  const [draft, setDraft] = useState<CookieConsentPreferences>(preferences);

  useEffect(() => {
    if (open) {
      setDraft(preferences);
    }
  }, [open, preferences]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const handleToggle = (key: keyof CookieConsentPreferences, value: boolean) => {
    if (key === 'necessary') return;
    setDraft((prev) => ({ ...prev, [key]: value, necessary: true }));
  };

  const handleSave = () => {
    onSave({ ...draft, necessary: true });
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-stretch justify-center" aria-labelledby="cookie-preferences-title" role="dialog" aria-modal="true">
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
        aria-label="Close cookie preferences"
        onClick={onClose}
      />
      <div className="relative z-10 flex h-full max-h-full w-full max-w-none flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl sm:h-full sm:w-full sm:max-w-none sm:rounded-none">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[2px] bg-primary-50 text-primary-500 ring-1 ring-primary-100">
              <Cookie className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="cookie-preferences-title" className="text-lg font-semibold text-slate-900">Cookie Settings</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Choose which optional cookies iList can use. Strictly necessary cookies are always on because the marketplace needs them to work safely.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="space-y-3">
            {CATEGORIES.map((category) => {
              const Icon = category.icon;
              const checked = category.required ? true : Boolean(draft[category.key]);
              return (
                <div key={category.key} className="rounded-[2px] border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[2px] bg-slate-50 text-slate-600 ring-1 ring-slate-100">
                        <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">{category.title}</h3>
                          {category.required ? (
                            <span className="inline-flex items-center gap-1 rounded-[2px] bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Always active
                            </span>
                          ) : (
                            <span className={`inline-flex rounded-[2px] px-2 py-0.5 text-[11px] font-medium ${checked ? 'bg-primary-50 text-primary-700' : 'bg-slate-100 text-slate-600'}`}>
                              {checked ? 'Enabled' : 'Disabled'}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm leading-6 text-slate-600">{category.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {category.examples.map((example) => (
                            <span key={example} className="rounded-[2px] bg-slate-50 px-2 py-1 text-[11px] text-slate-500 ring-1 ring-slate-100">
                              {example}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="pt-1">
                      <Toggle
                        checked={checked}
                        disabled={category.required}
                        onChange={(value) => handleToggle(category.key, value)}
                        label={category.title}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-4 text-xs leading-5 text-slate-500">
            You can change your choices at any time using the <span className="font-medium text-slate-700">Cookie Settings</span> link in the footer.
            Rejecting optional cookies will not stop you from browsing listings, viewing ads, or signing in.
          </p>
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              {status === 'decided' ? 'Your current preferences are saved on this device.' : 'No optional cookies are enabled until you choose.'}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onRejectNonEssential}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[2px] border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
              >
                Reject Non-Essential
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[2px] border border-primary-200 bg-primary-50 px-4 py-2.5 text-sm font-semibold text-primary-700 transition hover:bg-primary-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
              >
                Save Preferences
              </button>
              <button
                type="button"
                onClick={onAcceptAll}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[2px] bg-primary-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
              >
                Accept All
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
