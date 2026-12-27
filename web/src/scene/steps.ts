// Helpers for effect chains that draw more than one picture on the same canvas.
import type * as THREE from 'three/webgpu';

/**
 * Every step of an effect chain in three measures itself by the whole canvas. This runs one step as if the canvas were `size`,
 * so a picture that fills half the screen, or one drawn small to be scaled up, gets targets of exactly its own size.
 */
export function sized<N>(step: N, size: () => [number, number]): N {
  const s = step as any, run = s.updateBefore;
  s.updateBefore = function (frame: { renderer: THREE.Renderer }) {
    const r = frame.renderer, was = r.getDrawingBufferSize; r.getDrawingBufferSize = (to: THREE.Vector2) => to.set(...size());
    try { return run.call(this, frame); } finally { r.getDrawingBufferSize = was; }
  };
  return step;
}

/** Smooth edges come from nudging the camera a little every frame. In one chain three nudges only the first camera; this lets each picture nudge its own. */
export function ownCamera<N>(step: N): N {
  const s = step as any, setup = s.setup;
  s.setup = function (builder: any) { const c = builder.context.renderPipelineState; if (c) c.viewOffsetOwner = null; return setup.call(this, builder); };
  return step;
}
