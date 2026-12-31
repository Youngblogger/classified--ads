'use client';

import { Cookie } from 'lucide-react';
import { useCookieConsentOptional } from './CookieConsentProvider';

interface CookieSettingsButtonProps {
  className?: string;
}

export default function CookieSettingsButton({ className }: CookieSettingsButtonProps) {
  const consent = useCookieConsentOptional();

  const handleClick = () => {
    if (consent) {
      consent.openPreferences();
      return;
    }
    // Fallback: dispatch an event in case the button is rendered outside provider.
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ilist:open-cookie-preferences'));
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={
        className ||
        'inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors text-xs sm:text-sm'
      }
      aria-label="Open cookie settings"
    >
      <Cookie className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Cookie Settings</span>
    </button>
  );
}
