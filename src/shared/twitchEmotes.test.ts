import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCheermoteUrl,
  buildEmoteUrl,
  parseTwitchEmotesTag,
  resolveCheerTier,
  sanitizeBits,
  sanitizeEmoteSpans,
  tokenizeMessageText,
} from './twitchEmotes';

test('parseTwitchEmotesTag parses global and v2 subscriber emotes, sorts, and drops invalid/overlapping spans', () => {
  const parsed = parseTwitchEmotesTag(
    'emotesv2_abc123def:10-16/25:0-4,6-10/bad!id:0-2/30:20-18/42:2-4'
  );
  assert.deepEqual(parsed, [
    { id: '25', start: 0, end: 4 },
    { id: '25', start: 6, end: 10 },
  ]);

  const mixed = parseTwitchEmotesTag('emotesv2_sub99:12-20/25:0-4');
  assert.deepEqual(mixed, [
    { id: '25', start: 0, end: 4 },
    { id: 'emotesv2_sub99', start: 12, end: 20 },
  ]);

  assert.deepEqual(parseTwitchEmotesTag(''), []);
  assert.deepEqual(parseTwitchEmotesTag(undefined), []);
});

test('tokenizeMessageText handles fast path for plain messages without scanning cheermotes', () => {
  assert.deepEqual(tokenizeMessageText('Cheer100 nice stream!'), [
    { type: 'text', text: 'Cheer100 nice stream!' },
  ]);
  assert.deepEqual(tokenizeMessageText('Cheer100 nice stream!', [], 0), [
    { type: 'text', text: 'Cheer100 nice stream!' },
  ]);
});

test('tokenizeMessageText handles Unicode emojis before emotes using code-point indices', () => {
  // '🔥' is 2 UTF-16 code units but 1 Unicode code point (index 0)
  // ' ' is index 1, 'Kappa' is indices 2..6
  const text = '🔥 Kappa gg';
  const segments = tokenizeMessageText(text, [{ id: '25', start: 2, end: 6 }]);
  assert.deepEqual(segments, [
    { type: 'text', text: '🔥 ' },
    {
      type: 'emote',
      id: '25',
      alt: 'Kappa',
      url1x: buildEmoteUrl('25', '1.0'),
      url2x: buildEmoteUrl('25', '2.0'),
    },
    { type: 'text', text: ' gg' },
  ]);
});

test('tokenizeMessageText renders cheermotes and subscriber emotes together when bits > 0', () => {
  const text = 'Cheer100 mySubEmote Kappa1000!';
  const start = text.indexOf('mySubEmote');
  const end = start + 'mySubEmote'.length - 1;
  const segments = tokenizeMessageText(
    text,
    [{ id: 'emotesv2_mySub01', start, end }],
    1100
  );

  assert.deepEqual(segments, [
    {
      type: 'cheermote',
      prefix: 'cheer',
      amount: 100,
      tier: 100,
      color: '#9c3ee8',
      url1x: buildCheermoteUrl('cheer', 100, '1'),
      url2x: buildCheermoteUrl('cheer', 100, '2'),
    },
    { type: 'text', text: ' ' },
    {
      type: 'emote',
      id: 'emotesv2_mySub01',
      alt: 'mySubEmote',
      url1x: buildEmoteUrl('emotesv2_mySub01', '1.0'),
      url2x: buildEmoteUrl('emotesv2_mySub01', '2.0'),
    },
    { type: 'text', text: ' ' },
    {
      type: 'cheermote',
      prefix: 'kappa',
      amount: 1000,
      tier: 1000,
      color: '#1db2a5',
      url1x: buildCheermoteUrl('kappa', 1000, '1'),
      url2x: buildCheermoteUrl('kappa', 1000, '2'),
    },
    { type: 'text', text: '!' },
  ]);
});

test('resolveCheerTier and sanitizers enforce bounds and valid shapes', () => {
  assert.equal(resolveCheerTier(1).tier, 1);
  assert.equal(resolveCheerTier(99).tier, 1);
  assert.equal(resolveCheerTier(100).tier, 100);
  assert.equal(resolveCheerTier(1000).tier, 1000);
  assert.equal(resolveCheerTier(5000).tier, 5000);
  assert.equal(resolveCheerTier(10000).tier, 10000);
  assert.equal(sanitizeBits('250'), 250);
  assert.equal(sanitizeBits(-5), 0);
  assert.equal(sanitizeBits('invalid'), 0);
  assert.equal(sanitizeBits(999_999_999), 10_000_000);
  assert.deepEqual(
    sanitizeEmoteSpans([
      { id: '25', start: 0, end: 4 },
      { id: '../bad', start: 5, end: 8 },
      { id: '30', start: 6, end: 9 },
    ]),
    [
      { id: '25', start: 0, end: 4 },
      { id: '30', start: 6, end: 9 },
    ]
  );
});
