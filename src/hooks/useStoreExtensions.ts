import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_CMS_SETTINGS,
  DEFAULT_JOURNAL_ARTICLES,
  DEFAULT_PREORDER_DROPS,
  type JournalArticle,
  type PreOrderDrop,
  type ProductMediaEntry,
  type ProductQuestion,
  type ReviewMetaMap,
  type StoreCmsSettings,
} from '../utils/features';

interface PublicExtensionsState {
  cms: StoreCmsSettings;
  productMedia: Record<string, ProductMediaEntry>;
  questions: ProductQuestion[];
  articles: JournalArticle[];
  reviewMeta: ReviewMetaMap;
  drops: PreOrderDrop[];
  loaded: boolean;
}

const INITIAL_STATE: PublicExtensionsState = {
  cms: DEFAULT_CMS_SETTINGS,
  productMedia: {},
  questions: [],
  articles: DEFAULT_JOURNAL_ARTICLES,
  reviewMeta: { helpfulByReview: {}, repliesByReview: {} },
  drops: DEFAULT_PREORDER_DROPS,
  loaded: false,
};

const STORE_ARTICLES_EVENT = 'soi:articles-updated';
const STORE_ARTICLES_PING_KEY = 'soi_store_articles_ping';

export function emitStoreArticlesUpdated(articles?: JournalArticle[]): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<JournalArticle[] | undefined>(STORE_ARTICLES_EVENT, { detail: articles }),
  );
  try {
    window.localStorage.setItem(STORE_ARTICLES_PING_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

export function useStoreExtensions() {
  const [state, setState] = useState<PublicExtensionsState>(INITIAL_STATE);

  const refresh = useCallback(async () => {
    try {
      const resp = await fetch('/api/features/state', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = (await resp.json()) as Partial<PublicExtensionsState>;
      setState({
        cms: data.cms ? { ...DEFAULT_CMS_SETTINGS, ...data.cms } : DEFAULT_CMS_SETTINGS,
        productMedia: data.productMedia || {},
        questions: Array.isArray(data.questions) ? data.questions : [],
        articles: Array.isArray(data.articles) && data.articles.length > 0 ? data.articles : DEFAULT_JOURNAL_ARTICLES,
        reviewMeta: data.reviewMeta || { helpfulByReview: {}, repliesByReview: {} },
        drops: Array.isArray(data.drops) ? data.drops : DEFAULT_PREORDER_DROPS,
        loaded: true,
      });
    } catch {
      setState((prev) => ({ ...prev, loaded: true }));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onArticlesUpdated = (event: Event) => {
      const custom = event as CustomEvent<JournalArticle[] | undefined>;
      if (Array.isArray(custom.detail)) {
        setState((prev) => ({
          ...prev,
          articles: custom.detail && custom.detail.length > 0 ? custom.detail : DEFAULT_JOURNAL_ARTICLES,
        }));
      } else {
        void refresh();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORE_ARTICLES_PING_KEY) {
        void refresh();
      }
    };
    window.addEventListener(STORE_ARTICLES_EVENT, onArticlesUpdated);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STORE_ARTICLES_EVENT, onArticlesUpdated);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  return { ...state, refresh };
}
