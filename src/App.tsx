import { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StorefrontApp } from './components/StorefrontApp';
import { AppProvider } from './contexts/AppContext';
import {
  ADMIN_DOCUMENT_TITLE,
  AFFILIATE_DOCUMENT_TITLE,
  ATTENDANCE_DOCUMENT_TITLE,
  CARE_DOCUMENT_TITLE,
  extractCareSkuFromPath,
  POS_DOCUMENT_TITLE,
  STAFF_DOCUMENT_TITLE,
  getPathForRoute,
  resolveAppRoute,
  STORE_DOCUMENT_TITLE,
  type AppRoute,
} from './utils/routing';
import { resolvePwaPortalMeta } from './utils/pwaAndTheme';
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

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F4] px-4 text-sm font-medium text-[#5C5C58]">
      Đang tải trang...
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
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const route: AppRoute = resolveAppRoute(pathname);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    syncPortalHeadTags(pathname);
    document.title =
      route === 'admin'
        ? ADMIN_DOCUMENT_TITLE
        : route === 'pos'
          ? POS_DOCUMENT_TITLE
          : route === 'staff'
            ? STAFF_DOCUMENT_TITLE
            : route === 'attendance'
              ? ATTENDANCE_DOCUMENT_TITLE
              : route === 'affiliate'
                ? AFFILIATE_DOCUMENT_TITLE
                : route === 'care'
                  ? CARE_DOCUMENT_TITLE
                  : STORE_DOCUMENT_TITLE;
  }, [route, pathname]);

  const navigateTo = (next: AppRoute) => {
    const targetPath = getPathForRoute(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setPathname(targetPath);
    window.scrollTo({ top: 0 });
  };

  if (route === 'admin') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AdminPortal
          onExitToStore={() => navigateTo('store')}
          onGoStaff={() => navigateTo('staff')}
        />
      </Suspense>
    );
  }

  if (route === 'pos') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <PosPortal
          onExitToStore={() => navigateTo('store')}
          onGoStaff={() => navigateTo('staff')}
          onGoAdmin={() => navigateTo('admin')}
        />
      </Suspense>
    );
  }

  if (route === 'staff') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <StaffPortal
          onExitToStore={() => navigateTo('store')}
          onGoAdmin={() => navigateTo('admin')}
        />
      </Suspense>
    );
  }

  if (route === 'attendance') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AttendancePortal
          onExitToStore={() => navigateTo('store')}
          onGoStaff={() => navigateTo('staff')}
          onGoAdmin={() => navigateTo('admin')}
        />
      </Suspense>
    );
  }

  if (route === 'affiliate') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <AffiliateDashboard onNavigateStore={() => navigateTo('store')} />
      </Suspense>
    );
  }

  if (route === 'care') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <CareGuidePage
          sku={extractCareSkuFromPath(pathname)}
          onBackToStore={() => navigateTo('store')}
        />
      </Suspense>
    );
  }

  return <StorefrontApp />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
