import { NextResponse } from 'next/server';
import { actionSchema, profileSchema, transition } from '@/lib/model';
import { ApiError, body, failure, identity, mutate, protect, requireMember, roomById, snapshot } from '@/lib/server';
import { playlistTracks, singleTrack } from '@/lib/youtube';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try { await protect(request, 'read', 120); const userId = await identity(); const room = await roomById((await context.params).id); requireMember(room, userId); return NextResponse.json(await snapshot(room, userId), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { return failure(e); }
}
export async function POST(request: Request, context: Context) {
  try {
    await protect(request, 'join', 15); const profile = profileSchema.safeParse(await body(request));
    if (!profile.success) throw new ApiError('Choose a nickname (up to 24 characters) and an avatar.');
    const userId = await identity(true);
    const room = await mutate((await context.params).id, current => {
      if (!current.members.some(m => m.id === userId) && current.members.length >= 24) throw new ApiError('This room is full (24 listeners).');
      return { ...current, revision: current.revision + 1, members: [...current.members.filter(m => m.id !== userId), { id: userId, ...profile.data }] };
    });
    return NextResponse.json(await snapshot(room, userId));
  } catch (e) { return failure(e); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    await protect(request, 'edit', 60); const userId = await identity(); const id = (await context.params).id;
    const input = await body(request);
    const parsed = actionSchema.safeParse(input);
    if (!parsed.success) throw new ApiError('This room action is not valid.');
    const action = parsed.data; const current = await roomById(id); requireMember(current, userId);
    if ((action.type === 'remove' || action.type === 'next' || (action.type === 'play' && action.index !== undefined)) && input.revision !== current.revision) throw new ApiError('The queue changed. Please select the song again.', 409);
    if (action.type === 'import' && current.host !== userId) throw new ApiError('Only the host can import a playlist.', 403);
    const tracks = action.type === 'add' ? [await singleTrack(action.videoId)] : action.type === 'import' ? await playlistTracks(action.playlistId) : [];
    const room = await mutate(id, latest => {
      if ((action.type === 'remove' || (action.type === 'play' && action.index !== undefined)) && latest.queue[action.index!]?.id !== current.queue[action.index!]?.id) throw new ApiError('The queue changed. Please select the song again.', 409);
      if (action.type === 'next' && (latest.current !== current.current || latest.updatedAt !== current.updatedAt)) throw new ApiError('Playback already changed. Your room is catching up.', 409);
      try { return transition(latest, userId, action, tracks); } catch (e) { throw new ApiError((e as Error).message); }
    });
    return NextResponse.json(await snapshot(room, userId));
  } catch (e) { return failure(e); }
}
