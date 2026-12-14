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

// Starting points per target type. Only 'Faint comet' has been checked on real data so far; the rest are first guesses.
export const BUILTIN_PROFILES: Record<string, string> = {
  'Faint comet': 'stretch=asinh&strength=120&target=12&clip=15&black=8&gamma=90&linked=1&tools=bin2,hot,background,neutralize,scnr&contrast=110&sat=20&highlights=15&clarity=12&dehaze=5&nr=70&nralg=median',
  'Bright comet': 'stretch=asinh&strength=40&target=20&clip=28&black=2&gamma=100&linked=1&tools=hot,background,neutralize&sat=100&highlights=30&clarity=10&nr=20&nralg=bilateral',
  'Galaxy or nebula': 'stretch=mtf&target=25&clip=28&linked=1&tools=hot,background,neutralize,scnr&sat=120&clarity=15&nr=30&nralg=bilateral',
  'Narrowband mono': 'stretch=log&strength=60&target=20&clip=20&linked=1&tools=hot,rows,background&contrast=115&nr=40&nralg=median',
  'Star field': 'stretch=asinh&strength=20&target=15&clip=30&linked=1&tools=hot,background,neutralize&sat=130&highlights=20&nr=15&nralg=bilateral',
  'Single short frame': 'stretch=mtf&target=40&clip=15&linked=1&tools=bin2,hot,columns,rows,background&nr=50&nralg=median',
};
export const MAX_PROFILES = 12;

const KEY = 'valgis-astro-profiles';
export function loadProfiles(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string>; } catch { return {}; }
}
export function saveProfiles(p: Record<string, string>): void { localStorage.setItem(KEY, JSON.stringify(p)); }
