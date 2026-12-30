
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface HttpClientResponse<T = any> {
  data: T;
  status: number;
  statusText: string;
  headers: Record<string, string>;
}

export interface RequestConfig {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeout?: number;
  params?: Record<string, string | number | boolean | undefined>;
  /** Force the admin bearer token instead of the user token. */
  admin?: boolean;
  /** Fetch cache mode (e.g. 'no-store' for stateful counts). */
  cache?: RequestCache;
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;

  // 1. authToken localStorage key (set by store.ts login() — survives SPA nav & hard refresh)
  const authToken = localStorage.getItem('authToken');
  if (authToken) return authToken;

  // 2. token cookie (set by store.ts login() as secondary persistence)
  const match = document.cookie.match(/(?:^|;\s*)token\s*=\s*([^;]*)/);
  if (match) return decodeURIComponent(match[1]);

  // 3. Fallback: try persisted Zustand storage
  try {
    const stored = localStorage.getItem('user-auth-storage');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.state?.token) return parsed.state.token;
    }
  } catch {}

  return null;
}

function getVisitorId(): string | null {
  if (typeof window === 'undefined') return null;

  const key = 'ad_view_visitor_id';
  try {
    let visitorId = localStorage.getItem(key);
    if (!visitorId) {
      visitorId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(key, visitorId);
    }
    return visitorId;
  } catch {
    return null;
  }
}

function getAdminToken(): string | null {
  if (typeof window === 'undefined') return null;

  // Admin login writes both admin_token and admin-auth-storage.state.token.
  // Prefer the persisted admin store, then fall back to the flat key.
  try {
    const stored = localStorage.getItem('admin-auth-storage');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.state?.token) return parsed.state.token;
    }
  } catch {}
  return localStorage.getItem('admin_token') || null;
}

const IS_LOCALHOST = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const BASE_URL = IS_LOCALHOST ? '/api-backend' : (process.env.NEXT_PUBLIC_API_URL || '/api-backend');

function resolveUrl(pathOrUrl: string, params?: RequestConfig['params']): string {
  const isFullUrl = pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://');
  let url = isFullUrl ? pathOrUrl : `${BASE_URL}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;

  if (params) {
    const qs = Object.entries(params)
      .filter(([_, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    if (qs) url += (url.includes('?') ? '&' : '?') + qs;
  }

  return url;
}

function isAdminRequest(pathOrUrl: string, config?: RequestConfig): boolean {
  return Boolean(
    config?.admin
    || pathOrUrl.includes('secure-control-9ja')
    || pathOrUrl.startsWith('/admin/watermark'),
  );
}

async function request<T = any>(
  method: HttpMethod,
  pathOrUrl: string,
  body?: any,
  config?: RequestConfig,
): Promise<HttpClientResponse<T>> {
  const url = resolveUrl(pathOrUrl, config?.params);

  const headers: Record<string, string> = {
    'Accept': 'application/json',
    ...config?.headers,
  };
  const visitorId = getVisitorId();
  if (visitorId) headers['X-Visitor-Id'] = visitorId;

  const token = isAdminRequest(pathOrUrl, config) ? getAdminToken() : getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const fetchOptions: RequestInit = {
    method,
    headers,
    signal: config?.signal,
    ...(config?.cache ? { cache: config.cache } : {}),
  };

  if (body !== undefined) {
    if (body instanceof FormData) {
      fetchOptions.body = body;
    } else {
      headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(body);
    }
  }

  const controller = new AbortController();
  const timeoutId = config?.timeout
    ? setTimeout(() => controller.abort(), config.timeout)
    : null;

  if (config?.signal) {
    config.signal.addEventListener('abort', () => controller.abort());
  }

  try {
    const response = await fetch(url, { ...fetchOptions, signal: controller.signal });

    clearTimeout(timeoutId as any);

    let data: any;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      data = await response.text();
    }

    const headersObj: Record<string, string> = {};
    response.headers.forEach((value, key) => { headersObj[key] = value; });

    return {
      data: data ?? null,
      status: response.status,
      statusText: response.statusText,
      headers: headersObj,
    };
  } catch (error: any) {
    clearTimeout(timeoutId as any);
    if (error.name === 'AbortError') {
      return { data: null as T, status: 0, statusText: 'Request aborted', headers: {} };
    }
    return {
      data: (error?.response || null) as T,
      status: error?.status || 0,
      statusText: error?.message || 'Network error',
      headers: {},
    };
  }
}

export const http = {
  request<T = any>(method: HttpMethod, url: string, data?: any, config?: RequestConfig): Promise<HttpClientResponse<T>> {
    return request<T>(method, url, data, config);
  },

  get<T = any>(url: string, config?: RequestConfig): Promise<HttpClientResponse<T>> {
    return request<T>('GET', url, undefined, config);
  },

  post<T = any>(url: string, data?: any, config?: RequestConfig): Promise<HttpClientResponse<T>> {
    return request<T>('POST', url, data, config);
  },

  put<T = any>(url: string, data?: any, config?: RequestConfig): Promise<HttpClientResponse<T>> {
    return request<T>('PUT', url, data, config);
  },

  patch<T = any>(url: string, data?: any, config?: RequestConfig): Promise<HttpClientResponse<T>> {
    return request<T>('PATCH', url, data, config);
  },

  delete<T = any>(url: string, config?: RequestConfig): Promise<HttpClientResponse<T>> {
    return request<T>('DELETE', url, undefined, config);
  },

  async upload<T = any>(
    url: string,
    formData: FormData,
    onProgress?: (pct: number) => void,
    timeoutOverride?: number,
    config?: RequestConfig,
  ): Promise<HttpClientResponse<T>> {
    const resolvedUrl = resolveUrl(url, config?.params);
    if (typeof XMLHttpRequest !== 'undefined') {
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', resolvedUrl);

        const token = isAdminRequest(url, config) ? getAdminToken() : getAuthToken();
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('Accept', 'application/json');
        if (config?.headers) {
          Object.entries(config.headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        }

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && onProgress) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = () => {
          try {
            const data = JSON.parse(xhr.responseText);
            resolve({ data: data as T, status: xhr.status, statusText: xhr.statusText, headers: {} });
          } catch {
            resolve({ data: xhr.responseText as T, status: xhr.status, statusText: xhr.statusText, headers: {} });
          }
        };

        xhr.onerror = () => {
          resolve({ data: null as T, status: 0, statusText: 'Network error', headers: {} });
        };

        xhr.timeout = timeoutOverride || 30000;
        xhr.ontimeout = () => {
          resolve({ data: null as T, status: 0, statusText: 'Timeout', headers: {} });
        };

        xhr.send(formData);
      });
    }

    return request<T>('POST', url, formData, { ...config, timeout: timeoutOverride || 30000 });
  },
};

export default http;
