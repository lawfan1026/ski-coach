// The live muscle chart: the skier's own body without skin, coloured by how hard each muscle works.
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { bytes, loadJson, dataUrl } from '../scene/skier';

export type Layers = 'all' | 'outer' | 'inner';
export interface Pane { yaw: number; layers: Layers }
interface Pack { height: number; scale: number; count: number; position: string; normal: string; joints: string; weights: string; uv: string; index: string; bones: { name: string; p: number[]; x: number[]; y: number[]; z: number[] }[] }

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec4 joint; layout(location=3) in vec4 weight; layout(location=4) in vec2 uv;
uniform mat4 bones[16]; uniform mat4 view; uniform mat3 turn; uniform float big;
out vec2 at; out vec3 n;
void main() {
  mat4 m = bones[int(joint.x)] * weight.x + bones[int(joint.y)] * weight.y + bones[int(joint.z)] * weight.z + bones[int(joint.w)] * weight.w;
  vec3 p = position * big; p.z += 0.8;
  at = vec2(uv.x, 1.0 - uv.y); n = turn * mat3(m) * normal; gl_Position = view * m * vec4(p, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 at; in vec3 n; out vec4 color;
uniform sampler2D ids, art; uniform vec4 level[22]; uniform int layers; uniform float chosen, time, pick;
// Relaxed flesh, then red, orange and near white as the muscle nears its limit.
vec3 heat(float v) {
  vec3 a = vec3(.235,.110,.110), b = vec3(.560,.060,.045), c = vec3(.900,.190,.030), d = vec3(1.0,.560,.050), e = vec3(1.0,.930,.480);
  v = clamp(v, 0., 1.); return v < .2 ? mix(a, b, v / .2) : v < .45 ? mix(b, c, (v - .2) / .25) : v < .75 ? mix(c, d, (v - .45) / .3) : mix(d, e, (v - .75) / .25);
}
float at1(int i) { return level[i >> 2][i & 3]; }
int id(float v) { return int(v * 255. + .5); }
vec4 flesh(vec2 t, vec3 shade, vec2 px) {
  int o = id(t.x), d = id(t.y); bool hasO = o != 255, hasD = d != 255;
  float vo = hasO ? at1(o) : 0., vd = hasD ? at1(d) : 0.; vec3 none = vec3(.62,.585,.53);
  vec3 outer = hasO ? heat(vo) * mix(.62, 1.16, shade.b) : none * .62, inner = hasD ? heat(vd) * mix(.70, 1.14, shade.b) : none * .30;
  outer *= mix(.32, 1., shade.r); inner *= mix(.35, 1., shade.g);
  float hit = 0.; if (chosen >= 0.) hit = (hasO && layers != 2 && float(o >> 1) == chosen) || (hasD && layers != 1 && float(d >> 1) == chosen) ? 1. : -1.;
  vec3 c = outer;
  if (layers == 2) c = inner;
  // A hidden muscle working harder than the one over it shows through in stripes.
  else if (layers == 0 && hasD) { float s = smoothstep(.02, .14, vd - vo) , w = smoothstep(.30, .42, abs(fract((px.x + px.y) / 9.) - .5) * 2.); c = mix(outer, inner * 1.12, s * w); if (hit > 0. && float(d >> 1) == chosen && (!hasO || float(o >> 1) != chosen)) c = mix(outer, inner * 1.3, w); }
  return vec4(c, hit);
}
void main() {
  vec2 size = vec2(textureSize(ids, 0)), p = at * size - .5, f = fract(p); ivec2 b = ivec2(floor(p));
  if (pick > 0.) { vec4 t = texelFetch(ids, ivec2(at * size), 0); int o = id(t.x), d = id(t.y); int v = layers == 2 ? d : o; if (layers == 0 && d != 255 && (o == 255 || at1(d) > at1(o) + .1)) v = d; color = vec4(float(v) / 255., 1., 0., 1.); return; }
  vec3 shade = texture(art, at).rgb; vec4 c = vec4(0.);
  for (int i = 0; i < 4; i++) { ivec2 k = ivec2(i & 1, i >> 1); float w = (k.x == 1 ? f.x : 1. - f.x) * (k.y == 1 ? f.y : 1. - f.y); c += w * flesh(texelFetch(ids, clamp(b + k, ivec2(0), ivec2(size) - 1), 0).xy, shade, gl_FragCoord.xy); }
  vec3 N = normalize(n); float key = max(dot(N, normalize(vec3(-.45, .65, .75))), 0.), rim = pow(1. - max(N.z, 0.), 3.), sky = .5 + .5 * N.y;
  vec3 lit = c.rgb * (.34 + .28 * sky + .82 * key) + vec3(.55,.70,.80) * rim * .13;
  // Working muscles stay readable in shadow.
  lit = mix(lit, c.rgb, .22);
  if (c.a > .3) lit = mix(lit, vec3(1.), .16 + .10 * sin(time * 5.)); else if (c.a < -.3) lit = mix(lit, vec3(dot(lit, vec3(.3,.6,.1))) * .55, .8);
  color = vec4(pow(lit, vec3(1. / 2.2)), 1.);
}`;

const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14], ONE = new Vector3(1, 1, 1);
let shared: Promise<{ pack: Pack; ids: ImageBitmap; art: ImageBitmap }> | undefined;
const picture = async (name: string) => createImageBitmap(await (await fetch(dataUrl(name))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
const load = () => (shared ??= (async () => { const [pack, ids, art] = await Promise.all([loadJson<Pack>('body.json'), picture('muscle_id.png'), picture('muscle.webp')]); return { pack, ids, art }; })());

export class Figure {
  readonly canvas = document.createElement('canvas');
  panes: Pane[] = [{ yaw: 0, layers: 'all' }, { yaw: Math.PI, layers: 'all' }];
  /** Muscle to point out, by its place in the engine's list. */
  chosen = -1;
  /** 'chart' stands the figure up and halves every bend, so no muscle hides behind a knee; 'live' is the skier's exact pose. */
  pose: 'chart' | 'live' = 'chart';
  private gl!: WebGL2RenderingContext; private at: Record<string, WebGLUniformLocation | null> = {}; private inverse: Matrix4[] = []; private n = 0; private big = 1;
  private M = new Float32Array(16 * 16); private levels = new Float32Array(88); private m = new Matrix4(); private last?: { bones: Matrix4[]; scale: number }; private rest: { q: Quaternion; p: Vector3 }[] = []; private stand = Array.from({ length: 16 }, () => new Matrix4());

  static async create() {
    const f = new Figure(), { pack, ids, art } = await load(), gl = f.canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error('This browser cannot draw the muscle chart (no WebGL 2).');
    f.gl = gl; f.big = pack.scale; const shader = (kind: number, src: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
    const p = gl.createProgram()!; gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    for (const k of ['bones', 'view', 'turn', 'big', 'ids', 'art', 'level', 'layers', 'chosen', 'time', 'pick']) f.at[k] = gl.getUniformLocation(p, k);
    gl.bindVertexArray(gl.createVertexArray());
    const put = (loc: number, b64: string, size: number, type: number, norm: boolean, stride: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, bytes(b64), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, norm, stride, 0); };
    put(0, pack.position, 3, gl.SHORT, true, 8); put(1, pack.normal, 3, gl.BYTE, true, 4); put(2, pack.joints, 4, gl.UNSIGNED_BYTE, false, 4); put(3, pack.weights, 4, gl.UNSIGNED_BYTE, true, 4); put(4, pack.uv, 2, gl.UNSIGNED_SHORT, true, 4);
    const idx = bytes(pack.index); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); f.n = idx.byteLength / (pack.count > 65535 ? 4 : 2);
    [ids, art].forEach((img, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (i) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); } else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
      gl.uniform1i(f.at[i ? 'art' : 'ids'], i);
    });
    const axes = pack.bones.map((b) => ({ q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...b.x), new Vector3(...b.y), new Vector3(...b.z))), p: new Vector3(...b.p) }));
    f.rest = axes.map((b, i) => { const a = PARENT[i] < 0 ? { q: new Quaternion(), p: new Vector3() } : axes[PARENT[i]], back = a.q.clone().invert(); return { q: back.clone().multiply(b.q), p: b.p.clone().sub(a.p).applyQuaternion(back) }; });
    f.inverse = pack.bones.map((b) => new Matrix4().makeBasis(new Vector3(...b.x), new Vector3(...b.y), new Vector3(...b.z)).setPosition(b.p[0], b.p[1], b.p[2]).invert());
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); return f;
  }

  /** `bones` are the skier's in world space; `effort` holds left then right levels from `offset` on. */
  draw(bones: Matrix4[], scale: number, effort: ArrayLike<number>, offset: number, muscles: number) {
    for (let i = 0; i < muscles; i++) { this.levels[2 * i] = effort[offset + i]; this.levels[2 * i + 1] = effort[offset + muscles + i]; }
    this.last = { bones, scale }; this.paint(0);
  }
  /** The same movement on a standing body: small bends show nearly in full, deep ones are held back. */
  private standing(bones: Matrix4[]) {
    const q = bones.map((b) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(b))), done: Quaternion[] = [], at: Vector3[] = [];
    for (let i = 0; i < 16; i++) {
      const a = PARENT[i], r = this.rest[i]; if (a < 0) { done.push(r.q.clone()); at.push(r.p.clone()); this.stand[0].compose(at[0], done[0], ONE); continue; }
      const live = q[a].clone().invert().multiply(q[i]), bend = r.q.angleTo(live), most = i < 4 ? 0.30 : i < 10 ? 0.42 : 0.50, mine = r.q.clone().slerp(live, bend > 1e-4 ? (most * Math.tanh((0.6 * bend) / most)) / bend : 1);
      done.push(done[a].clone().multiply(mine)); at.push(r.p.clone().applyQuaternion(done[a]).add(at[a]));
    }
    // Halved bends can swing one foot across the other. Keep each leg on its own side so both are seen whole.
    const right = this.rest[13].p.clone().applyQuaternion(done[0]).sub(this.rest[10].p.clone().applyQuaternion(done[0])).normalize(), up = at[3].clone().sub(at[0]), turn = new Quaternion(); up.addScaledVector(right, -up.dot(right)).normalize();
    for (const s of [10, 13]) {
      const out = right.clone().multiplyScalar(s === 13 ? 1 : -1), leg = at[s + 2].clone().sub(at[s]), angle = Math.atan2(leg.dot(out), -leg.dot(up)), hip = at[s].clone(); turn.setFromAxisAngle(up.clone().negate().cross(out).normalize(), Math.min(0.2, Math.max(0.05, angle)) - angle);
      for (let i = s; i < s + 3; i++) { at[i].sub(hip).applyQuaternion(turn).add(hip); done[i].premultiply(turn); }
    }
    for (let i = 1; i < 16; i++) this.stand[i].compose(at[i], done[i], ONE);
    return this.stand;
  }
  redraw() { if (this.last) this.paint(0); }
  private paint(pick: number) {
    const { gl, canvas: c } = this, chart = this.pose === 'chart', bones = chart ? this.standing(this.last!.bones) : this.last!.bones, scale = chart ? 1 : this.last!.scale, r = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * r), H = Math.round(c.clientHeight * r); if (!W || !H) return;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const v = (m: Matrix4, i: number) => new Vector3().setFromMatrixColumn(m, i), hip = v(bones[0], 3);
    const up = chart ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0), right = v(bones[0], 0).normalize(); right.addScaledVector(up, -right.dot(up)).normalize(); const front = new Vector3().crossVectors(up, right);
    for (let i = 0; i < 16; i++) this.m.multiplyMatrices(bones[i], this.inverse[i]).toArray(this.M, i * 16);
    gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.at.bones, false, this.M); gl.uniform4fv(this.at.level, this.levels); gl.uniform1f(this.at.big, this.big); gl.uniform1f(this.at.chosen, this.chosen); gl.uniform1f(this.at.time, performance.now() / 1000); gl.uniform1f(this.at.pick, pick);
    const n = this.panes.length, w = W / n, tall = 2.06 * scale, unit = Math.min(2 / tall, (2 * w) / (1.30 * scale * H)), mid = hip.clone().addScaledVector(up, (chart ? -0.09 : -0.06) * scale);
    this.panes.forEach((p, i) => {
      // `front` points out of the chest; yaw 0 shows the front, turned the way a mirror is not.
      const a = p.yaw, out = front.clone().multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a)), x = new Vector3().crossVectors(up, out), tilt = chart ? 0 : 0.08, y = up.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(out, -Math.sin(tilt)), z = new Vector3().crossVectors(x, y), k = unit, kx = (unit * H) / w;
      gl.viewport(Math.round(i * w), 0, Math.round(w), H);
      gl.uniformMatrix4fv(this.at.view, false, [x.x * kx, y.x * k, -z.x * 0.4, 0, x.y * kx, y.y * k, -z.y * 0.4, 0, x.z * kx, y.z * k, -z.z * 0.4, 0, -x.dot(mid) * kx, -y.dot(mid) * k, z.dot(mid) * 0.4, 1]);
      gl.uniformMatrix3fv(this.at.turn, false, [x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z]); gl.uniform1i(this.at.layers, { all: 0, outer: 1, inner: 2 }[p.layers]);
      gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0);
    });
  }
  /** Which muscle is under a point of the canvas; -1 when none. */
  pick(x: number, y: number) {
    if (!this.last) return -1; const { gl, canvas: c } = this; this.paint(1);
    const out = new Uint8Array(4), r = c.width / c.clientWidth; gl.readPixels(Math.round(x * r), Math.round(c.height - y * r), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out); this.paint(0);
    return out[1] > 200 && out[0] !== 255 ? out[0] >> 1 : -1;
  }
}
