// Asks the background worker for runs. A new question replaces the one before it.
import SolveWorker from './worker?worker&inline';
import { wasmModule, type Num, type Run, type Setup } from './engine';
import type { Answer, Ask } from './worker';

export interface Solved { best: Run; wrong: Run | null; cost: number }
/** Thrown at a question that a newer one has replaced. */
export class Stale extends Error {}
export class Solver {
  private w?: Worker; private id = 0; private now?: { fail: (e: Error) => void };
  async ask(setup: Setup, faults: Ask['faults'], tech?: Num, progress?: (p: number) => void): Promise<Solved> {
    const id = ++this.id, module = await wasmModule(); if (id !== this.id) throw new Stale();
    // A search cannot be interrupted from outside, so a busy worker is dropped.
    if (this.now) { this.now.fail(new Stale()); this.now = undefined; this.w?.terminate(); this.w = undefined; } const w = (this.w ??= new SolveWorker());
    return new Promise<Solved>((ok, fail) => {
      const me = { fail }, done = () => { if (this.now === me) this.now = undefined; }; this.now = me; w.onerror = (e) => { done(); this.w = undefined; fail(new Error(e.message || 'The coach stopped working.')); };
      w.onmessage = (m: MessageEvent<Answer>) => { const a = m.data; if (a.id !== id) return; if ('progress' in a) progress?.(a.progress); else { done(); if ('error' in a) fail(new Error(a.error)); else ok(a); } }; w.postMessage({ id, module, setup, faults, tech } satisfies Ask);
    });
  }
}
