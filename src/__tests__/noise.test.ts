import { describe, it, expect } from 'vitest';
import { _test } from '../worker/imageProcessor';

function reference(data: Uint8ClampedArray, width: number, height: number, algorithm: string, strength: number) {
  const temp = new Uint8ClampedArray(data);
  const radius = Math.max(1, Math.min(3, Math.floor(strength / 33)));
  const mix = strength / 100;
  for (let y = radius; y < height - radius; y++) for (let x = radius; x < width - radius; x++) {
    const idx = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) {
      const orig = temp[idx + c];
      let filtered = orig;
      if (algorithm === 'median') {
        const vals: number[] = [];
        for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) vals.push(temp[((y+dy)*width+(x+dx))*4+c]);
        vals.sort((a, b) => a - b);
        filtered = vals[vals.length >> 1];
      } else {
        let sum = 0, w = 0;
        for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
          const v = temp[((y+dy)*width+(x+dx))*4+c];
          const wt = Math.exp(-(dx*dx+dy*dy) / (2*radius*radius)) * (algorithm === 'bilateral' ? Math.exp(-((v-orig)**2) / 5000) : 1);
          sum += v * wt; w += wt;
        }
        filtered = sum / w;
      }
      data[idx + c] = Math.round(orig + (filtered - orig) * mix);
    }
  }
}

describe('noise reduction', () => {
  const W = 23, H = 17;
  let seed = 3;
  const src = Uint8ClampedArray.from({ length: W * H * 4 }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed >>> 24; });
  for (const algorithm of ['median', 'gaussian', 'bilateral'] as const)
    for (const strength of [20, 50, 100]) {
      it(`${algorithm} at ${strength} matches the per-pixel reference within one level`, () => {
        const want = new Uint8ClampedArray(src), got = new Uint8ClampedArray(src);
        reference(want, W, H, algorithm, strength);
        _test.applyNoiseReduction(got, W, H, algorithm, strength);
        const worst = got.reduce((m, v, i) => Math.max(m, Math.abs(v - want[i])), 0);
        expect(worst).toBeLessThanOrEqual(algorithm === 'median' ? 0 : 1);
      });
    }
});
