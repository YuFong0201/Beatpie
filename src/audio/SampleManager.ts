import * as Tone from 'tone';
import {
  getInstrumentConfig,
  type InstrumentConfig,
} from '../config/instruments';
import {
  isPercussionType,
  normalizeInstrumentId,
  type InstrumentId,
  type InstrumentType,
  type KeySignature,
} from '../types/music';
import { getNoteMidi } from '../utils/musicTheory';

export const MAX_CACHED_SAMPLERS = 10;

export const PERCUSSION_DEGREE_TO_NOTE: Record<number, 'C3' | 'D3' | 'E3' | 'F3'> = {
  1: 'C3',
  2: 'D3',
  3: 'E3',
  4: 'F3',
};

/**
 * Pure chord velocity attenuation & accent calculation (AUDIO_UPGRADE_SPEC.md §4.1).
 * - Chord (isChord === true): 0.65
 * - Single note with accent: 1.0
 * - Single note normal: 0.85
 */
export function computeTriggerVelocity(isChord: boolean, accent: boolean): number {
  if (isChord) return 0.65;
  return accent ? 1.0 : 0.85;
}

/**
 * Smooth energy-preserving attenuation when multiple notes are stacked
 * vertically in the exact same column (e.g. 4-to-6-note Maj9 / add9 voicings).
 */
export function computePolyphonyGainScale(voiceCount: number): number {
  if (voiceCount <= 1) return 1.0;
  return Math.max(0.42, Number((1 / Math.pow(voiceCount, 0.42)).toFixed(3)));
}

/**
 * Gentle automatic ensemble headroom scaling as more simultaneous instrument
 * rings play together (1-2 tracks stay 1.0; 3..10 tracks scale smoothly down
 * so dense arrangements never overdrive the master compressor/limiter).
 */
export function computeEnsembleGainScale(activeTrackCount: number): number {
  if (activeTrackCount <= 2) return 1.0;
  return Math.max(
    0.54,
    Number((1 / Math.pow(activeTrackCount / 2, 0.38)).toFixed(3))
  );
}

/**
 * Pure percussion degree-to-note mapping (AUDIO_UPGRADE_SPEC.md §2).
 * Maps scaleDegree 1..4 to C3, D3, E3, F3.
 */
export function getPercussionTriggerNote(
  scaleDegree: number
): 'C3' | 'D3' | 'E3' | 'F3' {
  const clamped = Math.max(1, Math.min(4, Math.round(scaleDegree)));
  return PERCUSSION_DEGREE_TO_NOTE[clamped] ?? 'C3';
}

/**
 * Returns the octave offset applied to an instrument's audible pitch
 * (melodic instruments lowered 1 octave -> C3 base; bass -> C2 base).
 */
export function getInstrumentPlaybackOctaveOffset(
  instrumentType: InstrumentType
): number {
  return normalizeInstrumentId(instrumentType) === 'bass' ? -2 : -1;
}

/**
 * Checks whether a 1-based diatonic scaleDegree falls within the instrument's
 * physical playable MIDI range (`[minMidi, maxMidi]`).
 * Used by the Piano Roll to gray out & lock out-of-range rows (e.g. Flute C4..C6).
 */
export function isScaleDegreeInInstrumentRange(
  type: InstrumentType,
  keySignature: KeySignature,
  scaleDegree: number
): boolean {
  if (isPercussionType(type)) return true;
  const config = getInstrumentConfig(type);
  if (config.minMidi === undefined && config.maxMidi === undefined) {
    return true;
  }
  const midi = getNoteMidi(
    keySignature,
    scaleDegree,
    getInstrumentPlaybackOctaveOffset(type)
  );
  const minMidi = config.minMidi ?? 0;
  const maxMidi = config.maxMidi ?? 127;
  return midi >= minMidi && midi <= maxMidi;
}

export interface SamplerLike {
  loaded: boolean;
  triggerAttackRelease(
    notes: Tone.Unit.Frequency | Tone.Unit.Frequency[],
    duration: Tone.Unit.Time,
    time?: Tone.Unit.Time,
    velocity?: number
  ): unknown;
  dispose(): void;
}

interface CacheEntry {
  sampler: SamplerLike;
  lastUsedAt: number;
  loadPromise: Promise<void>;
  loaded: boolean;
}

export type LoadingStateListener = (loadingIds: ReadonlySet<InstrumentId>) => void;

export interface SampleManagerOptions {
  maxCached?: number;
  createSampler?: (
    config: InstrumentConfig,
    onLoaded: () => void,
    onError: (err: unknown) => void
  ) => SamplerLike;
}

/**
 * Singleton LRU SampleManager with Anti-Clipping Master Bus
 * (Tone.Compressor -> Tone.Limiter(-1dB) -> Tone.Destination).
 * Strictly uses Tone.js's single AudioContext (AUDIO_UPGRADE_SPEC.md §1, §3, §4).
 */
export class SampleManager {
  private cache = new Map<InstrumentId, CacheEntry>();
  private loadingIds = new Set<InstrumentId>();
  private listeners = new Set<LoadingStateListener>();
  private maxCached: number;
  private customFactory?: SampleManagerOptions['createSampler'];
  private clockSeq = 0;

  private masterPreGain: Tone.Gain | null = null;
  private masterHighpass: Tone.Filter | null = null;
  private masterBus: Tone.Compressor | null = null;
  private masterLimiter: Tone.Limiter | null = null;

  constructor(options?: SampleManagerOptions) {
    this.maxCached = options?.maxCached ?? MAX_CACHED_SAMPLERS;
    this.customFactory = options?.createSampler;
  }

  /**
   * Anti-Clipping Mastering Chain:
   * Samplers -> Pre-Gain (-7.5dB headroom) -> 35Hz Highpass -> Compressor -> Limiter(-1.5dB) -> Destination
   */
  private ensureMasterBus(): Tone.Gain {
    if (!this.masterPreGain) {
      this.masterLimiter = new Tone.Limiter(-1.5).toDestination();
      this.masterBus = new Tone.Compressor({
        threshold: -16,
        knee: 12,
        ratio: 3.5,
        attack: 0.005,
        release: 0.18,
      }).connect(this.masterLimiter);
      this.masterHighpass = new Tone.Filter({
        type: 'highpass',
        frequency: 35,
        rolloff: -12,
      }).connect(this.masterBus);
      // ~ -7.5 dB headroom so 6-10 simultaneous polyphonic tracks never clip
      this.masterPreGain = new Tone.Gain(0.42).connect(this.masterHighpass);
    }
    return this.masterPreGain;
  }

  private createToneSampler(
    config: InstrumentConfig,
    onLoaded: () => void,
    onError: (err: unknown) => void
  ): SamplerLike {
    const bus = this.ensureMasterBus();
    const sampler = new Tone.Sampler({
      urls: config.urls,
      baseUrl: config.baseUrl,
      // Minimum 4ms attack eliminates simultaneous zero-crossing clicks across dense chords
      attack: Math.max(0.004, config.attack ?? 0.004),
      release: config.release,
      onload: onLoaded,
      onerror: onError,
    });
    sampler.volume.value = config.gainOffset;
    sampler.connect(bus);
    return sampler;
  }

  onLoadingChange(listener: LoadingStateListener): () => void {
    this.listeners.add(listener);
    listener(new Set(this.loadingIds));
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitLoadingState(): void {
    const snapshot = new Set(this.loadingIds);
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  isLoading(type: InstrumentType): boolean {
    return this.loadingIds.has(normalizeInstrumentId(type));
  }

  getCachedIds(): InstrumentId[] {
    return Array.from(this.cache.keys());
  }

  getCacheSize(): number {
    return this.cache.size;
  }

  /**
   * Lazy-loads a single instrument's Tone.Sampler and enforces LRU eviction
   * when cache size exceeds `maxCached`, never evicting currently active rings.
   */
  async loadInstrument(
    type: InstrumentType,
    activeInstruments: ReadonlySet<InstrumentId> = new Set()
  ): Promise<void> {
    const id = normalizeInstrumentId(type);
    const existing = this.cache.get(id);
    if (existing) {
      existing.lastUsedAt = ++this.clockSeq;
      return existing.loadPromise;
    }

    // Evict oldest unused sampler if at capacity
    this.evictIfNeeded(activeInstruments);

    const config = getInstrumentConfig(id);
    this.loadingIds.add(id);
    this.emitLoadingState();

    let resolveLoad!: () => void;
    const loadPromise = new Promise<void>((resolve) => {
      resolveLoad = resolve;
    });

    const entry: CacheEntry = {
      sampler: null as unknown as SamplerLike,
      lastUsedAt: ++this.clockSeq,
      loadPromise,
      loaded: false,
    };

    const handleLoaded = () => {
      entry.loaded = true;
      this.loadingIds.delete(id);
      this.emitLoadingState();
      resolveLoad();
    };

    const handleError = () => {
      // Safe recovery: clear loading state without throwing unhandled exceptions
      this.loadingIds.delete(id);
      this.emitLoadingState();
      resolveLoad();
    };

    entry.sampler = this.customFactory
      ? this.customFactory(config, handleLoaded, handleError)
      : this.createToneSampler(config, handleLoaded, handleError);

    this.cache.set(id, entry);
    return loadPromise;
  }

  private evictIfNeeded(activeInstruments: ReadonlySet<InstrumentId>): void {
    while (this.cache.size >= this.maxCached) {
      let oldestId: InstrumentId | null = null;
      let oldestTime = Infinity;

      for (const [id, entry] of this.cache.entries()) {
        if (activeInstruments.has(id)) continue;
        if (entry.lastUsedAt < oldestTime) {
          oldestTime = entry.lastUsedAt;
          oldestId = id;
        }
      }

      if (!oldestId) break;
      const toEvict = this.cache.get(oldestId);
      if (toEvict) {
        toEvict.sampler.dispose();
        this.cache.delete(oldestId);
        this.loadingIds.delete(oldestId);
      }
    }
  }

  /**
   * Triggers melodic notes via cached Tone.Sampler with chord velocity
   * attenuation and optional 12ms strum offset. Safely returns `false` if
   * buffer is still loading (never throws `Buffer is not loaded`).
   */
  triggerMelodic(
    type: InstrumentType,
    midiNotes: number[],
    durationSec: number,
    time?: number,
    isChord = false,
    accent = false,
    volumeScale = 1
  ): boolean {
    const id = normalizeInstrumentId(type);
    const entry = this.cache.get(id);
    if (!entry || !entry.loaded || !entry.sampler.loaded || midiNotes.length === 0) {
      return false;
    }
    const clampedVol = Math.max(0, Math.min(1, volumeScale));
    if (clampedVol <= 0) return true;

    entry.lastUsedAt = ++this.clockSeq;
    const config = getInstrumentConfig(id);
    const velocity = computeTriggerVelocity(isChord, accent) * clampedVol;
    const safeDuration = Math.max(0.08, durationSec);
    const strumSec = isChord && config.strumMs ? config.strumMs / 1000 : 0;

    try {
      if (strumSec > 0 && midiNotes.length > 1) {
        const baseTime = time ?? Tone.now();
        midiNotes.forEach((midi, idx) => {
          const noteName = Tone.Frequency(midi, 'midi').toNote();
          entry.sampler.triggerAttackRelease(
            noteName,
            safeDuration,
            baseTime + idx * strumSec,
            velocity
          );
        });
      } else {
        const noteNames = midiNotes.map((midi) =>
          Tone.Frequency(midi, 'midi').toNote()
        );
        entry.sampler.triggerAttackRelease(noteNames, safeDuration, time, velocity);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Triggers a percussion one-shot mapped to C3/D3/E3/F3 (ignoring isChord).
   * Safely returns `false` if buffer is still loading.
   */
  triggerPercussion(
    type: InstrumentType,
    scaleDegree: number,
    time?: number,
    accent = false,
    volumeScale = 1
  ): boolean {
    const id = normalizeInstrumentId(type);
    const entry = this.cache.get(id);
    if (!entry || !entry.loaded || !entry.sampler.loaded) {
      return false;
    }
    const clampedVol = Math.max(0, Math.min(1, volumeScale));
    if (clampedVol <= 0) return true;

    entry.lastUsedAt = ++this.clockSeq;
    const triggerNote = getPercussionTriggerNote(scaleDegree);
    const velocity = computeTriggerVelocity(false, accent) * clampedVol;

    try {
      entry.sampler.triggerAttackRelease(triggerNote, '4n', time, velocity);
      return true;
    } catch {
      return false;
    }
  }

  disposeAll(): void {
    for (const entry of this.cache.values()) {
      entry.sampler.dispose();
    }
    this.cache.clear();
    this.loadingIds.clear();
    this.masterPreGain?.dispose();
    this.masterHighpass?.dispose();
    this.masterBus?.dispose();
    this.masterLimiter?.dispose();
    this.masterPreGain = null;
    this.masterHighpass = null;
    this.masterBus = null;
    this.masterLimiter = null;
  }
}

export const sampleManager = new SampleManager();
