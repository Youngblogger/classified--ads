export type CookieCategory = 'necessary' | 'functional' | 'analytics' | 'advertising';

export type OptionalCookieCategory = Exclude<CookieCategory, 'necessary'>;

export interface CookieConsentPreferences {
  necessary: true;
  functional: boolean;
  analytics: boolean;
  advertising: boolean;
}

export interface CookieConsentRecord {
  version: string;
  timestamp: string;
  preferences: CookieConsentPreferences;
}

export const COOKIE_CONSENT_VERSION = '2026-12-30';

export const COOKIE_CONSENT_COOKIE_NAME = 'ilist_cookie_consent';
export const COOKIE_CONSENT_STORAGE_KEY = 'ilist_cookie_consent';

export const COOKIE_CONSENT_MAX_AGE_DAYS = 180;
const COOKIE_CONSENT_MAX_AGE_SECONDS = COOKIE_CONSENT_MAX_AGE_DAYS * 24 * 60 * 60;

export const DEFAULT_CONSENT_PREFERENCES: CookieConsentPreferences = {
  necessary: true,
  functional: false,
  analytics: false,
  advertising: false,
};

export const ALL_ACCEPTED_PREFERENCES: CookieConsentPreferences = {
  necessary: true,
  functional: true,
  analytics: true,
  advertising: true,
};

export const REJECTED_PREFERENCES: CookieConsentPreferences = {
  necessary: true,
  functional: false,
  analytics: false,
  advertising: false,
};

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function isValidPreferences(value: unknown): value is CookieConsentPreferences {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v.necessary === true &&
    typeof v.functional === 'boolean' &&
    typeof v.analytics === 'boolean' &&
    typeof v.advertising === 'boolean'
  );
}

function isValidRecord(value: unknown): value is CookieConsentRecord {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.version === 'string' &&
    typeof v.timestamp === 'string' &&
    isValidPreferences(v.preferences)
  );
}

function serializeRecord(record: CookieConsentRecord): string {
  return encodeURIComponent(JSON.stringify(record));
}

function deserializeRecord(raw: string): CookieConsentRecord | null {
  try {
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded);
    return isValidRecord(parsed) ? parsed : null;
  } catch {
    try {
      const parsed = JSON.parse(raw);
      return isValidRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
}

function readCookie(name: string): string | null {
  if (!isBrowser()) return null;
  try {
    const prefix = `${name}=`;
    const parts = document.cookie ? document.cookie.split(';') : [];
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return trimmed.slice(prefix.length);
      }
    }
  } catch {
    // Ignore cookie read failures (restricted browser contexts).
  }
  return null;
}

function writeCookie(name: string, value: string, maxAgeSeconds: number): void {
  if (!isBrowser()) return;
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie write failures.
  }
}

function deleteCookie(name: string): void {
  if (!isBrowser()) return;
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie delete failures.
  }
}

export function getStoredConsent(): CookieConsentRecord | null {
  if (!isBrowser()) return null;

  const cookieValue = readCookie(COOKIE_CONSENT_COOKIE_NAME);
  const cookieRecord = cookieValue ? deserializeRecord(cookieValue) : null;
  if (cookieRecord) return cookieRecord;

  try {
    const localValue = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!localValue) return null;
    const localRecord = deserializeRecord(localValue);
    if (localRecord) {
      // Restore cookie when localStorage has a valid record but cookie is missing/blocked.
      try {
        writeCookie(COOKIE_CONSENT_COOKIE_NAME, serializeRecord(localRecord), COOKIE_CONSENT_MAX_AGE_SECONDS);
      } catch {
        // Ignore cookie restore failures.
      }
      return localRecord;
    }
    return null;
  } catch {
    return null;
  }
}

export function hasValidConsent(record: CookieConsentRecord | null): record is CookieConsentRecord {
  if (!record) return false;
  if (record.version !== COOKIE_CONSENT_VERSION) return false;
  const ts = Date.parse(record.timestamp);
  if (Number.isNaN(ts)) return false;
  const ageMs = Date.now() - ts;
  if (ageMs < 0) return false;
  if (ageMs > COOKIE_CONSENT_MAX_AGE_SECONDS * 1000) return false;
  return true;
}

export function saveConsent(preferences: CookieConsentPreferences): CookieConsentRecord {
  const record: CookieConsentRecord = {
    version: COOKIE_CONSENT_VERSION,
    timestamp: new Date().toISOString(),
    preferences: {
      necessary: true,
      functional: Boolean(preferences.functional),
      analytics: Boolean(preferences.analytics),
      advertising: Boolean(preferences.advertising),
    },
  };

  if (isBrowser()) {
    const serialized = serializeRecord(record);
    writeCookie(COOKIE_CONSENT_COOKIE_NAME, serialized, COOKIE_CONSENT_MAX_AGE_SECONDS);
    try {
      window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage write failures (private mode/quota); cookie is the primary store.
    }
  }

  return record;
}

export function clearConsent(): void {
  if (!isBrowser()) return;
  deleteCookie(COOKIE_CONSENT_COOKIE_NAME);
  try {
    window.localStorage.removeItem(COOKIE_CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage write failures.
  }
}

export function getEffectivePreferences(record: CookieConsentRecord | null): CookieConsentPreferences {
  if (!hasValidConsent(record)) return DEFAULT_CONSENT_PREFERENCES;
  return record.preferences;
}

export function hasCategoryConsent(
  preferences: CookieConsentPreferences | null | undefined,
  category: CookieCategory,
): boolean {
  if (category === 'necessary') return true;
  if (!preferences) return false;
  return preferences[category] === true;
}
