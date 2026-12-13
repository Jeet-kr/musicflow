import { NextResponse } from 'next/server';
import { ApiError, body, failure, identity, mutate, protect, requireMember, roomById, snapshot } from '@/lib/server';
import { resolvePlayableAlternative } from '@/lib/youtube';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await protect(request, 'resolve', 8);
    const userId = await identity(); const id = (await context.params).id; const input = await body(request);
    if (typeof input.failedVideoId !== 'string' || !/^[\w-]{11}$/.test(input.failedVideoId)) throw new ApiError('The failed YouTube video is not valid.');
    const current = await roomById(id); requireMember(current, userId);
    if (current.host !== userId) throw new ApiError('The host is finding a playable version.', 409);
    const index = current.current; const track = current.queue[index];
    if (!track || (track.playbackId || track.id) !== input.failedVideoId) throw new ApiError('The room already moved to another version.', 409);
    const replacement = await resolvePlayableAlternative(track, input.failedVideoId);
    const room = await mutate(id, latest => {
      if (latest.current !== index || latest.queue[index]?.audioAttachment) throw new ApiError('The host changed the playback source.', 409);
      if ((latest.queue[index]?.playbackId || latest.queue[index]?.id) !== input.failedVideoId) throw new ApiError('The room already moved to another version.', 409);
      const queue = [...latest.queue]; queue[index] = replacement;
      const resume = input.resume === true;
      return { ...latest, queue, playing: resume, updatedAt: resume ? Date.now() : latest.updatedAt, revision: latest.revision + 1 };
    });
    return NextResponse.json(await snapshot(room, userId));
  } catch (error) { return failure(error); }
}
