import { NextResponse } from 'next/server';
import { ApiError, failure, identity, protect, redis, requireMember, roomById, increment } from '@/lib/server';
import { videoTracks, youtube } from '@/lib/youtube';
import type { Track } from '@/lib/model';
import { createHash } from 'node:crypto';
export async function GET(request: Request) {
  try {
    await protect(request, 'search', 8); const user = await identity(); const url = new URL(request.url);
    requireMember(await roomById(url.searchParams.get('room') || ''), user);
    const q = url.searchParams.get('q')?.trim(); if (!q || q.length > 100) throw new ApiError('Search with 1–100 characters.');
    const key = `mf:search:${createHash('sha256').update(q.toLowerCase()).digest('hex')}`;
    let tracks = await redis().get<Track[]>(key);
    if (!tracks) {
      // A project-wide daily budget protects the comparatively expensive search endpoint.
      const budgetKey = `mf:youtube-budget:${new Date().toISOString().slice(0, 10)}`;
      const count = await increment(budgetKey, 172800);
      if (count > 70) throw new ApiError('Today’s search allowance has been reached. Add songs with YouTube links instead.', 429);
      const result = await youtube<{ items: { id: { videoId: string } }[] }>('search', { part: 'snippet', q, type: 'video', videoEmbeddable: 'true', maxResults: '8' });
      tracks = result.items.length ? await videoTracks(result.items.map(item => item.id.videoId)) : [];
      await redis().set(key, tracks, { ex: 3600 });
    }
    return NextResponse.json({ tracks });
  } catch (e) { return failure(e); }
}
