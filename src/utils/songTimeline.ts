import type {
  InstrumentTrack,
  LoopPattern,
  ProjectState,
  TimelineItem,
} from '../types/music';

/**
 * Curated industrial enamel palette for distinguishing Loop patterns (A, B, C...)
 * on the Song Timeline Strip.
 */
export const LOOP_PALETTE: readonly string[] = [
  '#FF4D00', // Safety Orange (A)
  '#1D7A7A', // Enamel Teal (B)
  '#D89C14', // Ochre Gold (C)
  '#6E3A73', // Plum Enamel (D)
  '#267B52', // Forest Enamel (E)
  '#295384', // Cobalt Enamel (F)
  '#C9413A', // Vermilion Red (G)
  '#DE7224', // Burnt Amber (H)
];

export interface TimelineSegment {
  index: number;
  itemId: string;
  loopId: string;
  loop: LoopPattern;
  startBeat: number;
  durationBeats: number;
  endBeat: number;
}

export interface SongLocation {
  segmentIndex: number;
  itemId: string;
  loopId: string;
  loopProgress: number; // 0..1 within the loop
  barIndex: number;
  barProgress: number; // 0..1 within the current bar
}

/**
 * Returns the next available human-readable Loop label ('A'..'Z', then 'A2'..'Z2', ...).
 */
export function getNextLoopLabel(existingLabels: readonly string[]): string {
  const used = new Set(existingLabels);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let round = 1; round <= 99; round++) {
    for (let i = 0; i < alphabet.length; i++) {
      const candidate = round === 1 ? alphabet[i] : `${alphabet[i]}${round}`;
      if (!used.has(candidate)) {
        return candidate;
      }
    }
  }
  return `L${existingLabels.length + 1}`;
}

export function getLoopColor(index: number): string {
  return LOOP_PALETTE[((index % LOOP_PALETTE.length) + LOOP_PALETTE.length) % LOOP_PALETTE.length];
}

/**
 * Deep-clones a Loop's track list with fresh unique track & note IDs so that
 * forking a linked timeline block produces a 100% independent LoopPattern.
 */
export function cloneTracksForNewLoop(
  tracks: readonly InstrumentTrack[],
  activeTrackId: string,
  suffix: string
): { tracks: InstrumentTrack[]; activeTrackId: string } {
  let nextActiveTrackId = '';
  const cloned = tracks.map((track, idx) => {
    const newTrackId = `track-${track.ringOrder}-${track.instrumentType}-${suffix}-${idx}`;
    if (track.id === activeTrackId) {
      nextActiveTrackId = newTrackId;
    }
    return {
      ...track,
      id: newTrackId,
      slices: track.slices.map((s) => ({ ...s })),
      notes: track.notes.map((n, nIdx) => ({
        ...n,
        id: `note-${newTrackId}-${n.barIndex}-${n.sliceIndex}-${n.scaleDegree}-${nIdx}`,
      })),
      stashedNotes: (track.stashedNotes ?? []).map((n, nIdx) => ({
        ...n,
        id: `stash-${newTrackId}-${n.barIndex}-${n.sliceIndex}-${n.scaleDegree}-${nIdx}`,
      })),
    };
  });

  return {
    tracks: cloned,
    activeTrackId: nextActiveTrackId || cloned[0]?.id || '',
  };
}

/**
 * Compiles an ordered single-track timeline into beat-aligned segments.
 * Supports heterogeneous meters (3/4 & 4/4), bar counts (1..8), and keys (C/F/G)
 * seamlessly across consecutive Loop blocks.
 */
export function buildSongSegments(
  timeline: readonly TimelineItem[],
  loops: Readonly<Record<string, LoopPattern>>
): { segments: TimelineSegment[]; totalBeats: number; totalBars: number } {
  const segments: TimelineSegment[] = [];
  let cursorBeat = 0;
  let totalBars = 0;

  for (const item of timeline) {
    const loop = loops[item.loopId];
    if (!loop) continue;
    const durationBeats = loop.totalBars * loop.beatsPerBar;
    segments.push({
      index: segments.length,
      itemId: item.id,
      loopId: loop.id,
      loop,
      startBeat: cursorBeat,
      durationBeats,
      endBeat: cursorBeat + durationBeats,
    });
    cursorBeat += durationBeats;
    totalBars += loop.totalBars;
  }

  return {
    segments,
    totalBeats: cursorBeat,
    totalBars,
  };
}

/**
 * Resolves a ProjectState (either modern Loop/Timeline or legacy single-loop)
 * into a unified list of TimelineSegments for full-song playback or WAV export.
 */
export function resolveSongSegmentsFromProject(
  state: ProjectState
): { segments: TimelineSegment[]; totalBeats: number; totalBars: number } {
  if (
    state.timeline &&
    state.timeline.length > 0 &&
    state.loops &&
    Object.keys(state.loops).length > 0
  ) {
    const compiled = buildSongSegments(state.timeline, state.loops);
    if (compiled.segments.length > 0) {
      return compiled;
    }
  }

  // Fallback for legacy single-loop ProjectState
  const fallbackLoop: LoopPattern = {
    id: state.activeLoopId ?? 'loop-a',
    label: 'A',
    color: LOOP_PALETTE[0],
    beatsPerBar: state.beatsPerBar,
    keySignature: state.keySignature,
    totalBars: state.totalBars,
    activeTrackId: state.activeTrackId,
    tracks: state.tracks,
  };
  const durationBeats = fallbackLoop.totalBars * fallbackLoop.beatsPerBar;
  return {
    segments: [
      {
        index: 0,
        itemId: state.activeTimelineItemId ?? 'tl-1',
        loopId: fallbackLoop.id,
        loop: fallbackLoop,
        startBeat: 0,
        durationBeats,
        endBeat: durationBeats,
      },
    ],
    totalBeats: durationBeats,
    totalBars: fallbackLoop.totalBars,
  };
}

/**
 * Maps a song-wide beat position (0..totalBeats) to its active TimelineSegment,
 * local loop progress, and current bar progress.
 */
export function locateBeatInSong(
  beat: number,
  segments: readonly TimelineSegment[],
  totalBeats: number
): SongLocation | null {
  if (segments.length === 0 || totalBeats <= 0) return null;
  const wrapped = ((beat % totalBeats) + totalBeats) % totalBeats;

  let target = segments[segments.length - 1];
  for (const seg of segments) {
    if (wrapped >= seg.startBeat && wrapped < seg.endBeat) {
      target = seg;
      break;
    }
  }

  const localBeat = Math.max(0, wrapped - target.startBeat);
  const loopProgress =
    target.durationBeats > 0 ? Math.min(0.9999, localBeat / target.durationBeats) : 0;
  const beatsPerBar = target.loop.beatsPerBar;
  const rawBar = localBeat / beatsPerBar;
  const barIndex = Math.min(target.loop.totalBars - 1, Math.floor(rawBar));
  const barProgress = rawBar - Math.floor(rawBar);

  return {
    segmentIndex: target.index,
    itemId: target.itemId,
    loopId: target.loopId,
    loopProgress,
    barIndex,
    barProgress,
  };
}

/**
 * Counts how many times each loopId is referenced on the song timeline.
 */
export function countLoopReferences(
  timeline: readonly TimelineItem[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of timeline) {
    counts[item.loopId] = (counts[item.loopId] ?? 0) + 1;
  }
  return counts;
}
