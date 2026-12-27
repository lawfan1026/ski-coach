import './style.css';
import { App } from './app';
import { openCoach } from './ask';
import { Build } from './modes/build';
import { Learn } from './modes/learn';
import { Ride } from './modes/ride';
import { Video } from './modes/video';
import { h, fill } from './ui/dom';

async function start() {
  const root = document.getElementById('app')!, app = new App(root), q = new URLSearchParams(location.search), word = h('p', null, 'Starting'), bar = h('i'), load = h('div', { class: 'load' }, h('h2', null, 'Ski coach'), h('div', { class: 'bar' }, bar), word); app.view.append(load);
  // Lets the first words appear before the heavy work begins.
  const say = (text: string, part: number) => { word.textContent = text; bar.style.width = `${part * 100}%`; }; await new Promise((r) => setTimeout(r, 30));
  try { await openCoach(); await app.start((a) => [new Learn(a), new Ride(a), new Build(a), new Video(a)], { place: q.get('place') ?? 'kaleidoscope' }, say); load.remove(); (window as any).ski = app; }
  catch (e) { console.error(e); fill(load, h('h2', null, 'This computer could not draw the slope'), h('p', null, 'It needs a browser with WebGPU or WebGL 2 and hardware acceleration switched on. Chrome and Edge work best.'), h('p', { class: 'note' }, String((e as Error)?.message ?? e))); }
}
void start();
