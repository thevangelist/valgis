// FITS reader: the first image HDU, BITPIX 8/16/32/-32/-64, NAXIS 2 or 3 (planes = channels).
// Returns float32 planes scaled by BZERO/BSCALE. readFits also opens tile-compressed (.fz) images.
import { decompressTiles } from './fitsTiles';

export interface FitsImage {
  width: number;
  height: number;
  channels: Float32Array[];
  header: Record<string, string>;
}

const BLOCK = 2880;

// A quoted string may contain '/' and doubled quotes; a comment starts at the first '/' outside quotes.
function parseValue(raw: string): string {
  const t = raw.trimStart();
  if (t.startsWith("'")) {
    let out = '', i = 1;
    for (; i < t.length; i++) {
      if (t[i] === "'") { if (t[i + 1] === "'") { out += "'"; i++; continue; } break; }
      out += t[i];
    }
    return out.trimEnd();
  }
  return t.split('/')[0].trim();
}

function parseHeader(buf: ArrayBuffer, start = 0): { header: Record<string, string>; dataOffset: number } {
  const bytes = new Uint8Array(buf);
  const header: Record<string, string> = {};
  let pos = start;
  for (;;) {
    if (pos + 80 > bytes.length) throw new Error('FITS: header has no END card');
    const card = String.fromCharCode(...bytes.subarray(pos, pos + 80));
    pos += 80;
    const key = card.slice(0, 8).trim();
    if (key === 'END') break;
    if (card[8] !== '=') continue;
    header[key] = parseValue(card.slice(10));
  }
  return { header, dataOffset: Math.ceil(pos / BLOCK) * BLOCK };
}

const dataBytes = (h: Record<string, string>) => {
  const n = Number(h.NAXIS);
  if (!n) return 0;
  let count = 1;
  for (let i = 1; i <= n; i++) count *= Number(h[`NAXIS${i}`]);
  return Math.abs(Number(h.BITPIX)) / 8 * Number(h.GCOUNT ?? 1) * (Number(h.PCOUNT ?? 0) + count);
};

// The primary HDU, or the first extension holding an image or a compressed image when the primary is empty.
function findImage(buf: ArrayBuffer) {
  const primary = parseHeader(buf);
  let { header, dataOffset } = primary;
  const isImage = (h: Record<string, string>) => h.ZIMAGE === 'T' || Number(h.NAXIS) >= 2 && (!h.XTENSION || h.XTENSION === 'IMAGE');
  while (!isImage(header)) {
    const next = dataOffset + Math.ceil(dataBytes(header) / BLOCK) * BLOCK;
    if (next + BLOCK > buf.byteLength) return primary;
    ({ header, dataOffset } = parseHeader(buf, next));
  }
  return header === primary.header ? primary : { header: { ...primary.header, ...header }, dataOffset };
}

function toImage(header: Record<string, string>, read: (i: number) => number, have: number): FitsImage {
  const naxis = Number(header.NAXIS);
  if (naxis !== 2 && naxis !== 3) throw new Error(`FITS: unsupported NAXIS ${naxis}`);
  const width  = Number(header.NAXIS1);
  const height = Number(header.NAXIS2);
  const planes = naxis === 3 ? Number(header.NAXIS3) : 1;
  const n = width * height;
  const channels: Float32Array[] = [];
  for (let p = 0; p < planes; p++) {
    const plane = new Float32Array(n);
    const base = p * n;
    // FITS rows run bottom-up; flip so row 0 is the top of the image.
    for (let y = 0; y < height; y++) {
      const srcRow = (height - 1 - y) * width;
      const dstRow = y * width;
      for (let x = 0; x < width; x++) { const i = base + srcRow + x; plane[dstRow + x] = i < have ? read(i) : NaN; }
    }
    channels.push(plane);
  }
  return { width, height, channels, header };
}

export function parseFits(buf: ArrayBuffer): FitsImage {
  const { header, dataOffset } = findImage(buf);
  if (header.ZIMAGE === 'T') throw new Error('FITS: compressed image, open it with readFits');
  const bitpix = Number(header.BITPIX);
  const naxis  = Number(header.NAXIS);
  if (naxis !== 2 && naxis !== 3) throw new Error(`FITS: unsupported NAXIS ${naxis}`);
  const bzero  = Number(header.BZERO  ?? 0);
  const bscale = Number(header.BSCALE ?? 1);
  const want = Number(header.NAXIS1) * Number(header.NAXIS2) * (naxis === 3 ? Number(header.NAXIS3) : 1);
  const view = new DataView(buf, dataOffset);
  const bytesPer = Math.abs(bitpix) / 8;
  // A truncated download still opens: the missing tail becomes NaN and the header says so.
  const have = Math.min(want, Math.floor(view.byteLength / bytesPer));
  if (have < 1) throw new Error('FITS: no image data');
  if (have < want) header.TRUNCATD = `${Math.round(100 * have / want)}% of pixels present`;

  const read: (i: number) => number =
    bitpix === 8   ? i => view.getUint8(i)
    : bitpix === 16  ? i => view.getInt16(i * 2, false)
    : bitpix === 32  ? i => view.getInt32(i * 4, false)
    : bitpix === -32 ? i => view.getFloat32(i * 4, false)
    : bitpix === -64 ? i => view.getFloat64(i * 8, false)
    : (() => { throw new Error(`FITS: unsupported BITPIX ${bitpix}`); })();
  return toImage(header, i => read(i) * bscale + bzero, have);
}

const TABLE_KEYS = /^(XTENSION|PCOUNT|GCOUNT|TFIELDS|THEAP|T(TYPE|FORM|UNIT|DIM)\d+|Z[A-Z0-9_-]*)$/;

export async function readFits(buf: ArrayBuffer): Promise<FitsImage> {
  const { header, dataOffset } = findImage(buf);
  if (header.ZIMAGE !== 'T') return parseFits(buf);
  const { dims, pixels } = await decompressTiles(new Uint8Array(buf), header, dataOffset);
  const clean: Record<string, string> = { BITPIX: header.ZBITPIX, NAXIS: String(dims.length) };
  dims.forEach((d, i) => clean[`NAXIS${i + 1}`] = String(d));
  for (const [k, v] of Object.entries(header)) if (!TABLE_KEYS.test(k) && !(k in clean)) clean[k] = v;
  return toImage(clean, i => pixels[i], pixels.length);
}
