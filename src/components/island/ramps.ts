/**
 * The island's palette. Everything is shaded along short ramps, dark to light, picked the way sprite
 * artists do: shadows lean plum or blue and highlights lean warm. The order matches RAMPS in blender/island.py.
 */
export const RAMPS: Record<string, string> = {
  springGrass: "2f5a3c 4a7d3f 6ea043 95c04c bcd862 dfee8d",
  summerGrass: "1f4634 2f6338 47803c 679c43 8db751 b9d272",
  autumnGround: "6b3426 91482a b5632d cf8336 e3a54b f2c66d",
  snow: "7089b8 93abd2 b7cce6 d5e4f3 ecf5fb ffffff",
  path: "6f4a38 8e6443 ac8152 c79e66 dfbb80 f1d7a0",
  rock: "3a2f3f 55454c 70605c 8d7a6c a99679 c9b896",
  moss: "26402f 375a34 4f773a 6d9443 91b052 b8cb72",
  bark: "2a1a24 40262a 5c3930 7a4f39 9b6b48 bd8c60",
  birch: "6b6270 948a92 bcb3b2 ddd6cc f0ebe0 ffffff",
  wood: "3a2027 57302c 7a4630 9f6238 c08448 dda863",
  roof: "3a1f2b 5a2d30 7d4033 a05a3a bf7a47 d99d5f",
  blossom: "8f4468 b9628a db86a6 f0a9bf fbcbd6 ffeaee",
  oak: "143a35 1f5538 32753d 4f9444 7bb351 b0d168",
  gold: "8a4420 b5662a d98d30 f0b040 fad062 ffeb97",
  orange: "7a2a24 a63f26 cf5a28 ea7c33 f8a24a ffcb78",
  red: "5c1530 86202f b03030 d24a35 e9704a f9a06c",
  pine: "10303a 1a4840 2a6446 41804c 639d57 92bb6c",
  snowPine: "1f4a56 34706c 6f9fae b1cde0 e2eff8 ffffff",
  glow: "f08a2c f7a838 fdc650 ffdd74 ffefa6 fffbe0",
  stone: "3d3a4b 585463 78737c 9a9595 bab5ac dad6c8",
  flower: "c2486e e0708a f7a35c fbd25e fff0b0 ffffff",
  iron: "1d1a28 2b2938 3d3c4c 555565 757686 9c9eaa",
  canvas: "8a5a3c b57c4a d9a55e f0c983 fbe5b0 fff8dc",
  letter: "a99a98 c6b8ae ded2c2 f1e8d8 fcf7ea ffffff",
  deepGreen: "0f2f36 19483c 275f3f 3c7a43 5d9749 8ab458",
  water: "1c4f7e 2768a0 3786bd 55a6d2 86c9e4 e2f7fb",
};

export type TimeOfDay = "day" | "golden" | "night";

export interface Mood {
  /** top of the sky to the horizon, then down into the cloud sea */
  sky: string;
  cloud: string;
  /** multiplies every colour on the island */
  tint: [number, number, number];
  sun: [number, number, number];
  /** how strongly direct light separates from shade */
  contrast: number;
  /** lamps, windows and fireflies */
  lamps: number;
}

export const MOODS: Record<TimeOfDay, Mood> = {
  day: {
    sky: "7d8fc6 939fce afb0d3 cdbfd2 e8cdc8 f7dcbf fdebcb",
    cloud: "7c84b4 9a9fc9 bdbbda dccfde f3e4e1 fffaf2",
    tint: [1, 1, 1],
    sun: [-0.6, 0.66, 0.45],
    contrast: 1,
    lamps: 0.35,
  },
  golden: {
    sky: "5a5c98 7e6ba3 aa7da3 d5929a f2ad8a fcc97f ffe39a",
    cloud: "6a5c8e 94709a c48a9c eba993 fccfa0 fff0cf",
    tint: [1.04, 0.9, 0.8],
    sun: [-0.78, 0.42, 0.42],
    contrast: 1.12,
    lamps: 0.75,
  },
  night: {
    sky: "141a3c 1b2450 263263 354377 48578b 5f6f9f 7c8ab2",
    cloud: "171d42 222c56 323f6f 475788 6072a2 8b9bc2",
    tint: [0.5, 0.58, 0.9],
    sun: [-0.45, 0.75, 0.42],
    contrast: 0.85,
    lamps: 1,
  },
};

const rgb = (h: string) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

/** All ramps as one small RGBA texture, six colours wide. */
export function rampPixels() {
  const rows = Object.values(RAMPS);
  const data = new Uint8Array(rows.length * 6 * 4);
  rows.forEach((row, y) =>
    row.split(" ").forEach((h, x) => {
      const [r, g, b] = rgb(h);
      data.set([r, g, b, 255], (y * 6 + x) * 4);
    }),
  );
  return { data, rows: rows.length };
}

export const colors = (list: string) => list.split(" ").map((h) => rgb(h).map((v) => v / 255) as [number, number, number]);
