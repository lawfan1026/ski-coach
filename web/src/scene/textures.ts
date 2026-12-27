// Repeating noise drawn once at start-up and shared by every surface.
import * as THREE from 'three/webgpu';

function lattice(n: number, seed: number) {
  let s = seed >>> 0;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  return Float32Array.from({ length: n * n }, r);
}
/** Smooth noise that repeats, summed over octaves. Mean 0, roughly -1 to 1. */
export function noiseField(size: number, cells: number, octaves: number, gain: number, seed: number) {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o, g = lattice(n, seed + o * 101);
    if (n > size) break;
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, j = Math.floor(fy), v = fy - j, sv = v * v * v * (v * (6 * v - 15) + 10), j1 = (j + 1) % n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, i = Math.floor(fx), u = fx - i, su = u * u * u * (u * (6 * u - 15) + 10), i1 = (i + 1) % n;
        const a = g[j * n + i], b = g[j * n + i1], c = g[j1 * n + i], d = g[j1 * n + i1];
        out[y * size + x] += amp * ((a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv - 0.5) * 2;
      }
    }
    total += amp; amp *= gain;
  }
  for (let k = 0; k < out.length; k++) out[k] /= total;
  return out;
}

function finish(t: THREE.Texture) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
/** Red and green: slope of the noise. Blue: its height. Alpha: a separate broader noise. */
export function surfaceNoise(size = 512) {
  const h = noiseField(size, 8, 6, 0.62, 3), b = noiseField(size, 4, 3, 0.5, 77), px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)], dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x];
    const q = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * 127)));
    px[4 * k] = q(dx * 6); px[4 * k + 1] = q(dy * 6); px[4 * k + 2] = q(h[k] * 1.6); px[4 * k + 3] = q(b[k] * 1.6);
  }
  return finish(new THREE.DataTexture(px, size, size, THREE.RGBAFormat));
}
/** Uncorrelated values per texel, for sparkle and scatter. */
export function whiteNoise(size = 256) {
  const px = new Uint8Array(size * size * 4);
  const a = lattice(size * 2, 9001);
  for (let i = 0; i < px.length; i++) px[i] = a[i] * 256;
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
/** A soft uneven puff, for snow thrown up by the skis. */
export function puff(size = 128) {
  const n = noiseField(size, 4, 5, 0.6, 41), px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, r = Math.hypot(x / size - 0.5, y / size - 0.5) * 2, a = Math.max(0, 1 - r) ** 1.3 * Math.max(0, Math.min(1, 0.75 + n[k] * 1.5));
    px[4 * k] = px[4 * k + 1] = px[4 * k + 2] = 255; px[4 * k + 3] = 255 * a;
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
