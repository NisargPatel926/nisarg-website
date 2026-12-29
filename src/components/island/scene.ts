import * as THREE from "three";
import { MOODS, RAMPS, TimeOfDay, colors, rampPixels } from "./ramps";
import * as S from "./shaders";

/**
 * The floating island. The model comes from blender/island.py; this draws it live at a fraction of the
 * screen's resolution so every pixel is a big one, and flies the camera between the whole island and its
 * four seasons.
 */

interface MeshInfo { name: string; pos: number[]; nrm: number[]; dat: number[]; idx: number[]; wide: boolean; verts: number }
interface Head {
  scale: number;
  meshes: MeshInfo[];
  instances: { mesh: number; data: number[]; count: number }[];
  water: { pos: number[]; att: number[]; idx: number[]; verts: number };
  land: number[][];
  smoke: number[];
  pond: number[];
  rivers: number[][];
  falls: number[][];
}
export interface IslandModel { head: Head; buf: ArrayBuffer; base: number }

export async function loadIsland(url: string, signal?: AbortSignal): Promise<IslandModel> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`island: ${res.status}`);
  let raw = await res.arrayBuffer();
  const magic = new Uint8Array(raw, 0, 2);
  // some hosts unpack .gz on the way out, some don't
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  const n = new DataView(raw).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), buf: raw, base: 4 + n };
}

/** Where the camera is: looking at a point from a distance, an angle around it and an angle above it. */
interface Pose { x: number; y: number; z: number; dist: number; az: number; el: number; fov: number; sx: number; sy: number }
const POSE_KEYS = ["x", "y", "z", "dist", "az", "el", "fov", "sx", "sy"] as const;

export interface IslandOptions {
  reducedMotion: boolean;
  timeOfDay: TimeOfDay;
  onFrame?: () => void;
  onAudio?: (wind: number, rustle: number) => void;
}

const SPAN = 150;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const V = (l: [number, number, number]) => new THREE.Vector3(...l);

export class IslandScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private solids = new THREE.Scene();
  private island = new THREE.Group();
  private shadowIsland = new THREE.Group();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 620);
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private post = new THREE.Scene();
  private target: THREE.WebGLRenderTarget;
  private shadow: THREE.WebGLRenderTarget;
  private sunCam = new THREE.OrthographicCamera(-44, 44, 44, -44, 1, 190);
  private sunVP = new THREE.Matrix4();
  private u: Record<string, THREE.IUniform>;
  private head: Head;
  private W = 1;
  private H = 1;
  private px = 2;
  private raf = 0;
  private last = 0;
  private t = 0;
  private shadowDirty = true;
  private focus = -1;
  private hot = -1;
  private pose: Pose;
  private from: Pose | null = null;
  private to: Pose;
  private flight = { t: 1, ms: 1, done: null as null | (() => void) };
  private spin = 0;
  private spinV = 0;
  private lean = { x: 0, y: 0, tx: 0, ty: 0 };
  private pointer = new THREE.Vector3(999, 0, 999);
  private gust = 0;
  private rise = 1;
  private quiet = false;
  /** Running average of how long a frame really takes, in ms. */
  private cost = 16;
  private drew = 0;
  private ray = new THREE.Raycaster();
  private disposables: { dispose(): void }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    model: IslandModel,
    private opts: IslandOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power" });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.head = model.head;

    const { data, rows } = rampPixels();
    const ramps = new THREE.DataTexture(data, 6, rows);
    ramps.needsUpdate = true;
    this.shadow = new THREE.WebGLRenderTarget(1536, 1536, { depthTexture: new THREE.DepthTexture(1536, 1536, THREE.UnsignedIntType) });
    this.target = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.disposables.push(ramps, this.shadow, this.target);

    const val = <T,>(value: T) => ({ value });
    this.u = {
      uScale: val(this.head.scale),
      uRamps: val(ramps),
      uShadow: val(this.shadow.depthTexture),
      uShadowMat: val(new THREE.Matrix4()),
      uSun: val(new THREE.Vector3()),
      uSunView: val(new THREE.Vector3()),
      uTint: val(new THREE.Vector3(1, 1, 1)),
      uContrast: val(1),
      uLamps: val(0),
      uTime: val(0),
      uGust: val(0),
      uPointer: val(this.pointer),
      uLift: val(new THREE.Vector4()),
      uDim: val(0),
      uWater: val(Object.keys(RAMPS).indexOf("water")),
      uSky: val([] as THREE.Vector3[]),
      uCloud: val([] as THREE.Vector3[]),
      uHaze: val(new THREE.Vector3()),
      uInk: val(new THREE.Vector3()),
      uStars: val(0),
      uSink: val(0),
      uRes: val(new THREE.Vector2()),
      uSpan: val(SPAN),
      uSmoke: val(new THREE.Vector3(...(this.head.smoke as [number, number, number]))),
      uFarA: val(90),
      uFarB: val(230),
      uPix: val(2),
      uColor: val(this.target.texture),
      uDepth: val(this.target.depthTexture),
      uNear: val(this.camera.near),
      uFar: val(this.camera.far),
      uEdge: val(1),
      uEye: val(new THREE.Vector3()),
      uClear: val(0),
      uTurn: val(0),
    };

    this.build(model);
    this.setTimeOfDay(opts.timeOfDay);
    this.pose = this.to = this.home();
    this.resize();
  }

  // ---- building -------------------------------------------------------------------------------------------

  private mat(vertexShader: string, fragmentShader: string, defines: Record<string, string> = {}, extra: THREE.ShaderMaterialParameters = {}) {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader, fragmentShader, defines, side: THREE.DoubleSide, ...extra });
    this.disposables.push(m);
    return m;
  }

  private build({ head, buf, base }: IslandModel) {
    const at = <T,>(C: new (b: ArrayBuffer, o: number, n: number) => T, [o, n]: number[]) => new C(buf, base + o, n);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, order = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      parent.add(mesh);
      this.disposables.push(g);
      return mesh;
    };
    const geo = (m: MeshInfo, g: THREE.BufferGeometry = new THREE.BufferGeometry()) => {
      g.setAttribute("position", new THREE.BufferAttribute(at(Int16Array, m.pos), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(at(Int8Array, m.nrm), 3, true));
      g.setAttribute("dat", new THREE.BufferAttribute(at(Uint8Array, m.dat), 4));
      g.setIndex(new THREE.BufferAttribute(m.wide ? at(Uint32Array, m.idx) : at(Uint16Array, m.idx), 1));
      return g;
    };
    const solid = this.mat(S.solidVert, S.solidFrag);
    const solidI = this.mat(S.solidVert, S.solidFrag, { INSTANCED: "" });
    const cast = this.mat(S.solidVert, S.shadowFrag, { SHADOW: "" });
    const castI = this.mat(S.solidVert, S.shadowFrag, { SHADOW: "", INSTANCED: "" });
    const ground = geo(head.meshes[0]);
    add(ground, solid, this.island);
    add(ground, cast, this.shadowIsland);
    for (const it of head.instances) {
      if (!it.count) continue;
      const info = head.meshes[it.mesh];
      const g = geo(info, new THREE.InstancedBufferGeometry()) as THREE.InstancedBufferGeometry;
      const ib = new THREE.InstancedInterleavedBuffer(at(Float32Array, it.data), 8);
      g.setAttribute("iPos", new THREE.InterleavedBufferAttribute(ib, 3, 0));
      g.setAttribute("iVar", new THREE.InterleavedBufferAttribute(ib, 4, 3));
      g.setAttribute("iRnd", new THREE.InterleavedBufferAttribute(ib, 1, 7));
      g.instanceCount = it.count;
      add(g, solidI, this.island);
      if (!["tuft", "flower", "chunk"].includes(info.name)) add(g, castI, this.shadowIsland);
    }

    const w = new THREE.BufferGeometry();
    w.setAttribute("position", new THREE.BufferAttribute(at(Int16Array, head.water.pos), 3));
    w.setAttribute("att", new THREE.BufferAttribute(at(Float32Array, head.water.att), 4));
    w.setIndex(new THREE.BufferAttribute(at(Uint16Array, head.water.idx), 1));
    add(w, this.mat(S.waterVert, S.waterFrag), this.island, 1);

    this.solids.add(this.shadowIsland);
    this.scene.add(this.island);
    const screen = new THREE.PlaneGeometry(2, 2);
    add(screen, this.mat(S.skyVert, S.skyFrag, {}, { depthWrite: false, depthTest: false }), this.scene, -1);
    add(screen, this.mat(S.skyVert, S.postFrag, {}, { depthWrite: false, depthTest: false }), this.post);

    // the same sky every visit
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const r2 = (a: number, b: number) => a + rnd() * (b - a);

    const puffs: number[] = [];
    const info: number[] = [];
    const ups: number[] = [];
    const bank = (x: number, y: number, z: number, size: number, n: number, speed: number) => {
      for (let i = 0; i < n; i++) {
        // small puffs heaped into a dome with a flat bottom
        const u = r2(-1, 1);
        const dome = Math.sqrt(1 - u * u) * (0.75 + 0.25 * Math.sin(u * 7 + x));
        const v = Math.pow(rnd(), 0.8) * dome;
        const r = size * r2(0.15, 0.3) * (1.15 - 0.4 * v);
        puffs.push(x + u * size * 1.8, y + v * size * 0.8, z + (0.5 - v) * size * 0.7 + r2(-0.1, 0.1) * size, r);
        info.push(speed, rnd(), 0);
        ups.push(v);
      }
    };
    // a sea of cloud far below, thinning toward the front, then a few loose ones up high and up close
    for (let i = 0; i < 84; i++) {
      const z = r2(-150, 8);
      bank(r2(-SPAN, SPAN), -52 + r2(-5, 5), z, r2(10, 19), 30, 0.35 + (z + 150) * 0.003);
    }
    for (let i = 0; i < 26; i++) bank(r2(-SPAN, SPAN) * 0.8, r2(-74, -64), r2(8, 60), r2(8, 13), 26, 0.85);
    for (let i = 0; i < 7; i++) bank(-SPAN + i * 43 + r2(-9, 9), r2(-4, 22), r2(-120, -80), r2(5, 9), 24, 0.3);
    for (let i = 0; i < 4; i++) bank(-120 + i * 75 + r2(-10, 10), r2(-29, -25), r2(22, 32), r2(4, 6), 24, 0.7);
    for (let i = 0; i < 9; i++) {
      puffs.push(0, 0, 0, 1);
      info.push(0, i / 9, 1);
      ups.push(0.5);
    }
    // mist where the falls let go
    for (const [x, z, hw] of head.falls)
      for (let i = 0; i < 12; i++) {
        puffs.push(x * 1.09 + r2(-1.3, 1.3) * hw, -r2(22, 29), z * 1.09 + r2(-1.3, 1.3) * hw, r2(1.2, 2.6));
        info.push(0, rnd(), 2);
        ups.push(0.9);
      }
    const disc = new THREE.InstancedBufferGeometry();
    disc.setAttribute("position", screen.getAttribute("position"));
    disc.setIndex(screen.getIndex());
    disc.setAttribute("iPuff", new THREE.InstancedBufferAttribute(new Float32Array(puffs), 4));
    disc.setAttribute("iInfo", new THREE.InstancedBufferAttribute(new Float32Array(info), 3));
    disc.setAttribute("iUp", new THREE.InstancedBufferAttribute(new Float32Array(ups), 1));
    disc.instanceCount = info.length / 3;
    add(disc, this.mat(S.puffVert, S.puffFrag), this.scene, 2);

    // petals over spring, fireflies in summer, leaves in autumn, snow in winter
    const mp: number[] = [];
    const mi: number[] = [];
    [46, 26, 54, 95].forEach((n, k) => {
      for (let made = 0, tries = 0; made < n && tries < 4000; tries++) {
        const a = rnd() * Math.PI * 2;
        const r = 27 * Math.sqrt(rnd());
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (this.season(x, z) !== k) continue;
        mp.push(x, 0.8, z);
        mi.push(k, rnd(), 1, k === 3 ? 13 : 6);
        made++;
      }
    });
    const motes = new THREE.BufferGeometry();
    motes.setAttribute("position", new THREE.BufferAttribute(new Float32Array(mp), 3));
    motes.setAttribute("iPos", motes.getAttribute("position"));
    motes.setAttribute("iInfo", new THREE.BufferAttribute(new Float32Array(mi), 4));
    const pts = new THREE.Points(motes, this.mat(S.moteVert, S.moteFrag));
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    this.scene.add(pts);
    this.disposables.push(motes);

    const bird = new THREE.InstancedBufferGeometry();
    bird.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0.18, 0, 0, -0.18, 0.95, 0, -0.12, 0, 0, 0.18, 0, 0, -0.18, -0.95, 0, -0.12]), 3));
    const bp: number[] = [];
    const br: number[] = [];
    for (const [fx, fy, fz, n] of [[-6, 21, -18, 9], [34, 25, -30, 7]])
      for (let i = 0; i < n; i++) {
        bp.push(fx + r2(-6, 6), fy + r2(-2, 2), fz + r2(-4, 4));
        br.push(rnd());
      }
    bird.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(bp), 3));
    bird.setAttribute("iRnd", new THREE.InstancedBufferAttribute(new Float32Array(br), 1));
    bird.instanceCount = br.length;
    add(bird, this.mat(S.birdVert, S.birdFrag), this.scene, 2);
  }

  // ---- the plan of the island, matching blender/island.py ----------------------------------------------------

  /** Which season a point on the ground belongs to, or -1 past the edge. */
  season(x: number, z: number, margin = 0) {
    const y = -z;
    const t = Math.atan2(y, x);
    const edge = 30 * (1 + 0.055 * Math.sin(2 * t + 0.5) + 0.045 * Math.sin(3 * t + 2) + 0.032 * Math.sin(5 * t + 1) + 0.018 * Math.sin(9 * t));
    if (Math.hypot(x, y) > edge + margin) return -1;
    const ss = (v: number) => { const k = clamp((v - 3) / 6, 0, 1); return k * k * (3 - 2 * k); };
    const dx = x - this.head.pond[0];
    const dy = y + this.head.pond[1];
    const r = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    let best = 9;
    let k = 0;
    this.head.rivers.forEach(([ra, ph], i) => {
      const m = 1.7 * Math.sin(r * 0.33 + ph) * ss(r) + 0.5 * Math.sin(r * 0.8 + ph * 2) * ss(r);
      const TAU = Math.PI * 2;
      const side = (((a - ra - Math.atan2(m, Math.max(r, 1))) % TAU) + TAU) % TAU;
      if (side < best) { best = side; k = i; }
    });
    return [2, 1, 0, 3][k];
  }

  private at(cx: number, cy: number, height: number) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const k = (height - o.y) / d.y;
    return k > 0 ? new THREE.Vector3(o.x + d.x * k, height, o.z + d.z * k) : null;
  }

  /** The season under the cursor, or -1. */
  pick(cx: number, cy: number) {
    // aim at the middle of the canopy first, then the ground, so tall trees at the back count too
    for (const h of [3.2, 0.8]) {
      const p = this.at(cx, cy, h);
      const s = p ? this.season(p.x, p.z, 0.6) : -1;
      if (s >= 0) return s;
    }
    return -1;
  }

  // ---- the camera ---------------------------------------------------------------------------------------------

  private home(): Pose {
    const aspect = this.W / this.H;
    // wide: the name has the left third.  tall: it has the sky above.
    if (aspect < 1) return { x: 0, y: -4, z: 0, dist: clamp(125 / aspect, 135, 252), az: 0, el: 0.74, fov: 30, sx: 0, sy: 0.12 };
    return { x: 0, y: -4.5, z: 0, dist: 131 * clamp(1.6 / aspect, 0.84, 1.45), az: 0, el: 0.5, fov: 30, sx: 0.185, sy: 0 };
  }

  private landing(i: number): Pose {
    const [x, y, z] = this.head.land[i];
    const tall = this.W / this.H < 1;
    // on big screens the shorter panels sit to the right, so the landmark keeps the left
    const aside = i !== 1 && this.W >= 1180 && !tall;
    return { x, y: y + (tall ? 2.2 : 2), z, dist: tall ? 19 : 16.5, az: [0.12, -0.16, 0.14, -0.06][i], el: 0.42, fov: 34, sx: aside ? -0.27 : 0, sy: tall ? 0.03 : 0.02 };
  }

  /** Fly to a season (0-3) or back out to the whole island (-1). */
  fly(i: number, { instant = false, done }: { instant?: boolean; done?: () => void } = {}) {
    this.focus = i;
    this.quiet = false;
    // carry any spin over into the pose, going the short way around
    const spun = ((((this.spin + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    this.from = { ...this.pose, az: this.pose.az + spun };
    this.spin = this.spinV = 0;
    this.to = i < 0 ? this.home() : this.landing(i);
    const far = Math.abs(Math.log(this.from.dist / this.to.dist)) + Math.hypot(this.from.x - this.to.x, this.from.z - this.to.z) / 40;
    this.flight = { t: 0, ms: instant || this.opts.reducedMotion ? 0 : clamp(700 + far * 430, 700, 1700), done: done ?? null };
    if (!this.flight.ms) {
      this.pose = { ...this.to };
      this.flight.t = 1;
      const f = this.flight.done;
      this.flight.done = null;
      this.draw(0);
      f?.();
    }
  }

  /** Point at a season to lift it out of the rest. */
  highlight(i: number) {
    if (this.hot === i) return;
    this.hot = i;
    if (this.opts.reducedMotion) this.draw(0);
  }

  drag(dx: number) {
    const d = (dx / Math.max(this.W, 500)) * 3.4;
    this.spin -= d;
    this.spinV = -d * 60;
    if (this.opts.reducedMotion) { this.spinV = 0; this.draw(0); }
  }

  move(cx: number, cy: number, speed: number) {
    this.lean.tx = cx / this.W - 0.5;
    this.lean.ty = cy / this.H - 0.5;
    const p = this.at(cx, cy, 2.5);
    if (p) this.pointer.lerp(p, this.pointer.x > 900 ? 1 : 0.5);
    this.gust = Math.min(1, this.gust + speed * 0.02);
  }

  /** The panel covers most of the view: keep the island alive, but only just. */
  rest(on: boolean) {
    this.quiet = on;
  }

  /** Where a season's sign hangs, in CSS pixels. */
  sign(i: number) {
    const [x, y, z] = this.head.land[i];
    const near = clamp((60 - this.pose.dist) / 40, 0, 1);
    const p = new THREE.Vector3(x, y + 8.6 - near * 3.4, z).project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.W, y: (0.5 - p.y * 0.5) * this.H };
  }

  private aim() {
    const p = this.pose;
    const still = this.opts.reducedMotion;
    const close = clamp(1 - p.dist / 150, 0, 1);
    const az = p.az + this.spin + this.lean.x * (0.16 - 0.06 * close) + (still ? 0 : Math.sin(this.t * 0.16) * 0.03);
    const el = clamp(p.el - this.lean.y * 0.1, 0.12, 1.3);
    const tgt = new THREE.Vector3(p.x, p.y, p.z);
    this.camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(p.dist).add(tgt);
    this.camera.lookAt(tgt);
    this.camera.fov = p.fov;
    const w = this.target.width;
    const h = this.target.height;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, Math.round(-p.sx * w), Math.round(-p.sy * h), w, h);
    this.camera.updateMatrixWorld(true);
  }

  // ---- light, size, frames ----------------------------------------------------------------------------------------

  setTimeOfDay(time: TimeOfDay) {
    const m = MOODS[time];
    const u = this.u;
    (u.uSun.value as THREE.Vector3).set(...m.sun).normalize();
    (u.uTint.value as THREE.Vector3).set(...m.tint);
    u.uContrast.value = m.contrast;
    u.uLamps.value = m.lamps;
    u.uStars.value = time === "night" ? 1 : 0;
    const sky = colors(m.sky).map(V);
    u.uSky.value = sky;
    u.uCloud.value = colors(m.cloud).map(V);
    (u.uHaze.value as THREE.Vector3).copy(sky[time === "night" ? 5 : 4]);
    (u.uInk.value as THREE.Vector3).copy(sky[0]).multiplyScalar(time === "night" ? 1.9 : 0.42);
    this.sunCam.position.copy(u.uSun.value as THREE.Vector3).multiplyScalar(95);
    this.sunCam.lookAt(0, 0, 0);
    this.sunCam.updateMatrixWorld(true);
    this.sunCam.updateProjectionMatrix();
    this.sunVP.multiplyMatrices(this.sunCam.projectionMatrix, this.sunCam.matrixWorldInverse);
    this.shadowDirty = true;
    if (this.raf === 0 && this.last) this.draw(0);
  }

  resize = () => {
    const W = this.canvas.clientWidth || window.innerWidth;
    const H = this.canvas.clientHeight || window.innerHeight;
    const wasHome = this.focus < 0;
    this.W = W;
    this.H = H;
    this.px = clamp(Math.round(Math.min(H / 380, W / 330)), 2, 5);
    if (W < 720) this.px = 2;
    const w = Math.ceil(W / this.px);
    const h = Math.ceil(H / this.px);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.target.setSize(w, h);
    (this.u.uRes.value as THREE.Vector2).set(w, h);
    this.to = wasHome ? this.home() : this.landing(this.focus);
    if (this.flight.t >= 1) this.pose = { ...this.to };
    if (this.last) this.draw(0);
  };

  start() {
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.wake);
    this.canvas.addEventListener("webglcontextrestored", this.restored);
    this.last = performance.now();
    if (this.opts.reducedMotion) {
      this.rise = 0;
      this.draw(0);
    } else this.wake();
  }

  private restored = () => {
    this.shadowDirty = true;
  };

  private wake = () => {
    if (document.hidden || this.opts.reducedMotion) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  };

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    // the wait right after drawing is what the graphics card needed
    if (this.drew) this.cost += (Math.min(now - this.drew, 500) - this.cost) * 0.2;
    this.drew = 0;
    const gap = now - this.last;
    // moving: every frame.  drifting: 30 a second.  behind the panel: 12.
    const busy = this.flight.t < 1 || Math.abs(this.spinV) > 0.05 || this.rise > 0.01;
    // on a machine that can't keep up, drift at a slower beat so the page itself stays quick
    const idle = this.cost > 45 ? Math.min(400, this.cost * 3) : 30;
    if (gap < (busy ? 12 : this.quiet ? Math.max(80, idle) : idle)) return;
    this.last = now;
    this.draw(Math.min(gap, busy ? 180 : 400) / 1000);
    this.drew = now;
  };

  private draw(dt: number) {
    const u = this.u;
    this.t += dt;
    u.uTime.value = this.t;
    // the camera
    if (this.flight.t < 1 && this.from) {
      this.flight.t = Math.min(1, this.flight.t + (dt * 1000) / this.flight.ms);
      const k = ease(this.flight.t);
      const p = {} as Pose;
      for (const key of POSE_KEYS) p[key] = key === "dist" ? Math.exp(THREE.MathUtils.lerp(Math.log(this.from.dist), Math.log(this.to.dist), k)) : THREE.MathUtils.lerp(this.from[key], this.to[key], k);
      // between two seasons, pull up and over the trees on the way
      const hop = Math.hypot(this.from.x - this.to.x, this.from.z - this.to.z) * Math.min(1, 40 / Math.max(this.from.dist, this.to.dist));
      p.dist += Math.sin(Math.PI * k) * hop * 0.9;
      this.pose = p;
      // close enough: the last few percent are a glide, so let the panel start
      if (this.flight.t >= 0.84) {
        const f = this.flight.done;
        this.flight.done = null;
        f?.();
      }
    }
    if (dt) {
      const s = 1 - Math.exp(-dt * 4);
      this.lean.x += (this.lean.tx - this.lean.x) * s;
      this.lean.y += (this.lean.ty - this.lean.y) * s;
      this.spin += this.spinV * dt * 0.4;
      this.spinV *= Math.exp(-dt * 3.4);
      this.gust *= Math.exp(-dt * 1.6);
      this.rise *= Math.exp(-dt * 2.4);
    }
    this.aim();
    u.uTurn.value = this.pose.az + this.spin;
    // seasons rise when you point at them and step back when you don't
    const lift = u.uLift.value as THREE.Vector4;
    const k = dt ? 1 - Math.exp(-dt * 9) : 1;
    const shown = this.focus < 0 ? this.hot : -1;
    for (let i = 0; i < 4; i++) lift.setComponent(i, THREE.MathUtils.lerp(lift.getComponent(i), shown === i ? 1 : 0, k));
    u.uDim.value = THREE.MathUtils.lerp(u.uDim.value, shown >= 0 ? 1 : 0, k);
    u.uGust.value = this.gust;
    // it hovers, and drifts up out of the cloud when the page opens
    const calm = clamp(this.pose.dist / 90, 0.08, 1);
    this.island.position.y = Math.sin(this.t * 0.55) * 0.55 * calm - this.rise * 16;
    this.island.updateMatrixWorld(true);
    if (this.shadowDirty) {
      (u.uShadowMat.value as THREE.Matrix4).copy(this.sunVP);
      u.uShadow.value = null;
      this.renderer.setRenderTarget(this.shadow);
      this.renderer.clear();
      this.renderer.render(this.solids, this.sunCam);
      u.uShadow.value = this.shadow.depthTexture;
      this.shadowDirty = false;
    }
    (u.uShadowMat.value as THREE.Matrix4).copy(this.island.matrixWorld).invert().premultiply(this.sunVP);
    (u.uSunView.value as THREE.Vector3).copy(u.uSun.value as THREE.Vector3).transformDirection(this.camera.matrixWorldInverse);
    const close = clamp((70 - this.pose.dist) / 50, 0, 1);
    u.uEdge.value = 0.35 + this.pose.dist * 0.011 + close * 0.7;
    u.uFarA.value = this.pose.dist * 0.95;
    u.uFarB.value = this.pose.dist * 0.95 + 170;
    (u.uEye.value as THREE.Vector3).copy(this.camera.position);
    u.uClear.value = close * this.pose.dist * 0.76;
    u.uSink.value = close * 0.22;
    u.uPix.value = this.pose.dist > 60 ? 1 : 2;
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.post, this.flat);
    this.opts.onFrame?.();
    this.opts.onAudio?.(0.4 + 0.2 * Math.sin(this.t * 0.3), this.gust);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.wake);
    this.canvas.removeEventListener("webglcontextrestored", this.restored);
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
  }
}
