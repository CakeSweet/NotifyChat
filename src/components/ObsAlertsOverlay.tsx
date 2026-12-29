import { useEffect } from 'react';
import { useNotifyChatClient } from '../hooks/useNotifyChatClient';
import { OverlayRenderer } from './OverlayRenderer';

export function ObsAlertsOverlay() {
  const { settings, activeAlerts } = useNotifyChatClient({
    playAudio: false,
    view: 'alerts',
  });

  useEffect(() => {
    document.documentElement.dataset.appTheme = settings.appTheme;
  }, [settings.appTheme]);

  useEffect(() => {
    document.documentElement.classList.add('toast-overlay-view');
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const style = document.createElement('style');
    style.textContent =
      'html, body, #root { background: transparent !important; background-color: transparent !important; overflow: hidden !important; }';
    document.head.appendChild(style);
    return () => {
      document.documentElement.classList.remove('toast-overlay-view');
      style.remove();
    };
  }, []);

  return (
    <div
      data-testid="obs-alerts-root"
      className="fixed inset-0 h-screen w-screen overflow-hidden bg-transparent pointer-events-none"
    >
      {activeAlerts.length > 0 && (
        <OverlayRenderer
          alerts={activeAlerts}
          config={settings.overlay}
          language={settings.language}
          fixed
        />
      )}
    </div>
  );
}
