// Choosing a slope: named runs on real mountains, ready-made ones, and your own.
import type { App } from '../app';
import { PLACES } from '../hills';
import { openPlace, realHill } from '../places';
import { Region } from '../scene/mountains';
import { saved } from '../store';
import { button, choice, fill, h, sign } from './dom';
import { dialog } from './dialog';

const MOUNTAINS: [string, string][] = [['whistler', 'Whistler Blackcomb'], ['grouse', 'Grouse']], NAMES: Record<string, string> = { green: 'easy', blue: 'more difficult', black: 'most difficult', double: 'experts only' };
let mountain = 'whistler';
export function openHills(app: App) {
  const list = h('div', { class: 'rows scroll' }), find = h('input', { type: 'text', placeholder: 'Type a run, such as Dave Murray', 'aria-label': 'Find a run by name' }), note = h('p', { class: 'note' }), open = async (work: () => Promise<void>) => { d.close(); app.challenge = undefined; try { await work(); } catch (e) { app.busy(`This slope could not be opened. ${(e as Error).message}`, 0); } };
  const show = async () => {
    const r = await Region.open(mountain), t = find.value.trim().toLowerCase(), hits = r.file.runs.filter((x) => x.n.toLowerCase().includes(t)).sort((a, b) => a.n.localeCompare(b.n)), star = ['Kaleidoscope', 'Boomer Bowl']; hits.sort((a, b) => +star.includes(b.n) - +star.includes(a.n));
    fill(list, hits.map((x) => button([sign(x.d), h('span', null, x.n, h('small', null, `${NAMES[x.d] ?? 'not graded'}${x.g === 'mogul' ? ', bumps' : ''}, ${Math.round(x.drop)} m drop`)), h('small', null, `${Math.round(r.steepest(x).pitch)}°`)], () => open(async () => { const p = PLACES.find((q) => q.run?.[0] === mountain && q.run[1] === x.n); await app.setHill(p ? await openPlace(p.id) : await realHill(r, x), { level: x.d }); }))));
    note.textContent = hits.length ? `${hits.length === 1 ? 'One run' : `${hits.length} runs`}. The degrees are the steepest stretch, measured from public height maps.` : 'No run with that name here. Try the other mountain.';
  };
  find.addEventListener('input', show);
  const mine = saved.length ? h('section', { class: 'pad' }, h('h3', null, 'Your slopes'), h('div', { class: 'rows' }, saved.map((s) => button([sign('own'), h('span', null, s.hill.name, s.challenge ? h('small', null, `Challenge: ${s.challenge.note || s.challenge.topic}`) : null), ''], () => open(() => { app.challenge = s.challenge; return app.setHill(s.hill, { level: 'own', weather: s.weather }); }))))) : null;
  const d = dialog('Choose a slope', ...[h('section', { class: 'pad' }, h('h3', null, 'Real runs'), choice('Mountain', MOUNTAINS, mountain, (m) => { mountain = m; show(); }, 'full'), find, list, note), mine, h('section', { class: 'pad' }, h('h3', null, 'Made for practice'), h('div', { class: 'rows' }, PLACES.filter((p) => !p.run).map((p) => button([sign(p.level), h('span', null, p.name, h('small', null, p.about)), ''], () => open(async () => app.setHill(await openPlace(p.id), { level: p.level, weather: p.weather }))))))].filter((x): x is HTMLElement => !!x)); show();
}
