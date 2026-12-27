// Puts one hill on screen: snow, land, forest, props, skiers and what they throw up.
import * as THREE from 'three/webgpu';
import { DEFAULT_SPEC, type Engine, type Hill, type Num, type Run } from '../engine';
import type { World } from './world';
import { Ground } from './ground';
import { Forest, type Stand } from './forest';
import { HOME, Region, Surround } from './mountains';
import { props } from './props';
import { COLORS, Skier, type Colors } from './skier';
import { Aids } from './aids';
import { Smooth } from './cameras';
import { Spray, snowfall } from './spray';

/** The skier doing it well wears green and blue lines; the one with the mistake wears orange. */
export type Role = 'fix' | 'mistake';
const WEAR: Record<Role, Colors> = { fix: COLORS, mistake: { ...COLORS, jacket: '#8a2a0d', accent: '#ef7a2a', lens: '#3f8fd0' } };
export const PAINT: Record<Role, string> = { fix: '#1f8cff', mistake: '#ff5a1f' };

export class Stage {
  ground!: Ground; land!: Surround; forest?: Forest; things?: THREE.Group; people = {} as Record<Role, Skier>; aids = {} as Record<Role, Aids>; sprays: Spray[] = [];
  hill!: Hill; spec: Num = DEFAULT_SPEC; runs: (Run | null)[] = [null, null];
  /** Who is in the left (or only) picture, and who is in the right one. A ghost shares the first picture. */
  cast: Role[] = ['fix']; ghost = false; paths: (Smooth | null)[] = [null, null];
  private flakes?: THREE.Mesh; private made = ''; private gear: Num = {};
  constructor(readonly world: World, readonly engine: Engine) {}

  /** Trees that grow on a real slope, kept off the middle where the run is. */
  static async plant(hill: Hill, clear = 15): Promise<Float32Array | undefined> {
    if (!hill.place || hill.trees || hill.spec.treeSpacing) return hill.trees;
    const r = await Region.open(hill.place.region), a = r.toLocal(hill.place.lon, hill.place.lat), b = (hill.place.bearing * Math.PI) / 180, out: number[] = [], W = hill.spec.width, L = hill.spec.length, rnd = random(5);
    for (let y = 4; y < L; y += 4.6) for (let x = -W / 2 + 2; x < W / 2 - 1; x += 4.6) { const px = x + (rnd() - 0.5) * 3.8, py = y + (rnd() - 0.5) * 3.8, k = rnd(), h = rnd(); if (Math.abs(px) < clear) continue; const s = Math.sin(b), c = Math.cos(b), q = r.trees(a[0] + s * py + c * px, a[1] + c * py - s * px); if (k < q * 0.9 - 0.18) out.push(px, py, 0.14 + 0.1 * h, 6 + 9 * h); }
    return new Float32Array(out);
  }
  async setHill(hill: Hill) {
    const { engine: e, world: w } = this; this.hill = hill; e.setHill(hill); const i = e.info; /* What the coach reads. Bumps shaped by hand or taken from a photo are measured. */ this.spec = { ...DEFAULT_SPEC, ...hill.spec, mogulHeight: i.bumpHeight, mogulSpacing: i.bumpSpacing };
    const region = await Region.open((hill.place ?? HOME).region), old = [this.ground, this.land, this.forest], g = new Ground(w, e, this.spec), land = new Surround(w, region, e, hill, this.spec, g.width, g.length);
    const stand = this.stand(land, g), forest = await Forest.create(w, stand);
    for (const o of old) o?.dispose(); if (this.things) { this.things.removeFromParent(); this.things.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); }
    this.ground = g; this.land = land; this.forest = forest; this.things = props(e, this.spec, land, hill.place ? region : null); w.scene.add(g.group, land.group, forest.group, this.things); w.shadow.redraw();
    for (const s of this.sprays) s.shade.value = this.spec.treeSpacing ? 0.3 : 1; w.setWeather(w.weather); this.setSnowfall(w.weather === 'storm'); this.runs = [null, null];
  }
  /** Plants the trees again after some were added or taken away. */
  async replant() { const f = await Forest.create(this.world, this.stand(this.land, this.ground)); this.forest?.dispose(); this.forest = f; this.world.scene.add(f.group); this.world.shadow.redraw(); }
  setSnowfall(on: boolean) { if (on && !this.flakes) this.world.scene.add((this.flakes = snowfall(this.world))); if (this.flakes) this.flakes.visible = on; }
  private stand(land: Surround, g: Ground): Stand {
    const near: number[] = [], mid: number[] = [], far: number[] = [], own = this.engine.trees(), W = g.width / 2, L = g.length, q = this.world.quality, rnd = random(11), open = land.made && !this.spec.treeSpacing, cap = q === 'high' ? [420, 1500, 16000] : q === 'medium' ? [200, 900, 9000] : [70, 400, 4500];
    for (let i = 0; i < own.length; i += 4) (near.length < cap[0] * 4 ? near : mid).push(own[i], this.engine.height(own[i], own[i + 1]) - 0.15, -own[i + 1], -own[i + 3]);
    // Walk outward ring by ring so the closest trees get the most detail.
    for (const [step, from, to] of [[5.2, 0, 60], [6.0, 60, 190], [8.5, 190, 520], [14, 520, 1300]] as const) for (let y = -to; y < L + to; y += step) for (let x = -W - to; x < W + to; x += step) {
      const px = x + (rnd() - 0.5) * step * 0.85, py = y + (rnd() - 0.5) * step * 0.85, k = rnd(), h = rnd(), d = Math.max(Math.abs(px) - W, -py, py - L); if (d < Math.max(1.5, from) || d >= to || (open && Math.abs(px) < 28 && py > -30 && py < L + 30)) continue;
      const c = land.trees(px, py); if (k > c * 1.05 - 0.12) continue; const z = land.height(px, py), tall = 7 + 11 * h * h + 4 * c, o = [px, z - 0.25, -py, tall];
      if (d < 45 && near.length < cap[0] * 4) near.push(...o); else if (d < 170 && mid.length < cap[1] * 4) mid.push(...o); else if (far.length < cap[2] * 4) far.push(...o);
    }
    return { near, mid, far };
  }
  async setSkiers(body: Num, gear: Num) {
    const key = JSON.stringify([body, gear]); if (key === this.made) return; this.made = key; const roles: Role[] = ['fix', 'mistake'];
    for (const s of [...Object.values(this.people), ...this.sprays]) s.dispose();
    const made = await Promise.all(roles.map((r) => Skier.create(this.world, this.engine, body, gear, 1, WEAR[r]))); roles.forEach((r, i) => { this.people[r] = made[i]; this.aids[r] ??= new Aids(this.world, PAINT[r], 1); }); this.sprays = [1, 2].map((l) => new Spray(this.world, l, this.world.quality === 'low' ? 5000 : 14000));
    for (const s of this.sprays) s.shade.value = this.spec.treeSpacing ? 0.3 : 1;
    for (const s of made) this.world.scene.add(s.group); for (const s of this.sprays) this.world.scene.add(s.mesh);
  }
  skier(slot: number) { return this.people[this.cast[slot] ?? 'fix']; }
  get loose() { const s = this.spec; return Math.min(1, 0.16 + (1 - s.hardness) * 0.25 + s.powder * 2.2 + s.crud * 0.3); }
  /** Puts one run on screen, or two side by side or on top of each other. */
  setRuns(cast: Role[], runs: Run[], gear: Num, ghost = false) {
    this.cast = cast; this.ghost = ghost; this.runs = [runs[0] ?? null, runs[1] ?? null]; const high = (x: number, y: number) => this.engine.height(x, y);
    for (const r of ['fix', 'mistake'] as Role[]) { const i = cast.indexOf(r), run = i < 0 ? null : runs[i], layer = ghost ? 1 : i + 1; this.people[r].group.visible = !!run; this.aids[r].group.visible = !!run; this.aids[r].setRun(this.engine, run, high); if (run) { this.people[r].setLayer(layer); this.aids[r].layer(layer); } }
    [0, 1].forEach((i) => { const run = ghost && i ? null : this.runs[i]; this.ground.tracks[i].setRun(this.engine, run, gear, this.loose); this.sprays[i].setRun(this.engine, run, this.loose); this.sprays[i].mesh.visible = !!run; this.paths[i] = this.runs[i] ? new Smooth(this.engine, this.runs[i]!) : null; });
    this.world.setSplit(cast.length === 2 && !ghost);
  }
  /** Shows each skier at their own moment, in frames. */
  show(frames: number[]) {
    const S = this.engine.schema.stride, high = (x: number, y: number) => this.engine.height(x, y);
    this.runs.forEach((r, i) => {
      if (!r) return; const p = this.skier(i), f = Math.min(r.frames - 1.001, Math.max(0, frames[i])), k = Math.floor(f), t = r.data[k * S] + (f - k) / 120;
      p.pose(this.engine, r.data, k * S, r.data, Math.min(r.frames - 1, k + 1) * S, f - k); if (!(this.ghost && i)) this.sprays[i].at(t); this.aids[this.cast[i]].at(this.engine, r, f, p.head, p.gaze, p.chest, p.feet, high);
    });
    const at = [0, 1].map((i) => (this.runs[i] ? this.skier(i).feet : this.skier(0).feet)); this.ground.update(frames, at.map((p) => p.x), at.map((p) => -p.z), this.world.split ? 2 : 1); this.world.views.forEach((v, i) => v.focus.copy(at[i]));
  }
  /** Poses a skier who is not on screen, for the muscle chart. */
  poseOnly(role: Role, r: Run, f: number) { const S = this.engine.schema.stride, k = Math.min(r.frames - 2, Math.max(0, Math.floor(f))); this.people[role].pose(this.engine, r.data, k * S, r.data, (k + 1) * S, Math.min(1, Math.max(0, f - k))); }
  /** Riding by keyboard: one frame at a time, with no run behind it. */
  startLive(gear: Num) { this.gear = gear; this.setRuns(['fix'], [], gear); this.ground.tracks[0].startLive(gear); this.people.fix.group.visible = true; this.people.fix.setLayer(1); this.sprays[0].setRun(this.engine, null, 0); this.sprays[0].mesh.visible = true; }
  live(was: Float32Array, now: Float32Array, t: number, dt: number, fresh: boolean) {
    const p = this.people.fix; p.pose(this.engine, was, 0, now, 0, t); if (fresh) { this.sprays[0].live(this.engine, now, dt, this.loose); this.ground.tracks[0].live(this.engine, now, this.gear, this.loose); } this.sprays[0].at(now[0]); this.ground.update([0], [p.feet.x], [-p.feet.z], 1); this.world.views[0].focus.copy(p.feet);
  }
}
export function random(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
