import { useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StorefrontApp } from './components/StorefrontApp';
import { AppProvider } from './contexts/AppContext';

function AppRouter() {
  const [route, setRoute] = useState<'store' | 'admin'>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'store',
  );

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname.startsWith('/admin') ? 'admin' : 'store');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (next: 'store' | 'admin') => {
    const targetPath = next === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(next);
    window.scrollTo({ top: 0 });
  };

  if (route === 'admin') {
    return <AdminPortal onExitToStore={() => navigateTo('store')} />;
  }

  return <StorefrontApp onOpenAdminPortal={() => navigateTo('admin')} />;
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
