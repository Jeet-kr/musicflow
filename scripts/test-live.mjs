import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const videos = ['M7lc1UVf-VE', 'dQw4w9WgXcQ', 'jfKfPfyJRdk', 'jNQXAC9IVRw'];
function client() {
  let cookie = '';
  return async (path, method = 'GET', body, expected = 200, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { Origin: base, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body ? { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) } : {}) });
    if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
    const value = r.headers.get('content-type')?.startsWith('audio/') ? Buffer.from(await r.arrayBuffer()) : await r.json();
    assert.equal(r.status, expected, `${method} ${path}: ${JSON.stringify(value)}`);
    return value;
  };
}
const report = [];
const directAudio = process.argv.includes('--audio');
for (const count of process.argv.includes('--five') && directAudio ? [5] : directAudio ? [2, 3, 4, 5] : [2, 3, 4]) {
  const users = Array.from({ length: count }, client);
  const created = await users[0]('/api/rooms', 'POST', { email: 'musicflow-test@gmail.com' }, 201);
  const path = `/api/rooms/${created.id}`;
  await users[0](path, 'POST', { nickname: 'Test Host', avatar: 'cat' });
  await Promise.all(users.slice(1).map((user, i) => user(path, 'POST', { nickname: `Test Guest ${i + 1}`, avatar: ['bunny', 'bear', 'frog', 'fox'][i] })));
  let states = await Promise.all(users.map(user => user(path)));
  assert.equal(new Set(states.map(s => s.userId)).size, count, 'sessions must be independent');
  for (const state of states) assert.equal(state.room.members.length, count);
  const outsider = client();
  await outsider(path, 'GET', undefined, 401);
  const expectedIds = directAudio ? users.map((_, i) => `https://example.com/test-track-${i}.mp3`) : videos.slice(0, count);
  await Promise.all(users.map((user, i) => user(path, 'PATCH', directAudio ? { type: 'audio', url: expectedIds[i] } : { type: 'add', videoId: videos[i] })));
  states = await Promise.all(users.map(user => user(path)));
  const ids = states[0].room.queue.map(t => t.id).sort();
  assert.deepEqual(ids, expectedIds.sort(), 'concurrent adds must not be lost');
  for (const state of states) assert.deepEqual(state.room.queue, states[0].room.queue);
  await users[1](path, 'PATCH', { type: 'play' }, 400);
  await users[1](path, 'PATCH', { type: 'close' }, 400);
  await users[1](path, 'PATCH', { type: 'import', playlistId: 'PL1234567890' }, 403);
  const playing = await users[0](path, 'PATCH', { type: 'play', index: 0, revision: states[0].room.revision });
  states = await Promise.all(users.map(user => user(path)));
  for (const state of states) { assert.equal(state.room.playing, true); assert.equal(state.room.updatedAt, playing.room.updatedAt); }
  await users[0](path, 'PATCH', { type: 'seek', position: 30 });
  const paused = await users[0](path, 'PATCH', { type: 'pause' });
  states = await Promise.all(users.map(user => user(path)));
  for (const state of states) { assert.equal(state.room.playing, false); assert.equal(state.room.position, paused.room.position); }
  await users[0](path, 'PATCH', { type: 'next', revision: paused.room.revision });
  await users[0](path, 'PATCH', { type: 'mood', mood: 'Golden hour' });
  const reconnect = await users.at(-1)(path);
  assert.equal(reconnect.room.current, 1); assert.equal(reconnect.room.mood, 'Golden hour');
  if (directAudio) {
    const track = reconnect.room.queue[1];
    const file = Buffer.alloc(44 + 16000);
    file.write('RIFF'); file.writeUInt32LE(file.length - 8, 4); file.write('WAVEfmt ', 8);
    file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
    file.writeUInt32LE(8000, 24); file.writeUInt32LE(16000, 28); file.writeUInt16LE(2, 32);
    file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(16000, 40);
    for (let i = 0; i < 8000; i++) file.writeInt16LE(Math.round(4000 * Math.sin(i * 440 * Math.PI / 4000)), 44 + i * 2);
    const uploadHeaders = { 'Content-Type': 'audio/wav', 'x-track-id': track.id };
    await users[1](path + '/audio', 'POST', file, 403, uploadHeaders);
    await users[0](path + '/audio', 'POST', file, 200, uploadHeaders);
    for (const user of users) {
      const { room } = await user(path);
      assert.equal(room.current, 1);
      assert.deepEqual(room.queue.map(t => t.id), reconnect.room.queue.map(t => t.id));
      const mediaPath = path + '/audio?file=' + room.queue[1].audioAttachment;
      assert.deepEqual(await user(mediaPath), file);
      assert.deepEqual(await user(mediaPath, 'GET', undefined, 206, { Range: 'bytes=44-127' }), file.subarray(44, 128));
    }
  }
  assert.equal(reconnect.onlineIds.length, count);
  await users[0](path, 'PATCH', { type: 'remove', index: 0, revision: 0 }, 409);
  await users[0](path, 'PATCH', { type: 'close' });
  await Promise.all(users.map(user => user(path, 'GET', undefined, 404)));
  report.push({ users: count, result: 'PASS', checks: ['independent identities', 'join/presence', 'nonmember denial', directAudio ? 'concurrent direct audio additions' : 'concurrent real YouTube metadata additions', 'identical queue', 'guest permissions', 'shared play clock', 'seek/pause', 'next/mood', 'reconnect snapshot', 'stale-edit rejection', 'closure for all users'] });
  console.log(`PASS: ${count} independent users — 12 integration checks`);
}
mkdirSync('test-results', { recursive: true });
writeFileSync('test-results/live-rooms.json', JSON.stringify({ testedAt: new Date().toISOString(), note: 'HTTP integration clients, not physical devices or audible synchronization measurement.', report }, null, 2));
