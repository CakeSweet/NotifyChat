import type { ChatRole } from './chatLogic.ts';
import { isAllowedCustomEmojiUrl, type TwitchEmoteSpan } from './twitchEmotes.ts';

export type KickConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface KickStatus {
  state: KickConnectionState;
  input: string;
  channel: string;
  chatroomId: string;
  error?: string;
}

export const KICK_REALTIME_AUTH_URL =
  'https://web.kick.com/api/v1/realtime/auth/connection';

export const KICK_REALTIME_WS_URL =
  'wss://realtime.us-east-1.platform.kick.com/connection/websocket';

export const KICK_REALTIME_FALLBACK_WS_URL =
  'wss://realtime.us-west-2.platform.kick.com/connection/websocket';

export const KICK_PUSHER_WS_URL = KICK_REALTIME_WS_URL;

const KICK_SLUG_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;
const KICK_CHATROOM_ID_PATTERN = /^\d{1,16}$/;
const KICK_EMOTE_PATTERN = /\[emote:(\d{1,20}):([^\]]{1,48})\]/g;
const MAX_KICK_EMOTES = 24;

export type NormalizedKickTarget =
  | {
      valid: true;
      input: string;
      slug: string;
      directChatroomId: string | null;
    }
  | {
      valid: false;
      error: string;
    };

export function normalizeKickChannel(raw: string): NormalizedKickTarget {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Enter a Kick channel name, URL, or chatroom ID.' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a Kick channel name, URL, or chatroom ID.' };
  }

  // Support direct numeric chatroom ID (e.g. "668" or "chatroom:668")
  const directMatch = trimmed.match(/^(?:chatroom:)?(\d{1,16})$/i);
  if (directMatch && directMatch[1]) {
    const id = directMatch[1];
    return {
      valid: true,
      input: id,
      slug: '',
      directChatroomId: id,
    };
  }

  let cleaned = trimmed;
  const urlMatch = cleaned.match(
    /(?:https?:\/\/)?(?:www\.)?kick\.com\/(?:popout\/)?([A-Za-z0-9_-]+)(?:\/chat)?/i
  );
  if (urlMatch && urlMatch[1]) {
    cleaned = urlMatch[1];
  } else {
    cleaned = cleaned.replace(/^@+/, '');
  }

  cleaned = cleaned.toLowerCase();
  if (!KICK_SLUG_PATTERN.test(cleaned)) {
    return {
      valid: false,
      error: 'Enter a valid Kick channel name, URL, or numeric chatroom ID.',
    };
  }

  return {
    valid: true,
    input: cleaned,
    slug: cleaned,
    directChatroomId: null,
  };
}

export function buildKickChannelApiUrl(slug: string): string {
  return `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
}

export function buildKickEmoteUrl(emoteId: string): string {
  return `https://files.kick.com/emotes/${encodeURIComponent(emoteId)}/fullsize`;
}

export function extractKickChatroomId(
  payload: unknown
): { chatroomId: string; channelSlug?: string } | null {
  if (!payload || typeof payload !== 'object') return null;
  const rec = payload as Record<string, unknown>;
  const chatroom = rec.chatroom;
  if (!chatroom || typeof chatroom !== 'object') return null;
  const rawId = (chatroom as Record<string, unknown>).id;
  const chatroomId =
    typeof rawId === 'number' && Number.isFinite(rawId) && rawId > 0
      ? String(Math.floor(rawId))
      : typeof rawId === 'string' && KICK_CHATROOM_ID_PATTERN.test(rawId.trim())
        ? rawId.trim()
        : '';
  if (!chatroomId) return null;

  const channelSlug =
    typeof rec.slug === 'string' && rec.slug.trim() ? rec.slug.trim() : undefined;
  return channelSlug ? { chatroomId, channelSlug } : { chatroomId };
}

export function extractKickRealtimeToken(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const rec = payload as Record<string, unknown>;
  const data = rec.data && typeof rec.data === 'object' ? (rec.data as Record<string, unknown>) : null;
  const token = typeof data?.token === 'string' ? data.token.trim() : typeof rec.token === 'string' ? rec.token.trim() : '';
  return token.length > 20 ? token : null;
}

export function parseKickEmotesAndText(rawContent: string): {
  text: string;
  emotes: TwitchEmoteSpan[];
} {
  if (!rawContent || typeof rawContent !== 'string') {
    return { text: '', emotes: [] };
  }

  if (!rawContent.includes('[emote:')) {
    return { text: rawContent, emotes: [] };
  }

  KICK_EMOTE_PATTERN.lastIndex = 0;
  let lastIndex = 0;
  let codePointCursor = 0;
  let outputText = '';
  const emotes: TwitchEmoteSpan[] = [];
  let match: RegExpExecArray | null;

  while ((match = KICK_EMOTE_PATTERN.exec(rawContent)) !== null) {
    const before = rawContent.slice(lastIndex, match.index);
    if (before) {
      outputText += before;
      codePointCursor += Array.from(before).length;
    }

    const emoteId = match[1];
    const emoteName = match[2].trim() || `emote${emoteId}`;
    const nameChars = Array.from(emoteName);
    const start = codePointCursor;
    const end = start + nameChars.length - 1;

    outputText += emoteName;
    codePointCursor += nameChars.length;

    const url = buildKickEmoteUrl(emoteId);
    if (emotes.length < MAX_KICK_EMOTES && isAllowedCustomEmojiUrl(url)) {
      emotes.push({
        id: `kick_${emoteId}`,
        start,
        end,
        url,
      });
    }

    lastIndex = match.index + match[0].length;
  }

  const tail = rawContent.slice(lastIndex);
  if (tail) {
    outputText += tail;
  }

  return { text: outputText, emotes };
}

function resolveKickRole(badgesRaw: unknown): ChatRole {
  if (!Array.isArray(badgesRaw)) return 'viewer';
  const types = new Set<string>();
  for (const badge of badgesRaw) {
    if (!badge || typeof badge !== 'object') continue;
    const rawType = (badge as Record<string, unknown>).type;
    if (typeof rawType === 'string') {
      types.add(rawType.trim().toLowerCase());
    }
  }
  if (types.has('broadcaster')) return 'streamer';
  if (types.has('moderator') || types.has('mod')) return 'moderator';
  if (
    types.has('subscriber') ||
    types.has('founder') ||
    types.has('og') ||
    types.has('vip')
  ) {
    return 'subscriber';
  }
  return 'viewer';
}

export type ParsedKickPusherMessage =
  | { type: 'connected' }
  | { type: 'subscribed'; channel: string }
  | { type: 'ping' }
  | { type: 'error'; message: string }
  | {
      type: 'message';
      id: string;
      author: string;
      text: string;
      role: ChatRole;
      color: string | null;
      emotes?: TwitchEmoteSpan[];
    }
  | { type: 'other' };

export function parseKickPusherMessage(rawFrame: string): ParsedKickPusherMessage {
  let frame: Record<string, unknown>;
  try {
    frame = JSON.parse(rawFrame) as Record<string, unknown>;
  } catch {
    return { type: 'other' };
  }

  const event = typeof frame.event === 'string' ? frame.event : '';
  if (event === 'pusher:connection_established') {
    return { type: 'connected' };
  }
  if (event === 'pusher:ping') {
    return { type: 'ping' };
  }
  if (event === 'pusher_internal:subscription_succeeded') {
    return {
      type: 'subscribed',
      channel: typeof frame.channel === 'string' ? frame.channel : '',
    };
  }
  if (event === 'pusher:error') {
    let message = 'Kick chat stream error.';
    if (typeof frame.data === 'string') {
      try {
        const parsed = JSON.parse(frame.data) as Record<string, unknown>;
        if (typeof parsed.message === 'string' && parsed.message) {
          message = parsed.message;
        }
      } catch {
        // Keep fallback
      }
    } else if (frame.data && typeof frame.data === 'object') {
      const msg = (frame.data as Record<string, unknown>).message;
      if (typeof msg === 'string' && msg) {
        message = msg;
      }
    }
    return { type: 'error', message };
  }

  if (
    event !== 'App\\Events\\ChatMessageEvent' &&
    event !== 'App\\Events\\ChatMessageSentEvent'
  ) {
    return { type: 'other' };
  }

  let data: Record<string, unknown> | null = null;
  if (typeof frame.data === 'string') {
    try {
      data = JSON.parse(frame.data) as Record<string, unknown>;
    } catch {
      return { type: 'other' };
    }
  } else if (frame.data && typeof frame.data === 'object') {
    data = frame.data as Record<string, unknown>;
  }
  if (!data) return { type: 'other' };

  // Modern format: { id, content, sender: { username, identity: { color, badges } } }
  // Legacy format: { message: { id, message }, user: { username } }
  const legacyMessage =
    data.message && typeof data.message === 'object'
      ? (data.message as Record<string, unknown>)
      : null;
  const sender =
    data.sender && typeof data.sender === 'object'
      ? (data.sender as Record<string, unknown>)
      : data.user && typeof data.user === 'object'
        ? (data.user as Record<string, unknown>)
        : null;

  const rawContent =
    typeof data.content === 'string'
      ? data.content
      : typeof legacyMessage?.message === 'string'
        ? legacyMessage.message
        : '';

  const { text, emotes } = parseKickEmotesAndText(rawContent);
  if (!text.trim()) return { type: 'other' };

  const author =
    typeof sender?.username === 'string' && sender.username.trim()
      ? sender.username.trim()
      : 'KickViewer';
  const id =
    typeof data.id === 'string' && data.id
      ? data.id
      : typeof legacyMessage?.id === 'string' && legacyMessage.id
        ? legacyMessage.id
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const identity =
    sender?.identity && typeof sender.identity === 'object'
      ? (sender.identity as Record<string, unknown>)
      : null;
  const role = resolveKickRole(identity?.badges);
  const color =
    typeof identity?.color === 'string' && identity.color.startsWith('#')
      ? identity.color
      : null;

  const parsed: ParsedKickPusherMessage = {
    type: 'message',
    id,
    author,
    text,
    role,
    color,
  };
  if (emotes.length > 0) {
    parsed.emotes = emotes;
  }
  return parsed;
}

export function parseKickRealtimeFrames(rawFrame: string): ParsedKickPusherMessage[] {
  if (!rawFrame || typeof rawFrame !== 'string') return [];
  const results: ParsedKickPusherMessage[] = [];

  for (const rawLine of rawFrame.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line === '{}') {
      results.push({ type: 'ping' });
      continue;
    }

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    // Centrifugo connect reply: { id: 1, connect: { client, version, ttl, ... } }
    if (obj.connect && typeof obj.connect === 'object') {
      results.push({ type: 'connected' });
      continue;
    }

    // Centrifugo subscribe reply: { id: 2, subscribe: {} }
    if (obj.subscribe && typeof obj.subscribe === 'object') {
      results.push({ type: 'subscribed', channel: '' });
      continue;
    }

    // Centrifugo refresh reply: { id: N, refresh: { expires, ttl } }
    if (obj.refresh && typeof obj.refresh === 'object') {
      results.push({ type: 'other' });
      continue;
    }

    // Centrifugo error reply: { id: N, error: { code, message } }
    if (obj.error && typeof obj.error === 'object') {
      const errRec = obj.error as Record<string, unknown>;
      const code = typeof errRec.code === 'number' ? errRec.code : 0;
      // Code 105 ("already subscribed") is harmless during reconnect races
      if (code === 105) {
        results.push({ type: 'subscribed', channel: '' });
      } else {
        const message =
          typeof errRec.message === 'string' && errRec.message
            ? errRec.message
            : 'Kick realtime error.';
        results.push({ type: 'error', message });
      }
      continue;
    }

    // Centrifugo push publication: { push: { channel, pub: { data: { event, data } } } }
    if (obj.push && typeof obj.push === 'object') {
      const push = obj.push as Record<string, unknown>;
      const pub =
        push.pub && typeof push.pub === 'object'
          ? (push.pub as Record<string, unknown>)
          : null;
      if (pub && pub.data && typeof pub.data === 'object') {
        results.push(parseKickPusherMessage(JSON.stringify(pub.data)));
      }
      continue;
    }

    // Fallback: legacy Pusher frame
    if (typeof obj.event === 'string') {
      results.push(parseKickPusherMessage(line));
    }
  }

  return results;
}
