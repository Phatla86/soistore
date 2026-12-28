import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const SW_RELOAD_GUARD_KEY = 'soi_sw_reloaded_v1';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let refreshing = false;
  const hadController = Boolean(navigator.serviceWorker.controller);

  const reloadOnceForFreshBundle = () => {
    if (refreshing) return;
    try {
      if (sessionStorage.getItem(SW_RELOAD_GUARD_KEY) === '1') {
        sessionStorage.removeItem(SW_RELOAD_GUARD_KEY);
        return;
      }
      sessionStorage.setItem(SW_RELOAD_GUARD_KEY, '1');
    } catch {
      // ignore storage quota/privacy restrictions
    }
    refreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) {
      reloadOnceForFreshBundle();
    }
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              installing.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
        void reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // SW registration is progressive enhancement; never block rendering
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
