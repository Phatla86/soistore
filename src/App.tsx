import { useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { AffiliateDashboard } from './components/AffiliateDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StorefrontApp } from './components/StorefrontApp';
import { AppProvider } from './contexts/AppContext';
import {
  ADMIN_DOCUMENT_TITLE,
  AFFILIATE_DOCUMENT_TITLE,
  getPathForRoute,
  resolveAppRoute,
  STORE_DOCUMENT_TITLE,
  type AppRoute,
} from './utils/routing';

function AppRouter() {
  const [route, setRoute] = useState<AppRoute>(() =>
    resolveAppRoute(window.location.pathname),
  );

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveAppRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title =
      route === 'admin'
        ? ADMIN_DOCUMENT_TITLE
        : route === 'affiliate'
          ? AFFILIATE_DOCUMENT_TITLE
          : STORE_DOCUMENT_TITLE;
  }, [route]);

  const navigateTo = (next: AppRoute) => {
    const targetPath = getPathForRoute(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(next);
    window.scrollTo({ top: 0 });
  };

  if (route === 'admin') {
    return <AdminPortal onExitToStore={() => navigateTo('store')} />;
  }

  if (route === 'affiliate') {
    return <AffiliateDashboard onNavigateStore={() => navigateTo('store')} />;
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
