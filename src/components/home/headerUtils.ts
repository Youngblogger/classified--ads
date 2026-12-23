'use client';

import { BACKEND_URL } from '@/lib/utils';

export interface ApiLocation {
  id: number;
  name: string;
  slug: string;
  children?: { name: string; slug: string }[];
}

export interface ApiCategory {
  id: number;
  name: string;
  slug: string;
  icon?: string;
  children?: ApiCategory[];
}

export function getFullAvatarUrl(user: any): string | null {
  if (!user) return null;
  
  const raw = user.full_avatar_url || user.avatar_url || user.avatar || user.google_avatar || user.facebook_avatar;
  if (!raw || raw === 'undefined' || raw === 'null') return null;
  
  const avatar = String(raw).trim();
  
  if (!avatar || avatar === 'undefined' || avatar === 'null') return null;
  
  if (/^https?:\/\//i.test(avatar)) {
    return avatar;
  }
  if (avatar.startsWith('/storage/')) {
    return `${BACKEND_URL}${avatar}`;
  }
  return `${BACKEND_URL}/storage/${avatar}`;
}
