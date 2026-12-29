import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  enqueueOverlayAlert,
  pruneExpiredAlerts,
  type AppLanguage,
  type AppTheme,
  type CustomOverlayPosition,
  type OverlayAlertItem,
  type OverlayConfig,
} from '../shared/chatLogic';
import {
  finishTauriOverlayReposition,
  type OverlayRepositionPayload,
  type OverlayToastPayload,
} from '../utils/tauriBridge';
import { OverlayRenderer } from './OverlayRenderer';
import {
  OverlayRepositionMode,
  type OverlayRepositionResult,
} from './OverlayRepositionMode';

export function ToastOverlay() {
  const [alerts, setAlerts] = useState<OverlayAlertItem[]>([]);
  const [config, setConfig] = useState<OverlayConfig>(DEFAULT_SETTINGS.overlay);
  const [language, setLanguage] = useState<AppLanguage>(DEFAULT_SETTINGS.language);
  const [appTheme, setAppTheme] = useState<AppTheme>(DEFAULT_SETTINGS.appTheme);
  const [repositioning, setRepositioning] = useState(false);
  const shownRef = useRef(false);
  const generationRef = useRef<number | null>(null);
  const alertsCountRef = useRef(0);

  useEffect(() => {
    alertsCountRef.current = alerts.length;
  }, [alerts.length]);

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
    let unlistenToast: (() => void) | null = null;
    let unlistenReposition: (() => void) | null = null;
    let unlistenClear: (() => void) | null = null;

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
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke<number>('get_toast_generation'))
        .then((gen) => {
          if (!disposed) generationRef.current = gen;
        })
        .catch(() => {
          // Ignore outside Tauri
        });
    };

    const applyRepositionPayload = (
      payload: OverlayRepositionPayload | null | undefined
    ) => {
      if (!payload) return;
      const nextConfig = payload.config ?? DEFAULT_SETTINGS.overlay;
      const nextLanguage = payload.language ?? DEFAULT_SETTINGS.language;
      const nextTheme = payload.appTheme ?? DEFAULT_SETTINGS.appTheme;
      document.documentElement.dataset.appTheme = nextTheme;
      setAppTheme(nextTheme);
      setConfig(nextConfig);
      setLanguage(nextLanguage);
      setRepositioning(true);
    };

    void import('@tauri-apps/api/event')
      .then(async ({ listen }) => {
        const fnToast = await listen<OverlayToastPayload>('overlay-toast', (event) =>
          applyPayload(event.payload)
        );
        const fnRepo = await listen<OverlayRepositionPayload>(
          'overlay-reposition-start',
          (event) => applyRepositionPayload(event.payload)
        );
        const fnClear = await listen('overlay-toast-clear', () => {
          setAlerts([]);
        });
        if (disposed) {
          fnToast();
          fnRepo();
          fnClear();
        } else {
          unlistenToast = fnToast;
          unlistenReposition = fnRepo;
          unlistenClear = fnClear;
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

    void import('@tauri-apps/api/core')
      .then(({ invoke }) =>
        invoke<OverlayRepositionPayload | null>('take_pending_reposition')
      )
      .then((pending) => {
        if (!disposed) applyRepositionPayload(pending);
      })
      .catch(() => {
        // Ignore invoke errors outside Tauri
      });

    return () => {
      disposed = true;
      unlistenToast?.();
      unlistenReposition?.();
      unlistenClear?.();
    };
  }, []);

  useEffect(() => {
    if (alerts.length === 0 || repositioning) return;
    const expireTimer = window.setInterval(() => {
      const now = Date.now();
      setAlerts((prev) => {
        const next = pruneExpiredAlerts(prev, now);
        return next.length === prev.length ? prev : next;
      });
    }, 200);
    // Periodically re-assert HWND_TOPMOST while alerts are visible so borderless/fullscreen games cannot push them behind
    const topmostTimer = window.setInterval(() => {
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke('keep_overlay_toast_on_top'))
        .catch(() => {
          // Ignore outside Tauri
        });
    }, 750);
    return () => {
      window.clearInterval(expireTimer);
      window.clearInterval(topmostTimer);
    };
  }, [alerts.length, repositioning]);

  useEffect(() => {
    if (alerts.length === 0 && shownRef.current && !repositioning) {
      shownRef.current = false;
      const expectedGeneration = generationRef.current;
      void import('@tauri-apps/api/core')
        .then(({ invoke }) =>
          invoke('hide_overlay_toast', {
            expectedGeneration: expectedGeneration ?? undefined,
          })
        )
        .catch(() => {
          // Ignore invoke errors outside Tauri
        });
    }
  }, [alerts.length, repositioning]);

  const handleConfirmReposition = useCallback((result: OverlayRepositionResult) => {
    setConfig((prev) => ({
      ...prev,
      position: 'custom',
      customPosition: result.position,
      customWidth: result.width,
      customScale: result.scale,
    }));
    setRepositioning(false);
    void finishTauriOverlayReposition(
      {
        x: result.position.x,
        y: result.position.y,
        width: result.width,
        scale: result.scale,
      },
      alertsCountRef.current > 0
    );
  }, []);

  const handleCancelReposition = useCallback(() => {
    setRepositioning(false);
    void finishTauriOverlayReposition(null, alertsCountRef.current > 0);
  }, []);

  return (
    <div
      data-testid="overlay-toast-root"
      className={`fixed inset-0 h-screen w-screen overflow-hidden bg-transparent ${
        repositioning ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {!repositioning && (
        <OverlayRenderer
          alerts={alerts}
          config={config}
          language={language}
          fixed
        />
      )}
      {repositioning && (
        <OverlayRepositionMode
          config={config}
          language={language}
          onConfirm={handleConfirmReposition}
          onCancel={handleCancelReposition}
        />
      )}
    </div>
  );
}
