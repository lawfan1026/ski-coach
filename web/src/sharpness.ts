// How finely to draw. The finished picture always has every point of the screen; what changes is how much of it is drawn fresh each time.
export type PictureSize = 'auto' | 'screen' | '4k';

/** Points in the finished picture for each point of the screen, each way. 2 is 4K on a full HD screen. */
export const fineness = (size: PictureSize, strong: boolean, across: number) => (size === 'screen' || (size === 'auto' && !strong) ? 1 : Math.min(2, Math.max(1, 3840 / across)));

const LOOK = 24, REST = 16;
/** Slower than this many milliseconds a picture and it is drawn less finely; faster than the other and more finely. In slow motion a sharp picture is worth more than a very smooth one. */
const SLOW = 45, FAST = 30;
/** Watches the time between pictures and picks the share of the finished size, each way, at which the scene is drawn. */
export class Sharpness {
  scale: number; private least: number; private most: number;
  private gaps: number[] = []; private skip = REST; private before = { scale: 0, gap: 0 }; private wait = 0; private patience = 6;
  constructor(scale: number, least = 0.5, most = 1) { this.least = least; this.most = most; this.scale = Math.min(most, Math.max(least, scale)); }
  /** The scene was just rebuilt or resized, so the next few pictures say nothing about speed. */
  settle() { this.gaps = []; this.skip = REST; }
  /** Takes the time since the last picture in milliseconds. True when the share changed. */
  took(gap: number): boolean {
    if (gap > 900) return false; // The page was out of sight.
    if (this.skip > 0) { this.skip--; return false; }
    this.gaps.push(gap); if (this.gaps.length < LOOK) return false;
    const mid = this.gaps.sort((a, b) => a - b)[LOOK >> 1], was = this.scale, b = this.before; this.gaps = []; if (this.wait > 0) this.wait--;
    if (b.scale > was && mid > b.gap * 0.93) { this.wait = 40; this.to(b.scale, 0); } // Fewer points did not help, so something else is slow. Keep them.
    else if (b.scale && b.scale < was && mid > SLOW) { this.wait = this.patience; this.patience = Math.min(60, this.patience * 2); this.to(b.scale, 0); } // One step too far.
    else if (mid > SLOW && !this.wait) this.to(was * Math.max(0.65, Math.min(0.9, Math.sqrt(38 / mid))), mid);
    else if (mid < FAST && !this.wait) this.to(was * Math.max(1.12, Math.min(1.6, Math.sqrt(FAST / mid))), mid);
    else this.before = { scale: 0, gap: 0 };
    return this.scale !== was;
  }
  private to(scale: number, gap: number) { const was = this.scale; this.scale = Math.min(this.most, Math.max(this.least, scale)); this.before = gap && this.scale !== was ? { scale: was, gap } : { scale: 0, gap: 0 }; if (this.scale !== was) this.settle(); }
}
