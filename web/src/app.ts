// The page: picture in the middle, coaching on the left, the body on the right.
import { DEFAULT_SPEC, Engine, type Hill, type Num } from './engine';
import type { Layout } from './analysis';
import { openPlace } from './places';
import { PLACES } from './hills';
import { ANGLES, Rig, type Angle } from './scene/cameras';
import { Stage } from './scene/stage';
import { World, type Quality, type Weather } from './scene/world';
import { Solver } from './solver';
import { saveSettings, settings, type Challenge } from './store';
import { BodyPanel } from './ui/body';
import { onTheme } from './ui/charts';
import { ICON, button, choice, fill, h, select, sign, svg } from './ui/dom';
import { openHills } from './ui/hillpicker';
import { openSettings } from './ui/settings';

export interface Mode {
  id: string; name: string; left: HTMLElement; bar?: HTMLElement;
  enter(): void | Promise<void>; leave(): void;
  /** Called for every picture. Returns true when something moved. */
  frame(dt: number): boolean;
  /** Called after the hill has been rebuilt. */
  hillChanged(): void | Promise<void>;
  key?(e: KeyboardEvent, down: boolean): boolean;
}
export const WEATHER: [Weather, string][] = [['sun', 'Sunny'], ['late', 'Late light'], ['flat', 'Flat light'], ['storm', 'Snowing']];

/** What draws the picture when the newer graphics route is missing. */
function glName(): string {
  try { const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info'), n = gl && x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext(); return `WebGL ${n}`.trim(); } catch { return 'WebGL'; }
}

export class App {
  world!: World; stage!: Stage; engine!: Engine; solver = new Solver(); body = new BodyPanel(); rig!: Rig; layout!: Layout; hill!: Hill; level = 'black'; /** Set when the slope came with one. */ challenge?: Challenge;
  readonly view = h('main', { class: 'view', tabIndex: -1 }); readonly over = h('div', { class: 'over' }); private canvas = h('canvas', { 'aria-label': 'The ski slope' }); private left = h('aside', { class: 'side left', 'aria-label': 'Coaching' }); private right = h('aside', { class: 'side right', 'aria-label': 'Body' }); private bar = h('div', { class: 'bar-low' }); private busyBar = h('div', { class: 'busy', hidden: true }, h('i'), h('span'));
  private chip = h('button', { class: 'place', type: 'button', title: 'Choose a slope' }); private nav = h('nav', { 'aria-label': 'What to do' }); private tabs = h('div', { class: 'tabs' }); private cams; private weatherPick: HTMLSelectElement;
  modes: Mode[] = []; mode!: Mode; /** The camera was moved by hand; modes clear this once they have followed. */ turned = false; private wake = 0; private last = 0; private ratio = 1; private ceiling = 1; private slow: number[] = []; private fast = 0; private held = false; private building: Promise<void> = Promise.resolve();
  gpu = '';

  constructor(readonly root: HTMLElement) {
    this.cams = choice<Angle>('Camera', ANGLES, 'follow', (a) => this.rig.set(a), 'cams'); this.cams.className = 'cams';
    const w = select('weather', 'Weather', WEATHER, 'sun', (v) => this.setWeather(v as Weather)); this.weatherPick = w.querySelector('select')!; this.weatherPick.setAttribute('aria-label', 'Weather'); this.weatherPick.classList.add('sky');
    this.chip.addEventListener('click', () => openHills(this)); this.right.append(this.body.root);
    fill(this.tabs, [['coach', 'Coaching'], ['body', 'Body']].map(([k, t]) => button(t, () => this.tab(k), { 'data-k': k })));
    fill(root, h('header', { class: 'top' }, h('h1', null, 'Ski coach'), this.nav, this.chip, this.weatherPick, /* Shows only where the page is hosted on claude.ai. */ document.createElement('claude-share'), button(svg(ICON.gear), () => openSettings(this), { class: 'icon plain', title: 'You and your skis', 'aria-label': 'You and your skis' })), this.left, this.view, this.right, this.bar, this.tabs);
    fill(this.view, this.canvas, this.over, this.cams, this.busyBar); this.tab('coach'); this.body.onLarge = (on) => { root.classList.toggle('anatomy', on); this.size(); };
  }
  private tab(k: string) { this.root.dataset.tab = k; this.tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.k === k))); this.body.refresh(); }

  async start(modes: (a: App) => Mode[], first: { place: string; weather?: Weather }, say: (text: string, part: number) => void) {
    say('Starting the physics', 0.08); this.engine = await Engine.create(); this.layout = { at: this.engine.at, stride: this.engine.schema.stride, effort: this.engine.schema.effort, muscles: this.engine.schema.muscles };
    say('Getting the graphics ready', 0.18); const auto = await this.judge(); this.world = await World.create(this.canvas, settings.quality === 'auto' ? auto : settings.quality); this.ratio = this.ceiling;
    this.stage = new Stage(this.world, this.engine); this.rig = new Rig(() => { const s = this.stage.spec; return -Math.tan((((s.pitch + s.pitch2) / 2) * Math.PI) / 180); }, (x, y) => this.stage.land.height(x, y)); this.rig.moved = () => { this.cams.set(this.rig.angle); this.turned = true; this.changed(); }; this.rig.attach(this.view);
    this.modes = modes(this); fill(this.nav, this.modes.map((m) => button(m.name, () => this.go(m.id), { 'data-k': m.id })));
    say('Shaping the mountain', 0.34); const skiers = this.stage.setSkiers(settings.body, settings.gear), chart = this.body.open(), hill = openPlace(first.place); await this.setHill(await hill, { weather: first.weather, quiet: true, level: PLACES.find((p) => p.id === first.place)?.level });
    say('Dressing the skier', 0.6); await Promise.all([skiers, chart]); await this.setSkier(true);
    window.addEventListener('resize', () => this.size()); new ResizeObserver(() => this.size()).observe(this.view); onTheme(() => { this.body.refresh(); this.changed(); }); window.addEventListener('keydown', (e) => this.key(e, true)); window.addEventListener('keyup', (e) => this.key(e, false)); document.addEventListener('visibilitychange', () => (this.last = 0));
    this.size(); say('Working out the best run', 0.75); await this.go(this.modes[0].id); say('Drawing the first picture', 0.92); this.changed(); this.draw(1 / 60); requestAnimationFrame((t) => this.tick(t));
  }
  /** Guesses how much detail this computer can draw. */
  private async judge(): Promise<Quality> {
    const dpr = devicePixelRatio || 1; try {
      const a = await (navigator as any).gpu?.requestAdapter({ powerPreference: 'high-performance' }), i = a?.info; if (!i) { this.gpu = glName(); this.ceiling = Math.min(1, dpr); return /nvidia|geforce|radeon|amd|apple/i.test(this.gpu) ? 'medium' : 'low'; } const v = String(i.vendor).toLowerCase(); this.gpu = [i.vendor, i.architecture, i.description].filter(Boolean).join(' ');
      if (v.includes('nvidia') || v.includes('amd') || v.includes('apple')) { this.ceiling = Math.min(1.5, dpr); return 'high'; } this.ceiling = Math.min(1, dpr); return 'medium';
    } catch { this.ceiling = Math.min(1, dpr); return 'low'; }
  }
  get weak() { return !/nvidia|geforce|radeon|amd|apple/i.test(this.gpu); }

  async go(id: string) {
    const m = this.modes.find((x) => x.id === id)!; if (this.mode === m) return; this.mode?.leave(); if (this.mode && this.rig.angle === 'eyes') this.rig.set('follow'); if (this.body.large) this.body.root.querySelector<HTMLButtonElement>('.tools > button')?.click(); this.mode = m; fill(this.over); this.nav.querySelectorAll('button').forEach((b) => (b.dataset.k === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    fill(this.left, m.left); this.left.scrollTop = 0; this.bar.hidden = !m.bar; if (m.bar) fill(this.bar, m.bar); this.root.dataset.mode = id; await m.enter(); this.size(); this.changed();
  }
  /** Opens a slope. Everything on screen is rebuilt around it. */
  setHill(hill: Hill, o: { weather?: Weather; level?: string; quiet?: boolean } = {}) {
    // One at a time: a second request waits for the first to finish.
    return (this.building = this.building.catch(() => {}).then(async () => {
      this.hill = { ...hill, spec: { ...DEFAULT_SPEC, ...hill.spec } }; if (o.level) this.level = o.level; if (!o.quiet) { this.busy('Shaping the slope', 0.1); await new Promise((r) => setTimeout(r, 20)); }
      if (o.weather) { this.world.setWeather(o.weather); this.weatherPick.value = o.weather; } await this.stage.setHill(this.hill); this.engine.setSkier(settings.body, settings.gear); this.label(); this.busy(); if (!o.quiet) await this.mode.hillChanged(); this.changed();
    }));
  }
  label() { const s = this.hill.spec, a = Math.round(s.pitch), b = Math.round(s.pitch2); fill(this.chip, sign(this.level), h('span', null, `${this.hill.name}, ${Math.abs(a - b) > 3 ? `${a}° to ${b}°` : `${Math.round((a + b) / 2)}°`}`)); }
  setWeather(w: Weather) { this.world.setWeather(w); this.stage.setSnowfall(w === 'storm'); this.weatherPick.value = w; this.changed(); }
  async setSkier(quiet = false) { await this.stage.setSkiers(settings.body, settings.gear); this.engine.setSkier(settings.body, settings.gear); if (!quiet) { saveSettings(); await this.mode.hillChanged(); } this.changed(); }
  get total() { const g = settings.gear; return settings.body.mass + settings.body.gear + 2 * (g.mass + g.binding); }
  /** The slope as the coach reads it, with bumps shaped by hand or taken from a photo measured. */
  get spec(): Num { return this.stage.spec; }

  busy(text = '', part = 0) { this.busyBar.hidden = !text; (this.busyBar.children[0] as HTMLElement).style.width = `${part * 100}%`; this.busyBar.children[1].textContent = text; }
  /** Asks for a few more pictures; still ones sharpen over several. */
  changed(n = 28) { this.wake = Math.max(this.wake, n); }
  size() { if (!this.world) return; const w = Math.max(2, this.view.clientWidth), t = Math.max(2, this.view.clientHeight); this.world.resize(w, t, this.ratio); this.changed(); this.body.refresh(); }
  /** Stops the clock, so pictures can be taken one at a time. */
  hold(on: boolean) { this.held = on; }
  draw(dt: number) { this.world.render(dt); }
  private tick(now: number) {
    requestAnimationFrame((t) => this.tick(t)); if (this.held) return; const gap = now - this.last; if (this.last && gap < 10.5) return; const dt = this.last ? Math.min(0.1, gap / 1000) : 1 / 60; this.last = now; if (document.hidden) return;
    const moved = this.mode.frame(dt); if (moved) this.changed(20); if (this.wake <= 0 && this.world.weather !== 'storm') { this.slow = []; return; } this.wake--; if (moved) this.pace(gap); this.draw(dt);
  }
  /** Trades sharpness for smooth movement when the computer cannot keep up. */
  private pace(gap: number) {
    if (settings.quality !== 'auto' || gap > 250) return; this.slow.push(gap); if (this.slow.length < 50) return; const mid = [...this.slow].sort((a, b) => a - b)[25]; this.slow = [];
    if (mid > 25 && this.ratio > 0.45) { this.fast = -1; this.ratio = Math.max(0.45, this.ratio * (mid > 45 ? 0.7 : 0.85)); this.size(); } else if (mid < 18 && this.ratio < this.ceiling && this.fast >= 0 && ++this.fast > 4) { this.fast = 0; this.ratio = Math.min(this.ceiling, this.ratio * 1.12); this.size(); }
  }
  private key(e: KeyboardEvent, down: boolean) { const t = e.target as HTMLElement; if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || t.matches('input, textarea, select')) return; if (t.matches('button') && (e.code === 'Enter' || (e.code === 'Space' && this.mode.id !== 'ride'))) return; if (this.mode.key?.(e, down)) { e.preventDefault(); return; } if (down && e.code === 'KeyC' && !e.repeat) { const i = ANGLES.findIndex(([a]) => a === this.rig.angle); this.rig.set(ANGLES[(i + 1) % ANGLES.length][0]); } }
}
