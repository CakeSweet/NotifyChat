export interface TwitchEmoteSpan {
  id: string;
  start: number;
  end: number;
  url?: string;
}

export type CheerTier = 1 | 100 | 1000 | 5000 | 10000;

export type ChatMessageSegment =
  | {
      type: 'text';
      text: string;
    }
  | {
      type: 'emote';
      id: string;
      alt: string;
      url1x: string;
      url2x: string;
    }
  | {
      type: 'cheermote';
      prefix: string;
      amount: number;
      tier: CheerTier;
      color: string;
      url1x: string;
      url2x: string;
    };

const EMOTE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_EMOTE_SPANS = 64;
const MAX_RENDERED_EMOTES = 24;
const MAX_BITS_VALUE = 10_000_000;

const CHEERMOTE_TOKEN_PATTERN = /(^|\s)([A-Za-z][A-Za-z0-9]{1,24})([1-9]\d{0,6})(?=\s|$|[.,!?;:])/g;

export const KNOWN_CHEERMOTE_PREFIXES = new Set<string>([
  'cheer',
  'biblethump',
  'cheerwhal',
  'corgo',
  'uni',
  'showlove',
  'party',
  'seemsgood',
  'pride',
  'kappa',
  'frankerkappa',
  'heyguys',
  'dansgame',
  'elegiggle',
  'trihard',
  'kreygasm',
  '4head',
  'swiftrage',
  'notlikethis',
  'failfish',
  'vohiyo',
  'pjsalt',
  'mrdestructoid',
  'bday',
  'ripcheer',
  'shamrock',
  'bitboss',
  'streamlabs',
  'muxy',
  'doodlecheer',
  'pirate',
  'anon',
  'holidaycheer',
  'powerup',
  'hype',
  'glhf',
  'lul',
  'pogchamp',
  'residentsleeper',
  'babyrage',
  'jebaited',
  'wutface',
  'shady',
  'scoops',
  'kappapride',
]);

export function sanitizeBits(raw: unknown): number {
  const num = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof num !== 'number' || !Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.min(MAX_BITS_VALUE, Math.floor(num));
}

export function resolveCheerTier(amount: number): { tier: CheerTier; color: string } {
  if (amount >= 10000) return { tier: 10000, color: '#f43021' };
  if (amount >= 5000) return { tier: 5000, color: '#0099fe' };
  if (amount >= 1000) return { tier: 1000, color: '#1db2a5' };
  if (amount >= 100) return { tier: 100, color: '#9c3ee8' };
  return { tier: 1, color: '#979797' };
}

const ALLOWED_CUSTOM_EMOJI_HOSTS = new Set([
  'yt3.ggpht.com',
  'www.youtube.com',
  'lh3.googleusercontent.com',
  'static-cdn.jtvnw.net',
  'cdn.7tv.app',
  'files.kick.com',
]);

export function isAllowedCustomEmojiUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_CUSTOM_EMOJI_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function buildEmoteUrl(id: string, scale: '1.0' | '2.0' = '1.0'): string {
  return `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(id)}/default/dark/${scale}`;
}

export function buildCheermoteUrl(
  prefix: string,
  tier: CheerTier,
  scale: '1' | '2' = '1'
): string {
  return `https://d3aqoihi2n8ty8.cloudfront.net/actions/${encodeURIComponent(prefix)}/dark/static/${tier}/${scale}.png`;
}

export function parseTwitchEmotesTag(rawTag: string | undefined): TwitchEmoteSpan[] {
  if (!rawTag || typeof rawTag !== 'string') return [];

  const spans: TwitchEmoteSpan[] = [];
  const groups = rawTag.split('/');

  for (let i = 0; i < groups.length && spans.length < MAX_EMOTE_SPANS; i++) {
    const group = groups[i];
    if (!group) continue;
    const colonIdx = group.indexOf(':');
    if (colonIdx <= 0) continue;

    const id = group.slice(0, colonIdx);
    if (!EMOTE_ID_PATTERN.test(id)) continue;

    const positions = group.slice(colonIdx + 1).split(',');
    for (let j = 0; j < positions.length && spans.length < MAX_EMOTE_SPANS; j++) {
      const range = positions[j];
      if (!range) continue;
      const dashIdx = range.indexOf('-');
      if (dashIdx <= 0) continue;

      const start = Number(range.slice(0, dashIdx));
      const end = Number(range.slice(dashIdx + 1));
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start
      ) {
        continue;
      }

      spans.push({ id, start, end });
    }
  }

  if (spans.length <= 1) return spans;

  spans.sort((a, b) => a.start - b.start || a.end - b.end);

  const deduped: TwitchEmoteSpan[] = [];
  let lastEnd = -1;
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    if (span.start > lastEnd) {
      deduped.push(span);
      lastEnd = span.end;
    }
  }
  return deduped;
}

export function sanitizeEmoteSpans(raw: unknown): TwitchEmoteSpan[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const spans: TwitchEmoteSpan[] = [];
  for (let i = 0; i < raw.length && spans.length < MAX_EMOTE_SPANS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id : '';
    const start = rec.start;
    const end = rec.end;
    if (
      !EMOTE_ID_PATTERN.test(id) ||
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start
    ) {
      continue;
    }
    const span: TwitchEmoteSpan = { id, start, end };
    if (typeof rec.url === 'string' && isAllowedCustomEmojiUrl(rec.url)) {
      span.url = rec.url;
    }
    spans.push(span);
  }

  if (spans.length <= 1) return spans;
  spans.sort((a, b) => a.start - b.start || a.end - b.end);

  const deduped: TwitchEmoteSpan[] = [];
  let lastEnd = -1;
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    if (span.start > lastEnd) {
      deduped.push(span);
      lastEnd = span.end;
    }
  }
  return deduped;
}

function appendTextSegment(out: ChatMessageSegment[], text: string): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text') {
    last.text += text;
  } else {
    out.push({ type: 'text', text });
  }
}

function splitTextWithCheermotes(
  out: ChatMessageSegment[],
  text: string,
  remainingEmoteBudget: { count: number }
): void {
  if (!text || remainingEmoteBudget.count <= 0) {
    appendTextSegment(out, text);
    return;
  }

  CHEERMOTE_TOKEN_PATTERN.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = CHEERMOTE_TOKEN_PATTERN.exec(text)) !== null) {
    if (remainingEmoteBudget.count <= 0) break;

    const fullMatch = match[0];
    const leading = match[1] ?? '';
    const rawPrefix = match[2];
    const rawAmount = match[3];
    const prefix = rawPrefix.toLowerCase();

    if (!KNOWN_CHEERMOTE_PREFIXES.has(prefix)) {
      continue;
    }

    const amount = Number(rawAmount);
    if (!Number.isInteger(amount) || amount <= 0) {
      continue;
    }

    const matchStart = match.index + leading.length;
    if (matchStart > lastIndex) {
      appendTextSegment(out, text.slice(lastIndex, matchStart));
    }

    const { tier, color } = resolveCheerTier(amount);
    out.push({
      type: 'cheermote',
      prefix,
      amount,
      tier,
      color,
      url1x: buildCheermoteUrl(prefix, tier, '1'),
      url2x: buildCheermoteUrl(prefix, tier, '2'),
    });
    remainingEmoteBudget.count -= 1;

    lastIndex = match.index + fullMatch.length;
  }

  if (lastIndex < text.length) {
    appendTextSegment(out, text.slice(lastIndex));
  }
}

export function tokenizeMessageText(
  text: string,
  emotes?: TwitchEmoteSpan[],
  bits?: number
): ChatMessageSegment[] {
  if (!text) return [];

  const hasEmotes = Boolean(emotes && emotes.length > 0);
  const hasBits = typeof bits === 'number' && bits > 0;

  // Fast path: zero allocations/regex for normal text-only messages
  if (!hasEmotes && !hasBits) {
    return [{ type: 'text', text }];
  }

  const out: ChatMessageSegment[] = [];
  const budget = { count: MAX_RENDERED_EMOTES };

  if (!hasEmotes) {
    splitTextWithCheermotes(out, text, budget);
    return out;
  }

  // Twitch IRCv3 emote indices are Unicode code-point offsets (not UTF-16 code units)
  const chars = Array.from(text);
  let cursor = 0;

  for (let i = 0; i < emotes!.length; i++) {
    const span = emotes![i];
    if (
      budget.count <= 0 ||
      span.start < cursor ||
      span.end >= chars.length ||
      !EMOTE_ID_PATTERN.test(span.id)
    ) {
      continue;
    }

    if (span.start > cursor) {
      const before = chars.slice(cursor, span.start).join('');
      if (hasBits) {
        splitTextWithCheermotes(out, before, budget);
      } else {
        appendTextSegment(out, before);
      }
    }

    const alt = chars.slice(span.start, span.end + 1).join('');
    const customUrl = span.url && isAllowedCustomEmojiUrl(span.url) ? span.url : null;
    out.push({
      type: 'emote',
      id: span.id,
      alt,
      url1x: customUrl ?? buildEmoteUrl(span.id, '1.0'),
      url2x: customUrl ?? buildEmoteUrl(span.id, '2.0'),
    });
    budget.count -= 1;
    cursor = span.end + 1;
  }

  if (cursor < chars.length) {
    const tail = chars.slice(cursor).join('');
    if (hasBits) {
      splitTextWithCheermotes(out, tail, budget);
    } else {
      appendTextSegment(out, tail);
    }
  }

  return out;
}
