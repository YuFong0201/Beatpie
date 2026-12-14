import { describe, expect, it } from 'vitest';
import {
  BEATPIE_MAGIC,
  decodeBeatPieFile,
  encodeBeatPieBytes,
  sanitizeProjectFilename,
} from '../beatpieFile';
import { encodePcmToMp3 } from '../../audio/wavExporter';
import type { ProjectState } from '../../types/music';

const SAMPLE_PROJECT: ProjectState = {
  projectName: '五年甲班_小明',
  bpm: 118,
  beatsPerBar: 4,
  keySignature: 'G',
  totalBars: 4,
  activeTrackId: 't-0',
  playbackMode: 'song',
  tracks: [
    {
      id: 't-0',
      name: '平台鋼琴',
      instrumentType: 'piano',
      ringOrder: 0,
      isMuted: false,
      volume: 0.75,
      rhythmPresetId: 'even-4',
      slices: [
        { id: 's0', durationBeats: 1, isRest: false, accent: true },
        { id: 's1', durationBeats: 1, isRest: false, accent: false },
        { id: 's2', durationBeats: 1, isRest: false, accent: false },
        { id: 's3', durationBeats: 1, isRest: false, accent: false },
      ],
      notes: [
        {
          id: 'n1',
          barIndex: 0,
          sliceIndex: 0,
          scaleDegree: 5,
          isChord: true,
          spanSlices: 2,
        },
      ],
    },
  ],
};

describe('.beatpie binary project archive codec', () => {
  it('encodes into proprietary BPIE binary container and round-trips accurately', async () => {
    const bytes = await encodeBeatPieBytes(SAMPLE_PROJECT, '五年甲班_小明');
    const header = bytes.subarray(0, 4);

    // Must start with 'BPIE' binary magic, NOT plain JSON '{'
    expect(Array.from(header)).toEqual(Array.from(BEATPIE_MAGIC));

    const decoded = await decodeBeatPieFile(bytes.buffer as ArrayBuffer);
    expect(decoded.projectName).toBe('五年甲班_小明');
    expect(decoded.project.bpm).toBe(118);
    expect(decoded.project.keySignature).toBe('G');
    expect(decoded.project.playbackMode).toBe('song');
    expect(decoded.project.tracks[0].volume).toBe(0.75);
    expect(decoded.project.tracks[0].notes[0].spanSlices).toBe(2);
  });

  it('rejects plain JSON or corrupted files with clear Traditional Chinese errors', async () => {
    const plainJson = new TextEncoder().encode(JSON.stringify(SAMPLE_PROJECT));
    await expect(decodeBeatPieFile(plainJson.buffer)).rejects.toThrow(
      /\.beatpie/
    );

    const tiny = new Uint8Array([0x42, 0x50, 0x49, 0x45]);
    await expect(decodeBeatPieFile(tiny.buffer)).rejects.toThrow(/不完整/);
  });

  it('sanitizes filenames safely across OSes while preserving Traditional Chinese', () => {
    expect(sanitizeProjectFilename('五年甲班 / 小明:快樂歌*')).toBe(
      '五年甲班 小明快樂歌'
    );
    expect(sanitizeProjectFilename('   ')).toBe('我的節奏作品');
  });

  it('encodes stereo PCM into a valid MP3 Blob via lamejs', () => {
    const sr = 44100;
    const len = 4410; // 0.1s
    const left = new Float32Array(len);
    const right = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      left[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.4;
      right[i] = left[i];
    }
    const mp3Blob = encodePcmToMp3([left, right], sr, 192);
    expect(mp3Blob.type).toBe('audio/mpeg');
    expect(mp3Blob.size).toBeGreaterThan(200);
  });
});
