// The table drawn as pixel art: nested rounded rectangles rasterized into
// rows of big pixels, so the corners step like an 8-bit sprite. One look per
// theme (ui/themes.ts): rail and felt colors, a faint print on the felt
// (stars, a grid, bubbles...). Rails are plain.

import { Rng } from "../engine/rng";
import { DEFAULT_THEME, type Theme } from "./themes";

const PX = 3; // screen pixels per art pixel

interface Layer {
  inset: number;
  color: string;
}

interface Look {
  /** outline, rail highlight, rail, inner outline, felt edge, felt, felt center */
  colors: [string, string, string, string, string, string, string];
  /** Faint dots printed on the felt, and how sparse they are (art pixels per dot). */
  dots?: { colors: string[]; every: number; size?: number };
  /** Faint lines across the felt, this many art pixels apart (rows only: scanlines). */
  grid?: { color: string; every: number; rowsOnly?: boolean };
  /** Marks across the rail at even steps: bamboo joints, planks. */
  notches?: { color: string; every: number };
  /** Cobwebs strung across the table's corners, over the rail. */
  webs?: string;
  /** See-through felt: how solid the felt edge, felt and center are (0 to 1). The moving backdrop shows through. */
  glass?: [number, number, number];
}

const LOOKS: Record<Theme, Look> = {
  // Pine-green felt (warm, so it stays green over the night sky) in a red rail with gold trim.
  christmas: {
    colors: ["#14040a", "#f3c95a", "#a01628", "#14040a", "#f3c95a", "#1e5c30", "#1e5c30"],
    glass: [0.35, 0.5, 0.5],
  },
  space: {
    colors: ["#04030c", "#8a8fd8", "#3d3a7a", "#04030c", "#8a8fd8", "#131e4a", "#131e4a"],
    glass: [0.35, 0.5, 0.5],
  },
  neon: {
    colors: ["#0a0014", "#ff8be8", "#c2189a", "#0a0014", "#1c0b3a", "#24104a", "#2c1458"],
    grid: { color: "#33186a", every: 16 },
  },
  vegas: {
    colors: ["#140405", "#f3d27a", "#b8862b", "#140405", "#f3d27a", "#5c1020", "#5c1020"],
    glass: [0.35, 0.5, 0.5],
  },
  ocean: {
    colors: ["#02121a", "#ffd9a0", "#b5793a", "#02121a", "#9fe8ff", "#073048", "#073048"],
    glass: [0.35, 0.4, 0.4],
  },
  haunted: {
    colors: ["#050307", "#8c8a9e", "#4a4658", "#050307", "#8c8a9e", "#21152e", "#21152e"],
    glass: [0.35, 0.5, 0.5],
    webs: "#c8c2dc",
  },
  jungle: {
    colors: ["#0b0702", "#d9b56a", "#9c7a3c", "#0b0702", "#d9b56a", "#124528", "#124528"],
    glass: [0.35, 0.5, 0.5],
    notches: { color: "#5a4220", every: 10 },
  },
  arctic: {
    colors: ["#06121c", "#ffffff", "#a8d8f0", "#06121c", "#ffffff", "#124062", "#124062"],
    glass: [0.35, 0.5, 0.5],
  },
  desert: {
    colors: ["#140a04", "#c08850", "#7a4a22", "#140a04", "#f0b070", "#6a3218", "#6a3218"],
    glass: [0.35, 0.5, 0.5],
    notches: { color: "#4e2c12", every: 14 },
  },
  volcano: {
    colors: ["#050202", "#6a5a56", "#2e2626", "#050202", "#ff8a2a", "#221210", "#221210"],
    glass: [0.35, 0.5, 0.5],
  },
  sakura: {
    colors: ["#12040a", "#ff8fa3", "#b0243c", "#12040a", "#ff8fa3", "#1e1c44", "#1e1c44"],
    // A little more solid: the blossoms are bright behind the players.
    glass: [0.35, 0.66, 0.66],
  },
  terminal: {
    colors: ["#000000", "#3cff7a", "#0a5a28", "#000000", "#020c06", "#031208", "#04180b"],
    grid: { color: "#06200f", every: 3, rowsOnly: true },
  },
  classic: {
    colors: ["#140b05", "#6b4226", "#4a2c1a", "#140b05", "#145238", "#18603f", "#1b6e4b"],
  },
};

const INSETS = [0, 1, 2, 4, 5, 7, 10];

let theme: Theme = DEFAULT_THEME;
const repaints = new Set<() => void>();

/** Switch every table on the page to a look. */
export function setTableTheme(t: Theme): void {
  theme = t;
  for (const repaint of repaints) repaint();
}

/** Left/right inset of a rounded rectangle at row y. */
function rowInset(y: number, h: number, r: number): number {
  const dy = y < r ? r - y - 0.5 : y >= h - r ? y - (h - r) + 0.5 : -1;
  if (dy < 0) return 0;
  return Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
}

const tableRadius = (w: number, h: number) => Math.max(6, Math.round(Math.min(w, h) * 0.12));
/** How far each corner's cobweb reaches, in art pixels. */
const webLength = (w: number, h: number, radius: number) => Math.max(10, Math.round(Math.min(radius * 2.1, Math.min(w, h) * 0.3)));

/** A little spider on its thread, drawn in pixels (see .spider in style.css). */
export const SPIDER = ["X.X.X", ".XXX.", "XEXEX", ".XXX.", "X.X.X"];

/**
 * Where the spider's thread hangs from the top right web (down the rail), in screen pixels
 * from the table's corner: its left edge, where the thread starts, and how far
 * down it can climb. Null for themes without webs.
 */
export function spiderSpot(width: number, height: number, look: Look = LOOKS[theme]): { x: number; top: number; drop: number } | null {
  if (!look.webs) return null;
  const w = Math.floor(width / PX);
  const h = Math.floor(height / PX);
  const len = webLength(w, h, tableRadius(w, h));
  // Down the right-hand rail, where players never cover it: the 5-pixel
  // spider sits right on the rail (the felt starts 5 pixels in).
  const top = Math.round(len * 0.15);
  return { x: (w - 5) * PX, top: top * PX, drop: Math.round(len * 1.2) * PX };
}

export function tableSVG(width: number, height: number, look: Look = LOOKS[theme]): string {
  const w = Math.floor(width / PX);
  const h = Math.floor(height / PX);
  const radius = tableRadius(w, h);
  const layers: Layer[] = INSETS.map((inset, i) => ({ inset, color: look.colors[i]! }));
  /** A layer's rounded rectangle, as rows of rects. */
  const shape = (inset: number, fill: string, extra = ""): string => {
    const lw = w - inset * 2;
    const lh = h - inset * 2;
    const r = Math.max(2, radius - inset);
    if (lw <= 0 || lh <= 0) return "";
    let out = "";
    let y = 0;
    while (y < lh) {
      // Merge rows with the same inset into one rect.
      const rowIn = rowInset(y, lh, r);
      let run = 1;
      while (y + run < lh && rowInset(y + run, lh, r) === rowIn) run++;
      out += `<rect x="${inset + rowIn}" y="${inset + y}" width="${lw - rowIn * 2}" height="${run}" fill="${fill}"${extra}/>`;
      y += run;
    }
    return out;
  };
  let body = "";
  if (look.glass) {
    // Each layer is only a ring (masked by the next one in), so the see-through
    // felt doesn't sit on top of solid rail.
    let defs = "";
    layers.forEach((layer, i) => {
      const next = layers[i + 1];
      const solid = i < 4 ? 1 : look.glass![i - 4]!;
      const extra = solid < 1 ? ` fill-opacity="${solid}"` : "";
      if (!next) { body += shape(layer.inset, layer.color, extra); return; }
      defs += `<mask id="m${i}"><rect width="${w}" height="${h}" fill="#fff"/>${shape(next.inset, "#000")}</mask>`;
      body += `<g mask="url(#m${i})">${shape(layer.inset, layer.color, extra)}</g>`;
    });
    body = `<defs>${defs}</defs>${body}`;
  } else {
    for (const layer of layers) body += shape(layer.inset, layer.color);
  }

  // The felt's print stays clear of its edge.
  const felt = 8;
  const fh = h - felt * 2;
  const fr = Math.max(2, radius - felt);
  const onFelt = (x: number, y: number) => {
    const inset = rowInset(y - felt, fh, fr);
    return y >= felt && y < h - felt && x >= felt + inset && x < w - felt - inset;
  };

  if (look.grid) {
    const { color, every } = look.grid;
    // Lines placed out from the middle, each one mirrored on the other side, so
    // a square sits in the very center and both edges match.
    const mirrored = (size: number): number[] => {
      const first = Math.floor((size - every) / 2);
      const out: number[] = [];
      for (let x = first; x >= felt + 4; x -= every) out.push(x, size - 1 - x);
      return out.sort((a, b) => a - b);
    };
    for (const y of mirrored(h)) {
      const inset = rowInset(y - felt, fh, fr);
      body += `<rect x="${felt + inset}" y="${y}" width="${w - (felt + inset) * 2}" height="1" fill="${color}"/>`;
    }
    for (const x of look.grid.rowsOnly ? [] : mirrored(w)) {
      // One run per column: where it starts and ends on the felt.
      let y0 = felt;
      while (y0 < h - felt && !onFelt(x, y0)) y0++;
      let y1 = h - felt - 1;
      while (y1 > y0 && !onFelt(x, y1)) y1--;
      if (y1 > y0) body += `<rect x="${x}" y="${y0}" width="1" height="${y1 - y0 + 1}" fill="${color}"/>`;
    }
  }

  if (look.webs) {
    // A web strung across each corner of the table, over the rail, where
    // players can't cover it: threads fanning out from the corner, joined by
    // rings that sag a little, like a real web. One has a small spider.
    const color = look.webs;
    const len = webLength(w, h, radius);
    const pts: [number, number][] = [];
    const threads = 6;
    const ends: [number, number][] = [];
    for (let k = 0; k < threads; k++) {
      const a = (k / (threads - 1)) * (Math.PI / 2);
      ends.push([Math.cos(a), Math.sin(a)]);
      for (let d = 0; d < len; d++) pts.push([Math.round(Math.cos(a) * d), Math.round(Math.sin(a) * d)]);
    }
    for (const ring of [0.3, 0.5, 0.7, 0.9]) {
      for (let k = 0; k + 1 < threads; k++) {
        const [ax, ay] = ends[k]!;
        const [bx, by] = ends[k + 1]!;
        const r = len * ring;
        for (let t = 0; t <= 1; t += 1 / (r * 0.9)) {
          const sag = 1 - 0.14 * Math.sin(Math.PI * t);
          pts.push([Math.round((ax + (bx - ax) * t) * r * sag), Math.round((ay + (by - ay) * t) * r * sag)]);
        }
      }
    }
    const seen = new Set<string>();
    let web = "";
    for (const [x, y] of pts) {
      for (const [px, py] of [[x, y], [w - 1 - x, y], [x, h - 1 - y], [w - 1 - x, h - 1 - y]] as const) {
        const key = `${px},${py}`;
        if (seen.has(key) || px < 0 || py < 0 || px >= w || py >= h) continue;
        seen.add(key);
        web += `<rect x="${px}" y="${py}" width="1" height="1"/>`;
      }
    }
    body += `<g fill="${color}" fill-opacity="0.8">${web}</g>`;
    // (The spider climbing its thread from the top right web is .spider, see spiderSpot.)
  }

  if (look.notches) {
    // Across the rail (between its outlines), on the straight parts, mirrored
    // from the middle so both sides match.
    const { color, every } = look.notches;
    const marks = (size: number): number[] => {
      const out: number[] = [];
      for (let x = Math.floor((size - every) / 2); x >= radius; x -= every) out.push(x, size - 1 - x);
      return out;
    };
    for (const x of marks(w)) body += `<rect x="${x}" y="1" width="1" height="3" fill="${color}"/><rect x="${x}" y="${h - 4}" width="1" height="3" fill="${color}"/>`;
    for (const y of marks(h)) body += `<rect x="1" y="${y}" width="3" height="1" fill="${color}"/><rect x="${w - 4}" y="${y}" width="3" height="1" fill="${color}"/>`;
  }

  if (look.dots) {
    // Same pattern every time.
    const rng = new Rng(7);
    const { colors, every, size = 1 } = look.dots;
    for (let i = 0; i < Math.floor(((w - felt * 2) * fh) / every); i++) {
      const x = felt + rng.int(w - felt * 2);
      const y = felt + rng.int(fh);
      const c = colors[rng.int(colors.length)];
      if (!onFelt(x, y) || !onFelt(x + size, y + size)) continue;
      if (size === 1) body += `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`;
      // A little ring (a bubble).
      else body += `<rect x="${x}" y="${y - 1}" width="${size}" height="1" fill="${c}"/><rect x="${x}" y="${y + size}" width="${size}" height="1" fill="${c}"/><rect x="${x - 1}" y="${y}" width="1" height="${size}" fill="${c}"/><rect x="${x + size}" y="${y}" width="1" height="${size}" fill="${c}"/>`;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * PX}" height="${h * PX}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${body}</svg>`;
}

/** A small picture of a theme's table, for the menu. */
export function tableSwatch(t: Theme): string {
  return tableSVG(96, 60, LOOKS[t]);
}

/** Keep the element's background painted as a pixel table at its current size. */
export function paintTable(el: HTMLElement): void {
  let last = "";
  const paint = () => {
    const { width, height } = el.getBoundingClientRect();
    const key = `${theme}:${Math.round(width)}x${Math.round(height)}`;
    if (key === last || width < 10 || height < 10) return;
    last = key;
    const svg = tableSVG(width, height);
    const spot = spiderSpot(width, height);
    if (spot) {
      el.style.setProperty("--spider-x", `${spot.x}px`);
      el.style.setProperty("--spider-top", `${spot.top}px`);
      el.style.setProperty("--spider-drop", `${spot.drop}px`);
    }
    el.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  };
  paint();
  repaints.add(paint);
  new ResizeObserver(paint).observe(el);
}
