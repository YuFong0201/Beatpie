import * as Tone from 'tone';
import {
  isPercussionType,
  normalizeInstrumentId,
  type InstrumentId,
  type InstrumentType,
  type KeySignature,
  type ProjectState,
} from '../types/music';
import { getNoteOrChordMidi } from '../utils/musicTheory';
import { resolveSongSegmentsFromProject } from '../utils/songTimeline';
import {
  sampleManager,
  type LoadingStateListener,
} from './SampleManager';
import { ToneSynthVoiceBank } from './synthVoice';
import {
  getInstrumentOctaveOffset,
  resolveDrumDegree,
  TransportScheduler,
} from './transportScheduler';
import type {
  BeatTriggerListener,
  InstrumentVoiceBank,
  PlayheadListener,
} from './types';

/**
 * Adapter bridging SampleManager (real MP3 Tone.Samplers + Anti-Clipping Master Bus)
 * with graceful ToneSynthVoiceBank fallback while a newly chosen instrument is loading.
 */
class SampleVoiceAdapter implements InstrumentVoiceBank {
  private fallback = new ToneSynthVoiceBank();

  triggerMelodic(
    instrumentType: InstrumentType,
    midiNotes: number[],
    durationSec: number,
    time?: number,
    isChord = false,
    accent = false,
    volumeScale = 1
  ): void {
    const triggered = sampleManager.triggerMelodic(
      instrumentType,
      midiNotes,
      durationSec,
      time,
      isChord,
      accent,
      volumeScale
    );
    if (!triggered) {
      this.fallback.triggerMelodic(
        instrumentType,
        midiNotes,
        durationSec,
        time,
        isChord,
        accent,
        volumeScale
      );
    }
  }

  triggerPercussion(
    instrumentType: InstrumentType,
    scaleDegree: number,
    time?: number,
    accent = false,
    volumeScale = 1
  ): void {
    const triggered = sampleManager.triggerPercussion(
      instrumentType,
      scaleDegree,
      time,
      accent,
      volumeScale
    );
    if (!triggered) {
      this.fallback.triggerPercussion(
        instrumentType,
        scaleDegree,
        time,
        accent,
        volumeScale
      );
    }
  }

  dispose(): void {
    sampleManager.disposeAll();
    this.fallback.dispose();
  }
}

/**
 * BeatPie Brand Boot Jingle timing blueprint (seconds).
 * Shared between `audioEngine.playBootJingle()` and `StartOverlay` GSAP timeline
 * so every visual slice snap, ripple, and letter reveal locks 1:1 with the melody.
 */
export const BOOT_JINGLE_STEPS = [
  { offsetSec: 0.14, freqs: [523.25], durationSec: 0.22, gain: 0.18 }, // Beat 1: C5
  { offsetSec: 0.3, freqs: [659.25], durationSec: 0.22, gain: 0.19 }, // Beat 2: E5
  { offsetSec: 0.46, freqs: [783.99], durationSec: 0.22, gain: 0.2 }, // Beat 3: G5
  { offsetSec: 0.62, freqs: [880.0], durationSec: 0.24, gain: 0.21 }, // Beat 4: A5 (Orange slice)
  {
    offsetSec: 0.86,
    freqs: [523.25, 659.25, 783.99, 1046.5],
    durationSec: 0.95,
    gain: 0.16,
  }, // Beat 5: C6 + C-major shimmer chord
] as const;

/**
 * AudioEngine facade managing Tone.js single AudioContext unlocking,
 * iPad Safari background resume, lazy-loaded MP3 samplers, and TransportScheduler.
 */
class BeatPieAudioEngine {
  private isInitialized = false;
  private visibilityBound = false;
  private voiceBank: InstrumentVoiceBank = new SampleVoiceAdapter();
  private scheduler = new TransportScheduler(this.voiceBank);

  async unlock(): Promise<boolean> {
    await Tone.start();
    const rawContext = Tone.getContext().rawContext;
    if (rawContext.state === 'suspended') {
      await rawContext.resume();
    }
    this.isInitialized = true;
    this.bindVisibilityRecovery();
    return true;
  }

  /**
   * Attempts to play the 5-note BeatPie brand boot jingle (C5-E5-G5-A5-C6+triad)
   * using a crisp dual-harmonic marimba/bell synthesis with zero sample latency.
   * Returns `true` if audio is running and scheduled, or `false` if browser
   * autoplay policy keeps AudioContext suspended.
   */
  async playBootJingle(): Promise<boolean> {
    try {
      const rawContext = Tone.getContext().rawContext as AudioContext;
      if (rawContext.state === 'suspended') {
        // Race resume/Tone.start with a short 80ms timeout because browsers leave
        // resume() pending forever until a user gesture occurs.
        await Promise.race([
          Tone.start().then(() => rawContext.resume()),
          new Promise<void>((resolve) => setTimeout(resolve, 80)),
        ]);
      }
      if (rawContext.state !== 'running') {
        return false;
      }

      this.isInitialized = true;
      this.bindVisibilityRecovery();

      const now = rawContext.currentTime + 0.02;
      const master = rawContext.createGain();
      master.gain.setValueAtTime(0.85, now);
      master.connect(rawContext.destination);

      for (const step of BOOT_JINGLE_STEPS) {
        const t = now + step.offsetSec;
        const perNoteGain = step.gain / Math.sqrt(step.freqs.length);

        step.freqs.forEach((freq, idx) => {
          const strum = step.freqs.length > 1 ? idx * 0.016 : 0;
          const start = t + strum;

          // Warm fundamental triangle/sine body
          const osc1 = rawContext.createOscillator();
          osc1.type = idx === step.freqs.length - 1 ? 'triangle' : 'sine';
          osc1.frequency.setValueAtTime(freq, start);

          // Crisp glockenspiel-like 2x overtone shimmer
          const osc2 = rawContext.createOscillator();
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(freq * 2, start);

          const g1 = rawContext.createGain();
          g1.gain.setValueAtTime(0.0001, start);
          g1.gain.linearRampToValueAtTime(perNoteGain, start + 0.012);
          g1.gain.exponentialRampToValueAtTime(0.0001, start + step.durationSec);

          const g2 = rawContext.createGain();
          g2.gain.setValueAtTime(0.0001, start);
          g2.gain.linearRampToValueAtTime(perNoteGain * 0.28, start + 0.008);
          g2.gain.exponentialRampToValueAtTime(
            0.0001,
            start + Math.min(0.28, step.durationSec * 0.5)
          );

          osc1.connect(g1);
          osc2.connect(g2);
          g1.connect(master);
          g2.connect(master);

          osc1.start(start);
          osc2.start(start);
          osc1.stop(start + step.durationSec + 0.04);
          osc2.stop(start + step.durationSec + 0.04);
        });
      }

      return true;
    } catch {
      return false;
    }
  }

  private bindVisibilityRecovery(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.isInitialized) {
        const rawContext = Tone.getContext().rawContext;
        if (rawContext.state === 'suspended') {
          void rawContext.resume();
        }
      }
    });
  }

  /**
   * Lazy-loads instruments currently active on the concentric rings
   * (and across all referenced timeline Loops when in SONG mode).
   */
  private ensureActiveSamplersLoaded(state: ProjectState): void {
    if (!this.isInitialized) return;
    const activeSet = new Set<InstrumentId>();
    if (state.playbackMode === 'song') {
      const { segments } = resolveSongSegmentsFromProject(state);
      for (const seg of segments) {
        for (const t of seg.loop.tracks) {
          activeSet.add(normalizeInstrumentId(t.instrumentType));
        }
      }
    } else {
      for (const t of state.tracks) {
        activeSet.add(normalizeInstrumentId(t.instrumentType));
      }
    }
    for (const id of activeSet) {
      void sampleManager.loadInstrument(id, activeSet);
    }
  }

  syncProject(state: ProjectState): void {
    this.ensureActiveSamplersLoaded(state);
    this.scheduler.syncProject(state);
  }

  setBpm(bpm: number): void {
    Tone.getTransport().bpm.value = bpm;
  }

  startTransport(state: ProjectState): void {
    this.ensureActiveSamplersLoaded(state);
    this.scheduler.syncProject(state);
    Tone.getTransport().start();
  }

  pauseTransport(): void {
    Tone.getTransport().pause();
  }

  stopTransport(): void {
    Tone.getTransport().stop();
    Tone.getTransport().position = 0;
    this.scheduler.resetPlayheadVisuals();
  }

  seekProgress(ratio: number, totalBars?: number, beatsPerBar?: number): void {
    this.scheduler.seekToProgress(ratio, totalBars, beatsPerBar);
  }

  previewNote(
    instrumentType: InstrumentType,
    keySignature: KeySignature,
    scaleDegree: number,
    isChord: boolean
  ): void {
    if (!this.isInitialized) return;
    if (isPercussionType(instrumentType)) {
      this.voiceBank.triggerPercussion(
        instrumentType,
        resolveDrumDegree(instrumentType, scaleDegree),
        undefined,
        false
      );
      return;
    }
    const octaveOffset = getInstrumentOctaveOffset(instrumentType);
    const midiNotes = getNoteOrChordMidi(
      keySignature,
      scaleDegree,
      isChord,
      octaveOffset
    );
    this.voiceBank.triggerMelodic(
      instrumentType,
      midiNotes,
      0.45,
      undefined,
      isChord,
      false
    );
  }

  onInstrumentLoadingChange(listener: LoadingStateListener): () => void {
    return sampleManager.onLoadingChange(listener);
  }

  onBeatTrigger(listener: BeatTriggerListener): () => void {
    return this.scheduler.onBeatTrigger(listener);
  }

  onPlayheadUpdate(listener: PlayheadListener): () => void {
    return this.scheduler.onPlayheadUpdate(listener);
  }

  scheduleVisual(callback: () => void, time: number): void {
    Tone.getDraw().schedule(callback, time);
  }
}

export const audioEngine = new BeatPieAudioEngine();
