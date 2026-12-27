// Sunlight shadows in three layers: razor sharp around the skier, softer nearby, coarse for the far trees.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

/** Things that never move (trees, lifts) are also on this layer, so the far shadows can be drawn once and kept. */
export const STILL = 3;

class Lamp extends THREE.Object3D { target = new THREE.Object3D(); shadow!: THREE.LightShadow; override castShadow = true; }

export class LayeredShadow extends (THREE as any).ShadowBaseNode {
  private lamps: Lamp[] = []; private nodes: any[] = [];
  /** What the sharp layers are centred on. */
  mid = T.uniform(new THREE.Vector3()); private farMid = T.uniform(new THREE.Vector3(1e9, 0, 0)); private right = T.uniform(new THREE.Vector3(1, 0, 0)); private up = T.uniform(new THREE.Vector3(0, 1, 0));
  private at = new THREE.Vector3(1e9, 0, 0); private sun = new THREE.Vector3();
  constructor(light: THREE.DirectionalLight, private half: number[], sizes: number[]) {
    super(light);
    half.forEach((h, i) => {
      const lamp = new Lamp(), s = new (THREE as any).DirectionalLight().shadow as THREE.DirectionalLightShadow, c = s.camera;
      s.mapSize.set(sizes[i], sizes[i]); s.radius = [1.6, 1.4, 1.2][i]; s.bias = -0.0002 * (1 + i); s.normalBias = [0.008, 0.03, 0.14][i];
      c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 1; c.far = i < 2 ? 260 : 900; c.updateProjectionMatrix();
      if (i === 2) { c.layers.set(STILL); s.autoUpdate = false; s.needsUpdate = true; }
      lamp.shadow = s; this.lamps.push(lamp); this.nodes.push(T.shadow(lamp, s));
    });
  }
  /** Centres the sharp layers on whoever this picture is watching. */
  aim(p: THREE.Vector3, sun: THREE.Vector3) {
    const turned = sun.distanceToSquared(this.sun) > 1e-6; this.sun.copy(sun);
    const right = new THREE.Vector3(0, 1, 0).cross(sun).normalize(), up = sun.clone().cross(right).normalize();
    this.right.value.copy(right); this.up.value.copy(up); this.mid.value.copy(p);
    this.lamps.forEach((l, i) => {
      const far = i === 2;
      if (far) { if (!turned && p.distanceTo(this.at) < this.half[2] * 0.35) return; this.at.copy(p); this.farMid.value.copy(p); l.shadow.needsUpdate = true; }
      // Step in whole shadow pixels, so edges do not crawl.
      const px = (2 * this.half[i]) / l.shadow.mapSize.x, a = p.dot(right), b = p.dot(up), q = p.clone().addScaledVector(right, Math.round(a / px) * px - a).addScaledVector(up, Math.round(b / px) * px - b);
      l.target.position.copy(q); l.position.copy(q).addScaledVector(sun, far ? 450 : 130); l.target.updateMatrixWorld(true); l.updateMatrixWorld(true);
    });
  }
  redraw() { this.lamps[2].shadow.needsUpdate = true; }
  setup() {
    return T.Fn((b: any) => {
      this.setupShadowPosition(b);
      const reach = (m: any) => { const d = T.positionWorld.sub(m); return T.max(d.dot(this.right).abs(), d.dot(this.up).abs()); };
      const near = reach(this.mid), out = T.float(1).toVar();
      T.If(near.lessThan(this.half[0] * 0.95), () => { out.assign(this.nodes[0]); })
        .ElseIf(near.lessThan(this.half[1] * 0.96), () => { out.assign(this.nodes[1]); })
        .ElseIf(reach(this.farMid).lessThan(this.half[2] * 0.97), () => { out.assign(this.nodes[2]); });
      return out;
    })();
  }
}
