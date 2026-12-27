// Skis the real engine: what the coach shows and says has to follow from the hill.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer, E: any, H: any, C: any, A: any, S: any, e: any, layout: any;
before(async () => {
  vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  [E, H, C, A, S] = await Promise.all(['engine', 'hills', 'coach', 'analysis', 'store'].map((f) => vite.ssrLoadModule(`/src/${f}.ts`))); e = await E.Engine.create(); layout = { at: e.at, stride: e.schema.stride, effort: e.schema.effort, muscles: e.schema.muscles };
});
after(() => vite.close());

/** The coach's run on a hill, and what is said about it. */
function ski(topic: string, change: Record<string, number> = {}) {
  const t = H.TOPICS.find((x: any) => x.id === topic), p = H.PLACES.find((x: any) => x.id === t.hill), spec = { ...E.DEFAULT_SPEC, ...(p.run ? { pitch: 27, pitch2: 24, length: 180 } : {}), ...p.spec, ...change };
  e.setHill({ name: topic, spec }); e.setSkier(E.DEFAULT_BODY, E.DEFAULT_GEAR); e.search(0, t.goal); const run = e.run(0, t.goal), r = new A.Reader(layout, run); return { t, spec, run, r, advice: C.advise(r, null, t.goal, spec, E.DEFAULT_BODY, E.DEFAULT_GEAR, e.info) };
}
const muscle = (r: any, name: string, f: number) => { const m = layout.muscles.indexOf(name); assert.ok(m >= 0, name); return Math.max(r.level(m, 0, f), r.level(m, 1, f)); };

for (const topic of ['moguls', 'steeps', 'short', 'carve', 'trees', 'powder', 'dips', 'switch', 'jump', 'spin180', 'spin360', 'box', 'gates']) test(`the coach gets down safely and explains it: ${topic}`, () => {
  const { t, run, advice } = ski(topic); assert.equal(run.crash, ''); assert.ok(run.metrics.finished); assert.ok(advice.steps.length >= 4, `${advice.steps.length} steps`); if (t.goal.spin) assert.ok(Math.abs(Math.abs(run.metrics.spinDone) - Math.abs(t.goal.spin)) < 25, `spun ${run.metrics.spinDone}`);
});
test('higher bumps lift the feet more, and are skied lower and slower', () => { const low = ski('moguls', { mogulHeight: 0.3 }), high = ski('moguls', { mogulHeight: 0.9 }), lift = (x: any) => { const v = Array.from({ length: x.r.n - 180 }, (_, i) => x.r.v('bump', i + 120)).sort((a: any, b: any) => a - b); return v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)]; }; assert.ok(lift(high) > lift(low) * 1.5, `${lift(high)} against ${lift(low)}`); assert.ok(high.run.metrics.speedMean < low.run.metrics.speedMean - 0.3); assert.ok(high.run.tech.stance < low.run.tech.stance - 0.04); });
test('steeper ice asks for more finished turns', () => assert.ok(ski('steeps', { pitch: 34, pitch2: 34, hardness: 0.95 }).run.tech.completion > ski('steeps', { pitch: 18, pitch2: 18, hardness: 0.5 }).run.tech.completion + 4));
test('over a bump the hamstrings and shins pull the feet up', () => {
  const { r } = ski('moguls'); let up = 0, down = 0, n = 0, m = 0; for (let f = 150; f < r.n - 60; f++) { const d = r.v('leg', f + 6) - r.v('leg', f - 6); if (!Number.isFinite(d)) assert.fail('leg length is missing'); const k = muscle(r, 'hamOuter', f) + muscle(r, 'shinFront', f); if (d < -0.02) { up += k; n++; } else if (d > 0.02) { down += k; m++; } } assert.ok(up / n > down / m, `${up / n} against ${down / m}`);
});
test('the belly braces before the ramp presses, while riding live', () => {
  const p = H.PLACES.find((x: any) => x.id === 'jump'), g = H.TOPICS.find((x: any) => x.id === 'jump').goal; e.setHill({ name: 'jump', spec: { ...E.DEFAULT_SPEC, ...p.spec } }); e.setSkier(E.DEFAULT_BODY, E.DEFAULT_GEAR); e.guess(0, g); e.liveStart(0, 3, 8, 0); const at: Record<number, number> = {};
  for (let i = 0; i < 700; i++) { const d = e.liveStep(1 / 120, 0, 0, 0, false, 0), y = Math.round(d[e.at.comY]); at[y] ??= e.liveEffort()[layout.effort - 1]; if (d[e.at.contact] < 0.5 || y > 41) break; } assert.ok(at[41] > 0.5, `lip ${at[41]}`); assert.ok(at[37] > 2 * at[25], `ahead ${at[37]}, earlier ${at[25]}`);
});
test('bumps shaped by hand are measured like built ones', () => {
  const p = H.PLACES.find((x: any) => x.id === 'moguls'), spec = { ...E.DEFAULT_SPEC, ...p.spec }; e.setHill({ name: 'a', spec }); const z = e.heights(), heights = { w: e.nx, l: e.ny, z }; e.setHill({ name: 'b', spec: { ...spec, mogulHeight: 0, mogulSpacing: 3.6 }, heights }); assert.ok(Math.abs(e.info.bumpHeight - spec.mogulHeight) < 0.08); assert.ok(Math.abs(e.info.bumpSpacing - spec.mogulSpacing) < 0.4);
});
test('plain words lead to the right mistake', () => {
  for (const [topic, text, id] of [['spin360', 'my 360 comes up short', 'weak_pop'], ['spin180', 'my feet are too wide when I land and make a V', 'wide_landing'], ['spin180', 'I cannot ride away switch', 'wide_landing'], ['moguls', 'going too fast in moguls', 'no_extend'], ['trees', 'almost hit a tree', 'late_look'], ['box', 'I fall off the box', 'box_edge'], ['switch', 'I do not know where to put my weight skiing switch', 'back_seat']]) { const t = H.TOPICS.find((x: any) => x.id === topic), ok = (f: string) => !!(e.schema.faults.find((x: any) => x.id === f).skills & (1 << E.SKILLS.indexOf(t.goal.skill))); assert.equal(C.find(text, ok, t.first)[0], id, text); }
});
test('a shared slope opens again unchanged, and a damaged one is refused', () => {
  const hill = { name: 'Mine', spec: { ...E.DEFAULT_SPEC, pitch: 21 }, sculpt: Float32Array.from([0, 0.25, -0.5]) }, text = S.hillToText({ id: '1', hill, challenge: { topic: 'short', note: 'No brakes', time: 30 } }), back = S.hillFromText(text); assert.equal(back.hill.spec.pitch, 21); back.hill.sculpt.forEach((v: number, i: number) => assert.ok(Math.abs(v - hill.sculpt[i]) < 1e-4)); assert.equal(back.challenge.time, 30); assert.throws(() => S.hillFromText('{"kind":"other"}')); assert.throws(() => S.hillFromText(text.replace('21', '"x"')));
});
