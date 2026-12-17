import { Noise, RGB, Rng, angleDiff, clamp, lerp, mix, mulberry32, pick, range, rgba, smoothstep } from "./math";
import {
  LeafShape,
  LeafSprite,
  Sprite,
  blurred,
  makeBeam,
  makeBroadleaf,
  makeBush,
  makeCanvas,
  makeConifer,
  makeFern,
  makeGlow,
  makeGrain,
  makeLeaf,
  makeMist,
  makeTrunk,
  paintBroadleaf,
  paintConifer,
  TrunkSprite,
} from "./sprites";
import { HEROES, HeroId, HeroPlace, Species, heroLayout, isNarrow } from "./heroes";

// ---------------------------------------------------------------------------------------------
// Palette (teal morning mist, backlit greens, autumn accents)
// ---------------------------------------------------------------------------------------------

const SKY_TOP: RGB = [178, 214, 196];
const SKY_MID: RGB = [92, 146, 130];
const SKY_LOW: RGB = [26, 58, 50];
const HAZE_FAR: RGB = [150, 196, 178];
const HAZE: RGB = [112, 162, 146];
const MIST: RGB = [208, 232, 218];
const CON_DARK: RGB = [14, 36, 30];
const CON_LIT: RGB = [74, 116, 68];
const BARK: RGB = [54, 46, 36];
const RAY: RGB = [255, 246, 212];
const TWIG: RGB = [30, 30, 20];
const AUTUMN: RGB[] = [
  [214, 118, 38],
  [190, 62, 36],
  [226, 170, 46],
  [168, 176, 58],
  [206, 94, 40],
  [86, 128, 52],
  [236, 196, 82],
  [70, 112, 50],
];
const FALL_TONES: RGB[] = [
  [230, 172, 52],
  [214, 118, 38],
  [184, 62, 36],
  [150, 104, 48],
  [196, 192, 72],
  [128, 158, 52],
];
const FG_TONES = 7;
const fgTone = (i: number): RGB => {
  const t = i / (FG_TONES - 1);
  return t < 0.5
    ? mix([20, 44, 20], [70, 124, 36], t * 2)
    : mix([70, 124, 36], [192, 228, 96], (t - 0.5) * 2);
};

/** Leaf colours for each section tree, dark (shade) .. mid .. light (backlit). */
const SPECIES_LEAVES: Record<Species, { ramp: [RGB, RGB, RGB]; shapes: LeafShape[]; size: number; twig: RGB }> = {
  birch: { ramp: [[34, 60, 22], [118, 160, 50], [218, 236, 124]], shapes: ["ovate", "broad"], size: 22, twig: [46, 40, 36] },
  oak: { ramp: [[14, 34, 16], [52, 98, 34], [156, 200, 80]], shapes: ["oak", "oak"], size: 30, twig: [30, 26, 20] },
  maple: { ramp: [[86, 24, 14], [198, 74, 30], [250, 186, 66]], shapes: ["maple", "maple"], size: 32, twig: [40, 30, 24] },
  cherry: { ramp: [[132, 70, 92], [230, 160, 186], [255, 234, 242]], shapes: ["blossom", "blossom"], size: 21, twig: [54, 30, 26] },
};
const BARK_OF: Record<Species, RGB> = {
  birch: [224, 220, 206],
  oak: [74, 66, 56],
  maple: [104, 98, 88],
  cherry: [98, 52, 44],
};

/** Fresh birch leaves catch the light; the old oak stays deep and shady. */
const HERO_TONE_LIFT: Record<HeroId, number> = { about: 0.1, experience: -0.08, creative: 0.04, contact: 0.06 };

const SEED = 20261216;

/** The light each section tree carries into the forest when it's chosen: spring, summer, autumn, bloom. */
const SEASON_TINT: Record<HeroId, RGB> = {
  about: [176, 222, 120],
  experience: [255, 204, 96],
  creative: [240, 130, 50],
  contact: [250, 158, 192],
};
const SEASON_MOTE: Record<HeroId, RGB> = {
  about: [226, 250, 190],
  experience: [255, 230, 150],
  creative: [255, 186, 110],
  contact: [255, 206, 226],
};

/** Time of day on the visitor's clock: morning light by day, a golden evening, fireflies at night. */
export type TimeOfDay = "day" | "golden" | "night";
/** Light comes from the upper left. */
const LIGHT = -1;
/** Angle of the sun shafts below the horizontal. */
const RAY_ANGLE = 1.0;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------

interface Tree {
  sprite: Sprite;
  /** depth for parallax; trunks default to 0.92 */
  z?: number;
  /** set on the four trees that hold a section */
  hero?: HeroId;
  place?: HeroPlace;
  /** 0..1, eases towards 1 while the tree is hovered or focused */
  hl?: number;
  /** current sway at the top, cached each frame */
  sw?: number;
  x: number;
  y: number;
  flex: number;
  freq: number;
  phase: number;
  seed: number;
  slices: number;
  s: number;
  sv: number;
}

interface Layer {
  z: number;
  trees: Tree[];
}

interface Seg {
  parent: number;
  rest: number;
  len: number;
  thick: number;
  k: number;
  c: number;
  windGain: number;
  cursorGain: number;
  theta: number;
  omega: number;
  seed: number;
  a: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Leaf {
  seg: number;
  t: number;
  rel: number;
  size: number;
  tone: number;
  shape: number;
  theta: number;
  omega: number;
  flip: number;
  flipV: number;
  sens: number;
  sign: number;
  seed: number;
}

interface Canopy {
  ax: number;
  ay: number;
  base: number;
  z: number;
  segs: Seg[];
  leaves: Leaf[];
  twig: RGB;
  back: boolean;
  atlas: LeafPair[][];
  /** colour of the thickest limbs (bark); thin twigs use `twig` */
  limb?: RGB;
  /** the trunk this canopy grows from, so it follows the trunk's sway */
  tree?: Tree;
  above?: number;
  hero?: HeroId;
}

interface Plant {
  sprite: Sprite;
  x: number;
  y: number;
  flex: number;
  phase: number;
  s: number;
  sv: number;
}

interface Faller {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  flip: number;
  vf: number;
  size: number;
  sprite: number;
  z: number;
  ph: number;
  freq: number;
  /** a leaf from one of the section trees instead of the usual autumn mix */
  pair?: LeafPair;
  /** when it appeared, so leaves added all at once fade in instead of popping */
  born?: number;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  ph: number;
  z: number;
}

interface Beam {
  x0: number;
  w: number;
  base: number;
  seed: number;
  /** live values */
  ox: number;
  oy: number;
  I: number;
}

interface MistBand {
  tex: HTMLCanvasElement;
  y: number;
  h: number;
  z: number;
  alpha: number;
  speed: number;
  scale: number;
  off: number;
  seed: number;
}

interface LeafPair {
  top: LeafSprite;
  under: LeafSprite;
}

export interface ForestSceneOptions {
  reducedMotion?: boolean;
  onReady?: () => void;
  /** Called a few times a second with the gust strength and how much the cursor is rustling leaves (0..1). */
  onAudio?: (wind: number, rustle: number) => void;
  /** Called with the size the forest was laid out for, whenever it is (re)built. */
  onLayout?: (W: number, H: number) => void;
  timeOfDay?: TimeOfDay;
}

interface Ceiling {
  img: HTMLCanvasElement;
  margin: number;
  h: number;
  z: number;
}

const LEAF_K = (TAU * 2.1) ** 2;
const LEAF_C = 2 * 0.14 * Math.sqrt(LEAF_K);
const FLIP_K = (TAU * 1.5) ** 2;
const FLIP_C = 2 * 0.16 * Math.sqrt(FLIP_K);

export class ForestScene {
  private ctx: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  private dpr = 1;
  private maxDpr = 1;
  private unit = 1;
  private t = 0;
  private last = 0;
  private raf = 0;
  private running = false;
  private built = false;
  private noise!: Noise;
  private frameEma = 16;
  private slowFrames = 0;
  private lite = false;
  private audioTick = 0;
  private rustle = 0;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;

  /** ax/ay accumulate movement between frames; px/py is where the cursor was last frame. */
  private mouse = { x: -9999, y: -9999, px: -9999, py: -9999, ax: 0, ay: 0, vx: 0, vy: 0, active: false };
  private par = { x: 0, y: 0 };

  private bg!: HTMLCanvasElement;
  private farBake!: HTMLCanvasElement;
  private midBake!: HTMLCanvasElement;
  private farMargin = 0;
  private layers: Layer[] = [];
  private backPlants: Plant[] = [];
  private frontPlants: Plant[] = [];
  private trunks: Tree[] = [];
  private canopies: Canopy[] = [];
  private fgLeaves: LeafPair[][] = [];
  private speciesLeaves: Partial<Record<Species, LeafPair[][]>> = {};
  private ceilings: Ceiling[] = [];
  private focus: HeroId | null = null;
  private anchors: Partial<Record<HeroId, HTMLElement>> = {};
  private bgLeaves: LeafPair[][] = [];
  private fallLeaves: LeafPair[] = [];
  private fallers: Faller[] = [];
  private motes: Mote[] = [];
  private beams: Beam[] = [];
  private mists: MistBand[] = [];
  private beamImg!: HTMLCanvasElement;
  private glowImg!: HTMLCanvasElement;
  private grain!: HTMLCanvasElement;
  private grainPattern: CanvasPattern | null = null;
  private vignette!: HTMLCanvasElement;
  /** the chosen tree's season, and how far the light has turned toward it (0..1) */
  private season: HeroId | null = null;
  private seasonAmt = 0;
  private tint: RGB = [255, 204, 96];
  private tintTarget: RGB = [255, 204, 96];
  private time: TimeOfDay = "day";
  private golden = 0;
  private night = 0;
  private goldenFill: CanvasGradient | null = null;
  private moteGlows: Partial<Record<HeroId, HTMLCanvasElement>> = {};
  private warmGlow!: HTMLCanvasElement;
  private fireGlow!: HTMLCanvasElement;

  constructor(private canvas: HTMLCanvasElement, private opts: ForestSceneOptions = {}) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.time = opts.timeOfDay ?? "day";
    this.golden = this.time === "golden" ? 1 : 0;
    this.night = this.time === "night" ? 1 : 0;
  }

  // -------------------------------------------------------------------------------------------
  // lifecycle
  // -------------------------------------------------------------------------------------------

  start() {
    window.addEventListener("resize", this.onResize);
    if (!this.opts.reducedMotion) {
      window.addEventListener("pointermove", this.onPointer, { passive: true });
      window.addEventListener("pointerdown", this.onPointer, { passive: true });
      document.documentElement.addEventListener("pointerleave", this.onLeave);
      window.addEventListener("blur", this.onLeave);
    }
    this.build();
    this.opts.onReady?.();
    if (this.opts.reducedMotion) {
      this.t = 40;
      this.update(0);
      this.render();
      return;
    }
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointer);
    window.removeEventListener("pointerdown", this.onPointer);
    document.documentElement.removeEventListener("pointerleave", this.onLeave);
    window.removeEventListener("blur", this.onLeave);
  }

  /** Lights up a section tree (or none) and gives its leaves a shake. */
  setFocus(id: HeroId | null) {
    if (id === this.focus) return;
    this.focus = id;
    if (id) this.shake(id, 1);
    if (!this.running && this.built) {
      for (const tr of this.trunks) if (tr.hero) tr.hl = tr.hero === id ? 1 : 0;
      this.render();
    }
  }

  /**
   * Turns the forest toward a section tree's season (or back to plain morning with null): the light
   * takes on its color, motes drift in its tint and its own leaves start to fall.
   */
  setSeason(id: HeroId | null) {
    if (id === this.season) return;
    this.season = id;
    if (id) this.tintTarget = SEASON_TINT[id];
    // coming from plain light, start in the new season's color rather than blending from the last one
    if (id && this.seasonAmt < 0.05) this.tint = [...SEASON_TINT[id]] as RGB;
    if (!this.built) return;
    if (!this.running) {
      this.seasonAmt = id ? 1 : 0;
      this.tint = [...this.tintTarget] as RGB;
      this.render();
      return;
    }
    // swap some of the falling leaves for the new season's, fading them in where they are
    const rng = Math.random;
    for (let i = 0; i < this.fallers.length; i++) {
      if (rng() < 0.55) {
        const f = this.spawnFaller(rng, true);
        f.born = this.t;
        this.fallers[i] = f;
      }
    }
  }

  /** Eases the light to another time of day. */
  setTimeOfDay(time: TimeOfDay) {
    this.time = time;
    if (this.built && !this.running) {
      this.golden = time === "golden" ? 1 : 0;
      this.night = time === "night" ? 1 : 0;
      this.render();
    }
  }

  /** A bigger shake, for when a tree is picked: some leaves let go. */
  pick(id: HeroId) {
    this.shake(id, 1.8);
  }

  /** Elements (the glass tags) to keep pinned to each section tree as it sways and parallaxes. */
  setAnchors(map: Partial<Record<HeroId, HTMLElement>>) {
    this.anchors = map;
    if (this.built) this.placeAnchors();
  }

  private shake(id: HeroId, amount: number) {
    if (this.opts.reducedMotion || !this.built) return;
    const rng = Math.random;
    for (const c of this.canopies) {
      if (c.hero !== id) continue;
      for (const s of c.segs) s.omega += (rng() - 0.5) * 2.4 * amount;
      for (const l of c.leaves) {
        l.flipV += l.sign * l.sens * range(rng, 6, 16) * amount;
        l.omega += (rng() - 0.5) * 6 * amount;
      }
      const n = Math.round(2 + amount * 3);
      for (let i = 0; i < n && c.leaves.length; i++) {
        const l = c.leaves[Math.floor(rng() * c.leaves.length)];
        const s = c.segs[l.seg];
        const f = this.spawnFaller();
        f.x = lerp(s.x0, s.x1, l.t);
        f.y = lerp(s.y0, s.y1, l.t);
        f.z = range(rng, 1, 1.15);
        f.size = l.size * 0.9;
        f.vx = (rng() - 0.5) * 60;
        f.vy = 10;
        f.pair = c.atlas[Math.min(c.atlas.length - 1, 3 + Math.floor(rng() * 3))][l.shape];
        // reuse a slot so the count stays fixed
        this.fallers[Math.floor(rng() * this.fallers.length)] = f;
      }
    }
    this.rustle = Math.max(this.rustle, 0.35 * amount);
  }

  private onResize = () => {
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Mobile browser chrome shows/hides constantly; only rebuild for real size changes.
      if (Math.abs(w - this.W) < 2 && Math.abs(h - this.H) < 120) {
        this.sizeCanvas();
        if (!this.running) this.render();
        return;
      }
      this.build();
      if (!this.running) {
        this.update(0);
        this.render();
      }
    }, 220);
  };

  private onPointer = (e: PointerEvent) => {
    const m = this.mouse;
    if (m.active && e.type === "pointermove") {
      m.ax += e.clientX - m.x;
      m.ay += e.clientY - m.y;
    } else {
      m.px = e.clientX;
      m.py = e.clientY;
    }
    m.x = e.clientX;
    m.y = e.clientY;
    m.active = true;
  };

  private onLeave = () => {
    const m = this.mouse;
    m.active = false;
    m.vx = m.vy = m.ax = m.ay = 0;
  };

  private frame = (now: number) => {
    if (!this.running) return;
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = clamp(raw, 0, 1 / 20);
    this.adapt(raw * 1000);
    this.update(dt, raw);
    this.render();
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Drop resolution, then optional passes, if the device is struggling. */
  private adapt(ms: number) {
    if (ms > 200) return; // tab switch / hitch, ignore
    this.frameEma = lerp(this.frameEma, ms, 0.05);
    if (this.frameEma > 24) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 2);
    if (this.slowFrames > 120) {
      this.slowFrames = 0;
      if (this.dpr > 1.01) {
        this.maxDpr = Math.max(1, this.dpr - 0.5);
        this.sizeCanvas();
      } else if (!this.lite) {
        this.lite = true;
      }
    }
  }

  private sizeCanvas() {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
  }

  // -------------------------------------------------------------------------------------------
  // world generation
  // -------------------------------------------------------------------------------------------

  private build() {
    const rng = mulberry32(SEED);
    this.noise = new Noise(rng);
    const W = (this.W = window.innerWidth);
    const H = (this.H = window.innerHeight);
    if (!this.built) this.maxDpr = 1.75;
    this.sizeCanvas();
    this.unit = clamp(Math.min(W, H * 1.5) / 1000, 0.5, 1.35);
    const res = Math.min(window.devicePixelRatio || 1, 1.5);

    this.buildBackground();
    this.buildAtmosphere(rng);
    this.farMargin = 40;
    this.farBake = this.bakeLayer(rng, res, { per: 16, yA: 0.42, yB: 0.66, hA: 0.14, hB: 0.4, haze: 0.74, hazeColor: HAZE_FAR, blur: 2.2, conifer: 0.6, fill: true });
    this.midBake = this.bakeLayer(rng, res, { per: 38, yA: 0.56, yB: 0.82, hA: 0.28, hB: 0.58, haze: 0.46, hazeColor: HAZE, blur: 1.1, conifer: 0.5, fill: false });
    this.buildLayers(rng, res);
    this.buildPlants(rng, res);
    this.buildTrunks(rng, res);
    this.buildLeafSprites(rng);
    this.buildCeilings(rng);
    this.buildCanopies(rng);
    this.buildParticles(rng);
    this.built = true;
    this.opts.onLayout?.(W, H);
  }

  private buildBackground() {
    const { W, H } = this;
    const { c, ctx } = makeCanvas(W / 2, H / 2);
    ctx.scale(0.5, 0.5);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgba(SKY_TOP));
    g.addColorStop(0.45, rgba(SKY_MID));
    g.addColorStop(1, rgba(SKY_LOW));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const lx = W * 0.1;
    const ly = -H * 0.08;
    const r = Math.max(W, H) * 1.05;
    const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
    glow.addColorStop(0, "rgba(255,246,218,0.85)");
    glow.addColorStop(0.25, "rgba(236,240,206,0.35)");
    glow.addColorStop(0.6, "rgba(160,210,190,0.08)");
    glow.addColorStop(1, "rgba(160,210,190,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    this.bg = c;

    const v = makeCanvas(W / 2, H / 2);
    v.ctx.scale(0.5, 0.5);
    const vg = v.ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, "rgba(4,14,12,0)");
    vg.addColorStop(0.7, "rgba(4,14,12,0.3)");
    vg.addColorStop(1, "rgba(2,8,7,0.72)");
    v.ctx.fillStyle = vg;
    v.ctx.fillRect(0, 0, W, H);
    // darker floor
    const fg = v.ctx.createLinearGradient(0, H * 0.7, 0, H);
    fg.addColorStop(0, "rgba(3,10,8,0)");
    fg.addColorStop(1, "rgba(3,10,8,0.45)");
    v.ctx.fillStyle = fg;
    v.ctx.fillRect(0, H * 0.7, W, H * 0.3);
    this.vignette = v.c;
  }

  private buildAtmosphere(rng: Rng) {
    const { W, H, noise } = this;
    this.beamImg = makeBeam(noise, RAY);
    this.glowImg = makeGlow([255, 248, 222]);
    this.warmGlow = makeGlow([255, 176, 96], 64);
    this.fireGlow = makeGlow([226, 255, 128]);
    for (const h of HEROES) this.moteGlows[h.id] = makeGlow(SEASON_MOTE[h.id]);
    // evening light pours in warm from the upper left and cools toward the forest floor
    const gf = this.ctx.createLinearGradient(0, 0, W * 0.6, H);
    gf.addColorStop(0, "rgb(255, 170, 70)");
    gf.addColorStop(0.55, "rgb(236, 120, 60)");
    gf.addColorStop(1, "rgb(120, 60, 90)");
    this.goldenFill = gf;
    this.grain = makeGrain(rng);
    this.grainPattern = this.ctx.createPattern(this.grain, "repeat");

    // Sun shafts, concentrated toward the upper-left where the light breaks through.
    this.beams = [];
    const span = W + H * 0.9;
    const n = Math.round(clamp(W / 170, 6, 12));
    for (let i = 0; i < n; i++) {
      const cluster = rng() < 0.7;
      const x0 = cluster ? range(rng, -0.55, 0.35) * span * 0.75 : range(rng, -0.4, 0.75) * W;
      this.beams.push({
        x0,
        w: range(rng, 26, cluster ? 190 : 90) * this.unit,
        base: range(rng, 0.45, cluster ? 1 : 0.6),
        seed: rng() * 100,
        ox: 0,
        oy: 0,
        I: 0,
      });
    }
    // one broad wash of scattered light
    this.beams.push({ x0: -W * 0.1, w: W * 0.6, base: 0.32, seed: 7, ox: 0, oy: 0, I: 0 });

    this.mists = [
      { tex: makeMist(noise, HAZE_FAR, 0, 0.55), y: H * 0.5, h: H * 0.42, z: 0.08, alpha: 0.6, speed: 5, scale: 1.6, off: 0, seed: 1 },
      { tex: makeMist(noise, MIST, 17, 0.5), y: H * 0.66, h: H * 0.4, z: 0.25, alpha: 0.55, speed: 9, scale: 1.3, off: 0, seed: 2 },
      { tex: makeMist(noise, MIST, 41, 0.5), y: H * 0.8, h: H * 0.38, z: 0.55, alpha: 0.5, speed: 14, scale: 1.1, off: 0, seed: 3 },
      { tex: makeMist(noise, MIST, 73, 0.6), y: H * 0.93, h: H * 0.22, z: 0.8, alpha: 0.32, speed: 20, scale: 0.9, off: 0, seed: 4 },
    ];
    for (const m of this.mists) m.off = rng() * 1000;
  }

  /** Distant trees barely move, so each distant band is painted once into a single blurred image. */
  private bakeLayer(
    rng: Rng,
    res: number,
    o: { per: number; yA: number; yB: number; hA: number; hB: number; haze: number; hazeColor: RGB; blur: number; conifer: number; fill: boolean },
  ) {
    const { W, H } = this;
    const margin = this.farMargin;
    const r = res * (o.blur > 1.5 ? 0.6 : 0.8);
    const { c, ctx } = makeCanvas((W + margin * 2) * r, H * r);
    ctx.scale(r, r);
    const items: { x: number; y: number; h: number; kind: number; color: RGB }[] = [];
    const count = Math.round(W / o.per);
    for (let i = 0; i < count; i++) {
      items.push({
        x: rng() * (W + margin * 2),
        y: H * range(rng, o.yA, o.yB),
        h: H * range(rng, o.hA, o.hB),
        kind: rng() < o.conifer ? 0 : 1,
        color: pick(rng, AUTUMN),
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      const depth = smoothstep(o.yA, o.yB, it.y / H);
      const haze = o.haze * (1.08 - depth * 0.35);
      if (it.kind === 0) {
        paintConifer(ctx, rng, it.x, it.y, it.h, {
          dark: mix(CON_DARK, o.hazeColor, haze),
          lit: mix(CON_LIT, [230, 240, 220], haze * 0.8),
          light: LIGHT,
        });
      } else {
        paintBroadleaf(ctx, rng, it.x, it.y, it.h * 0.7, {
          leaf: mix(it.color, o.hazeColor, haze * 0.9),
          bark: mix(BARK, o.hazeColor, haze),
          shadow: mix(CON_DARK, o.hazeColor, haze),
          light: LIGHT,
        });
      }
    }
    if (o.fill) {
      // fill beneath so the far slope reads as a continuous wooded hill
      ctx.globalCompositeOperation = "destination-over";
      const g = ctx.createLinearGradient(0, H * o.yA, 0, H);
      g.addColorStop(0, rgba(mix(CON_DARK, o.hazeColor, o.haze * 0.9), 0));
      g.addColorStop(0.3, rgba(mix(CON_DARK, o.hazeColor, o.haze * 0.8)));
      g.addColorStop(1, rgba(mix(CON_DARK, HAZE, 0.45)));
      ctx.fillStyle = g;
      ctx.fillRect(0, H * o.yA, W + margin * 2, H * (1 - o.yA));
      ctx.globalCompositeOperation = "source-over";
    }
    return blurred(c, o.blur * r);
  }

  private buildLayers(rng: Rng, res: number) {
    const { W, H, noise } = this;
    const specs = [
      { z: 0.42, per: 85, yA: 0.72, yB: 0.98, hA: 0.5, hB: 0.95, haze: 0.34, blur: 0.6, mix: [0.6, 0.2, 0.2], slices: 5, flex: 0.8 },
      { z: 0.68, per: 210, yA: 0.97, yB: 1.1, hA: 0.95, hB: 1.3, haze: 0.1, blur: 0, mix: [0.25, 0, 0.75], slices: 6, flex: 1 },
    ];
    this.layers = [];
    for (const sp of specs) {
      const trees: Tree[] = [];
      const count = Math.max(3, Math.round(W / sp.per));
      for (let i = 0; i < count; i++) {
        const y = H * range(rng, sp.yA, sp.yB);
        let x = ((i + range(rng, 0.1, 0.9)) / count) * (W + 160) - 80;
        if (sp.z > 0.6 && x > W * 0.3 && x < W * 0.7 && rng() < 0.6) x = rng() < 0.5 ? W * range(rng, 0.05, 0.3) : W * range(rng, 0.7, 0.95);
        const h = H * range(rng, sp.hA, sp.hB);
        const roll = rng();
        let sprite: Sprite;
        let flex = 1;
        if (roll < sp.mix[0]) {
          sprite = makeConifer(rng, { h, res, haze: HAZE, hazeAmt: sp.haze, blur: sp.blur, light: LIGHT, dark: CON_DARK, lit: CON_LIT });
        } else if (roll < sp.mix[0] + sp.mix[1]) {
          sprite = makeBroadleaf(rng, {
            h: Math.min(h * 0.7, H * 0.5),
            res,
            haze: HAZE,
            hazeAmt: sp.haze,
            blur: sp.blur,
            light: LIGHT,
            leaf: pick(rng, AUTUMN),
            bark: BARK,
            shadow: CON_DARK,
          });
          flex = 1.3;
        } else {
          sprite = makeTrunk(rng, noise, {
            h: y + 20,
            w: range(rng, 10, 26) * this.unit * (sp.z > 0.6 ? 1.6 : 1),
            res,
            bark: mix(BARK, [70, 66, 52], 0.3),
            light: LIGHT,
            haze: HAZE,
            hazeAmt: sp.haze * 1.25 + 0.05,
            blur: sp.blur,
            lean: range(rng, -0.025, 0.025),
          });
          flex = 0.25;
        }
        trees.push({
          sprite,
          x,
          y,
          flex: h * 0.0075 * sp.flex * flex,
          freq: range(rng, 0.22, 0.45) / Math.sqrt(h / 500),
          phase: rng() * TAU,
          seed: rng() * 100,
          slices: sp.slices,
          s: 0,
          sv: 0,
        });
      }
      trees.sort((a, b) => a.y - b.y);
      this.layers.push({ z: sp.z, trees });
    }
  }

  private buildPlants(rng: Rng, res: number) {
    const { W, H, unit } = this;
    const make = (front: boolean): Plant[] => {
      const out: Plant[] = [];
      const count = Math.round(W / (front ? 85 : 60));
      for (let i = 0; i < count; i++) {
        const size = H * (front ? range(rng, 0.1, 0.2) : range(rng, 0.06, 0.12)) * clamp(unit, 0.75, 1.2);
        const opts = {
          size,
          res,
          dark: front ? ([6, 18, 12] as RGB) : ([16, 40, 32] as RGB),
          lit: front ? ([62, 100, 40] as RGB) : ([88, 128, 86] as RGB),
          haze: HAZE,
          hazeAmt: front ? 0.04 : 0.32,
          light: LIGHT,
        };
        const sprite = rng() < (front ? 0.9 : 0.6) ? makeFern(rng, opts) : makeBush(rng, { ...opts, size: opts.size * 0.7 });
        out.push({
          sprite,
          x: ((i + rng()) / count) * (W + 100) - 50,
          y: front ? H + range(rng, 0.0, 0.06) * H : H * range(rng, 0.93, 1.0),
          flex: size * (front ? 0.05 : 0.03),
          phase: rng() * TAU,
          s: 0,
          sv: 0,
        });
      }
      return out.sort((a, b) => a.y - b.y);
    };
    this.backPlants = make(false);
    this.frontPlants = make(true);
  }

  private buildTrunks(rng: Rng, res: number) {
    const { W, H, noise } = this;
    // the four section trees: different species, rooted in the ground, rising up into the canopy
    this.trunks = heroLayout(W, H).map((place, i) => {
      const species = HEROES[i].species;
      const h = place.baseY + H * 0.16;
      return {
        sprite: makeTrunk(rng, noise, {
          h,
          w: place.w,
          res,
          bark: BARK_OF[species],
          light: LIGHT,
          haze: HAZE,
          hazeAmt: 0.05,
          blur: 0,
          lean: range(rng, -0.012, 0.012),
          kind: species,
          roots: species === "oak" ? 1 : species === "birch" ? 0.45 : 0.75,
        }),
        x: place.x,
        y: place.baseY,
        z: 0.92,
        hero: place.id,
        place,
        hl: 0,
        sw: 0,
        flex: species === "birch" ? 1.1 : 0.6,
        freq: 0.18,
        phase: rng() * TAU,
        seed: rng() * 100,
        slices: 6,
        s: 0,
        sv: 0,
      } as Tree;
    });
    // out-of-focus trunks right in front of us at the edges of wide screens
    if (W >= 1000) {
      for (const side of [-1, 1]) {
        const w = clamp(W * 0.06, 70, 140);
        this.trunks.push({
          sprite: makeTrunk(rng, noise, {
            h: H * 1.2,
            w,
            res: Math.min(res, 1),
            bark: mix(BARK, [10, 14, 12], 0.35),
            light: LIGHT,
            haze: HAZE,
            hazeAmt: 0,
            blur: 2.5,
            lean: side * 0.01,
            roots: 0.4,
          }),
          x: side < 0 ? -w * 0.15 : W + w * 0.15,
          y: H * 1.08,
          z: 1.05,
          flex: 0.3,
          freq: 0.15,
          phase: rng() * TAU,
          seed: rng() * 100,
          slices: 4,
          s: 0,
          sv: 0,
        });
      }
    }
  }

  /** Two baked layers of dense leaves across the top of the screen, with gaps where the sky shows. */
  private buildCeilings(rng: Rng) {
    const { W, H, noise, unit } = this;
    const narrow = isNarrow(W);
    const make = (far: boolean): Ceiling => {
      const margin = 60;
      const cw = W + margin * 2;
      const ch = Math.round(H * (narrow ? 0.34 : 0.4));
      const res = Math.min(window.devicePixelRatio || 1, far ? 1 : 1.5);
      const { c, ctx } = makeCanvas(cw * res, ch * res);
      const seed = far ? 11.3 : 4.7;
      // the lower edge of the leaf mass: high over the clearing in the middle, lower at the sides
      const edge = (x: number) => {
        const sx = clamp((x - margin) / W, 0, 1);
        const side = Math.pow(Math.abs(sx - 0.5) * 2, 1.4);
        const n = noise.fbm1(x * 0.006 + seed, 3);
        return H * ((narrow ? 0.1 : 0.12) + side * (narrow ? 0.12 : 0.26) + n * 0.08) * (far ? 0.8 : 1);
      };
      // twigs that hold it up
      ctx.setTransform(res, 0, 0, res, 0, 0);
      ctx.lineCap = "round";
      ctx.strokeStyle = rgba(far ? mix(TWIG, HAZE, 0.5) : TWIG, far ? 0.7 : 0.9);
      for (let i = 0; i < cw / 60; i++) {
        let x = rng() * cw;
        let y = rng() * edge(x) * 0.6;
        let a = Math.PI / 2 + range(rng, -1.1, 1.1);
        let w = range(rng, 1.2, 3.5) * unit;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 8; k++) {
          a += range(rng, -0.3, 0.3);
          x += Math.cos(a) * 18 * unit;
          y += Math.sin(a) * 12 * unit;
          ctx.lineTo(x, y);
        }
        ctx.lineWidth = w;
        ctx.stroke();
        w *= 0.7;
      }
      const atlas = far ? this.bgLeaves : this.fgLeaves;
      const size = (far ? 17 : 25) * unit;
      const n = Math.round(((cw * ch) / (size * size)) * (far ? 4.2 : 5.5));
      for (let i = 0; i < n; i++) {
        const x = rng() * cw;
        const y = Math.pow(rng(), 1.15) * ch;
        const e = edge(x);
        if (y > e && rng() > Math.exp(-(y - e) / (size * 1.2))) continue;
        const gap = noise.fbm2(x * 0.0075 + seed, y * 0.011, 3);
        if (gap > 0.26 && rng() < 0.92) continue;
        const sx = (x - margin) / W;
        // dense leaf mass is dark from below; leaves at the edge of a gap catch the light
        const lightness =
          0.04 + smoothstep(-0.12, 0.26, gap) * 0.7 + clamp(1 - sx * 1.4, 0, 1) * 0.22 + (y / Math.max(1, e)) * 0.1 + (rng() - 0.5) * 0.4 + (far ? 0.1 : 0);
        const tone = clamp(Math.floor(lightness * FG_TONES), 0, FG_TONES - 1);
        const pair = atlas[tone][rng() < 0.45 ? 0 : 1];
        const spr = rng() < 0.7 ? pair.top : pair.under;
        const a = Math.PI / 2 + range(rng, -1.3, 1.3);
        const s = size * range(rng, 0.7, 1.2);
        const sy = range(rng, 0.45, 1);
        const ca = Math.cos(a) * s * res;
        const sa = Math.sin(a) * s * res;
        ctx.setTransform(ca, sa, -sa * sy, ca * sy, x * res, y * res);
        ctx.drawImage(spr.img, 0, -spr.aspect / 2, 1, spr.aspect);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (far) {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = rgba(HAZE, 0.3);
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.globalCompositeOperation = "source-over";
      }
      return { img: far ? blurred(c, 1.4 * res) : c, margin, h: ch, z: far ? 0.62 : 0.88 };
    };
    this.ceilings = [make(true), make(false)];
  }

  private buildLeafSprites(rng: Rng) {
    if (this.fgLeaves.length) return; // independent of screen size
    const shapes: LeafShape[] = ["broad", "ovate"];
    for (let t = 0; t < FG_TONES; t++) {
      const col = fgTone(t);
      this.fgLeaves.push(
        shapes.map((s) => ({
          top: makeLeaf(rng, s, col, { backlit: t / (FG_TONES - 1), px: 96 }),
          under: makeLeaf(rng, s, col, { underside: true, px: 96 }),
        })),
      );
      const bcol = mix(col, HAZE, 0.38);
      this.bgLeaves.push(
        shapes.map((s) => ({
          top: makeLeaf(rng, s, bcol, { backlit: t / (FG_TONES - 1), px: 56 }),
          under: makeLeaf(rng, s, bcol, { underside: true, px: 56 }),
        })),
      );
    }
    for (const sp of Object.keys(SPECIES_LEAVES) as Species[]) {
      const def = SPECIES_LEAVES[sp];
      const tones: LeafPair[][] = [];
      for (let t = 0; t < FG_TONES; t++) {
        const f = t / (FG_TONES - 1);
        const col = f < 0.5 ? mix(def.ramp[0], def.ramp[1], f * 2) : mix(def.ramp[1], def.ramp[2], (f - 0.5) * 2);
        tones.push(
          def.shapes.map((s) => ({
            top: makeLeaf(rng, s, col, { backlit: f, px: 96 }),
            under: makeLeaf(rng, s, col, { underside: true, px: 96 }),
          })),
        );
      }
      this.speciesLeaves[sp] = tones;
    }
    for (const col of FALL_TONES) {
      for (const s of shapes) {
        this.fallLeaves.push({
          top: makeLeaf(rng, s, col, { backlit: 0.7, px: 64 }),
          under: makeLeaf(rng, s, col, { underside: true, px: 64 }),
        });
      }
    }
  }

  private buildCanopies(rng: Rng) {
    const { W, H, unit: u } = this;
    const narrow = isNarrow(W);
    this.canopies = [
      // back canopy: hazier, smaller leaves, spanning the top
      this.growCanopy(rng, -W * 0.04, H * 0.02, -0.12, W * 0.55, 9 * u, 20 * u, true, 0.85),
      this.growCanopy(rng, W * 1.04, -H * 0.02, Math.PI + 0.16, W * 0.5, 9 * u, 20 * u, true, 0.85),
      this.growCanopy(rng, W * 0.46, -H * 0.08, Math.PI / 2 - 0.55, H * 0.3, 6 * u, 18 * u, true, 0.85),
    ];
    // each section tree reaches its limbs out into the canopy
    for (const tr of this.trunks) {
      if (!tr.hero || !tr.place) continue;
      const species = HEROES.find((h) => h.id === tr.hero)!.species;
      const def = SPECIES_LEAVES[species];
      const sp = tr.sprite as TrunkSprite;
      const reach = Math.max(W * (narrow ? 0.26 : 0.15), H * 0.17);
      const spreadF = species === "oak" ? 1.25 : species === "birch" ? 0.8 : 1;
      const lo = narrow ? 0.85 : 0.7;
      const limbs = [
        { above: H * range(rng, lo + 0.08, lo + 0.13), side: -1, len: reach * spreadF },
        { above: H * range(rng, lo + 0.19, lo + 0.25), side: 1, len: reach * spreadF * 1.05 },
        { above: H * range(rng, lo, lo + 0.05), side: rng() < 0.5 ? -1 : 1, len: reach * 0.6 * spreadF },
      ];
      if (species === "oak" && !narrow) limbs.push({ above: H * 0.62, side: 1, len: reach * 0.55 });
      for (const l of limbs) {
        const half = sp.halfAt(l.above);
        const ax = tr.x + sp.centerAt(l.above) + l.side * half * 0.55;
        const ay = tr.y - l.above;
        // birches reach up, oaks spread wide
        const lift = species === "birch" ? 0.95 : species === "oak" ? 0.35 : 0.6;
        const a = l.side < 0 ? -Math.PI + lift : -lift;
        const c = this.growCanopy(rng, ax, ay, a, l.len, half * 0.42, def.size * u, false, tr.z ?? 0.92, this.speciesLeaves[species]!, def.twig);
        c.tree = tr;
        c.limb = mix(BARK_OF[species], [8, 10, 8], species === "birch" ? 0.12 : 0.2);
        c.above = l.above;
        c.hero = tr.hero;
        this.canopies.push(c);
      }
    }
    // Thin the leaves around the name in the clearing so it reads against open sky, not foliage.
    const clear = narrow
      ? // on phones the name sits just above the first row of signs (see .stage-title)
        { x: W * 0.5, y: H > 520 ? H * 0.6 - 160 : 110, rx: W * 0.5, ry: H * 0.13 }
      : { x: W * 0.5, y: H * 0.41, rx: Math.max(W * 0.25, 330), ry: H * 0.18 };
    // assign leaf tones from where they ended up in the light
    for (const c of this.canopies) {
      this.poseCanopy(c, 0, 0);
      c.leaves = c.leaves.filter((l) => {
        const s = c.segs[l.seg];
        const d = Math.hypot((lerp(s.x0, s.x1, l.t) - clear.x) / clear.rx, (lerp(s.y0, s.y1, l.t) - clear.y) / clear.ry);
        return rng() < smoothstep(0.7, 1.15, d);
      });
      const levels = c.atlas.length;
      for (const l of c.leaves) {
        const s = c.segs[l.seg];
        const x = lerp(s.x0, s.x1, l.t);
        const y = lerp(s.y0, s.y1, l.t);
        const d = Math.hypot(x - W * 0.1, y + H * 0.1) / Math.hypot(W, H);
        const patch = this.noise.fbm2(x * 0.006, y * 0.006, 3);
        const b = 0.95 - d * 0.75 + patch * 0.6 + (rng() - 0.5) * 0.35 + (y < H * 0.25 ? 0.12 : -0.05) + (c.hero ? HERO_TONE_LIFT[c.hero] : 0);
        l.tone = clamp(Math.floor(b * levels), 0, levels - 1);
      }
    }
  }

  private growCanopy(
    rng: Rng,
    ax: number,
    ay: number,
    base: number,
    length: number,
    thick: number,
    leafSize: number,
    back: boolean,
    z: number,
    atlas?: LeafPair[][],
    twig?: RGB,
  ): Canopy {
    const shapes = atlas ? atlas[0].length : 2;
    const segs: Seg[] = [];
    const leaves: Leaf[] = [];
    const u = this.unit;
    const leafAt = (seg: number, t: number, rel: number, abs: number) => {
      rel += angleDiff(Math.PI / 2, abs + rel) * range(rng, 0.12, 0.38);
      leaves.push({
        seg,
        t,
        rel,
        size: leafSize * range(rng, 0.68, 1.15),
        tone: 0,
        shape: shapes > 1 ? (rng() < 0.45 ? 0 : 1) : 0,
        theta: 0,
        omega: 0,
        flip: 0,
        flipV: 0,
        sens: range(rng, 0.4, 1.25),
        sign: rng() < 0.5 ? -1 : 1,
        seed: rng() * 1000,
      });
    };
    const limb = (parent: number, relStart: number, absParent: number, budget: number, th: number, depth: number) => {
      let prev = parent;
      let abs = absParent;
      let remaining = budget;
      let side = rng() < 0.5 ? -1 : 1;
      const segLen = clamp(budget / 8, 9 * u, 55 * u);
      const nSeg = Math.max(1, budget / segLen);
      // thick limbs taper gently so they don't read as stubs
      const taper = clamp(Math.pow(1 / th, 1 / nSeg), th > 10 * u ? 0.86 : 0.78, 0.97);
      let count = 0;
      while (remaining > segLen * 0.4) {
        const len = Math.min(remaining, segLen * range(rng, 0.75, 1.25));
        let rel = count === 0 ? relStart : range(rng, -0.2, 0.2);
        if (count > 0) rel += angleDiff(Math.PI / 2, abs + rel) * clamp(0.018 / (th / u), 0.002, 0.03);
        abs += rel;
        const f = 0.45 + 2 / Math.sqrt(th / u + 0.5);
        const k = (TAU * f) ** 2;
        segs.push({
          parent: prev,
          rest: rel,
          len,
          thick: th,
          k,
          c: 2 * 0.2 * Math.sqrt(k),
          windGain: (k * 0.016) / Math.pow(th / u, 1.25),
          cursorGain: 34 / Math.pow(th / u, 0.8),
          theta: 0,
          omega: 0,
          seed: rng() * 1000,
          a: abs,
          x0: 0,
          y0: 0,
          x1: 0,
          y1: 0,
        });
        const idx = segs.length - 1;
        if (th < 3.4 * u) {
          const n = Math.max(1, Math.round(len / (leafSize * 0.3)));
          for (let j = 0; j < n; j++) {
            const sd = j % 2 === 0 ? 1 : -1;
            leafAt(idx, (j + range(rng, 0.2, 0.8)) / n, sd * range(rng, 0.4, 1.3), abs);
          }
        }
        if (th < 7 * u && rng() < (th < 3.4 * u ? 0.45 : 0.8)) {
          // a spray of leaves on a short twig we don't bother drawing
          const sd = rng() < 0.5 ? -1 : 1;
          const t = rng();
          const m = 3 + Math.floor(rng() * 4);
          const dir = sd * range(rng, 0.7, 1.4);
          for (let j = 0; j < m; j++) leafAt(idx, t, dir + ((j / (m - 1)) - 0.5) * 1.4, abs);
        }
        const pBranch = [0.55, 0.5, 0.42, 0.3, 0][depth] ?? 0;
        if (count > 0 && rng() < pBranch && th > 1.3 * u && remaining > segLen * 1.6) {
          limb(idx, side * range(rng, 0.35, 0.95), abs, remaining * range(rng, 0.42, 0.8), th * 0.64, depth + 1);
          side = -side;
        }
        prev = idx;
        remaining -= len;
        th = Math.max(0.8 * u, th * taper);
        count++;
      }
      const n = 3 + Math.floor(rng() * 4);
      for (let i = 0; i < n; i++) leafAt(prev, 1, ((i / (n - 1)) - 0.5) * 1.9 + range(rng, -0.15, 0.15), abs);
    };
    limb(-1, 0, base, length, thick, 0);
    return {
      ax,
      ay,
      base,
      z,
      segs,
      leaves,
      twig: twig ?? (back ? mix(TWIG, HAZE, 0.4) : TWIG),
      back,
      atlas: atlas ?? (back ? this.bgLeaves : this.fgLeaves),
    };
  }

  private buildParticles(rng: Rng) {
    const { W, H } = this;
    const area = (W * H) / (1600 * 900);
    this.motes = Array.from({ length: Math.round(150 * clamp(area, 0.35, 1.6)) }, () => ({
      x: rng() * W,
      y: rng() * H,
      vx: 0,
      vy: 0,
      r: range(rng, 0.5, 1.9),
      ph: rng() * TAU,
      z: rng(),
    }));
    this.fallers = Array.from({ length: Math.round(16 * clamp(area, 0.5, 1.5)) }, () => this.spawnFaller(rng, true));
  }

  private spawnFaller(rng: Rng = Math.random, anywhere = false): Faller {
    const { W, H } = this;
    const z = range(rng, 0.35, 1.25);
    return {
      x: range(rng, -0.25, 0.95) * W,
      y: anywhere ? rng() * H : -40 - rng() * H * 0.3,
      vx: 0,
      vy: 20,
      rot: rng() * TAU,
      vr: range(rng, -2.5, 2.5),
      flip: rng() * TAU,
      vf: range(rng, 1.5, 5) * (rng() < 0.5 ? -1 : 1),
      size: range(rng, 14, 26) * z * this.unit,
      sprite: Math.floor(rng() * this.fallLeaves.length),
      z,
      ph: rng() * TAU,
      freq: range(rng, 0.8, 1.8),
      pair: this.season && rng() < 0.8 ? this.seasonLeaf(rng) : undefined,
    };
  }

  /** A leaf (or petal) from the chosen tree. */
  private seasonLeaf(rng: Rng): LeafPair | undefined {
    const hero = HEROES.find((h) => h.id === this.season);
    const atlas = hero && this.speciesLeaves[hero.species];
    if (!atlas?.length) return undefined;
    const tone = atlas[Math.min(atlas.length - 1, 2 + Math.floor(rng() * (atlas.length - 2)))];
    return tone[Math.floor(rng() * tone.length)];
  }

  // -------------------------------------------------------------------------------------------
  // simulation
  // -------------------------------------------------------------------------------------------

  /** Slowly varying gust strength, 0.25 (gentle breeze) .. 1 (gust). */
  private gust(t: number) {
    const n = this.noise.fbm1(t * 0.085 + 3.1, 3);
    return 0.25 + 0.75 * smoothstep(-0.28, 0.55, n);
  }

  /** Gusts roll across the screen from left to right. */
  private windAt(x: number) {
    return this.gust(this.t - (x / this.W) * 1.8);
  }

  private poseCanopy(c: Canopy, ox: number, oy: number) {
    const segs = c.segs;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s.parent >= 0) {
        const p = segs[s.parent];
        s.a = p.a + s.rest + s.theta;
        s.x0 = p.x1;
        s.y0 = p.y1;
      } else {
        s.a = c.base + s.rest + s.theta;
        s.x0 = c.ax + ox;
        s.y0 = c.ay + oy;
      }
      s.x1 = s.x0 + Math.cos(s.a) * s.len;
      s.y1 = s.y0 + Math.sin(s.a) * s.len;
    }
  }

  private update(dt: number, elapsed = dt) {
    this.t += dt;
    // the light turns slowly: about a second to change season, a few to change the hour
    const ks = 1 - Math.exp(-dt * 2.2);
    const kt = 1 - Math.exp(-dt * 0.8);
    this.seasonAmt = lerp(this.seasonAmt, this.season ? 1 : 0, ks);
    for (let i = 0; i < 3; i++) this.tint[i] = lerp(this.tint[i], this.tintTarget[i], ks);
    this.golden = lerp(this.golden, this.time === "golden" ? 1 : 0, kt);
    this.night = lerp(this.night, this.time === "night" ? 1 : 0, kt);
    const { t, noise, mouse: m, W, H } = this;
    // cursor velocity from movement since the last frame, so it works at any frame rate
    if (elapsed > 0) {
      const span = clamp(elapsed, 1 / 240, 0.25);
      m.vx = lerp(m.vx, clamp(m.ax / span, -5000, 5000), 0.5);
      m.vy = lerp(m.vy, clamp(m.ay / span, -5000, 5000), 0.5);
      m.ax = m.ay = 0;
    }
    // test against the path the cursor swept this frame, not just where it ended up
    const sx0 = m.px;
    const sy0 = m.py;
    const sdx = m.x - m.px;
    const sdy = m.y - m.py;
    const sl2 = sdx * sdx + sdy * sdy || 1e-6;
    const near2 = (x: number, y: number) => {
      const q = clamp(((x - sx0) * sdx + (y - sy0) * sdy) / sl2, 0, 1);
      const ex = x - sx0 - sdx * q;
      const ey = y - sy0 - sdy * q;
      return ex * ex + ey * ey;
    };
    const mvx = m.vx * 0.001;
    const mvy = m.vy * 0.001;
    const speed = Math.hypot(mvx, mvy);
    const touching = m.active && speed > 0.02;
    const R = 165 * clamp(this.unit, 0.8, 1.2);
    const R2 = R * R;

    const tx = m.active ? m.x / W - 0.5 : 0;
    const ty = m.active ? m.y / H - 0.5 : 0;
    const pk = Math.min(1, dt * 1.8);
    this.par.x += (tx - this.par.x) * pk;
    this.par.y += (ty - this.par.y) * pk;

    // trees: wind sway is analytic, the cursor adds a damped spring on top
    const springTree = (tr: Tree, z: number, top: number) => {
      const k = (TAU * tr.freq) ** 2;
      let push = 0;
      if (touching) {
        const sx = tr.x + this.ox(z);
        const dx = Math.abs(m.x - sx);
        const half = tr.sprite.w * 0.4;
        if (dx < half && m.y > top && m.y < tr.y) push = mvx * (1 - dx / half) * 260 * (tr.flex / 6);
      }
      tr.sv += (push - k * tr.s - 2 * 0.25 * Math.sqrt(k) * tr.sv) * dt;
      tr.s += tr.sv * dt;
    };
    for (const L of this.layers) for (const tr of L.trees) springTree(tr, L.z, tr.y - tr.sprite.ay);
    for (const tr of this.trunks) {
      springTree(tr, tr.z ?? 0.92, 0);
      tr.sw = this.treeSway(tr);
      if (tr.hero) {
        const target = tr.hero === this.focus ? 1 : 0;
        tr.hl = (tr.hl ?? 0) + (target - (tr.hl ?? 0)) * Math.min(1, dt * 5);
      }
    }
    const springPlant = (p: Plant, z: number) => {
      const k = (TAU * 0.9) ** 2;
      let push = 0;
      if (touching) {
        const sx = p.x + this.ox(z);
        const dx = Math.abs(m.x - sx);
        const half = p.sprite.w * 0.45;
        if (dx < half && m.y > p.y - p.sprite.h && m.y < p.y + 10) push = mvx * (1 - dx / half) * 900 * (p.flex / 8);
      }
      p.sv += (push - k * p.s - 2 * 0.22 * Math.sqrt(k) * p.sv) * dt;
      p.s += p.sv * dt;
    };
    for (const p of this.backPlants) springPlant(p, 0.75);
    for (const p of this.frontPlants) springPlant(p, 0.98);

    // branches and leaves
    let energy = 0;
    for (const c of this.canopies) {
      let ox = this.ox(c.z);
      const oy = this.oy(c.z);
      if (c.tree && c.above) ox += (c.tree.sw ?? 0) * Math.pow(c.above / c.tree.sprite.ay, 1.7);
      this.poseCanopy(c, ox, oy);
      for (const s of c.segs) {
        const dx = Math.cos(s.a);
        const dy = Math.sin(s.a);
        const w = this.windAt(s.x1);
        const fx = w * (0.75 + 0.6 * noise.noise1(t * 0.9 + s.seed));
        const fy = noise.noise1(t * 1.3 + s.seed * 1.7) * 0.7 * (0.3 + w);
        let torque = (dx * fy - dy * fx) * s.windGain;
        if (touching) {
          const d2 = near2(s.x1, s.y1);
          if (d2 < R2) {
            const fall = (1 - Math.sqrt(d2) / R) ** 2;
            torque += (dx * mvy - dy * mvx) * fall * s.cursorGain * s.k * 0.013;
          }
        }
        s.omega += (torque - s.k * s.theta - s.c * s.omega) * dt;
        s.theta += s.omega * dt;
        s.theta = clamp(s.theta, -0.6, 0.6);
      }
      for (const l of c.leaves) {
        const s = c.segs[l.seg];
        const a = s.a + l.rel + l.theta;
        const x = s.x0 + (s.x1 - s.x0) * l.t;
        const y = s.y0 + (s.y1 - s.y0) * l.t;
        const w = this.windAt(x);
        let acc = LEAF_K * 0.09 * noise.noise1(t * 2.4 + l.seed) * (0.3 + w);
        let facc = FLIP_K * 0.55 * noise.noise1(t * 1.7 + l.seed * 1.3) * w * w * l.sens;
        if (touching) {
          const d2 = near2(x + Math.cos(a) * l.size * 0.5, y + Math.sin(a) * l.size * 0.5);
          if (d2 < R2) {
            const fall = (1 - Math.sqrt(d2) / R) ** 2;
            acc += (Math.cos(a) * mvy - Math.sin(a) * mvx) * fall * 380;
            facc += speed * fall * 650 * l.sign * l.sens;
            energy += fall * speed;
          }
        }
        l.omega += (acc - LEAF_K * l.theta - LEAF_C * l.omega) * dt;
        l.theta = clamp(l.theta + l.omega * dt, -1.2, 1.2);
        l.flipV += (facc - FLIP_K * l.flip - FLIP_C * l.flipV) * dt;
        l.flip = clamp(l.flip + l.flipV * dt, -2.8, 2.8);
      }
    }
    this.rustle = lerp(this.rustle, clamp(energy / 25, 0, 1), 0.25);

    // falling leaves
    for (let i = 0; i < this.fallers.length; i++) {
      const f = this.fallers[i];
      const w = this.windAt(f.x);
      const sway = Math.sin(t * f.freq * TAU * 0.35 + f.ph);
      f.vx += ((w * 70 + 10) * f.z + sway * 38 - f.vx) * dt * 1.1;
      f.vy += ((22 + 26 * f.z) * (0.75 + 0.5 * Math.abs(Math.cos(t * f.freq * TAU * 0.35 + f.ph))) - f.vy) * dt * 1.4;
      if (touching) {
        const d2 = near2(f.x, f.y);
        if (d2 < R2 * 1.4) {
          const fall = 1 - Math.sqrt(d2 / (R2 * 1.4));
          f.vx += mvx * fall * 900 * dt * 6;
          f.vy += mvy * fall * 900 * dt * 6;
          f.vr += speed * fall * 20 * dt * 6 * Math.sign(f.vr || 1);
        }
      }
      f.vr = clamp(f.vr * (1 - dt * 0.3), -9, 9);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      f.flip += f.vf * dt * (0.6 + w);
      if (f.y > H + 50 || f.x > W + 80 || f.x < -120 || f.y < -H) this.fallers[i] = this.spawnFaller();
    }

    // motes drifting in the light
    for (const p of this.motes) {
      const w = this.windAt(p.x);
      const nx = noise.noise2(p.x * 0.004 + p.ph, t * 0.12);
      const ny = noise.noise2(p.y * 0.004 + 40 + p.ph, t * 0.12);
      p.vx += (nx * 22 + w * 16 * (0.4 + p.z) - p.vx * 0.7) * dt;
      p.vy += (ny * 18 - 2.5 - p.vy * 0.7) * dt;
      if (touching) {
        const d2 = near2(p.x, p.y);
        if (d2 < R2 * 2) {
          const fall = 1 - Math.sqrt(d2 / (R2 * 2));
          p.vx += mvx * fall * 160 * dt * 4;
          p.vy += mvy * fall * 160 * dt * 4;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -10) p.x = W + 10;
      if (p.x > W + 10) p.x = -10;
      if (p.y < -10) p.y = H + 10;
      if (p.y > H + 10) p.y = -10;
    }

    // light: shafts brighten and dim as the canopy above shifts
    const g = this.gust(t);
    for (const b of this.beams) {
      const slow = noise.noise1(t * 0.045 + b.seed) * 0.5 + 0.5;
      const flicker = noise.noise1(t * 1.4 + b.seed * 3) * (0.08 + 0.18 * g);
      b.I = clamp(b.base * (0.45 + 0.75 * slow) * (1 + flicker), 0, 1);
      b.ox = b.x0 + this.ox(0.45) + noise.noise1(t * 0.3 + b.seed) * 10 * g;
      b.oy = -H * 0.15 + this.oy(0.45);
    }
    for (const mb of this.mists) {
      mb.off += (mb.speed + this.windAt(W * 0.5) * mb.speed * 2.2) * dt;
    }

    m.px = m.x;
    m.py = m.y;
    if (this.opts.onAudio && ++this.audioTick % 6 === 0) this.opts.onAudio(g, this.rustle);
  }

  private ox(z: number) {
    return -this.par.x * z * 34;
  }

  private oy(z: number) {
    return -this.par.y * z * 14;
  }

  private beamLight(x: number, y: number) {
    const ca = Math.cos(RAY_ANGLE);
    const sa = Math.sin(RAY_ANGLE);
    const L = this.H * 1.7;
    let sum = 0;
    for (const b of this.beams) {
      const px = x - b.ox;
      const py = y - b.oy;
      const along = px * ca + py * sa;
      if (along < 0 || along > L) continue;
      const perp = (-px * sa + py * ca) / (b.w * 0.5);
      if (perp > 3 || perp < -3) continue;
      const v = along / L;
      sum += b.I * Math.exp(-perp * perp * 2.5) * smoothstep(0, 0.18, v) * (1 - smoothstep(0.45, 1, v));
    }
    return sum;
  }

  // -------------------------------------------------------------------------------------------
  // rendering
  // -------------------------------------------------------------------------------------------

  private render() {
    const { ctx, W, H, dpr, t } = this;
    if (!this.built) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bg, 0, 0, W, H);

    // far hillside
    ctx.drawImage(this.farBake, -this.farMargin + this.ox(0.06), this.oy(0.06), W + this.farMargin * 2, H);
    this.drawMist(this.mists[0]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(this.midBake, -this.farMargin + this.ox(0.2), this.oy(0.2), W + this.farMargin * 2, H);
    this.drawMist(this.mists[1]);
    this.drawLayer(this.layers[0]);
    this.drawRays(1 - this.night * 0.75);
    this.drawMist(this.mists[2]);
    this.drawLayer(this.layers[1]);
    for (const p of this.backPlants) this.drawPlant(p, 0.75);
    this.drawMist(this.mists[3]);
    this.drawFallers(false);
    if (!this.lite) this.drawRays(0.55 * (1 - this.night * 0.75));
    this.drawMotes();
    this.drawCeiling(this.ceilings[0]);
    for (const c of this.canopies) if (c.back) this.drawCanopy(c);
    this.drawCeiling(this.ceilings[1]);
    for (const tr of this.trunks) {
      if (tr.z && tr.z > 1) continue;
      this.drawTree(tr, tr.z ?? 0.92, tr.sw ?? this.treeSway(tr));
      if (tr.hl && tr.hl > 0.01) this.drawHighlight(tr);
    }
    for (const c of this.canopies) if (!c.back) this.drawCanopy(c);
    for (const tr of this.trunks) if (tr.z && tr.z > 1) this.drawTree(tr, tr.z, tr.sw ?? this.treeSway(tr));
    for (const p of this.frontPlants) this.drawPlant(p, 0.98);
    this.drawFallers(true);

    // sun bloom
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "screen";
    const breathe = 0.75 + 0.25 * (this.noise.noise1(t * 0.05 + 9) * 0.5 + 0.5);
    const lx = W * 0.08 + this.ox(0.5);
    const ly = -H * 0.06 + this.oy(0.5);
    const r = Math.max(W, H) * 0.55;
    ctx.globalAlpha = 0.5 * breathe * (1 - this.night * 0.8);
    ctx.drawImage(this.glowImg, lx - r, ly - r, r * 2, r * 2);
    if (this.golden > 0.01) {
      // a low evening sun: wider, warmer bloom
      ctx.globalAlpha = 0.55 * this.golden * breathe;
      const rg = r * 1.35;
      ctx.drawImage(this.warmGlow, lx - rg, ly + H * 0.12 - rg, rg * 2, rg * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.vignette, 0, 0, W, H);
    this.drawGrade();
    this.drawFireflies();
    this.placeAnchors();

    if (!this.lite && this.grainPattern) {
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = 0.07;
      const gx = Math.floor(Math.random() * 160);
      const gy = Math.floor(Math.random() * 160);
      ctx.setTransform(1, 0, 0, 1, -gx, -gy);
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(gx, gy, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  /** Keeps each glass tag on its trunk: the trunk wanders, sways in the wind and shifts with the cursor. */
  private placeAnchors() {
    for (const tr of this.trunks) {
      if (!tr.hero || !tr.place) continue;
      const el = this.anchors[tr.hero];
      if (!el) continue;
      const sp = tr.sprite as TrunkSprite;
      const above = tr.place.baseY - tr.place.tagY;
      const z = tr.z ?? 0.92;
      const dx = sp.centerAt(above) + this.ox(z) + (tr.sw ?? 0) * Math.pow(above / sp.ay, 1.7);
      const dy = this.oy(z);
      el.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
    }
  }

  /** A pool of sunlight on the trunk of the tree under the cursor. */
  private drawHighlight(tr: Tree) {
    const { ctx, dpr } = this;
    const place = tr.place!;
    const hl = tr.hl ?? 0;
    const sp = tr.sprite as TrunkSprite;
    const above = place.baseY - place.tagY;
    const z = tr.z ?? 0.92;
    const x = tr.x + sp.centerAt(above) + this.ox(z) + (tr.sw ?? 0) * Math.pow(above / sp.ay, 1.7);
    const y = place.tagY + this.oy(z);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.32 * hl;
    this.drawTree(tr, z, tr.sw ?? 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.9 * hl;
    const r = Math.max(place.w * 4, 110);
    ctx.drawImage(this.glowImg, x - r, y - r * 1.9, r * 2, r * 3.8);
    ctx.restore();
  }

  private drawCeiling(c: Ceiling | undefined) {
    if (!c) return;
    const { ctx, dpr, t, W } = this;
    const w = this.windAt(W * 0.5);
    // the lower edge swings a little further than the top
    const sway = (w * 4 + Math.sin(t * 0.6 + c.z * 5) * (1.5 + w * 3)) * (c.z > 0.8 ? 1 : 0.6);
    const k = sway / c.h;
    ctx.setTransform(dpr, 0, k * dpr, dpr, (this.ox(c.z) - c.margin) * dpr, this.oy(c.z) * dpr * 0.5);
    ctx.drawImage(c.img, 0, 0, W + c.margin * 2, c.h);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private drawMist(mb: MistBand) {
    const { ctx, W, dpr } = this;
    const w = Math.max(W * mb.scale, 700);
    const breathe = 0.8 + 0.2 * this.noise.noise1(this.t * 0.07 + mb.seed * 5);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = mb.alpha * breathe;
    const ox = this.ox(mb.z);
    let x = -(((mb.off - ox) % w) + w) % w;
    const y = mb.y - mb.h / 2 + this.oy(mb.z);
    for (; x < W; x += w) ctx.drawImage(mb.tex, x, y, w + 1, mb.h);
    ctx.globalAlpha = 1;
  }

  private treeSway(tr: Tree) {
    const w = this.windAt(tr.x);
    const t = this.t;
    return (
      tr.flex *
        (w * 0.9 +
          0.55 * (0.35 + w) * Math.sin(t * tr.freq * TAU + tr.phase) +
          0.45 * (0.3 + w) * this.noise.noise1(t * 0.55 + tr.seed)) +
      tr.s
    );
  }

  private drawLayer(L: Layer) {
    for (const tr of L.trees) this.drawTree(tr, L.z, this.treeSway(tr));
  }

  /** Draws a sprite bent progressively from its base: piecewise skewed slices keep it continuous. */
  private drawTree(tr: Tree, z: number, sway: number) {
    const { ctx, dpr } = this;
    const sp = tr.sprite;
    const img = sp.img;
    const sy = img.height / sp.h;
    const X = tr.x + this.ox(z) - sp.ax;
    const baseY = tr.y + this.oy(z);
    const H = sp.ay; // height above base available in sprite
    const n = tr.slices;
    for (let i = 0; i < n; i++) {
      const h0 = (H * i) / n;
      const h1 = (H * (i + 1)) / n;
      const o0 = sway * Math.pow(h0 / H, 1.7);
      const o1 = sway * Math.pow(h1 / H, 1.7);
      const k = (o1 - o0) / (h1 - h0);
      ctx.setTransform(dpr, 0, -k * dpr, dpr, dpr * (o0 + k * (baseY - h0)), 0);
      const top = sp.ay - h1 - (i === n - 1 ? 0 : 0.75);
      const bottom = sp.ay - h0 + (i === 0 ? sp.h - sp.ay : 0.75);
      const srcY = Math.max(0, top);
      const srcH = bottom - srcY;
      if (srcH <= 0) continue;
      ctx.drawImage(img, 0, srcY * sy, img.width, srcH * sy, X, baseY - sp.ay + srcY, sp.w, srcH);
    }
  }

  private drawPlant(p: Plant, z: number) {
    const { ctx, dpr, t } = this;
    const w = this.windAt(p.x);
    const sway = p.flex * (w * 0.5 + 0.5 * (0.3 + w) * Math.sin(t * 1.3 + p.phase) + 0.4 * this.noise.noise1(t * 0.9 + p.phase)) + p.s;
    const sp = p.sprite;
    const k = sway / sp.ay;
    const X = p.x + this.ox(z) - sp.ax;
    const baseY = p.y + this.oy(z);
    ctx.setTransform(dpr, 0, -k * dpr, dpr, dpr * k * baseY, 0);
    ctx.drawImage(sp.img, X, baseY - sp.ay, sp.w, sp.h);
  }

  private drawRays(strength: number) {
    const { ctx, dpr, H } = this;
    const R = RAY_ANGLE - Math.PI / 2;
    const cr = Math.cos(R);
    const sr = Math.sin(R);
    const L = H * 1.7;
    ctx.globalCompositeOperation = "screen";
    for (const b of this.beams) {
      ctx.globalAlpha = clamp(b.I * strength, 0, 1);
      ctx.setTransform(dpr * cr, dpr * sr, -dpr * sr, dpr * cr, dpr * b.ox, dpr * b.oy);
      ctx.drawImage(this.beamImg, -b.w / 2, 0, b.w, L);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  private drawMotes() {
    // after dark the motes go out (a third of them come back as fireflies, after the grade)
    const day = 1 - this.night;
    if (day < 0.02) return;
    const { ctx, dpr, t } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    const sa = this.seasonAmt;
    const tinted = this.season ? this.moteGlows[this.season] : undefined;
    for (let i = 0; i < this.motes.length; i++) {
      const p = this.motes[i];
      const light = this.beamLight(p.x, p.y);
      const tw = 0.6 + 0.4 * Math.sin(t * (1 + p.z * 2) + p.ph);
      const a = clamp((0.05 + light * 1.6) * tw, 0, 0.9) * day;
      if (a < 0.02) continue;
      const r = p.r * (1.8 + p.z * 1.6) * (1 + sa * 0.25);
      ctx.globalAlpha = a * (tinted ? 1 - sa : 1);
      ctx.drawImage(this.glowImg, p.x - r, p.y - r, r * 2, r * 2);
      if (tinted && sa > 0.02) {
        ctx.globalAlpha = a * sa * 1.15;
        ctx.drawImage(tinted, p.x - r, p.y - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  /** After dark about one mote in three is a firefly, glowing on its own rhythm, mostly low in the trees. */
  private drawFireflies() {
    if (this.night < 0.01) return;
    const { ctx, dpr, t, H } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    const flies = Math.round(this.motes.length * 0.34);
    for (let i = 0; i < flies; i++) {
      const p = this.motes[i];
      // swells, holds and fades, then rests dark for a while
      const phase = (t * (0.16 + p.z * 0.14) + p.ph) % 1;
      const blink = Math.pow(Math.sin(Math.PI * clamp(phase * 2.2, 0, 1)), 2);
      const low = smoothstep(H * 0.2, H * 0.48, p.y);
      const a = this.night * low * (0.06 + 0.9 * blink);
      if (a < 0.02) continue;
      ctx.globalAlpha = clamp(a, 0, 1);
      const r = (2.4 + p.z * 3) * (0.75 + 0.45 * blink);
      ctx.drawImage(this.fireGlow, p.x - r * 2.4, p.y - r * 2.4, r * 4.8, r * 4.8);
      // a bright core
      ctx.globalAlpha = clamp(a * 0.9, 0, 1);
      ctx.drawImage(this.fireGlow, p.x - r * 0.7, p.y - r * 0.7, r * 1.4, r * 1.4);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  /** Color grading over the whole forest: evening warmth, night blue, then the chosen season. */
  private drawGrade() {
    const { ctx, W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.golden > 0.01 && this.goldenFill) {
      ctx.globalCompositeOperation = "soft-light";
      ctx.globalAlpha = 0.6 * this.golden;
      ctx.fillStyle = this.goldenFill;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.night > 0.01) {
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.72 * this.night;
      ctx.fillStyle = "rgb(34, 52, 92)";
      ctx.fillRect(0, 0, W, H);
    }
    if (this.seasonAmt > 0.01) {
      // the chosen season soaks into the light, then glows faintly through the canopy from above
      ctx.globalCompositeOperation = "soft-light";
      ctx.globalAlpha = 0.75 * this.seasonAmt;
      ctx.fillStyle = rgba(this.tint);
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.22 * this.seasonAmt;
      const wash = ctx.createLinearGradient(0, 0, 0, H);
      wash.addColorStop(0, rgba(this.tint, 1));
      wash.addColorStop(0.6, rgba(this.tint, 0.25));
      wash.addColorStop(1, rgba(this.tint, 0));
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  private drawLeafSprite(pair: LeafPair, x: number, y: number, a: number, size: number, flip: number) {
    const { ctx, dpr } = this;
    const cf = Math.cos(flip);
    const spr = cf >= 0 ? pair.top : pair.under;
    const sy = Math.max(0.08, Math.abs(cf));
    const ca = Math.cos(a) * size * dpr;
    const sa = Math.sin(a) * size * dpr;
    ctx.setTransform(ca, sa, -sa * sy, ca * sy, x * dpr, y * dpr);
    ctx.drawImage(spr.img, 0, -spr.aspect / 2, 1, spr.aspect);
  }

  private drawCanopy(c: Canopy) {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const buckets = new Map<number, Path2D>();
    for (const s of c.segs) {
      const key = Math.round(s.thick * 2) / 2;
      let p = buckets.get(key);
      if (!p) buckets.set(key, (p = new Path2D()));
      p.moveTo(s.x0, s.y0);
      p.lineTo(s.x1, s.y1);
    }
    const u = this.unit;
    for (const [w, p] of buckets) {
      ctx.strokeStyle = rgba(c.limb ? mix(c.twig, c.limb, clamp((w - 2 * u) / (6 * u), 0, 1)) : c.twig);
      ctx.lineWidth = w;
      ctx.stroke(p);
    }
    if (c.limb) {
      // a lit stripe along the upper-left of the thicker limbs makes them read as round
      ctx.strokeStyle = rgba(mix(c.limb, [255, 248, 224], 0.3), 0.45);
      for (const [w, p] of buckets) {
        if (w < 4 * u) continue;
        ctx.setTransform(dpr, 0, 0, dpr, -w * 0.18 * dpr, -w * 0.14 * dpr);
        ctx.lineWidth = w * 0.36;
        ctx.stroke(p);
      }
      ctx.strokeStyle = rgba([4, 8, 6], 0.3);
      for (const [w, p] of buckets) {
        if (w < 4 * u) continue;
        ctx.setTransform(dpr, 0, 0, dpr, w * 0.22 * dpr, w * 0.2 * dpr);
        ctx.lineWidth = w * 0.3;
        ctx.stroke(p);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const atlas = c.atlas;
    for (const l of c.leaves) {
      const s = c.segs[l.seg];
      const x = s.x0 + (s.x1 - s.x0) * l.t;
      const y = s.y0 + (s.y1 - s.y0) * l.t;
      this.drawLeafSprite(atlas[l.tone][l.shape], x, y, s.a + l.rel + l.theta, l.size, l.flip);
    }
  }

  private drawFallers(near: boolean) {
    const { ctx } = this;
    for (const f of this.fallers) {
      if (f.z >= 1 !== near) continue;
      const fade = f.born === undefined ? 1 : clamp((this.t - f.born) / 1.2, 0, 1);
      ctx.globalAlpha = (near ? 1 : 0.55 + f.z * 0.4) * fade;
      this.drawLeafSprite(f.pair ?? this.fallLeaves[f.sprite], f.x, f.y, f.rot, f.size, f.flip);
    }
    ctx.globalAlpha = 1;
  }
}
