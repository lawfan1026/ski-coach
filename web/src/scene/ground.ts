// The snow: a height grid with a close-up patch that shows ski tracks as real grooves.
import * as THREE from 'three/webgpu';
import type { Engine, Num, Run } from '../engine';
import type { World } from './world';
import { skiLines, surfaceNoise, whiteNoise } from './textures';
import { placed } from './forest';
import { T } from './tsl';

/** Ski tracks for one skier, drawn from above into a picture the snow reads its shape from. */
export class Tracks {
  static readonly SPAN = 36;
  near = new THREE.RenderTarget(2048, 2048, { type: THREE.HalfFloatType, depthBuffer: false });
  far: THREE.RenderTarget;
  center = T.uniform(new THREE.Vector2());
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private mesh?: THREE.Mesh; private place!: THREE.InstancedBufferAttribute; private shape!: THREE.InstancedBufferAttribute; private n = 0; private free = false;
  private frameOf: Float32Array = new Float32Array(0);
  private last = { n: -1, x: 1e9, y: 1e9 };
  constructor(private width: number, private length: number) {
    this.far = new THREE.RenderTarget(512, Math.min(4096, Math.max(512, Math.round(length * 10))), { type: THREE.HalfFloatType, depthBuffer: false });
    for (const t of [this.near.texture, this.far.texture]) { t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; }
    this.camera.position.set(0, 0, 5);
  }
  /** Every place the skis pressed the snow. A clean carve leaves two thin lines, a skid a wide smear. */
  setRun(e: Engine, run: Run | null, gear: Num, softness: number) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh = undefined; }
    this.last.n = -1; this.n = 0; this.free = false;
    if (!run || run.frames < 2) return;
    this.begin(run.frames * 2); const S = e.schema.stride, when = this.frameOf;
    for (let f = 0; f < run.frames; f++) { const from = this.n; this.press(e, run.data, f * S, gear, softness); for (let k = from; k < this.n; k++) when[k] = f; }
    this.frameOf = when.slice(0, this.n);
  }
  /** Starts an empty record for riding by keyboard. */
  startLive(gear: Num) { this.setRun(null as any, null, gear, 0); this.begin(40000); this.free = true; }
  live(e: Engine, d: Float32Array, gear: Num, softness: number) { const from = this.n; this.press(e, d, 0, gear, softness); for (const a of [this.place, this.shape]) a.addUpdateRange(from * 4, (this.n - from) * 4), (a.needsUpdate = true); }
  /** Both skis at one moment. */
  private press(e: Engine, d: Float32Array, o: number, gear: Num, softness: number) {
    const a = e.at; if (!d[o + a.contact] || d[o + a.box] || this.n + 2 > this.place.count) return;
    const edge = Math.abs(d[o + a.edge]), slip = Math.abs(d[o + a.slip]), load = d[o + a.load], side = d[o + a.lean] > 0 ? 1 : -1, clean = Math.max(0, 1 - slip / 0.10), outer = d[o + a.outside];
    for (let i = 0; i < 2; i++) {
      const b = o + e.boneAt + (16 + i) * 7, qx = d[b + 3], qy = d[b + 4], qz = d[b + 5], qw = d[b + 6];
      const fx = 2 * (qx * qy - qw * qz), fy = 1 - 2 * (qx * qx + qz * qz), l = Math.hypot(fx, fy) || 1;
      const outside = (i === 1) === side < 0, share = outside ? outer : 1 - outer, bite = Math.min(1, edge / 0.9);
      const wide = Math.max(0.018, gear.waist * (1 - 0.82 * bite * clean));
      const shift = Math.sign(d[o + a.edge]) * bite * (gear.waist / 2 - wide / 2) * clean;
      (this.place.array as Float32Array).set([d[b] + (fy / l) * shift, d[b + 1] - (fx / l) * shift, fx / l, fy / l], this.n * 4);
      (this.shape.array as Float32Array).set([(gear.length / 2) * (0.96 - 0.62 * clean * bite), wide / 2, Math.min(1, (0.30 + 0.45 * bite + 0.35 * softness) * (0.35 + 1.1 * share * load)), Math.min(1, slip * 2.2 + 0.1)], this.n * 4);
      this.n++;
    }
  }
  private begin(max: number) {
    this.frameOf = new Float32Array(max); this.place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.shape = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('place', this.place); g.setAttribute('shape', this.shape); g.instanceCount = 1;
    const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending }) as any;
    m.blendEquation = THREE.MaxEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendEquationAlpha = THREE.MaxEquation; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor; m.toneMapped = false;
    const P = T.attribute('place', 'vec4'), Q = T.attribute('shape', 'vec4'), c = T.positionGeometry.xy, reach = Q.y.mul(1.9).add(0.03);
    m.positionNode = T.vec3(P.xy.add(P.zw.mul(c.y.mul(Q.x.add(0.04)))).add(T.vec2(P.w, P.z.negate()).mul(c.x.mul(reach))), 0);
    const v = T.varying(c.x.mul(reach)).abs(), half = T.varying(Q.y), u = T.varying(c.y).abs();
    const groove = T.smoothstep(half.add(0.008), half.sub(0.008).max(0), v).mul(T.smoothstep(1, 0.72, u)), berm = T.smoothstep(0.03, 0, v.sub(half.add(0.012)).abs()).mul(T.smoothstep(0.92, 0.6, u));
    m.colorNode = T.vec4(groove.mul(T.varying(Q.z)), berm.mul(T.varying(Q.z)), groove.mul(T.varying(Q.w)), 1); m.opacityNode = T.float(1);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  draw(r: THREE.WebGPURenderer, frame: number, x: number, y: number) {
    let lo = this.free ? this.n : 0, hi = this.free ? this.n : this.frameOf.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.frameOf[m] <= frame) lo = m + 1; else hi = m; }
    const cx = Math.round(x), cy = Math.round(y);
    if (lo === this.last.n && cx === this.last.x && cy === this.last.y) return;
    const grown = lo !== this.last.n;
    this.last = { n: lo, x: cx, y: cy };
    if (this.mesh) (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.max(1, lo), (this.mesh.visible = lo > 0);
    const old = r.getRenderTarget(), color = r.getClearColor(new THREE.Color()).clone() as any, alpha = r.getClearAlpha(), h = Tracks.SPAN / 2, c = this.camera;
    r.setClearColor(0x000000, 0);
    this.center.value.set(cx, cy);
    c.left = cx - h; c.right = cx + h; c.top = cy + h; c.bottom = cy - h; c.updateProjectionMatrix();
    r.setRenderTarget(this.near); r.render(this.scene, c);
    if (grown) { c.left = -this.width / 2; c.right = this.width / 2; c.top = this.length; c.bottom = 0; c.updateProjectionMatrix(); r.setRenderTarget(this.far); r.render(this.scene, c); }
    r.setRenderTarget(old); r.setClearColor(color, alpha);
  }
  dispose() { this.near.dispose(); this.far.dispose(); this.setRun(null as any, null, {}, 0); }
}

let shared: { noise: THREE.Texture; white: THREE.Texture; lines: THREE.Texture } | undefined;
export const noises = () => (shared ??= { noise: surfaceNoise(), white: whiteNoise(), lines: skiLines() });

/** Settings of the snow surface, shared by the hill and the land around it. */
export function snowUniforms() {
  return { hard: T.uniform(0.5), powder: T.uniform(0), crud: T.uniform(0), groomed: T.uniform(1), bumps: T.uniform(0), depth: T.uniform(0.05), wet: T.uniform(0), skied: T.uniform(0), grid: T.uniform(0) };
}
type SnowU = ReturnType<typeof snowUniforms>;

/** Builds the look of snow. `shape` gives height and slope from a map; `track` gives what skis have done to it. */
export function snowMaterial(world: World, s: SnowU, normalAt: any, track: null | ((xy: any) => any), xy: any, relief: any) {
  const { noise, white, lines } = noises(), m = new THREE.MeshStandardNodeMaterial() as any, u = world.u;
  const n = (scale: number, turn = 0) => { const c = Math.cos(turn), k = Math.sin(turn), p = T.vec2(xy.x.mul(c).sub(xy.y.mul(k)), xy.x.mul(k).add(xy.y.mul(c))); return T.texture(noise, p.div(scale)); };
  const soft = T.clamp(s.powder.mul(3).add(s.crud.mul(0.6)), 0, 1), big = n(23, 0.4), mid = n(6.1, 1.1), fine = n(1.35, 2.0), grain = n(0.24, 0.7);
  const un = (t: any) => t.rg.mul(2).sub(1), drift = un(T.texture(noise, xy.div(90)).level(5));
  // Wind and chop at each size, stronger where the snow is soft or cut up.
  let slope = un(mid).mul(T.mix(0.07, 0.17, soft).add(s.crud.mul(0.24))).add(un(fine).mul(T.mix(0.07, 0.06, soft).add(s.crud.mul(0.24)).add(s.hard.mul(0.04)))).add(un(grain).mul(T.mix(0.08, 0.05, soft))).add(un(big).mul(s.crud.mul(0.26).add(s.powder.mul(0.5)).add(0.08)));
  // Lines left by everyone who skied here before; they are pressed smooth, so they also catch the light.
  const old = T.texture(lines, xy.add(drift.mul(3)).div(T.vec2(24, 48))), older = T.texture(lines, xy.sub(drift.mul(3)).mul(T.vec2(-1, 1)).div(T.vec2(29, 61)).add(0.37)), worn = s.skied.mul(T.smoothstep(0.25, 0.65, big.a.mul(0.6).add(0.25)));
  slope = slope.add(old.rg.mul(2).sub(1).mul(1.25).add(older.rg.mul(2).sub(1).mul(0.9)).mul(worn));
  // Groomer ridges run down the hill; they fade before they would shimmer.
  const pitch = 0.05, w = T.fwidth(xy.x).div(pitch), lane = T.fract(xy.x.div(5.6).add(0.31)), seam = T.smoothstep(0.012, 0.0, lane.sub(0.5).abs());
  const ridge = T.cos(xy.x.div(pitch).mul(Math.PI * 2)).mul(T.smoothstep(0.55, 0.12, w)).mul(s.groomed).mul(T.mix(0.7, 1, mid.a)).mul(T.smoothstep(0.22, 0.05, relief.abs()));
  slope = slope.add(T.vec2(ridge.mul(0.42).add(seam.mul(s.groomed).mul(0.25).mul(T.sign(lane.sub(0.5)))), 0));
  let cut: any = T.float(0), polish: any = T.float(0), lump: any = T.float(0);
  if (track) {
    const e = Tracks.SPAN / 2048 * 1.5, rough = un(grain).mul(0.012), p = xy.add(rough), t0 = track(p), hx = track(p.add(T.vec2(e, 0))), hy = track(p.add(T.vec2(0, e)));
    const h = (t: any) => t.g.mul(t.r.oneMinus()).mul(0.45).sub(t.r);
    slope = slope.mul(T.mix(1, 0.45, t0.r)).add(T.vec2(h(hx).sub(h(t0)), h(hy).sub(h(t0))).mul(s.depth.div(e)).clamp(-1.3, 1.3));
    cut = t0.r; polish = t0.b; lump = t0.g.mul(t0.r.oneMinus());
  }
  // Slope is in hill axes (x across, y down); the world's Z runs up the hill.
  const base = normalAt, N = T.normalize(T.vec3(base.x.sub(slope.x), base.y, base.z.add(slope.y)));
  m.normalNode = T.transformNormalToView(N);
  // Ice shows where snow has been scraped away: steep faces, troughs, and the path of skidding skis.
  const bare = T.smoothstep(0.35, 0.75, mid.b.mul(0.55).add(big.b.mul(0.35)).add(T.smoothstep(0.05, -0.25, relief).mul(s.bumps).mul(0.5)).add(polish.mul(0.25)));
  const ice = T.clamp(T.smoothstep(0.62, 1.0, s.hard).mul(T.mix(0.35, 1, bare)).add(s.hard.mul(s.bumps).mul(bare).mul(0.35)), 0, 1).mul(soft.oneMinus());
  const deep = T.clamp(cut.mul(s.depth.mul(4).add(0.26)), 0, 0.6), low = T.smoothstep(0.06, -0.30, relief).mul(T.mix(0.22, 0.5, s.bumps));
  const swath = T.smoothstep(0.49, 0.51, T.fract(xy.x.div(11.2))).sub(0.5).mul(0.016).mul(s.groomed);
  let albedo = T.mix(T.vec3(0.905, 0.925, 0.955), T.vec3(0.62, 0.76, 0.86), ice.mul(0.75)).mul(T.mix(0.955, 1.02, fine.b.mul(0.5).add(mid.b.mul(0.5)))).add(swath);
  albedo = albedo.mul(T.mix(1, 0.93, old.b.max(older.b.mul(0.6)).mul(worn))).mul(T.mix(T.vec3(1), T.vec3(0.70, 0.82, 0.97), deep.add(low))).mul(T.mix(1, 1.03, lump));
  // A net of 2 m squares, heavier every 10 m, shows the shape of the snow while building.
  const net = (step: number, wide: number) => { const q = xy.div(step), d = T.fract(q.add(0.5)).sub(0.5).abs().div(T.fwidth(q).mul(wide)); return T.clamp(T.float(1).sub(d.x.min(d.y)), 0, 1).mul(T.smoothstep(0.5, 0.15, T.fwidth(q.x).max(T.fwidth(q.y)))); };
  albedo = albedo.mul(T.mix(T.vec3(1), T.vec3(0.42, 0.55, 0.72), net(2, 1.2).mul(0.42).max(net(10, 1.8).mul(0.8)).mul(s.grid)));
  m.colorNode = albedo;
  m.roughnessNode = T.clamp(T.mix(T.float(0.82), T.mix(0.42, 0.20, grain.b), ice).sub(polish.mul(0.16).mul(s.hard)).sub(s.wet.mul(0.25)), 0.12, 1);
  m.metalnessNode = T.float(0);
  // Light travels a little way through snow, so shaded sides glow blue instead of going dark.
  const L = u.sunDir, wrap = T.clamp(N.dot(L).add(0.42).div(1.42), 0, 1).sub(T.clamp(N.dot(L), 0, 1)).max(0);
  // Where light only grazes the snow, its flat triangles would shade each other in a saw-tooth. Ask for the shadow a little above the surface, but not under the skis.
  if (world.shadow) m.receivedShadowPositionNode = T.positionWorld.add(T.normalize(base).mul(T.smoothstep(0.55, 0.12, base.dot(L)).mul(T.smoothstep(1.4, 3.2, T.positionWorld.sub(world.shadow.mid).length())).mul(0.13).add(0.004)));
  const V = T.normalize(T.cameraPosition.sub(T.positionWorld)), H = T.normalize(V.add(L)), dist = T.cameraPosition.sub(T.positionWorld).length();
  // Sparkle: a few crystals in each cell are tilted just right to flash.
  const flash = (cell: number, near: number, far: number) => { const q = T.texture(white, T.floor(xy.div(cell)).add(0.5).div(256)), f = T.normalize(q.xyz.sub(0.5).mul(vec(1.5)).add(N)); return T.pow(T.clamp(f.dot(H), 0, 1), 900).mul(T.step(0.90, q.w)).mul(T.smoothstep(near, near * 1.6, dist).mul(T.smoothstep(far, far * 0.6, dist))); };
  const vec = (k: number) => T.vec3(k, k * 0.6, k);
  const glint = flash(0.006, 0.1, 5).add(flash(0.016, 3, 14)).add(flash(0.045, 9, 38)).mul(T.mix(1, 0.3, s.wet)).mul(ice.oneMinus());
  const lit = T.clamp(N.dot(L).mul(6), 0, 1);
  m.emissiveNode = albedo.mul(T.vec3(0.62, 0.80, 1.0)).mul(u.sunLight).mul(wrap).mul(0.036).add(u.sunLight.mul(glint).mul(lit).mul(9));
  return m;
}

/** Rows of the grid in one strip of the broad mesh. */
const ROWS = 64;

export class Ground {
  group = new THREE.Group();
  tracks: Tracks[] = [];
  snow = snowUniforms();
  /** Height above the hill's own flat plane, slope, and height above the smoothed hill. */
  private map: THREE.DataTexture; private cell: number; private mean: Float32Array; private strips: THREE.BufferGeometry[] = [];
  private spot = [T.uniform(new THREE.Vector2()), T.uniform(new THREE.Vector2())];
  private half: number; private fineness: number;
  readonly width: number; readonly length: number; readonly slope: number; readonly top: number;

  constructor(private world: World, e: Engine, public spec: Num) {
    const nx = e.nx, ny = e.ny, cell = e.info.cell, h = e.heights(), mean = e.mean(), W = (this.width = (nx - 1) * cell), L = (this.length = (ny - 1) * cell);
    this.top = h[nx >> 1]; this.slope = (h[(ny - 1) * nx + (nx >> 1)] - this.top) / L;
    this.map = new THREE.DataTexture(new Uint16Array(nx * ny * 4), nx, ny, THREE.RGBAFormat, THREE.HalfFloatType); this.map.minFilter = this.map.magFilter = THREE.LinearFilter; this.cell = cell; this.mean = mean; this.chart(h, 0, nx - 1, 0, ny - 1);
    const s = this.snow, moguls = Math.min(1, spec.mogulHeight * 2), bumpy = moguls > 0 || spec.jump > 0 || spec.rollerHeight > 0;
    s.hard.value = spec.hardness; s.powder.value = spec.powder; s.crud.value = Math.max(spec.crud, Math.min(0.5, spec.roughness * 4)); s.bumps.value = moguls; s.wet.value = spec.wet; s.skied.value = spec.powder > 0.08 ? 0 : spec.treeSpacing > 0 ? 0.6 : 0.45 + spec.crud * 0.6;
    s.groomed.value = Math.max(0, 1 - spec.powder * 14 - spec.crud * 3 - moguls * 4 - spec.roughness * 8 - (spec.treeSpacing > 0 ? 1 : 0) - Math.max(0, spec.hardness - 0.8) * 3);
    s.depth.value = 0.018 + 0.08 * (1 - spec.hardness) ** 2 + 0.55 * spec.powder + 0.05 * spec.crud;
    // Broad mesh in strips, so what is off screen is skipped.
    this.half = world.quality === 'high' ? 7 : 5;
    this.fineness = world.quality === 'high' ? 380 : world.quality === 'medium' ? 240 : 140;
    for (let v = 0; v < 2; v++) this.tracks.push(new Tracks(W, L));
    const mats = [0, 1].map((v) => this.material(v, false)), fine = [0, 1].map((v) => this.material(v, true));
    for (let j0 = 0; j0 < ny - 1; j0 += ROWS) {
      const n = Math.min(ROWS, ny - 1 - j0), P = new Float32Array(nx * (n + 1) * 3), I = new Uint32Array((nx - 1) * n * 6);
      for (let j = 0; j <= n; j++) for (let i = 0; i < nx; i++) P.set([e.info.x0 + i * cell, h[(j0 + j) * nx + i], -(j0 + j) * cell], (j * nx + i) * 3);
      let q = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; I[q++] = a; I[q++] = b; I[q++] = c; I[q++] = b; I[q++] = d; I[q++] = c; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); this.strips.push(g);
      mats.forEach((m, v) => { const o = new THREE.Mesh(g, m); o.layers.set(v + 1); o.receiveShadow = true; o.castShadow = bumpy; this.group.add(o); });
    }
    // Close-up patch: fine enough for a ski to leave a trench.
    const N = this.fineness, g = new THREE.PlaneGeometry(2, 2, N, N);
    fine.forEach((m, v) => { const o = new THREE.Mesh(g, m); o.layers.set(v + 1); o.receiveShadow = true; o.castShadow = bumpy && world.quality !== 'low'; o.frustumCulled = false; this.group.add(o); });
  }
  /** Writes height, slope and relief for part of the grid. */
  private chart(h: Float32Array, i0: number, i1: number, j0: number, j1: number) {
    const nx = this.map.image.width as number, ny = this.map.image.height as number, px = this.map.image.data as unknown as Uint16Array, F = THREE.DataUtils.toHalfFloat, cell = this.cell;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i, l = h[k - (i ? 1 : 0)], r = h[k + (i < nx - 1 ? 1 : 0)], u = h[k - (j ? nx : 0)], d = h[k + (j < ny - 1 ? nx : 0)];
      px[4 * k] = F(h[k] - this.top - this.slope * j * cell);
      px[4 * k + 1] = F((r - l) / (cell * ((i ? 1 : 0) + (i < nx - 1 ? 1 : 0)))); px[4 * k + 2] = F((d - u) / (cell * ((j ? 1 : 0) + (j < ny - 1 ? 1 : 0))));
      px[4 * k + 3] = F(h[k] - this.mean[k]);
    }
    this.map.needsUpdate = true;
  }
  /** Shows edited heights at once, for the part of the grid that changed. */
  reshape(h: Float32Array, i0: number, i1: number, j0: number, j1: number) {
    const nx = this.map.image.width as number, ny = this.map.image.height as number; this.chart(h, Math.max(0, i0 - 1), Math.min(nx - 1, i1 + 1), Math.max(0, j0 - 1), Math.min(ny - 1, j1 + 1));
    this.strips.forEach((g, s) => { const p = g.getAttribute('position') as THREE.BufferAttribute, from = s * ROWS, n = p.count / nx; if (from > j1 || from + n <= j0) return; for (let j = Math.max(0, j0 - from); j < Math.min(n, j1 - from + 1); j++) for (let i = i0; i <= i1; i++) p.setY(j * nx + i, h[(from + j) * nx + i]); p.needsUpdate = true; g.computeBoundingSphere(); });
  }
  private uv(xy: any) { return T.vec2(xy.x.add(this.width / 2).div(this.width).mul(1 - 1 / this.map.image.width).add(0.5 / this.map.image.width), xy.y.div(this.length).mul(1 - 1 / this.map.image.height).add(0.5 / this.map.image.height)); }
  private material(v: number, patch: boolean) {
    const t = this.tracks[v], half = this.half, W = this.width, L = this.length;
    const trackAt = (xy: any) => {
      const n = xy.sub(t.center).div(Tracks.SPAN), near = T.texture(t.near.texture, T.vec2(n.x.add(0.5), this.up(n.y))).level(0), far = T.texture(t.far.texture, T.vec2(xy.x.div(W).add(0.5), this.up(xy.y.div(L).sub(0.5)))).level(0);
      return T.mix(far, near, T.smoothstep(0.49, 0.45, T.max(n.x.abs(), n.y.abs())));
    };
    const hill = T.vec2(T.positionWorld.x, T.positionWorld.z.negate()), map = T.texture(this.map, this.uv(hill));
    const m = snowMaterial(this.world, this.snow, T.normalize(T.vec3(map.g.negate(), 1, map.b)), trackAt, hill, map.a);
    if (patch) {
      // The pushed-up edge is narrower than the gap between two points, so each point takes the average around it. Otherwise the edge turns into teeth.
      const step = half / this.fineness;
      const around = (xy: any) => { let sum: any = T.vec4(0); for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) sum = sum.add(trackAt(xy.add(T.vec2(i * step, j * step))).mul((2 - Math.abs(i)) * (2 - Math.abs(j)) / 16)); return sum; };
      const at = this.spot[v].add(T.positionGeometry.xy.mul(half)), h = T.texture(this.map, this.uv(at)).level(0), k = around(at), n = T.texture(noises().noise, at.div(1.35)).level(0).b.sub(0.5);
      const press = k.g.mul(k.r.oneMinus()).mul(0.45).sub(k.r).mul(this.snow.depth), lumps = n.mul(this.snow.crud.mul(0.10));
      m.positionNode = placed(T.vec3(at.x, h.r.add(at.y.mul(this.slope)).add(this.top).add(press).add(lumps), at.y.negate()));
      m.maskNode = T.positionWorld.x.abs().lessThan(W / 2).and(hill.y.greaterThan(0)).and(hill.y.lessThan(L));
    } else {
      const d = hill.sub(this.spot[v]).abs();
      m.maskNode = T.max(d.x, d.y).greaterThan(half - 0.12);
    }
    return m;
  }
  /** Pictures drawn on the card are stored top down in WebGPU and bottom up in WebGL. */
  private up(y: any) { return (this.world.renderer.backend as any).isWebGPUBackend ? T.float(0.5).sub(y) : y.add(0.5); }
  update(run: number[], x: number[], y: number[], n: number) {
    const cell = (this.half * 2) / this.fineness;
    for (let v = 0; v < n; v++) {
      this.spot[v].value.set(Math.round(x[v] / cell) * cell, Math.round(y[v] / cell) * cell);
      this.tracks[v].draw(this.world.renderer, run[v], x[v], y[v]);
    }
  }
  dispose() {
    this.group.removeFromParent(); this.map.dispose(); this.tracks.forEach((t) => t.dispose());
    this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); });
  }
}
