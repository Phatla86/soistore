import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { DemoBanner } from './components/DemoBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { applyScopedThemeToDocument } from './components/PortalThemeToggle';
import { StorefrontApp } from './components/StorefrontApp';
import { AppProvider } from './contexts/AppContext';
import { BrandingProvider } from './contexts/BrandingContext';
import { CurrencyProvider } from './contexts/CurrencyContext';
import { DemoProvider, useDemoMode } from './contexts/DemoContext';
import { LanguageProvider, useI18n } from './contexts/LanguageContext';
import {
  extractCareSkuFromPath,
  getPathForRoute,
  resolveAppRoute,
  type AppRoute,
} from './utils/routing';
import { resolvePwaPortalMeta } from './utils/pwaAndTheme';
import { syncBaseSeoAndSchema } from './utils/seo';
import { useBranding } from './contexts/BrandingContext';
import type { GenZThemeId } from './utils/genzThemes';

const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })),
);
const StaffPortal = lazy(() =>
  import('./components/StaffPortal').then((m) => ({ default: m.StaffPortal })),
);
const PosPortal = lazy(() =>
  import('./components/PosPortal').then((m) => ({ default: m.PosPortal })),
);
const AttendancePortal = lazy(() =>
  import('./components/AttendancePortal').then((m) => ({ default: m.AttendancePortal })),
);
const AffiliateDashboard = lazy(() =>
  import('./components/AffiliateDashboard').then((m) => ({ default: m.AffiliateDashboard })),
);
const CareGuidePage = lazy(() =>
  import('./components/CareGuidePage').then((m) => ({ default: m.CareGuidePage })),
);
const OrderTrackingPage = lazy(() =>
  import('./components/OrderTrackingPage').then((m) => ({ default: m.OrderTrackingPage })),
);
const DemoPortalShowcase = lazy(() =>
  import('./components/DemoPortalShowcase').then((m) => ({ default: m.DemoPortalShowcase })),
);

function RouteLoadingFallback() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F4] px-4 text-sm font-medium text-[#5C5C58] dark:bg-zinc-950 dark:text-zinc-400">
      {t('common.loadingPage')}
    </div>
  );
}

function syncPortalHeadTags(pathname: string) {
  if (typeof document === 'undefined') return;
  const activeTheme = (document.documentElement.dataset.genzTheme || 'y2k') as GenZThemeId;
  const meta = resolvePwaPortalMeta(pathname, { activeTheme });

  const setMeta = (name: string, content: string) => {
    let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.name = name;
      document.head.appendChild(el);
    }
    if (el.getAttribute('content') !== content) el.setAttribute('content', content);
  };

  const setLink = (rel: string, href: string, extra?: Record<string, string>) => {
    let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!el) {
      el = document.createElement('link');
      el.rel = rel;
      document.head.appendChild(el);
    }
    if (el.getAttribute('href') !== href) el.setAttribute('href', href);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (el.getAttribute(k) !== v) el.setAttribute(k, v);
      }
    }
  };

  setMeta('theme-color', meta.themeColor);
  setMeta('apple-mobile-web-app-title', meta.shortName);
  setLink('manifest', meta.manifestPath);
  setLink('apple-touch-icon', meta.appleTouchIcon, { sizes: '180x180' });
  setLink('icon', meta.favicon, { type: 'image/png' });
}

function AppRouter() {
  const { language } = useI18n();
  const { branding } = useBranding();
  const { isDemoMode } = useDemoMode();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const route: AppRoute = resolveAppRoute(pathname);

  useEffect(() => {
    const onPopState = () => {
      const nextPath = window.location.pathname;
      applyScopedThemeToDocument(nextPath);
      setPathname(nextPath);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useLayoutEffect(() => {
    applyScopedThemeToDocument(pathname);
  }, [route, pathname]);

  useEffect(() => {
    syncPortalHeadTags(pathname);
    syncBaseSeoAndSchema({
      route,
      pathname,
      language,
      brandName: branding.brandName,
      logoUrl: branding.logoUrl,
    });
  }, [route, pathname, language, branding.brandName, branding.logoUrl]);

  const navigateTo = (next: AppRoute) => {
    const targetPath = getPathForRoute(next);
    const search = isDemoMode ? '?demo=1' : '';
    applyScopedThemeToDocument(targetPath);
    if (window.location.pathname !== targetPath || window.location.search !== search) {
      window.history.pushState({}, '', `${targetPath}${search}`);
    }
    setPathname(targetPath);
    window.scrollTo({ top: 0 });
  };

  let content: React.ReactNode;

  if (route === 'admin') {
    content = isDemoMode ? (
      <Suspense fallback={<RouteLoadingFallback />}>
        <DemoPortalShowcase portal="admin" onExitToStore={() => navigateTo('store')} />
      </Suspense>
    ) : (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AdminPortal
          onExitToStore={() => navigateTo('store')}
          onGoStaff={() => navigateTo('staff')}
        />
      </Suspense>
    );
  } else if (route === 'pos') {
    content = isDemoMode ? (
      <Suspense fallback={<RouteLoadingFallback />}>
        <DemoPortalShowcase portal="pos" onExitToStore={() => navigateTo('store')} />
      </Suspense>
    ) : (
      <Suspense fallback={<RouteLoadingFallback />}>
        <PosPortal
          onExitToStore={() => navigateTo('store')}
          onGoStaff={() => navigateTo('staff')}
          onGoAdmin={() => navigateTo('admin')}
        />
      </Suspense>
    );
  } else if (route === 'staff') {
    content = isDemoMode ? (
      <Suspense fallback={<RouteLoadingFallback />}>
        <DemoPortalShowcase portal="staff" onExitToStore={() => navigateTo('store')} />
      </Suspense>
    ) : (
      <Suspense fallback={<RouteLoadingFallback />}>
        <StaffPortal
          onExitToStore={() => navigateTo('store')}
          onGoAdmin={() => navigateTo('admin')}
        />
      </Suspense>
    );
  } else if (route === 'attendance') {
    content = isDemoMode ? (
      <Suspense fallback={<RouteLoadingFallback />}>
        <DemoPortalShowcase portal="attendance" onExitToStore={() => navigateTo('store')} />
      </Suspense>
    ) : (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AttendancePortal
          onExitToStore={() => navigateTo('store')}
          onGoStaff={() => navigateTo('staff')}
          onGoAdmin={() => navigateTo('admin')}
        />
      </Suspense>
    );
  } else if (route === 'affiliate') {
    content = isDemoMode ? (
      <Suspense fallback={<RouteLoadingFallback />}>
        <DemoPortalShowcase portal="affiliate" onExitToStore={() => navigateTo('store')} />
      </Suspense>
    ) : (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AffiliateDashboard onNavigateStore={() => navigateTo('store')} />
      </Suspense>
    );
  } else if (route === 'care') {
    content = (
      <Suspense fallback={<RouteLoadingFallback />}>
        <CareGuidePage
          sku={extractCareSkuFromPath(pathname)}
          onBackToStore={() => navigateTo('store')}
        />
      </Suspense>
    );
  } else if (route === 'track') {
    content = (
      <Suspense fallback={<RouteLoadingFallback />}>
        <OrderTrackingPage onBackToStore={() => navigateTo('store')} />
      </Suspense>
    );
  } else {
    content = <StorefrontApp />;
  }

  return (
    <>
      <DemoBanner currentRoute={route} onNavigate={navigateTo} />
      <ErrorBoundary
        key={route}
        portalName={route}
        onResetToStore={route !== 'store' ? () => navigateTo('store') : undefined}
      >
        {content}
      </ErrorBoundary>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <DemoProvider>
          <AppProvider>
            <BrandingProvider>
              <CurrencyProvider>
                <AppRouter />
              </CurrencyProvider>
            </BrandingProvider>
          </AppProvider>
        </DemoProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
