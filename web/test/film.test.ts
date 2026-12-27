import assert from 'node:assert/strict';
import { test } from 'node:test';
import { into, outOf, type Kind } from '../src/film/lens.ts';
import { changes, gaps, measure, mirrored, type Body, type Joints, type V3 } from '../src/film/measure.ts';

for (const kind of ['flat', 'sphere'] as Kind[]) test(`a point shown on screen goes to the ${kind} frame and back`, () => {
  const v = kind === 'flat' ? { x: 0.4, y: 0.6, size: 0.5 } : { x: 2.9, y: -0.6, size: 2.2, roll: 0.7 };
  for (const p of [[0.5, 0.5], [0.1, 0.8], [0.93, 0.2]] as [number, number][]) { const q = into(v, kind, 1.4, 2, outOf(v, kind, 1.4, 2, p))!; assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9, `${p} became ${q}`); }
});

/** A skier seen from behind, upright, with the given knee bends. Forward is away from the viewer. */
function skier(kneeL: number, kneeR: number, o: { twist?: number; gap?: number; toesIn?: number } = {}): Joints {
  const r = Math.PI / 180, gap = o.gap ?? 0.3, leg = (s: number, bend: number): [V3, V3, V3] => { const x = (s * gap) / 2, a: V3 = [x, 0.05, 0], k: V3 = [x, 0.05 + 0.42, 0], t = bend * r; return [[x, k[1] + 0.42 * Math.cos(t), 0.42 * Math.sin(t)], k, a]; }, L = leg(-1, kneeL), R = leg(1, kneeR), hy = (L[0][1] + R[0][1]) / 2, hz = (L[0][2] + R[0][2]) / 2, t = (o.twist ?? 0) * r, sh = (s: number): V3 => [s * 0.2 * Math.cos(t), hy + 0.5, hz - s * 0.2 * Math.sin(t)], toe = (s: number, a: V3): V3 => [a[0] - s * 0.25 * Math.sin((o.toesIn ?? 0) * r), a[1], a[2] - 0.25];
  return { shoulder: [sh(-1), sh(1)], elbow: [sh(-1), sh(1)], wrist: [[-0.3, hy + 0.2, hz - 0.4], [0.3, hy + 0.2, hz - 0.4]], hip: [L[0], R[0]], knee: [L[1], R[1]], ankle: [L[2], R[2]], heel: [L[2], R[2]], toe: [toe(-1, L[2]), toe(1, R[2])] };
}
const near = (a: number, b: number, by = 1.5) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('knee bend, twist and feet are read from the joints', () => {
  const b = measure(skier(40, 40, { twist: 20, toesIn: 10 })); near(b.knee[0], 40); near(b.knee[1], 40); near(b.twist, 20); near(b.feet, 0.3 / 0.84, 0.02); near(b.vee, 20, 2); assert.ok(b.front[0] > 0.3 && b.high[0] > 0.2);
});
test('the viewer behind the skier is found', () => near(Math.abs(measure(skier(20, 20)).from), 180));
test('a mirrored body swaps its sides', () => { const b = mirrored(measure(skier(30, 60, { twist: 15 }))); near(b.knee[0], 60); near(b.knee[1], 30); assert.ok(b.twist < -5); });
test('changes of turn are found between bends, not in wobbles', () => { const v = Array.from({ length: 121 }, (_, i) => 20 * Math.sin((i / 40) * Math.PI) + 2 * Math.sin(i * 1.7)), c = changes(v); assert.equal(c.length, 2); near(c[0], 40, 2); near(c[1], 80, 2); });
test('the largest difference comes first and names a mistake', () => {
  const coach: Body[] = Array.from({ length: 41 }, (_, i) => measure(skier(45 + 20 * Math.sin((i / 40) * Math.PI), 30, { gap: 0.28 }))), you = coach.map((b) => ({ ...b, feet: b.feet + 0.5, twist: b.twist + 20 })), g = gaps({ you, coach, busy: null, leg: 88, kind: 'turn', bumps: false });
  assert.deepEqual(g.map((x) => x.id), ['feet', 'twist']); assert.equal(g[0].fault, 'wedge'); assert.equal(g[1].fault, 'upper_body_turn'); assert.equal(gaps({ you: coach, coach, busy: null, leg: 88, kind: 'turn', bumps: false }).length, 0);
});
