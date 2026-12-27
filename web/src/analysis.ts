// Reads a finished run: finds each turn or trick, and the moments inside it that matter.
import type { Run, Skill } from './engine';

export interface Layout { at: Record<string, number>; stride: number; effort: number; muscles: string[] }
/** Named access to the numbers of one run. */
export class Reader {
  readonly n: number; readonly K: number;
  constructor(readonly s: Layout, readonly run: Run) { this.n = run.frames; this.K = s.muscles.length; }
  v(name: string, f: number) { return this.run.data[this.clamp(f) * this.s.stride + this.s.at[name]]; }
  clamp(f: number) { return Math.max(0, Math.min(this.n - 1, Math.round(f))); }
  /** Muscle work, 0 to 1. Side 0 is left. */
  level(m: number, side: number, f: number) { return this.run.effort[this.clamp(f) * this.s.effort + side * this.K + m]; }
  /** Above 0 shortening, below 0 being stretched. */
  rate(m: number, side: number, f: number) { return this.run.effort[this.clamp(f) * this.s.effort + (2 + side) * this.K + m]; }
  brace(f: number) { return this.run.effort[this.clamp(f) * this.s.effort + this.s.effort - 1]; }
  /** Frame of the largest value of `of` between two frames. */
  most(from: number, to: number, of: (f: number) => number) { let best = this.clamp(from), top = -Infinity; for (let f = this.clamp(from), e = this.clamp(to); f <= e; f++) { const x = of(f); if (x > top) { top = x; best = f; } } return best; }
  first(from: number, to: number, ok: (f: number) => boolean) { for (let f = this.clamp(from), e = this.clamp(to); f <= e; f++) if (ok(f)) return f; return -1; }
  mean(from: number, to: number, of: (f: number) => number) { let s = 0, n = 0; for (let f = this.clamp(from), e = this.clamp(to); f <= e; f++) { s += of(f); n++; } return n ? s / n : 0; }
  /** Share of body weight carried by the left and right foot. */
  feet(f: number): [number, number] { const load = this.v('contact', f) > 0.5 ? this.v('load', f) : 0, out = this.v('outside', f) * load; return this.v('lean', f) > 0 ? [out, load - out] : [load - out, out]; }
}

export interface Cycle { from: number; to: number; side: number }
/** Every complete turn of a run, from one change of edges to the next. Side 1 turns right, with the left foot outside. */
export function turns(r: Reader): Cycle[] {
  const out: Cycle[] = []; let side = 0, from = -1, zero = 0, prev = 0;
  for (let f = 0; f < r.n; f++) {
    const e = r.v('edge', f), s = Math.sign(e); if (s !== prev) { zero = f; prev = s; }
    // Only a tip that lasts and grows counts; a wobble across flat does not.
    if (s === side || Math.abs(e) < 0.2 || f - zero < 12) continue;
    if (from >= 0 && zero - from > 30) out.push({ from, to: zero, side }); if (from < 0 || zero - from > 30) from = zero; side = s;
  }
  return out;
}
/** The turn that shows the run best: a typical one from the middle. */
export function typical(r: Reader): Cycle {
  const all = turns(r), mid = all.slice(Math.min(2, Math.max(0, all.length - 1)), Math.max(1, all.length - 1)); if (!mid.length) return all[0] ?? { from: 0, to: r.n - 1, side: 1 };
  const d = mid.map((c) => c.to - c.from).sort((a, b) => a - b)[mid.length >> 1], load = (c: Cycle) => r.v('load', r.most(c.from, c.to, (f) => r.v('load', f))), l = mid.map(load).sort((a, b) => a - b)[mid.length >> 1];
  return mid.map((c, i) => [Math.abs(c.to - c.from - d) / d + Math.abs(load(c) - l) * 0.4 + Math.abs(i / mid.length - 0.5) * 0.2, c] as const).sort((a, b) => a[0] - b[0])[0][1];
}
/** How far the skis themselves point across the hill in the last part of each turn, in degrees. Pivoted skis point further round than the skier travels. */
export function across(r: Reader): number {
  const all = turns(r).map((c) => { let most = 0; for (let f = c.from + ((c.to - c.from) >> 1); f <= c.to; f++) most = Math.max(most, c.side * (r.v('heading', f) + r.v('slip', f))); return (most * 180) / Math.PI; }).sort((a, b) => a - b);
  return all.length ? all[all.length >> 1] : 0;
}
/** Longest time off the snow, or null. */
export function flight(r: Reader): Cycle | null {
  let best: Cycle | null = null, from = -1; for (let f = 0; f < r.n; f++) { const up = r.v('contact', f) < 0.5; if (up && from < 0) from = f; if ((!up || f === r.n - 1) && from >= 0) { if (!best || f - from > best.to - best.from) best = { from, to: f, side: 0 }; from = -1; } }
  return best && best.to - best.from > 12 ? best : null;
}
/** Time on the box, or null. */
export function slide(r: Reader): Cycle | null { const a = r.first(0, r.n, (f) => r.v('box', f) > 0.5); if (a < 0) return null; let b = a; for (let f = a; f < r.n; f++) if (r.v('box', f) > 0.5) b = f; return { from: a, to: b, side: 0 }; }

/** Points in a run that mean the same thing in another run, so two can be shown at the same moment. */
export function beats(r: Reader, skill: Skill): number[] {
  if (skill === 'jump' || skill === 'spin') { const a = flight(r); return a ? [0, a.from, a.to, r.n - 1] : [0, r.n - 1]; }
  if (skill === 'box') { const s = slide(r); return s ? [0, s.from, s.to, r.n - 1] : [0, r.n - 1]; }
  const t = turns(r); return t.length ? [0, ...t.map((c) => c.from), t[t.length - 1].to, r.n - 1] : [0, r.n - 1];
}
/** Moves a frame of one run to the matching frame of another. */
export function matched(a: number[], b: number[], f: number) {
  let i = 0; while (i < a.length - 2 && f >= a[i + 1]) i++;
  // The runs may differ in how many turns they make.
  if (i >= b.length - 1) return b[b.length - 1]; const last = i === a.length - 2 || i === b.length - 2, t = Math.max(0, (f - a[i]) / Math.max(1, a[i + 1] - a[i]));
  if (last && a.length !== b.length) return Math.min(b[b.length - 1], b[i] + (f - a[i])); return b[i] + (b[i + 1] - b[i]) * Math.min(1, t);
}
export const same = (skill: Skill, a: Reader, b: Reader) => { const x = beats(a, skill), y = beats(b, skill); return (f: number) => matched(x, y, f); };
