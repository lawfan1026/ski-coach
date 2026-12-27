// Real mountains: heights, forest and named runs, and the land drawn around any hill.
import * as THREE from 'three/webgpu';
import type { Engine, Hill, Num } from '../engine';
import type { World } from './world';
import { snowMaterial, snowUniforms, noises } from './ground';
import { bytes, loadJson } from './skier';
import { T } from './tsl';

interface Layer { half: number; step: number; n: number; z: string; cover: string }
export interface NamedRun { n: string; d: string; g: string; len: number; drop: number; top: number; pitch: number; at: number; p: number[] }
interface RegionFile { region: string; name: string; lon: number; lat: number; inner: Layer; outer: Layer; runs: NamedRun[]; lifts: { n: string; c: string; p: number[] }[] }

async function unzip(b64: string) { return new Response(new Blob([bytes(b64)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
class Grid {
  constructor(readonly half: number, readonly step: number, readonly n: number, readonly z: Float32Array, readonly cover: Uint8Array) {}
  static async open(l: Layer) {
    const d = new Int16Array(await unzip(l.z)), z = new Float32Array(d.length);
    for (let j = 0; j < l.n; j++) { let v = 0; for (let i = 0; i < l.n; i++) { v += d[j * l.n + i]; z[j * l.n + i] = v / 5; } }
    return new Grid(l.half, l.step, l.n, z, new Uint8Array(await unzip(l.cover)));
  }
  inside(x: number, y: number, margin = 0) { const h = this.half - margin; return Math.abs(x) < h && Math.abs(y) < h; }
  /** Smooth height between the measured points. */
  height(x: number, y: number) {
    const u = Math.min(this.n - 1.001, Math.max(0, (x + this.half) / this.step)), v = Math.min(this.n - 1.001, Math.max(0, (this.half - y) / this.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = this.n;
    const c = (t: number, p: number, q: number, r: number, s: number) => q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
    const row = (k: number) => { const o = Math.min(n - 1, Math.max(0, k)) * n, at = (m: number) => this.z[o + Math.min(n - 1, Math.max(0, m))]; return c(a, at(i - 1), at(i), at(i + 1), at(i + 2)); };
    return c(b, row(j - 1), row(j), row(j + 1), row(j + 2));
  }
  /** Share of the ground under trees, 0 to 1, or -1 on water. */
  trees(x: number, y: number) {
    const u = Math.min(this.n - 1.001, Math.max(0, (x + this.half) / this.step)), v = Math.min(this.n - 1.001, Math.max(0, (this.half - y) / this.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const at = (p: number, q: number) => this.cover[q * this.n + p]; if (at(Math.round(u), Math.round(v)) === 255) return -1;
    const k = (p: number, q: number) => { const c = at(p, q); return c === 255 ? 0 : c / 200; }; return (k(i, j) * (1 - a) + k(i + 1, j) * a) * (1 - b) + (k(i, j + 1) * (1 - a) + k(i + 1, j + 1) * a) * b;
  }
}

interface Steep { at: number; pitch: number; /** A road or traverse. */ trail: boolean }
export class Region {
  static cache = new Map<string, Promise<Region>>();
  static open(name: string) { let r = this.cache.get(name); if (!r) this.cache.set(name, (r = (async () => { const f = await loadJson<RegionFile>(`${name}.json`); return new Region(f, await Grid.open(f.inner), await Grid.open(f.outer)); })())); return r; }
  constructor(readonly file: RegionFile, readonly inner: Grid, readonly outer: Grid) {}
  height(x: number, y: number) {
    const e = this.inner.half - Math.max(Math.abs(x), Math.abs(y));
    if (e <= 0) return this.outer.height(x, y); if (e > 600) return this.inner.height(x, y);
    const t = e / 600; return this.inner.height(x, y) * t + this.outer.height(x, y) * (1 - t);
  }
  trees(x: number, y: number) { return (this.inner.inside(x, y, 60) ? this.inner : this.outer).trees(x, y); }
  toLocal(lon: number, lat: number): [number, number] { const k = Math.PI / 180, R = 6371008; return [(lon - this.file.lon) * k * R * Math.cos(((lat + this.file.lat) / 2) * k), (lat - this.file.lat) * k * 6367400]; }
  toLonLat(x: number, y: number): [number, number] { const k = Math.PI / 180, R = 6371008, lat = this.file.lat + y / (k * 6367400); return [this.file.lon + x / (k * R * Math.cos(((lat + this.file.lat) / 2) * k)), lat]; }

  /** Steepest stretch of the run itself. Roads and traverses cross slopes far steeper than they are. */
  steepest(run: NamedRun): Steep { let s = this.steep.get(run); if (!s) this.steep.set(run, (s = this.measure(run))); return s; }
  private steep = new Map<NamedRun, Steep>();
  private measure(run: NamedRun): Steep {
    let far = 0; for (let i = 0; i + 3 < run.p.length; i += 2) far += Math.hypot(run.p[i + 2] - run.p[i], run.p[i + 3] - run.p[i + 1]); const step = 10, n = Math.floor(far / step), z = Array.from({ length: n + 1 }, (_, i) => this.height(...along(run.p, i * step))), k = Math.min(n, 10); let best = 0, at = 0;
    for (let i = 0; i + k <= n; i++) { const g = (z[i] - z[i + k]) / (k * step); if (g > best) { best = g; at = i * step; } } const own = (Math.atan(best) * 180) / Math.PI, trail = n > 3 && (own < run.pitch * 0.5 || (own < run.pitch * 0.7 && (run.d === 'green' || /traverse|road|trail|ski out|skiout|avenue|boulevard/i.test(run.n)))); return trail ? { at, pitch: own, trail } : { at: run.at, pitch: run.pitch, trail };
  }
  /** Cuts a straight piece of slope, following the fall line from a point on the run. A road or traverse follows its own line instead, cut level into the hill. */
  hill(run: NamedRun, length = 260, width = 64): Hill {
    const { at, trail } = this.steepest(run); if (trail) return this.trail(run, at);
    const q = along(run.p, at), dir = this.fallLine(q[0], q[1], length * 0.75), b = Math.atan2(dir[0], dir[1]), w = Math.round(width / 4) + 1, l = Math.round(length / 4) + 1, z = new Float32Array(w * l);
    const start = [q[0] - dir[0] * 14, q[1] - dir[1] * 14];
    for (let j = 0; j < l; j++) for (let i = 0; i < w; i++) { const x = (i / (w - 1) - 0.5) * width, y = (j / (l - 1)) * length, p = place(start, b, x, y); z[j * w + i] = this.height(p[0], p[1]); }
    const mid = (w - 1) >> 1, top = z[mid], third = Math.floor(l / 3), deg = (a: number, c: number) => (Math.atan((z[a * w + mid] - z[c * w + mid]) / ((c - a) * (length / (l - 1)))) * 180) / Math.PI;
    for (let k = 0; k < z.length; k++) z[k] -= top;
    const [lon, lat] = this.toLonLat(start[0], start[1]);
    return { name: run.n, heights: { w, l, z }, place: { region: this.file.region, lon, lat, bearing: (b * 180) / Math.PI }, spec: { width, length, cell: length * width > 14000 ? 0.25 : 0.2, pitch: Math.max(4, deg(0, third * 2)), pitch2: Math.max(3, deg(third * 2, l - 1)) }, about: `${this.file.name}, ${Math.round(top)} m` };
  }
  private trail(run: NamedRun, at: number): Hill {
    const length = 200, width = 26, a = along(run.p, at), e = along(run.p, at + 100), b = Math.atan2(e[0] - a[0], e[1] - a[1]), w = Math.round(width / 2) + 1, l = Math.round(length / 4) + 1, z = new Float32Array(w * l), top = this.height(...a), drop = (top - this.height(...e)) / Math.max(20, Math.hypot(e[0] - a[0], e[1] - a[1])), slope = Math.max(0.05, drop);
    // The groomed bed is level from side to side; past its edges the hill it crosses takes over.
    for (let j = 0; j < l; j++) for (let i = 0; i < w; i++) { const x = (i / (w - 1) - 0.5) * width, y = (j / (l - 1)) * length, p = place(a, b, x, 40), m = place(a, b, 0, 40), out = Math.max(0, Math.abs(x) - 8), t = Math.min(1, out / 5); z[j * w + i] = -y * slope + (this.height(p[0], p[1]) - this.height(m[0], m[1])) * t * t * 0.8; }
    const [lon, lat] = this.toLonLat(a[0], a[1]), pitch = (Math.atan(slope) * 180) / Math.PI; return { name: run.n, heights: { w, l, z }, place: { region: this.file.region, lon, lat, bearing: (b * 180) / Math.PI }, spec: { width, length, cell: 0.2, pitch, pitch2: pitch }, about: `${this.file.name}, ${Math.round(top)} m` };
  }
  fallLine(x: number, y: number, length: number): [number, number] {
    const x0 = x, y0 = y, h = 18; let gx = 0, gy = -1;
    for (let s = 0; s < length; s += 8) { const a = this.height(x - h, y) - this.height(x + h, y), b = this.height(x, y - h) - this.height(x, y + h), l = Math.hypot(a, b); if (l < 0.8) break; gx = a / l; gy = b / l; x += gx * 8; y += gy * 8; }
    const d = Math.hypot(x - x0, y - y0); return d > 20 ? [(x - x0) / d, (y - y0) / d] : [gx, gy];
  }
}
/** Hill position (x across to the skier's right, y down) to metres east and north. */
export function place(start: ArrayLike<number>, bearing: number, x: number, y: number): [number, number] { const s = Math.sin(bearing), c = Math.cos(bearing); return [start[0] + s * y + c * x, start[1] + c * y - s * x]; }
export function along(p: number[], at: number): [number, number] {
  let s = 0; for (let i = 0; i + 3 < p.length; i += 2) { const d = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (s + d >= at) { const t = (at - s) / d; return [p[i] + (p[i + 2] - p[i]) * t, p[i + 1] + (p[i + 3] - p[i + 1]) * t]; } s += d; }
  return [p[p.length - 2], p[p.length - 1]];
}
/** Made-up hills sit here, on an open slope high on Whistler looking across the valley. */
export const HOME = { region: 'whistler', lon: -122.9405, lat: 50.0725, bearing: 338 };

/** The land from the edge of the hill out to the horizon. */
export class Surround {
  group = new THREE.Group();
  snow = snowUniforms();
  private start: [number, number]; private bearing: number; private real: boolean; private drop: number;
  constructor(private world: World, private region: Region, private e: Engine, hill: Hill, spec: Num, private width: number, private length: number) {
    const at = hill.place ?? HOME; this.start = region.toLocal(at.lon, at.lat); this.bearing = (at.bearing * Math.PI) / 180; this.real = !!hill.place;
    this.drop = (e.height(0, length) - e.height(0, 0)) / length;
    this.snow.hard.value = 0.5; this.snow.powder.value = 0.12; this.snow.crud.value = 0.42; this.snow.skied.value = 0.5; this.snow.groomed.value = 0; this.snow.bumps.value = 0; this.snow.wet.value = spec.wet;
    this.group.add(this.land(world.quality === 'low' ? 170 : 250));
    this.mean = undefined;
  }
  private mean?: Float32Array;
  private edge(x: number, y: number) { const m = (this.mean ??= this.e.mean()), nx = this.e.nx, ny = this.e.ny, c = this.e.info.cell, i = Math.round((x + this.width / 2) / c), j = Math.round(y / c); return m[Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))]; }
  /** A made-up hill rather than a named run. */
  get made() { return !this.real; }
  world2real(x: number, y: number) { return place(this.start, this.bearing, x, y); }
  /** Height of the land at a point given in the hill's own axes. */
  height(x: number, y: number) {
    const cx = Math.min(this.width / 2, Math.max(-this.width / 2, x)), cy = Math.min(this.length, Math.max(0, y)), d = Math.hypot(x - cx, y - cy), a = this.world2real(x, y), b = this.world2real(cx, cy);
    const real = this.region.height(a[0], a[1]) - this.region.height(b[0], b[1]), base = this.edge(cx, cy);
    if (this.real) return base + real;
    const t = Math.min(1, d / 420), w = t * t * (3 - 2 * t); return base + (this.drop * (y - cy) * 0.9 + Math.sin(x * 0.021 + 1) * Math.sin(y * 0.017) * Math.min(6, d * 0.05)) * (1 - w) + real * w;
  }
  trees(x: number, y: number) { const a = this.world2real(x, y); return this.region.trees(a[0], a[1]); }
  /** Metres above the sea. Lakes higher than the coast are frozen under snow in winter. */
  private altitude(x: number, y: number) { const a = this.world2real(x, y); return this.region.height(a[0], a[1]); }

  private land(n: number) {
    const P = new Float32Array(n * n * 3), C = new Float32Array(n * n * 2), I = new Uint32Array((n - 1) * (n - 1) * 6), W = this.width / 2, L = this.length / 2;
    // Points crowd near the hill and thin out toward the horizon.
    const axis = (half: number) => Float64Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * 2 - 1, a = Math.abs(u), near = 0.42; return Math.sign(u) * (a < near ? (a / near) * (half + 60) : half + 60 + 20000 * ((a - near) / (1 - near)) ** 3.4 + 260 * ((a - near) / (1 - near))); });
    const X = axis(W), Y = axis(L);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = X[i], y = Y[j] + L; let c = this.trees(x, y), z = this.height(x, y);
      const out = Math.max(Math.abs(x) - W, Math.abs(y - L) - L); if (out < 0) z -= Math.min(2.5, -out * 0.35);
      P[3 * k] = x; P[3 * k + 1] = z; P[3 * k + 2] = -y; C[2 * k] = Math.max(0, c); C[2 * k + 1] = c < 0 && this.altitude(x, y) < 40 ? 1 : 0;
    }
    let q = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; I[q++] = a; I[q++] = b; I[q++] = c; I[q++] = b; I[q++] = d; I[q++] = c; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('cover', new THREE.BufferAttribute(C, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeVertexNormals();
    const hill = T.vec2(T.positionWorld.x, T.positionWorld.z.negate()), N = T.normalWorldGeometry, m = snowMaterial(this.world, this.snow, N, null, hill, T.float(0)), cover = T.attribute('cover', 'vec2');
    const { noise } = noises(), rough = T.texture(noise, hill.div(190)), rough2 = T.texture(noise, hill.div(37)), dist = T.positionWorld.sub(T.cameraPosition).length();
    // Bare rock on faces too steep to hold snow; the far forest is a dark, uneven nap.
    const rock = T.smoothstep(0.69, 0.55, N.y.add(rough.b.sub(0.5).mul(0.26)).add(rough2.b.sub(0.5).mul(0.16))), wood = T.smoothstep(0.26, 0.60, cover.x.add(rough2.b.sub(0.5).mul(0.42)).add(rough.b.sub(0.5).mul(0.34))).mul(T.smoothstep(0.14, 0.38, cover.x)).mul(T.smoothstep(160, 620, dist)), sea = cover.y;
    // One dark crown per few metres up close; far away they blend into an even, slightly broken cloth.
    const tint = T.texture(noise, hill.div(7.3)), wide = T.texture(noise, hill.div(830)), broad = T.texture(noise, hill.div(3100)), here = T.smoothstep(3200, 900, dist), blur = T.smoothstep(1500, 300, dist), crown = tint.b.sub(0.5).mul(1.5).mul(blur).add(rough2.a.sub(0.5).mul(0.9).mul(blur.mul(0.7).add(0.3)).mul(here)).add(rough.a.sub(0.5).mul(0.5).mul(here)).add(wide.b.sub(0.5).mul(0.5)).add(broad.b.sub(0.5).mul(0.6)).add(0.46);
    const forest = T.mix(T.vec3(0.018, 0.034, 0.028), T.vec3(0.235, 0.275, 0.300), T.clamp(crown, 0, 1).pow(1.6)), stone = T.mix(T.vec3(0.10, 0.10, 0.105), T.vec3(0.23, 0.22, 0.21), rough2.a);
    m.colorNode = T.mix(T.mix(T.mix(m.colorNode, stone, rock), forest, wood), T.vec3(0.035, 0.060, 0.075), sea);
    m.emissiveNode = m.emissiveNode.mul(T.max(T.max(rock, wood), sea).oneMinus()); m.roughnessNode = T.mix(T.mix(m.roughnessNode, 0.95, T.max(rock, wood)), 0.12, sea);
    const inX = T.positionWorld.x.abs().sub(W - 0.8), inY = hill.y.sub(L).abs().sub(L - 0.8); m.maskNode = T.max(inX, inY).greaterThan(0);
    const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; o.layers.enable(0); return o;
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); }); }
}
