import {
  normalizeInstrumentId,
  type InstrumentId,
  type InstrumentType,
} from '../types/music';

export interface PercussionRowMeta {
  degree: 1 | 2 | 3 | 4;
  triggerNote: 'C3' | 'D3' | 'E3' | 'F3';
  label: string;
  color: string;
  edgeColor: string;
}

export interface InstrumentConfig {
  id: InstrumentId;
  name: string;
  shortLabel: string;
  category: 'melodic' | 'percussion';
  baseUrl: string;
  urls: Record<string, string>;
  gainOffset: number; // dB
  attack?: number; // seconds
  release: number; // seconds
  minMidi?: number; // physical range floor (auto-transposes +12 octaves below)
  maxMidi?: number; // physical range ceiling (auto-transposes -12 octaves above)
  strumMs?: number; // subtle chord strum offset in ms (guitar & piano)
  color: string;
  edgeColor: string;
  defaultPreset4: string;
  defaultPreset3: string;
  percussionRows?: PercussionRowMeta[];
}

/**
 * Canonical 10-instrument real MP3 sparse-sampling configuration
 * (AUDIO_UPGRADE_SPEC.md §2). All paths are relative `./samples/{id}/`
 * and strictly `.mp3` (zero `.ogg`) for Web, iPad Safari, and Tauri compatibility.
 */
export const INSTRUMENTS_CONFIG: InstrumentConfig[] = [
  {
    id: 'piano',
    name: '平台鋼琴',
    shortLabel: '鋼琴',
    category: 'melodic',
    baseUrl: './samples/piano/',
    urls: {
      C3: 'C3.mp3',
      'F#3': 'Fs3.mp3',
      C4: 'C4.mp3',
      'F#4': 'Fs4.mp3',
      C5: 'C5.mp3',
    },
    gainOffset: 0,
    release: 1.2,
    strumMs: 12,
    color: '#6D3B6D',
    edgeColor: '#472447',
    defaultPreset4: 'steady-half',
    defaultPreset3: 'waltz-long-short',
  },
  {
    id: 'marimba',
    name: '馬林巴木琴',
    shortLabel: '木琴',
    category: 'melodic',
    baseUrl: './samples/marimba/',
    urls: {
      C3: 'C3.mp3',
      'F#3': 'Fs3.mp3',
      C4: 'C4.mp3',
      'F#4': 'Fs4.mp3',
      C5: 'C5.mp3',
    },
    gainOffset: 2,
    release: 0.6,
    color: '#E07A2B',
    edgeColor: '#A35316',
    defaultPreset4: 'even-4',
    defaultPreset3: 'waltz-even-3',
  },
  {
    id: 'glockenspiel',
    name: '鋼片琴',
    shortLabel: '鋼片琴',
    category: 'melodic',
    baseUrl: './samples/glockenspiel/',
    urls: {
      C4: 'C4.mp3',
      'F#4': 'Fs4.mp3',
      C5: 'C5.mp3',
      'F#5': 'Fs5.mp3',
    },
    gainOffset: -3,
    release: 1.5,
    color: '#D4A017',
    edgeColor: '#96700B',
    defaultPreset4: 'eighth-quarter',
    defaultPreset3: 'waltz-eighth-start',
  },
  {
    id: 'guitar',
    name: '木吉他',
    shortLabel: '木吉他',
    category: 'melodic',
    baseUrl: './samples/guitar/',
    urls: {
      C3: 'C3.mp3',
      'F#3': 'Fs3.mp3',
      C4: 'C4.mp3',
      'F#4': 'Fs4.mp3',
      C5: 'C5.mp3',
    },
    gainOffset: -1,
    release: 1.0,
    strumMs: 12,
    color: '#B5651D',
    edgeColor: '#7A4212',
    defaultPreset4: 'syncopated-light',
    defaultPreset3: 'waltz-dotted',
  },
  {
    id: 'pizzicato',
    name: '弦樂撥奏',
    shortLabel: '撥弦',
    category: 'melodic',
    baseUrl: './samples/pizzicato/',
    urls: {
      C3: 'C3.mp3',
      'F#3': 'Fs3.mp3',
      C4: 'C4.mp3',
      'F#4': 'Fs4.mp3',
      C5: 'C5.mp3',
    },
    gainOffset: 1,
    release: 0.4,
    color: '#2E7D5B',
    edgeColor: '#1D523B',
    defaultPreset4: 'bounce-groove',
    defaultPreset3: 'waltz-sync',
  },
  {
    id: 'flute',
    name: '長笛',
    shortLabel: '長笛',
    category: 'melodic',
    baseUrl: './samples/flute/',
    urls: {
      C4: 'C4.mp3',
      E4: 'E4.mp3',
      A4: 'A4.mp3',
      C5: 'C5.mp3',
      E5: 'E5.mp3',
      A5: 'A5.mp3',
      C6: 'C6.mp3',
    },
    gainOffset: -2,
    attack: 0.02,
    release: 0.25,
    minMidi: 60, // C4
    maxMidi: 84, // C6
    color: '#1D7874',
    edgeColor: '#114B48',
    defaultPreset4: 'half-quarter',
    defaultPreset3: 'waltz-long-short',
  },
  {
    id: 'trumpet',
    name: '小號',
    shortLabel: '小號',
    category: 'melodic',
    baseUrl: './samples/trumpet/',
    urls: {
      C3: 'C3.mp3',
      'F#3': 'Fs3.mp3',
      C4: 'C4.mp3',
      'F#4': 'Fs4.mp3',
      C5: 'C5.mp3',
    },
    gainOffset: -4,
    release: 0.25,
    color: '#C83E37',
    edgeColor: '#8F2924',
    defaultPreset4: 'tresillo-pop',
    defaultPreset3: 'waltz-dotted',
  },
  {
    id: 'bass',
    name: '電貝斯',
    shortLabel: '電貝斯',
    category: 'melodic',
    baseUrl: './samples/bass/',
    urls: {
      C2: 'C2.mp3',
      'F#2': 'Fs2.mp3',
      C3: 'C3.mp3',
      'F#3': 'Fs3.mp3',
    },
    gainOffset: 2,
    release: 0.5,
    color: '#274C77',
    edgeColor: '#18314F',
    defaultPreset4: 'half-quarter',
    defaultPreset3: 'waltz-long-short',
  },
  {
    id: 'drums',
    name: '原聲爵士鼓',
    shortLabel: '爵士鼓',
    category: 'percussion',
    baseUrl: './samples/drums/',
    urls: {
      C3: 'kick.mp3',
      D3: 'snare.mp3',
      E3: 'hihat.mp3',
      F3: 'clap.mp3',
    },
    gainOffset: 0,
    release: 0.5,
    color: '#C83E37',
    edgeColor: '#8F2924',
    defaultPreset4: 'even-4',
    defaultPreset3: 'waltz-even-3',
    percussionRows: [
      { degree: 1, triggerNote: 'C3', label: 'Kick', color: '#C83E37', edgeColor: '#8F2924' },
      { degree: 2, triggerNote: 'D3', label: 'Snare', color: '#E07A2B', edgeColor: '#A35316' },
      { degree: 3, triggerNote: 'E3', label: 'HiHat', color: '#D4A017', edgeColor: '#96700B' },
      { degree: 4, triggerNote: 'F3', label: 'Clap', color: '#2E7D5B', edgeColor: '#1D523B' },
    ],
  },
  {
    id: 'percussion',
    name: '教室打擊樂',
    shortLabel: '打擊樂',
    category: 'percussion',
    baseUrl: './samples/percussion/',
    urls: {
      C3: 'bongo.mp3',
      D3: 'woodblock.mp3',
      E3: 'shaker.mp3',
      F3: 'triangle.mp3',
    },
    gainOffset: -1,
    release: 0.8,
    color: '#1D7874',
    edgeColor: '#114B48',
    defaultPreset4: 'eighth-all',
    defaultPreset3: 'waltz-run',
    percussionRows: [
      { degree: 1, triggerNote: 'C3', label: 'Bongo', color: '#C83E37', edgeColor: '#8F2924' },
      { degree: 2, triggerNote: 'D3', label: 'Wood', color: '#E07A2B', edgeColor: '#A35316' },
      { degree: 3, triggerNote: 'E3', label: 'Shaker', color: '#2E7D5B', edgeColor: '#1D523B' },
      { degree: 4, triggerNote: 'F3', label: 'Tri', color: '#274C77', edgeColor: '#18314F' },
    ],
  },
];

export const INSTRUMENTS_BY_ID: Record<InstrumentId, InstrumentConfig> =
  INSTRUMENTS_CONFIG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<InstrumentId, InstrumentConfig>
  );

export function getInstrumentConfig(type: InstrumentType): InstrumentConfig {
  const id = normalizeInstrumentId(type);
  return INSTRUMENTS_BY_ID[id] ?? INSTRUMENTS_BY_ID.marimba;
}
