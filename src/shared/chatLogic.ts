export type ChatPlatform = 'twitch' | 'youtube' | 'kick';
export type ChatRole = 'viewer' | 'subscriber' | 'moderator' | 'streamer';
export type AlertTier = 'standard' | 'priority';
export type OverlayPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'custom';
export type OverlayTheme = 'studio-dark' | 'frosted-glass' | 'high-contrast';
export type AppTheme = 'dark-green' | 'dark-purple' | 'dark-blue' | 'dark-red';
export type AppLanguage = 'en' | 'pt';
export type AppView = 'console' | 'overlay' | 'alerts';

export interface CustomOverlayPosition {
  x: number;
  y: number;
}

export type SoundPresetId =
  | 'studio-chime'
  | 'broadcast-ping'
  | 'warm-marimba'
  | 'arcade-coin'
  | 'crystal-bell'
  | 'subtle-knock';

export interface SoundPresetMeta {
  id: SoundPresetId;
  name: string;
  description: string;
  durationLabel: string;
}

export interface CustomSound {
  id: string;
  name: string;
  dataUrl: string;
  sizeBytes: number;
  createdAt: number;
}

export interface OverlayConfig {
  position: OverlayPosition;
  customPosition?: CustomOverlayPosition;
  customWidth?: number;
  customScale?: number;
  theme: OverlayTheme;
  durationSeconds: number;
  maxVisible: number;
  showTimestamp: boolean;
  showRoleLabel: boolean;
  showOnConsoleScreen: boolean;
}

export interface AlertSettings {
  appTheme: AppTheme;
  language: AppLanguage;
  soundEnabled: boolean;
  masterVolume: number;
  selectedSoundId: string;
  prioritySoundId: string;
  cooldownSeconds: number;
  onlyPriorityAlerts: boolean;
  keywordFilter: string;
  desktopNotifications: boolean;
  flashTabTitle: boolean;
  customSounds: CustomSound[];
  overlay: OverlayConfig;
}

export interface ChatMessage {
  id: string;
  author: string;
  text: string;
  role: ChatRole;
  tier: AlertTier;
  timestamp: number;
  soundIdUsed: string | null;
  read: boolean;
  platform?: ChatPlatform;
  emotes?: import('./twitchEmotes.ts').TwitchEmoteSpan[];
  bits?: number;
}

export interface OverlayAlertItem {
  id: string;
  messageId: string;
  author: string;
  text: string;
  role: ChatRole;
  tier: AlertTier;
  soundId: string | null;
  createdAt: number;
  expiresAt: number;
  isTest?: boolean;
  platform?: ChatPlatform;
  emotes?: import('./twitchEmotes.ts').TwitchEmoteSpan[];
  bits?: number;
}

export type WsServerEvent =
  | {
      type: 'init';
      messages: ChatMessage[];
      settings: AlertSettings;
      connectedCount: number;
      twitchStatus: import('./twitchIrc.ts').TwitchStatus;
      youtubeStatus?: import('./youtubeLive.ts').YouTubeStatus;
      kickStatus?: import('./kickLive.ts').KickStatus;
    }
  | {
      type: 'chat:message';
      message: ChatMessage;
      alert: OverlayAlertItem | null;
    }
  | {
      type: 'chat:deleted';
      messageId: string;
    }
  | {
      type: 'chat:cleared';
    }
  | {
      type: 'chat:read';
      messageId?: string;
    }
  | {
      type: 'alert:triggered';
      alert: OverlayAlertItem;
    }
  | {
      type: 'settings:updated';
      settings: AlertSettings;
    }
  | {
      type: 'presence:count';
      connectedCount: number;
    }
  | {
      type: 'twitch:status';
      status: import('./twitchIrc.ts').TwitchStatus;
    }
  | {
      type: 'youtube:status';
      status: import('./youtubeLive.ts').YouTubeStatus;
    }
  | {
      type: 'kick:status';
      status: import('./kickLive.ts').KickStatus;
    }
  | {
      type: 'alerts:cleared';
    };

export type AlertSettingsPatch = Omit<Partial<AlertSettings>, 'overlay'> & {
  overlay?: Partial<OverlayConfig>;
};

export type WsClientEvent =
  | {
      type: 'chat:delete';
      messageId: string;
    }
  | {
      type: 'chat:clear';
    }
  | {
      type: 'chat:mark-read';
      messageId?: string;
    }
  | {
      type: 'alert:test';
      author?: string;
      text?: string;
      tier?: AlertTier;
    }
  | {
      type: 'alert:replay';
      messageId: string;
    }
  | {
      type: 'settings:update';
      settings: AlertSettingsPatch;
    }
  | {
      type: 'twitch:connect';
      channel: string;
    }
  | {
      type: 'twitch:disconnect';
    }
  | {
      type: 'youtube:connect';
      input: string;
    }
  | {
      type: 'youtube:disconnect';
    }
  | {
      type: 'kick:connect';
      input: string;
    }
  | {
      type: 'kick:disconnect';
    }
  | {
      type: 'alerts:clear';
    };

export const SOUND_PRESETS: SoundPresetMeta[] = [
  {
    id: 'studio-chime',
    name: 'Studio Chime',
    description: 'Clean dual-tone harmonic chime for incoming viewer messages',
    durationLabel: '0.45s',
  },
  {
    id: 'broadcast-ping',
    name: 'Broadcast Ping',
    description: 'Crisp on-air cue tone that cuts through game audio',
    durationLabel: '0.32s',
  },
  {
    id: 'warm-marimba',
    name: 'Warm Marimba',
    description: 'Soft wooden mallet interval with gentle decay',
    durationLabel: '0.40s',
  },
  {
    id: 'crystal-bell',
    name: 'Crystal Bell',
    description: 'Bright high-register bell ideal for priority alerts',
    durationLabel: '0.65s',
  },
  {
    id: 'arcade-coin',
    name: 'Arcade Coin',
    description: 'Upbeat retro two-note pickup sound',
    durationLabel: '0.30s',
  },
  {
    id: 'subtle-knock',
    name: 'Subtle Knock',
    description: 'Low-profile desk tap for focus or talk streams',
    durationLabel: '0.18s',
  },
];

export const APP_THEMES: Array<{
  id: AppTheme;
  label: string;
  bgHex: string;
  swatchHex: string;
}> = [
  { id: 'dark-green', label: 'Dark Green', bgHex: '#060F0B', swatchHex: '#34D399' },
  { id: 'dark-purple', label: 'Dark Purple', bgHex: '#0A0714', swatchHex: '#A78BFA' },
  { id: 'dark-blue', label: 'Dark Blue', bgHex: '#070B14', swatchHex: '#38BDF8' },
  { id: 'dark-red', label: 'Dark Red', bgHex: '#120709', swatchHex: '#F87171' },
];

export const APP_LANGUAGES: Array<{ id: AppLanguage; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'pt', label: 'Português' },
];

export const DEFAULT_SETTINGS: AlertSettings = {
  appTheme: 'dark-blue',
  language: 'en',
  soundEnabled: true,
  masterVolume: 0.75,
  selectedSoundId: 'studio-chime',
  prioritySoundId: 'crystal-bell',
  cooldownSeconds: 1,
  onlyPriorityAlerts: false,
  keywordFilter: '',
  desktopNotifications: false,
  flashTabTitle: true,
  customSounds: [],
  overlay: {
    position: 'bottom-left',
    theme: 'studio-dark',
    durationSeconds: 6,
    maxVisible: 3,
    showTimestamp: true,
    showRoleLabel: true,
    showOnConsoleScreen: true,
  },
};

export const INITIAL_SEED_MESSAGES: ChatMessage[] = [];

export type ValidationResult =
  | { valid: true; author: string; text: string }
  | { valid: false; error: string };

export function validateChatMessageInput(authorRaw: string, textRaw: string): ValidationResult {
  const author = typeof authorRaw === 'string' ? authorRaw.trim() : '';
  const text = typeof textRaw === 'string' ? textRaw.trim() : '';

  if (!author) {
    return { valid: false, error: 'Display name is required.' };
  }
  if (author.length > 32) {
    return { valid: false, error: 'Display name must be 32 characters or fewer.' };
  }
  if (!text) {
    return { valid: false, error: 'Message cannot be empty.' };
  }
  if (text.length > 300) {
    return { valid: false, error: 'Message must be 300 characters or fewer.' };
  }

  return { valid: true, author, text };
}

export function resolveSoundSelection(settings: AlertSettings, tier: AlertTier): string {
  const candidate = tier === 'priority' ? settings.prioritySoundId : settings.selectedSoundId;
  const isPreset = SOUND_PRESETS.some((preset) => preset.id === candidate);
  if (isPreset) {
    return candidate;
  }
  const isCustom = settings.customSounds.some((sound) => sound.id === candidate);
  if (isCustom) {
    return candidate;
  }
  return 'studio-chime';
}

export function shouldTriggerAlert(
  message: Pick<ChatMessage, 'text' | 'tier' | 'role'>,
  settings: AlertSettings,
  lastAlertAt: number,
  now: number
): { trigger: boolean; soundId: string | null; reason: string } {
  const soundId = resolveSoundSelection(settings, message.tier);

  if (settings.onlyPriorityAlerts && message.tier !== 'priority') {
    return { trigger: false, soundId: null, reason: 'priority-only' };
  }

  const trimmedKeyword = settings.keywordFilter.trim().toLowerCase();
  if (trimmedKeyword.length > 0) {
    const keywords = trimmedKeyword
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const haystack = message.text.toLowerCase();
    const matched = keywords.some((kw) => haystack.includes(kw));
    if (!matched) {
      return { trigger: false, soundId: null, reason: 'keyword-mismatch' };
    }
  }

  const cooldownMs = Math.max(0, settings.cooldownSeconds) * 1000;
  if (lastAlertAt > 0 && now - lastAlertAt < cooldownMs) {
    return { trigger: false, soundId: null, reason: 'cooldown' };
  }

  if (!settings.soundEnabled || settings.masterVolume <= 0) {
    return { trigger: true, soundId: null, reason: 'visual-only-muted' };
  }

  return { trigger: true, soundId, reason: 'ok' };
}

export function enqueueOverlayAlert(
  queue: OverlayAlertItem[],
  item: OverlayAlertItem,
  maxVisible: number
): OverlayAlertItem[] {
  const limit = Math.max(1, Math.min(8, Math.round(maxVisible)));
  const withoutDuplicate = queue.filter((existing) => existing.id !== item.id);
  const next = [...withoutDuplicate, item];
  if (next.length <= limit) {
    return next;
  }
  return next.slice(next.length - limit);
}

export const UNLIMITED_DURATION_SECONDS = 0;
export const OVERLAY_DURATION_OPTIONS = [
  3,
  6,
  8,
  12,
  15,
  UNLIMITED_DURATION_SECONDS,
] as const;

export function computeAlertExpiresAt(
  createdAt: number,
  durationSeconds: number
): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 0;
  }
  return createdAt + Math.round(durationSeconds * 1000);
}

export function pruneExpiredAlerts(queue: OverlayAlertItem[], now: number): OverlayAlertItem[] {
  return queue.filter((item) => item.expiresAt <= 0 || item.expiresAt > now);
}

export type ChatSortOrder = 'newest' | 'oldest';

export function filterMessages(
  messages: ChatMessage[],
  query: string,
  roleFilter: ChatRole | 'all',
  platformFilter: ChatPlatform | 'all' = 'all'
): ChatMessage[] {
  const normalizedQuery = query.trim().toLowerCase();
  return messages.filter((msg) => {
    if (platformFilter !== 'all') {
      const msgPlatform: ChatPlatform =
        msg.platform === 'youtube'
          ? 'youtube'
          : msg.platform === 'kick'
            ? 'kick'
            : 'twitch';
      if (msgPlatform !== platformFilter) {
        return false;
      }
    }
    if (roleFilter !== 'all' && msg.role !== roleFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      msg.author.toLowerCase().includes(normalizedQuery) ||
      msg.text.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function orderMessages(
  messages: ChatMessage[],
  order: ChatSortOrder
): ChatMessage[] {
  if (order === 'newest') {
    return [...messages].reverse();
  }
  return messages;
}

export function mergeAlertSettings(
  current: AlertSettings,
  patch: AlertSettingsPatch
): AlertSettings {
  const nextVolume =
    typeof patch.masterVolume === 'number'
      ? Math.max(0, Math.min(1, patch.masterVolume))
      : current.masterVolume;

  const nextCooldown =
    typeof patch.cooldownSeconds === 'number'
      ? Math.max(0, Math.min(30, Math.round(patch.cooldownSeconds)))
      : current.cooldownSeconds;

  const nextOverlay: OverlayConfig = {
    ...current.overlay,
    ...(patch.overlay ?? {}),
  };

  const validPositions: OverlayPosition[] = [
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'custom',
  ];
  if (!validPositions.includes(nextOverlay.position)) {
    nextOverlay.position = current.overlay.position;
  }

  if (patch.overlay && 'customPosition' in patch.overlay) {
    if (isValidCustomPositionInput(patch.overlay.customPosition)) {
      nextOverlay.customPosition = clampCustomPosition(patch.overlay.customPosition);
    } else if (patch.overlay.customPosition === undefined) {
      delete nextOverlay.customPosition;
    } else {
      nextOverlay.customPosition = current.overlay.customPosition
        ? clampCustomPosition(current.overlay.customPosition)
        : undefined;
    }
  } else if (nextOverlay.customPosition) {
    nextOverlay.customPosition = clampCustomPosition(nextOverlay.customPosition);
  }

  if (nextOverlay.position === 'custom' && !nextOverlay.customPosition) {
    nextOverlay.customPosition = getCornerDefaultPosition(current.overlay.position);
  }

  if (patch.overlay && 'customWidth' in patch.overlay) {
    if (typeof patch.overlay.customWidth === 'number' && Number.isFinite(patch.overlay.customWidth)) {
      nextOverlay.customWidth = clampCustomWidth(patch.overlay.customWidth);
    } else if (patch.overlay.customWidth === undefined) {
      delete nextOverlay.customWidth;
    }
  } else if (nextOverlay.customWidth !== undefined) {
    nextOverlay.customWidth = clampCustomWidth(nextOverlay.customWidth);
  }

  if (patch.overlay && 'customScale' in patch.overlay) {
    if (typeof patch.overlay.customScale === 'number' && Number.isFinite(patch.overlay.customScale)) {
      nextOverlay.customScale = clampCustomScale(patch.overlay.customScale);
    } else if (patch.overlay.customScale === undefined) {
      delete nextOverlay.customScale;
    }
  } else if (nextOverlay.customScale !== undefined) {
    nextOverlay.customScale = clampCustomScale(nextOverlay.customScale);
  }

  if (
    typeof nextOverlay.durationSeconds === 'number' &&
    nextOverlay.durationSeconds === UNLIMITED_DURATION_SECONDS
  ) {
    nextOverlay.durationSeconds = UNLIMITED_DURATION_SECONDS;
  } else {
    const safeDuration = Number.isFinite(nextOverlay.durationSeconds)
      ? Math.round(nextOverlay.durationSeconds)
      : current.overlay.durationSeconds;
    nextOverlay.durationSeconds =
      safeDuration === UNLIMITED_DURATION_SECONDS
        ? UNLIMITED_DURATION_SECONDS
        : Math.max(2, Math.min(20, safeDuration));
  }
  nextOverlay.maxVisible = Math.max(1, Math.min(6, Math.round(nextOverlay.maxVisible)));

  const nextAppTheme: AppTheme =
    patch.appTheme === 'dark-green' ||
    patch.appTheme === 'dark-purple' ||
    patch.appTheme === 'dark-blue' ||
    patch.appTheme === 'dark-red'
      ? patch.appTheme
      : current.appTheme;

  const nextLanguage: AppLanguage =
    patch.language === 'en' || patch.language === 'pt'
      ? patch.language
      : current.language;

  return {
    ...current,
    ...patch,
    appTheme: nextAppTheme,
    language: nextLanguage,
    masterVolume: nextVolume,
    cooldownSeconds: nextCooldown,
    customSounds: Array.isArray(patch.customSounds) ? patch.customSounds : current.customSounds,
    overlay: nextOverlay,
  };
}

export function formatTimeLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export function countUnreadMessages(messages: ChatMessage[]): number {
  return messages.reduce((count, msg) => (msg.read ? count : count + 1), 0);
}

export function markMessagesRead(messages: ChatMessage[], messageId?: string): ChatMessage[] {
  return messages.map((msg) => {
    if (!messageId || msg.id === messageId) {
      return msg.read ? msg : { ...msg, read: true };
    }
    return msg;
  });
}

export function getRoleDisplayLabel(role: ChatRole): string {
  switch (role) {
    case 'moderator':
      return 'Moderator';
    case 'subscriber':
      return 'Subscriber';
    case 'streamer':
      return 'Streamer';
    default:
      return 'Viewer';
  }
}

function isValidCustomPositionInput(
  value: unknown
): value is CustomOverlayPosition {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y)
  );
}

export function clampCustomPosition(
  pos: CustomOverlayPosition
): CustomOverlayPosition {
  const safeX = Number.isFinite(pos.x) ? Math.max(0, Math.min(100, pos.x)) : 50;
  const safeY = Number.isFinite(pos.y) ? Math.max(0, Math.min(100, pos.y)) : 50;
  return {
    x: Math.round(safeX * 10) / 10,
    y: Math.round(safeY * 10) / 10,
  };
}

export function getCornerDefaultPosition(
  position: OverlayPosition
): CustomOverlayPosition {
  switch (position) {
    case 'top-left':
      return { x: 0, y: 0 };
    case 'top-right':
      return { x: 100, y: 0 };
    case 'bottom-right':
      return { x: 100, y: 100 };
    case 'bottom-left':
      return { x: 0, y: 100 };
    case 'custom':
    default:
      return { x: 50, y: 50 };
  }
}

export function resolveEffectiveOverlayPosition(
  config: Pick<OverlayConfig, 'position' | 'customPosition'>
): CustomOverlayPosition {
  if (config.customPosition && isValidCustomPositionInput(config.customPosition)) {
    return clampCustomPosition(config.customPosition);
  }
  return getCornerDefaultPosition(config.position);
}

export function computePositionFromDrag(
  pointerX: number,
  pointerY: number,
  grabOffsetX: number,
  grabOffsetY: number,
  bounds: { left: number; top: number; width: number; height: number },
  cardSize: { width: number; height: number }
): CustomOverlayPosition {
  const travelW = bounds.width - cardSize.width;
  const travelH = bounds.height - cardSize.height;
  const rawLeft = pointerX - grabOffsetX - bounds.left;
  const rawTop = pointerY - grabOffsetY - bounds.top;
  const x = travelW > 0 ? (rawLeft / travelW) * 100 : 50;
  const y = travelH > 0 ? (rawTop / travelH) * 100 : 50;
  return clampCustomPosition({ x, y });
}

export function nudgeCustomPosition(
  pos: CustomOverlayPosition,
  dx: number,
  dy: number
): CustomOverlayPosition {
  return clampCustomPosition({ x: pos.x + dx, y: pos.y + dy });
}

export const DEFAULT_CUSTOM_WIDTH = 390;
export const MIN_CUSTOM_WIDTH = 220;
export const MAX_CUSTOM_WIDTH = 760;
export const DEFAULT_CUSTOM_SCALE = 1;
export const MIN_CUSTOM_SCALE = 0.65;
export const MAX_CUSTOM_SCALE = 1.8;

export function clampCustomWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_CUSTOM_WIDTH;
  return Math.round(Math.max(MIN_CUSTOM_WIDTH, Math.min(MAX_CUSTOM_WIDTH, width)));
}

export function clampCustomScale(scale: number): number {
  if (!Number.isFinite(scale)) return DEFAULT_CUSTOM_SCALE;
  return Math.round(Math.max(MIN_CUSTOM_SCALE, Math.min(MAX_CUSTOM_SCALE, scale)) * 100) / 100;
}


