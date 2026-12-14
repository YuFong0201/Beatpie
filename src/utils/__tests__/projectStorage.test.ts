import { describe, expect, it } from 'vitest';
import type { ProjectState } from '../../types/music';
import { parseProjectJson, serializeProject } from '../projectStorage';

describe('projectStorage serialization', () => {
  it('round-trips a valid ProjectState accurately', () => {
    const sample: ProjectState = {
      bpm: 112,
      beatsPerBar: 3,
      keySignature: 'G',
      totalBars: 8,
      activeTrackId: 'track-0-marimba',
      tracks: [
        {
          id: 'track-0-marimba',
          name: '主旋律木琴',
          instrumentType: 'marimba',
          ringOrder: 0,
          isMuted: false,
          rhythmPresetId: 'even-4',
          slices: [
            { id: 's0', durationBeats: 1, isRest: false, accent: true },
            { id: 's1', durationBeats: 1, isRest: false, accent: false },
            { id: 's2', durationBeats: 1, isRest: false, accent: false },
            { id: 's3', durationBeats: 1, isRest: false, accent: false },
          ],
          notes: [
            { id: 'n1', barIndex: 0, sliceIndex: 0, scaleDegree: 1, isChord: true },
          ],
          stashedNotes: [],
        },
      ],
    };

    const json = serializeProject(sample);
    const restored = parseProjectJson(json);
    expect(restored).toMatchObject(sample);
    expect(restored?.timeline).toEqual([{ id: 'tl-1', loopId: 'loop-a' }]);
    expect(restored?.loops?.['loop-a'].label).toBe('A');
    expect(restored?.loops?.['loop-a'].beatsPerBar).toBe(3);
  });

  it('rejects malformed or invalid project JSON safely', () => {
    expect(parseProjectJson('not json')).toBeNull();
    expect(parseProjectJson(JSON.stringify({ bpm: 100 }))).toBeNull();
    expect(
      parseProjectJson(
        JSON.stringify({
          bpm: 100,
          keySignature: 'Z',
          totalBars: 2,
          activeTrackId: 't1',
          tracks: [],
        })
      )
    ).toBeNull();
  });
});
