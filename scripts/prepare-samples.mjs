import fs from 'node:fs';
import path from 'node:path';
import { Mp3Encoder } from '@breezystack/lamejs';

const SAMPLE_RATE = 44100;
const OUT_DIR = path.resolve(process.cwd(), 'public', 'samples');

const TONEJS_BASE =
  'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples';

// Real open-source MP3 sources from tonejs-instruments (MIT / CC-BY-3.0)
const REMOTE_MP3_MAP = {
  piano: {
    C3: `${TONEJS_BASE}/piano/C3.mp3`,
    Fs3: `${TONEJS_BASE}/piano/Fs3.mp3`,
    C4: `${TONEJS_BASE}/piano/C4.mp3`,
    Fs4: `${TONEJS_BASE}/piano/Fs4.mp3`,
    C5: `${TONEJS_BASE}/piano/C5.mp3`,
  },
  guitar: {
    C3: `${TONEJS_BASE}/guitar-acoustic/C3.mp3`,
    Fs3: `${TONEJS_BASE}/guitar-acoustic/Fs3.mp3`,
    C4: `${TONEJS_BASE}/guitar-acoustic/C4.mp3`,
    Fs4: `${TONEJS_BASE}/guitar-acoustic/Fs4.mp3`,
    C5: `${TONEJS_BASE}/guitar-acoustic/C5.mp3`,
  },
  flute: {
    C4: `${TONEJS_BASE}/flute/C4.mp3`,
    Fs4: `${TONEJS_BASE}/flute/A4.mp3`, // fallback synthesized if exact pitch missing
    C5: `${TONEJS_BASE}/flute/C5.mp3`,
    Fs5: `${TONEJS_BASE}/flute/E5.mp3`,
  },
  trumpet: {
    C3: `${TONEJS_BASE}/trumpet/C4.mp3`,
    Fs3: `${TONEJS_BASE}/trumpet/F3.mp3`,
    C4: `${TONEJS_BASE}/trumpet/C4.mp3`,
    Fs4: `${TONEJS_BASE}/trumpet/F4.mp3`,
    C5: `${TONEJS_BASE}/trumpet/C5.mp3`,
  },
  bass: {
    C2: `${TONEJS_BASE}/bass-electric/Cs2.mp3`,
    Fs2: `${TONEJS_BASE}/bass-electric/G2.mp3`,
    C3: `${TONEJS_BASE}/bass-electric/Cs3.mp3`,
    Fs3: `${TONEJS_BASE}/bass-electric/G3.mp3`,
  },
};

// Only download exact pitch matches so Tone.Sampler pitch mapping is 100% in tune!
const EXACT_REMOTE_URLS = {
  piano: {
    C3: `${TONEJS_BASE}/piano/C3.mp3`,
    Fs3: `${TONEJS_BASE}/piano/Fs3.mp3`,
    C4: `${TONEJS_BASE}/piano/C4.mp3`,
    Fs4: `${TONEJS_BASE}/piano/Fs4.mp3`,
    C5: `${TONEJS_BASE}/piano/C5.mp3`,
  },
  guitar: {
    C3: `${TONEJS_BASE}/guitar-acoustic/C3.mp3`,
    Fs3: `${TONEJS_BASE}/guitar-acoustic/Fs3.mp3`,
    C4: `${TONEJS_BASE}/guitar-acoustic/C4.mp3`,
    Fs4: `${TONEJS_BASE}/guitar-acoustic/Fs4.mp3`,
    C5: `${TONEJS_BASE}/guitar-acoustic/C5.mp3`,
  },
  flute: {
    C4: `${TONEJS_BASE}/flute/C4.mp3`,
    C5: `${TONEJS_BASE}/flute/C5.mp3`,
  },
  trumpet: {
    C4: `${TONEJS_BASE}/trumpet/C4.mp3`,
    C5: `${TONEJS_BASE}/trumpet/C5.mp3`,
  },
  glockenspiel: {
    C5: `${TONEJS_BASE}/xylophone/C5.mp3`,
  },
};

const NOTE_MIDI = {
  C2: 36,
  Fs2: 42,
  C3: 48,
  Fs3: 54,
  C4: 60,
  Fs4: 66,
  C5: 72,
  Fs5: 78,
};

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeMonoMp3(floatSamples) {
  const encoder = new Mp3Encoder(1, SAMPLE_RATE, 128);
  const pcm = new Int16Array(floatSamples.length);
  for (let i = 0; i < floatSamples.length; i++) {
    const s = Math.max(-1, Math.min(1, floatSamples[i]));
    pcm[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }

  const chunks = [];
  const blockSize = 1152;
  for (let i = 0; i < pcm.length; i += blockSize) {
    const slice = pcm.subarray(i, i + blockSize);
    const mp3buf = encoder.encodeBuffer(slice);
    if (mp3buf.length > 0) chunks.push(Buffer.from(mp3buf));
  }
  const endBuf = encoder.flush();
  if (endBuf.length > 0) chunks.push(Buffer.from(endBuf));
  return Buffer.concat(chunks);
}

function normalize(samples, targetPeak = 0.88) {
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > max) max = a;
  }
  if (max < 1e-6) return samples;
  const gain = targetPeak / max;
  for (let i = 0; i < samples.length; i++) {
    samples[i] *= gain;
  }
  return samples;
}

/**
 * High-quality physical-modeling synthesizer for each instrument timbre.
 */
function synthInstrument(instrumentId, fileKey) {
  const midi = NOTE_MIDI[fileKey];
  const hz = midi ? midiToHz(midi) : 220;

  if (instrumentId === 'marimba') {
    // Rosewood bar modal synthesis: fundamental + 4th harmonic (short) + mallet click
    const len = Math.floor(SAMPLE_RATE * 1.1);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const env1 = Math.exp(-t * 5.2);
      const env2 = Math.exp(-t * 24);
      const click = Math.exp(-t * 140) * (Math.random() * 2 - 1) * 0.25;
      const attack = Math.min(1, t / 0.004);
      out[i] =
        attack *
        (Math.sin(2 * Math.PI * hz * t) * env1 +
          0.32 * Math.sin(2 * Math.PI * hz * 4 * t) * env2 +
          0.08 * Math.sin(2 * Math.PI * hz * 10 * t) * Math.exp(-t * 45) +
          click);
    }
    return normalize(out);
  }

  if (instrumentId === 'glockenspiel') {
    // Steel bar bell partials (1, 2.756, 5.404) with shimmering sustain
    const len = Math.floor(SAMPLE_RATE * 1.6);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, t / 0.002);
      out[i] =
        attack *
        (Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * 2.6) +
          0.35 * Math.sin(2 * Math.PI * hz * 2.756 * t) * Math.exp(-t * 5.5) +
          0.14 * Math.sin(2 * Math.PI * hz * 5.404 * t) * Math.exp(-t * 11));
    }
    return normalize(out, 0.8);
  }

  if (instrumentId === 'piano') {
    // Warm hammer-struck strings with slight inharmonicity & rich harmonic decay
    const len = Math.floor(SAMPLE_RATE * 1.6);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, t / 0.006);
      let s = 0;
      const amps = [1.0, 0.55, 0.28, 0.16, 0.09, 0.05];
      for (let h = 1; h <= amps.length; h++) {
        const detune = 1 + 0.00018 * h * h;
        s +=
          amps[h - 1] *
          Math.sin(2 * Math.PI * hz * h * detune * t) *
          Math.exp(-t * (1.8 + h * 1.1));
      }
      out[i] = attack * s;
    }
    return normalize(out);
  }

  if (instrumentId === 'guitar' || instrumentId === 'pizzicato') {
    // Karplus-Strong plucked string physical model
    const dur = instrumentId === 'guitar' ? 1.4 : 0.7;
    const len = Math.floor(SAMPLE_RATE * dur);
    const period = Math.max(2, Math.round(SAMPLE_RATE / hz));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) {
      ring[i] = Math.random() * 2 - 1;
    }
    // Warm lowpass pre-filter on excitation
    for (let pass = 0; pass < (instrumentId === 'pizzicato' ? 4 : 2); pass++) {
      for (let i = 0; i < period; i++) {
        ring[i] = 0.5 * (ring[i] + ring[(i + 1) % period]);
      }
    }
    const out = new Float32Array(len);
    const decay = instrumentId === 'guitar' ? 0.9968 : 0.9925;
    let ptr = 0;
    for (let i = 0; i < len; i++) {
      const val = ring[ptr];
      const next = ring[(ptr + 1) % period];
      ring[ptr] = 0.5 * (val + next) * decay;
      ptr = (ptr + 1) % period;
      out[i] = val * Math.exp(-i / (SAMPLE_RATE * dur * 0.75));
    }
    return normalize(out);
  }

  if (instrumentId === 'flute') {
    // Breathy woodwind with gentle vibrato and soft chiff onset
    const len = Math.floor(SAMPLE_RATE * 1.2);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const env =
        Math.min(1, t / 0.055) * (t > 0.9 ? Math.max(0, 1 - (t - 0.9) / 0.3) : 1);
      const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t);
      const chiff = (Math.random() * 2 - 1) * 0.12 * Math.exp(-t * 18);
      const breath = (Math.random() * 2 - 1) * 0.025;
      out[i] =
        env *
        (Math.sin(2 * Math.PI * hz * vib * t) +
          0.22 * Math.sin(2 * Math.PI * hz * 2 * vib * t) +
          0.06 * Math.sin(2 * Math.PI * hz * 3 * vib * t) +
          chiff +
          breath);
    }
    return normalize(out, 0.82);
  }

  if (instrumentId === 'trumpet') {
    // Bright brass harmonic spectrum with crisp brassy attack
    const len = Math.floor(SAMPLE_RATE * 1.0);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const env =
        Math.min(1, t / 0.028) * (t > 0.75 ? Math.max(0, 1 - (t - 0.75) / 0.25) : 1);
      const bright = Math.min(1, t / 0.06);
      const amps = [0.8, 1.0, 0.85, 0.55, 0.35, 0.2, 0.1];
      let s = 0;
      for (let h = 1; h <= amps.length; h++) {
        const w = h > 2 ? bright : 1;
        s += w * amps[h - 1] * Math.sin(2 * Math.PI * hz * h * t);
      }
      out[i] = env * s;
    }
    return normalize(out, 0.82);
  }

  if (instrumentId === 'bass') {
    // Punchy warm electric bass guitar (fundamental + 2nd/3rd pluck warmth)
    const len = Math.floor(SAMPLE_RATE * 1.1);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, t / 0.008);
      out[i] =
        attack *
        (Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * 2.8) +
          0.42 * Math.sin(2 * Math.PI * hz * 2 * t) * Math.exp(-t * 5.2) +
          0.16 * Math.sin(2 * Math.PI * hz * 3 * t) * Math.exp(-t * 9.5));
    }
    return normalize(out, 0.9);
  }

  // --- Percussion One-Shots ---
  if (fileKey === 'kick') {
    const len = Math.floor(SAMPLE_RATE * 0.42);
    const out = new Float32Array(len);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const freq = 46 + 115 * Math.exp(-t * 28);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const click = Math.exp(-t * 180) * (Math.random() * 2 - 1) * 0.3;
      out[i] = Math.sin(phase) * Math.exp(-t * 9.5) + click;
    }
    return normalize(out, 0.95);
  }

  if (fileKey === 'snare') {
    const len = Math.floor(SAMPLE_RATE * 0.32);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const body = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 22) * 0.55;
      const wires = (Math.random() * 2 - 1) * Math.exp(-t * 14) * 0.85;
      out[i] = body + wires;
    }
    return normalize(out, 0.9);
  }

  if (fileKey === 'hihat') {
    const len = Math.floor(SAMPLE_RATE * 0.14);
    const out = new Float32Array(len);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const white = Math.random() * 2 - 1;
      const hp = white - prev * 0.85;
      prev = white;
      const metallic =
        Math.sin(2 * Math.PI * 3400 * t) * 0.2 +
        Math.sin(2 * Math.PI * 5700 * t) * 0.2;
      out[i] = (hp + metallic) * Math.exp(-t * 36);
    }
    return normalize(out, 0.78);
  }

  if (fileKey === 'clap') {
    const len = Math.floor(SAMPLE_RATE * 0.28);
    const out = new Float32Array(len);
    const bursts = [0, 0.011, 0.022, 0.034];
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      let env = 0;
      for (const b of bursts) {
        if (t >= b) env += Math.exp(-(t - b) * (b === 0.034 ? 18 : 95));
      }
      out[i] = (Math.random() * 2 - 1) * env;
    }
    return normalize(out, 0.88);
  }

  if (fileKey === 'bongo') {
    const len = Math.floor(SAMPLE_RATE * 0.28);
    const out = new Float32Array(len);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const freq = 260 + 95 * Math.exp(-t * 35);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      out[i] =
        (Math.sin(phase) + 0.25 * Math.sin(phase * 1.6)) * Math.exp(-t * 14);
    }
    return normalize(out, 0.9);
  }

  if (fileKey === 'woodblock') {
    const len = Math.floor(SAMPLE_RATE * 0.16);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      out[i] =
        (Math.sin(2 * Math.PI * 820 * t) +
          0.45 * Math.sin(2 * Math.PI * 1490 * t)) *
        Math.exp(-t * 34);
    }
    return normalize(out, 0.88);
  }

  if (fileKey === 'shaker') {
    const len = Math.floor(SAMPLE_RATE * 0.15);
    const out = new Float32Array(len);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const n = Math.random() * 2 - 1;
      const hp = n - 0.9 * prev;
      prev = n;
      const env = Math.sin(Math.min(Math.PI, (t / 0.12) * Math.PI));
      out[i] = hp * env * Math.exp(-t * 12);
    }
    return normalize(out, 0.75);
  }

  // triangle
  const len = Math.floor(SAMPLE_RATE * 0.95);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] =
      (Math.sin(2 * Math.PI * 2240 * t) * Math.exp(-t * 3.2) +
        0.55 * Math.sin(2 * Math.PI * 4120 * t) * Math.exp(-t * 4.5) +
        0.35 * Math.sin(2 * Math.PI * 6380 * t) * Math.exp(-t * 6.5)) *
      Math.min(1, t / 0.001);
  }
  return normalize(out, 0.75);
}

const REQUIRED_FILES = {
  piano: ['C3', 'Fs3', 'C4', 'Fs4', 'C5'],
  marimba: ['C3', 'Fs3', 'C4', 'Fs4', 'C5'],
  glockenspiel: ['C4', 'Fs4', 'C5', 'Fs5'],
  guitar: ['C3', 'Fs3', 'C4', 'Fs4', 'C5'],
  pizzicato: ['C3', 'Fs3', 'C4', 'Fs4', 'C5'],
  flute: ['C4', 'Fs4', 'C5', 'Fs5'],
  trumpet: ['C3', 'Fs3', 'C4', 'Fs4', 'C5'],
  bass: ['C2', 'Fs2', 'C3', 'Fs3'],
  drums: ['kick', 'snare', 'hihat', 'clap'],
  percussion: ['bongo', 'woodblock', 'shaker', 'triangle'],
};

async function tryDownload(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 512 ? buf : null;
  } catch {
    return null;
  }
}

async function main() {
  let downloaded = 0;
  let generated = 0;
  let totalBytes = 0;

  for (const [instId, keys] of Object.entries(REQUIRED_FILES)) {
    const dir = path.join(OUT_DIR, instId);
    fs.mkdirSync(dir, { recursive: true });

    for (const key of keys) {
      const dest = path.join(dir, `${key}.mp3`);
      const remoteUrl = EXACT_REMOTE_URLS[instId]?.[key];
      let buf = null;

      if (remoteUrl) {
        buf = await tryDownload(remoteUrl);
        if (buf) downloaded++;
      }

      if (!buf) {
        const samples = synthInstrument(instId, key);
        buf = encodeMonoMp3(samples);
        generated++;
      }

      fs.writeFileSync(dest, buf);
      totalBytes += buf.length;
    }
  }

  console.log(
    `Prepared 10 instruments (${downloaded} downloaded real recordings, ${generated} physical-model MP3s). Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`
  );
}

void main();
