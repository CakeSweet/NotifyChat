import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  countUnreadMessages,
  enqueueOverlayAlert,
  markMessagesRead,
  mergeAlertSettings,
  pruneExpiredAlerts,
  type AlertSettings,
  type AlertSettingsPatch,
  type AlertTier,
  type AppView,
  type ChatMessage,
  type OverlayAlertItem,
  type WsClientEvent,
  type WsServerEvent,
} from '../shared/chatLogic';
import type { TwitchStatus } from '../shared/twitchIrc';
import type { YouTubeStatus } from '../shared/youtubeLive';
import type { KickStatus } from '../shared/kickLive';
import { getTranslations } from '../shared/i18n';
import {
  isAudioContextRunning,
  playAlertSound,
  unlockAudioContext,
} from '../utils/soundEngine';
import {
  createStandaloneController,
  type StandaloneController,
} from '../utils/standaloneEngine';
import {
  clearTauriObsAlerts,
  clearTauriOverlayToast,
  isTauriRuntime,
  publishTauriObsAlert,
  showTauriOverlayToast,
  syncTauriObsConfig,
} from '../utils/tauriBridge';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting';
export type RuntimeTransport = 'server' | 'standalone';

export interface NotifyChatClientState {
  messages: ChatMessage[];
  unreadCount: number;
  settings: AlertSettings;
  activeAlerts: OverlayAlertItem[];
  connectedCount: number;
  connectionStatus: ConnectionStatus;
  twitchStatus: TwitchStatus;
  youtubeStatus: YouTubeStatus;
  kickStatus: KickStatus;
  loading: boolean;
  audioUnlocked: boolean;
  lastAlertNotice: string | null;
  isTauriDesktop: boolean;
  runtimeTransport: RuntimeTransport;
  enableAudio: () => Promise<boolean>;
  previewSound: (soundId: string) => Promise<void>;
  connectTwitch: (channel: string) => Promise<{ ok: boolean; error?: string }>;
  disconnectTwitch: () => Promise<void>;
  connectYouTube: (input: string) => Promise<{ ok: boolean; error?: string }>;
  disconnectYouTube: () => Promise<void>;
  connectKick: (input: string) => Promise<{ ok: boolean; error?: string }>;
  disconnectKick: () => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  clearMessages: () => Promise<void>;
  markAsRead: (messageId?: string) => Promise<void>;
  triggerTestAlert: (tier?: AlertTier) => Promise<void>;
  replayMessageAlert: (messageId: string) => Promise<void>;
  clearActiveAlerts: () => Promise<void>;
  updateSettings: (patch: AlertSettingsPatch) => Promise<void>;
}

export function useNotifyChatClient(options?: {
  playAudio?: boolean;
  view?: AppView;
}): NotifyChatClientState {
  const playAudioEnabled = options?.playAudio ?? true;
  const viewRole: AppView = options?.view ?? 'console';
  const isTauriDesktop = isTauriRuntime();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [settings, setSettings] = useState<AlertSettings>(DEFAULT_SETTINGS);
  const [activeAlerts, setActiveAlerts] = useState<OverlayAlertItem[]>([]);
  const [connectedCount, setConnectedCount] = useState<number>(1);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [twitchStatus, setTwitchStatus] = useState<TwitchStatus>({
    state: 'disconnected',
    channel: '',
  });
  const [youtubeStatus, setYouTubeStatus] = useState<YouTubeStatus>({
    state: 'disconnected',
    input: '',
    channelTitle: '',
    videoId: '',
  });
  const [kickStatus, setKickStatus] = useState<KickStatus>({
    state: 'disconnected',
    input: '',
    channel: '',
    chatroomId: '',
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [lastAlertNotice, setLastAlertNotice] = useState<string | null>(null);
  const [runtimeTransport, setRuntimeTransport] = useState<RuntimeTransport>(
    isTauriDesktop ? 'standalone' : 'server'
  );

  const wsRef = useRef<WebSocket | null>(null);
  const standaloneRef = useRef<StandaloneController | null>(null);
  const settingsRef = useRef<AlertSettings>(settings);
  const playAudioRef = useRef<boolean>(playAudioEnabled);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    playAudioRef.current = playAudioEnabled;
  }, [playAudioEnabled]);

  const enableAudio = useCallback(async (): Promise<boolean> => {
    const unlocked = await unlockAudioContext();
    setAudioUnlocked(unlocked);
    return unlocked;
  }, []);

  useEffect(() => {
    if (!playAudioEnabled) return;
    const handleGesture = () => {
      if (!isAudioContextRunning()) {
        void unlockAudioContext().then((ok) => {
          if (ok) setAudioUnlocked(true);
        });
      }
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [playAudioEnabled]);

  const handleIncomingAlert = useCallback((alert: OverlayAlertItem | null) => {
    if (!alert) return;
    const currentSettings = settingsRef.current;
    const tr = getTranslations(currentSettings.language);
    setActiveAlerts((prev) =>
      enqueueOverlayAlert(prev, alert, currentSettings.overlay.maxVisible)
    );

    if (isTauriDesktop && viewRole === 'console') {
      void publishTauriObsAlert(alert);
      if (currentSettings.overlay.showOnConsoleScreen) {
        void showTauriOverlayToast({
          alert,
          config: currentSettings.overlay,
          language: currentSettings.language,
          appTheme: currentSettings.appTheme,
        });
      }
    }

    const isWindowFocused =
      typeof document !== 'undefined' &&
      typeof document.hasFocus === 'function' &&
      document.hasFocus();

    if (
      playAudioRef.current &&
      currentSettings.desktopNotifications &&
      !isWindowFocused &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        const bodyText =
          alert.bits && alert.bits > 0
            ? `[${tr.feed.bitsBadge(alert.bits)}] ${alert.text}`
            : alert.text;
        new Notification(tr.alerts.desktopTitle(alert.author), {
          body: bodyText,
          tag: alert.id,
        });
      } catch {
        // Ignore notification errors in restricted contexts
      }
    }

    if (playAudioRef.current && alert.soundId && currentSettings.soundEnabled) {
      void playAlertSound(
        alert.soundId,
        currentSettings.masterVolume,
        currentSettings.customSounds
      ).then((res) => {
        if (res.played) {
          setAudioUnlocked(true);
          setLastAlertNotice(tr.alerts.alertPlayed(alert.author));
        } else if (res.reason === 'blocked') {
          setLastAlertNotice(tr.alerts.visualOnlyBlocked);
        }
      });
    } else {
      setLastAlertNotice(tr.alerts.alertShown(alert.author));
    }
  }, [isTauriDesktop, viewRole]);

  const applyServerEvent = useCallback(
    (payload: WsServerEvent) => {
      switch (payload.type) {
        case 'init':
          setMessages(payload.messages);
          setSettings(mergeAlertSettings(DEFAULT_SETTINGS, payload.settings));
          setConnectedCount(payload.connectedCount);
          setTwitchStatus(payload.twitchStatus);
          if (payload.youtubeStatus) setYouTubeStatus(payload.youtubeStatus);
          if (payload.kickStatus) setKickStatus(payload.kickStatus);
          setLoading(false);
          break;
        case 'chat:message':
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.message.id)) {
              return prev;
            }
            return [...prev, payload.message].slice(-200);
          });
          handleIncomingAlert(payload.alert);
          break;
        case 'chat:deleted':
          setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
          break;
        case 'chat:cleared':
          setMessages([]);
          setActiveAlerts([]);
          if (isTauriDesktop && viewRole === 'console') {
            void clearTauriObsAlerts();
            void clearTauriOverlayToast();
          }
          break;
        case 'alerts:cleared':
          setActiveAlerts([]);
          if (isTauriDesktop && viewRole === 'console') {
            void clearTauriObsAlerts();
            void clearTauriOverlayToast();
          }
          break;
        case 'chat:read':
          setMessages((prev) => markMessagesRead(prev, payload.messageId));
          break;
        case 'alert:triggered':
          handleIncomingAlert(payload.alert);
          break;
        case 'settings:updated':
          setSettings(mergeAlertSettings(DEFAULT_SETTINGS, payload.settings));
          break;
        case 'presence:count':
          setConnectedCount(payload.connectedCount);
          break;
        case 'twitch:status':
          setTwitchStatus(payload.status);
          break;
        case 'youtube:status':
          setYouTubeStatus(payload.status);
          break;
        case 'kick:status':
          setKickStatus(payload.status);
          break;
      }
    },
    [handleIncomingAlert, isTauriDesktop, viewRole]
  );

  useEffect(() => {
    if (!isTauriDesktop || viewRole !== 'console' || loading) return;
    void syncTauriObsConfig(settings.overlay, settings.language, settings.appTheme);
  }, [isTauriDesktop, viewRole, loading, settings.overlay, settings.language, settings.appTheme]);

  useEffect(() => {
    if (activeAlerts.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setActiveAlerts((prev) => {
        const next = pruneExpiredAlerts(prev, now);
        return next.length === prev.length ? prev : next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [activeAlerts.length]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const startStandalone = () => {
      if (closed || standaloneRef.current) return;
      setRuntimeTransport('standalone');
      const controller = createStandaloneController(viewRole, applyServerEvent);
      standaloneRef.current = controller;
      const snap = controller.getSnapshot();
      setMessages(snap.messages);
      setSettings(mergeAlertSettings(DEFAULT_SETTINGS, snap.settings));
      setTwitchStatus(snap.twitchStatus);
      setYouTubeStatus(snap.youtubeStatus);
      setKickStatus(snap.kickStatus);
      setConnectedCount(snap.connectedCount);
      setConnectionStatus('live');
      setLoading(false);
    };

    if (isTauriDesktop) {
      startStandalone();
      return () => {
        closed = true;
        standaloneRef.current?.destroy();
        standaloneRef.current = null;
      };
    }

    const startServerMode = () => {
      if (closed) return;
      const connect = () => {
        if (closed) return;
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        const socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        socket.onopen = () => {
          attempt = 0;
          setConnectionStatus('live');
        };

        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as WsServerEvent;
            applyServerEvent(payload);
          } catch {
            // Ignore malformed frames
          }
        };

        socket.onclose = () => {
          wsRef.current = null;
          if (closed) return;
          setConnectionStatus('reconnecting');
          const delay = Math.min(5000, 600 * Math.pow(1.5, attempt));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        };

        socket.onerror = () => {
          socket.close();
        };
      };

      connect();
    };

    void fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (closed) return;
        if (!data) {
          startStandalone();
          return;
        }
        setRuntimeTransport('server');
        if (Array.isArray(data.messages)) setMessages(data.messages);
        if (data.settings) setSettings(mergeAlertSettings(DEFAULT_SETTINGS, data.settings));
        if (data.twitchStatus) setTwitchStatus(data.twitchStatus);
        if (data.youtubeStatus) setYouTubeStatus(data.youtubeStatus);
        if (data.kickStatus) setKickStatus(data.kickStatus);
        if (
          typeof data.connectedCount === 'number' &&
          data.connectedCount > 0 &&
          wsRef.current?.readyState !== WebSocket.OPEN
        ) {
          setConnectedCount(data.connectedCount);
        }
        setLoading(false);
        startServerMode();
      })
      .catch(() => {
        if (!closed) {
          startStandalone();
        }
      });

    return () => {
      closed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      wsRef.current?.close();
      standaloneRef.current?.destroy();
      standaloneRef.current = null;
    };
  }, [applyServerEvent, isTauriDesktop, viewRole]);

  const sendWsOrRest = useCallback(async (wsEvent: WsClientEvent): Promise<boolean> => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(wsEvent));
      return true;
    }
    return false;
  }, []);

  const previewSound = useCallback(async (soundId: string): Promise<void> => {
    await unlockAudioContext();
    const res = await playAlertSound(
      soundId,
      Math.max(0.15, settingsRef.current.masterVolume),
      settingsRef.current.customSounds
    );
    if (res.played) {
      setAudioUnlocked(true);
    }
  }, []);

  const connectTwitch = useCallback(
    async (channel: string): Promise<{ ok: boolean; error?: string }> => {
      if (standaloneRef.current) {
        return standaloneRef.current.connectTwitch(channel);
      }
      const response = await fetch('/api/twitch/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel }),
      });
      const data = (await response.json()) as { error?: string; status?: TwitchStatus };
      if (!response.ok) {
        return { ok: false, error: data.error ?? 'Failed to connect to Twitch channel.' };
      }
      if (data.status) {
        setTwitchStatus(data.status);
      }
      return { ok: true };
    },
    []
  );

  const disconnectTwitch = useCallback(async (): Promise<void> => {
    if (standaloneRef.current) {
      standaloneRef.current.disconnectTwitch();
      return;
    }
    const sent = await sendWsOrRest({ type: 'twitch:disconnect' });
    if (!sent) {
      await fetch('/api/twitch/disconnect', { method: 'POST' });
    }
  }, [sendWsOrRest]);

  const connectYouTube = useCallback(
    async (input: string): Promise<{ ok: boolean; error?: string }> => {
      if (standaloneRef.current) {
        return standaloneRef.current.connectYouTube(input);
      }
      const response = await fetch('/api/youtube/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      });
      const data = (await response.json()) as { error?: string; status?: YouTubeStatus };
      if (!response.ok) {
        return { ok: false, error: data.error ?? 'Failed to connect to YouTube live chat.' };
      }
      if (data.status) {
        setYouTubeStatus(data.status);
      }
      return { ok: true };
    },
    []
  );

  const disconnectYouTube = useCallback(async (): Promise<void> => {
    if (standaloneRef.current) {
      standaloneRef.current.disconnectYouTube();
      return;
    }
    const sent = await sendWsOrRest({ type: 'youtube:disconnect' });
    if (!sent) {
      await fetch('/api/youtube/disconnect', { method: 'POST' });
    }
  }, [sendWsOrRest]);

  const connectKick = useCallback(
    async (input: string): Promise<{ ok: boolean; error?: string }> => {
      if (standaloneRef.current) {
        return standaloneRef.current.connectKick(input);
      }
      const response = await fetch('/api/kick/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      });
      const data = (await response.json()) as { error?: string; status?: KickStatus };
      if (!response.ok) {
        return { ok: false, error: data.error ?? 'Failed to connect to Kick live chat.' };
      }
      if (data.status) {
        setKickStatus(data.status);
      }
      return { ok: true };
    },
    []
  );

  const disconnectKick = useCallback(async (): Promise<void> => {
    if (standaloneRef.current) {
      standaloneRef.current.disconnectKick();
      return;
    }
    const sent = await sendWsOrRest({ type: 'kick:disconnect' });
    if (!sent) {
      await fetch('/api/kick/disconnect', { method: 'POST' });
    }
  }, [sendWsOrRest]);

  const deleteMessage = useCallback(
    async (messageId: string): Promise<void> => {
      if (standaloneRef.current) {
        standaloneRef.current.deleteMessage(messageId);
        return;
      }
      const sent = await sendWsOrRest({ type: 'chat:delete', messageId });
      if (!sent) {
        await fetch(`/api/messages/${encodeURIComponent(messageId)}`, { method: 'DELETE' });
      }
    },
    [sendWsOrRest]
  );

  const clearMessages = useCallback(async (): Promise<void> => {
    if (standaloneRef.current) {
      standaloneRef.current.clearMessages();
      return;
    }
    const sent = await sendWsOrRest({ type: 'chat:clear' });
    if (!sent) {
      await fetch('/api/messages/clear', { method: 'POST' });
    }
  }, [sendWsOrRest]);

  const triggerTestAlert = useCallback(
    async (tier: AlertTier = 'priority'): Promise<void> => {
      await unlockAudioContext();
      setAudioUnlocked(isAudioContextRunning());
      if (standaloneRef.current) {
        standaloneRef.current.triggerTestAlert(tier);
        return;
      }
      const sent = await sendWsOrRest({ type: 'alert:test', tier });
      if (!sent) {
        await fetch('/api/alerts/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tier }),
        });
      }
    },
    [sendWsOrRest]
  );

  const replayMessageAlert = useCallback(
    async (messageId: string): Promise<void> => {
      await unlockAudioContext();
      setAudioUnlocked(isAudioContextRunning());
      if (standaloneRef.current) {
        standaloneRef.current.replayMessageAlert(messageId);
        return;
      }
      const sent = await sendWsOrRest({ type: 'alert:replay', messageId });
      if (!sent) {
        await fetch('/api/alerts/replay', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageId }),
        });
      }
    },
    [sendWsOrRest]
  );

  const clearActiveAlerts = useCallback(async (): Promise<void> => {
    setActiveAlerts([]);
    if (isTauriDesktop && viewRole === 'console') {
      void clearTauriObsAlerts();
      void clearTauriOverlayToast();
    }
    if (standaloneRef.current) {
      standaloneRef.current.clearAlerts();
      return;
    }
    const sent = await sendWsOrRest({ type: 'alerts:clear' });
    if (!sent) {
      await fetch('/api/alerts/clear', { method: 'POST' });
    }
  }, [isTauriDesktop, viewRole, sendWsOrRest]);

  const updateSettings = useCallback(
    async (patch: AlertSettingsPatch): Promise<void> => {
      setSettings((prev) => mergeAlertSettings(prev, patch));
      if (standaloneRef.current) {
        standaloneRef.current.updateSettings(patch);
        return;
      }
      const sent = await sendWsOrRest({ type: 'settings:update', settings: patch });
      if (!sent) {
        await fetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
      }
    },
    [sendWsOrRest]
  );

  const markAsRead = useCallback(
    async (messageId?: string): Promise<void> => {
      setMessages((prev) => markMessagesRead(prev, messageId));
      if (standaloneRef.current) {
        standaloneRef.current.markAsRead(messageId);
        return;
      }
      const sent = await sendWsOrRest({ type: 'chat:mark-read', messageId });
      if (!sent) {
        await fetch('/api/messages/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageId }),
        });
      }
    },
    [sendWsOrRest]
  );

  const unreadCount = countUnreadMessages(messages);

  useEffect(() => {
    const tr = getTranslations(settings.language);
    const defaultTitle = tr.alerts.defaultTitle;
    if (!playAudioEnabled || !settings.flashTabTitle || unreadCount === 0) {
      document.title = defaultTitle;
      return;
    }

    let toggle = false;
    document.title = tr.alerts.flashTitle(unreadCount);
    const timer = window.setInterval(() => {
      toggle = !toggle;
      document.title = toggle
        ? tr.alerts.flashTitle(unreadCount)
        : defaultTitle;
    }, 1200);

    return () => {
      window.clearInterval(timer);
      document.title = defaultTitle;
    };
  }, [playAudioEnabled, settings.flashTabTitle, settings.language, unreadCount]);

  return {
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
    runtimeTransport,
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
  };
}
