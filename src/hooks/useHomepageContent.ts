import { useCallback, useEffect, useState } from 'react';
import {
  cloneHomepageContent,
  DEFAULT_HOMEPAGE_CONTENT,
  HOMEPAGE_CONTENT_EVENT,
  sanitizeHomepageContent,
  type HomepageContentConfig,
} from '../utils/homepageContent';

const HOMEPAGE_SYNC_PING_KEY = 'soi_homepage_content_ping';

export function emitHomepageContentUpdated(next: HomepageContentConfig): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<HomepageContentConfig>(HOMEPAGE_CONTENT_EVENT, { detail: next }));
  try {
    window.localStorage.setItem(HOMEPAGE_SYNC_PING_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

export function useHomepageContent() {
  const [content, setContent] = useState<HomepageContentConfig>(() =>
    cloneHomepageContent(DEFAULT_HOMEPAGE_CONTENT),
  );
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const resp = await fetch('/api/homepage-content', {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!resp.ok) {
        setLoaded(true);
        return;
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        content?: HomepageContentConfig;
      };
      if (data?.ok && data.content) {
        setContent(sanitizeHomepageContent(data.content));
      }
    } catch {
      // Keep default homepage content so storefront never flashes blank
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<HomepageContentConfig>;
      if (custom.detail) {
        setContent(sanitizeHomepageContent(custom.detail));
      } else {
        void refresh();
      }
    };
    const storageHandler = (event: StorageEvent) => {
      if (event.key === HOMEPAGE_SYNC_PING_KEY) {
        void refresh();
      }
    };
    window.addEventListener(HOMEPAGE_CONTENT_EVENT, handler);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener(HOMEPAGE_CONTENT_EVENT, handler);
      window.removeEventListener('storage', storageHandler);
    };
  }, [refresh]);

  return { content, loaded, refresh };
}
