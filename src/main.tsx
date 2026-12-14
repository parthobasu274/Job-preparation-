import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { saveAllFilesForOffline } from './utils/offlineCache';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(() => navigator.serviceWorker.ready)
      .then(() => saveAllFilesForOffline())
      .catch(() => {
        // Fallback: still attempt CacheStorage warmup if SW registration is restricted
        void saveAllFilesForOffline();
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
