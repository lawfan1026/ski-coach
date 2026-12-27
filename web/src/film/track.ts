// Finds one skier in a clip and follows them from picture to picture. Runs in the browser; nothing is sent anywhere.
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { Lens, outOf, type Kind, type Spot, type View } from './lens';
import { PARTS, type Joints, type V3 } from './measure';

const AT = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], heel: [29, 30], toe: [31, 32] } as const;
/** Lines of the drawn skeleton, as pairs of tracker points. */
export const BONES: [number, number][] = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [31, 27], [28, 30], [30, 32], [32, 28]];
/** One studied picture: joints in metres, and where each tracker point lies in the frame. */
export interface Sample { t: number; joints: Joints; spots: Spot[]; sure: number[]; view: View }
export interface Track { from: number; step: number; samples: (Sample | null)[] }

let loading: Promise<PoseLandmarker> | undefined;
/** Loads the tracker. The files are large, so this happens only when a clip is studied. */
export function loadTracker(say: (part: number) => void): Promise<PoseLandmarker> {
  return (loading ??= (async () => {
    const at = (f: string) => new URL(`pose/${f}`, document.baseURI).href, { PoseLandmarker } = await import('@mediapipe/tasks-vision'), r = await fetch(at('pose.task')); if (!r.ok || !r.body) throw new Error(r.status === 404 ? 'The body tracker is missing. In your own copy, "npm run pose" installs it.' : `The body tracker did not load (${r.status}). Reload the page and try again.`);
    const size = +(r.headers.get('content-length') ?? 30.7e6), parts: Uint8Array[] = []; let got = 0; for (const s = r.body.getReader(); ; ) { const { done, value } = await s.read(); if (done) break; parts.push(value); got += value.length; say(Math.min(1, got / size)); } const model = new Uint8Array(got); let o = 0; for (const p of parts) { model.set(p, o); o += p.length; }
    const files = { wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') }, make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'IMAGE', numPoses: 4, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3 });
    try { return await make('GPU'); } catch { return make('CPU'); }
  })().catch((e) => { loading = undefined; throw e; }));
}

const SIDE = 640;
interface Found { spots: Spot[]; sure: number[]; world: { x: number; y: number; z: number }[]; box: [number, number, number, number]; coat: V3; /** Lean of the trunk in the picture, clockwise. */ tip: number }
export class Tracker {
  private lens = new Lens();
  constructor(private video: HTMLVideoElement, private kind: Kind) { this.lens.kind = kind; this.lens.frame = video.videoWidth / video.videoHeight; }
  private seek(t: number) { return new Promise<void>((ok, no) => { const v = this.video, stop = setTimeout(() => { v.removeEventListener('seeked', done); no(new Error('The video stopped answering.')); }, 15000), done = () => { clearTimeout(stop); ok(); }; v.addEventListener('seeked', done, { once: true }); v.currentTime = t; }); }
  /** Everyone in one part of the picture. */
  private people(pose: PoseLandmarker, view: View): Found[] {
    this.lens.draw(view, SIDE, SIDE); const c = document.createElement('canvas'); c.width = c.height = SIDE; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(this.lens.canvas, 0, 0); const r = pose.detect(c);
    const out = r.landmarks.map((l, i): Found => { const xs = l.map((p) => p.x), ys = l.map((p) => p.y), m = (k: number[], f: 'x' | 'y') => k.reduce((s, q) => s + l[q][f], 0) / k.length, cx = m([11, 12, 23, 24], 'x') * SIDE, cy = m([11, 12, 23, 24], 'y') * SIDE, w = 14, px = g.getImageData(Math.max(0, Math.min(SIDE - w, cx - w / 2)), Math.max(0, Math.min(SIDE - w, cy - w / 2)), w, w).data, coat: V3 = [0, 0, 0]; for (let q = 0; q < px.length; q += 4) for (let k = 0; k < 3; k++) coat[k] += px[q + k] / (w * w * 255); return { spots: l.map((p) => outOf(view, this.kind, 1, this.lens.frame, [p.x, p.y])), sure: l.map((p) => p.visibility ?? 1), tip: Math.atan2(m([11, 12], 'x') - m([23, 24], 'x'), m([23, 24], 'y') - m([11, 12], 'y')), world: r.worldLandmarks[i], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], coat }; });
    r.close(); return out.filter((f) => [11, 12, 23, 24].reduce((q, k) => q + f.sure[k], 0) > 2);
  }
  /** The next part to look at: the skier in the middle with room to move. */
  private around(f: Found, view: View): View {
    const [a, b, c, d] = f.box, side = Math.max(c - a, d - b) * 1.55, at = outOf(view, this.kind, 1, this.lens.frame, [(a + c) / 2, (b + d) / 2]);
    if (this.kind === 'flat') return { x: at[0], y: at[1], size: Math.min(1.4, Math.max(0.08, side * view.size)) };
    // A camera on a stick tips over with every turn. Keeping the body upright in the picture helps the tracker.
    return { x: at[0], y: at[1], size: Math.min(3.4, Math.max(0.25, 4 * Math.atan(side * Math.tan(view.size / 4)))), roll: (view.roll ?? 0) - f.tip * 0.8 };
  }
  /**
   * Studies the clip between two times. `tap` is where the skier was pointed out in the first picture;
   * without it the largest person is taken.
   */
  async study(from: number, to: number, rate: number, first: View, tap: Spot | null, say: (part: number) => void, stop: AbortSignal): Promise<Track> {
    const pose = await loadTracker((p) => say(p * 0.25)), step = 1 / rate, n = Math.max(2, Math.round((to - from) * rate) + 1), samples: (Sample | null)[] = []; let view = first, coat: V3 | null = null, lost = 0;
    for (let i = 0; i < n; i++) {
      if (stop.aborted) throw new DOMException('Stopped', 'AbortError'); const t = Math.min(this.video.duration - 0.02, from + i * step); await this.seek(t); this.lens.load(this.video); let best: Found | null = null;
      if (!coat) {
        // The skier may be small, so look closer and closer round the place that was tapped. In a 360 picture without a tap, look all round.
        const round = this.kind !== 'flat', tips = round ? [0, -0.8, 0.8, -1.6, 1.6] : [0], places: View[] = tap ? [1, 0.6, 0.35, 0.2].flatMap((k) => tips.map((q) => ({ x: tap[0], y: tap[1], size: first.size * k, roll: (first.roll ?? 0) + q }))) : round ? [0, 1, 2, 3, 4, 5].flatMap((k) => [0, 0.8].map((q) => ({ x: (k * Math.PI) / 3, y: -0.5, size: 2.4, roll: q }))) : [first]; let least = 1e9;
        for (const [k, v] of places.entries()) {
          for (const f of this.people(pose, v)) { const [a, b, c, d] = f.box, tall = Math.max(c - a, d - b), off = tap ? Math.hypot((a + c) / 2 - 0.5, (b + d) / 2 - 0.5) : 0, inside = !tap || (a - 0.05 < 0.5 && c + 0.05 > 0.5 && b - 0.05 < 0.5 && d + 0.05 > 0.5), cost = tap ? off : -tall; if (inside && cost < least) { least = cost; best = f; view = v; } }
          if (best && tap) break; say(0.25 + (0.05 * k) / places.length);
        }
        if (!best) throw new Error(tap ? 'No skier was found where you tapped. Try a moment where the whole body can be seen.' : 'No skier was found. Tap yourself in the picture and try again.'); coat = best.coat; const again = this.people(pose, (view = this.around(best, view))), near = again.sort((p, q) => Math.hypot((p.box[0] + p.box[2]) / 2 - 0.5, (p.box[1] + p.box[3]) / 2 - 0.5) - Math.hypot((q.box[0] + q.box[2]) / 2 - 0.5, (q.box[1] + q.box[3]) / 2 - 0.5))[0]; if (near) best = near;
      } else {
        // Someone skiing past must not take over: place, size and colour of the coat all have to fit.
        let least = 1.1; for (const f of this.people(pose, view)) { const [a, b, c, d] = f.box, cost = Math.hypot((a + c) / 2 - 0.5, (b + d) / 2 - 0.5) * 1.6 + Math.abs(Math.log(Math.max(c - a, d - b) * 1.55)) * 0.7 + Math.hypot(...f.coat.map((x, k) => x - coat![k])) * 1.1; if (cost < least) { least = cost; best = f; } }
      }
      if (best) { samples.push({ t, joints: joints(best.world), spots: best.spots, sure: best.sure, view }); view = this.around(best, view); lost = 0; coat = coat!.map((c, k) => c * 0.92 + best!.coat[k] * 0.08) as V3; }
      else { samples.push(null); view = { ...view, size: Math.min(this.kind === 'flat' ? 1.2 : 3, view.size * 1.12) }; if (++lost > rate * 1.2) { samples.length -= lost; break; } }
      say(0.25 + (0.75 * (i + 1)) / n);
    }
    return { from, step, samples };
  }
}
/** Tracker metres to our axes: y up, z toward the camera. */
function joints(w: { x: number; y: number; z: number }[]): Joints { const p = (k: number): V3 => [w[k].x, -w[k].y, -w[k].z]; return Object.fromEntries(PARTS.map((n) => [n, [p(AT[n][0]), p(AT[n][1])]])) as unknown as Joints; }

/** Joints and picture points at any time, evened out over neighbouring pictures. Null where the skier was lost. */
export function sampleAt(tr: Track, t: number, kind: Kind, r = 0.09): Sample | null {
  const c = (t - tr.from) / tr.step, reach = Math.ceil((2 * r) / tr.step); let W = 0, out: Sample | null = null, near = 1e9; const J = PARTS.map(() => [[0, 0, 0], [0, 0, 0]]), P: Spot[] = [], sure = new Array<number>(33).fill(0);
  for (let k = Math.max(0, Math.floor(c) - reach); k <= Math.min(tr.samples.length - 1, Math.ceil(c) + reach); k++) {
    const s = tr.samples[k]; if (!s) continue; const d = Math.abs(k - c) * tr.step, w = Math.exp((-0.5 * d * d) / (r * r)); PARTS.forEach((n, i) => { for (const q of [0, 1]) for (const a of [0, 1, 2]) J[i][q][a] += s.joints[n][q][a] * w; }); s.sure.forEach((x, i) => (sure[i] += x * w)); W += w; near = Math.min(near, d); if (!out || d < Math.abs(out.t - t)) out = s;
  }
  // Points in the picture move fast, so they are only blended between the two nearest samples.
  if (!out || near > 0.2) return null; const a = tr.samples[Math.max(0, Math.floor(c))], b = tr.samples[Math.min(tr.samples.length - 1, Math.floor(c) + 1)], f = Math.min(1, Math.max(0, c - Math.floor(c))), turn = (x: number, y: number) => (kind === 'flat' ? y - x : Math.atan2(Math.sin(y - x), Math.cos(y - x)));
  const mix = (x: Spot, y: Spot): Spot => [x[0] + turn(x[0], y[0]) * f, x[1] + (y[1] - x[1]) * f]; for (let i = 0; i < 33; i++) P.push(a && b ? mix(a.spots[i], b.spots[i]) : out.spots[i]); const v = a && b ? { x: a.view.x + turn(a.view.x, b.view.x) * f, y: a.view.y + (b.view.y - a.view.y) * f, size: a.view.size + (b.view.size - a.view.size) * f, roll: (a.view.roll ?? 0) + Math.atan2(Math.sin((b.view.roll ?? 0) - (a.view.roll ?? 0)), Math.cos((b.view.roll ?? 0) - (a.view.roll ?? 0))) * f } : out.view;
  return { t, joints: Object.fromEntries(PARTS.map((n, i) => [n, J[i].map((q) => q.map((x) => x / W))])) as unknown as Joints, spots: P, sure: sure.map((x) => x / W), view: v };
}
