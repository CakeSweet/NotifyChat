import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  enqueueOverlayAlert,
  pruneExpiredAlerts,
  type AppLanguage,
  type AppTheme,
  type OverlayAlertItem,
  type OverlayConfig,
} from '../shared/chatLogic';
import type { OverlayToastPayload } from '../utils/tauriBridge';
import { OverlayRenderer } from './OverlayRenderer';

export function ToastOverlay() {
  const [alerts, setAlerts] = useState<OverlayAlertItem[]>([]);
  const [config, setConfig] = useState<OverlayConfig>(DEFAULT_SETTINGS.overlay);
  const [language, setLanguage] = useState<AppLanguage>(DEFAULT_SETTINGS.language);
  const [appTheme, setAppTheme] = useState<AppTheme>(DEFAULT_SETTINGS.appTheme);
  const shownRef = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.appTheme = appTheme;
  }, [appTheme]);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const style = document.createElement('style');
    style.textContent =
      'html, body, #root { background: transparent !important; background-color: transparent !important; }';
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    const applyPayload = (payload: OverlayToastPayload | null | undefined) => {
      if (!payload || !payload.alert) return;
      const nextConfig = payload.config ?? DEFAULT_SETTINGS.overlay;
      const nextLanguage = payload.language ?? DEFAULT_SETTINGS.language;
      const nextTheme = payload.appTheme ?? DEFAULT_SETTINGS.appTheme;
      document.documentElement.dataset.appTheme = nextTheme;
      setAppTheme(nextTheme);
      setConfig(nextConfig);
      setLanguage(nextLanguage);
      setAlerts((prev) =>
        enqueueOverlayAlert(prev, payload.alert, nextConfig.maxVisible)
      );
      shownRef.current = true;
    };

    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen<OverlayToastPayload>('overlay-toast', (event) => applyPayload(event.payload)))
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {
        // Ignore event bridge errors outside Tauri
      });

    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<OverlayToastPayload | null>('take_pending_toast'))
      .then((pending) => {
        if (!disposed) applyPayload(pending);
      })
      .catch(() => {
        // Ignore invoke errors outside Tauri
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (alerts.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setAlerts((prev) => {
        const next = pruneExpiredAlerts(prev, now);
        return next.length === prev.length ? prev : next;
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [alerts.length]);

  useEffect(() => {
    if (alerts.length === 0 && shownRef.current) {
      shownRef.current = false;
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke('hide_overlay_toast'))
        .catch(() => {
          // Ignore invoke errors outside Tauri
        });
    }
  }, [alerts.length]);

  return (
    <div
      data-testid="overlay-toast-root"
      className="fixed inset-0 h-screen w-screen overflow-hidden bg-transparent pointer-events-none"
    >
      <OverlayRenderer
        alerts={alerts}
        config={config}
        language={language}
        fixed
      />
    </div>
  );
}
