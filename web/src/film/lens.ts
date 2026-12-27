// Shows part of a video frame: a plain picture, an unrolled 360 picture, or the two raw circles of a 360 camera.
export type Kind = 'flat' | 'sphere' | 'circles';
/**
 * What part of the frame is shown. For a plain video `x`, `y` is the middle and `size` the height, as shares of
 * the frame. For a 360 video `x` is the turn to the right, `y` the tilt up, `size` the height of the view and
 * `roll` how far the view is tipped over, in radians.
 */
export interface View { x: number; y: number; size: number; roll?: number }
export type Spot = [number, number];
// Wide 360 views use the projection that keeps small shapes true, so a body near the camera is not stretched.
const basis = (v: View) => { const cy = Math.cos(v.x), sy = Math.sin(v.x), cp = Math.cos(v.y), sp = Math.sin(v.y), r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp], c = Math.cos(v.roll ?? 0), s = Math.sin(v.roll ?? 0); return { f: [sy * cp, sp, cy * cp], r: r.map((x, i) => x * c + u[i] * s), u: u.map((x, i) => x * c - r[i] * s) }; };

/** From a place in the shown picture (0 to 1, from the top left) to a place in the frame or a direction. */
export function outOf(v: View, kind: Kind, shown: number, frame: number, [a, b]: Spot): Spot {
  if (kind === 'flat') return [v.x + ((a - 0.5) * v.size * shown) / frame, v.y + (b - 0.5) * v.size];
  const { f, r, u } = basis(v), t = 2 * Math.tan(v.size / 4), p = (a * 2 - 1) * t * shown, q = (1 - b * 2) * t, k = p * p + q * q, d = f.map((x, i) => ((4 - k) * x + 4 * p * r[i] + 4 * q * u[i]) / (4 + k)); return [Math.atan2(d[0], d[2]), Math.asin(Math.max(-1, Math.min(1, d[1])))];
}
/** The other way round. Null when it lies behind the view. */
export function into(v: View, kind: Kind, shown: number, frame: number, [a, b]: Spot): Spot | null {
  if (kind === 'flat') return [0.5 + ((a - v.x) * frame) / (v.size * shown), 0.5 + (b - v.y) / v.size];
  const { f, r, u } = basis(v), d = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], dot = (q: number[]) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2], z = 1 + dot(f), t = 2 * Math.tan(v.size / 4); return z < 0.12 ? null : [0.5 + dot(r) / z / t / shown, 0.5 - dot(u) / z / t];
}
export const whole = (kind: Kind): View => (kind === 'flat' ? { x: 0.5, y: 0.5, size: 1 } : { x: Math.PI, y: -0.4, size: 2.2 });

const VERT = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float; uniform sampler2D film; uniform int kind; uniform vec4 view; uniform vec2 shape, box; uniform float reach; out vec4 o; const float PI = 3.14159265;
vec3 circle(vec3 d, float at) { float r = acos(clamp(d.z, -1.0, 1.0)) / reach, a = atan(d.y, d.x); return texture(film, vec2(at + r * cos(a) * 0.5, 0.5 - r * sin(a))).rgb; }
void main() {
  vec2 s = vec2(gl_FragCoord.x / box.x, 1.0 - gl_FragCoord.y / box.y); vec3 c;
  if (kind == 0) { vec2 u = view.xy + (s - 0.5) * view.z * vec2(shape.x / shape.y, 1.0); bool on = all(greaterThanEqual(u, vec2(0.0))) && all(lessThanEqual(u, vec2(1.0))); c = on ? texture(film, u).rgb : vec3(0.04, 0.07, 0.06); }
  else {
    float cy = cos(view.x), sy = sin(view.x), cp = cos(view.y), sp = sin(view.y), t = 2.0 * tan(view.z * 0.25); vec2 q = vec2((s.x * 2.0 - 1.0) * shape.x, 1.0 - s.y * 2.0) * t; q = mat2(cos(view.w), sin(view.w), -sin(view.w), cos(view.w)) * q; float k = dot(q, q); vec3 d = ((4.0 - k) * vec3(sy * cp, sp, cy * cp) + 4.0 * q.x * vec3(cy, 0.0, -sy) + 4.0 * q.y * vec3(-sy * sp, cp, -cy * sp)) / (4.0 + k);
    if (kind == 1) c = textureLod(film, vec2(atan(d.x, d.z) / (2.0 * PI) + 0.5, 0.5 - asin(d.y) / PI), 0.0).rgb;
    else c = mix(circle(vec3(-d.x, d.y, -d.z), 0.25), circle(d, 0.75), smoothstep(-0.05, 0.05, d.z));
  }
  o = vec4(c, 1.0);
}`;

export class Lens {
  readonly canvas = document.createElement('canvas'); private g: WebGL2RenderingContext; private at: Record<string, WebGLUniformLocation | null> = {};
  kind: Kind = 'flat'; /** Width over height of the video frame. */ frame = 16 / 9;
  constructor() {
    const g = this.canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false }); if (!g) throw new Error('This browser cannot show video in 3D.'); this.g = g; const p = g.createProgram()!;
    for (const [t, s] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, FRAG]] as const) { const o = g.createShader(t)!; g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o) ?? 'shader'); g.attachShader(p, o); }
    g.linkProgram(p); g.useProgram(p); for (const n of ['kind', 'view', 'shape', 'box', 'reach']) this.at[n] = g.getUniformLocation(p, n); g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.bindVertexArray(g.createVertexArray());
  }
  /** Takes in the current picture of the video. */
  load(from: TexImageSource) { const g = this.g; g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, from); }
  draw(v: View, w: number, h: number) {
    const g = this.g, c = this.canvas; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } g.viewport(0, 0, w, h); g.uniform1i(this.at.kind, { flat: 0, sphere: 1, circles: 2 }[this.kind]); g.uniform4f(this.at.view, v.x, v.y, v.size, v.roll ?? 0); g.uniform2f(this.at.shape, w / h, this.frame); g.uniform2f(this.at.box, w, h); g.uniform1f(this.at.reach, (200 * Math.PI) / 180); g.drawArrays(g.TRIANGLES, 0, 3);
  }
}
/** Tells the three kinds of video apart: 360 pictures are twice as wide as high, and raw ones have black corners. */
export function kindOf(from: HTMLVideoElement): Kind {
  const w = from.videoWidth, h = from.videoHeight; if (Math.abs(w / h - 2) > 0.02) return 'flat'; const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(from, 0, 0, 64, 32); const at = (x: number, y: number) => { const p = g.getImageData(x, y, 2, 2).data; return p.reduce((s, v, i) => s + (i % 4 < 3 ? v : 0), 0) / 12; };
  return [at(0, 0), at(31, 0), at(62, 0), at(0, 30), at(31, 30), at(62, 30)].every((v) => v < 26) ? 'circles' : 'sphere';
}
