// Pixel-art chips drawn in code as tiny SVGs (one rect per pixel row run),
// scaled up with crisp edges so they stay blocky.

export interface Denomination {
  value: number;
  face: string;
  shade: string;
  stripe: string;
}

// Casino colors, each far from the others: gold 1,000, purple 500, black 100,
// green 25, blue 10, red 5, white 1. Every chip gets a dark outline so it
// stands out on any felt.
export const DENOMINATIONS: readonly Denomination[] = [
  { value: 1000, face: "#ffc21a", shade: "#b37a00", stripe: "#7a3d00" },
  { value: 500, face: "#a04ef0", shade: "#5f22a6", stripe: "#ffffff" },
  { value: 100, face: "#3a3c4e", shade: "#16171f", stripe: "#ffffff" },
  { value: 25, face: "#22b24c", shade: "#0f6b2a", stripe: "#ffffff" },
  { value: 10, face: "#2f74f0", shade: "#173f96", stripe: "#ffffff" },
  { value: 5, face: "#ec2f40", shade: "#8e1220", stripe: "#ffffff" },
  { value: 1, face: "#f4f0e2", shade: "#aaa392", stripe: "#e02a3a" },
];

/** Fewest chips that make `amount`, biggest first. */
export function chipBreakdown(amount: number): Denomination[] {
  const out: Denomination[] = [];
  let left = Math.max(0, Math.floor(amount));
  for (const d of DENOMINATIONS) {
    while (left >= d.value) {
      out.push(d);
      left -= d.value;
    }
  }
  return out;
}

/**
 * Columns of chips for a pile: one column per denomination (split when tall),
 * at most `maxColumns` columns of `maxHeight` chips. The label always shows
 * the true amount, so trimming tall piles only changes the picture.
 */
export function pileColumns(amount: number, maxColumns: number, maxHeight: number): Denomination[][] {
  const chips = chipBreakdown(amount);
  const cols: Denomination[][] = [];
  for (const d of DENOMINATIONS) {
    const same = chips.filter((c) => c === d);
    for (let i = 0; i < same.length; i += maxHeight) cols.push(same.slice(i, i + maxHeight));
  }
  // Keep the most valuable columns when there are too many.
  return cols.slice(0, maxColumns);
}

/** One mixed stack, biggest chips at the bottom, for a bet in front of a player. */
export function stackColumn(amount: number, maxHeight: number): Denomination[] {
  const chips = chipBreakdown(amount);
  if (chips.length <= maxHeight) return chips;
  return chips.slice(0, maxHeight);
}

/**
 * A bet in front of a player: the exact chips, biggest first, in up to
 * `maxColumns` stacks of `maxHeight` (drawn overlapping when space is tight).
 * Only a bet needing more chips than that, sixteen by default, loses its
 * smallest ones from the picture (the label shows the true amount).
 */
export function betColumns(amount: number, maxColumns = 4, maxHeight = 4): Denomination[][] {
  const chips = chipBreakdown(amount).slice(0, maxColumns * maxHeight);
  const cols: Denomination[][] = [];
  for (let i = 0; i < chips.length; i += maxHeight) cols.push(chips.slice(i, i + maxHeight));
  return cols;
}

const W = 10; // chip width in pixels, inside its outline
const EDGE = "#0b0a14"; // the outline around every stack
const SIDE = 2; // each chip's edge is 2 pixels tall
const FACE = 3; // the top chip's face

function rect(x: number, y: number, w: number, h: number, fill: string): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
}

function columnRects(col: Denomination[], x: number, bottom: number): string {
  let out = "";
  if (!col.length) return out;
  // A dark outline down both sides of the stack (the top face gets a dark rim below).
  const height = col.length * SIDE + FACE;
  out += rect(x - 1, bottom - height + 1, 1, height - 1, EDGE) + rect(x + W, bottom - height + 1, 1, height - 1, EDGE);

  // Draw from the bottom chip up; each chip shows its striped edge.
  col.forEach((d, i) => {
    const y = bottom - (i + 1) * SIDE;
    out += rect(x, y, W, 1, d.face);
    out += rect(x + 1, y, 1, 1, d.stripe) + rect(x + 4, y, 2, 1, d.stripe) + rect(x + 8, y, 1, 1, d.stripe);
    out += rect(x, y + 1, W, 1, d.shade);
  });
  // The top chip's face: an oval with a lighter inlay.
  const top = col[col.length - 1];
  if (top) {
    const y = bottom - col.length * SIDE - FACE;
    out += rect(x + 1, y, W - 2, 1, EDGE);
    out += rect(x, y + 1, W, 2, top.face);
    out += rect(x + 3, y + 1, 4, 1, top.stripe);
    out += rect(x + 1, y + 2, 1, 1, top.stripe) + rect(x + 8, y + 2, 1, 1, top.stripe);
  }
  return out;
}

/** How far apart stacks sit: side by side, or overlapping to fit (never closer than 2 pixels). */
export function columnStep(count: number, maxWidth: number): number {
  const full = W + 2;
  if (count <= 1 || (count - 1) * full + full <= maxWidth) return full;
  return Math.max(2, Math.floor((maxWidth - full) / (count - 1)));
}

/** SVG markup for columns of chips side by side, bottoms aligned. */
export function chipsSVG(cols: Denomination[][], scale: number, maxWidth = Infinity): string {
  if (!cols.length) return "";
  const tallest = Math.max(...cols.map((c) => c.length));
  // One pixel of outline on each side of every stack. When the stacks don't fit
  // in `maxWidth` they fan out, each one tucked partly behind the next.
  const h = tallest * SIDE + FACE;
  const step = columnStep(cols.length, maxWidth);
  const w = (cols.length - 1) * step + W + 2;
  const body = cols.map((c, i) => columnRects(c, i * step + 1, h)).join("");
  return (
    `<svg class="chips-svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}" ` +
    `shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`
  );
}
