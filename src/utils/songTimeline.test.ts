import { describe, expect, it } from 'vitest';
import {
  buildSongSegments,
  cloneTracksForNewLoop,
  countLoopReferences,
  getNextLoopLabel,
  locateBeatInSong,
  LOOP_PALETTE,
} from './songTimeline';
import { parseProjectJson, serializeProject } from './projectStorage';
import type { LoopPattern, ProjectState, TimelineItem } from '../types/music';
import { useProjectStore } from '../store/useProjectStore';

function makeLoop(
  id: string,
  label: string,
  beatsPerBar: 3 | 4,
  totalBars: 1 | 2 | 4 | 8,
  keySignature: 'C' | 'F' | 'G'
): LoopPattern {
  return {
    id,
    label,
    color: LOOP_PALETTE[0],
    beatsPerBar,
    keySignature,
    totalBars,
    activeTrackId: `t-${id}`,
    tracks: [
      {
        id: `t-${id}`,
        name: '木琴',
        instrumentType: 'marimba',
        ringOrder: 0,
        isMuted: false,
        rhythmPresetId: beatsPerBar === 3 ? 'waltz-3' : 'even-4',
        slices: Array.from({ length: beatsPerBar }, (_, i) => ({
          id: `s-${i}`,
          durationBeats: 1,
          isRest: false,
          accent: i === 0,
        })),
        notes: [
          {
            id: `n-${id}-1`,
            barIndex: 0,
            sliceIndex: 0,
            scaleDegree: 1,
            isChord: false,
          },
        ],
      },
    ],
  };
}

describe('songTimeline pure helpers', () => {
  it('generates sequential loop labels A..Z then A2', () => {
    expect(getNextLoopLabel([])).toBe('A');
    expect(getNextLoopLabel(['A', 'B'])).toBe('C');
    const all26 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    expect(getNextLoopLabel(all26)).toBe('A2');
  });

  it('compiles heterogeneous meters (4/4 + 3/4 + 4/4) into beat-aligned segments', () => {
    const loopA = makeLoop('loop-a', 'A', 4, 2, 'C'); // 8 beats
    const loopB = makeLoop('loop-b', 'B', 3, 4, 'G'); // 12 beats
    const loops = { 'loop-a': loopA, 'loop-b': loopB };
    const timeline: TimelineItem[] = [
      { id: 'tl-1', loopId: 'loop-a' },
      { id: 'tl-2', loopId: 'loop-b' },
      { id: 'tl-3', loopId: 'loop-a' },
    ];

    const { segments, totalBeats, totalBars } = buildSongSegments(timeline, loops);
    expect(segments).toHaveLength(3);
    expect(totalBeats).toBe(28); // 8 + 12 + 8
    expect(totalBars).toBe(8); // 2 + 4 + 2
    expect(segments[0]).toMatchObject({ startBeat: 0, endBeat: 8 });
    expect(segments[1]).toMatchObject({ startBeat: 8, endBeat: 20 });
    expect(segments[2]).toMatchObject({ startBeat: 20, endBeat: 28 });

    expect(countLoopReferences(timeline)).toEqual({
      'loop-a': 2,
      'loop-b': 1,
    });

    // Beat 9.5 is inside segment 1 (Loop B, 3/4): localBeat = 1.5 -> bar 0, progress 0.5
    const loc = locateBeatInSong(9.5, segments, totalBeats);
    expect(loc).not.toBeNull();
    expect(loc?.itemId).toBe('tl-2');
    expect(loc?.loopId).toBe('loop-b');
    expect(loc?.barIndex).toBe(0);
    expect(loc?.barProgress).toBeCloseTo(0.5, 5);
  });

  it('deep-clones tracks with fresh unique IDs when forking a Loop', () => {
    const loopA = makeLoop('loop-a', 'A', 4, 2, 'C');
    const cloned = cloneTracksForNewLoop(loopA.tracks, loopA.activeTrackId, 'fork1');
    expect(cloned.tracks).toHaveLength(1);
    expect(cloned.tracks[0].id).not.toBe(loopA.tracks[0].id);
    expect(cloned.activeTrackId).toBe(cloned.tracks[0].id);
    expect(cloned.tracks[0].notes[0].id).not.toBe(loopA.tracks[0].notes[0].id);

    // Mutating cloned note must not affect original
    cloned.tracks[0].notes[0].scaleDegree = 5;
    expect(loopA.tracks[0].notes[0].scaleDegree).toBe(1);
  });

  it('migrates legacy single-loop storage JSON into Loop A + 1-item timeline', () => {
    const legacyJson = JSON.stringify({
      bpm: 112,
      beatsPerBar: 3,
      keySignature: 'F',
      totalBars: 4,
      activeTrackId: 't-1',
      tracks: makeLoop('legacy', 'A', 3, 4, 'F').tracks,
    });
    const restored = parseProjectJson(legacyJson);
    expect(restored).not.toBeNull();
    expect(restored?.timeline).toHaveLength(1);
    expect(restored?.activeLoopId).toBe('loop-a');
    expect(restored?.loops?.['loop-a'].beatsPerBar).toBe(3);
    expect(restored?.loops?.['loop-a'].keySignature).toBe('F');

    // Modern round-trip
    const serialized = serializeProject(restored as ProjectState);
    const roundTripped = parseProjectJson(serialized);
    expect(roundTripped?.timeline).toHaveLength(1);
    expect(roundTripped?.bpm).toBe(112);
  });
});

describe('useProjectStore Loop linking & forking workflow', () => {
  it('links duplicated timeline blocks and decouples cleanly on fork', () => {
    const store = useProjectStore.getState();
    const firstItemId = store.timeline[0].id;
    const loopAId = store.timeline[0].loopId;

    // Duplicate A -> [A, A] (linked)
    const secondItemId = store.duplicateTimelineItemLinked(firstItemId);
    expect(secondItemId).not.toBeNull();
    expect(useProjectStore.getState().timeline).toHaveLength(2);
    expect(useProjectStore.getState().timeline[1].loopId).toBe(loopAId);

    // Changing keySignature while on second A updates shared Loop A
    useProjectStore.getState().setKeySignature('G');
    expect(useProjectStore.getState().loops[loopAId].keySignature).toBe('G');

    // Fork second A -> becomes brand-new independent Loop B
    const loopBId = useProjectStore
      .getState()
      .forkTimelineItemToNewLoop(secondItemId!);
    expect(loopBId).not.toBeNull();
    expect(loopBId).not.toBe(loopAId);
    expect(useProjectStore.getState().timeline[1].loopId).toBe(loopBId);

    // Changing Loop B's key & meter does NOT affect Loop A; BPM stays shared
    useProjectStore.getState().setKeySignature('F');
    useProjectStore.getState().setBeatsPerBar(3);
    useProjectStore.getState().setBpm(124);

    const after = useProjectStore.getState();
    expect(after.bpm).toBe(124);
    expect(after.loops[loopAId].keySignature).toBe('G');
    expect(after.loops[loopAId].beatsPerBar).toBe(4);
    expect(after.loops[loopBId!].keySignature).toBe('F');
    expect(after.loops[loopBId!].beatsPerBar).toBe(3);

    // Clean up back to 1 item
    after.removeTimelineItem(secondItemId!);
    expect(useProjectStore.getState().timeline).toHaveLength(1);
    expect(useProjectStore.getState().loops[loopBId!]).toBeUndefined();
  });

  it('stores per-track volume independently per Loop and syncs mute state at 0', () => {
    const s = useProjectStore.getState();
    const trackId = s.tracks[0].id;
    s.setTrackVolume(trackId, 0.45);
    expect(useProjectStore.getState().tracks[0].volume).toBe(0.45);
    expect(useProjectStore.getState().tracks[0].isMuted).toBe(false);

    // Setting volume to 0 auto-mutes; unmuting restores audible volume
    s.setTrackVolume(trackId, 0);
    expect(useProjectStore.getState().tracks[0].isMuted).toBe(true);
    s.toggleTrackMute(trackId);
    expect(useProjectStore.getState().tracks[0].isMuted).toBe(false);
    expect(useProjectStore.getState().tracks[0].volume).toBeGreaterThan(0);

    // Reset back to 1
    s.setTrackVolume(trackId, 1);
  });
});
