import {
  DEFAULT_SETTINGS,
  INITIAL_SEED_MESSAGES,
  markMessagesRead,
  mergeAlertSettings,
  resolveSoundSelection,
  shouldTriggerAlert,
  validateChatMessageInput,
  type AlertSettings,
  type AlertSettingsPatch,
  type AlertTier,
  type AppView,
  type ChatMessage,
  type ChatRole,
  type CustomSound,
  type OverlayAlertItem,
  type WsClientEvent,
  type WsServerEvent,
} from '../shared/chatLogic';
import {
  normalizeTwitchChannel,
  parseTwitchIrcLine,
  type TwitchStatus,
} from '../shared/twitchIrc';
import { getTranslations } from '../shared/i18n';
import {
  buildSevenTvEmoteMap,
  buildSevenTvUserUrl,
  isValidSevenTvRoomId,
  mergeThirdPartyEmotes,
  parseSevenTvEmoteSetPayload,
  parseSevenTvUserPayload,
  SEVENTV_GLOBAL_EMOTE_SET_URL,
  type SevenTvEmote,
  type SevenTvEmoteMap,
} from '../shared/sevenTvEmotes';
import type { TwitchEmoteSpan } from '../shared/twitchEmotes';
import type { ChatPlatform } from '../shared/chatLogic';
import {
  extractLiveChatBootstrap,
  extractVideoInfoFromHtml,
  isAllowedYouTubeApiKey,
  isAllowedYouTubePageUrl,
  normalizeYouTubeTarget,
  parseLiveChatResponse,
  type YouTubeStatus,
} from '../shared/youtubeLive';
import {
  buildKickChannelApiUrl,
  extractKickChatroomId,
  KICK_PUSHER_WS_URL,
  normalizeKickChannel,
  parseKickPusherMessage,
  type KickStatus,
} from '../shared/kickLive';
import {
  fetchTauriKickChannel,
  fetchTauriYouTubeLiveChat,
  fetchTauriYouTubePage,
  isTauriRuntime,
} from './tauriBridge';

const STORAGE_KEY = 'notifychat.standalone.v1';
const CHANNEL_NAME = 'notifychat-standalone-sync';
const TWITCH_IRC_WS_URL = 'wss://irc-ws.chat.twitch.tv:443';

interface PersistedStandaloneState {
  messages: ChatMessage[];
  settings: AlertSettings;
  twitchChannel: string;
  youtubeInput: string;
  kickInput: string;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeCustomSounds(sounds: unknown): CustomSound[] {
  if (!Array.isArray(sounds)) return [];
  const valid: CustomSound[] = [];
  for (const item of sounds.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 48) : '';
    const dataUrl = typeof rec.dataUrl === 'string' ? rec.dataUrl : '';
    const sizeBytes = typeof rec.sizeBytes === 'number' ? rec.sizeBytes : dataUrl.length;
    const createdAt = typeof rec.createdAt === 'number' ? rec.createdAt : Date.now();
    if (!id || !name || !dataUrl.startsWith('data:audio/') || dataUrl.length > 2_500_000) {
      continue;
    }
    valid.push({ id, name, dataUrl, sizeBytes, createdAt });
  }
  return valid;
}

function loadStandaloneState(): PersistedStandaloneState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedStandaloneState>;
      const messages = Array.isArray(parsed.messages)
        ? parsed.messages.slice(-200).map((m) => ({
            ...m,
            read: typeof m.read === 'boolean' ? m.read : true,
          }))
        : [...INITIAL_SEED_MESSAGES];
      const settings = parsed.settings
        ? mergeAlertSettings(DEFAULT_SETTINGS, {
            ...parsed.settings,
            customSounds: sanitizeCustomSounds(parsed.settings.customSounds),
          })
        : { ...DEFAULT_SETTINGS, overlay: { ...DEFAULT_SETTINGS.overlay } };
      const twitchChannel = typeof parsed.twitchChannel === 'string' ? parsed.twitchChannel : '';
      const youtubeInput = typeof parsed.youtubeInput === 'string' ? parsed.youtubeInput : '';
      const kickInput = typeof parsed.kickInput === 'string' ? parsed.kickInput : '';
      return { messages, settings, twitchChannel, youtubeInput, kickInput };
    }
  } catch {
    // Fallback to clean state
  }
  return {
    messages: [...INITIAL_SEED_MESSAGES],
    settings: { ...DEFAULT_SETTINGS, overlay: { ...DEFAULT_SETTINGS.overlay } },
    twitchChannel: '',
    youtubeInput: '',
    kickInput: '',
  };
}

function saveStandaloneState(state: PersistedStandaloneState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export type StandaloneSyncEnvelope =
  | { kind: 'server-event'; event: WsServerEvent; senderId: string }
  | { kind: 'client-command'; event: WsClientEvent; senderId: string }
  | { kind: 'ping-presence'; senderId: string }
  | {
      kind: 'pong-presence';
      senderId: string;
      twitchStatus: TwitchStatus;
      youtubeStatus: YouTubeStatus;
      kickStatus: KickStatus;
    }
  | { kind: 'bye-presence'; senderId: string };

export interface StandaloneController {
  getSnapshot: () => {
    messages: ChatMessage[];
    settings: AlertSettings;
    twitchStatus: TwitchStatus;
    youtubeStatus: YouTubeStatus;
    kickStatus: KickStatus;
    connectedCount: number;
  };
  connectTwitch: (channelRaw: string) => { ok: boolean; error?: string };
  disconnectTwitch: () => void;
  connectYouTube: (inputRaw: string) => { ok: boolean; error?: string };
  disconnectYouTube: () => void;
  connectKick: (inputRaw: string) => { ok: boolean; error?: string };
  disconnectKick: () => void;
  deleteMessage: (messageId: string) => void;
  clearMessages: () => void;
  markAsRead: (messageId?: string) => void;
  triggerTestAlert: (tier?: AlertTier) => void;
  replayMessageAlert: (messageId: string) => void;
  updateSettings: (patch: AlertSettingsPatch) => void;
  destroy: () => void;
}

export function createStandaloneController(
  viewRole: AppView,
  onServerEvent: (event: WsServerEvent) => void
): StandaloneController {
  const instanceId = makeId();
  let state = loadStandaloneState();
  let lastAlertAt = 0;
  let twitchSocket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let connectionTimeout: number | null = null;
  let twitchStatus: TwitchStatus = {
    state: 'disconnected',
    channel: state.twitchChannel,
  };
  let sevenTvGlobalEmotes: SevenTvEmote[] = [];
  let sevenTvGlobalLoaded = false;
  let sevenTvGlobalInFlight = false;
  let sevenTvChannelEmotes: SevenTvEmote[] = [];
  let sevenTvChannelRoomId: string | null = null;
  let sevenTvGeneration = 0;
  let sevenTvEmoteMap: SevenTvEmoteMap = new Map();

  const rebuildSevenTvMap = () => {
    sevenTvEmoteMap = buildSevenTvEmoteMap(sevenTvGlobalEmotes, sevenTvChannelEmotes);
  };

  const ensureSevenTvGlobalEmotes = () => {
    if (sevenTvGlobalLoaded || sevenTvGlobalInFlight) return;
    sevenTvGlobalInFlight = true;
    void fetch(SEVENTV_GLOBAL_EMOTE_SET_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!payload) return;
        sevenTvGlobalEmotes = parseSevenTvEmoteSetPayload(payload);
        sevenTvGlobalLoaded = true;
        rebuildSevenTvMap();
      })
      .catch(() => {
        // Non-fatal: 7TV emotes are optional
      })
      .finally(() => {
        sevenTvGlobalInFlight = false;
      });
  };

  const ensureSevenTvChannelEmotes = (roomId: string | null | undefined) => {
    if (!isValidSevenTvRoomId(roomId) || sevenTvChannelRoomId === roomId) return;
    sevenTvChannelRoomId = roomId;
    const gen = ++sevenTvGeneration;
    void fetch(buildSevenTvUserUrl(roomId))
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (gen !== sevenTvGeneration) return;
        sevenTvChannelEmotes = payload ? parseSevenTvUserPayload(payload) : [];
        rebuildSevenTvMap();
      })
      .catch(() => {
        // Channel may not have a 7TV account; keep global emotes active
      });
  };

  let youtubePollTimer: number | null = null;
  let youtubeRunToken = 0;
  const youtubeSeenIds = new Set<string>();
  let youtubeStatus: YouTubeStatus = {
    state: 'disconnected',
    input: state.youtubeInput,
    channelTitle: '',
    videoId: '',
  };
  let kickSocket: WebSocket | null = null;
  let kickReconnectTimer: number | null = null;
  let kickConnectionTimeout: number | null = null;
  let kickRunToken = 0;
  const kickSeenIds = new Set<string>();
  let kickStatus: KickStatus = {
    state: 'disconnected',
    input: state.kickInput,
    channel: '',
    chatroomId: '',
  };
  const knownPeers = new Set<string>([instanceId]);

  const channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

  const emitLocalAndPeers = (event: WsServerEvent, includeSelf = true) => {
    if (includeSelf) {
      onServerEvent(event);
    }
    channel?.postMessage({
      kind: 'server-event',
      event,
      senderId: instanceId,
    } satisfies StandaloneSyncEnvelope);
  };

  const setTwitchStatus = (next: TwitchStatus) => {
    twitchStatus = next;
    emitLocalAndPeers({ type: 'twitch:status', status: twitchStatus });
  };

  const setYouTubeStatus = (next: YouTubeStatus) => {
    youtubeStatus = next;
    emitLocalAndPeers({ type: 'youtube:status', status: youtubeStatus });
  };

  const setKickStatus = (next: KickStatus) => {
    kickStatus = next;
    emitLocalAndPeers({ type: 'kick:status', status: kickStatus });
  };

  const disconnectTwitch = (clearChannel = true) => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (connectionTimeout !== null) {
      window.clearTimeout(connectionTimeout);
      connectionTimeout = null;
    }
    if (twitchSocket) {
      const old = twitchSocket;
      twitchSocket = null;
      old.onopen = null;
      old.onmessage = null;
      old.onerror = null;
      old.onclose = null;
      try {
        old.close();
      } catch {
        // Ignore close errors
      }
    }
    sevenTvGeneration += 1;
    sevenTvChannelRoomId = null;
    sevenTvChannelEmotes = [];
    rebuildSevenTvMap();
    if (clearChannel) {
      state.twitchChannel = '';
      saveStandaloneState(state);
    }
    setTwitchStatus({ state: 'disconnected', channel: state.twitchChannel });
  };

  const pushMessage = (
    authorRaw: string,
    textRaw: string,
    role: ChatRole,
    tier: AlertTier,
    emotes?: TwitchEmoteSpan[],
    bits?: number,
    platform: ChatPlatform = 'twitch'
  ) => {
    const validation = validateChatMessageInput(authorRaw, textRaw);
    if (!validation.valid) return;

    const now = Date.now();
    const alertDecision = shouldTriggerAlert(
      { text: validation.text, tier, role },
      state.settings,
      lastAlertAt,
      now
    );

    const message: ChatMessage = {
      id: makeId(),
      author: validation.author,
      text: validation.text,
      role,
      tier,
      timestamp: now,
      soundIdUsed: alertDecision.soundId,
      read: false,
      platform,
    };
    if (emotes && emotes.length > 0) {
      message.emotes = emotes;
    }
    if (bits && bits > 0) {
      message.bits = bits;
    }

    state.messages = [...state.messages, message].slice(-200);
    let alert: OverlayAlertItem | null = null;
    if (alertDecision.trigger) {
      lastAlertAt = now;
      alert = {
        id: `alert-${message.id}`,
        messageId: message.id,
        author: message.author,
        text: message.text,
        role: message.role,
        tier: message.tier,
        soundId: alertDecision.soundId,
        createdAt: now,
        expiresAt: now + state.settings.overlay.durationSeconds * 1000,
        platform,
      };
      if (message.emotes) {
        alert.emotes = message.emotes;
      }
      if (message.bits) {
        alert.bits = message.bits;
      }
    }

    saveStandaloneState(state);
    emitLocalAndPeers({ type: 'chat:message', message, alert });
  };

  const connectTwitch = (rawChannel: string): { ok: boolean; error?: string } => {
    const normalized = normalizeTwitchChannel(rawChannel);
    if (normalized.valid === false) {
      return { ok: false, error: normalized.error };
    }

    const targetChannel = normalized.channel;
    if (viewRole === 'overlay') {
      channel?.postMessage({
        kind: 'client-command',
        event: { type: 'twitch:connect', channel: targetChannel },
        senderId: instanceId,
      } satisfies StandaloneSyncEnvelope);
      return { ok: true };
    }

    disconnectTwitch(false);
    ensureSevenTvGlobalEmotes();
    state.twitchChannel = targetChannel;
    saveStandaloneState(state);
    setTwitchStatus({ state: 'connecting', channel: targetChannel });

    const ws = new WebSocket(TWITCH_IRC_WS_URL);
    twitchSocket = ws;
    let lineBuffer = '';

    connectionTimeout = window.setTimeout(() => {
      if (twitchSocket === ws && twitchStatus.state === 'connecting') {
        ws.close();
        setTwitchStatus({
          state: 'error',
          channel: targetChannel,
          error: 'Timed out connecting to Twitch chat. Check network access and try again.',
        });
      }
    }, 10000);

    ws.onopen = () => {
      const anonId = Math.floor(10000 + Math.random() * 89999);
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands\r\n');
      ws.send('PASS SCHMOOPIIE\r\n');
      ws.send(`NICK justinfan${anonId}\r\n`);
      ws.send(`JOIN #${targetChannel}\r\n`);
    };

    ws.onmessage = (evt) => {
      lineBuffer += String(evt.data);
      const lines = lineBuffer.split('\r\n');
      lineBuffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        if (!rawLine) continue;
        const parsed = parseTwitchIrcLine(rawLine);

        if (parsed.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(`PONG :${parsed.target}\r\n`);
          }
        } else if (parsed.type === 'joined' && parsed.channel === targetChannel) {
          if (connectionTimeout !== null) {
            window.clearTimeout(connectionTimeout);
            connectionTimeout = null;
          }
          setTwitchStatus({ state: 'connected', channel: targetChannel });
        } else if (parsed.type === 'notice') {
          if (
            parsed.msgId === 'msg_channel_suspended' ||
            parsed.text.toLowerCase().includes('error')
          ) {
            if (connectionTimeout !== null) {
              window.clearTimeout(connectionTimeout);
              connectionTimeout = null;
            }
            setTwitchStatus({
              state: 'error',
              channel: targetChannel,
              error: parsed.text || `Unable to join #${targetChannel}.`,
            });
          }
        } else if (parsed.type === 'roomstate' && parsed.channel === targetChannel) {
          ensureSevenTvChannelEmotes(parsed.roomId);
        } else if (parsed.type === 'privmsg') {
          if (parsed.roomId) {
            ensureSevenTvChannelEmotes(parsed.roomId);
          }
          const mergedEmotes = mergeThirdPartyEmotes(
            parsed.text,
            parsed.emotes,
            sevenTvEmoteMap
          );
          pushMessage(
            parsed.displayName,
            parsed.text,
            parsed.role,
            parsed.isHighlighted ? 'priority' : 'standard',
            mergedEmotes,
            parsed.bits,
            'twitch'
          );
        }
      }
    };

    ws.onerror = () => {
      if (connectionTimeout !== null) {
        window.clearTimeout(connectionTimeout);
        connectionTimeout = null;
      }
      if (twitchSocket !== ws) return;
      setTwitchStatus({
        state: 'error',
        channel: targetChannel,
        error: 'Could not connect to Twitch chat.',
      });
    };

    ws.onclose = () => {
      if (connectionTimeout !== null) {
        window.clearTimeout(connectionTimeout);
        connectionTimeout = null;
      }
      if (twitchSocket !== ws) return;
      twitchSocket = null;
      if (state.twitchChannel === targetChannel && twitchStatus.state === 'connected') {
        setTwitchStatus({ state: 'connecting', channel: targetChannel });
        reconnectTimer = window.setTimeout(() => {
          if (state.twitchChannel === targetChannel) {
            connectTwitch(targetChannel);
          }
        }, 3000);
      } else if (twitchStatus.state === 'connecting') {
        setTwitchStatus({
          state: 'error',
          channel: targetChannel,
          error: 'Connection to Twitch chat closed unexpectedly.',
        });
      }
    };

    return { ok: true };
  };

  const disconnectYouTube = (clearInput = true) => {
    youtubeRunToken += 1;
    if (youtubePollTimer !== null) {
      window.clearTimeout(youtubePollTimer);
      youtubePollTimer = null;
    }
    youtubeSeenIds.clear();
    if (clearInput) {
      state.youtubeInput = '';
      saveStandaloneState(state);
    }
    setYouTubeStatus({
      state: 'disconnected',
      input: state.youtubeInput,
      channelTitle: '',
      videoId: '',
    });
  };

  const connectYouTube = (rawInput: string): { ok: boolean; error?: string } => {
    const normalized = normalizeYouTubeTarget(rawInput);
    if (normalized.valid === false) {
      return { ok: false, error: normalized.error };
    }

    if (viewRole === 'overlay') {
      channel?.postMessage({
        kind: 'client-command',
        event: { type: 'youtube:connect', input: normalized.input },
        senderId: instanceId,
      } satisfies StandaloneSyncEnvelope);
      return { ok: true };
    }

    if (!isTauriRuntime()) {
      return {
        ok: false,
        error: 'YouTube live chat requires the desktop app or server mode.',
      };
    }

    disconnectYouTube(false);
    const runToken = youtubeRunToken;
    state.youtubeInput = normalized.input;
    saveStandaloneState(state);

    setYouTubeStatus({
      state: 'connecting',
      input: normalized.input,
      channelTitle: normalized.canonicalLabel,
      videoId: normalized.directVideoId ?? '',
    });

    const isStale = () => runToken !== youtubeRunToken;

    void (async () => {
      try {
        if (!isAllowedYouTubePageUrl(normalized.pageUrl)) {
          throw new Error('Untrusted YouTube URL.');
        }

        let videoId = normalized.directVideoId ?? null;
        let channelTitle = normalized.canonicalLabel;

        const pageHtml = await fetchTauriYouTubePage(normalized.pageUrl);
        if (isStale()) return;

        const info = extractVideoInfoFromHtml(pageHtml);
        if (info.channelTitle) channelTitle = info.channelTitle;
        if (!videoId) videoId = info.videoId;

        if (!videoId || (!normalized.directVideoId && !info.isLive)) {
          const tr = getTranslations(state.settings.language);
          setYouTubeStatus({
            state: 'error',
            input: normalized.input,
            channelTitle,
            videoId: '',
            error: tr.youtube.noLiveStreamError,
          });
          return;
        }

        const chatPageUrl = `https://www.youtube.com/live_chat?is_popout=1&v=${encodeURIComponent(videoId)}`;
        const chatHtml = await fetchTauriYouTubePage(chatPageUrl);
        if (isStale()) return;

        const bootstrap = extractLiveChatBootstrap(chatHtml);
        if (!bootstrap || !isAllowedYouTubeApiKey(bootstrap.apiKey)) {
          const tr = getTranslations(state.settings.language);
          setYouTubeStatus({
            state: 'error',
            input: normalized.input,
            channelTitle,
            videoId,
            error: tr.youtube.noLiveStreamError,
          });
          return;
        }

        let continuation: string | null = bootstrap.continuation;
        let isFirstPoll = true;
        let consecutiveErrors = 0;

        setYouTubeStatus({
          state: 'connected',
          input: normalized.input,
          channelTitle,
          videoId,
        });

        const pollNext = async () => {
          if (isStale() || !continuation) return;
          try {
            const bodyJson = JSON.stringify({
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion: bootstrap.clientVersion,
                },
              },
              continuation,
            });
            const rawJson = await fetchTauriYouTubeLiveChat(bootstrap.apiKey, bodyJson);
            if (isStale()) return;

            consecutiveErrors = 0;
            const parsed = parseLiveChatResponse(JSON.parse(rawJson));
            continuation = parsed.continuation;

            for (const msg of parsed.messages) {
              if (youtubeSeenIds.has(msg.id)) continue;
              youtubeSeenIds.add(msg.id);
              if (youtubeSeenIds.size > 500) {
                const oldest = youtubeSeenIds.values().next().value;
                if (oldest) youtubeSeenIds.delete(oldest);
              }
              if (!isFirstPoll) {
                pushMessage(
                  msg.author,
                  msg.text,
                  msg.role,
                  msg.tier,
                  msg.emotes,
                  0,
                  'youtube'
                );
              }
            }
            isFirstPoll = false;

            if (!continuation) {
              const tr = getTranslations(state.settings.language);
              setYouTubeStatus({
                state: 'error',
                input: normalized.input,
                channelTitle,
                videoId,
                error: tr.youtube.noLiveStreamError,
              });
              return;
            }

            youtubePollTimer = window.setTimeout(() => void pollNext(), parsed.timeoutMs);
          } catch (err) {
            if (isStale()) return;
            consecutiveErrors += 1;
            if (consecutiveErrors >= 5) {
              setYouTubeStatus({
                state: 'error',
                input: normalized.input,
                channelTitle,
                videoId,
                error: err instanceof Error ? err.message : 'YouTube chat polling failed.',
              });
              return;
            }
            youtubePollTimer = window.setTimeout(() => void pollNext(), 3500);
          }
        };

        void pollNext();
      } catch (err) {
        if (isStale()) return;
        setYouTubeStatus({
          state: 'error',
          input: normalized.input,
          channelTitle: normalized.canonicalLabel,
          videoId: normalized.directVideoId ?? '',
          error: err instanceof Error ? err.message : 'Failed to connect to YouTube live chat.',
        });
      }
    })();

    return { ok: true };
  };

  const disconnectKick = (clearInput = true) => {
    kickRunToken += 1;
    if (kickReconnectTimer !== null) {
      window.clearTimeout(kickReconnectTimer);
      kickReconnectTimer = null;
    }
    if (kickConnectionTimeout !== null) {
      window.clearTimeout(kickConnectionTimeout);
      kickConnectionTimeout = null;
    }
    if (kickSocket) {
      const old = kickSocket;
      kickSocket = null;
      old.onopen = null;
      old.onmessage = null;
      old.onerror = null;
      old.onclose = null;
      try {
        old.close();
      } catch {
        // Ignore close errors
      }
    }
    kickSeenIds.clear();
    if (clearInput) {
      state.kickInput = '';
      saveStandaloneState(state);
    }
    setKickStatus({
      state: 'disconnected',
      input: state.kickInput,
      channel: '',
      chatroomId: '',
    });
  };

  const connectKick = (rawInput: string): { ok: boolean; error?: string } => {
    const normalized = normalizeKickChannel(rawInput);
    if (normalized.valid === false) {
      return { ok: false, error: normalized.error };
    }

    if (viewRole === 'overlay') {
      channel?.postMessage({
        kind: 'client-command',
        event: { type: 'kick:connect', input: normalized.input },
        senderId: instanceId,
      } satisfies StandaloneSyncEnvelope);
      return { ok: true };
    }

    disconnectKick(false);
    const runToken = kickRunToken;
    state.kickInput = normalized.input;
    saveStandaloneState(state);

    setKickStatus({
      state: 'connecting',
      input: normalized.input,
      channel: normalized.slug || `chatroom ${normalized.directChatroomId ?? ''}`,
      chatroomId: normalized.directChatroomId ?? '',
    });

    const isStale = () => runToken !== kickRunToken;

    const openPusherSocket = (chatroomId: string, channelLabel: string) => {
      if (isStale()) return;
      const ws = new WebSocket(KICK_PUSHER_WS_URL);
      kickSocket = ws;
      const targetChannel = `chatrooms.${chatroomId}.v2`;

      kickConnectionTimeout = window.setTimeout(() => {
        if (kickSocket === ws && !isStale() && kickStatus.state === 'connecting') {
          try {
            ws.close();
          } catch {
            // Ignore close errors
          }
          const tr = getTranslations(state.settings.language);
          setKickStatus({
            state: 'error',
            input: normalized.input,
            channel: channelLabel,
            chatroomId,
            error: tr.kick.connectFailedError,
          });
        }
      }, 12000);

      ws.onmessage = (evt) => {
        if (isStale() || kickSocket !== ws) return;
        const parsed = parseKickPusherMessage(String(evt.data));
        if (parsed.type === 'connected') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                event: 'pusher:subscribe',
                data: { auth: '', channel: targetChannel },
              })
            );
          }
        } else if (parsed.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
          }
        } else if (parsed.type === 'subscribed') {
          if (kickConnectionTimeout !== null) {
            window.clearTimeout(kickConnectionTimeout);
            kickConnectionTimeout = null;
          }
          setKickStatus({
            state: 'connected',
            input: normalized.input,
            channel: channelLabel,
            chatroomId,
          });
        } else if (parsed.type === 'error') {
          if (kickConnectionTimeout !== null) {
            window.clearTimeout(kickConnectionTimeout);
            kickConnectionTimeout = null;
          }
          setKickStatus({
            state: 'error',
            input: normalized.input,
            channel: channelLabel,
            chatroomId,
            error: parsed.message,
          });
        } else if (parsed.type === 'message') {
          if (kickSeenIds.has(parsed.id)) return;
          kickSeenIds.add(parsed.id);
          if (kickSeenIds.size > 500) {
            const oldest = kickSeenIds.values().next().value;
            if (oldest) kickSeenIds.delete(oldest);
          }
          pushMessage(
            parsed.author,
            parsed.text,
            parsed.role,
            'standard',
            parsed.emotes,
            0,
            'kick'
          );
        }
      };

      ws.onerror = () => {
        if (kickConnectionTimeout !== null) {
          window.clearTimeout(kickConnectionTimeout);
          kickConnectionTimeout = null;
        }
        if (isStale() || kickSocket !== ws) return;
        const tr = getTranslations(state.settings.language);
        setKickStatus({
          state: 'error',
          input: normalized.input,
          channel: channelLabel,
          chatroomId,
          error: tr.kick.connectFailedError,
        });
      };

      ws.onclose = () => {
        if (kickConnectionTimeout !== null) {
          window.clearTimeout(kickConnectionTimeout);
          kickConnectionTimeout = null;
        }
        if (isStale() || kickSocket !== ws) return;
        kickSocket = null;
        if (state.kickInput === normalized.input && kickStatus.state === 'connected') {
          setKickStatus({
            state: 'connecting',
            input: normalized.input,
            channel: channelLabel,
            chatroomId,
          });
          kickReconnectTimer = window.setTimeout(() => {
            if (!isStale() && state.kickInput === normalized.input) {
              openPusherSocket(chatroomId, channelLabel);
            }
          }, 3500);
        } else if (kickStatus.state === 'connecting') {
          const tr = getTranslations(state.settings.language);
          setKickStatus({
            state: 'error',
            input: normalized.input,
            channel: channelLabel,
            chatroomId,
            error: tr.kick.connectFailedError,
          });
        }
      };
    };

    if (normalized.directChatroomId) {
      openPusherSocket(normalized.directChatroomId, `chatroom ${normalized.directChatroomId}`);
      return { ok: true };
    }

    void (async () => {
      try {
        let rawJson = '';
        if (isTauriRuntime()) {
          rawJson = await fetchTauriKickChannel(normalized.slug);
        } else {
          const res = await fetch(buildKickChannelApiUrl(normalized.slug), {
            headers: { Accept: 'application/json' },
          });
          if (res.status === 403) {
            const tr = getTranslations(state.settings.language);
            if (!isStale()) {
              setKickStatus({
                state: 'error',
                input: normalized.input,
                channel: normalized.slug,
                chatroomId: '',
                error: tr.kick.blockedError,
              });
            }
            return;
          }
          if (!res.ok) {
            throw new Error(`Kick returned HTTP ${res.status}.`);
          }
          rawJson = await res.text();
        }
        if (isStale()) return;

        const extracted = extractKickChatroomId(JSON.parse(rawJson));
        if (!extracted) {
          const tr = getTranslations(state.settings.language);
          setKickStatus({
            state: 'error',
            input: normalized.input,
            channel: normalized.slug,
            chatroomId: '',
            error: tr.kick.connectFailedError,
          });
          return;
        }
        openPusherSocket(extracted.chatroomId, extracted.channelSlug || normalized.slug);
      } catch (err) {
        if (isStale()) return;
        const msg = err instanceof Error ? err.message : '';
        const tr = getTranslations(state.settings.language);
        const isBlocked =
          msg.includes('403') || msg.toLowerCase().includes('cloudflare') || msg.toLowerCase().includes('blocked');
        setKickStatus({
          state: 'error',
          input: normalized.input,
          channel: normalized.slug,
          chatroomId: '',
          error: isBlocked ? tr.kick.blockedError : msg || tr.kick.connectFailedError,
        });
      }
    })();

    return { ok: true };
  };

  const deleteMessage = (messageId: string) => {
    state.messages = state.messages.filter((m) => m.id !== messageId);
    saveStandaloneState(state);
    emitLocalAndPeers({ type: 'chat:deleted', messageId });
  };

  const clearMessages = () => {
    state.messages = [];
    saveStandaloneState(state);
    emitLocalAndPeers({ type: 'chat:cleared' });
  };

  const markAsRead = (messageId?: string) => {
    state.messages = markMessagesRead(state.messages, messageId);
    saveStandaloneState(state);
    emitLocalAndPeers({ type: 'chat:read', messageId });
  };

  const triggerTestAlert = (tier: AlertTier = 'priority') => {
    const now = Date.now();
    const soundId =
      state.settings.soundEnabled && state.settings.masterVolume > 0
        ? resolveSoundSelection(state.settings, tier)
        : null;

    const tr = getTranslations(state.settings.language);
    const alert: OverlayAlertItem = {
      id: `test-${makeId()}`,
      messageId: `test-${now}`,
      author: tr.alerts.testAuthor,
      text: tr.alerts.testMessage,
      role: 'subscriber',
      tier,
      soundId,
      createdAt: now,
      expiresAt: now + state.settings.overlay.durationSeconds * 1000,
      isTest: true,
    };

    emitLocalAndPeers({ type: 'alert:triggered', alert });
  };

  const replayMessageAlert = (messageId: string) => {
    const found = state.messages.find((m) => m.id === messageId);
    if (!found) return;
    const now = Date.now();
    const soundId =
      state.settings.soundEnabled && state.settings.masterVolume > 0
        ? resolveSoundSelection(state.settings, found.tier)
        : null;

    const alert: OverlayAlertItem = {
      id: `replay-${found.id}-${now}`,
      messageId: found.id,
      author: found.author,
      text: found.text,
      role: found.role,
      tier: found.tier,
      soundId,
      createdAt: now,
      expiresAt: now + state.settings.overlay.durationSeconds * 1000,
      platform: found.platform ?? 'twitch',
    };
    if (found.emotes && found.emotes.length > 0) {
      alert.emotes = found.emotes;
    }
    if (found.bits && found.bits > 0) {
      alert.bits = found.bits;
    }

    emitLocalAndPeers({ type: 'alert:triggered', alert });
  };

  const updateSettings = (patch: AlertSettingsPatch) => {
    const sanitizedPatch: AlertSettingsPatch = { ...patch };
    if (patch.customSounds !== undefined) {
      sanitizedPatch.customSounds = sanitizeCustomSounds(patch.customSounds);
    }
    state.settings = mergeAlertSettings(state.settings, sanitizedPatch);
    saveStandaloneState(state);
    emitLocalAndPeers({ type: 'settings:updated', settings: state.settings });
  };

  if (channel) {
    channel.onmessage = (evt: MessageEvent<StandaloneSyncEnvelope>) => {
      const msg = evt.data;
      if (!msg || msg.senderId === instanceId) return;

      if (msg.kind === 'ping-presence') {
        knownPeers.add(msg.senderId);
        onServerEvent({ type: 'presence:count', connectedCount: knownPeers.size });
        channel.postMessage({
          kind: 'pong-presence',
          senderId: instanceId,
          twitchStatus,
          youtubeStatus,
          kickStatus,
        } satisfies StandaloneSyncEnvelope);
      } else if (msg.kind === 'pong-presence') {
        knownPeers.add(msg.senderId);
        onServerEvent({ type: 'presence:count', connectedCount: knownPeers.size });
        if (viewRole === 'overlay') {
          onServerEvent({ type: 'twitch:status', status: msg.twitchStatus });
          onServerEvent({ type: 'youtube:status', status: msg.youtubeStatus });
          onServerEvent({ type: 'kick:status', status: msg.kickStatus });
        }
      } else if (msg.kind === 'bye-presence') {
        if (knownPeers.delete(msg.senderId)) {
          onServerEvent({ type: 'presence:count', connectedCount: knownPeers.size });
        }
      } else if (msg.kind === 'server-event') {
        state = loadStandaloneState();
        if (msg.event.type === 'twitch:status') {
          twitchStatus = msg.event.status;
        } else if (msg.event.type === 'youtube:status') {
          youtubeStatus = msg.event.status;
        } else if (msg.event.type === 'kick:status') {
          kickStatus = msg.event.status;
        }
        onServerEvent(msg.event);
      } else if (msg.kind === 'client-command' && viewRole === 'console') {
        if (msg.event.type === 'twitch:connect') {
          connectTwitch(msg.event.channel);
        } else if (msg.event.type === 'twitch:disconnect') {
          disconnectTwitch(true);
        } else if (msg.event.type === 'youtube:connect') {
          connectYouTube(msg.event.input);
        } else if (msg.event.type === 'youtube:disconnect') {
          disconnectYouTube(true);
        } else if (msg.event.type === 'kick:connect') {
          connectKick(msg.event.input);
        } else if (msg.event.type === 'kick:disconnect') {
          disconnectKick(true);
        }
      }
    };

    channel.postMessage({
      kind: 'ping-presence',
      senderId: instanceId,
    } satisfies StandaloneSyncEnvelope);
  }

  const handleStorageSync = (evt: StorageEvent) => {
    if (evt.key !== STORAGE_KEY) return;
    state = loadStandaloneState();
    onServerEvent({
      type: 'init',
      messages: state.messages,
      settings: state.settings,
      connectedCount: knownPeers.size,
      twitchStatus,
      youtubeStatus,
      kickStatus,
    });
  };
  const sendByePresence = () => {
    channel?.postMessage({
      kind: 'bye-presence',
      senderId: instanceId,
    } satisfies StandaloneSyncEnvelope);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageSync);
    window.addEventListener('beforeunload', sendByePresence);
  }

  // Only the primary console window opens the live connections
  if (viewRole === 'console' && state.twitchChannel) {
    connectTwitch(state.twitchChannel);
  }
  if (viewRole === 'console' && state.youtubeInput && isTauriRuntime()) {
    connectYouTube(state.youtubeInput);
  }
  if (viewRole === 'console' && state.kickInput) {
    connectKick(state.kickInput);
  }

  return {
    getSnapshot: () => ({
      messages: state.messages,
      settings: state.settings,
      twitchStatus,
      youtubeStatus,
      kickStatus,
      connectedCount: knownPeers.size,
    }),
    connectTwitch: (ch) => connectTwitch(ch),
    disconnectTwitch: () => disconnectTwitch(true),
    connectYouTube: (input) => connectYouTube(input),
    disconnectYouTube: () => disconnectYouTube(true),
    connectKick: (input) => connectKick(input),
    disconnectKick: () => disconnectKick(true),
    deleteMessage,
    clearMessages,
    markAsRead,
    triggerTestAlert,
    replayMessageAlert,
    updateSettings,
    destroy: () => {
      if (viewRole === 'console') {
        disconnectTwitch(false);
        disconnectYouTube(false);
        disconnectKick(false);
      }
      sendByePresence();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageSync);
        window.removeEventListener('beforeunload', sendByePresence);
      }
      channel?.close();
    },
  };
}
