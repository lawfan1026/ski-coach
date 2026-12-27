// Builds the finished picture out of smaller ones drawn from slightly different places, a little of it new every time.
// Based on three's TAAU node (MIT), with a resolve step of its own: the original keeps thin lines by trusting old colours, which leaves specks behind a moving skier.
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
import { clipAABB, flickerReduction, sampleCurrentDepth } from 'three/addons/tsl/utils/TAAUtils.js';
import type * as THREE from 'three/webgpu';
import { ownCamera, sized } from './steps';
import { T } from './tsl';

/** Share of the finished colour that comes from the newest picture. More is livelier, less is smoother. */
const FRESH = 0.09;

/** Reads a picture between its points with a curve through 4 by 4 of them (Catmull-Rom, in 5 reads), so that a moving picture does not go soft a little more every time. */
const crisp = (map: any, uv: any) => {
  const size = T.vec2(map.size()), at = uv.mul(size), mid = at.sub(0.5).floor().add(0.5).toConst(), f = at.sub(mid).toConst();
  const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)), w = w1.add(w2).toConst();
  const a = mid.sub(1).div(size).toConst(), b = mid.add(w2.div(w)).div(size).toConst(), c = mid.add(2).div(size).toConst();
  const reads: [any, any][] = [[T.vec2(b.x, a.y), w.x.mul(w0.y)], [T.vec2(a.x, b.y), w0.x.mul(w.y)], [b, w.x.mul(w.y)], [T.vec2(c.x, b.y), w3.x.mul(w.y)], [T.vec2(b.x, c.y), w.x.mul(w3.y)]];
  let sum: any = T.vec4(0), all: any = T.float(0); for (const [p, k] of reads) { sum = sum.add(map.sample(p).mul(k)); all = all.add(k); } return sum.div(all).max(0);
};

class Upscale extends (TAAUNode as any) {
  setup(builder: any) {
    const out = super.setup(builder), me = this as any, small = me.beautyNode, old = me._historyTextureNode, lens = me._cameraNearFar;
    const away = (depth: any) => T.perspectiveDepthToViewZ(depth, lens.x, lens.y).negate();
    me._resolveMaterial.fragmentNode = T.Fn(() => {
      const uv = T.uv(), size = T.vec2(small.size()), at = uv.mul(size), near = at.sub(T.vec2(0.5).add(me._jitterOffset)).round(), tap = T.ivec2(near);
      const depth = sampleCurrentDepth(me.depthNode, near, lens) as any, here = away(depth.get('closestDepth')), before = me._reprojection.getHistoryUV(uv, depth.get('closestPositionTexel')).toConst();
      // Something nearer stood here in the last picture, so what was kept shows that and not this.
      const uncovered = away(me._reprojection.getPreviousDepth(before, lens)).lessThan(here.mul(0.95).sub(0.1));
      const known = before.greaterThanEqual(0).all().and(before.lessThanEqual(1).all()).and(uncovered.not()), zoom = known.select(T.vec2(old.size()).div(size).clamp(1, 1.99), T.vec2(1)).toConst();
      const sum = T.vec4(0).toVar(), weight = T.float(0).toVar(), m1 = T.vec4(0).toVar(), m2 = T.vec4(0).toVar(), low = T.vec4(1e4).toVar(), high = T.vec4(0).toVar(), middle = T.vec4(0).toVar();
      for (const y of [-1, 0, 1]) for (const x of [-1, 0, 1]) {
        const p = tap.add(T.ivec2(x, y)), c = T.safeHalfFloat(small.load(p.clamp(T.ivec2(0), T.ivec2(size).sub(1)))).toConst(), d = at.sub(T.vec2(p).add(0.5).add(me._jitterOffset)).mul(zoom), d2 = d.dot(d).toConst(), t = d2.mul(0.25).oneMinus().max(0), w = d2.oneMinus().mul(t.mul(t)).mul(t).toConst();
        sum.addAssign(c.mul(w)); weight.addAssign(w); m1.addAssign(c); m2.addAssign(c.mul(c)); low.assign(low.min(c)); high.assign(high.max(c)); if (!x && !y) middle.assign(c);
      }
      const hit = weight.greaterThan(1e-5), fresh = hit.select(sum.div(weight.max(1e-5)).clamp(low, high), middle).toConst();
      // Old colours may not stray far from what is around this point now.
      const mean = m1.div(9).toConst(), spread = m2.div(9).sub(mean.mul(mean)).max(0).sqrt().mul(1.1), from = mean.sub(spread).toConst(), to = mean.add(spread).toConst();
      const kept = clipAABB(mean, T.safeHalfFloat(crisp(old, before)), from, to);
      return flickerReduction(fresh, kept, known.select(hit.select(weight.mul(zoom.x).mul(zoom.y), 0).mul(FRESH).clamp(0.004, 1), 1));
    })();
    return out;
  }
}
/** `full` is the size of the finished picture. */
export const upscale = (color: any, depth: any, velocity: any, camera: THREE.Camera, full: () => [number, number]) => ownCamera(sized(new (Upscale as any)(T.convertToTexture(color), depth, velocity, camera), full)) as any;
