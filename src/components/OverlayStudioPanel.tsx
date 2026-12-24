import { useState } from 'react';
import { Move } from 'lucide-react';
import type {
  AlertSettings,
  AlertSettingsPatch,
  OverlayConfig,
  OverlayPosition,
  OverlayTheme,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';

interface OverlayStudioPanelProps {
  settings: AlertSettings;
  onUpdateOverlay: (patch: Partial<OverlayConfig>) => Promise<void>;
  onUpdateSettings: (patch: AlertSettingsPatch) => Promise<void>;
  onStartReposition?: () => void;
}

const POSITION_VALUES: OverlayPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

const CARD_THEME_VALUES: OverlayTheme[] = [
  'studio-dark',
  'frosted-glass',
  'high-contrast',
];

export function OverlayStudioPanel({
  settings,
  onUpdateOverlay,
  onUpdateSettings,
  onStartReposition,
}: OverlayStudioPanelProps) {
  const [desktopNoticeError, setDesktopNoticeError] = useState<string | null>(null);
  const tr = getTranslations(settings.language);

  const handleToggleDesktopNotifications = async (enabled: boolean) => {
    setDesktopNoticeError(null);
    if (!enabled) {
      await onUpdateSettings({ desktopNotifications: false });
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setDesktopNoticeError(tr.overlayStudio.notifUnsupported);
      return;
    }
    if (Notification.permission === 'granted') {
      await onUpdateSettings({ desktopNotifications: true });
      return;
    }
    if (Notification.permission === 'denied') {
      setDesktopNoticeError(tr.overlayStudio.notifBlocked);
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await onUpdateSettings({ desktopNotifications: true });
    } else {
      setDesktopNoticeError(tr.overlayStudio.notifDenied);
    }
  };

  return (
    <section
      aria-labelledby="overlay-studio-heading"
      className="app-card rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 sm:p-5 space-y-4"
    >
      <div>
        <h2 id="overlay-studio-heading" className="font-display text-base font-semibold text-slate-50">
          {tr.overlayStudio.heading}
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          {tr.overlayStudio.subtitle}
        </p>
      </div>

      {/* Streamer Attention Settings */}
      <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] p-3.5">
        <span className="block text-xs font-medium text-slate-300">
          {tr.overlayStudio.attentionCuesHeading}
        </span>
        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.overlay.showOnConsoleScreen}
            onChange={(e) =>
              void onUpdateOverlay({ showOnConsoleScreen: e.target.checked })
            }
            className="h-4 w-4 rounded border-slate-700 bg-[var(--app-inset)] accent-[var(--app-accent)]"
          />
          <span className="text-xs text-slate-300">
            {tr.overlayStudio.showOnConsoleLabel}
          </span>
        </label>

        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.flashTabTitle}
            onChange={(e) =>
              void onUpdateSettings({ flashTabTitle: e.target.checked })
            }
            className="h-4 w-4 rounded border-slate-700 bg-[var(--app-inset)] accent-[var(--app-accent)]"
          />
          <span className="text-xs text-slate-300">
            {tr.overlayStudio.flashTitleLabel}
          </span>
        </label>

        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.desktopNotifications}
            onChange={(e) => void handleToggleDesktopNotifications(e.target.checked)}
            className="h-4 w-4 rounded border-slate-700 bg-[var(--app-inset)] accent-[var(--app-accent)]"
          />
          <span className="text-xs text-slate-300">
            {tr.overlayStudio.desktopNotificationsLabel}
          </span>
        </label>

        {desktopNoticeError && (
          <p role="alert" className="text-xs text-amber-300">
            {desktopNoticeError}
          </p>
        )}
      </div>

      {/* Overlay Layout & Appearance Controls */}
      <div className="space-y-4 border-t border-[var(--app-border)] pt-4">
        <div>
          <span className="block text-xs font-medium text-slate-400 mb-2">
            {tr.overlayStudio.cornerPosition}
          </span>
          <div
            data-testid="corner-position-grid"
            className="mx-auto max-w-[300px] rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] p-2 space-y-2"
          >
            <div className="grid grid-cols-2 gap-2">
              {POSITION_VALUES.map((pos) => {
                const active = settings.overlay.position === pos;
                return (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => void onUpdateOverlay({ position: pos })}
                    className={`flex items-center justify-center rounded-md border px-3 py-3 text-center text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tr.overlayStudio.positions[pos]}
                  </button>
                );
              })}
            </div>

            {onStartReposition && (
              <button
                type="button"
                data-testid="reposition-open-btn"
                onClick={onStartReposition}
                className={`flex w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                  settings.overlay.position === 'custom'
                    ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] text-slate-300 hover:border-[var(--app-accent-border)]/60 hover:text-slate-100'
                }`}
              >
                <Move className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {settings.overlay.position === 'custom' && settings.overlay.customPosition
                    ? `${tr.overlayStudio.repositionBtn} · ${tr.overlayStudio.customPositionActive(
                        settings.overlay.customPosition.x,
                        settings.overlay.customPosition.y
                      )}`
                    : tr.overlayStudio.repositionBtn}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="overlay-theme-select" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.overlayStudio.cardTheme}
            </label>
            <select
              id="overlay-theme-select"
              value={settings.overlay.theme}
              onChange={(e) =>
                void onUpdateOverlay({ theme: e.target.value as OverlayTheme })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              {CARD_THEME_VALUES.map((themeValue) => (
                <option key={themeValue} value={themeValue}>
                  {tr.overlayStudio.cardThemes[themeValue]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="overlay-duration-select" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.overlayStudio.displayDuration}
            </label>
            <select
              id="overlay-duration-select"
              value={settings.overlay.durationSeconds}
              onChange={(e) =>
                void onUpdateOverlay({ durationSeconds: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 font-mono tabular-nums focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              {[3, 6, 8, 12, 15].map((sec) => (
                <option key={sec} value={sec}>
                  {tr.overlayStudio.secondsOption(sec)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="overlay-max-select" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.overlayStudio.maxStackedAlerts}
            </label>
            <select
              id="overlay-max-select"
              value={settings.overlay.maxVisible}
              onChange={(e) =>
                void onUpdateOverlay({ maxVisible: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 font-mono tabular-nums focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              {[1, 2, 3, 4, 5].map((count) => (
                <option key={count} value={count}>
                  {tr.overlayStudio.alertOption(count)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.overlay.showRoleLabel}
              onChange={(e) =>
                void onUpdateOverlay({ showRoleLabel: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-700 bg-[var(--app-inset)] accent-[var(--app-accent)]"
            />
            <span className="text-xs text-slate-300">{tr.overlayStudio.showTwitchBadge}</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.overlay.showTimestamp}
              onChange={(e) =>
                void onUpdateOverlay({ showTimestamp: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-700 bg-[var(--app-inset)] accent-[var(--app-accent)]"
            />
            <span className="text-xs text-slate-300">{tr.overlayStudio.showTimestamp}</span>
          </label>
        </div>
      </div>
    </section>
  );
}
