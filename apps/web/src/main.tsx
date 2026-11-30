import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app/App.tsx';
import { AppErrorBoundary } from './app/errors.tsx';
import { ToastProvider } from './ui/Toast.tsx';
import './styles/index.css';

// Offline app shell. Updates apply on next launch (autoUpdate); data lives in IndexedDB, not the cache.
if ('serviceWorker' in navigator && import.meta.env.PROD) registerSW({ immediate: true });

window.addEventListener('unhandledrejection', (e) => console.error('Unhandled rejection', e.reason));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <ToastProvider>
        <App />
      </ToastProvider>
    </AppErrorBoundary>
  </StrictMode>,
);
