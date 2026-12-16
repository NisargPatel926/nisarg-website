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
}

export function makeTrunk(rng: Rng, noise: Noise, o: TrunkOpts): Sprite {
  const pad = Math.ceil(o.blur * 3 + 4);
  const cw = o.w * 2.6 + Math.abs(o.lean) * o.h + pad * 2;
  const ch = o.h + pad;
  const { c, ctx } = makeCanvas(cw * o.res, ch * o.res);
  ctx.scale(o.res, o.res);
  const by = o.h + pad;
  const bx = pad + o.w * 1.3 + (o.lean < 0 ? Math.abs(o.lean) * o.h : 0);
  const seed = rng() * 100;
  const center = (y: number) => {
    const f = (by - y) / o.h;
    return bx + o.lean * o.h * f + noise.noise1(seed + f * 1.6) * o.w * 0.5;
  };
  const halfW = (y: number) => {
    const f = (by - y) / o.h;
    const flare = Math.pow(clamp(1 - f / 0.08, 0, 1), 2) * 0.55;
    return (o.w / 2) * (1.05 - 0.22 * f + flare);
  };
  const step = 4;
  const outline = new Path2D();
  outline.moveTo(center(by) - halfW(by), by);
  for (let y = by; y >= -step; y -= step) outline.lineTo(center(y) - halfW(y), y);
  for (let y = -step; y <= by; y += step) outline.lineTo(center(y) + halfW(y), y);
  outline.closePath();
  ctx.fillStyle = rgba(o.bark);
  ctx.fill(outline);

  ctx.save();
  ctx.clip(outline);
  // mottled plane-tree bark
  const patches = Math.round((o.w * o.h) / 140);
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
  // vertical bark fissures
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
  // moss on the shaded side, lower down
  for (let i = 0; i < patches * 0.5; i++) {
    const y = by - Math.pow(rng(), 1.6) * o.h * 0.7;
    const hw = halfW(y);
    const x = center(y) + o.light * -1 * hw * range(rng, 0.2, 1);
    ctx.fillStyle = rgba(mix([62, 92, 40], [120, 150, 60], rng()), range(rng, 0.12, 0.35));
    ctx.beginPath();
    ctx.arc(x, y, range(rng, 1, 4), 0, Math.PI * 2);
    ctx.fill();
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
  return { img: blurred(c, o.blur * o.res), w: cw, h: ch, ax: bx, ay: by };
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

export type LeafShape = "broad" | "ovate";

export interface LeafSprite {
  img: HTMLCanvasElement;
  /** height / length */
  aspect: number;
}

export function makeLeaf(rng: Rng, shape: LeafShape, color: RGB, opts: { underside?: boolean; px?: number; backlit?: number } = {}): LeafSprite {
  const L = opts.px ?? 96;
  const broad = shape === "broad";
  const aspect = broad ? 0.74 : 0.48;
  const H = L * aspect;
  const { c, ctx } = makeCanvas(L, H);
  const cy = H / 2;
  const blade = new Path2D();
  const backlit = opts.backlit ?? 0.5;
  const x0 = L * 0.11;
  const len = L * 0.88;
  const hw = H * 0.47;
  const peak = broad ? 0.62 : 0.8;
  const serr = broad ? 0.04 : 0.05;
  const asym = range(rng, -0.06, 0.06);
  const width = (t: number, side: number) =>
    hw * Math.pow(Math.sin(Math.PI * Math.pow(t, peak)), broad ? 0.7 : 0.85) * (1 - 0.22 * t) * (1 + side * asym) *
    (1 + serr * Math.sin(t * 64 + (side > 0 ? 1 : 0)));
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
