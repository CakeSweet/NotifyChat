import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  countUnreadMessages,
  enqueueOverlayAlert,
  filterMessages,
  markMessagesRead,
  mergeAlertSettings,
  orderMessages,
  pruneExpiredAlerts,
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
