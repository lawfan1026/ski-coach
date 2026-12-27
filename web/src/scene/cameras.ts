// Where each picture is watched from. The camera follows a smoothed copy of the run, so scrubbing
// back and forth always gives the same view.
import * as THREE from 'three/webgpu';
import type { Engine, Run } from '../engine';
import type { View } from './world';

export type Angle = 'follow' | 'side' | 'front' | 'top' | 'eyes';
export const ANGLES: [Angle, string][] = [['follow', 'Behind'], ['side', 'Side'], ['front', 'Front'], ['top', 'Above'], ['eyes', 'Eyes']];
interface Place { az: number; el: number; dist: number; turn: number }
/** `az` 0 looks up the hill at the skier's front; 180 is from behind. `turn` is how much it swings with the skis. */
const START: Record<Angle, Place> = { follow: { az: 180, el: 13, dist: 5.6, turn: 0.45 }, side: { az: 90, el: 5, dist: 5.0, turn: 0 }, front: { az: 8, el: 7, dist: 5.4, turn: 0.2 }, top: { az: 180, el: 78, dist: 7.5, turn: 0 }, eyes: { az: 180, el: 0, dist: 0, turn: 0 } };
const R = Math.PI / 180;

/** Middle of the skier and heading, averaged over a short window. */
export class Smooth {
  readonly at: Float32Array; readonly n: number;
  constructor(e: Engine, run: Run, near = 22, far = 80) {
    const S = e.schema.stride, a = e.at, d = run.data, n = (this.n = run.frames), src = new Float64Array((n + 1) * 5); this.at = new Float32Array(n * 5);
    for (let f = 0; f < n; f++) { const o = f * S, up = d[o + a.contact] > 0.5 ? 0.42 : 0.5, v = [d[o + a.comX], d[o + a.comY], d[o + a.footZ] * (1 - up) + d[o + a.comZ] * up + 0.1, Math.sin(d[o + a.heading]), Math.cos(d[o + a.heading])]; for (let k = 0; k < 5; k++) src[(f + 1) * 5 + k] = src[f * 5 + k] + v[k]; }
    // Windows shrink toward the ends so the skier stays in the middle there.
    for (let f = 0; f < n; f++) for (let k = 0; k < 5; k++) { const w = Math.min(k < 2 ? near : k === 2 ? 34 : far, f, n - 1 - f), i = f - w, j = f + w + 1; this.at[f * 5 + k] = (src[j * 5 + k] - src[i * 5 + k]) / (j - i); }
  }
  read(f: number) { const i = Math.max(0, Math.min(this.n - 2, Math.floor(f))), t = Math.max(0, Math.min(1, f - i)), g = (k: number) => this.at[i * 5 + k] * (1 - t) + this.at[(i + 1) * 5 + k] * t; return { x: g(0), y: g(1), z: g(2), heading: Math.atan2(g(3), g(4)) }; }
}

export class Rig {
  angle: Angle = 'follow'; private place: Place = { ...START.follow };
  /** Called after the person moves the view. */
  moved = () => {};
  constructor(private slope: () => number, private ground: (x: number, y: number) => number) {}
  set(a: Angle) { this.angle = a; this.place = { ...START[a] }; this.moved(); }
  /** Watches from a given side: 0 from further down the hill, 90 from the right of someone going down, 180 from further up. */
  from(az: number, el: number) { this.place = { ...this.place, az, el: Math.min(60, Math.max(-5, el)), turn: 0 }; }
  nudge(az: number, el: number, zoom = 1) { if (this.angle === 'eyes') return; const p = this.place; p.az += az; p.el = Math.min(88, Math.max(-12, p.el + el)); p.dist = Math.min(60, Math.max(1.6, p.dist * zoom)); this.moved(); }
  attach(el: HTMLElement) {
    const on = new Map<number, [number, number]>();
    el.addEventListener('pointerdown', (e) => { if (e.button > 0 || (e.target as HTMLElement).closest('button, input, .card')) return; on.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      const was = on.get(e.pointerId); if (!was) return; const gap = () => { const [a, b] = [...on.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, before = on.size === 2 ? gap() : 0; on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size === 2) this.nudge(0, 0, before / Math.max(1, gap())); else this.nudge(-(e.clientX - was[0]) * 0.35, (e.clientY - was[1]) * 0.3);
    });
    for (const n of ['pointerup', 'pointercancel'] as const) el.addEventListener(n, (e) => on.delete(e.pointerId));
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.nudge(0, 0, Math.exp(Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.0012))); }, { passive: false }); el.addEventListener('dblclick', () => this.set(this.angle));
  }
  /** Points a view at a skier. Wide pictures sit closer, narrow ones further back. */
  aim(v: View, at: { x: number; y: number; z: number; heading: number }, skier: { head: THREE.Vector3; gaze: THREE.Vector3 }) {
    const c = v.camera, p = this.place;
    if (this.angle === 'eyes') { c.position.copy(skier.head).addScaledVector(skier.gaze, 0.13); c.up.set(0, 1, 0); this.lens(c, 78); c.lookAt(c.position.clone().add(skier.gaze)); return; }
    const a = p.az * R - at.heading * p.turn, e = p.el * R, narrow = Math.min(1.35, Math.max(1, 0.95 / c.aspect)), d = p.dist * narrow, x = Math.sin(a) * Math.cos(e) * d, down = Math.cos(a) * Math.cos(e) * d, to = new THREE.Vector3(at.x, at.z, -at.y);
    c.position.set(to.x + x, to.y + Math.sin(e) * d + this.slope() * down, to.z - down); c.position.y = Math.max(c.position.y, this.ground(c.position.x, -c.position.z) + 0.35);
    c.up.set(0, 1, 0); if (p.el > 70) c.up.set(0, 0.2, -1); this.lens(c, 42); c.lookAt(to);
  }
  private lens(c: THREE.PerspectiveCamera, fov: number) { if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); } }
}
