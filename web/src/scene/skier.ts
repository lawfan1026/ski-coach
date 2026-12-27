// The skier: one skinned body moved by the engine's bones, with skis and poles built to size.
import * as THREE from 'three/webgpu';
import type { Engine, Num } from '../engine';
import type { World } from './world';
import { noises } from './ground';
import { placed } from './forest';
import { T } from './tsl';

interface Pack { height: number; scale: number; count: number; parts: { name: string; start: number; count: number }[]; bones: { name: string; p: number[]; x: number[]; y: number[]; z: number[] }[]; position: string; normal: string; joints: string; weights: string; ao: string; index: string }
export function bytes(b64: string) { const t = atob(b64), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a.buffer; }
export const dataUrl = (name: string) => new URL(`data/${name}`, document.baseURI).href;
export async function loadJson<K>(name: string): Promise<K> { const r = await fetch(dataUrl(name)); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); }

export interface Colors { jacket: string; accent: string; pants: string; helmet: string; ski: string; lens: string }
export const COLORS: Colors = { jacket: '#0d3b27', accent: '#3f8f30', pants: '#15171a', helmet: '#17191c', ski: '#2f8f3f', lens: '#d8792a' };
/** Engine axes (x across, y down the hill, z up) to the picture's axes (y up, -z down the hill). */
const TURN = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

let geometry: { g: THREE.BufferGeometry; pack: Pack } | undefined;
async function body() {
  if (geometry) return geometry;
  const pack = await loadJson<Pack>('skier.json'), g = new THREE.BufferGeometry(), q = new Int16Array(bytes(pack.position)), P = new Float32Array(pack.count * 3);
  for (let i = 0; i < pack.count; i++) { P[3 * i] = (q[4 * i] / 32767) * pack.scale; P[3 * i + 1] = (q[4 * i + 1] / 32767) * pack.scale; P[3 * i + 2] = (q[4 * i + 2] / 32767) * pack.scale + 0.8; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(pack.normal)), 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(pack.joints)), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(pack.weights)), 4, true));
  const shade = new Uint8Array(bytes(pack.ao)), ao = new Float32Array(pack.count); shade.forEach((v, i) => (ao[i] = v / 255));
  g.setAttribute('shade', new THREE.BufferAttribute(ao, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(pack.index)), 1));
  pack.parts.forEach((p, i) => g.addGroup(p.start, p.count, i));
  return (geometry = { g, pack });
}

const smooth = (a: number, b: number, x: any) => T.smoothstep(a, b, x);
/** Cloth, plastic and glass, coloured by where each point sits on the body at rest. */
function materials(world: World, pack: Pack, c: Colors) {
  const { noise } = noises(), col = (h: string) => T.uniform(new THREE.Color(h)), shade = T.attribute('shade', 'float'), P = T.positionGeometry;
  const weave = (scale: number) => { const n = T.normalGeometry.abs(), a = T.texture(noise, P.yz.div(scale)), b = T.texture(noise, P.xz.div(scale)), d = T.texture(noise, P.xy.div(scale)); return a.mul(n.x).add(b.mul(n.y)).add(d.mul(n.z)).div(n.x.add(n.y).add(n.z)); };
  const make = (color: any, rough: any, opt: { sheen?: number; bump?: number; scale?: number; metal?: number; coat?: number; flutter?: boolean } = {}) => {
    const m = (opt.sheen || opt.coat ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial()) as any, w = weave(opt.scale ?? 0.12);
    m.colorNode = color.mul(T.mix(1, T.mix(0.86, 1.1, w.b), opt.bump ?? 0)); m.roughnessNode = T.float(rough); m.metalnessNode = T.float(opt.metal ?? 0); m.aoNode = T.mix(0.25, 1, shade);
    if (opt.bump) { const k = w.rg.mul(2).sub(1).mul(opt.bump * 0.35); m.normalNode = T.normalize(T.normalView.add(T.vec3(k.x, k.y, 0))); }
    if (opt.sheen) { m.sheenNode = T.vec3(opt.sheen); m.sheenRoughnessNode = T.float(0.45); }
    if (opt.coat) { m.clearcoatNode = T.float(opt.coat); m.clearcoatRoughnessNode = T.float(0.08); }
    if (opt.flutter) { const t = world.u.time, f = T.sin(P.z.mul(34).add(P.x.mul(21)).add(t.mul(31))).mul(T.sin(P.x.mul(17).sub(P.y.mul(26)).add(t.mul(23)))); m.positionNode = T.positionLocal.add(T.normalLocal.mul(f).mul(world.u.wind).mul(0.0035)); }
    return m;
  };
  const jacket = col(c.jacket), accent = col(c.accent), dark = T.vec3(0.012, 0.013, 0.015), pants = col(c.pants), helmet = col(c.helmet), bones = Object.fromEntries(pack.bones.map((b) => [b.name, b]));
  const local = (bone: string) => { const b = bones[bone], d = P.sub(T.vec3(...b.p)); return T.vec3(d.dot(T.vec3(...b.x)), d.dot(T.vec3(...b.y)), d.dot(T.vec3(...b.z))); };
  const ch = local('Chest'), line = (d: any, w: number) => smooth(w, w * 0.6, d.abs());
  // Bright yoke across the shoulders and down the sleeves, a front zip, chest and hand pockets.
  const sleeve = T.max(local('UpperArmL').z.negate().mul(smooth(-0.17, -0.20, P.x)), local('UpperArmR').z.negate().mul(smooth(0.17, 0.20, P.x)));
  const yoke = T.max(smooth(0.128, 0.132, ch.z.add(ch.x.abs().mul(0.18))), smooth(0.0, 0.004, sleeve).mul(smooth(-0.07, -0.05, ch.z)).mul(smooth(0.215, 0.211, sleeve)).mul(smooth(0.165, 0.17, P.x.abs())));
  const front = smooth(0.02, 0.05, ch.y), zip = line(P.x.sub(0.004), 0.0062).mul(front), pocket = line(P.x.sub(0.088).add(ch.z.mul(0.12)), 0.004).mul(smooth(0.02, 0.025, ch.z)).mul(smooth(0.135, 0.13, ch.z)).mul(front);
  const hand = line(P.x.abs().sub(0.135).sub(local('Pelvis').z.mul(0.35)), 0.004).mul(smooth(-0.06, -0.05, local('Pelvis').z)).mul(smooth(0.10, 0.09, local('Pelvis').z)).mul(smooth(0.02, 0.05, local('Pelvis').y));
  const seam = line(ch.z.add(ch.x.abs().mul(0.18)).sub(0.13), 0.0035).mul(smooth(0.2, 0.17, P.x.abs())), trim = T.clamp(zip.add(pocket).add(hand).add(seam.mul(0.6)), 0, 1);
  const shell = T.mix(T.mix(jacket, accent, yoke), dark, trim);
  const hem = smooth(0.006, 0, T.min(local('ShinL').z, local('ShinR').z).add(0.40).abs().sub(0.004)), thigh = line(local('ThighR').x.sub(0.072), 0.003).mul(smooth(-0.30, -0.29, local('ThighR').z)).mul(smooth(-0.14, -0.15, local('ThighR').z)).mul(smooth(0.1, 0.12, P.x));
  const by: Record<string, () => any> = {
    jacket: () => make(shell, 0.62, { sheen: 0.12, bump: 0.8, scale: 0.09, flutter: true }), hood: () => make(T.mix(jacket, accent, 1), 0.62, { sheen: 0.12, bump: 0.8, scale: 0.09 }),
    pants: () => make(T.mix(pants, dark, T.max(thigh, hem.mul(0.5))), 0.70, { sheen: 0.08, bump: 0.6, scale: 0.05, flutter: true }), helmet: () => make(helmet, 0.42, { coat: 0.35, bump: 0.05 }),
    lens: () => { const f = T.pow(T.clamp(T.normalView.z, 0, 1), 1.5), m = make(T.mix(T.vec3(0.10, 0.28, 0.75), col(c.lens), f), 0.06, { metal: 1, coat: 1 }); return m; },
    frame: () => make(dark, 0.5), strap: () => make(T.mix(accent, dark, line(local('Head').z.sub(0.14), 0.004)), 0.8, { bump: 0.6, scale: 0.02 }), gaiter: () => make(T.vec3(0.022, 0.024, 0.027), 0.85, { sheen: 0.1, bump: 0.6, scale: 0.02 }),
    glove: () => make(T.mix(dark.mul(1.6), accent, smooth(0.105, 0.108, T.max(local('HandL').z.mul(P.x.lessThan(0).select(1, 0)), local('HandR').z.mul(P.x.greaterThan(0).select(1, 0))))), 0.6, { bump: 0.7, scale: 0.03 }),
    shell: () => make(T.vec3(0.030, 0.032, 0.036), 0.34, { coat: 0.25 }), cuff: () => make(T.vec3(0.036, 0.038, 0.043), 0.34, { coat: 0.25 }), sole: () => make(T.vec3(0.33, 0.34, 0.35), 0.6), buckles: () => make(T.vec3(0.62, 0.63, 0.65), 0.3, { metal: 1 }),
  };
  return pack.parts.map((p) => { const n = by[p.name] ? p.name : p.name.slice(0, -1); return (by[n] ?? by.frame)(); });
}

/** Top sheet: our own artwork, mountains cut from a green field. */
function topsheet(color: string) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 2048;
  const g = c.getContext('2d')!, base = new THREE.Color(color), tone = (k: number) => '#' + base.clone().multiplyScalar(k).getHexString();
  const f = g.createLinearGradient(0, 0, 0, 2048); f.addColorStop(0, tone(1.25)); f.addColorStop(0.42, tone(0.8)); f.addColorStop(0.58, tone(0.7)); f.addColorStop(1, tone(1.1)); g.fillStyle = f; g.fillRect(0, 0, 128, 2048);
  const peak = (y: number, h: number, k: number, s: number) => { g.fillStyle = tone(k); g.beginPath(); g.moveTo(0, y); [[18, 0.45], [34, 0.25], [58, 1], [76, 0.62], [90, 0.78], [110, 0.3], [128, 0.5]].forEach(([x, q]) => g.lineTo(s > 0 ? x : 128 - x, y - h * q)); g.lineTo(128, y); g.closePath(); g.fill(); };
  for (let i = 0; i < 7; i++) { peak(420 - i * 18, 190 - i * 20, 0.35 + i * 0.16, i % 2 ? 1 : -1); peak(1960 - i * 18, 190 - i * 20, 0.35 + i * 0.16, i % 2 ? -1 : 1); }
  g.fillStyle = 'rgba(235,245,235,.9)'; g.fillRect(60, 520, 8, 230); g.fillRect(60, 1290, 8, 230);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** A ski lying along +Y with its base at z = 0, from the tail to the tip. */
function skiShape(gear: Num) {
  const L = gear.length, rows = 72, P: number[] = [], U: number[] = [], S: number[] = [], I: number[] = [];
  const width = (u: number) => {
    // Sidecut between the widest points, then rounded ends.
    const a = 0.07, b = 0.86, w = u < 0.46 ? gear.waist + (gear.tail - gear.waist) * Math.min(1, (0.46 - u) / (0.46 - a)) ** 2 : gear.waist + (gear.tip - gear.waist) * Math.min(1, (u - 0.46) / (b - 0.46)) ** 2;
    if (u > b) return gear.tip * Math.sqrt(Math.max(0, 1 - ((u - b) / (1 - b)) ** 2.3)); if (u < a) return gear.tail * (0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - ((a - u) / a) ** 2))); return w;
  };
  const thick = (u: number) => 0.0025 + 0.0155 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 1.2, lift = (u: number) => 0.062 * Math.max(0, (u - 0.80) / 0.20) ** 2 + 0.026 * Math.max(0, (0.09 - u) / 0.09) ** 2;
  // Cross-section: base, edge, side wall, bevel, top, and back round.
  const ring: [number, number, number][] = [[-1, 0, 0], [1, 0, 0], [1, 0, 1], [1, 0.12, 1], [1, 0.12, 2], [0.985, 0.8, 2], [0.985, 0.8, 3], [0.94, 1, 3], [-0.94, 1, 3], [-0.985, 0.8, 3], [-0.985, 0.8, 2], [-1, 0.12, 2], [-1, 0.12, 1], [-1, 0, 1]];
  for (let j = 0; j <= rows; j++) {
    const u = 0.5 - 0.5 * Math.cos(Math.PI * (j / rows)) * (1 - 0.35 * Math.sin(Math.PI * (j / rows)) ** 2), w = Math.max(0.002, width(u)) / 2;
    for (const [x, z, k] of ring) { P.push(x * w, (u - 0.5) * L, lift(u) + z * thick(u)); U.push(x * (w / (gear.tip / 2)) * 0.5 + 0.5, u); S.push(k); }
  }
  const n = ring.length;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n; if (ring[i][2] !== ring[k][2]) continue; const a = j * n + i, b = j * n + k; I.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('kind', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** Toe piece, heel piece and plates. */
function binding() {
  const parts: [number, number, number, number, number, number, number][] = [[0, 0.015, 0.024, 0.052, 0.36, 0.010, 0], [0, 0.212, 0.052, 0.074, 0.072, 0.040, 0], [0, 0.178, 0.050, 0.082, 0.020, 0.028, 1], [0, 0.238, 0.066, 0.046, 0.030, 0.014, 1], [0, -0.158, 0.058, 0.066, 0.060, 0.054, 0], [0, -0.196, 0.076, 0.040, 0.050, 0.018, 1], [-0.045, -0.115, 0.032, 0.012, 0.075, 0.009, 1], [0.045, -0.115, 0.032, 0.012, 0.075, 0.009, 1]];
  const P: number[] = [], N: number[] = [], K: number[] = [], I: number[] = [];
  for (const [x, y, z, w, l, h, k] of parts) { const b = new THREE.BoxGeometry(w, l, h, 2, 2, 2), p = b.getAttribute('position'), at = P.length / 3; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), r = Math.min(w, l, h) * 0.32, q = v.clone().clamp(new THREE.Vector3(-w / 2 + r, -l / 2 + r, -h / 2 + r), new THREE.Vector3(w / 2 - r, l / 2 - r, h / 2 - r)), d = v.clone().sub(q).normalize(); q.addScaledVector(d, r); P.push(q.x + x, q.y + y, q.z + z); N.push(d.x, d.y, d.z); K.push(k); } for (const i of b.index!.array) I.push(i + at); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); return g;
}
/** Shaft, grip, strap and basket. The hand is at the origin and the tip at z = -length. */
function pole(length: number) {
  const rows: [number, number, number][] = [[0.085, 0.004, 1], [0.082, 0.017, 1], [0.068, 0.018, 1], [0.050, 0.0145, 1], [0.012, 0.0155, 1], [-0.030, 0.0148, 1], [-0.060, 0.0165, 1], [-0.064, 0.0088, 1], [-0.065, 0.0088, 0], [-length * 0.55, 0.0082, 0], [-length + 0.075, 0.0062, 0], [-length + 0.074, 0.0125, 1], [-length + 0.066, 0.040, 1], [-length + 0.060, 0.041, 1], [-length + 0.062, 0.012, 1], [-length + 0.040, 0.0072, 1], [-length + 0.006, 0.0042, 2], [-length, 0.0015, 2]];
  const P: number[] = [], K: number[] = [], I: number[] = [], n = 14;
  rows.forEach(([z, r, k]) => { for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; P.push(Math.cos(a) * r, Math.sin(a) * r, z); K.push(k); } });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
}

const pick = (values: [number, number, number][]) => { const k = T.attribute('kind', 'float'); let out: any = T.vec3(...values[0]); values.slice(1).forEach((v, i) => (out = T.select(k.greaterThan(i + 0.5), T.vec3(...v), out))); return out; };
const pickN = (values: any[]) => { const k = T.attribute('kind', 'float'); let out: any = T.float(values[0]); values.slice(1).forEach((v, i) => (out = T.select(k.greaterThan(i + 0.5), v, out))); return out; };

export class Skier {
  group = new THREE.Group();
  /** Middle of the body and of the feet, for cameras. */
  chest = new THREE.Vector3(); feet = new THREE.Vector3(); head = new THREE.Vector3(); gaze = new THREE.Vector3(); bones: THREE.Matrix4[] = [];
  private mesh!: THREE.SkinnedMesh; private things: THREE.Object3D[] = [];
  private bend = [T.uniform(0), T.uniform(0)]; private headless = T.uniform(0);
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);

  static async create(world: World, e: Engine, bodySize: Num, gear: Num, layer: number, colors = COLORS) {
    const s = new Skier(), { g, pack } = await body();
    const bones = pack.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; return o; });
    const inverse = pack.bones.map((b) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...(b.x as [number, number, number])), new THREE.Vector3(...(b.y as [number, number, number])), new THREE.Vector3(...(b.z as [number, number, number]))).setPosition(b.p[0], b.p[1], b.p[2]).invert());
    s.scale = bodySize.height / pack.height;
    const skins = materials(world, pack, colors), neck = pack.bones.find((b) => b.name === 'Head')!.p[2];
    // Seen through the skier's own eyes, the head is left out of the picture but keeps its shadow.
    for (const m of skins as any[]) { m.maskNode = s.headless.lessThan(0.5).or(T.positionGeometry.z.lessThan(neck + 0.03)); m.maskShadowNode = T.bool(true); }
    s.mesh = new THREE.SkinnedMesh(g, skins); s.mesh.bind(new THREE.Skeleton(bones, inverse), new THREE.Matrix4()); s.mesh.frustumCulled = false;
    const top = topsheet(colors.ski), sheet = T.texture(top, T.uv());
    const skiMat = (i: number) => {
      const m = new THREE.MeshPhysicalNodeMaterial() as any, k = T.attribute('kind', 'float'), v = T.positionLocal.y.div(gear.length / 2);
      m.colorNode = T.select(k.greaterThan(2.5), sheet.rgb, pick([[0.015, 0.015, 0.017], [0.55, 0.56, 0.58], [0.02, 0.022, 0.02]])); m.roughnessNode = pickN([0.35, 0.25, 0.5, 0.32]); m.metalnessNode = pickN([0, 1, 0, 0]); m.clearcoatNode = pickN([0, 0, 0, 0.5]); m.clearcoatRoughnessNode = T.float(0.15);
      // Pressure in a turn bows the ski, tips up against the middle.
      m.positionNode = placed(T.positionLocal.add(T.vec3(0, 0, v.mul(v).mul(this_bend(i))))); return m;
    };
    const this_bend = (i: number) => s.bend[i];
    const hold = new THREE.MeshStandardNodeMaterial() as any; hold.colorNode = pick([[0.02, 0.021, 0.024], [0.42, 0.43, 0.45]]); hold.roughnessNode = T.float(0.42);
    const rod = new THREE.MeshStandardNodeMaterial() as any; rod.colorNode = T.select(T.attribute('kind', 'float').greaterThan(0.5), pick([[0, 0, 0], [0.02, 0.02, 0.022], [0.6, 0.6, 0.62]]), T.mix(T.uniform(new THREE.Color(colors.accent)).mul(0.9), T.vec3(0.02, 0.021, 0.023), T.step(T.fract(T.positionLocal.z.mul(1.7).add(0.35)), 0.78))); rod.roughnessNode = pickN([0.25, 0.7, 0.3]); rod.metalnessNode = pickN([0.35, 0, 1]);
    const ski = skiShape(gear), bind = binding(), stick = pole(e.schema.skeleton.pole * s.scale);
    for (let i = 0; i < 4; i++) {
      const o = new THREE.Group(); o.matrixAutoUpdate = false;
      if (i < 2) o.add(new THREE.Mesh(ski, skiMat(i)), new THREE.Mesh(bind, hold)); else o.add(new THREE.Mesh(stick, rod));
      s.things.push(o); s.group.add(o);
    }
    s.group.add(s.mesh);
    s.group.traverse((o) => { o.layers.set(layer); o.castShadow = o.receiveShadow = true; if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
    s.bones = Array.from({ length: 20 }, () => new THREE.Matrix4());
    return s;
  }
  private scale = 1; get size() { return this.scale; }
  setLayer(...layers: number[]) { this.group.traverse((o) => { o.layers.disableAll(); layers.forEach((l) => o.layers.enable(l)); }); }
  hideHead(on: boolean) { this.headless.value = on ? 1 : 0; }

  /** Poses the skier from two neighbouring frames, `t` of the way between them. */
  pose(e: Engine, a: Float32Array, ao: number, b: Float32Array, bo: number, t: number) {
    const m = new THREE.Matrix4();
    for (let i = 0; i < 20; i++) {
      const j = ao + e.boneAt + i * 7, k = bo + e.boneAt + i * 7, big = i < 16 ? this.scale : 1;
      this.p.set(a[j] + (b[k] - a[j]) * t, a[j + 1] + (b[k + 1] - a[j + 1]) * t, a[j + 2] + (b[k + 2] - a[j + 2]) * t);
      this.q.set(a[j + 3], a[j + 4], a[j + 5], a[j + 6]); this.q2.set(b[k + 3], b[k + 4], b[k + 5], b[k + 6]); this.q.slerp(this.q2, t);
      m.compose(this.p, this.q, this.one.setScalar(big)).premultiply(TURN); this.bones[i].copy(m);
      if (i < 16) this.mesh.skeleton.bones[i].matrixWorld.copy(m); else { this.things[i - 16].matrix.copy(m); this.things[i - 16].matrixWorldNeedsUpdate = true; }
    }
    const v = (n: string) => a[ao + e.at[n]] + (b[bo + e.at[n]] - a[ao + e.at[n]]) * t, lean = v('lean'), load = v('contact') > 0.5 ? v('load') : 0, out = v('outside');
    for (let i = 0; i < 2; i++) { const share = (i === 1) === lean < 0 ? out : 1 - out; this.bend[i].value = Math.min(0.055, 0.030 * load * share * 2 * Math.min(1, Math.abs(v('edge')) / 0.6)) - 0.004; }
    this.feet.set(v('footX'), v('footZ'), -v('footY')); this.chest.setFromMatrixPosition(this.bones[2]); this.head.set(0, 0.10, 0.15).applyMatrix4(this.bones[3]); this.gaze.set(v('gazeX'), v('gazeZ'), -v('gazeY')).normalize();
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { const m = o as THREE.Mesh; for (const k of [m.material].flat()) (k as THREE.Material)?.dispose?.(); }); }
}
