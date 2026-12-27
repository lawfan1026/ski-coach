import './style.css';
import { App } from './app';
import { openCoach } from './ask';
import { Build } from './modes/build';
import { Learn } from './modes/learn';
import { Ride } from './modes/ride';
import { Video } from './modes/video';
import { hillFromText, hillToText } from './store';
import { h, fill } from './ui/dom';

/** What a newer version of a published page puts back when it takes over: the slope and the lesson. */
interface Kept { slope?: string; level?: string; mode?: string; topic?: string; fault?: string | null }

async function start(was: Kept = {}) {
  const root = document.getElementById('app')!, app = new App(root), q = new URLSearchParams(location.search), word = h('p', null, 'Starting'), bar = h('i'), load = h('div', { class: 'load' }, h('h2', null, 'Ski coach'), h('div', { class: 'bar' }, bar), word); app.view.append(load);
  // Lets the first words appear before the heavy work begins.
  const say = (text: string, part: number) => { word.textContent = text; bar.style.width = `${part * 100}%`; }; await new Promise((r) => setTimeout(r, 30));
  void openCoach(); try { await app.start((a) => [new Learn(a), new Ride(a), new Build(a), new Video(a)], { place: q.get('place') ?? 'kaleidoscope' }, say); await back(app, was); load.remove(); (window as any).ski = app; }
  catch (e) { console.error(e); fill(load, h('h2', null, 'This computer could not draw the slope'), h('p', null, 'It needs a browser with WebGPU or WebGL 2 and hardware acceleration switched on. Chrome and Edge work best.'), h('p', { class: 'note' }, String((e as Error)?.message ?? e))); }
}
async function back(app: App, was: Kept) {
  const learn = app.modes[0] as Learn, hot = (window as any).claude?.hot;
  if (was.slope) try { const s = hillFromText(was.slope); await app.setHill(s.hill, { weather: s.weather, level: was.level, quiet: true }); await learn.open(was.topic, was.fault); if (was.mode && was.mode !== 'learn') await app.go(was.mode); } catch (e) { console.warn('The earlier slope could not be opened again.', e); }
  hot?.snapshot?.((): Kept => ({ slope: hillToText({ id: 'kept', hill: app.hill, weather: app.world.weather }), level: app.level, mode: app.mode.id, ...learn.lesson }));
}
const hot = (window as any).claude?.hot;
if (hot?.ready) hot.ready((d: Kept) => void start(d ?? {})); else void start(hot?.data ?? {});
