import * as THREE from 'three/webgpu';
import { Engine, DEFAULT_BODY, DEFAULT_GEAR, type Goal, type Hill, SKILLS } from './engine';
import { World } from './scene/world';
import { Stage } from './scene/stage';
import { Region } from './scene/mountains';
document.body.style.cssText = 'margin:0;background:#223';
const canvas = document.createElement('canvas'); document.body.append(canvas); canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
const q = new URLSearchParams(location.search), t0 = performance.now(), log = (s: string) => console.log(((performance.now() - t0) / 1000).toFixed(1) + 's ' + s);
const world = await World.create(canvas, (q.get('q') as any) ?? 'medium'), e = await Engine.create(), stage = new Stage(world, e); log(world.backend);
const spec = JSON.parse(q.get('spec') ?? '{"pitch":18,"pitch2":18,"length":120}'); let hill: Hill = { name: 't', spec };
if (q.get('run')) { const [reg, name] = q.get('run')!.split(':'), r = await Region.open(reg); hill = r.hill(r.file.runs.find((x) => x.n === name)!); Object.assign(hill.spec, spec); hill.trees = await Stage.plant(hill); log(JSON.stringify(hill.spec) + JSON.stringify(hill.place) + hill.about); }
await stage.setHill(hill); log('hill'); await stage.setSkiers(DEFAULT_BODY, DEFAULT_GEAR); e.setSkier(DEFAULT_BODY, DEFAULT_GEAR);
const goal: Goal = { skill: (q.get('skill') as any) ?? 'carve', pace: .5, spin: +(q.get('spin') ?? 0), boxTurn: +(q.get('box') ?? 0), switchStance: false }; void SKILLS;
if (q.get('search')) e.search(0, goal); else e.guess(0, goal); const run = e.run(0, goal); log('run ' + run.frames + ' ' + run.crash);
stage.setRuns(run, null, DEFAULT_GEAR); if (q.get('w')) { world.setWeather(q.get('w') as any); stage.setSnowfall(q.get('w') === 'storm'); }
(window as any).shot = async (o: { t: number; az: number; el: number; d: number; w: number; h: number; n?: number; up?: number }) => {
  const f = Math.min(run.frames - 2, Math.round(o.t * 120));
  world.resize(o.w, o.h, 1); stage.show([f, 0]); const s = stage.skiers[0];
  const c = world.views[0].camera, a = o.az * Math.PI / 180, el = o.el * Math.PI / 180, to = s.feet.clone().add(new THREE.Vector3(0, o.up ?? .8, 0));
  c.position.copy(to).add(new THREE.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el)).multiplyScalar(o.d)); c.position.y = Math.max(c.position.y, stage.land.height(c.position.x, -c.position.z) + 0.5); c.lookAt(to);
  let url = ''; const n = o.n ?? 4; for (let i = 0; i < n; i++) { world.render(1 / 60); url = i === n - 1 ? canvas.toDataURL('image/jpeg', .92) : ''; await new Promise((r) => requestAnimationFrame(r)); }
  log('shot'); return url;
};
(window as any).ready = true;
