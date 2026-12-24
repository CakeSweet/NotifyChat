import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLiveChatBootstrap,
  extractVideoInfoFromHtml,
  isAllowedYouTubeApiKey,
  isAllowedYouTubePageUrl,
  normalizeYouTubeTarget,
  parseLiveChatResponse,
} from './youtubeLive';

test('normalizeYouTubeTarget accepts @handles, channel URLs, watch URLs, youtu.be, and rejects untrusted hosts', () => {
  assert.deepEqual(normalizeYouTubeTarget('@LofiGirl'), {
    valid: true,
    input: '@LofiGirl',
    canonicalLabel: '@LofiGirl',
    pageUrl: 'https://www.youtube.com/@LofiGirl/live',
  });

  assert.deepEqual(normalizeYouTubeTarget('https://www.youtube.com/watch?v=jfKfPfyJRdk'), {
    valid: true,
    input: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    canonicalLabel: 'jfKfPfyJRdk',
    pageUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    directVideoId: 'jfKfPfyJRdk',
  });

  assert.deepEqual(normalizeYouTubeTarget('https://youtu.be/jfKfPfyJRdk'), {
    valid: true,
    input: 'https://youtu.be/jfKfPfyJRdk',
    canonicalLabel: 'jfKfPfyJRdk',
    pageUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    directVideoId: 'jfKfPfyJRdk',
  });

  assert.equal(normalizeYouTubeTarget('https://www.youtube.com/channel/UCSJ4gkVC6NrvII8umztf0Ow').valid, true);
  assert.equal(normalizeYouTubeTarget('https://evil.example.com/@LofiGirl').valid, false);
  assert.equal(normalizeYouTubeTarget('').valid, false);
  assert.equal(isAllowedYouTubePageUrl('https://www.youtube.com/@LofiGirl/live'), true);
  assert.equal(isAllowedYouTubePageUrl('http://127.0.0.1:8080/live'), false);
  assert.equal(isAllowedYouTubeApiKey('AIzaSyA1234567890_abcdef-GHIJ'), true);
  assert.equal(isAllowedYouTubeApiKey('bad key!'), false);
});

test('extractVideoInfoFromHtml and extractLiveChatBootstrap parse public YouTube HTML safely', () => {
  const html = `
    <html>
      <head><link rel="canonical" href="https://www.youtube.com/watch?v=jfKfPfyJRdk"></head>
      <script>
        var cfg = {"INNERTUBE_API_KEY":"AIzaSyTestKey1234567890_abcd","INNERTUBE_CLIENT_VERSION":"2.20250101.01.00","isLiveNow":true,"ownerChannelName":"Lofi Girl"};
        var ytInitialData = {"contents":{"liveChatRenderer":{"continuations":[{"invalidationContinuationData":{"continuation":"CONT_TOKEN_ABC"}}]}}};
      </script>
    </html>
  `;

  const info = extractVideoInfoFromHtml(html);
  assert.equal(info.videoId, 'jfKfPfyJRdk');
  assert.equal(info.channelTitle, 'Lofi Girl');
  assert.equal(info.isLive, true);

  const boot = extractLiveChatBootstrap(html);
  assert.deepEqual(boot, {
    apiKey: 'AIzaSyTestKey1234567890_abcd',
    clientVersion: '2.20250101.01.00',
    continuation: 'CONT_TOKEN_ABC',
  });
});

test('parseLiveChatResponse parses text, emojis, Super Chat priority, membership, and continuation', () => {
  const poll = parseLiveChatResponse({
    continuationContents: {
      liveChatContinuation: {
        continuations: [
          {
            timedContinuationData: {
              continuation: 'NEXT_CONT_123',
              timeoutMs: 2500,
            },
          },
        ],
        actions: [
          {
            addChatItemAction: {
              item: {
                liveChatTextMessageRenderer: {
                  id: 'yt-msg-1',
                  authorName: { simpleText: 'CarlosYT' },
                  authorBadges: [
                    {
                      liveChatAuthorBadgeRenderer: {
                        icon: { iconType: 'MODERATOR' },
                        tooltip: 'Moderator',
                      },
                    },
                  ],
                  message: {
                    runs: [
                      { text: 'Oi ' },
                      {
                        emoji: {
                          emojiId: 'custom_wave',
                          shortcuts: [':wave:'],
                          image: {
                            thumbnails: [
                              { url: 'https://yt3.ggpht.com/wave-icon=w24-h24' },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
          {
            addChatItemAction: {
              item: {
                liveChatPaidMessageRenderer: {
                  id: 'yt-msg-2',
                  authorName: { simpleText: 'SuperFan' },
                  purchaseAmountText: { simpleText: 'R$ 20,00' },
                  message: {
                    runs: [{ text: 'Boa live!' }],
                  },
                },
              },
            },
          },
          {
            addChatItemAction: {
              item: {
                liveChatMembershipItemRenderer: {
                  id: 'yt-msg-3',
                  authorName: { simpleText: 'NovoMembro' },
                  headerPrimaryText: { simpleText: 'Welcome to the club!' },
                },
              },
            },
          },
        ],
      },
    },
  });

  assert.equal(poll.continuation, 'NEXT_CONT_123');
  assert.equal(poll.timeoutMs, 2500);
  assert.equal(poll.messages.length, 3);
  assert.equal(poll.messages[0].role, 'moderator');
  assert.equal(poll.messages[0].tier, 'standard');
  assert.equal(poll.messages[0].text, 'Oi :wave:');
  assert.deepEqual(poll.messages[0].emotes, [
    {
      id: 'yt_custom_wave',
      start: 3,
      end: 8,
      url: 'https://yt3.ggpht.com/wave-icon=w24-h24',
    },
  ]);
  assert.equal(poll.messages[1].tier, 'priority');
  assert.equal(poll.messages[1].text, '[R$ 20,00] Boa live!');
  assert.equal(poll.messages[2].role, 'subscriber');
  assert.equal(poll.messages[2].tier, 'priority');
});
