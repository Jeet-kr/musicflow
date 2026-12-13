import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYouTube, playbackPosition, transition, type Room, type Track } from '../lib/model';
const now = 1_000_000;
const song: Track = { id: 'abcdefghijk', title: 'A song', artist: 'An artist', duration: 180, addedBy: 'Host' };
function room(): Room { return { id: 'room', title: 'Room', host: 'host', members: [{ id: 'host', nickname: 'Host', avatar: 'cat' }, { id: 'guest', nickname: 'Guest', avatar: 'bunny' }], queue: [song], current: 0, playing: false, position: 0, updatedAt: now, revision: 0, createdAt: now, expiresAt: now + 86400000, mood: 'After hours' }; }
test('invited guests can add songs but cannot take over playback, settings or close rooms', () => {
  const initial = room();
  for (const action of [{ type: 'play' }, { type: 'pause' }, { type: 'next' }, { type: 'seek', position: 5 }, { type: 'remove', index: 0 }, { type: 'mood', mood: 'Daydream' }, { type: 'close' }] as const) assert.throws(() => transition(initial, 'guest', action, [], now), /Only the host/);
  const next = transition(initial, 'guest', { type: 'add', videoId: '12345678901' }, [{ ...song, id: '12345678901' }], now);
  assert.equal(next.queue[1].addedBy, 'Guest'); assert.equal(initial.queue.length, 1);
});
test('unknown members and expired rooms cannot be modified', () => {
  assert.throws(() => transition(room(), 'stranger', { type: 'pause' }, [], now), /Join/);
  assert.throws(() => transition({ ...room(), expiresAt: now }, 'host', { type: 'play' }, [], now), /expired/);
});
test('host playback clock pauses, resumes, and clamps to video duration', () => {
  const playing = transition(room(), 'host', { type: 'play' }, [], now);
  assert.equal(playbackPosition(playing, now + 5300), 5.3);
  const paused = transition(playing, 'host', { type: 'pause' }, [], now + 5300);
  assert.equal(playbackPosition(paused, now + 15000), 5.3);
  const resumed = transition(paused, 'host', { type: 'play' }, [], now + 15000);
  assert.equal(playbackPosition(resumed, now + 17000), 7.3);
  assert.equal(playbackPosition(resumed, now + 999999), 180);
});
test('duplicate tracks are skipped, import belongs to host, and queue limit is enforced', () => {
  const initial = room();
  const next = transition(initial, 'host', { type: 'import', playlistId: 'abcdefghijk' }, [song, { ...song, id: '12345678901' }, { ...song, id: '12345678901' }], now);
  assert.equal(next.queue.length, 2);
  assert.throws(() => transition(initial, 'guest', { type: 'import', playlistId: 'abcdefghijk' }, [], now), /Only the host/);
  initial.queue = Array.from({ length: 100 }, (_, i) => ({ ...song, id: String(i) }));
  assert.throws(() => transition(initial, 'host', { type: 'add', videoId: song.id }, [song], now), /100 songs/);
});
test('removal keeps current selection stable; deleting current song pauses', () => {
  const initial = { ...room(), current: 1, playing: true, queue: [song, { ...song, id: '12345678901' }] };
  const next = transition(initial, 'host', { type: 'remove', index: 0 }, [], now);
  assert.equal(next.queue[next.current].id, '12345678901'); assert.equal(next.playing, true);
  const empty = transition(next, 'host', { type: 'remove', index: 0 }, [], now);
  assert.equal(empty.current, 0); assert.equal(empty.playing, false); assert.equal(empty.queue.length, 0);
});
test('next loops the queue and preserves the playback state', () => {
  const next = transition({ ...room(), playing: true }, 'host', { type: 'next' }, [], now);
  assert.equal(next.current, 0); assert.equal(next.playing, true); assert.equal(next.position, 0);
  const queue = [song, { ...song, id: '12345678901' }];
  const second = transition({ ...room(), queue, playing: true }, 'host', { type: 'next' }, [], now);
  assert.equal(second.current, 1); assert.equal(second.playing, true);
  const wrapped = transition(second, 'host', { type: 'next' }, [], now + 1000);
  assert.equal(wrapped.current, 0); assert.equal(wrapped.playing, true);
  assert.equal(transition(room(), 'host', { type: 'close' }, [], now).expiresAt, now);
});
test('YouTube parsing rejects lookalike hosts, arbitrary schemes and malformed ids', () => {
  assert.deepEqual(parseYouTube('https://youtube.com.evil.test/watch?v=abcdefghijk'), {});
  assert.deepEqual(parseYouTube('javascript:alert(1)'), {});
  assert.deepEqual(parseYouTube('ftp://youtube.com/watch?v=abcdefghijk'), {});
  assert.equal(parseYouTube('https://youtube.com/watch?v=short').videoId, undefined);
  assert.equal(parseYouTube('https://youtu.be/abcdefghijk?t=15').videoId, 'abcdefghijk');
  assert.equal(parseYouTube('https://www.youtube.com/shorts/abcdefghijk').videoId, 'abcdefghijk');
  assert.equal(parseYouTube('https://music.youtube.com/watch?v=abcdefghijk&list=PL1234567890').playlistId, 'PL1234567890');
});
