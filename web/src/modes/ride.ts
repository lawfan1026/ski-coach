// Riding by keyboard: you choose the line and the speed, and the body, the muscles and the tips follow.
import { Reader } from '../analysis';
import type { App, Mode } from '../app';
import type { Goal, Num, Run } from '../engine';
import { TOPICS, topicFor } from '../hills';
import type { Angle } from '../scene/cameras';
import * as THREE from 'three/webgpu';
import { Stale } from '../solver';
import { best as records, saveBest, settings } from '../store';
import { button, fill, h } from '../ui/dom';

const STEP = 1 / 120, kmh = (v: number) => Math.round(v * 3.6), KEYS: [string, string][] = [['← →', 'Turn. Hold longer for a tighter turn'], ['↓', 'Push the skis sideways to slow down'], ['Space', 'Hold to get low, let go to pop'], ['Q  E', 'Wind up on the ramp to spin left or right: a short hold for a 180, longer for a 360, longest for a 540'], ['C', 'Change the camera'], ['R', 'Start again'], ['P', 'Pause']];
const FALLS: Record<string, string> = { legs: 'Your legs folded under the load.', sideways: 'You landed sideways and caught an edge.', edge: 'You caught an edge on the box.', speed: 'The speed ran away from you.', lean: 'You leaned further than the snow could hold.', tree: 'You hit a tree.', offside: 'Your skis ran off the side of the box.', slipout: 'Your feet slid out in front of you.', forward: 'You tipped over the front.' };
interface Stats { time: number; top: number; air: number; load: number; gates: number; missed: number; back: number; spun: number }

export class Ride implements Mode {
  id = 'ride'; name = 'Ride'; left = h('div'); bar = undefined; private held = new Set<string>(); private turn = 0; private phase: 'ready' | 'go' | 'paused' | 'done' = 'ready'; private was!: Float32Array; private now!: Float32Array; private rest = 0; private reader!: Reader; private run!: Run; private pop = false; private goal!: Goal; private target = 8; private stats!: Stats; private tip = ''; private tipAge = 9; private gates: Float32Array = new Float32Array(); private gate = 0; private trees: Float32Array = new Float32Array(); private straight = 0; private wound = 0; private spin = 0; private guide?: Run; private braking = 0;
  private eye = new THREE.Vector3(); private dir = new THREE.Vector3(); private mid = { x: 0, y: 0, z: 0, heading: 0 }; private look = new THREE.Vector3(); private cam: Angle = 'eyes';
  private read = h('div', { class: 'read' }); private tipBox = h('div', { class: 'tip', 'aria-live': 'polite' }); private card = h('div', { class: 'card', hidden: true }); private pad = h('div', { class: 'touch' }); private ring: THREE.Mesh;
  constructor(private app: App) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, opacity: 0.85, fog: false, color: '#ffd24a' }), g = new THREE.RingGeometry(0.75, 1, 40); g.rotateX(-Math.PI / 2); this.ring = new THREE.Mesh(g, m); this.ring.renderOrder = 4; this.ring.visible = false; this.ring.layers.set(1);
    const hold = (label: string, code: string) => { const b = h('button', { type: 'button', 'aria-label': label }, label); const off = () => this.press(code, false); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.press(code, true); }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); return b; }; this.pad.append(hold('Left', 'ArrowLeft'), hold('Brake', 'ArrowDown'), hold('Low, pop', 'Space'), hold('Right', 'ArrowRight'));
  }
  async enter() { fill(this.app.over, h('div', { class: 'hud' }, this.read, this.tipBox, this.card), this.pad); this.app.world.scene.add(this.ring); this.app.body.compare(false); this.app.body.setSpan(null); this.app.rig.set(this.cam); this.panel(); this.reset(); void this.lesson(); this.app.view.focus(); }
  leave() { this.cam = this.app.rig.angle; this.ring.removeFromParent(); this.held.clear(); this.app.stage.people.fix.hideHead(false); this.app.stage.setRuns(['fix'], [], settings.gear); this.app.world.views[0].camera.up.set(0, 1, 0); }
  hillChanged() { this.panel(); this.reset(); void this.lesson(); }
  private panel() {
    const s = this.app.spec, t = TOPICS.find((x) => x.id === topicFor(s))!, r = records[this.app.hill.name], c = this.app.challenge;
    fill(this.left, h('section', { class: 'pad' }, h('h2', null, 'Ride it yourself'), h('p', null, 'You pick the line and the speed. The skier moves the way the physics needs, and the panel on the right shows which muscles that takes.'), h('dl', { class: 'keys' }, KEYS.map(([k, v]) => [h('dt', null, k.split('  ').map((x) => h('kbd', null, x))), h('dd', null, v)]))), h('section', { class: 'pad' }, h('h3', null, `What to aim for: ${t.name.toLowerCase()}`), h('p', null, t.aim), h('p', { class: 'note' }, 'The yellow ring shows where your eyes should be. Steer toward it, not toward your ski tips.'), c ? h('p', null, h('b', null, 'The challenge: '), [c.note, c.time ? `under ${c.time} seconds` : ''].filter(Boolean).join(', '), '.') : null, r ? h('p', null, `Your best clean run here: ${r.toFixed(1)} s.`) : null), h('section', { class: 'pad' }, button('Start again', () => { this.reset(); this.app.view.focus(); }), button('See it done right', () => this.app.go('learn'))));
  }
  private reset() {
    const { engine: e, stage } = this.app, s = this.app.spec; this.goal = { ...TOPICS.find((t) => t.id === topicFor(s))!.goal }; if (this.goal.boxTurn) this.goal.boxTurn = 90 * settings.box; e.setSkier(settings.body, settings.gear); e.guess(0, this.goal); const q = e.tech(0); this.target = q.speed; e.setTech(0, { ...q, pop: 0.05, popEarly: 0, spin: 0 });
    const y = 3, trick = !!(s.jump || s.box); e.liveStart(0, y, trick ? this.wanted(y) || Math.max(5, q.speed * 0.8) : 3.5, 0); this.now = e.liveStep(STEP, 0, 0, 0, false, 0).slice(); this.was = this.now.slice(); this.run = { data: this.now, effort: e.liveEffort().slice(), frames: 1, crash: '', metrics: {} as Num, line: new Float32Array(), tech: q }; this.reader = new Reader(this.app.layout, this.run); this.gates = e.gates(); this.trees = e.trees(); this.gate = 0; this.rest = this.straight = this.wound = this.spin = this.braking = 0; this.pop = false; this.turn = 0; this.tip = ''; this.tipAge = 9;
    this.stats = { time: 0, top: 0, air: 0, load: 0, gates: 0, missed: 0, back: 0, spun: 0 }; stage.startLive(settings.gear); const v = (k: string) => this.now[e.at[k]]; this.mid = { x: v('comX'), y: v('comY'), z: v('comZ') - 0.4, heading: 0 }; this.eye.set(0, 0, 0); this.phase = 'ready'; this.show('Ready', 'Press an arrow key or Start.', 'Start', () => this.start()); this.picture(0, true); this.app.changed();
  }
  /** The coach's own run down this slope, for the speed to aim for at each point. */
  private async lesson() { this.guide = undefined; const { app } = this, hill = app.hill; try { const r = await app.solver.ask({ hill, body: settings.body, gear: settings.gear, goal: this.goal }, []); if (app.mode === this && app.hill === hill) { this.guide = r.best; if (this.phase === 'ready') this.reset(); } } catch (e) { if (!(e instanceof Stale)) console.warn(e); } }
  private wanted(y: number) { const g = this.guide, e = this.app.engine; if (!g) return 0; const S = e.schema.stride; let lo = 0, hi = g.frames - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (g.data[m * S + e.at.comY] < y) lo = m + 1; else hi = m; } return g.data[lo * S + e.at.speed]; }
  private start() { this.phase = 'go'; this.card.hidden = true; this.app.view.focus(); }
  private show(title: string, text: string, label: string, go: () => void, rows: [string, string][] = []) { this.card.hidden = false; fill(this.card, h('h2', null, title), text ? h('p', null, text) : null, rows.length ? h('dl', { class: 'facts' }, rows.map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))) : null, h('div', { class: 'line' }, button(label, go, { class: 'main' }), title === 'Ready' ? null : button('See it done right', () => this.app.go('learn')))); }
  private press(code: string, on: boolean) { if (on) { this.held.add(code); if (this.phase === 'ready') this.start(); } else { if (code === 'Space' && this.held.has('Space')) this.pop = true; this.held.delete(code); } }
  key(e: KeyboardEvent, down: boolean) {
    const k = ({ KeyA: 'ArrowLeft', KeyD: 'ArrowRight', KeyS: 'ArrowDown' } as Record<string, string>)[e.code] ?? e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'KeyQ', 'KeyE'].includes(k)) { if (!e.repeat) this.press(k, down); return true; }
    if (down && k === 'KeyR') { this.reset(); return true; } if (down && (k === 'KeyP' || k === 'Escape')) { if (this.phase === 'go') { this.phase = 'paused'; this.show('Paused', '', 'Go on', () => this.start()); } else if (this.phase === 'paused') this.start(); return true; } if (down && k === 'Enter' && this.phase !== 'go') { if (this.phase === 'done') this.reset(); else this.start(); return true; } return false;
  }
  frame(dt: number) {
    if (this.phase !== 'go') { if (this.app.turned) { this.app.turned = false; this.picture(0, true); } return false; } const { engine: e } = this.app, on = (k: string) => (this.held.has(k) ? 1 : 0); this.rest += Math.min(dt, 0.05); let fresh = false;
    // Keys are all or nothing, so the steering eases in and out like legs do.
    const want = on('ArrowRight') - on('ArrowLeft'); this.turn += (want - this.turn) * (1 - Math.exp(-dt / (want ? 0.22 : 0.12)));
    this.braking = on('ArrowDown') && this.now[e.at.contact] ? this.braking + dt : 0; this.windUp(on('KeyE') - on('KeyQ'), dt);
    while (this.rest >= STEP) { this.rest -= STEP; this.was = this.now; this.now = e.liveStep(STEP, this.turn, on('ArrowDown'), on('Space') || on('ArrowUp') * 0.5, this.pop, this.spin).slice(); this.pop = false; this.app.stage.live(this.was, this.now, 0, STEP, true); fresh = true; if (this.count(STEP)) break; }
    this.run.data = this.now; if (fresh) this.run.effort = e.liveEffort().slice(); this.picture(dt, false); this.advise(dt); return true;
  }
  /** The longer the wind-up on the snow, the bigger the spin. It only comes round if there is enough air for it. */
  private windUp(way: number, dt: number) {
    if (!this.now[this.app.engine.at.contact]) return; this.wound = way ? this.wound + dt : 0; const turn = !way ? 0 : this.wound < 0.4 ? 180 : this.wound < 0.95 ? 360 : 540, air = this.guide?.metrics.air ?? 0.9;
    // Full effort turns a grown skier about 466 degrees a second.
    this.spin = Math.max(-1, Math.min(1, (way * turn) / (air * 0.92) / 466));
  }
  /** Keeps score. Returns true when the ride is over. */
  private count(dt: number) {
    const a = this.app.engine.at, d = this.now, s = this.stats, L = this.app.spec.length; s.time += dt; s.top = Math.max(s.top, d[a.speed]); s.air = Math.max(s.air, d[a.contact] ? 0 : d[a.airTime]); s.load = Math.max(s.load, d[a.contact] ? d[a.load] : 0); if (d[a.contact] && d[a.cop] < -0.07) s.back += dt; s.spun = Math.max(s.spun, d[a.contact] ? 0 : Math.abs(d[a.yaw]) * 57.3);
    this.straight = Math.abs(d[a.lean]) < 0.1 && Math.abs(d[a.heading]) < 0.35 ? this.straight + dt : 0; const g = this.gates; while (this.gate * 3 < g.length && d[a.footY] > g[this.gate * 3 + 1]) { const k = this.gate++ * 3; if ((d[a.footX] - g[k]) * g[k + 2] > 0 && Math.abs(d[a.footX] - g[k]) < 5) s.gates++; else s.missed++; }
    const out = Math.abs(d[a.comX]) > this.app.spec.width / 2 - 1.5; if (d[a.crashed] || d[a.comY] > L - 5 || out || (d[a.speed] < 0.6 && s.time > 3)) { this.end(d[a.crashed] ? 'fall' : out ? 'edge' : d[a.comY] > L - 5 ? 'done' : 'stopped'); return true; } return false;
  }
  private end(how: 'fall' | 'edge' | 'done' | 'stopped') {
    this.phase = 'done'; this.held.clear(); const s = this.stats, n = this.gates.length / 3, rows: [string, string][] = [['Time', `${s.time.toFixed(1)} s`], ['Top speed', `${kmh(s.top)} km/h`], ['Hardest push', `${s.load.toFixed(1)} × weight`]]; if (s.air > 0.15) rows.push(['Longest air', `${s.air.toFixed(2)} s`]); if (s.spun > 60) rows.push(['Spun', `${Math.round(s.spun)}°`]); if (n) rows.push(['Gates', `${s.gates} of ${n}`]); if (s.back > 0.5) rows.push(['On your heels', `${s.back.toFixed(1)} s`]);
    const name = this.app.hill.name, clean = how === 'done' && !s.missed; let extra = ''; if (clean && (!records[name] || s.time < records[name])) { extra = records[name] ? 'Your best run here so far.' : 'First clean run here.'; records[name] = s.time; saveBest(); this.panel(); } const goal = this.app.challenge?.time; if (clean && goal) extra = s.time <= goal ? `Challenge won, ${(goal - s.time).toFixed(1)} s to spare.` : `${(s.time - goal).toFixed(1)} s over the time to beat.`;
    this.show(how === 'done' ? 'Down in one piece' : how === 'fall' ? 'You fell' : how === 'edge' ? 'Off the edge of the run' : 'You stopped', how === 'fall' ? (FALLS[this.app.engine.liveCrash] ?? '') : how === 'edge' ? 'Start the turn back earlier, while you still have room.' : how === 'stopped' ? 'Too much brake. Let the skis point down the hill sooner.' : extra, 'Go again', () => { this.reset(); this.start(); }, rows);
  }
  private picture(dt: number, jump: boolean) {
    const { stage, engine: e, rig, world, body } = this.app, a = e.at, t = Math.min(1, this.rest / STEP); stage.live(this.was, this.now, t, STEP, false); const p = stage.people.fix, d = this.now, eyes = rig.angle === 'eyes', soft = (k: number) => (jump ? 1 : 1 - Math.exp(-dt / k)); p.hideHead(eyes);
    const c = world.views[0].camera; this.aimEyes(d, soft(0.35)); this.ring.visible = settings.aids.eyes || eyes; const far = Math.hypot(this.look.x - p.feet.x, this.look.z - p.feet.z); this.ring.scale.setScalar(Math.min(1.1, 0.35 + far * 0.03)); this.ring.position.copy(this.look).y += 0.12;
    if (eyes) {
      // Between where the body is going and where the eyes should rest, with the horizon level.
      const at = p.head.clone(), go = new THREE.Vector3(d[a.velX], d[a.velZ], -d[a.velY]).normalize(), see = this.look.clone().sub(at).normalize(); go.lerp(see, 0.45).normalize(); if (jump || !this.eye.lengthSq()) { this.eye.copy(at); this.dir.copy(go); } this.eye.lerp(at, soft(0.03)); this.dir.lerp(go, soft(0.22)).normalize(); c.position.copy(this.eye).addScaledVector(this.dir, 0.12); c.up.set(Math.sin(d[a.lean]) * 0.25, 1, 0); if (c.fov !== 82) { c.fov = 82; c.updateProjectionMatrix(); } c.lookAt(c.position.clone().add(this.dir));
    } else { const k = soft(0.16), m = this.mid; m.x += (d[a.comX] - m.x) * k; m.y += (d[a.comY] - m.y) * soft(0.07); m.z += ((d[a.footZ] + d[a.comZ]) / 2 - m.z) * soft(0.12); m.heading += (d[a.heading] - m.heading) * soft(0.5); rig.aim(world.views[0], m, p); }
    body.update({ reader: this.reader, frame: 0, bones: p.bones, scale: p.size, total: this.app.total, other: null }, 0, !jump); const aim = this.wanted(d[a.comY]); fill(this.read, String(kmh(d[a.speed])), h('small', null, `km/h${aim ? `, the coach skis ${kmh(aim)} here` : ''}. ${Math.round(Math.max(0, this.app.spec.length - 5 - d[a.comY]))} m to go`));
  }
  /** Finds the spot worth looking at: about two seconds ahead, in the widest gap that still leads down. */
  private aimEyes(d: Float32Array, k: number) {
    const a = this.app.engine.at, v = Math.max(3, d[a.speed]), far = Math.min(24, v * 2.1), x = d[a.comX], y = d[a.comY], W = this.app.spec.width / 2 - 3, T = this.trees; let best = -1e9, bx = x, by = y + far;
    if (this.gates.length) { const i = Math.min(this.gates.length / 3 - 1, this.gate + (this.gates[this.gate * 3 + 1] - y < v * 0.9 ? 1 : 0)) * 3; bx = this.gates[i] + this.gates[i + 2] * 0.6; by = this.gates[i + 1]; }
    else if (!this.app.spec.jump && !this.app.spec.box) for (let g = -55; g <= 55; g += 5) {
      const s = Math.sin((g * Math.PI) / 180), c = Math.cos((g * Math.PI) / 180), px = x + s * far, py = y + c * far; let score = -Math.abs(g) * 0.012 - Math.abs(g * 0.01745 - d[a.heading]) * 0.35 - Math.max(0, Math.abs(px) - W) * 0.8;
      for (let i = 0; i < T.length; i += 4) { const dx = T[i] - x, dy = T[i + 1] - y, along = dx * s + dy * c; if (along < 0.5 || along > far + 3) continue; const off = Math.abs(dx * c - dy * s); if (off < 2.4) score -= (2.4 - off) * (along < far * 0.6 ? 1.6 : 0.9); } if (score > best) { best = score; bx = px; by = py; }
    }
    const q = new THREE.Vector3(bx, this.app.engine.height(bx, Math.min(by, this.app.spec.length)), -by); if (k >= 1 || this.look.distanceTo(q) > 40) this.look.copy(q); else this.look.lerp(q, k);
  }
  /** One short tip at a time, and only when something needs doing. */
  private advise(dt: number) {
    this.tipAge += dt; const a = this.app.engine.at, d = this.now, s = this.app.spec, v = d[a.speed], y = d[a.comY], x = d[a.comX], ahead = (t: number) => { const px = x + Math.sin(d[a.heading]) * v * t, py = y + Math.cos(d[a.heading]) * v * t; return this.app.engine.height(px, py); }; let tip = '';
    const want = this.wanted(y), info = this.app.engine.info, lip = s.jump ? (s.jumpY - y) / Math.max(1, v) : 99, bent = (t: number) => ahead(t) - (ahead(t - 0.18) + ahead(t + 0.18)) / 2;
    if (this.trees.length) for (let i = 0; i < this.trees.length; i += 4) { const dx = this.trees[i] - x, dy = this.trees[i + 1] - y, c = Math.cos(d[a.heading]), n = Math.sin(d[a.heading]), along = dx * n + dy * c, off = dx * c - dy * n; if (along > 1 && along < v * 1.25 && Math.abs(off) < 1.1) { tip = off > 0 ? 'Tree. Go left' : 'Tree. Go right'; break; } }
    if (!tip && s.jump && y < s.jumpY + 1) tip = lip > 1.4 && want && v > want * 1.08 ? 'Too fast. Brush off some speed now' : lip > 1.4 && want && v < want * 0.92 ? 'Let it run, you need more speed' : lip < 0.3 ? 'Let go. Pop!' : lip < 1.3 ? 'Hold Space. Get low, belly tight' : lip < 3 ? 'Straight at the lip, hands in front' : ''; else if (!tip && s.jump && !d[a.contact] && d[a.airTime] > 0.15) tip = y > info.jumpKnuckle - 3 ? 'Legs long, reach for the snow' : 'Stay tight, eyes on the landing';
    if (!tip && s.box && y < s.boxY && s.boxY - y < v * 1.6) tip = 'Straight in, no brakes, flat feet'; if (!tip && d[a.contact] && s.mogulHeight > 0.2 && Math.abs(bent(0.3)) > 0.05) tip = bent(0.3) > 0 ? 'Fold: heels up, toes up' : 'Stretch: push your tips down';
    if (!tip && v > (want || this.target) * 1.5 && !s.jump && !s.box) tip = 'Too fast. Finish the turn across the hill'; else if (!tip && this.straight > 2.2 && s.pitch > 14 && !s.jump && !s.box) tip = 'Turn now'; else if (!tip && this.braking > 1.6 && d[a.cop] < -0.06) tip = 'Ease off the brake, it puts you on your heels'; else if (!tip && Math.abs(x) > s.width / 2 - 6) tip = `Turn ${x > 0 ? 'left' : 'right'}, the edge of the run is close`;
    // Bumps need quick words; everything else stays long enough to read.
    const quick = /Fold|Stretch|Tree|Pop|Hold/.test(tip), hold = /Fold|Stretch/.test(this.tip) ? 0.25 : 1.1; if (tip !== this.tip && (quick || this.tipAge > hold)) { this.tip = tip; this.tipAge = 0; this.tipBox.textContent = tip; }
  }
}
