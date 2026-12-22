'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { defaultLocale, intlLocaleByCode, messagesByLocale, resolveLocale, rtlLocales, type Locale } from './index';
import {
  detectBrowserLocales,
  detectDeviceLocale,
  readCountryHint,
  resolveInitialLocale
} from './detectLocale';
import { isMobileDevice } from '../lib/mobile/deviceConfig';
import {
  LOCALE_STORAGE_KEY,
  persistLocaleCookie,
  pinMobileLocale,
  readLocaleManualFlag,
  readPinnedMobileLocale,
  setLocaleManualFlag
} from '../lib/i18n/mobileLocalePreference';
import type { Messages } from './locales/en';

const STORAGE_KEY = LOCALE_STORAGE_KEY;

function readInitialLocale(): Locale {
  if (typeof window === 'undefined') {
    return defaultLocale;
  }

  const countryHint = readCountryHint();
  const browserLanguages = detectBrowserLocales();
  const manual = readLocaleManualFlag();

  if (isMobileDevice()) {
    const pinned = readPinnedMobileLocale();
    if (pinned && manual) {
      return pinned;
    }

    return resolveInitialLocale({
      stored: window.localStorage.getItem(STORAGE_KEY),
      countryHint,
      browserLanguages,
      manual: false
    });
  }

  const stored = window.localStorage.getItem(STORAGE_KEY);

  return resolveInitialLocale({
    stored,
    countryHint,
    browserLanguages,
    manual
  });
}

type LocaleContextValue = {
  locale: Locale;
  intlLocale: string;
  messages: Messages;
  setLocale: (locale: Locale, options?: { manual?: boolean }) => void;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function applyDocumentLocale(locale: Locale) {
  document.documentElement.lang = locale;
  document.documentElement.dir = rtlLocales.includes(locale) ? 'rtl' : 'ltr';
}

export function LocaleProvider({
  children,
  initialLocale
}: {
  children: ReactNode;
  /** SSR seed so marketing pages (FAQ) match cookie/server locale on first paint. */
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale ?? defaultLocale);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const cookieLocale = document.cookie.match(/(?:^|; )sanova\.locale=([^;]*)/)?.[1];
    const decodedCookie = cookieLocale ? decodeURIComponent(cookieLocale) : null;
    if (decodedCookie && !window.localStorage.getItem(STORAGE_KEY)) {
      window.localStorage.setItem(STORAGE_KEY, resolveLocale(decodedCookie));
    }

    const resolved = readInitialLocale();
    setLocaleState(resolved);
    if (isMobileDevice() || !window.localStorage.getItem(STORAGE_KEY)) {
      window.localStorage.setItem(STORAGE_KEY, resolved);
    }
    // Align cookie with client preference so SSR marketing pages (FAQ) match the header.
    persistLocaleCookie(resolved);
    applyDocumentLocale(resolved);
    setHydrated(true);
  }, []);

  const setLocale = useCallback((nextLocale: Locale, options?: { manual?: boolean }) => {
    const manual = options?.manual ?? false;
    setLocaleState(nextLocale);
    if (manual) {
      setLocaleManualFlag(true);
    }
    if (isMobileDevice()) {
      pinMobileLocale(nextLocale);
    } else {
      window.localStorage.setItem(STORAGE_KEY, nextLocale);
      persistLocaleCookie(nextLocale);
    }
    applyDocumentLocale(nextLocale);

    void fetch('/api/user/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredLocale: nextLocale })
    }).catch(() => undefined);
  }, []);

  const value = useMemo(
    () => ({
      locale,
      intlLocale: intlLocaleByCode[locale],
      messages: messagesByLocale[locale],
      setLocale
    }),
    [locale, setLocale]
  );

  if (!hydrated) {
    return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
  }

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within LocaleProvider');
  }

  return context;
}

export function useTranslation() {
  const { messages } = useLocale();
  return messages;
}
