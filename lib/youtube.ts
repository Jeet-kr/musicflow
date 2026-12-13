import 'server-only';
import { ApiError, redis } from './server';
import type { Track } from './model';
import { choosePlayableAlternative } from './track-resolver';
type Video = { id: string; snippet: { title: string; channelTitle: string }; contentDetails: { duration: string }; status: { embeddable: boolean; privacyStatus: string } };
export async function youtube<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  if (!process.env.YOUTUBE_API_KEY) throw new ApiError('Automatic playable-source matching needs a YouTube Data API key. Add YOUTUBE_API_KEY to the server environment; direct video links still work.', 503);
  const query = new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${query}`, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!response.ok) throw new ApiError(response.status === 403 ? 'YouTube is temporarily limiting requests. Try a direct video link or come back later.' : 'YouTube could not load this content. Check that it is public or unlisted.', 502);
  return response.json();
}
function seconds(duration: string) {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return match ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : 0;
}
export async function videoTracks(ids: string[]): Promise<Track[]> {
  const data = await youtube<{ items: Video[] }>('videos', { part: 'snippet,contentDetails,status', id: ids.join(',') });
  return data.items.filter(v => v.status.embeddable && v.status.privacyStatus !== 'private').map(v => ({ id: v.id, title: v.snippet.title, artist: v.snippet.channelTitle, duration: seconds(v.contentDetails.duration), addedBy: '' }));
}
export async function singleTrack(id: string): Promise<Track> {
  const cached = await redis().get<Track>(`mf:video:${id}`);
  if (cached) return cached;
  let track: Track | undefined;
  if (process.env.YOUTUBE_API_KEY) track = (await videoTracks([id]))[0];
  else {
    const response = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`, { signal: AbortSignal.timeout(8000) });
    if (response.ok) { const data = await response.json(); track = { id, title: data.title, artist: data.author_name, duration: 0, addedBy: '' }; }
  }
  if (!track) throw new ApiError('This video is unavailable or cannot be embedded. Try another upload.');
  await redis().set(`mf:video:${id}`, track, { ex: 86400 });
  return track;
}
export async function playlistTracks(id: string): Promise<Track[]> {
  let pageToken = ''; const ids: string[] = [];
  do {
    const data = await youtube<{ nextPageToken?: string; items: { contentDetails: { videoId: string } }[] }>('playlistItems', { part: 'contentDetails', playlistId: id, maxResults: '50', ...(pageToken ? { pageToken } : {}) });
    ids.push(...data.items.map(item => item.contentDetails.videoId));
    pageToken = data.nextPageToken || '';
  } while (pageToken && ids.length < 100);
  if (!ids.length) throw new ApiError('This playlist has no available songs.');
  const results = await Promise.all([ids.slice(0, 50), ids.slice(50, 100)].filter(chunk => chunk.length).map(videoTracks));
  const tracks = results.flat();
  if (!tracks.length) throw new ApiError('No embeddable videos were found in this playlist.');
  return tracks;
}
export async function resolvePlayableAlternative(track: Track, failedId: string): Promise<Track> {
  const attempted = [...new Set([track.id, ...(track.attemptedIds || []), failedId])];
  const result = await youtube<{ items: { id: { videoId: string } }[] }>('search', {
    part: 'snippet', q: `${track.title} ${track.artist}`.slice(0, 100), type: 'video',
    videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '25'
  });
  const candidates = result.items.length ? await videoTracks(result.items.map(item => item.id.videoId)) : [];
  const referenceDuration = track.referenceDuration || candidates.find(candidate => candidate.id === track.id)?.duration || track.duration;
  const alternative = choosePlayableAlternative({ ...track, referenceDuration }, candidates, attempted);
  if (!alternative) throw new ApiError('We couldn’t find another matching upload.', 422);
  return { ...track, playbackId: alternative.id, attemptedIds: attempted, referenceDuration, duration: alternative.duration || track.duration };
}
