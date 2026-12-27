// Opens slopes: ready-made ones, and named runs cut from the real mountains.
import { DEFAULT_SPEC, type Hill } from './engine';
import { PLACES } from './hills';
import { Region, type NamedRun } from './scene/mountains';
import { Stage } from './scene/stage';

/** Turns a ready-made place into a hill, reading the real ground when it has one. */
export async function openPlace(id: string): Promise<Hill> {
  const p = PLACES.find((q) => q.id === id) ?? PLACES[0];
  if (p.run) { const r = await Region.open(p.run[0]), h = await realHill(r, r.file.runs.find((x) => x.n === p.run![1])!); h.spec = { ...h.spec, ...p.spec }; return h; }
  return { name: p.name, spec: { ...DEFAULT_SPEC, ...p.spec }, about: p.about };
}
export async function realHill(region: Region, run: NamedRun): Promise<Hill> {
  const h = region.hill(run), firm = run.d === 'double' ? 0.6 : 0.55; h.spec = { ...DEFAULT_SPEC, ...h.spec, hardness: firm };
  if (run.g === 'mogul') h.spec.mogulHeight = 0.45; else if (run.g !== 'classic') Object.assign(h.spec, { crud: 0.2, roughness: 0.03 });
  h.natural = { pitch: h.spec.pitch, pitch2: h.spec.pitch2 };
  h.trees = await Stage.plant(h); return h;
}
