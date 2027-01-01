'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ALL_ACCEPTED_PREFERENCES,
  COOKIE_CONSENT_VERSION,
  CookieConsentPreferences,
  CookieConsentRecord,
  DEFAULT_CONSENT_PREFERENCES,
  REJECTED_PREFERENCES,
  clearConsent,
  getEffectivePreferences,
  getStoredConsent,
  hasCategoryConsent,
  hasValidConsent,
  saveConsent,
} from '@/lib/cookie-consent';
import CookieConsentBanner from './CookieConsentBanner';
import CookiePreferencesModal from './CookiePreferencesModal';

type ConsentStatus = 'loading' | 'decided' | 'pending';

interface CookieConsentContextValue {
  status: ConsentStatus;
  preferences: CookieConsentPreferences;
  record: CookieConsentRecord | null;
  isBannerVisible: boolean;
  isPreferencesOpen: boolean;
  acceptAll: () => void;
  rejectNonEssential: () => void;
  savePreferences: (preferences: CookieConsentPreferences) => void;
  openPreferences: () => void;
  closePreferences: () => void;
  reopenBanner: () => void;
  hasConsent: (category: 'necessary' | 'functional' | 'analytics' | 'advertising') => boolean;
  version: string;
}

const CookieConsentContext = createContext<CookieConsentContextValue | undefined>(undefined);

export function useCookieConsent(): CookieConsentContextValue {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    throw new Error('useCookieConsent must be used within CookieConsentProvider');
  }
  return ctx;
}

export function useCookieConsentOptional(): CookieConsentContextValue | undefined {
  return useContext(CookieConsentContext);
}

interface CookieConsentProviderProps {
  children: React.ReactNode;
  /** When true, the banner/modal UI is not rendered (state still available). */
  disabled?: boolean;
}

export default function CookieConsentProvider({ children, disabled = false }: CookieConsentProviderProps) {
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<ConsentStatus>('loading');
  const [record, setRecord] = useState<CookieConsentRecord | null>(null);
  const [preferences, setPreferences] = useState<CookieConsentPreferences>(DEFAULT_CONSENT_PREFERENCES);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);
  const [bannerDismissedForSession, setBannerDismissedForSession] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const stored = getStoredConsent();
      if (hasValidConsent(stored)) {
        setRecord(stored);
        setPreferences(stored.preferences);
        setStatus('decided');
        return;
      }
      // Clear invalid/expired/version-mismatched consent so we don't keep stale state.
      if (stored) {
        clearConsent();
      }
    } catch {
      // If browser storage is unavailable/restricted, fail open to the consent prompt.
    }
    setRecord(null);
    setPreferences(DEFAULT_CONSENT_PREFERENCES);
    setStatus('pending');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => setIsPreferencesOpen(true);
    window.addEventListener('ilist:open-cookie-preferences', handler);
    return () => window.removeEventListener('ilist:open-cookie-preferences', handler);
  }, []);

  const applyAndPersist = useCallback((next: CookieConsentPreferences) => {
    const saved = saveConsent(next);
    setRecord(saved);
    setPreferences(saved.preferences);
    setStatus('decided');
    setBannerDismissedForSession(false);
    setIsPreferencesOpen(false);
  }, []);

  const acceptAll = useCallback(() => {
    applyAndPersist(ALL_ACCEPTED_PREFERENCES);
  }, [applyAndPersist]);

  const rejectNonEssential = useCallback(() => {
    applyAndPersist(REJECTED_PREFERENCES);
  }, [applyAndPersist]);

  const savePreferences = useCallback((next: CookieConsentPreferences) => {
    applyAndPersist(next);
  }, [applyAndPersist]);

  const openPreferences = useCallback(() => {
    setIsPreferencesOpen(true);
  }, []);

  const closePreferences = useCallback(() => {
    setIsPreferencesOpen(false);
  }, []);

  const reopenBanner = useCallback(() => {
    setBannerDismissedForSession(false);
    setStatus((prev) => (prev === 'decided' ? prev : 'pending'));
    setIsPreferencesOpen(true);
  }, []);

  const hasConsent = useCallback((category: 'necessary' | 'functional' | 'analytics' | 'advertising') => {
    return hasCategoryConsent(preferences, category);
  }, [preferences]);

  const isBannerVisible = mounted && !disabled && status === 'pending' && !isPreferencesOpen && !bannerDismissedForSession;

  const value = useMemo<CookieConsentContextValue>(() => ({
    status,
    preferences,
    record,
    isBannerVisible,
    isPreferencesOpen,
    acceptAll,
    rejectNonEssential,
    savePreferences,
    openPreferences,
    closePreferences,
    reopenBanner,
    hasConsent,
    version: COOKIE_CONSENT_VERSION,
  }), [
    status,
    preferences,
    record,
    isBannerVisible,
    isPreferencesOpen,
    acceptAll,
    rejectNonEssential,
    savePreferences,
    openPreferences,
    closePreferences,
    reopenBanner,
    hasConsent,
  ]);

  return (
    <CookieConsentContext.Provider value={value}>
      {children}
      {mounted && !disabled && (
        <>
          <CookieConsentBanner
            visible={isBannerVisible}
            onAcceptAll={acceptAll}
            onRejectNonEssential={rejectNonEssential}
            onOpenSettings={openPreferences}
          />
          <CookiePreferencesModal
            open={isPreferencesOpen}
            preferences={preferences}
            status={status}
            onClose={closePreferences}
            onAcceptAll={acceptAll}
            onRejectNonEssential={rejectNonEssential}
            onSave={savePreferences}
          />
        </>
      )}
    </CookieConsentContext.Provider>
  );
}

export function ConsentGate({
  category,
  children,
  fallback = null,
}: {
  category: 'functional' | 'analytics' | 'advertising';
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { hasConsent, status } = useCookieConsent();
  if (status === 'loading') return <>{fallback}</>;
  return hasConsent(category) ? <>{children}</> : <>{fallback}</>;
}
