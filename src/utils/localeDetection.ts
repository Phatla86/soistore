export type AppLanguage = 'vi' | 'en';

export const LANGUAGE_STORAGE_KEY = 'soi_store_lang';

const VIETNAM_TIMEZONES: ReadonlySet<string> = new Set([
  'Asia/Ho_Chi_Minh',
  'Asia/Saigon',
]);

export interface LocaleDetectionEnv {
  search?: string;
  getStorage?: (key: string) => string | null;
  setStorage?: (key: string, value: string) => void;
  getTimeZone?: () => string | undefined;
  getBrowserLanguages?: () => readonly string[];
}

export function isAppLanguage(value: string | null | undefined): value is AppLanguage {
  return value === 'vi' || value === 'en';
}

export function normalizeLanguageParam(value: string | null | undefined): AppLanguage | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase();
  if (cleaned === 'vi' || cleaned.startsWith('vi-') || cleaned.startsWith('vi_')) return 'vi';
  if (cleaned === 'en' || cleaned.startsWith('en-') || cleaned.startsWith('en_')) return 'en';
  return null;
}

export function persistLanguage(language: AppLanguage, setStorage?: (key: string, value: string) => void): void {
  try {
    if (setStorage) {
      setStorage(LANGUAGE_STORAGE_KEY, language);
      return;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function readStoredLanguage(getStorage?: (key: string) => string | null): AppLanguage | null {
  try {
    const raw = getStorage
      ? getStorage(LANGUAGE_STORAGE_KEY)
      : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
        : null;
    return isAppLanguage(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function detectInitialLanguage(env?: LocaleDetectionEnv): AppLanguage {
  // 1. URL query override (?lang=en or ?lang=vi)
  try {
    const search =
      env?.search !== undefined
        ? env.search
        : typeof window !== 'undefined' && window.location
          ? window.location.search
          : '';
    if (search) {
      const params = new URLSearchParams(search);
      const fromQuery = normalizeLanguageParam(params.get('lang'));
      if (fromQuery) {
        persistLanguage(fromQuery, env?.setStorage);
        return fromQuery;
      }
    }
  } catch {
    // Ignore URLSearchParams or location access errors
  }

  // 2. Saved user preference
  const stored = readStoredLanguage(env?.getStorage);
  if (stored) {
    return stored;
  }

  // 3a. Vietnam timezone detection
  try {
    const timeZone = env?.getTimeZone
      ? env.getTimeZone()
      : typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : undefined;
    if (timeZone && VIETNAM_TIMEZONES.has(timeZone)) {
      return 'vi';
    }
  } catch {
    // Ignore Intl errors
  }

  // 3b. Browser language detection
  try {
    const languages = env?.getBrowserLanguages
      ? env.getBrowserLanguages()
      : typeof navigator !== 'undefined'
        ? navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : navigator.language
            ? [navigator.language]
            : []
        : [];
    const primary = languages[0];
    if (typeof primary === 'string' && primary.trim().toLowerCase().startsWith('vi')) {
      return 'vi';
    }
  } catch {
    // Ignore navigator access errors
  }

  // 4. International visitors outside Vietnam default to English
  return 'en';
}
