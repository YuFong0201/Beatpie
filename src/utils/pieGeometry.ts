import type { RhythmSlice } from '../types/music';

export interface Point2D {
  x: number;
  y: number;
}

export interface SliceAngleRange {
  sliceIndex: number;
  slice: RhythmSlice;
  startDeg: number;
  endDeg: number;
  midDeg: number;
}

/**
 * Converts polar coordinates (0 deg = 12 o'clock, increasing clockwise)
 * into SVG Cartesian coordinates centered at (0, 0).
 */
export function polarToCartesian(radius: number, angleDeg: number): Point2D {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: Number((radius * Math.cos(rad)).toFixed(4)),
    y: Number((radius * Math.sin(rad)).toFixed(4)),
  };
}

/**
 * Computes clockwise start/end/mid degree angles (0..360) for each slice
 * strictly proportional to `durationBeats / beatsPerBar`.
 */
export function computeSliceAngles(
  slices: readonly RhythmSlice[],
  beatsPerBar = 4
): SliceAngleRange[] {
  const ranges: SliceAngleRange[] = [];
  let cursorDeg = 0;

  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    const sweepDeg = (slice.durationBeats / beatsPerBar) * 360;
    const startDeg = cursorDeg;
    const endDeg = cursorDeg + sweepDeg;
    ranges.push({
      sliceIndex: i,
      slice,
      startDeg,
      endDeg,
      midDeg: startDeg + sweepDeg / 2,
    });
    cursorDeg = endDeg;
  }

  return ranges;
}

export interface RingRadii {
  innerRadius: number;
  outerRadius: number;
}

/**
 * Computes inner/outer radii for 1..10 concentric rings from innermost (index 0)
 * to outermost. When `activeRingIndex` is supplied, the focused ring expands
 * proportionally (`activeWeight`) to communicate focus cleanly without extra strokes.
 */
export function computeConcentricRingRadii(
  ringCount: number,
  minInnerRadius = 24,
  maxOuterRadius = 108,
  ringGap = 4.5,
  activeRingIndex?: number,
  activeWeight = 1.45
): RingRadii[] {
  const count = Math.max(1, Math.min(10, ringCount));
  if (count === 1) {
    return [{ innerRadius: 38, outerRadius: 98 }];
  }

  const effectiveGap = count > 6 ? 2.4 : count > 4 ? 3.2 : ringGap;
  const effectiveMinInner = count > 6 ? 18 : count > 4 ? 20 : minInnerRadius;
  const totalGap = effectiveGap * (count - 1);
  const availableThickness = maxOuterRadius - effectiveMinInner - totalGap;

  const hasValidActive =
    typeof activeRingIndex === 'number' &&
    activeRingIndex >= 0 &&
    activeRingIndex < count;
  const totalWeight = hasValidActive ? count - 1 + activeWeight : count;

  const result: RingRadii[] = [];
  let cursor = effectiveMinInner;

  for (let i = 0; i < count; i++) {
    const weight = hasValidActive && i === activeRingIndex ? activeWeight : 1;
    const thickness = (availableThickness * weight) / totalWeight;
    const innerRadius = Number(cursor.toFixed(2));
    const outerRadius = Number((cursor + thickness).toFixed(2));
    result.push({ innerRadius, outerRadius });
    cursor += thickness + effectiveGap;
  }

  return result;
}

/**
 * Generates an SVG path string for an annular sector (donut slice) between
 * `innerRadius` and `outerRadius`, sweeping clockwise from `startDeg` to `endDeg`.
 * Supports an optional angular `gapDeg` to visually separate adjacent slices.
 */
export function describeRingSectorPath(
  innerRadius: number,
  outerRadius: number,
  startDeg: number,
  endDeg: number,
  gapDeg = 2
): string {
  const span = Math.max(0.5, endDeg - startDeg);
  const effectiveGap = span > gapDeg * 2 ? gapDeg : 0;
  const a0 = startDeg + effectiveGap / 2;
  const a1 = endDeg - effectiveGap / 2;
  const largeArcFlag = a1 - a0 > 180 ? 1 : 0;

  const outerStart = polarToCartesian(outerRadius, a0);
  const outerEnd = polarToCartesian(outerRadius, a1);
  const innerEnd = polarToCartesian(innerRadius, a1);
  const innerStart = polarToCartesian(innerRadius, a0);

  if (innerRadius <= 0) {
    return [
      `M 0 0`,
      `L ${outerStart.x} ${outerStart.y}`,
      `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerEnd.x} ${outerEnd.y}`,
      'Z',
    ].join(' ');
  }

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}
