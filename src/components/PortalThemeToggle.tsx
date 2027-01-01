import { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { isOpsPortalPath, isStorefrontDarkPath } from '../utils/routing';

export const STOREFRONT_DARK_STORAGE_KEY = 'soi_storefront_dark_mode';
export const PORTAL_THEME_STORAGE_KEY = 'soi_portal_dark_mode';
export const LEGACY_PORTAL_THEME_STORAGE_KEY = 'soi_portal_theme_v1';

export const STOREFRONT_THEME_EVENT = 'soi:storefront-theme-change';
export const PORTAL_THEME_EVENT = 'soi:portal-theme-change';

export function readStoredStorefrontDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STOREFRONT_DARK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function readStoredPortalTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(PORTAL_THEME_STORAGE_KEY);
    if (raw === 'true') return 'dark';
    if (raw === 'false') return 'light';
    return window.localStorage.getItem(LEGACY_PORTAL_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyScopedThemeToDocument(pathname?: string): void {
  if (typeof document === 'undefined') return;
  const targetPath =
    typeof pathname === 'string'
      ? pathname
      : typeof window !== 'undefined'
        ? window.location.pathname
        : '/';

  const scopedOps = isOpsPortalPath(targetPath);
  const scopedStorefront = !scopedOps && isStorefrontDarkPath(targetPath);
  const enablePortalDark = scopedOps && readStoredPortalTheme() === 'dark';
  const enableStorefrontDark = scopedStorefront && readStoredStorefrontDark();
  const anyDark = enablePortalDark || enableStorefrontDark;

  const root = document.documentElement;
  const body = document.body;

  const didChange =
    root.classList.contains('portal-dark') !== enablePortalDark ||
    root.classList.contains('storefront-dark') !== enableStorefrontDark ||
    root.classList.contains('dark') !== anyDark;

  if (didChange) {
    root.classList.add('soi-theme-switching');
  }

  root.classList.remove('store-dark');
  body?.classList.remove('store-dark');

  root.classList.toggle('portal-dark', enablePortalDark);
  body?.classList.toggle('portal-dark', enablePortalDark);

  root.classList.toggle('storefront-dark', enableStorefrontDark);
  body?.classList.toggle('storefront-dark', enableStorefrontDark);

  root.classList.toggle('dark', anyDark);
  body?.classList.toggle('dark', anyDark);

  if (didChange) {
    void root.offsetHeight;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        root.classList.remove('soi-theme-switching');
      });
    } else {
      root.classList.remove('soi-theme-switching');
    }
  }
}

export function applyPortalThemeToDocument(_theme?: 'light' | 'dark', isOpsPortal?: boolean): void {
  if (typeof isOpsPortal === 'boolean') {
    applyScopedThemeToDocument(isOpsPortal ? '/admin' : '/');
    return;
  }
  applyScopedThemeToDocument();
}

export function useStorefrontTheme(): {
  isDark: boolean;
  setDark: (next: boolean) => void;
  toggleTheme: () => void;
} {
  const [isDark, setIsDark] = useState<boolean>(() => readStoredStorefrontDark());

  useEffect(() => {
    applyScopedThemeToDocument();
    const onThemeEvent = (ev: Event) => {
      const next = (ev as CustomEvent<boolean>).detail;
      if (typeof next === 'boolean') {
        setIsDark(next);
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STOREFRONT_DARK_STORAGE_KEY) {
        setIsDark(ev.newValue === 'true');
      }
    };
    window.addEventListener(STOREFRONT_THEME_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STOREFRONT_THEME_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, [isDark]);

  const setDark = useCallback((next: boolean) => {
    setIsDark(next);
    try {
      window.localStorage.setItem(STOREFRONT_DARK_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // Ignore storage quota errors
    }
    applyScopedThemeToDocument();
    window.dispatchEvent(new CustomEvent(STOREFRONT_THEME_EVENT, { detail: next }));
  }, []);

  const toggleTheme = useCallback(() => {
    setDark(!readStoredStorefrontDark());
  }, [setDark]);

  return { isDark, setDark, toggleTheme };
}

export function usePortalTheme(): {
  theme: 'light' | 'dark';
  isDark: boolean;
  toggleTheme: () => void;
} {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => readStoredPortalTheme());

  useEffect(() => {
    applyScopedThemeToDocument();
    const onThemeEvent = (ev: Event) => {
      const next = (ev as CustomEvent<'light' | 'dark'>).detail;
      if (next === 'light' || next === 'dark') {
        setTheme(next);
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === PORTAL_THEME_STORAGE_KEY) {
        setTheme(ev.newValue === 'true' ? 'dark' : 'light');
      } else if (ev.key === LEGACY_PORTAL_THEME_STORAGE_KEY) {
        setTheme(readStoredPortalTheme());
      }
    };
    window.addEventListener(PORTAL_THEME_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PORTAL_THEME_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, [theme]);

  const toggleTheme = () => {
    const next: 'light' | 'dark' = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      window.localStorage.setItem(PORTAL_THEME_STORAGE_KEY, next === 'dark' ? 'true' : 'false');
      window.localStorage.setItem(LEGACY_PORTAL_THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
    applyScopedThemeToDocument();
    window.dispatchEvent(new CustomEvent(PORTAL_THEME_EVENT, { detail: next }));
  };

  return { theme, isDark: theme === 'dark', toggleTheme };
}

interface PortalThemeToggleProps {
  compact?: boolean;
  tone?: 'light' | 'dark-surface';
}

export function PortalThemeToggle({ compact = false, tone = 'light' }: PortalThemeToggleProps) {
  const { tr } = useI18n();
  const { isDark, toggleTheme } = usePortalTheme();

  const label = isDark
    ? tr('Chuyển giao diện sáng', 'Switch to Light Mode')
    : tr('Chuyển giao diện tối', 'Switch to Dark Mode');

  const cls =
    tone === 'dark-surface'
      ? 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20'
      : 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      aria-pressed={isDark}
      className={compact ? `${cls} w-9 px-0` : cls}
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      )}
      {!compact && (
        <span className="hidden sm:inline whitespace-nowrap">
          {isDark ? tr('Sáng', 'Light') : tr('Tối', 'Dark')}
        </span>
      )}
    </button>
  );
}

interface StorefrontThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function StorefrontThemeToggle({
  compact = true,
  className = '',
}: StorefrontThemeToggleProps) {
  const { tr } = useI18n();
  const { isDark, toggleTheme } = useStorefrontTheme();

  const label = isDark
    ? tr('Chế độ sáng', 'Light mode')
    : tr('Chế độ tối', 'Dark mode');

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      aria-pressed={isDark}
      data-testid="storefront-theme-toggle"
      className={`${className ? `${className} ` : 'inline-flex '}h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-black/15 bg-white text-xs font-medium text-[#141414] transition-colors duration-150 hover:border-black/35 hover:bg-black/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#141414] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#52525B] dark:hover:bg-[#27272A] ${
        compact ? 'w-9 px-0' : 'px-2.5'
      }`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      )}
      {!compact && (
        <span className="whitespace-nowrap">
          {isDark ? tr('Sáng', 'Light') : tr('Tối', 'Dark')}
        </span>
      )}
    </button>
  );
}
