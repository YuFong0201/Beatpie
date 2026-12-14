import type { KeySignature, RhythmSlice } from '../types/music';

/**
 * Root MIDI note number for each supported major key (octave 4).
 * C4 = 60, F4 = 65, G4 = 67
 */
export const KEY_ROOT_MIDI: Record<KeySignature, number> = {
  C: 60,
  F: 65,
  G: 67,
};

/**
 * Semitone intervals for a major scale: W-W-H-W-W-W-H.
 */
export const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11] as const;

/**
 * Returns the 7 diatonic MIDI pitches for the given major key (degrees 1..7),
 * shifted by `octaveOffset` octaves (default 0 -> octave 4).
 */
export function getScaleMidiNotes(key: KeySignature, octaveOffset = 0): number[] {
  const root = KEY_ROOT_MIDI[key] + octaveOffset * 12;
  return MAJOR_SCALE_INTERVALS.map((interval) => root + interval);
}

/**
 * Converts a 1-based diatonic scale degree (e.g. 1=Do, 2=Re, ..., 7=Ti, 8=Do')
 * into its exact MIDI note number in the specified major key.
 */
export function getNoteMidi(
  key: KeySignature,
  scaleDegree: number,
  octaveOffset = 0
): number {
  if (!Number.isInteger(scaleDegree) || scaleDegree < 1) {
    throw new RangeError(`scaleDegree must be a positive integer, received ${scaleDegree}`);
  }
  const zeroBasedStep = scaleDegree - 1;
  const extraOctaves = Math.floor(zeroBasedStep / 7);
  const degreeInScale = zeroBasedStep % 7;
  const root = KEY_ROOT_MIDI[key] + (octaveOffset + extraOctaves) * 12;
  return root + MAJOR_SCALE_INTERVALS[degreeInScale];
}

/**
 * Computes the diatonic triad (root, 3rd, 5th) MIDI notes for a 1-based scale degree
 * in the specified major key.
 * Example: C Major, degree 2 (Re) -> [62, 65, 69] (D4, F4, A4 = Dm).
 */
export function getDiatonicTriadMidi(
  key: KeySignature,
  scaleDegree: number,
  octaveOffset = 0
): [number, number, number] {
  const root = getNoteMidi(key, scaleDegree, octaveOffset);
  const third = getNoteMidi(key, scaleDegree + 2, octaveOffset);
  const fifth = getNoteMidi(key, scaleDegree + 4, octaveOffset);
  return [root, third, fifth];
}

/**
 * Returns either a single-note MIDI array or a 3-note diatonic triad MIDI array.
 */
export function getNoteOrChordMidi(
  key: KeySignature,
  scaleDegree: number,
  isChord: boolean,
  octaveOffset = 0
): number[] {
  return isChord
    ? getDiatonicTriadMidi(key, scaleDegree, octaveOffset)
    : [getNoteMidi(key, scaleDegree, octaveOffset)];
}

/**
 * Validates that the sum of slice `durationBeats` matches `beatsPerBar` (default 4)
 * within the strict tolerance `< 0.001`.
 */
export function validateSlicesDuration(
  slices: readonly RhythmSlice[],
  beatsPerBar = 4
): { totalBeats: number; error: number; isValid: boolean } {
  const totalBeats = slices.reduce((sum, slice) => sum + slice.durationBeats, 0);
  const error = Math.abs(totalBeats - beatsPerBar);
  return {
    totalBeats,
    error,
    isValid: slices.length > 0 && error < 0.001,
  };
}

/**
 * Computes each slice's horizontal column width percentage (0..100) for the
 * dynamic piano roll.
 */
export function calculateSliceColumnWidths(
  slices: readonly RhythmSlice[],
  beatsPerBar = 4
): number[] {
  if (slices.length === 0) {
    return [];
  }
  return slices.map((slice) => (slice.durationBeats / beatsPerBar) * 100);
}

/**
 * Computes the starting beat offset (0-based) for each slice within a bar.
 */
export function getSliceStartBeats(slices: readonly RhythmSlice[]): number[] {
  const starts: number[] = [];
  let cursor = 0;
  for (const slice of slices) {
    starts.push(cursor);
    cursor += slice.durationBeats;
  }
  return starts;
}

/**
 * Computes the total duration in beats of a NoteBlock spanning `spanSlices`
 * consecutive slices starting at `(barIndex, sliceIndex)`, safely wrapping
 * across bar boundaries up to `totalBars`.
 */
export function computeNoteDurationBeats(
  slices: readonly RhythmSlice[],
  totalBars: number,
  barIndex: number,
  sliceIndex: number,
  spanSlices = 1
): number {
  if (slices.length === 0) return 0;
  const totalSlots = totalBars * slices.length;
  const startSlot = barIndex * slices.length + sliceIndex;
  const safeSpan = Math.max(1, Math.min(Math.round(spanSlices), totalSlots - startSlot));

  let totalBeats = 0;
  for (let offset = 0; offset < safeSpan; offset++) {
    const slot = startSlot + offset;
    const sIdx = slot % slices.length;
    totalBeats += slices[sIdx].durationBeats;
  }
  return totalBeats;
}
