import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  translate,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../i18n/translations';
import {
  detectInitialLanguage,
  LANGUAGE_STORAGE_KEY,
  persistLanguage,
} from '../utils/localeDetection';

export interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  tr: (vi: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const LEGACY_LANG_KEY = 'soi_studio_lang_v1';

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(() => detectInitialLanguage());

  useEffect(() => {
    try {
      if (typeof document !== 'undefined') {
        document.documentElement.lang = language;
      }
    } catch {
      // Ignore DOM restriction errors
    }
  }, [language]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_STORAGE_KEY) return;
      if (event.newValue === 'vi' || event.newValue === 'en') {
        setLanguageState(event.newValue);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }
    return undefined;
  }, []);

  const setLanguage = useCallback((next: AppLanguage) => {
    setLanguageState(next);
    persistLanguage(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LEGACY_LANG_KEY, next);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'vi' ? 'en' : 'vi');
  }, [language, setLanguage]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(language, key, params),
    [language],
  );

  const tr = useCallback(
    (vi: string, en: string) => (language === 'vi' ? vi : en),
    [language],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      t,
      tr,
    }),
    [language, setLanguage, toggleLanguage, t, tr],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'vi',
      setLanguage: () => {},
      toggleLanguage: () => {},
      t: (key, params) => translate('vi', key, params),
      tr: (vi) => vi,
    };
  }
  return ctx;
}
