// Learning: a mistake beside the right way, in slow motion, with the reasons read from both runs.
import { Reader, same, turns, type Cycle } from '../analysis';
import type { App, Mode } from '../app';
import { advise, find, outcome, type Advice, type Fact, type Step, type Work } from '../coach';
import { DEFAULT_SPEC, SKILLS, type Goal, type Hill, type Run } from '../engine';
import { SLIDERS, TOPICS, topicFor, type Topic } from '../hills';
import { openPlace } from '../places';
import { PLACES } from '../hills';
import type { Role } from '../scene/stage';
import { Stale } from '../solver';
import { saveSettings, settings } from '../store';
import { PROBLEMS } from '../text/problems';
import { askCoach, coachReady } from '../ask';
import { ink, fit, scrubs } from '../ui/charts';
import { ICON, button, choice, fill, h, select, slider, svg } from '../ui/dom';

type Show = 'both' | 'ghost' | 'fix' | 'mistake';
const pct = (v: number) => `${Math.round(v * 100)}%`, swap = (t: string) => t.replace(/\b(left|right)\b/g, (w) => (w === 'left' ? 'right' : 'left'));
const when = (s: number) => (Math.abs(s) < 0.005 ? '0.00 s' : `${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(2)} s`);

export class Learn implements Mode {
  id = 'learn'; name = 'Learn'; left = h('div'); bar = h('div', { class: 'transport' });
  private topic: Topic = TOPICS.find((t) => t.id === 'short')!; private fault: string | null = this.topic.first[0]; private severity = 1; private pace = this.topic.goal.pace; private show: Show = 'both'; private loop: 'turn' | 'run' = 'turn'; private rate = 0.25; private playing = true;
  private best?: Run; private wrong: Run | null = null; private rb?: Reader; private rw: Reader | null = null; private match: (f: number) => number = (f) => f; private advice?: Advice; private cycles: Cycle[] = []; private was: Fact[] = []; private f = 0; private rest = 0; private step = ''; private answer = ''; private asking?: AbortController;
  private tags = [h('div', { class: 'tag bad' }), h('div', { class: 'tag good' })]; private cut = h('i', { class: 'cut' }); private now = h('div', { class: 'now', 'aria-live': 'off' }); private aids = h('div', { class: 'aids' });
  private playButton = button('', () => this.play(!this.playing), { class: 'main icon' }); private track = h('canvas'); private range = h('input', { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': 'Position in the run' }); private clock = h('span', { class: 'clock' });
  private coach = h('div'); private slope = h('div'); private tabPick = choice<'coach' | 'slope'>('Panel', [['coach', 'Coach'], ['slope', 'Change the slope']], 'coach', (t) => { this.coach.hidden = t !== 'coach'; this.slope.hidden = t !== 'slope'; }, 'full'); private showPick; private stepRows = new Map<string, HTMLElement>();

  constructor(private app: App) {
    fill(this.left, h('div', { class: 'pad heads' }, this.tabPick), this.coach, this.slope); this.slope.hidden = true;
    this.showPick = choice<Show>('What to show', [['both', 'Side by side'], ['ghost', 'Overlaid'], ['fix', 'Right way'], ['mistake', 'Mistake']], 'both', (s) => { this.show = s; this.stage(); });
    const rates: [string, string][] = [['0.1', '1/10'], ['0.25', '1/4'], ['0.5', '1/2'], ['1', 'Real']];
    fill(this.bar, h('div', { class: 'scrub' }, this.track, this.range), h('div', { class: 'row' }, button(svg(ICON.back), () => this.jump(-1), { class: 'icon', title: 'Previous step', 'aria-label': 'Previous step' }), this.playButton, button(svg(ICON.next), () => this.jump(1), { class: 'icon', title: 'Next step', 'aria-label': 'Next step' }), choice('Speed', rates as [string, string][], '0.25', (v) => (this.rate = +v)), this.clock, h('span', { class: 'gap' }), choice('How much to play', [['turn', 'One move'], ['run', 'Whole run']], 'turn', (v) => { this.loop = v as 'turn' | 'run'; this.spans(); this.seek(this.from); }), this.stops(), this.showPick));
    this.range.addEventListener('input', () => { this.play(false); const [a, b] = this.window; this.seek(a + ((b - a) * +this.range.value) / 1000); }); scrubs(this.track, () => this.window, (f) => { this.play(false); this.seek(f); });
    const aid = (k: 'line' | 'eyes' | 'push', label: string) => { const b = button(label, () => { settings.aids[k] = !settings.aids[k]; b.setAttribute('aria-pressed', String(settings.aids[k])); saveSettings(); this.applyAids(); }, { 'aria-pressed': String(settings.aids[k]) }); return b; }; this.aids.append(aid('line', 'Line'), aid('eyes', 'Eyes'), aid('push', 'Snow push'));
  }
  private stops() { const b = button('Stop at steps', () => { settings.stops = !settings.stops; b.setAttribute('aria-pressed', String(settings.stops)); saveSettings(); }, { class: 'toggle', 'aria-pressed': String(settings.stops), title: 'Waits a moment at each step' }); return b; }
  private get goal(): Goal { const g = { ...this.topic.goal, pace: this.pace }; if (g.spin) g.spin = Math.abs(g.spin) * settings.spin; if (g.boxTurn) g.boxTurn = Math.abs(g.boxTurn) * settings.box; return g; }
  private allowed = (id: string) => { const f = this.app.engine.schema.faults.find((x) => x.id === id); return !!f && !!(f.skills & (1 << SKILLS.indexOf(this.topic.goal.skill))); };
  private get from() { return this.loop === 'turn' && this.advice ? this.advice.focus.from : 0; } private get to() { return this.loop === 'turn' && this.advice ? this.advice.focus.to : Math.max(1, (this.best?.frames ?? 2) - 2); }
  /** The stretch shown on the time line: a little more than the move itself. */
  private get window(): [number, number] { if (this.loop === 'run' || !this.best) return [0, Math.max(1, (this.best?.frames ?? 2) - 2)]; const p = (this.to - this.from) * 0.12; return [Math.max(0, this.from - p), Math.min(this.best.frames - 2, this.to + p)]; }

  async enter() { fill(this.app.over, this.cut, this.tags, this.now, this.aids); this.app.body.onWho = () => this.changed(); this.app.body.onSeek = (f) => { this.play(false); this.seek(f); }; this.applyAids(); this.drawCoach(); this.drawSlope(); await this.hillChanged(); }
  leave() { this.asking?.abort(); this.app.body.setSpan(null); this.app.stage.setRuns(['fix'], [], settings.gear); }
  get lesson() { return { topic: this.topic.id, fault: this.fault }; }
  /** Opens a lesson on the slope that is already there. */
  async open(topic?: string, fault?: string | null) { if (topic && TOPICS.some((t) => t.id === topic)) this.setTopic(topic); if (fault !== undefined) this.fault = fault; this.slopeName = ''; this.drawCoach(); await this.hillChanged(); }
  private slopeName = '';
  /** A different slope is coached for what it is best for. The same slope with a change keeps the topic while the slope still allows it. */
  async hillChanged() {
    const name = this.app.hill.name.replace(' (changed)', ''), fresh = this.slopeName !== '' && this.slopeName !== name; this.slopeName = name;
    const s = this.app.spec, k = this.topic.goal.skill, ok = k === 'jump' || k === 'spin' ? s.jump : k === 'box' ? s.box : k === 'gates' ? s.gates : k === 'moguls' ? s.mogulHeight > 0.12 : k === 'trees' ? s.treeSpacing >= 3 : !s.jump && !s.box;
    if (!ok || fresh) this.setTopic(topicFor(s)); this.drawSlope(); await this.solve();
  }
  private setTopic(id: string) { this.topic = TOPICS.find((t) => t.id === id)!; this.pace = this.topic.goal.pace; if (!this.fault || !this.topic.first.includes(this.fault)) this.fault = this.topic.first[0]; }
  /** Moves to a topic and to the slope it is best learned on. */
  async pickTopic(id: string, fault?: string | null) {
    this.setTopic(id); if (fault !== undefined) this.fault = fault; this.was = []; this.drawCoach(); const s = this.app.spec, place = PLACES.find((p) => p.id === this.topic.hill)!, fits = topicFor(s) === id || (this.app.hill.name === place.name); if (fits) return this.solve();
    const hill = await openPlace(place.id); this.slopeName = hill.name.replace(' (changed)', ''); await this.app.setHill(hill, { level: place.level, weather: place.weather });
  }
  /** Works out both runs. With `keep`, the right way stays and only the mistake changes. */
  private async solve(keep = false) {
    const { app } = this, setup = { hill: app.hill, body: settings.body, gear: settings.gear, goal: this.goal }, faults = this.fault ? [{ id: this.fault, severity: this.severity }] : []; if (!keep) this.hide(); app.busy(keep ? 'Skiing it with the mistake' : 'Finding the best way down', 0.15);
    try { const r = await app.solver.ask(setup, faults, keep ? this.best?.tech : undefined, (p) => app.busy('Finding the best way down', 0.15 + p * 0.8)); if (app.mode !== this) return; this.accept(r.best, r.wrong, keep); app.busy(); }
    catch (e) { if (e instanceof Stale) return; app.busy(); fill(this.coach, h('div', { class: 'pad' }, h('p', { class: 'err' }, `The run could not be worked out: ${(e as Error).message}`), button('Try again', () => this.solve()))); }
  }
  private hide() { if (this.best) { this.app.stage.setRuns(['fix'], [], settings.gear); this.best = undefined; } this.tags.forEach((t) => (t.hidden = true)); this.cut.hidden = this.now.hidden = true; }
  private accept(best: Run, wrong: Run | null, keep: boolean) {
    const { app } = this, goal = this.goal, at = this.f; if (this.advice && !keep) this.was = this.advice.plan; this.best = best; this.wrong = wrong; this.rb = new Reader(app.layout, best); this.rw = wrong ? new Reader(app.layout, wrong) : null; this.match = this.rw ? same(goal.skill, this.rb, this.rw) : (f) => f;
    this.advice = advise(this.rb, this.rw, goal, app.spec, settings.body, settings.gear, app.engine.info); this.cycles = turns(this.rb); if (!wrong && this.show !== 'fix') this.show = 'fix'; else if (wrong && !keep && this.show === 'fix' && !this.app.body.root.dataset.kept) this.show = 'both';
    this.showPick.set(this.show); this.showPick.hidden = !wrong; app.body.compare(!!wrong); this.spans(); this.stage(); this.f = keep ? at : this.from; this.drawCoach(); this.play(this.playing); app.changed();
  }
  private spans() { if (!this.rb || !this.advice) return; const [a, b] = this.window; this.app.body.setSpan({ from: a, to: b, zero: this.advice.zero, best: this.rb, wrong: this.rw, match: this.match, now: this.f }); this.drawTrack(); }
  /** Puts the chosen skiers on the hill. */
  private stage() {
    if (!this.best) return; const w = this.wrong, s: Show = w ? this.show : 'fix', cast: Role[] = s === 'both' ? ['mistake', 'fix'] : s === 'ghost' ? ['fix', 'mistake'] : [s === 'mistake' ? 'mistake' : 'fix'], runs = cast.map((r) => (r === 'fix' ? this.best! : w!)); this.app.stage.setRuns(cast, runs, settings.gear, s === 'ghost');
    const [bad, good] = this.tags, p = this.fault ? PROBLEMS[this.fault] : null, ends = w ? outcome(w, this.goal) : ''; bad.hidden = !cast.includes('mistake'); good.hidden = !cast.includes('fix'); bad.classList.toggle('one', true); good.classList.toggle('one', cast.length === 1); this.cut.hidden = s !== 'both'; this.now.hidden = false;
    if (p) fill(bad, p.title, ends ? h('small', null, ends) : null); fill(good, 'Doing it right'); if (s === 'mistake') this.app.body.setWho('mistake'); else if (s === 'fix') this.app.body.setWho('fix'); this.app.size(); this.changed();
  }
  private applyAids() { for (const a of Object.values(this.app.stage.aids)) Object.assign(a.show, settings.aids); this.changed(); }
  private moved = true; private changed() { this.moved = true; this.app.changed(); }

  frame(dt: number) {
    if (!this.best || !this.rb || !this.advice) return false;
    if (this.playing) { if (this.rest > 0) { this.rest -= dt; } else { const old = this.f; this.f += dt * 120 * this.rate; if (settings.stops) { const s = this.steps().find((x) => x > old + 0.01 && x <= this.f); if (s !== undefined) { this.f = s; this.rest = 1.8; } } if (this.f >= this.to) { this.f = this.from; } this.moved = true; } }
    if (!this.moved && !this.app.turned) return false; this.moved = this.app.turned = false; const { stage, body, world, rig } = this.app, frames = stage.cast.map((r) => (r === 'fix' ? this.f : this.match(this.f))), eyes = rig.angle === 'eyes';
    stage.show(frames); const n = stage.cast.length === 2 && !stage.ghost ? 2 : 1; for (let i = 0; i < n; i++) rig.aim(world.views[i], stage.paths[i]!.read(frames[i]), stage.skier(i)); for (const r of stage.cast) stage.people[r].hideHead(eyes);
    const who = body.who === 'mistake' && this.rw ? 'mistake' : 'fix', mine = who === 'fix', slot = stage.cast.indexOf(who), g = this.match(this.f); if (slot >= 0) { const p = stage.people[who]; body.update({ reader: mine ? this.rb : this.rw!, frame: mine ? this.f : g, bones: p.bones, scale: p.size, total: this.app.total, other: this.rw ? { reader: mine ? this.rw : this.rb, frame: mine ? g : this.f } : null }, this.f, this.playing && this.rest <= 0); }
    else { const p = stage.people[who]; stage.poseOnly(who, mine ? this.best : this.wrong!, mine ? this.f : g); body.update({ reader: mine ? this.rb : this.rw!, frame: mine ? this.f : g, bones: p.bones, scale: p.size, total: this.app.total, other: null }, this.f, this.playing); }
    this.say(); this.drawTrack(); const [a, b] = this.window; if (document.activeElement !== this.range || this.playing) this.range.value = String(Math.round((1000 * (this.f - a)) / (b - a))); this.clock.textContent = `${when((this.f - this.advice.zero) / 120)}, ${Math.round(this.rb.v('speed', this.f) * 3.6)} km/h`; return this.playing;
  }
  /** Step frames, including the same steps in the other turns of a whole run. */
  private steps() { return this.advice!.steps.map((s) => s.frame); }
  /** The step being done now. In other turns of the run it is found by how far through the turn we are. */
  private current(): { step: Step; flip: boolean } | null {
    const A = this.advice!, list = A.steps; if (!list.length) return null; let f = this.f, flip = false;
    if (A.ends === 'start of the turn' && (f < A.focus.from || f > A.focus.to)) { const c = this.cycles.find((x) => f >= x.from && f < x.to), own = this.cycles.find((x) => x.from === A.zero); if (!c || !own) return null; f = own.from + ((f - c.from) / (c.to - c.from)) * (own.to - own.from); flip = c.side !== own.side; }
    let out: Step | null = null; for (const s of list) if (s.frame <= f + 2) out = s; return out ? { step: out, flip } : null;
  }
  private say() {
    const c = this.current(), key = c ? c.step.id + c.flip : ''; if (key === this.step && this.now.childElementCount) return; this.step = key; this.now.hidden = !c; if (c) { const t = (s: string) => (c.flip ? swap(s) : s); fill(this.now, h('b', null, c.step.title), h('span', null, t(c.step.say)), c.step.work.length ? h('i', null, c.step.work.slice(0, 3).map((w) => h('u', null, `${t(w.name)} ${pct(w.level)}`))) : null); }
    for (const [id, e] of this.stepRows) { const on = c?.step.id === id; if (on) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current'); }
  }
  play(on: boolean) { this.playing = on; this.rest = 0; fill(this.playButton, svg(on ? ICON.pause : ICON.play)); this.playButton.setAttribute('aria-label', on ? 'Pause' : 'Play'); this.changed(); }
  seek(f: number) { if (!this.best) return; this.f = Math.min(this.best.frames - 2, Math.max(0, f)); this.rest = 0; this.changed(); }
  private jump(by: number) { const s = this.steps(); this.play(false); const next = by > 0 ? s.find((x) => x > this.f + 1) ?? s[0] : [...s].reverse().find((x) => x < this.f - 1) ?? s[s.length - 1]; if (next !== undefined) this.seek(next); }
  key(e: KeyboardEvent, down: boolean) {
    if (!down) return false; const k = e.code; if (k === 'Space') { if (!e.repeat) this.play(!this.playing); return true; } if (k === 'ArrowLeft' || k === 'ArrowRight') { this.play(false); this.seek(this.f + (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 12 : 2)); return true; } if (k === 'ArrowUp' || k === 'ArrowDown') { this.jump(k === 'ArrowUp' ? -1 : 1); return true; } return false;
  }
  /** The push from the snow over time, with a tick for every step. */
  private drawTrack() {
    if (!this.rb || !this.advice) return; const { g, w, h: H } = fit(this.track); if (!w) return; const [a, b] = this.window, X = (f: number) => ((f - a) / (b - a)) * w, n = Math.round(w / 2), top = 3, Y = (v: number) => H - 3 - (Math.min(top, v) / top) * (H - 8), load = (r: Reader, f: number) => (r.v('contact', f) > 0.5 ? r.v('load', f) : 0);
    g.fillStyle = ink('raise'); g.fillRect(X(this.advice.focus.from), 0, X(this.advice.focus.to) - X(this.advice.focus.from), H); g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= n; i++) g.lineTo((i / n) * w, Y(load(this.rb, a + ((b - a) * i) / n))); g.lineTo(w, H); g.fillStyle = ink('line'); g.fill();
    if (this.rw) { g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo((i / n) * w, Y(load(this.rw, this.match(a + ((b - a) * i) / n)))); g.strokeStyle = ink('plot-bad'); g.lineWidth = 1.5; g.stroke(); }
    g.fillStyle = ink('plot-good'); for (const s of this.advice.steps) { g.beginPath(); g.arc(X(s.frame), 6, 4, 0, 7); g.fill(); } g.fillStyle = ink('ink'); g.fillRect(X(this.f) - 1, 0, 2, H);
  }

  private work(w: Work) { return h('span', null, h('i', null, pct(w.level)), h('span', null, `${w.name}: ${w.does}`)); }
  private drawCoach() {
    const A = this.advice, p = this.fault ? PROBLEMS[this.fault] : null, box = h('textarea', { id: 'said', placeholder: 'My legs burn and I get thrown back in the bumps', rows: '2' }), said = h('div', { class: 'said' }); this.stepRows.clear();
    const look = () => { const t = box.value.trim(); if (!t) return; const hits = find(t, this.allowed, this.topic.first).slice(0, 3); fill(said, hits.length ? h('div', { class: 'rows' }, hits.map((id) => button(['', h('span', null, PROBLEMS[id].title, h('small', null, PROBLEMS[id].wrong)), ''], () => this.pickFault(id)))) : h('p', { class: 'note' }, 'No mistake matches those words. Try naming what your legs, hips or skis do.'), coachReady() ? button('Ask Claude about this', () => this.askClaude(t), { class: 'main' }) : null); if (hits.length) this.pickFault(hits[0]); };
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); look(); } }); box.value = this.said; box.addEventListener('input', () => (this.said = box.value)); if (this.said && this.answer) fill(said, h('div', { class: 'answer' }, this.answer));
    const order = this.topic.first.concat(this.app.engine.schema.faults.map((f) => f.id).filter((id) => this.allowed(id) && !this.topic.first.includes(id)));
    const items: [string, string][] = [['', 'None, show only the right way'], ...order.map((id): [string, string] => [id, PROBLEMS[id].title])], air = !!this.goal.spin || this.goal.skill === 'jump';
    fill(this.coach, h('section', { class: 'pad' }, h('div', { class: 'ask' }, h('label', { htmlFor: 'said', class: 'label', style: 'grid-column:1/-1' }, 'What went wrong today?'), box, button('Find it', look, { class: 'main' })), said,
      h('div', { class: 'two' }, select('topic', 'Skiing', TOPICS.map((t): [string, string] => [t.id, t.name]), this.topic.id, (v) => void this.pickTopic(v)), select('fault', 'Mistake', items, this.fault ?? '', (v) => this.pickFault(v || null)))),
      p ? h('section', { class: 'pad' }, h('h2', null, p.title), h('p', null, p.wrong), h('p', null, p.why), this.wrong && outcome(this.wrong, this.goal) ? h('p', { class: 'wrong' }, h('b', null, 'Here it ends badly. '), `${outcome(this.wrong, this.goal)}.`) : null, h('p', { class: 'cue' }, p.cue), slider({ id: 'severity', name: 'How strong the mistake is', min: 0.3, max: 1.5, step: 0.1, value: this.severity, show: (v) => (v < 0.6 ? 'slight' : v < 1.1 ? 'clear' : 'extreme'), change: (v) => { this.severity = v; void this.solve(true); } }), h('details', null, h('summary', null, 'How to practise it'), h('div', { class: 'in' }, h('p', null, p.drill)))) : h('section', { class: 'pad' }, h('h2', null, this.topic.name), h('p', null, this.topic.aim)),
      !A ? h('section', { class: 'pad' }, h('p', { class: 'note' }, 'Working out the run on this slope.')) : [
        A.compare.length ? h('section', { class: 'pad' }, h('table', { class: 'cmp' }, h('thead', null, h('tr', null, h('th', null, 'What changes'), h('th', { style: 'text-align:right' }, 'Mistake'), h('th', { style: 'text-align:right' }, 'Right'))), h('tbody', null, A.compare.map((c) => h('tr', null, h('th', { scope: 'row' }, c.name, h('small', null, c.note)), h('td', { class: 'wrong' }, c.wrong), h('td', { class: 'fix' }, c.best)))))) : null,
        A.steps.length ? h('section', { class: 'pad' }, h('h2', null, 'Step by step'), h('p', { class: 'note' }, `Times count from the ${A.ends}. Tap a step to go there.`), h('ol', { class: 'steps' }, A.steps.map((s) => { const b = button([h('span', { class: 't' }, when(s.at)), h('span', null, h('b', null, s.title), h('em', null, ` ${s.part}`)), h('p', null, s.say), s.work.length ? h('span', { class: 'use' }, s.work.map((w) => this.work(w))) : null], () => { this.play(false); this.seek(s.frame); }); this.stepRows.set(s.id, b); return h('li', null, b); }))) : null,
        h('section', { class: 'pad' }, h('h2', null, 'The plan for this slope'), this.plan(A), h('p', null, A.terrain), slider({ id: 'pace', name: air ? 'How bold' : 'How fast you want to go', min: 0, max: 1, step: 0.1, value: this.pace, show: (v) => (v < 0.25 ? 'careful' : v < 0.55 ? 'steady' : v < 0.85 ? 'quick' : 'flat out'), change: (v) => { this.pace = v; void this.solve(); } })),
        A.muscles.more.length || A.muscles.less.length ? h('section', { class: 'pad' }, h('h2', null, 'Muscles over the whole run'), A.muscles.more.length ? h('p', null, h('b', null, 'Use more: '), A.muscles.more.map((w) => `${w.name.toLowerCase()} (+${Math.round(w.level * 100)} points)`).join(', '), '.') : null, A.muscles.less.length ? h('p', null, h('b', null, 'Let go of: '), A.muscles.less.map((w) => `${w.name.toLowerCase()} (−${Math.round(-w.level * 100)} points)`).join(', '), '.') : null) : null,
      ]); this.step = '-';
  }
  private said = '';
  private plan(A: Advice) { return h('dl', { class: 'facts' }, A.plan.map((x) => { const o = this.was.find((y) => y.id === x.id), moved = o && o.text !== x.text; return h('div', null, h('dt', null, x.name), h('dd', { class: moved ? 'up' : '', 'data-was': moved ? `was ${o.text}` : undefined }, x.text, x.note ? h('small', null, x.note) : null)); })); }
  private pickFault(id: string | null) { if (id && !this.allowed(id)) { const t = TOPICS.find((x) => x.first.includes(id)); if (t) return void this.pickTopic(t.id, id); } this.fault = id; if (!id) this.show = 'fix'; else if (this.show === 'fix') this.show = 'both'; void this.solve(!!this.best); }
  private async askClaude(text: string) {
    this.asking?.abort(); const c = (this.asking = new AbortController()); this.answer = ''; this.said = text; const out = this.coach.querySelector('.said')!, box = h('div', { class: 'answer', 'aria-live': 'polite' }, 'Thinking about it.'); fill(out, box, button('Stop', () => c.abort()));
    try { const r = await askCoach(text, { topic: this.topic, spec: this.app.spec, hill: this.app.hill.name, allowed: TOPICS, advice: this.advice }, c.signal, (t) => (box.textContent = t)); this.answer = r.text; box.textContent = r.text; fill(out, box); if (r.fault || r.topic) { if (r.topic && r.topic !== this.topic.id) await this.pickTopic(r.topic, r.fault ?? undefined); else if (r.fault) this.pickFault(r.fault); } } catch (e) { fill(out, h('p', { class: 'note' }, c.signal.aborted ? 'Stopped.' : `Claude could not answer: ${(e as Error).message}`)); }
  }

  /** Sliders that reshape the slope. The coaching is worked out again after each change. */
  private drawSlope() {
    const s = { ...DEFAULT_SPEC, ...this.app.hill.spec }, apply = (key: string, v: number) => { const spec = { ...DEFAULT_SPEC, ...this.app.hill.spec, [key]: v }; if (key === 'treeSpacing' && v < 3) spec.treeSpacing = 0; const hill: Hill = { ...this.app.hill, spec }; if (key === 'treeSpacing' && hill.trees) hill.trees = undefined; if (this.app.hill.name && !this.app.hill.name.endsWith('(changed)')) hill.name = `${this.app.hill.name} (changed)`; void this.app.setHill(hill); };
    fill(this.slope, h('section', { class: 'pad' }, h('p', { class: 'note' }, 'Change the slope and the run, the timing and the advice are worked out again.'), !s.mogulHeight && this.app.spec.mogulHeight ? h('p', { class: 'note' }, `The bumps in this slope measure about ${Math.round(this.app.spec.mogulHeight * 100)} cm. The mogul slider adds more on top of them.`) : null, h('button', { type: 'button', on: { click: () => (this.app.root.querySelector('.place') as HTMLElement).click() } }, 'Choose another slope')), SLIDERS.map((g) => { const items = g.items.filter((i) => !i.when || i.when(s)); return h('section', { class: 'pad' }, h('h3', null, g.title), items.map((i) => slider({ id: `h-${i.key}`, name: i.name, min: i.min, max: i.max, step: i.step, value: s[i.key] ?? 0, show: i.show, change: (v) => apply(i.key, v) }))); }));
  }
}
