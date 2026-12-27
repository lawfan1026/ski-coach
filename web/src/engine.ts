// The physics and coaching engine (C++ built to WebAssembly) behind plain TypeScript calls.
import wasm from './core.generated';

export type Num = Record<string, number>;
export interface Hill {
  name: string;
  spec: Num;
  /** Heights of a real or photographed slope in metres, row 0 at the top. */
  heights?: { w: number; l: number; z: Float32Array };
  /** Steepness of those heights as measured. Changing the pitch settings tips the ground from here. */
  natural?: { pitch: number; pitch2: number };
  /** Hand edits on the engine's own grid, metres. */
  sculpt?: Float32Array;
  /** x, y, trunk radius, height for each tree. Generated from the spec when missing. */
  trees?: Float32Array;
  /** Where in the world this is, to draw the right mountains around it. */
  place?: { region: string; lon: number; lat: number; bearing: number };
  about?: string;
}
export const SKILLS = ['carve', 'short', 'moguls', 'trees', 'powder', 'switch', 'gates', 'jump', 'spin', 'box'] as const;
export type Skill = (typeof SKILLS)[number];
export interface Goal { skill: Skill; pace: number; spin: number; boxTurn: number; switchStance: boolean }
export interface Run {
  /** One row of `stride` numbers per frame, 120 frames a second. */
  data: Float32Array; frames: number; metrics: Num; crash: string; line: Float32Array; tech: Num;
  /** One row of `schema.effort` numbers per frame: how hard every muscle works. See `Effort`. */
  effort: Float32Array;
}
export interface Setup { hill: Hill; body: Num; gear: Num; goal: Goal }
interface Schema { tech: string[]; body: string[]; gear: string[]; metrics: string[]; spec: string[]; frame: string[]; stride: number; bones: number; faults: { id: string; skills: number }[]; skeleton: Num; muscles: string[]; joints: string[]; effort: number }

export const DEFAULT_SPEC: Num = {
  width: 40, length: 140, cell: 0.2, pitch: 20, pitch2: 20, sideTilt: 0, mogulHeight: 0, mogulSpacing: 3.6, mogulIrregular: 0.3, rollerHeight: 0, rollerLength: 14,
  roughness: 0, treeSpacing: 0, treeCorridor: 0, jumpY: 40, jumpTakeoff: 14, jumpLip: 1, jumpTable: 6, jumpLanding: 26, jumpWidth: 7, boxY: 30, boxLength: 6, boxWidth: 0.6,
  boxHeight: 0.35, boxHop: 0.1, boxPitch: 8, gateSpacing: 9, gateOffset: 2.2, hardness: 0.55, powder: 0, crud: 0, wet: 0, jump: 0, box: 0, gates: 0, seed: 7,
};
export const DEFAULT_BODY: Num = { height: 1.78, mass: 80, gear: 9, strength: 1 };
export const DEFAULT_GEAR: Num = { length: 1.72, radius: 15.5, tip: 0.1275, waist: 0.094, tail: 0.117, mass: 1.85, binding: 1.1 };

/** Measured ground, tipped to the steepness the settings ask for. */
function tipped(h: Hill, spec: Num) {
  const { w, l, z } = h.heights!, n = h.natural ?? spec, tan = (d: number) => Math.tan((d * Math.PI) / 180), top = tan(spec.pitch) - tan(n.pitch), end = tan(spec.pitch2) - tan(n.pitch2), side = tan(spec.sideTilt);
  if (!top && !end && !side) return z;
  const out = z.slice(), dx = spec.width / (w - 1), dy = spec.length / (l - 1);
  for (let j = 0, drop = 0; j < l; j++) { if (j) drop += (top + ((end - top) * (j - 0.5)) / (l - 1)) * dy; for (let i = 0; i < w; i++) out[j * w + i] -= drop + side * (i * dx - spec.width / 2); }
  return out;
}

let compiled: Promise<WebAssembly.Module> | undefined;
/** The engine travels inside the script, so nothing extra has to load. */
export function wasmModule() {
  compiled ??= (async () => {
    const text = atob(wasm), bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return WebAssembly.compile(bytes);
  })();
  return compiled;
}

export class Engine {
  schema!: Schema;
  /** Position of each named value in a frame. */
  at: Num = {};
  /** Where the bones start in a frame: 7 numbers each, position then quaternion. */
  boneAt = 0;
  // The exports are plain C functions, listed in core/src/api.cpp.
  private x: any;

  static async create(module?: WebAssembly.Module) {
    const e = new Engine(), none = () => 0;
    const instance = await WebAssembly.instantiate(module ?? (await wasmModule()), { wasi_snapshot_preview1: { fd_close: none, fd_seek: none, fd_write: none } });
    e.x = instance.exports;
    e.x._initialize();
    e.schema = JSON.parse(e.text(e.x.sk_schema()));
    e.schema.frame.forEach((n, i) => (e.at[n] = i));
    e.boneAt = e.schema.frame.length;
    return e;
  }
  private text(p: number) { const m = new Uint8Array(this.x.memory.buffer); let q = p; while (m[q]) q++; return new TextDecoder().decode(m.subarray(p, q)); }
  private f32(p: number, n: number) { return new Float32Array(this.x.memory.buffer, p, n); }
  private f64(p: number, n: number) { return new Float64Array(this.x.memory.buffer, p, n); }
  private doubles(values: ArrayLike<number>, use: (p: number) => void) { const p = this.x.sk_alloc(values.length * 8); this.f64(p, values.length).set(values); use(p); this.x.sk_free(p); }
  private floats(values: Float32Array, use: (p: number) => void) { const p = this.x.sk_alloc(values.length * 4); this.f32(p, values.length).set(values); use(p); this.x.sk_free(p); }
  private named(names: string[], p: number): Num { const v = this.f64(p, names.length); return Object.fromEntries(names.map((n, i) => [n, v[i]])); }
  private goal(g: Goal): [number, number, number, number, number] { return [SKILLS.indexOf(g.skill), g.pace, g.spin, g.boxTurn, g.switchStance ? 1 : 0]; }

  setHill(h: Hill) {
    const spec = { ...DEFAULT_SPEC, ...h.spec };
    this.x.sk_import(0, 0, 0);
    this.doubles(this.schema.spec.map((n) => spec[n]), (p) => this.x.sk_spec(p));
    let again = false;
    this.f32(this.x.sk_sculpt(), this.nx * this.ny).fill(0);
    if (h.heights) { this.floats(tipped(h, spec), (p) => this.x.sk_import(p, h.heights!.w, h.heights!.l)); again = true; }
    if (h.sculpt && h.sculpt.length === this.nx * this.ny) { this.f32(this.x.sk_sculpt(), h.sculpt.length).set(h.sculpt); again = true; }
    this.x.sk_rebuild();
    if (!again && h.sculpt === undefined && h.trees === undefined) return;
    if (h.trees) this.floats(h.trees, (p) => this.x.sk_set_trees(p, h.trees!.length / 4));
  }
  setSkier(body: Num, gear: Num) {
    this.doubles(this.schema.body.map((n) => body[n] ?? DEFAULT_BODY[n]), (p) => this.x.sk_body(p));
    this.doubles(this.schema.gear.map((n) => gear[n] ?? DEFAULT_GEAR[n]), (p) => this.x.sk_gear(p));
  }
  get nx(): number { return this.x.sk_nx(); }
  get ny(): number { return this.x.sk_ny(); }
  get info() {
    const [x0, cell, maxY, jumpStart, jumpKnuckle, jumpEnd, lipZ, boxZ0, hold, glide, skid, sink, bumpHeight, bumpSpacing] = this.f64(this.x.sk_info(), 14);
    return { x0, cell, maxY, jumpStart, jumpKnuckle, jumpEnd, lipZ, boxZ0, hold, glide, skid, sink, bumpHeight, bumpSpacing };
  }
  heights() { return this.f32(this.x.sk_heights(), this.nx * this.ny).slice(); }
  mean() { return this.f32(this.x.sk_mean(), this.nx * this.ny).slice(); }
  height(x: number, y: number): number { return this.x.sk_height(x, y); }
  trees() { const p = this.x.sk_trees(); return this.f32(p, this.x.sk_tree_count() * 4).slice(); }
  gates() { const p = this.x.sk_gates(); return this.f32(p, this.x.sk_gate_count() * 3).slice(); }

  tech(slot: number) { return this.named(this.schema.tech, this.x.sk_get_tech(slot)); }
  setTech(slot: number, t: Num) { this.doubles(this.schema.tech.map((n) => t[n]), (p) => this.x.sk_set_tech(slot, p)); }
  applyFault(slot: number, id: string, severity = 1) { return this.x.sk_fault(slot, this.schema.faults.findIndex((f) => f.id === id), severity) === 1; }
  guess(slot: number, g: Goal) { this.x.sk_guess(slot, ...this.goal(g)); }
  /** Improves the technique for this hill. Calls back with 0 to 1. */
  search(slot: number, g: Goal, progress?: (p: number) => void) {
    this.x.sk_search_begin(...this.goal(g));
    for (;;) { const p = this.x.sk_search_step(slot, 6); if (p >= 2) break; progress?.(p); }
    return this.x.sk_search_cost() as number;
  }
  run(slot: number, g: Goal): Run {
    const frames = this.x.sk_run(slot, ...this.goal(g)) as number, n = this.x.sk_line_count(slot);
    return {
      frames, data: this.f32(this.x.sk_frames(slot), frames * this.schema.stride).slice(), metrics: this.named([...this.schema.metrics, 'turns', 'finished', 'crashed'], this.x.sk_metrics(slot)),
      crash: this.text(this.x.sk_crash(slot)), line: this.f32(this.x.sk_line(slot), n * 2).slice(), tech: this.tech(slot), effort: this.f32(this.x.sk_effort(slot), frames * this.schema.effort).slice(),
    };
  }
  liveStart(x: number, y: number, speed: number, heading: number, switchStance = false) { this.x.sk_live_start(x, y, speed, heading, switchStance ? 1 : 0); }
  liveStep(dt: number, steer: number, brake: number, crouch: number, pop: boolean, spin: number) { return this.f32(this.x.sk_live_step(dt, steer, brake, crouch, pop ? 1 : 0, spin), this.schema.stride); }
  /** Why the live ride ended, or an empty text. */
  get liveCrash() { return this.text(this.x.sk_live_crash()); }
  /** Muscle work at the moment of the last live step. */
  liveEffort() { return this.f32(this.x.sk_live_effort(), this.schema.effort); }
}
