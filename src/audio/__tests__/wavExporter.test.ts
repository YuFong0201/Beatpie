import { describe, expect, it } from 'vitest';
import { encodePcmToWav, trimTrailingSilence } from '../wavExporter';

describe('wavExporter encodePcmToWav', () => {
  it('writes a valid RIFF/WAVE 16-bit PCM header and sample payload', () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([0, -0.5, 0.5, -1]);
    const wav = encodePcmToWav([left, right], 44100);
    const view = new DataView(wav);

    // 44-byte header + 4 frames * 2 channels * 2 bytes = 60 bytes
    expect(wav.byteLength).toBe(60);

    const riff = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3)
    );
    const wave = String.fromCharCode(
      view.getUint8(8),
      view.getUint8(9),
      view.getUint8(10),
      view.getUint8(11)
    );
    expect(riff).toBe('RIFF');
    expect(wave).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2); // stereo
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(view.getUint32(40, true)).toBe(16); // data byte length
  });

  it('trims trailing dead air beyond exact song length while keeping audible tail', () => {
    const sr = 1000;
    const minFrames = 2000; // 2.0s exact song
    const silentTail = new Float32Array(3500);
    silentTail[500] = 0.5;
    const trimmedSilent = trimTrailingSilence([silentTail], minFrames, sr);
    expect(trimmedSilent[0].length).toBe(2000);

    const ringingTail = new Float32Array(3500);
    ringingTail[2300] = 0.05; // rings 0.3s past song end
    const trimmedRing = trimTrailingSilence([ringingTail], minFrames, sr);
    expect(trimmedRing[0].length).toBe(2341); // 2301 + 40ms pad
  });
});
