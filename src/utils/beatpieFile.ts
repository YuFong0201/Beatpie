import type { ProjectState } from '../types/music';
import { parseProjectJson, serializeProject } from './projectStorage';

export const BEATPIE_FILE_EXT = '.beatpie';
export const BEATPIE_MAGIC = [0x42, 0x50, 0x49, 0x45] as const; // 'B', 'P', 'I', 'E'
const HEADER_SIZE = 8;
const FORMAT_MAJOR = 1;
const FORMAT_MINOR = 0;
const FLAG_RAW_OBFUSCATED = 0x00;
const FLAG_GZIP = 0x01;
const OBFUSCATION_KEY = [0x5a, 0x3c, 0xa7, 0x19, 0x6e, 0xd4, 0x81, 0x2f] as const;

interface BeatPieEnvelope {
  format: 'beatpie';
  schemaVersion: number;
  projectName: string;
  savedAt: string;
  project: ProjectState;
}

export interface DecodedBeatPieProject {
  projectName: string;
  savedAt: string;
  project: ProjectState;
}

/**
 * Sanitizes a user-provided song title into a safe cross-platform filename
 * (preserving Traditional Chinese, letters, digits, spaces, underscores, and hyphens).
 */
export function sanitizeProjectFilename(rawName: string): string {
  const cleaned = rawName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 64)
    .trim();
  return cleaned || '我的節奏作品';
}

function xorObfuscate(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ OBFUSCATION_KEY[i % OBFUSCATION_KEY.length];
  }
  return out;
}

async function gzipCompress(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new CompressionStream('gzip'));
    const compressedBuf = await new Response(stream).arrayBuffer();
    return new Uint8Array(compressedBuf);
  } catch {
    return null;
  }
}

async function gzipDecompress(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('此瀏覽器不支援解壓縮此專案檔，請更新瀏覽器後重試。');
  }
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Encodes a BeatPie project into the proprietary `.beatpie` binary container:
 *   [0..3] 'B' 'P' 'I' 'E'
 *   [4]    major version (1)
 *   [5]    minor version (0)
 *   [6]    flags (0x01 = gzip, 0x00 = binary obfuscated fallback)
 *   [7]    reserved (0x00)
 *   [8..N] compressed/encoded payload
 */
export async function encodeBeatPieBytes(
  project: ProjectState,
  projectName: string
): Promise<Uint8Array> {
  const normalizedProject =
    parseProjectJson(serializeProject(project)) ?? project;
  const envelope: BeatPieEnvelope = {
    format: 'beatpie',
    schemaVersion: 1,
    projectName: sanitizeProjectFilename(projectName),
    savedAt: new Date().toISOString(),
    project: normalizedProject,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(envelope));
  const gzipped = await gzipCompress(jsonBytes);
  const flag = gzipped ? FLAG_GZIP : FLAG_RAW_OBFUSCATED;
  const payload = gzipped ?? xorObfuscate(jsonBytes);

  const output = new Uint8Array(HEADER_SIZE + payload.length);
  output[0] = BEATPIE_MAGIC[0];
  output[1] = BEATPIE_MAGIC[1];
  output[2] = BEATPIE_MAGIC[2];
  output[3] = BEATPIE_MAGIC[3];
  output[4] = FORMAT_MAJOR;
  output[5] = FORMAT_MINOR;
  output[6] = flag;
  output[7] = 0x00;
  output.set(payload, HEADER_SIZE);

  return output;
}

export async function encodeBeatPieFile(
  project: ProjectState,
  projectName: string
): Promise<Blob> {
  const bytes = await encodeBeatPieBytes(project, projectName);
  return new Blob([bytes as BlobPart], { type: 'application/octet-stream' });
}

/**
 * Decodes and validates a `.beatpie` binary project archive.
 * Throws a human-readable Traditional Chinese error if invalid or corrupted.
 */
export async function decodeBeatPieFile(
  buffer: ArrayBuffer
): Promise<DecodedBeatPieProject> {
  const bytes = new Uint8Array(buffer);
  if (bytes.length <= HEADER_SIZE) {
    throw new Error('檔案內容不完整，這不是有效的 BeatPie 專案檔。');
  }

  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== BEATPIE_MAGIC[i]) {
      throw new Error('檔案格式不符，請選擇副檔名為 .beatpie 的專案存檔。');
    }
  }

  const major = bytes[4];
  if (major > FORMAT_MAJOR) {
    throw new Error('此專案檔來自較新版本的 BeatPie Studio，請更新軟體後再開啟。');
  }

  const flag = bytes[6];
  const payload = bytes.subarray(HEADER_SIZE);
  let jsonBytes: Uint8Array;

  if (flag === FLAG_GZIP) {
    try {
      jsonBytes = await gzipDecompress(payload);
    } catch {
      throw new Error('專案檔已損毀或無法解壓縮。');
    }
  } else if (flag === FLAG_RAW_OBFUSCATED) {
    jsonBytes = xorObfuscate(payload);
  } else {
    throw new Error('不支援的專案檔封裝格式。');
  }

  let envelope: Partial<BeatPieEnvelope>;
  try {
    const text = new TextDecoder().decode(jsonBytes);
    envelope = JSON.parse(text) as Partial<BeatPieEnvelope>;
  } catch {
    throw new Error('專案檔資料解析失敗，檔案可能已損毀。');
  }

  if (envelope.format !== 'beatpie' || !envelope.project) {
    throw new Error('這不是有效的 BeatPie 專案檔。');
  }

  const validated = parseProjectJson(JSON.stringify(envelope.project));
  if (!validated) {
    throw new Error('專案檔內的樂曲資料不完整，無法載入。');
  }

  return {
    projectName: sanitizeProjectFilename(envelope.projectName ?? '我的節奏作品'),
    savedAt: typeof envelope.savedAt === 'string' ? envelope.savedAt : '',
    project: validated,
  };
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Slight delay before revoking improves compatibility on iOS Safari
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
