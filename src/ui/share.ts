// Sharing a hand you played: a short message and a little picture of it (your
// two cards, the board and how it went) on a table in your theme's colors.

import { type Card, rankFace } from "../engine/cards";
import { SUIT_COLORS, SUIT_SHAPES } from "./cards";
import { THEME_COLORS, type Theme } from "./themes";

export interface HandStory {
  number: number;
  hole: Card[];
  board: Card[];
  /** For the picture: "Won 340", "Lost", "Folded". */
  headline: string;
  /** For the picture: the hand or who won it. */
  detail: string;
  /** For the message: one or two sentences in the first person. */
  sentence: string;
  theme: Theme;
  /** The picture, made as soon as the hand ends so sharing can open at once. */
  image?: Blob | null;
}

const SUIT_CHAR: Record<Card["suit"], string> = { s: "\u2660", h: "\u2665", d: "\u2666", c: "\u2663" };

/** "A\u2660 K\u2665" style, for messages. */
export function shortCards(cards: readonly Card[]): string {
  return cards.map((c) => rankFace(c.rank) + SUIT_CHAR[c.suit]).join(" ");
}

export function shareText(s: HandStory, url: string): string {
  return [
    `Pocket Pixels, hand ${s.number}: ${s.sentence}`,
    `My cards: ${shortCards(s.hole)}`,
    s.board.length ? `Board: ${shortCards(s.board)}` : "It ended before the flop.",
    `Play free with play chips: ${url}`,
  ].join("\n");
}

// ---------------------------------------------------------------- picture

const W = 300;
const H = 170;
const SCALE = 4;
const FONT = '"Pixel Digits", "Silkscreen", ui-monospace, monospace';
const CARD_W = 30;
const CARD_H = 42;

/** A pixel shape from rows of "X" and ".", one unit per pixel times `scale`. */
function shape(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, scale: number, color: string): void {
  ctx.fillStyle = color;
  rows.forEach((row, ry) => [...row].forEach((ch, rx) => {
    if (ch === "X") ctx.fillRect(x + rx * scale, y + ry * scale, scale, scale);
  }));
}

/** A box with its corner pixels cut, like the game's cards and panels. */
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
}

function card(ctx: CanvasRenderingContext2D, c: Card | undefined, x: number, y: number): void {
  if (!c) {
    // An empty spot on the board: a dotted outline.
    ctx.fillStyle = "#ffffff40";
    for (let i = 0; i < CARD_W; i += 2) { ctx.fillRect(x + i, y, 1, 1); ctx.fillRect(x + i, y + CARD_H - 1, 1, 1); }
    for (let i = 0; i < CARD_H; i += 2) { ctx.fillRect(x, y + i, 1, 1); ctx.fillRect(x + CARD_W - 1, y + i, 1, 1); }
    return;
  }
  box(ctx, x, y + 1, CARD_W, CARD_H, "#00000066");
  box(ctx, x, y, CARD_W, CARD_H, "#1a1a2e");
  box(ctx, x + 1, y + 1, CARD_W - 2, CARD_H - 2, "#fbf7ec");
  const color = SUIT_COLORS[c.suit];
  ctx.fillStyle = color;
  ctx.font = `bold 9px ${FONT}`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText(rankFace(c.rank), x + 3, y + 3);
  shape(ctx, SUIT_SHAPES[c.suit], x + 3, y + 13, 1, color);
  shape(ctx, SUIT_SHAPES[c.suit], x + CARD_W - 21, y + CARD_H - 21, 2, color);
}

/** Split text into lines that fit `width`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function handImage(s: HandStory): Promise<Blob | null> {
  try {
    await Promise.all([document.fonts.load(`bold 9px "Silkscreen"`), document.fonts.load(`9px "Pixel Digits"`, "0123456789")]);
  } catch {
    // Draws with a fallback font.
  }
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = false;
  const colors = THEME_COLORS[s.theme];

  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, W, H);

  // Title and hand number.
  ctx.textBaseline = "top";
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillStyle = "#000";
  ctx.fillText("POCKET PIXELS", 11, 7);
  ctx.fillStyle = "#ffd166";
  ctx.fillText("POCKET PIXELS", 10, 6);
  ctx.font = `bold 8px ${FONT}`;
  ctx.fillStyle = "#a9b8c4";
  ctx.textAlign = "right";
  ctx.fillText(`HAND ${s.number}`, W - 10, 7);
  ctx.textAlign = "left";

  // The table: rail, then felt.
  const tx = 8, ty = 22, tw = W - 16, th = 128;
  ctx.fillStyle = colors.rail;
  ctx.beginPath();
  ctx.roundRect(tx, ty, tw, th, 16);
  ctx.fill();
  ctx.fillStyle = "#00000055";
  ctx.beginPath();
  ctx.roundRect(tx + 4, ty + 4, tw - 8, th - 8, 12);
  ctx.fill();
  ctx.fillStyle = colors.felt;
  ctx.beginPath();
  ctx.roundRect(tx + 5, ty + 5, tw - 10, th - 10, 11);
  ctx.fill();

  // The board across the middle.
  const gap = 4;
  const bx = Math.round((W - (CARD_W * 5 + gap * 4)) / 2);
  for (let i = 0; i < 5; i++) card(ctx, s.board[i], bx + i * (CARD_W + gap), ty + 12);

  // Your two cards, then how it went beside them.
  const my = ty + 12 + CARD_H + 10;
  s.hole.forEach((c, i) => card(ctx, c, bx + i * (CARD_W + gap), my));
  const textX = bx + 2 * (CARD_W + gap) + 6;
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = "#000";
  ctx.fillText(s.headline.toUpperCase(), textX + 1, my + 4);
  ctx.fillStyle = s.headline.startsWith("Won") ? "#ffd166" : "#f4f1de";
  ctx.fillText(s.headline.toUpperCase(), textX, my + 3);
  ctx.font = `8px ${FONT}`;
  wrap(ctx, s.detail.toUpperCase(), W - textX - 20).slice(0, 3).forEach((line, i) => {
    ctx.fillStyle = "#000";
    ctx.fillText(line, textX + 1, my + 20 + i * 10);
    ctx.fillStyle = "#f4f1de";
    ctx.fillText(line, textX, my + 19 + i * 10);
  });

  // Where to play.
  ctx.font = `7px ${FONT}`;
  ctx.fillStyle = "#a9b8c4";
  ctx.textAlign = "center";
  ctx.fillText("ETHANMANCO.GITHUB.IO/POCKET-PIXELS  \u00b7  PLAY CHIPS ONLY", W / 2, H - 13);

  return new Promise((done) => canvas.toBlob((b) => done(b), "image/png"));
}
