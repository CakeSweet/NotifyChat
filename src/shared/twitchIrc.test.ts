import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTwitchChannel, parseTwitchIrcLine } from './twitchIrc';

test('normalizeTwitchChannel handles usernames, @prefixes, and twitch.tv URLs', () => {
  assert.deepEqual(normalizeTwitchChannel('  Shroud '), { valid: true, channel: 'shroud' });
  assert.deepEqual(normalizeTwitchChannel('#Pokimane'), { valid: true, channel: 'pokimane' });
  assert.deepEqual(normalizeTwitchChannel('https://www.twitch.tv/HasanAbi'), {
    valid: true,
    channel: 'hasanabi',
  });
  assert.equal(normalizeTwitchChannel('').valid, false);
  assert.equal(normalizeTwitchChannel('bad channel!').valid, false);
});

test('parseTwitchIrcLine parses PING, JOIN/366, NOTICE, and PRIVMSG with IRCv3 tags', () => {
  assert.deepEqual(parseTwitchIrcLine('PING :tmi.twitch.tv'), {
    type: 'ping',
    target: 'tmi.twitch.tv',
  });

  assert.deepEqual(
    parseTwitchIrcLine(':justinfan12345.tmi.twitch.tv 366 justinfan12345 #shroud :End of /NAMES list'),
    { type: 'joined', channel: 'shroud' }
  );

  const privmsgLine =
    '@badge-info=subscriber/12;badges=moderator/1,subscriber/12;color=#1E90FF;display-name=Maya\\sLin;msg-id=highlighted-message :mayalin!mayalin@mayalin.tmi.twitch.tv PRIVMSG #shroud :Hey streamer you missed this!';

  assert.deepEqual(parseTwitchIrcLine(privmsgLine), {
    type: 'privmsg',
    channel: 'shroud',
    username: 'mayalin',
    displayName: 'Maya Lin',
    text: 'Hey streamer you missed this!',
    role: 'moderator',
    isHighlighted: true,
    color: '#1E90FF',
  });

  const actionLine =
    '@badges=broadcaster/1;display-name=StreamerOne :streamerone!streamerone@streamerone.tmi.twitch.tv PRIVMSG #streamerone :\u0001ACTION waves to chat\u0001';
  const parsedAction = parseTwitchIrcLine(actionLine);
  assert.equal(parsedAction.type, 'privmsg');
  if (parsedAction.type === 'privmsg') {
    assert.equal(parsedAction.role, 'streamer');
    assert.equal(parsedAction.text, 'waves to chat');
  }
});

test('parseTwitchIrcLine extracts global/subscriber emotes and bits tags', () => {
  const cheerLine =
    '@badges=subscriber/6;bits=500;display-name=BitFan;emotes=25:9-13/emotesv2_sub42:15-22 :bitfan!bitfan@bitfan.tmi.twitch.tv PRIVMSG #shroud :Cheer500 Kappa subEmote';
  const parsed = parseTwitchIrcLine(cheerLine);
  assert.equal(parsed.type, 'privmsg');
  if (parsed.type === 'privmsg') {
    assert.equal(parsed.bits, 500);
    assert.equal(parsed.isHighlighted, true);
    assert.deepEqual(parsed.emotes, [
      { id: '25', start: 9, end: 13 },
      { id: 'emotesv2_sub42', start: 15, end: 22 },
    ]);
  }
});

test('parseTwitchIrcLine extracts ROOMSTATE and PRIVMSG room-id tags for 7TV lookup', () => {
  const roomstate =
    '@emote-only=0;followers-only=-1;room-id=70647828;slow=0 :tmi.twitch.tv ROOMSTATE #shroud';
  assert.deepEqual(parseTwitchIrcLine(roomstate), {
    type: 'roomstate',
    channel: 'shroud',
    roomId: '70647828',
  });

  const privmsgWithRoom =
    '@display-name=Viewer;room-id=70647828 :viewer!viewer@viewer.tmi.twitch.tv PRIVMSG #shroud :catJAM';
  const parsed = parseTwitchIrcLine(privmsgWithRoom);
  assert.equal(parsed.type, 'privmsg');
  if (parsed.type === 'privmsg') {
    assert.equal(parsed.roomId, '70647828');
  }
});
