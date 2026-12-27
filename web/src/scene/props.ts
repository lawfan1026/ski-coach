// Things people put on a hill: race gates, a box, dye lines on a jump, and the lifts.
import * as THREE from 'three/webgpu';
import type { Engine, Num } from '../engine';
import type { Region } from './mountains';
import type { Surround } from './mountains';
import { STILL } from './shadows';
import { T } from './tsl';

const paint = (c: string, rough = 0.5, metal = 0) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: rough, metalness: metal });
export function props(e: Engine, spec: Num, land: Surround, region: Region | null) {
  const g = new THREE.Group(), add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, z, -y); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  if (spec.gates) {
    const pole = new THREE.CylinderGeometry(0.0135, 0.015, 1.8, 14), foot = new THREE.CylinderGeometry(0.022, 0.022, 0.12, 12), colors = [paint('#c4161c', 0.35), paint('#1447b8', 0.35)], dark = paint('#1a1a1c'), a = e.gates();
    for (let i = 0; i < a.length; i += 3) { const z = e.height(a[i], a[i + 1]), o = add(pole, colors[(i / 3) % 2], a[i], a[i + 1], z + 0.96); o.rotation.z = (((i * 7) % 5) - 2) * 0.006; add(foot, dark, a[i], a[i + 1], z + 0.05); }
  }
  if (spec.box) {
    const L = spec.boxLength, W = spec.boxWidth, tilt = (spec.boxPitch * Math.PI) / 180, long = L / Math.cos(tilt), b = new THREE.Group(), z0 = e.info.boxZ0;
    const top = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.012, long), paint('#e9ecee', 0.28)), side = new THREE.BoxGeometry(0.03, 0.09, long), steel = paint('#9aa1a8', 0.25, 1), body = new THREE.Mesh(new THREE.BoxGeometry(W - 0.05, 0.34, long - 0.02), paint('#1d6b3a', 0.55)), nose = new THREE.CylinderGeometry(0.03, 0.03, W, 14);
    top.position.y = -0.006; body.position.y = -0.185; b.add(top, body); for (const s of [-1, 1]) { const r = new THREE.Mesh(side, steel); r.position.set((s * (W - 0.03)) / 2, -0.045, 0); b.add(r); const n = new THREE.Mesh(nose, steel); n.rotation.z = Math.PI / 2; n.position.set(0, -0.03, (s * long) / 2); b.add(n); }
    for (const k of [-0.42, 0, 0.42]) for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), steel); l.position.set(s * (W / 2 - 0.08), -0.75, k * long); b.add(l); }
    b.position.set(0, z0 - (Math.tan(tilt) * L) / 2, -(spec.boxY + L / 2)); b.rotation.x = -tilt; b.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.add(b);
  }
  if (spec.jump) {
    // Blue dye marks the lip, the knuckle and the sweet spot of the landing.
    const { jumpKnuckle } = e.info, m = new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }) as any; m.colorNode = T.vec3(0.03, 0.16, 0.62); m.opacityNode = T.smoothstep(0, 0.35, T.uv().y).mul(T.smoothstep(1, 0.65, T.uv().y)).mul(0.62);
    const stripe = (pts: [number, number][], w: number) => { const P: number[] = [], U: number[] = [], I: number[] = []; pts.forEach(([x, y], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; for (const s of [-1, 1]) { const X = x + nx * s * w, Y = y + ny * s * w; P.push(X, e.height(X, Y) + 0.012, -Y); U.push(i / 6, s * 0.5 + 0.5); } if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); q.setIndex(I); q.computeVertexNormals(); const o = new THREE.Mesh(q, m); (m as any).side = THREE.DoubleSide; o.receiveShadow = true; g.add(o); };
    const half = spec.jumpWidth / 2 - 0.3, row = (y: number, h: number) => Array.from({ length: 13 }, (_, i) => [((i / 6) - 1) * h, y] as [number, number]), col = (x: number, a: number, b: number) => Array.from({ length: 40 }, (_, i) => [x, a + ((b - a) * i) / 39] as [number, number]);
    stripe(row(spec.jumpY - 0.25, half), 0.10); stripe(row(jumpKnuckle, half), 0.09); for (const s of [-1, 1]) { stripe(col(s * half, spec.jumpY - 7, spec.jumpY - 0.3), 0.07); stripe(col(s * half, jumpKnuckle, jumpKnuckle + 12), 0.07); }
  }
  if (region) lifts(g, land, region);
  g.traverse((o) => o.layers.enable(STILL));
  return g;
}

function lifts(g: THREE.Group, land: Surround, region: Region) {
  const steel = paint('#59636b', 0.5, 0.7), dark = paint('#1b1e21', 0.5), towers: THREE.Matrix4[] = [], chairs: THREE.Matrix4[] = [], wires: number[] = [], at = (land as any).start as number[], b = (land as any).bearing as number, s = Math.sin(b), c = Math.cos(b);
  const local = (x: number, y: number) => { const dx = x - at[0], dy = y - at[1]; return [dx * c - dy * s, dx * s + dy * c]; };
  for (const l of region.file.lifts) {
    const p: number[][] = []; for (let i = 0; i < l.p.length; i += 2) p.push(local(l.p[i], l.p[i + 1])); if (Math.min(...p.map((q) => Math.hypot(q[0], q[1]))) > 2600) continue;
    let was: { x: number; y: number; z: number } | null = null; const a = p[0], z = p[p.length - 1], len = Math.hypot(z[0] - a[0], z[1] - a[1]), n = Math.max(2, Math.round(len / 85)), ux = (z[0] - a[0]) / len, uy = (z[1] - a[1]) / len, turn = Math.atan2(ux, -uy);
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ux * len * (i / n), y = a[1] + uy * len * (i / n), h = land.height(x, y); towers.push(new THREE.Matrix4().makeRotationY(-turn).setPosition(x, h, -y));
      if (was) for (const side of [-2.6, 2.6]) for (let k = 0; k < 8; k++) {
        const w = was, f = (t: number) => { const q = [w.x + (x - w.x) * t - uy * side, w.y + (y - w.y) * t + ux * side]; return [q[0], w.z + (h - w.z) * t + 9.6 - 2.4 * 4 * t * (1 - t) * 0.5, -q[1]]; }; wires.push(...f(k / 8), ...f((k + 1) / 8));
        if (k % 2 === 1) { const q = f(k / 8 + 0.05); chairs.push(new THREE.Matrix4().makeRotationY(-turn).setPosition(q[0], q[1], q[2])); }
      }
      was = { x, y, z: h };
    }
  }
  if (!towers.length) return;
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[]) => { const o = new THREE.InstancedMesh(geo, m, list.length); list.forEach((x, i) => o.setMatrixAt(i, x)); o.frustumCulled = false; o.castShadow = true; g.add(o); };
  const shaft = new THREE.CylinderGeometry(0.28, 0.42, 10, 12); shaft.translate(0, 5, 0); const arm = new THREE.BoxGeometry(5.8, 0.3, 0.35); arm.translate(0, 9.9, 0); put(shaft, steel, towers); put(arm, steel, towers);
  const seat = new THREE.BoxGeometry(2.1, 0.08, 0.5); seat.translate(0, -2.75, 0); const back = new THREE.BoxGeometry(2.1, 0.55, 0.06); back.translate(0, -2.45, 0.26); const hang = new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6); hang.translate(0, -1.2, 0.2); put(seat, dark, chairs); put(back, dark, chairs); put(hang, dark, chairs);
  const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); const lines = new THREE.LineSegments(w, new THREE.LineBasicNodeMaterial({ color: '#23272b' })); lines.frustumCulled = false; g.add(lines);
}
