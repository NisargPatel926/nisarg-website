/**
 * The four trees you can walk up to. Each one holds a section of the site, is a different species,
 * and wears a different season. The page and the forest renderer share this layout, so the
 * glass tags nailed to the trunks line up with the trees before the forest has even finished growing.
 */

export type HeroId = "about" | "experience" | "projects" | "contact";
export type Species = "birch" | "oak" | "maple" | "cherry";
export type HeroSeason = "spring" | "summer" | "autumn" | "bloom";

export interface Hero {
  id: HeroId;
  label: string;
  species: Species;
  season: HeroSeason;
  /** Accent for the tag and the panel tab. */
  tone: string;
  /** Shown under the label on the tag. */
  kind: string;
}

export const HEROES: Hero[] = [
  { id: "about", label: "About", species: "birch", season: "spring", tone: "#b5dc8c", kind: "Birch" },
  { id: "experience", label: "Experience", species: "oak", season: "summer", tone: "#ecc770", kind: "Oak" },
  { id: "projects", label: "Projects", species: "maple", season: "autumn", tone: "#e89a5e", kind: "Maple" },
  { id: "contact", label: "Contact", species: "cherry", season: "bloom", tone: "#f0b3c6", kind: "Cherry" },
];

export interface HeroPlace {
  id: HeroId;
  /** Trunk center at the ground, CSS px. */
  x: number;
  /** Ground line, CSS px. */
  baseY: number;
  /** Trunk width near the ground, CSS px. */
  w: number;
  /** Where the tag is nailed, CSS px from the top of the screen. */
  tagY: number;
  /** Small tilt for the tag so they don't all hang the same way, degrees. */
  tilt: number;
}

export const isNarrow = (W: number) => W < 720;

export function heroLayout(W: number, H: number): HeroPlace[] {
  const narrow = isNarrow(W);
  // On wide screens the trees stand in pairs either side of a clearing, where the name sits.
  const xs = narrow ? [0.13, 0.38, 0.63, 0.88] : [0.13, 0.3, 0.7, 0.87];
  const ws = narrow ? [0.062, 0.095, 0.075, 0.07] : [0.03, 0.055, 0.042, 0.037];
  const caps = [62, 118, 90, 80];
  const ys = narrow ? [0.6, 0.69, 0.6, 0.69] : [0.6, 0.53, 0.57, 0.63];
  const tilts = [-2.5, 1.5, -1.2, 2.2];
  return HEROES.map((h, i) => ({
    id: h.id,
    x: W * xs[i],
    baseY: H * 1.0,
    w: Math.max(narrow ? 22 : 26, Math.min(caps[i], W * ws[i])),
    tagY: H * ys[i],
    tilt: tilts[i],
  }));
}
