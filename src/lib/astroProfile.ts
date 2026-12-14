import { DEFAULT_ADJUSTMENTS } from '../hooks/useAdjustments';
import type { Adjustments } from '../hooks/useAdjustments';
import { NEUTRAL_LEVELS } from './stretch';
import type { Levels, StretchKind } from './stretch';

export const LINEAR_TOOLS = ['bin2', 'bin4', 'rows', 'columns', 'hot', 'background', 'neutralize', 'scnr'] as const;
export type LinearTool = typeof LINEAR_TOOLS[number];

export interface AstroSettings {
  kind: StretchKind; amount: number; target: number; shadowClip: number; linked: boolean;
  tools: LinearTool[]; levels: Levels; adj: Partial<Adjustments>;
}

// Short URL keys; percent and ×0.1 / ×0.01 scales match the sliders, so a link reads like the panel.
// Each value is rounded and clamped to its slider's range, so a hand-typed link cannot invert the stretch.
type Num = [key: string, min: number, max: number, get: (s: AstroSettings) => number, put: (s: AstroSettings, v: number) => void];
const NUM: Num[] = [
  ['strength', 1, 500, s => s.amount, (s, v) => { s.amount = v; }],
  ['target', 5, 60, s => s.target, (s, v) => { s.target = v; }],
  ['clip', 0, 50, s => s.shadowClip, (s, v) => { s.shadowClip = v; }],
  ['ev', -50, 50, s => Math.round(s.levels.exposure * 10), (s, v) => { s.levels.exposure = v / 10; }],
  ['black', -50, 50, s => Math.round(s.levels.black * 100), (s, v) => { s.levels.black = v / 100; }],
  ['white', -90, 50, s => Math.round(s.levels.white * 100), (s, v) => { s.levels.white = v / 100; }],
  ['gamma', 20, 300, s => Math.round(s.levels.gamma * 100), (s, v) => { s.levels.gamma = v / 100; }],
];
const ADJ: [key: string, field: keyof Adjustments, max: number][] = [
  ['brightness', 'brightness', 200], ['contrast', 'contrast', 200], ['sat', 'saturation', 200],
  ['shadows', 'shadowRecovery', 100], ['highlights', 'highlightRecovery', 100], ['clarity', 'clarity', 100], ['dehaze', 'dehaze', 100],
  ['nr', 'noiseReduction', 100], ['sharpen', 'sharpening', 100],
];
const CHOICES: [key: string, field: 'noiseAlgorithm' | 'sharpenAlgorithm', values: readonly string[]][] = [
  ['nralg', 'noiseAlgorithm', ['median', 'gaussian', 'bilateral']],
  ['shalg', 'sharpenAlgorithm', ['unsharp', 'highpass', 'laplacian']],
];
const KINDS: StretchKind[] = ['linear', 'mtf', 'asinh', 'log'];
export const SETTINGS_KEYS = ['stretch', 'linked', 'tools', ...NUM.map(n => n[0]), ...ADJ.map(a => a[0]), ...CHOICES.map(c => c[0])];

// The part of the shared adjustments a profile carries.
export const profileAdj = (a: Adjustments): Partial<Adjustments> => ({
  brightness: a.brightness, contrast: a.contrast, saturation: a.saturation, shadowRecovery: a.shadowRecovery,
  highlightRecovery: a.highlightRecovery, clarity: a.clarity, dehaze: a.dehaze, noiseReduction: a.noiseReduction,
  noiseAlgorithm: a.noiseAlgorithm, sharpening: a.sharpening, sharpenAlgorithm: a.sharpenAlgorithm,
});

export const DEFAULT_SETTINGS: AstroSettings = {
  kind: 'mtf', amount: 30, target: 25, shadowClip: 28, linked: true, tools: [], levels: NEUTRAL_LEVELS, adj: profileAdj(DEFAULT_ADJUSTMENTS),
};

export function settingsToParams(s: AstroSettings): URLSearchParams {
  const p = new URLSearchParams();
  p.set('stretch', s.kind);
  for (const [k, , , get] of NUM) p.set(k, String(get(s)));
  p.set('linked', s.linked ? '1' : '0');
  p.set('tools', s.tools.join(','));
  for (const [k, a] of ADJ) if (s.adj[a] !== undefined) p.set(k, String(s.adj[a]));
  for (const [k, a] of CHOICES) if (s.adj[a]) p.set(k, String(s.adj[a]));
  return p;
}

// Unknown or malformed keys are ignored, so a hand-typed link can set only what it names.
export function paramsToSettings(p: URLSearchParams, base: AstroSettings = DEFAULT_SETTINGS): AstroSettings | null {
  const s: AstroSettings = { ...base, levels: { ...base.levels }, adj: { ...base.adj }, tools: [...base.tools] };
  let hit = false;
  const num = (k: string, min: number, max: number) => {
    const v = p.get(k);
    return v !== null && v.trim() !== '' && Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : null;
  };
  const kind = p.get('stretch') as StretchKind | null;
  if (kind && KINDS.includes(kind)) { s.kind = kind; hit = true; }
  for (const [k, min, max, , put] of NUM) { const v = num(k, min, max); if (v !== null) { put(s, v); hit = true; } }
  if (p.has('linked')) { s.linked = p.get('linked') !== '0'; hit = true; }
  if (p.has('tools')) { s.tools = (p.get('tools') ?? '').split(',').filter((t): t is LinearTool => (LINEAR_TOOLS as readonly string[]).includes(t)); hit = true; }
  for (const [k, a, max] of ADJ) { const v = num(k, 0, max); if (v !== null) { (s.adj as Record<string, unknown>)[a] = v; hit = true; } }
  for (const [k, a, values] of CHOICES) { const v = p.get(k); if (v && values.includes(v)) { (s.adj as Record<string, unknown>)[a] = v; hit = true; } }
  return hit ? s : null;
}

// One canonical string per look, so a stored profile and the live settings compare equal however they were written.
export const normalizeQuery = (q: string): string => settingsToParams(paramsToSettings(new URLSearchParams(q)) ?? DEFAULT_SETTINGS).toString();
export const isDefault = (s: AstroSettings): boolean => settingsToParams(s).toString() === settingsToParams(DEFAULT_SETTINGS).toString();

// Writes the settings into a search string and keeps any parameters that are not ours; null removes ours.
export function withSettings(search: string, s: AstroSettings | null): string {
  const p = new URLSearchParams(search);
  for (const k of SETTINGS_KEYS) p.delete(k);
  if (s) settingsToParams(s).forEach((v, k) => p.set(k, v));
  const out = p.toString();
  return out ? `?${out}` : '';
}

export const MAX_PROFILES = 12;
export const MAX_NAME = 40;

// Name → settings query. Insertion order is the display order.
export type ProfileStore = Record<string, string>;
export type ProfileError = 'empty' | 'too long' | 'exists' | 'limit' | 'missing';
export type ProfileResult = { ok: true; store: ProfileStore; name?: string } | { ok: false; error: ProfileError };

const has = (store: ProfileStore, name: string) => Object.prototype.hasOwnProperty.call(store, name);

const checkName = (store: ProfileStore, raw: string): ProfileError | string => {
  const name = raw.trim();
  if (!name) return 'empty';
  if (name.length > MAX_NAME) return 'too long';
  if (has(store, name)) return 'exists';
  return name;
};
const isError = (v: string): v is ProfileError => ['empty', 'too long', 'exists', 'limit', 'missing'].includes(v);

export function createProfile(store: ProfileStore, rawName: string, query: string): ProfileResult {
  if (Object.keys(store).length >= MAX_PROFILES) return { ok: false, error: 'limit' };
  const name = checkName(store, rawName);
  return isError(name) ? { ok: false, error: name } : { ok: true, store: { ...store, [name]: query }, name };
}

export function updateProfile(store: ProfileStore, name: string, query: string): ProfileResult {
  return has(store, name) ? { ok: true, store: { ...store, [name]: query }, name } : { ok: false, error: 'missing' };
}

export function renameProfile(store: ProfileStore, from: string, rawTo: string): ProfileResult {
  if (!has(store, from)) return { ok: false, error: 'missing' };
  if (rawTo.trim() === from) return { ok: true, store, name: from };
  const to = checkName(store, rawTo);
  if (isError(to)) return { ok: false, error: to };
  return { ok: true, store: Object.fromEntries(Object.entries(store).map(([k, v]) => [k === from ? to : k, v])), name: to };
}

export function deleteProfile(store: ProfileStore, name: string): ProfileResult {
  if (!has(store, name)) return { ok: false, error: 'missing' };
  const next = { ...store }; delete next[name];
  return { ok: true, store: next };
}

// Hand-edited or older storage: keep only string entries with valid names, at most MAX_PROFILES.
export function parseProfiles(json: string | null): ProfileStore {
  try {
    const raw: unknown = JSON.parse(json ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const ok = Object.entries(raw).filter(([k, v]) => typeof v === 'string' && k.trim() && k.length <= MAX_NAME);
    return Object.fromEntries(ok.slice(0, MAX_PROFILES)) as ProfileStore;
  } catch { return {}; }
}

const KEY = 'valgis-astro-profiles';
export function loadProfiles(): ProfileStore {
  try { return parseProfiles(localStorage.getItem(KEY)); } catch { return {}; }
}
export const hasProfile = has;
export function saveProfiles(p: ProfileStore): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}
