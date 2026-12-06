import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initViewportHeightFix } from './utils/viewportHeight';

initViewportHeightFix();

async function clearStaleCachesAndReload() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore cleanup failures
  }
  window.location.reload();
}

// Silently remove any stale dev/old service workers in dev mode without forcing reload loops
if (import.meta.env.DEV) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        if (regs.length > 0) {
          Promise.all(regs.map((r) => r.unregister().catch(() => false))).then(() => {
            if ('caches' in window) {
              caches.keys().then((keys) => keys.forEach((k) => caches.delete(k).catch(() => false)));
            }
          });
        }
      })
      .catch(() => {});
  }
} else {
  registerSW({
    immediate: true,
    onRegisterError(err) {
      console.warn('[PWA] Service worker registration failed:', err);
    },
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    const reloadKey = 'vite_preload_reloaded';
    try {
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, '1');
        void clearStaleCachesAndReload();
      }
    } catch {
      window.location.reload();
    }
  });
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'حدث خطأ غير متوقع في الواجهة',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AppErrorBoundary] Uncaught UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen w-full flex flex-col items-center justify-center bg-[#e9f2ff] text-slate-900 p-6 text-center"
        >
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">تعذر عرض الصفحة مؤقتاً</h2>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => void clearStaleCachesAndReload()}
              className="w-full py-3 px-4 rounded-xl bg-[#004ac6] hover:bg-[#003da6] text-white text-sm font-bold cursor-pointer transition-colors"
            >
              إعادة التحميل وتحديث الملفات
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
