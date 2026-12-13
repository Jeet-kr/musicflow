import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choosePlayableAlternative } from '../lib/track-resolver';
import type { Track } from '../lib/model';
const original: Track = { id: 'aaaaaaaaaaa', title: 'Raat Saari | Official Video', artist: 'Saurav Pardal', duration: 220, addedBy: 'Host' };
test('selects a matching playable upload and ignores title noise', () => {
  const result = choosePlayableAlternative(original, [
    { ...original, id: 'bbbbbbbbbbb', title: 'Unrelated Song', artist: 'Other' },
    { ...original, id: 'ccccccccccc', title: 'Raat Saari (Official Audio)', artist: 'Saurav Pardal - Topic', duration: 218 }
  ], []);
  assert.equal(result?.id, 'ccccccccccc');
});
test('does not retry failed ids or substitute a weak title match', () => {
  assert.equal(choosePlayableAlternative(original, [{ ...original, id: 'bbbbbbbbbbb' }], ['bbbbbbbbbbb']), undefined);
  assert.equal(choosePlayableAlternative(original, [{ ...original, id: 'ddddddddddd', title: 'Raat', artist: 'Other' }], []), undefined);
});
test('rejects a non-song that only shares title words', () => {
  const song: Track = { id: 'eeeeeeeeeee', title: 'Double Decker Eyelashes', artist: 'Cornershop - Topic', duration: 0, addedBy: 'Host' };
  const result = choosePlayableAlternative(song, [{ ...song, id: 'ffffffffff1', title: 'The Rare Double Eyelashes Mystery! facts', artist: 'Source of 9ledge', duration: 26 }], []);
  assert.equal(result, undefined);
});
test('accepts an exact song upload from another channel when its duration is plausible', () => {
  const song: Track = { id: 'ggggggggggg', title: 'Arijit Singh: Meet Full Video Song | Simran | Kangana Ranaut | Sachin-Jigar', artist: 'T-Series', duration: 122, addedBy: 'Host' };
  const result = choosePlayableAlternative(song, [{ ...song, id: 'hhhhhhhhhhh', artist: 'Alternate music channel', duration: 175 }], []);
  assert.equal(result?.id, 'hhhhhhhhhhh');
});
test('uses the canonical duration to accept a legitimate lyrical version after shorter uploads fail', () => {
  const song: Track = { id: 'iiiiiiiiiii', title: 'Arijit Singh Meet Full Video Song Simran Kangana Ranaut Sachin Jigar', artist: 'T-Series', duration: 122, referenceDuration: 209, addedBy: 'Host' };
  const result = choosePlayableAlternative(song, [{ ...song, id: 'jjjjjjjjjjj', title: 'Meet full song Lyrics Arijit Singh Sachin Jigar', artist: 'Lyrics Song Lovers', duration: 214 }], []);
  assert.equal(result?.id, 'jjjjjjjjjjj');
});
