import { useEffect, useRef, useState } from 'react';
import { Settings, X } from 'lucide-react';
import {
  APP_LANGUAGES,
  APP_THEMES,
  type AppLanguage,
  type AppTheme,
} from '../shared/chatLogic';
import { getTranslations } from '../shared/i18n';
import {
  getTauriAutostartEnabled,
  setTauriAutostartEnabled,
} from '../utils/tauriBridge';

interface SettingsMenuProps {
  language: AppLanguage;
  appTheme: AppTheme;
  isTauriDesktop: boolean;
  onChangeLanguage: (language: AppLanguage) => void;
  onChangeTheme: (theme: AppTheme) => void;
}

function detectDesktopOs(): 'windows' | 'linux' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) return 'windows';
  if (ua.includes('linux')) return 'linux';
  return 'other';
}

export function SettingsMenu({
  language,
  appTheme,
  isTauriDesktop,
  onChangeLanguage,
  onChangeTheme,
}: SettingsMenuProps) {
  const tr = getTranslations(language);
  const [open, setOpen] = useState(false);
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [autostartLoading, setAutostartLoading] = useState(false);
  const [autostartError, setAutostartError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const os = detectDesktopOs();
  const showAutostart = isTauriDesktop;

  useEffect(() => {
    if (!open || !showAutostart) return;
    let cancelled = false;
    setAutostartError(null);
    void getTauriAutostartEnabled()
      .then((enabled) => {
        if (!cancelled) setAutostartEnabled(enabled);
      })
      .catch(() => {
        if (!cancelled) setAutostartEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, showAutostart]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (evt: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggleAutostart = async () => {
    if (autostartLoading) return;
    const next = !autostartEnabled;
    setAutostartLoading(true);
    setAutostartError(null);
    try {
      const updated = await setTauriAutostartEnabled(next);
      setAutostartEnabled(updated);
    } catch {
      setAutostartError(tr.settings.autostartError);
    } finally {
      setAutostartLoading(false);
    }
  };

  const activeThemeMeta =
    APP_THEMES.find((t) => t.id === appTheme) ?? APP_THEMES[2];
  const autostartLabel =
    os === 'linux' ? tr.settings.autostartLinux : tr.settings.autostartWindows;
  const autostartHint =
    os === 'linux' ? tr.settings.autostartLinuxHint : tr.settings.autostartWindowsHint;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="settings-menu-button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
          open
            ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
            : 'border-[var(--app-border)] bg-[var(--app-inset)] text-slate-200 hover:border-[var(--app-border-strong)] hover:text-white'
        }`}
      >
        <Settings className="h-3.5 w-3.5 shrink-0" />
        <span>{tr.settings.buttonLabel}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={tr.settings.heading}
          data-testid="settings-menu-popover"
          className="absolute right-0 top-full mt-2 z-50 w-72 rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface)] p-4 shadow-2xl space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-sm font-semibold text-slate-50">
              {tr.settings.heading}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={tr.windowControls.close}
              className="rounded-md p-1 text-slate-400 hover:bg-[var(--app-inset)] hover:text-slate-100 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="program-language-select"
              className="block text-xs font-medium text-slate-400"
            >
              {tr.toolbar.languageLabel}
            </label>
            <select
              id="program-language-select"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as AppLanguage)}
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none cursor-pointer"
            >
              {APP_LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="program-theme-select"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400"
            >
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activeThemeMeta.swatchHex }}
                aria-hidden="true"
              />
              <span>{tr.toolbar.themeLabel}</span>
            </label>
            <select
              id="program-theme-select"
              value={appTheme}
              onChange={(e) => onChangeTheme(e.target.value as AppTheme)}
              className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none cursor-pointer"
            >
              {APP_THEMES.map((theme) => (
                <option key={theme.id} value={theme.id}>
                  {tr.toolbar.themes[theme.id]}
                </option>
              ))}
            </select>
          </div>

          {showAutostart && (
            <div className="border-t border-[var(--app-border)] pt-3 space-y-1.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <label
                    htmlFor="settings-autostart-toggle"
                    className="block text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    {autostartLabel}
                  </label>
                  <p className="text-[11px] leading-snug text-slate-400 mt-0.5">
                    {autostartHint}
                  </p>
                </div>
                <button
                  id="settings-autostart-toggle"
                  type="button"
                  role="switch"
                  aria-checked={autostartEnabled}
                  disabled={autostartLoading}
                  onClick={() => void handleToggleAutostart()}
                  className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                    autostartEnabled
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent)]'
                      : 'border-[var(--app-border-strong)] bg-[var(--app-inset)]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                      autostartEnabled ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              {autostartError && (
                <p className="text-[11px] text-rose-400" role="alert">
                  {autostartError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
