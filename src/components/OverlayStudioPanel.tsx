import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type {
  AlertSettings,
  AlertSettingsPatch,
  OverlayAlertItem,
  OverlayConfig,
  OverlayPosition,
  OverlayTheme,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import { OverlayRenderer } from './OverlayRenderer';

interface OverlayStudioPanelProps {
  settings: AlertSettings;
  activeAlerts: OverlayAlertItem[];
  isTauriDesktop: boolean;
  onUpdateOverlay: (patch: Partial<OverlayConfig>) => Promise<void>;
  onUpdateSettings: (patch: AlertSettingsPatch) => Promise<void>;
  onTriggerTestAlert: () => Promise<void>;
  onOpenAlertHud: () => void;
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
  activeAlerts,
  isTauriDesktop,
  onUpdateOverlay,
  onUpdateSettings,
  onTriggerTestAlert,
  onOpenAlertHud,
}: OverlayStudioPanelProps) {
  const [copied, setCopied] = useState(false);
  const [desktopNoticeError, setDesktopNoticeError] = useState<string | null>(null);
  const tr = getTranslations(settings.language);

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const overlayUrl = `${baseUrl}/?view=overlay`;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(overlayUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback unavailable
    }
  };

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

      {/* 16:9 Live Alert Preview Stage */}
      <div
        data-testid="overlay-preview-stage"
        className="relative aspect-video w-full overflow-hidden rounded-lg border border-[var(--app-border)]"
        style={{
          background:
            'radial-gradient(circle at 25% 20%, var(--app-stage-radial), var(--app-inset) 74%)',
        }}
      >
        {activeAlerts.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <p className="text-xs font-medium text-slate-300">
              {tr.overlayStudio.idleStage}
            </p>
            <button
              type="button"
              onClick={() => void onTriggerTestAlert()}
              className="mt-2.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] transition-colors"
            >
              {tr.overlayStudio.previewTestAlert}
            </button>
          </div>
        )}

        <OverlayRenderer
          alerts={activeAlerts}
          config={settings.overlay}
          language={settings.language}
          compact
        />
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

      {/* Dedicated Alert HUD */}
      <div>
        {isTauriDesktop ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3.5 py-2.5">
            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-200">
                {tr.overlayStudio.hudWindowTitle}
              </span>
              <span className="block text-[11px] text-slate-400">
                {tr.overlayStudio.hudWindowHint}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAlertHud}
              aria-label={tr.overlayStudio.openAria}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 py-2 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{tr.overlayStudio.openHudWindow}</span>
            </button>
          </div>
        ) : (
          <>
            <label htmlFor="streamer-hud-url" className="block text-xs font-medium text-slate-400 mb-1">
              {tr.overlayStudio.hudUrlLabel}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="streamer-hud-url"
                type="text"
                readOnly
                value={overlayUrl}
                className="min-w-0 flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 font-mono text-xs text-slate-300 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void copyUrl()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{tr.overlayStudio.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{tr.overlayStudio.copy}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenAlertHud}
                aria-label={tr.overlayStudio.openAria}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{tr.overlayStudio.open}</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Overlay Layout & Appearance Controls */}
      <div className="space-y-4 border-t border-[var(--app-border)] pt-4">
        <div>
          <span className="block text-xs font-medium text-slate-400 mb-1.5">
            {tr.overlayStudio.cornerPosition}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {POSITION_VALUES.map((pos) => {
              const active = settings.overlay.position === pos;
              return (
                <button
                  key={pos}
                  type="button"
                  onClick={() => void onUpdateOverlay({ position: pos })}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                      : 'border-[var(--app-border)] bg-[var(--app-inset)] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tr.overlayStudio.positions[pos]}
                </button>
              );
            })}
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
