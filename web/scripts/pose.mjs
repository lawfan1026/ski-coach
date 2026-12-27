// Puts the body tracker's files into public/pose, where the page loads them. Needed only for "Compare a clip".
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
const to = new URL('../public/pose/', import.meta.url), from = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url), have = (f) => stat(f).then(() => true, () => false);
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task';
await mkdir(to, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) await copyFile(new URL(f, from), new URL(f, to));
const model = new URL('pose.task', to);
if (!(await have(model))) {
  try { const r = await fetch(MODEL); if (!r.ok) throw new Error(`${r.status} ${r.statusText}`); await writeFile(model, Buffer.from(await r.arrayBuffer())); console.log('Body tracker installed.'); }
  catch (e) { console.warn(`The body tracker could not be downloaded (${e.message}). Everything else works; run "npm run pose" later to compare clips.`); }
}
