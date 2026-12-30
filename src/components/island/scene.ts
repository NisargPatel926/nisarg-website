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
  private sunCam = new THREE.OrthographicCamera(-44, 44, 44, -44, 1, 190);
  private sunVP = new THREE.Matrix4();
  private u: Record<string, THREE.IUniform>;
  private head: Head;
  private W = 1;
  private H = 1;
  private px = 1;
  /** 2 on machines that can't keep up: a quarter of the pixels. */
  private coarse = 1;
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
      uPitch: val(0),
      uUnproject: val(new THREE.Matrix4()),
      uAt: val(new THREE.Vector3()),
      uDist: val(100),
      uSmoke: val(new THREE.Vector3(...(this.head.smoke as [number, number, number]))),
      uFarA: val(90),
      uFarB: val(230),
      uPix: val(2),
      uColor: val(this.target.texture),
      uDepth: val(this.target.depthTexture),
      uNear: val(this.camera.near),
      uFar: val(this.camera.far),
      uEdge: val(1),
      uInkDepth: val(1),
      uEye: val(new THREE.Vector3()),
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
    add(screen, this.mat(S.screenVert, S.postFrag, {}, { depthWrite: false, depthTest: false }), this.post);

    // the same sky every visit
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const r2 = (a: number, b: number) => a + rnd() * (b - a);

    const puffs: number[] = [];
    const info: number[] = [];
    const ups: number[] = [];
    const bank = (x: number, y: number, z: number, size: number, n: number, speed: number) => {
      const way = rnd() * Math.PI * 2;
      const cos = Math.cos(way);
      const sin = Math.sin(way);
      for (let i = 0; i < n; i++) {
        // small puffs heaped into a dome with a flat bottom
        const u = r2(-1, 1);
        const dome = Math.sqrt(1 - u * u) * (0.75 + 0.25 * Math.sin(u * 7 + x));
        const v = Math.pow(rnd(), 0.8) * dome;
        const r = size * r2(0.15, 0.3) * (1.15 - 0.4 * v);
        const along = u * size * 1.7;
        const across = r2(-0.75, 0.75) * dome * (1 - 0.6 * v) * size;
        puffs.push(x + along * cos - across * sin, y + v * size * 0.8, z + along * sin + across * cos, r);
        info.push(speed, rnd(), 0);
        ups.push(v);
      }
    };
    // a sea of cloud far below on every side, then a few loose ones up high and up close
    const around = (n: number, r0: number, r1: number, y0: number, y1: number, s0: number, s1: number, puffsEach: number, speed: number) => {
      for (let i = 0; i < n; i++) {
        // spread evenly, the way seeds sit in a sunflower
        const a = i * 2.39996 + rnd() * 0.5;
        const r = Math.sqrt(lerp(r0 * r0, r1 * r1, (i + rnd()) / n));
        bank(Math.sin(a) * r, r2(y0, y1), Math.cos(a) * r, r2(s0, s1), puffsEach, speed);
      }
    };
    around(150, 0, 185, -57, -47, 10, 19, 30, 0.003);
    around(13, 135, 175, -4, 26, 7, 13, 24, 0.002);
    around(8, 30, 42, -31, -26, 4, 6, 24, 0.006);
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
    // clouds first, then the falls, then smoke and mist over both
    const soft = 9 + head.falls.length * 12;
    const hard = ups.length - soft;
    const discs = (from: number, n: number, material: THREE.Material, order: number) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute("position", screen.getAttribute("position"));
      g.setIndex(screen.getIndex());
      g.setAttribute("iPuff", new THREE.InstancedBufferAttribute(new Float32Array(puffs.slice(from * 4, (from + n) * 4)), 4));
      g.setAttribute("iInfo", new THREE.InstancedBufferAttribute(new Float32Array(info.slice(from * 3, (from + n) * 3)), 3));
      g.setAttribute("iUp", new THREE.InstancedBufferAttribute(new Float32Array(ups.slice(from, from + n)), 1));
      g.instanceCount = n;
      add(g, material, this.scene, order);
    };
    discs(0, hard, this.mat(S.puffVert, S.puffFrag, {}, SOFT), 1);
    discs(hard, soft, this.mat(S.puffVert, S.puffFrag, {}, { ...SOFT, depthWrite: false }), 3);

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
    const az = p.az + this.lean.x * (0.16 - 0.06 * close) + (still ? 0 : Math.sin(this.t * 0.16) * 0.03);
    const el = p.el - this.lean.y * 0.1;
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
    // from far off, only the big shapes get an outline, and a lighter one
    u.uEdge.value = 0.35 + this.pose.dist * 0.019 + close * 0.7;
    u.uInkDepth.value = 0.65 + 0.35 * close;
    u.uFarA.value = this.pose.dist * 0.95;
    u.uFarB.value = this.pose.dist * 0.95 + 170;
    u.uClear.value = close * this.pose.dist * 0.76;
    u.uSink.value = close * 0.22;
    u.uPix.value = Math.max(1, Math.round((this.pose.dist > 60 ? 1.6 : 3.2) / this.px));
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
