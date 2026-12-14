import { describe, it, expect, vi } from 'vitest';
vi.mock('heic2any', () => ({ default: () => {} }));
vi.mock('libraw-wasm', () => ({ default: class {} }));
import { rgbPlanes } from '../lib/decode';

describe('rgbPlanes', () => {
  it('splits interleaved 16-bit RGB into planes at full range', () => {
    const data = Uint16Array.from([0, 1000, 65535, 40000, 2, 3]);
    expect(rgbPlanes({ width: 2, height: 1, data }).map(p => Array.from(p))).toEqual([[0, 40000], [1000, 2], [65535, 3]]);
  });
});
