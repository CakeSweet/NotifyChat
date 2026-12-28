import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSevenTvEmoteMap,
  buildSevenTvUserUrl,
  isValidSevenTvRoomId,
  mergeThirdPartyEmotes,
  parseSevenTvEmoteSetPayload,
  parseSevenTvUserPayload,
  resolveSevenTvEmoteUrl,
} from './sevenTvEmotes';
import { tokenizeMessageText } from './twitchEmotes';

test('isValidSevenTvRoomId validates numeric Twitch room IDs', () => {
  assert.equal(isValidSevenTvRoomId('70647828'), true);
  assert.equal(isValidSevenTvRoomId(''), false);
  assert.equal(isValidSevenTvRoomId('shroud'), false);
  assert.equal(isValidSevenTvRoomId('123/../456'), false);
  assert.equal(buildSevenTvUserUrl('70647828'), 'https://7tv.io/v3/users/twitch/70647828');
});

test('resolveSevenTvEmoteUrl enforces cdn.7tv.app HTTPS host and picks 2x.webp', () => {
  assert.equal(
    resolveSevenTvEmoteUrl({
      url: '//cdn.7tv.app/emote/63071bb9464de28875c52531',
      files: [{ name: '1x.webp' }, { name: '2x.webp' }],
    }),
    'https://cdn.7tv.app/emote/63071bb9464de28875c52531/2x.webp'
  );
  assert.equal(
    resolveSevenTvEmoteUrl({
      url: 'https://evil.example.com/emote/abc',
      files: [{ name: '2x.webp' }],
    }),
    null
  );
});

test('parseSevenTv payloads extract valid emotes and let channel emotes override global', () => {
  const globalEmotes = parseSevenTvEmoteSetPayload({
    emotes: [
      {
        id: 'global1',
        name: 'KEKW',
        data: {
          host: {
            url: '//cdn.7tv.app/emote/global1',
            files: [{ name: '1x.webp' }, { name: '2x.webp' }],
          },
        },
      },
      {
        id: 'bad/id',
        name: 'BadEmote',
        data: { host: { url: '//cdn.7tv.app/emote/bad', files: [{ name: '2x.webp' }] } },
      },
    ],
  });
  const channelEmotes = parseSevenTvUserPayload({
    emote_set: {
      emotes: [
        {
          id: 'chan1',
          name: 'KEKW',
          data: {
            host: {
              url: '//cdn.7tv.app/emote/chan1',
              files: [{ name: '1x.webp' }],
            },
          },
        },
        {
          id: 'chan2',
          name: 'catJAM',
          data: {
            host: {
              url: '//cdn.7tv.app/emote/chan2',
              files: [{ name: '2x.webp' }],
            },
          },
        },
      ],
    },
  });

  const map = buildSevenTvEmoteMap(globalEmotes, channelEmotes);
  assert.equal(map.size, 2);
  assert.equal(map.get('KEKW')?.url, 'https://cdn.7tv.app/emote/chan1/1x.webp');
  assert.equal(map.get('catJAM')?.url, 'https://cdn.7tv.app/emote/chan2/2x.webp');
});

test('mergeThirdPartyEmotes handles Unicode emojis and never overrides native Twitch emotes', () => {
  const map = buildSevenTvEmoteMap(
    [
      {
        id: 'g1',
        name: 'catJAM',
        url: 'https://cdn.7tv.app/emote/g1/2x.webp',
      },
      {
        id: 'g2',
        name: 'Kappa',
        url: 'https://cdn.7tv.app/emote/g2/2x.webp',
      },
    ],
    []
  );

  // '🔥' is 1 code point (0), ' ' (1), 'Kappa' (2..6 native Twitch), ' ' (7), 'catJAM' (8..13)
  const text = '🔥 Kappa catJAM gg';
  const merged = mergeThirdPartyEmotes(text, [{ id: '25', start: 2, end: 6 }], map);

  assert.deepEqual(merged, [
    { id: '25', start: 2, end: 6 },
    {
      id: '7tv_g1',
      start: 8,
      end: 13,
      url: 'https://cdn.7tv.app/emote/g1/2x.webp',
    },
  ]);

  const segments = tokenizeMessageText(text, merged);
  assert.deepEqual(segments[1], {
    type: 'emote',
    id: '25',
    alt: 'Kappa',
    url1x: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/1.0',
    url2x: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0',
  });
  assert.deepEqual(segments[3], {
    type: 'emote',
    id: '7tv_g1',
    alt: 'catJAM',
    url1x: 'https://cdn.7tv.app/emote/g1/2x.webp',
    url2x: 'https://cdn.7tv.app/emote/g1/2x.webp',
  });
});
