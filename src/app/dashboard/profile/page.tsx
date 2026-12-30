'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Save,
  User as UserIcon,
  X,
  type LucideIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/lib/store';
import { formatSellerName, getUserInitials } from '@/lib/name-format';
import { getFullAvatarUrl } from '@/components/home/headerUtils';
import { adKeys } from '@/lib/query-keys';
import { invalidateSwrCache } from '@/lib/cache-sync';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

type ProfileForm = {
  name: string;
  review_display_name: string;
  email: string;
  phone: string;
  gender: string;
};

const EMPTY_FORM: ProfileForm = {
  name: '',
  review_display_name: '',
  email: '',
  phone: '',
  gender: '',
};

function buildFormFromUser(user: any): ProfileForm {
  if (!user) return { ...EMPTY_FORM };
  return {
    name: user.name || '',
    review_display_name: user.review_display_name || '',
    email: user.email || '',
    phone: user.phone || '',
    gender: user.gender || '',
  };
}

function visibleFormKey(form: ProfileForm): string {
  return JSON.stringify({
    name: form.name.trim(),
    review_display_name: form.review_display_name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    gender: form.gender,
  });
}

function formatMemberSince(dateString?: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

const inputClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100';
const labelClass = 'mb-1.5 block text-xs font-medium text-gray-600';

const primaryActionClass =
  'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-primary-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary-600/20 transition-all duration-200 hover:from-primary-700 hover:to-primary-600 hover:shadow-md hover:shadow-primary-600/25 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';

const secondaryActionClass =
  'inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-primary-200 bg-primary-50 px-4 py-2.5 text-sm font-semibold text-primary-700 shadow-sm transition-all duration-200 hover:border-primary-300 hover:bg-primary-100 hover:shadow-md active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';

export default function ProfilePage() {
  const { user, setUser, token } = useAuthStore();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProfileForm>(() => buildFormFromUser(user));
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const formRef = useRef(form);
  const savedKeyRef = useRef('');
  const inFlightRef = useRef<Promise<boolean> | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    if (!editing) {
      setForm(buildFormFromUser(user));
    }
  }, [user, editing]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  const avatarUrl = getFullAvatarUrl(user);
  const avatarSrc = photoPreview || avatarUrl;
  const displayName = user ? formatSellerName(user) : 'My Profile';
  const genderLabel = user?.gender
    ? user.gender.charAt(0).toUpperCase() + user.gender.slice(1)
    : '';
  const memberSince = formatMemberSince(user?.created_at);
  const isEmailVerified = Boolean(user?.email_verified_at || user?.verified);
  const isPhoneVerified = Boolean(user?.phone_verified_at);

  const detailRows: { label: string; value: string; icon?: LucideIcon }[] = [
    { label: 'Full name', value: user?.name || displayName },
    { label: 'Display name', value: user?.review_display_name || '' },
    { label: 'Email', value: user?.email || '', icon: Mail },
    { label: 'Phone', value: user?.phone || '', icon: Phone },
    { label: 'Gender', value: genderLabel },
    { label: 'Member since', value: memberSince, icon: CalendarDays },
  ];

  const persistProfile = async (values: ProfileForm): Promise<boolean> => {
    const requestKey = visibleFormKey(values);
    if (requestKey === savedKeyRef.current) return true;

    if (inFlightRef.current) {
      await inFlightRef.current;
      const latest = formRef.current;
      const latestKey = visibleFormKey(latest);
      if (latestKey === savedKeyRef.current) return true;
      values = latest;
    }

    const key = visibleFormKey(values);
    if (key === savedKeyRef.current) return true;

    setSaving(true);
    setSaveStatus('saving');

    const run = (async (): Promise<boolean> => {
      try {
        const fd = new FormData();
        fd.append('name', values.name);
        fd.append('review_display_name', values.review_display_name);
        fd.append('email', values.email);
        fd.append('phone', values.phone);
        fd.append('gender', values.gender);

        const res = await fetch(`${API_URL.replace('/api', '')}/api/auth/profile`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-HTTP-Method-Override': 'PUT',
          },
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Failed to update profile');

        const currentUser = useAuthStore.getState().user;
        const updated = {
          ...(currentUser ?? user),
          ...(data.user ?? {}),
          name: data.user?.name ?? values.name,
          review_display_name: data.user?.review_display_name ?? values.review_display_name,
          email: data.user?.email ?? values.email,
          phone: data.user?.phone ?? values.phone,
          gender: data.user?.gender ?? values.gender,
        };
        setUser(updated as any);
        localStorage.setItem('user', JSON.stringify(updated));
        if (updated.phone) {
          localStorage.setItem('user_phone', updated.phone);
        } else {
          localStorage.removeItem('user_phone');
        }
        // Seller name/phone/location are stored on ad payloads; refresh cached
        // listings and ad details so existing ads show the new values.
        queryClient.invalidateQueries({ queryKey: adKeys.all });
        invalidateSwrCache(/^ads/);
        invalidateSwrCache(/^seller/);
        savedKeyRef.current = key;
        setSaveStatus('saved');
        return true;
      } catch (err: any) {
        setSaveStatus('error');
        toast.error(err?.message || 'Failed to update profile');
        return false;
      } finally {
        setSaving(false);
      }
    })();

    inFlightRef.current = run;
    const ok = await run;
    if (inFlightRef.current === run) inFlightRef.current = null;
    return ok;
  };

  useEffect(() => {
    if (!editing) return;
    if (visibleFormKey(form) === savedKeyRef.current) return;
    const timer = setTimeout(() => {
      void persistProfile(formRef.current);
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, editing]);

  const startEditing = () => {
    const base = buildFormFromUser(user);
    savedKeyRef.current = visibleFormKey(base);
    setForm(base);
    setSaveStatus('idle');
    setPhotoFile(null);
    setPhotoPreview(null);
    setEditing(true);
  };

  const finishEditing = async () => {
    const ok = await persistProfile(formRef.current);
    if (!ok) return;
    setEditing(false);
    setPhotoFile(null);
    setPhotoPreview(null);
    setSaveStatus('idle');
  };

  const updateField = (field: keyof ProfileForm, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handlePhotoFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Max 10MB');
      return;
    }
    setCompressingPhoto(true);
    try {
      const { compressImage } = await import('@/lib/imageCompression');
      const compressed = await compressImage(file, {
        maxWidth: 1024,
        maxHeight: 1024,
        targetSizeKB: 200,
      });
      setPhotoFile(compressed.file);
      setPhotoPreview(compressed.preview);
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => setPhotoPreview(reader.result as string);
      reader.readAsDataURL(file);
      setPhotoFile(file);
    } finally {
      setCompressingPhoto(false);
    }
  };

  const uploadPhoto = async () => {
    if (!photoFile) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append('avatar', photoFile);
      const res = await fetch(`${API_URL.replace('/api', '')}/api/auth/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Upload failed');
      const updated = {
        ...user,
        ...data.user,
        full_avatar_url:
          data.user?.full_avatar_url || data.user?.avatar_url || data.user?.avatar,
      };
      setUser(updated);
      localStorage.setItem('user', JSON.stringify(updated));
      toast.success('Photo updated');
      setPhotoFile(null);
      setPhotoPreview(null);
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Profile</h1>
          <p className="mt-1 text-sm text-gray-500">
            Your public seller information and account details.
          </p>
          {editing && (
            <p
              className={`mt-1 text-xs font-medium ${
                saveStatus === 'error'
                  ? 'text-red-600'
                  : saveStatus === 'saved'
                    ? 'text-emerald-600'
                    : 'text-gray-400'
              }`}
              role="status"
              aria-live="polite"
            >
              {saveStatus === 'saving'
                ? 'Saving changes...'
                : saveStatus === 'saved'
                  ? 'Changes saved'
                  : saveStatus === 'error'
                    ? 'Could not save changes'
                    : 'Changes save automatically'}
            </p>
          )}
        </div>
        {editing ? (
          <button
            type="button"
            onClick={() => void finishEditing()}
            disabled={saving}
            className={`${primaryActionClass} sm:w-auto disabled:cursor-not-allowed disabled:opacity-60`}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {saving ? 'Saving...' : 'Done'}
          </button>
        ) : (
          <>
            {user?.id && (
              <Link
                href={`/seller/${user.id}`}
                className={`${secondaryActionClass} sm:hidden`}
              >
                Public profile
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
            <button
              type="button"
              onClick={startEditing}
              className={`${primaryActionClass} hidden sm:inline-flex sm:w-auto`}
            >
              <Pencil className="h-4 w-4" />
              Edit Profile
            </button>
          </>
        )}
      </div>

      {!editing ? (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          {/* Profile summary */}
          <div className="border-b border-gray-100 p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-[90px] w-[90px] flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary-200 bg-white p-1 shadow-sm">
                <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-primary-100 bg-primary-50">
                  {avatarSrc ? (
                    <Image
                      src={avatarSrc}
                      alt={displayName}
                      fill
                      sizes="80px"
                      className="object-cover"
                      unoptimized={avatarSrc.startsWith('data:') || avatarSrc.startsWith('blob:')}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-2xl font-bold text-primary-700">
                      {getUserInitials(user) || 'U'}
                    </span>
                  )}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-bold text-gray-900">{displayName}</h2>
                {user?.email && (
                  <p className="mt-0.5 truncate text-sm text-gray-500">{user.email}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {isEmailVerified && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Email verified
                    </span>
                  )}
                  {isPhoneVerified && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      <CheckCircle2 className="h-3 w-3" /> Phone verified
                    </span>
                  )}
                </div>
              </div>
              {user?.id && (
                <Link
                  href={`/seller/${user.id}`}
                  className={`${secondaryActionClass} hidden sm:inline-flex sm:w-auto`}
                >
                  Public profile
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={startEditing}
              className={`${primaryActionClass} mt-4 sm:hidden`}
            >
              <Pencil className="h-4 w-4" />
              Edit Profile
            </button>
          </div>

          {/* Profile details */}
          <dl className="divide-y divide-gray-100 text-sm">
            {detailRows
              .filter((row) => Boolean(row.value))
              .map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="grid grid-cols-1 gap-1 px-5 py-3.5 sm:grid-cols-3 sm:gap-4 sm:px-6"
                  >
                    <dt className="text-xs font-medium text-gray-500 sm:text-sm">{row.label}</dt>
                    <dd className="flex min-w-0 items-start gap-1.5 whitespace-pre-line break-words text-gray-900 sm:col-span-2">
                      {Icon && <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />}
                      <span className="min-w-0 break-words">{row.value}</span>
                    </dd>
                  </div>
                );
              })}
          </dl>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistProfile(formRef.current);
          }}
          className="overflow-hidden rounded-xl border border-gray-200 bg-white"
          aria-label="Edit profile"
          noValidate
        >
          {/* Photo */}
          <div className="flex flex-row items-center gap-3 border-b border-gray-100 p-4 sm:gap-4 sm:p-6">
            <div className="flex h-[90px] w-[90px] flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary-200 bg-white p-1 shadow-sm">
              <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-primary-100 bg-primary-50">
                {avatarSrc ? (
                  <Image
                    src={avatarSrc}
                    alt="Profile photo preview"
                    fill
                    sizes="80px"
                    className="object-cover"
                    unoptimized={avatarSrc.startsWith('data:') || avatarSrc.startsWith('blob:')}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-2xl font-bold text-primary-700">
                    {getUserInitials(user) || 'U'}
                  </span>
                )}
                {compressingPhoto && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                    <Loader2 className="h-5 w-5 animate-spin text-white" />
                  </span>
                )}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-gray-900">Profile photo</p>
              <p className="mt-0.5 text-xs text-gray-500">JPG, PNG or WebP. Max 10MB.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 ${
                    compressingPhoto || uploadingPhoto ? 'pointer-events-none opacity-50' : ''
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  {photoPreview ? 'Choose another' : 'Change photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePhotoFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {photoPreview && (
                  <>
                    <button
                      type="button"
                      onClick={uploadPhoto}
                      disabled={uploadingPhoto || compressingPhoto}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary-600 to-primary-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-primary-600/20 transition-all duration-200 hover:from-primary-700 hover:to-primary-600 hover:shadow-md hover:shadow-primary-600/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
                    >
                      {uploadingPhoto ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      {uploadingPhoto ? 'Uploading...' : 'Save photo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoFile(null);
                        setPhotoPreview(null);
                      }}
                      disabled={uploadingPhoto}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Profile fields */}
          <div className="p-5 sm:p-6">
            <h2 className="mb-4 text-sm font-semibold text-gray-900">Personal information</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-name" className={labelClass}>
                  Full name
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    id="profile-name"
                    name="name"
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    onBlur={() => void persistProfile(formRef.current)}
                    className={`${inputClass} pl-9`}
                    autoComplete="name"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="profile-review-name" className={labelClass}>
                  Display name
                </label>
                <input
                  id="profile-review-name"
                  name="review_display_name"
                  value={form.review_display_name}
                  onChange={(e) => updateField('review_display_name', e.target.value)}
                  onBlur={() => void persistProfile(formRef.current)}
                  maxLength={30}
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="profile-email" className={labelClass}>
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    id="profile-email"
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    onBlur={() => void persistProfile(formRef.current)}
                    className={`${inputClass} pl-9`}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="profile-phone" className={labelClass}>
                  Phone
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    id="profile-phone"
                    name="phone"
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    onBlur={() => void persistProfile(formRef.current)}
                    className={`${inputClass} pl-9`}
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="profile-gender" className={labelClass}>
                  Gender
                </label>
                <select
                  id="profile-gender"
                  value={form.gender}
                  onChange={(e) => updateField('gender', e.target.value)}
                  onBlur={() => void persistProfile(formRef.current)}
                  className={inputClass}
                >
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Link to account settings */}
      <Link
        href="/dashboard/settings"
        className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-5 py-3.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
      >
        <span>Account settings and security</span>
        <ChevronRight className="h-4 w-4 text-gray-400" />
      </Link>
    </div>
  );
}
