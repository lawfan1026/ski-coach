// Light, sky, weather, and the chain of effects that turns the scene into a picture.
import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { LayeredShadow } from './shadows';
import { sized } from './steps';
import { T } from './tsl';
import { upscale } from './upscale';

export type Weather = 'sun' | 'late' | 'flat' | 'storm';
export type Quality = 'high' | 'medium' | 'low';
interface Look { sun: number; elevation: number; azimuth: number; color: string; sky: number; fog: number; fogColor: string; exposure: number; cover: number; grey: number; turbidity: number; rayleigh: number }
/** Azimuth is measured from straight downhill, clockwise from above. */
const LOOKS: Record<Weather, Look> = {
  sun: { sun: 5.8, elevation: 26, azimuth: 80, color: '#fff1df', sky: 0.27, fog: 0.00006, fogColor: '#a9c4e0', exposure: 0.64, cover: 0.34, grey: 0, turbidity: 1.6, rayleigh: 1.1 },
  late: { sun: 4.8, elevation: 14, azimuth: 74, color: '#ffe3c2', sky: 0.32, fog: 0.00012, fogColor: '#c9bcc0', exposure: 0.90, cover: 0.42, grey: 0.05, turbidity: 3.5, rayleigh: 1.9 },
  flat: { sun: 1.1, elevation: 34, azimuth: 70, color: '#eef3fa', sky: 0.95, fog: 0.0016, fogColor: '#c3ccd6', exposure: 0.92, cover: 1, grey: 1, turbidity: 8, rayleigh: 1 },
  storm: { sun: 0.7, elevation: 36, azimuth: 70, color: '#e8eef6', sky: 0.9, fog: 0.011, fogColor: '#b4bdc8', exposure: 0.95, cover: 1, grey: 1, turbidity: 10, rayleigh: 1 },
};

export class View {
  camera = new THREE.PerspectiveCamera(42, 1, 0.08, 16000);
  /** What this picture is watching; the sharpest shadows follow it. */
  focus = new THREE.Vector3();
  constructor(public layer: number) { this.camera.layers.enable(layer); }
}

export class World {
  renderer!: THREE.WebGPURenderer;
  scene = new THREE.Scene();
  sun = new THREE.DirectionalLight('#fff', 5);
  views = [new View(1), new View(2)];
  split = false;
  /** Size of the canvas in real screen points, or more than that for a finer picture. */
  width = 2; height = 2;
  /** Share of that size, each way, at which the scene itself is drawn. The rest is filled in from the frames before. */
  scale = 1;
  /** Pictures given to the graphics card that it has not finished yet. */
  waiting = 0;
  /** Told when the card finishes a picture. Without WebGPU nobody is told. */
  finished?: (at: number) => void;
  /** How far one picture is stretched over the canvas: 1 for one, 2 for two side by side. */
  private wide = T.uniform(1);
  quality: Quality = 'high';
  weather: Weather = 'sun';
  time = 0;
  /** Shared with materials that move or react to light. */
  u = { time: T.uniform(0), sunDir: T.uniform(new THREE.Vector3(0, 1, 0)), sunLight: T.uniform(new THREE.Color(1, 1, 1)), skyLight: T.uniform(new THREE.Color(1, 1, 1)), fogDensity: T.uniform(0), fogColor: T.uniform(new THREE.Color(1, 1, 1)), grey: T.uniform(0), wind: T.uniform(0.3) };
  private sky = new SkyMesh();
  private skyScene = new THREE.Scene();
  private dome!: THREE.Mesh;
  private pmrem?: THREE.PMREMGenerator;
  private env?: THREE.RenderTarget;
  private pipeline?: THREE.RenderPipeline;
  private passes: any[] = [];
  shadow!: LayeredShadow;

  static async create(canvas: HTMLCanvasElement, quality: Quality) {
    const w = new World();
    w.quality = quality;
    const make = (forceWebGL: boolean) => new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL, powerPreference: 'high-performance' });
    const wants = new URLSearchParams(location.search).get('gl') === '2';
    w.renderer = make(wants);
    await w.renderer.init();
    const r = w.renderer;
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    w.sun.castShadow = true;
    w.scene.add(w.sun, w.sun.target);
    w.pmrem = new THREE.PMREMGenerator(r as any);
    w.buildSky();
    w.setQuality(quality);
    w.setWeather('sun');
    return w;
  }
  /** Whether `finished` will be called. */
  get timed() { return !!(this.renderer.backend as any).device?.queue; }
  get backend() { return (this.renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; }

  private buildSky() {
    // Preetham sky with clouds; washed to an even grey when it is overcast.
    this.sky.scale.setScalar(12000);
    this.sky.showSunDisc.value = 0;
    this.sky.cloudScale.value = 0.00022; this.sky.cloudElevation.value = 0.55;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, transparent: true }));
    const m = this.dome.material as any, up = T.positionLocal.normalize().y;
    m.colorNode = T.mix(this.u.fogColor, this.u.fogColor.mul(1.18), T.smoothstep(0.0, 0.7, up));
    m.opacityNode = T.max(this.u.grey, T.smoothstep(0.10, -0.02, up).mul(T.clamp(this.u.fogDensity.mul(9000), 0, 0.85)));
    this.dome.renderOrder = -1; this.sky.renderOrder = -2;
    (this.sky.material as any).fog = false;
    this.skyScene.add(this.sky, this.dome);
  }

  setQuality(q: Quality) {
    this.quality = q;
    const n = { high: [2048, 2048, 2048], medium: [2048, 1536, 1024], low: [1024, 1024, 1024] }[q];
    this.shadow = new LayeredShadow(this.sun, [5, 34, 210], n);
    (this.sun.shadow as any).shadowNode = this.shadow;
    this.build();
  }

  /** The sun is placed from the hill's own direction, so it always rakes across the bumps. */
  setWeather(kind: Weather) {
    this.weather = kind;
    const k = LOOKS[kind], e = THREE.MathUtils.degToRad(k.elevation), a = THREE.MathUtils.degToRad(k.azimuth);
    // Downhill is -Z; azimuth turns toward +X, the skier's right.
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    this.u.sunDir.value.copy(dir);
    this.sun.color.set(k.color); this.sun.intensity = k.sun; this.sun.position.copy(dir).multiplyScalar(100);
    this.u.sunLight.value.set(k.color).multiplyScalar(k.sun);
    this.u.fogDensity.value = k.fog; this.u.fogColor.value.set(k.fogColor); this.u.grey.value = k.grey;
    this.sky.sunPosition.value.copy(dir); this.sky.mieCoefficient.value = 0.005 * k.turbidity / 2; this.sky.rayleigh.value = k.rayleigh;
    this.sky.cloudCoverage.value = k.cover; this.sky.cloudDensity.value = 0.45;
    this.renderer.toneMappingExposure = k.exposure;
    const dist = T.positionWorld.sub(T.cameraPosition).length(), far = T.exp(dist.mul(this.u.fogDensity).negate()).oneMinus();
    this.scene.fogNode = T.fog(this.u.fogColor, T.clamp(far, 0, 1));
    this.env?.dispose(); this.sky.position.set(0, 0, 0); this.dome.position.set(0, 0, 0); this.skyScene.add(this.sky, this.dome); this.skyScene.updateMatrixWorld(true);
    this.env = this.pmrem!.fromScene(this.skyScene, 0, 1, 20000);
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = k.sky;
    this.u.skyLight.value.set(kind === 'late' ? '#93a9d6' : k.grey > 0.5 ? k.fogColor : '#8fb4ee').multiplyScalar(k.sky);
    this.scene.add(this.sky, this.dome);
  }

  setSplit(on: boolean) { if (on !== this.split) { this.split = on; this.build(); } }

  /** Width of one picture. With an odd number of points the two share the middle column. */
  private get half() { return this.split ? Math.ceil(this.width / 2) : this.width; }

  /** Rebuilds the effect chain for one picture or two side by side. */
  private build() {
    this.pipeline?.dispose();
    for (const p of this.passes) p.dispose?.();
    this.passes = [];
    const full = (): [number, number] => [this.half, this.height], drawn = (): [number, number] => [Math.max(2, Math.round(this.half * this.scale)), Math.max(2, Math.round(this.height * this.scale))];
    const one = (view: View) => {
      const q = this.quality, p = T.pass(this.scene, view.camera) as any;
      const draw = THREE.PassNode.prototype.updateBefore, world = this;
      p.updateBefore = function (frame: any) { world.shadow.aim(view.focus, world.u.sunDir.value); draw.call(this, frame); };
      const outs = q === 'low' ? T.mrt({ output: T.output, velocity: T.velocity }) : T.mrt({ output: T.output, normal: T.packNormalToRGB(T.normalView), velocity: T.velocity });
      // See-through things (spray, snowfall) leave the other layers as they were.
      for (const k of ['normal', 'velocity']) outs.setBlendMode(k, outs.getBlendMode('output'));
      p.setMRT(outs);
      const depth = p.getTextureNode('depth'), color = p.getTextureNode('output');
      let lit = color;
      this.passes.push(sized(p, drawn));
      if (q !== 'low') {
        const n = p.getTextureNode('normal'); n.value.type = THREE.UnsignedByteType;
        const shade = ao(depth, T.sample((uv: any) => T.unpackRGBToNormal(n.sample(uv))), view.camera) as any;
        shade.resolutionScale = 0.5; shade.radius.value = 0.35; shade.useTemporalFiltering = true;
        this.passes.push(sized(shade, drawn));
        lit = sized(T.convertToTexture(T.vec4(color.rgb.mul(T.mix(1, shade.getTextureNode().r, 0.75)), color.a)), drawn);
        this.passes.push(lit);
      }
      const steady = upscale(lit, depth, p.getTextureNode('velocity'), view.camera, full);
      this.passes.push(steady);
      return steady.getTextureNode();
    };
    let out: any;
    if (this.split) {
      const a = one(this.views[0]), b = one(this.views[1]), uv = T.screenUV;
      out = T.select(uv.x.lessThan(0.5), a.sample(T.vec2(uv.x.mul(this.wide), uv.y)), b.sample(T.vec2(uv.x.sub(1).mul(this.wide).add(1), uv.y)));
    } else out = one(this.views[0]);
    if (this.quality !== 'low') { const whole = T.convertToTexture(out), glow = bloom(whole, 0.10, 0.5, 7) as any; this.passes.push(whole, glow); out = whole.add(glow); }
    const edge = T.screenUV.sub(0.5).length(), r = this.renderer;
    const shown = T.convertToTexture(T.renderOutput(T.vec4(out.rgb.mul(T.mix(1, 0.86, T.smoothstep(0.45, 0.85, edge))), 1), r.toneMapping, r.outputColorSpace)), crisp = sharpen(shown, T.float(0.35)) as any;
    this.passes.push(shown, crisp);
    this.pipeline = new THREE.RenderPipeline(r, crisp); this.pipeline.outputColorTransform = false;
    this.fit();
  }

  /** Takes the size of the canvas in points of the picture. */
  resize(w: number, h: number) { this.width = w; this.height = h; this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.fit(); }
  private fit() {
    this.wide.value = this.width / this.half;
    for (const v of this.views) { v.camera.aspect = this.half / this.height; v.camera.updateProjectionMatrix(); }
  }
  render(dt: number) {
    this.time += dt; this.u.time.value = this.time;
    const at = this.views[0].camera.position; this.sky.position.copy(at); this.dome.position.copy(at);
    this.pipeline!.render();
    const q = (this.renderer.backend as any).device?.queue as GPUQueue | undefined; if (!q) return;
    this.waiting++; q.onSubmittedWorkDone().then(() => { this.waiting--; this.finished?.(performance.now()); }, () => { this.waiting--; });
  }
}
