// The same body angles from a filmed skier and from the coach, so the two can be compared.
export type V3 = [number, number, number];
/** Joints in metres, x to the right of the picture, y up, z toward the viewer. Left and right are the skier's own. */
export interface Joints { shoulder: [V3, V3]; elbow: [V3, V3]; wrist: [V3, V3]; hip: [V3, V3]; knee: [V3, V3]; ankle: [V3, V3]; heel: [V3, V3]; toe: [V3, V3] }
export const PARTS = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'heel', 'toe'] as const;
export interface Body {
  /** Bend of each knee and hip in degrees; 0 is straight. */ knee: [number, number]; hip: [number, number];
  /** Shoulders turned against the hips, in degrees; above 0 to the skier's left. */ twist: number;
  /** Ankles apart sideways, as a share of the leg. */ feet: number;
  /** Angle between the skis; above 0 the tips are closer than the tails. */ vee: number;
  /** Height of each hand above the hips and distance in front of the shoulders, as shares of the trunk. */ high: [number, number]; front: [number, number];
  /** Where the viewer stands, in degrees: 0 in front of the skier, 90 at the skier's right; and how far above. */ from: number; above: number;
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.sqrt(dot(a, a)) || 1e-9, unit = (a: V3): V3 => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const D = 180 / Math.PI, between = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / len(a) / len(b)))) * D, without = (a: V3, n: V3): V3 => { const k = dot(a, n); return [a[0] - k * n[0], a[1] - k * n[1], a[2] - k * n[2]]; };
/** Turn from `a` to `b` about the axis `n`, counted to the left seen from above. */
const about = (a: V3, b: V3, n: V3) => { const p = without(a, n), q = without(b, n); return Math.atan2(dot(cross(p, q), n), dot(p, q)) * D; };

export function measure(j: Joints, viewer: V3 = [0, 0, 1]): Body {
  const hips = mid(...j.hip), chest = mid(...j.shoulder), up = unit(sub(chest, hips)), trunk = len(sub(chest, hips)), right = unit(without(sub(j.hip[1], j.hip[0]), up)), ahead = cross(up, right), legs = [0, 1].map((s) => len(sub(j.hip[s], j.knee[s])) + len(sub(j.knee[s], j.ankle[s]))), leg = (legs[0] + legs[1]) / 2;
  const each = (f: (s: 0 | 1) => number): [number, number] => [f(0), f(1)], stand = unit(sub(mid(...j.knee), mid(...j.ankle))), out = unit(without(sub(j.hip[1], j.hip[0]), stand));
  return {
    knee: each((s) => between(sub(j.hip[s], j.knee[s]), sub(j.knee[s], j.ankle[s]))), hip: each((s) => between(sub(chest, hips), sub(j.hip[s], j.knee[s]))),
    twist: about(sub(j.hip[1], j.hip[0]), sub(j.shoulder[1], j.shoulder[0]), up), feet: Math.abs(dot(sub(j.ankle[1], j.ankle[0]), out)) / leg, vee: about(sub(j.toe[1], j.heel[1]), sub(j.toe[0], j.heel[0]), stand) * -1,
    high: each((s) => dot(sub(j.wrist[s], hips), up) / trunk), front: each((s) => dot(sub(j.wrist[s], chest), ahead) / trunk), from: Math.atan2(dot(viewer, right), dot(viewer, ahead)) * D, above: Math.asin(Math.max(-1, Math.min(1, dot(viewer, up)))) * D,
  };
}
/** The same skier seen in a mirror, to compare a left turn with a right one. */
export const mirrored = (b: Body): Body => ({ knee: [b.knee[1], b.knee[0]], hip: [b.hip[1], b.hip[0]], twist: -b.twist, feet: b.feet, vee: b.vee, high: [b.high[1], b.high[0]], front: [b.front[1], b.front[0]], from: -b.from, above: b.above });
/** Leaves out what the camera could not see. `sure` holds the tracker's 33 points, 0 to 1. */
export function seen(b: Body, sure: number[]): Body {
  const ok = (...k: number[]) => k.every((i) => sure[i] > 0.42), two = (v: [number, number], f: (s: number) => boolean): [number, number] => [f(0) ? v[0] : NaN, f(1) ? v[1] : NaN], legs = ok(25, 26, 27, 28);
  return { ...b, knee: two(b.knee, (s) => ok(23 + s, 25 + s, 27 + s)), hip: two(b.hip, (s) => ok(23 + s, 25 + s)), twist: ok(11, 12, 23, 24) ? b.twist : NaN, feet: legs ? b.feet : NaN, vee: legs && ok(29, 30, 31, 32) ? b.vee : NaN, high: two(b.high, (s) => ok(15 + s)), front: two(b.front, (s) => ok(15 + s)) };
}
/** Direction the hips face as a ground angle: 0 down the hill, above 0 to the right of it. */
export function facing(j: Joints) { const up = unit(sub(mid(...j.shoulder), mid(...j.hip))), f = cross(up, unit(without(sub(j.hip[1], j.hip[0]), up))); return Math.atan2(f[0], -f[2]) * D; }
/** Above 0 in a left turn: the inside knee is the more bent one, from wherever it is filmed. */
export const turning = (b: Body) => b.knee[0] - b.knee[1];

/** Changes of turn in a series of samples, as sample numbers. Small wobbles do not count. */
export function changes(v: number[], least = 7): number[] {
  const out: number[] = []; let side = 0, zero = 0, prev = 0; v.forEach((x, i) => { const s = Math.sign(x); if (s !== prev) { const p = i ? v[i - 1] : 0; zero = i && p !== x ? i - 1 + p / (p - x) : i; prev = s; } if (Math.abs(x) >= least && s !== side) { if (side) out.push(zero); side = s; } }); return out;
}
/** Evens out a series; gaps stay out of the average. */
export function even(v: number[], r: number) { return v.map((_, i) => { let s = 0, n = 0; for (let k = -Math.ceil(2 * r); k <= 2 * r; k++) { const x = v[i + k]; if (!Number.isFinite(x)) continue; const w = Math.exp((-0.5 * k * k) / (r * r)); s += x * w; n += w; } return n ? s / n : NaN; }); }

export interface Gap { id: string; title: string; text: string; fault?: string; /** How much it matters; larger first. */ size: number; at: number }
/** Bodies through one move, `p` from 0 to 1. For turns both are given as left turns: the right leg is outside. */
export interface Pair { you: Body[]; coach: Body[]; /** Hand that holds the camera. */ busy: 0 | 1 | null; /** Length of the leg in cm. */ leg: number; kind: 'turn' | 'air' | 'box'; bumps: boolean }
/** Average of what was seen; not a number when too little was. */
const mean = (v: number[]) => { const g = v.filter(Number.isFinite); return g.length > v.length * 0.4 ? g.reduce((a, b) => a + b, 0) / g.length : NaN; };

/** What differs most, in words. Numbers under about ten degrees are within what one camera can get wrong. */
export function gaps(p: Pair): Gap[] {
  const n = p.you.length, out: Gap[] = [], span = (a: number, b: number, f: (b: Body) => number) => { const i = Math.round(a * (n - 1)), j = Math.round(b * (n - 1)); return { you: mean(p.you.slice(i, j + 1).map(f)), coach: mean(p.coach.slice(i, j + 1).map(f)), at: (i + j) / 2 / (n - 1) }; }, d = (v: number) => `${Math.round(v)}°`, cm = (v: number) => `${Math.round(v * p.leg)} cm`;
  const add = (id: string, title: string, text: string, size: number, at: number, fault?: string) => { if (Number.isFinite(size)) out.push({ id, title, text, size, at, fault }); }, both = (b: Body) => (b.knee[0] + b.knee[1]) / 2, bothHip = (b: Body) => (b.hip[0] + b.hip[1]) / 2, range = (v: number[]) => { const g = v.filter(Number.isFinite).sort((a, b) => a - b); return g.length > v.length * 0.5 ? g[Math.floor(g.length * 0.92)] - g[Math.floor(g.length * 0.08)] : NaN; };
  const seat = span(p.kind === 'turn' ? 0.25 : 0, p.kind === 'turn' ? 0.9 : 1, (b) => bothHip(b) - both(b)); if (seat.coach - seat.you > 14) add('seat', 'You sit back', `Your knees are bent more than your hips close, by ${d(seat.coach - seat.you)} compared with the coach. That leaves your weight behind your feet. Fold at the hips until your chest is over your toes.`, (seat.coach - seat.you) / 14, seat.at, 'back_seat');
  if (p.kind === 'turn') {
    const leg = span(0.35, 0.8, (b) => b.knee[1]); if (leg.you - leg.coach > 14) add('soft', 'Your outside leg folds under load', `At the strongest part of the turn it is bent ${d(leg.you)}; the coach holds ${d(leg.coach)}. A longer outside leg carries the push on bone instead of muscle.`, (leg.you - leg.coach) / 16, leg.at, 'leaning_in'); else if (leg.coach - leg.you > 14) add('stiff', 'Your outside leg is too straight', `It is bent ${d(leg.you)} where the coach has ${d(leg.coach)}, so it has little left to give when the snow pushes back.`, (leg.coach - leg.you) / 16, leg.at, 'stiff_legs');
    const t = span(0.45, 0.95, (b) => b.twist); if (Math.abs(t.you - t.coach) > 13) { const follow = t.you > t.coach; add('twist', follow ? 'Your shoulders turn with your skis' : 'Your shoulders face too far out of the turn', follow ? `By the end of the turn your shoulders point ${d(t.you - t.coach)} further round than the coach's. Keep your chest facing down the hill and let your legs turn under it.` : `Your chest is twisted ${d(t.coach - t.you)} further out than the coach's. Let it face down the hill, not past it.`, Math.abs(t.you - t.coach) / 15, t.at, follow ? 'upper_body_turn' : undefined); }
  }
  const you = range(p.you.map(both)), coach = range(p.coach.map(both)); if (coach - you > 13) add('range', 'Your legs hardly change length', `Your knees move through ${d(you)}; the coach uses ${d(coach)}. ${p.bumps ? 'Pull your heels up under you on the bump, then reach your legs down into the hollow.' : p.kind === 'air' ? 'Sink before the lip, then stretch tall as you leave it.' : 'Stretch as the turn starts and let the legs fold as it ends.'}`, (coach - you) / 15, 0.5, p.kind === 'air' ? 'weak_pop' : p.bumps ? 'no_extend' : 'stiff_legs');
  const wide = p.kind === 'air' ? span(0.75, 1, (b) => b.feet) : span(0.1, 0.9, (b) => b.feet); if ((wide.you - wide.coach) * p.leg > 11) add('feet', p.kind === 'air' ? 'You land with your feet wide' : 'Your feet are far apart', `They are ${cm(wide.you)} apart; the coach has ${cm(wide.coach)}. ${p.kind === 'air' ? 'Keep them under your hips so the skis run side by side when you land.' : 'Bring them under your hips so both skis can turn together.'}`, ((wide.you - wide.coach) * p.leg) / 11, wide.at, p.kind === 'air' ? 'wide_landing' : 'wedge');
  const vee = p.kind === 'air' ? span(0.75, 1, (b) => b.vee) : span(0.1, 0.9, (b) => b.vee), off = vee.you - vee.coach; if (Math.abs(off) > 14) add('vee', 'Your skis form a V', `They are about ${d(Math.abs(vee.you))} away from side by side, with the ${vee.you > 0 ? 'tips' : 'tails'} together. A V brakes and stops you riding away cleanly.`, Math.abs(off) / 15, vee.at, p.kind === 'air' ? 'wide_landing' : 'wedge');
  for (const s of [0, 1] as const) { if (p.busy === s) continue; const high = span(0, 1, (b) => b.high[s]), front = span(0, 1, (b) => b.front[s]), name = p.busy === null ? (s ? 'outside' : 'inside') : 'free'; if (high.coach - high.you > 0.24 || front.coach - front.you > 0.3) { add(`hand${s}`, p.kind === 'turn' ? `Your ${name} hand drops back` : 'A hand drops back', 'It hangs lower or further behind you than the coach’s. Hold both hands in front, where you can see them, as if carrying a tray. A hand behind you pulls your weight back with it.', Math.max((high.coach - high.you) / 0.3, (front.coach - front.you) / 0.36), 0.5, 'back_seat'); break; } }
  return out.sort((a, b) => b.size - a.size);
}
