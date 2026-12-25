// Shared drawing helpers for the backdrops: the still scenes (space.ts) and
// the moving layer over them (scenery.ts). Both draw in art pixels, PX screen
// pixels each.

import type { Rng } from "../engine/rng";

export const PX = 3; // screen pixels per art pixel
/** The backdrops reach this many screen pixels past each edge, so they can lean with the phone. */
export const BLEED = 16;

export type RGB = [number, number, number];

// 4 x 4 ordered dither: smooth gradients from a few flat colors.
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const dither = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]!;

export function hex(c: string): RGB {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
export const hexes = (cs: string[]) => cs.map(hex);
export const dim = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export interface Paint {
  w: number;
  h: number;
  wide: boolean;
  rng: Rng;
  put(x: number, y: number, c: RGB): void;
  /** Blend a color over what's there (0 to 1). */
  mix(x: number, y: number, c: RGB, a: number): void;
  /** Where the still scene put things the moving layer animates (see scenery.ts). */
  notes: Notes;
}

/** Spots in a still scene that its moving layer brings to life. */
export interface Notes {
  /** City windows: where, the lit color (null when dark), and the wall behind. */
  windows?: { x: number; y: number; lit: RGB | null; wall: RGB }[];
  /** The highest building at each column (searchlights go behind them). */
  skyline?: number[];
  /** Sign bulbs, in order around the sign. */
  bulbs?: [number, number][];
  /** Glowing eyes in the dark, and the color behind them. */
  eyes?: { x: number; y: number; back: RGB }[];
  /** The tops of tiki torch poles. */
  torches?: [number, number][];
  /** Graves a ghost can rise from. */
  graves?: [number, number][];
  /** The top of the ground along the bottom edge (sea floor, snow) at each column. */
  ground?: number[];
  /** The volcano's crater, if there is one. */
  crater?: [number, number];
  /** Christmas tree lights and ornaments that twinkle, with their colors. */
  lights?: { x: number; y: number; c: RGB }[];
  /** The star on top of the Christmas tree. */
  treeTop?: [number, number];
  /** The tops of chimneys, where smoke rises. */
  chimneys?: [number, number][];
}

/** A dithered vertical gradient between rows y0 and y1. */
export function gradient(p: Paint, colors: RGB[], y0 = 0, y1 = p.h): void {
  for (let y = y0; y < y1; y++) {
    const t = ((y - y0) / Math.max(1, y1 - y0)) * (colors.length - 1);
    for (let x = 0; x < p.w; x++) p.put(x, y, colors[Math.min(colors.length - 1, Math.floor(t + dither(x, y)))]!);
  }
}

/** Scattered stars above row `below` (default: everywhere), one per `every` pixels. */
export function stars(p: Paint, every: number, palette: RGB[], below = p.h): void {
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
export function ball(p: Paint, cx: number, cy: number, r: number, shades: RGB[], bias = 0.55): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const light = (-(x + y) / (r * 1.6) + bias) * (shades.length - 1);
      const band = Math.max(0, Math.min(shades.length - 1, Math.floor(light + dither(cx + x, cy + y))));
      p.put(cx + x, cy + y, shades[band]!);
    }
  }
}

/** A sprite in several colors: each letter is looked up in `colors`; "." is clear. */
export function sprite2(p: Pick<Paint, "put" | "mix">, rows: readonly string[], x0: number, y0: number, colors: Record<string, RGB>, alpha = 1, scale = 1): void {
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = colors[ch];
    if (!c) return;
    for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
      const px = x0 + x * scale + sx;
      const py = y0 + y * scale + sy;
      if (alpha >= 1) p.put(px, py, c);
      else p.mix(px, py, c, alpha);
    }
  }));
}

/** A small sprite from rows of "X" and ".". */
export function sprite(p: Pick<Paint, "put">, rows: string[], x0: number, y0: number, c: RGB): void {
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== "." && p.put(x0 + x, y0 + y, c)));
}
