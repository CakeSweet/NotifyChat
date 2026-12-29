import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Check, Pin, Trash2 } from 'lucide-react';
import { ChatFeedPanel } from './components/ChatFeedPanel';
import { DesktopTitleBar } from './components/DesktopTitleBar';
import { OverlayRenderer } from './components/OverlayRenderer';
import {
  OverlayRepositionMode,
  type OverlayRepositionResult,
} from './components/OverlayRepositionMode';
import { OverlayStudioPanel } from './components/OverlayStudioPanel';
import { SoundAlertPanel } from './components/SoundAlertPanel';
import { ToastOverlay } from './components/ToastOverlay';
import { ObsAlertsOverlay } from './components/ObsAlertsOverlay';
import { PlatformIcon } from './components/PlatformIcon';
import { RichChatText, BitsBadge } from './components/RichChatText';
import { StreamConnectPanel } from './components/StreamConnectPanel';
import { SettingsMenu } from './components/SettingsMenu';
import { UpdateButton } from './components/UpdateButton';
import { useNotifyChatClient } from './hooks/useNotifyChatClient';
import {
  APP_THEMES,
  formatTimeLabel,
  type AppView,
  type CustomOverlayPosition,
} from './shared/chatLogic';
import { getTranslations } from './shared/i18n';
import {
  openTauriAlertHudWindow,
  openTauriExternalUrl,
  setTauriHudAlwaysOnTop,
  showTauriOverlayToast,
  startTauriOverlayReposition,
  syncTauriTrayLanguage,
  syncTauriWindowBackground,
} from './utils/tauriBridge';

const DISCORD_INVITE_URL = 'https://discord.gg/A997kr6vCd';

function parseViewFromLocation(): AppView {
  if (typeof window === 'undefined') return 'console';
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'overlay') return 'overlay';
  if (view === 'alerts') return 'alerts';
  return 'console';
}

function isToastViewFromLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'toast';
}

function isAlertsViewFromLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'alerts';
}

export default function App() {
  if (isToastViewFromLocation()) {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('toast-overlay-view');
    }
    return <ToastOverlay />;
  }
  if (isAlertsViewFromLocation()) {
    return <ObsAlertsOverlay />;
  }
  return <NotifyChatApp />;
}

function NotifyChatApp() {
  const [view, setView] = useState<AppView>(() => parseViewFromLocation());
  const [hudPinned, setHudPinned] = useState<boolean>(false);
  const [isRepositioning, setIsRepositioning] = useState<boolean>(false);
  const hudListRef = useRef<HTMLDivElement | null>(null);
  const isOverlayMode = view === 'overlay';

  const {
    messages,
    unreadCount,
    settings,
    activeAlerts,
    connectedCount,
    connectionStatus,
    twitchStatus,
    youtubeStatus,
    kickStatus,
    loading,
    audioUnlocked,
    lastAlertNotice,
    isTauriDesktop,
    enableAudio,
    previewSound,
    connectTwitch,
    disconnectTwitch,
    connectYouTube,
    disconnectYouTube,
    connectKick,
    disconnectKick,
    deleteMessage,
    clearMessages,
    markAsRead,
    triggerTestAlert,
    replayMessageAlert,
    clearActiveAlerts,
    updateSettings,
  } = useNotifyChatClient({ playAudio: true, view });

  const tr = getTranslations(settings.language);

  useEffect(() => {
    const handlePopState = () => {
      setView(parseViewFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const themeMeta =
      APP_THEMES.find((t) => t.id === settings.appTheme) ?? APP_THEMES[2];
    document.documentElement.dataset.appTheme = themeMeta.id;
    document.documentElement.lang = settings.language;
    document.documentElement.style.background = themeMeta.bgHex;
    document.body.style.background = themeMeta.bgHex;
    if (isTauriDesktop) {
      void syncTauriWindowBackground(themeMeta.bgHex);
      void syncTauriTrayLanguage(settings.language);
    }
  }, [settings.appTheme, settings.language, isTauriDesktop]);

  useEffect(() => {
    if (!isTauriDesktop || isOverlayMode) return;
    let disposed = false;
    let unlistenTray: (() => void) | undefined;
    let unlistenReposition: (() => void) | undefined;

    void (async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event');
        const cleanupTray = await listen('notifychat://minimized-to-tray', () => {
          const current = settingsRef.current;
          const currentTr = getTranslations(current.language);
          const now = Date.now();
          void showTauriOverlayToast({
            alert: {
              id: 'tray-minimized-notice',
              messageId: 'tray-minimized-notice',
              author: currentTr.tray.noticeTitle,
              text: currentTr.tray.noticeBody,
              role: 'streamer',
              tier: 'priority',
              soundId: null,
              createdAt: now,
              expiresAt: now + 4500,
              isTest: true,
            },
            config: {
              ...current.overlay,
              durationSeconds: 4.5,
              showRoleLabel: false,
              showTimestamp: false,
            },
            language: current.language,
            appTheme: current.appTheme,
          });
        });
        const cleanupReposition = await listen<
          (CustomOverlayPosition & { width?: number; scale?: number }) | null
        >('overlay-reposition-result', (event) => {
          const payload = event.payload;
          if (
            payload &&
            typeof payload.x === 'number' &&
            typeof payload.y === 'number'
          ) {
            void updateSettings({
              overlay: {
                position: 'custom',
                customPosition: { x: payload.x, y: payload.y },
                ...(typeof payload.width === 'number'
                  ? { customWidth: payload.width }
                  : {}),
                ...(typeof payload.scale === 'number'
                  ? { customScale: payload.scale }
                  : {}),
              },
            });
          }
        });
        if (disposed) {
          cleanupTray();
          cleanupReposition();
        } else {
          unlistenTray = cleanupTray;
          unlistenReposition = cleanupReposition;
        }
      } catch {
        // Ignore outside Tauri runtime
      }
    })();

    return () => {
      disposed = true;
      unlistenTray?.();
      unlistenReposition?.();
    };
  }, [isTauriDesktop, isOverlayMode, updateSettings]);

  const handleStartReposition = useCallback(() => {
    if (isTauriDesktop) {
      const current = settingsRef.current;
      void startTauriOverlayReposition({
        config: current.overlay,
        language: current.language,
        appTheme: current.appTheme,
      }).then((started) => {
        if (!started) {
          setIsRepositioning(true);
        }
      });
      return;
    }
    setIsRepositioning(true);
  }, [isTauriDesktop]);

  const handleConfirmReposition = useCallback(
    (result: OverlayRepositionResult) => {
      setIsRepositioning(false);
      void updateSettings({
        overlay: {
          position: 'custom',
          customPosition: result.position,
          customWidth: result.width,
          customScale: result.scale,
        },
      });
    },
    [updateSettings]
  );

  const handleCancelReposition = useCallback(() => {
    setIsRepositioning(false);
  }, []);

  useEffect(() => {
    let hideTimer: number | null = null;
    let isPointerHoldingScrollbar = false;

    const showScrollbar = () => {
      document.documentElement.classList.add('is-scrolling');
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      if (!isPointerHoldingScrollbar) {
        hideTimer = window.setTimeout(() => {
          document.documentElement.classList.remove('is-scrolling');
          hideTimer = null;
        }, 900);
      }
    };

    const isNearScrollableEdge = (event: PointerEvent): boolean => {
      if (window.innerWidth - event.clientX <= 16) {
        return true;
      }
      const target = event.target;
      if (target instanceof HTMLElement) {
        let el: HTMLElement | null = target;
        while (el && el !== document.documentElement) {
          if (el.scrollHeight > el.clientHeight + 1) {
            const rect = el.getBoundingClientRect();
            if (rect.right - event.clientX <= 16 && event.clientX <= rect.right + 2) {
              return true;
            }
          }
          el = el.parentElement;
        }
      }
      return false;
    };

    const handleScrollOrWheel = () => {
      showScrollbar();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (isPointerHoldingScrollbar || isNearScrollableEdge(event)) {
        showScrollbar();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (isNearScrollableEdge(event)) {
        isPointerHoldingScrollbar = true;
        showScrollbar();
      }
    };

    const handlePointerUp = () => {
      if (!isPointerHoldingScrollbar) return;
      isPointerHoldingScrollbar = false;
      showScrollbar();
    };

    window.addEventListener('scroll', handleScrollOrWheel, {
      capture: true,
      passive: true,
    });
    window.addEventListener('wheel', handleScrollOrWheel, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });

    return () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
      }
      document.documentElement.classList.remove('is-scrolling');
      window.removeEventListener('scroll', handleScrollOrWheel, true);
      window.removeEventListener('wheel', handleScrollOrWheel);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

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

  const prevHudCountRef = useRef(0);
  useEffect(() => {
    const el = hudListRef.current;
    const prevCount = prevHudCountRef.current;
    prevHudCountRef.current = messages.length;
    if (!isOverlayMode || !el || messages.length <= prevCount) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (prevCount === 0 || distanceFromBottom < 120) {
      el.scrollTop = el.scrollHeight;
    }
  }, [isOverlayMode, messages.length]);

  if (isOverlayMode) {
    return (
      <main
        data-testid="standalone-overlay-root"
        className={`relative h-screen w-full overflow-hidden bg-[var(--app-bg)] text-slate-100 flex flex-col ${
          isTauriDesktop ? 'ring-1 ring-inset ring-[var(--app-border)]' : ''
        }`}
      >
        {isTauriDesktop && (
          <DesktopTitleBar
            title={tr.hud.title}
            language={settings.language}
          />
        )}
        <div className="z-40 shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-toolbar)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-display font-semibold text-slate-100">
              {tr.hud.title}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-300">
              {twitchStatus.state === 'connected' ||
              youtubeStatus.state === 'connected' ||
              kickStatus.state === 'connected'
                ? [
                    twitchStatus.state === 'connected' ? `#${twitchStatus.channel}` : '',
                    youtubeStatus.state === 'connected'
                      ? `YT: ${youtubeStatus.channelTitle || youtubeStatus.input}`
                      : '',
                    kickStatus.state === 'connected'
                      ? `Kick: ${kickStatus.channel || kickStatus.input}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : twitchStatus.state === 'connecting'
                  ? tr.hud.connectingTo(twitchStatus.channel)
                  : tr.hud.twitchDisconnected}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-400 tabular-nums">
              {messages.length}{' '}
              {messages.length === 1 ? tr.feed.messageSingular : tr.feed.messagePlural}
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
            {!isTauriDesktop && (
              <button
                type="button"
                onClick={() => navigateToView('console')}
                className="rounded-md border border-[var(--app-border-strong)] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-400 hover:text-white whitespace-nowrap shrink-0"
              >
                {tr.hud.backToConsole}
              </button>
            )}
          </div>
        </div>

        <div className="relative flex-1 min-h-0 flex flex-col">
          {messages.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="max-w-sm text-center">
                <p className="font-display text-base font-medium text-slate-200">
                  {twitchStatus.state === 'connected' ||
                  youtubeStatus.state === 'connected' ||
                  kickStatus.state === 'connected'
                    ? tr.feed.heading
                    : tr.hud.waitingForConnection}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  {tr.hud.waitingHint}
                </p>
              </div>
            </div>
          ) : (
            <div
              ref={hudListRef}
              data-testid="hud-chat-history"
              className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--app-border)]"
            >
              {messages.map((msg) => {
                const isPriority = msg.tier === 'priority';
                const isUnread = !msg.read;
                return (
                  <div
                    key={msg.id}
                    data-testid="hud-message-row"
                    data-unread={isUnread ? 'true' : 'false'}
                    className="chat-row-opt group flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--app-row-hover)]"
                    style={
                      isUnread
                        ? { backgroundColor: 'var(--app-unread-bg)' }
                        : undefined
                    }
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <PlatformIcon
                          platform={msg.platform ?? 'twitch'}
                          className="h-3.5 w-3.5"
                        />
                        <span className="font-display text-sm font-semibold text-slate-100">
                          {msg.author}
                        </span>
                        <span className="text-xs text-slate-400">
                          {tr.feed.roles[msg.role]}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span>{formatTimeLabel(msg.timestamp)}</span>
                        </span>
                        {isUnread && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 whitespace-nowrap">
                            <span className="text-slate-600" aria-hidden="true">
                              ·
                            </span>
                            <span>{tr.feed.unreadBadge}</span>
                          </span>
                        )}
                        {isPriority && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--app-accent-text)] whitespace-nowrap">
                            <span className="text-slate-600" aria-hidden="true">
                              ·
                            </span>
                            <span>{tr.feed.priorityBadge}</span>
                          </span>
                        )}
                        {(msg.bits ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <span className="text-slate-600" aria-hidden="true">
                              ·
                            </span>
                            <BitsBadge
                              bits={msg.bits!}
                              label={tr.feed.bitsBadge(msg.bits!)}
                            />
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm leading-snug text-slate-200 break-words">
                        <RichChatText
                          text={msg.text}
                          emotes={msg.emotes}
                          bits={msg.bits}
                          emoteSize={22}
                        />
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isUnread && (
                        <button
                          type="button"
                          onClick={() => void markAsRead(msg.id)}
                          aria-label={tr.feed.markReadAria(msg.author)}
                          title={tr.feed.markReadTitle}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-400 hover:bg-[var(--app-inset)] hover:text-emerald-300 transition-colors"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void replayMessageAlert(msg.id)}
                        aria-label={tr.feed.replayAria(msg.author)}
                        title={tr.feed.replayTitle}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--app-inset)] hover:text-[var(--app-accent-text)] transition-colors"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMessage(msg.id)}
                        aria-label={tr.feed.deleteAria(msg.author)}
                        title={tr.feed.deleteTitle}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--app-inset)] hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeAlerts.length > 0 && (
            <OverlayRenderer
              alerts={activeAlerts}
              config={settings.overlay}
              language={settings.language}
            />
          )}
        </div>
      </main>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[var(--app-bg)] text-slate-100 ${
        isTauriDesktop ? 'ring-1 ring-inset ring-[var(--app-border)]' : ''
      }`}
    >
      {isTauriDesktop && (
        <DesktopTitleBar
          title="NotifyChat"
          language={settings.language}
        />
      )}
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

          <div className="flex flex-wrap items-center gap-2.5">
            <UpdateButton
              language={settings.language}
              enabled={isTauriDesktop}
            />

            <SettingsMenu
              language={settings.language}
              appTheme={settings.appTheme}
              isTauriDesktop={isTauriDesktop}
              onChangeLanguage={(lang) => void updateSettings({ language: lang })}
              onChangeTheme={(theme) => void updateSettings({ appTheme: theme })}
            />

            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="discord-link-button"
              title={tr.settings.discordTitle}
              aria-label={tr.settings.discordTitle}
              onClick={(e) => {
                if (isTauriDesktop) {
                  e.preventDefault();
                  void openTauriExternalUrl(DISCORD_INVITE_URL);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2 py-1.5 text-xs font-medium text-slate-400 hover:border-[#5865F2]/30 hover:bg-[#5865F2]/10 hover:text-[#a8b1ff] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0"
              >
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
              </svg>
              <span className="hidden sm:inline">{tr.settings.discordLabel}</span>
            </a>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1360px] px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5">
        <StreamConnectPanel
          twitchStatus={twitchStatus}
          youtubeStatus={youtubeStatus}
          kickStatus={kickStatus}
          language={settings.language}
          onConnectTwitch={connectTwitch}
          onDisconnectTwitch={disconnectTwitch}
          onConnectYouTube={connectYouTube}
          onDisconnectYouTube={disconnectYouTube}
          onConnectKick={connectKick}
          onDisconnectKick={disconnectKick}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={`lg:col-span-7 ${isTauriDesktop ? 'lg:sticky lg:top-12' : 'lg:sticky lg:top-4'}`}>
            <ChatFeedPanel
              messages={messages}
              unreadCount={unreadCount}
              twitchStatus={twitchStatus}
              youtubeStatus={youtubeStatus}
              kickStatus={kickStatus}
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
              isTauriDesktop={isTauriDesktop}
              hasActiveAlerts={activeAlerts.length > 0}
              onUpdateOverlay={(patch) => updateSettings({ overlay: patch })}
              onUpdateSettings={updateSettings}
              onClearActiveAlerts={clearActiveAlerts}
              onStartReposition={handleStartReposition}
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

      {!isTauriDesktop &&
        !isRepositioning &&
        settings.overlay.showOnConsoleScreen &&
        activeAlerts.length > 0 && (
          <OverlayRenderer
            alerts={activeAlerts}
            config={settings.overlay}
            language={settings.language}
            fixed
          />
        )}

      {isRepositioning && (
        <OverlayRepositionMode
          config={settings.overlay}
          language={settings.language}
          onConfirm={handleConfirmReposition}
          onCancel={handleCancelReposition}
        />
      )}
    </div>
  );
}
