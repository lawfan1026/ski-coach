// Works out techniques away from the page, so the picture never stutters.
import { Engine, type Setup, type Run, type Num } from './engine';

export interface Ask { id: number; module?: WebAssembly.Module; setup: Setup; faults: { id: string; severity: number }[]; tech?: Num }
export type Answer = { id: number; progress: number } | { id: number; best: Run; wrong: Run | null; cost: number } | { id: number; error: string };

let engine: Promise<Engine> | undefined, latest = 0;
const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = async (m: MessageEvent<Ask>) => {
  const q = m.data;
  latest = q.id;
  try {
    const e = await (engine ??= Engine.create(q.module));
    if (latest !== q.id) return;
    e.setHill(q.setup.hill);
    e.setSkier(q.setup.body, q.setup.gear);
    let cost = 0;
    if (q.tech) e.setTech(0, q.tech);
    else cost = e.search(0, q.setup.goal, (progress) => scope.postMessage({ id: q.id, progress }));
    const best = e.run(0, q.setup.goal);
    let wrong: Run | null = null;
    if (q.faults.length) {
      e.setTech(1, best.tech);
      for (const f of q.faults) e.applyFault(1, f.id, f.severity);
      wrong = e.run(1, q.setup.goal);
    }
    const parts = [best, wrong].flatMap((r) => (r ? [r.data.buffer, r.line.buffer, r.effort.buffer] : []));
    scope.postMessage({ id: q.id, best, wrong, cost }, parts);
  } catch (err) { scope.postMessage({ id: q.id, error: String(err) }); }
};
