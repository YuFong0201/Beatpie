import { describe, expect, it } from 'vitest';
import { RHYTHM_PRESETS } from '../../constants/rhythmPresets';
import {
  computeConcentricRingRadii,
  computeSliceAngles,
  describeRingSectorPath,
  polarToCartesian,
} from '../pieGeometry';

describe('pieGeometry pure functions', () => {
  it('maps 0 deg to 12 oclock and 90 deg to 3 oclock', () => {
    expect(polarToCartesian(100, 0)).toEqual({ x: 0, y: -100 });
    expect(polarToCartesian(100, 90)).toEqual({ x: 100, y: 0 });
    expect(polarToCartesian(100, 180)).toEqual({ x: 0, y: 100 });
    expect(polarToCartesian(100, 270)).toEqual({ x: -100, y: 0 });
  });

  it('computes exact proportional slice angles summing to 360 deg for all 4/4 and 3/4 presets', () => {
    for (const preset of RHYTHM_PRESETS) {
      const angles = computeSliceAngles(preset.slices, preset.beatsPerBar);
      expect(angles.length).toBe(preset.slices.length);
      expect(angles[0].startDeg).toBe(0);
      expect(angles[angles.length - 1].endDeg).toBeCloseTo(360, 5);
    }
  });

  it('generates valid SVG path strings for ring and full pie sectors', () => {
    const ringPath = describeRingSectorPath(40, 95, 0, 90);
    expect(ringPath.startsWith('M ')).toBe(true);
    expect(ringPath.endsWith('Z')).toBe(true);
    expect(ringPath).toContain('A 95 95');
    expect(ringPath).toContain('A 40 40');

    const fullPath = describeRingSectorPath(0, 50, 0, 180, 0);
    expect(fullPath.startsWith('M 0 0')).toBe(true);
    expect(fullPath.endsWith('Z')).toBe(true);
  });

  it('computes non-overlapping concentric ring radii for 1..4 rings', () => {
    const single = computeConcentricRingRadii(1);
    expect(single).toEqual([{ innerRadius: 38, outerRadius: 98 }]);

    const four = computeConcentricRingRadii(4);
    expect(four.length).toBe(4);
    for (let i = 1; i < four.length; i++) {
      expect(four[i].innerRadius).toBeGreaterThan(four[i - 1].outerRadius);
    }
  });
});
