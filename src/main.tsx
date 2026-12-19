import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import './utils/storageDiagnostics';

export const PWA_UPDATE_EVENT = 'su-pwa-update-available';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let lastAutoCheck = 0;

  registerSW({
    immediate: true,
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent(PWA_UPDATE_EVENT));
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      const safeUpdateCheck = () => {
        const now = Date.now();
        if (now - lastAutoCheck < 2 * 60 * 1000) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        lastAutoCheck = now;
        registration.update().catch(() => {});
      };

      // Check shortly after launch without disrupting initial load
      safeUpdateCheck();

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          safeUpdateCheck();
        }
      });

      window.addEventListener('online', () => {
        lastAutoCheck = 0;
        safeUpdateCheck();
      });
    },
    onRegisterError(error) {
      console.warn('Service worker registration notice:', error);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
