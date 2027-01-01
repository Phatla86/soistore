import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useI18n } from './LanguageContext';

export const DEMO_MODE_STORAGE_KEY = 'soi_store_demo_mode_v1';
export const DEMO_TOAST_EVENT = 'soi:demo-simulated';

export interface DemoContextValue {
  isDemoMode: boolean;
  bannerDismissed: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  dismissBanner: () => void;
  showBanner: () => void;
  demoToastMessage: string | null;
  notifyDemoSimulated: (customDetail?: string) => void;
  clearDemoToast: () => void;
}

const DemoContext = createContext<DemoContextValue>({
  isDemoMode: false,
  bannerDismissed: false,
  enterDemoMode: () => {},
  exitDemoMode: () => {},
  dismissBanner: () => {},
  showBanner: () => {},
  demoToastMessage: null,
  notifyDemoSimulated: () => {},
  clearDemoToast: () => {},
});

function readInitialDemoFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('demo');
    if (param === '1' || param === 'true') {
      window.sessionStorage.setItem(DEMO_MODE_STORAGE_KEY, '1');
      return true;
    }
    if (param === '0' || param === 'false') {
      window.sessionStorage.removeItem(DEMO_MODE_STORAGE_KEY);
      return false;
    }
    return window.sessionStorage.getItem(DEMO_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const SAFE_READ_API_PREFIXES = [
  '/api/orders/track',
  '/api/orders/guest-lookup',
  '/api/shipping/quote',
  '/api/homepage-content',
  '/api/features/pre-orders/lookup',
  '/api/return-requests/lookup',
];

function isMutatingApiCall(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = (
    init?.method ||
    (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
  ).toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.pathname + input.search
        : typeof Request !== 'undefined' && input instanceof Request
          ? input.url
          : '';
  let pathname = rawUrl;
  try {
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      pathname = new URL(rawUrl).pathname;
    } else {
      pathname = rawUrl.split('?')[0];
    }
  } catch {
    pathname = rawUrl.split('?')[0];
  }
  if (!pathname.startsWith('/api/')) return false;
  if (SAFE_READ_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return false;
  }
  return true;
}

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const { language } = useI18n();
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => readInitialDemoFlag());
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [demoToastMessage, setDemoToastMessage] = useState<string | null>(null);

  const notifyDemoSimulated = useCallback(
    (customDetail?: string) => {
      const base =
        language === 'en'
          ? 'Demo Mode: changes are simulated locally'
          : 'Chế độ Demo: mọi thao tác được mô phỏng cục bộ';
      setDemoToastMessage(customDetail ? `${base} — ${customDetail}` : base);
    },
    [language],
  );

  const clearDemoToast = useCallback(() => {
    setDemoToastMessage(null);
  }, []);

  useEffect(() => {
    if (!demoToastMessage) return;
    const timer = window.setTimeout(() => setDemoToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [demoToastMessage]);

  useEffect(() => {
    if (!isDemoMode || typeof window === 'undefined') return;
    const originalFetch = window.fetch.bind(window);
    const onDemoEvent = () => notifyDemoSimulated();
    window.addEventListener(DEMO_TOAST_EVENT, onDemoEvent);

    const interceptedFetch: typeof window.fetch = async (input, init) => {
      if (isMutatingApiCall(input, init)) {
        window.dispatchEvent(new CustomEvent(DEMO_TOAST_EVENT));
        return new Response(
          JSON.stringify({
            ok: true,
            success: true,
            demoSimulated: true,
            data: null,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      return originalFetch(input, init);
    };

    window.fetch = interceptedFetch;
    return () => {
      window.fetch = originalFetch;
      window.removeEventListener(DEMO_TOAST_EVENT, onDemoEvent);
    };
  }, [isDemoMode, notifyDemoSimulated]);

  const enterDemoMode = useCallback(() => {
    setIsDemoMode(true);
    setBannerDismissed(false);
    try {
      window.sessionStorage.setItem(DEMO_MODE_STORAGE_KEY, '1');
      const url = new URL(window.location.href);
      url.searchParams.set('demo', '1');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore storage or history errors
    }
    notifyDemoSimulated();
  }, [notifyDemoSimulated]);

  const exitDemoMode = useCallback(() => {
    setIsDemoMode(false);
    setBannerDismissed(false);
    try {
      window.sessionStorage.removeItem(DEMO_MODE_STORAGE_KEY);
      const url = new URL(window.location.href);
      url.searchParams.delete('demo');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore storage or history errors
    }
  }, []);

  const dismissBanner = useCallback(() => setBannerDismissed(true), []);
  const showBanner = useCallback(() => setBannerDismissed(false), []);

  const value = useMemo<DemoContextValue>(
    () => ({
      isDemoMode,
      bannerDismissed,
      enterDemoMode,
      exitDemoMode,
      dismissBanner,
      showBanner,
      demoToastMessage,
      notifyDemoSimulated,
      clearDemoToast,
    }),
    [
      isDemoMode,
      bannerDismissed,
      enterDemoMode,
      exitDemoMode,
      dismissBanner,
      showBanner,
      demoToastMessage,
      notifyDemoSimulated,
      clearDemoToast,
    ],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemoMode(): DemoContextValue {
  return useContext(DemoContext);
}
