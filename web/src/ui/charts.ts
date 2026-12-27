// Small canvas charts that share one playhead with the picture.
let probe: HTMLElement | undefined; const known = new Map<string, string>();
/** A colour from the style sheet, resolved for the current theme. */
export function ink(name: string) { let c = known.get(name); if (!c) { if (!probe) { probe = document.createElement('i'); probe.hidden = true; document.body.append(probe); } probe.style.color = `var(--${name})`; c = getComputedStyle(probe).color; known.set(name, c); } return c; }
export function onTheme(change: () => void) { const f = () => { known.clear(); change(); }; matchMedia('(prefers-color-scheme: dark)').addEventListener('change', f); new MutationObserver(f).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); }
/** Sizes a canvas to its box and returns it ready to draw in page pixels. */
export function fit(c: HTMLCanvasElement) { const r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, W = Math.round(w * r), H = Math.round(h * r); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d')!; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return { g, w, h }; }
export const FONT = "13px Barlow, 'Segoe UI', sans-serif";

export interface Line { color: string; at: (f: number) => number; /** Last frame that has a value. */ end?: number }
export interface Plot { from: number; to: number; now: number; lines: Line[]; zero?: number; least?: number; marks?: number[]; pad?: number }
/** Draws lines over time and returns the range of values shown. */
export function plot(c: HTMLCanvasElement, p: Plot) {
  const { g, w, h } = fit(c), n = Math.max(2, Math.round(w / 1.5)), pad = p.pad ?? 5, X = (f: number) => ((f - p.from) / Math.max(1, p.to - p.from)) * w; let lo = Infinity, hi = -Infinity; if (!w) return { lo: 0, hi: 1 };
  const rows = p.lines.map((l) => { const v: number[] = []; for (let i = 0; i <= n; i++) { const f = p.from + ((p.to - p.from) * i) / n, y = l.end !== undefined && f > l.end ? NaN : l.at(f); v.push(y); if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } } return v; });
  if (p.zero !== undefined) { lo = Math.min(lo, p.zero); hi = Math.max(hi, p.zero); } if (!Number.isFinite(lo)) { lo = 0; hi = 1; } const mid = (lo + hi) / 2, span = Math.max(hi - lo, p.least ?? 1e-3); lo = Math.min(lo, mid - span / 2); hi = Math.max(hi, mid + span / 2); if (p.zero === lo + 1e-9) lo = p.zero;
  const Y = (v: number) => h - pad - ((v - lo) / (hi - lo)) * (h - 2 * pad); g.lineWidth = 1; g.strokeStyle = ink('line'); g.beginPath(); for (const v of p.zero !== undefined ? [p.zero] : [lo, hi]) { const y = Math.round(Y(v)) + 0.5; g.moveTo(0, y); g.lineTo(w, y); } for (const m of p.marks ?? []) { const x = Math.round(X(m)) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); } g.stroke();
  g.lineWidth = 2; g.lineJoin = 'round'; rows.forEach((v, k) => { g.strokeStyle = p.lines[k].color; g.beginPath(); let on = false; v.forEach((y, i) => { if (!Number.isFinite(y)) { on = false; return; } const x = (i / n) * w; if (on) g.lineTo(x, Y(y)); else g.moveTo(x, Y(y)); on = true; }); g.stroke(); });
  const x = X(p.now); if (x >= 0 && x <= w) { g.fillStyle = ink('ink'); g.fillRect(x - 0.75, 0, 1.5, h); p.lines.forEach((l) => { const y = l.end !== undefined && p.now > l.end ? NaN : l.at(p.now); if (!Number.isFinite(y)) return; g.beginPath(); g.arc(x, Y(y), 4, 0, 7); g.fillStyle = l.color; g.fill(); g.lineWidth = 2; g.strokeStyle = ink('page'); g.stroke(); }); }
  return { lo, hi };
}
/** Lets a chart be dragged to move the playhead. */
export function scrubs(c: HTMLCanvasElement, range: () => [number, number], move: (f: number) => void) { const go = (e: PointerEvent) => { const b = c.getBoundingClientRect(), [a, z] = range(); move(a + (z - a) * Math.min(1, Math.max(0, (e.clientX - b.left) / b.width))); }; c.style.cursor = 'pointer'; c.style.touchAction = 'pan-y'; c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); go(e); }); c.addEventListener('pointermove', (e) => { if (e.buttons & 1) go(e); }); }
/** The figure's own colours: relaxed, then red, orange and near white. */
export function heat(v: number) { const s = [[60, 28, 28], [143, 15, 11], [230, 48, 8], [255, 143, 13], [255, 237, 122]], at = [0, 0.2, 0.45, 0.75, 1], x = Math.min(1, Math.max(0, v)); let i = 0; while (i < 3 && x > at[i + 1]) i++; const t = (x - at[i]) / (at[i + 1] - at[i]), c = s[i].map((a, k) => (a + (s[i + 1][k] - a) * t) / 255); return `rgb(${c.map((k) => Math.round(255 * Math.pow(k, 1 / 2.2))).join(' ')})`; }
