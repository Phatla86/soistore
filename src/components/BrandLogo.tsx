import { useEffect, useState } from 'react';
import {
  applyThemeFavicon,
  ensureThemeFaviconObserver,
  getBrandAssets,
  getGenZThemeById,
  type GenZThemeId,
} from '../utils/genzThemes';

interface BrandLogoProps {
  brandName?: string;
  themeId?: GenZThemeId;
  /** Force white rounded container when placed on a dark surface (e.g., dark footer/header) */
  onDarkSurface?: boolean;
  /** Optional size preset: default matches header (32px mobile / 40px desktop) */
  size?: 'default' | 'sm';
  className?: string;
}

function readActiveThemeId(): GenZThemeId {
  if (typeof document === 'undefined') return 'y2k';
  const fromDom = document.documentElement.getAttribute('data-genz-theme');
  const fromWindow =
    typeof window !== 'undefined'
      ? (window as unknown as { __INITIAL_SHOP_THEME__?: string }).__INITIAL_SHOP_THEME__
      : '';
  return getGenZThemeById(fromDom || fromWindow).id;
}

export function BrandLogo({
  brandName,
  themeId,
  onDarkSurface = false,
  size = 'default',
  className = '',
}: BrandLogoProps) {
  const [observedTheme, setObservedTheme] = useState<GenZThemeId>(() => themeId || readActiveThemeId());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (themeId) {
      setObservedTheme(themeId);
      setFailed(false);
      return;
    }
    const current = readActiveThemeId();
    setObservedTheme(current);
    applyThemeFavicon(current);
    ensureThemeFaviconObserver();
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => {
      const next = readActiveThemeId();
      setObservedTheme(next);
      applyThemeFavicon(next);
      setFailed(false);
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-genz-theme'],
    });
    return () => obs.disconnect();
  }, [themeId]);

  const activeTheme = themeId || observedTheme;
  const assets = getBrandAssets(activeTheme);
  const altText = brandName?.trim() || 'SỢI STORE';
  const heightCls = size === 'sm' ? 'h-7 sm:h-8' : 'h-8 sm:h-10';

  if (failed) {
    return (
      <span
        className={`inline-flex shrink-0 items-center font-display text-lg font-black uppercase tracking-tight whitespace-nowrap sm:text-xl ${
          onDarkSurface ? 'text-white' : 'text-[#141413] dark:text-white'
        } ${className}`}
      >
        {altText}
      </span>
    );
  }

  if (onDarkSurface) {
    return (
      <span
        className={`inline-flex shrink-0 items-center rounded-[10px] bg-white px-2.5 py-1.5 ${className}`}
      >
        <img
          src={assets.logo}
          alt={altText}
          width={1240}
          height={380}
          onError={() => setFailed(true)}
          decoding="async"
          className={`${heightCls} aspect-[1240/380] w-auto shrink-0 object-contain`}
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center dark:rounded-[10px] dark:bg-white dark:px-2.5 dark:py-1.5 ${className}`}
    >
      <img
        src={assets.logo}
        alt={altText}
        width={1240}
        height={380}
        onError={() => setFailed(true)}
        decoding="async"
        className={`${heightCls} aspect-[1240/380] w-auto shrink-0 object-contain mix-blend-multiply dark:mix-blend-normal`}
      />
    </span>
  );
}
