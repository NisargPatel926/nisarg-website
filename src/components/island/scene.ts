import * as THREE from "three";
import { MOODS, RAMPS, TimeOfDay, colors, rampPixels } from "./ramps";
import * as S from "./shaders";

/**
 * The floating island. The model comes from blender/island.py; this draws it live in the
 * manner of a 32-bit console (small pixels, rich blended colour), flies the camera between the whole island
 * and its four seasons, and lets the visitor look at it from any side.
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
  /** The open-air gallery: where it stands, which way it faces, and where pictures can hang (x, y, z, turn, width, height). */
  gallery: { at: number[]; turn: number; slots: number[][] };
}

/** Something to hang in the gallery. */
export interface Hanging { title: string; src?: string; aspect: number; screen: boolean }
/** Space on the screen to leave clear, in CSS pixels. */
export interface Margins { top: number; bottom: number; side: number }
export interface IslandModel { head: Head; buf: ArrayBuffer; base: number; clouds: ArrayBuffer }

async function unpack(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let raw = await res.arrayBuffer();
  const magic = new Uint8Array(raw, 0, 2);
  // some hosts unpack .gz on the way out, some don't
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  return raw;
}

export async function loadIsland(island: string, sky: string, signal?: AbortSignal): Promise<IslandModel> {
  const [raw, clouds] = await Promise.all([unpack(island, signal), unpack(sky, signal)]);
  const n = new DataView(raw).getUint32(0, true);
  return { clouds, head: JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), buf: raw, base: 4 + n };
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

/** Blends by alpha but leaves the alpha already there, which tells the last step where the solid island is. */
const SOFT: THREE.ShaderMaterialParameters = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = THREE.MathUtils.lerp;
/** The same angle, between -180 and 180 degrees. */
const short = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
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
  /** The clouds, drawn on their own at a fraction of the size. */
  private sky = new THREE.Scene();
  private skyTarget: THREE.WebGLRenderTarget;
  private sunCam = new THREE.OrthographicCamera(-44, 44, 44, -44, 1, 190);
  private sunVP = new THREE.Matrix4();
  private u: Record<string, THREE.IUniform>;
  private head: Head;
  private W = 1;
  private H = 1;
  private px = 1;
  /** 2 on machines that can't keep up: a quarter of the pixels. */
  private coarse = 1;
  /** Whether to draw the clouds smaller: the first thing to give when a machine is busy. */
  private light = false;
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
  /** How fast the view is still turning after a drag, in radians a second. */
  private turn = { az: 0, el: 0 };
  /** Where a zoom is heading. */
  private goal: { dist: number; x: number; z: number } | null = null;
  /** Whether the visitor has moved the camera from its usual spot. */
  private moved = false;
  private held = false;
  private lean = { x: 0, y: 0, tx: 0, ty: 0 };
  private pointer = new THREE.Vector3(999, 0, 999);
  private gust = 0;
  private rise = 1;
  private quiet = false;
  /** Running average of how long a frame really takes, in ms. */
  private cost = 16;
  private drew = 0;
  private ray = new THREE.Raycaster();
  private hung: { slot: number[]; w: number; h: number }[] = [];
  private list: Hanging[] = [];
  private fetched = false;
  private wood: THREE.ShaderMaterial | null = null;
  private paper: THREE.ShaderMaterial | null = null;
  private sheet: HTMLCanvasElement | null = null;
  private gone = false;
  private frames: THREE.Mesh | null = null;
  private pictures: THREE.Mesh | null = null;
  /** The picture being looked at, and the room left for it; -1 takes in the whole wall. */
  private looking = -1;
  private margins: Margins = { top: 0, bottom: 0, side: 0 };
  /** 0 while the camera sways with the breeze and the cursor, 1 when it holds still in front of a picture. */
  private steady = 0;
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
    this.shadow = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType) });
    this.target = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: 4 });
    this.skyTarget = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.disposables.push(ramps, this.shadow, this.target, this.skyTarget);

    // three small volumes, one after another: see blender/clouds.py
    const cv = new DataView(model.clouds);
    const [N, H, M] = [0, 4, 8].map((o) => cv.getUint32(o, true));
    const box = new THREE.Vector3(...([16, 20, 24].map((o) => cv.getFloat32(o, true)) as [number, number, number]));
    let from = 32;
    const volume = (w: number, h: number, d: number, repeat = false) => {
      const t = new THREE.Data3DTexture(new Uint8Array(model.clouds, from, w * h * d), w, h, d);
      from += w * h * d;
      t.format = THREE.RedFormat;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = t.wrapR = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      this.disposables.push(t);
      return t;
    };
    const shape = volume(N, N, H);
    const light = volume(N / 2, N / 2, H / 2);
    const billow = volume(M, M, M, true);

    const val = <T,>(value: T) => ({ value });
    this.u = {
      uScale: val(this.head.scale),
      uRamps: val(ramps),
      uShadow: val(this.shadow.depthTexture),
      uShadowMat: val(new THREE.Matrix4()),
      uSun: val(new THREE.Vector3()),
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
      uPitch: val(0),
      uUnproject: val(new THREE.Matrix4()),
      uAt: val(new THREE.Vector3()),
      uDist: val(100),
      uSmoke: val(new THREE.Vector3(...(this.head.smoke as [number, number, number]))),
      uShape: val(shape),
      uLight: val(light),
      uBillow: val(billow),
      uBox: val(box),
      uClouds: val(this.skyTarget.texture),
      uSize: val(new THREE.Vector2(1, 1)),
      uPix: val(2),
      uColor: val(this.target.texture),
      uDepth: val(this.target.depthTexture),
      uNear: val(this.camera.near),
      uFar: val(this.camera.far),
      uEdge: val(1),
      uInkDepth: val(1),
      uEye: val(new THREE.Vector3()),
      uPictures: val(null as THREE.Texture | null),
      uSlot: val(-1),
      uClear: val(0),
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
    add(w, this.mat(S.waterVert, S.waterFrag, {}, SOFT), this.island, 2);

    this.solids.add(this.shadowIsland);
    this.scene.add(this.island);
    const screen = new THREE.PlaneGeometry(2, 2);
    add(screen, this.mat(S.skyVert, S.skyFrag, {}, { depthWrite: false, depthTest: false }), this.scene, -1);
    add(screen, this.mat(S.cloudVert, S.cloudFrag, {}, { depthWrite: false, depthTest: false }), this.sky);
    add(screen, this.mat(S.screenVert, S.postFrag, {}, { depthWrite: false, depthTest: false }), this.post);

    // the same sky every visit
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const r2 = (a: number, b: number) => a + rnd() * (b - a);

    const puffs: number[] = [];
    const info: number[] = [];
    for (let i = 0; i < 9; i++) {
      puffs.push(0, 0, 0, 1);
      info.push(i / 9, 1);
    }
    // mist where the falls let go
    for (const [x, z, hw] of head.falls)
      for (let i = 0; i < 12; i++) {
        puffs.push(x * 1.09 + r2(-1.3, 1.3) * hw, -r2(22, 29), z * 1.09 + r2(-1.3, 1.3) * hw, r2(1.4, 3));
        info.push(rnd(), 2);
      }
    const soft = new THREE.InstancedBufferGeometry();
    soft.setAttribute("position", screen.getAttribute("position"));
    soft.setIndex(screen.getIndex());
    soft.setAttribute("iPuff", new THREE.InstancedBufferAttribute(new Float32Array(puffs), 4));
    soft.setAttribute("iInfo", new THREE.InstancedBufferAttribute(new Float32Array(info), 2));
    soft.instanceCount = info.length / 2;
    add(soft, this.mat(S.puffVert, S.puffFrag, {}, { ...SOFT, depthWrite: false }), this.scene, 3);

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
    pts.renderOrder = 4;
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
    if (i === 2) return this.looking < 0 ? this.wall() : this.facing(this.looking);
    const [x, y, z] = this.head.land[i];
    const tall = this.W / this.H < 1;
    // on big screens the shorter panels sit to the right, so the landmark keeps the left
    const aside = i !== 1 && this.W >= 1180 && !tall;
    return { x, y: y + (tall ? 2.2 : 2), z, dist: tall ? 19 : 16.5, az: [0.12, -0.16, 0.14, -0.06][i], el: 0.42, fov: 34, sx: aside ? -0.27 : 0, sy: tall ? 0.03 : 0.02 };
  }

  /** Fly to a season (0-3) or back out to the whole island (-1). */
  fly(i: number, { instant = false, done }: { instant?: boolean; done?: () => void } = {}) {
    this.focus = i;
    this.looking = -1;
    this.quiet = false;
    if (i === 2) this.fetchPictures();
    // however far the view has been turned, go back the short way around
    this.from = { ...this.pose, az: short(this.pose.az), el: short(this.pose.el) };
    this.turn.az = this.turn.el = 0;
    this.goal = null;
    this.moved = false;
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

  // ---- the gallery --------------------------------------------------------------------------------------------

  /** Stand back far enough to take in the wall, or as much of it as a narrow screen can show. */
  private wall(): Pose {
    const [x, y, z] = this.head.gallery.at;
    const a = this.W / this.H;
    const half = Math.tan(THREE.MathUtils.degToRad(17));
    const tall = a < 1;
    const dist = tall ? clamp(5.6 / (2 * half * a), 13, 21) : clamp(14.2 / (2 * half * a), 12.6, 19);
    // with room to spare, let the cabin in at the edge
    return { x: x + (tall ? 0 : 0.15), y: y + (tall ? 1.5 : 1.75), z: z + 0.8, dist, az: this.head.gallery.turn + (tall ? 0 : 0.05), el: 0.13, fov: 34, sx: 0, sy: tall ? 0.01 : 0.03 };
  }

  /** Square on to a picture, as large as the room around it allows. */
  private facing(k: number): Pose {
    const { slot, w, h } = this.hung[k];
    const m = this.margins;
    const bw = this.W - m.side * 2;
    const bh = Math.max(120, this.H - m.top - m.bottom);
    const scale = Math.min(bw / (w + 0.34), bh / (h + 0.34));
    const dist = this.H / (2 * Math.tan(THREE.MathUtils.degToRad(17)) * scale);
    return { x: slot[0], y: slot[1], z: slot[2], dist: Math.max(1.4, dist), az: slot[3], el: 0, fov: 34, sx: 0, sy: (m.top + bh / 2) / this.H - 0.5 };
  }

  /** Step up to a picture, or back to the whole wall (-1). */
  look(k: number, margins: Margins, done?: () => void) {
    if (this.focus !== 2) return;
    this.looking = this.hung[k] ? k : -1;
    this.margins = margins;
    this.quiet = false;
    this.from = { ...this.pose };
    this.to = this.landing(2);
    this.flight = { t: 0, ms: this.opts.reducedMotion ? 0 : 900, done: done ?? null };
    if (!this.flight.ms) {
      this.pose = { ...this.to };
      this.flight.t = 1;
      this.flight.done = null;
      this.draw(0);
      done?.();
    }
  }

  /** Walk along the wall, by this many pixels. Only goes as far as there is wall left to see. */
  stroll(dx: number) {
    if (this.focus !== 2 || this.looking >= 0 || this.flight.t < 1) return;
    const seen = 2 * Math.tan(THREE.MathUtils.degToRad(17)) * this.pose.dist * (this.W / this.H);
    const far = Math.max(0, (12.6 - seen) / 2);
    const mid = this.wall();
    const at = clamp(this.pose.x - mid.x - (dx / this.W) * seen, -far, far);
    this.pose.x = mid.x + at;
    if (this.opts.reducedMotion) this.draw(0);
  }

  /** Walk just far enough for a picture to be on the screen. */
  reveal(k: number) {
    if (!this.hung[k]) return;
    const r = this.frame(k);
    const gap = 16;
    if (r.left < gap) this.stroll(gap - r.left);
    else if (r.left + r.width > this.W - gap) this.stroll(this.W - gap - r.left - r.width);
  }

  /** Point at a picture (or at none, with -1). */
  point(k: number) {
    this.u.uSlot.value = k;
    if (this.opts.reducedMotion) this.draw(0);
  }

  /** Where a picture is on the screen, in CSS pixels. */
  frame(k: number) {
    const { slot, w, h } = this.hung[k];
    const c = Math.cos(slot[3]);
    const s = Math.sin(slot[3]);
    const xs: number[] = [];
    const ys: number[] = [];
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const p = new THREE.Vector3(slot[0] + (a * w * c) / 2 + s * 0.09, slot[1] + (b * h) / 2, slot[2] - (a * w * s) / 2 + c * 0.09)
        .applyMatrix4(this.island.matrixWorld)
        .project(this.camera);
      xs.push((p.x * 0.5 + 0.5) * this.W);
      ys.push((0.5 - p.y * 0.5) * this.H);
    }
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  }

  get places() {
    return this.head.gallery.slots.length;
  }

  /** Put these up on the wall, in order: the big screen first, then left to right. */
  hang(list: Hanging[]) {
    const g = this.head.gallery;
    this.list = list.slice(0, g.slots.length);
    this.fetched = false;
    for (const m of [this.frames, this.pictures]) {
      if (!m) continue;
      this.island.remove(m);
      m.geometry.dispose();
    }
    const pos: number[] = [];
    const nrm: number[] = [];
    const dat: number[] = [];
    const quads: number[] = [];
    const uvs: number[] = [];
    const slots: number[] = [];
    const idx: number[] = [];
    const names = Object.keys(RAMPS);
    const cols = 4;
    const rows = Math.ceil(g.slots.length / cols);
    this.hung = this.list.map((p, k) => {
      const slot = g.slots[k];
      const c = Math.cos(slot[3]);
      const s = Math.sin(slot[3]);
      const w = Math.min(slot[4], slot[5] * p.aspect);
      const h = w / p.aspect;
      const at = (x: number, y: number, z: number) => [slot[0] + x * c + z * s, slot[1] + y, slot[2] - x * s + z * c];
      const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ramp: string, shade: number) => {
        const face = (n: number[], a: number[], b: number[]) => {
          const m = n.map((v, i) => [x, y, z][i] + (v * [sx, sy, sz][i]) / 2);
          for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
            const q = m.map((o, i) => o + ((a[i] * u + b[i] * v) * [sx, sy, sz][i]) / 2);
            pos.push(...at(q[0], q[1], q[2]));
            nrm.push(n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c);
            dat.push(names.indexOf(ramp), shade, 2, 0);
          }
        };
        face([0, 0, 1], [1, 0, 0], [0, 1, 0]);
        face([1, 0, 0], [0, 0, -1], [0, 1, 0]);
        face([-1, 0, 0], [0, 0, 1], [0, 1, 0]);
        face([0, 1, 0], [1, 0, 0], [0, 0, -1]);
        face([0, -1, 0], [1, 0, 0], [0, 0, 1]);
      };
      const rim = p.screen ? 0.09 : 0.08;
      const mount = p.screen ? 0 : 0.07;
      const W = w + mount * 2;
      const H = h + mount * 2;
      if (mount) box(0, 0, 0.04, W, H, 0.06, "letter", 178);
      for (const d of [-1, 1]) {
        box(0, (d * (H + rim)) / 2, 0.07, W + rim * 2, rim, 0.14, p.screen ? "iron" : "wood", d > 0 ? 176 : 118);
        box((d * (W + rim)) / 2, 0, 0.07, rim, H, 0.14, p.screen ? "iron" : "wood", 142);
      }
      if (p.screen) {
        // velvet, drawn back to either side
        for (const d of [-1, 1])
          for (let i = 0; i < 3; i++) box(d * (W / 2 + rim + 0.07 + i * 0.13), 0.02, 0.05 + (i % 2) * 0.05, 0.13, H + 0.3, 0.1, "red", i % 2 ? 128 : 92);
        for (let i = 0; i < 9; i++) box((i / 8 - 0.5) * (W + 0.75), H / 2 + 0.19 - (i % 2) * 0.02, 0.12, (W + 0.75) / 8.2, 0.2, 0.14, "red", i % 2 ? 140 : 112);
      } else {
        // a brass label underneath
        box(0, -H / 2 - rim - 0.07, 0.02, 0.3, 0.07, 0.03, "gold", 150);
      }
      const n = k * 4;
      const u0 = (k % cols) / cols;
      const v0 = 1 - (Math.floor(k / cols) + 1) / rows;
      const e = 0.004;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        quads.push(...at((a - 0.5) * w, (b - 0.5) * h, 0.085));
        uvs.push(u0 + (a ? 1 / cols - e : e), v0 + (b ? 1 / rows - e : e));
        slots.push(k);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      return { slot, w, h };
    });

    const f = new THREE.BufferGeometry();
    const scale = this.head.scale;
    f.setAttribute("position", new THREE.BufferAttribute(new Int16Array(pos.map((v) => Math.round(v / scale))), 3));
    f.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(nrm.map((v) => Math.round(v * 127))), 3, true));
    f.setAttribute("dat", new THREE.BufferAttribute(new Uint8Array(dat), 4));
    this.wood ??= this.mat(S.solidVert, S.solidFrag);
    this.frames = new THREE.Mesh(f, this.wood);
    const q = new THREE.BufferGeometry();
    q.setAttribute("position", new THREE.BufferAttribute(new Float32Array(quads), 3));
    q.setAttribute("spot", new THREE.BufferAttribute(new Float32Array(uvs), 2));
    q.setAttribute("slot", new THREE.BufferAttribute(new Float32Array(slots), 1));
    q.setIndex(idx);
    this.paper ??= this.mat(S.pictureVert, S.pictureFrag);
    this.pictures = new THREE.Mesh(q, this.paper);
    for (const m of [this.frames, this.pictures]) {
      m.frustumCulled = false;
      this.island.add(m);
      this.disposables.push(m.geometry);
    }

    // until its picture arrives, each frame holds blank paper, and the screen the film's title
    const sheet = (this.sheet ??= document.createElement("canvas"));
    sheet.width = cols * 512;
    sheet.height = rows * 512;
    const ctx = sheet.getContext("2d")!;
    this.list.forEach((p, k) => {
      const [x, y] = [(k % cols) * 512, Math.floor(k / cols) * 512];
      ctx.fillStyle = p.screen ? "#241b38" : "#f1e4c8";
      ctx.fillRect(x, y, 512, 512);
      if (!p.screen) return;
      ctx.fillStyle = "#fff3d4";
      ctx.font = "600 44px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(p.title, x + 256, y + 270, 460);
    });
    if (!this.u.uPictures.value) {
      const t = new THREE.CanvasTexture(sheet);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      this.u.uPictures.value = t;
      this.disposables.push(t);
    }
    (this.u.uPictures.value as THREE.Texture).needsUpdate = true;
    // the page comes first: the pictures can follow a moment later
    if (this.focus === 2) this.fetchPictures();
    else window.setTimeout(() => this.fetchPictures(), 2500);
    if (this.last) this.draw(0);
  }

  private fetchPictures() {
    if (this.fetched || this.gone) return;
    this.fetched = true;
    const list = this.list;
    list.forEach((p, k) => {
      if (!p.src) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (this.gone || this.list !== list) return;
        const ctx = this.sheet!.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        // fill the frame's shape, trimming whatever doesn't fit
        const a = img.width / img.height;
        const [sw, sh] = a > p.aspect ? [img.height * p.aspect, img.height] : [img.width, img.width / p.aspect];
        ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, (k % 4) * 512, Math.floor(k / 4) * 512, 512, 512);
        (this.u.uPictures.value as THREE.Texture).needsUpdate = true;
        if (this.opts.reducedMotion) this.draw(0);
      };
      img.src = p.src;
    });
  }

  /** Point at a season to lift it out of the rest. */
  highlight(i: number) {
    if (this.hot === i) return;
    this.hot = i;
    if (this.opts.reducedMotion) this.draw(0);
  }

  /** Look at the island from somewhere else: sideways goes around it, up and down goes over or under. */
  drag(dx: number, dy: number) {
    if (this.focus >= 0 || this.flight.t < 1) return;
    // once over the top the world is upside down, and so is left and right
    const flip = Math.cos(this.pose.el) < 0 ? -1 : 1;
    const az = (-dx / Math.max(this.W, 500)) * 3.4 * flip;
    const el = (dy / Math.max(this.H, 500)) * 3;
    this.pose.az += az;
    this.pose.el += el;
    this.moved = true;
    if (this.opts.reducedMotion) this.draw(0);
    else this.turn = { az: lerp(this.turn.az, az * 60, 0.5), el: lerp(this.turn.el, el * 60, 0.5) };
  }

  hold() {
    this.held = true;
    this.turn.az = this.turn.el = 0;
  }

  /** The hand let go, having last moved this many ms ago. */
  release(idle: number) {
    this.held = false;
    if (idle > 90) this.turn.az = this.turn.el = 0;
  }

  /** Move closer (below 1) or further away (above 1), toward a point on the screen if there is one. */
  zoom(by: number, cx?: number, cy?: number) {
    if (this.focus >= 0 || this.flight.t < 1) return;
    const h = this.home();
    const g = this.goal ?? { dist: this.pose.dist, x: this.pose.x, z: this.pose.z };
    const dist = clamp(g.dist * by, this.closest(), h.dist * 1.35);
    const p = cx === undefined || cy === undefined ? null : this.at(cx, cy, 2);
    const k = dist / g.dist;
    let x = g.x;
    let z = g.z;
    if (p && Math.hypot(p.x, p.z) < 34) {
      x = p.x + (x - p.x) * k;
      z = p.z + (z - p.z) * k;
    }
    // stay over the island, and settle back on its middle on the way out
    const reach = 27 * clamp(1.25 * (1 - dist / h.dist), 0, 1);
    const r = Math.hypot(x, z);
    if (r > reach) {
      x *= reach / r;
      z *= reach / r;
    }
    this.goal = { dist, x, z };
    this.moved = true;
    if (this.opts.reducedMotion) this.draw(0);
  }

  /** What the page needs to know: has the view been changed, and is the island filling the screen? */
  view() {
    const zoomed = this.focus < 0 && this.flight.t >= 1 && this.inward(this.goal?.dist ?? this.pose.dist) > 0.16;
    return { moved: this.moved && this.focus < 0, zoomed };
  }

  /** 0 at the usual distance, 1 right in among the trees. */
  private inward(dist: number) {
    const h = this.home();
    return clamp(Math.log(h.dist / dist) / Math.log(h.dist / 30), 0, 1);
  }

  /** From above you can go in among the trees; from the side and below the rock is in the way. */
  private closest() {
    return lerp(24, 62, 1 - THREE.MathUtils.smoothstep(Math.sin(this.pose.el), -0.05, 0.42));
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
    const at = new THREE.Vector3(x, y + 7.6 - near * 3.4, z);
    const away = at.distanceTo(this.camera.position);
    const p = at.project(this.camera);
    const seen = p.z < 1 && Math.abs(p.x) < 1.02 && Math.abs(p.y) < 1.02;
    return { x: (p.x * 0.5 + 0.5) * this.W, y: (0.5 - p.y * 0.5) * this.H, away, seen };
  }

  /** Glide toward where a zoom is heading, and frame the island for how close it is. */
  private settle(dt: number) {
    const p = this.pose;
    const h = this.home();
    if (this.goal) {
      const k = dt ? 1 - Math.exp(-dt * 9) : 1;
      p.dist = Math.exp(lerp(Math.log(p.dist), Math.log(this.goal.dist), k));
      p.x = lerp(p.x, this.goal.x, k);
      p.z = lerp(p.z, this.goal.z, k);
      if (Math.abs(p.dist / this.goal.dist - 1) < 0.002) this.goal = null;
    }
    p.dist = Math.max(p.dist, Math.min(this.closest(), h.dist));
    const near = this.inward(p.dist);
    // close up the name steps aside, and the island takes the middle
    const middle = THREE.MathUtils.smoothstep(near, 0.05, 0.4);
    p.y = lerp(h.y, 1.5, near);
    p.sx = lerp(h.sx, 0, middle);
    p.sy = lerp(h.sy, 0, middle);
  }

  private aim() {
    const p = this.pose;
    const still = this.opts.reducedMotion;
    const close = clamp(1 - p.dist / 150, 0, 1);
    const loose = 1 - this.steady;
    const az = p.az + (this.lean.x * (0.16 - 0.06 * close) + (still ? 0 : Math.sin(this.t * 0.16) * 0.03)) * loose;
    const el = p.el - this.lean.y * 0.1 * loose;
    const tgt = new THREE.Vector3(p.x, p.y, p.z);
    this.camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(p.dist).add(tgt);
    // "up" leans with the view, so it can pass straight over the top or underneath without snapping round
    this.camera.up.set(-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el));
    this.camera.lookAt(tgt);
    this.camera.fov = p.fov;
    const w = this.target.width;
    const h = this.target.height;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, Math.round(-p.sx * w), Math.round(-p.sy * h), w, h);
    this.camera.updateMatrixWorld(true);
    const u = this.u;
    (u.uUnproject.value as THREE.Matrix4).multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    (u.uEye.value as THREE.Vector3).copy(this.camera.position);
    (u.uAt.value as THREE.Vector3).copy(tgt);
    u.uDist.value = p.dist;
    const mid = new THREE.Vector3(0, 0, 1).applyMatrix4(u.uUnproject.value as THREE.Matrix4).sub(this.camera.position).normalize();
    u.uPitch.value = Math.asin(clamp(mid.y, -1, 1));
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
    const wide = this.to.dist;
    this.W = W;
    this.H = H;
    // small pixels, always a whole number of the screen's own
    const dpr = window.devicePixelRatio || 1;
    let big = Math.max(1, Math.round((W < 720 ? 0.75 : 1.2) * dpr));
    // and never more of them than a modest graphics card can fill
    while ((W * H * dpr * dpr) / (big * big) > 2.3e6) big++;
    this.px = (big / dpr) * this.coarse;
    const w = Math.ceil(W / this.px);
    const h = Math.ceil(H / this.px);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.target.setSize(w, h);
    (this.u.uSize.value as THREE.Vector2).set(w, h);
    // soft things need far fewer pixels
    const less = Math.min(0.5, Math.sqrt((this.coarse > 1 ? 5e4 : this.light ? 1.3e5 : 3.4e5) / (w * h)));
    this.skyTarget.setSize(Math.ceil(w * less), Math.ceil(h * less));
    this.to = this.focus < 0 ? this.home() : this.landing(this.focus);
    if (this.flight.t >= 1) {
      // a phone's address bar sliding away shouldn't undo where the visitor has got to
      if (this.moved) this.pose = { ...this.pose, dist: this.pose.dist * (this.to.dist / wide), sy: this.to.sy };
      else this.pose = { ...this.to };
    }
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
    const busy = this.flight.t < 1 || !!this.goal || Math.abs(this.turn.az) + Math.abs(this.turn.el) > 0.03 || this.rise > 0.01;
    if (this.cost > 25 && !this.light && this.t > 1) {
      this.light = true;
      this.cost = 20;
      this.resize();
    }
    if (this.cost > 42 && this.coarse === 1 && this.t > 1) {
      this.coarse = 2;
      this.cost = 30;
      this.resize();
    }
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
      for (const key of POSE_KEYS) p[key] = key === "dist" ? Math.exp(lerp(Math.log(this.from.dist), Math.log(this.to.dist), k)) : lerp(this.from[key], this.to[key], k);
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
      this.pose.az += this.held ? 0 : this.turn.az * dt * 0.4;
      this.pose.el += this.held ? 0 : this.turn.el * dt * 0.4;
      this.turn.az *= Math.exp(-dt * 3.4);
      this.turn.el *= Math.exp(-dt * 3.4);
      this.gust *= Math.exp(-dt * 1.6);
      this.rise *= Math.exp(-dt * 2.4);
    }
    if (this.focus < 0 && this.flight.t >= 1 && this.moved) this.settle(dt);
    const hold = this.focus === 2 && this.looking >= 0 ? 1 : 0;
    this.steady = dt ? lerp(this.steady, hold, 1 - Math.exp(-dt * 5)) : hold;
    this.aim();
    // seasons rise when you point at them and step back when you don't
    const lift = u.uLift.value as THREE.Vector4;
    const k = dt ? 1 - Math.exp(-dt * 9) : 1;
    const shown = this.focus < 0 ? this.hot : -1;
    for (let i = 0; i < 4; i++) lift.setComponent(i, lerp(lift.getComponent(i), shown === i ? 1 : 0, k));
    u.uDim.value = lerp(u.uDim.value, shown >= 0 ? 1 : 0, k);
    u.uGust.value = this.gust;
    // it hovers, and drifts up out of the cloud when the page opens
    const calm = clamp(this.pose.dist / 90, 0.08, 1);
    this.island.position.y = Math.sin(this.t * 0.55) * 0.55 * calm * (1 - this.steady) - this.rise * 16;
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
    const close = clamp((70 - this.pose.dist) / 50, 0, 1);
    // from far off, only the big shapes get an outline, and a lighter one
    u.uEdge.value = 0.35 + this.pose.dist * 0.019 + close * 0.7;
    u.uInkDepth.value = 0.65 + 0.35 * close;
    u.uClear.value = close * this.pose.dist * 0.76;
    u.uSink.value = close * 0.22;
    u.uPix.value = Math.max(1, Math.round((this.pose.dist > 60 ? 1.6 : 3.2) / this.px));
    this.renderer.setRenderTarget(this.skyTarget);
    this.renderer.render(this.sky, this.flat);
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.post, this.flat);
    this.opts.onFrame?.();
    this.opts.onAudio?.(0.4 + 0.2 * Math.sin(this.t * 0.3), this.gust);
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.wake);
    this.canvas.removeEventListener("webglcontextrestored", this.restored);
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
  }
}
