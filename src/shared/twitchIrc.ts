import type { ChatRole } from './chatLogic.ts';
import {
  parseTwitchEmotesTag,
  sanitizeBits,
  type TwitchEmoteSpan,
} from './twitchEmotes.ts';

export type TwitchConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface TwitchStatus {
  state: TwitchConnectionState;
  channel: string;
  error?: string;
}

export type ParsedTwitchIrcLine =
  | { type: 'ping'; target: string }
  | { type: 'joined'; channel: string }
  | { type: 'roomstate'; channel: string; roomId: string | null }
  | {
      type: 'privmsg';
      channel: string;
      roomId?: string;
      username: string;
      displayName: string;
      text: string;
      role: ChatRole;
      isHighlighted: boolean;
      color: string | null;
      emotes?: TwitchEmoteSpan[];
      bits?: number;
    }
  | { type: 'notice'; msgId: string | null; text: string }
  | { type: 'other' };

export function normalizeTwitchChannel(raw: string): { valid: true; channel: string } | { valid: false; error: string } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Enter a Twitch channel name.' };
  }

  let cleaned = raw.trim();
  // Support pasting full Twitch URLs like https://www.twitch.tv/channelname
  const urlMatch = cleaned.match(/(?:https?:\/\/)?(?:www\.)?twitch\.tv\/([a-zA-Z0-9_]+)/i);
  if (urlMatch && urlMatch[1]) {
    cleaned = urlMatch[1];
  }

  cleaned = cleaned.replace(/^[#@]+/, '').toLowerCase();

  if (!cleaned) {
    return { valid: false, error: 'Enter a Twitch channel name.' };
  }

  if (!/^[a-z0-9_]{1,25}$/.test(cleaned)) {
    return {
      valid: false,
      error: 'Channel name can only contain letters, numbers, and underscores (max 25).',
    };
  }

  return { valid: true, channel: cleaned };
}

function unescapeTagValue(value: string): string {
  return value
    .replace(/\\:/g, ';')
    .replace(/\\s/g, ' ')
    .replace(/\\\\/g, '\\')
    .replace(/\\r/g, '\r')
    .replace(/\\n/g, '\n');
}

function parseTags(rawTags: string): Record<string, string> {
  const tags: Record<string, string> = {};
  if (!rawTags) return tags;
  for (const part of rawTags.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex);
    const val = unescapeTagValue(part.slice(eqIndex + 1));
    tags[key] = val;
  }
  return tags;
}

function resolveRoleFromBadges(badgesRaw: string | undefined): ChatRole {
  if (!badgesRaw) return 'viewer';
  const badgeNames = badgesRaw.split(',').map((b) => b.split('/')[0]);
  if (badgeNames.includes('broadcaster')) return 'streamer';
  if (badgeNames.includes('moderator') || badgeNames.includes('lead_moderator')) return 'moderator';
  if (badgeNames.includes('subscriber') || badgeNames.includes('founder')) return 'subscriber';
  return 'viewer';
}

export function parseTwitchIrcLine(rawLine: string): ParsedTwitchIrcLine {
  const line = rawLine.replace(/\r?\n$/, '').trim();
  if (!line) return { type: 'other' };

  if (line.startsWith('PING')) {
    const colonIdx = line.indexOf(':');
    const target = colonIdx !== -1 ? line.slice(colonIdx + 1).trim() : 'tmi.twitch.tv';
    return { type: 'ping', target };
  }

  let cursor = 0;
  let tags: Record<string, string> = {};

  if (line.startsWith('@')) {
    const spaceIdx = line.indexOf(' ');
    if (spaceIdx === -1) return { type: 'other' };
    tags = parseTags(line.slice(1, spaceIdx));
    cursor = spaceIdx + 1;
  }

  let prefix = '';
  if (line[cursor] === ':') {
    const spaceIdx = line.indexOf(' ', cursor);
    if (spaceIdx === -1) return { type: 'other' };
    prefix = line.slice(cursor + 1, spaceIdx);
    cursor = spaceIdx + 1;
  }

  const rest = line.slice(cursor);
  const trailingIdx = rest.indexOf(' :');
  const commandPart = trailingIdx === -1 ? rest : rest.slice(0, trailingIdx);
  const trailing = trailingIdx === -1 ? '' : rest.slice(trailingIdx + 2);
  const tokens = commandPart.trim().split(/\s+/);
  const command = tokens[0]?.toUpperCase() ?? '';

  if (command === '366' || (command === 'JOIN' && tokens[1])) {
    const channelToken = command === '366' ? tokens[2] : tokens[1];
    const channel = (channelToken ?? '').replace(/^#/, '').toLowerCase();
    if (channel) {
      return { type: 'joined', channel };
    }
  }

  if (command === 'NOTICE') {
    return {
      type: 'notice',
      msgId: tags['msg-id'] || null,
      text: trailing,
    };
  }

  if (command === 'ROOMSTATE') {
    const channel = (tokens[1] ?? '').replace(/^#/, '').toLowerCase();
    const roomId = tags['room-id']?.trim() || null;
    if (channel) {
      return { type: 'roomstate', channel, roomId };
    }
  }

  if (command === 'PRIVMSG') {
    const channel = (tokens[1] ?? '').replace(/^#/, '').toLowerCase();
    const roomId = tags['room-id']?.trim() || '';
    const username = prefix.split('!')[0] || 'chatter';
    const displayName = tags['display-name']?.trim() || username;
    const role = resolveRoleFromBadges(tags['badges']);
    const bits = sanitizeBits(tags['bits']);
    const emotes = parseTwitchEmotesTag(tags['emotes']);
    const isHighlighted =
      tags['msg-id'] === 'highlighted-message' || bits > 0;
    const color = tags['color'] && tags['color'].startsWith('#') ? tags['color'] : null;

    // Handle /me ACTION messages cleanly
    let text = trailing;
    if (text.startsWith('\u0001ACTION ') && text.endsWith('\u0001')) {
      text = text.slice(8, -1);
    }

    const parsed: ParsedTwitchIrcLine = {
      type: 'privmsg',
      channel,
      username,
      displayName,
      text,
      role,
      isHighlighted,
      color,
    };
    if (roomId) {
      parsed.roomId = roomId;
    }
    if (emotes.length > 0) {
      parsed.emotes = emotes;
    }
    if (bits > 0) {
      parsed.bits = bits;
    }
    return parsed;
  }

  return { type: 'other' };
}
