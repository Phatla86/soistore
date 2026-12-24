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

export function useStoreExtensions() {
  const [state, setState] = useState<PublicExtensionsState>(INITIAL_STATE);

  const refresh = useCallback(async () => {
    try {
      const resp = await fetch('/api/features/state');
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

  return { ...state, refresh };
}
