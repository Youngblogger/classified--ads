import { useAuthStore } from '@/lib/store';
import { http, type RequestConfig } from '@/lib/http-client';
import { normalizeAd, normalizeAds } from '@/lib/normalize-ad';

type SupabaseResponse<T = any> = {
  data: T;
  status: number;
  statusText: string;
  error?: string;
  headers: Record<string, string>;
  config: Record<string, any>;
};

function sbResponse<T>(data: T, status = 200): SupabaseResponse<T> {
  return { data, status, statusText: 'OK', headers: {}, config: {} };
}

function sbError(error: any): SupabaseResponse<any> {
  return { data: {} as any, status: error?.status || 500, statusText: error?.message || 'Error', error: error?.message || 'Error', headers: {}, config: {} };
}

function getUserId(): string | null {
  const id = useAuthStore.getState().user?.id;
  return id ? String(id) : null;
}

function transformListing(listing: any): any {
  return normalizeAd(listing);
}

function transformListings(listings: any[]): any[] {
  return normalizeAds(listings);
}

const PAGE_SIZE = 20;

function buildMeta(total: number, page: number, perPage: number) {
  return {
    total,
    per_page: perPage,
    current_page: page,
    last_page: Math.ceil(total / perPage) || 1,
    from: (page - 1) * perPage + 1,
    to: Math.min(page * perPage, total),
  };
}

// ==============================
//  AUTH API
// ==============================
export const authApi = {
  login: async (email: string, password: string) => {
    const response = await http.post<any>('/auth/login', { login: email, password });
    if (response.status === 200 && response.data?.token) {
      return sbResponse({
        data: {
          user: response.data.user,
          token: response.data.token,
          access_token: response.data.token,
        },
        message: 'Login successful',
      });
    }
    if (response.status === 200 && response.data?.requires_verification) {
      return sbResponse({ data: response.data, message: response.data.message });
    }
    throw new Error(
      response.data?.message
      || response.data?.errors?.login?.[0]
      || 'Login failed'
    );
  },

  registerLaravel: async (
    name: string,
    email: string,
    password: string,
    phone?: string,
    referralCode?: string,
    firstName?: string,
    lastName?: string,
  ) => {
    const response = await http.post<any>('/auth/register', {
      name,
      first_name: firstName,
      last_name: lastName,
      email,
      password,
      password_confirmation: password,
      phone,
      referral_code: referralCode,
    });
    const data = response.data;
    if ((response.status === 201 || response.status === 200) && data?.success) {
      return sbResponse({
        data: {
          requires_verification: true,
          email: data.email || email,
          user_id: data.user_id,
          message: data.message,
        },
        message: data.message || 'Account created. Please verify your email.',
      });
    }
    throw new Error(
      data?.message
      || data?.errors?.email?.[0]
      || data?.errors?.password?.[0]
      || data?.errors?.name?.[0]
      || data?.errors?.first_name?.[0]
      || data?.errors?.last_name?.[0]
      || 'Registration failed'
    );
  },

  register: async (
    name: string,
    email: string,
    password: string,
    phone?: string,
    firstName?: string,
    lastName?: string,
  ) => {
    // Laravel registration with 6-digit OTP email verification.
    return authApi.registerLaravel(name, email, password, phone, undefined, firstName, lastName);
  },
  logout: async () => {
    if (typeof window !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.includes('auth') || key === 'token' || key === 'user-auth-storage')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(key => localStorage.removeItem(key));
      
      ['token'].forEach((name) => {
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;SameSite=Lax`;
      });
      
      sessionStorage.clear();
      sessionStorage.setItem('just_logged_out', 'true');
    }
    
    await http.post('/auth/logout');
    return sbResponse({ data: { message: 'Logged out' } });
  },

  me: async () => {
    const response = await http.get('/auth/me');
    if (response.status === 200) return sbResponse({ data: response.data });
    return sbError({ message: 'Not authenticated', status: response.status });
  },

  updateProfile: async (data: {
    name?: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
    location?: string;
    avatar?: File;
  }) => {
    if (data.avatar) {
      const form = new FormData();
      form.append('avatar', data.avatar);
      const avatarRes = await http.post('/auth/profile/avatar', form);
      if (avatarRes.status < 200 || avatarRes.status >= 300) {
        return sbError({ message: (avatarRes.data as any)?.message || 'Avatar upload failed', status: avatarRes.status });
      }
    }
    const payload: any = {};
    if (data.name) payload.name = data.name;
    if (data.first_name !== undefined) payload.first_name = data.first_name;
    if (data.last_name !== undefined) payload.last_name = data.last_name;
    if (data.phone) payload.phone = data.phone;
    if (data.location) payload.location = data.location;
    if (Object.keys(payload).length === 0) {
      return await authApi.me();
    }
    const response = await http.put('/auth/profile', payload);
    if (response.status >= 200 && response.status < 300) {
      return sbResponse({ data: (response.data as any)?.user || response.data });
    }
    return sbError({ message: (response.data as any)?.message || 'Profile update failed', status: response.status });
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const response = await http.post('/auth/change-password', {
      current_password: currentPassword,
      new_password: newPassword,
      new_password_confirmation: newPassword,
    });
    if (response.status >= 200 && response.status < 300) {
      return sbResponse({ data: response.data || { message: 'Password changed' } });
    }
    return sbError({ message: (response.data as any)?.message || 'Password change failed', status: response.status });
  },

  setup2FA: async () => sbResponse({ data: { message: '2FA not available', secret: '' } }),
  enable2FA: async (_code: string) => sbResponse({ data: { message: '2FA not available' } }),
  disable2FA: async (_code: string) => sbResponse({ data: { message: '2FA not available' } }),
  verify2FA: async (_code: string) => sbResponse({ data: { message: '2FA not available' } }),

  deleteAccount: async (password: string) => {
    const response = await http.post('/auth/delete-account', { password, confirm: 'DELETE' });
    if (response.status >= 200 && response.status < 300) {
      return sbResponse({ data: response.data || { message: 'Account deleted' } });
    }
    return sbError({ message: (response.data as any)?.message || 'Account deletion failed', status: response.status });
  },
};

// ==============================
//  CATEGORIES API
// ==============================
export const categoriesApi = {
  getAll: async () => {
    try {
      const res = await http.get('/categories');
      const raw = (res?.data?.data || []) as any[];
      const allCats = raw.map((cat: any) => ({
        ...cat,
        id: String(cat.id),
        children: ((cat.active_children || cat.activeChildren || cat.subcategories) || []).map((s: any) => ({ ...s, id: String(s.id), parent_id: String(cat.id), ad_count: s.ad_count || 0 })),
      }));
      return sbResponse({ data: allCats });
    } catch {
      return sbResponse({ data: [] });
    }
  },

  getById: async (id: number) => {
    try {
      const res = await http.get(`/categories/${id}`);
      const cat = res?.data?.data || res?.data || null;
      return cat ? sbResponse({ data: cat }) : sbError({ message: 'Category not found' });
    } catch { return sbError({ message: 'Category not found' }); }
  },

  getBySlug: async (slug: string) => {
    try {
      const res = await http.get(`/categories/${slug}`);
      const cat = res?.data?.data || res?.data || null;
      return cat ? sbResponse({ data: cat }) : sbError({ message: 'Category not found' });
    } catch { return sbError({ message: 'Category not found' }); }
  },

  getSubcategories: async (parentId: number) => {
    try {
      const res = await http.get('/categories/all');
      const allCats = (res?.data?.data || []) as any[];
      const parent = allCats.find((c: any) => String(c.id) === String(parentId));
      const children = parent ? (parent.active_children || parent.activeChildren || parent.children || []) : [];
      return sbResponse({ data: children.map((c: any) => ({ ...c, id: String(c.id), parent_id: String(parentId) })) });
    } catch (e: any) {
      return sbError(e);
    }
  },
};

// ==============================
//  LOCATIONS API
// ==============================
export const locationsApi = {
  getAll: async () => {
    try {
      const res = await http.get('/locations');
      return sbResponse({ data: res?.data?.data || [] });
    } catch (e: any) {
      return sbError(e);
    }
  },
  getById: async (id: number) => {
    try {
      const res = await http.get('/locations');
      const states = (res?.data?.data || []) as any[];
      const match = states.find((s: any) => String(s.id) === String(id))
        || states.flatMap((s: any) => s.children || []).find((c: any) => String(c.id) === String(id));
      return match ? sbResponse({ data: match }) : sbError({ message: 'Location not found', status: 404 });
    } catch (e: any) {
      return sbError(e);
    }
  },
  getBySlug: async (slug: string) => {
    try {
      const res = await http.get(`/locations/${encodeURIComponent(slug)}`);
      return sbResponse({ data: res?.data?.data || null });
    } catch (e: any) {
      return sbError(e);
    }
  },
  getChildren: async (parentId: number) => {
    try {
      const res = await http.get('/locations');
      const states = (res?.data?.data || []) as any[];
      const parent = states.find((s: any) => String(s.id) === String(parentId));
      return sbResponse({ data: parent?.children || [] });
    } catch (e: any) {
      return sbError(e);
    }
  },
};

// ==============================
//  ADS API
// ==============================
export const adsApi = {
  get: async (id: string | number) => {
    const res = await http.get(`/ads/${encodeURIComponent(String(id))}`);
    const ad = res?.data?.data || res?.data || null;
    if (res?.status < 200 || res?.status >= 300 || !ad) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Ad not found', status: res?.status });
    }
    return sbResponse({ data: normalizeAd(ad, true) });
  },

  getAll: async (params?: Record<string, any>) => {
    const res = await http.get('/ads', { params: params as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load ads', status: res?.status });
    }
    const responseData = res?.data || { data: [], meta: null };
    return sbResponse({
      data: normalizeAds(responseData.data || []),
      meta: responseData.meta || buildMeta(responseData.total || 0, params?.page || 1, params?.per_page || params?.limit || PAGE_SIZE),
    });
  },

  getById: async (id: string | number) => adsApi.get(id),

  getBySlug: async (slug: string) => {
    const res = await http.get(`/ads/${encodeURIComponent(slug)}`);
    const ad = res?.data?.data || res?.data || null;
    if (res?.status < 200 || res?.status >= 300 || !ad) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Ad not found', status: res?.status });
    }
    return sbResponse({ data: normalizeAd(ad, true) });
  },

  getFeatured: async (limit = 10) => {
    const res = await http.get('/ads/featured', { params: { limit } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load featured ads', status: res?.status });
    }
    return sbResponse({ data: normalizeAds(res?.data?.data || []) });
  },

  getRecent: async (limit = 20) => {
    const res = await http.get('/ads/recent', { params: { limit } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load recent ads', status: res?.status });
    }
    return sbResponse({ data: normalizeAds(res?.data?.data || []) });
  },

  getSimilar: async (adId: number, limit = 8) => {
    const res = await http.get('/ads/similar', { params: { ad_id: adId, limit } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load similar ads', status: res?.status });
    }
    return sbResponse({ data: normalizeAds(res?.data?.data || []) });
  },

  create: async (formData: FormData) => {
    if (!getUserId()) {
      throw new Error('Your session has expired. Please login again.');
    }

    const res = await http.post('/ads', formData);
    const payload: any = res?.data || {};
    const adData = payload.data || (payload.id ? payload : null);

    if (res?.status < 200 || res?.status >= 300 || !adData) {
      const firstError = payload.errors ? Object.values(payload.errors)[0] : null;
      const message = (Array.isArray(firstError) ? firstError[0] : null)
        || payload.error
        || payload.message
        || 'Failed to post ad. Please try again.';
      throw new Error(message);
    }

    return sbResponse({ data: normalizeAd(adData, true) });
  },

  update: async (id: string | number, formData: FormData) => {
    const userId = getUserId();
    if (!userId) return sbError({ message: 'Not authenticated' });
    formData.append('_method', 'PUT');
    const res = await http.post(`/ads/${encodeURIComponent(String(id))}`, formData);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to update ad', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },

  delete: async (slug: string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.delete(`/ads/${encodeURIComponent(slug)}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to delete ad', status: res?.status });
    }
    return sbResponse({ data: { message: 'Deleted' } });
  },

  deleteById: async (id: string | number) => adsApi.delete(String(id)),

  incrementViews: async (id: string | number) => {
    const res = await http.post(`/analytics/record-view/${id}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to record view', status: res?.status });
    }
    return sbResponse({
      data: {
        message: (res?.data as any)?.message || 'View counted',
        views: (res?.data as any)?.views,
        counted: (res?.data as any)?.counted,
      },
    });
  },

  getMyAds: async (params?: Record<string, any>) => {
    const userId = getUserId();
    if (!userId) return sbError({ message: 'Not authenticated' });
    const res = await http.get('/my-ads', { params: { ...params } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load your ads', status: res?.status });
    }
    const responseData = res?.data || { data: [], meta: null };
    return sbResponse({
      data: normalizeAds(responseData.data || []),
      meta: responseData.meta || responseData.pagination || null,
    });
  },

  pause: async (id: number) => {
    const res = await http.post(`/ads/${id}/pause`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to pause ad', status: res?.status });
    }
    return sbResponse({ data: res.data });
  },

  reactivate: async (id: number) => {
    const res = await http.post(`/ads/${id}/reactivate`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to reactivate ad', status: res?.status });
    }
    return sbResponse({ data: res.data });
  },

  sold: async (id: number) => {
    const res = await http.post(`/ads/${id}/sold`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to mark ad as sold', status: res?.status });
    }
    return sbResponse({ data: res.data });
  },

  renew: async (id: number) => {
    const res = await http.post(`/ads/${id}/renew`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to renew ad', status: res?.status });
    }
    return sbResponse({ data: res.data });
  },
};

// ==============================
//  FAVORITES API
// ==============================
export const favoritesApi = {
  getAll: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/favorites');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load favorites', status: res?.status });
    }
    const data = res?.data?.data || [];
    const items = (Array.isArray(data) ? data : []).map((item: any) => ({
      ...item,
      ad: item.ad ? normalizeAd(item.ad) : normalizeAd(item),
    }));
    return sbResponse({ data: items, meta: res?.data?.meta || null });
  },

  add: async (adId: number | string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post('/favorites', { ad_id: adId });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to add favorite', status: res?.status });
    }
    return sbResponse({ data: { message: 'Added to favorites' } });
  },

  remove: async (adId: number | string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.delete(`/favorites/${encodeURIComponent(String(adId))}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to remove favorite', status: res?.status });
    }
    return sbResponse({ data: { message: 'Removed from favorites' } });
  },

  check: async (adId: number | string) => {
    if (!getUserId()) return sbResponse({ data: { is_favorited: false } });
    const res = await http.get(`/favorites/check/${encodeURIComponent(String(adId))}`);
    const is_favorited = Boolean(res?.data?.is_favorite ?? res?.data?.is_favorited ?? res?.data?.data?.is_favorited);
    return sbResponse({ data: { is_favorited, is_favorite: is_favorited } });
  },
};

// ==============================
//  MESSAGES API
// ==============================
export const messagesApi = {
  getConversations: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/messages/conversations');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load conversations', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },

  getMessages: async (conversationId: number) => {
    const res = await http.get(`/messages/${conversationId}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load messages', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },

  sendMessage: async (conversationId: number, content: string, attachment?: File | Blob, messageType?: string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const formData = new FormData();
    formData.append('content', content);
    formData.append('message_type', messageType || 'text');
    if (attachment) formData.append('attachment', attachment);
    const res = await http.post(`/messages/${conversationId}`, formData);
    const data = res?.data?.data || res?.data;
    if (res?.status < 200 || res?.status >= 300 || !data) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to send message', status: res?.status });
    }
    return sbResponse({ data });
  },

  sendVoiceMessage: async (conversationId: number, audioBlob: Blob, duration: number, onProgress?: (pct: number) => void) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const formData = new FormData();
    formData.append('attachment', audioBlob, 'voice.webm');
    formData.append('duration', String(duration));
    formData.append('message_type', 'voice');
    formData.append('content', '');
    const res = await http.upload(`/messages/${conversationId}`, formData, onProgress);
    const data = res?.data?.data || res?.data;
    if (res?.status < 200 || res?.status >= 300 || !data) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to send voice message', status: res?.status });
    }
    return sbResponse({ data });
  },

  sendMessageNew: async (receiverId: number | string, adId: number | null, content: string, messageType?: string, attachment?: File | Blob, duration?: number) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    if (attachment || duration) {
      const convRes = await http.get('/messages/conversation/get-or-create', {
        params: { receiver_id: receiverId, ad_id: adId || undefined } as any,
      });
      const conversationId = convRes?.data?.id ?? convRes?.data?.data?.id;
      if (!conversationId) return sbError({ message: 'Failed to create conversation', status: convRes?.status });
      if (attachment) {
        return messagesApi.sendMessage(conversationId, content, attachment, messageType || 'file');
      }
      const formData = new FormData();
      formData.append('content', content);
      formData.append('message_type', messageType || 'voice');
      if (duration) formData.append('duration', String(duration));
      const res = await http.post(`/messages/${conversationId}`, formData);
      return res?.status >= 200 && res?.status < 300
        ? sbResponse({ data: res?.data?.data || res?.data })
        : sbError({ message: res?.data?.error || 'Failed to send message', status: res?.status });
    }
    const res = await http.post('/messages/start', {
      receiver_id: receiverId,
      ad_id: adId,
      content,
      message_type: messageType || 'text',
    });
    const data = res?.data?.message || res?.data?.data || res?.data;
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to send message', status: res?.status });
    }
    return sbResponse({ data: { ...data, conversation_id: res?.data?.conversation?.id ?? data?.conversation_id } });
  },

  startConversation: async (adId: number, content: string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const adRes = await http.get(`/ads/${encodeURIComponent(String(adId))}`);
    const ad = adRes?.data?.data || adRes?.data;
    const receiverId = ad?.user_id ?? ad?.user?.id;
    if (!receiverId) return sbError({ message: 'Ad not found', status: adRes?.status });
    return messagesApi.sendMessageNew(receiverId, adId, content);
  },

  markAsRead: async (conversationId: number) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post(`/messages/${conversationId}/read`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to mark as read', status: res?.status });
    }
    return sbResponse({ data: { message: 'Marked as read' } });
  },

  deleteMessage: async (messageId: number) => {
    const res = await http.delete(`/messages/message/${messageId}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to delete message', status: res?.status });
    }
    return sbResponse({ data: { message: 'Deleted' } });
  },
};

// ==============================
//  FOLLOW API — Laravel user IDs
// ==============================
function invalidateFollowCache() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('ilist:cache-invalidate'));
}

export const followApi = {
  toggleFollow: async (followingId: string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });

    const check = await http.get('/follow/check', { params: { following_id: followingId } as any });
    if (check?.status < 200 || check?.status >= 300) {
      return sbError({ message: check?.data?.message || 'Follow action failed', status: check?.status });
    }
    const isFollowing = Boolean(check?.data?.is_following ?? check?.data?.data?.is_following);
    const res = isFollowing
      ? await http.delete('/unfollow', { params: { following_id: followingId } as any })
      : await http.post('/follow', { following_id: followingId });

    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      return sbError({ message: res?.data?.message || 'Follow action failed', status: res?.status });
    }
    invalidateFollowCache();
    return sbResponse({ status: isFollowing ? 'unfollowed' : 'followed', data: res.data });
  },
  checkFollow: async (followingId: string) => {
    if (!getUserId()) return sbResponse({ is_following: false });
    const res = await http.get('/follow/check', { params: { following_id: followingId } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.message || 'Failed to check follow status', status: res?.status });
    }
    return sbResponse({ is_following: Boolean(res?.data?.is_following ?? res?.data?.data?.is_following) });
  },
  getFollowers: async (userId: string, page = 1) => {
    const res = await http.get(`/users/${encodeURIComponent(userId)}/followers`, { params: { page } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.message || 'Failed to load followers', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  getFollowing: async (userId: string, page = 1) => {
    const res = await http.get(`/users/${encodeURIComponent(userId)}/following`, { params: { page } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.message || 'Failed to load following', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  getUserStats: async (userId: string) => {
    const res = await http.get(`/users/${encodeURIComponent(userId)}/stats`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.message || 'Failed to load user stats', status: res?.status });
    }
    const d = res?.data?.data || res?.data;
    return sbResponse({
      followers_count: d?.followers_count || 0,
      following_count: d?.following_count || 0,
      is_following: d?.is_following || false,
    });
  },
  getFollowingFeed: async (page = 1) => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/feed/following', { params: { page } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.message || 'Failed to load following feed', status: res?.status });
    }
    return sbResponse({ data: normalizeAds(res?.data?.data || []), meta: res?.data?.meta || null });
  },
  getSuggestedSellers: async () => {
    const res = await http.get('/sellers/suggested');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.message || 'Failed to load suggested sellers', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
};

// ==============================
//  REVIEWS API
// ==============================
export const reviewsApi = {
  getUserReviews: async (userId: number) => {
    const res = await http.get(`/reviews/user/${encodeURIComponent(String(userId))}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load reviews', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  create: async (data: { user_id?: number; rating: number; comment: string; ad_id?: number }) => {
    const userId = getUserId();
    if (!userId) return sbError({ message: 'Not authenticated' });
    const res = await http.post('/reviews', {
      ...(data.ad_id ? { ad_id: data.ad_id } : { user_id: data.user_id || userId }),
      rating: data.rating,
      comment: data.comment,
    });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to create review', status: res?.status });
    }
    return sbResponse({ data: res?.data?.review || { message: 'Review created' } });
  },
  getMyReviews: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/reviews/my-reviews');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load your reviews', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  getAdReviews: async (adId: number) => {
    const res = await http.get(`/ads/${encodeURIComponent(String(adId))}/reviews`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load ad reviews', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  getAdReviewSummary: async (adId: number) => {
    const res = await http.get(`/ads/${encodeURIComponent(String(adId))}/reviews/summary`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load review summary', status: res?.status });
    }
    const d = res?.data || {};
    return sbResponse({ data: { average: d.average_rating ?? d.average ?? 0, count: d.total_reviews ?? d.count ?? 0, distribution: d.distribution || {} } });
  },
  getAdLatestReviews: async (adId: number) => {
    const res = await http.get(`/ads/${encodeURIComponent(String(adId))}/reviews/latest`, { params: { limit: 5 } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load latest reviews', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
};

// ==============================
//  SELLER REVIEWS API
// ==============================
export const sellerReviewsApi = {
  getReviews: async (sellerId: number, params?: any) => {
    const res = await http.get(`/sellers/${encodeURIComponent(String(sellerId))}/reviews`, { params: params as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load seller reviews', status: res?.status });
    }
    return sbResponse({
      data: res?.data?.data || [],
      meta: res?.data?.meta || {
        total: res.data.total || 0,
        current_page: res.data.current_page || 1,
        last_page: res.data.last_page || 1,
      },
    });
  },
  getLatestReviews: async (sellerId: number) => {
    const res = await http.get(`/sellers/${encodeURIComponent(String(sellerId))}/reviews/latest`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load latest reviews', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
  getRatingSummary: async (sellerId: number) => {
    const res = await http.get(`/sellers/${encodeURIComponent(String(sellerId))}/rating`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load rating summary', status: res?.status });
    }
    return sbResponse({ data: res?.data || {} });
  },
  getSellerProfile: async (sellerId: number) => {
    const res = await http.get(`/sellers/${encodeURIComponent(String(sellerId))}/profile`);
    if (res?.status < 200 || res?.status >= 300 || !res?.data?.seller) {
      return sbError({ message: res?.data?.error || 'Seller not found', status: res?.status });
    }
    return sbResponse({ data: res.data });
  },
  canReview: async (sellerId: number) => {
    if (!getUserId()) return sbResponse({ data: { can_review: false, allowed: false } });
    const res = await http.get(`/sellers/${encodeURIComponent(String(sellerId))}/can-review`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to check review eligibility', status: res?.status });
    }
    return sbResponse({ data: { ...(res.data || {}), can_review: Boolean(res?.data?.allowed) } });
  },
  getMyReview: async (sellerId: number) => {
    if (!getUserId()) return sbResponse({ data: null });
    const res = await http.get(`/sellers/${encodeURIComponent(String(sellerId))}/my-review`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load your review', status: res?.status });
    }
    return sbResponse({ data: res?.data?.review ?? null });
  },
  submitReview: async (sellerId: number, data: { rating: number; comment?: string; ad_id?: number }) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post(`/sellers/${encodeURIComponent(String(sellerId))}/reviews`, data);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to submit review', status: res?.status });
    }
    return sbResponse({ data: res?.data?.review || { message: 'Review submitted' } });
  },
  updateReview: async (reviewId: number, data: { rating: number; comment?: string }) => {
    const res = await http.put(`/seller-reviews/${encodeURIComponent(String(reviewId))}`, data);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to update review', status: res?.status });
    }
    return sbResponse({ data: res?.data?.review || { message: 'Review updated' } });
  },
  deleteReview: async (reviewId: number) => {
    const res = await http.delete(`/seller-reviews/${encodeURIComponent(String(reviewId))}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to delete review', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Review deleted' } });
  },
  markHelpful: async (reviewId: number) => {
    const res = await http.post(`/seller-reviews/${encodeURIComponent(String(reviewId))}/helpful`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to mark review helpful', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Marked helpful' } });
  },
  reportReview: async (reviewId: number, reason: string) => {
    const res = await http.post(`/seller-reviews/${encodeURIComponent(String(reviewId))}/report`, { reason });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to report review', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Reported' } });
  },
};

// ==============================
//  REPORTS API
// ==============================
export const reportsApi = {
  create: async (data: { ad_id: number; reason: string; description: string }) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post('/reports', data);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to submit report', status: res?.status });
    }
    return sbResponse({ data: res?.data?.report || res?.data || { message: 'Report submitted' } });
  },
  getMyReports: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/reports/my-reports');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load reports', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
};

// ==============================
//  NOTIFICATIONS API
// ==============================
export const notificationsApi = {
  create: async (notification: {
    user_id: string;
    type: string;
    title: string;
    message: string;
    data?: Record<string, unknown>;
  }) => {
    const res = await http.post('/notifications', notification);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to create notification', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  getAll: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/notifications');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load notifications', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  getList: async (params?: { page?: number; unread?: boolean; read?: boolean; type?: string }) => {
    if (!getUserId()) return sbResponse({ data: [], meta: null });
    const query: Record<string, any> = {};
    if (params?.page) query.page = params.page;
    if (params?.unread) query.unread = 'true';
    if (params?.read) query.read = 'true';
    if (params?.type && params.type !== 'all') query.type = params.type;
    const res = await http.get('/notifications', { params: query as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load notifications', status: res?.status });
    }
    // sbResponse wraps the payload: callers read res.data.data (items) / res.data.meta.
    return sbResponse({ data: res?.data?.data || [], meta: res?.data?.meta || null });
  },
  getById: async (id: number | string) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated', status: 401 });
    const res = await http.get(`/notifications/${encodeURIComponent(String(id))}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load notification', status: res?.status });
    }
    // Pass the payload directly (sbResponse wraps it as .data) so callers
    // read res.data as the notification object, not res.data.data.
    return sbResponse(res?.data?.data || res?.data);
  },
  markAsRead: async (id: number) => notificationsApi.markRead(String(id)),
  getUnread: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/notifications/unread');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load unread notifications', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
  markAllAsRead: async () => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post('/notifications/mark-all-read');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to mark notifications as read', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'All marked as read' } });
  },
  markAllRead: async () => notificationsApi.markAllAsRead(),
  markRead: async (id: string) => {
    const res = await http.post(`/notifications/${encodeURIComponent(id)}/read`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to mark notification as read', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Marked as read' } });
  },
  markAsUnread: async (id: number | string) => {
    const res = await http.post(`/notifications/${encodeURIComponent(String(id))}/unread`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to mark notification as unread', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Marked as unread' } });
  },
  deleteAll: async () => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post('/notifications/delete-all');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to delete notifications', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'All deleted' } });
  },
  remove: async (id: string) => {
    const res = await http.delete(`/notifications/${encodeURIComponent(id)}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to delete notification', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Deleted' } });
  },
  getUnreadCount: async () => {
    if (!getUserId()) return sbResponse({ count: 0 });
    // no-store: the endpoint sends Cache-Control: max-age=60, which would
    // otherwise serve stale counts to badge refetches after a mutation.
    const res = await http.get('/notifications/unread-count', { cache: 'no-store' });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load unread count', status: res?.status });
    }
    // sbResponse wraps its argument as .data — pass the count object directly
    // so callers read res.data.count (previously double-wrapped as res.data.data.count).
    return sbResponse({ count: res?.data?.count ?? res?.data?.data?.count ?? 0 });
  },
};

// ==============================
//  BANNERS API
// ==============================
export const bannersApi = {
  getAll: async (position?: string) => {
    const params = position ? { position } : undefined;
    const res = await http.get('/banners/active', { params: params as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load banners', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
  getActive: async (position?: string) => bannersApi.getAll(position),
};

// ==============================
//  DASHBOARD API
// ==============================
export const dashboardApi = {
  getStats: async () => {
    if (!getUserId()) return sbResponse({ data: { total_ads: 0, active_ads: 0, total_views: 0, total_favorites: 0 } });
    const [adsRes, favoritesRes] = await Promise.all([
      http.get('/my-ads', { params: { limit: 50 } as any }),
      http.get('/favorites'),
    ]);
    if (adsRes?.status < 200 || adsRes?.status >= 300) {
      return sbError({ message: adsRes?.data?.error || 'Failed to load dashboard stats', status: adsRes?.status });
    }
    const ads = (adsRes?.data?.data || adsRes?.data || []) as any[];
    const favorites = favoritesRes?.data?.data || favoritesRes?.data || [];
    return sbResponse({
      data: {
        total_ads: ads.length,
        active_ads: ads.filter((a: any) => a.status === 'active').length,
        total_views: ads.reduce((sum: number, a: any) => sum + (a.views || a.views_count || 0), 0),
        total_favorites: Array.isArray(favorites) ? favorites.length : 0,
      },
    });
  },
  getRecentAds: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/my-ads', { params: { limit: 5 } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load recent ads', status: res?.status });
    }
    return sbResponse({ data: normalizeAds((res?.data?.data || res?.data || []).slice(0, 5)) });
  },
  getAnalytics: async (period?: string) => {
    const res = await http.get('/analytics/overview', { params: { period } as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load analytics', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { views: [], clicks: [] } });
  },
};

// ==============================
//  SEARCH API
// ==============================
export const searchApi = {
  search: async (params: Record<string, any>) => {
    try {
      const res = await http.get('/search', { params: params as any });
      const responseData = res?.data || { data: [], meta: null };
      return sbResponse({
        data: normalizeAds(responseData.data || []),
        meta: responseData.meta || buildMeta(0, params.page || 1, params.per_page || PAGE_SIZE),
      });
    } catch (e: any) {
      return sbError(e);
    }
  },

  suggestions: async (keyword: string) => {
    if (!keyword) return sbResponse({ data: { categories: [], ads: [] } });
    try {
      const res = await http.get('/search/suggestions', { params: { q: keyword } as any });
      return sbResponse({ data: res?.data || { categories: [], ads: [] } });
    } catch {
      return sbResponse({ data: { categories: [], ads: [] } });
    }
  },

  trending: async () => {
    try {
      const res = await http.get('/ads', { params: { limit: 10, order_by: 'views' } as any });
      return sbResponse({ data: normalizeAds(res?.data?.data || []) });
    } catch (e: any) {
      return sbError(e);
    }
  },
};

// ==============================
//  NOTIFICATIONS PREFERENCES API
// ==============================
export const notificationsPreferencesApi = {
  get: async () => {
    if (!getUserId()) return sbResponse({ data: {} });
    const res = await http.get('/notification-preferences');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load notification preferences', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || {} });
  },
  update: async (prefs: any) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.put('/notification-preferences', prefs);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to update notification preferences', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || prefs });
  },
};

// ==============================
//  PROMOTIONS API
// ==============================
export const promotionsApi = {
  getPlans: async () => {
    const res = await http.get('/ads/boost-plans');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load boost plans', status: res?.status });
    }
    const plans = res?.data?.data || res?.data || [];
    return sbResponse({ data: (Array.isArray(plans) ? plans : []).map((p: any) => ({
      id: p.id, name: p.name, type: p.type, price: p.price,
      duration_days: p.duration_days, priority_score: p.priority_score,
      badge_label: p.badge_label, badge_icon: p.badge_icon,
      color_scheme: p.color_scheme, features: p.features,
    })) });
  },
  buy: async (data: { ad_id: number; plan_id: number; payment_method: string }) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post(`/ads/${data.ad_id}/boost`, data);
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to purchase promotion', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Promotion purchased' } });
  },
  verifyPayment: async (reference: string) => {
    const res = await http.post('/payments/verify', { reference });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to verify payment', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Payment verified' } });
  },
  getMyPromotions: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/my-boosts');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load promotions', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || [] });
  },
  getAdPromotions: async (adId: number) => {
    const res = await http.get(`/ads/${adId}/boost-status`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load ad boost status', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
  cancel: async (promotionId: number) => {
    const res = await http.post(`/boosts/${promotionId}/deactivate`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to cancel promotion', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Cancelled' } });
  },
};

// ==============================
//  WALLET API
// ==============================
export const walletApi = {
  getBalance: async () => {
    const res = await http.get('/wallet/balance');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load wallet balance', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { balance: 0, currency: 'NGN' } });
  },
  getTransactions: async () => {
    const res = await http.get('/wallet/transactions');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load wallet transactions', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || [], meta: res?.data?.meta || null });
  },
  fundWallet: async (amount: number, method: string) => {
    const res = await http.post('/wallet/fund', { amount, method });
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      const message = res?.data?.error || res?.data?.message || 'Failed to initiate funding';
      throw new Error(message);
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  verifyPayment: async (reference: string) => {
    const res = await http.post('/wallet/verify', { reference });
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      const message = res?.data?.error || res?.data?.message || 'Failed to verify payment';
      throw new Error(message);
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  checkBalance: async (amount: number) => {
    const res = await http.post('/wallet/check-balance', { amount });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to check balance', status: res?.status });
    }
    const sufficient = res?.data?.data?.sufficient ?? res?.data?.sufficient
      ?? res?.data?.has_enough_balance ?? res?.data?.data?.has_enough_balance;
    return sbResponse({ data: { sufficient: Boolean(sufficient), ...(res?.data?.data || res?.data || {}) } });
  },
  uploadBankProof: async (reference: string, proof: File) => {
    const formData = new FormData();
    formData.append('reference', reference);
    formData.append('proof', proof);
    const res = await http.post('/wallet/bank-transfer-proof', formData);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to upload proof', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
};

// ==============================
//  IMAGE UPLOAD API
// ==============================
const uploadDiag = (msg: string, data?: any) => {
  if (typeof window !== 'undefined') console.warn('[DIAG] [UPLOAD]', msg, data);
};

export const imageUploadApi = {
  upload: async (file: File, onProgress?: (pct: number) => void) => {
    const tryNextJsUpload = async (): Promise<SupabaseResponse | null> => {
      try {
        const formData = new FormData();
        formData.append('images', file);
        formData.append('folder', 'classified-ads');
        const stored = typeof window !== 'undefined' ? localStorage.getItem('user-auth-storage') : null;
        let token: string | null = null;
        if (stored) { try { const p = JSON.parse(stored); token = p?.state?.token || null; } catch {} }
        if (!token) token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        const res = await fetch('/api/upload', { method: 'POST', body: formData, headers });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          uploadDiag('Attempt 1 (Next.js) failed', { status: res.status, response: errBody.slice(0, 200), name: file.name });
          return null;
        }
        const json = await res.json();
        const item = json?.data?.[0] || json?.[0];
        if (item?.secure_url) {
          console.log(`[imageUploadApi] RAW_UPLOAD_URL: ${item.secure_url}`);
          console.log(`[imageUploadApi] WATERMARK_APPLIED: Sharp embedded in buffer before Cloudinary upload`);
          console.log(`[imageUploadApi] FINAL_SAVED_URL: ${item.secure_url} (watermark is pixel-embedded)`);
          return sbResponse({
            data: {
              url: item.secure_url,
              thumbnail_url: item.thumbnail_url || item.optimized_url,
              medium_url: item.optimized_url || item.secure_url,
              original_url: item.secure_url,
              path: item.public_id,
              storage_path: item.public_id,
            },
          });
        }
        return null;
      } catch (e) {
        uploadDiag('Attempt 1 (Next.js) threw', { error: String(e), name: file.name });
        return null;
      }
    };
    const nextRes = await tryNextJsUpload();
    if (nextRes) return nextRes;
    uploadDiag('Attempt 1 failed, trying Attempt 2 (Laravel)');
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await http.upload('/uploads/image', formData, onProgress);
      const url = res?.data?.data?.url || res?.data?.url;
      if (url) {
        console.warn(`[imageUploadApi] WATERMARK_APPLIED: false — Attempt 2 (Laravel) used, no Sharp watermark applied. URL: ${url}`);
        console.warn(`[imageUploadApi] FINAL_SAVED_URL (NO WATERMARK): ${url}`);
        uploadDiag('Attempt 2 (Laravel) succeeded', { url: url.slice(0, 60) });
        return sbResponse({ data: { url, thumbnail_url: url, medium_url: url, original_url: url, path: url } });
      }
    } catch (e) {
      uploadDiag('Attempt 2 (Laravel) threw', { error: String(e) });
    }
    uploadDiag('Attempt 2 failed — image upload to Cloudinary failed. All uploads must go through Cloudinary.');
    return sbError(new Error('Image upload failed: could not reach Cloudinary. Images must be stored on Cloudinary.'));
  },
};

// ==============================
//  GROWTH & BOOST API
// ==============================
export const growthApi = {
  getBoostPrices: async () => {
    const res = await http.get('/ads/boost-prices');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load boost prices', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
  myBoosts: async () => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/my-boosts');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load boosts', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || [] });
  },
  boostAd: async (adId: string | number, data: any) => {
    const res = await http.post(`/ads/${adId}/boost`, data);
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to boost ad', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  postSubmissionBoost: async (adId: string | number, data: any) => {
    const res = await http.post(`/ads/${adId}/post-submission-boost`, data);
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to boost ad', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  getBoostStatus: async (adId: string | number) => {
    const res = await http.get(`/ads/${adId}/boost-status`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load boost status', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || { is_boosted: false } });
  },
  saveAd: async (adId: number) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post(`/ads/${adId}/save`);
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      return sbError({ message: res?.data?.error || 'Failed to save ad', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Saved' } });
  },
  unsaveAd: async (adId: number) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.delete(`/ads/${adId}/unsave`);
    if (res?.status < 200 || res?.status >= 300 || res?.data?.success === false) {
      return sbError({ message: res?.data?.error || 'Failed to unsave ad', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Unsaved' } });
  },
  checkSavedStatus: async (adId: number) => {
    if (!getUserId()) return sbResponse({ data: { is_favorited: false, is_saved: false } });
    const res = await http.get(`/ads/${adId}/saved-check`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to check saved status', status: res?.status });
    }
    const is_saved = Boolean(res?.data?.data?.is_saved ?? res?.data?.is_saved);
    return sbResponse({ data: { is_saved, is_favorited: Boolean(res?.data?.data?.is_favorited ?? is_saved) } });
  },
  getSavedAds: async (_params?: any) => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/user/saved-ads');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load saved ads', status: res?.status });
    }
    return sbResponse({ data: normalizeAds(res?.data?.data || res?.data || []) });
  },
  getRecentlyViewed: async (_params?: any) => {
    if (!getUserId()) return sbResponse({ data: [] });
    const res = await http.get('/user/recently-viewed');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load recently viewed', status: res?.status });
    }
    return sbResponse({ data: normalizeAds(res?.data?.data || res?.data || []) });
  },
  getShareLink: async (adId: number) => {
    const res = await http.get(`/ads/${adId}/share-link`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load share link', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || { url: '' } });
  },
  clearRecentlyViewed: async () => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.delete('/user/recently-viewed');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to clear recently viewed', status: res?.status });
    }
    return sbResponse({ data: res?.data || { message: 'Cleared' } });
  },
};

// ==============================
//  PAYMENT API
// ==============================
export const paymentApi = {
  verifyPayment: async (reference: string) => {
    const res = await http.post('/payments/verify', { reference });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to verify payment', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Verified' } });
  },
  getPaystackPublicKey: async () => sbResponse({ data: { public_key: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || '' } }),
  getPendingPayments: async () => {
    const res = await http.get('/payments/pending');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to load pending payments', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || [] });
  },
  cancelPayment: async (id: number) => {
    const res = await http.post(`/payments/${id}/cancel`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Failed to cancel payment', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Cancelled' } });
  },
};

// ==============================
//  ADMIN BANK TRANSFERS API
// ==============================
export const adminBankTransfersApi = {
  getTransfers: async (status?: string) => {
    try {
      const params = status && status !== 'all' ? { status } : undefined;
      const res: any = await adminGet(`/${STEALTH_PREFIX}/bank-transfers`, params);
      return sbResponse({ data: res?.data || [] });
    } catch (e: any) { return sbError(e); }
  },
  getStats: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/bank-transfers/stats`);
      return sbResponse({ data: res?.data || { total: 0, pending: 0, approved: 0, rejected: 0 } });
    } catch (e: any) { return sbError(e); }
  },
  approve: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/bank-transfers/${id}/approve`);
      return sbResponse({ data: res?.data || { message: 'Approved' } });
    } catch (e: any) { return sbError(e); }
  },
  reject: async (id: number, note?: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/bank-transfers/${id}/reject`, { note });
      return sbResponse({ data: res?.data || { message: 'Rejected' } });
    } catch (e: any) { return sbError(e); }
  },
};

// ==============================
//  STORE API
// ==============================
export const storeApi = {
  getMyStore: async () => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.get('/my-store');
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load store', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  getBySlug: async (slug: string) => {
    const res = await http.get(`/stores/${encodeURIComponent(slug)}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Store not found', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || null });
  },
  getByUser: async (userId: number) => {
    const res = await http.get(`/stores/by-user/${encodeURIComponent(String(userId))}`);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || 'Store not found', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data });
  },
  create: async (formData: FormData) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const res = await http.post('/stores', formData);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to create store', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Created' } });
  },
  update: async (formData: FormData) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    formData.append('_method', 'PUT');
    const res = await http.post('/stores/update', formData);
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to update store', status: res?.status });
    }
    return sbResponse({ data: res?.data?.data || res?.data || { message: 'Updated' } });
  },
  uploadLogo: async (file: File) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const formData = new FormData();
    formData.append('logo', file);
    const res = await http.post('/stores/upload-logo', formData);
    const url = res?.data?.data?.url || res?.data?.url;
    if (res?.status < 200 || res?.status >= 300 || !url) {
      return sbError({ message: res?.data?.error || 'Failed to upload store logo', status: res?.status });
    }
    return sbResponse({ data: { url } });
  },
  uploadBanner: async (file: File) => {
    if (!getUserId()) return sbError({ message: 'Not authenticated' });
    const formData = new FormData();
    formData.append('banner', file);
    const res = await http.post('/stores/upload-banner', formData);
    const url = res?.data?.data?.url || res?.data?.url;
    if (res?.status < 200 || res?.status >= 300 || !url) {
      return sbError({ message: res?.data?.error || 'Failed to upload store banner', status: res?.status });
    }
    return sbResponse({ data: { url } });
  },
  follow: async (storeId: number) => {
    const res = await http.post(`/stores/${storeId}/follow`);
    if (!res.data || res.status >= 400) throw new Error(res?.data?.message || 'Follow failed');
    return sbResponse({ data: res?.data?.data || { message: 'Followed' } });
  },
  unfollow: async (storeId: number) => {
    const res = await http.delete(`/stores/${storeId}/unfollow`);
    if (!res.data || res.status >= 400) throw new Error(res?.data?.message || 'Unfollow failed');
    return sbResponse({ data: res?.data?.data || { message: 'Unfollowed' } });
  },
  checkFollow: async (storeId: number) => {
    try {
      const res = await http.get(`/stores/${storeId}/check-follow`);
      const is_following = res?.data?.data?.is_following ?? res?.data?.is_following ?? false;
      return sbResponse({ data: { is_following } });
    } catch { return sbResponse({ data: { is_following: false } }); }
  },
  getFollowers: async (storeId: number) => {
    try {
      const res = await http.get(`/stores/${storeId}/followers`);
      return sbResponse({ data: res?.data?.data || [] });
    } catch { return sbResponse({ data: [] }); }
  },
  getAnalytics: async (period?: string) => {
    try {
      const res = await http.get('/store/analytics', { params: { period } as any });
      return sbResponse({ data: res?.data?.data || {} });
    } catch { return sbResponse({ data: {} }); }
  },
  getDashboardAnalytics: async () => {
    try {
      const res = await http.get('/store/dashboard-analytics');
      return sbResponse({ data: res?.data?.data || {} });
    } catch { return sbResponse({ data: {} }); }
  },
  checkSlug: async (slug: string) => {
    try {
      const res = await http.get('/stores/check-slug', { params: { slug } as any });
      const available = res?.data?.data?.available ?? res?.data?.available ?? true;
      return sbResponse({ data: { available } });
    } catch { return sbResponse({ data: { available: true } }); }
  },
};



// ==============================
//  ADMIN VERIFICATION API
// ==============================
export const adminVerificationApi = {
  getAll: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/verifications`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  getById: async (id: number) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/verifications/${id}`);
      return sbResponse({ data: res?.data || null });
    } catch (e: any) { return sbError(e); }
  },
  approve: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/verifications/${id}/approve`);
      return sbResponse({ data: res?.data || { message: 'Approved' } });
    } catch (e: any) { return sbError(e); }
  },
  reject: async (id: number, reason: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/verifications/${id}/reject`, { reason });
      return sbResponse({ data: res?.data || { message: 'Rejected' } });
    } catch (e: any) { return sbError(e); }
  },
  getStats: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/verifications/stats`);
      return sbResponse({ data: res?.data || { total: 0, pending: 0, approved: 0, rejected: 0 } });
    } catch (e: any) { return sbError(e); }
  },
};

// ==============================
//  ADMIN BUSINESS VERIFICATION API
// ==============================
export const adminBusinessVerificationApi = {
  getAll: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/business-verifications`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  getById: async (id: number) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/business-verifications/${id}`);
      return sbResponse({ data: res?.data || null });
    } catch (e: any) { return sbError(e); }
  },
  approve: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/business-verifications/${id}/approve`);
      return sbResponse({ data: res?.data || { message: 'Approved' } });
    } catch (e: any) { return sbError(e); }
  },
  reject: async (id: number, reason: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/business-verifications/${id}/reject`, { reason });
      return sbResponse({ data: res?.data || { message: 'Rejected' } });
    } catch (e: any) { return sbError(e); }
  },
  getStats: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/business-verifications/stats`);
      return sbResponse({ data: res?.data || { total: 0, pending: 0, approved: 0, rejected: 0 } });
    } catch (e: any) { return sbError(e); }
  },
};

// ==============================
//  ADMIN STORE API
// ==============================
export const adminStoreApi = {
  getAll: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/stores`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  getById: async (id: number) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/stores/${id}`);
      return sbResponse({ data: res?.data || null });
    } catch (e: any) { return sbError(e); }
  },
  verify: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/stores/${id}/verify`);
      return sbResponse({ data: res?.data || { message: 'Verified' } });
    } catch (e: any) { return sbError(e); }
  },
  suspend: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/stores/${id}/suspend`);
      return sbResponse({ data: res?.data || { message: 'Suspended' } });
    } catch (e: any) { return sbError(e); }
  },
  activate: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/stores/${id}/activate`);
      return sbResponse({ data: res?.data || { message: 'Activated' } });
    } catch (e: any) { return sbError(e); }
  },
  delete: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/stores/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },
};

// ==============================
//  ADMIN API  (legacy admin endpoints)
// ==============================
const STEALTH_PREFIX = '/secure-control-9ja';

async function adminFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = ((options.method || 'GET').toUpperCase()) as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  let body: any;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (typeof options.body === 'string') {
    try { body = JSON.parse(options.body); } catch { body = options.body; }
  }
  const res = await http.request<T>(method, path, body, {
    admin: true,
    headers: (options.headers as Record<string, string>) || undefined,
  });
  if (res.status < 200 || res.status >= 300) {
    const detail = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '');
    throw new Error(`Admin API ${res.status}: ${res.statusText}${detail ? ' ' + detail : ''}`);
  }
  return res.data;
}

async function adminPost(path: string, body?: any): Promise<any> {
  return adminFetch(path, {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
  });
}

async function adminPut(path: string, body?: any): Promise<any> {
  return adminFetch(path, {
    method: 'PUT',
    body: body ? JSON.stringify(body) : undefined,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
  });
}

async function adminDelete(path: string): Promise<any> {
  return adminFetch(path, { method: 'DELETE' });
}

async function adminGet<T = any>(path: string, params?: Record<string, any>): Promise<T> {
  const qs = params ? '?' + new URLSearchParams(params).toString() : '';
  return adminFetch<T>(`${path}${qs}`);
}

export const adminApi = {
  getDashboard: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/dashboard`);
      const d = res?.data || res || {};
      return sbResponse({ stats: d });
    } catch (e: any) { return sbError(e); }
  },
  getPaymentStats: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/payments/summary`);
      return sbResponse({ data: res?.data || {} });
    } catch (e: any) { return sbError(e); }
  },
  getPayments: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/payments`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  getFinancialSummary: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/payments/summary`);
      return sbResponse({ data: res?.data || {} });
    } catch (e: any) { return sbError(e); }
  },
  approvePayment: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/payments/${id}/approve`);
      return sbResponse({ data: res?.data || { message: 'Approved' } });
    } catch (e: any) { return sbError(e); }
  },
  rejectPayment: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/payments/${id}/reject`);
      return sbResponse({ data: res?.data || { message: 'Rejected' } });
    } catch (e: any) { return sbError(e); }
  },

  getBoosts: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/boosts`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  getBoostActiveAds: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/boosts/active-ads`);
      return sbResponse({ data: res?.data || [] });
    } catch (e: any) { return sbError(e); }
  },
  deactivateBoost: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/boosts/${id}/deactivate`);
      return sbResponse({ data: res?.data || { message: 'Deactivated' } });
    } catch (e: any) { return sbError(e); }
  },
  extendBoost: async (id: number, days: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/boosts/${id}/extend`, { days });
      return sbResponse({ data: res?.data || { message: 'Extended' } });
    } catch (e: any) { return sbError(e); }
  },

  getUsers: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/users`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  suspendUser: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/users/${id}/suspend`);
      return sbResponse({ data: res?.data || { message: 'Suspended' } });
    } catch (e: any) { return sbError(e); }
  },
  banUser: async (id: number, reason: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/users/${id}/ban`, { reason });
      return sbResponse({ data: res?.data || { message: 'Banned' } });
    } catch (e: any) { return sbError(e); }
  },
  activateUser: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/users/${id}/activate`);
      return sbResponse({ data: res?.data || { message: 'Activated' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteUser: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/users/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getAds: async (params?: any) => {
    const res = await http.get(`/${STEALTH_PREFIX}/ads`, { params: params as any });
    if (res?.status < 200 || res?.status >= 300) {
      return sbError({ message: res?.data?.error || res?.data?.message || 'Failed to load ads', status: res?.status });
    }
    const responseData = res?.data || { data: [], meta: null };
    return sbResponse({
      data: normalizeAds(responseData.data || []),
      meta: responseData.meta || buildMeta(0, params?.page || 1, params?.per_page || 20),
    });
  },
  getPublicAds: async (params?: any) => {
    try {
      const res = await http.get('/ads', { params: params as any });
      const responseData = res?.data || { data: [], meta: null };
      return sbResponse({
        data: normalizeAds(responseData.data || []),
        meta: responseData.meta || buildMeta(0, params?.page || 1, params?.per_page || 20),
      });
    } catch (e: any) {
      return sbError(e);
    }
  },
  approveAd: async (id: number) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ads/${id}/approve`, { method: 'POST' });
      return sbResponse({ data: res?.data || { message: 'Approved' } });
    } catch (e: any) { return sbError(e); }
  },
  rejectAd: async (id: number) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ads/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason: 'Rejected by admin' }), headers: { 'Content-Type': 'application/json' } });
      return sbResponse({ data: res?.data || { message: 'Rejected' } });
    } catch (e: any) { return sbError(e); }
  },
  verifyAd: async (id: number) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ads/${id}/verify`, { method: 'POST' });
      return sbResponse({ data: res?.data || { message: 'Verified' } });
    } catch (e: any) { return sbError(e); }
  },
  featureAd: async (id: number) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ads/${id}/feature`, { method: 'POST' });
      return sbResponse({ data: res?.data || { message: 'Featured' } });
    } catch (e: any) { return sbError(e); }
  },
  promoteAd: async (id: number) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ads/${id}/promote`, { method: 'POST' });
      return sbResponse({ data: res?.data || { message: 'Promoted' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteAd: async (id: number) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ads/${id}`, { method: 'DELETE' });
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },
  bulkDeleteAds: async (ids: number[]) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/ads/bulk-delete`, { ids });
      return sbResponse({ data: res?.data || { message: `${ids.length} deleted` } });
    } catch (e: any) {
      const results = await Promise.allSettled(ids.map(id => adminFetch(`/${STEALTH_PREFIX}/ads/${id}`, { method: 'DELETE' })));
      return sbResponse({ data: { message: `${results.filter(r => r.status === 'fulfilled').length} of ${ids.length} deleted` } });
    }
  },
  updateAd: async (id: number, data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/ad/${id}`, data);
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },

  getCategories: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/categories`);
      return sbResponse({ data: res?.data || [], tree: res?.tree || res?.data || [], all: res?.all || [] });
    } catch (e: any) { return sbError(e); }
  },
  createCategory: async (data: any) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/categories`, data);
      return sbResponse({ data: res?.data || { message: 'Created' } });
    } catch (e: any) { return sbError(e); }
  },
  updateCategory: async (id: number, data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/categories/${id}`, data);
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteCategory: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/categories/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },
  uploadCategoryImage: async (file: File) => {
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/categories/upload-image`, { method: 'POST', body: formData });
      return sbResponse({ url: res?.data?.url || res?.url || '' });
    } catch (e: any) { return sbError(e); }
  },
  reorderCategories: async (items: any[]) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/categories/reorder`, { items });
      return sbResponse({ data: res?.data || { message: 'Reordered' } });
    } catch (e: any) { return sbError(e); }
  },

  getReports: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/reports`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  resolveReport: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/reports/${id}/resolve`);
      return sbResponse({ data: res?.data || { message: 'Resolved' } });
    } catch (e: any) { return sbError(e); }
  },
  dismissReport: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/reports/${id}/dismiss`);
      return sbResponse({ data: res?.data || { message: 'Dismissed' } });
    } catch (e: any) {
      return adminApi.resolveReport(id);
    }
  },

  getAdminWallet: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/wallets`);
      return sbResponse({ data: res?.data || res?.summary || { balance: 0 } });
    } catch (e: any) { return sbError(e); }
  },
  creditUser: async (userId: number, amount: number, description: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/wallets/credit`, { user_id: userId, amount, description });
      return sbResponse({ data: res?.data || { message: 'Credited' } });
    } catch (e: any) { return sbError(e); }
  },
  debitUser: async (userId: number, amount: number, description: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/wallets/debit`, { user_id: userId, amount, description });
      return sbResponse({ data: res?.data || { message: 'Debited' } });
    } catch (e: any) { return sbError(e); }
  },
  adminWithdraw: async (amount: number, bankName: string, accountNumber: string, accountName: string, description?: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/withdraw`, { amount, bank_name: bankName, account_number: accountNumber, account_name: accountName, description });
      return sbResponse({ data: res?.data || { message: 'Withdrawal initiated' } });
    } catch (e: any) { return sbError(e); }
  },
  getTransactions: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/transactions`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },

  getWallets: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/wallets`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  creditWallet: async (id: number, amount: number, description: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/wallets/${id}/credit`, { amount, description });
      return sbResponse({ data: res?.data || { message: 'Credited' } });
    } catch (e: any) { return sbError(e); }
  },
  debitWallet: async (id: number, amount: number, description: string) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/wallets/${id}/debit`, { amount, description });
      return sbResponse({ data: res?.data || { message: 'Debited' } });
    } catch (e: any) { return sbError(e); }
  },

  getPromotions: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/promotions`);
      return sbResponse({ data: res?.data || [] });
    } catch (e: any) { return sbError(e); }
  },
  createPromotion: async (data: any) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/promotions`, data);
      return sbResponse({ data: res?.data || { message: 'Created' } });
    } catch (e: any) { return sbError(e); }
  },
  updatePromotion: async (id: number, data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/promotions/${id}`, data);
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },
  deletePromotion: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/promotions/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getPromotionPlans: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/boost/plans`);
      return sbResponse({ data: res?.data || [] });
    } catch (e: any) { return sbError(e); }
  },
  createPromotionPlan: async (data: any) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/boost/plans`, data);
      return sbResponse({ data: res?.data || { message: 'Created' } });
    } catch (e: any) { return sbError(e); }
  },
  updatePromotionPlan: async (id: number, data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/boost/plans/${id}`, data);
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },
  deletePromotionPlan: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/boost/plans/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getBanners: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/banners`);
      return sbResponse({ data: res?.data || [] });
    } catch (e: any) { return sbError(e); }
  },
  createBanner: async (data: FormData) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/banners`, { method: 'POST', body: data });
      return sbResponse({ data: res?.data || { message: 'Created' } });
    } catch (e: any) { return sbError(e); }
  },
  updateBanner: async (id: number, data: FormData) => {
    try {
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/banners/${id}`, { method: 'POST', body: data });
      data.append('_method', 'PUT');
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteBanner: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/banners/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getBroadcasts: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/broadcasts`, params);
      return sbResponse({ data: res?.data || [], meta: res?.meta || buildMeta(0, params?.page || 1, params?.per_page || 20) });
    } catch (e: any) { return sbError(e); }
  },
  getBroadcast: async (id: number) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/broadcasts/${id}`);
      return sbResponse({ data: res?.data || null });
    } catch (e: any) { return sbError(e); }
  },
  createBroadcast: async (data: any) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/broadcast`, data);
      return sbResponse({ data: res?.data || { message: 'Created' } });
    } catch (e: any) { return sbError(e); }
  },
  resendBroadcast: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/broadcasts/${id}/resend`);
      return sbResponse({ data: res?.data || { message: 'Resent' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteBroadcast: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/broadcasts/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getSettings: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/settings`);
      return sbResponse({ data: res?.data || res || {} });
    } catch (e: any) { return sbError(e); }
  },
  updateSettings: async (data: any) => {
    const res: any = await adminPut(`/${STEALTH_PREFIX}/settings`, data);
    return sbResponse({ data: res?.data || res || { message: 'Updated' } });
  },

  getWatermarkSettings: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/watermark`);
      return sbResponse(res?.data?.data || res?.data || res || {});
    } catch (e: any) { return sbError(e); }
  },
  updateWatermarkSettings: async (data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/watermark`, data);
      return sbResponse(res?.data?.data || res?.data || res || { message: 'Updated' });
    } catch (e: any) { return sbError(e); }
  },
  regenerateWatermarks: async () => {
    try {
      const res = await fetch('/api/admin/watermark/regenerate', { method: 'POST' });
      const json = await res.json();
      if (res.ok) return sbResponse(json);
      return sbError(new Error(json?.error || 'Regeneration failed'));
    } catch (e: any) { return sbError(e); }
  },

  uploadWatermarkLogo: async (file: File) => {
    try {
      const formData = new FormData();
      formData.append('logo', file);
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/watermark/logo`, { method: 'POST', body: formData });
      return sbResponse({ data: { url: res?.data?.url || res?.url || '' } });
    } catch (e: any) { return sbError(e); }
  },

  getCategoryFields: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/category-fields`, params);
      return sbResponse(res?.data?.data || res?.data || []);
    } catch { return sbResponse([]); }
  },
  createCategoryField: async (categoryId: number, data: any) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/category-fields`, { ...data, category_id: categoryId });
      return sbResponse({ data: res?.data || { message: 'Created' } });
    } catch (e: any) { return sbError(e); }
  },
  updateCategoryField: async (id: number, data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/category-fields/${id}`, data);
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteCategoryField: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/category-fields/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getFonts: async () => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/fonts`);
      return sbResponse({ data: res?.data || [] });
    } catch (e: any) { return sbError(e); }
  },
  uploadFont: async (file: File, name: string) => {
    try {
      const formData = new FormData();
      formData.append('font', file);
      formData.append('name', name);
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/fonts`, { method: 'POST', body: formData });
      return sbResponse({ data: res?.data || { message: 'Uploaded' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteFont: async (id: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/fonts/${id}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },
  setDefaultFont: async (id: number) => {
    try {
      const res: any = await adminPost(`/${STEALTH_PREFIX}/fonts/${id}/default`);
      return sbResponse({ data: res?.data || { message: 'Set as default' } });
    } catch (e: any) { return sbError(e); }
  },

  addAdImages: async (adId: number, files: File[]) => {
    try {
      const formData = new FormData();
      files.forEach(f => formData.append('images[]', f));
      const res: any = await adminFetch(`/${STEALTH_PREFIX}/ad/${adId}/images`, { method: 'POST', body: formData });
      return sbResponse({ data: res?.data || { message: 'Added' } });
    } catch (e: any) { return sbError(e); }
  },
  updateAdImage: async (_adId: number, _imageId: number, _data: any) => {
    try {
      const res: any = await adminPut(`/${STEALTH_PREFIX}/ad/${_adId}/images/order`, _data);
      return sbResponse({ data: res?.data || { message: 'Updated' } });
    } catch (e: any) { return sbError(e); }
  },
  deleteAdImage: async (adId: number, imageId: number) => {
    try {
      const res: any = await adminDelete(`/${STEALTH_PREFIX}/ad/${adId}/image/${imageId}`);
      return sbResponse({ data: res?.data || { message: 'Deleted' } });
    } catch (e: any) { return sbError(e); }
  },

  getAnalytics: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/analytics`, params);
      const d = res?.data?.data || res?.data || res || {};
      return sbResponse(d);
    } catch { return sbResponse({}); }
  },
  getStatesAnalytics: async (params?: any) => {
    try {
      const res: any = await adminGet(`/${STEALTH_PREFIX}/analytics/states`, params);
      const d = res?.data?.data || res?.data || [];
      return sbResponse(d);
    } catch { return sbResponse([]); }
  },

  getReviewSummary: async (adId: number) => reviewsApi.getAdReviewSummary(adId),
  getLatestReviews: async (adId: number) => reviewsApi.getAdLatestReviews(adId),
  getReviews: async (adId: number, _params?: any) => reviewsApi.getAdReviews(adId),
  createReview: async (adId: number, data: any) => reviewsApi.create({ ...data, ad_id: adId }),
  updateReview: async (id: number, data: any) => sellerReviewsApi.updateReview(id, data),
  deleteReview: async (id: number) => sellerReviewsApi.deleteReview(id),
  markReviewHelpful: async (id: number) => sellerReviewsApi.markHelpful(id),
  reportReview: async (id: number, reason: string) => sellerReviewsApi.reportReview(id, reason),
};

// ==============================
//  HTTP CLIENT (fetch-based, makes real HTTP requests)
// ==============================

export function getApiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL || '';
}

class HttpClient {
  async get<T = any>(url: string, config?: RequestConfig): Promise<any> {
    return http.get<T>(url, config);
  }
  async post<T = any>(url: string, data?: any, config?: RequestConfig): Promise<any> {
    return http.post<T>(url, data, config);
  }
  async put<T = any>(url: string, data?: any, config?: RequestConfig): Promise<any> {
    return http.put<T>(url, data, config);
  }
  async patch<T = any>(url: string, data?: any, config?: RequestConfig): Promise<any> {
    return http.patch<T>(url, data, config);
  }
  async delete<T = any>(url: string, config?: RequestConfig): Promise<any> {
    return http.delete<T>(url, config);
  }
  async upload<T = any>(url: string, formData: FormData, onProgress?: (p: number) => void, timeoutOverride?: number): Promise<any> {
    return http.upload<T>(url, formData, onProgress, timeoutOverride);
  }
}

export const api = new HttpClient();

export const adminApiClient = {
  get: async (url: string, config?: RequestConfig) => http.get(url, config),
  post: async (url: string, data?: any, config?: RequestConfig) => http.post(url, data, config),
  put: async (url: string, data?: any, config?: RequestConfig) => http.put(url, data, config),
  patch: async (url: string, data?: any, config?: RequestConfig) => http.patch(url, data, config),
  delete: async (url: string, config?: RequestConfig) => http.delete(url, config),
  upload: async (url: string, formData: FormData, onProgress?: (p: number) => void) => http.upload(url, formData, onProgress),
};

export default api;
