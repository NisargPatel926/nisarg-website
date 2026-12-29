/**
 * The four seasons of the island. Each holds a section of the site. The order matters: it matches the
 * season numbers in blender/island.py and the island's renderer.
 */

export type HeroId = "about" | "experience" | "creative" | "contact";
export type HeroSeason = "spring" | "summer" | "autumn" | "winter";

export interface Hero {
  id: HeroId;
  label: string;
  season: HeroSeason;
  /** Accent for the placard and the panel tab. */
  tone: string;
}

export const HEROES: Hero[] = [
  { id: "about", label: "About", season: "spring", tone: "#f0b3c6" },
  { id: "experience", label: "Experience", season: "summer", tone: "#b5dc8c" },
  { id: "creative", label: "Creative", season: "autumn", tone: "#eda25f" },
  { id: "contact", label: "Contact", season: "winter", tone: "#a9d3ee" },
];
