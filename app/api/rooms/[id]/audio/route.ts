import { randomUUID } from 'node:crypto';
import { ApiError, failure, identity, mutate, protect, redis, requireMember, roomById } from '@/lib/server';

type Context = { params: Promise<{ id: string }> };
type Recording = { mime: string; data: string };
const limit = 4 * 1024 * 1024;

export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const room = await roomById(id);
    if (room.host !== await identity()) throw new ApiError('Only the host can attach room audio.', 403);
    await protect(request, 'audio-upload', 6);
    const trackId = request.headers.get('x-track-id');
    if (!trackId || room.queue[room.current]?.id !== trackId) throw new ApiError('Select this song again.', 409);
    const mime = request.headers.get('content-type') || '';
    if (!['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/x-wav'].includes(mime)) throw new ApiError('Choose an MP3, M4A, Ogg or WAV file.');
    const length = Number(request.headers.get('content-length'));
    if (!length || length > limit) throw new ApiError('Choose an audio file up to 4 MiB.', 413);
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length !== length || bytes.length > limit) throw new ApiError('Incomplete audio upload.');
    const signature = bytes.toString('latin1', 0, 12);
    const valid = mime === 'audio/mpeg' ? signature.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224)
      : mime === 'audio/mp4' ? signature.slice(4, 8) === 'ftyp'
      : mime === 'audio/ogg' ? signature.startsWith('OggS')
      : signature.startsWith('RIFF') && signature.endsWith('WAVE');
    if (!valid) throw new ApiError('This file does not match the selected audio format.');
    const token = randomUUID();
    await redis().set('mf:audio:' + id + ':' + token, { mime, data: bytes.toString('base64') }, { ex: Math.max(1, Math.ceil((room.expiresAt - Date.now()) / 1000)) });
    await mutate(id, latest => {
      if (latest.queue[latest.current]?.id !== trackId) throw new ApiError('The current song changed.', 409);
      const queue = latest.queue.map(track => track.id === trackId ? { ...track, audioAttachment: token, duration: 0 } : track);
      return { ...latest, queue, playing: true, position: 0, updatedAt: Date.now(), revision: latest.revision + 1 };
    });
    return Response.json({ attached: true });
  } catch (error) { return failure(error); }
}

export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const room = await roomById(id);
    requireMember(room, await identity());
    const token = new URL(request.url).searchParams.get('file');
    if (!token || !room.queue.some(track => track.audioAttachment === token)) throw new ApiError('Audio unavailable.', 404);
    const recording = await redis().get<Recording>('mf:audio:' + id + ':' + token);
    if (!recording) throw new ApiError('Audio expired.', 404);
    const bytes = Buffer.from(recording.data, 'base64');
    const headers = { 'Content-Type': recording.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
    const range = request.headers.get('range');
    if (!range) return new Response(bytes, { headers });
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;
    if (!match || start > end || start >= bytes.length) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + bytes.length } });
    return new Response(bytes.subarray(start, end + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } });
  } catch (error) { return failure(error); }
}
