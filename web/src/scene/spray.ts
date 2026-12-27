// Snow thrown up by the skis, and snow falling from the sky. Every flake's path is worked out from
// its birth, so the picture can be paused, slowed or run backwards.
import * as THREE from 'three/webgpu';
import type { Engine, Run } from '../engine';
import type { World } from './world';
import { puff } from './textures';
import { placed } from './forest';
import { T } from './tsl';

let soft: THREE.Texture | undefined;
const keepOut = () => T.mrt({ normal: T.vec4(0), velocity: T.vec4(0) });

export class Spray {
  mesh: THREE.Mesh;
  /** How much sun reaches the spray: less among trees. */
  shade = T.uniform(1);
  private clock = T.uniform(0); private g = new THREE.InstancedBufferGeometry(); private born: THREE.InstancedBufferAttribute; private push: THREE.InstancedBufferAttribute; private n = 0; private seed = 7;
  constructor(world: World, layer: number, private max: number) {
    const g = this.g; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.born = new THREE.InstancedBufferAttribute(new Float32Array(max * 4).fill(-1e3), 4); this.push = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('born', this.born); g.setAttribute('push', this.push); g.instanceCount = 1;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }) as any, b = T.attribute('born', 'vec4'), v = T.attribute('push', 'vec4'), size = v.w.abs(), life = T.mix(0.45, 1.25, T.smoothstep(0.03, 0.30, size)), age = this.clock.sub(b.w), k = age.div(life), live = T.step(0, age).mul(T.step(k, 1));
    // Air stops fine snow quickly, then it drifts down.
    const drag = T.mix(2.2, 5.5, T.smoothstep(0.03, 0.30, size)), run = T.exp(age.mul(drag).negate()).oneMinus().div(drag), fall = T.mix(4.2, 0.9, T.smoothstep(0.03, 0.30, size)).mul(age).mul(age).mul(0.5);
    const at = b.xyz.add(v.xyz.mul(run)).sub(T.vec3(0, fall, 0)), right = T.normalize(T.cross(T.vec3(0, 1, 0), T.cameraPosition.sub(at))), up = T.normalize(T.cross(T.cameraPosition.sub(at), right)), r = size.mul(T.mix(0.45, 1.6, T.sqrt(k.clamp(0, 1)))).mul(live), a0 = b.x.mul(37).add(b.z.mul(91)), c = T.cos(a0), s = T.sin(a0), q = T.positionGeometry;
    m.positionNode = placed(at.add(right.mul(q.x.mul(c).sub(q.y.mul(s)).mul(r))).add(up.mul(q.x.mul(s).add(q.y.mul(c)).mul(r))));
    soft ??= puff(); const tex = T.texture(soft, T.uv()).a, kk = T.varying(k), big = T.varying(T.smoothstep(0.03, 0.30, size)), toSun = T.normalize(T.positionWorld.sub(T.cameraPosition)).dot(world.u.sunDir), glow = T.pow(T.clamp(toSun, 0, 1), 6).mul(1.6).add(0.62);
    const sun = T.mix(world.u.sunLight, T.vec3(T.luminance(world.u.sunLight)), 0.65);
    m.colorNode = sun.mul(0.19).mul(glow).mul(this.shade).add(world.u.skyLight.mul(1.15)); m.opacityNode = tex.mul(T.mix(0.85, 0.20, big)).mul(T.smoothstep(1, 0.35, kk)).mul(T.smoothstep(0, 0.06, kk)); m.mrtNode = keepOut(); m.fog = true;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.layers.set(layer); this.mesh.renderOrder = 5;
  }
  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  private throwFrom(e: Engine, d: Float32Array, o: number, dt: number, loose: number) {
    const a = e.at; if (!d[o + a.contact] || d[o + a.box]) return;
    const sp = d[o + a.speed], slip = d[o + a.slip], load = Math.min(2.5, d[o + a.load]), edge = d[o + a.edge], skid = Math.abs(Math.sin(slip)), amount = sp * (skid * 1.15 + 0.10 * Math.min(1, Math.abs(edge) / 0.7)) * load * (0.35 + loose) + loose * loose * sp * 1.6;
    let count = amount * 34 * dt; count = Math.floor(count) + (this.rnd() < count % 1 ? 1 : 0);
    for (let c = 0; c < count; c++) {
      const i = this.rnd() < d[o + a.outside] === d[o + a.lean] < 0 ? 1 : 0, b = o + e.boneAt + (16 + i) * 7, qx = d[b + 3], qy = d[b + 4], qz = d[b + 5], qw = d[b + 6], fx = 2 * (qx * qy - qw * qz), fy = 1 - 2 * (qx * qx + qz * qz), fz = 2 * (qy * qz + qw * qx);
      const s = (this.rnd() - 0.42) * 0.8, vx = d[o + a.velX], vy = d[o + a.velY], vz = d[o + a.velZ], l = Math.hypot(vx, vy) || 1;
      // Snow leaves ahead of the skidding edge, thrown away from the turn; in deep snow it billows from the tips.
      const out = -Math.sign(d[o + a.lean] || 1), ox = (vy / l) * out, oy = (-vx / l) * out, big = this.rnd() < 0.32 + loose * 0.4, f = 0.35 + this.rnd() * 0.55, lift = (0.5 + this.rnd() * 1.9) * (0.5 + skid + loose * 0.7) * Math.min(1.6, 0.35 + sp * 0.11);
      const px = d[b] + fx * s + (this.rnd() - 0.5) * 0.08, py = d[b + 1] + fy * s, pz = d[b + 2] + fz * s + 0.02, w = this.rnd() * (0.6 + skid * 3.2) * Math.min(1.5, 0.3 + sp * 0.12), ux = vx * f + ox * w, uy = vy * f + oy * w, uz = vz * f + lift, k = this.n % this.max;
      this.born.array.set([px, pz, -py, d[o]], k * 4); this.push.array.set([ux, uz, -uy, big ? 0.10 + this.rnd() * (0.12 + loose * 0.22) : 0.006 + this.rnd() * 0.014], k * 4); this.n++;
    }
  }
  setRun(e: Engine, run: Run | null, loose: number) {
    this.n = 0; this.seed = 7; (this.born.array as Float32Array).fill(-1e3);
    if (run) { const S = e.schema.stride; for (let f = 0; f < run.frames && this.n < this.max; f += 2) this.throwFrom(e, run.data, f * S, 2 / 120, loose); }
    this.g.instanceCount = Math.max(1, Math.min(this.n, this.max)); this.born.needsUpdate = this.push.needsUpdate = true;
  }
  live(e: Engine, frame: Float32Array, dt: number, loose: number) { this.throwFrom(e, frame, 0, dt, loose); this.g.instanceCount = Math.max(1, Math.min(this.n, this.max)); this.born.needsUpdate = this.push.needsUpdate = true; }
  at(t: number) { this.clock.value = t; }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** Falling snow in a box that travels with the viewer. */
export function snowfall(world: World, count = 15000) {
  const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('flake', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }) as any, f = T.attribute('flake', 'vec4'), box = 22, t = world.u.time, move = T.vec3(t.mul(1.1).add(T.sin(t.mul(0.9).add(f.w.mul(40))).mul(0.4)), t.mul(f.w.mul(0.7).add(0.9)).negate(), t.mul(0.5));
  const p = T.fract(f.xyz.add(move.div(box)).sub(T.cameraPosition.div(box))).sub(0.5).mul(box).add(T.cameraPosition), to = T.cameraPosition.sub(p), right = T.normalize(T.cross(T.vec3(0, 1, 0), to)), up = T.normalize(T.cross(to, right)), r = f.w.mul(0.011).add(0.007), q = T.positionGeometry;
  m.positionNode = placed(p.add(right.mul(q.x.mul(r))).add(up.mul(q.y.mul(r)))); m.colorNode = world.u.skyLight.mul(1.5); m.opacityNode = T.smoothstep(1, 0.2, T.uv().sub(0.5).length().mul(2)).mul(T.smoothstep(11, 7, T.varying(to.length()))).mul(0.8); m.mrtNode = keepOut();
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; return o;
}
