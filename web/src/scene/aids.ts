// Drawn over the snow to teach: the line skied, where the eyes rest, and how hard the snow pushes back.
import * as THREE from 'three/webgpu';
import type { Engine, Run } from '../engine';
import type { World } from './world';
import { T } from './tsl';

const glow = (color: string, opacity = 1) => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }) as any; m.colorNode = T.uniform(new THREE.Color(color)).mul(1.35); m.opacityNode = T.float(opacity); return m; };
export class Aids {
  group = new THREE.Group(); show = { line: true, eyes: false, push: false };
  private line?: THREE.Mesh; private spot: THREE.Mesh; private beam: THREE.Mesh; private arrow = new THREE.Group(); private now = T.uniform(0);
  constructor(private world: World, private color: string, layer: number) {
    const ring = new THREE.RingGeometry(0.62, 0.8, 40); ring.rotateX(-Math.PI / 2); this.spot = new THREE.Mesh(ring, glow('#ffd24a', 0.95));
    const b = new THREE.CylinderGeometry(0.012, 0.012, 1, 6); b.translate(0, 0.5, 0); this.beam = new THREE.Mesh(b, glow('#ffd24a', 0.4));
    const stem = new THREE.CylinderGeometry(0.028, 0.028, 1, 12), tip = new THREE.ConeGeometry(0.085, 0.2, 16); stem.translate(0, 0.5, 0); this.arrow.add(new THREE.Mesh(stem, glow(color, 0.9)), new THREE.Mesh(tip, glow(color, 0.9)));
    this.group.add(this.spot, this.beam, this.arrow); this.layer(layer); this.world.scene.add(this.group);
  }
  layer(n: number) { this.group.traverse((o) => { o.layers.set(n); o.renderOrder = 4; o.frustumCulled = false; }); }
  /** Lays a ribbon on the snow where the feet will go. */
  setRun(e: Engine, run: Run | null, height: (x: number, y: number) => number) {
    if (this.line) { this.line.removeFromParent(); this.line.geometry.dispose(); (this.line.material as THREE.Material).dispose(); this.line = undefined; } if (!run) return;
    const S = e.schema.stride, a = e.at, P: number[] = [], F: number[] = [], I: number[] = [], step = 5; let n = 0;
    for (let f = 0; f < run.frames; f += step) {
      const o = f * S, q = Math.min(run.frames - 1, f + step) * S, x = run.data[o + a.footX], y = run.data[o + a.footY]; let dx = run.data[q + a.footX] - x, dy = run.data[q + a.footY] - y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const air = run.data[o + a.contact] < 0.5, z = air ? run.data[o + a.footZ] : -99;
      for (const s of [-1, 1]) { const X = x + dy * s * 0.09, Y = y - dx * s * 0.09; P.push(X, Math.max(z, height(X, Y)) + 0.05, -Y); F.push(f, s); } if (n) I.push(2 * n - 2, 2 * n - 1, 2 * n, 2 * n - 1, 2 * n + 1, 2 * n); n++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(F, 2)); g.setIndex(I);
    const m = glow(this.color) as any, d = T.varying(T.attribute('at', 'vec2').x).sub(this.now); m.opacityNode = T.smoothstep(20, 60, d).mul(T.smoothstep(520, 260, d)).mul(0.85).mul(T.smoothstep(1.2, 3.5, T.positionWorld.sub(T.cameraPosition).length()));
    this.line = new THREE.Mesh(g, m); this.line.frustumCulled = false; this.line.renderOrder = 4; this.line.layers.mask = this.spot.layers.mask; this.group.add(this.line);
  }
  at(e: Engine, run: Run | null, frame: number, head: THREE.Vector3, gaze: THREE.Vector3, chest: THREE.Vector3, feet: THREE.Vector3, height: (x: number, y: number) => number) {
    this.now.value = frame; if (this.line) this.line.visible = this.show.line; this.spot.visible = this.beam.visible = this.show.eyes; this.arrow.visible = false;
    if (this.show.eyes) {
      // Walk along the gaze until it meets the snow.
      let t = 1; const p = new THREE.Vector3(); for (; t < 45; t += 0.4) { p.copy(head).addScaledVector(gaze, t); if (p.y <= height(p.x, -p.z)) break; } p.y = height(p.x, -p.z); this.spot.position.copy(p).y += 0.07; const s = Math.min(1.6, 0.55 + t * 0.035); this.spot.scale.setScalar(s);
      const from = head.clone().addScaledVector(gaze, 0.35), to = p.clone().sub(from); this.beam.position.copy(from); this.beam.scale.set(1, to.length(), 1); this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.normalize());
    }
    if (this.show.push && run) {
      const o = Math.round(frame) * e.schema.stride, load = run.data[o + e.at.load]; if (run.data[o + e.at.contact] > 0.5 && load > 0.05) { const up = chest.clone().sub(feet).normalize(), l = 0.55 * load; this.arrow.visible = true; this.arrow.position.copy(feet); this.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up); this.arrow.children[0].scale.set(1, l, 1); this.arrow.children[1].position.y = l + 0.08; }
    }
  }
  dispose() { this.setRun(null as any, null, () => 0); this.group.removeFromParent(); }
}
