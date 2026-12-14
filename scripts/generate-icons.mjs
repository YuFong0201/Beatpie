import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

/**
 * Generates crisp anti-aliased BeatPie Logo PNGs and multi-resolution ICO files
 * for Web (`public/favicon.ico`, `public/icon-192.png`, `public/icon-512.png`)
 * and Tauri desktop (`src-tauri/icons/32x32.png`, `128x128.png`, `128x128@2x.png`,
 * `icon.png`, `icon.ico`).
 *
 * Matches the exact hand-crafted BeatPie geometric segmented-pie emblem:
 * - Warm stone circular chassis (#EAE8E3) with subtle inner rim (#DCD9D0)
 * - 3/4 carbon charcoal segmented donut body (#1C1C1E) with clean beat cuts
 * - Detached 1/4 Safety Orange pie slice (#FF4D00) at upper-right quadrant
 * - Carbon charcoal center axle dot (#1C1C1E)
 */

const COLORS = {
  bg: [0xea, 0xe8, 0xe3, 255],
  disc: [0xdc, 0xd9, 0xd0, 255],
  carbon: [0x1c, 0x1c, 0x1e, 255],
  orange: [0xff, 0x4d, 0x00, 255],
  transparent: [0, 0, 0, 0],
};

function sampleLogoPixel(nx, ny) {
  // Normalized coordinates in [0, 36] matching SVG viewBox="0 0 36 36"
  const x = nx * 36;
  const y = ny * 36;
  const cx = 18;
  const cy = 18;

  // Rounded-square app icon silhouette (radius 8 in 36x36 space)
  const half = 17.5;
  const rad = 8.2;
  const qx = Math.abs(x - cx) - (half - rad);
  const qy = Math.abs(y - cy) - (half - rad);
  const outsideDist =
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    rad;
  if (outsideDist > 0) {
    return COLORS.transparent;
  }

  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);

  // Detached 1/4 Safety Orange slice shifted slightly up-right (+1.4, -1.4)
  const odx = x - (cx + 1.4);
  const ody = y - (cy - 1.4);
  const odist = Math.hypot(odx, ody);
  if (odx >= 0 && ody <= 0 && odist >= 6 && odist <= 13) {
    return COLORS.orange;
  }

  // Center axle dot (r = 2.45)
  if (dist <= 2.45) {
    return COLORS.carbon;
  }

  // 3/4 carbon charcoal segmented donut body (r in [6, 13], excluding upper-right quadrant)
  const inUpperRight = dx > -0.1 && dy < 0.1;
  if (!inUpperRight && dist >= 6 && dist <= 13) {
    // Clean beat divider cuts at 9 o'clock (y = 18, x < 18) and 6 o'clock (x = 18, y > 18)
    const onLeftCut = dx < 0 && Math.abs(dy) <= 0.95;
    const onBottomCut = dy > 0 && Math.abs(dx) <= 0.95;
    if (!onLeftCut && !onBottomCut) {
      return COLORS.carbon;
    }
  }

  // Inner recessed circular disc (r = 15.2)
  if (dist <= 15.2) {
    return COLORS.disc;
  }

  // Matte stone outer chassis frame
  return COLORS.bg;
}

function renderLogoRgba(size) {
  const rgba = new Uint8Array(size * size * 4);
  const ss = size <= 64 ? 4 : 2; // 4x4 supersampling for small icons, 2x2 for large
  const invTotal = 1 / (ss * ss);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const nx = (px + (sx + 0.5) / ss) / size;
          const ny = (py + (sy + 0.5) / ss) / size;
          const [sr, sg, sb, sa] = sampleLogoPixel(nx, ny);
          const alphaFrac = sa / 255;
          r += sr * alphaFrac;
          g += sg * alphaFrac;
          b += sb * alphaFrac;
          a += sa;
        }
      }
      const avgA = a * invTotal;
      const idx = (py * size + px) * 4;
      if (avgA > 0.5) {
        const unpremul = 255 / avgA;
        rgba[idx] = Math.min(255, Math.round(r * invTotal * unpremul));
        rgba[idx + 1] = Math.min(255, Math.round(g * invTotal * unpremul));
        rgba[idx + 2] = Math.min(255, Math.round(b * invTotal * unpremul));
        rgba[idx + 3] = Math.min(255, Math.round(avgA));
      }
    }
  }
  return rgba;
}

// Pure Node.js CRC32 + PNG encoder
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    Buffer.from(rgba.buffer, y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1
    );
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(pngEntries) {
  // Standard ICO container with embedded PNG frames (supported by all modern browsers & Windows)
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([
    header,
    ...dirEntries,
    ...pngEntries.map((e) => e.png),
  ]);
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const publicDir = path.join(root, 'public');
const tauriIconsDir = path.join(root, 'src-tauri', 'icons');
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(tauriIconsDir, { recursive: true });

const sizes = [16, 32, 48, 64, 128, 192, 256, 512];
const pngBySize = new Map();
for (const size of sizes) {
  pngBySize.set(size, encodePng(size, size, renderLogoRgba(size)));
}

const faviconIco = encodeIco([
  { size: 16, png: pngBySize.get(16) },
  { size: 32, png: pngBySize.get(32) },
  { size: 48, png: pngBySize.get(48) },
  { size: 64, png: pngBySize.get(64) },
  { size: 256, png: pngBySize.get(256) },
]);

// Web / PWA icons
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), faviconIco);
fs.writeFileSync(path.join(publicDir, 'icon-192.png'), pngBySize.get(192));
fs.writeFileSync(path.join(publicDir, 'icon-512.png'), pngBySize.get(512));

// Tauri desktop icons
fs.writeFileSync(path.join(tauriIconsDir, '32x32.png'), pngBySize.get(32));
fs.writeFileSync(path.join(tauriIconsDir, '128x128.png'), pngBySize.get(128));
fs.writeFileSync(path.join(tauriIconsDir, '128x128@2x.png'), pngBySize.get(256));
fs.writeFileSync(path.join(tauriIconsDir, 'icon.png'), pngBySize.get(512));
fs.writeFileSync(path.join(tauriIconsDir, 'icon.ico'), faviconIco);

console.log('Generated Web favicon.ico + PWA PNGs + Tauri desktop icons successfully.');
