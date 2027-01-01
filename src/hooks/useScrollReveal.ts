import { useCallback, useEffect, useState } from 'react';

export interface ScrollRevealOptions {
  threshold?: number;
  rootMargin?: string;
  triggerOnce?: boolean;
  fallbackMs?: number;
}

const DEFAULT_THRESHOLD = 0.01;
const DEFAULT_ROOT_MARGIN = '0px 0px -20px 0px';
const DEFAULT_FALLBACK_MS = 600;
const REVEAL_SELECTOR = '.soi-reveal';

function isInViewportOrAboveFold(el: HTMLElement): boolean {
  if (typeof window === 'undefined') return true;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  return rect.top <= window.innerHeight + 40;
}

function forceRevealElement(el: HTMLElement): void {
  el.setAttribute('data-visible', 'true');
  el.setAttribute('data-soi-revealed', 'true');
  el.style.opacity = '1';
  el.style.transform = 'none';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Global scroll-reveal synchronizer combining:
 * - IntersectionObserver (threshold: 0.01, rootMargin: "0px 0px -20px 0px")
 * - MutationObserver for dynamically mounted Firestore sections/cards, theme & language shifts
 * - Route & scroll listeners with a mandatory 600ms fail-safe forcing in-viewport/above-fold elements visible
 */
export function useGlobalScrollRevealSync(syncKey: string): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const observed = new WeakSet<HTMLElement>();
    let failSafeTimer: number | null = null;
    let disposed = false;

    const revealIfReady = (el: HTMLElement, observer: IntersectionObserver | null) => {
      if (disposed || !el.isConnected) return;
      if (prefersReducedMotion() || isInViewportOrAboveFold(el)) {
        forceRevealElement(el);
        observer?.unobserve(el);
      }
    };

    const observer =
      typeof IntersectionObserver !== 'undefined' && !prefersReducedMotion()
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const target = entry.target;
                if (!(target instanceof HTMLElement)) continue;
                if (
                  entry.isIntersecting ||
                  entry.intersectionRatio >= DEFAULT_THRESHOLD ||
                  entry.boundingClientRect.top <= window.innerHeight + 20
                ) {
                  forceRevealElement(target);
                  observer?.unobserve(target);
                }
              }
            },
            { threshold: DEFAULT_THRESHOLD, rootMargin: DEFAULT_ROOT_MARGIN },
          )
        : null;

    const scanAll = () => {
      if (disposed) return;
      const nodes = document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR);
      nodes.forEach((node) => {
        if (prefersReducedMotion() || isInViewportOrAboveFold(node)) {
          forceRevealElement(node);
          observer?.unobserve(node);
          return;
        }
        if (observer && !observed.has(node)) {
          observed.add(node);
          observer.observe(node);
        }
      });
    };

    const scheduleFailSafe = () => {
      if (failSafeTimer !== null) return;
      failSafeTimer = window.setTimeout(() => {
        failSafeTimer = null;
        if (disposed) return;
        const nodes = document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR);
        nodes.forEach((node) => {
          revealIfReady(node, observer);
        });
      }, DEFAULT_FALLBACK_MS);
    };

    scanAll();
    scheduleFailSafe();

    const domObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            scanAll();
            scheduleFailSafe();
          })
        : null;

    domObserver?.observe(document.body, {
      childList: true,
      subtree: true,
    });

    const rootAttrObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            scanAll();
            scheduleFailSafe();
          })
        : null;

    rootAttrObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-genz-theme', 'lang'],
    });

    let scrollTimer: number | null = null;
    const onScroll = () => {
      scanAll();
      if (scrollTimer !== null) {
        window.clearTimeout(scrollTimer);
      }
      scrollTimer = window.setTimeout(() => {
        scrollTimer = null;
        if (disposed) return;
        const nodes = document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR);
        nodes.forEach((node) => {
          revealIfReady(node, observer);
        });
      }, DEFAULT_FALLBACK_MS);
    };

    const onRouteChange = () => {
      scanAll();
      scheduleFailSafe();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);

    return () => {
      disposed = true;
      observer?.disconnect();
      domObserver?.disconnect();
      rootAttrObserver?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
      if (scrollTimer !== null) {
        window.clearTimeout(scrollTimer);
      }
      if (failSafeTimer !== null) {
        window.clearTimeout(failSafeTimer);
      }
    };
  }, [syncKey]);
}

export function useScrollReveal<T extends HTMLElement = HTMLDivElement>(
  options: ScrollRevealOptions = {},
) {
  const {
    threshold = DEFAULT_THRESHOLD,
    rootMargin = DEFAULT_ROOT_MARGIN,
    triggerOnce = true,
    fallbackMs = DEFAULT_FALLBACK_MS,
  } = options;
  const [element, setElement] = useState<T | null>(null);
  const [visible, setVisible] = useState(false);

  const ref = useCallback((node: T | null) => {
    setElement((prev) => (prev === node ? prev : node));
  }, []);

  useEffect(() => {
    if (!element) return;

    const markVisible = () => {
      forceRevealElement(element);
      setVisible(true);
    };

    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined' ||
      prefersReducedMotion() ||
      isInViewportOrAboveFold(element)
    ) {
      markVisible();
      return;
    }

    let settled = false;
    const reveal = () => {
      if (settled) return;
      settled = true;
      markVisible();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.intersectionRatio >= threshold ||
            entry.boundingClientRect.top <= window.innerHeight + 20
          ) {
            reveal();
            if (triggerOnce) {
              observer.disconnect();
            }
            break;
          }
        }
      },
      { threshold, rootMargin },
    );

    observer.observe(element);

    let scrollFallbackTimer: number | null = null;
    const onScrollCheck = () => {
      if (isInViewportOrAboveFold(element)) {
        reveal();
        if (triggerOnce) observer.disconnect();
        return;
      }
      if (scrollFallbackTimer !== null) {
        window.clearTimeout(scrollFallbackTimer);
      }
      scrollFallbackTimer = window.setTimeout(() => {
        scrollFallbackTimer = null;
        if (isInViewportOrAboveFold(element)) {
          reveal();
          if (triggerOnce) observer.disconnect();
        }
      }, fallbackMs);
    };

    const fallbackTimer = window.setTimeout(() => {
      if (isInViewportOrAboveFold(element)) {
        reveal();
        if (triggerOnce) observer.disconnect();
      }
    }, fallbackMs);

    window.addEventListener('scroll', onScrollCheck, { passive: true });
    window.addEventListener('resize', onScrollCheck, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollCheck);
      window.removeEventListener('resize', onScrollCheck);
      window.clearTimeout(fallbackTimer);
      if (scrollFallbackTimer !== null) {
        window.clearTimeout(scrollFallbackTimer);
      }
    };
  }, [element, threshold, rootMargin, triggerOnce, fallbackMs]);

  return { ref, visible };
}

