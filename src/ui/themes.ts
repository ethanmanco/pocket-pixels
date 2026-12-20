// The looks you can pick in the menu. Each one sets the table (ui/table.ts),
// the backdrop (ui/space.ts) and the colors of everything else (style.css,
// html[data-theme]). Cards look the same in every theme.

export const THEMES = ["neon", "space", "vegas", "ocean", "haunted", "classic"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_NAMES: Record<Theme, string> = {
  space: "Space",
  neon: "Neon",
  vegas: "Vegas",
  ocean: "Deep sea",
  haunted: "Haunted",
  classic: "Classic",
};

/** What a new player sees first. */
export const DEFAULT_THEME: Theme = "neon";

export function isTheme(v: unknown): v is Theme {
  return typeof v === "string" && (THEMES as readonly string[]).includes(v);
}

/** Browser bar color, and the swatch in the menu (sky, rail, felt). */
export const THEME_COLORS: Record<Theme, { bg: string; rail: string; felt: string }> = {
  space: { bg: "#05050f", rail: "#3d3a7a", felt: "#17275c" },
  neon: { bg: "#0b0418", rail: "#e0249f", felt: "#2c1458" },
  vegas: { bg: "#07060a", rail: "#c8962f", felt: "#7a182c" },
  ocean: { bg: "#02101a", rail: "#b5793a", felt: "#0d4866" },
  haunted: { bg: "#07050c", rail: "#5a5668", felt: "#2a1c3a" },
  classic: { bg: "#0d1b2a", rail: "#4a2c1a", felt: "#1b6e4b" },
};
