export type KeySignature = 'C' | 'F' | 'G';

export type BeatsPerBar = 3 | 4;

export type MelodicInstrumentId =
  | 'piano'
  | 'marimba'
  | 'glockenspiel'
  | 'guitar'
  | 'pizzicato'
  | 'flute'
  | 'trumpet'
  | 'bass';

export type PercussionInstrumentId = 'drums' | 'percussion';

export type InstrumentId = MelodicInstrumentId | PercussionInstrumentId;

// Legacy single-drum IDs kept as union for seamless localStorage backward compatibility
export type LegacyPercussionId = 'kick' | 'snare' | 'clap' | 'shaker';

export type InstrumentType = InstrumentId | LegacyPercussionId;

export type TotalBars = 1 | 2 | 4 | 8;

export type DifficultyMode = 'simple' | 'advanced';

export type PlaybackMode = 'loop' | 'song';

export interface RhythmSlice {
  id: string;
  durationBeats: number; // Sum must equal beatsPerBar (3 or 4)
  isRest: boolean;
  accent: boolean;
}

export interface RhythmPreset {
  id: string;
  name: string;
  description: string;
  beatsPerBar: BeatsPerBar;
  slices: RhythmSlice[];
}

export interface NoteBlock {
  id: string;
  barIndex: number; // 0-based bar index (0..totalBars-1)
  sliceIndex: number; // index into track.slices
  scaleDegree: number; // 1~33 for melodic, 1~4 for drums/percussion
  isChord: boolean; // false = single note, true = diatonic triad (ignored on percussion)
  spanSlices?: number; // number of consecutive slices spanned (default 1; may cross bars/rests)
}

export interface InstrumentTrack {
  id: string;
  name: string;
  instrumentType: InstrumentType;
  ringOrder: number; // concentric ring order from inner to outer (0..9)
  isMuted: boolean;
  /** Per-track volume within the current Loop (0..1, defaults to 1). */
  volume?: number;
  rhythmPresetId: string;
  slices: RhythmSlice[];
  notes: NoteBlock[];
  /**
   * Stashed notes that fell outside slices.length when switching to a preset
   * with fewer slices, allowing lossless restoration when switching back.
   */
  stashedNotes?: NoteBlock[];
}

export interface LoopPattern {
  id: string;
  label: string; // 'A', 'B', 'C', ...
  color: string; // Enamel signature color for timeline visual identity
  beatsPerBar: BeatsPerBar;
  keySignature: KeySignature;
  totalBars: TotalBars;
  activeTrackId: string;
  tracks: InstrumentTrack[];
}

export interface TimelineItem {
  id: string; // Unique slot ID on the single-track song timeline
  loopId: string; // Linked reference to LoopPattern.id
}

export interface ProjectState {
  projectName?: string;
  bpm: number;
  beatsPerBar: BeatsPerBar;
  keySignature: KeySignature;
  totalBars: TotalBars;
  activeTrackId: string;
  tracks: InstrumentTrack[];
  playbackMode?: PlaybackMode;
  loops?: Record<string, LoopPattern>;
  loopOrder?: string[];
  timeline?: TimelineItem[];
  activeTimelineItemId?: string;
  activeLoopId?: string;
}

export function isPercussionType(type: InstrumentType): boolean {
  return (
    type === 'drums' ||
    type === 'percussion' ||
    type === 'kick' ||
    type === 'snare' ||
    type === 'clap' ||
    type === 'shaker'
  );
}

/**
 * Normalizes any legacy single-drum ID to its canonical 10-instrument ID.
 */
export function normalizeInstrumentId(type: InstrumentType): InstrumentId {
  if (type === 'kick' || type === 'snare' || type === 'clap') return 'drums';
  if (type === 'shaker') return 'percussion';
  return type;
}
