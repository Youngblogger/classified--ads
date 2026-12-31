'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bell, Mail, MessageSquare, Heart, Clock, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { notificationsPreferencesApi } from '@/lib/api';
import toast from 'react-hot-toast';

interface NotificationPreferences {
  email_notifications: boolean;
  push_notifications: boolean;
  ad_activity: boolean;
  new_message: boolean;
  new_view: boolean;
  new_favorite: boolean;
  marketing_emails: boolean;
}

type BooleanPreferenceKey = keyof NotificationPreferences;

const DEFAULT_PREFERENCES: NotificationPreferences = {
  email_notifications: true,
  push_notifications: true,
  ad_activity: true,
  new_message: true,
  new_view: true,
  new_favorite: true,
  marketing_emails: false,
};

const notificationTypes = [
  {
    category: 'Ad Activity',
    items: [
      {
        key: 'ad_activity' as const,
        label: 'Ad Activity',
        description: 'When your ads are approved, rejected, or about to expire',
        icon: Bell,
      },
    ],
  },
  {
    category: 'Engagement',
    items: [
      { key: 'new_message' as const, label: 'New Messages', description: 'When you receive a new message', icon: MessageSquare },
      { key: 'new_view' as const, label: 'New Views', description: 'When someone views your ad', icon: Clock },
      { key: 'new_favorite' as const, label: 'New Favorites', description: 'When someone saves your ad to favorites', icon: Heart },
    ],
  },
];

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 ${
        checked ? 'bg-primary-600 hover:bg-primary-700' : 'bg-gray-300 hover:bg-gray-400'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-1 top-1 inline-block h-5 w-5 rounded-full bg-white shadow-md ring-1 ring-black/5 transition-transform duration-200 ease-in-out ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function NotificationPreferencesPage() {
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const preferencesRef = useRef<NotificationPreferences>(DEFAULT_PREFERENCES);
  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const savedResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;

    const fetchPreferences = async () => {
      try {
        const res: any = await notificationsPreferencesApi.get();
        if (res?.error || (res?.status && res.status >= 400)) {
          throw new Error(res?.error || 'Failed to load notification preferences');
        }
        const payload = res?.data?.data && typeof res.data.data === 'object'
          ? res.data.data
          : (res?.data?.data ?? res?.data ?? {});
        if (active && payload && typeof payload === 'object') {
          const merged = { ...DEFAULT_PREFERENCES, ...payload };
          preferencesRef.current = merged;
          setPreferences(merged);
        }
      } catch (error) {
        console.error('Failed to fetch preferences:', error);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchPreferences();

    return () => {
      active = false;
      if (savedResetRef.current) clearTimeout(savedResetRef.current);
    };
  }, []);

  const persistPreferences = async (snapshot: NotificationPreferences, previous: NotificationPreferences) => {
    if (isSavingRef.current) {
      pendingSaveRef.current = true;
      return;
    }

    isSavingRef.current = true;
    if (savedResetRef.current) clearTimeout(savedResetRef.current);
    setSaveStatus('saving');

    try {
      const res: any = await notificationsPreferencesApi.update(snapshot);
      if (res?.error || (res?.status && res.status >= 400)) {
        throw new Error(res?.error || 'Failed to save preferences');
      }
      const savedPayload = res?.data?.data && typeof res.data.data === 'object'
        ? res.data.data
        : (res?.data?.data ?? res?.data ?? null);
      if (savedPayload && typeof savedPayload === 'object') {
        const merged = { ...DEFAULT_PREFERENCES, ...savedPayload };
        preferencesRef.current = merged;
        setPreferences(merged);
      }
      setSaveStatus('saved');
      savedResetRef.current = setTimeout(() => setSaveStatus('idle'), 1800);
    } catch (error) {
      console.error('Failed to save preferences:', error);
      preferencesRef.current = previous;
      setPreferences(previous);
      setSaveStatus('error');
      toast.error('Failed to save preferences');
    } finally {
      isSavingRef.current = false;
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        void persistPreferences(preferencesRef.current, previous);
      }
    }
  };

  const handleToggle = (key: BooleanPreferenceKey) => {
    const previous = { ...preferencesRef.current };
    const next = { ...preferencesRef.current, [key]: !preferencesRef.current[key] };
    preferencesRef.current = next;
    setPreferences(next);
    void persistPreferences(next, previous);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 bg-gray-200 rounded animate-pulse"></div>
        <div className="bg-white rounded-2xl p-6 space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 p-4 bg-gray-100 rounded-xl animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gray-200 rounded-lg"></div>
                <div className="space-y-2">
                  <div className="h-4 w-32 bg-gray-200 rounded"></div>
                  <div className="h-3 w-48 bg-gray-200 rounded"></div>
                </div>
              </div>
              <div className="h-7 w-12 bg-gray-200 rounded-full"></div>
            </div>
          ))}
        </div>
        <div className="bg-white rounded-2xl p-6 space-y-4">
          <div className="h-6 w-48 bg-gray-200 rounded animate-pulse"></div>
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 p-4 bg-gray-100 rounded-xl animate-pulse">
              <div className="w-10 h-10 bg-gray-200 rounded-lg"></div>
              <div className="flex-1">
                <div className="h-4 w-32 bg-gray-200 rounded mb-2"></div>
                <div className="h-3 w-full bg-gray-200 rounded"></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          href="/notifications"
          className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
          aria-label="Back to notifications"
        >
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold text-gray-900">Notification Preferences</h2>
          <p className="text-gray-500 text-sm mt-1">
            Choose how you want to be notified. Changes save automatically.
          </p>
        </div>
        <div
          className={`flex flex-shrink-0 items-center gap-1.5 text-xs font-medium ${
            saveStatus === 'error'
              ? 'text-red-600'
              : saveStatus === 'saved'
                ? 'text-emerald-600'
                : 'text-gray-500'
          }`}
          role="status"
          aria-live="polite"
        >
          {saveStatus === 'saving' && (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Saving...</span>
            </>
          )}
          {saveStatus === 'saved' && (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Saved</span>
            </>
          )}
          {saveStatus === 'error' && (
            <>
              <AlertCircle className="h-3.5 w-3.5" />
              <span>Not saved</span>
            </>
          )}
        </div>
      </div>

      {/* Notification Channels */}
      <div className="bg-white rounded-2xl shadow-card p-6">
        <h3 className="font-semibold text-gray-900 mb-4">Notification Channels</h3>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <Mail className="w-5 h-5 text-blue-600" />
              </div>
              <div className="min-w-0">
                <p className="font-medium text-gray-900">Email Notifications</p>
                <p className="text-sm text-gray-500">Receive notifications via email</p>
              </div>
            </div>
            <Toggle
              checked={preferences.email_notifications}
              onChange={() => handleToggle('email_notifications')}
              label="Email Notifications"
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="p-2 bg-purple-100 rounded-lg">
                <Bell className="w-5 h-5 text-purple-600" />
              </div>
              <div className="min-w-0">
                <p className="font-medium text-gray-900">In-App Notifications</p>
                <p className="text-sm text-gray-500">Receive in-app notifications on iList</p>
              </div>
            </div>
            <Toggle
              checked={preferences.push_notifications}
              onChange={() => handleToggle('push_notifications')}
              label="In-App Notifications"
            />
          </div>
        </div>
      </div>

      {/* Notification Types */}
      {notificationTypes.map(category => (
        <div key={category.category} className="bg-white rounded-2xl shadow-card p-6">
          <h3 className="font-semibold text-gray-900 mb-4">{category.category}</h3>
          <div className="space-y-3">
            {category.items.map(item => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="p-2 bg-white rounded-lg">
                    <item.icon className="w-4 h-4 text-gray-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900">{item.label}</p>
                    <p className="text-sm text-gray-500">{item.description}</p>
                  </div>
                </div>
                <Toggle
                  checked={preferences[item.key]}
                  onChange={() => handleToggle(item.key)}
                  label={item.label}
                />
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Marketing */}
      <div className="bg-white rounded-2xl shadow-card p-6">
        <h3 className="font-semibold text-gray-900 mb-4">Marketing</h3>
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 p-4">
            <div className="min-w-0">
              <p className="font-medium text-gray-900">Marketing Emails</p>
              <p className="text-sm text-gray-500">Receive promotional offers and newsletters</p>
            </div>
            <Toggle
              checked={preferences.marketing_emails}
              onChange={() => handleToggle('marketing_emails')}
              label="Marketing Emails"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
