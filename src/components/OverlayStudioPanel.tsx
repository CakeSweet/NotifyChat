import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Move, Trash2 } from 'lucide-react';
import {
  OVERLAY_DURATION_OPTIONS,
  UNLIMITED_DURATION_SECONDS,
  type AlertSettings,
  type AlertSettingsPatch,
  type OverlayConfig,
  type OverlayPosition,
  type OverlayTheme,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import {
  getTauriObsOverlayUrl,
  openTauriExternalUrl,
} from '../utils/tauriBridge';

interface OverlayStudioPanelProps {
  settings: AlertSettings;
  isTauriDesktop?: boolean;
  hasActiveAlerts?: boolean;
  onUpdateOverlay: (patch: Partial<OverlayConfig>) => Promise<void>;
  onUpdateSettings: (patch: AlertSettingsPatch) => Promise<void>;
  onClearActiveAlerts?: () => Promise<void>;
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
  isTauriDesktop = false,
  hasActiveAlerts = false,
  onUpdateOverlay,
  onUpdateSettings,
  onClearActiveAlerts,
  onStartReposition,
}: OverlayStudioPanelProps) {
  const [desktopNoticeError, setDesktopNoticeError] = useState<string | null>(null);
  const [obsUrl, setObsUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/?view=alerts`;
  });
  const [copiedObsUrl, setCopiedObsUrl] = useState(false);
  const tr = getTranslations(settings.language);

  useEffect(() => {
    if (!isTauriDesktop) {
      if (typeof window !== 'undefined') {
        setObsUrl(`${window.location.origin}/?view=alerts`);
      }
      return;
    }
    let cancelled = false;
    void getTauriObsOverlayUrl().then((url) => {
      if (!cancelled && url) {
        setObsUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isTauriDesktop]);

  const handleCopyObsUrl = async () => {
    if (!obsUrl) return;
    try {
      await navigator.clipboard.writeText(obsUrl);
      setCopiedObsUrl(true);
      window.setTimeout(() => setCopiedObsUrl(false), 1800);
    } catch {
      const input = document.getElementById('obs-overlay-url-input') as HTMLInputElement | null;
      input?.select();
    }
  };

  const handleOpenObsUrl = () => {
    if (!obsUrl) return;
    if (isTauriDesktop) {
      void openTauriExternalUrl(obsUrl);
      return;
    }
    window.location.href = obsUrl;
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
              {OVERLAY_DURATION_OPTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === UNLIMITED_DURATION_SECONDS
                    ? tr.overlayStudio.unlimitedOption
                    : tr.overlayStudio.secondsOption(sec)}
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

          {onClearActiveAlerts &&
            (hasActiveAlerts ||
              settings.overlay.durationSeconds === UNLIMITED_DURATION_SECONDS) && (
              <button
                type="button"
                data-testid="clear-screen-alerts-btn"
                onClick={() => void onClearActiveAlerts()}
                className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-[var(--app-border)] bg-[var(--app-inset)] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300 transition-colors"
              >
                <Trash2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{tr.overlayStudio.clearScreenAlerts}</span>
              </button>
            )}
        </div>
      </div>

      {/* OBS Momentary Notification Overlay */}
      <div className="space-y-2.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] p-3.5">
        <div>
          <h3 className="text-xs font-semibold text-slate-200">
            {tr.overlayStudio.obsAlertsHeading}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {tr.overlayStudio.obsAlertsHint}
          </p>
        </div>

        <div>
          <label
            htmlFor="obs-overlay-url-input"
            className="sr-only"
          >
            {tr.overlayStudio.obsAlertsUrlLabel}
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              id="obs-overlay-url-input"
              data-testid="obs-overlay-url-input"
              type="text"
              readOnly
              value={obsUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-[var(--app-accent-border)] focus:outline-none"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="copy-obs-overlay-url-btn"
                onClick={() => void handleCopyObsUrl()}
                disabled={!obsUrl}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-accent-text)] hover:bg-[var(--app-accent-soft-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {copiedObsUrl ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copiedObsUrl ? tr.overlayStudio.copied : tr.overlayStudio.copy}</span>
              </button>
              <button
                type="button"
                data-testid="open-obs-overlay-url-btn"
                onClick={handleOpenObsUrl}
                disabled={!obsUrl}
                aria-label={tr.overlayStudio.obsOpenPreview}
                title={tr.overlayStudio.obsOpenPreview}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[var(--app-border-strong)] hover:text-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr.overlayStudio.open}</span>
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {tr.overlayStudio.obsAlertsNote}
          </p>
        </div>
      </div>
    </section>
  );
}
