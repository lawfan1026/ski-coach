// The panel that shows what the body is doing: muscles, feet, order of movement, numbers.
import type { Matrix4 } from 'three/webgpu';
import type { Reader } from '../analysis';
import { FAMILY, FAMILY_NAME } from '../coach';
import { DOES, GROUPS, MUSCLES, levelWord } from '../text/muscles';
import { FONT, fit, heat, ink, plot, scrubs, type Line } from './charts';
import { button, choice, fill, h } from './dom';
import { Figure, type Layers } from './figure';

export type Who = 'fix' | 'mistake';
/** One moment of one skier, with the other skier's matching moment when two are compared. */
export interface Moment { reader: Reader; frame: number; bones: Matrix4[]; scale: number; total: number; other?: { reader: Reader; frame: number } | null }
/** The stretch of time the charts cover. */
export interface Span { from: number; to: number; zero: number; best: Reader; wrong: Reader | null; match: (f: number) => number; now: number }
const LEG = 20, pct = (v: number) => `${Math.round(v * 100)}%`, state = (r: number) => (r > 0.18 ? 'shortening' : r < -0.18 ? 'stretching' : 'holding'), does = (id: string, r: number) => DOES[id][r > 0.18 ? 0 : r < -0.18 ? 2 : 1];
type Tab = 'muscles' | 'feet' | 'order' | 'numbers';

export class BodyPanel {
  readonly root = h('div', { class: 'body' }); who: Who = 'fix'; tab: Tab = 'muscles'; large = false;
  /** Set by whoever owns the playhead. */
  onWho = (_: Who) => {}; onSeek = (_: number) => {}; onLarge = (_: boolean) => {};
  private fig?: Figure; private m?: Moment; private span?: Span; private playing = false; private chosen = -1; private layers: Layers = 'all'; private slots: string[] = []; private at = 0;
  private box = h('div', { class: 'fig' }); private list = h('div', { class: 'musc' }); private about = h('div', { class: 'pad', hidden: true }); private brace = h('div', { class: 'musc brace' }); private pages = {} as Record<Tab, HTMLElement>;
  private feet = h('canvas', { class: 'feet', role: 'img', 'aria-label': 'Pressure under both feet' }); private feetText = h('p'); private feetNote = h('p', { class: 'note' }); private order = h('canvas', { class: 'chart', style: 'height:270px' }); private orderText = h('ol', { class: 'order' }); private graphs: { c: HTMLCanvasElement; read: HTMLElement; def: Graph }[] = []; private trace = h('canvas', { class: 'chart', style: 'height:92px' });
  private whoPick = choice<Who>('Whose body', [['fix', 'Doing it right'], ['mistake', 'With the mistake']], 'fix', (w) => { this.who = w; this.onWho(w); }, 'full'); private tabs = choice<Tab>('What to show', [['muscles', 'Muscles'], ['feet', 'Feet'], ['order', 'Order'], ['numbers', 'Numbers']], 'muscles', (t) => this.show(t), 'full'); private posePick; private layerPick; private bigger;

  constructor() {
    this.layerPick = choice<Layers>('Layer', [['all', 'All'], ['outer', 'Outer'], ['inner', 'Deep']], 'all', (l) => { this.layers = l; this.panes(); }); this.posePick = choice<'chart' | 'live'>('Pose', [['chart', 'Standing'], ['live', 'Live']], 'chart', (p) => { if (this.fig) { this.fig.pose = p; this.fig.redraw(); } });
    this.bigger = button('Bigger', () => { this.large = !this.large; this.bigger.textContent = this.large ? 'Smaller' : 'Bigger'; this.bigger.setAttribute('aria-pressed', String(this.large)); this.slots = []; this.panes(); this.onLarge(this.large); }, { class: 'only-wide' });
    this.box.append(h('span', { class: 'lab', style: 'left:12px' }, 'Front'), h('span', { class: 'lab', style: 'right:12px' }, 'Back'), h('div', { class: 'key' }, 'relaxed', h('i'), 'at its limit'));
    this.pages = {
      muscles: h('section', null, this.box, h('div', { class: 'tools' }, this.layerPick, this.posePick, this.bigger), this.about, this.brace, this.list),
      feet: h('section', { class: 'pad' }, h('div', { class: 'dark' }, this.feet), this.feetText, this.feetNote), order: h('section', { class: 'pad' }, h('p', { class: 'note' }, 'Brighter means that part is moving faster. Read it from left to right to see what goes first.'), this.order, this.orderText),
      numbers: h('section', { class: 'pad' }, h('div', { class: 'legend' }, h('span', { class: 'k good' }, 'Doing it right'), h('span', { class: 'k bad' }, 'With the mistake')), GRAPHS.map((def) => { const c = h('canvas', { class: 'chart', style: 'height:62px' }), read = h('span', { class: 'read' }); this.graphs.push({ c, read, def }); return h('div', { class: 'graph' }, h('div', { class: 'cap' }, h('b', null, def.name), read), c); })),
    };
    for (const c of [this.trace, this.order, ...this.graphs.map((g) => g.c)]) scrubs(c, () => [this.span?.from ?? 0, this.span?.to ?? 1], (f) => this.onSeek(f));
    fill(this.root, h('div', { class: 'pad heads' }, this.whoPick, this.tabs), Object.values(this.pages)); this.show('muscles');
    // Turn the figure by dragging; a tap names the muscle.
    let down: [number, number, number] | null = null, yaw = 0; this.box.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, 0]; this.box.setPointerCapture(e.pointerId); });
    this.box.addEventListener('pointermove', (e) => { if (!down || !this.fig) return; const d = e.clientX - down[0]; down[2] = Math.max(down[2], Math.abs(d), Math.abs(e.clientY - down[1])); if (down[2] < 5) return; yaw += (d * 0.6 * Math.PI) / 180; down[0] = e.clientX; this.fig.panes.forEach((p, i) => (p.yaw = -yaw + (i % 2) * Math.PI)); this.fig.redraw(); });
    this.box.addEventListener('pointerup', (e) => { if (down && down[2] < 5 && this.fig) { const b = this.fig.canvas.getBoundingClientRect(); this.choose(this.fig.pick(e.clientX - b.left, e.clientY - b.top)); } down = null; });
  }
  async open() { try { this.fig = await Figure.create(); this.box.prepend(this.fig.canvas); this.panes(); } catch (e) { fill(this.box, h('p', { class: 'pad', style: 'color:#dfe9e3' }, String((e as Error).message))); } }
  private panes() { if (!this.fig) return; const l = this.layers; this.fig.panes = this.large ? [{ yaw: 0, layers: 'outer' }, { yaw: Math.PI, layers: 'outer' }, { yaw: 0, layers: 'inner' }, { yaw: Math.PI, layers: 'inner' }] : [{ yaw: 0, layers: l }, { yaw: Math.PI, layers: l }]; this.layerPick.hidden = this.large; (this.box.querySelectorAll('.lab') as NodeListOf<HTMLElement>).forEach((e, i) => (e.textContent = this.large ? ['Outer layer, front and back', 'Deep layer, front and back'][i] : ['Front', 'Back'][i])); this.root.classList.toggle('large', this.large); this.refresh(); }
  private show(t: Tab) { this.tab = t; for (const [k, e] of Object.entries(this.pages)) e.hidden = k !== t; this.refresh(); }
  /** Whether there are two bodies to choose between. */
  compare(on: boolean) { this.whoPick.hidden = !on; if (!on) { this.who = 'fix'; this.whoPick.set('fix'); } this.root.classList.toggle('single', !on); }
  setWho(w: Who) { this.who = w; this.whoPick.set(w); }
  setSpan(s: Span | null) { this.span = s ?? undefined; this.slots = []; this.tabs.querySelectorAll('button').forEach((b) => (b.hidden = !s && (b.dataset.k === 'order' || b.dataset.k === 'numbers'))); if (!s && (this.tab === 'order' || this.tab === 'numbers')) { this.tabs.set('muscles'); this.show('muscles'); } }
  update(m: Moment, now: number, playing: boolean) { this.m = m; this.playing = playing; if (this.span) this.span.now = now; this.refresh(); }
  refresh() {
    const m = this.m; if (!m || !this.root.isConnected || this.root.offsetParent === null) return; const s = m.reader.s;
    // The picture keeps up with every frame; words change slowly enough to read.
    const calm = this.playing && performance.now() - this.at < 180; if (!calm) this.at = performance.now();
    if (this.tab === 'muscles') { this.fig?.draw(m.bones, m.scale, m.reader.run.effort, m.reader.clamp(m.frame) * s.effort, s.muscles.length); if (!calm) this.words(m); if (this.chosen >= 0 && this.span) this.drawTrace(); }
    else if (this.tab === 'feet') this.drawFeet(m, calm); else if (this.span) { if (this.tab === 'order') this.drawOrder(this.span, calm); else for (const g of this.graphs) this.drawGraph(g, this.span); }
  }
  private name(id: string) { return FAMILY[id] ? FAMILY_NAME[FAMILY[id]] : MUSCLES[id].name; }
  private words(m: Moment) {
    const { reader: r, frame: f } = m, ids = r.s.muscles, top = (i: number, q = r, g = f) => Math.max(q.level(i, 0, g), q.level(i, 1, g)), b = r.brace(f), was = m.other ? m.other.reader.brace(m.other.frame) : null;
    fill(this.brace, h('div', { class: 'one' }, h('b', null, 'Belly brace'), h('span', { class: 'n' }, pct(b)), this.meter(b, was), h('span', { class: 'd' }, b > 0.6 ? 'Hard. Breath held low, whole trunk stiff.' : b > 0.35 ? 'Firm. Belt tight, short breaths.' : b > 0.18 ? 'Light. Ribs stacked over hips.' : 'Relaxed. Breathe.')));
    if (this.large) { this.all(m); return; }
    const lead = new Map<string, number>(); ids.forEach((id, i) => { const k = FAMILY[id] ?? id, o = lead.get(k); if (o === undefined || top(i) > top(o)) lead.set(k, i); });
    const rank = [...lead].map(([k, i]) => [k, i, top(i) + (this.playing && this.slots.includes(k) ? 0.07 : 0)] as const).sort((a, c) => c[2] - a[2]).slice(0, 7), keep = new Set(rank.map((x) => x[0])), next = this.playing && this.slots.length === 7 ? this.slots.map((k) => (keep.has(k) ? k : '')) : rank.map((x) => x[0]);
    for (const [k] of rank) if (!next.includes(k)) next[next.indexOf('')] = k; this.slots = next;
    fill(this.list, this.slots.map((k) => this.row(m, lead.get(k)!, this.name(ids[lead.get(k)!]))));
  }
  private meter(v: number, was: number | null) { return h('span', { class: 'meter' }, h('i', { style: `width:${Math.min(100, v * 100)}%;background:${heat(Math.max(0.25, v))}` }), was === null ? null : h('u', { style: `left:${Math.min(99, was * 100)}%`, title: 'The other skier' })); }
  private row(m: Moment, i: number, name: string) {
    const { reader: r, frame: f, other: o } = m, id = r.s.muscles[i], a = r.level(i, 0, f), b = r.level(i, 1, f), rate = r.rate(i, b > a ? 1 : 0, f), lean = r.v('lean', f), which = i < LEG && Math.abs(lean) > 0.12 && Math.abs(a - b) > 0.12 ? `, ${(lean > 0 ? 0 : 1) === (b > a ? 1 : 0) ? 'outside' : 'inside'} leg` : '';
    return button([h('span', null, name + which), h('span', { class: 'lr' }, h('small', null, 'L'), this.meter(a, o ? o.reader.level(i, 0, o.frame) : null), h('span', { class: 'n' }, pct(a)), h('small', null, 'R'), this.meter(b, o ? o.reader.level(i, 1, o.frame) : null), h('span', { class: 'n' }, pct(b))), h('span', { class: 'd' }, Math.max(a, b) < 0.06 ? 'resting' : `${state(rate)}: ${does(id, rate)}`)], () => this.choose(this.chosen === i ? -1 : i), { 'aria-pressed': String(this.chosen === i) });
  }
  private all(m: Moment) { const ids = m.reader.s.muscles; fill(this.list, GROUPS.map((g) => h('div', { class: 'grp' }, h('h3', null, g), ids.map((id, i) => (MUSCLES[id].group === g ? this.row(m, i, MUSCLES[id].name + (MUSCLES[id].deep ? ' (deep)' : '')) : null))))); }
  choose(i: number) {
    this.chosen = i; if (this.fig) { this.fig.chosen = i; this.fig.redraw(); } this.about.hidden = i < 0; if (i < 0 || !this.m) { this.at = 0; this.refresh(); return; }
    const id = this.m.reader.s.muscles[i], M = MUSCLES[id], v = Math.max(this.m.reader.level(i, 0, this.m.frame), this.m.reader.level(i, 1, this.m.frame));
    fill(this.about, h('div', null, h('h3', null, M.name), h('small', null, `${M.latin}. ${M.group}${M.deep ? ', deep' : ''}. ${levelWord(v)} right now.`)), h('p', null, M.job), h('p', null, h('b', null, 'Find it. '), M.feel), this.span ? this.trace : null, button('Close', () => this.choose(-1))); this.at = 0; this.refresh();
  }
  private drawTrace() { const s = this.span!, i = this.chosen, of = (r: Reader, f: number) => Math.max(r.level(i, 0, f), r.level(i, 1, f)), L: Line[] = [{ color: ink('plot-good'), at: (f) => of(s.best, f) }]; if (s.wrong) L.unshift({ color: ink('plot-bad'), at: (f) => of(s.wrong!, s.match(f)) }); plot(this.trace, { from: s.from, to: s.to, now: s.now, lines: L, zero: 0, least: 0.5, marks: [s.zero] }); }

  private drawFeet(m: Moment, calm: boolean) {
    const { reader: r, frame: f } = m, { g, w, h: H } = fit(this.feet); if (!w) return; const [a, b] = r.feet(f), cop = r.v('cop', f), edge = r.v('edge', f), big = Math.min(H * 0.86, 230), k = big / 0.29, y0 = H * 0.47;
    [a, b].forEach((load, i) => {
      const cx = w / 2 + (i ? 1 : -1) * Math.min(w * 0.22, 80), s = i ? 1 : -1; g.save(); g.translate(cx, y0); g.scale(s, 1);
      // The sole seen from above, big toe toward the other foot.
      const p = new Path2D(); p.moveTo(-0.018 * k, -0.142 * k); p.bezierCurveTo(-0.052 * k, -0.140 * k, -0.050 * k, -0.075 * k, -0.044 * k, -0.048 * k); p.bezierCurveTo(-0.034 * k, 0, -0.030 * k, 0.030 * k, -0.034 * k, 0.080 * k); p.bezierCurveTo(-0.036 * k, 0.150 * k, 0.036 * k, 0.150 * k, 0.034 * k, 0.080 * k); p.bezierCurveTo(0.032 * k, 0.030 * k, 0.052 * k, -0.010 * k, 0.052 * k, -0.055 * k); p.bezierCurveTo(0.050 * k, -0.105 * k, 0.020 * k, -0.144 * k, -0.018 * k, -0.142 * k);
      g.fillStyle = '#26322f'; g.fill(p); g.save(); g.clip(p);
      // Pressure spreads round its middle; edging moves it to the side that digs in.
      const px = Math.sin(edge) * 0.042 * s * k, py = -cop * k, v = Math.min(1, load / 1.8); for (const [rad, al] of [[0.13, 0.55], [0.085, 0.75], [0.05, 0.95]]) { const q = g.createRadialGradient(px, py, 0, px, py, rad * k), c = heat(Math.min(1, v * (1.35 - rad * 3))); q.addColorStop(0, c); q.addColorStop(1, c.replace('rgb(', 'rgba(').replace(')', ' / 0)')); g.globalAlpha = al * Math.min(1, load * 3); g.fillStyle = q; g.fillRect(-w, -H, 2 * w, 2 * H); }
      g.restore(); if (load > 0.03) { g.beginPath(); g.arc(px, py, 5, 0, 7); g.fillStyle = '#fff'; g.fill(); } g.restore();
      g.fillStyle = '#dfe9e3'; g.font = FONT; g.textAlign = 'center'; g.fillText(i ? 'Right' : 'Left', cx, H - 6);
      // The ski from behind, tipped as it is now.
      const ex = cx + s * 62; g.save(); g.translate(Math.min(w - 20, Math.max(20, ex)), y0 + 0.11 * k); g.rotate(edge); g.fillStyle = '#7fd18f'; g.fillRect(-17, -2.5, 34, 5); g.restore();
    });
    if (calm) return; const all = a + b, kg = (v: number) => `${Math.round(v * m.total)} kg`, where = Math.abs(cop) < 0.012 ? 'over the middle of the foot' : cop > 0 ? `${Math.round(cop * 100)} cm forward of the middle` : `${Math.round(-cop * 100)} cm behind the middle, toward the heel`;
    this.feetText.textContent = all < 0.03 ? 'Both skis are off the snow.' : `Left ${kg(a)} (${pct(a / all)}), right ${kg(b)} (${pct(b / all)}). Pressure is ${where}.`;
    this.feetNote.textContent = all < 0.03 ? '' : Math.abs(edge) < 0.06 ? 'The skis are flat.' : `The skis are tipped ${Math.round((Math.abs(edge) * 180) / Math.PI)}°. Press the big-toe side of the ${edge > 0 ? 'left' : 'right'} foot and the little-toe side of the ${edge > 0 ? 'right' : 'left'} foot.`;
  }

  private drawOrder(s: Span, calm: boolean) {
    const r = this.who === 'mistake' && s.wrong ? s.wrong : s.best, map = r === s.best ? (f: number) => f : s.match, { g, w, h: H } = fit(this.order); if (!w) return; const left = 84, rowH = H / ORDER.length, n = Math.round((w - left) / 2), found: { name: string; f: number }[] = [];
    ORDER.forEach((o, k) => {
      const v: number[] = []; for (let i = 0; i < n; i++) v.push(o.of(r, map(s.from + ((s.to - s.from) * i) / n))); const top = Math.max(o.least, ...v), y = k * rowH; g.fillStyle = ink('ink'); g.font = FONT; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(o.name, 0, y + rowH / 2); g.fillStyle = '#131c1a'; g.fillRect(left, y + 2, w - left, rowH - 4);
      v.forEach((x, i) => { const t = x / top; if (t > 0.08) { g.fillStyle = heat(0.12 + t * 0.88); g.fillRect(left + i * 2, y + 2, 2.4, rowH - 4); } }); const start = v.findIndex((x, i) => x > top * 0.5 && s.from + ((s.to - s.from) * i) / n >= s.zero - 40); if (start >= 0 && Math.max(...v) >= o.least) found.push({ name: o.name, f: s.from + ((s.to - s.from) * start) / n });
    });
    const X = (f: number) => left + ((f - s.from) / (s.to - s.from)) * (w - left); g.fillStyle = 'rgb(255 255 255 / .45)'; g.fillRect(X(s.zero) - 0.5, 0, 1, H); if (s.now >= s.from && s.now <= s.to) { g.fillStyle = '#fff'; g.fillRect(X(s.now) - 1, 0, 2, H); }
    if (!calm) fill(this.orderText, found.sort((p, q) => p.f - q.f).map((o) => h('li', null, h('b', null, o.name), h('span', null, `${o.f < s.zero ? '−' : '+'}${Math.abs((o.f - s.zero) / 120).toFixed(2)} s`))));
  }
  private drawGraph(q: { c: HTMLCanvasElement; read: HTMLElement; def: Graph }, s: Span) {
    const d = q.def, L: Line[] = [{ color: ink('plot-good'), at: (f) => d.of(s.best, f) }]; if (s.wrong) L.unshift({ color: ink('plot-bad'), at: (f) => d.of(s.wrong!, s.match(f)) });
    plot(q.c, { from: s.from, to: s.to, now: s.now, lines: L, zero: d.zero, least: d.least, marks: [s.zero] }); fill(q.read, h('span', { class: 'k good' }, d.show(d.of(s.best, s.now))), s.wrong ? h('span', { class: 'k bad' }, d.show(d.of(s.wrong, s.match(s.now)))) : null);
  }
}

const D = 180 / Math.PI, speed = (r: Reader, k: string, f: number) => Math.abs(r.v(k, f + 4) - r.v(k, f - 4)) * 15;
/** How fast each part of the body moves, top to bottom. */
const ORDER: { name: string; least: number; of: (r: Reader, f: number) => number }[] = [
  { name: 'Eyes', least: 0.5, of: (r, f) => Math.abs(Math.atan2(r.v('gazeX', f + 4), r.v('gazeY', f + 4)) - Math.atan2(r.v('gazeX', f - 4), r.v('gazeY', f - 4))) * 15 }, { name: 'Pole', least: 0.5, of: (r, f) => Math.max(r.v('plantL', f), r.v('plantR', f)) }, { name: 'Ankles', least: 0.4, of: (r, f) => Math.max(speed(r, 'shinL', f), speed(r, 'shinR', f)) }, { name: 'Knees', least: 0.6, of: (r, f) => Math.max(speed(r, 'kneeL', f), speed(r, 'kneeR', f)) }, { name: 'Hips', least: 0.6, of: (r, f) => speed(r, 'hip', f) },
  { name: 'Leg turn', least: 0.5, of: (r, f) => speed(r, 'counter', f) }, { name: 'Edges', least: 0.6, of: (r, f) => speed(r, 'edge', f) }, { name: 'Lean', least: 0.4, of: (r, f) => speed(r, 'lean', f) }, { name: 'Shoulders', least: 0.8, of: (r, f) => speed(r, 'yawBody', f) }, { name: 'Core', least: 0.3, of: (r, f) => r.brace(f) },
];
interface Graph { name: string; of: (r: Reader, f: number) => number; show: (v: number) => string; zero?: number; least: number }
const cm = (v: number) => `${Math.round(v * 100)} cm`, GRAPHS: Graph[] = [
  { name: 'Speed', of: (r, f) => r.v('speed', f) * 3.6, show: (v) => `${Math.round(v)} km/h`, least: 8 }, { name: 'Push from the snow', of: (r, f) => (r.v('contact', f) > 0.5 ? r.v('load', f) : 0), show: (v) => `${v.toFixed(1)} × weight`, zero: 0, least: 1.5 }, { name: 'Weight on the outside foot', of: (r, f) => r.v('outside', f) * 100, show: (v) => `${Math.round(v)}%`, least: 30 },
  { name: 'Pressure, heel to toe', of: (r, f) => (r.v('contact', f) > 0.5 ? r.v('cop', f) : 0), show: (v) => (Math.abs(v) < 0.005 ? 'centred' : `${cm(Math.abs(v))} ${v > 0 ? 'forward' : 'back'}`), zero: 0, least: 0.08 }, { name: 'Edge angle', of: (r, f) => Math.abs(r.v('edge', f)) * D, show: (v) => `${Math.round(v)}°`, zero: 0, least: 20 }, { name: 'Leg length', of: (r, f) => r.v('leg', f), show: cm, least: 0.15 }, { name: 'Body height above the feet', of: (r, f) => r.v('comZ', f) - r.v('footZ', f), show: cm, least: 0.15 },
];
