// Tiled image compression (FITS standard 4.0, section 10): RICE_1, GZIP_1 and GZIP_2 tiles in a
// BINTABLE extension, with quantized floats (NO_DITHER, SUBTRACTIVE_DITHER_1 and _2).

type Header = Record<string, string>;

const NONZERO_COUNT = Array.from({ length: 256 }, (_, b) => 32 - Math.clz32(b));

export function riceDecode(c: Uint8Array, npix: number, blockSize: number, bytePix: number): Int32Array {
  const [fsBits, fsMax] = bytePix === 1 ? [3, 6] : bytePix === 2 ? [4, 14] : [5, 25];
  const bBits = 1 << fsBits;
  const wrap = bytePix === 1 ? (v: number) => v & 0xff : bytePix === 2 ? (v: number) => (v << 16) >> 16 : (v: number) => v | 0;
  const out = new Int32Array(npix);
  let next = 0, lastPix = 0;
  for (let k = 0; k < bytePix; k++) lastPix = (lastPix << 8) | c[next++];
  lastPix = wrap(lastPix);
  let b = c[next++], nBits = 8;
  const undo = (diff: number) => (diff & 1) === 0 ? diff >>> 1 : ~(diff >>> 1);
  for (let i = 0; i < npix;) {
    nBits -= fsBits;
    while (nBits < 0) { b = (b << 8) | c[next++]; nBits += 8; }
    const fs = (b >>> nBits) - 1;
    b &= (1 << nBits) - 1;
    const iMax = Math.min(i + blockSize, npix);
    if (fs < 0) {
      for (; i < iMax; i++) out[i] = lastPix;
    } else if (fs === fsMax) {
      for (; i < iMax; i++) {
        let k = bBits - nBits;
        let diff = k >= 32 ? 0 : (b << k) >>> 0;
        for (k -= 8; k >= 0; k -= 8) { b = c[next++]; diff = (diff | (b << k)) >>> 0; }
        if (nBits > 0) { b = c[next++]; diff = (diff | (b >>> -k)) >>> 0; b &= (1 << nBits) - 1; } else b = 0;
        out[i] = lastPix = wrap(undo(diff) + lastPix);
      }
    } else {
      for (; i < iMax; i++) {
        while (b === 0) { nBits += 8; b = c[next++]; }
        const nZero = nBits - NONZERO_COUNT[b];
        nBits -= nZero + 1;
        b ^= 1 << nBits;
        nBits -= fs;
        while (nBits < 0) { b = (b << 8) | c[next++]; nBits += 8; }
        const diff = ((nZero << fs) | (b >>> nBits)) >>> 0;
        b &= (1 << nBits) - 1;
        out[i] = lastPix = wrap(undo(diff) + lastPix);
      }
    }
  }
  return out;
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function unshuffle(b: Uint8Array, size: number): Uint8Array {
  const n = b.length / size, out = new Uint8Array(b.length);
  for (let k = 0; k < size; k++) for (let i = 0; i < n; i++) out[i * size + k] = b[k * n + i];
  return out;
}

function readBigEndian(b: Uint8Array, bitpix: number, npix: number): Float64Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Float64Array(npix);
  for (let i = 0; i < npix; i++) out[i] =
    bitpix === 8 ? v.getUint8(i) : bitpix === 16 ? v.getInt16(i * 2) : bitpix === 32 ? v.getInt32(i * 4)
    : bitpix === -32 ? v.getFloat32(i * 4) : v.getFloat64(i * 8);
  return out;
}

const N_RANDOM = 10000;
let randoms: Float64Array | null = null;
function ditherTable(): Float64Array {
  if (randoms) return randoms;
  randoms = new Float64Array(N_RANDOM);
  let seed = 1;
  for (let i = 0; i < N_RANDOM; i++) { const t = 16807 * seed; seed = t - 2147483647 * Math.floor(t / 2147483647); randoms[i] = seed / 2147483647; }
  return randoms;
}

interface Column { name: string; offset: number; type: string; }

function columns(h: Header): Column[] {
  const cols: Column[] = [];
  let offset = 0;
  const width: Record<string, number> = { L: 1, B: 1, I: 2, J: 4, K: 8, E: 4, D: 8, P: 8, Q: 16 };
  for (let i = 1; i <= Number(h.TFIELDS); i++) {
    const m = /^(\d*)([A-Z])/.exec(h[`TFORM${i}`] ?? '');
    if (!m) throw new Error(`FITS: bad TFORM${i}`);
    cols.push({ name: h[`TTYPE${i}`] ?? '', offset, type: m[2] });
    offset += Number(m[1] || 1) * (width[m[2]] ?? 1);
  }
  return cols;
}

function zval(h: Header, name: string): number | undefined {
  for (let i = 1; h[`ZNAME${i}`] !== undefined; i++) if (h[`ZNAME${i}`] === name) return Number(h[`ZVAL${i}`]);
  return undefined;
}

// Decodes a ZIMAGE table into FITS-order pixels (x fastest, first row at the bottom), BSCALE/BZERO applied.
export async function decompressTiles(bytes: Uint8Array, h: Header, dataStart: number): Promise<{ dims: number[]; pixels: Float32Array }> {
  const naxis = Number(h.ZNAXIS);
  if (naxis < 2 || naxis > 3) throw new Error(`FITS: unsupported ZNAXIS ${naxis}`);
  const dims = Array.from({ length: naxis }, (_, i) => Number(h[`ZNAXIS${i + 1}`]));
  const tile = dims.map((d, i) => Number(h[`ZTILE${i + 1}`] ?? (i === 0 ? d : 1)));
  const counts = dims.map((d, i) => Math.ceil(d / tile[i]));
  const type = h.ZCMPTYPE, zbitpix = Number(h.ZBITPIX);
  if (!['RICE_1', 'GZIP_1', 'GZIP_2'].includes(type)) throw new Error(`FITS: unsupported compression ${type}`);

  const cols = columns(h), col = (n: string) => cols.find(c => c.name === n);
  const data = col('COMPRESSED_DATA'), gzipData = col('GZIP_COMPRESSED_DATA');
  const zscale = col('ZSCALE'), zzero = col('ZZERO'), zblank = col('ZBLANK');
  if (!data) throw new Error('FITS: no COMPRESSED_DATA column');
  const rowLen = Number(h.NAXIS1), heap = dataStart + Number(h.THEAP ?? rowLen * Number(h.NAXIS2));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const descriptor = (row: number, c: Column) => {
    const at = dataStart + row * rowLen + c.offset;
    return c.type === 'Q'
      ? [Number(view.getBigInt64(at)), Number(view.getBigInt64(at + 8))]
      : [view.getInt32(at), view.getInt32(at + 4)];
  };
  const cell = (row: number, c: Column) => {
    const at = dataStart + row * rowLen + c.offset;
    return c.type === 'D' ? view.getFloat64(at) : c.type === 'E' ? view.getFloat32(at) : c.type === 'K' ? Number(view.getBigInt64(at)) : view.getInt32(at);
  };

  const quantized = zbitpix < 0 && (!!zscale || h.ZSCALE !== undefined);
  const method = quantized ? (h.ZQUANTIZ ?? 'NO_DITHER') : 'NONE';
  if (quantized && !['NO_DITHER', 'SUBTRACTIVE_DITHER_1', 'SUBTRACTIVE_DITHER_2'].includes(method)) throw new Error(`FITS: unsupported ZQUANTIZ ${method}`);
  const storedBitpix = quantized ? 32 : zbitpix;
  const bytePix = zval(h, 'BYTEPIX') ?? (storedBitpix === 8 ? 1 : storedBitpix === 16 ? 2 : 4);
  const blockSize = zval(h, 'BLOCKSIZE') ?? 32;
  const blankKey = h.ZBLANK !== undefined ? Number(h.ZBLANK) : undefined;
  const bscale = Number(h.BSCALE ?? 1), bzero = Number(h.BZERO ?? 0);
  const rand = method.startsWith('SUBTRACTIVE') ? ditherTable() : null;
  const dither0 = Number(h.ZDITHER0 ?? 1);

  const total = dims.reduce((a, b) => a * b, 1);
  const pixels = new Float32Array(total);
  const nTiles = counts.reduce((a, b) => a * b, 1);
  for (let row = 0; row < nTiles; row++) {
    const t = [row % counts[0], Math.floor(row / counts[0]) % counts[1], Math.floor(row / (counts[0] * counts[1]))];
    const start = dims.map((_, i) => t[i] * tile[i]);
    const size = dims.map((d, i) => Math.min(tile[i], d - start[i]));
    const npix = size.reduce((a, b) => a * b, 1);

    let values: ArrayLike<number>, raw = false;
    const [len, off] = descriptor(row, data);
    if (len > 0) {
      const chunk = bytes.subarray(heap + off, heap + off + len);
      if (type === 'RICE_1') values = riceDecode(chunk, npix, blockSize, bytePix);
      else {
        let b = await gunzip(chunk);
        if (type === 'GZIP_2') b = unshuffle(b, Math.abs(storedBitpix) / 8);
        values = readBigEndian(b, storedBitpix, npix);
      }
    } else if (gzipData && descriptor(row, gzipData)[0] > 0) {
      const [glen, goff] = descriptor(row, gzipData);
      values = readBigEndian(await gunzip(bytes.subarray(heap + goff, heap + goff + glen)), zbitpix, npix);
      raw = true;
    } else throw new Error(`FITS: tile ${row + 1} has no data`);

    const blank = zblank ? cell(row, zblank) : blankKey;
    const scale = zscale ? cell(row, zscale) : Number(h.ZSCALE ?? 1);
    const zero = zzero ? cell(row, zzero) : Number(h.ZZERO ?? 0);
    let iseed = 0, nextRand = 0;
    if (rand) { iseed = (row + dither0 - 1) % N_RANDOM; nextRand = Math.floor(rand[iseed] * 500); }

    const out = new Float32Array(npix);
    for (let i = 0; i < npix; i++) {
      const v = values[i];
      if (raw) out[i] = v;
      else if (v === blank) out[i] = NaN;
      else if (!quantized) out[i] = zbitpix > 0 ? v * bscale + bzero : v;
      else if (method === 'SUBTRACTIVE_DITHER_2' && v === -2147483646) out[i] = 0;
      else out[i] = rand ? (v - rand[nextRand] + 0.5) * scale + zero : v * scale + zero;
      if (rand && ++nextRand === N_RANDOM) { iseed = (iseed + 1) % N_RANDOM; nextRand = Math.floor(rand[iseed] * 500); }
    }

    const [w, hgt, d] = [size[0], size[1], size[2] ?? 1];
    const plane = dims[0] * dims[1];
    for (let k = 0; k < d; k++) for (let j = 0; j < hgt; j++) {
      const dst = ((start[2] ?? 0) + k) * plane + (start[1] + j) * dims[0] + start[0];
      pixels.set(out.subarray((k * hgt + j) * w, (k * hgt + j + 1) * w), dst);
    }
  }
  return { dims, pixels };
}
