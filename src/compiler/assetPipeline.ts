/**
 * PYC64 Integrated Asset Pipeline
 * - PNG / Pixel Grid -> C64 64-byte Sprite (Hi-Res & Multicolor)
 * - Tiled JSON / 2D Matrix -> RLE Tilemap compatible with C64GameEngine tilemap.asm
 * - Note Sequence / JSON Tracker -> PAL SID Voice-2 triplets for music_player.asm
 */

export const C64_PALETTE_RGB: Array<{ id: number; name: string; r: number; g: number; b: number }> = [
  { id: 0, name: 'Black', r: 0x00, g: 0x00, b: 0x00 },
  { id: 1, name: 'White', r: 0xff, g: 0xff, b: 0xff },
  { id: 2, name: 'Red', r: 0x88, g: 0x39, b: 0x32 },
  { id: 3, name: 'Cyan', r: 0x67, g: 0xb6, b: 0xbd },
  { id: 4, name: 'Purple', r: 0x8b, g: 0x3f, b: 0x96 },
  { id: 5, name: 'Green', r: 0x55, g: 0xa0, b: 0x49 },
  { id: 6, name: 'Blue', r: 0x40, g: 0x31, b: 0x8d },
  { id: 7, name: 'Yellow', r: 0xbf, g: 0xce, b: 0x72 },
  { id: 8, name: 'Orange', r: 0x8b, g: 0x54, b: 0x29 },
  { id: 9, name: 'Brown', r: 0x57, g: 0x42, b: 0x00 },
  { id: 10, name: 'Light Red', r: 0xb8, g: 0x69, b: 0x62 },
  { id: 11, name: 'Dark Grey', r: 0x50, g: 0x50, b: 0x50 },
  { id: 12, name: 'Grey', r: 0x78, g: 0x78, b: 0x78 },
  { id: 13, name: 'Light Green', r: 0x94, g: 0xe0, b: 0x89 },
  { id: 14, name: 'Light Blue', r: 0x78, g: 0x69, b: 0xc4 },
  { id: 15, name: 'Light Grey', r: 0x9f, g: 0x9f, b: 0x9f },
];

function hex2(n: number): string {
  return '$' + (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function formatC64ByteArray(name: string, bytes: number[], perLine = 12): string {
  const lines: string[] = [`${name}: byte[${bytes.length}] = [`];
  for (let i = 0; i < bytes.length; i += perLine) {
    const chunk = bytes.slice(i, i + perLine).map((b) => hex2(b)).join(', ');
    const comma = i + perLine < bytes.length ? ',' : '';
    lines.push(`    ${chunk}${comma}`);
  }
  lines.push(']');
  return lines.join('\n');
}

function formatAcmeByteArray(name: string, bytes: number[], perLine = 16): string {
  const lines: string[] = [`${name}:`];
  for (let i = 0; i < bytes.length; i += perLine) {
    const chunk = bytes.slice(i, i + perLine).map((b) => hex2(b)).join(', ');
    lines.push(`    !byte ${chunk}`);
  }
  return lines.join('\n');
}

function nearestC64Color(r: number, g: number, b: number): number {
  let bestId = 1;
  let bestDist = Infinity;
  for (const c of C64_PALETTE_RGB) {
    const dr = r - c.r;
    const dg = g - c.g;
    const db = b - c.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestId = c.id;
    }
  }
  return bestId;
}

// ============================================================================
// 1. PNG Decoder (zero-dependency via Web/Node22 DecompressionStream) -> Sprite
// ============================================================================

async function inflateZlib(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const copy = new Uint8Array(compressed.length);
    copy.set(compressed);
    const ds = new DecompressionStream('deflate');
    const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  throw new Error('DecompressionStream("deflate") is not available in this runtime.');
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export async function decodePngToRgba(
  pngBytes: Uint8Array
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngBytes.length < 33 || sig.some((b, i) => pngBytes[i] !== b)) {
    throw new Error('Invalid PNG signature.');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  while (offset + 8 <= pngBytes.length) {
    const len =
      ((pngBytes[offset] << 24) |
        (pngBytes[offset + 1] << 16) |
        (pngBytes[offset + 2] << 8) |
        pngBytes[offset + 3]) >>>
      0;
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > pngBytes.length) break;
    const chunk = pngBytes.subarray(dataStart, dataEnd);

    if (type === 'IHDR') {
      width = ((chunk[0] << 24) | (chunk[1] << 16) | (chunk[2] << 8) | chunk[3]) >>> 0;
      height = ((chunk[4] << 24) | (chunk[5] << 16) | (chunk[6] << 8) | chunk[7]) >>> 0;
      bitDepth = chunk[8];
      colorType = chunk[9];
      if (chunk[12] !== 0) {
        throw new Error('Interlaced PNGs are not supported; export as non-interlaced PNG.');
      }
      if (bitDepth !== 8 && !(colorType === 3 && bitDepth <= 8)) {
        throw new Error(`Unsupported PNG bit depth (${bitDepth}) for colorType ${colorType}. Use 8-bit PNG.`);
      }
    } else if (type === 'PLTE') {
      palette = chunk;
    } else if (type === 'tRNS') {
      trns = chunk;
    } else if (type === 'IDAT') {
      idatChunks.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width === 0 || height === 0 || idatChunks.length === 0) {
    throw new Error('Malformed PNG: missing IHDR or IDAT chunks.');
  }

  const totalIdat = idatChunks.reduce((acc, c) => acc + c.length, 0);
  const combined = new Uint8Array(totalIdat);
  let pos = 0;
  for (const c of idatChunks) {
    combined.set(c, pos);
    pos += c.length;
  }

  const inflated = await inflateZlib(combined);
  const channelsMap: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = channelsMap[colorType];
  if (!channels) {
    throw new Error(`Unsupported PNG colorType: ${colorType}`);
  }

  const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
  const scanlineBytes = Math.ceil((width * channels * bitDepth) / 8);
  const raw = new Uint8Array(height * scanlineBytes);

  for (let y = 0; y < height; y++) {
    const srcRowStart = y * (scanlineBytes + 1);
    const filter = inflated[srcRowStart] ?? 0;
    const dstRowStart = y * scanlineBytes;
    const prevRowStart = (y - 1) * scanlineBytes;

    for (let x = 0; x < scanlineBytes; x++) {
      const filtByte = inflated[srcRowStart + 1 + x] ?? 0;
      const a = x >= bpp ? raw[dstRowStart + x - bpp] : 0;
      const b = y > 0 ? raw[prevRowStart + x] : 0;
      const c = x >= bpp && y > 0 ? raw[prevRowStart + x - bpp] : 0;
      let val = filtByte;
      if (filter === 1) val = (filtByte + a) & 0xff;
      else if (filter === 2) val = (filtByte + b) & 0xff;
      else if (filter === 3) val = (filtByte + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) val = (filtByte + paethPredictor(a, b, c)) & 0xff;
      raw[dstRowStart + x] = val;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const rowOff = y * scanlineBytes;
    for (let x = 0; x < width; x++) {
      const outOff = (y * width + x) * 4;
      if (colorType === 6) {
        const s = rowOff + x * 4;
        rgba[outOff] = raw[s];
        rgba[outOff + 1] = raw[s + 1];
        rgba[outOff + 2] = raw[s + 2];
        rgba[outOff + 3] = raw[s + 3];
      } else if (colorType === 2) {
        const s = rowOff + x * 3;
        rgba[outOff] = raw[s];
        rgba[outOff + 1] = raw[s + 1];
        rgba[outOff + 2] = raw[s + 2];
        rgba[outOff + 3] = 255;
      } else if (colorType === 4) {
        const s = rowOff + x * 2;
        rgba[outOff] = raw[s];
        rgba[outOff + 1] = raw[s];
        rgba[outOff + 2] = raw[s];
        rgba[outOff + 3] = raw[s + 1];
      } else if (colorType === 0) {
        const s = rowOff + x;
        rgba[outOff] = raw[s];
        rgba[outOff + 1] = raw[s];
        rgba[outOff + 2] = raw[s];
        rgba[outOff + 3] = 255;
      } else if (colorType === 3) {
        let idx = 0;
        if (bitDepth === 8) {
          idx = raw[rowOff + x];
        } else {
          const pixelsPerByte = 8 / bitDepth;
          const byteVal = raw[rowOff + Math.floor(x / pixelsPerByte)];
          const shift = (pixelsPerByte - 1 - (x % pixelsPerByte)) * bitDepth;
          idx = (byteVal >> shift) & ((1 << bitDepth) - 1);
        }
        rgba[outOff] = palette ? (palette[idx * 3] ?? 0) : idx;
        rgba[outOff + 1] = palette ? (palette[idx * 3 + 1] ?? 0) : idx;
        rgba[outOff + 2] = palette ? (palette[idx * 3 + 2] ?? 0) : idx;
        rgba[outOff + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    }
  }

  return { width, height, data: rgba };
}

export interface SpriteConversionResult {
  name: string;
  mode: 'hires' | 'multicolor';
  sourceWidth: number;
  sourceHeight: number;
  spriteColor: number;
  multicolor0: number;
  multicolor1: number;
  bytes: number[];
  asciiPreview: string[];
  c64Code: string;
  acmeAsm: string;
}

export function convertRgbaToC64Sprite(
  rgbaImg: { width: number; height: number; data: Uint8ClampedArray },
  options: { name?: string; mode?: 'hires' | 'multicolor'; threshold?: number } = {}
): SpriteConversionResult {
  const name = (options.name || 'sprite_data').replace(/[^A-Za-z0-9_]/g, '_');
  const mode = options.mode === 'multicolor' ? 'multicolor' : 'hires';
  const threshold = options.threshold ?? 64;

  const bytes: number[] = [];
  const asciiPreview: string[] = [];
  const colorHist = new Map<number, number>();

  const samplePixel = (sx: number, sy: number) => {
    const px = Math.min(rgbaImg.width - 1, Math.floor((sx * rgbaImg.width) / 24));
    const py = Math.min(rgbaImg.height - 1, Math.floor((sy * rgbaImg.height) / 21));
    const i = (py * rgbaImg.width + px) * 4;
    const r = rgbaImg.data[i];
    const g = rgbaImg.data[i + 1];
    const b = rgbaImg.data[i + 2];
    const a = rgbaImg.data[i + 3];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const active = a >= 128 && luma >= threshold;
    return { r, g, b, a, luma, active };
  };

  // First pass: determine top 3 non-transparent C64 colors for multicolor or primary color for hires
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 24; x++) {
      const p = samplePixel(x, y);
      if (p.active) {
        const cId = nearestC64Color(p.r, p.g, p.b);
        if (cId !== 0) colorHist.set(cId, (colorHist.get(cId) || 0) + 1);
      }
    }
  }
  const rankedColors = Array.from(colorHist.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  const spriteColor = rankedColors[0] ?? 1;
  const multicolor0 = rankedColors[1] ?? 11;
  const multicolor1 = rankedColors[2] ?? 15;

  for (let y = 0; y < 21; y++) {
    let previewRow = '';
    if (mode === 'hires') {
      for (let byteCol = 0; byteCol < 3; byteCol++) {
        let bVal = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = byteCol * 8 + bit;
          const p = samplePixel(x, y);
          if (p.active) {
            bVal |= 1 << (7 - bit);
            previewRow += '#';
          } else {
            previewRow += '.';
          }
        }
        bytes.push(bVal);
      }
    } else {
      // Multicolor: 12 double-wide pixels per row (2 bits per pixel = 3 bytes/row)
      for (let byteCol = 0; byteCol < 3; byteCol++) {
        let bVal = 0;
        for (let pair = 0; pair < 4; pair++) {
          const x = (byteCol * 4 + pair) * 2;
          const p = samplePixel(x, y);
          let code = 0;
          if (p.active) {
            const cId = nearestC64Color(p.r, p.g, p.b);
            if (cId === multicolor0) code = 1;
            else if (cId === multicolor1) code = 3;
            else code = 2; // sprite color
          }
          bVal |= code << ((3 - pair) * 2);
          previewRow += code === 0 ? '..' : code === 1 ? '11' : code === 2 ? '22' : '33';
        }
        bytes.push(bVal);
      }
    }
    asciiPreview.push(previewRow);
  }
  bytes.push(0x00); // 64th padding byte for VIC-II 64-byte sprite block alignment

  return {
    name,
    mode,
    sourceWidth: rgbaImg.width,
    sourceHeight: rgbaImg.height,
    spriteColor,
    multicolor0,
    multicolor1,
    bytes,
    asciiPreview,
    c64Code: formatC64ByteArray(name, bytes, 12),
    acmeAsm: formatAcmeByteArray(name, bytes, 16),
  };
}

export async function convertPngToC64Sprite(
  pngBytes: Uint8Array,
  options: { name?: string; mode?: 'hires' | 'multicolor'; threshold?: number } = {}
): Promise<SpriteConversionResult> {
  const rgba = await decodePngToRgba(pngBytes);
  return convertRgbaToC64Sprite(rgba, options);
}

export function convertGridToC64Sprite(
  gridText: string,
  options: { name?: string; mode?: 'hires' | 'multicolor' } = {}
): SpriteConversionResult {
  const name = (options.name || 'sprite_data').replace(/[^A-Za-z0-9_]/g, '_');
  const mode = options.mode === 'multicolor' ? 'multicolor' : 'hires';
  const rows = gridText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean);

  const bytes: number[] = [];
  const asciiPreview: string[] = [];

  for (let y = 0; y < 21; y++) {
    const row = rows[y] || '';
    let previewRow = '';
    if (mode === 'hires') {
      for (let byteCol = 0; byteCol < 3; byteCol++) {
        let bVal = 0;
        for (let bit = 0; bit < 8; bit++) {
          const ch = row[byteCol * 8 + bit] || '.';
          const on = ch !== '.' && ch !== '0' && ch !== ' ';
          if (on) bVal |= 1 << (7 - bit);
          previewRow += on ? '#' : '.';
        }
        bytes.push(bVal);
      }
    } else {
      for (let byteCol = 0; byteCol < 3; byteCol++) {
        let bVal = 0;
        for (let pair = 0; pair < 4; pair++) {
          const idx = byteCol * 4 + pair;
          const ch = row.length <= 12 ? row[idx] || '.' : row[idx * 2] || '.';
          const code = ch === '1' ? 1 : ch === '2' || ch === '#' ? 2 : ch === '3' ? 3 : 0;
          bVal |= code << ((3 - pair) * 2);
          previewRow += code === 0 ? '..' : `${code}${code}`;
        }
        bytes.push(bVal);
      }
    }
    asciiPreview.push(previewRow);
  }
  bytes.push(0x00);

  return {
    name,
    mode,
    sourceWidth: mode === 'hires' ? 24 : 12,
    sourceHeight: 21,
    spriteColor: 1,
    multicolor0: 11,
    multicolor1: 15,
    bytes,
    asciiPreview,
    c64Code: formatC64ByteArray(name, bytes, 12),
    acmeAsm: formatAcmeByteArray(name, bytes, 16),
  };
}

// ============================================================================
// 2. Tiled JSON / 2D Tile Grid -> RLE Map (C64GameEngine tilemap.asm format)
// ============================================================================

export interface TilemapRleResult {
  name: string;
  width: number;
  height: number;
  rawBytes: number;
  rleByteCount: number;
  compressionRatioPct: number;
  rleBytes: number[];
  rawTiles: number[];
  c64Code: string;
  acmeAsm: string;
}

export function encodeRleTilemap(tiles: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < tiles.length) {
    const val = tiles[i] & 0xff;
    let count = 1;
    while (i + count < tiles.length && (tiles[i + count] & 0xff) === val && count < 255) {
      count++;
    }
    out.push(count, val);
    i += count;
  }
  out.push(0x00); // tilemap_unpack_rle terminator
  return out;
}

export function convertTiledMapToRle(
  input: string | Record<string, any> | number[][],
  options: { name?: string; emptyTile?: number; oneBasedGids?: boolean } = {}
): TilemapRleResult {
  const name = (options.name || 'level_rle').replace(/[^A-Za-z0-9_]/g, '_');
  const emptyTile = (options.emptyTile ?? 32) & 0xff;
  let width = 40;
  let height = 25;
  let rawTiles: number[] = [];

  let parsed: any = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      parsed = JSON.parse(trimmed);
    } else {
      const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const matrix = lines.map((l) =>
        l
          .split(/[\s,;]+/)
          .filter(Boolean)
          .map((n) => Number.parseInt(n, 10) || 0)
      );
      parsed = matrix;
    }
  }

  if (Array.isArray(parsed)) {
    if (Array.isArray(parsed[0])) {
      height = parsed.length;
      width = parsed[0].length;
      rawTiles = parsed.flat().map((n: any) => Number(n) & 0xff);
    } else {
      rawTiles = parsed.map((n: any) => Number(n) & 0xff);
      height = Math.max(1, Math.ceil(rawTiles.length / width));
    }
  } else if (parsed && typeof parsed === 'object') {
    width = Number(parsed.width) || 40;
    height = Number(parsed.height) || 25;
    let layerData: number[] | null = null;
    if (Array.isArray(parsed.layers)) {
      const tileLayer = parsed.layers.find(
        (l: any) => Array.isArray(l?.data) && (l.type === 'tilelayer' || l.type === undefined)
      );
      if (tileLayer) {
        layerData = tileLayer.data;
        width = Number(tileLayer.width) || width;
        height = Number(tileLayer.height) || height;
      }
    } else if (Array.isArray(parsed.data)) {
      layerData = parsed.data;
    }
    if (!layerData) {
      throw new Error('Tiled JSON does not contain a tilelayer with a data array.');
    }
    const useOneBased = options.oneBasedGids ?? true;
    rawTiles = layerData.map((rawGid) => {
      const gid = Number(rawGid) & 0x1fffffff; // strip Tiled flip bits
      if (gid === 0) return emptyTile;
      return (useOneBased ? gid - 1 : gid) & 0xff;
    });
  } else {
    throw new Error('Unsupported tilemap input format. Provide Tiled JSON or 2D tile matrix.');
  }

  const rleBytes = encodeRleTilemap(rawTiles);
  const rawCount = Math.max(1, rawTiles.length);
  const ratio = Number((((rawCount - rleBytes.length) / rawCount) * 100).toFixed(1));

  return {
    name,
    width,
    height,
    rawBytes: rawTiles.length,
    rleByteCount: rleBytes.length,
    compressionRatioPct: ratio,
    rleBytes,
    rawTiles,
    c64Code: formatC64ByteArray(name, rleBytes, 12),
    acmeAsm: formatAcmeByteArray(name, rleBytes, 16),
  };
}

// ============================================================================
// 3. SID Music Data Converter -> PAL 16-bit Freq + Step Triplets (music_player)
// ============================================================================

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
};

export function noteToPalSidFreq(noteName: string): number {
  const clean = noteName.trim().toUpperCase();
  if (!clean || clean === 'R' || clean === 'REST' || clean === '-' || clean === '.') {
    return 0;
  }
  const m = clean.match(/^([A-G][#B]?)([0-7])$/);
  if (!m) {
    throw new Error(`Invalid note token '${noteName}'. Expected e.g. C4, F#4, Bb3, or R.`);
  }
  const semi = NOTE_SEMITONES[m[1]];
  const oct = parseInt(m[2], 10);
  const midi = (oct + 1) * 12 + semi;
  const hz = 440 * Math.pow(2, (midi - 69) / 12);
  // PAL C64 SID clock = 985,248 Hz -> F_out = (F_hz * 2^24) / 985248
  return Math.min(0xffff, Math.max(0, Math.round((hz * 16777216) / 985248)));
}

export interface SidMusicConversionResult {
  name: string;
  speedFrames: number;
  loop: boolean;
  noteCount: number;
  totalSteps: number;
  byteCount: number;
  notes: Array<{ note: string; steps: number; sidFreq: number }>;
  bytes: number[];
  c64Code: string;
  acmeAsm: string;
}

export function convertMelodyToSidData(
  input: string | { speed?: number; loop?: boolean; notes: Array<{ note: string; steps?: number }> },
  options: { name?: string; speedFrames?: number; loop?: boolean } = {}
): SidMusicConversionResult {
  const name = (options.name || 'sid_track').replace(/[^A-Za-z0-9_]/g, '_');
  let speedFrames = options.speedFrames ?? 6;
  let loop = options.loop ?? true;
  const parsedNotes: Array<{ note: string; steps: number; sidFreq: number }> = [];

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) {
      const obj = JSON.parse(trimmed);
      return convertMelodyToSidData(obj, options);
    }
    const tokens = trimmed.split(/[\s,;]+/).filter(Boolean);
    for (const tok of tokens) {
      const [nStr, durStr] = tok.split(':');
      const steps = Math.max(1, Math.min(254, Number.parseInt(durStr || '2', 10) || 2));
      const sidFreq = noteToPalSidFreq(nStr);
      parsedNotes.push({ note: nStr.toUpperCase(), steps, sidFreq });
    }
  } else if (input && typeof input === 'object') {
    if (typeof input.speed === 'number') speedFrames = input.speed;
    if (typeof input.loop === 'boolean') loop = input.loop;
    for (const item of input.notes || []) {
      const steps = Math.max(1, Math.min(254, item.steps ?? 2));
      const sidFreq = noteToPalSidFreq(item.note);
      parsedNotes.push({ note: item.note.toUpperCase(), steps, sidFreq });
    }
  }

  const bytes: number[] = [];
  let totalSteps = 0;
  for (const n of parsedNotes) {
    bytes.push((n.sidFreq >> 8) & 0xff, n.sidFreq & 0xff, n.steps & 0xff);
    totalSteps += n.steps;
  }
  // music_player.asm terminator: duration_step == $FF loops to start, $00 stops
  bytes.push(0x00, 0x00, loop ? 0xff : 0x00);

  return {
    name,
    speedFrames,
    loop,
    noteCount: parsedNotes.length,
    totalSteps,
    byteCount: bytes.length,
    notes: parsedNotes,
    bytes,
    c64Code: formatC64ByteArray(name, bytes, 12),
    acmeAsm: formatAcmeByteArray(name, bytes, 15),
  };
}
