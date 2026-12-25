// The looks you can pick in the menu. Each one sets the table (ui/table.ts),
// the backdrop (ui/space.ts) and the colors of everything else (style.css,
// html[data-theme]). Cards look the same in every theme.

export const THEMES = ["christmas", "neon", "space", "vegas", "ocean", "haunted", "jungle", "arctic", "desert", "volcano", "sakura", "terminal", "classic"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_NAMES: Record<Theme, string> = {
  christmas: "Christmas",
  space: "Space",
  neon: "Neon",
  vegas: "Vegas",
  ocean: "Deep sea",
  haunted: "Haunted",
  jungle: "Jungle",
  arctic: "Arctic",
  desert: "Desert",
  volcano: "Volcano",
  sakura: "Sakura",
  terminal: "Terminal",
  classic: "Classic",
};

/** What a new player sees first. */
export const DEFAULT_THEME: Theme = "vegas";

export function isTheme(v: unknown): v is Theme {
  return typeof v === "string" && (THEMES as readonly string[]).includes(v);
}

/** Christmas Day, when everyone gets the Christmas theme (see seasonal() in storage.ts). */
export function isChristmasDay(d = new Date()): boolean {
  return d.getMonth() === 11 && d.getDate() === 25;
}

/** Seasonal themes show in the menu only in their season: Christmas in December. */
export function inSeason(t: Theme, d = new Date()): boolean {
  return t !== "christmas" || d.getMonth() === 11;
}

/** Browser bar color, and the swatch in the menu (sky, rail, felt). */
export const THEME_COLORS: Record<Theme, { bg: string; rail: string; felt: string }> = {
  christmas: { bg: "#040a18", rail: "#a01628", felt: "#1e5c30" },
  space: { bg: "#05050f", rail: "#3d3a7a", felt: "#17275c" },
  neon: { bg: "#0b0418", rail: "#e0249f", felt: "#2c1458" },
  vegas: { bg: "#07060a", rail: "#c8962f", felt: "#7a182c" },
  ocean: { bg: "#02101a", rail: "#b5793a", felt: "#0d4866" },
  haunted: { bg: "#07050c", rail: "#5a5668", felt: "#2a1c3a" },
  jungle: { bg: "#04100c", rail: "#9c7a3c", felt: "#155030" },
  arctic: { bg: "#020814", rail: "#a8d8f0", felt: "#164a72" },
  desert: { bg: "#2a0a2a", rail: "#7a4a22", felt: "#7a3a1c" },
  volcano: { bg: "#0a0204", rail: "#2e2626", felt: "#2a1612" },
  sakura: { bg: "#120a24", rail: "#b0243c", felt: "#23204e" },
  terminal: { bg: "#000000", rail: "#0a5a28", felt: "#04180b" },
  classic: { bg: "#0d1b2a", rail: "#4a2c1a", felt: "#1b6e4b" },
};
