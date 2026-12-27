// Turns a photo of a slope into ground: four corners give the shape of the plane, light and shade give the bumps.
export type Point = [number, number];
/** Corners of the run in the photo, in pixels: far left, far right, near right, near left when seen from below. */
export type Corners = [Point, Point, Point, Point];

/** The 3x3 map from the unit square (across, down the run) to the photo. */
export function homography(c: Corners): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = c, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, D = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / D, h = (dx1 * sy - sx * dy1) / D;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
export function project(H: number[], u: number, v: number): Point { const w = H[6] * u + H[7] * v + H[8]; return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w]; }
/** Where a point of the photo lies on the run. */
export function unproject(H: number[], x: number, y: number): Point {
  const [a, b, c, d, e, f, g, h, i] = H, A = e * i - f * h, B = c * h - b * i, C = b * f - c * e, D = f * g - d * i, E = a * i - c * g, F = c * d - a * f, G = d * h - e * g, J = b * g - a * h, K = a * e - b * d, w = G * x + J * y + K; return [(A * x + B * y + C) / w, (D * x + E * y + F) / w];
}
/**
 * Steepness, and how long the run is for its width, from the corners alone. A level phone sees a
 * steeper slope stand up taller than a flat one. `focal` is the lens length as a share of the long side:
 * 0.72 is a phone's main camera.
 */
export function readPlane(c: Corners, w: number, h: number, focal = 0.72): { pitch: number; ratio: number } | null {
  const H = homography(c), f = focal * Math.max(w, h), col = (k: number) => [(H[k] - (w / 2) * H[6 + k]) / f, (H[3 + k] - (h / 2) * H[6 + k]) / f, H[6 + k]], a = col(0), b = col(1), len = (v: number[]) => Math.hypot(v[0], v[1], v[2]), A = len(a), B = len(b); if (!(A > 1e-9) || !(B > 1e-9)) return null;
  const pitch = (Math.asin(Math.max(-1, Math.min(1, b[1] / B))) * 180) / Math.PI, ratio = B / A; return Number.isFinite(pitch + ratio) ? { pitch, ratio } : null;
}

export interface Picture { w: number; h: number; data: Uint8ClampedArray }
const light = (p: Picture, x: number, y: number) => { const i = Math.max(0, Math.min(p.w - 1.001, x)), j = Math.max(0, Math.min(p.h - 1.001, y)), a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, at = (q: number, r: number) => { const k = (r * p.w + q) * 4; return (0.3 * p.data[k] + 0.59 * p.data[k + 1] + 0.11 * p.data[k + 2]) / 255; }; return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v; };
/** The run seen from straight above, as brightness. */
export function flatten(p: Picture, H: number[], w: number, l: number) { const out = new Float32Array(w * l); for (let j = 0; j < l; j++) for (let i = 0; i < w; i++) { const [x, y] = project(H, (i + 0.5) / w, (j + 0.5) / l); out[j * w + i] = light(p, x, y); } return out; }
export function blur(a: Float32Array, w: number, l: number, r: number) {
  const pass = (src: Float32Array, n: number, m: number, step: number, line: number) => { const out = new Float32Array(src.length), k = Math.max(1, Math.round(r)); for (let q = 0; q < m; q++) { let s = 0, c = 0; for (let i = -k; i < n; i++) { if (i + k < n) { s += src[q * line + (i + k) * step]; c++; } if (i - k - 1 >= 0) { s -= src[q * line + (i - k - 1) * step]; c--; } if (i >= 0) out[q * line + i * step] = s / c; } } return out; };
  let o = a; for (let t = 0; t < 3; t++) { o = pass(o, w, l, 1, w); o = pass(o, l, w, w, 1); } return o;
}
export type Light = 'left' | 'right' | 'above' | 'below';
/**
 * Bumps from shading: ground that tips toward the light is brighter, so adding up the brightness along the
 * light's direction gives its height. Heights come back between about -0.5 and 0.5, to be scaled by the person.
 */
export function relief(shade: Float32Array, w: number, l: number, from: Light, cell: number) {
  // Dark things such as trees are not snow; leave them level.
  const sorted = Float32Array.from(shade).sort(), mid = sorted[sorted.length >> 1], snow = Float32Array.from(shade, (v) => Math.max(v, mid * 0.62)), wide = blur(snow, w, l, 2.2 / cell), d = blur(snow, w, l, 0.12 / cell).map((v, i) => v - wide[i]), out = new Float32Array(w * l), keep = Math.exp(-cell / 2.4), across = from === 'left' || from === 'right';
  // Added up from both ends and averaged, so errors do not pile up on one side.
  const n = across ? w : l, m = across ? l : w, step = across ? 1 : w, line = across ? w : 1, sign = from === 'left' || from === 'above' ? 1 : -1;
  for (let q = 0; q < m; q++) { let s = 0; for (let i = 0; i < n; i++) { s = s * keep + d[q * line + i * step]; out[q * line + i * step] += sign * s; } s = 0; for (let i = n - 1; i >= 0; i--) { s = s * keep + d[q * line + i * step]; out[q * line + i * step] -= sign * s; } }
  const smooth = blur(out, w, l, 0.25 / cell), base = blur(smooth, w, l, 2.6 / cell), r = smooth.map((v, i) => v - base[i]), big = Float32Array.from(r, Math.abs).sort()[Math.floor(r.length * 0.97)] || 1; return r.map((v) => Math.max(-0.7, Math.min(0.7, (v / big) * 0.5)));
}
/** Dark upright shapes on the snow, as places on the run where a trunk probably stands. */
export function darkSpots(p: Picture, H: number[], width: number, length: number, most = 60): Point[] {
  const W = 120, S = p.w / W, h = Math.round(p.h / S), g = new Float32Array(W * h), seen = new Uint8Array(W * h), out: Point[] = []; for (let j = 0; j < h; j++) for (let i = 0; i < W; i++) g[j * W + i] = light(p, (i + 0.5) * S, (j + 0.5) * S); const cut = Float32Array.from(g).sort()[g.length >> 1] * 0.5;
  for (let k = 0; k < g.length; k++) { if (seen[k] || g[k] > cut) continue; const stack = [k]; let n = 0, low = 0, x = 0, c = 0; seen[k] = 1; while (stack.length) { const q = stack.pop()!, i = q % W, j = (q - i) / W; n++; if (j > low) { low = j; x = 0; c = 0; } if (j === low) { x += i; c++; } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, o = v * W + u; if (u < 0 || v < 0 || u >= W || v >= h || seen[o] || g[o] > cut) continue; seen[o] = 1; stack.push(o); } } if (n < 5 || n > W * h * 0.12) continue; const [u, v] = unproject(H, (x / c + 0.5) * S, (low + 1) * S); if (u > 0.02 && u < 0.98 && v > 0.04 && v < 0.98) out.push([(u - 0.5) * width, v * length]); }
  return out.slice(0, most);
}
export interface Ground { width: number; length: number; pitch: number; bumps: number; light: Light; /** The photo looks down the hill, so its far end is the bottom. */ above: boolean }
/** The same corners as a skier going down names them: top left, top right, bottom right, bottom left. Seen from below, the skier's left is on the right. */
const downhill = (c: Corners, above: boolean): Corners => (above ? [c[3], c[2], c[1], c[0]] : [c[1], c[0], c[3], c[2]]);
const lightFrom = (l: Light, above: boolean): Light => (above ? ({ left: 'left', right: 'right', above: 'below', below: 'above' } as const)[l] : ({ left: 'right', right: 'left', above: 'above', below: 'below' } as const)[l]);
/** Trees marked in the photo, as places on the hill: across, down, trunk radius, height. */
export const treesFrom = (at: Point[], o: Ground) => new Float32Array(at.flatMap(([x, y], i) => [o.above ? x : -x, o.above ? o.length - y : y, 0.16 + (i % 3) * 0.03, 8 + ((i * 7) % 6)]));
/** Mirrors a position back into 0..n-1, so that a pattern can go on without a seam. */
const mirror = (i: number, n: number) => { const p = 2 * (n - 1), k = ((i % p) + p) % p; return k < n ? k : p - k; };
/** Ground heights for the engine: a plane at the given steepness with the photo's bumps on it, carried on to fill `wide` by `long` metres. */
export function groundFrom(p: Picture, c: Corners, o: Ground, wide = o.width, long = o.length) {
  const cell = 0.25, count = (m: number) => Math.round(m / cell) + 1, w0 = count(o.width), l0 = count(o.length), H = homography(downhill(c, o.above)), r = relief(flatten(p, H, w0, l0), w0, l0, lightFrom(o.light, o.above), cell);
  const w = count(wide), l = count(long), side = Math.round((w - w0) / 2), drop = Math.tan((o.pitch * Math.PI) / 180) * (long / (l - 1)), z = new Float32Array(w * l);
  for (let j = 0; j < l; j++) { const fade = Math.min(1, Math.max(0, (j * cell - 3) / 5)); for (let i = 0; i < w; i++) z[j * w + i] = -j * drop + r[mirror(j, l0) * w0 + mirror(i - side, w0)] * o.bumps * fade; }
  return { w, l, z };
}
