import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const execFileAsync = promisify(execFile);
const KICK_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
import {
  DEFAULT_SETTINGS,
  INITIAL_SEED_MESSAGES,
  computeAlertExpiresAt,
  markMessagesRead,
  mergeAlertSettings,
  resolveSoundSelection,
  shouldTriggerAlert,
  validateChatMessageInput,
  type AlertSettings,
  type AlertSettingsPatch,
  type AlertTier,
  type ChatMessage,
  type ChatRole,
  type CustomSound,
  type OverlayAlertItem,
  type WsClientEvent,
  type WsServerEvent,
} from './src/shared/chatLogic.ts';
import {
  normalizeTwitchChannel,
  parseTwitchIrcLine,
  type TwitchStatus,
} from './src/shared/twitchIrc.ts';
import { getTranslations } from './src/shared/i18n.ts';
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
} from './src/shared/sevenTvEmotes.ts';
import {
  sanitizeBits,
  sanitizeEmoteSpans,
  type TwitchEmoteSpan,
} from './src/shared/twitchEmotes.ts';
import {
  extractLiveChatBootstrap,
  extractVideoInfoFromHtml,
  isAllowedYouTubeApiKey,
  isAllowedYouTubePageUrl,
  normalizeYouTubeTarget,
  parseLiveChatResponse,
  type YouTubeStatus,
} from './src/shared/youtubeLive.ts';
import {
  buildKickChannelApiUrl,
  extractKickChatroomId,
  extractKickRealtimeToken,
  KICK_REALTIME_AUTH_URL,
  KICK_REALTIME_FALLBACK_WS_URL,
  KICK_REALTIME_WS_URL,
  normalizeKickChannel,
  parseKickRealtimeFrames,
  type KickStatus,
} from './src/shared/kickLive.ts';
import type { ChatPlatform } from './src/shared/chatLogic.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(DATA_DIR, 'notifychat-state.json');
const TWITCH_IRC_WS_URL = 'wss://irc-ws.chat.twitch.tv:443';

interface PersistedState {
  messages: ChatMessage[];
  settings: AlertSettings;
  twitchChannel: string;
  youtubeInput: string;
  kickInput: string;
}

function sanitizeCustomSounds(sounds: unknown): CustomSound[] {
  if (!Array.isArray(sounds)) {
    return [];
  }
  const valid: CustomSound[] = [];
  for (const item of sounds.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const name = typeof record.name === 'string' ? record.name.trim().slice(0, 48) : '';
    const dataUrl = typeof record.dataUrl === 'string' ? record.dataUrl : '';
    const sizeBytes = typeof record.sizeBytes === 'number' ? record.sizeBytes : dataUrl.length;
    const createdAt = typeof record.createdAt === 'number' ? record.createdAt : Date.now();
    if (!id || !name || !dataUrl.startsWith('data:audio/') || dataUrl.length > 2_500_000) {
      continue;
    }
    valid.push({ id, name, dataUrl, sizeBytes, createdAt });
  }
  return valid;
}

function loadState(): PersistedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const messages = Array.isArray(parsed.messages)
        ? parsed.messages.slice(-200).map((m) => ({
            ...m,
            read: typeof m.read === 'boolean' ? m.read : true,
          }))
        : INITIAL_SEED_MESSAGES;
      const settings = parsed.settings
        ? mergeAlertSettings(DEFAULT_SETTINGS, {
            ...parsed.settings,
            customSounds: sanitizeCustomSounds(parsed.settings.customSounds),
          })
        : DEFAULT_SETTINGS;
      const twitchChannel = typeof parsed.twitchChannel === 'string' ? parsed.twitchChannel : '';
      const youtubeInput = typeof parsed.youtubeInput === 'string' ? parsed.youtubeInput : '';
      const kickInput = typeof parsed.kickInput === 'string' ? parsed.kickInput : '';
      return { messages, settings, twitchChannel, youtubeInput, kickInput };
    }
  } catch (err) {
    console.warn('Failed to load persisted state, starting fresh:', err);
  }
  return {
    messages: [...INITIAL_SEED_MESSAGES],
    settings: { ...DEFAULT_SETTINGS, overlay: { ...DEFAULT_SETTINGS.overlay } },
    twitchChannel: '',
    youtubeInput: '',
    kickInput: '',
  };
}

let state: PersistedState = loadState();
let lastAlertAt = 0;

function persistState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8');
  } catch (err) {
    console.warn('Failed to persist state:', err);
  }
}

function normalizeRole(role: unknown): ChatRole {
  if (role === 'moderator' || role === 'subscriber' || role === 'streamer' || role === 'viewer') {
    return role;
  }
  return 'viewer';
}

function normalizeTier(tier: unknown): AlertTier {
  return tier === 'priority' ? 'priority' : 'standard';
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 4 * 1024 * 1024,
  });

  let twitchSocket: WebSocket | null = null;
  let twitchReconnectTimer: ReturnType<typeof setTimeout> | null = null;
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

  const rebuildSevenTvMap = (): void => {
    sevenTvEmoteMap = buildSevenTvEmoteMap(sevenTvGlobalEmotes, sevenTvChannelEmotes);
  };

  const ensureSevenTvGlobalEmotes = (): void => {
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

  const ensureSevenTvChannelEmotes = (roomId: string | null | undefined): void => {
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

  let youtubePollTimer: ReturnType<typeof setTimeout> | null = null;
  let youtubeRunToken = 0;
  let youtubeSeenIds = new Set<string>();
  let youtubeStatus: YouTubeStatus = {
    state: 'disconnected',
    input: state.youtubeInput,
    channelTitle: '',
    videoId: '',
  };

  let kickSocket: WebSocket | null = null;
  let kickReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let kickRunToken = 0;
  const kickSeenIds = new Set<string>();
  let kickStatus: KickStatus = {
    state: 'disconnected',
    input: state.kickInput,
    channel: '',
    chatroomId: '',
  };

  const broadcast = (event: WsServerEvent): void => {
    const payload = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  const setTwitchStatus = (next: TwitchStatus): void => {
    twitchStatus = next;
    broadcast({ type: 'twitch:status', status: twitchStatus });
  };

  const setYouTubeStatus = (next: YouTubeStatus): void => {
    youtubeStatus = next;
    broadcast({ type: 'youtube:status', status: youtubeStatus });
  };

  const setKickStatus = (next: KickStatus): void => {
    kickStatus = next;
    broadcast({ type: 'kick:status', status: kickStatus });
  };

  const broadcastPresence = (): void => {
    broadcast({
      type: 'presence:count',
      connectedCount: wss.clients.size,
    });
  };

  const normalizePlatform = (raw: unknown): ChatPlatform =>
    raw === 'youtube' ? 'youtube' : raw === 'kick' ? 'kick' : 'twitch';

  const createAndBroadcastMessage = (
    authorRaw: string,
    textRaw: string,
    roleRaw?: unknown,
    tierRaw?: unknown,
    emotesRaw?: unknown,
    bitsRaw?: unknown,
    platformRaw?: unknown
  ): { ok: true; message: ChatMessage; alert: OverlayAlertItem | null } | { ok: false; error: string } => {
    const validation = validateChatMessageInput(authorRaw, textRaw);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }

    const now = Date.now();
    const role = normalizeRole(roleRaw);
    const platform = normalizePlatform(platformRaw);
    const bits = sanitizeBits(bitsRaw);
    const emotes: TwitchEmoteSpan[] = sanitizeEmoteSpans(emotesRaw);
    const tier = normalizeTier(tierRaw ?? (bits > 0 ? 'priority' : 'standard'));
    const alertDecision = shouldTriggerAlert(
      { text: validation.text, tier, role },
      state.settings,
      lastAlertAt,
      now
    );

    const message: ChatMessage = {
      id: crypto.randomUUID(),
      author: validation.author,
      text: validation.text,
      role,
      tier,
      timestamp: now,
      soundIdUsed: alertDecision.soundId,
      read: false,
      platform,
    };
    if (emotes.length > 0) {
      message.emotes = emotes;
    }
    if (bits > 0) {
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
        expiresAt: computeAlertExpiresAt(now, state.settings.overlay.durationSeconds),
        platform,
      };
      if (message.emotes) {
        alert.emotes = message.emotes;
      }
      if (message.bits) {
        alert.bits = message.bits;
      }
    }

    persistState();
    broadcast({ type: 'chat:message', message, alert });
    return { ok: true, message, alert };
  };

  const disconnectTwitch = (clearChannel = true): void => {
    if (twitchReconnectTimer) {
      clearTimeout(twitchReconnectTimer);
      twitchReconnectTimer = null;
    }
    if (twitchSocket) {
      twitchSocket.removeAllListeners();
      try {
        twitchSocket.close();
      } catch {
        // Ignore close errors
      }
      twitchSocket = null;
    }
    sevenTvGeneration += 1;
    sevenTvChannelRoomId = null;
    sevenTvChannelEmotes = [];
    rebuildSevenTvMap();
    if (clearChannel) {
      state.twitchChannel = '';
      persistState();
    }
    setTwitchStatus({ state: 'disconnected', channel: state.twitchChannel });
  };

  const connectToTwitch = (rawChannel: string): { ok: true; channel: string } | { ok: false; error: string } => {
    const normalized = normalizeTwitchChannel(rawChannel);
    if (!normalized.valid) {
      return { ok: false, error: normalized.error };
    }

    const channel = normalized.channel;
    disconnectTwitch(false);
    ensureSevenTvGlobalEmotes();

    state.twitchChannel = channel;
    persistState();
    setTwitchStatus({ state: 'connecting', channel });

    const ws = new WebSocket(TWITCH_IRC_WS_URL);
    twitchSocket = ws;
    let lineBuffer = '';

    const connectionTimeout = setTimeout(() => {
      if (twitchSocket === ws && twitchStatus.state === 'connecting') {
        ws.close();
        setTwitchStatus({
          state: 'error',
          channel,
          error: 'Timed out connecting to Twitch chat. Check network access and try again.',
        });
      }
    }, 10000);

    ws.on('open', () => {
      const anonId = Math.floor(10000 + Math.random() * 89999);
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands\r\n');
      ws.send('PASS SCHMOOPIIE\r\n');
      ws.send(`NICK justinfan${anonId}\r\n`);
      ws.send(`JOIN #${channel}\r\n`);
    });

    ws.on('message', (data) => {
      lineBuffer += data.toString();
      const lines = lineBuffer.split('\r\n');
      lineBuffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        if (!rawLine) continue;
        const parsed = parseTwitchIrcLine(rawLine);

        if (parsed.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(`PONG :${parsed.target}\r\n`);
          }
        } else if (parsed.type === 'joined' && parsed.channel === channel) {
          clearTimeout(connectionTimeout);
          setTwitchStatus({ state: 'connected', channel });
        } else if (parsed.type === 'notice') {
          if (
            parsed.msgId === 'msg_channel_suspended' ||
            parsed.text.toLowerCase().includes('error')
          ) {
            clearTimeout(connectionTimeout);
            setTwitchStatus({
              state: 'error',
              channel,
              error: parsed.text || `Unable to join #${channel}.`,
            });
          }
        } else if (parsed.type === 'roomstate' && parsed.channel === channel) {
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
          createAndBroadcastMessage(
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
    });

    ws.on('error', (err) => {
      clearTimeout(connectionTimeout);
      if (twitchSocket !== ws) return;
      setTwitchStatus({
        state: 'error',
        channel,
        error: `Could not connect to Twitch chat (${err.message || 'network error'}).`,
      });
    });

    ws.on('close', () => {
      clearTimeout(connectionTimeout);
      if (twitchSocket !== ws) return;
      twitchSocket = null;
      if (state.twitchChannel === channel && twitchStatus.state === 'connected') {
        setTwitchStatus({ state: 'connecting', channel });
        twitchReconnectTimer = setTimeout(() => {
          if (state.twitchChannel === channel) {
            connectToTwitch(channel);
          }
        }, 3000);
      } else if (twitchStatus.state === 'connecting') {
        setTwitchStatus({
          state: 'error',
          channel,
          error: 'Connection to Twitch chat closed unexpectedly.',
        });
      }
    });

    return { ok: true, channel };
  };

  // Resume persisted Twitch channel if one was configured previously
  if (state.twitchChannel) {
    connectToTwitch(state.twitchChannel);
  }

  const YT_HEADERS = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
    Cookie: 'SOCS=CAI; CONSENT=YES+cb.20210328-17-p0.en+FX+999',
  };

  const disconnectYouTube = (clearInput = true): void => {
    youtubeRunToken += 1;
    if (youtubePollTimer) {
      clearTimeout(youtubePollTimer);
      youtubePollTimer = null;
    }
    youtubeSeenIds.clear();
    if (clearInput) {
      state.youtubeInput = '';
      persistState();
    }
    setYouTubeStatus({
      state: 'disconnected',
      input: state.youtubeInput,
      channelTitle: '',
      videoId: '',
    });
  };

  const connectToYouTube = (rawInput: string): { ok: true } | { ok: false; error: string } => {
    const normalized = normalizeYouTubeTarget(rawInput);
    if (normalized.valid === false) {
      return { ok: false, error: normalized.error };
    }

    disconnectYouTube(false);
    const runToken = youtubeRunToken;
    state.youtubeInput = normalized.input;
    persistState();

    setYouTubeStatus({
      state: 'connecting',
      input: normalized.input,
      channelTitle: normalized.canonicalLabel,
      videoId: normalized.directVideoId ?? '',
    });

    const isStale = () => runToken !== youtubeRunToken;

    const runConnect = async () => {
      try {
        if (!isAllowedYouTubePageUrl(normalized.pageUrl)) {
          throw new Error('Untrusted YouTube URL.');
        }

        let videoId = normalized.directVideoId ?? null;
        let channelTitle = normalized.canonicalLabel;

        const pageRes = await fetch(normalized.pageUrl, { headers: YT_HEADERS });
        if (!pageRes.ok) {
          throw new Error(`YouTube returned HTTP ${pageRes.status}.`);
        }
        const pageHtml = await pageRes.text();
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
        const chatRes = await fetch(chatPageUrl, { headers: YT_HEADERS });
        if (!chatRes.ok) {
          throw new Error(`Live chat page returned HTTP ${chatRes.status}.`);
        }
        const chatHtml = await chatRes.text();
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
            const apiUrl = `https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=${encodeURIComponent(bootstrap.apiKey)}`;
            const bodyJson = JSON.stringify({
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion: bootstrap.clientVersion,
                },
              },
              continuation,
            });
            const pollRes = await fetch(apiUrl, {
              method: 'POST',
              headers: {
                ...YT_HEADERS,
                'Content-Type': 'application/json',
                Origin: 'https://www.youtube.com',
              },
              body: bodyJson,
            });
            if (!pollRes.ok) {
              throw new Error(`HTTP ${pollRes.status}`);
            }
            const json = await pollRes.json();
            if (isStale()) return;

            consecutiveErrors = 0;
            const parsed = parseLiveChatResponse(json);
            continuation = parsed.continuation;

            for (const msg of parsed.messages) {
              if (youtubeSeenIds.has(msg.id)) continue;
              youtubeSeenIds.add(msg.id);
              if (youtubeSeenIds.size > 500) {
                const oldest = youtubeSeenIds.values().next().value;
                if (oldest) youtubeSeenIds.delete(oldest);
              }
              if (!isFirstPoll) {
                createAndBroadcastMessage(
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

            youtubePollTimer = setTimeout(() => void pollNext(), parsed.timeoutMs);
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
            youtubePollTimer = setTimeout(() => void pollNext(), 3500);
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
    };

    void runConnect();
    return { ok: true };
  };

  if (state.youtubeInput) {
    connectToYouTube(state.youtubeInput);
  }

  let kickRefreshTimer: NodeJS.Timeout | null = null;

  const clearKickTimers = (): void => {
    if (kickReconnectTimer) {
      clearTimeout(kickReconnectTimer);
      kickReconnectTimer = null;
    }
    if (kickRefreshTimer) {
      clearTimeout(kickRefreshTimer);
      kickRefreshTimer = null;
    }
  };

  const fetchKickChannelJson = async (slug: string): Promise<unknown> => {
    const url = buildKickChannelApiUrl(slug);
    const referer = `https://kick.com/${encodeURIComponent(slug)}`;

    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': KICK_USER_AGENT,
          Referer: referer,
        },
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const text = await res.text();
        if (text.includes('"chatroom"')) {
          return JSON.parse(text);
        }
      }
      if (res.status === 404) {
        throw new Error(`HTTP 404: Kick channel "${slug}" not found.`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('HTTP 404')) {
        throw err;
      }
      // Fall through to curl fallback (Cloudflare TLS fingerprint bypass)
    }

    const { stdout } = await execFileAsync(
      process.platform === 'win32' ? 'curl.exe' : 'curl',
      [
        '-sS',
        '-L',
        '--fail',
        '--max-time',
        '10',
        '-H',
        'Accept: application/json',
        '-H',
        'Accept-Language: en-US,en;q=0.9',
        '-H',
        `User-Agent: ${KICK_USER_AGENT}`,
        '-H',
        `Referer: ${referer}`,
        url,
      ],
      { timeout: 12000, maxBuffer: 5 * 1024 * 1024 }
    );
    if (!stdout || !stdout.includes('"chatroom"')) {
      throw new Error('HTTP 403: Kick blocked channel lookup.');
    }
    return JSON.parse(stdout);
  };

  const fetchKickRealtimeToken = async (clientId: string): Promise<string> => {
    const payload = JSON.stringify({ client_id: clientId });
    try {
      const res = await fetch(KICK_REALTIME_AUTH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Origin: 'https://kick.com',
          Referer: 'https://kick.com/',
          'User-Agent': KICK_USER_AGENT,
        },
        body: payload,
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const token = extractKickRealtimeToken(await res.json());
        if (token) return token;
      }
    } catch {
      // Fall through to curl fallback
    }

    const { stdout } = await execFileAsync(
      process.platform === 'win32' ? 'curl.exe' : 'curl',
      [
        '-sS',
        '--fail',
        '--max-time',
        '10',
        '-X',
        'POST',
        '-H',
        'Accept: application/json',
        '-H',
        'Content-Type: application/json',
        '-H',
        'Origin: https://kick.com',
        '-H',
        `User-Agent: ${KICK_USER_AGENT}`,
        '-d',
        payload,
        KICK_REALTIME_AUTH_URL,
      ],
      { timeout: 12000, maxBuffer: 1024 * 1024 }
    );
    const token = extractKickRealtimeToken(JSON.parse(stdout));
    if (!token) {
      throw new Error('Kick auth response missing realtime token.');
    }
    return token;
  };

  const disconnectKick = (clearInput = true): void => {
    kickRunToken += 1;
    clearKickTimers();
    if (kickSocket) {
      kickSocket.removeAllListeners();
      try {
        kickSocket.close();
      } catch {
        // Ignore close errors
      }
      kickSocket = null;
    }
    kickSeenIds.clear();
    if (clearInput) {
      state.kickInput = '';
      persistState();
    }
    setKickStatus({
      state: 'disconnected',
      input: state.kickInput,
      channel: '',
      chatroomId: '',
    });
  };

  const connectToKick = (rawInput: string): { ok: true } | { ok: false; error: string } => {
    const normalized = normalizeKickChannel(rawInput);
    if (normalized.valid === false) {
      return { ok: false, error: normalized.error };
    }

    disconnectKick(false);
    const runToken = kickRunToken;
    state.kickInput = normalized.input;
    persistState();

    setKickStatus({
      state: 'connecting',
      input: normalized.input,
      channel: normalized.slug || `chatroom ${normalized.directChatroomId ?? ''}`,
      chatroomId: normalized.directChatroomId ?? '',
    });

    const isStale = () => runToken !== kickRunToken;
    const clientId = crypto.randomUUID();
    const endpoints = [KICK_REALTIME_WS_URL, KICK_REALTIME_FALLBACK_WS_URL];
    let endpointIdx = 0;
    let consecutiveFailures = 0;

    const scheduleReconnect = (
      chatroomId: string,
      channelLabel: string,
      delayMs = 3500
    ): void => {
      if (isStale() || consecutiveFailures >= 5) return;
      clearKickTimers();
      kickReconnectTimer = setTimeout(() => {
        if (!isStale() && state.kickInput === normalized.input) {
          void openCentrifugoSocket(chatroomId, channelLabel);
        }
      }, delayMs);
    };

    const openCentrifugoSocket = async (
      chatroomId: string,
      channelLabel: string
    ): Promise<void> => {
      if (isStale()) return;

      let token: string;
      try {
        token = await fetchKickRealtimeToken(clientId);
      } catch (err) {
        if (isStale()) return;
        consecutiveFailures += 1;
        const tr = getTranslations(state.settings.language);
        setKickStatus({
          state: 'error',
          input: normalized.input,
          channel: channelLabel,
          chatroomId,
          error: err instanceof Error ? err.message : tr.kick.connectFailedError,
        });
        scheduleReconnect(chatroomId, channelLabel, 4000);
        return;
      }

      if (isStale()) return;

      const wsUrl = endpoints[endpointIdx % endpoints.length];
      endpointIdx = (endpointIdx + 1) % endpoints.length;
      const ws = new WebSocket(wsUrl, {
        headers: {
          Origin: 'https://kick.com',
          'User-Agent': KICK_USER_AGENT,
        },
      });
      kickSocket = ws;
      const targetChannel = `chatrooms.${chatroomId}.v2`;
      let nextCmdId = 3;
      let handshakeDone = false;

      const connectionTimeout = setTimeout(() => {
        if (kickSocket === ws && !isStale() && !handshakeDone) {
          try {
            ws.close();
          } catch {
            // Ignore close errors
          }
          consecutiveFailures += 1;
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

      const scheduleTokenRefresh = (ttlSeconds: number) => {
        if (kickRefreshTimer) {
          clearTimeout(kickRefreshTimer);
          kickRefreshTimer = null;
        }
        const waitMs = Math.max(60, ttlSeconds - 120) * 1000;
        kickRefreshTimer = setTimeout(async () => {
          if (isStale() || kickSocket !== ws || ws.readyState !== WebSocket.OPEN) return;
          try {
            const refreshed = await fetchKickRealtimeToken(clientId);
            if (!isStale() && kickSocket === ws && ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({ id: nextCmdId++, refresh: { token: refreshed } })
              );
              scheduleTokenRefresh(2400);
            }
          } catch {
            scheduleTokenRefresh(180);
          }
        }, waitMs);
      };

      ws.on('open', () => {
        if (isStale() || kickSocket !== ws) return;
        ws.send(
          JSON.stringify({ id: 1, connect: { token, name: 'js' } })
        );
      });

      ws.on('message', (rawData) => {
        if (isStale() || kickSocket !== ws) return;
        const rawText = rawData.toString();

        // Check connect ack TTL before dispatching parsed frames
        for (const line of rawText.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === '{}') continue;
          try {
            const obj = JSON.parse(trimmed) as Record<string, unknown>;
            if (obj.id === 1 && obj.connect && typeof obj.connect === 'object') {
              const ttl = (obj.connect as Record<string, unknown>).ttl;
              if (typeof ttl === 'number' && ttl > 180) {
                scheduleTokenRefresh(ttl);
              }
            }
          } catch {
            // Ignore malformed lines
          }
        }

        const frames = parseKickRealtimeFrames(rawText);
        for (const parsed of frames) {
          if (parsed.type === 'connected') {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  id: 2,
                  subscribe: { channel: targetChannel },
                })
              );
            }
          } else if (parsed.type === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send('{}');
            }
          } else if (parsed.type === 'subscribed') {
            handshakeDone = true;
            consecutiveFailures = 0;
            clearTimeout(connectionTimeout);
            setKickStatus({
              state: 'connected',
              input: normalized.input,
              channel: channelLabel,
              chatroomId,
            });
          } else if (parsed.type === 'error') {
            clearTimeout(connectionTimeout);
            setKickStatus({
              state: 'error',
              input: normalized.input,
              channel: channelLabel,
              chatroomId,
              error: parsed.message,
            });
          } else if (parsed.type === 'message') {
            if (kickSeenIds.has(parsed.id)) continue;
            kickSeenIds.add(parsed.id);
            if (kickSeenIds.size > 500) {
              const oldest = kickSeenIds.values().next().value;
              if (oldest) kickSeenIds.delete(oldest);
            }
            createAndBroadcastMessage(
              parsed.author,
              parsed.text,
              parsed.role,
              'standard',
              parsed.emotes,
              0,
              'kick'
            );
          }
        }
      });

      ws.on('error', (err) => {
        clearTimeout(connectionTimeout);
        if (isStale() || kickSocket !== ws) return;
        consecutiveFailures += 1;
        const tr = getTranslations(state.settings.language);
        setKickStatus({
          state: 'error',
          input: normalized.input,
          channel: channelLabel,
          chatroomId,
          error: err.message || tr.kick.connectFailedError,
        });
      });

      ws.on('close', () => {
        clearTimeout(connectionTimeout);
        if (kickRefreshTimer) {
          clearTimeout(kickRefreshTimer);
          kickRefreshTimer = null;
        }
        if (isStale() || kickSocket !== ws) return;
        kickSocket = null;
        if (state.kickInput === normalized.input && handshakeDone) {
          setKickStatus({
            state: 'connecting',
            input: normalized.input,
            channel: channelLabel,
            chatroomId,
          });
          scheduleReconnect(chatroomId, channelLabel, 3500);
        } else if (state.kickInput === normalized.input && !handshakeDone) {
          consecutiveFailures += 1;
          if (consecutiveFailures < 5) {
            scheduleReconnect(chatroomId, channelLabel, 3500);
          } else {
            const tr = getTranslations(state.settings.language);
            setKickStatus({
              state: 'error',
              input: normalized.input,
              channel: channelLabel,
              chatroomId,
              error: tr.kick.connectFailedError,
            });
          }
        }
      });
    };

    if (normalized.directChatroomId) {
      void openCentrifugoSocket(
        normalized.directChatroomId,
        `chatroom ${normalized.directChatroomId}`
      );
      return { ok: true };
    }

    const runConnect = async (): Promise<void> => {
      try {
        const json = await fetchKickChannelJson(normalized.slug);
        if (isStale()) return;

        const extracted = extractKickChatroomId(json);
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

        await openCentrifugoSocket(
          extracted.chatroomId,
          extracted.channelSlug || normalized.slug
        );
      } catch (err) {
        if (isStale()) return;
        const msg = err instanceof Error ? err.message : '';
        const tr = getTranslations(state.settings.language);
        const isNotFound = msg.includes('404') || msg.includes('exit status: 22');
        const isBlocked =
          msg.includes('403') ||
          msg.toLowerCase().includes('cloudflare') ||
          msg.toLowerCase().includes('blocked');
        setKickStatus({
          state: 'error',
          input: normalized.input,
          channel: normalized.slug,
          chatroomId: '',
          error: isNotFound
            ? `Kick channel "${normalized.slug}" not found.`
            : isBlocked
              ? tr.kick.blockedError
              : msg || tr.kick.connectFailedError,
        });
      }
    };

    void runConnect();
    return { ok: true };
  };

  if (state.kickInput) {
    connectToKick(state.kickInput);
  }

  const triggerTestAlert = (authorRaw?: string, textRaw?: string, tierRaw?: unknown): OverlayAlertItem => {
    const now = Date.now();
    const tier = normalizeTier(tierRaw);
    const soundId = state.settings.soundEnabled && state.settings.masterVolume > 0
      ? resolveSoundSelection(state.settings, tier)
      : null;

    const tr = getTranslations(state.settings.language);
    const alert: OverlayAlertItem = {
      id: `test-${crypto.randomUUID()}`,
      messageId: `test-${now}`,
      author: authorRaw?.trim() || tr.alerts.testAuthor,
      text: textRaw?.trim() || tr.alerts.testMessage,
      role: 'subscriber',
      tier,
      soundId,
      createdAt: now,
      expiresAt: computeAlertExpiresAt(now, state.settings.overlay.durationSeconds),
      isTest: true,
    };

    broadcast({ type: 'alert:triggered', alert });
    return alert;
  };

  const replayMessageAlert = (messageId: string): OverlayAlertItem | null => {
    const found = state.messages.find((msg) => msg.id === messageId);
    if (!found) return null;

    const now = Date.now();
    const soundId = state.settings.soundEnabled && state.settings.masterVolume > 0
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
      expiresAt: computeAlertExpiresAt(now, state.settings.overlay.durationSeconds),
      platform: found.platform ?? 'twitch',
    };
    if (found.emotes && found.emotes.length > 0) {
      alert.emotes = found.emotes;
    }
    if (found.bits && found.bits > 0) {
      alert.bits = found.bits;
    }

    broadcast({ type: 'alert:triggered', alert });
    return alert;
  };

  const applySettingsUpdate = (patch: AlertSettingsPatch): AlertSettings => {
    const sanitizedPatch: AlertSettingsPatch = { ...patch };
    if (patch.customSounds !== undefined) {
      sanitizedPatch.customSounds = sanitizeCustomSounds(patch.customSounds);
    }
    state.settings = mergeAlertSettings(state.settings, sanitizedPatch);
    persistState();
    broadcast({ type: 'settings:updated', settings: state.settings });
    return state.settings;
  };

  wss.on('connection', (ws) => {
    const initPayload: WsServerEvent = {
      type: 'init',
      messages: state.messages,
      settings: state.settings,
      connectedCount: wss.clients.size,
      twitchStatus,
      youtubeStatus,
      kickStatus,
    };
    ws.send(JSON.stringify(initPayload));
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const event = JSON.parse(raw.toString()) as WsClientEvent;
        if (!event || typeof event !== 'object') return;

        switch (event.type) {
          case 'chat:delete': {
            if (typeof event.messageId === 'string') {
              const next = state.messages.filter((m) => m.id !== event.messageId);
              if (next.length !== state.messages.length) {
                state.messages = next;
                persistState();
                broadcast({ type: 'chat:deleted', messageId: event.messageId });
              }
            }
            break;
          }
          case 'chat:clear': {
            state.messages = [];
            persistState();
            broadcast({ type: 'chat:cleared' });
            break;
          }
          case 'chat:mark-read': {
            const targetId = typeof event.messageId === 'string' ? event.messageId : undefined;
            state.messages = markMessagesRead(state.messages, targetId);
            persistState();
            broadcast({ type: 'chat:read', messageId: targetId });
            break;
          }
          case 'alert:test': {
            triggerTestAlert(event.author, event.text, event.tier);
            break;
          }
          case 'alert:replay': {
            if (typeof event.messageId === 'string') {
              replayMessageAlert(event.messageId);
            }
            break;
          }
          case 'alerts:clear': {
            broadcast({ type: 'alerts:cleared' });
            break;
          }
          case 'settings:update': {
            if (event.settings && typeof event.settings === 'object') {
              applySettingsUpdate(event.settings);
            }
            break;
          }
          case 'twitch:connect': {
            if (typeof event.channel === 'string') {
              connectToTwitch(event.channel);
            }
            break;
          }
          case 'twitch:disconnect': {
            disconnectTwitch(true);
            break;
          }
          case 'youtube:connect': {
            if (typeof event.input === 'string') {
              connectToYouTube(event.input);
            }
            break;
          }
          case 'youtube:disconnect': {
            disconnectYouTube(true);
            break;
          }
          case 'kick:connect': {
            if (typeof event.input === 'string') {
              connectToKick(event.input);
            }
            break;
          }
          case 'kick:disconnect': {
            disconnectKick(true);
            break;
          }
        }
      } catch (err) {
        console.warn('Invalid WS message ignored:', err);
      }
    });

    ws.on('close', () => {
      broadcastPresence();
    });
  });

  // REST API routes
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, connectedCount: wss.clients.size, twitchStatus, youtubeStatus, kickStatus });
  });

  app.get('/api/state', (_req, res) => {
    res.json({
      messages: state.messages,
      settings: state.settings,
      connectedCount: wss.clients.size,
      twitchStatus,
      youtubeStatus,
      kickStatus,
    });
  });

  app.post('/api/twitch/connect', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const channelRaw = typeof body.channel === 'string' ? body.channel : '';
    const result = connectToTwitch(channelRaw);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, status: twitchStatus });
  });

  app.post('/api/twitch/disconnect', (_req, res) => {
    disconnectTwitch(true);
    res.json({ ok: true, status: twitchStatus });
  });

  app.post('/api/youtube/connect', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const inputRaw = typeof body.input === 'string' ? body.input : '';
    const result = connectToYouTube(inputRaw);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, status: youtubeStatus });
  });

  app.post('/api/youtube/disconnect', (_req, res) => {
    disconnectYouTube(true);
    res.json({ ok: true, status: youtubeStatus });
  });

  app.post('/api/kick/connect', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const inputRaw = typeof body.input === 'string' ? body.input : '';
    const result = connectToKick(inputRaw);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, status: kickStatus });
  });

  app.post('/api/kick/disconnect', (_req, res) => {
    disconnectKick(true);
    res.json({ ok: true, status: kickStatus });
  });

  app.post('/api/messages', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const result = createAndBroadcastMessage(
      typeof body?.author === 'string' ? body.author : '',
      typeof body?.text === 'string' ? body.text : '',
      body?.role,
      body?.tier,
      body?.emotes,
      body?.bits,
      body?.platform
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ message: result.message, alert: result.alert });
  });

  app.delete('/api/messages/:id', (req, res) => {
    const id = req.params.id;
    const prevLength = state.messages.length;
    state.messages = state.messages.filter((m) => m.id !== id);
    if (state.messages.length !== prevLength) {
      persistState();
      broadcast({ type: 'chat:deleted', messageId: id });
    }
    res.json({ ok: true });
  });

  app.post('/api/messages/clear', (_req, res) => {
    state.messages = [];
    persistState();
    broadcast({ type: 'chat:cleared' });
    res.json({ ok: true });
  });

  app.post('/api/messages/read', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetId = typeof body.messageId === 'string' ? body.messageId : undefined;
    state.messages = markMessagesRead(state.messages, targetId);
    persistState();
    broadcast({ type: 'chat:read', messageId: targetId });
    res.json({ ok: true });
  });

  app.post('/api/alerts/test', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const alert = triggerTestAlert(
      typeof body.author === 'string' ? body.author : undefined,
      typeof body.text === 'string' ? body.text : undefined,
      body.tier
    );
    res.json({ ok: true, alert });
  });

  app.post('/api/alerts/replay', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const messageId = typeof body.messageId === 'string' ? body.messageId : '';
    const alert = replayMessageAlert(messageId);
    if (!alert) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    res.json({ ok: true, alert });
  });

  app.post('/api/alerts/clear', (_req, res) => {
    broadcast({ type: 'alerts:cleared' });
    res.json({ ok: true });
  });

  app.put('/api/settings', (req, res) => {
    const body = (req.body ?? {}) as AlertSettingsPatch;
    const updated = applySettingsUpdate(body);
    res.json({ settings: updated });
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NotifyChat server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
