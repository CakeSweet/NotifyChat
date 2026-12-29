import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  UNLIMITED_DURATION_SECONDS,
  clampCustomPosition,
  clampCustomScale,
  clampCustomWidth,
  computeAlertExpiresAt,
  computePositionFromDrag,
  countUnreadMessages,
  enqueueOverlayAlert,
  filterMessages,
  getCornerDefaultPosition,
  markMessagesRead,
  mergeAlertSettings,
  nudgeCustomPosition,
  orderMessages,
  pruneExpiredAlerts,
  resolveEffectiveOverlayPosition,
  resolveSoundSelection,
  shouldTriggerAlert,
  validateChatMessageInput,
  type AlertSettings,
  type ChatMessage,
  type OverlayAlertItem,
} from './chatLogic';

test('validateChatMessageInput rejects empty author or message and trims valid input', () => {
  assert.deepEqual(validateChatMessageInput('   ', 'Hello'), {
    valid: false,
    error: 'Display name is required.',
  });
  assert.deepEqual(validateChatMessageInput('Alex', '   '), {
    valid: false,
    error: 'Message cannot be empty.',
  });
  assert.deepEqual(validateChatMessageInput('  Alex  ', '  Nice clutch!  '), {
    valid: true,
    author: 'Alex',
    text: 'Nice clutch!',
  });
});

test('validateChatMessageInput enforces length bounds', () => {
  const longAuthor = 'A'.repeat(33);
  const longMessage = 'M'.repeat(301);
  assert.equal(validateChatMessageInput(longAuthor, 'Hi').valid, false);
  assert.equal(validateChatMessageInput('Alex', longMessage).valid, false);
});

test('shouldTriggerAlert respects cooldown, priority filter, keyword filter, and mute', () => {
  const baseMessage = {
    text: 'Hey streamer can you check discord?',
    tier: 'standard' as const,
    role: 'viewer' as const,
  };

  // Standard ok outside cooldown
  const ok = shouldTriggerAlert(baseMessage, DEFAULT_SETTINGS, 0, 5000);
  assert.equal(ok.trigger, true);
  assert.equal(ok.soundId, 'studio-chime');
  assert.equal(ok.reason, 'ok');

  // Inside 1s cooldown
  const cooled = shouldTriggerAlert(baseMessage, DEFAULT_SETTINGS, 4500, 5000);
  assert.equal(cooled.trigger, false);
  assert.equal(cooled.reason, 'cooldown');

  // Priority only blocks standard
  const priorityOnly: AlertSettings = { ...DEFAULT_SETTINGS, onlyPriorityAlerts: true };
  assert.equal(shouldTriggerAlert(baseMessage, priorityOnly, 0, 5000).trigger, false);
  assert.equal(
    shouldTriggerAlert({ ...baseMessage, tier: 'priority' }, priorityOnly, 0, 5000).soundId,
    'crystal-bell'
  );

  // Keyword filter matches comma-separated words
  const kwSettings: AlertSettings = { ...DEFAULT_SETTINGS, keywordFilter: 'question, discord' };
  assert.equal(shouldTriggerAlert(baseMessage, kwSettings, 0, 5000).trigger, true);
  assert.equal(
    shouldTriggerAlert({ ...baseMessage, text: 'GG!' }, kwSettings, 0, 5000).trigger,
    false
  );

  // Muted triggers visual overlay alert with null soundId
  const muted: AlertSettings = { ...DEFAULT_SETTINGS, soundEnabled: false };
  const mutedRes = shouldTriggerAlert(baseMessage, muted, 0, 5000);
  assert.equal(mutedRes.trigger, true);
  assert.equal(mutedRes.soundId, null);
  assert.equal(mutedRes.reason, 'visual-only-muted');
});

test('resolveSoundSelection falls back cleanly when custom sound is absent', () => {
  const settings: AlertSettings = {
    ...DEFAULT_SETTINGS,
    selectedSoundId: 'custom-missing-id',
  };
  assert.equal(resolveSoundSelection(settings, 'standard'), 'studio-chime');
});

test('enqueueOverlayAlert is idempotent and enforces maxVisible cap', () => {
  const makeAlert = (id: string, createdAt: number): OverlayAlertItem => ({
    id,
    messageId: `msg-${id}`,
    author: `User ${id}`,
    text: `Text ${id}`,
    role: 'viewer',
    tier: 'standard',
    soundId: 'studio-chime',
    createdAt,
    expiresAt: createdAt + 6000,
  });

  let queue: OverlayAlertItem[] = [];
  queue = enqueueOverlayAlert(queue, makeAlert('1', 1000), 2);
  queue = enqueueOverlayAlert(queue, makeAlert('1', 1000), 2);
  assert.equal(queue.length, 1);

  queue = enqueueOverlayAlert(queue, makeAlert('2', 2000), 2);
  queue = enqueueOverlayAlert(queue, makeAlert('3', 3000), 2);
  assert.deepEqual(
    queue.map((a) => a.id),
    ['2', '3']
  );
});

test('pruneExpiredAlerts removes alerts past expiresAt', () => {
  const items: OverlayAlertItem[] = [
    {
      id: 'a1',
      messageId: 'm1',
      author: 'A',
      text: 'Old',
      role: 'viewer',
      tier: 'standard',
      soundId: null,
      createdAt: 1000,
      expiresAt: 4000,
    },
    {
      id: 'a2',
      messageId: 'm2',
      author: 'B',
      text: 'Fresh',
      role: 'viewer',
      tier: 'standard',
      soundId: null,
      createdAt: 3000,
      expiresAt: 9000,
    },
  ];
  const remaining = pruneExpiredAlerts(items, 5000);
  assert.deepEqual(
    remaining.map((a) => a.id),
    ['a2']
  );
});

test('filterMessages and mergeAlertSettings behave deterministically', () => {
  const messages: ChatMessage[] = [
    {
      id: '1',
      author: 'Maya',
      text: 'Audio is great',
      role: 'moderator',
      tier: 'standard',
      timestamp: 1000,
      soundIdUsed: null,
      read: true,
    },
    {
      id: '2',
      author: 'Kai',
      text: 'Watch the flank!',
      role: 'viewer',
      tier: 'priority',
      timestamp: 2000,
      soundIdUsed: 'crystal-bell',
      read: false,
    },
  ];

  assert.equal(filterMessages(messages, 'flank', 'all').length, 1);
  assert.equal(filterMessages(messages, '', 'moderator').length, 1);
  assert.equal(countUnreadMessages(messages), 1);

  const afterSingleRead = markMessagesRead(messages, '2');
  assert.equal(countUnreadMessages(afterSingleRead), 0);

  const merged = mergeAlertSettings(DEFAULT_SETTINGS, {
    appTheme: 'dark-purple',
    language: 'pt',
    masterVolume: 2.5,
    overlay: { durationSeconds: 99, maxVisible: 0, position: 'top-right' },
  });
  assert.equal(merged.appTheme, 'dark-purple');
  assert.equal(merged.language, 'pt');
  assert.equal(merged.masterVolume, 1);
  assert.equal(merged.overlay.durationSeconds, 20);
  assert.equal(merged.overlay.maxVisible, 1);
  assert.equal(merged.overlay.position, 'top-right');

  const invalidThemeMerged = mergeAlertSettings(merged, {
    appTheme: 'neon-pink' as AlertSettings['appTheme'],
    language: 'fr' as AlertSettings['language'],
  });
  assert.equal(invalidThemeMerged.appTheme, 'dark-purple');
  assert.equal(invalidThemeMerged.language, 'pt');

  const redThemeMerged = mergeAlertSettings(merged, {
    appTheme: 'dark-red',
  });
  assert.equal(redThemeMerged.appTheme, 'dark-red');
});

test('orderMessages orders newest-first without mutating source array', () => {
  const messages: ChatMessage[] = [
    {
      id: 'old',
      author: 'A',
      text: 'first',
      role: 'viewer',
      tier: 'standard',
      timestamp: 1000,
      soundIdUsed: null,
      read: true,
    },
    {
      id: 'new',
      author: 'B',
      text: 'latest',
      role: 'subscriber',
      tier: 'priority',
      timestamp: 2000,
      soundIdUsed: null,
      read: false,
    },
  ];

  assert.deepEqual(
    orderMessages(messages, 'newest').map((m) => m.id),
    ['new', 'old']
  );
  assert.deepEqual(
    orderMessages(messages, 'oldest').map((m) => m.id),
    ['old', 'new']
  );
  assert.deepEqual(
    messages.map((m) => m.id),
    ['old', 'new']
  );
});

test('filterMessages filters by platform with legacy messages defaulting to twitch', () => {
  const messages: ChatMessage[] = [
    {
      id: 'legacy',
      author: 'OldViewer',
      text: 'hi',
      role: 'viewer',
      tier: 'standard',
      timestamp: 1000,
      soundIdUsed: null,
      read: false,
    },
    {
      id: 'tw',
      platform: 'twitch',
      author: 'TwViewer',
      text: 'pog',
      role: 'subscriber',
      tier: 'standard',
      timestamp: 2000,
      soundIdUsed: null,
      read: false,
    },
    {
      id: 'yt',
      platform: 'youtube',
      author: 'YtViewer',
      text: 'super!',
      role: 'viewer',
      tier: 'priority',
      timestamp: 3000,
      soundIdUsed: null,
      read: false,
    },
    {
      id: 'kk',
      platform: 'kick',
      author: 'KickViewer',
      text: 'kekw!',
      role: 'subscriber',
      tier: 'standard',
      timestamp: 4000,
      soundIdUsed: null,
      read: false,
    },
  ];

  assert.equal(filterMessages(messages, '', 'all', 'all').length, 4);
  assert.deepEqual(
    filterMessages(messages, '', 'all', 'twitch').map((m) => m.id),
    ['legacy', 'tw']
  );
  assert.deepEqual(
    filterMessages(messages, '', 'all', 'youtube').map((m) => m.id),
    ['yt']
  );
  assert.deepEqual(
    filterMessages(messages, '', 'all', 'kick').map((m) => m.id),
    ['kk']
  );
});

test('custom overlay position helpers clamp, map corners, drag, and nudge cleanly', () => {
  assert.deepEqual(clampCustomPosition({ x: -12, y: 145.67 }), { x: 0, y: 100 });
  assert.deepEqual(clampCustomPosition({ x: 33.34, y: 66.66 }), { x: 33.3, y: 66.7 });
  assert.deepEqual(clampCustomPosition({ x: Number.NaN, y: Number.POSITIVE_INFINITY }), {
    x: 50,
    y: 50,
  });

  assert.deepEqual(getCornerDefaultPosition('top-left'), { x: 0, y: 0 });
  assert.deepEqual(getCornerDefaultPosition('top-right'), { x: 100, y: 0 });
  assert.deepEqual(getCornerDefaultPosition('bottom-left'), { x: 0, y: 100 });
  assert.deepEqual(getCornerDefaultPosition('bottom-right'), { x: 100, y: 100 });

  assert.deepEqual(
    resolveEffectiveOverlayPosition({ position: 'top-right' }),
    { x: 100, y: 0 }
  );
  assert.deepEqual(
    resolveEffectiveOverlayPosition({
      position: 'custom',
      customPosition: { x: 42.5, y: 18 },
    }),
    { x: 42.5, y: 18 }
  );

  // Stage 1000x600, card 200x100 => travel 800x500
  const draggedCenter = computePositionFromDrag(
    450,
    300,
    50,
    50,
    { left: 0, top: 0, width: 1000, height: 600 },
    { width: 200, height: 100 }
  );
  assert.deepEqual(draggedCenter, { x: 50, y: 50 });

  const draggedPastEdge = computePositionFromDrag(
    1200,
    -50,
    20,
    20,
    { left: 0, top: 0, width: 1000, height: 600 },
    { width: 200, height: 100 }
  );
  assert.deepEqual(draggedPastEdge, { x: 100, y: 0 });

  assert.deepEqual(nudgeCustomPosition({ x: 96, y: 2 }, 10, -5), { x: 100, y: 0 });

  const mergedCustom = mergeAlertSettings(DEFAULT_SETTINGS, {
    overlay: { position: 'custom', customPosition: { x: 120, y: 24.44 } },
  });
  assert.equal(mergedCustom.overlay.position, 'custom');
  assert.deepEqual(mergedCustom.overlay.customPosition, { x: 100, y: 24.4 });

  const fallbackCustom = mergeAlertSettings(DEFAULT_SETTINGS, {
    overlay: { position: 'custom' },
  });
  assert.deepEqual(fallbackCustom.overlay.customPosition, { x: 0, y: 100 });

  assert.equal(clampCustomWidth(100), 220);
  assert.equal(clampCustomWidth(999), 760);
  assert.equal(clampCustomWidth(452.6), 453);
  assert.equal(clampCustomWidth(Number.NaN), 390);

  assert.equal(clampCustomScale(0.2), 0.65);
  assert.equal(clampCustomScale(3.5), 1.8);
  assert.equal(clampCustomScale(1.234), 1.23);
  assert.equal(clampCustomScale(Number.POSITIVE_INFINITY), 1);

  const mergedSize = mergeAlertSettings(DEFAULT_SETTINGS, {
    overlay: { position: 'custom', customWidth: 520, customScale: 1.25 },
  });
  assert.equal(mergedSize.overlay.customWidth, 520);
  assert.equal(mergedSize.overlay.customScale, 1.25);
});

test('unlimited alert duration preserves default 6s and never expires', () => {
  assert.equal(DEFAULT_SETTINGS.overlay.durationSeconds, 6);
  assert.equal(computeAlertExpiresAt(1000, 6), 7000);
  assert.equal(computeAlertExpiresAt(1000, UNLIMITED_DURATION_SECONDS), 0);
  assert.equal(computeAlertExpiresAt(1000, -1), 0);

  const unlimitedMerged = mergeAlertSettings(DEFAULT_SETTINGS, {
    overlay: { durationSeconds: UNLIMITED_DURATION_SECONDS },
  });
  assert.equal(unlimitedMerged.overlay.durationSeconds, 0);

  const negativeClamped = mergeAlertSettings(DEFAULT_SETTINGS, {
    overlay: { durationSeconds: -5 },
  });
  assert.equal(negativeClamped.overlay.durationSeconds, 2);

  const smallPositiveClamped = mergeAlertSettings(DEFAULT_SETTINGS, {
    overlay: { durationSeconds: 1 },
  });
  assert.equal(smallPositiveClamped.overlay.durationSeconds, 2);

  const items: OverlayAlertItem[] = [
    {
      id: 'forever',
      messageId: 'm1',
      author: 'A',
      text: 'Pinned',
      role: 'viewer',
      tier: 'standard',
      soundId: null,
      createdAt: 1000,
      expiresAt: 0,
    },
    {
      id: 'timed',
      messageId: 'm2',
      author: 'B',
      text: 'Soon gone',
      role: 'viewer',
      tier: 'standard',
      soundId: null,
      createdAt: 1000,
      expiresAt: 5000,
    },
  ];
  assert.deepEqual(
    pruneExpiredAlerts(items, 999999999).map((a) => a.id),
    ['forever']
  );
});
