// What the person has set, kept in the browser when it allows that.
import { DEFAULT_BODY, DEFAULT_GEAR, type Hill, type Num } from './engine';
import type { Quality, Weather } from './scene/world';
import type { PictureSize } from './sharpness';

export interface Settings { body: Num; gear: Num; pounds: boolean; spin: -1 | 1; box: -1 | 1; quality: Quality | 'auto'; size: PictureSize; told: boolean; stops: boolean; aids: { line: boolean; eyes: boolean; push: boolean } }
export interface SavedHill { id: string; hill: Hill; weather?: Weather; challenge?: Challenge }
export interface Challenge { topic: string; note: string; time?: number }

// A profile.json next to this app's package.json sets your own size and skis. It stays out of the repository.
const own = Object.values(import.meta.glob('../profile.json', { eager: true, import: 'default' }))[0] as Partial<Settings> | undefined;
const base = (): Settings => ({ pounds: false, spin: -1, box: -1, quality: 'auto', size: 'auto', told: false, stops: false, ...own, body: { ...DEFAULT_BODY, ...own?.body }, gear: { ...DEFAULT_GEAR, ...own?.gear }, aids: { line: true, eyes: false, push: false } });

function read<T>(key: string): T | null { try { const t = localStorage.getItem(`ski-coach.${key}`); return t ? JSON.parse(t, revive) : null; } catch { return null; } }
function write(key: string, value: unknown) { try { localStorage.setItem(`ski-coach.${key}`, JSON.stringify(value, pack)); return true; } catch { return false; } }

/** Heights and edits are stored as short numbers in text: millimetres would be finer than any real survey. */
function pack(_: string, v: unknown) { if (!(v instanceof Float32Array)) return v; let top = 1e-6; for (const x of v) top = Math.max(top, Math.abs(x)); const s = new Int16Array(v.length); v.forEach((x, i) => (s[i] = Math.round((x / top) * 32767))); const b = new Uint8Array(s.buffer); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return { top, f32: btoa(t) }; }
function revive(_: string, v: any) { if (!v || typeof v !== 'object' || typeof v.f32 !== 'string' || typeof v.top !== 'number') return v; const t = atob(v.f32), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return Float32Array.from(new Int16Array(b.buffer), (x) => (x / 32767) * v.top); }
export const hillToText = (h: SavedHill) => JSON.stringify({ kind: 'ski-coach-slope', ...h }, pack);
export function hillFromText(text: string): SavedHill {
  const o = JSON.parse(text, revive); if (o?.kind !== 'ski-coach-slope' || typeof o.hill?.spec !== 'object') throw new Error('This file is not a slope saved from here.');
  const h = o.hill, n = h.heights; for (const v of Object.values(h.spec)) if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('The numbers in this slope are damaged.');
  if (h.spec.width > 200 || h.spec.length > 600 || h.spec.cell < 0.1 || (n && !(n.z instanceof Float32Array && n.z.length === n.w * n.l))) throw new Error('This slope is too large or damaged.');
  return { id: crypto.randomUUID(), hill: { ...h, name: String(h.name ?? 'Slope').slice(0, 60) }, weather: o.weather, challenge: o.challenge };
}

export const settings: Settings = (() => { const s = read<Partial<Settings>>('settings'), b = base(); return { ...b, ...s, body: { ...b.body, ...s?.body }, gear: { ...b.gear, ...s?.gear }, aids: { ...b.aids, ...s?.aids } }; })();
export const saveSettings = () => write('settings', settings);
export const resetSettings = () => { Object.assign(settings, base()); saveSettings(); };
export const saved: SavedHill[] = read<SavedHill[]>('hills') ?? [];
export const saveHills = () => write('hills', saved);
export const best = read<Record<string, number>>('best') ?? {};
export const saveBest = () => write('best', best);
