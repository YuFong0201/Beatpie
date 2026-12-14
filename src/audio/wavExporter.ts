import { Mp3Encoder } from '@breezystack/lamejs';
import { getInstrumentConfig } from '../config/instruments';
import {
  isPercussionType,
  normalizeInstrumentId,
  type InstrumentId,
  type NoteBlock,
  type ProjectState,
} from '../types/music';
import {
  computeNoteDurationBeats,
  getNoteOrChordMidi,
  getSliceStartBeats,
} from '../utils/musicTheory';
import { resolveSongSegmentsFromProject } from '../utils/songTimeline';
import {
  computeEnsembleGainScale,
  computePolyphonyGainScale,
  computeTriggerVelocity,
  getPercussionTriggerNote,
  isScaleDegreeInInstrumentRange,
} from './SampleManager';
import {
  getInstrumentOctaveOffset,
  resolveDrumDegree,
} from './transportScheduler';

interface DecodedSampleEntry {
  noteName: string;
  midi: number;
  buffer: AudioBuffer;
}

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

function noteNameToMidi(noteName: string): number {
  const match = /^([A-G][#b]?)(-?\d+)$/.exec(noteName.trim());
  if (!match) return 60;
  const semitone = NOTE_SEMITONES[match[1]] ?? 0;
  const octave = Number(match[2]);
  return (octave + 1) * 12 + semitone;
}

function dbToLinearGain(db: number): number {
  return Math.pow(10, db / 20);
}

function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Trims trailing silence beyond `minFrames` (the exact musical song length)
 * so short songs never end with dead air while still preserving natural tail
 * reverb/release when the final beat rings out.
 */
export function trimTrailingSilence(
  channels: readonly Float32Array[],
  minFrames: number,
  sampleRate: number,
  threshold = 0.0025
): Float32Array[] {
  const totalFrames = channels[0]?.length ?? 0;
  const clampedMin = Math.min(totalFrames, Math.max(0, Math.round(minFrames)));
  let lastAudibleFrame = clampedMin;

  for (let i = totalFrames - 1; i >= clampedMin; i--) {
    let peak = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const v = Math.abs(channels[ch][i] ?? 0);
      if (v > peak) peak = v;
    }
    if (peak >= threshold) {
      lastAudibleFrame = i + 1;
      break;
    }
  }

  // Add a tiny 40ms safety fade pad if audible tail extended past song end
  const padFrames =
    lastAudibleFrame > clampedMin ? Math.round(sampleRate * 0.04) : 0;
  const finalFrames = Math.min(totalFrames, lastAudibleFrame + padFrames);

  return channels.map((ch) => ch.subarray(0, finalFrames));
}

/**
 * Pure function encoding an AudioBuffer (or channel Float32Arrays) into a
 * standard 16-bit PCM WAV ArrayBuffer (RIFF/WAVE).
 */
export function encodePcmToWav(
  channels: readonly Float32Array[],
  sampleRate: number
): ArrayBuffer {
  const numChannels = Math.max(1, channels.length);
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }

  return buffer;
}

/**
 * Fetches and decodes the real `.mp3` sample library for all instruments
 * referenced in the song so offline WAV rendering matches live Tone.Sampler audio.
 */
async function loadOfflineSampleBank(
  ctx: OfflineAudioContext,
  instrumentIds: ReadonlySet<InstrumentId>
): Promise<Map<InstrumentId, DecodedSampleEntry[]>> {
  const bank = new Map<InstrumentId, DecodedSampleEntry[]>();
  if (typeof fetch !== 'function') return bank;

  await Promise.all(
    Array.from(instrumentIds).map(async (id) => {
      const config = getInstrumentConfig(id);
      const entries: DecodedSampleEntry[] = [];

      await Promise.all(
        Object.entries(config.urls).map(async ([noteName, file]) => {
          try {
            const response = await fetch(`${config.baseUrl}${file}`);
            if (!response.ok) return;
            const arrayBuf = await response.arrayBuffer();
            const audioBuf = await ctx.decodeAudioData(arrayBuf);
            entries.push({
              noteName,
              midi: noteNameToMidi(noteName),
              buffer: audioBuf,
            });
          } catch {
            // Gracefully fall back if a sample cannot be fetched/decoded
          }
        })
      );

      if (entries.length > 0) {
        entries.sort((a, b) => a.midi - b.midi);
        bank.set(id, entries);
      }
    })
  );

  return bank;
}

function findNearestSample(
  entries: readonly DecodedSampleEntry[],
  targetMidi: number
): DecodedSampleEntry | null {
  if (entries.length === 0) return null;
  let best = entries[0];
  let bestDist = Math.abs(entries[0].midi - targetMidi);
  for (let i = 1; i < entries.length; i++) {
    const dist = Math.abs(entries[i].midi - targetMidi);
    if (dist < bestDist) {
      best = entries[i];
      bestDist = dist;
    }
  }
  return best;
}

function scheduleOfflineSampleMelodic(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  sample: DecodedSampleEntry,
  targetMidi: number,
  startTime: number,
  durationSec: number,
  gainPeak: number,
  attackSec: number,
  releaseSec: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = sample.buffer;
  src.playbackRate.setValueAtTime(
    Math.pow(2, (targetMidi - sample.midi) / 12),
    startTime
  );

  const gain = ctx.createGain();
  const safeAttack = Math.max(0.004, attackSec);
  const safeDuration = Math.max(0.08, durationSec);
  const safeRelease = Math.max(0.06, releaseSec);
  const noteEnd = startTime + safeDuration;
  const stopTime = noteEnd + safeRelease;

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(gainPeak, startTime + safeAttack);
  gain.gain.setValueAtTime(gainPeak, Math.max(startTime + safeAttack, noteEnd));
  gain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  src.connect(gain);
  gain.connect(dest);
  src.start(startTime);
  src.stop(stopTime + 0.03);
}

function scheduleOfflineSamplePercussion(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  buffer: AudioBuffer,
  startTime: number,
  gainPeak: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak, startTime);
  src.connect(gain);
  gain.connect(dest);
  src.start(startTime);
}

// Lightweight fallback oscillator when running in headless test environments without fetch
function scheduleFallbackMelodicNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  midi: number,
  startTime: number,
  durationSec: number,
  instrumentType: string,
  gainPeak: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type =
    instrumentType === 'marimba' ||
    instrumentType === 'guitar' ||
    instrumentType === 'pizzicato'
      ? 'triangle'
      : instrumentType === 'trumpet'
        ? 'sawtooth'
        : 'sine';
  osc.frequency.setValueAtTime(midiToFrequency(midi), startTime);

  const safeDur = Math.max(0.08, durationSec * 0.92);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + safeDur + 0.02);
}

function scheduleFallbackDrumHit(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  drumDegree: number,
  startTime: number,
  gainPeak: number
): void {
  if (drumDegree === 1) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.14);
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.24);
    return;
  }

  const dur = drumDegree === 4 ? 0.06 : 0.14;
  const frameCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const noiseBuffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = drumDegree === 4 ? 'highpass' : 'bandpass';
  filter.frequency.setValueAtTime(
    drumDegree === 4 ? 5000 : drumDegree === 3 ? 1600 : 1000,
    startTime
  );
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak * 0.65, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(startTime);
  src.stop(startTime + dur + 0.01);
}

/**
 * Pure function encoding stereo/mono Float32 PCM channels into a 192kbps MP3 Blob
 * using `@breezystack/lamejs` (100% offline in Web, iPad Safari, and Tauri).
 */
export function encodePcmToMp3(
  channels: readonly Float32Array[],
  sampleRate: number,
  kbps = 192
): Blob {
  const numChannels = channels.length >= 2 ? 2 : 1;
  const numFrames = channels[0]?.length ?? 0;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);

  const floatToInt16 = (arr: Float32Array): Int16Array => {
    const out = new Int16Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const s = Math.max(-1, Math.min(1, arr[i] ?? 0));
      out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    }
    return out;
  };

  const left16 = floatToInt16(channels[0] ?? new Float32Array(0));
  const right16 =
    numChannels === 2 ? floatToInt16(channels[1] ?? new Float32Array(0)) : null;

  const mp3Chunks: BlobPart[] = [];
  const blockSize = 1152;

  for (let i = 0; i < numFrames; i += blockSize) {
    const leftChunk = left16.subarray(i, i + blockSize);
    const encoded = right16
      ? encoder.encodeBuffer(leftChunk, right16.subarray(i, i + blockSize))
      : encoder.encodeBuffer(leftChunk);
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}

/**
 * Shared offline real-sample PCM renderer for the full Song Timeline.
 */
async function renderProjectToTrimmedPcm(
  state: ProjectState,
  sampleRate = 44100
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const beatSec = 60 / state.bpm;
  const { segments, totalBeats } = resolveSongSegmentsFromProject(state);
  const exactSongDurationSec = Math.max(0.25, totalBeats * beatSec);
  const maxTailSec = 1.5;
  const totalDurationSec = exactSongDurationSec + maxTailSec;
  const totalFrames = Math.ceil(totalDurationSec * sampleRate);

  const offlineCtx = new OfflineAudioContext(2, totalFrames, sampleRate);

  // Mirror SampleManager's Anti-Clipping Mastering Chain:
  // Pre-Gain (-7.5dB) -> 35Hz Highpass -> Compressor -> Limiter(-1.5dB) -> Destination
  const preGain = offlineCtx.createGain();
  preGain.gain.setValueAtTime(0.42, 0);

  const highpass = offlineCtx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.setValueAtTime(35, 0);

  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-16, 0);
  compressor.knee.setValueAtTime(12, 0);
  compressor.ratio.setValueAtTime(3.5, 0);
  compressor.attack.setValueAtTime(0.005, 0);
  compressor.release.setValueAtTime(0.18, 0);

  const limiter = offlineCtx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1.5, 0);
  limiter.ratio.setValueAtTime(20, 0);
  limiter.attack.setValueAtTime(0.001, 0);
  limiter.release.setValueAtTime(0.05, 0);

  preGain.connect(highpass);
  highpass.connect(compressor);
  compressor.connect(limiter);
  limiter.connect(offlineCtx.destination);

  // Preload all real MP3 instrument samples used across the song timeline
  const usedInstruments = new Set<InstrumentId>();
  for (const seg of segments) {
    for (const track of seg.loop.tracks) {
      const trackVolume = Math.max(0, Math.min(1, track.volume ?? 1));
      if (!track.isMuted && trackVolume > 0) {
        usedInstruments.add(normalizeInstrumentId(track.instrumentType));
      }
    }
  }
  const sampleBank = await loadOfflineSampleBank(offlineCtx, usedInstruments);

  for (const seg of segments) {
    const loop = seg.loop;
    const beatsPerBar = loop.beatsPerBar;
    const activeTrackCount = loop.tracks.filter(
      (t) => !t.isMuted && Math.max(0, Math.min(1, t.volume ?? 1)) > 0
    ).length;
    const ensembleScale = computeEnsembleGainScale(activeTrackCount);

    for (const track of loop.tracks) {
      const trackVolume = Math.max(0, Math.min(1, track.volume ?? 1));
      if (track.isMuted || trackVolume <= 0) continue;

      const instrumentId = normalizeInstrumentId(track.instrumentType);
      const config = getInstrumentConfig(instrumentId);
      const instrumentGain = dbToLinearGain(config.gainOffset);
      const samples = sampleBank.get(instrumentId) ?? [];
      const startBeats = getSliceStartBeats(track.slices);
      const octaveOffset = getInstrumentOctaveOffset(track.instrumentType);

      const notesByCell = new Map<string, NoteBlock[]>();
      for (const note of track.notes) {
        const key = `${note.barIndex}:${note.sliceIndex}`;
        const list = notesByCell.get(key) ?? [];
        list.push(note);
        notesByCell.set(key, list);
      }

      for (let barIndex = 0; barIndex < loop.totalBars; barIndex++) {
        for (let sliceIndex = 0; sliceIndex < track.slices.length; sliceIndex++) {
          const slice = track.slices[sliceIndex];
          if (slice.isRest) continue;
          const cellNotes = notesByCell.get(`${barIndex}:${sliceIndex}`) ?? [];
          if (cellNotes.length === 0) continue;

          const startTime =
            (seg.startBeat +
              barIndex * beatsPerBar +
              (startBeats[sliceIndex] ?? 0)) *
            beatSec;

          if (isPercussionType(track.instrumentType)) {
            const degrees = new Set(
              cellNotes.map((n) =>
                resolveDrumDegree(track.instrumentType, n.scaleDegree)
              )
            );
            const velocity =
              computeTriggerVelocity(false, slice.accent) *
              trackVolume *
              ensembleScale *
              instrumentGain;

            for (const deg of degrees) {
              const triggerNote = getPercussionTriggerNote(deg);
              const matched = samples.find((s) => s.noteName === triggerNote);
              if (matched) {
                scheduleOfflineSamplePercussion(
                  offlineCtx,
                  preGain,
                  matched.buffer,
                  startTime,
                  velocity
                );
              } else {
                scheduleFallbackDrumHit(
                  offlineCtx,
                  preGain,
                  deg,
                  startTime,
                  velocity * 0.35
                );
              }
            }
          } else {
            const polyphonyScale =
              cellNotes.length > 1
                ? computePolyphonyGainScale(cellNotes.length)
                : 1.0;
            const microStaggerSec = cellNotes.length > 1 ? 0.0028 : 0;

            cellNotes.forEach((note, cellIdx) => {
              if (
                !isScaleDegreeInInstrumentRange(
                  track.instrumentType,
                  loop.keySignature,
                  note.scaleDegree
                )
              ) {
                return;
              }
              const pitches = getNoteOrChordMidi(
                loop.keySignature,
                note.scaleDegree,
                note.isChord,
                octaveOffset
              );
              const noteDurSec =
                computeNoteDurationBeats(
                  track.slices,
                  loop.totalBars,
                  barIndex,
                  sliceIndex,
                  note.spanSlices ?? 1
                ) * beatSec;

              const velocity =
                computeTriggerVelocity(note.isChord, slice.accent) *
                trackVolume *
                ensembleScale *
                polyphonyScale *
                instrumentGain;
              const strumSec =
                note.isChord && config.strumMs ? config.strumMs / 1000 : 0;

              pitches.forEach((midi, idx) => {
                const noteStart =
                  startTime + cellIdx * microStaggerSec + idx * strumSec;
                const nearest = findNearestSample(samples, midi);
                if (nearest) {
                  scheduleOfflineSampleMelodic(
                    offlineCtx,
                    preGain,
                    nearest,
                    midi,
                    noteStart,
                    noteDurSec,
                    velocity,
                    Math.max(0.004, config.attack ?? 0.005),
                    config.release
                  );
                } else {
                  scheduleFallbackMelodicNote(
                    offlineCtx,
                    preGain,
                    midi,
                    noteStart,
                    noteDurSec,
                    instrumentId,
                    (velocity * 0.3) / Math.sqrt(Math.max(1, pitches.length))
                  );
                }
              });
            });
          }
        }
      }
    }
  }

  const rendered = await offlineCtx.startRendering();
  const rawChannels = Array.from({ length: rendered.numberOfChannels }, (_, i) =>
    rendered.getChannelData(i)
  );
  const exactSongFrames = Math.ceil(exactSongDurationSec * rendered.sampleRate);
  const trimmedChannels = trimTrailingSilence(
    rawChannels,
    exactSongFrames,
    rendered.sampleRate
  );
  return { channels: trimmedChannels, sampleRate: rendered.sampleRate };
}

/**
 * Renders the full Song Timeline offline with real `.mp3` instrument samples
 * and returns a lossless 16-bit PCM `audio/wav` Blob.
 */
export async function exportProjectToWavBlob(
  state: ProjectState,
  sampleRate = 44100
): Promise<Blob> {
  const { channels, sampleRate: sr } = await renderProjectToTrimmedPcm(
    state,
    sampleRate
  );
  const wavArrayBuffer = encodePcmToWav(channels, sr);
  return new Blob([wavArrayBuffer], { type: 'audio/wav' });
}

/**
 * Renders the full Song Timeline offline with real `.mp3` instrument samples
 * and encodes a compact 192kbps `audio/mpeg` (.mp3) Blob.
 */
export async function exportProjectToMp3Blob(
  state: ProjectState,
  sampleRate = 44100,
  kbps = 192
): Promise<Blob> {
  const { channels, sampleRate: sr } = await renderProjectToTrimmedPcm(
    state,
    sampleRate
  );
  return encodePcmToMp3(channels, sr, kbps);
}

export function triggerWavDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
