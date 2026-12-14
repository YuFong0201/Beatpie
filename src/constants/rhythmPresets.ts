import {
  getInstrumentConfig,
  INSTRUMENTS_CONFIG,
  type InstrumentConfig,
} from '../config/instruments';
import type {
  BeatsPerBar,
  InstrumentType,
  RhythmPreset,
} from '../types/music';

export const BEATS_PER_BAR = 4;

/**
 * 14 rich 4/4 rhythm presets (doubled from 7, including eighth-note syncopations)
 * + 7 waltz 3/4 rhythm presets.
 */
export const RHYTHM_PRESETS: RhythmPreset[] = [
  // --- 4/4 Time Presets (14) ---
  {
    id: 'even-4',
    name: '均分四拍',
    description: '[1, 1, 1, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'even-4-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'even-4-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'even-4-2', durationBeats: 1, isRest: false, accent: false },
      { id: 'even-4-3', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'syncopated-light',
    name: '輕快切分',
    description: '[1.5, 0.5, 1, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'sync-0', durationBeats: 1.5, isRest: false, accent: true },
      { id: 'sync-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'sync-2', durationBeats: 1, isRest: false, accent: false },
      { id: 'sync-3', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'eighth-quarter',
    name: '前八後四',
    description: '[0.5, 0.5, 1, 1, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'eq-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'eq-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'eq-2', durationBeats: 1, isRest: false, accent: false },
      { id: 'eq-3', durationBeats: 1, isRest: false, accent: false },
      { id: 'eq-4', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'breath-rest',
    name: '留白呼吸',
    description: '[1, 0.5(休), 0.5, 2]',
    beatsPerBar: 4,
    slices: [
      { id: 'br-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'br-1', durationBeats: 0.5, isRest: true, accent: false },
      { id: 'br-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'br-3', durationBeats: 2, isRest: false, accent: false },
    ],
  },
  {
    id: 'half-quarter',
    name: '二拍長音',
    description: '[2, 1, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'hq-0', durationBeats: 2, isRest: false, accent: true },
      { id: 'hq-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'hq-2', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'bounce-groove',
    name: '彈跳律動',
    description: '[0.5, 1, 0.5, 1, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'bg-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'bg-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'bg-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'bg-3', durationBeats: 1, isRest: false, accent: false },
      { id: 'bg-4', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'steady-half',
    name: '穩重二拍',
    description: '[2, 2]',
    beatsPerBar: 4,
    slices: [
      { id: 'sh-0', durationBeats: 2, isRest: false, accent: true },
      { id: 'sh-1', durationBeats: 2, isRest: false, accent: false },
    ],
  },
  {
    id: 'eighth-all',
    name: '均分八分',
    description: '[0.5 × 8]',
    beatsPerBar: 4,
    slices: [
      { id: 'ea-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'ea-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ea-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ea-3', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ea-4', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'ea-5', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ea-6', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ea-7', durationBeats: 0.5, isRest: false, accent: false },
    ],
  },
  {
    id: 'eighth-sync-a',
    name: '八分雙切分',
    description: '[0.5, 1, 0.5, 0.5, 1, 0.5]',
    beatsPerBar: 4,
    slices: [
      { id: 'esa-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'esa-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'esa-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'esa-3', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'esa-4', durationBeats: 1, isRest: false, accent: false },
      { id: 'esa-5', durationBeats: 0.5, isRest: false, accent: false },
    ],
  },
  {
    id: 'eighth-sync-b',
    name: '八分中切分',
    description: '[1, 0.5, 1, 0.5, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'esb-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'esb-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'esb-2', durationBeats: 1, isRest: false, accent: false },
      { id: 'esb-3', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'esb-4', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'offbeat-bounce',
    name: '反拍八分',
    description: '[0.5(休), 0.5, 0.5(休), 0.5, 0.5(休), 0.5, 0.5(休), 0.5]',
    beatsPerBar: 4,
    slices: [
      { id: 'ob-0', durationBeats: 0.5, isRest: true, accent: false },
      { id: 'ob-1', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'ob-2', durationBeats: 0.5, isRest: true, accent: false },
      { id: 'ob-3', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ob-4', durationBeats: 0.5, isRest: true, accent: false },
      { id: 'ob-5', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'ob-6', durationBeats: 0.5, isRest: true, accent: false },
      { id: 'ob-7', durationBeats: 0.5, isRest: false, accent: false },
    ],
  },
  {
    id: 'tresillo-pop',
    name: '流行附點',
    description: '[1.5, 1.5, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'tp-0', durationBeats: 1.5, isRest: false, accent: true },
      { id: 'tp-1', durationBeats: 1.5, isRest: false, accent: false },
      { id: 'tp-2', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'back-eighth',
    name: '後八律動',
    description: '[1, 1, 0.5, 0.5, 1]',
    beatsPerBar: 4,
    slices: [
      { id: 'be-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'be-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'be-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'be-3', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'be-4', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'gallop-run',
    name: '奔馳八分',
    description: '[1, 0.5, 0.5, 1, 0.5, 0.5]',
    beatsPerBar: 4,
    slices: [
      { id: 'gr-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'gr-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'gr-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'gr-3', durationBeats: 1, isRest: false, accent: true },
      { id: 'gr-4', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'gr-5', durationBeats: 0.5, isRest: false, accent: false },
    ],
  },

  // --- 3/4 Time Presets (7) ---
  {
    id: 'waltz-even-3',
    name: '圓舞三拍',
    description: '[1, 1, 1]',
    beatsPerBar: 3,
    slices: [
      { id: 'w3-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'w3-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'w3-2', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'waltz-long-short',
    name: '長短圓舞',
    description: '[2, 1]',
    beatsPerBar: 3,
    slices: [
      { id: 'wls-0', durationBeats: 2, isRest: false, accent: true },
      { id: 'wls-1', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'waltz-dotted',
    name: '附點圓舞',
    description: '[1.5, 0.5, 1]',
    beatsPerBar: 3,
    slices: [
      { id: 'wd-0', durationBeats: 1.5, isRest: false, accent: true },
      { id: 'wd-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wd-2', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'waltz-eighth-start',
    name: '輕快起舞',
    description: '[0.5, 0.5, 1, 1]',
    beatsPerBar: 3,
    slices: [
      { id: 'wes-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'wes-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wes-2', durationBeats: 1, isRest: false, accent: false },
      { id: 'wes-3', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'waltz-sync',
    name: '三拍切分',
    description: '[0.5, 1, 0.5, 1]',
    beatsPerBar: 3,
    slices: [
      { id: 'ws-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'ws-1', durationBeats: 1, isRest: false, accent: false },
      { id: 'ws-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'ws-3', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'waltz-rest',
    name: '三拍呼吸',
    description: '[1, 0.5(休), 0.5, 1]',
    beatsPerBar: 3,
    slices: [
      { id: 'wr-0', durationBeats: 1, isRest: false, accent: true },
      { id: 'wr-1', durationBeats: 0.5, isRest: true, accent: false },
      { id: 'wr-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wr-3', durationBeats: 1, isRest: false, accent: false },
    ],
  },
  {
    id: 'waltz-run',
    name: '奔跑三拍',
    description: '[0.5 × 6]',
    beatsPerBar: 3,
    slices: [
      { id: 'wrun-0', durationBeats: 0.5, isRest: false, accent: true },
      { id: 'wrun-1', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wrun-2', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wrun-3', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wrun-4', durationBeats: 0.5, isRest: false, accent: false },
      { id: 'wrun-5', durationBeats: 0.5, isRest: false, accent: false },
    ],
  },
];

export interface ScaleDegreeInfo {
  degree: number;
  solfege: string;
  color: string;
  edgeColor: string;
}

/**
 * Industrial Enamel 7-degree base scale palette (beatpieART.md §2.2).
 */
export const BASE_SCALE_DEGREES: ScaleDegreeInfo[] = [
  { degree: 1, solfege: 'Do', color: '#C83E37', edgeColor: '#8F2924' },
  { degree: 2, solfege: 'Re', color: '#E07A2B', edgeColor: '#A35316' },
  { degree: 3, solfege: 'Mi', color: '#D4A017', edgeColor: '#96700B' },
  { degree: 4, solfege: 'Fa', color: '#2E7D5B', edgeColor: '#1D523B' },
  { degree: 5, solfege: 'Sol', color: '#1D7874', edgeColor: '#114B48' },
  { degree: 6, solfege: 'La', color: '#274C77', edgeColor: '#18314F' },
  { degree: 7, solfege: 'Ti', color: '#6D3B6D', edgeColor: '#472447' },
];

const OCTAVE_SUPERSCRIPTS = ['', '²', '³', '⁴', '⁵'] as const;

/**
 * Extended 32+1 degree (33 rows) diatonic scale covering 4+ octaves.
 * Degree 1 = Do (C4), Degree 8 = Do² (C5), ..., Degree 33 = Sol⁵.
 */
export const SCALE_DEGREES: ScaleDegreeInfo[] = Array.from(
  { length: 33 },
  (_, index) => {
    const degree = index + 1;
    const base = BASE_SCALE_DEGREES[index % 7];
    const octaveIdx = Math.floor(index / 7);
    const suffix = OCTAVE_SUPERSCRIPTS[octaveIdx] ?? `${octaveIdx + 1}`;
    return {
      degree,
      solfege: `${base.solfege}${suffix}`,
      color: base.color,
      edgeColor: base.edgeColor,
    };
  }
);

export interface DrumInstrumentInfo {
  degree: number;
  id: 'kick' | 'snare' | 'clap' | 'shaker';
  label: string;
  color: string;
  edgeColor: string;
}

export const DRUM_INSTRUMENTS: DrumInstrumentInfo[] = [
  { degree: 1, id: 'kick', label: 'Kick', color: '#C83E37', edgeColor: '#8F2924' },
  { degree: 2, id: 'snare', label: 'Snare', color: '#E07A2B', edgeColor: '#A35316' },
  { degree: 3, id: 'clap', label: 'Clap', color: '#2E7D5B', edgeColor: '#1D523B' },
  { degree: 4, id: 'shaker', label: 'Shaker', color: '#274C77', edgeColor: '#18314F' },
];

export type InstrumentCatalogItem = InstrumentConfig;

/**
 * Full 10-instrument selectable catalog sourced directly from src/config/instruments.ts.
 */
export const INSTRUMENT_CATALOG: InstrumentCatalogItem[] = INSTRUMENTS_CONFIG;

export function getPresetsByMeter(beatsPerBar: BeatsPerBar): RhythmPreset[] {
  return RHYTHM_PRESETS.filter((p) => p.beatsPerBar === beatsPerBar);
}

export function getPresetById(
  presetId: string,
  beatsPerBar: BeatsPerBar = 4
): RhythmPreset {
  return (
    RHYTHM_PRESETS.find((preset) => preset.id === presetId) ??
    getPresetsByMeter(beatsPerBar)[0] ??
    RHYTHM_PRESETS[0]
  );
}

export function getInstrumentMeta(
  instrumentType: InstrumentType
): InstrumentCatalogItem {
  return getInstrumentConfig(instrumentType);
}
