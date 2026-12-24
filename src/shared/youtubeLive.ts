import type { AlertTier, ChatRole } from './chatLogic.ts';
import type { TwitchEmoteSpan } from './twitchEmotes.ts';

export type YouTubeConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface YouTubeStatus {
  state: YouTubeConnectionState;
  input: string;
  channelTitle: string;
  videoId: string;
  error?: string;
}

export interface NormalizedYouTubeTarget {
  valid: true;
  input: string;
  canonicalLabel: string;
  pageUrl: string;
  directVideoId?: string;
}

export interface YouTubeBootstrap {
  apiKey: string;
  clientVersion: string;
  continuation: string;
  channelTitle?: string;
}

export interface ParsedYouTubeChatMessage {
  id: string;
  author: string;
  text: string;
  role: ChatRole;
  tier: AlertTier;
  emotes?: TwitchEmoteSpan[];
  timestamp?: number;
}

export interface ParsedYouTubeLiveChatPoll {
  messages: ParsedYouTubeChatMessage[];
  continuation: string | null;
  timeoutMs: number;
}

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const HANDLE_PATTERN = /^[A-Za-z0-9._-]{1,60}$/;
const CHANNEL_ID_PATTERN = /^UC[A-Za-z0-9_-]{20,28}$/;
const LEGACY_NAME_PATTERN = /^[A-Za-z0-9._-]{1,60}$/;
const INNERTUBE_KEY_PATTERN = /^[A-Za-z0-9_-]{20,80}$/;

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

export function normalizeYouTubeTarget(
  raw: string
): NormalizedYouTubeTarget | { valid: false; error: string } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Enter a YouTube channel URL, @handle, or live link.' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a YouTube channel URL, @handle, or live link.' };
  }

  // Raw 11-char video ID
  if (VIDEO_ID_PATTERN.test(trimmed)) {
    return {
      valid: true,
      input: trimmed,
      canonicalLabel: trimmed,
      pageUrl: `https://www.youtube.com/watch?v=${trimmed}`,
      directVideoId: trimmed,
    };
  }

  // Raw UC channel ID
  if (CHANNEL_ID_PATTERN.test(trimmed)) {
    return {
      valid: true,
      input: trimmed,
      canonicalLabel: trimmed,
      pageUrl: `https://www.youtube.com/channel/${trimmed}/live`,
    };
  }

  // Raw @handle
  if (trimmed.startsWith('@')) {
    const handle = trimmed.slice(1).split(/[/?#]/)[0] ?? '';
    if (HANDLE_PATTERN.test(handle)) {
      return {
        valid: true,
        input: `@${handle}`,
        canonicalLabel: `@${handle}`,
        pageUrl: `https://www.youtube.com/@${handle}/live`,
      };
    }
    return { valid: false, error: 'Invalid YouTube @handle.' };
  }

  // Try parsing as URL (prepend https:// if user omitted scheme)
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(trimmed)
      ? `https://${trimmed}`
      : null;

  if (withScheme) {
    let parsed: URL;
    try {
      parsed = new URL(withScheme);
    } catch {
      return { valid: false, error: 'Invalid YouTube URL.' };
    }

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(host)) {
      return { valid: false, error: 'URL must be from youtube.com or youtu.be.' };
    }

    const pathParts = parsed.pathname.split('/').filter(Boolean);

    // youtu.be/<VIDEO_ID>
    if (host.endsWith('youtu.be')) {
      const vid = pathParts[0] ?? '';
      if (VIDEO_ID_PATTERN.test(vid)) {
        return {
          valid: true,
          input: trimmed,
          canonicalLabel: vid,
          pageUrl: `https://www.youtube.com/watch?v=${vid}`,
          directVideoId: vid,
        };
      }
      return { valid: false, error: 'Invalid youtu.be live video link.' };
    }

    // /watch?v=<VIDEO_ID>
    const watchVid = parsed.searchParams.get('v') ?? '';
    if (parsed.pathname === '/watch' && VIDEO_ID_PATTERN.test(watchVid)) {
      return {
        valid: true,
        input: trimmed,
        canonicalLabel: watchVid,
        pageUrl: `https://www.youtube.com/watch?v=${watchVid}`,
        directVideoId: watchVid,
      };
    }

    // /live/<VIDEO_ID>
    if (pathParts[0] === 'live' && pathParts[1] && VIDEO_ID_PATTERN.test(pathParts[1])) {
      return {
        valid: true,
        input: trimmed,
        canonicalLabel: pathParts[1],
        pageUrl: `https://www.youtube.com/watch?v=${pathParts[1]}`,
        directVideoId: pathParts[1],
      };
    }

    // /@handle or /@handle/live or /@handle/streams
    if (pathParts[0]?.startsWith('@')) {
      const handle = pathParts[0].slice(1);
      if (HANDLE_PATTERN.test(handle)) {
        return {
          valid: true,
          input: `@${handle}`,
          canonicalLabel: `@${handle}`,
          pageUrl: `https://www.youtube.com/@${handle}/live`,
        };
      }
      return { valid: false, error: 'Invalid YouTube @handle.' };
    }

    // /channel/UC...
    if (pathParts[0] === 'channel' && pathParts[1] && CHANNEL_ID_PATTERN.test(pathParts[1])) {
      return {
        valid: true,
        input: pathParts[1],
        canonicalLabel: pathParts[1],
        pageUrl: `https://www.youtube.com/channel/${pathParts[1]}/live`,
      };
    }

    // /c/<name> or /user/<name>
    if (
      (pathParts[0] === 'c' || pathParts[0] === 'user') &&
      pathParts[1] &&
      LEGACY_NAME_PATTERN.test(pathParts[1])
    ) {
      return {
        valid: true,
        input: `${pathParts[0]}/${pathParts[1]}`,
        canonicalLabel: pathParts[1],
        pageUrl: `https://www.youtube.com/${pathParts[0]}/${pathParts[1]}/live`,
      };
    }

    return {
      valid: false,
      error: 'Use a YouTube @handle, channel URL, or live stream link.',
    };
  }

  // Plain handle without '@' (e.g. "LofiGirl")
  if (HANDLE_PATTERN.test(trimmed)) {
    return {
      valid: true,
      input: `@${trimmed}`,
      canonicalLabel: `@${trimmed}`,
      pageUrl: `https://www.youtube.com/@${trimmed}/live`,
    };
  }

  return {
    valid: false,
    error: 'Enter a YouTube channel URL, @handle, or live link.',
  };
}

export function isAllowedYouTubePageUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'www.youtube.com' || host === 'youtube.com';
  } catch {
    return false;
  }
}

export function isAllowedYouTubeApiKey(key: string): boolean {
  return typeof key === 'string' && INNERTUBE_KEY_PATTERN.test(key);
}

export function extractVideoInfoFromHtml(html: string): {
  videoId: string | null;
  channelTitle: string;
  isLive: boolean;
} {
  if (!html) return { videoId: null, channelTitle: '', isLive: false };

  let videoId: string | null = null;
  const canonicalMatch = html.match(
    /<link\s+rel="canonical"\s+href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/i
  );
  if (canonicalMatch?.[1]) {
    videoId = canonicalMatch[1];
  } else {
    const playerVidMatch = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
    if (playerVidMatch?.[1]) {
      videoId = playerVidMatch[1];
    }
  }

  let channelTitle = '';
  const ownerMatch =
    html.match(/"ownerChannelName":"((?:\\.|[^"\\])+)"/) ||
    html.match(/"author":"((?:\\.|[^"\\])+)"/) ||
    html.match(/<meta\s+itemprop="name"\s+content="([^"]+)"/i);
  if (ownerMatch?.[1]) {
    channelTitle = decodeJsonEscapedString(ownerMatch[1]).slice(0, 60);
  }

  const isLive =
    /"isLiveNow":true/.test(html) ||
    /"isLive":true/.test(html) ||
    /"isLiveContent":true/.test(html) ||
    /"liveChatRenderer"/.test(html);

  return { videoId, channelTitle, isLive };
}

function decodeJsonEscapedString(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw;
  }
}

function extractContinuationFromObject(node: unknown): string | null {
  if (!node || typeof node !== 'object') return null;
  const rec = node as Record<string, unknown>;

  const liveChat = rec.liveChatRenderer as Record<string, unknown> | undefined;
  if (liveChat && Array.isArray(liveChat.continuations)) {
    const first = extractContinuationFromArray(liveChat.continuations);
    if (first) return first;
  }

  const cont = rec.continuationContents as Record<string, unknown> | undefined;
  const liveChatCont = cont?.liveChatContinuation as Record<string, unknown> | undefined;
  if (liveChatCont && Array.isArray(liveChatCont.continuations)) {
    const first = extractContinuationFromArray(liveChatCont.continuations);
    if (first) return first;
  }

  return null;
}

function extractContinuationFromArray(list: unknown[]): string | null {
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    for (const key of [
      'invalidationContinuationData',
      'timedContinuationData',
      'liveChatReplayContinuationData',
      'reloadContinuationData',
    ]) {
      const data = obj[key] as Record<string, unknown> | undefined;
      if (typeof data?.continuation === 'string' && data.continuation.length > 0) {
        return data.continuation;
      }
    }
  }
  return null;
}

function extractJsonObjectAfterMarker(html: string, marker: string): unknown | null {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const start = html.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function extractLiveChatBootstrap(html: string): YouTubeBootstrap | null {
  if (!html) return null;

  const keyMatch = html.match(/"INNERTUBE_API_KEY":"([A-Za-z0-9_-]+)"/);
  const apiKey = keyMatch?.[1] ?? '';
  if (!isAllowedYouTubeApiKey(apiKey)) return null;

  const verMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([0-9.]+)"/);
  const clientVersion = verMatch?.[1] || '2.20241001.01.00';

  let continuation: string | null = null;
  const initialData =
    extractJsonObjectAfterMarker(html, 'window["ytInitialData"] = ') ||
    extractJsonObjectAfterMarker(html, 'var ytInitialData = ');

  if (initialData && typeof initialData === 'object') {
    const rec = initialData as Record<string, unknown>;
    const contents = rec.contents as Record<string, unknown> | undefined;
    continuation = extractContinuationFromObject(contents);
    if (!continuation) {
      continuation = extractContinuationFromObject(rec);
    }
  }

  if (!continuation) {
    const fallbackMatch =
      html.match(/"invalidationContinuationData":\{[^}]*"continuation":"([^"]+)"/) ||
      html.match(/"timedContinuationData":\{[^}]*"continuation":"([^"]+)"/) ||
      html.match(/"reloadContinuationData":\{[^}]*"continuation":"([^"]+)"/);
    continuation = fallbackMatch?.[1] ?? null;
  }

  if (!continuation) return null;

  return {
    apiKey,
    clientVersion,
    continuation,
  };
}

function resolveYouTubeRole(authorBadges: unknown): ChatRole {
  if (!Array.isArray(authorBadges)) return 'viewer';
  let hasMember = false;
  let hasMod = false;

  for (const badge of authorBadges) {
    if (!badge || typeof badge !== 'object') continue;
    const renderer = (badge as Record<string, unknown>).liveChatAuthorBadgeRenderer as
      | Record<string, unknown>
      | undefined;
    if (!renderer) continue;

    const icon = renderer.icon as Record<string, unknown> | undefined;
    const iconType = typeof icon?.iconType === 'string' ? icon.iconType.toUpperCase() : '';
    const tooltip = typeof renderer.tooltip === 'string' ? renderer.tooltip.toLowerCase() : '';

    if (iconType === 'OWNER' || tooltip.includes('owner') || tooltip.includes('propriet')) {
      return 'streamer';
    }
    if (iconType === 'MODERATOR' || tooltip.includes('moderator') || tooltip.includes('moderador')) {
      hasMod = true;
    }
    if (
      renderer.customThumbnail ||
      iconType.includes('MEMBER') ||
      iconType.includes('SPONSOR') ||
      tooltip.includes('member') ||
      tooltip.includes('membro')
    ) {
      hasMember = true;
    }
  }

  if (hasMod) return 'moderator';
  if (hasMember) return 'subscriber';
  return 'viewer';
}

function parseYouTubeRuns(runs: unknown): {
  text: string;
  emotes: TwitchEmoteSpan[];
} {
  if (!Array.isArray(runs)) {
    return { text: '', emotes: [] };
  }

  const parts: string[] = [];
  const emotes: TwitchEmoteSpan[] = [];
  let codePointCursor = 0;

  for (const run of runs) {
    if (!run || typeof run !== 'object') continue;
    const rec = run as Record<string, unknown>;

    if (typeof rec.text === 'string') {
      parts.push(rec.text);
      codePointCursor += Array.from(rec.text).length;
      continue;
    }

    const emoji = rec.emoji as Record<string, unknown> | undefined;
    if (emoji) {
      const shortcuts = Array.isArray(emoji.shortcuts) ? emoji.shortcuts : [];
      const firstShortcut =
        typeof shortcuts[0] === 'string' && shortcuts[0].trim()
          ? shortcuts[0].trim()
          : typeof emoji.emojiId === 'string'
            ? emoji.emojiId
            : ':emoji:';

      const image = emoji.image as Record<string, unknown> | undefined;
      const thumbs = Array.isArray(image?.thumbnails) ? image.thumbnails : [];
      const firstThumb = thumbs[thumbs.length - 1] as Record<string, unknown> | undefined;
      const rawUrl = typeof firstThumb?.url === 'string' ? firstThumb.url : '';
      const emojiId =
        typeof emoji.emojiId === 'string' && emoji.emojiId
          ? `yt_${emoji.emojiId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'e'}`
          : 'yt_e';

      const charLen = Array.from(firstShortcut).length;
      parts.push(firstShortcut);
      if (rawUrl && emotes.length < 24 && isAllowedYouTubeEmojiUrl(rawUrl)) {
        emotes.push({
          id: emojiId,
          start: codePointCursor,
          end: codePointCursor + charLen - 1,
          url: rawUrl,
        });
      }
      codePointCursor += charLen;
    }
  }

  return {
    text: parts.join('').trim().slice(0, 300),
    emotes,
  };
}

function isAllowedYouTubeEmojiUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'yt3.ggpht.com' ||
      host === 'www.youtube.com' ||
      host === 'lh3.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

function extractSimpleText(field: unknown): string {
  if (!field || typeof field !== 'object') return '';
  const rec = field as Record<string, unknown>;
  if (typeof rec.simpleText === 'string') return rec.simpleText;
  if (Array.isArray(rec.runs)) {
    return rec.runs
      .map((r) => (r && typeof (r as Record<string, unknown>).text === 'string' ? (r as Record<string, unknown>).text : ''))
      .join('');
  }
  return '';
}

function parseRendererTimestamp(usecStr: unknown): number | undefined {
  if (typeof usecStr !== 'string') return undefined;
  const num = Number(usecStr);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.floor(num / 1000);
}

export function parseLiveChatResponse(payload: unknown): ParsedYouTubeLiveChatPoll {
  const empty: ParsedYouTubeLiveChatPoll = {
    messages: [],
    continuation: null,
    timeoutMs: 3000,
  };
  if (!payload || typeof payload !== 'object') return empty;

  const root = payload as Record<string, unknown>;
  const contContents = root.continuationContents as Record<string, unknown> | undefined;
  const liveChatCont = contContents?.liveChatContinuation as Record<string, unknown> | undefined;
  if (!liveChatCont) return empty;

  let continuation: string | null = null;
  let timeoutMs = 3000;

  if (Array.isArray(liveChatCont.continuations)) {
    for (const entry of liveChatCont.continuations) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const data = (obj.invalidationContinuationData ||
        obj.timedContinuationData ||
        obj.liveChatReplayContinuationData ||
        obj.reloadContinuationData) as Record<string, unknown> | undefined;
      if (typeof data?.continuation === 'string' && data.continuation.length > 0) {
        continuation = data.continuation;
        if (typeof data.timeoutMs === 'number' && Number.isFinite(data.timeoutMs)) {
          timeoutMs = Math.max(1500, Math.min(6000, Math.round(data.timeoutMs)));
        }
        break;
      }
    }
  }

  const messages: ParsedYouTubeChatMessage[] = [];
  const actions = Array.isArray(liveChatCont.actions) ? liveChatCont.actions : [];

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;
    const addAction = (action as Record<string, unknown>).addChatItemAction as
      | Record<string, unknown>
      | undefined;
    const item = addAction?.item as Record<string, unknown> | undefined;
    if (!item) continue;

    // 1. Standard text message
    const textRenderer = item.liveChatTextMessageRenderer as Record<string, unknown> | undefined;
    if (textRenderer) {
      const id = typeof textRenderer.id === 'string' ? textRenderer.id : '';
      const author = extractSimpleText(textRenderer.authorName).trim().slice(0, 32);
      const msgObj = textRenderer.message as Record<string, unknown> | undefined;
      const { text, emotes } = parseYouTubeRuns(msgObj?.runs);
      if (id && author && text) {
        const parsed: ParsedYouTubeChatMessage = {
          id,
          author,
          text,
          role: resolveYouTubeRole(textRenderer.authorBadges),
          tier: 'standard',
          timestamp: parseRendererTimestamp(textRenderer.timestampUsec),
        };
        if (emotes.length > 0) parsed.emotes = emotes;
        messages.push(parsed);
      }
      continue;
    }

    // 2. Paid Super Chat message -> priority
    const paidRenderer = item.liveChatPaidMessageRenderer as Record<string, unknown> | undefined;
    if (paidRenderer) {
      const id = typeof paidRenderer.id === 'string' ? paidRenderer.id : '';
      const author = extractSimpleText(paidRenderer.authorName).trim().slice(0, 32);
      const amountText = extractSimpleText(paidRenderer.purchaseAmountText).trim();
      const msgObj = paidRenderer.message as Record<string, unknown> | undefined;
      const { text: bodyText, emotes } = parseYouTubeRuns(msgObj?.runs);
      const text = [amountText ? `[${amountText}]` : '', bodyText].filter(Boolean).join(' ').trim().slice(0, 300);
      if (id && author && text) {
        const offset = amountText ? Array.from(`[${amountText}] `).length : 0;
        const shiftedEmotes = offset > 0
          ? emotes.map((e) => ({ ...e, start: e.start + offset, end: e.end + offset }))
          : emotes;
        const parsed: ParsedYouTubeChatMessage = {
          id,
          author,
          text,
          role: resolveYouTubeRole(paidRenderer.authorBadges),
          tier: 'priority',
          timestamp: parseRendererTimestamp(paidRenderer.timestampUsec),
        };
        if (shiftedEmotes.length > 0) parsed.emotes = shiftedEmotes;
        messages.push(parsed);
      }
      continue;
    }

    // 3. New channel membership -> priority
    const memberRenderer = item.liveChatMembershipItemRenderer as
      | Record<string, unknown>
      | undefined;
    if (memberRenderer) {
      const id = typeof memberRenderer.id === 'string' ? memberRenderer.id : '';
      const author = extractSimpleText(memberRenderer.authorName).trim().slice(0, 32);
      const subText = extractSimpleText(memberRenderer.headerSubtext).trim();
      const primaryText = extractSimpleText(memberRenderer.headerPrimaryText).trim();
      const text = (primaryText || subText || 'Joined membership!').slice(0, 300);
      if (id && author) {
        messages.push({
          id,
          author,
          text,
          role: 'subscriber',
          tier: 'priority',
          timestamp: parseRendererTimestamp(memberRenderer.timestampUsec),
        });
      }
    }
  }

  return { messages, continuation, timeoutMs };
}
