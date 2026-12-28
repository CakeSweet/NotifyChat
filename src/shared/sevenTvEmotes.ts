import { isAllowedCustomEmojiUrl, type TwitchEmoteSpan } from './twitchEmotes.ts';

export interface SevenTvEmote {
  id: string;
  name: string;
  url: string;
}

export type SevenTvEmoteMap = Map<string, SevenTvEmote>;

export const SEVENTV_GLOBAL_EMOTE_SET_URL = 'https://7tv.io/v3/emote-sets/global';

const SEVENTV_ROOM_ID_PATTERN = /^\d{1,20}$/;
const SEVENTV_EMOTE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_EMOTES_PER_SET = 1500;
const MAX_TOTAL_MESSAGE_EMOTES = 64;

export function isValidSevenTvRoomId(roomId: string | null | undefined): roomId is string {
  return typeof roomId === 'string' && SEVENTV_ROOM_ID_PATTERN.test(roomId);
}

export function buildSevenTvUserUrl(roomId: string): string {
  return `https://7tv.io/v3/users/twitch/${encodeURIComponent(roomId)}`;
}

export function resolveSevenTvEmoteUrl(host: unknown): string | null {
  if (!host || typeof host !== 'object') return null;
  const hostRec = host as Record<string, unknown>;
  const rawBase = typeof hostRec.url === 'string' ? hostRec.url.trim() : '';
  if (!rawBase) return null;

  const base = rawBase.startsWith('//') ? `https:${rawBase}` : rawBase;
  const normalizedBase = base.endsWith('/') ? base.slice(0, -1) : base;

  const files = Array.isArray(hostRec.files) ? hostRec.files : [];
  let chosenFile: string | null = null;
  let fallbackWebp: string | null = null;

  for (const file of files) {
    if (!file || typeof file !== 'object') continue;
    const name = typeof (file as Record<string, unknown>).name === 'string'
      ? ((file as Record<string, unknown>).name as string)
      : '';
    if (!name || name.includes('/') || name.includes('..')) continue;
    if (name === '2x.webp') {
      chosenFile = name;
      break;
    }
    if (name === '1x.webp' && !chosenFile) {
      chosenFile = name;
    }
    if (name.endsWith('.webp') && !fallbackWebp) {
      fallbackWebp = name;
    }
  }

  const finalFile = chosenFile ?? fallbackWebp ?? '2x.webp';
  const url = `${normalizedBase}/${finalFile}`;
  return isAllowedCustomEmojiUrl(url) ? url : null;
}

function parseEmoteArray(rawEmotes: unknown): SevenTvEmote[] {
  if (!Array.isArray(rawEmotes)) return [];
  const out: SevenTvEmote[] = [];

  for (let i = 0; i < rawEmotes.length && out.length < MAX_EMOTES_PER_SET; i++) {
    const entry = rawEmotes[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!id || !name || name.includes(' ') || !SEVENTV_EMOTE_ID_PATTERN.test(id)) {
      continue;
    }

    const data = rec.data && typeof rec.data === 'object'
      ? (rec.data as Record<string, unknown>)
      : null;
    const host = data?.host ?? rec.host;
    const url = resolveSevenTvEmoteUrl(host);
    if (!url) continue;

    out.push({ id, name, url });
  }

  return out;
}

export function parseSevenTvEmoteSetPayload(payload: unknown): SevenTvEmote[] {
  if (!payload || typeof payload !== 'object') return [];
  const rec = payload as Record<string, unknown>;
  return parseEmoteArray(rec.emotes);
}

export function parseSevenTvUserPayload(payload: unknown): SevenTvEmote[] {
  if (!payload || typeof payload !== 'object') return [];
  const rec = payload as Record<string, unknown>;
  const emoteSet = rec.emote_set;
  if (!emoteSet || typeof emoteSet !== 'object') return [];
  return parseEmoteArray((emoteSet as Record<string, unknown>).emotes);
}

export function buildSevenTvEmoteMap(
  globalEmotes: SevenTvEmote[],
  channelEmotes: SevenTvEmote[]
): SevenTvEmoteMap {
  const map: SevenTvEmoteMap = new Map();
  for (const emote of globalEmotes) {
    map.set(emote.name, emote);
  }
  // Channel emotes override global emotes with the same exact name
  for (const emote of channelEmotes) {
    map.set(emote.name, emote);
  }
  return map;
}

export function mergeThirdPartyEmotes(
  text: string,
  existingEmotes: TwitchEmoteSpan[] | undefined,
  emoteMap: SevenTvEmoteMap
): TwitchEmoteSpan[] | undefined {
  if (!text || emoteMap.size === 0) {
    return existingEmotes && existingEmotes.length > 0 ? existingEmotes : undefined;
  }

  const existing = existingEmotes ? [...existingEmotes] : [];
  if (existing.length >= MAX_TOTAL_MESSAGE_EMOTES) {
    return existing;
  }

  const chars = Array.from(text);
  const added: TwitchEmoteSpan[] = [];
  let i = 0;

  while (i < chars.length && existing.length + added.length < MAX_TOTAL_MESSAGE_EMOTES) {
    // Skip whitespace
    while (i < chars.length && /\s/.test(chars[i])) {
      i += 1;
    }
    if (i >= chars.length) break;

    const start = i;
    while (i < chars.length && !/\s/.test(chars[i])) {
      i += 1;
    }
    const end = i - 1;

    // Never override an existing native Twitch/YouTube emote span
    let overlaps = false;
    for (let j = 0; j < existing.length; j++) {
      const span = existing[j];
      if (start <= span.end && end >= span.start) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const token = chars.slice(start, end + 1).join('');
    const match = emoteMap.get(token);
    if (match) {
      added.push({
        id: `7tv_${match.id}`,
        start,
        end,
        url: match.url,
      });
    }
  }

  if (added.length === 0) {
    return existing.length > 0 ? existing : undefined;
  }

  const merged = [...existing, ...added];
  merged.sort((a, b) => a.start - b.start || a.end - b.end);
  return merged;
}
