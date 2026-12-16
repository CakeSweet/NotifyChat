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

const POSITION_OPTIONS: Array<{ value: OverlayPosition; label: string }> = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
];

const THEME_OPTIONS: Array<{ value: OverlayTheme; label: string }> = [
  { value: 'studio-dark', label: 'Match Program Theme' },
  { value: 'frosted-glass', label: 'Soft Glass' },
  { value: 'high-contrast', label: 'High Contrast' },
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
      setDesktopNoticeError('Desktop notifications are not supported in this browser.');
      return;
    }
    if (Notification.permission === 'granted') {
      await onUpdateSettings({ desktopNotifications: true });
      return;
    }
    if (Notification.permission === 'denied') {
      setDesktopNoticeError('Notifications are blocked in your browser site settings.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await onUpdateSettings({ desktopNotifications: true });
    } else {
      setDesktopNoticeError('Permission was not granted for desktop popups.');
    }
  };

  return (
    <section
      aria-labelledby="overlay-studio-heading"
      className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 sm:p-5 space-y-4"
    >
      <div>
        <h2 id="overlay-studio-heading" className="font-display text-base font-semibold text-slate-50">
          Streamer Screen Alerts
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Visual popups just for you—on this screen or a dedicated second-monitor Alert HUD.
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
              Monitor idle — incoming Twitch messages pop up here
            </p>
            <button
              type="button"
              onClick={() => void onTriggerTestAlert()}
              className="mt-2.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] transition-colors"
            >
              Preview Test Alert
            </button>
          </div>
        )}

        <OverlayRenderer alerts={activeAlerts} config={settings.overlay} compact />
      </div>

      {/* Streamer Attention Settings */}
      <div className="space-y-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] p-3.5">
        <span className="block text-xs font-medium text-slate-300">
          Streamer Attention Cues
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
            Show floating alert popups on this Console screen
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
            Flash window title when Twitch messages are unread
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
            Show OS desktop notification popups while gaming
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
                Second-Monitor Alert HUD Window
              </span>
              <span className="block text-[11px] text-slate-400">
                Runs locally inside the desktop app—no external URL or server needed.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAlertHud}
              aria-label="Open Alert HUD view"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 py-2 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open HUD Window</span>
            </button>
          </div>
        ) : (
          <>
            <label htmlFor="streamer-hud-url" className="block text-xs font-medium text-slate-400 mb-1">
              Second-Monitor Alert HUD URL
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
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenAlertHud}
                aria-label="Open Alert HUD view"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-inset)] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[var(--app-accent-border)] hover:text-[var(--app-accent-text)] whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Overlay Layout & Appearance Controls */}
      <div className="space-y-4 border-t border-[var(--app-border)] pt-4">
        <div>
          <span className="block text-xs font-medium text-slate-400 mb-1.5">
            Alert Corner Position
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {POSITION_OPTIONS.map((pos) => {
              const active = settings.overlay.position === pos.value;
              return (
                <button
                  key={pos.value}
                  type="button"
                  onClick={() => void onUpdateOverlay({ position: pos.value })}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                      : 'border-[var(--app-border)] bg-[var(--app-inset)] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pos.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="overlay-theme-select" className="block text-xs font-medium text-slate-400 mb-1">
              Card Theme
            </label>
            <select
              id="overlay-theme-select"
              value={settings.overlay.theme}
              onChange={(e) =>
                void onUpdateOverlay({ theme: e.target.value as OverlayTheme })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              {THEME_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="overlay-duration-select" className="block text-xs font-medium text-slate-400 mb-1">
              Display Duration
            </label>
            <select
              id="overlay-duration-select"
              value={settings.overlay.durationSeconds}
              onChange={(e) =>
                void onUpdateOverlay({ durationSeconds: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 font-mono tabular-nums focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              <option value={3}>3 seconds</option>
              <option value={6}>6 seconds</option>
              <option value={8}>8 seconds</option>
              <option value={12}>12 seconds</option>
              <option value={15}>15 seconds</option>
            </select>
          </div>

          <div>
            <label htmlFor="overlay-max-select" className="block text-xs font-medium text-slate-400 mb-1">
              Max Stacked Alerts
            </label>
            <select
              id="overlay-max-select"
              value={settings.overlay.maxVisible}
              onChange={(e) =>
                void onUpdateOverlay({ maxVisible: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-3 py-2 text-sm text-slate-100 font-mono tabular-nums focus:border-[var(--app-accent-border)] focus:outline-none"
            >
              <option value={1}>1 alert</option>
              <option value={2}>2 alerts</option>
              <option value={3}>3 alerts</option>
              <option value={4}>4 alerts</option>
              <option value={5}>5 alerts</option>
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
            <span className="text-xs text-slate-300">Show Twitch badge</span>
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
            <span className="text-xs text-slate-300">Show timestamp</span>
          </label>
        </div>
      </div>
    </section>
  );
}
