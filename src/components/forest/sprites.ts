import { Noise, RGB, Rng, clamp, mix, range, rgba, smoothstep } from "./math";

/** A pre-rendered image plus the point (in CSS px, within the sprite) that sits on the ground. */
export interface Sprite {
  img: HTMLCanvasElement;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

export function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext("2d")!;
  return { c, ctx };
}

let filterSupport: boolean | null = null;
export function canFilter() {
  if (filterSupport === null) {
    const { ctx } = makeCanvas(1, 1);
    filterSupport = typeof ctx.filter === "string";
  }
  return filterSupport;
}

/** Returns a blurred copy of a canvas (or the canvas itself when blur is unsupported / zero). */
export function blurred(src: HTMLCanvasElement, px: number): HTMLCanvasElement {
  if (px <= 0.15 || !canFilter()) return src;
  const { c, ctx } = makeCanvas(src.width, src.height);
  ctx.filter = `blur(${px}px)`;
  ctx.drawImage(src, 0, 0);
  return c;
}

/** Atmospheric perspective: wash the painted pixels toward the mist colour, more so near the ground. */
function applyHaze(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, haze: RGB, amt: number) {
  if (amt <= 0) return;
  ctx.globalCompositeOperation = "source-atop";
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, rgba(haze, clamp(amt * 0.82, 0, 1)));
  g.addColorStop(1, rgba(haze, clamp(amt * 1.12, 0, 1)));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.globalCompositeOperation = "source-over";
}

export interface TreeOpts {
  h: number;
  res: number;
  haze: RGB;
  hazeAmt: number;
  blur: number;
  /** -1: light from the left, 1: light from the right */
  light: number;
}

// ---------------------------------------------------------------------------------------------
// Conifer (pine / fir)
// ---------------------------------------------------------------------------------------------

export interface ConiferOpts extends TreeOpts {
  dark: RGB;
  lit: RGB;
}

export function paintConifer(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  bx: number,
  by: number,
  h: number,
  o: { dark: RGB; lit: RGB; light: number },
  wIn?: number,
) {
  const w = wIn ?? h * range(rng, 0.3, 0.46);
  const pine = rng() < 0.3; // scragglier, gappier crown
  // trunk
  const tw = Math.max(0.8, h * 0.012);
  ctx.fillStyle = rgba(mix(o.dark, [0, 0, 0], 0.35));
  ctx.beginPath();
  ctx.moveTo(bx - tw, by);
  ctx.lineTo(bx - tw * 0.25, by - h);
  ctx.lineTo(bx + tw * 0.25, by - h);
  ctx.lineTo(bx + tw, by);
  ctx.fill();

  const bare = range(rng, 0.04, pine ? 0.35 : 0.14);
  // dense inner crown so we never see straight through the middle
  ctx.fillStyle = rgba(mix(o.dark, [0, 0, 0], 0.2));
  ctx.beginPath();
  ctx.moveTo(bx - w * 0.11, by - h * bare);
  ctx.lineTo(bx, by - h * 0.97);
  ctx.lineTo(bx + w * 0.11, by - h * bare);
  ctx.fill();

  const BUCKETS = 5;
  const paths = Array.from({ length: BUCKETS }, () => new Path2D());
  const boughs = new Path2D();
  const nl = Math.max(1.6, h * 0.013);
  const tiers = clamp(Math.round(h / 6), 14, 80);
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    const y = by - h * (bare + (1 - bare) * f * 0.975);
    let taper = Math.pow(1 - f, 0.9);
    if (pine) taper = Math.pow(1 - f, 0.5) * (0.5 + 0.5 * Math.abs(Math.sin(f * 7 + bx)));
    const spread = (w / 2) * taper * range(rng, 0.6, 1.1) + h * 0.015;
    // two full side boughs plus a few foreshortened ones pointing toward / away from us
    const extra = 1 + Math.floor(rng() * 3);
    const sides = [-1, 1];
    for (let e = 0; e < extra; e++) sides.push(rng() < 0.5 ? -1 : 1);
    for (let si = 0; si < sides.length; si++) {
      const side = sides[si];
      if (rng() < (pine ? 0.35 : 0.1) && f < 0.92) continue;
      const len = spread * (si < 2 ? range(rng, 0.7, 1.1) : range(rng, 0.2, 0.65));
      const droop = len * range(rng, 0.12, 0.42);
      const lift = len * range(rng, 0, 0.12);
      const steps = Math.max(3, Math.round(len / (nl * 0.32)));
      const towardLight = side * o.light < 0 ? 1 : 0;
      const yb = y + (si < 2 ? 0 : range(rng, -1, 1) * h * 0.02);
      let px = bx;
      let py = yb;
      boughs.moveTo(bx, yb);
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        px = bx + side * len * t;
        py = yb + droop * t * t - lift * Math.sin(Math.PI * t);
        boughs.lineTo(px, py);
        const tufts = t > 0.85 ? 3 : 2;
        for (let q = 0; q < tufts; q++) {
          const down = q > 0 || rng() < 0.6;
          const ang = down
            ? Math.PI / 2 - side * range(rng, -0.1, 1.2)
            : -Math.PI / 2 + side * range(rng, 0.3, 1.4);
          const L = nl * range(rng, 0.45, 1.15) * (down ? 1 - t * 0.35 : 0.55);
          const shade = clamp(
            0.22 + 0.3 * towardLight + 0.25 * f + (down ? 0 : 0.18) + t * 0.12 + (rng() - 0.5) * 0.45,
            0,
            0.999,
          );
          const p = paths[Math.floor(shade * BUCKETS)];
          const sx = px + (rng() - 0.5) * nl * 0.3;
          const sy = py + (rng() - 0.5) * nl * 0.2;
          p.moveTo(sx, sy);
          p.lineTo(sx + Math.cos(ang) * L, sy + Math.sin(ang) * L);
        }
      }
    }
  }
  ctx.lineCap = "round";
  ctx.strokeStyle = rgba(mix(o.dark, [0, 0, 0], 0.4));
  ctx.lineWidth = Math.max(0.7, h * 0.004);
  ctx.stroke(boughs);
  ctx.lineWidth = Math.max(0.8, h * 0.003);
  for (let b = 0; b < BUCKETS; b++) {
    ctx.strokeStyle = rgba(mix(o.dark, o.lit, Math.pow(b / (BUCKETS - 1), 1.3)));
    ctx.stroke(paths[b]);
  }
  return w;
}

export function makeConifer(rng: Rng, o: ConiferOpts): Sprite {
  const h = o.h;
  const treeW = h * range(rng, 0.3, 0.46);
  const w = treeW * 1.08;
  const pad = Math.ceil(o.blur * 3 + 6);
  const cw = w + pad * 2;
  const ch = h + pad * 2;
  const { c, ctx } = makeCanvas(cw * o.res, ch * o.res);
  ctx.scale(o.res, o.res);
  const bx = cw / 2;
  const by = h + pad;
  paintConifer(ctx, rng, bx, by, h, o, treeW);
  applyHaze(ctx, 0, by - h, cw, h + pad, o.haze, o.hazeAmt);
  return { img: blurred(c, o.blur * o.res), w: cw, h: ch, ax: bx, ay: by };
}

// ---------------------------------------------------------------------------------------------
// Broadleaf (maple / beech / birch with autumn or summer colour)
// ---------------------------------------------------------------------------------------------

export interface BroadleafOpts extends TreeOpts {
  leaf: RGB;
  bark: RGB;
  shadow: RGB;
}

function limb(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, len: number, w0: number, w1: number) {
  const x2 = x + Math.cos(a) * len;
  const y2 = y + Math.sin(a) * len;
  const nx = -Math.sin(a);
  const ny = Math.cos(a);
  ctx.beginPath();
  ctx.moveTo(x + nx * w0, y + ny * w0);
  ctx.lineTo(x2 + nx * w1, y2 + ny * w1);
  ctx.lineTo(x2 - nx * w1, y2 - ny * w1);
  ctx.lineTo(x - nx * w0, y - ny * w0);
  ctx.fill();
  return [x2, y2] as const;
}

export function paintBroadleaf(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  bx: number,
  by: number,
  h: number,
  o: { leaf: RGB; bark: RGB; shadow: RGB; light: number },
  wIn?: number,
) {
  const w = wIn ?? h * range(rng, 0.5, 0.78);
  const tw = h * 0.022;
  ctx.fillStyle = rgba(o.bark);
  const [tx, ty] = limb(ctx, bx, by, -Math.PI / 2 + range(rng, -0.06, 0.06), h * 0.5, tw, tw * 0.6);
  const limbs = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < limbs; i++) {
    const a = -Math.PI / 2 + range(rng, -0.9, 0.9);
    const [lx, ly] = limb(ctx, tx, ty + h * range(rng, 0, 0.12), a, h * range(rng, 0.15, 0.3), tw * 0.5, tw * 0.15);
    limb(ctx, lx, ly, a + range(rng, -0.5, 0.5), h * 0.1, tw * 0.15, tw * 0.05);
  }

  const cx = bx + range(rng, -0.04, 0.04) * w;
  const cy = by - h * 0.63;
  const rx = w * 0.4;
  const ry = h * 0.3;
  // clumps with a little breathing room between them so the crown has structure and gaps
  const target = clamp(Math.round(12 + h / 12), 12, 60);
  const clusters: { x: number; y: number; r: number; col: RGB }[] = [];
  for (let tries = 0; clusters.length < target && tries < target * 30; tries++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 0.9;
    const x = cx + Math.cos(a) * d * rx;
    const y = cy + Math.sin(a) * d * ry;
    const r = Math.min(rx, ry) * range(rng, 0.2, 0.36) * (1 - d * 0.25);
    if (clusters.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.62)) continue;
    const j = (rng() - 0.5) * 0.28;
    const col: RGB = [o.leaf[0] * (1 + j), o.leaf[1] * (1 + (rng() - 0.5) * 0.3), o.leaf[2] * (1 - j)];
    clusters.push({ x, y, r, col });
  }
  clusters.sort((a, b) => a.y - b.y);

  const BUCKETS = 6;
  const dr = Math.max(0.9, h / 200);
  const ll = Math.hypot(o.light * 0.6, 0.8);
  const lx = (o.light * 0.6) / ll;
  const ly = -0.8 / ll;
  for (const cl of clusters) {
    const height = 1 - (cl.y - (cy - ry)) / (2 * ry);
    const dark = mix(cl.col, o.shadow, 0.78);
    const lit = mix(cl.col, [255, 238, 186], 0.3);
    // solid core so clumps read as masses, not confetti
    ctx.fillStyle = rgba(mix(dark, cl.col, 0.1 + height * 0.15));
    ctx.beginPath();
    for (let q = 0; q < 5; q++) {
      const qa = rng() * Math.PI * 2;
      const qx = cl.x + Math.cos(qa) * cl.r * 0.35;
      const qy = cl.y + Math.sin(qa) * cl.r * 0.3 + cl.r * 0.1;
      const qr = cl.r * range(rng, 0.4, 0.6);
      ctx.moveTo(qx + qr, qy);
      ctx.arc(qx, qy, qr, 0, Math.PI * 2);
    }
    ctx.fill();
    const paths = Array.from({ length: BUCKETS }, () => new Path2D());
    const dots = clamp(Math.round((cl.r * cl.r) / (dr * dr * 1.6)), 16, 420);
    for (let j = 0; j < dots; j++) {
      const a = rng() * Math.PI * 2;
      const d = Math.pow(rng(), 0.4);
      const dx = Math.cos(a) * d;
      const dy = Math.sin(a) * d;
      const local = dx * lx + dy * ly;
      const shade = clamp(0.28 + 0.5 * local * Math.sqrt(d) + 0.22 * height + (rng() - 0.5) * 0.3, 0, 0.999);
      const p = paths[Math.floor(shade * BUCKETS)];
      const x = cl.x + dx * cl.r;
      const y = cl.y + dy * cl.r;
      const rr = dr * range(rng, 0.7, 1.4);
      const rot = rng() * Math.PI;
      p.moveTo(x + Math.cos(rot) * rr * 1.5, y + Math.sin(rot) * rr * 1.5);
      p.ellipse(x, y, rr * 1.5, rr, rot, 0, Math.PI * 2);
    }
    for (let b = 0; b < BUCKETS; b++) {
      ctx.fillStyle = rgba(mix(dark, lit, b / (BUCKETS - 1)));
      ctx.fill(paths[b]);
    }
  }
  return w;
}

export function makeBroadleaf(rng: Rng, o: BroadleafOpts): Sprite {
  const h = o.h;
  const treeW = h * range(rng, 0.5, 0.78);
  const w = treeW * 1.02;
  const pad = Math.ceil(o.blur * 3 + 6);
  const cw = w + pad * 2;
  const ch = h + pad * 2;
  const { c, ctx } = makeCanvas(cw * o.res, ch * o.res);
  ctx.scale(o.res, o.res);
  const bx = cw / 2;
  const by = h + pad;
  paintBroadleaf(ctx, rng, bx, by, h, o, treeW);
  applyHaze(ctx, 0, by - h, cw, h + pad, o.haze, o.hazeAmt);
  return { img: blurred(c, o.blur * o.res), w: cw, h: ch, ax: bx, ay: by };
}

// ---------------------------------------------------------------------------------------------
// Trunks (foreground plane-tree style with mottled bark, and hazy mid-ground poles)
// ---------------------------------------------------------------------------------------------

export type BarkKind = "plane" | "birch" | "oak" | "maple" | "cherry";

export interface TrunkOpts {
  h: number;
  w: number;
  res: number;
  bark: RGB;
  light: number;
  haze: RGB;
  hazeAmt: number;
  blur: number;
  lean: number;
  /** add a few leafy clumps along the trunk */
  foliage?: RGB;
  /** bark texture to paint; plane tree when left out */
  kind?: BarkKind;
  /** 0..1, how strongly the base flares into roots */
  roots?: number;
}

export interface TrunkSprite extends Sprite {
  /** Horizontal offset of the trunk's middle from the sprite's anchor, `above` px over the ground. */
  centerAt: (above: number) => number;
  /** Half the trunk's width `above` px over the ground. */
  halfAt: (above: number) => number;
}

export function makeTrunk(rng: Rng, noise: Noise, o: TrunkOpts): TrunkSprite {
  const pad = Math.ceil(o.blur * 3 + 4);
  const roots = o.roots ?? 0;
  const spread = 1.3 + roots * 1.1;
  const cw = o.w * spread * 2 + Math.abs(o.lean) * o.h + pad * 2;
  const ch = o.h + pad;
  const { c, ctx } = makeCanvas(cw * o.res, ch * o.res);
  ctx.scale(o.res, o.res);
  const by = o.h + pad;
  const bx = pad + o.w * spread + (o.lean < 0 ? Math.abs(o.lean) * o.h : 0);
  const seed = rng() * 100;
  const center = (y: number) => {
    const f = (by - y) / o.h;
    return bx + o.lean * o.h * f + noise.noise1(seed + f * 1.6) * o.w * 0.5;
  };
  const halfW = (y: number) => {
    const f = (by - y) / o.h;
    const flare = Math.pow(clamp(1 - f / (0.08 + roots * 0.04), 0, 1), 2) * (0.55 + roots * 0.5);
    return (o.w / 2) * (1.05 - 0.22 * f + flare);
  };
  const step = 4;
  const outline = new Path2D();
  outline.moveTo(center(by) - halfW(by), by);
  for (let y = by; y >= -step; y -= step) outline.lineTo(center(y) - halfW(y), y);
  for (let y = -step; y <= by; y += step) outline.lineTo(center(y) + halfW(y), y);
  outline.closePath();
  // buttress roots that run out along the ground
  if (roots > 0) {
    const cx = center(by);
    const n = 4 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      const y0 = by - o.h * range(rng, 0.03, 0.075) * roots;
      const hw0 = halfW(y0);
      const reach = halfW(by) * range(rng, 0.9, 1.6) * (0.6 + roots * 0.5);
      const tip = cx + s * reach;
      const thick = o.w * range(rng, 0.14, 0.26);
      const root = new Path2D();
      root.moveTo(center(y0) + s * hw0 * 0.3, y0);
      root.quadraticCurveTo(cx + s * hw0 * 1.05, by - thick * 0.9, tip, by - range(rng, 0, 2));
      root.lineTo(tip - s * thick * 0.4, by + 2);
      root.lineTo(cx, by + 2);
      root.closePath();
      outline.addPath(root);
    }
  }
  ctx.fillStyle = rgba(o.bark);
  ctx.fill(outline);

  ctx.save();
  ctx.clip(outline);
  // a point on the trunk's surface: u in -1..1 across it, foreshortened towards the edges
  const surf = (y: number, u: number) => center(y) + halfW(y) * u;
  const randU = () => Math.sin((rng() - 0.5) * Math.PI);
  const area = (o.w * o.h) / 140;
  const kind = o.kind ?? "plane";
  if (kind === "plane") {
    paintPlaneBark(ctx, rng, o, by, center, halfW, area);
  } else if (kind === "birch") {
    // pale bark with dark horizontal lenticels, black chevrons where branches fell, rough near the ground
    for (let i = 0; i < area * 0.6; i++) {
      const y = rng() * by;
      const u = randU();
      ctx.fillStyle = rgba(pick3(rng, [196, 190, 176], [238, 234, 222], [182, 178, 170]), range(rng, 0.15, 0.4));
      ctx.beginPath();
      ctx.ellipse(surf(y, u), y, range(rng, 2, o.w * 0.2) * Math.sqrt(1 - u * u) + 1, range(rng, 2, 7), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < area * 1.4; i++) {
      const y = rng() * by;
      const u = randU();
      const fore = Math.sqrt(1 - u * u);
      ctx.fillStyle = rgba(mix([34, 30, 28], [90, 80, 70], rng()), range(rng, 0.45, 0.85));
      ctx.beginPath();
      ctx.ellipse(surf(y, u), y, (range(rng, 2, o.w * 0.22) * fore) + 0.6, range(rng, 0.5, 1.4), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < o.h / 55; i++) {
      const y = range(rng, 0.05, 1) * by;
      const u = range(rng, -0.5, 0.5);
      const x = surf(y, u);
      const span = halfW(y) * range(rng, 0.35, 0.8);
      const th = range(rng, 1.5, 4);
      ctx.fillStyle = rgba([26, 22, 20], range(rng, 0.7, 0.92));
      ctx.beginPath();
      ctx.moveTo(x - span, y + span * 0.45);
      ctx.quadraticCurveTo(x, y - th * 1.4, x + span, y + span * 0.45);
      ctx.quadraticCurveTo(x, y + th * 0.2, x - span, y + span * 0.45);
      ctx.fill();
      if (rng() < 0.6) {
        ctx.beginPath();
        ctx.ellipse(x + range(rng, -2, 2), y + th, range(rng, 2, 5), range(rng, 2, 6), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // curls of peeling bark
    ctx.lineCap = "round";
    for (let i = 0; i < area * 0.25; i++) {
      const y = rng() * by;
      const u = randU();
      const x = surf(y, u);
      ctx.strokeStyle = rgba(mix([246, 236, 222], [214, 168, 128], rng() * 0.6), range(rng, 0.35, 0.7));
      ctx.lineWidth = range(rng, 0.6, 1.4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + range(rng, 2, 6), y - 1.5, x + range(rng, 4, 10) * Math.sqrt(1 - u * u), y + range(rng, -1, 1));
      ctx.stroke();
    }
    roughBase(ctx, rng, o, by, center, halfW, [44, 38, 32], 0.2);
  } else if (kind === "oak") {
    // deep braided furrows between thick ridges, lichen, rough plates
    const cols = Math.max(6, Math.round((o.w * 1.2) / Math.max(4, o.w * 0.09)));
    ctx.lineCap = "round";
    for (let k = 0; k < cols; k++) {
      const u0 = -1 + (2 * (k + 0.5)) / cols;
      const s = seed + k * 7.3;
      let y = by + 2;
      while (y > -8) {
        const len = range(rng, 18, 90);
        const pts: [number, number][] = [];
        for (let yy = y; yy > y - len; yy -= 5) {
          const u = clamp(u0 + 0.16 * noise.noise1(s + yy * 0.012) + 0.05 * noise.noise1(s * 2 + yy * 0.06), -0.99, 0.99);
          pts.push([surf(yy, u), yy]);
        }
        const fore = Math.sqrt(1 - u0 * u0);
        ctx.strokeStyle = rgba([18, 14, 11], range(rng, 0.55, 0.85));
        ctx.lineWidth = Math.max(0.8, o.w * range(rng, 0.03, 0.055) * fore);
        ctx.beginPath();
        pts.forEach(([px, py], j) => (j ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.stroke();
        ctx.strokeStyle = rgba([150, 140, 118], 0.22 * fore);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        pts.forEach(([px, py], j) => (j ? ctx.lineTo(px + 1.4 * -o.light, py) : ctx.moveTo(px + 1.4 * -o.light, py)));
        ctx.stroke();
        y -= len + range(rng, 2, 14);
      }
    }
    // short cross-cracks that break the ridges into blocks
    for (let i = 0; i < area * 0.5; i++) {
      const y = rng() * by;
      const u = randU();
      const x = surf(y, u);
      ctx.strokeStyle = rgba([16, 12, 10], range(rng, 0.35, 0.7));
      ctx.lineWidth = range(rng, 0.7, 1.6);
      ctx.beginPath();
      ctx.moveTo(x - range(rng, 2, 6), y);
      ctx.lineTo(x + range(rng, 2, 6), y + range(rng, -1.5, 1.5));
      ctx.stroke();
    }
    lichen(ctx, rng, noise, o, by, surf, randU, area, seed);
    roughBase(ctx, rng, o, by, center, halfW, [26, 22, 18], 0.12);
  } else if (kind === "maple") {
    // grey bark breaking into long, slightly lifted plates
    for (let i = 0; i < area * 0.9; i++) {
      const y = rng() * by;
      const u = randU();
      const x = surf(y, u);
      const fore = Math.sqrt(1 - u * u);
      const len = range(rng, 14, 70);
      const w = range(rng, 1.5, 5) * fore + 0.5;
      const bend = range(rng, -2, 2);
      ctx.fillStyle = rgba(mix([168, 162, 150], [126, 120, 108], rng()), range(rng, 0.25, 0.55));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + bend + w, y - len / 2, x + bend * 0.5, y - len);
      ctx.quadraticCurveTo(x + bend - w * 0.2, y - len / 2, x, y);
      ctx.fill();
      ctx.strokeStyle = rgba([24, 22, 20], range(rng, 0.3, 0.6));
      ctx.lineWidth = Math.max(0.6, w * 0.35);
      ctx.beginPath();
      ctx.moveTo(x + w + 0.5, y);
      ctx.quadraticCurveTo(x + bend + w * 1.6, y - len / 2, x + bend * 0.5 + w * 0.6, y - len);
      ctx.stroke();
    }
    lichen(ctx, rng, noise, o, by, surf, randU, area * 0.5, seed);
    roughBase(ctx, rng, o, by, center, halfW, [40, 36, 30], 0.1);
  } else {
    // cherry: glossy red-brown with long horizontal lenticels and peeling rings
    for (let i = 0; i < o.h / 7; i++) {
      const y = rng() * by;
      ctx.strokeStyle = rgba(rng() < 0.5 ? [150, 92, 80] : [56, 26, 22], range(rng, 0.12, 0.3));
      ctx.lineWidth = range(rng, 0.8, 2.4);
      ctx.beginPath();
      ctx.moveTo(surf(y, -1), y);
      ctx.quadraticCurveTo(center(y), y + range(rng, 1, 3), surf(y, 1), y);
      ctx.stroke();
    }
    for (let i = 0; i < area * 1.1; i++) {
      const y = rng() * by;
      const u = randU();
      const fore = Math.sqrt(1 - u * u);
      ctx.fillStyle = rgba(mix([196, 168, 146], [150, 120, 104], rng()), range(rng, 0.45, 0.8));
      ctx.beginPath();
      ctx.ellipse(surf(y, u), y, range(rng, 2, o.w * 0.28) * fore + 0.6, range(rng, 0.6, 1.5), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    roughBase(ctx, rng, o, by, center, halfW, [34, 20, 18], 0.08);
  }
  if (kind !== "birch" && kind !== "cherry") {
    // moss on the shaded side, lower down
    for (let i = 0; i < area * (kind === "plane" ? 0.5 : 0.9); i++) {
      const y = by - Math.pow(rng(), 1.6) * o.h * 0.7;
      const hw = halfW(y);
      const x = center(y) + o.light * -1 * hw * range(rng, 0.2, 1);
      ctx.fillStyle = rgba(mix([62, 92, 40], [120, 150, 60], rng()), range(rng, 0.12, 0.35));
      ctx.beginPath();
      ctx.arc(x, y, range(rng, 1, 4), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (roots > 0) {
    // the roots sink into shadow where they meet the ground
    const g = ctx.createLinearGradient(0, by - o.h * 0.09, 0, by);
    g.addColorStop(0, "rgba(4,8,6,0)");
    g.addColorStop(1, "rgba(4,8,6,0.7)");
    ctx.fillStyle = g;
    ctx.fillRect(0, by - o.h * 0.09, cw, o.h * 0.09 + pad);
  }
  // cylindrical shading row by row so it follows the curve of the trunk
  for (let y = -step; y <= by; y += 2) {
    const cx = center(y);
    const hw = halfW(y);
    const g = ctx.createLinearGradient(cx - hw, 0, cx + hw, 0);
    const rim = rgba([235, 245, 205], 0.38);
    const lit = rgba([210, 220, 170], 0.12);
    const sh = rgba([3, 8, 6], 0.55);
    const sh2 = rgba([3, 8, 6], 0.75);
    if (o.light < 0) {
      g.addColorStop(0, rim);
      g.addColorStop(0.12, lit);
      g.addColorStop(0.45, "rgba(0,0,0,0)");
      g.addColorStop(0.8, sh);
      g.addColorStop(1, sh2);
    } else {
      g.addColorStop(0, sh2);
      g.addColorStop(0.2, sh);
      g.addColorStop(0.55, "rgba(0,0,0,0)");
      g.addColorStop(0.88, lit);
      g.addColorStop(1, rim);
    }
    ctx.fillStyle = g;
    ctx.fillRect(cx - hw - 2, y, hw * 2 + 4, 2);
  }
  ctx.restore();

  if (o.foliage) {
    const clumps = 2 + Math.floor(rng() * 4);
    for (let i = 0; i < clumps; i++) {
      const y = by - o.h * range(rng, 0.35, 0.95);
      const x = center(y) + (rng() < 0.5 ? -1 : 1) * halfW(y) * range(rng, 1, 3);
      const r = o.w * range(rng, 0.8, 1.6);
      const n = Math.round(r * r * 0.25);
      for (let j = 0; j < n; j++) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * r;
        const up = -Math.sin(a) * d / r;
        ctx.fillStyle = rgba(mix(mix(o.foliage, [8, 20, 14], 0.6), mix(o.foliage, [240, 240, 180], 0.25), clamp(0.45 + up * 0.4 + (rng() - 0.5) * 0.4, 0, 1)));
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * d * 1.5, y + Math.sin(a) * d * 0.7, range(rng, 0.8, 2.2), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  applyHaze(ctx, 0, 0, cw, ch, o.haze, o.hazeAmt);
  return {
    img: blurred(c, o.blur * o.res),
    w: cw,
    h: ch,
    ax: bx,
    ay: by,
    centerAt: (above) => center(by - above) - bx,
    halfAt: (above) => halfW(by - above),
  };
}

const pick3 = (rng: Rng, a: RGB, b: RGB, c: RGB): RGB => {
  const r = rng();
  return r < 0.34 ? a : r < 0.67 ? b : c;
};

type YFn = (y: number) => number;

/** The mottled, flaking bark of a London plane. */
function paintPlaneBark(ctx: CanvasRenderingContext2D, rng: Rng, o: TrunkOpts, by: number, center: YFn, halfW: YFn, patches: number) {
  const tones: RGB[] = [
    mix(o.bark, [120, 112, 88], 0.45),
    mix(o.bark, [86, 96, 70], 0.4),
    mix(o.bark, [20, 18, 14], 0.45),
    mix(o.bark, [150, 140, 110], 0.3),
  ];
  for (let i = 0; i < patches; i++) {
    const y = rng() * by;
    const x = center(y) + (rng() - 0.5) * 2 * halfW(y);
    ctx.fillStyle = rgba(tones[i % tones.length], range(rng, 0.18, 0.5));
    ctx.beginPath();
    ctx.ellipse(x, y, range(rng, 2, o.w * 0.18), range(rng, 3, o.w * 0.35), range(rng, -0.4, 0.4), 0, Math.PI * 2);
    ctx.fill();
  }
  const fiss = new Path2D();
  for (let i = 0; i < patches * 0.6; i++) {
    const y = rng() * by;
    const x = center(y) + (rng() - 0.5) * 2 * halfW(y);
    const l = range(rng, 6, 40);
    fiss.moveTo(x, y);
    fiss.lineTo(x + range(rng, -1.5, 1.5), y - l);
  }
  ctx.strokeStyle = rgba([10, 8, 6], 0.28);
  ctx.lineWidth = 0.9;
  ctx.stroke(fiss);
}

/** Pale grey-green lichen in loose colonies. */
function lichen(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  noise: Noise,
  o: TrunkOpts,
  by: number,
  surf: (y: number, u: number) => number,
  randU: () => number,
  count: number,
  seed: number,
) {
  for (let i = 0; i < count * 0.8; i++) {
    const y = rng() * by;
    const u = randU();
    if (noise.noise2(u * 1.5 + seed, y * 0.012) < 0.15) continue;
    ctx.fillStyle = rgba(mix([150, 168, 136], [190, 196, 160], rng()), range(rng, 0.2, 0.5));
    ctx.beginPath();
    ctx.arc(surf(y, u), y, range(rng, 0.8, 3) * Math.sqrt(1 - u * u) + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Darker, coarser bark near the ground, where trunks weather the most. */
function roughBase(ctx: CanvasRenderingContext2D, rng: Rng, o: TrunkOpts, by: number, center: YFn, halfW: YFn, col: RGB, reach: number) {
  const top = by - o.h * reach;
  const g = ctx.createLinearGradient(0, top, 0, by);
  g.addColorStop(0, rgba(col, 0));
  g.addColorStop(1, rgba(col, 0.75));
  ctx.fillStyle = g;
  ctx.fillRect(0, top, ctx.canvas.width, by - top + 8);
  ctx.lineCap = "round";
  for (let i = 0; i < o.w * reach * 14; i++) {
    const y = by - Math.pow(rng(), 1.5) * o.h * reach;
    const x = center(y) + (rng() - 0.5) * 2.2 * halfW(y);
    ctx.strokeStyle = rgba(mix(col, [0, 0, 0], 0.4), range(rng, 0.25, 0.6));
    ctx.lineWidth = range(rng, 0.8, 2.2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + range(rng, -1.5, 1.5), y - range(rng, 4, 18));
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------------------------
// Undergrowth
// ---------------------------------------------------------------------------------------------

export interface PlantOpts {
  size: number;
  res: number;
  dark: RGB;
  lit: RGB;
  haze: RGB;
  hazeAmt: number;
  light: number;
}

export function makeFern(rng: Rng, o: PlantOpts): Sprite {
  const s = o.size;
  const cw = s * 2.4;
  const ch = s * 1.15;
  const { c, ctx } = makeCanvas(cw * o.res, ch * o.res);
  ctx.scale(o.res, o.res);
  const bx = cw / 2;
  const by = ch;
  const fronds = 6 + Math.floor(rng() * 6);
  const order = Array.from({ length: fronds }, (_, i) => i).sort(() => rng() - 0.5);
  for (const i of order) {
    const spreadA = ((i / (fronds - 1)) - 0.5) * 2.6 + range(rng, -0.15, 0.15);
    const len = s * range(rng, 0.6, 1.0) * (1 - Math.abs(spreadA) * 0.18);
    const a0 = -Math.PI / 2 + spreadA * 0.55;
    const tipDrop = Math.abs(spreadA) * 0.9;
    const pts: { x: number; y: number; a: number }[] = [];
    const N = 22;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const a = a0 + Math.sign(spreadA || 1) * tipDrop * t * t;
      const prev = pts[k - 1];
      const x = prev ? prev.x + Math.cos(a) * (len / N) : bx;
      const y = prev ? prev.y + Math.sin(a) * (len / N) : by;
      pts.push({ x, y, a });
    }
    const shade = clamp(0.35 + rng() * 0.4 + (spreadA * -o.light) * 0.12, 0, 1);
    const col = mix(o.dark, o.lit, shade);
    ctx.strokeStyle = rgba(mix(col, [0, 0, 0], 0.3));
    ctx.lineWidth = Math.max(0.7, s * 0.008);
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    for (let k = 1; k < N; k++) {
      const p = pts[k];
      const t = k / N;
      const ll = s * 0.15 * Math.pow(1 - t, 0.7) * (0.6 + 0.4 * Math.sin(t * Math.PI)) + 1;
      for (const side of [-1, 1]) {
        const la = p.a + side * 1.05 + 0.25;
        const tone = clamp(shade + (side * -o.light) * 0.08 + t * 0.15 + (rng() - 0.5) * 0.15, 0, 1);
        ctx.fillStyle = rgba(mix(o.dark, o.lit, tone));
        ctx.beginPath();
        ctx.ellipse(p.x + Math.cos(la) * ll * 0.5, p.y + Math.sin(la) * ll * 0.5, ll * 0.55, ll * 0.16 + 0.4, la, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  applyHaze(ctx, 0, 0, cw, ch, o.haze, o.hazeAmt);
  return { img: c, w: cw, h: ch, ax: bx, ay: by };
}

export function makeBush(rng: Rng, o: PlantOpts): Sprite {
  const s = o.size;
  const cw = s * 2.2;
  const ch = s * 1.2;
  const { c, ctx } = makeCanvas(cw * o.res, ch * o.res);
  ctx.scale(o.res, o.res);
  const bx = cw / 2;
  const by = ch;
  const paths = Array.from({ length: 6 }, () => new Path2D());
  const clusters = 9 + Math.floor(rng() * 8);
  for (let i = 0; i < clusters; i++) {
    const cx = bx + (rng() - 0.5) * s * 1.5;
    const cy = by - rng() * s * 0.6 - s * 0.15;
    const r = s * range(rng, 0.2, 0.4);
    const n = Math.round(r * r * 0.35);
    for (let j = 0; j < n; j++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng());
      const up = -Math.sin(a) * d;
      const tone = clamp(0.35 + up * 0.3 + (by - cy) / s * 0.3 + (rng() - 0.5) * 0.4, 0, 0.999);
      const x = cx + Math.cos(a) * d * r;
      const y = cy + Math.sin(a) * d * r;
      const rr = range(rng, 1.2, 2.8);
      const rot = rng() * Math.PI;
      const p = paths[Math.floor(tone * 6)];
      p.moveTo(x + Math.cos(rot) * rr * 1.6, y + Math.sin(rot) * rr * 1.6);
      p.ellipse(x, y, rr * 1.6, rr, rot, 0, Math.PI * 2);
    }
  }
  paths.forEach((p, i) => {
    ctx.fillStyle = rgba(mix(o.dark, o.lit, i / 5));
    ctx.fill(p);
  });
  applyHaze(ctx, 0, 0, cw, ch, o.haze, o.hazeAmt);
  return { img: c, w: cw, h: ch, ax: bx, ay: by };
}

// ---------------------------------------------------------------------------------------------
// Individual leaves (drawn thousands of times per frame, so keep them small)
// ---------------------------------------------------------------------------------------------

export type LeafShape = "broad" | "ovate" | "oak" | "maple" | "blossom";

export interface LeafSprite {
  img: HTMLCanvasElement;
  /** height / length */
  aspect: number;
}

export function makeLeaf(rng: Rng, shape: LeafShape, color: RGB, opts: { underside?: boolean; px?: number; backlit?: number } = {}): LeafSprite {
  if (shape === "maple" || shape === "blossom") return makeRadialLeaf(rng, shape, color, opts);
  const L = opts.px ?? 96;
  const broad = shape === "broad";
  const oak = shape === "oak";
  const aspect = broad ? 0.74 : oak ? 0.6 : 0.48;
  const H = L * aspect;
  const { c, ctx } = makeCanvas(L, H);
  const cy = H / 2;
  const blade = new Path2D();
  const backlit = opts.backlit ?? 0.5;
  const x0 = L * 0.11;
  const len = L * 0.88;
  const hw = H * 0.47;
  const peak = broad ? 0.62 : oak ? 0.72 : 0.8;
  const serr = broad ? 0.04 : oak ? 0 : 0.05;
  const asym = range(rng, -0.06, 0.06);
  // oak leaves have deep rounded lobes
  const lobes = (t: number, side: number) =>
    oak ? 0.5 + 0.5 * Math.pow(Math.abs(Math.sin(t * Math.PI * 4.5 + 0.35 + side * 0.25)), 0.5) : 1;
  const width = (t: number, side: number) =>
    hw * Math.pow(Math.sin(Math.PI * Math.pow(t, peak)), broad ? 0.7 : 0.85) * (1 - 0.22 * t) * (1 + side * asym) *
    (1 + serr * Math.sin(t * 64 + (side > 0 ? 1 : 0))) * lobes(t, side);
  const N = 48;
  blade.moveTo(x0, cy);
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    blade.lineTo(x0 + t * len, cy - width(t, -1));
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    blade.lineTo(x0 + t * len, cy + width(t, 1));
  }
  blade.closePath();
  const bladeCx = x0 + len * (broad ? 0.42 : 0.5);
  const bladeR = len * 0.5;

  let base = color;
  if (opts.underside) base = mix(color, [196, 206, 172], 0.38);
  const g = ctx.createRadialGradient(bladeCx - bladeR * 0.15, cy, bladeR * 0.05, bladeCx, cy, bladeR * 1.1);
  g.addColorStop(0, rgba(mix(base, [255, 252, 205], 0.22 * backlit + 0.05)));
  g.addColorStop(0.7, rgba(base));
  g.addColorStop(1, rgba(mix(base, [10, 24, 8], 0.3)));
  ctx.fillStyle = g;
  ctx.fill(blade);

  ctx.save();
  ctx.clip(blade);
  // veins
  const vein = opts.underside ? rgba(mix(base, [240, 245, 220], 0.5), 0.7) : rgba(mix(base, [250, 240, 160], 0.35 * backlit + 0.1), 0.55);
  ctx.strokeStyle = vein;
  ctx.lineCap = "round";
  ctx.lineWidth = L * 0.018;
  ctx.beginPath();
  ctx.moveTo(x0, cy);
  ctx.lineTo(x0 + len * 0.98, cy);
  const pairs = broad ? 6 : 7;
  for (let k = 1; k < pairs; k++) {
    const t = k / pairs;
    const x = x0 + t * len * 0.9;
    for (const sd of [-1, 1]) {
      const reach = width(Math.min(1, t + 0.12), sd) * 0.85;
      ctx.moveTo(x, cy);
      ctx.quadraticCurveTo(x + L * 0.04, cy + sd * reach * 0.45, x + L * (broad ? 0.12 : 0.1), cy + sd * reach);
    }
  }
  ctx.stroke();
  ctx.lineWidth = L * 0.006;
  ctx.strokeStyle = rgba(mix(base, [0, 0, 0], 0.4), 0.18);
  for (let i = 0; i < 26; i++) {
    const x = bladeCx + (rng() - 0.5) * bladeR * 1.6;
    const y = cy + (rng() - 0.5) * H * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * L * 0.12, y + (rng() - 0.5) * L * 0.12);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = rgba(mix(base, [0, 10, 0], 0.5), 0.22);
  ctx.lineWidth = L * 0.01;
  ctx.stroke(blade);
  // petiole
  ctx.strokeStyle = rgba(mix(base, [60, 50, 20], 0.5));
  ctx.lineWidth = L * 0.022;
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(x0 + L * 0.02, cy);
  ctx.stroke();
  return { img: c, aspect };
}

/** Palmate maple leaves and five-petalled cherry blossoms, both drawn around a centre point. */
function makeRadialLeaf(rng: Rng, shape: "maple" | "blossom", color: RGB, opts: { underside?: boolean; px?: number; backlit?: number }): LeafSprite {
  const L = opts.px ?? 96;
  const aspect = 1;
  const { c, ctx } = makeCanvas(L, L);
  const cx = L * 0.54;
  const cy = L / 2;
  const R = L * 0.45;
  const backlit = opts.backlit ?? 0.5;
  let base = color;
  if (opts.underside) base = mix(color, shape === "blossom" ? [255, 240, 244] : [210, 190, 150], 0.3);
  const fill = (path: Path2D, r: number) => {
    const g = ctx.createRadialGradient(cx - r * 0.2, cy, r * 0.05, cx, cy, r * 1.05);
    g.addColorStop(0, rgba(mix(base, [255, 250, 215], 0.25 * backlit + 0.06)));
    g.addColorStop(0.7, rgba(base));
    g.addColorStop(1, rgba(mix(base, [30, 10, 6], 0.28)));
    ctx.fillStyle = g;
    ctx.fill(path);
  };
  // stalk
  ctx.strokeStyle = rgba(shape === "blossom" ? [92, 60, 40] : mix(base, [70, 30, 10], 0.5));
  ctx.lineWidth = L * 0.024;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(cx - R * (shape === "blossom" ? 0.15 : 0.3), cy);
  ctx.stroke();
  if (shape === "maple") {
    const tips = [
      [0, 1],
      [-0.95, 0.88],
      [0.95, 0.88],
      [-1.9, 0.55],
      [1.9, 0.55],
    ];
    const outline = new Path2D();
    const N = 140;
    for (let i = 0; i <= N; i++) {
      const a = -Math.PI + (i / N) * Math.PI * 2;
      let lobe = 0;
      for (const [ta, amp] of tips) {
        let d = a - ta;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        lobe = Math.max(lobe, amp * Math.exp(-((d / 0.34) ** 2)));
      }
      const r = R * (0.3 + 0.7 * lobe) * (1 + 0.05 * Math.sin(a * 30 + rng() * 0.4));
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) outline.moveTo(x, y);
      else outline.lineTo(x, y);
    }
    outline.closePath();
    fill(outline, R);
    ctx.save();
    ctx.clip(outline);
    ctx.strokeStyle = rgba(mix(base, [255, 230, 150], 0.3 * backlit + 0.1), 0.55);
    ctx.lineWidth = L * 0.014;
    ctx.beginPath();
    for (const [ta, amp] of tips) {
      ctx.moveTo(cx - R * 0.2, cy);
      ctx.lineTo(cx + Math.cos(ta) * R * amp * 0.95, cy + Math.sin(ta) * R * amp * 0.95);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = rgba(mix(base, [20, 0, 0], 0.5), 0.25);
    ctx.lineWidth = L * 0.01;
    ctx.stroke(outline);
  } else {
    const turn = rng() * Math.PI;
    for (let k = 0; k < 5; k++) {
      const a = turn + (k / 5) * Math.PI * 2 + range(rng, -0.08, 0.08);
      const petal = new Path2D();
      const tipX = cx + Math.cos(a) * R;
      const tipY = cy + Math.sin(a) * R;
      const nx = -Math.sin(a) * R * 0.42;
      const ny = Math.cos(a) * R * 0.42;
      petal.moveTo(cx, cy);
      petal.bezierCurveTo(cx + Math.cos(a) * R * 0.45 + nx, cy + Math.sin(a) * R * 0.45 + ny, tipX + nx * 0.8, tipY + ny * 0.8, tipX - Math.cos(a) * R * 0.1, tipY - Math.sin(a) * R * 0.1);
      petal.bezierCurveTo(tipX - nx * 0.8, tipY - ny * 0.8, cx + Math.cos(a) * R * 0.45 - nx, cy + Math.sin(a) * R * 0.45 - ny, cx, cy);
      fill(petal, R);
      ctx.strokeStyle = rgba(mix(base, [120, 40, 70], 0.4), 0.18);
      ctx.lineWidth = L * 0.008;
      ctx.stroke(petal);
    }
    ctx.fillStyle = rgba([190, 70, 100], 0.85);
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba([250, 214, 120], 0.9);
    for (let k = 0; k < 9; k++) {
      const a = rng() * Math.PI * 2;
      const d = R * range(rng, 0.18, 0.3);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, L * 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return { img: c, aspect };
}

// ---------------------------------------------------------------------------------------------
// Atmosphere
// ---------------------------------------------------------------------------------------------

/** Tileable band of mist with soft top/bottom edges. */
export function makeMist(noise: Noise, color: RGB, seed: number, density = 0.5): HTMLCanvasElement {
  const W = 256;
  const H = 128;
  const { c, ctx } = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const edge = Math.pow(Math.sin(Math.PI * v), 1.4);
    for (let x = 0; x < W; x++) {
      const n = noise.fbm2((x / W) * 6 + seed, (y / H) * 3, 5, 6, 256) * 0.5 + 0.5;
      const a = smoothstep(0.5 - density * 0.4, 0.95, n) * edge;
      const i = (y * W + x) * 4;
      img.data[i] = color[0];
      img.data[i + 1] = color[1];
      img.data[i + 2] = color[2];
      img.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** One crepuscular ray: a soft, streaky shaft of light, oriented along +y. */
export function makeBeam(noise: Noise, color: RGB): HTMLCanvasElement {
  const W = 64;
  const H = 512;
  const { c, ctx } = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const u = (x - W / 2) / (W / 2);
    const profile = Math.exp(-u * u * 3.2);
    const streak = 0.55 + 0.45 * (noise.noise2(x * 0.21, 7.7) * 0.5 + 0.5);
    for (let y = 0; y < H; y++) {
      const v = y / (H - 1);
      const fade = smoothstep(0, 0.18, v) * (1 - smoothstep(0.45, 1, v));
      const mottling = 0.8 + 0.2 * noise.noise2(x * 0.05, v * 6);
      const i = (y * W + x) * 4;
      img.data[i] = color[0];
      img.data[i + 1] = color[1];
      img.data[i + 2] = color[2];
      img.data[i + 3] = clamp(profile * streak * fade * mottling, 0, 1) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function makeGlow(color: RGB, size = 32): HTMLCanvasElement {
  const { c, ctx } = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, rgba(color, 1));
  g.addColorStop(0.25, rgba(color, 0.55));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export function makeGrain(rng: Rng, size = 160): HTMLCanvasElement {
  const { c, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = 128 + (rng() + rng() + rng() - 1.5) * 90;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
