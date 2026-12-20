// The table drawn as pixel art: nested rounded rectangles rasterized into
// rows of big pixels, so the corners step like an 8-bit sprite. One look per
// theme (ui/themes.ts): rail and felt colors, a faint print on the felt
// (stars, a grid, bubbles...), and small lights along the rail.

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
  /** Faint lines across the felt, this many art pixels apart. */
  grid?: { color: string; every: number };
  /** Lights along the rail, this far apart (the space station's running lights; other rails are plain). */
  lights?: { colors: string[]; every: number };
}

const LOOKS: Record<Theme, Look> = {
  space: {
    colors: ["#04030c", "#8a8fd8", "#3d3a7a", "#04030c", "#0e1638", "#131e4a", "#17275c"],
    dots: { colors: ["#2a3a78", "#33478c", "#4a5fa8"], every: 70 },
    lights: { colors: ["#36e2ff", "#ffd166", "#ff6b9d"], every: 9 },
  },
  neon: {
    colors: ["#0a0014", "#ff8be8", "#c2189a", "#0a0014", "#1c0b3a", "#24104a", "#2c1458"],
    grid: { color: "#33186a", every: 16 },
  },
  vegas: {
    colors: ["#140405", "#f3d27a", "#b8862b", "#140405", "#4a0c18", "#5c1020", "#6b1428"],
    dots: { colors: ["#7c1d33", "#86223a"], every: 45 },
  },
  ocean: {
    colors: ["#02121a", "#ffd9a0", "#b5793a", "#02121a", "#07324a", "#0a3d58", "#0d4866"],
    dots: { colors: ["#1a6a8a", "#15607e"], every: 190, size: 2 },
  },
  haunted: {
    colors: ["#050307", "#8c8a9e", "#4a4658", "#050307", "#1a1124", "#21152e", "#281a38"],
    dots: { colors: ["#3a2a4e", "#33264a"], every: 110 },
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

export function tableSVG(width: number, height: number, look: Look = LOOKS[theme]): string {
  const w = Math.floor(width / PX);
  const h = Math.floor(height / PX);
  const radius = Math.max(6, Math.round(Math.min(w, h) * 0.16));
  const layers: Layer[] = INSETS.map((inset, i) => ({ inset, color: look.colors[i]! }));
  let body = "";
  for (const layer of layers) {
    const lw = w - layer.inset * 2;
    const lh = h - layer.inset * 2;
    const r = Math.max(2, radius - layer.inset);
    if (lw <= 0 || lh <= 0) continue;
    let y = 0;
    while (y < lh) {
      // Merge rows with the same inset into one rect.
      const inset = rowInset(y, lh, r);
      let run = 1;
      while (y + run < lh && rowInset(y + run, lh, r) === inset) run++;
      body += `<rect x="${layer.inset + inset}" y="${layer.inset + y}" width="${lw - inset * 2}" height="${run}" fill="${layer.color}"/>`;
      y += run;
    }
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
    for (const x of mirrored(w)) {
      // One run per column: where it starts and ends on the felt.
      let y0 = felt;
      while (y0 < h - felt && !onFelt(x, y0)) y0++;
      let y1 = h - felt - 1;
      while (y1 > y0 && !onFelt(x, y1)) y1--;
      if (y1 > y0) body += `<rect x="${x}" y="${y0}" width="1" height="${y1 - y0 + 1}" fill="${color}"/>`;
    }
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

  if (look.lights) {
    // Lights along the straight parts of the rail.
    const { colors, every } = look.lights;
    let n = 0;
    for (let x = radius + 2; x < w - radius - 2; x += every) {
      const c = colors[n++ % colors.length];
      body += `<rect x="${x}" y="2" width="1" height="1" fill="${c}"/><rect x="${x}" y="${h - 3}" width="1" height="1" fill="${c}"/>`;
    }
    for (let y = radius + 2; y < h - radius - 2; y += every) {
      const c = colors[n++ % colors.length];
      body += `<rect x="2" y="${y}" width="1" height="1" fill="${c}"/><rect x="${w - 3}" y="${y}" width="1" height="1" fill="${c}"/>`;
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
    el.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  };
  paint();
  repaints.add(paint);
  new ResizeObserver(paint).observe(el);
}
