// Snow-laden firs: full branches close to the hill, lighter ones behind, flat pictures in the distance.
import * as THREE from 'three/webgpu';
import type { World } from './world';
import { bytes, loadJson } from './skier';
import { noises } from './ground';
import { STILL } from './shadows';
import { T } from './tsl';

interface Pack { kinds: { lods: { count: number; position: string; normal: string; uv: string; index: string }[] }[] }
let loading: Promise<{ pack: Pack; branch: THREE.Texture; branchN: THREE.Texture; far: THREE.Texture; farN: THREE.Texture }> | undefined;
function assets() {
  return (loading ??= (async () => {
    const l = new THREE.TextureLoader(), get = async (n: string, color: boolean) => { const t = await l.loadAsync(new URL(`data/${n}.webp`, document.baseURI).href); t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
    const [pack, branch, branchN, far, farN] = await Promise.all([loadJson<Pack>('trees.json'), get('branch', true), get('branch_n', false), get('far', true), get('far_n', false)]);
    return { pack, branch, branchN, far, farN };
  })());
}
/** x, up, z, height for each tree. A height below zero marks a tree on the run itself: slim, with no branches at head height. */
export interface Stand { near: number[]; mid: number[]; far: number[] }
/** Tells the smoothing step where a moved point was, as well as where it is. */
export const placed = (p: any) => T.Fn(() => { const v = p.toVar(); T.positionPrevious.assign(v); return v; })();

/** Needles are dark green under the snow that lies on them. */
const needles = (c: any, from = 0.30, to = 0.62) => { const l = c.g, snow = T.smoothstep(from, to, l); return T.mix(T.vec3(0.42, 0.66, 0.46).mul(l).mul(0.62), T.vec3(0.90, 0.93, 0.97).mul(l.mul(0.35).add(0.62)), snow); };

export class Forest {
  group = new THREE.Group();
  static async create(world: World, s: Stand) {
    const f = new Forest(), a = await assets(), put = (list: number[], lod: 0 | 1) => { for (let k = 0; k < a.pack.kinds.length; k++) { const mine: number[] = []; for (let i = 0; i < list.length; i += 4) if ((i / 4) % a.pack.kinds.length === k) mine.push(list[i], list[i + 1], list[i + 2], list[i + 3]); if (mine.length) f.group.add(f.full(world, a, k, lod, mine)); } };
    put(s.near, 0); put(s.mid, 1); if (s.far.length) f.group.add(f.cards(world, a, s.far));
    return f;
  }
  private spread(g: THREE.BufferGeometry, list: number[]) {
    const n = list.length / 4, i = new THREE.InstancedBufferGeometry(); i.index = g.index; for (const k of Object.keys(g.attributes)) i.setAttribute(k, g.attributes[k]);
    i.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list), 4)); i.instanceCount = n; return i;
  }
  private full(world: World, a: Awaited<ReturnType<typeof assets>>, kind: number, lod: 0 | 1, list: number[]) {
    const d = a.pack.kinds[kind].lods[lod], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes(d.position)), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(d.normal)), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bytes(d.uv)), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.index)), 1));
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.42 }) as any, spot = T.attribute('spot', 'vec4'), turn = T.fract(T.sin(spot.x.mul(12.98).add(spot.z.mul(78.23))).mul(4375.85)).mul(6.283), c = T.cos(turn), s = T.sin(turn);
    // Stored Z up; the picture is Y up. Each tree is turned by its own angle and sways a little.
    const spin = (v: any) => T.vec3(v.x.mul(c).sub(v.y.mul(s)), v.z, v.x.mul(s).add(v.y.mul(c)).negate()), p = T.positionGeometry, glade = spot.w.lessThan(0), tall = spot.w.abs(), wide = T.fract(turn.mul(7.7)).mul(0.35).add(0.9).mul(T.select(glade, 0.62, 1)), up = T.varying(p.z.mul(tall)), bare = T.varying(T.select(glade, T.fract(turn.mul(5.3)).mul(0.8).add(2.3), 0));
    const sway = T.sin(world.u.time.mul(1.3).add(turn)).mul(world.u.wind).mul(p.z.mul(p.z)).mul(0.012);
    m.positionNode = placed(spin(T.vec3(p.x.mul(wide).add(sway), p.y.mul(wide), p.z)).mul(tall).add(spot.xyz));
    const uv = T.uv(), trunk = uv.x.lessThan(-0.5), leaf = T.texture(a.branch, uv), nm = T.texture(a.branchN, uv).rgb.mul(2).sub(1), inner = T.smoothstep(0.0, 0.5, uv.x);
    const tint = T.fract(turn.mul(3.1)).mul(0.35).add(0.85), white = T.smoothstep(0.28, 0.6, leaf.g);
    // Furrowed grey-brown bark, with snow blown onto one side.
    const round = T.atan(p.y, p.x), rib = T.texture(noises().noise, T.vec2(T.varying(round).mul(0.55), up.mul(0.16))), blown = T.texture(noises().noise, T.vec2(T.varying(round).mul(0.3), up.mul(0.4))).b, windward = T.varying(T.cos(round.add(turn).sub(2.2)));
    const bark = T.mix(T.mix(T.vec3(0.030, 0.024, 0.020), T.vec3(0.165, 0.135, 0.115), T.smoothstep(0.35, 0.65, rib.b)), T.vec3(0.86, 0.89, 0.93), T.smoothstep(0.62, 0.74, windward.mul(0.30).add(blown.mul(0.62))));
    m.colorNode = T.select(trunk, bark, needles(leaf).mul(T.mix(tint, 1, white)).mul(T.mix(0.42, 1, inner)));
    m.opacityNode = T.select(trunk, 1, leaf.a.mul(T.step(bare, up))); m.maskShadowNode = m.opacityNode.greaterThan(0.42);
    const n = T.normalize(spin(T.normalGeometry).add(T.vec3(nm.x, 0, nm.y.negate()).mul(0.7))); m.normalNode = T.transformNormalToView(n); m.roughnessNode = T.mix(0.85, 0.7, white); m.aoNode = T.mix(0.35, 1, inner);
    // Sun shining through the needles and thin snow from behind.
    const back = T.clamp(n.dot(world.u.sunDir).negate(), 0, 1); m.emissiveNode = leaf.rgb.mul(world.u.sunLight).mul(back).mul(T.select(trunk, 0, 0.035));
    const o = new THREE.Mesh(this.spread(g, list), m); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.layers.enable(STILL); return o;
  }
  private cards(world: World, a: Awaited<ReturnType<typeof assets>>, list: number[]) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.25, 0, 0, 0.25, 0, 0, 0.25, 1, 0, -0.25, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0.01, 1, 0.01, 1, 0.99, 0, 0.99], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.35 }) as any, spot = T.attribute('spot', 'vec4'), r = T.fract(T.sin(spot.x.mul(12.98).add(spot.z.mul(78.23))).mul(4375.85));
    const to = T.normalize(T.vec3(T.cameraPosition.x.sub(spot.x), 0, T.cameraPosition.z.sub(spot.z))), right = T.vec3(to.z, 0, to.x.negate()), p = T.positionGeometry;
    m.positionNode = placed(right.mul(p.x).mul(r.mul(0.5).add(0.9)).mul(spot.w).add(T.vec3(0, p.y.mul(spot.w), 0)).add(spot.xyz));
    const uv = T.uv(), flip = T.select(T.fract(r.mul(8)).greaterThan(0.5), uv.x, uv.x.oneMinus()), at = T.varying(T.vec2(flip.add(T.floor(r.mul(4))).div(4), uv.y)), c = T.texture(a.far, at), q = T.texture(a.farN, at).rgb.mul(2).sub(1), side = T.varying(T.select(T.fract(r.mul(8)).greaterThan(0.5), 1, -1)), R = T.varying(right), F = T.varying(to);
    m.colorNode = needles(c, 0.14, 0.5).mul(T.varying(r).mul(0.3).add(0.8)).mul(T.mix(0.55, 1, T.smoothstep(0, 0.35, uv.y))); m.opacityNode = c.a; m.normalNode = T.transformNormalToView(T.normalize(R.mul(q.x.mul(side)).add(T.vec3(0, 1, 0).mul(q.y.add(0.25))).add(F.mul(q.z.max(0.2))))); m.roughnessNode = T.float(0.85);
    const o = new THREE.Mesh(this.spread(g, list), m); o.frustumCulled = false; o.receiveShadow = false; return o;
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); }); }
}
