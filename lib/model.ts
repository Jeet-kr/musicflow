import { z } from 'zod';
export const avatarIds = ['cat', 'bunny', 'bear', 'ghost', 'frog', 'fox'] as const;
export const moods = ['After hours', 'Golden hour', 'Daydream', 'High energy'] as const;
export type Mood = typeof moods[number];
export type Track = { id: string; title: string; artist: string; duration: number; addedBy: string; playbackId?: string; attemptedIds?: string[]; referenceDuration?: number; audioAttachment?: string };
export type Member = { id: string; nickname: string; avatar: typeof avatarIds[number] };
export type Room = {
  id: string; title: string; host: string; members: Member[]; queue: Track[];
  current: number; playing: boolean; position: number; updatedAt: number;
  revision: number; createdAt: number; expiresAt: number; mood: Mood;
};
export const profileSchema = z.object({ nickname: z.string().trim().min(1).max(24), avatar: z.enum(avatarIds) });
export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('audio'), url: z.string().max(2048).refine(isAudioLink, 'Use a direct HTTPS audio file link.') }),
  z.object({ type: z.literal('profile'), ...profileSchema.shape }),
  z.object({ type: z.literal('add'), videoId: z.string().regex(/^[a-zA-Z0-9_-]{11}$/) }),
  z.object({ type: z.literal('import'), playlistId: z.string().regex(/^[a-zA-Z0-9_-]{10,100}$/) }),
  z.object({ type: z.literal('remove'), index: z.number().int().nonnegative() }),
  z.object({ type: z.literal('play'), index: z.number().int().nonnegative().optional() }),
  z.object({ type: z.literal('pause') }), z.object({ type: z.literal('next') }),
  z.object({ type: z.literal('seek'), position: z.number().min(0).max(86400) }),
  z.object({ type: z.literal('mood'), mood: z.enum(moods) }),
  z.object({ type: z.literal('close') })
]);
export type Action = z.infer<typeof actionSchema>;
export function isAudioLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && /\.(mp3|m4a|ogg|opus|wav)$/i.test(url.pathname);
  } catch { return false; }
}
export function playbackPosition(room: Room, now = Date.now()) {
  const position = room.position + (room.playing ? Math.max(0, now - room.updatedAt) / 1000 : 0);
  const duration = room.queue[room.current]?.duration;
  return duration ? Math.min(position, duration) : position;
}
export function parseYouTube(input: string): { videoId?: string; playlistId?: string } {
  try {
    const url = new URL(input);
    if (!['https:', 'http:'].includes(url.protocol)) return {};
    const host = url.hostname.replace(/^www\./, '');
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) return {};
    const video = host === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v') || (/^\/(shorts|embed)\//.test(url.pathname) ? url.pathname.split('/')[2] : '');
    const list = url.searchParams.get('list');
    return { videoId: video && /^[\w-]{11}$/.test(video) ? video : undefined, playlistId: list && /^[\w-]{10,100}$/.test(list) ? list : undefined };
  } catch { return {}; }
}
export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
export function transition(room: Room, userId: string, action: Action, tracks: Track[] = [], now = Date.now()): Room {
  if (room.expiresAt <= now) throw new Error('This room has expired. Start a fresh one.');
  const member = room.members.find(m => m.id === userId);
  if (!member) throw new Error('Join the room first.');
  const hostOnly = ['remove', 'play', 'pause', 'next', 'seek', 'mood', 'close'];
  if (hostOnly.includes(action.type) && room.host !== userId) throw new Error('Only the host can control playback and room settings.');
  const next: Room = structuredClone(room);
  if (action.type === 'audio' && !next.queue.some(track => track.id === action.url)) {
    if (next.queue.length >= 100) throw new Error('The room can hold 100 songs.');
    const file = new URL(action.url).pathname.split('/').pop()!;
    next.queue.push({ id: action.url, title: file.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '), artist: 'Shared audio', addedBy: member.nickname, duration: 0 });
  }
  if (action.type === 'profile') next.members = next.members.map(m => m.id === userId ? { ...m, nickname: action.nickname, avatar: action.avatar } : m);
  if (action.type === 'add' || action.type === 'import') {
    if (action.type === 'import' && room.host !== userId) throw new Error('Only the host can import a playlist. You can add individual songs.');
    const unique = tracks.filter((t, i) => !next.queue.some(q => q.id === t.id) && tracks.findIndex(q => q.id === t.id) === i);
    if (next.queue.length + unique.length > 100) throw new Error('The room can hold 100 songs. Remove a song first.');
    next.queue.push(...unique.map(t => ({ ...t, addedBy: member.nickname })));
  }
  if (action.type === 'remove') {
    if (!next.queue[action.index]) throw new Error('This song is no longer in the queue.');
    next.queue.splice(action.index, 1);
    if (action.index < next.current) next.current--;
    else if (action.index === next.current) { next.current = Math.min(next.current, Math.max(0, next.queue.length - 1)); next.position = 0; next.updatedAt = now; next.playing = false; }
  }
  if (action.type === 'play') {
    if (!next.queue[action.index ?? next.current]) throw new Error('Add a song to your queue first.');
    next.position = action.index !== undefined ? 0 : playbackPosition(room, now);
    next.current = action.index ?? next.current; next.playing = true; next.updatedAt = now;
  }
  if (action.type === 'pause') { next.position = playbackPosition(room, now); next.playing = false; next.updatedAt = now; }
  if (action.type === 'next') {
    if (next.queue.length) { next.current = (next.current + 1) % next.queue.length; next.position = 0; next.updatedAt = now; }
  }
  if (action.type === 'seek') { next.position = Math.min(action.position, next.queue[next.current]?.duration || action.position); next.updatedAt = now; }
  if (action.type === 'mood') next.mood = action.mood;
  if (action.type === 'close') next.expiresAt = now;
  next.revision++;
  return next;
}
