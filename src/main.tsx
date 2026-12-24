import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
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

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
