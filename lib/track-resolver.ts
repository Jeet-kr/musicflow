import type { Track } from './model';

const noise = new Set(['official', 'video', 'audio', 'lyrics', 'lyric', 'music', 'hd', '4k', 'topic', 'full', 'song']);
function tokens(value: string) {
  return new Set(value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(word => word.length > 1 && !noise.has(word)));
}
function overlap(a: Set<string>, b: Set<string>) {
  if (!a.size) return 0;
  return [...a].filter(token => b.has(token)).length / a.size;
}
export function choosePlayableAlternative(original: Track, candidates: Track[], excluded: string[]) {
  const originalTitle = tokens(original.title); const originalArtist = tokens(original.artist);
  const targetDuration = original.referenceDuration || original.duration;
  return candidates
    .filter(candidate => !excluded.includes(candidate.id))
    .map(candidate => {
      const titleScore = overlap(originalTitle, tokens(candidate.title));
      const candidateIdentity = tokens(`${candidate.title} ${candidate.artist}`);
      const artistScore = originalArtist.size ? overlap(originalArtist, candidateIdentity) : 1;
      const durationScore = targetDuration && candidate.duration ? Math.max(0, 1 - Math.abs(targetDuration - candidate.duration) / Math.max(targetDuration, 1)) : .5;
      return { candidate, titleScore, score: titleScore * .7 + artistScore * .2 + durationScore * .1 };
    })
    .filter(result => result.titleScore >= .6 && (result.score >= .65 || (targetDuration > 0 && result.score >= .5)))
    .sort((a, b) => b.score - a.score)[0]?.candidate;
}
