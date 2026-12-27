import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundFrom, homography, project, readPlane, unproject, type Corners, type Point } from '../src/photo.ts';

const W = 1200, H = 900, FOCAL = 0.72 * W;
/** Corners of a run `wide` by `long` metres at `pitch` degrees, as a level camera at its foot (or top) sees them. */
function look(pitch: number, wide: number, long: number, above = false, gap = 8, eye = 1.6): Corners {
  const t = (pitch * Math.PI) / 180, at = (x: number, d: number): Point => { const up = (above ? -1 : 1) * d * Math.sin(t), z = gap + d * Math.cos(t); return [W / 2 + (FOCAL * x) / z, H / 2 - (FOCAL * (up - eye)) / z]; };
  return [at(-wide / 2, long), at(wide / 2, long), at(wide / 2, 0), at(-wide / 2, 0)];
}

test('a point goes to the photo and back', () => { const m = homography(look(25, 20, 60)), [x, y] = project(m, 0.3, 0.7), [u, v] = unproject(m, x, y); assert.ok(Math.abs(u - 0.3) < 1e-6 && Math.abs(v - 0.7) < 1e-6); });
for (const pitch of [12, 22, 35]) test(`${pitch} degrees is read from the corners, from below and from above`, () => {
  const up = readPlane(look(pitch, 20, 60), W, H)!, down = readPlane(look(pitch, 20, 60, true), W, H)!;
  assert.ok(Math.abs(up.pitch - pitch) < 0.5, `${up.pitch}`); assert.ok(Math.abs(down.pitch + pitch) < 0.5, `${down.pitch}`); assert.ok(Math.abs(up.ratio - 3) < 0.05, `${up.ratio}`);
});
for (const above of [false, true]) test(`bumps lit from the side come back in the right places, seen from ${above ? 'above' : 'below'}`, () => {
  const o = { width: 12, length: 30, pitch: 25, bumps: 0.6, light: 'left' as const, above }, c = look(25, 12, 30, above), m = homography(c), data = new Uint8ClampedArray(W * H * 4), bump = (x: number, y: number) => 0.3 * Math.cos((x * 2 * Math.PI) / 3.5 + 0.8) * Math.cos((y * 2 * Math.PI) / 5 + 0.5);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const [u, v] = unproject(m, i, j), x = (u - 0.5) * 12, y = v * 30, tip = (bump(x + 0.05, y) - bump(x - 0.05, y)) / 0.1, g = u > 0 && u < 1 && v > 0 && v < 1 ? 170 + 90 * tip : 200; data.set([g, g, g, 255], (j * W + i) * 4); }
  const { w, l, z } = groundFrom({ w: W, h: H, data }, c, o), drop = Math.tan((25 * Math.PI) / 180) * (30 / (l - 1)); let ab = 0, aa = 0, bb = 0;
  for (let j = 40; j < l - 8; j++) for (let i = 6; i < w - 6; i++) { const a = z[j * w + i] + j * drop, x = (i / (w - 1) - 0.5) * 12, y = (j / (l - 1)) * 30, b = above ? bump(x, 30 - y) : bump(-x, y); ab += a * b; aa += a * a; bb += b * b; }
  assert.ok(ab / Math.sqrt(aa * bb) > 0.8, `${ab / Math.sqrt(aa * bb)}`);
});
