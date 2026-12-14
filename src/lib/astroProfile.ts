import type { Adjustments } from '../hooks/useAdjustments';
import type { Levels, StretchKind } from './stretch';

export const LINEAR_TOOLS = ['bin2', 'bin4', 'rows', 'columns', 'hot', 'background', 'neutralize', 'scnr'] as const;
export type LinearTool = typeof LINEAR_TOOLS[number];

export interface AstroSettings {
  kind: StretchKind; amount: number; target: number; shadowClip: number; linked: boolean;
  tools: LinearTool[]; levels: Levels; adj: Partial<Adjustments>;
}

// Short URL keys; percent and ×0.1 / ×0.01 scales match the sliders, so a link reads like the panel.
const NUM: [string, (s: AstroSettings) => number, (s: AstroSettings, v: number) => void][] = [
  ['strength', s => s.amount, (s, v) => { s.amount = v; }],
  ['target', s => s.target, (s, v) => { s.target = v; }],
  ['clip', s => s.shadowClip, (s, v) => { s.shadowClip = v; }],
  ['ev', s => Math.round(s.levels.exposure * 10), (s, v) => { s.levels.exposure = v / 10; }],
  ['black', s => Math.round(s.levels.black * 100), (s, v) => { s.levels.black = v / 100; }],
  ['white', s => Math.round(s.levels.white * 100), (s, v) => { s.levels.white = v / 100; }],
  ['gamma', s => Math.round(s.levels.gamma * 100), (s, v) => { s.levels.gamma = v / 100; }],
];
const ADJ: [string, keyof Adjustments][] = [
  ['brightness', 'brightness'], ['contrast', 'contrast'], ['sat', 'saturation'],
  ['shadows', 'shadowRecovery'], ['highlights', 'highlightRecovery'], ['clarity', 'clarity'], ['dehaze', 'dehaze'],
  ['nr', 'noiseReduction'], ['sharpen', 'sharpening'],
];
const NOISE = ['median', 'gaussian', 'bilateral'] as const;
const KINDS: StretchKind[] = ['linear', 'mtf', 'asinh', 'log'];

export function settingsToParams(s: AstroSettings): URLSearchParams {
  const p = new URLSearchParams();
  p.set('stretch', s.kind);
  for (const [k, get] of NUM) p.set(k, String(get(s)));
  p.set('linked', s.linked ? '1' : '0');
  p.set('tools', s.tools.join(','));
  for (const [k, a] of ADJ) if (s.adj[a] !== undefined) p.set(k, String(s.adj[a]));
  if (s.adj.noiseAlgorithm) p.set('nralg', s.adj.noiseAlgorithm);
  return p;
}

// Unknown or malformed keys are ignored, so a hand-typed link can set only what it names.
export function paramsToSettings(p: URLSearchParams, base: AstroSettings): AstroSettings | null {
  const s: AstroSettings = { ...base, levels: { ...base.levels }, adj: { ...base.adj }, tools: [...base.tools] };
  let hit = false;
  const num = (k: string) => { const v = p.get(k); return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null; };
  const kind = p.get('stretch') as StretchKind | null;
  if (kind && KINDS.includes(kind)) { s.kind = kind; hit = true; }
  for (const [k, , put] of NUM) { const v = num(k); if (v !== null) { put(s, v); hit = true; } }
  if (p.has('linked')) { s.linked = p.get('linked') !== '0'; hit = true; }
  if (p.has('tools')) { s.tools = (p.get('tools') ?? '').split(',').filter((t): t is LinearTool => (LINEAR_TOOLS as readonly string[]).includes(t)); hit = true; }
  for (const [k, a] of ADJ) { const v = num(k); if (v !== null) { (s.adj as Record<string, unknown>)[a] = v; hit = true; } }
  const alg = p.get('nralg');
  if (alg && (NOISE as readonly string[]).includes(alg)) { s.adj.noiseAlgorithm = alg as Adjustments['noiseAlgorithm']; hit = true; }
  return hit ? s : null;
}

export const MAX_PROFILES = 12;
export const MAX_NAME = 40;

// Name → settings query. Insertion order is the display order.
export type ProfileStore = Record<string, string>;
export type ProfileError = 'empty' | 'too long' | 'exists' | 'limit' | 'missing';
export type ProfileResult = { ok: true; store: ProfileStore; name?: string } | { ok: false; error: ProfileError };

const checkName = (store: ProfileStore, raw: string): ProfileError | string => {
  const name = raw.trim();
  if (!name) return 'empty';
  if (name.length > MAX_NAME) return 'too long';
  if (name in store) return 'exists';
  return name;
};
const isError = (v: string): v is ProfileError => ['empty', 'too long', 'exists', 'limit', 'missing'].includes(v);

export function createProfile(store: ProfileStore, rawName: string, query: string): ProfileResult {
  if (Object.keys(store).length >= MAX_PROFILES) return { ok: false, error: 'limit' };
  const name = checkName(store, rawName);
  return isError(name) ? { ok: false, error: name } : { ok: true, store: { ...store, [name]: query }, name };
}

export function updateProfile(store: ProfileStore, name: string, query: string): ProfileResult {
  return name in store ? { ok: true, store: { ...store, [name]: query }, name } : { ok: false, error: 'missing' };
}

export function renameProfile(store: ProfileStore, from: string, rawTo: string): ProfileResult {
  if (!(from in store)) return { ok: false, error: 'missing' };
  if (rawTo.trim() === from) return { ok: true, store, name: from };
  const to = checkName(store, rawTo);
  if (isError(to)) return { ok: false, error: to };
  return { ok: true, store: Object.fromEntries(Object.entries(store).map(([k, v]) => [k === from ? to : k, v])), name: to };
}

export function deleteProfile(store: ProfileStore, name: string): ProfileResult {
  if (!(name in store)) return { ok: false, error: 'missing' };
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
export const loadProfiles = (): ProfileStore => parseProfiles(localStorage.getItem(KEY));
export function saveProfiles(p: ProfileStore): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}
