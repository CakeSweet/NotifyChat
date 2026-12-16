import { useCallback, useEffect, useState } from 'react';
import { BellRing, Pin } from 'lucide-react';
import { ChatFeedPanel } from './components/ChatFeedPanel';
import { OverlayRenderer } from './components/OverlayRenderer';
import { OverlayStudioPanel } from './components/OverlayStudioPanel';
import { SoundAlertPanel } from './components/SoundAlertPanel';
import { ToastOverlay } from './components/ToastOverlay';
import { TwitchConnectBar } from './components/TwitchConnectBar';
import { UpdateButton } from './components/UpdateButton';
import { useCueChatClient } from './hooks/useCueChatClient';
import {
  APP_LANGUAGES,
  APP_THEMES,
  type AppLanguage,
  type AppTheme,
  type AppView,
} from './shared/chatLogic';
import { getTranslations } from './shared/i18n';
import {
  openTauriAlertHudWindow,
  setTauriHudAlwaysOnTop,
} from './utils/tauriBridge';

function parseViewFromLocation(): AppView {
  if (typeof window === 'undefined') return 'console';
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'overlay' ? 'overlay' : 'console';
}

function isToastViewFromLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'toast';
}

export default function App() {
  if (isToastViewFromLocation()) {
    return <ToastOverlay />;
  }
  return <NotifyChatApp />;
}

function NotifyChatApp() {
  const [view, setView] = useState<AppView>(() => parseViewFromLocation());
  const [hudPinned, setHudPinned] = useState<boolean>(false);
  const isOverlayMode = view === 'overlay';

  const {
    messages,
    unreadCount,
    settings,
    activeAlerts,
    connectedCount,
    connectionStatus,
    twitchStatus,
    loading,
    audioUnlocked,
    lastAlertNotice,
    isTauriDesktop,
    enableAudio,
    previewSound,
    connectTwitch,
    disconnectTwitch,
    deleteMessage,
    clearMessages,
    markAsRead,
    triggerTestAlert,
    replayMessageAlert,
    updateSettings,
  } = useCueChatClient({ playAudio: true, view });

  const tr = getTranslations(settings.language);

  useEffect(() => {
    const handlePopState = () => {
      setView(parseViewFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const themeMeta =
      APP_THEMES.find((t) => t.id === settings.appTheme) ?? APP_THEMES[2];
    document.documentElement.dataset.appTheme = themeMeta.id;
    document.documentElement.lang = settings.language;
    document.documentElement.style.background = themeMeta.bgHex;
    document.body.style.background = themeMeta.bgHex;
  }, [settings.appTheme, settings.language]);

  const navigateToView = useCallback((nextView: AppView) => {
    setView(nextView);
    const url = new URL(window.location.href);
    if (nextView === 'console') {
      url.searchParams.delete('view');
    } else {
      url.searchParams.set('view', nextView);
    }
    window.history.pushState({}, '', url.toString());
  }, []);

  const handleOpenAlertHud = useCallback(() => {
    if (isTauriDesktop) {
      void openTauriAlertHudWindow().then((opened) => {
        if (!opened) navigateToView('overlay');
      });
      return;
    }
    navigateToView('overlay');
  }, [isTauriDesktop, navigateToView]);

  const handleToggleHudPin = useCallback(() => {
    const next = !hudPinned;
    setHudPinned(next);
    void setTauriHudAlwaysOnTop(next);
  }, [hudPinned]);

  if (isOverlayMode) {
    return (
      <main
        data-testid="standalone-overlay-root"
        className="relative min-h-screen w-full overflow-hidden bg-[var(--app-bg)] text-slate-100 flex flex-col"
      >
        <div className="z-40 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-toolbar)] px-4 py-2.5">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-display font-semibold text-slate-100">
              {tr.hud.title}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-300">
              {twitchStatus.state === 'connected'
                ? `#${twitchStatus.channel}`
                : twitchStatus.state === 'connecting'
                  ? tr.hud.connectingTo(twitchStatus.channel)
                  : tr.hud.twitchDisconnected}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-400 tabular-nums">
              {unreadCount > 0 ? tr.hud.unreadCount(unreadCount) : tr.hud.allCaughtUp}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isTauriDesktop && (
              <button
                type="button"
                onClick={handleToggleHudPin}
                aria-pressed={hudPinned}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  hudPinned
                    ? 'border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                    : 'border-[var(--app-border)] text-slate-300 hover:text-white'
                }`}
              >
                <Pin className="h-3 w-3" />
                <span>{hudPinned ? tr.hud.pinnedOnTop : tr.hud.alwaysOnTop}</span>
              </button>
            )}
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAsRead()}
                className="rounded-md border border-[var(--app-accent-border)] bg-[var(--app-accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--app-accent-text)] hover:bg-[var(--app-accent-soft-hover)] whitespace-nowrap shrink-0"
              >
                {tr.hud.markAllRead}
              </button>
            )}
            {!audioUnlocked && settings.soundEnabled && (
              <button
                type="button"
                onClick={() => void enableAudio()}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap shrink-0"
              >
                {tr.hud.enableAudio}
              </button>
            )}
            <button
              type="button"
              onClick={() => void triggerTestAlert('priority')}
              className="rounded-md bg-[var(--app-accent)] px-2.5 py-1 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] whitespace-nowrap shrink-0"
            >
              {tr.hud.testAlert}
            </button>
            <button
              type="button"
              onClick={() => navigateToView('console')}
              className="rounded-md border border-[var(--app-border-strong)] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-400 hover:text-white whitespace-nowrap shrink-0"
            >
              {tr.hud.backToConsole}
            </button>
          </div>
        </div>

        <div className="relative flex-1 flex items-center justify-center p-6">
          {activeAlerts.length === 0 && (
            <div className="max-w-sm text-center">
              <p className="font-display text-base font-medium text-slate-200">
                {twitchStatus.state === 'connected'
                  ? tr.hud.listeningTo(twitchStatus.channel)
                  : tr.hud.waitingForConnection}
              </p>
              <p className="mt-1 text-sm text-slate-400">
                {tr.hud.waitingHint}
              </p>
            </div>
          )}
          <OverlayRenderer
            alerts={activeAlerts}
            config={settings.overlay}
            language={settings.language}
          />
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-slate-100">
      {/* Three-Zone Top Bar Contract */}
      <header className="border-b border-[var(--app-border)] bg-[var(--app-bg)]">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 sm:gap-8 px-3 sm:px-6 py-3">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateToView('console');
            }}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] rounded"
          >
            NotifyChat
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav aria-label="Primary" className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium">
            <button
              type="button"
              onClick={() => navigateToView('console')}
              aria-current={view === 'console' ? 'page' : undefined}
              className="py-1 text-slate-50 border-b-2 border-[var(--app-accent)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {tr.nav.console}
            </button>
            <button
              type="button"
              onClick={handleOpenAlertHud}
              className="py-1 text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {tr.nav.alertHud}
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void triggerTestAlert('priority')}
              aria-label={tr.nav.sendTestAlert}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-2.5 sm:px-4 py-2 text-xs font-semibold text-[var(--app-accent-fg)] hover:bg-[var(--app-accent-hover)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent-hover)]"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{tr.nav.sendTestAlert}</span>
              <span className="sm:hidden">{tr.nav.testShort}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Status, Theme & Language Toolbar */}
      <div className="border-b border-[var(--app-border)] bg-[var(--app-toolbar)]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionStatus === 'live'
                    ? 'bg-emerald-400'
                    : connectionStatus === 'connecting'
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                }`}
                aria-hidden="true"
              />
              <span>
                {isTauriDesktop
                  ? tr.toolbar.desktopDirectSync
                  : connectionStatus === 'live'
                    ? tr.toolbar.liveSyncConnected
                    : connectionStatus === 'connecting'
                      ? tr.toolbar.connecting
                      : tr.toolbar.reconnecting}
              </span>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="tabular-nums">
              {connectedCount}{' '}
              {connectedCount === 1
                ? tr.toolbar.windowSingular
                : tr.toolbar.windowPlural}
            </span>
            {lastAlertNotice && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-xs text-[var(--app-accent-text)] truncate max-w-xs" role="status">
                  {lastAlertNotice}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <UpdateButton
              language={settings.language}
              enabled={isTauriDesktop}
            />

            <div className="flex items-center gap-2">
              <label
                htmlFor="program-language-select"
                className="text-xs font-medium text-slate-400"
              >
                {tr.toolbar.languageLabel}
              </label>
              <select
                id="program-language-select"
                value={settings.language}
                onChange={(e) =>
                  void updateSettings({ language: e.target.value as AppLanguage })
                }
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-2.5 py-1 text-xs font-medium text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none cursor-pointer"
              >
                {APP_LANGUAGES.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="program-theme-select"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400"
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      (APP_THEMES.find((t) => t.id === settings.appTheme) ?? APP_THEMES[2]).swatchHex,
                  }}
                  aria-hidden="true"
                />
                <span>{tr.toolbar.themeLabel}</span>
              </label>
              <select
                id="program-theme-select"
                value={settings.appTheme}
                onChange={(e) =>
                  void updateSettings({ appTheme: e.target.value as AppTheme })
                }
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-inset)] px-2.5 py-1 text-xs font-medium text-slate-100 focus:border-[var(--app-accent-border)] focus:outline-none cursor-pointer"
              >
                {APP_THEMES.map((theme) => (
                  <option key={theme.id} value={theme.id}>
                    {tr.toolbar.themes[theme.id]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1360px] px-4 sm:px-6 py-6 space-y-6">
        <TwitchConnectBar
          twitchStatus={twitchStatus}
          language={settings.language}
          onConnect={connectTwitch}
          onDisconnect={disconnectTwitch}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <ChatFeedPanel
              messages={messages}
              unreadCount={unreadCount}
              twitchStatus={twitchStatus}
              loading={loading}
              language={settings.language}
              onDeleteMessage={deleteMessage}
              onClearMessages={clearMessages}
              onMarkAsRead={markAsRead}
              onReplayAlert={replayMessageAlert}
              onTriggerTestAlert={() => triggerTestAlert('priority')}
            />
          </div>

          <div className="lg:col-span-5 space-y-6">
            <OverlayStudioPanel
              settings={settings}
              activeAlerts={activeAlerts}
              isTauriDesktop={isTauriDesktop}
              onUpdateOverlay={(patch) => updateSettings({ overlay: patch })}
              onUpdateSettings={updateSettings}
              onTriggerTestAlert={() => triggerTestAlert('priority')}
              onOpenAlertHud={handleOpenAlertHud}
            />

            <SoundAlertPanel
              settings={settings}
              audioUnlocked={audioUnlocked}
              onEnableAudio={enableAudio}
              onPreviewSound={previewSound}
              onUpdateSettings={updateSettings}
            />
          </div>
        </div>
      </main>

      {settings.overlay.showOnConsoleScreen && activeAlerts.length > 0 && (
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
