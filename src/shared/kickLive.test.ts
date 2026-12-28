import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKickChannelApiUrl,
  buildKickEmoteUrl,
  extractKickChatroomId,
  extractKickRealtimeToken,
  normalizeKickChannel,
  parseKickEmotesAndText,
  parseKickPusherMessage,
  parseKickRealtimeFrames,
} from './kickLive.ts';

test('normalizeKickChannel accepts slug, @handle, URLs, popout URLs, and numeric chatroom IDs', () => {
  assert.deepEqual(normalizeKickChannel('  xQc  '), {
    valid: true,
    input: 'xqc',
    slug: 'xqc',
    directChatroomId: null,
  });
  assert.deepEqual(normalizeKickChannel('@Gaules'), {
    valid: true,
    input: 'gaules',
    slug: 'gaules',
    directChatroomId: null,
  });
  assert.deepEqual(normalizeKickChannel('https://kick.com/popout/My_Channel-1/chat'), {
    valid: true,
    input: 'my_channel-1',
    slug: 'my_channel-1',
    directChatroomId: null,
  });
  assert.deepEqual(normalizeKickChannel('668'), {
    valid: true,
    input: '668',
    slug: '',
    directChatroomId: '668',
  });
  assert.deepEqual(normalizeKickChannel('chatroom:123456'), {
    valid: true,
    input: '123456',
    slug: '',
    directChatroomId: '123456',
  });
  assert.equal(normalizeKickChannel('   ').valid, false);
  assert.equal(normalizeKickChannel('bad channel!').valid, false);
});

test('extractKickChatroomId and URL builders handle valid and invalid payloads', () => {
  assert.equal(buildKickChannelApiUrl('my_channel'), 'https://kick.com/api/v2/channels/my_channel');
  assert.equal(buildKickEmoteUrl('37226'), 'https://files.kick.com/emotes/37226/fullsize');

  assert.deepEqual(
    extractKickChatroomId({ slug: 'gaules', chatroom: { id: 668 } }),
    { chatroomId: '668', channelSlug: 'gaules' }
  );
  assert.deepEqual(
    extractKickChatroomId({ chatroom: { id: '99123' } }),
    { chatroomId: '99123' }
  );
  assert.equal(extractKickChatroomId({ chatroom: { id: 'abc' } }), null);
  assert.equal(extractKickChatroomId(null), null);
});

test('parseKickEmotesAndText resolves inline emotes with Unicode code-point offsets', () => {
  const result = parseKickEmotesAndText('🔥 [emote:37226:KEKW] nice [emote:37215:AYAYA]!');
  assert.equal(result.text, '🔥 KEKW nice AYAYA!');
  assert.equal(result.emotes.length, 2);

  // Code points: 0='🔥', 1=' ', 2..5='KEKW', 6..11=' nice ', 12..16='AYAYA'
  const chars = Array.from(result.text);
  assert.equal(chars.slice(result.emotes[0].start, result.emotes[0].end + 1).join(''), 'KEKW');
  assert.equal(result.emotes[0].url, 'https://files.kick.com/emotes/37226/fullsize');
  assert.equal(chars.slice(result.emotes[1].start, result.emotes[1].end + 1).join(''), 'AYAYA');
  assert.equal(result.emotes[1].url, 'https://files.kick.com/emotes/37215/fullsize');
});

test('parseKickPusherMessage parses control events, modern messages with badges, and legacy messages', () => {
  assert.deepEqual(
    parseKickPusherMessage(JSON.stringify({ event: 'pusher:connection_established', data: '{}' })),
    { type: 'connected' }
  );
  assert.deepEqual(parseKickPusherMessage(JSON.stringify({ event: 'pusher:ping' })), {
    type: 'ping',
  });
  assert.deepEqual(
    parseKickPusherMessage(
      JSON.stringify({
        event: 'pusher_internal:subscription_succeeded',
        channel: 'chatrooms.668.v2',
      })
    ),
    { type: 'subscribed', channel: 'chatrooms.668.v2' }
  );
  assert.deepEqual(
    parseKickPusherMessage(
      JSON.stringify({
        event: 'pusher:error',
        data: JSON.stringify({ message: 'Invalid channel' }),
      })
    ),
    { type: 'error', message: 'Invalid channel' }
  );

  const modern = parseKickPusherMessage(
    JSON.stringify({
      event: 'App\\Events\\ChatMessageEvent',
      data: JSON.stringify({
        id: 'm-1',
        content: 'gg [emote:37226:KEKW]',
        sender: {
          username: 'ModUser',
          identity: {
            color: '#53FC18',
            badges: [{ type: 'moderator' }],
          },
        },
      }),
    })
  );
  assert.equal(modern.type, 'message');
  if (modern.type === 'message') {
    assert.equal(modern.id, 'm-1');
    assert.equal(modern.author, 'ModUser');
    assert.equal(modern.text, 'gg KEKW');
    assert.equal(modern.role, 'moderator');
    assert.equal(modern.color, '#53FC18');
    assert.equal(modern.emotes?.length, 1);
  }

  const broadcaster = parseKickPusherMessage(
    JSON.stringify({
      event: 'App\\Events\\ChatMessageEvent',
      data: {
        id: 'm-2',
        content: 'salve',
        sender: {
          username: 'StreamerBr',
          identity: { badges: [{ type: 'broadcaster' }] },
        },
      },
    })
  );
  assert.equal(broadcaster.type === 'message' ? broadcaster.role : null, 'streamer');

  const sub = parseKickPusherMessage(
    JSON.stringify({
      event: 'App\\Events\\ChatMessageEvent',
      data: {
        id: 'm-3',
        content: 'og here',
        sender: {
          username: 'VipFan',
          identity: { badges: [{ type: 'founder' }] },
        },
      },
    })
  );
  assert.equal(sub.type === 'message' ? sub.role : null, 'subscriber');

  const legacy = parseKickPusherMessage(
    JSON.stringify({
      event: 'App\\Events\\ChatMessageSentEvent',
      data: JSON.stringify({
        message: { id: 'leg-1', message: 'hello from legacy' },
        user: { username: 'LegacyFan' },
      }),
    })
  );
  assert.deepEqual(legacy, {
    type: 'message',
    id: 'leg-1',
    author: 'LegacyFan',
    text: 'hello from legacy',
    role: 'viewer',
    color: null,
  });
});

test('extractKickRealtimeToken and parseKickRealtimeFrames handle Centrifugo protocol frames', () => {
  assert.equal(
    extractKickRealtimeToken({
      data: { token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid-guest-token' },
      message: 'success',
    }),
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid-guest-token'
  );
  assert.equal(extractKickRealtimeToken({ data: { token: '' } }), null);
  assert.equal(extractKickRealtimeToken(null), null);

  const batch = [
    JSON.stringify({ id: 1, connect: { client: 'c1', version: '6.9.7 PRO', ttl: 2700 } }),
    JSON.stringify({ id: 2, subscribe: {} }),
    '{}',
    JSON.stringify({
      push: {
        channel: 'chatrooms.1030228.v2',
        pub: {
          data: {
            event: 'App\\Events\\ChatMessageEvent',
            data: JSON.stringify({
              id: 'live-1',
              content: '[emote:6203622:smokie_mcgreenw]',
              sender: {
                username: 'Rocke1',
                identity: {
                  color: '#75FD46',
                  badges: [{ type: 'subscriber', text: 'Subscriber', count: 6 }],
                },
              },
            }),
          },
        },
      },
    }),
    JSON.stringify({ id: 3, error: { code: 105, message: 'already subscribed' } }),
    JSON.stringify({ id: 4, error: { code: 103, message: 'permission denied' } }),
  ].join('\n');

  const parsed = parseKickRealtimeFrames(batch);
  assert.equal(parsed.length, 6);
  assert.deepEqual(parsed[0], { type: 'connected' });
  assert.deepEqual(parsed[1], { type: 'subscribed', channel: '' });
  assert.deepEqual(parsed[2], { type: 'ping' });
  assert.equal(parsed[3].type, 'message');
  if (parsed[3].type === 'message') {
    assert.equal(parsed[3].id, 'live-1');
    assert.equal(parsed[3].author, 'Rocke1');
    assert.equal(parsed[3].text, 'smokie_mcgreenw');
    assert.equal(parsed[3].role, 'subscriber');
    assert.equal(parsed[3].emotes?.length, 1);
  }
  assert.deepEqual(parsed[4], { type: 'subscribed', channel: '' });
  assert.deepEqual(parsed[5], { type: 'error', message: 'permission denied' });
});
