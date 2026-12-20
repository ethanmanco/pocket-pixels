// The backdrop behind the table, one scene per theme (ui/themes.ts), drawn once
// per screen size into a low-resolution canvas and scaled up with crisp pixels.
//   space    starfield, dithered nebula, a ringed planet and a small moon
//   neon     a synthwave sunset over a glowing grid
//   vegas    a night skyline with lit windows and searchlights
//   ocean    deep water with light rays, seaweed and a sandy floor
//   haunted  a full moon over a foggy graveyard, with bats
//   classic  plain (drawn by CSS)
// Big set pieces (planet, sun, moon, fish) only appear on wide screens: on a
// phone the table covers the middle. A few CSS-animated sparkles (stars, or
// bubbles under the sea) move slowly; reduced motion keeps them still.

import { Rng } from "../engine/rng";
import { SUIT_SHAPES } from "./cards";
import { DEFAULT_THEME, type Theme } from "./themes";

const PX = 3; // screen pixels per art pixel

type RGB = [number, number, number];

// 4 x 4 ordered dither: smooth gradients from a few flat colors.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const dither = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]!;

function hex(c: string): RGB {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
const hexes = (cs: string[]) => cs.map(hex);
const dim = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

interface Paint {
  w: number;
  h: number;
  wide: boolean;
  rng: Rng;
  put(x: number, y: number, c: RGB): void;
}

/** A dithered vertical gradient between rows y0 and y1. */
function gradient(p: Paint, colors: RGB[], y0 = 0, y1 = p.h): void {
  for (let y = y0; y < y1; y++) {
    const t = ((y - y0) / Math.max(1, y1 - y0)) * (colors.length - 1);
    for (let x = 0; x < p.w; x++) p.put(x, y, colors[Math.min(colors.length - 1, Math.floor(t + dither(x, y)))]!);
  }
}

/** Scattered stars above row `below` (default: everywhere), one per `every` pixels. */
function stars(p: Paint, every: number, palette: RGB[], below = p.h): void {
  const count = Math.floor((p.w * below) / every);
  for (let i = 0; i < count; i++) {
    const x = p.rng.int(p.w);
    const y = p.rng.int(below);
    const c = palette[p.rng.int(palette.length)]!;
    const faint = p.rng.next() < 0.6;
    p.put(x, y, faint ? dim(c, 0.55) : c);
    if (!faint && p.rng.next() < 0.12) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) p.put(x + dx, y + dy, dim(c, 0.5));
    }
  }
}

/** A ball lit from the upper left, dithered into its shades (dark to light). */
function ball(p: Paint, cx: number, cy: number, r: number, shades: RGB[], bias = 0.55): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const light = (-(x + y) / (r * 1.6) + bias) * (shades.length - 1);
      const band = Math.max(0, Math.min(shades.length - 1, Math.floor(light + dither(cx + x, cy + y))));
      p.put(cx + x, cy + y, shades[band]!);
    }
  }
}

/** A small sprite from rows of "X" and ".". */
function sprite(p: Paint, rows: string[], x0: number, y0: number, c: RGB): void {
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && p.put(x0 + x, y0 + y, c)));
}

// ------------------------------------------------------------------ scenes

function space(p: Paint): void {
  const { w, h } = p;
  gradient(p, hexes(["#05050f", "#080a1c", "#0c0d27"]));
  // Nebula: two soft clouds, dithered out at the edges.
  const NEBULA = hexes(["#1b1240", "#2a1652", "#102d4a"]);
  const clouds = [
    { cx: w * 0.2, cy: h * 0.3, r: Math.max(w, h) * 0.45, c: 0 },
    { cx: w * 0.85, cy: h * 0.8, r: Math.max(w, h) * 0.4, c: 2 },
  ];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (const cl of clouds) {
        const d = Math.hypot(x - cl.cx, (y - cl.cy) * 1.4) / cl.r;
        const wave = 0.5 + 0.25 * Math.sin(x * 0.09 + y * 0.05) + 0.25 * Math.sin(y * 0.11 - x * 0.03);
        const v = (1 - d) * wave;
        if (v > 0.12 + dither(x, y) * 0.5) p.put(x, y, NEBULA[v > 0.45 ? 1 : cl.c]!);
      }
    }
  }
  stars(p, 90, hexes(["#ffffff", "#cfe3ff", "#ffe9b0", "#b9a8ff"]));
  if (!p.wide) return;

  // Ringed planet, below the top bar, in the open space above the side panel on desktop.
  const RING = hexes(["#d9a441", "#f3d27a"]);
  const pr = Math.max(14, Math.round(Math.min(w, h) * 0.16));
  const px = Math.round(w * 0.86);
  const py = Math.round(h * 0.34);
  const back: [number, number][] = [];
  const front: [number, number][] = [];
  for (let a = 0; a < Math.PI * 2; a += 0.004) {
    for (const k of [1.55, 1.65, 1.75]) {
      const pt: [number, number] = [Math.round(px + Math.cos(a) * pr * k), Math.round(py + Math.sin(a) * pr * k * 0.28)];
      (Math.sin(a) < 0 ? back : front).push(pt);
    }
  }
  for (const [x, y] of back) p.put(x, y, RING[0]!);
  const PLANET = hexes(["#3b2d7a", "#5b46b0", "#8b74e6", "#c4b3ff"]);
  for (let y = -pr; y <= pr; y++) {
    for (let x = -pr; x <= pr; x++) {
      if (x * x + y * y > pr * pr) continue;
      const light = (-(x + y) / (pr * 1.6) + 0.55) * (PLANET.length - 1);
      const band = Math.max(0, Math.min(PLANET.length - 1, Math.floor(light + dither(x + px, y + py))));
      // Faint stripes, like bands of cloud.
      const stripe = Math.sin((y / pr) * 9) > 0.75 ? 1 : 0;
      p.put(px + x, py + y, PLANET[Math.min(PLANET.length - 1, band + stripe)]!);
    }
  }
  for (const [x, y] of front) p.put(x, y, RING[1]!);
  // A small moon.
  ball(p, Math.round(w * 0.1), Math.round(h * 0.88), Math.max(5, Math.round(pr * 0.32)), hexes(["#5e6a80", "#9aa7bd", "#d7deea"]), 0.5);
}

function neon(p: Paint): void {
  const { w, h } = p;
  // On a phone the floor shows under the buttons; on a wide screen the sun
  // sits in the open space above the side panel.
  const horizon = Math.round(h * (p.wide ? 0.5 : 0.72));
  gradient(p, hexes(["#0b0418", "#12062a", "#1e0838", "#34093f"]), 0, horizon);
  stars(p, 140, hexes(["#ffffff", "#ffb8f0", "#9fe8ff"]), Math.round(horizon * 0.8));

  // A striped sunset sun, half below the horizon.
  const sunX = Math.round(p.wide ? w * 0.84 : w * 0.5);
  if (p.wide) {
    const r = Math.max(14, Math.round(Math.min(w, h) * 0.2));
    const SUN = hexes(["#ffe66d", "#ffd166", "#ff9f1c", "#ff6b6b", "#ff4fd8"]);
    for (let y = -r; y <= 0; y++) {
      // Gaps that get wider toward the horizon.
      const fromBottom = -y;
      if (fromBottom < r * 0.55) {
        const gap = Math.max(1, Math.round((r * 0.55 - fromBottom) / 6));
        if (fromBottom % 6 < gap) continue;
      }
      const t = ((y + r) / r) * (SUN.length - 1);
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y > r * r) continue;
        p.put(sunX + x, horizon + y, SUN[Math.min(SUN.length - 1, Math.floor(t + dither(x, y)))]!);
      }
    }
  }

  // The floor: dark, with a glowing grid running to the horizon.
  const FLOOR = hex("#0d0320");
  const LINE = hex("#7a1a8a");
  const BRIGHT = hex("#ff4fd8");
  for (let y = horizon; y < h; y++) for (let x = 0; x < w; x++) p.put(x, y, FLOOR);
  for (let i = 1, y = horizon; y < h; i++) {
    for (let x = 0; x < w; x++) p.put(x, y, i === 1 ? BRIGHT : LINE);
    y = horizon + Math.round(i * i * 0.9 + i * 3);
  }
  // Lines fanning out from under the sun, in mirrored pairs so both sides
  // match. They already have some room at the horizon (instead of meeting in
  // a point), and each is drawn solid: where a line moves more than a pixel
  // between rows, the gap is filled in.
  const depth = h - horizon;
  const mid = p.wide ? sunX : (w - 1) / 2;
  const step = Math.max(16, Math.round(w / 9));
  const atHorizon = 0.3;
  for (let k = 0; mid + (k + 0.5) * step * atHorizon < w * 1.5; k++) {
    const off = (k + 0.5) * step;
    let prev = -1;
    for (let y = horizon + 1; y < h; y++) {
      const t = atHorizon + (1 - atHorizon) * ((y - horizon) / depth);
      const x = Math.round(mid + off * t);
      const from = prev < 0 ? x : Math.min(x, prev + 1);
      for (let fx = from; fx <= x; fx++) {
        p.put(fx, y, LINE);
        p.put(Math.round(2 * mid - fx), y, LINE);
      }
      prev = x;
    }
  }
}

function vegas(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#07060a", "#0d0a18", "#170d22", "#26112c"]));
  stars(p, 160, hexes(["#ffffff", "#ffe9b0"]), Math.round(h * 0.5));

  // Searchlights sweeping up from the city.
  if (p.wide) {
    const BEAM = hex("#241a3a");
    for (const [bx, angle] of [[w * 0.18, -0.35], [w * 0.7, 0.3]] as const) {
      for (let y = 0; y < h * 0.85; y++) {
        const along = (h * 0.85 - y) / (h * 0.85);
        const cx = bx + Math.tan(angle) * (h * 0.85 - y);
        const half = 2 + along * w * 0.05;
        for (let x = Math.floor(cx - half); x <= cx + half; x++) {
          if (dither(x, y) < 0.55 - along * 0.4) p.put(x, y, BEAM);
        }
      }
    }
  }

  // Two rows of buildings: a taller, lighter one behind, a darker one in front.
  const WINDOWS = hexes(["#ffd166", "#ffb347", "#fff1c1", "#ff6b9d", "#36e2ff"]);
  for (const [shade, tall, lit] of [["#120e1e", 0.34, 0.18], ["#08060e", 0.22, 0.3]] as const) {
    const c = hex(shade);
    for (let x = -rng.int(6); x < w; ) {
      const bw = 6 + rng.int(p.wide ? 12 : 8);
      const bh = Math.round(h * (0.06 + rng.next() * tall));
      const top = h - bh;
      for (let y = top; y < h; y++) for (let dx = 0; dx < bw; dx++) p.put(x + dx, y, c);
      for (let y = top + 2; y < h - 1; y += 3) {
        for (let dx = 2; dx < bw - 1; dx += 2) {
          if (rng.next() < lit) p.put(x + dx, y, dim(WINDOWS[rng.int(WINDOWS.length)]!, 0.75));
        }
      }
      // A red light on the tallest towers.
      if (bh > h * 0.25) p.put(x + (bw >> 1), top - 1, hex("#ff4f4f"));
      x += bw + rng.int(2);
    }
  }

  // A casino sign: the four suits in a box ringed with bulbs.
  if (p.wide) {
    // About a quarter of the screen wide, at most twice the art size.
    const scale = Math.max(1, Math.min(2, Math.floor((w * 0.26) / 51)));
    const cell = 9 * scale;
    const gap = 3 * scale;
    const bw = cell * 4 + gap * 5;
    const bh = cell + gap * 2 + 2;
    const x0 = Math.round(w * 0.84 - bw / 2);
    const y0 = Math.round(h * 0.3 - bh / 2);
    const BOX = hex("#1a0a14");
    const EDGE = hex("#b8862b");
    for (let y = -2; y < bh + 2; y++) for (let x = -2; x < bw + 2; x++) {
      const edge = y < 0 || x < 0 || y >= bh || x >= bw;
      p.put(x0 + x, y0 + y, edge ? EDGE : BOX);
    }
    const BULBS = hexes(["#fff1c1", "#ffd166"]);
    let n = 0;
    for (let x = 0; x < bw; x += 3) { p.put(x0 + x, y0 - 4, BULBS[n++ % 2]!); p.put(x0 + x, y0 + bh + 3, BULBS[n % 2]!); }
    for (let y = 0; y < bh; y += 3) { p.put(x0 - 4, y0 + y, BULBS[n++ % 2]!); p.put(x0 + bw + 3, y0 + y, BULBS[n % 2]!); }
    // A post down to the skyline.
    for (let y = y0 + bh + 5; y < h; y++) { p.put(Math.round(w * 0.84) - 1, y, hex("#120e1e")); p.put(Math.round(w * 0.84), y, hex("#120e1e")); }
    const INK = { s: hex("#36e2ff"), h: hex("#ff4f6d"), d: hex("#ff4f6d"), c: hex("#36e2ff") };
    (["s", "h", "d", "c"] as const).forEach((suit, i) => {
      SUIT_SHAPES[suit].forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === ".") return;
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
          p.put(x0 + gap + i * (cell + gap) + x * scale + sx, y0 + gap + 1 + y * scale + sy, INK[suit]);
        }
      }));
    });
  }
}

function ocean(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#0b3a58", "#072c46", "#041d32", "#02111e"]));

  // Light rays slanting down from the surface.
  const RAY = hex("#0e4566");
  for (let i = 0; i < (p.wide ? 6 : 3); i++) {
    const x0 = rng.int(w) - w * 0.1;
    const width = 3 + rng.int(6);
    const slope = 0.35;
    for (let y = 0; y < h * 0.7; y++) {
      const fade = 1 - y / (h * 0.7);
      for (let dx = 0; dx < width; dx++) {
        const x = Math.round(x0 + dx + y * slope);
        if (dither(x, y) < fade * 0.6) p.put(x, y, RAY);
      }
    }
  }
  // Specks drifting in the water.
  stars(p, 200, hexes(["#3f7f9f", "#2f6a88"]));

  // A sandy floor with a wavy top.
  const SAND = hexes(["#1f1a12", "#2e2618", "#3d3220"]);
  const floorY = (x: number) => Math.round(h * 0.93 + Math.sin(x * 0.07) * 2 + Math.sin(x * 0.023) * 3);
  for (let x = 0; x < w; x++) {
    const top = floorY(x);
    for (let y = top; y < h; y++) {
      const t = ((y - top) / Math.max(1, h - top)) * (SAND.length - 1);
      p.put(x, y, SAND[SAND.length - 1 - Math.min(SAND.length - 1, Math.floor(t + dither(x, y)))]!);
    }
  }
  // Seaweed swaying up from the floor.
  const WEED = hexes(["#0d4a32", "#137044", "#1b8a52"]);
  for (let i = 0; i < Math.max(5, Math.round(w / 18)); i++) {
    const x0 = rng.int(w);
    const tall = Math.round(h * (0.06 + rng.next() * (p.wide ? 0.22 : 0.12)));
    const c = WEED[rng.int(WEED.length)]!;
    const phase = rng.next() * 6;
    for (let k = 0; k < tall; k++) {
      const x = Math.round(x0 + Math.sin(k * 0.25 + phase) * 2);
      p.put(x, floorY(x0) - k, c);
      p.put(x + 1, floorY(x0) - k, c);
    }
  }
  // A few fish, where there's room.
  if (p.wide) {
    const FISH = ["..XX..X", ".XXXXXX", "XXX.XX.", ".XXXXXX", "..XX..X"];
    const COLORS = hexes(["#ff9f1c", "#ffd166", "#ff6b9d"]);
    for (const [fx, fy] of [[0.8, 0.3], [0.86, 0.36], [0.76, 0.4], [0.08, 0.55]] as const) {
      sprite(p, FISH, Math.round(w * fx), Math.round(h * fy), COLORS[rng.int(COLORS.length)]!);
    }
  }
}

function haunted(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#07050c", "#0e0818", "#170c24", "#21102c"]));
  stars(p, 170, hexes(["#ffffff", "#d9c8ff"]), Math.round(h * 0.6));

  // A big full moon with a soft glow, and bats.
  if (p.wide) {
    const mx = Math.round(w * 0.84);
    const my = Math.round(h * 0.28);
    const r = Math.max(10, Math.round(Math.min(w, h) * 0.13));
    const GLOW = hex("#2a1d3c");
    for (let y = -r * 2; y <= r * 2; y++) {
      for (let x = -r * 2; x <= r * 2; x++) {
        const d = Math.hypot(x, y) / r;
        if (d > 1 && d < 2 && dither(mx + x, my + y) < (2 - d) * 0.7) p.put(mx + x, my + y, GLOW);
      }
    }
    ball(p, mx, my, r, hexes(["#b8b090", "#d8d2b0", "#efe9cc", "#fbf7e4"]), 0.75);
    const CRATER = hex("#c9c19f");
    for (const [cx, cy, cr] of [[-0.3, -0.2, 0.18], [0.25, 0.2, 0.22], [0.1, -0.45, 0.1], [-0.35, 0.4, 0.12]] as const) {
      const rr = Math.max(1, Math.round(r * cr));
      for (let y = -rr; y <= rr; y++) for (let x = -rr; x <= rr; x++) if (x * x + y * y <= rr * rr) p.put(mx + Math.round(cx * r) + x, my + Math.round(cy * r) + y, CRATER);
    }
    const BAT = ["X.....X", "XX.X.XX", ".XXXXX.", "..X.X.."];
    const BLACK = hex("#040208");
    for (const [bx, by] of [[-1.6, -0.6], [-1.1, 0.9], [1.4, -1.2], [-2.4, 0.2], [0.6, 1.6]] as const) {
      sprite(p, BAT, Math.round(mx + bx * r), Math.round(my + by * r), BLACK);
    }
  }

  // Fog drifting low.
  const FOG = hex("#241b33");
  for (let y = Math.round(h * 0.72); y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = 0.5 + 0.5 * Math.sin(x * 0.05 + y * 0.3) * Math.sin(x * 0.013 - y * 0.08);
      if (v * 0.6 > dither(x, y)) p.put(x, y, FOG);
    }
  }

  // A hill of graves, and a bare tree.
  const HILL = hex("#0a0612");
  const STONE = hex("#1f1a2c");
  const hillY = (x: number) => Math.round(h * 0.9 - Math.sin((x / w) * Math.PI) * h * 0.04 + Math.sin(x * 0.05) * 1.5);
  for (let x = 0; x < w; x++) for (let y = hillY(x); y < h; y++) p.put(x, y, HILL);
  for (let x = 4 + rng.int(8); x < w - 6; x += 10 + rng.int(p.wide ? 18 : 10)) {
    const sw = 4 + rng.int(2);
    const sh = 5 + rng.int(4);
    const base = hillY(x + (sw >> 1)) + 1;
    const cross = rng.next() < 0.3;
    if (cross) {
      for (let y = 0; y < sh + 2; y++) p.put(x + 2, base - y, STONE);
      for (let dx = 0; dx < 5; dx++) p.put(x + dx, base - sh + 1, STONE);
    } else {
      for (let y = 0; y < sh; y++) for (let dx = 0; dx < sw; dx++) {
        // Rounded top.
        if (y === sh - 1 && (dx === 0 || dx === sw - 1)) continue;
        p.put(x + dx, base - y, STONE);
      }
    }
  }
  if (p.wide) {
    // Trunk and a few crooked branches, from the left edge of the hill.
    const tx = Math.round(w * 0.07);
    const ty = hillY(tx);
    const tall = Math.round(h * 0.3);
    for (let k = 0; k < tall; k++) {
      const x = tx + Math.round(Math.sin(k * 0.08) * 1.5);
      p.put(x, ty - k, HILL);
      if (k < tall * 0.4) p.put(x + 1, ty - k, HILL);
    }
    for (const [at, dir, len] of [[0.5, 1, 0.35], [0.65, -1, 0.3], [0.8, 1, 0.25], [0.9, -1, 0.15]] as const) {
      let x = tx;
      let y = ty - Math.round(tall * at);
      for (let k = 0; k < tall * len; k++) {
        x += dir;
        if (k % 3 === 0) y--;
        p.put(x, y, HILL);
      }
    }
  }
}

const SCENES: Record<Theme, ((p: Paint) => void) | null> = { space, neon, vegas, ocean, haunted, classic: null };

/** Where the slow sparkles go: stars in the sky, or bubbles everywhere under the sea. */
const SPARKLES: Record<Theme, { count: number; top: number }> = {
  space: { count: 14, top: 1 },
  neon: { count: 10, top: 0.6 },
  vegas: { count: 10, top: 0.45 },
  ocean: { count: 12, top: 1 },
  haunted: { count: 10, top: 0.55 },
  classic: { count: 0, top: 0 },
};

let theme: Theme = DEFAULT_THEME;
let redraw: (() => void) | null = null;

/** Switch the backdrop to a theme's scene. */
export function setBackdropTheme(t: Theme): void {
  theme = t;
  redraw?.();
}

export function paintSpace(canvas: HTMLCanvasElement, twinkleLayer: HTMLElement): void {
  let last = "";
  const draw = () => {
    const w = Math.ceil(window.innerWidth / PX);
    const h = Math.ceil(window.innerHeight / PX);
    const key = `${theme}:${w}x${h}`;
    if (key === last) return;
    last = key;
    const scene = SCENES[theme];
    const rng = new Rng(20261115);
    if (scene) {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      scene({
        w, h, rng,
        wide: window.innerWidth >= 700,
        put(x, y, c) {
          if (x < 0 || y < 0 || x >= w || y >= h) return;
          const i = (y * w + x) * 4;
          d[i] = c[0];
          d[i + 1] = c[1];
          d[i + 2] = c[2];
          d[i + 3] = 255;
        },
      });
      ctx.putImageData(img, 0, 0);
    }

    // A few sparkles that move slowly (CSS, so reduced motion can stop them).
    const { count, top } = SPARKLES[theme];
    const tw: HTMLElement[] = [];
    for (let i = 0; i < count; i++) {
      const s = document.createElement("i");
      s.style.left = `${(rng.next() * 100).toFixed(2)}%`;
      s.style.top = `${(rng.next() * 100 * top).toFixed(2)}%`;
      s.style.animationDelay = `${(rng.next() * -8).toFixed(2)}s`;
      s.style.animationDuration = `${(4 + rng.next() * 4).toFixed(2)}s`;
      tw.push(s);
    }
    twinkleLayer.replaceChildren(...tw);
  };
  redraw = draw;
  draw();
  window.addEventListener("resize", draw);
}
