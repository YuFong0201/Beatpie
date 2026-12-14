import * as Tone from 'tone';
import { normalizeInstrumentId, type InstrumentType } from '../types/music';
import { computeTriggerVelocity } from './SampleManager';
import type { InstrumentVoiceBank } from './types';

/**
 * Lightweight Tone.js synthesizer fallback used ONLY while an MP3 Sampler
 * buffer is still asynchronously decoding, preventing silent drops or
 * `Buffer is not loaded` exceptions.
 */
export class ToneSynthVoiceBank implements InstrumentVoiceBank {
  private melodic: Tone.PolySynth | null = null;
  private bass: Tone.PolySynth | null = null;
  private kick: Tone.MembraneSynth | null = null;
  private snare: Tone.NoiseSynth | null = null;
  private metal: Tone.MetalSynth | null = null;

  private ensureMelodic(isBass: boolean): Tone.PolySynth {
    if (isBass) {
      if (!this.bass) {
        this.bass = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'sine' },
          envelope: { attack: 0.01, decay: 0.25, sustain: 0.3, release: 0.3 },
        }).toDestination();
        this.bass.volume.value = -6;
      }
      return this.bass;
    }
    if (!this.melodic) {
      this.melodic = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.008, decay: 0.25, sustain: 0.1, release: 0.35 },
      }).toDestination();
      this.melodic.volume.value = -8;
    }
    return this.melodic;
  }

  triggerMelodic(
    instrumentType: InstrumentType,
    midiNotes: number[],
    durationSec: number,
    time?: number,
    isChord = false,
    accent = false,
    volumeScale = 1
  ): void {
    const clampedVol = Math.max(0, Math.min(1, volumeScale));
    if (midiNotes.length === 0 || clampedVol <= 0) return;
    const id = normalizeInstrumentId(instrumentType);
    const synth = this.ensureMelodic(id === 'bass');
    const freqs = midiNotes.map((m) => Tone.Frequency(m, 'midi').toFrequency());
    const velocity = computeTriggerVelocity(isChord, accent) * clampedVol;
    synth.triggerAttackRelease(freqs, Math.max(0.05, durationSec * 0.9), time, velocity);
  }

  triggerPercussion(
    _instrumentType: InstrumentType,
    scaleDegree: number,
    time?: number,
    accent = false,
    volumeScale = 1
  ): void {
    const clampedVol = Math.max(0, Math.min(1, volumeScale));
    if (clampedVol <= 0) return;
    const velocity = computeTriggerVelocity(false, accent) * clampedVol;
    if (scaleDegree === 1) {
      if (!this.kick) {
        this.kick = new Tone.MembraneSynth().toDestination();
        this.kick.volume.value = -6;
      }
      this.kick.triggerAttackRelease('C1', '8n', time, velocity);
    } else if (scaleDegree === 2 || scaleDegree === 4) {
      if (!this.snare) {
        this.snare = new Tone.NoiseSynth().toDestination();
        this.snare.volume.value = -10;
      }
      this.snare.triggerAttackRelease('16n', time, velocity);
    } else {
      if (!this.metal) {
        this.metal = new Tone.MetalSynth().toDestination();
        this.metal.volume.value = -16;
      }
      this.metal.triggerAttackRelease('C6', '32n', time, velocity * 0.7);
    }
  }

  dispose(): void {
    this.melodic?.dispose();
    this.bass?.dispose();
    this.kick?.dispose();
    this.snare?.dispose();
    this.metal?.dispose();
    this.melodic = null;
    this.bass = null;
    this.kick = null;
    this.snare = null;
    this.metal = null;
  }
}
