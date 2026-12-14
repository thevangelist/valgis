import { describe, it, expect } from 'vitest';
import {
  settingsToParams, paramsToSettings, createProfile, updateProfile, renameProfile, deleteProfile, parseProfiles,
  MAX_PROFILES, MAX_NAME,
} from '../lib/astroProfile';
import type { AstroSettings, ProfileStore } from '../lib/astroProfile';

const base: AstroSettings = { kind: 'mtf', amount: 30, target: 25, shadowClip: 28, linked: true, tools: [], levels: { exposure: 0, black: 0, white: 0, gamma: 1 }, adj: {} };
const full = (n: number): ProfileStore => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, 'q']));

describe('settings in the URL', () => {
  it('round-trips every setting', () => {
    const s: AstroSettings = { ...base, kind: 'asinh', amount: 120, linked: false, tools: ['bin2', 'scnr'], levels: { exposure: 0.5, black: 0.08, white: -0.1, gamma: 0.9 }, adj: { saturation: 20, noiseReduction: 70, noiseAlgorithm: 'bilateral' } };
    expect(paramsToSettings(settingsToParams(s), base)).toEqual(s);
  });
  it('keeps base values for keys the link does not name', () => {
    const s = paramsToSettings(new URLSearchParams('strength=99'), base);
    expect(s).toEqual({ ...base, amount: 99 });
  });
  it('ignores unknown keys and bad values', () => {
    const s = paramsToSettings(new URLSearchParams('strength=abc&tools=bin2,nope&foo=1&stretch=weird&nralg=x'), base);
    expect(s).toEqual({ ...base, tools: ['bin2'] });
  });
  it('returns null when no key is recognised', () => {
    expect(paramsToSettings(new URLSearchParams('foo=1'), base)).toBeNull();
    expect(paramsToSettings(new URLSearchParams(''), base)).toBeNull();
  });
  it('does not mutate the base', () => {
    const copy = structuredClone(base);
    paramsToSettings(new URLSearchParams('black=8&tools=hot&sat=0'), base);
    expect(base).toEqual(copy);
  });
});

describe('profile store', () => {
  it('creates with a trimmed name and returns it', () => {
    const r = createProfile({}, '  Bok  ', 'a=1');
    expect(r).toEqual({ ok: true, store: { Bok: 'a=1' }, name: 'Bok' });
  });
  it('refuses empty, too long and duplicate names', () => {
    expect(createProfile({}, '   ', 'q')).toEqual({ ok: false, error: 'empty' });
    expect(createProfile({}, 'x'.repeat(MAX_NAME + 1), 'q')).toEqual({ ok: false, error: 'too long' });
    expect(createProfile({ Bok: 'q' }, 'Bok ', 'q')).toEqual({ ok: false, error: 'exists' });
  });
  it(`stops at ${MAX_PROFILES}`, () => {
    expect(createProfile(full(MAX_PROFILES - 1), 'last', 'q').ok).toBe(true);
    expect(createProfile(full(MAX_PROFILES), 'one more', 'q')).toEqual({ ok: false, error: 'limit' });
  });
  it('updates only an existing profile', () => {
    expect(updateProfile({ Bok: 'a' }, 'Bok', 'b')).toEqual({ ok: true, store: { Bok: 'b' }, name: 'Bok' });
    expect(updateProfile({}, 'Bok', 'b')).toEqual({ ok: false, error: 'missing' });
  });
  it('renames in place, keeping order and settings', () => {
    const r = renameProfile({ a: '1', b: '2', c: '3' }, 'b', ' B2 ');
    expect(r.ok && Object.entries(r.store)).toEqual([['a', '1'], ['B2', '2'], ['c', '3']]);
  });
  it('rename to the same name is a no-op, to a taken or empty name fails', () => {
    expect(renameProfile({ a: '1' }, 'a', 'a ')).toEqual({ ok: true, store: { a: '1' }, name: 'a' });
    expect(renameProfile({ a: '1', b: '2' }, 'a', 'b')).toEqual({ ok: false, error: 'exists' });
    expect(renameProfile({ a: '1' }, 'a', '')).toEqual({ ok: false, error: 'empty' });
    expect(renameProfile({}, 'a', 'b')).toEqual({ ok: false, error: 'missing' });
  });
  it('rename works at the profile limit', () => {
    expect(renameProfile(full(MAX_PROFILES), 'p0', 'new').ok).toBe(true);
  });
  it('deletes and does not touch the input', () => {
    const s = { a: '1', b: '2' };
    expect(deleteProfile(s, 'a')).toEqual({ ok: true, store: { b: '2' } });
    expect(s).toEqual({ a: '1', b: '2' });
    expect(deleteProfile(s, 'x')).toEqual({ ok: false, error: 'missing' });
  });
});

describe('stored profiles', () => {
  it('reads what was saved', () => {
    expect(parseProfiles(JSON.stringify({ Bok: 'a=1' }))).toEqual({ Bok: 'a=1' });
  });
  it('survives missing, corrupt or foreign data', () => {
    expect(parseProfiles(null)).toEqual({});
    expect(parseProfiles('{not json')).toEqual({});
    expect(parseProfiles('[1,2]')).toEqual({});
    expect(parseProfiles('"x"')).toEqual({});
    expect(parseProfiles(JSON.stringify({ ok: 'q', num: 3, obj: {}, ' ': 'q', [`${'x'.repeat(MAX_NAME + 1)}`]: 'q' }))).toEqual({ ok: 'q' });
  });
  it(`keeps at most ${MAX_PROFILES}`, () => {
    expect(Object.keys(parseProfiles(JSON.stringify(full(MAX_PROFILES + 5))))).toHaveLength(MAX_PROFILES);
  });
});
