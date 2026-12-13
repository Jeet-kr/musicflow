import type { Room } from './model';
export function demoRoom(): Room {
  const now = Date.now();
  return { id: 'demo', title: 'Your little listening room', host: 'demo-you',
    members: [{ id: 'demo-you', nickname: 'You', avatar: 'cat' }],
    queue: [
      { id: 'jfKfPfyJRdk', title: 'lofi hip hop radio — beats to relax/study to', artist: 'Lofi Girl', duration: 0, addedBy: 'Music Flow' }
    ], current: 0, playing: false, position: 0, updatedAt: now, revision: 0, createdAt: now, expiresAt: now + 86400000, mood: 'After hours' };
}
