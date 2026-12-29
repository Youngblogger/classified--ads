'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Shield,
  Trash2,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/store';
import TwoFactorAuth from '@/components/profile/TwoFactorAuth';

const inputClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100';
const labelClass = 'mb-1.5 block text-xs font-medium text-gray-600';

function ChangePasswordCard() {
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState({ current: false, next: false, confirm: false });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) {
      toast.error('Passwords do not match');
      return;
    }
    if (pw.next.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (pw.next === pw.current) {
      toast.error('New password must be different from current password');
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', {
        current_password: pw.current,
        new_password: pw.next,
        new_password_confirmation: pw.confirm,
      });
      toast.success('Password changed');
      setPw({ current: '', next: '', confirm: '' });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to change password');
    } finally {
      setSaving(false);
    }
  };

  const fields: {
    key: 'current' | 'next' | 'confirm';
    id: string;
    label: string;
    placeholder: string;
    autoComplete: string;
  }[] = [
    {
      key: 'current',
      id: 'settings-current-password',
      label: 'Current password',
      placeholder: 'Enter current password',
      autoComplete: 'current-password',
    },
    {
      key: 'next',
      id: 'settings-new-password',
      label: 'New password',
      placeholder: 'At least 8 characters',
      autoComplete: 'new-password',
    },
    {
      key: 'confirm',
      id: 'settings-confirm-password',
      label: 'Confirm new password',
      placeholder: 'Repeat new password',
      autoComplete: 'new-password',
    },
  ];

  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50">
          <Lock className="h-4 w-4 text-primary-600" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-gray-900">Change password</h2>
          <p className="text-xs text-gray-500">Use at least 8 characters.</p>
        </div>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        {fields.map((field) => (
          <div key={field.key}>
            <label htmlFor={field.id} className={labelClass}>
              {field.label}
            </label>
            <div className="relative">
              <input
                id={field.id}
                type={show[field.key] ? 'text' : 'password'}
                value={pw[field.key]}
                onChange={(e) => setPw((prev) => ({ ...prev, [field.key]: e.target.value }))}
                required={field.key !== 'confirm'}
                minLength={field.key === 'next' ? 8 : undefined}
                placeholder={field.placeholder}
                autoComplete={field.autoComplete}
                className={`${inputClass} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShow((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-gray-400 hover:bg-gray-50 hover:text-gray-600"
                aria-label={show[field.key] ? `Hide ${field.label}` : `Show ${field.label}`}
              >
                {show[field.key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        ))}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? 'Updating...' : 'Update password'}
        </button>
      </form>
    </section>
  );
}

function DeleteAccountCard() {
  const [showModal, setShowModal] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!password) {
      toast.error('Enter your password');
      return;
    }
    setDeleting(true);
    try {
      await api.post('/auth/delete-account', { password, confirm: 'DELETE' });
      toast.success('Account deleted');
      setShowModal(false);
      setTimeout(() => {
        localStorage.clear();
        window.location.href = '/';
      }, 1500);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete account');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="rounded-xl border border-red-200/70 bg-white">
      <div className="flex items-center gap-3 border-b border-red-100 px-5 py-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
          <Trash2 className="h-4 w-4 text-red-600" />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-gray-900">Delete account</h2>
          <p className="text-xs text-gray-500">Permanently remove your account and data.</p>
        </div>
      </div>
      <div className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-600">
          Once deleted, your ads, messages and profile cannot be recovered.
        </p>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="min-h-[44px] flex-shrink-0 rounded-lg border border-red-300 px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
        >
          Delete my account
        </button>
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm account deletion"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-2 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
                <Trash2 className="h-4 w-4 text-red-600" />
              </span>
              <h3 className="text-lg font-semibold text-gray-900">Delete account?</h3>
            </div>
            <p className="mb-4 text-sm text-gray-600">
              This cannot be undone. All your ads, messages and profile information will be
              permanently removed.
            </p>
            <label htmlFor="delete-account-password" className={labelClass}>
              Enter your password to confirm
            </label>
            <input
              id="delete-account-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              className={`${inputClass} mb-5`}
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setPassword('');
                }}
                disabled={deleting}
                className="min-h-[44px] flex-1 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || password.length === 0}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                {deleting ? 'Deleting...' : 'Delete account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const { user } = useAuthStore();

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage your account preferences and security.
        </p>
      </div>

      {/* Account */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-gray-900">Account</h2>
        </div>
        <div className="divide-y divide-gray-100">
          <Link
            href="/dashboard/profile"
            className="flex min-h-[56px] items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-gray-50"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100">
                <User className="h-4 w-4 text-gray-600" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-gray-900">Profile</span>
                <span className="block truncate text-xs text-gray-500">
                  {user?.email || 'Edit your personal information'}
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400" />
          </Link>

          <Link
            href="/dashboard/notifications/preferences"
            className="flex min-h-[56px] items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-gray-50"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100">
                <Bell className="h-4 w-4 text-gray-600" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-gray-900">
                  Notification preferences
                </span>
                <span className="block truncate text-xs text-gray-500">
                  Choose which notifications you receive
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400" />
          </Link>
        </div>
      </section>

      {/* Security */}
      <ChangePasswordCard />

      <TwoFactorAuth />

      <Link
        href="/dashboard/security"
        className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-3.5 transition-colors hover:bg-gray-50"
      >
        <span className="flex items-center gap-3">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100">
            <Shield className="h-4 w-4 text-gray-600" />
          </span>
          <span>
            <span className="block text-sm font-medium text-gray-900">
              Active sessions &amp; login activity
            </span>
            <span className="block text-xs text-gray-500">
              Review devices and recent security activity
            </span>
          </span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400" />
      </Link>

      <DeleteAccountCard />
    </div>
  );
}
