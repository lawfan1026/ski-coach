// Turns finished runs into coaching. Every number and every order of steps is read from the run on this
// hill, so a steeper, bumpier or icier slope gives different advice.
import type { Goal, Num, Run } from './engine';
import { across, flight, Reader, slide, turns, typical, type Cycle } from './analysis';
import { DOES, MUSCLES } from './text/muscles';
import { PROBLEMS } from './text/problems';

export interface Work { id: string; index: number; side: number; name: string; level: number; rate: number; does: string }
export interface Step { id: string; title: string; say: string; frame: number; at: number; part: string; work: Work[] }
export interface Fact { id: string; name: string; value: number; text: string; note?: string }
export interface Compare { name: string; wrong: string; best: string; note: string }
export interface Advice { steps: Step[]; plan: Fact[]; compare: Compare[]; terrain: string; focus: Cycle; zero: number; ends: string; muscles: { more: Work[]; less: Work[] } }

const D = 180 / Math.PI, kmh = (v: number) => `${Math.round(v * 3.6)} km/h`, pct = (v: number) => `${Math.round(v * 100)}%`, cm = (v: number) => `${Math.round(Math.abs(v) * 100)} cm`, deg = (v: number) => `${Math.round(Math.abs(v))}°`;
const LEG = 20;
/** Muscles that act as one, so the advice does not name the same thing twice. */
export const FAMILY: Record<string, string> = { rectusFemoris: 'quad', quadOuter: 'quad', quadInner: 'quad', quadDeep: 'quad', hamOuter: 'ham', hamInner: 'ham', shinFront: 'shin', toeLift: 'shin', calfOuter: 'calf', calfDeep: 'calf', deepBack: 'back', backExtensors: 'back', deepCore: 'core', diaphragm: 'core', pelvicFloor: 'core', obliqueInner: 'oblique', obliqueOuter: 'oblique', deltFront: 'delt', deltSide: 'delt', deltBack: 'delt', rotatorCuff: 'delt' };
export const FAMILY_NAME: Record<string, string> = { quad: 'Front of thigh', ham: 'Hamstrings', shin: 'Front of shin', calf: 'Calf', back: 'Lower back', core: 'Deep core', oblique: 'Side abs', delt: 'Shoulder' };

/** Whose words to use when the family is named instead of the muscle. */
const LEAD: Record<string, string> = { toeLift: 'shinFront', rotatorCuff: 'deltFront', diaphragm: 'deepCore', pelvicFloor: 'deepCore' };
/** Which leg is doing what, in words, at a frame. */
function sideName(r: Reader, m: number, side: number, f: number, turning: boolean) {
  if (m < LEG && turning && Math.abs(r.v('lean', f)) > 0.12) return (r.v('lean', f) > 0 ? 0 : 1) === side ? 'outside leg' : 'inside leg';
  return side ? 'right' : 'left';
}
function work(r: Reader, m: number, side: number, f: number, both: boolean, turning: boolean, family = false): Work {
  const id = r.s.muscles[m], rate = r.rate(m, side, f), base = family && FAMILY[id] ? FAMILY_NAME[FAMILY[id]] : MUSCLES[id].name, does = DOES[family ? (LEAD[id] ?? id) : id][rate > 0.18 ? 0 : rate < -0.18 ? 2 : 1];
  return { id, index: m, side: both ? 2 : side, name: both ? base : `${base}, ${sideName(r, m, side, f, turning)}`, level: r.level(m, side, f), rate, does };
}
/** The muscles that stand out at one moment, compared with the rest of the movement. */
export function standout(r: Reader, f: number, c: Cycle, count: number, turning: boolean): Work[] {
  const all: { m: number; side: number; score: number; both: boolean }[] = [];
  for (let m = 0; m < r.K; m++) {
    const a = r.level(m, 0, f), b = r.level(m, 1, f), both = Math.abs(a - b) < 0.14 || (Math.min(a, b) > 0.75 * Math.max(a, b)), side = b > a ? 1 : 0, l = Math.max(a, b); if (l < 0.18) continue;
    const mean = r.mean(c.from, c.to, (k) => Math.max(r.level(m, 0, k), r.level(m, 1, k))); all.push({ m, side, both, score: l * 0.55 + (l - mean) * 1.1 });
  }
  all.sort((x, y) => y.score - x.score); const seen = new Set<string>(), out: Work[] = [];
  for (const x of all) { const k = FAMILY[r.s.muscles[x.m]] ?? r.s.muscles[x.m]; if (seen.has(k)) continue; seen.add(k); out.push(work(r, x.m, x.side, f, x.both, turning, true)); if (out.length === count) break; }
  return out;
}
const name = (id: string) => FAMILY[id] ?? id;
/** How hard the muscles a step is about are working just then, plus any other that is near its limit. */
function using(r: Reader, f: number, c: Cycle, use: string[], turning: boolean): Work[] {
  const best = new Map<string, { m: number; side: number; both: boolean; l: number }>();
  for (let m = 0; m < r.K; m++) { const k = name(r.s.muscles[m]); if (!use.includes(k)) continue; const a = r.mean(f - 4, f + 4, (i) => r.level(m, 0, i)), b = r.mean(f - 4, f + 4, (i) => r.level(m, 1, i)), l = Math.max(a, b), was = best.get(k); if (!was || l > was.l) best.set(k, { m, side: turning && m < LEG && Math.abs(r.v('lean', f)) > 0.3 && Math.min(a, b) > 0.5 * l ? (r.v('lean', f) > 0 ? 0 : 1) : b > a ? 1 : 0, both: Math.abs(a - b) < 0.12 || Math.min(a, b) > 0.75 * l, l }); }
  const out = [...best.values()].filter((o) => o.l > 0.08).sort((a, b) => b.l - a.l).slice(0, 4).map((o) => ({ ...work(r, o.m, o.side, f, o.both, turning, true), level: o.both ? o.l : r.level(o.m, o.side, f) }));
  const extra = standout(r, f, c, 1, turning)[0]; if (extra && extra.level > 0.7 && !out.some((w) => name(w.id) === name(extra.id)) && use[0] !== 'neckBack' && use[0] !== 'wristBack') out.unshift(extra);
  return out;
}
interface Ctx { r: Reader; c: Cycle; q: Num; spec: Num; goal: Goal; L: number; out: string; ins: string }
type Def = { id: string; title: string; part: string; /** Muscle families this step is about, most telling first. */ use: string[]; at: (x: Ctx) => number; say: (x: Ctx, f: number) => string };
const V = (x: Ctx, k: string, f: number) => x.r.v(k, f), share = (x: Ctx, f: number) => pct(V(x, 'outside', f)), kg = (x: Ctx, f: number, part = 1) => `${Math.round((V(x, 'load', f) * part * x.q.total) / 5) * 5} kg`;
const press = (v: number) => (Math.abs(v) < 0.015 ? 'in the middle of the foot' : v > 0.11 ? 'on the balls of your feet, with the shins heavy on the boot tongues' : v < -0.11 ? 'back on your heels' : `${cm(v)} ${v > 0 ? 'ahead of' : 'behind'} the middle of the foot`);
const lookText = (x: Ctx) => { const s = x.q.look, m = s * x.r.run.metrics.speedMean; return `${Math.round(m)} metres ahead, ${s.toFixed(1)} seconds away`; };
const plantAt = (x: Ctx) => { const n = x.c.to - x.c.from, k = x.c.side > 0 ? 'plantR' : 'plantL', f = x.r.first(x.c.from - Math.min(n * 0.3, 40), x.c.from + Math.min(n * 0.25, 30), (i) => V(x, k, i) > 0.5 || V(x, k === 'plantR' ? 'plantL' : 'plantR', i) > 0.5); return f; };
const peakLoad = (x: Ctx) => x.r.most(x.c.from + x.L * 0.2, x.c.to - x.L * 0.1, (f) => V(x, 'load', f));
const TURN: Def[] = [
  { id: 'look', use: ['neckBack', 'neckFront', 'core'], title: 'Eyes to the next turn', part: 'Eyes', at: (x) => x.c.from - x.L * 0.22, say: (x) => `Before this turn is over, look ${lookText(x)}.` },
  { id: 'plant', use: ['wristBack', 'delt', 'lats', 'grip'], title: 'Touch the pole', part: 'Hands', at: plantAt, say: (x) => `Swing the ${x.ins} pole tip from the wrist and touch it down the hill. The touch is your signal to let go of the old edge.` },
  { id: 'release', use: ['hipRotators', 'shin', 'ham', 'calf', 'oblique'], title: 'Flatten both feet', part: 'Feet', at: (x) => x.c.from, say: (x, f) => `Soften the leg that was working and roll both ankles flat. Your body crosses over your skis, down the hill. For a moment you weigh only ${pct(Math.min(1, V(x, 'load', x.r.most(f - 12, f + 12, (k) => -V(x, 'load', k)))))} of normal.` },
  { id: 'edge', use: ['peroneals', 'shinDeep', 'gluteMed', 'adductors', 'hipSide'], title: 'Roll onto the new edges', part: 'Ankles, then knees', at: (x) => { const top = Math.max(...[...Array(20)].map((_, i) => Math.abs(V(x, 'edge', x.c.from + (x.L * i) / 20)))); return x.r.first(x.c.from, x.c.to, (k) => Math.abs(V(x, 'edge', k)) > top * 0.55); }, say: (x, f) => `Press the big-toe side of the ${x.out} foot and the little-toe side of the ${x.ins} foot. Ankles first, then knees, then hips. The skis are already tipped ${deg(V(x, 'edge', f) * D)}.` },
  { id: 'shins', use: ['shin', 'ham', 'hipFlexors', 'abs'], title: 'Shins into the boots', part: 'Ankles', at: (x) => x.r.most(x.c.from, x.c.from + x.L * 0.75, (f) => V(x, 'cop', f)), say: (x, f) => `The skis tip down the hill here, so go with them. Pull your feet back and press both shins forward. Pressure is ${press(V(x, 'cop', f))}.` },
  { id: 'stand', use: ['quad', 'gluteMax', 'adductors', 'gluteMed', 'back', 'core'], title: 'Stand on the outside foot', part: 'Legs and hips', at: peakLoad, say: (x, f) => `The snow pushes hardest now: ${V(x, 'load', f).toFixed(1)} times your weight. Put ${share(x, f)} of it, about ${kg(x, f, V(x, 'outside', f))}, on the ${x.out} foot. Hips inside the turn, shoulders level.` },
  { id: 'finish', use: ['hipRotators', 'oblique', 'quad', 'ham', 'back'], title: 'Finish it across the hill', part: 'Legs under a still body', at: (x) => x.r.most(x.c.from + x.L * 0.6, x.c.to - 6, (f) => V(x, 'brake', f) + Math.abs(V(x, 'heading', f)) * 0.06), say: (x) => `Keep turning your legs until you travel ${deg(V(x, 'heading', x.c.to) * D)} across the hill. This is where you lose speed. Your chest still faces down the hill.` },
];
const BUMP: Def[] = [
  { id: 'look', use: ['neckBack', 'neckFront', 'core'], title: 'Eyes two bumps ahead', part: 'Eyes', at: (x) => x.c.from - x.L * 0.45, say: (x) => `Look ${lookText(x)}. Your feet already know the bump you are on.` },
  { id: 'fold', use: ['hipFlexors', 'ham', 'abs', 'shin', 'core'], title: 'Let the bump fold you', part: 'Heels up, knees up', at: (x) => x.r.most(x.c.from - x.L * 0.35, x.c.from + x.L * 0.4, (f) => V(x, 'leg', f - 5) - V(x, 'leg', f + 5)), say: () => 'Your tips meet the front of the bump. Pull your heels up under you and let your knees rise toward your chest. Do not wait to be pushed.' },
  { id: 'plant', use: ['wristBack', 'delt', 'lats', 'grip'], title: 'Touch the pole on the far side', part: 'Hands', at: plantAt, say: (x) => `Touch the ${x.ins} pole on the back of the bump, straight down the hill, with your hands still in front of you.` },
  { id: 'crest', use: ['hipFlexors', 'shin', 'ham', 'hipRotators', 'abs'], title: 'Smallest over the top', part: 'Knees, toes up', at: (x) => x.r.most(x.c.from - x.L * 0.15, x.c.from + x.L * 0.35, (f) => -V(x, 'leg', f)), say: (x, f) => `Knees bent ${deg(Math.max(V(x, 'kneeL', f), V(x, 'kneeR', f)))}, feet under your hips. Lift your toes so the skis stay level, and turn both legs while the skis are light.` },
  { id: 'tips', use: ['calf', 'quad', 'gluteMax', 'hipRotators'], title: 'Push your tips down the back', part: 'Toes down, legs stretch', at: (x) => x.r.most(x.c.from + x.L * 0.1, x.c.from + x.L * 0.8, (f) => V(x, 'leg', f + 5) - V(x, 'leg', f - 5)), say: (x, f) => `Now reverse it. Press the balls of your feet down and stretch your legs so the skis follow the snow. Pressure is ${press(V(x, 'cop', f))}.` },
  { id: 'tall', use: ['gluteMax', 'quad', 'back', 'gluteMed'], title: 'Tall in the hollow', part: 'Legs and hips', at: (x) => x.r.most(x.c.from + x.L * 0.3, x.c.to - x.L * 0.08, (f) => V(x, 'leg', f)), say: (x, f) => `Legs long again: ${cm(V(x, 'leg', f) - Math.min(...[...Array(24)].map((_, i) => V(x, 'leg', x.c.from + (x.L * i) / 24))))} longer than at the top. That is the room you need for the next bump.` },
  { id: 'slow', use: ['quad', 'gluteMax', 'adductors', 'ham', 'core'], title: 'Slow down against the next one', part: 'Outside foot', at: peakLoad, say: (x, f) => `Steer across and press the ${x.out} foot into the snow, ${V(x, 'load', f).toFixed(1)} times your weight. All your braking happens here, not on the top.` },
];
/** Where the legs lengthen fastest before the lip. */
const popAt = (x: Ctx) => x.r.most(x.c.from - 40, x.c.from - 2, (f) => V(x, 'leg', f + 3) - V(x, 'leg', f - 3));
const lip = (x: Ctx) => x.c.from, spinning = (x: Ctx) => x.goal.skill === 'spin', turned = (x: Ctx, k: number) => { const a = V(x, 'yaw', lip(x)), all = V(x, 'yaw', x.c.to) - a; return x.r.first(lip(x), x.c.to, (f) => Math.abs(V(x, 'yaw', f) - a) >= Math.abs(all) * k); }, way = (x: Ctx) => (x.goal.spin < 0 ? 'left' : 'right');
const AIR: Def[] = [
  { id: 'runin', use: ['quad', 'back', 'shin', 'core'], title: 'Go straight, stay centred', part: 'Whole body', at: (x) => lip(x) - 130, say: (x, f) => `You need ${kmh(x.r.run.metrics.lipSpeed)} at the lip. You have ${kmh(V(x, 'speed', f))} here. Feet hip width, hands in front, no turns and no braking on the ramp.` },
  { id: 'wind', use: ['oblique', 'lats', 'back', 'core'], title: 'Wind up slowly', part: 'Shoulders', at: (x) => (spinning(x) ? lip(x) - 66 : -1), say: (x) => `Turn your chest and hands to the ${x.goal.spin < 0 ? 'right' : 'left'}, away from the spin, while your skis keep running straight.` },
  { id: 'brace', use: ['core', 'back', 'abs', 'oblique'], title: 'Brace your belly', part: 'Core', at: (x) => x.r.first(lip(x) - 90, lip(x), (f) => x.r.brace(f) > 0.6 * x.r.brace(x.r.most(lip(x) - 60, lip(x), (k) => x.r.brace(k)))), say: (x, f) => `The ramp is about to press you down with ${Math.max(...[...Array(12)].map((_, i) => V(x, 'load', lip(x) - 44 + i * 4))).toFixed(1)} times your weight. Take a short breath low in the belly and tighten, ${((lip(x) - f) / 120).toFixed(2)} seconds before the lip.` },
  { id: 'low', use: ['quad', 'back', 'shin', 'gluteMax'], title: 'Stay low up the ramp', part: 'Ankles and knees', at: (x) => x.r.most(lip(x) - 60, lip(x) - 8, (f) => -V(x, 'leg', f)), say: (x, f) => `Ankles and knees bent, knees about ${deg(V(x, 'kneeL', f))}. Keep pressing your shins forward as the snow curves up, or the ramp tips you back.` },
  { id: 'pop', use: ['gluteMax', 'quad', 'calf', 'core', 'ham'], title: 'Pop', part: 'Hips, knees, then feet', at: popAt, say: (x, f) => `Stand up tall as the lip passes under your boots. Hips first, then knees, then press off the balls of both feet. Your legs lengthen by ${cm(V(x, 'leg', lip(x)) - Math.min(...[...Array(20)].map((_, i) => V(x, 'leg', f - i * 2))))} in a fraction of a second.` },
  { id: 'release', use: ['oblique', 'neckFront', 'pecs', 'core', 'hipRotators'], title: 'Now let the shoulders go', part: 'Shoulders and head', at: (x) => (spinning(x) ? lip(x) + 5 : -1), say: (x) => `Only as your feet leave: throw your ${way(x) === 'left' ? 'right' : 'left'} hand across, look over your ${way(x)} shoulder, and let the hips and skis follow.` },
  { id: 'small', use: ['core', 'abs', 'hipFlexors', 'adductors', 'pecs', 'oblique'], title: 'Get small', part: 'Core, knees, arms', at: (x) => lip(x) + (x.c.to - lip(x)) * 0.38, say: (x) => (spinning(x) ? `Pull both hands to your belly and squeeze your knees together. A narrow body turns faster: ${Math.round(Math.abs(x.r.run.metrics.spinRate))}° a second here.` : 'Draw your knees up a little and hold your hands in front. Keep your belly tight, so your upper and lower body stay in one line.') },
  { id: 'spot', use: ['neckFront', 'neckBack', 'oblique', 'core'], title: 'Find the landing', part: 'Head and eyes', at: (x) => (spinning(x) ? turned(x, Math.abs(x.goal.spin) > 200 ? 0.72 : 0.45) : lip(x) + (x.c.to - lip(x)) * 0.62), say: (x) => (!spinning(x) ? 'Eyes on the steep part of the landing, past the knuckle.' : Math.abs(x.goal.spin) > 200 ? 'Turn your head ahead of your body until you see the landing. From here, open your arms to slow the spin.' : 'Look back up at the lip and keep your eyes there. That stops the turn at half way round, ready to ride switch.') },
  { id: 'reach', use: ['quad', 'ham', 'shin', 'core', 'calf'], title: 'Reach for the snow', part: 'Legs', at: (x) => x.c.to - 16, say: () => 'Stretch your legs toward the landing, skis side by side and hip width. Tighten the legs and belly before you touch. The muscles need that head start.' },
  { id: 'land', use: ['quad', 'gluteMax', 'ham', 'core', 'back'], title: 'Touch down with both feet', part: 'Whole foot', at: (x) => x.c.to + 3, say: (x) => { const m = x.r.run.metrics; return `Tips and tails together. You land ${Math.abs(m.landOver).toFixed(1)} metres ${m.landOver < 0 ? 'short of' : 'past'} the knuckle, and it feels like dropping ${Math.round(m.landDrop * 100)} cm onto flat ground.`; } },
  { id: 'sink', use: ['quad', 'gluteMax', 'calf', 'back', 'core'], title: 'Sink like a spring', part: 'Ankles, knees, hips', at: (x) => x.r.most(x.c.to + 4, x.c.to + 70, (f) => -V(x, 'leg', f)), say: (x, f) => `Let ankles, knees and hips give together by ${cm(V(x, 'leg', x.c.to) - V(x, 'leg', f))}. Hands stay in front.` },
  { id: 'ride', use: ['adductors', 'core', 'quad', 'shin'], title: 'Ride away', part: 'Feet under hips', at: (x) => x.c.to + 100, say: (x) => (spinning(x) && Math.abs(Math.abs(x.goal.spin) % 360) > 90 ? 'You are skiing switch. Stay over the middle of both feet, skis parallel, and look over one shoulder. Do not turn until you feel settled.' : 'Stand tall again and glide straight for a second before you turn.') },
];
const BOX: Def[] = [
  { id: 'runin', use: ['core', 'quad', 'back', 'adductors'], title: 'Come in straight', part: 'Whole body', at: (x) => x.c.from - 110, say: (x) => `Aim down the middle at ${kmh(x.r.run.metrics.boxSpeed)}. Do not brake at the last moment: too slow is harder, because you stop halfway.` },
  { id: 'hop', use: ['calf', 'quad', 'gluteMax', 'hipFlexors'], title: 'A small hop', part: 'Ankles', at: (x) => x.c.from - 16, say: (x) => `Just before the edge, make a small hop off both feet, ${Math.round(x.spec.boxHop * 100)} cm is enough to clear the step.` },
  { id: 'turn', use: ['hipRotators', 'oblique', 'core', 'hipFlexors'], title: 'Turn your legs square', part: 'Hips and legs', at: (x) => (Math.abs(x.goal.boxTurn) < 1 ? -1 : x.r.first(x.c.from - 20, x.c.to, (f) => Math.abs(V(x, 'yaw', f)) > Math.abs(x.goal.boxTurn / D) * 0.5)), say: (x) => `In the hop, turn both legs 90° to the ${x.goal.boxTurn < 0 ? 'left, so your right foot leads' : 'right, so your left foot leads'}. Your chest turns less and keeps looking along the box.` },
  { id: 'flat', use: ['footArch', 'peroneals', 'shinDeep', 'shin', 'core'], title: 'Flat feet', part: 'Feet and ankles', at: (x) => x.c.from + (x.c.to - x.c.from) * 0.3, say: (x, f) => `Feel the whole base of both skis on the box, with no edge at all. Feet ${cm(x.q.width)} apart, weight ${pct(0.5)} on each, pressure ${press(V(x, 'cop', f))}.` },
  { id: 'hold', use: ['gluteMed', 'core', 'oblique', 'hipRotators', 'quad'], title: 'Stay over your feet', part: 'Knees, hips, core', at: (x) => x.c.from + (x.c.to - x.c.from) * 0.65, say: (x, f) => `Knees bent ${deg(V(x, 'kneeL', f))}, shoulders level with the box, eyes on its far end. Plastic gives you nothing to push against, so every correction must be small.` },
  { id: 'off', use: ['hipRotators', 'oblique', 'core', 'lats'], title: 'Turn back as you leave', part: 'Legs', at: (x) => x.c.to + 4, say: () => 'Wait until your feet leave the end. Then turn your legs straight and reach for the snow.' },
  { id: 'land', use: ['quad', 'gluteMax', 'ham', 'core', 'back'], title: 'Land soft', part: 'Ankles, knees, hips', at: (x) => x.r.first(x.c.to + 4, x.r.n - 1, (f) => V(x, 'contact', f) > 0.5) + 6, say: () => 'Both feet at once, knees giving, and ride away straight.' },
];
/** Changes to the turning steps for skills with their own feel. */
const OWN: Partial<Record<string, Record<string, (x: Ctx, f: number) => string>>> = {
  powder: {
    release: () => 'Let the snow push you up. As the skis rise and go light, roll both ankles together.',
    stand: (x, f) => `Sink onto both feet as one platform: ${share(x, f)} on the ${x.out} foot, the rest on the ${x.ins}. Press down evenly and feel the snow pack under you.`,
    shins: (x, f) => `Stay over the middle. Leaning back to lift the tips only tires you out. Pressure is ${press(V(x, 'cop', f))}.`,
  },
  switch: {
    look: (x) => `Look over your ${x.c.side > 0 ? 'right' : 'left'} shoulder, the one on the inside of the turn, ${lookText(x)}.`,
    plant: () => 'No pole touch in switch. Keep both hands low and wide, where you can see them.',
    edge: (x, f) => `Roll both ankles gently, only ${deg(V(x, 'edge', f) * D)}. The tails lead now, so let them draw the curve.`,
    shins: (x, f) => `Stand in the middle of both feet. Pressure is ${press(V(x, 'cop', f))}. Too much on the tips and the tails swing out, too much on the heels and they dig in.`,
    stand: (x, f) => `Lean ${deg(V(x, 'lean', f) * D)} into the turn with ${share(x, f)} of your weight on the ${x.out} foot. Knees soft, skis side by side.`,
  },
  trees: { look: (x) => `Look at the gap after the next one, ${lookText(x)}. Look at the white, never at the trunk.`, finish: (x) => `Finish ${deg(V(x, 'heading', x.c.to) * D)} across, at ${kmh(V(x, 'speed', x.c.to))}. You should be able to stop before the next gap if it turns out to be closed.` },
  gates: { look: (x) => `Look past this gate to the next one, ${lookText(x)}.`, stand: (x, f) => `Be done with most of the turn as you pass the gate. ${V(x, 'load', f).toFixed(1)} times your weight, ${share(x, f)} of it on the ${x.out} foot.` },
  carve: { finish: (x) => `Let the skis come round by themselves until you travel ${deg(V(x, 'heading', x.c.to) * D)} across the hill. If the tails slide, you are pushing them.` },
};

export function describe(r: Reader, goal: Goal, spec: Num, body: Num, gear: Num): { steps: Step[]; focus: Cycle; zero: number; ends: string } {
  const air = goal.skill === 'jump' || goal.skill === 'spin', box = goal.skill === 'box', c = (air ? flight(r) : box ? slide(r) : null) ?? typical(r), turning = !air && !box;
  const q: Num = { ...r.run.tech, total: body.mass + body.gear + 2 * (gear.mass + gear.binding) };
  const outLeft = r.v('lean', peakOf(r, c)) > 0, x: Ctx = { r, c, q, spec, goal, L: c.to - c.from, out: outLeft ? 'left' : 'right', ins: outLeft ? 'right' : 'left' };
  if (air && !flight(r)) return { steps: [], focus: c, zero: 0, ends: '' }; if (box && !slide(r)) return { steps: [], focus: c, zero: 0, ends: '' };
  const defs = air ? AIR : box ? BOX : goal.skill === 'moguls' ? BUMP : TURN, own = OWN[goal.skill] ?? {}, span: Cycle = turning ? c : { from: Math.max(0, c.from - 130), to: Math.min(r.n - 1, c.to + 110), side: 0 }, steps: Step[] = [];
  for (const d of defs) { const f = d.at(x); if (f < 0 || f >= r.n || (d.id === 'plant' && goal.skill === 'switch' && f < 0)) continue; const g = r.clamp(f); steps.push({ id: d.id, title: d.title, part: d.part, frame: g, at: (g - c.from) / 120, say: (own[d.id] ?? d.say)(x, g), work: using(r, g, span, d.use, turning) }); }
  if (goal.skill === 'switch') { const p = steps.find((s) => s.id === 'plant'); if (p) { p.title = 'Hands wide'; } }
  steps.sort((a, b) => a.frame - b.frame);
  return { steps, focus: { from: Math.min(span.from, steps[0]?.frame ?? span.from), to: Math.max(span.to, steps[steps.length - 1]?.frame ?? span.to), side: c.side }, zero: c.from, ends: air ? 'lip' : box ? 'start of the box' : 'start of the turn' };
}
const peakOf = (r: Reader, c: Cycle) => r.most(c.from, c.to, (f) => Math.abs(r.v('lean', f)));

/** What to aim for on this hill. */
export function plan(r: Reader, goal: Goal, spec: Num, body: Num): Fact[] {
  const m = r.run.metrics, q = r.run.tech, out: Fact[] = [], add = (id: string, name: string, value: number, text: string, note?: string) => out.push({ id, name, value, text, note }); void body;
  if (goal.skill === 'jump' || goal.skill === 'spin') {
    add('lip', 'Speed at the lip', m.lipSpeed * 3.6, kmh(m.lipSpeed)); add('pop', 'Pop', q.pop * 100, q.pop > 0.85 ? 'full' : q.pop > 0.6 ? 'strong' : 'gentle', `${pct(q.pop)} of your best`);
    add('air', 'Time in the air', m.air, `${m.air.toFixed(2)} s`); add('height', 'Height above the lip', m.airHeight * 100, cm(Math.max(0, m.airHeight))); add('over', 'Lands past the knuckle', m.landOver, `${m.landOver.toFixed(1)} m`); add('drop', 'Landing feels like', m.landDrop * 100, `a ${Math.round(m.landDrop * 100)} cm drop`);
    add('width', 'Feet apart', q.width * 100, cm(q.width)); if (goal.skill === 'spin') add('rate', 'Turning speed', Math.abs(m.spinRate), `${Math.round(Math.abs(m.spinRate))}° a second`, `${pct(m.spinNeed)} of what your wind-up can give`);
    return out;
  }
  if (goal.skill === 'box') { add('box', 'Speed on the box', m.boxSpeed * 3.6, kmh(m.boxSpeed)); add('time', 'Time on the box', m.boxTime, `${m.boxTime.toFixed(1)} s`); add('width', 'Feet apart', q.width * 100, cm(q.width)); add('hop', 'Hop', spec.boxHop * 100, cm(spec.boxHop)); return out; }
  const c = typical(r), f = r.most(c.from, c.to, (k) => r.v('load', k)), t = (c.to - c.from) / 120, all = turns(r), first = all[0], last = all[all.length - 1], down = first ? (r.v('footY', last.to) - r.v('footY', first.from)) / all.length : q.turn;
  add('speed', 'Speed to hold', m.speedMean * 3.6, kmh(m.speedMean)); add('turn', 'A turn every', down, `${down.toFixed(down < 10 ? 1 : 0)} m`, `${t.toFixed(1)} seconds`);
  const round = across(r); add('finish', 'Skis across the hill', round, deg(round)); add('look', 'Look ahead', q.look * m.speedMean, `${Math.round(q.look * m.speedMean)} m`, `${q.look.toFixed(1)} s, ${Math.max(1, Math.round(q.look / t))} turn${Math.round(q.look / t) > 1 ? 's' : ''}`);
  add('out', 'On the outside foot', r.v('outside', f) * 100, pct(r.v('outside', f))); add('edge', 'Most edge angle', m.edgePeak * (m.edgePeak < 3 ? D : 1), deg(m.edgePeak * (m.edgePeak < 3 ? D : 1)));
  add('legs', 'Legs lengthen by', m.legTravel * 100, cm(m.legTravel)); add('load', 'Hardest push', m.loadPeak, `${m.loadPeak.toFixed(1)} times weight`);
  if (spec.hardness > 0.7) add('grip', 'Edge hold in use', Math.min(1, m.gripPeak) * 100, pct(Math.min(1, m.gripPeak)));
  return out;
}

const avg = (r: Reader, names: string[], from: number, to: number) => r.mean(from, to, (f) => Math.max(...[0, 1].map((s) => names.reduce((t, n) => t + r.level(r.s.muscles.indexOf(n), s, f), 0) / names.length)));
/** The measurements that differ most between the mistake and the fix. */
export function compare(a: Reader, b: Reader, goal: Goal): Compare[] {
  const m = a.run.metrics, n = b.run.metrics, out: { score: number; c: Compare }[] = [], span = (r: Reader): [number, number] => [Math.min(60, r.n / 4), Math.max(r.n - 60, (r.n * 3) / 4)];
  const add = (name: string, x: number, y: number, unit: number, show: (v: number) => string, note: string) => { if (Number.isFinite(x + y) && show(x) !== show(y)) out.push({ score: Math.abs(x - y) / unit, c: { name, wrong: show(x), best: show(y), note } }); };
  const cop = (r: Reader) => { const s = span(r); return r.mean(s[0], s[1], (f) => (r.v('contact', f) > 0.5 ? r.v('cop', f) : 0)); }, where = (v: number) => (Math.abs(v) < 0.01 ? 'centred' : `${cm(v)} ${v > 0 ? 'forward' : 'back'}`), work = (r: Reader, l: string[]) => { const s = span(r); return avg(r, l, s[0], s[1]); }, on = (r: Reader) => { const s = span(r); return r.mean(s[0], s[1], (f) => r.v('outside', f)); };
  add('Pressure under the foot', cop(a), cop(b), 0.025, where, 'from the middle of the foot');
  add('Front of thigh', work(a, ['quadOuter', 'quadInner', 'rectusFemoris']), work(b, ['quadOuter', 'quadInner', 'rectusFemoris']), 0.09, pct, 'average effort'); add('Lower back', work(a, ['backExtensors', 'deepBack']), work(b, ['backExtensors', 'deepBack']), 0.12, pct, 'average effort');
  const air = goal.skill === 'jump' || goal.skill === 'spin';
  add('Skis in a V', Math.abs(a.run.tech.toeIn), Math.abs(b.run.tech.toeIn), 4, (v) => (v < 1 ? 'side by side' : deg(v)), 'between the skis');
  if (air) {
    add('Time in the air', m.air, n.air, 0.08, (v) => `${v.toFixed(2)} s`, ''); add('Height above the lip', m.airHeight, n.airHeight, 0.1, (v) => cm(Math.max(0, v)), ''); add('Lands past the knuckle', m.landOver, n.landOver, 0.8, (v) => (v < 0 ? `${(-v).toFixed(1)} m short` : `${v.toFixed(1)} m`), '');
    add('Landing feels like', m.landDrop, n.landDrop, 0.12, (v) => `${Math.round(v * 100)} cm drop`, ''); if (!m.crashed) add('Hardest push on landing', m.landLoad, n.landLoad, 0.7, (v) => `${v.toFixed(1)} × weight`, ''); add('Speed at the lip', m.lipSpeed, n.lipSpeed, 0.5, kmh, ''); add('Feet apart', a.run.tech.width, b.run.tech.width, 0.08, cm, 'on landing');
    if (goal.skill === 'spin') { add('Turned by landing', Math.abs(m.spinDone), Math.abs(n.spinDone), 25, (v) => `${Math.round(v)}°`, `of ${Math.abs(goal.spin)}°`); add('Wind-up this spin needs', m.spinNeed, n.spinNeed, 0.12, pct, 'of all you can give'); }
  } else if (goal.skill === 'box') {
    add('Turned on the box', Math.abs(yawOn(a)), Math.abs(yawOn(b)), 12, deg, 'square is 90°'); add('Edge on the box', a.run.tech.boxEdge, b.run.tech.boxEdge, 2, deg, 'flat is 0°'); add('Lean on the box', a.run.tech.boxLean, b.run.tech.boxLean, 3, (v) => (Math.abs(v) < 1 ? 'upright' : `${deg(v)} back`), ''); add('Time on the box', m.boxTime, n.boxTime, 0.2, (v) => `${v.toFixed(1)} s`, '');
  } else {
    add('Average speed', m.speedMean, n.speedMean, 0.7, kmh, ''); add('Top speed', m.speedMax, n.speedMax, 1.1, kmh, ''); add('On the outside foot', on(a), on(b), 0.08, pct, 'average'); add('Hardest push', m.loadPeak, n.loadPeak, 0.6, (v) => `${v.toFixed(1)} × weight`, ''); add('Skis on the snow', m.contact, n.contact, 0.05, pct, 'of the time');
    if (m.legTravel < n.legTravel) add('Legs lengthen by', m.legTravel, n.legTravel, 0.05, cm, ''); if (goal.skill === 'moguls') add('Your body bobs up and down', bob(a), bob(b), 0.04, cm, ''); add('Skis slide sideways', m.slipMean, n.slipMean, 5, deg, 'on average'); if (m.offLine > n.offLine) add('Off the line by', m.offLine, n.offLine, 0.15, (v) => cm(v), 'on average'); if (m.backseat > n.backseat) add('Time in the back seat', m.backseat, n.backseat, 0.08, pct, ''); add('Skis across the hill', across(a), across(b), 12, deg, 'at the end of a turn'); if (m.gripPeak > 1.03 && m.gripPeak > n.gripPeak) add('Edge hold asked for', Math.min(3, m.gripPeak), Math.min(3, n.gripPeak), 0.12, pct, 'above 100% you slide'); add('Chest turned against the skis', count(a), count(b), 8, deg, 'at the end of a turn');
  }
  return out.sort((p, q) => q.score - p.score).filter((o) => o.score > 0.35).slice(0, 5).map((o) => o.c);
}
/** How far the body rises and falls above the smoothed hill. */
const bob = (r: Reader) => { const s: number[] = []; for (let f = 90; f < r.n - 30; f += 3) s.push(r.v('bump', f) + r.v('leg', f) * Math.cos(r.v('lean', f))); s.sort((a, b) => a - b); return s.length ? s[Math.floor(s.length * 0.93)] - s[Math.floor(s.length * 0.07)] : 0; };
const yawOn = (r: Reader) => { const s = slide(r); return s ? r.v('yaw', (s.from + s.to) / 2) * D : 0; }, count = (r: Reader) => { const t = turns(r); return t.length ? t.reduce((s, c) => s + Math.abs(r.v('counter', c.to - 4)), 0) / t.length : 0; };

/** Muscles the fix uses more, and the ones it lets rest. */
export function shift(a: Reader, b: Reader): { more: Work[]; less: Work[] } {
  const fam = new Map<string, { m: number; d: number; y: number }>();
  for (let m = 0; m < b.K; m++) { const f = (r: Reader) => r.mean(60, r.n - 60, (k) => (r.level(m, 0, k) + r.level(m, 1, k)) / 2), x = f(a), y = f(b), k = FAMILY[b.s.muscles[m]] ?? b.s.muscles[m], o = fam.get(k); if (!o || Math.abs(y - x) > Math.abs(o.d)) fam.set(k, { m, d: y - x, y }); }
  const l = [...fam.values()].sort((p, q) => q.d - p.d), w = (o: { m: number; d: number; y: number }): Work => { const id = b.s.muscles[o.m]; return { id, index: o.m, side: 2, name: FAMILY[id] ? FAMILY_NAME[FAMILY[id]] : MUSCLES[id].name, level: o.d, rate: 0, does: DOES[id][1] }; };
  return { more: l.filter((o) => o.d > 0.025).slice(0, 3).map(w), less: l.filter((o) => o.d < -0.025).slice(-3).reverse().map(w) };
}

/** How far a value swings, leaving out the odd extreme. */
function spread(r: Reader, name: string) { const v: number[] = []; for (let f = 120; f < r.n - 60; f += 2) v.push(r.v(name, f)); v.sort((a, b) => a - b); return v.length ? v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)] : 0; }
/** Why this hill asks for these numbers. */
export function terrainNote(r: Reader, goal: Goal, spec: Num, info: Num): string {
  const m = r.run.metrics, q = r.run.tech, s: string[] = [];
  if (goal.skill === 'jump' || goal.skill === 'spin') { s.push(`This table is ${spec.jumpTable.toFixed(1)} m long with a ${Math.round(spec.jumpTakeoff)}° lip, so ${kmh(m.lipSpeed)} puts you ${Math.abs(m.landOver).toFixed(1)} m ${m.landOver < 0 ? 'short of' : 'past'} the knuckle.`); if (m.landDrop > 0.9) s.push('Even done well this landing is heavy. Make the landing steeper or the table shorter.'); if (goal.skill === 'spin' && m.spinNeed > 0.9) s.push(`${m.air.toFixed(2)} seconds of air is only just enough for ${Math.abs(goal.spin)}°.`); return s.join(' '); }
  if (goal.skill === 'box') { s.push(`At ${kmh(m.boxSpeed)} the ${spec.boxLength.toFixed(0)} m box lasts ${m.boxTime.toFixed(1)} seconds.`); if (spec.boxWidth < 0.42) s.push(`It is only ${Math.round(spec.boxWidth * 100)} cm wide, so just the middle of your boots is over it. Any angle short of 90° runs you off the side.`); return s.join(' '); }
  const slope = (spec.pitch + spec.pitch2) / 2, hold = info.hold;
  s.push(`On ${Math.round(slope)}° gravity adds about ${Math.round(Math.sin(slope / D) * 35)} km/h every second you point straight down.`);
  if (hold < 1.7) s.push(`This snow lets an edge hold ${hold.toFixed(1)} times what you press on it, so ${m.leanPeak > 3 ? Math.round(m.leanPeak) : Math.round(m.leanPeak * D)}° is about as far as you can lean before you slide.`);
  if (spec.mogulHeight > 0.05) s.push(`The bumps are ${Math.round(spec.mogulHeight * 100)} cm high. On this line your feet rise and fall ${cm(spread(r, 'bump'))} over them, one every ${(spec.mogulSpacing / Math.max(1, m.speedMean)).toFixed(1)} seconds, and between the bumps and the turning your legs change length by ${cm(m.legTravel)}.${m.jolt > 0.02 ? ' That is close to all the leg you have, so go slower or around them.' : ''}`);
  if (spec.powder > 0.08) s.push(`The skis ride ${Math.round(info.sink * 100)} cm down in the snow. It slows you by itself, so finish your turns less.`);
  if (spec.treeSpacing > 2) s.push(`With trees every ${spec.treeSpacing.toFixed(0)} m you pass one every ${(spec.treeSpacing / Math.max(1, m.speedMean)).toFixed(1)} seconds, and need ${Math.round((m.speedMean * m.speedMean) / (2 * 9.8 * 0.35) + m.speedMean * 0.5)} m to stop.`);
  if (spec.rollerHeight > 0.2) s.push(`Rollers of ${spec.rollerHeight.toFixed(1)} m would throw a stiff skier into the air above ${kmh(Math.sqrt((9.8 * spec.rollerLength * spec.rollerLength) / (2 * Math.PI * Math.PI * spec.rollerHeight)))}.`);
  if (q.completion > 62 && spec.powder < 0.1 && goal.skill !== 'moguls') s.push('It is steep and slick enough that most of the turn has to go into slowing down.');
  return s.join(' ');
}

export function advise(best: Reader, wrong: Reader | null, goal: Goal, spec: Num, body: Num, gear: Num, info: Num): Advice {
  const d = describe(best, goal, spec, body, gear);
  return { ...d, plan: plan(best, goal, spec, body), compare: wrong ? compare(wrong, best, goal) : [], terrain: terrainNote(best, goal, spec, info), muscles: wrong ? shift(wrong, best) : { more: [], less: [] } };
}
/** How the mistake ended, if it went badly. */
const CRASH: Record<string, string> = { legs: 'The legs fold and you go down', sideways: 'Lands sideways and catches an edge', edge: 'An edge catches on the box', speed: 'The speed runs away', lean: 'The skis slide out and you fall', tree: 'You hit a tree', offside: 'The skis run off the side of the box', slipout: 'Your feet slide out in front of you', forward: 'You tip over the front' };
export function outcome(run: Run, goal: Goal): string {
  if (run.crash) return CRASH[run.crash] ?? 'You fall'; const m = run.metrics;
  if ((goal.skill === 'jump' || goal.skill === 'spin') && m.landOver < 0) return `Lands ${(-m.landOver).toFixed(1)} m short, on the flat`; if (goal.skill === 'spin' && Math.abs(m.spinDone) < Math.abs(goal.spin) - 35) return `Only ${Math.round(Math.abs(m.spinDone))}° round at landing`;
  return '';
}
/** Finds mistakes that match a description in plain words, best first. */
export function find(text: string, allowed: (id: string) => boolean, usual: string[] = []): string[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ')} `, words = new Set(t.split(' ').filter((w) => w.length > 3)); if (!words.size && t.trim().length < 3) return [];
  return Object.entries(PROBLEMS).map(([id, p]) => { let s = 0; for (const k of p.says) { if (t.includes(` ${k}`)) s += 3 + k.split(' ').length; else { const w = k.split(' ').filter((x) => x.length > 3 && words.has(x)); if (w.length) s += w.length * 0.8; } } for (const w of p.title.toLowerCase().split(' ')) if (w.length > 3 && words.has(w)) s += 1; return [id, s * (allowed(id) ? 1 : 0.5) + (s >= 0.8 && usual.includes(id) ? 1.4 : 0)] as const; }).filter(([, s]) => s >= 0.8).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
