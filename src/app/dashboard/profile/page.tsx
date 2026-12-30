'use client';

import { useEffect, useState } from 'react';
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
  MapPin,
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
import { nigeriaLocations } from '@/lib/nigeriaLocations';
import { formatSellerName, getUserInitials } from '@/lib/name-format';
import { getFullAvatarUrl } from '@/components/home/headerUtils';
import { useAutoSave } from '@/components/profile/AutoSaveForm';
import { adKeys } from '@/lib/query-keys';
import { invalidateSwrCache } from '@/lib/cache-sync';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

type ProfileForm = {
  name: string;
  review_display_name: string;
  email: string;
  phone: string;
  bio: string;
  gender: string;
  location: string;
  state: string;
  city: string;
  website: string;
  twitter: string;
  instagram: string;
};

const EMPTY_FORM: ProfileForm = {
  name: '',
  review_display_name: '',
  email: '',
  phone: '',
  bio: '',
  gender: '',
  location: '',
  state: '',
  city: '',
  website: '',
  twitter: '',
  instagram: '',
};

function buildFormFromUser(user: any): ProfileForm {
  if (!user) return { ...EMPTY_FORM };
  const loc = nigeriaLocations.find((l) => l.slug === user.location);
  return {
    name: user.name || '',
    review_display_name: user.review_display_name || '',
    email: user.email || '',
    phone: user.phone || '',
    bio: user.bio || '',
    gender: user.gender || '',
    location: user.location || '',
    state: user.state || loc?.name || '',
    city: user.city || '',
    website: user.website || '',
    twitter: user.twitter || '',
    instagram: user.instagram || '',
  };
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
  const profile = (user ?? {}) as NonNullable<typeof user> & {
    state?: string;
    city?: string;
    gender?: string;
    bio?: string;
    website?: string;
    twitter?: string;
    instagram?: string;
  };
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProfileForm>(() => buildFormFromUser(user));
  const [saving, setSaving] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const { restoreDraft, clearDraft } = useAutoSave('settings_info', form, editing);

  useEffect(() => {
    if (!editing) {
      setForm(buildFormFromUser(user));
    }
  }, [user, editing]);

  const avatarUrl = getFullAvatarUrl(user);
  const avatarSrc = photoPreview || avatarUrl;
  const displayName = user ? formatSellerName(user) : 'My Profile';
  const locationFromSlug = nigeriaLocations.find((l) => l.slug === user?.location)?.name;
  const stateName = profile.state || locationFromSlug || '';
  const locationText = [stateName, profile.city].filter(Boolean).join(', ');
  const genderLabel = profile.gender
    ? profile.gender.charAt(0).toUpperCase() + profile.gender.slice(1)
    : '';
  const memberSince = formatMemberSince(user?.created_at);
  const isEmailVerified = Boolean(user?.email_verified_at || user?.verified);
  const isPhoneVerified = Boolean(user?.phone_verified_at);

  const detailRows: { label: string; value: string; icon?: LucideIcon }[] = [
    { label: 'Full name', value: user?.name || displayName },
    { label: 'Display name', value: user?.review_display_name || '' },
    { label: 'Email', value: user?.email || '', icon: Mail },
    { label: 'Phone', value: user?.phone || '', icon: Phone },
    { label: 'Location', value: locationText, icon: MapPin },
    { label: 'Gender', value: genderLabel },
    { label: 'Bio', value: profile.bio || '' },
    { label: 'Website', value: profile.website || '' },
    { label: 'Twitter', value: profile.twitter || '' },
    { label: 'Instagram', value: profile.instagram || '' },
    { label: 'Member since', value: memberSince, icon: CalendarDays },
  ];

  const startEditing = () => {
    const base = buildFormFromUser(user);
    const restored = restoreDraft();
    if (restored && typeof restored === 'object') {
      setForm({ ...base, ...restored });
    } else {
      setForm(base);
    }
    setPhotoFile(null);
    setPhotoPreview(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setForm(buildFormFromUser(user));
    setPhotoFile(null);
    setPhotoPreview(null);
    clearDraft();
  };

  const updateField = (field: keyof ProfileForm, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('review_display_name', form.review_display_name);
      fd.append('email', form.email);
      fd.append('phone', form.phone);
      fd.append('bio', form.bio);
      fd.append('gender', form.gender);
      fd.append('location', form.location);
      fd.append('state', form.state);
      fd.append('city', form.city);
      fd.append('website', form.website);
      fd.append('twitter', form.twitter);
      fd.append('instagram', form.instagram);

      const res = await fetch(`${API_URL.replace('/api', '')}/api/auth/profile`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-HTTP-Method-Override': 'PUT',
        },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update profile');

      const updated = {
        ...user,
        ...data.user,
        name: data.user?.name ?? form.name,
        review_display_name: data.user?.review_display_name ?? form.review_display_name,
        email: data.user?.email ?? form.email,
        phone: data.user?.phone ?? form.phone,
        bio: data.user?.bio ?? form.bio,
        gender: data.user?.gender ?? form.gender,
        location: data.user?.location ?? form.location,
        state: data.user?.state ?? form.state,
        city: data.user?.city ?? form.city,
        website: data.user?.website ?? form.website,
        twitter: data.user?.twitter ?? form.twitter,
        instagram: data.user?.instagram ?? form.instagram,
      };
      setUser(updated);
      localStorage.setItem('user', JSON.stringify(updated));
      if (updated.phone) {
        localStorage.setItem('user_phone', updated.phone);
      } else {
        localStorage.removeItem('user_phone');
      }
      // Seller name/phone/location are stored on the ad payloads; refresh
      // cached listings and ad details so existing ads show the new values.
      queryClient.invalidateQueries({ queryKey: adKeys.all });
      invalidateSwrCache(/^ads/);
      invalidateSwrCache(/^seller/);
      clearDraft();
      setEditing(false);
      toast.success('Profile updated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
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
        </div>
        {!editing && user?.id && (
          <Link
            href={`/seller/${user.id}`}
            className={`${secondaryActionClass} sm:hidden`}
          >
            Public profile
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
        {!editing && (
          <button
            type="button"
            onClick={startEditing}
            className={`${primaryActionClass} hidden sm:inline-flex sm:w-auto`}
          >
            <Pencil className="h-4 w-4" />
            Edit Profile
          </button>
        )}
      </div>

      {!editing ? (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          {/* Profile summary */}
          <div className="border-b border-gray-100 p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <div className="flex-shrink-0 rounded-full bg-gradient-to-br from-primary-500 via-primary-400 to-primary-700 p-[3px] shadow-md shadow-primary-600/20">
                <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-primary-100">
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
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-xl border border-gray-200 bg-white"
          aria-label="Edit profile"
          noValidate
        >
          {/* Photo */}
          <div className="flex flex-col gap-4 border-b border-gray-100 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex-shrink-0 rounded-full bg-gradient-to-br from-primary-500 via-primary-400 to-primary-700 p-[3px] shadow-md shadow-primary-600/20">
              <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-primary-100">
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
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Profile fields */}
          <div className="space-y-6 p-5 sm:p-6">
            <div>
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
                    className={inputClass}
                  >
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="profile-state" className={labelClass}>
                    State
                  </label>
                  <select
                    id="profile-state"
                    value={nigeriaLocations.find((l) => l.name === form.state)?.slug || form.location || ''}
                    onChange={(e) => {
                      const loc = nigeriaLocations.find((l) => l.slug === e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        state: loc?.name || '',
                        location: e.target.value,
                      }));
                    }}
                    className={inputClass}
                  >
                    <option value="">Select State</option>
                    {nigeriaLocations.map((l) => (
                      <option key={l.id} value={l.slug}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="profile-city" className={labelClass}>
                    City
                  </label>
                  <input
                    id="profile-city"
                    value={form.city}
                    onChange={(e) => updateField('city', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="profile-bio" className={labelClass}>
                    Bio
                  </label>
                  <textarea
                    id="profile-bio"
                    value={form.bio}
                    onChange={(e) => updateField('bio', e.target.value)}
                    rows={3}
                    placeholder="Tell buyers about yourself..."
                    className="w-full resize-none rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
                  />
                </div>
              </div>
            </div>

            <div>
              <h2 className="mb-4 text-sm font-semibold text-gray-900">Social links</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="profile-website" className={labelClass}>
                    Website
                  </label>
                  <input
                    id="profile-website"
                    value={form.website}
                    onChange={(e) => updateField('website', e.target.value)}
                    placeholder="https://"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="profile-twitter" className={labelClass}>
                    Twitter
                  </label>
                  <input
                    id="profile-twitter"
                    value={form.twitter}
                    onChange={(e) => updateField('twitter', e.target.value)}
                    placeholder="@username"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="profile-instagram" className={labelClass}>
                    Instagram
                  </label>
                  <input
                    id="profile-instagram"
                    value={form.instagram}
                    onChange={(e) => updateField('instagram', e.target.value)}
                    placeholder="@username"
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Save / cancel */}
          <div className="flex flex-col-reverse gap-2 border-t border-gray-100 bg-gray-50/60 p-4 sm:flex-row sm:items-center sm:justify-end sm:p-5">
            <button
              type="button"
              onClick={cancelEditing}
              disabled={saving}
              className="min-h-[44px] w-full rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition-all duration-200 hover:bg-gray-50 active:scale-[0.99] disabled:opacity-50 disabled:active:scale-100 sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`${primaryActionClass} px-5 sm:w-auto disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100`}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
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
