import { NextRequest, NextResponse } from 'next/server';

/**
 * Server-side proxy helper for Next.js API routes.
 * All data operations go through the local Laravel API (MySQL), never Supabase.
 */

export function getLaravelApiBase(): string {
  return (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '');
}

export function buildLaravelUrl(laravelPath: string, searchParams?: URLSearchParams | null): string {
  const base = getLaravelApiBase();
  const path = laravelPath.startsWith('/') ? laravelPath : `/${laravelPath}`;
  const url = `${base}${path}`;
  const qs = searchParams?.toString();
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

export function forwardAuthHeaders(request: NextRequest, preferAdmin = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  const authHeader = request.headers.get('authorization');
  if (authHeader) {
    headers['Authorization'] = authHeader;
    return headers;
  }

  const adminCookie = request.cookies.get('admin_token')?.value;
  const userCookie = request.cookies.get('token')?.value;

  const token = preferAdmin
    ? (adminCookie || userCookie)
    : (userCookie || adminCookie);

  if (token) {
    headers['Authorization'] = `Bearer ${decodeURIComponent(token)}`;
  }

  return headers;
}

export interface ProxyOptions {
  method?: string;
  preferAdmin?: boolean;
  body?: any;
  searchParams?: URLSearchParams | null;
  /** Adapt the Laravel JSON payload to the legacy Next.js route contract. */
  transform?: (payload: any, status: number) => any;
}

export interface LaravelResult {
  status: number;
  ok: boolean;
  data: any;
}

export async function fetchLaravel(
  request: NextRequest,
  laravelPath: string,
  options: ProxyOptions = {},
): Promise<LaravelResult> {
  const method = options.method || request.method;
  const headers = forwardAuthHeaders(request, options.preferAdmin);

  const init: RequestInit = { method, headers, cache: 'no-store' };

  if (options.body !== undefined) {
    if (options.body instanceof FormData) {
      init.body = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
  } else if (method !== 'GET' && method !== 'HEAD') {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      init.body = form;
    } else if (contentType.includes('application/json')) {
      headers['Content-Type'] = 'application/json';
      init.body = await request.text();
    }
  }

  try {
    const url = buildLaravelUrl(laravelPath, options.searchParams ?? request.nextUrl.searchParams);
    const response = await fetch(url, init);

    const contentType = response.headers.get('content-type') || '';
    let payload: any;
    if (contentType.includes('application/json')) {
      payload = await response.json();
    } else {
      payload = await response.text();
    }

    return { status: response.status, ok: response.ok, data: payload };
  } catch (error: any) {
    console.error(`[Laravel Proxy] ${method} ${laravelPath} failed:`, error?.message || error);
    return {
      status: 503,
      ok: false,
      data: { error: 'Local Laravel API is unavailable', details: error?.message || 'Connection failed' },
    };
  }
}

export async function proxyToLaravel(
  request: NextRequest,
  laravelPath: string,
  options: ProxyOptions = {},
): Promise<NextResponse> {
  const result = await fetchLaravel(request, laravelPath, options);
  const payload = result.ok && options.transform
    ? options.transform(result.data, result.status)
    : result.data;
  return NextResponse.json(payload, { status: result.status });
}
