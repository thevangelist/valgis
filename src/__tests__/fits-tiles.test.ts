import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFits, readFits } from '../lib/fits';

const load = (n: string) => {
  const b = readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const W = 8, H = 6;
const base = (x: number, y: number) => x * 1000 + (H - 1 - y) * 100;
const expectPlane = (plane: Float32Array, f: (x: number, y: number) => number, digits = 3) => {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(plane[y * W + x]).toBeCloseTo(f(x, y), digits);
};

describe('tile-compressed FITS', () => {
  it('RICE_1 uint16 keeps BZERO and the header, drops the table cards', async () => {
    const img = await readFits(load('rice-u16.fits.fz'));
    expect([img.width, img.height, img.channels.length]).toEqual([W, H, 1]);
    expectPlane(img.channels[0], (x, y) => 30000 + base(x, y));
    expect(img.header.OBJECT).toBe('M33');
    expect(img.header.BITPIX).toBe('16');
    expect(Object.keys(img.header).filter(k => /^(Z|TFORM|TTYPE)/.test(k))).toEqual([]);
  });
  it('RICE_1 int32 in one-row tiles', async () => {
    expectPlane((await readFits(load('rice-i32.fits.fz'))).channels[0], (x, y) => base(x, y) * 100000);
  });
  it('RICE_1 uint8', async () => {
    expectPlane((await readFits(load('rice-u8.fits.fz'))).channels[0], (x, y) => base(x, y) % 256);
  });
  it('RICE_1 cube with tiles spanning planes', async () => {
    const img = await readFits(load('rice-cube.fits.fz'));
    expect(img.channels.length).toBe(3);
    img.channels.forEach((p, c) => expectPlane(p, (x, y) => base(x, y) + c));
  });
  it('GZIP_1 float32 and GZIP_2 float64, lossless', async () => {
    expectPlane((await readFits(load('gzip1-f32.fits.fz'))).channels[0], (x, y) => base(x, y) / 7);
    expectPlane((await readFits(load('gzip2-f64.fits.fz'))).channels[0], (x, y) => base(x, y) / 7, 4);
  });
  for (const name of ['quant-dither1', 'quant-dither2', 'quant-nodither']) {
    it(`${name} matches astropy to float32 rounding`, async () => {
      const got = (await readFits(load(`${name}.fits.fz`))).channels[0];
      const want = parseFits(load(`${name}.expected.fits`)).channels[0];
      want.forEach((v, i) => Number.isNaN(v) ? expect(got[i]).toBeNaN() : expect(Math.abs(got[i] - v)).toBeLessThanOrEqual(Math.abs(v) * 2 ** -22));
    });
  }
  for (const name of ['rice-noise-i32', 'rice-noise-i16', 'rice-noise-u8']) {
    it(`${name}: incompressible tiles take the raw-bits path`, async () => {
      const got = (await readFits(load(`${name}.fits.fz`))).channels[0];
      expect(Array.from(got)).toEqual(Array.from(parseFits(load(`${name}.expected.fits`)).channels[0]));
    });
  }
  it('uncompressed files still open through readFits', async () => {
    expectPlane((await readFits(load('int16.fits'))).channels[0], base);
  });
  it('parseFits points compressed input at readFits', () => {
    expect(() => parseFits(load('rice-u16.fits.fz'))).toThrow(/readFits/);
  });
});
