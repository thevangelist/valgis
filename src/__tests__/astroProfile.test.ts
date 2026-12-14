import { describe, it, expect } from 'vitest';
import { settingsToParams, paramsToSettings, BUILTIN_PROFILES } from '../lib/astroProfile';
import type { AstroSettings } from '../lib/astroProfile';

const base: AstroSettings = { kind: 'mtf', amount: 30, target: 25, shadowClip: 28, linked: true, tools: [], levels: { exposure: 0, black: 0, white: 0, gamma: 1 }, adj: {} };

describe('astro profile params', () => {
  it('round-trips every setting', () => {
    const s: AstroSettings = { ...base, kind: 'asinh', amount: 120, tools: ['bin2', 'scnr'], levels: { exposure: 0.5, black: 0.08, white: -0.1, gamma: 0.9 }, adj: { saturation: 20, noiseReduction: 70, noiseAlgorithm: 'bilateral' } };
    expect(paramsToSettings(settingsToParams(s), base)).toEqual(s);
  });
  it('ignores unknown keys and bad values, keeps the rest of base', () => {
    const s = paramsToSettings(new URLSearchParams('strength=abc&tools=bin2,nope&foo=1&stretch=weird'), base);
    expect(s?.amount).toBe(30);
    expect(s?.tools).toEqual(['bin2']);
    expect(s?.kind).toBe('mtf');
  });
  it('returns null when no key is recognised', () => {
    expect(paramsToSettings(new URLSearchParams('foo=1'), base)).toBeNull();
  });
  it('built-in profiles parse', () => {
    for (const q of Object.values(BUILTIN_PROFILES)) expect(paramsToSettings(new URLSearchParams(q), base)).not.toBeNull();
  });
});
