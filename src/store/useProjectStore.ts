import { create } from 'zustand';
import {
  getInstrumentMeta,
  getPresetById,
  INSTRUMENT_CATALOG,
} from '../constants/rhythmPresets';
import type {
  BeatsPerBar,
  DifficultyMode,
  InstrumentId,
  InstrumentTrack,
  InstrumentType,
  KeySignature,
  LoopPattern,
  NoteBlock,
  PlaybackMode,
  ProjectState,
  TimelineItem,
  TotalBars,
} from '../types/music';
import { loadProjectFromStorage } from '../utils/projectStorage';
import {
  cloneTracksForNewLoop,
  getLoopColor,
  getNextLoopLabel,
  LOOP_PALETTE,
} from '../utils/songTimeline';

export const MAX_CONCENTRIC_RINGS = 10;

export interface BeatPieStore extends ProjectState {
  projectName: string;
  playbackMode: PlaybackMode;
  loops: Record<string, LoopPattern>;
  loopOrder: string[];
  timeline: TimelineItem[];
  activeTimelineItemId: string;
  activeLoopId: string;
  isTimelineExpanded: boolean;

  difficultyMode: DifficultyMode;
  isPlaying: boolean;
  isAudioUnlocked: boolean;
  playheadProgress: number;

  setProjectName: (name: string) => void;
  loadProject: (project: ProjectState, projectName?: string) => void;
  resetProject: () => void;
  setBpm: (bpm: number) => void;
  setBeatsPerBar: (beatsPerBar: BeatsPerBar) => void;
  setKeySignature: (key: KeySignature) => void;
  setTotalBars: (bars: TotalBars) => void;
  setDifficultyMode: (mode: DifficultyMode) => void;
  setActiveTrack: (trackId: string) => void;
  setIsPlaying: (playing: boolean) => void;
  setIsAudioUnlocked: (unlocked: boolean) => void;
  setPlayheadProgress: (progress: number) => void;

  // Song Timeline & Loop Pattern actions
  setPlaybackMode: (mode: PlaybackMode) => void;
  setTimelineExpanded: (expanded: boolean) => void;
  selectTimelineItem: (itemId: string) => void;
  addNewEmptyLoopToTimeline: () => string;
  appendExistingLoopToTimeline: (loopId: string) => string | null;
  duplicateTimelineItemLinked: (itemId: string) => string | null;
  forkTimelineItemToNewLoop: (itemId: string) => string | null;
  moveTimelineItem: (itemId: string, toIndex: number) => void;
  removeTimelineItem: (itemId: string) => void;

  setTrackRhythmPreset: (trackId: string, presetId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  setTrackVolume: (trackId: string, volume: number) => void;
  addTrack: (instrumentType?: InstrumentId) => void;
  removeTrack: (trackId: string) => void;
  upsertNote: (
    trackId: string,
    note: Omit<NoteBlock, 'id'> & { id?: string }
  ) => string;
  moveNote: (
    trackId: string,
    noteId: string,
    barIndex: number,
    sliceIndex: number,
    scaleDegree: number
  ) => void;
  resizeNote: (
    trackId: string,
    noteId: string,
    spanSlices: number
  ) => void;
  toggleNoteChord: (trackId: string, noteId: string) => void;
  removeNote: (trackId: string, noteId: string) => void;
}

let trackSeq = 1;
let noteSeq = 1;
let loopSeq = 1;
let timelineSeq = 1;

function createTrackForInstrument(
  ringOrder: number,
  instrumentType: InstrumentType,
  beatsPerBar: BeatsPerBar,
  presetIdOverride?: string,
  customId?: string
): InstrumentTrack {
  const meta = getInstrumentMeta(instrumentType);
  const presetId =
    presetIdOverride ??
    (beatsPerBar === 3 ? meta.defaultPreset3 : meta.defaultPreset4);
  const preset = getPresetById(presetId, beatsPerBar);

  return {
    id: customId ?? `track-${ringOrder}-${instrumentType}-${trackSeq++}`,
    name: meta.name,
    instrumentType,
    ringOrder,
    isMuted: false,
    volume: 1,
    rhythmPresetId: preset.id,
    slices: preset.slices.map((s) => ({ ...s })),
    notes: [],
    stashedNotes: [],
  };
}

function applyPresetToTrack(
  track: InstrumentTrack,
  presetId: string,
  beatsPerBar: BeatsPerBar
): InstrumentTrack {
  const preset = getPresetById(presetId, beatsPerBar);
  const nextSlices = preset.slices.map((s) => ({ ...s }));
  const maxSliceIndex = nextSlices.length - 1;

  const keptNotes: NoteBlock[] = [];
  const newlyStashed: NoteBlock[] = [];
  for (const note of track.notes) {
    if (note.sliceIndex <= maxSliceIndex) {
      keptNotes.push(note);
    } else {
      newlyStashed.push(note);
    }
  }

  const occupied = new Set(
    keptNotes.map((n) => `${n.barIndex}:${n.sliceIndex}:${n.scaleDegree}`)
  );
  const remainingStash: NoteBlock[] = [];
  for (const stashed of [...(track.stashedNotes ?? []), ...newlyStashed]) {
    const slotKey = `${stashed.barIndex}:${stashed.sliceIndex}:${stashed.scaleDegree}`;
    if (stashed.sliceIndex <= maxSliceIndex && !occupied.has(slotKey)) {
      keptNotes.push(stashed);
      occupied.add(slotKey);
    } else {
      remainingStash.push(stashed);
    }
  }

  return {
    ...track,
    rhythmPresetId: preset.id,
    slices: nextSlices,
    notes: keptNotes,
    stashedNotes: remainingStash,
  };
}

/**
 * Helper to atomically update top-level mirrored Loop fields AND the canonical
 * LoopPattern record inside `state.loops[state.activeLoopId]`.
 */
function withActiveLoopUpdate(
  state: BeatPieStore,
  patch: Partial<
    Pick<
      LoopPattern,
      'beatsPerBar' | 'keySignature' | 'totalBars' | 'activeTrackId' | 'tracks'
    >
  >
): Partial<BeatPieStore> {
  const currentLoop = state.loops[state.activeLoopId];
  if (!currentLoop) return patch;
  const updatedLoop: LoopPattern = {
    ...currentLoop,
    ...patch,
  };
  return {
    ...patch,
    loops: {
      ...state.loops,
      [state.activeLoopId]: updatedLoop,
    },
  };
}

/**
 * Extracts a clean serializable ProjectState snapshot from the Zustand store.
 */
export function selectProjectStateSnapshot(s: BeatPieStore): ProjectState {
  return {
    projectName: s.projectName,
    bpm: s.bpm,
    beatsPerBar: s.beatsPerBar,
    keySignature: s.keySignature,
    totalBars: s.totalBars,
    activeTrackId: s.activeTrackId,
    tracks: s.tracks,
    playbackMode: s.playbackMode,
    loops: s.loops,
    loopOrder: s.loopOrder,
    timeline: s.timeline,
    activeTimelineItemId: s.activeTimelineItemId,
    activeLoopId: s.activeLoopId,
  };
}

const initialTrack = createTrackForInstrument(
  0,
  'marimba',
  4,
  'even-4',
  'track-0-marimba'
);
const defaultLoopId = 'loop-a';
const defaultTimelineItemId = 'tl-1';
const defaultLoops: Record<string, LoopPattern> = {
  [defaultLoopId]: {
    id: defaultLoopId,
    label: 'A',
    color: LOOP_PALETTE[0],
    beatsPerBar: 4,
    keySignature: 'C',
    totalBars: 2,
    activeTrackId: initialTrack.id,
    tracks: [initialTrack],
  },
};

const savedProject = loadProjectFromStorage();
const initialLoops = savedProject?.loops ?? defaultLoops;
const initialLoopOrder = savedProject?.loopOrder ?? [defaultLoopId];
const initialTimeline = savedProject?.timeline ?? [
  { id: defaultTimelineItemId, loopId: defaultLoopId },
];
const initialActiveTimelineItemId =
  savedProject?.activeTimelineItemId ?? initialTimeline[0].id;
const initialActiveLoopId =
  savedProject?.activeLoopId ?? initialTimeline[0].loopId;
const initialActiveLoop =
  initialLoops[initialActiveLoopId] ?? Object.values(initialLoops)[0];

export const useProjectStore = create<BeatPieStore>((set, get) => ({
  projectName: savedProject?.projectName ?? '我的節奏作品',
  bpm: savedProject?.bpm ?? 100,
  beatsPerBar: initialActiveLoop.beatsPerBar,
  keySignature: initialActiveLoop.keySignature,
  totalBars: initialActiveLoop.totalBars,
  activeTrackId: initialActiveLoop.activeTrackId,
  tracks: initialActiveLoop.tracks,

  playbackMode: savedProject?.playbackMode ?? 'loop',
  loops: initialLoops,
  loopOrder: initialLoopOrder,
  timeline: initialTimeline,
  activeTimelineItemId: initialActiveTimelineItemId,
  activeLoopId: initialActiveLoop.id,
  isTimelineExpanded: true,

  difficultyMode: initialActiveLoop.tracks.length > 1 ? 'advanced' : 'simple',
  isPlaying: false,
  isAudioUnlocked: false,
  playheadProgress: 0,

  setProjectName: (name) =>
    set({ projectName: name.trim().slice(0, 64) || '我的節奏作品' }),

  loadProject: (project, nameOverride) =>
    set(() => {
      const nextLoops = project.loops ?? {
        'loop-a': {
          id: 'loop-a',
          label: 'A',
          color: LOOP_PALETTE[0],
          beatsPerBar: project.beatsPerBar,
          keySignature: project.keySignature,
          totalBars: project.totalBars,
          activeTrackId: project.activeTrackId,
          tracks: project.tracks,
        },
      };
      const nextLoopOrder =
        project.loopOrder && project.loopOrder.length > 0
          ? project.loopOrder
          : Object.keys(nextLoops);
      const nextTimeline =
        project.timeline && project.timeline.length > 0
          ? project.timeline
          : [{ id: 'tl-1', loopId: nextLoopOrder[0] }];
      const nextActiveItem =
        nextTimeline.find((i) => i.id === project.activeTimelineItemId) ??
        nextTimeline[0];
      const nextActiveLoop =
        nextLoops[nextActiveItem.loopId] ?? Object.values(nextLoops)[0];

      return {
        projectName:
          (nameOverride ?? project.projectName)?.trim().slice(0, 64) ||
          '我的節奏作品',
        bpm: Math.min(140, Math.max(60, Math.round(project.bpm))),
        beatsPerBar: nextActiveLoop.beatsPerBar,
        keySignature: nextActiveLoop.keySignature,
        totalBars: nextActiveLoop.totalBars,
        activeTrackId: nextActiveLoop.activeTrackId,
        tracks: nextActiveLoop.tracks,
        playbackMode: project.playbackMode ?? 'loop',
        loops: nextLoops,
        loopOrder: nextLoopOrder,
        timeline: nextTimeline,
        activeTimelineItemId: nextActiveItem.id,
        activeLoopId: nextActiveLoop.id,
        difficultyMode:
          nextActiveLoop.tracks.length > 1 ? 'advanced' : 'simple',
        isPlaying: false,
        playheadProgress: 0,
      };
    }),

  resetProject: () =>
    set(() => {
      const freshTrack = createTrackForInstrument(
        0,
        'marimba',
        4,
        'even-4',
        `track-0-marimba-${Date.now()}`
      );
      const freshLoopId = 'loop-a';
      const freshItemId = 'tl-1';
      const freshLoop: LoopPattern = {
        id: freshLoopId,
        label: 'A',
        color: LOOP_PALETTE[0],
        beatsPerBar: 4,
        keySignature: 'C',
        totalBars: 2,
        activeTrackId: freshTrack.id,
        tracks: [freshTrack],
      };
      return {
        projectName: '我的節奏作品',
        bpm: 100,
        beatsPerBar: 4,
        keySignature: 'C',
        totalBars: 2,
        activeTrackId: freshTrack.id,
        tracks: [freshTrack],
        playbackMode: 'loop',
        loops: { [freshLoopId]: freshLoop },
        loopOrder: [freshLoopId],
        timeline: [{ id: freshItemId, loopId: freshLoopId }],
        activeTimelineItemId: freshItemId,
        activeLoopId: freshLoopId,
        difficultyMode: 'simple',
        isPlaying: false,
        playheadProgress: 0,
      };
    }),

  setBpm: (bpm) => set({ bpm: Math.min(140, Math.max(60, Math.round(bpm))) }),

  setBeatsPerBar: (beatsPerBar) =>
    set((state) => {
      if (state.beatsPerBar === beatsPerBar) return state;
      const nextTracks = state.tracks.map((track) => {
        const meta = getInstrumentMeta(track.instrumentType);
        const nextPresetId =
          beatsPerBar === 3 ? meta.defaultPreset3 : meta.defaultPreset4;
        return applyPresetToTrack(track, nextPresetId, beatsPerBar);
      });
      return withActiveLoopUpdate(state, {
        beatsPerBar,
        tracks: nextTracks,
      });
    }),

  setKeySignature: (keySignature) =>
    set((state) => withActiveLoopUpdate(state, { keySignature })),

  setTotalBars: (totalBars) =>
    set((state) => withActiveLoopUpdate(state, { totalBars })),

  setDifficultyMode: (difficultyMode) => set({ difficultyMode }),

  setActiveTrack: (activeTrackId) =>
    set((state) => withActiveLoopUpdate(state, { activeTrackId })),

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setIsAudioUnlocked: (isAudioUnlocked) => set({ isAudioUnlocked }),
  setPlayheadProgress: (playheadProgress) => set({ playheadProgress }),

  setPlaybackMode: (playbackMode) => set({ playbackMode }),
  setTimelineExpanded: (isTimelineExpanded) => set({ isTimelineExpanded }),

  selectTimelineItem: (itemId) =>
    set((state) => {
      const targetItem = state.timeline.find((i) => i.id === itemId);
      if (!targetItem) return state;
      const targetLoop = state.loops[targetItem.loopId];
      if (!targetLoop) return state;
      return {
        activeTimelineItemId: targetItem.id,
        activeLoopId: targetLoop.id,
        beatsPerBar: targetLoop.beatsPerBar,
        keySignature: targetLoop.keySignature,
        totalBars: targetLoop.totalBars,
        activeTrackId: targetLoop.activeTrackId,
        tracks: targetLoop.tracks,
        difficultyMode: targetLoop.tracks.length > 1 ? 'advanced' : 'simple',
      };
    }),

  addNewEmptyLoopToTimeline: () => {
    const state = get();
    const existingLabels = state.loopOrder
      .map((id) => state.loops[id]?.label)
      .filter((l): l is string => Boolean(l));
    const nextLabel = getNextLoopLabel(existingLabels);
    const nextColor = getLoopColor(state.loopOrder.length);
    const newLoopId = `loop-${nextLabel.toLowerCase()}-${Date.now()}-${loopSeq++}`;
    const newTrack = createTrackForInstrument(0, 'marimba', 4, 'even-4');
    const newLoop: LoopPattern = {
      id: newLoopId,
      label: nextLabel,
      color: nextColor,
      beatsPerBar: 4,
      keySignature: 'C',
      totalBars: 2,
      activeTrackId: newTrack.id,
      tracks: [newTrack],
    };
    const newItemId = `tl-${Date.now()}-${timelineSeq++}`;
    const newItem: TimelineItem = { id: newItemId, loopId: newLoopId };

    set((s) => ({
      loops: { ...s.loops, [newLoopId]: newLoop },
      loopOrder: [...s.loopOrder, newLoopId],
      timeline: [...s.timeline, newItem],
      activeTimelineItemId: newItemId,
      activeLoopId: newLoopId,
      beatsPerBar: newLoop.beatsPerBar,
      keySignature: newLoop.keySignature,
      totalBars: newLoop.totalBars,
      activeTrackId: newLoop.activeTrackId,
      tracks: newLoop.tracks,
      difficultyMode: 'simple',
    }));

    return newItemId;
  },

  appendExistingLoopToTimeline: (loopId) => {
    const state = get();
    const targetLoop = state.loops[loopId];
    if (!targetLoop) return null;
    const newItemId = `tl-${Date.now()}-${timelineSeq++}`;
    const newItem: TimelineItem = { id: newItemId, loopId };

    set((s) => ({
      timeline: [...s.timeline, newItem],
      activeTimelineItemId: newItemId,
      activeLoopId: targetLoop.id,
      beatsPerBar: targetLoop.beatsPerBar,
      keySignature: targetLoop.keySignature,
      totalBars: targetLoop.totalBars,
      activeTrackId: targetLoop.activeTrackId,
      tracks: targetLoop.tracks,
      difficultyMode: targetLoop.tracks.length > 1 ? 'advanced' : 'simple',
    }));

    return newItemId;
  },

  duplicateTimelineItemLinked: (itemId) => {
    const state = get();
    const idx = state.timeline.findIndex((i) => i.id === itemId);
    if (idx < 0) return null;
    const sourceItem = state.timeline[idx];
    const targetLoop = state.loops[sourceItem.loopId];
    if (!targetLoop) return null;

    const newItemId = `tl-${Date.now()}-${timelineSeq++}`;
    const newItem: TimelineItem = { id: newItemId, loopId: sourceItem.loopId };

    set((s) => {
      const nextTimeline = [...s.timeline];
      nextTimeline.splice(idx + 1, 0, newItem);
      return {
        timeline: nextTimeline,
        activeTimelineItemId: newItemId,
        activeLoopId: targetLoop.id,
        beatsPerBar: targetLoop.beatsPerBar,
        keySignature: targetLoop.keySignature,
        totalBars: targetLoop.totalBars,
        activeTrackId: targetLoop.activeTrackId,
        tracks: targetLoop.tracks,
        difficultyMode: targetLoop.tracks.length > 1 ? 'advanced' : 'simple',
      };
    });

    return newItemId;
  },

  forkTimelineItemToNewLoop: (itemId) => {
    const state = get();
    const idx = state.timeline.findIndex((i) => i.id === itemId);
    if (idx < 0) return null;
    const sourceItem = state.timeline[idx];
    const sourceLoop = state.loops[sourceItem.loopId];
    if (!sourceLoop) return null;

    const existingLabels = state.loopOrder
      .map((id) => state.loops[id]?.label)
      .filter((l): l is string => Boolean(l));
    const nextLabel = getNextLoopLabel(existingLabels);
    const nextColor = getLoopColor(state.loopOrder.length);
    const suffix = `f${loopSeq++}`;
    const newLoopId = `loop-${nextLabel.toLowerCase()}-${Date.now()}-${suffix}`;

    const { tracks: clonedTracks, activeTrackId: clonedActiveTrackId } =
      cloneTracksForNewLoop(sourceLoop.tracks, sourceLoop.activeTrackId, suffix);

    const forkedLoop: LoopPattern = {
      id: newLoopId,
      label: nextLabel,
      color: nextColor,
      beatsPerBar: sourceLoop.beatsPerBar,
      keySignature: sourceLoop.keySignature,
      totalBars: sourceLoop.totalBars,
      activeTrackId: clonedActiveTrackId,
      tracks: clonedTracks,
    };

    set((s) => {
      const nextTimeline = s.timeline.map((item) =>
        item.id === itemId ? { ...item, loopId: newLoopId } : item
      );
      return {
        loops: { ...s.loops, [newLoopId]: forkedLoop },
        loopOrder: [...s.loopOrder, newLoopId],
        timeline: nextTimeline,
        activeTimelineItemId: itemId,
        activeLoopId: newLoopId,
        beatsPerBar: forkedLoop.beatsPerBar,
        keySignature: forkedLoop.keySignature,
        totalBars: forkedLoop.totalBars,
        activeTrackId: forkedLoop.activeTrackId,
        tracks: forkedLoop.tracks,
        difficultyMode: forkedLoop.tracks.length > 1 ? 'advanced' : 'simple',
      };
    });

    return newLoopId;
  },

  moveTimelineItem: (itemId, toIndex) =>
    set((state) => {
      const fromIndex = state.timeline.findIndex((i) => i.id === itemId);
      if (fromIndex < 0) return state;
      const clampedTo = Math.max(0, Math.min(state.timeline.length - 1, toIndex));
      if (fromIndex === clampedTo) return state;
      const nextTimeline = [...state.timeline];
      const [moved] = nextTimeline.splice(fromIndex, 1);
      nextTimeline.splice(clampedTo, 0, moved);
      return { timeline: nextTimeline };
    }),

  removeTimelineItem: (itemId) =>
    set((state) => {
      if (state.timeline.length <= 1) return state;
      const idx = state.timeline.findIndex((i) => i.id === itemId);
      if (idx < 0) return state;

      const nextTimeline = state.timeline.filter((i) => i.id !== itemId);
      const referencedLoopIds = new Set(nextTimeline.map((i) => i.loopId));

      // Prune unreferenced loops so the "insert existing loop" menu stays clean
      const nextLoops: Record<string, LoopPattern> = {};
      for (const id of referencedLoopIds) {
        if (state.loops[id]) nextLoops[id] = state.loops[id];
      }
      const nextLoopOrder = state.loopOrder.filter((id) =>
        referencedLoopIds.has(id)
      );

      if (state.activeTimelineItemId !== itemId) {
        return {
          timeline: nextTimeline,
          loops: nextLoops,
          loopOrder: nextLoopOrder,
        };
      }

      const fallbackItem =
        nextTimeline[Math.min(idx, nextTimeline.length - 1)] ?? nextTimeline[0];
      const fallbackLoop = nextLoops[fallbackItem.loopId];

      return {
        timeline: nextTimeline,
        loops: nextLoops,
        loopOrder: nextLoopOrder,
        activeTimelineItemId: fallbackItem.id,
        activeLoopId: fallbackLoop.id,
        beatsPerBar: fallbackLoop.beatsPerBar,
        keySignature: fallbackLoop.keySignature,
        totalBars: fallbackLoop.totalBars,
        activeTrackId: fallbackLoop.activeTrackId,
        tracks: fallbackLoop.tracks,
        difficultyMode: fallbackLoop.tracks.length > 1 ? 'advanced' : 'simple',
      };
    }),

  setTrackRhythmPreset: (trackId, presetId) =>
    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) =>
          track.id === trackId
            ? applyPresetToTrack(track, presetId, state.beatsPerBar)
            : track
        ),
      })
    ),

  toggleTrackMute: (trackId) =>
    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) => {
          if (track.id !== trackId) return track;
          const nextMuted = !track.isMuted;
          const currentVol = track.volume ?? 1;
          return {
            ...track,
            isMuted: nextMuted,
            volume: !nextMuted && currentVol <= 0 ? 0.8 : currentVol,
          };
        }),
      })
    ),

  setTrackVolume: (trackId, volume) =>
    set((state) => {
      const clamped = Math.max(0, Math.min(1, Math.round(volume * 100) / 100));
      return withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) =>
          track.id === trackId
            ? {
                ...track,
                volume: clamped,
                isMuted: clamped <= 0,
              }
            : track
        ),
      });
    }),

  addTrack: (instrumentType) =>
    set((state) => {
      if (state.tracks.length >= MAX_CONCENTRIC_RINGS) return state;
      const nextRingOrder = state.tracks.length;
      const usedTypes = new Set(state.tracks.map((t) => t.instrumentType));
      const chosenType: InstrumentId =
        instrumentType ??
        INSTRUMENT_CATALOG.find((item) => !usedTypes.has(item.id))?.id ??
        INSTRUMENT_CATALOG[nextRingOrder % INSTRUMENT_CATALOG.length].id;

      const newTrack = createTrackForInstrument(
        nextRingOrder,
        chosenType,
        state.beatsPerBar
      );

      return {
        ...withActiveLoopUpdate(state, {
          tracks: [...state.tracks, newTrack],
          activeTrackId: newTrack.id,
        }),
        difficultyMode: 'advanced',
      };
    }),

  removeTrack: (trackId) =>
    set((state) => {
      if (state.tracks.length <= 1) return state;
      const remaining = state.tracks
        .filter((t) => t.id !== trackId)
        .map((t, index) => ({ ...t, ringOrder: index }));
      const nextActiveId =
        state.activeTrackId === trackId ? remaining[0].id : state.activeTrackId;
      return withActiveLoopUpdate(state, {
        tracks: remaining,
        activeTrackId: nextActiveId,
      });
    }),

  upsertNote: (trackId, noteInput) => {
    const generatedId =
      noteInput.id ??
      `note-${trackId}-${noteInput.barIndex}-${noteInput.sliceIndex}-${noteInput.scaleDegree}-${Date.now()}-${noteSeq++}`;

    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) => {
          if (track.id !== trackId) return track;

          // Polyphonic column matching: match by id OR exact (bar, slice, degree)
          const existingIndex = track.notes.findIndex(
            (n) =>
              (noteInput.id && n.id === noteInput.id) ||
              (n.barIndex === noteInput.barIndex &&
                n.sliceIndex === noteInput.sliceIndex &&
                n.scaleDegree === noteInput.scaleDegree)
          );

          const nextNote: NoteBlock = {
            id: existingIndex >= 0 ? track.notes[existingIndex].id : generatedId,
            barIndex: noteInput.barIndex,
            sliceIndex: noteInput.sliceIndex,
            scaleDegree: noteInput.scaleDegree,
            isChord: noteInput.isChord,
            spanSlices:
              noteInput.spanSlices ??
              (existingIndex >= 0 ? track.notes[existingIndex].spanSlices ?? 1 : 1),
          };

          if (existingIndex >= 0) {
            const nextNotes = [...track.notes];
            nextNotes[existingIndex] = { ...track.notes[existingIndex], ...nextNote };
            return { ...track, notes: nextNotes };
          }
          return { ...track, notes: [...track.notes, nextNote] };
        }),
      })
    );

    return generatedId;
  },

  moveNote: (trackId, noteId, barIndex, sliceIndex, scaleDegree) =>
    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) => {
          if (track.id !== trackId) return track;
          const moving = track.notes.find((n) => n.id === noteId);
          if (!moving) return track;

          // Avoid duplicate note at exact target (bar, slice, degree)
          const duplicateExists = track.notes.some(
            (n) =>
              n.id !== noteId &&
              n.barIndex === barIndex &&
              n.sliceIndex === sliceIndex &&
              n.scaleDegree === scaleDegree
          );
          if (duplicateExists) {
            return {
              ...track,
              notes: track.notes.filter((n) => n.id !== noteId),
            };
          }

          return {
            ...track,
            notes: track.notes.map((n) =>
              n.id === noteId
                ? { ...n, barIndex, sliceIndex, scaleDegree }
                : n
            ),
          };
        }),
      })
    ),

  resizeNote: (trackId, noteId, requestedSpan) =>
    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) => {
          if (track.id !== trackId) return track;
          const target = track.notes.find((n) => n.id === noteId);
          if (!target || track.slices.length === 0) return track;

          const slicesPerBar = track.slices.length;
          const totalSlots = state.totalBars * slicesPerBar;
          const startSlot = target.barIndex * slicesPerBar + target.sliceIndex;
          let maxAllowedSpan = Math.max(1, totalSlots - startSlot);

          // Prevent overlapping any later note on the exact same pitch row
          for (const other of track.notes) {
            if (other.id === noteId || other.scaleDegree !== target.scaleDegree) {
              continue;
            }
            const otherSlot = other.barIndex * slicesPerBar + other.sliceIndex;
            if (otherSlot > startSlot) {
              maxAllowedSpan = Math.min(maxAllowedSpan, otherSlot - startSlot);
            }
          }

          const clampedSpan = Math.max(
            1,
            Math.min(Math.round(requestedSpan), maxAllowedSpan)
          );

          return {
            ...track,
            notes: track.notes.map((n) =>
              n.id === noteId ? { ...n, spanSlices: clampedSpan } : n
            ),
          };
        }),
      })
    ),

  toggleNoteChord: (trackId, noteId) =>
    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) => {
          if (track.id !== trackId) return track;
          return {
            ...track,
            notes: track.notes.map((n) =>
              n.id === noteId ? { ...n, isChord: !n.isChord } : n
            ),
          };
        }),
      })
    ),

  removeNote: (trackId, noteId) =>
    set((state) =>
      withActiveLoopUpdate(state, {
        tracks: state.tracks.map((track) =>
          track.id === trackId
            ? { ...track, notes: track.notes.filter((n) => n.id !== noteId) }
            : track
        ),
      })
    ),
}));

declare global {
  interface Window {
    __APP_STATE__?: () => Readonly<
      ProjectState & {
        playbackMode: PlaybackMode;
        isTimelineExpanded: boolean;
        difficultyMode: DifficultyMode;
        isPlaying: boolean;
        isAudioUnlocked: boolean;
      }
    >;
  }
}

if (typeof window !== 'undefined') {
  window.__APP_STATE__ = () => {
    const s = useProjectStore.getState();
    return Object.freeze({
      ...selectProjectStateSnapshot(s),
      playbackMode: s.playbackMode,
      isTimelineExpanded: s.isTimelineExpanded,
      difficultyMode: s.difficultyMode,
      isPlaying: s.isPlaying,
      isAudioUnlocked: s.isAudioUnlocked,
    });
  };
}
