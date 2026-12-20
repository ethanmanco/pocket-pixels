// Spacy pixel effects over the table: stardust when someone folds, thrusters
// on a raise, a shockwave and meteors for all in, and a scene of its own for
// each lucky hand shown at showdown.
//
// Drawn on one low-resolution canvas scaled up with crisp pixels, like the
// starfield. It only runs while something is moving. Nothing here changes the
// game; the table works the same without it (reduced motion turns it off,
// except the lucky hand's name).

import { type Card, type Suit, cardLabel } from "../engine/cards";
import {
  FLUSH, FOUR_OF_A_KIND, FULL_HOUSE, type HandRank, STRAIGHT, STRAIGHT_FLUSH, THREE_OF_A_KIND,
} from "../engine/evaluate";
import { SUIT_SHAPES } from "./cards";
import type { StartKind } from "./hand-news";

/** Screen pixels per effect pixel. */
const PX = 3;

export type Lucky = "trips" | "straight" | "flush" | "fullHouse" | "quads" | "straightFlush" | "royal";

/** Every lucky hand: its banner, how long its scene runs (ms), and how big a fanfare it gets. */
export const LUCKY: Record<Lucky, { name: string; ms: number; tier: number }> = {
  trips: { name: "Three of a kind!", ms: 1400, tier: 1 },
  straight: { name: "Straight!", ms: 1500, tier: 2 },
  flush: { name: "Flush!", ms: 1700, tier: 3 },
  fullHouse: { name: "Full house!", ms: 1900, tier: 4 },
  quads: { name: "Four of a kind!", ms: 2000, tier: 5 },
  straightFlush: { name: "Straight flush!", ms: 2000, tier: 6 },
  royal: { name: "Royal flush!", ms: 2600, tier: 7 },
};

/** Three of a kind and better get a scene; pairs are too common to celebrate. */
export function luckyKind(hand: Pick<HandRank, "category" | "ranks">): Lucky | null {
  switch (hand.category) {
    case THREE_OF_A_KIND: return "trips";
    case STRAIGHT: return "straight";
    case FLUSH: return "flush";
    case FULL_HOUSE: return "fullHouse";
    case FOUR_OF_A_KIND: return "quads";
    case STRAIGHT_FLUSH: return hand.ranks[0] === 14 ? "royal" : "straightFlush";
    default: return null;
  }
}

// Colors
const DUST = ["#8ecae6", "#a9b8c4", "#ffffff", "#5d7fb8"];
const THRUST = ["#36e2ff", "#ffffff", "#8ecae6", "#ffd166"];
const FIRE = ["#ffd166", "#ff9f1c", "#ff4fd8", "#ffffff", "#ef476f"];
const GOLD = ["#ffd166", "#fff1c1", "#ffffff", "#ff9f1c"];
const RAINBOW = ["#ef476f", "#ff9f1c", "#ffd166", "#06d6a0", "#36e2ff", "#7b6cff", "#ff4fd8"];
const WARP = ["#ffffff", "#8ecae6", "#36e2ff", "#b8b0ff"];
const NEBULA: Record<Suit, string[]> = {
  h: ["#ff4f6d", "#d62839", "#ff9eb0", "#ffd6de"],
  d: ["#ff9f1c", "#d62839", "#ffd166", "#fff1c1"],
  s: ["#7b6cff", "#3a2e9a", "#b8b0ff", "#e6e2ff"],
  c: ["#2ec4b6", "#13906f", "#9ff0e0", "#e0fff8"],
};
const SUIT_INK: Record<Suit, string> = { h: "#ff4f6d", d: "#ff9f1c", s: "#b8b0ff", c: "#2ec4b6" };
/** One color per hand you can make, for the smaller "you made it" effects. */
const MADE_COLOR: Record<number, string> = {
  [THREE_OF_A_KIND]: "#ffd166", [STRAIGHT]: "#ff9f1c", [FLUSH]: "#ff4fd8", [FULL_HOUSE]: "#d9a8ff",
  [FOUR_OF_A_KIND]: "#f4f1de", [STRAIGHT_FLUSH]: "#8ecae6",
};
const PAIR_COLOR = "#36e2ff";
const TWO_PAIR_COLOR = "#06d6a0";
const ROCKET = ["..X..", ".XXX.", ".X.X.", ".XXX.", ".XXX.", "XX.XX"];
const CROWN = ["X...X...X", "XX.XXX.XX", "XXXXXXXXX", "XXXXXXXXX", ".XXXXXXX."];

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const ease = (t: number) => 1 - (1 - t) ** 3;

interface Spark {
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; delay: number;
  color: string; size: number;
  /** Slowing down, per second (0 keeps speed). */
  drag: number;
  /** Speeding up, per second (warp streaks). */
  accel: number;
  /** Pull down, pixels per second squared. */
  fall: number;
  /** Seconds of motion drawn behind it as a streak. */
  trail: number;
  blink: boolean;
  /** Sheds little embers as it flies. */
  embers: boolean;
}

interface Ring { x: number; y: number; speed: number; age: number; life: number; delay: number; color: string; squash: number }

/** Anything scripted: draws itself each frame from its progress (0 to 1). */
interface Scene { age: number; life: number; delay: number; draw: (p: number, dt: number) => void; end?: () => void }

interface Point { x: number; y: number }

export class Effects {
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D | null;
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private scenes: Scene[] = [];
  private flash = 0;
  private frame = 0;
  private last = 0;

  constructor(private felt: HTMLElement) {
    this.canvas.className = "fx";
    this.canvas.setAttribute("aria-hidden", "true");
    document.body.append(this.canvas);
    this.ctx = this.canvas.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
    // Hidden tabs don't animate: drop what's left instead of playing it late.
    document.addEventListener("visibilitychange", () => document.hidden && this.clear());
  }

  // ------------------------------------------------------------- moves

  /** Folded cards break up into stardust and drift away. */
  fold(cards: DOMRect): void {
    const b = this.box(cards);
    for (let i = 0; i < 44; i++) {
      this.spark({
        x: rand(b.left, b.right), y: rand(b.top, b.bottom), vx: rand(-12, 12), vy: rand(-30, -8),
        life: rand(0.7, 1.3), color: pick(DUST), size: Math.random() < 0.45 ? 2 : 1, drag: 0.6, blink: Math.random() < 0.5,
      });
    }
    this.ring({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, speed: 40, life: 0.45, color: "#8ecae6" });
  }

  /** Thrusters fire from the player toward their bet; a big raise fires harder. */
  raise(seat: DOMRect, bet: DOMRect, big: boolean): void {
    const a = this.center(seat);
    const b = this.center(bet);
    const toward = Math.atan2(b.y - a.y, b.x - a.x);
    for (let i = 0; i < (big ? 24 : 12); i++) {
      const dir = toward + rand(-0.4, 0.4);
      const speed = rand(60, 130) * (big ? 1.4 : 1);
      this.spark({
        x: a.x + rand(-3, 3), y: a.y + rand(-3, 3), vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed,
        life: rand(0.3, 0.55), color: pick(THRUST), drag: 2.5, trail: 0.05, delay: rand(0, 0.08),
      });
    }
    this.ring({ ...a, speed: 70, life: 0.4, color: "#36e2ff" });
    if (big) this.ring({ ...a, speed: 95, life: 0.5, color: "#ffd166", delay: 0.1 });
  }

  /** Shockwave, a burst of sparks and meteors into the pot, and the table shakes. */
  allIn(seat: DOMRect, pot: DOMRect): void {
    const a = this.center(seat);
    const b = this.center(pot);
    this.flash = Math.max(this.flash, 0.16);
    this.shake(260);
    ["#ffd166", "#ff4fd8", "#36e2ff"].forEach((color, i) => this.ring({ ...a, speed: 150, life: 0.7, color, delay: i * 0.08 }));
    for (let i = 0; i < 50; i++) {
      const dir = rand(0, Math.PI * 2);
      const speed = rand(40, 160);
      this.spark({
        ...a, vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed, life: rand(0.5, 1),
        color: pick(FIRE), drag: 1.6, trail: 0.04, size: Math.random() < 0.2 ? 2 : 1,
      });
    }
    for (let i = 0; i < 7; i++) {
      const sx = a.x + rand(-12, 12);
      const sy = a.y + rand(-12, 4);
      const t = rand(0.35, 0.5);
      this.spark({
        x: sx, y: sy, vx: (b.x + rand(-6, 6) - sx) / t, vy: (b.y + rand(-4, 4) - sy) / t,
        life: t, delay: 0.12 + i * 0.05, color: pick(["#ffffff", "#ffd166"]), size: 2, trail: 0.06, embers: true,
      });
    }
  }

  // ------------------------------------------------------------- lucky hands

  /**
   * The scene for a lucky hand. `cards` are the hand's five cards on screen
   * (in the hand's order), `board` the middle of the table. Returns how long it
   * runs, in ms. With reduced motion only the name shows.
   */
  lucky(kind: Lucky, hand: Card[], board: DOMRect, motion: boolean): number {
    this.banner(kind, board, motion);
    if (!motion) return 1200;
    const cards = hand
      .map((c) => this.felt.querySelector(`.card[aria-label="${cardLabel(c)}"]`)?.getBoundingClientRect())
      .filter((r): r is DOMRect => !!r && r.width > 0);
    const mid = this.center(board);
    const area = this.box(board);
    switch (kind) {
      case "trips": this.trips(cards.slice(0, 3)); break;
      case "straight": this.straightComet(cards, area); break;
      case "flush": this.nebula(cards, mid, area, hand[0]!.suit); break;
      case "fullHouse": this.planet(mid, area); break;
      case "quads": this.moons(mid, area); break;
      case "straightFlush": this.warp(mid, 1); break;
      case "royal": this.supernova(mid, area); break;
    }
    return LUCKY[kind].ms;
  }

  /** Three of a kind: a star pops over each of the three cards, one after another. */
  private trips(cards: DOMRect[]): void {
    cards.forEach((r, i) => {
      const c = this.center(r);
      this.scene({
        life: 0.75, delay: i * 0.25,
        draw: (p) => {
          const arm = Math.round(3 + ease(Math.min(1, p * 1.6)) * 9);
          this.cross(c.x, c.y, arm, p < 0.8 ? "#ffd166" : "#ffffff");
        },
        end: () => this.burst(c, 18, GOLD, 70),
      });
    });
  }

  /** Straight: a comet flies along the five cards, leaving a rainbow. */
  private straightComet(cards: DOMRect[], area: Box): void {
    const xs = cards.map((r) => this.center(r).x).sort((a, b) => a - b);
    const from = (xs[0] ?? area.left) - 10;
    const to = (xs.at(-1) ?? area.right) + 10;
    const top = area.top - 4;
    let head: Point = { x: from, y: top };
    this.scene({
      life: 1.1,
      draw: (p) => {
        head = { x: from + (to - from) * p, y: top - Math.sin(Math.PI * p) * 14 };
        for (let i = 0; i < 3; i++) {
          this.spark({
            x: head.x + rand(-1, 1), y: head.y + rand(-1, 1), vx: rand(-10, 4), vy: rand(-4, 10),
            life: rand(0.4, 0.7), color: RAINBOW[Math.floor(p * RAINBOW.length) % RAINBOW.length]!, size: 2, drag: 1,
          });
        }
        this.dot(head.x, head.y, 2, "#ffffff");
      },
      end: () => this.burst(head, 26, RAINBOW, 80),
    });
  }

  /** Flush: a nebula in the suit's colors swirls round the board, and suits float up. */
  private nebula(cards: DOMRect[], mid: Point, area: Box, suit: Suit): void {
    const colors = NEBULA[suit];
    const reach = (area.right - area.left) / 2;
    this.scene({
      life: 1.4,
      draw: () => {
        for (let i = 0; i < 5; i++) {
          const ang = rand(0, Math.PI * 2);
          const r = rand(reach * 0.2, reach * 1.05);
          this.spark({
            x: mid.x + Math.cos(ang) * r, y: mid.y + Math.sin(ang) * r * 0.55,
            vx: -Math.sin(ang) * 26, vy: Math.cos(ang) * 14, life: rand(0.6, 1.1), color: pick(colors),
            size: Math.random() < 0.5 ? 3 : 2, drag: 0.3,
          });
        }
      },
    });
    cards.forEach((r, i) => {
      const c = this.center(r);
      const top = this.box(r).top;
      this.scene({
        life: 1.3, delay: 0.1 + i * 0.1,
        draw: (p) => {
          const fade = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
          this.shape(SUIT_SHAPES[suit], c.x - 4 + Math.sin(p * 9 + i) * 2, top - 6 - ease(p) * 22, SUIT_INK[suit], fade);
        },
      });
    });
  }

  /** Full house: a ringed planet rises from the board, then flings its ring out. */
  private planet(mid: Point, area: Box): void {
    const big = Math.max(7, Math.min(13, (area.bottom - area.top) * 0.42));
    const ring = Array.from({ length: 44 }, (_, i) => (i / 44) * Math.PI * 2);
    // It rises to the board's top edge, above the banner.
    const at = (p: number) => ({ x: mid.x, y: mid.y - ease(Math.min(1, p * 2)) * (mid.y - area.top + 2) });
    let last = at(1);
    let spin = 0;
    this.scene({
      life: 1.6,
      draw: (p, dt) => {
        const grow = p < 0.2 ? ease(p / 0.2) : p > 0.88 ? 1 - (p - 0.88) / 0.12 : 1;
        const r = Math.max(1, Math.round(big * grow));
        const c = at(p);
        last = c;
        spin += dt * 2.2;
        const ringAt = (a: number) => ({ x: c.x + Math.cos(a + spin) * r * 2.3, y: c.y + Math.sin(a + spin) * r * 0.55 });
        for (const a of ring) if (Math.sin(a + spin) < 0) this.dot(ringAt(a).x, ringAt(a).y, 1, "#ff9f1c");
        this.ball(c.x, c.y, r, ["#d9a8ff", "#b56cff", "#8c4ad6", "#b56cff", "#d9a8ff"], "#5a2690");
        for (const a of ring) if (Math.sin(a + spin) >= 0) this.dot(ringAt(a).x, ringAt(a).y, 1, "#ffd166");
      },
      end: () => {
        for (const a of ring) {
          this.spark({
            x: last.x + Math.cos(a) * big * 2.3, y: last.y + Math.sin(a) * big * 0.55,
            vx: Math.cos(a) * 90, vy: Math.sin(a) * 30, life: rand(0.4, 0.8), color: pick(GOLD), drag: 1.5, trail: 0.03,
          });
        }
      },
    });
  }

  /** Four of a kind: four moons orbit the board, faster and faster, then burst. */
  private moons(mid: Point, area: Box): void {
    const rx = (area.right - area.left) * 0.52;
    const ry = (area.bottom - area.top) * 0.75;
    const spots: Point[] = [{ ...mid }, { ...mid }, { ...mid }, { ...mid }];
    this.scene({
      life: 1.7,
      draw: (p) => {
        const turn = p * p * Math.PI * 5;
        const size = p > 0.85 ? Math.round(4 * (1 - (p - 0.85) / 0.15)) : Math.round(4 * ease(Math.min(1, p * 4)));
        for (let i = 0; i < 4; i++) {
          const a = turn + (i * Math.PI) / 2;
          const s = { x: mid.x + Math.cos(a) * rx, y: mid.y + Math.sin(a) * ry };
          spots[i] = s;
          if (Math.random() < 0.7) this.spark({ ...s, vx: 0, vy: 0, life: 0.35, color: "#a9b8c4" });
          if (size > 0) this.ball(s.x, s.y, size, ["#f4f1de", "#e6e2d3", "#cfc9b6"], "#8f8a78");
        }
      },
      end: () => spots.forEach((s) => this.burst(s, 16, ["#ffffff", "#f4f1de", "#36e2ff"], 75)),
    });
  }

  /** Straight flush: jump to warp speed. Stars stream out from the board. */
  private warp(mid: Point, strength: number): void {
    this.scene({
      life: 1.5,
      draw: (p) => {
        const dim = p < 0.15 ? p / 0.15 : p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1;
        this.veil(0.4 * dim);
        for (let i = 0; i < 9 * strength; i++) {
          const a = rand(0, Math.PI * 2);
          const speed = rand(20, 50);
          this.spark({
            x: mid.x + Math.cos(a) * rand(2, 10), y: mid.y + Math.sin(a) * rand(2, 10),
            vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, accel: 3.2, trail: 0.1, life: rand(0.5, 0.8), color: pick(WARP),
          });
        }
      },
    });
  }

  /** Royal flush: a supernova, rings of every color, a crown, and gold falling everywhere. */
  private supernova(mid: Point, area: Box): void {
    this.flash = Math.max(this.flash, 0.35);
    this.shake(380);
    RAINBOW.forEach((color, i) => this.ring({ ...mid, speed: 170, life: 1.1, color, delay: i * 0.09 }));
    this.burst(mid, 120, [...GOLD, ...RAINBOW], 170);
    this.warp(mid, 0.5);
    this.scene({
      life: 2.3, delay: 0.3,
      draw: (p) => {
        const w = this.canvas.width;
        for (let i = 0; i < 3; i++) {
          this.spark({ x: rand(0, w), y: rand(-4, 4), vx: rand(-4, 4), vy: rand(30, 60), life: rand(1.2, 2), color: pick(GOLD), blink: true, size: Math.random() < 0.3 ? 2 : 1 });
        }
        const fade = p > 0.8 ? 1 - (p - 0.8) / 0.2 : Math.min(1, p * 5);
        this.shape(CROWN, mid.x - 9, area.top - 16 - ease(Math.min(1, p * 3)) * 6, "#ffd166", fade, 2);
      },
    });
  }

  // ------------------------------------------------------------- your own cards

  /** Cards on the table, found by their labels, in the order given. */
  private cardsOnTable(cards: readonly Card[]): { el: HTMLElement; rect: DOMRect }[] {
    return cards.flatMap((c) => {
      const el = this.felt.querySelector<HTMLElement>(`.card[aria-label="${cardLabel(c)}"]`);
      const rect = el?.getBoundingClientRect();
      return el && rect && rect.width > 0 ? [{ el, rect }] : [];
    });
  }

  /** A strong starting hand, just dealt to you. */
  start(kind: StartKind, hole: readonly Card[], text: string, motion: boolean): void {
    const cards = this.cardsOnTable(hole);
    if (!cards.length) return;
    // With motion the effect says it all (your hand's name is under your cards);
    // without, a short label does.
    if (!motion) return this.tag(text, cards.map((c) => c.rect), kind === "rockets" || kind === "bigSlick" ? "#ffd166" : PAIR_COLOR, false);
    this.lift(cards.map((c) => c.el));
    const spots = cards.map((c) => this.center(c.rect));
    const tops = cards.map((c) => this.box(c.rect).top);
    // A pair: lightning jumps between the two cards.
    if ((kind === "rockets" || kind === "bigPair" || kind === "pair") && spots.length === 2) {
      this.lightning(spots[0]!, spots[1]!, kind === "pair" ? PAIR_COLOR : "#ffd166", 0);
      if (kind === "pair") return;
    }
    switch (kind) {
      case "rockets":
        // Pocket aces: two rockets lift off the cards.
        spots.forEach((s, i) => {
          let at = s;
          this.scene({
            life: 0.9, delay: i * 0.15,
            draw: (p) => {
              at = { x: s.x + Math.sin(p * 8 + i) * 1.5, y: s.y - ease(p) * (s.y - tops[i]! + 34) };
              for (let k = 0; k < 2; k++) this.spark({ x: at.x + rand(-1, 1), y: at.y + 4, vx: rand(-6, 6), vy: rand(20, 45), life: rand(0.2, 0.4), color: pick(FIRE), drag: 2 });
              this.shape(ROCKET, at.x - 2, at.y - 3, "#f4f1de", 1);
              this.dot(at.x, at.y - 1, 1, "#36e2ff");
            },
            end: () => this.burst(at, 22, [...GOLD, "#ff4fd8"], 70),
          });
        });
        break;
      case "bigPair": {
        // Kings or queens: twin stars circle each other above your cards, then burst.
        const mid = { x: (spots[0]!.x + spots.at(-1)!.x) / 2, y: Math.min(...tops) - 4 };
        const pos = [mid, mid];
        this.scene({
          life: 0.9,
          draw: (p) => {
            const a = p * Math.PI * 4;
            const r = 3 + ease(Math.min(1, p * 3)) * 6;
            for (let k = 0; k < 2; k++) {
              pos[k] = { x: mid.x + Math.cos(a + k * Math.PI) * r * 1.5, y: mid.y + Math.sin(a + k * Math.PI) * r * 0.6 };
              this.cross(pos[k]!.x, pos[k]!.y, 3, "#ffd166");
              this.spark({ ...pos[k]!, life: 0.3, color: "#fff1c1" });
            }
          },
          end: () => pos.forEach((q) => this.burst(q, 16, GOLD, 60)),
        });
        break;
      }
      case "bigSlick": {
        // Ace-king: a gold comet sweeps over both cards.
        const from = Math.min(...cards.map((c) => this.box(c.rect).left)) - 6;
        const to = Math.max(...cards.map((c) => this.box(c.rect).right)) + 6;
        const top = Math.min(...tops) - 2;
        let head = { x: from, y: top };
        this.scene({
          life: 0.7,
          draw: (p) => {
            head = { x: from + (to - from) * p, y: top - Math.sin(Math.PI * p) * 10 };
            for (let k = 0; k < 3; k++) this.spark({ x: head.x, y: head.y, vx: rand(-12, 2), vy: rand(-3, 8), life: rand(0.3, 0.6), color: pick(GOLD), size: 2, drag: 1 });
            this.dot(head.x, head.y, 2, "#ffffff");
          },
          end: () => this.burst(head, 18, GOLD, 60),
        });
        break;
      }
      default:
        // Two high cards: a glint in each card's corner.
        spots.forEach((_, i) => {
          const at = { x: this.box(cards[i]!.rect).left + 4, y: tops[i]! + 4 };
          this.scene({ life: 0.45, delay: i * 0.15, draw: (p) => this.cross(at.x, at.y, Math.round(2 + ease(p) * 4), "#ffd166"), end: () => this.burst(at, 10, ["#ffd166", "#ffffff"], 45) });
        });
    }
  }

  /**
   * You just made a hand: lightning jumps between the cards that make it, so
   * you can see the match (each pair, set or run gets its own bolts), with a
   * touch for the kind of hand.
   */
  made(category: number, cards: readonly Card[], hole: readonly Card[], text: string, motion: boolean): void {
    const found = this.cardsOnTable(cards);
    const yours = this.cardsOnTable(hole);
    if (!found.length || !yours.length) return;
    const royal = /royal/i.test(text);
    const color = category === 1 ? PAIR_COLOR : category === 2 ? TWO_PAIR_COLOR : royal ? "#ffd166" : MADE_COLOR[category] ?? PAIR_COLOR;
    if (!motion) return this.tag(text, yours.map((c) => c.rect), color, false);
    this.lift(found.map((c) => c.el));
    const at = found.map((f, i) => ({ card: cards[i]!, spot: this.center(f.rect) }));
    // Which cards to link: matching ranks to each other (pairs, sets, two
    // pair, full house), or all five in a run (straight, flush).
    const byRank = category === 1 || category === 2 || category === 3 || category === FULL_HOUSE || category === FOUR_OF_A_KIND;
    const groups: Point[][] = byRank
      ? [...new Set(at.map((c) => c.card.rank))].map((r) => at.filter((c) => c.card.rank === r).map((c) => c.spot))
      : [(category === FLUSH ? [...at].sort((x, y) => x.spot.x - y.spot.x) : [...at].sort((x, y) => x.card.rank - y.card.rank)).map((c) => c.spot)];
    const colors = category === 2 ? [PAIR_COLOR, TWO_PAIR_COLOR] : category === FULL_HOUSE ? [color, "#ffd166"] : [color];
    const rainbow = category === STRAIGHT || category === STRAIGHT_FLUSH;
    let n = 0;
    groups.forEach((g, gi) => {
      for (let i = 0; i + 1 < g.length; i++) {
        const c = rainbow ? RAINBOW[n % RAINBOW.length]! : colors[gi % colors.length]!;
        this.lightning(g[i]!, g[i + 1]!, c, n++ * 0.09);
      }
    });
    const spots = at.map((c) => c.spot);
    const step = 0.09;
    const box = this.box(found.map((c) => c.rect).reduce((u, r) => new DOMRect(
      Math.min(u.left, r.left), Math.min(u.top, r.top), Math.max(u.right, r.right) - Math.min(u.left, r.left), Math.max(u.bottom, r.bottom) - Math.min(u.top, r.top))));
    const mid = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const after = n * step + 0.2;
    if (category === FLUSH) {
      const suit = cards[0]!.suit;
      found.forEach((c, i) => {
        const at = this.center(c.rect);
        const top = this.box(c.rect).top;
        this.scene({ life: 0.9, delay: i * 0.08, draw: (p) => this.shape(SUIT_SHAPES[suit], at.x - 4, top - 4 - ease(p) * 12, SUIT_INK[suit], p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1) });
      });
    } else if (category === FULL_HOUSE) {
      this.ring({ ...mid, speed: 60, life: 0.6, color, delay: after });
      this.ring({ ...mid, speed: 45, life: 0.6, color: "#ffd166", delay: after + 0.1 });
    } else if (category === FOUR_OF_A_KIND) {
      spots.forEach((s, i) => this.scene({ life: 0.5, delay: after + i * 0.06, draw: (p) => this.ball(s.x, s.y - 10 - ease(p) * 6, 3, ["#f4f1de", "#e6e2d3", "#cfc9b6"], "#8f8a78"), end: () => this.burst({ x: s.x, y: s.y - 16 }, 8, ["#ffffff", "#f4f1de"], 40) }));
    } else if (category === STRAIGHT_FLUSH) {
      for (let i = 0; i < (royal ? 60 : 36); i++) {
        const a = rand(0, Math.PI * 2);
        this.spark({ ...mid, vx: Math.cos(a) * 25, vy: Math.sin(a) * 25, accel: 3, trail: 0.08, life: rand(0.4, 0.7), color: pick(royal ? GOLD : WARP), delay: after });
      }
    }
  }

  /**
   * A flickering bolt of lightning from a to b: a jagged path, redrawn every
   * few frames so it crackles, with a white core, a colored glow and sparks
   * where it lands.
   */
  private lightning(a: Point, b: Point, color: string, delay: number): void {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 2) return;
    let path: Point[] = [];
    let shape = -1;
    const jag = () => {
      let pts = [a, b];
      let spread = Math.max(2, Math.min(len * 0.14, 9));
      for (let pass = 0; pass < 4; pass++) {
        const next: Point[] = [pts[0]!];
        for (let i = 0; i + 1 < pts.length; i++) {
          const p = pts[i]!;
          const q = pts[i + 1]!;
          // Push the midpoint sideways (across the line) by a random amount.
          const nx = -(q.y - p.y) / len;
          const ny = (q.x - p.x) / len;
          const off = rand(-spread, spread);
          next.push({ x: (p.x + q.x) / 2 + nx * off, y: (p.y + q.y) / 2 + ny * off }, q);
        }
        pts = next;
        spread /= 2;
      }
      return pts;
    };
    this.scene({
      life: 0.8,
      delay,
      draw: (p) => {
        // A new shape about every 70 ms, and a few dark beats so it flickers.
        const beat = Math.floor(p * 11);
        if (beat !== shape) {
          shape = beat;
          path = jag();
          if (beat === 0) [a, b].forEach((e) => this.burst(e, 8, [color, "#ffffff"], 45));
        }
        if (beat === 3 || beat === 7 || beat >= 10) return;
        const fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
        for (let i = 0; i + 1 < path.length; i++) this.segment(path[i]!, path[i + 1]!, 4, color, fade * 0.3);
        for (let i = 0; i + 1 < path.length; i++) this.segment(path[i]!, path[i + 1]!, 2, color, fade);
        for (let i = 0; i + 1 < path.length; i++) this.segment(path[i]!, path[i + 1]!, 1, "#ffffff", fade);
        // A stray fork now and then.
        if (beat % 2 === 0 && path.length > 4) {
          const from = path[2 + Math.floor(Math.random() * (path.length - 4))]!;
          const ang = Math.atan2(b.y - a.y, b.x - a.x) + rand(-1.2, 1.2);
          const to = { x: from.x + Math.cos(ang) * len * 0.2, y: from.y + Math.sin(ang) * len * 0.2 };
          this.segment(from, to, 2, color, fade * 0.8);
        }
      },
      end: () => this.burst(b, 6, [color, "#ffffff"], 35),
    });
  }

  /** A straight run of square pixels from p to q. */
  private segment(p: Point, q: Point, size: number, color: string, alpha: number): void {
    const ctx = this.ctx!;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y))));
    const h = Math.floor(size / 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      ctx.fillRect(Math.round(p.x + (q.x - p.x) * t) - h, Math.round(p.y + (q.y - p.y) * t) - h, size, size);
    }
    ctx.globalAlpha = 1;
  }

  /** A small label over your cards. */
  private tag(text: string, over: DOMRect[], color: string, motion: boolean): void {
    document.querySelectorAll(".fx-tag").forEach((t) => t.remove());
    const left = Math.min(...over.map((r) => r.left));
    const right = Math.max(...over.map((r) => r.right));
    const top = Math.min(...over.map((r) => r.top));
    const el = document.createElement("div");
    el.className = motion ? "fx-tag" : "fx-tag is-still";
    el.setAttribute("aria-hidden", "true");
    el.textContent = text;
    el.style.setProperty("--fx", color);
    el.style.top = `${top}px`;
    document.body.append(el);
    // Centered over your cards, but always fully on screen.
    const half = el.offsetWidth / 2 + 8;
    el.style.left = `${Math.max(half, Math.min(window.innerWidth - half, (left + right) / 2))}px`;
    setTimeout(() => el.remove(), 2000);
  }

  /** Lift and brighten cards for a moment (gone anyway if the table redraws). */
  private lift(els: HTMLElement[]): void {
    for (const el of els) {
      el.classList.remove("fx-lit");
      void el.offsetWidth;
      el.classList.add("fx-lit");
      setTimeout(() => el.classList.remove("fx-lit"), 1300);
    }
  }

  // ------------------------------------------------------------- banner and shake

  private banner(kind: Lucky, board: DOMRect, motion: boolean): void {
    const el = document.createElement("div");
    el.className = `fx-banner fx-banner--${kind}${motion ? "" : " is-still"}`;
    el.setAttribute("aria-hidden", "true");
    el.textContent = LUCKY[kind].name;
    el.style.left = `${board.left + board.width / 2}px`;
    el.style.top = `${board.top + board.height / 2}px`;
    document.body.append(el);
    setTimeout(() => el.remove(), Math.max(1300, LUCKY[kind].ms));
  }

  private shake(ms: number): void {
    this.felt.animate(
      [
        { transform: "translate(0, 0)" }, { transform: "translate(-3px, 2px)" }, { transform: "translate(3px, -2px)" },
        { transform: "translate(-2px, -1px)" }, { transform: "translate(2px, 1px)" }, { transform: "translate(0, 0)" },
      ],
      { duration: ms, easing: "steps(6, end)" },
    );
  }

  // ------------------------------------------------------------- engine

  private spark(s: Partial<Spark> & { x: number; y: number }): void {
    this.sparks.push({
      vx: 0, vy: 0, age: 0, life: 0.6, delay: 0, color: "#ffffff", size: 1, drag: 0, accel: 0, fall: 0, trail: 0,
      blink: false, embers: false, ...s,
    });
    this.run();
  }

  private ring(r: Partial<Ring> & { x: number; y: number }): void {
    this.rings.push({ speed: 100, age: 0, life: 0.6, delay: 0, color: "#ffffff", squash: 0.6, ...r });
    this.run();
  }

  private scene(s: Partial<Scene> & { draw: Scene["draw"] }): void {
    this.scenes.push({ age: 0, life: 1, delay: 0, ...s });
    this.run();
  }

  private burst(at: Point, count: number, colors: readonly string[], speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const v = rand(speed * 0.25, speed);
      this.spark({ ...at, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.9), color: pick(colors), drag: 1.8, trail: 0.03, blink: Math.random() < 0.3 });
    }
  }

  private clear(): void {
    this.sparks = [];
    this.rings = [];
    this.scenes = [];
    this.flash = 0;
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private resize(): void {
    this.canvas.width = Math.ceil(window.innerWidth / PX);
    this.canvas.height = Math.ceil(window.innerHeight / PX);
  }

  private run(): void {
    if (this.frame || !this.ctx) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const ctx = this.ctx!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalAlpha = 1;

    // Scenes draw first and may add sparks.
    for (const s of [...this.scenes]) {
      s.age += dt;
      if (s.age < s.delay) continue;
      const p = Math.min(1, (s.age - s.delay) / s.life);
      s.draw(p, dt);
      if (p >= 1) {
        this.scenes.splice(this.scenes.indexOf(s), 1);
        s.end?.();
      }
    }

    this.rings = this.rings.filter((r) => {
      r.age += dt;
      const t = r.age - r.delay;
      if (t < 0) return true;
      const p = t / r.life;
      if (p >= 1) return false;
      ctx.globalAlpha = 1 - p;
      this.circle(r.x, r.y, 2 + r.speed * t, r.squash, r.color);
      return true;
    });

    const embers: Spark[] = [];
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      const t = s.age - s.delay;
      if (t < 0) return true;
      if (t >= s.life) return false;
      const slow = Math.max(0, 1 - s.drag * dt) * (1 + s.accel * dt);
      s.vx *= slow;
      s.vy = s.vy * slow + s.fall * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const p = t / s.life;
      if (s.blink && Math.random() < 0.25) return true;
      ctx.globalAlpha = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
      if (s.trail) {
        const steps = Math.ceil(Math.hypot(s.vx, s.vy) * s.trail);
        for (let i = steps; i > 0; i--) {
          ctx.globalAlpha *= 0.86;
          this.dot(s.x - (s.vx * s.trail * i) / steps, s.y - (s.vy * s.trail * i) / steps, s.size, s.color);
        }
        ctx.globalAlpha = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
      }
      this.dot(s.x, s.y, s.size, s.color);
      if (s.embers && Math.random() < 0.6) embers.push({ ...s, vx: rand(-8, 8), vy: rand(-8, 8), age: 0, delay: 0, life: rand(0.2, 0.4), size: 1, trail: 0, embers: false, color: pick(FIRE) });
      return true;
    });
    this.sparks.push(...embers);

    if (this.flash > 0) {
      ctx.globalAlpha = this.flash;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.flash = Math.max(0, this.flash - dt * 1.4);
    }
    ctx.globalAlpha = 1;

    if (this.sparks.length || this.rings.length || this.scenes.length || this.flash > 0) {
      this.frame = requestAnimationFrame(this.tick);
    } else {
      this.frame = 0;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  };

  // ------------------------------------------------------------- drawing

  private dot(x: number, y: number, size: number, color: string): void {
    const ctx = this.ctx!;
    ctx.fillStyle = color;
    const h = Math.floor(size / 2);
    ctx.fillRect(Math.round(x) - h, Math.round(y) - h, size, size);
  }

  /** A ring of single pixels, squashed to lie flat on the table. */
  private circle(cx: number, cy: number, r: number, squash: number, color: string): void {
    const steps = Math.max(12, Math.ceil(r * 7));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      this.dot(cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash, 1, color);
    }
  }

  /** A filled ball in bands of color, darker along one side. */
  private ball(cx: number, cy: number, r: number, bands: string[], shade: string): void {
    const ctx = this.ctx!;
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.floor(Math.sqrt(r * r - dy * dy));
      const band = bands[Math.min(bands.length - 1, Math.floor(((dy + r) / (2 * r + 1)) * bands.length))]!;
      ctx.fillStyle = band;
      ctx.fillRect(Math.round(cx) - w, Math.round(cy) + dy, w * 2 + 1, 1);
      ctx.fillStyle = shade;
      const dark = Math.max(1, Math.round(w * 0.35));
      ctx.fillRect(Math.round(cx) + w - dark + 1, Math.round(cy) + dy, dark, 1);
    }
  }

  /** A twinkle: a plus with little diagonal points. */
  private cross(cx: number, cy: number, arm: number, color: string): void {
    const ctx = this.ctx!;
    const x = Math.round(cx);
    const y = Math.round(cy);
    ctx.fillStyle = color;
    ctx.fillRect(x - arm, y, arm * 2 + 1, 1);
    ctx.fillRect(x, y - arm, 1, arm * 2 + 1);
    const inner = Math.floor(arm / 2);
    ctx.fillRect(x - inner, y - 1, inner * 2 + 1, 3);
    ctx.fillRect(x - 1, y - inner, 3, inner * 2 + 1);
    const d = Math.max(1, Math.floor(arm / 3));
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) ctx.fillRect(x + sx! * d, y + sy! * d, 1, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 1, y - 1, 3, 3);
  }

  /** Pixel art from text rows (X = filled). */
  private shape(rows: readonly string[], x: number, y: number, color: string, alpha: number, cell = 1): void {
    const ctx = this.ctx!;
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = color;
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === "X") ctx.fillRect(Math.round(x) + rx * cell, Math.round(y) + ry * cell, cell, cell);
      }
    });
    ctx.globalAlpha = 1;
  }

  private veil(alpha: number): void {
    const ctx = this.ctx!;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#02020a";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------- screen to effect pixels

  private box(r: DOMRect): Box {
    return { left: r.left / PX, right: r.right / PX, top: r.top / PX, bottom: r.bottom / PX };
  }

  private center(r: DOMRect): Point {
    return { x: (r.left + r.width / 2) / PX, y: (r.top + r.height / 2) / PX };
  }
}

interface Box { left: number; right: number; top: number; bottom: number }
