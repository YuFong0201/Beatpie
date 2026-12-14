import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../useProjectStore';

describe('useProjectStore lossless state transitions', () => {
  beforeEach(() => {
    const state = useProjectStore.getState();
    const firstTrack = state.tracks[0];
    useProjectStore.setState({
      bpm: 100,
      beatsPerBar: 4,
      keySignature: 'C',
      totalBars: 2,
      activeTrackId: firstTrack.id,
      tracks: [
        {
          ...firstTrack,
          rhythmPresetId: 'even-4',
          slices: [
            { id: 's0', durationBeats: 1, isRest: false, accent: true },
            { id: 's1', durationBeats: 1, isRest: false, accent: false },
            { id: 's2', durationBeats: 1, isRest: false, accent: false },
            { id: 's3', durationBeats: 1, isRest: false, accent: false },
          ],
          notes: [],
          stashedNotes: [],
        },
      ],
      isPlaying: false,
      isAudioUnlocked: false,
    });
  });

  it('clamps BPM to [60, 140]', () => {
    const store = useProjectStore.getState();
    store.setBpm(40);
    expect(useProjectStore.getState().bpm).toBe(60);
    store.setBpm(200);
    expect(useProjectStore.getState().bpm).toBe(140);
    store.setBpm(118.4);
    expect(useProjectStore.getState().bpm).toBe(118);
  });

  it('stashes out-of-range notes when switching to fewer slices and restores them losslessly', () => {
    const store = useProjectStore.getState();
    const trackId = store.activeTrackId;

    // Add notes on slice 0, 2, and 3 (4-slice preset)
    store.upsertNote(trackId, { barIndex: 0, sliceIndex: 0, scaleDegree: 1, isChord: false });
    store.upsertNote(trackId, { barIndex: 0, sliceIndex: 2, scaleDegree: 5, isChord: true });
    store.upsertNote(trackId, { barIndex: 0, sliceIndex: 3, scaleDegree: 3, isChord: false });

    // Switch to 2-slice preset "steady-half" [2, 2]
    store.setTrackRhythmPreset(trackId, 'steady-half');
    let track = useProjectStore.getState().tracks[0];
    expect(track.slices.length).toBe(2);
    expect(track.notes.map((n) => n.sliceIndex)).toEqual([0]);
    expect(track.stashedNotes?.length).toBe(2);

    // Switch back to 4-slice preset "even-4" [1, 1, 1, 1]
    store.setTrackRhythmPreset(trackId, 'even-4');
    track = useProjectStore.getState().tracks[0];
    expect(track.slices.length).toBe(4);
    expect(track.notes.length).toBe(3);

    const restoredSlice2 = track.notes.find((n) => n.sliceIndex === 2);
    const restoredSlice3 = track.notes.find((n) => n.sliceIndex === 3);
    expect(restoredSlice2?.scaleDegree).toBe(5);
    expect(restoredSlice2?.isChord).toBe(true);
    expect(restoredSlice3?.scaleDegree).toBe(3);
  });

  it('toggles note chord mode and removes notes cleanly', () => {
    const store = useProjectStore.getState();
    const trackId = store.activeTrackId;

    store.upsertNote(trackId, {
      id: 'n-1',
      barIndex: 0,
      sliceIndex: 0,
      scaleDegree: 2,
      isChord: false,
    });

    store.toggleNoteChord(trackId, 'n-1');
    expect(useProjectStore.getState().tracks[0].notes[0].isChord).toBe(true);

    store.removeNote(trackId, 'n-1');
    expect(useProjectStore.getState().tracks[0].notes.length).toBe(0);
  });

  it('resizes note spanSlices magnetically and clamps before same-pitch later notes', () => {
    const store = useProjectStore.getState();
    const trackId = store.activeTrackId;

    const idA = store.upsertNote(trackId, {
      barIndex: 0,
      sliceIndex: 0,
      scaleDegree: 1,
      isChord: false,
    });
    // Place another note on the same pitch at bar 0, slice 3
    store.upsertNote(trackId, {
      barIndex: 0,
      sliceIndex: 3,
      scaleDegree: 1,
      isChord: false,
    });

    // Try stretching idA to 5 slices -> clamped to 3 (stops right before slice 3)
    store.resizeNote(trackId, idA, 5);
    const resizedA = useProjectStore
      .getState()
      .tracks[0].notes.find((n) => n.id === idA);
    expect(resizedA?.spanSlices).toBe(3);
  });

  it('adds selectable instruments beyond 4 rings (up to 8), supports polyphonic columns, 2D note move, and 3/4 meter switching', () => {
    const store = useProjectStore.getState();
    const firstId = store.activeTrackId;

    // Polyphonic column: add two notes in same (bar=0, slice=0) at degree 1 and degree 5
    const id1 = store.upsertNote(firstId, {
      barIndex: 0,
      sliceIndex: 0,
      scaleDegree: 1,
      isChord: false,
    });
    store.upsertNote(firstId, {
      barIndex: 0,
      sliceIndex: 0,
      scaleDegree: 5,
      isChord: false,
    });
    expect(useProjectStore.getState().tracks[0].notes.length).toBe(2);

    // Move note horizontally to bar 1, slice 2, degree 3
    store.moveNote(firstId, id1, 1, 2, 3);
    const moved = useProjectStore
      .getState()
      .tracks[0].notes.find((n) => n.id === id1);
    expect(moved?.barIndex).toBe(1);
    expect(moved?.sliceIndex).toBe(2);
    expect(moved?.scaleDegree).toBe(3);

    // Add 5 specific instruments from the 10-instrument roster -> total 6 rings
    store.addTrack('drums');
    store.addTrack('percussion');
    store.addTrack('guitar');
    store.addTrack('flute');
    store.addTrack('piano');
    expect(useProjectStore.getState().tracks.length).toBe(6);

    // Switch meter to 3/4 -> all tracks switch to 3-beat presets
    store.setBeatsPerBar(3);
    const state34 = useProjectStore.getState();
    expect(state34.beatsPerBar).toBe(3);
    for (const track of state34.tracks) {
      const sum = track.slices.reduce((acc, s) => acc + s.durationBeats, 0);
      expect(sum).toBeCloseTo(3, 4);
    }

    // Remove a track & toggle mute
    const secondId = state34.tracks[1].id;
    store.toggleTrackMute(secondId);
    expect(useProjectStore.getState().tracks[1].isMuted).toBe(true);
    store.removeTrack(secondId);
    expect(useProjectStore.getState().tracks.length).toBe(5);
  });
});
