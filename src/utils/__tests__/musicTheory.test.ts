import { describe, expect, it } from 'vitest';
import { RHYTHM_PRESETS } from '../../constants/rhythmPresets';
import {
  calculateSliceColumnWidths,
  computeNoteDurationBeats,
  getDiatonicTriadMidi,
  getNoteMidi,
  getNoteOrChordMidi,
  getScaleMidiNotes,
  getSliceStartBeats,
  validateSlicesDuration,
} from '../musicTheory';

describe('musicTheory pure functions', () => {
  describe('getScaleMidiNotes', () => {
    it('returns exact C Major scale MIDI notes', () => {
      expect(getScaleMidiNotes('C')).toEqual([60, 62, 64, 65, 67, 69, 71]);
    });

    it('returns exact F Major scale MIDI notes', () => {
      expect(getScaleMidiNotes('F')).toEqual([65, 67, 69, 70, 72, 74, 76]);
    });

    it('returns exact G Major scale MIDI notes', () => {
      expect(getScaleMidiNotes('G')).toEqual([67, 69, 71, 72, 74, 76, 78]);
    });

    it('supports octave offsets (e.g. bass -1 octave)', () => {
      expect(getScaleMidiNotes('C', -1)).toEqual([48, 50, 52, 53, 55, 57, 59]);
    });
  });

  describe('getNoteMidi', () => {
    it('returns correct single notes including high Do (degree 8)', () => {
      expect(getNoteMidi('C', 1)).toBe(60);
      expect(getNoteMidi('C', 8)).toBe(72);
      expect(getNoteMidi('F', 4)).toBe(70); // Bb4
      expect(getNoteMidi('G', 7)).toBe(78); // F#5
    });

    it('throws RangeError for invalid scaleDegree', () => {
      expect(() => getNoteMidi('C', 0)).toThrow(RangeError);
      expect(() => getNoteMidi('C', -2)).toThrow(RangeError);
      expect(() => getNoteMidi('C', 1.5)).toThrow(RangeError);
    });
  });

  describe('getDiatonicTriadMidi & getNoteOrChordMidi', () => {
    it('matches PRD acceptance criterion: C Major degree 2 (Re) triad = [62, 65, 69]', () => {
      expect(getDiatonicTriadMidi('C', 2)).toEqual([62, 65, 69]);
      expect(getNoteOrChordMidi('C', 2, true)).toEqual([62, 65, 69]);
      expect(getNoteOrChordMidi('C', 2, false)).toEqual([62]);
    });

    it('computes all diatonic triads correctly in C, F, and G Major', () => {
      // C Major: I=C, V=G, vi=Am, vii°=Bdim
      expect(getDiatonicTriadMidi('C', 1)).toEqual([60, 64, 67]);
      expect(getDiatonicTriadMidi('C', 5)).toEqual([67, 71, 74]);
      expect(getDiatonicTriadMidi('C', 6)).toEqual([69, 72, 76]);
      expect(getDiatonicTriadMidi('C', 7)).toEqual([71, 74, 77]);

      // F Major: I=F (F-A-C), IV=Bb (Bb-D-F), V=C (C-E-G)
      expect(getDiatonicTriadMidi('F', 1)).toEqual([65, 69, 72]);
      expect(getDiatonicTriadMidi('F', 4)).toEqual([70, 74, 77]);
      expect(getDiatonicTriadMidi('F', 5)).toEqual([72, 76, 79]);

      // G Major: I=G (G-B-D), ii=Am (A-C-E), V=D (D-F#-A)
      expect(getDiatonicTriadMidi('G', 1)).toEqual([67, 71, 74]);
      expect(getDiatonicTriadMidi('G', 2)).toEqual([69, 72, 76]);
      expect(getDiatonicTriadMidi('G', 5)).toEqual([74, 78, 81]);
    });
  });

  describe('rhythm slice validation and column width calculation', () => {
    it('validates all 4/4 and 3/4 preset rhythm pies sum to their beatsPerBar with error < 0.001', () => {
      for (const preset of RHYTHM_PRESETS) {
        const result = validateSlicesDuration(preset.slices, preset.beatsPerBar);
        expect(result.isValid).toBe(true);
        expect(result.error).toBeLessThan(0.001);

        const widths = calculateSliceColumnWidths(preset.slices, preset.beatsPerBar);
        expect(widths.length).toBe(preset.slices.length);
        const totalWidth = widths.reduce((sum, w) => sum + w, 0);
        expect(Math.abs(totalWidth - 100)).toBeLessThan(0.001);
      }
    });

    it('handles empty slice arrays gracefully', () => {
      expect(validateSlicesDuration([]).isValid).toBe(false);
      expect(calculateSliceColumnWidths([])).toEqual([]);
      expect(getSliceStartBeats([])).toEqual([]);
    });

    it('calculates exact column widths and start beats for [2, 1, 1]', () => {
      const slices = [
        { id: 'a', durationBeats: 2, isRest: false, accent: true },
        { id: 'b', durationBeats: 1, isRest: false, accent: false },
        { id: 'c', durationBeats: 1, isRest: false, accent: false },
      ];
      expect(calculateSliceColumnWidths(slices)).toEqual([50, 25, 25]);
      expect(getSliceStartBeats(slices)).toEqual([0, 2, 3]);
      // Spanning 2 slices from index 0: 2 + 1 = 3 beats
      expect(computeNoteDurationBeats(slices, 2, 0, 0, 2)).toBe(3);
      // Crossing bar boundary from bar 0 slice 2 (1 beat) into bar 1 slice 0 (2 beats) = 3 beats
      expect(computeNoteDurationBeats(slices, 2, 0, 2, 2)).toBe(3);
      // Empty slices returns 0
      expect(computeNoteDurationBeats([], 2, 0, 0, 2)).toBe(0);
    });
  });
});
