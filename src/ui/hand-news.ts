// What to tell you about your own cards as a hand goes on: a strong start when
// they're dealt, and each time the board gives you something better (a pair,
// a straight, a flush...). Only what your own cards add counts: a pair on the
// board is everyone's pair.

import { type Card, rankName } from "../engine/cards";
import { FOUR_OF_A_KIND, HIGH_CARD, PAIR, STRAIGHT_FLUSH, THREE_OF_A_KIND, TWO_PAIR, evaluateHand } from "../engine/evaluate";

export type StartKind = "rockets" | "bigPair" | "pair" | "bigSlick" | "highCards";

export interface Start {
  kind: StartKind;
  /** What the label says. */
  text: string;
}

/** A starting hand worth a cheer: any pair, ace-king, or two cards ten or higher. */
export function startingHand(hole: readonly Card[]): Start | null {
  const [a, b] = hole;
  if (!a || !b) return null;
  const hi = Math.max(a.rank, b.rank);
  const lo = Math.min(a.rank, b.rank);
  const suited = a.suit === b.suit ? ", suited" : "";
  if (a.rank === b.rank) {
    if (hi === 14) return { kind: "rockets", text: "Pocket aces!" };
    if (hi >= 12) return { kind: "bigPair", text: `Pocket ${rankName(a.rank, true)}!` };
    return { kind: "pair", text: `Pair of ${rankName(a.rank, true)}` };
  }
  if (hi === 14 && lo === 13) return { kind: "bigSlick", text: `Ace, king${suited}!` };
  if (lo >= 10) return { kind: "highCards", text: `High cards${suited}` };
  return null;
}

export interface Made {
  category: number;
  /** The cards that make it (kickers left out), in the hand's order. */
  cards: Card[];
  /** Its name, such as "Straight, nine high". */
  text: string;
}

/** Pairs, trips and quads among fewer than five cards (a part board can't hold a straight or flush). */
function groupsCategory(cards: readonly Card[]): number {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  const sizes = [...counts.values()].sort((x, y) => y - x);
  if (sizes[0] === 4) return FOUR_OF_A_KIND;
  if (sizes[0] === 3) return THREE_OF_A_KIND;
  if (sizes[0] === 2 && sizes[1] === 2) return TWO_PAIR;
  if (sizes[0] === 2) return PAIR;
  return HIGH_CARD;
}

/** How many of the hand's cards make it, before the kickers. */
const MAKING: Record<number, number> = { [PAIR]: 2, [TWO_PAIR]: 4, [THREE_OF_A_KIND]: 3, [FOUR_OF_A_KIND]: 4 };

/**
 * Your best hand with the board so far, when your own cards make it better than
 * the board alone (from the flop on). Null when there's nothing of yours to show.
 */
export function madeHand(hole: readonly Card[], board: readonly Card[]): Made | null {
  if (hole.length < 2 || board.length < 3) return null;
  const best = evaluateHand([...hole, ...board]);
  const boardOnly = board.length >= 5 ? evaluateHand([...board]).category : groupsCategory(board);
  if (best.category < PAIR || best.category <= boardOnly) return null;
  const name = best.category === STRAIGHT_FLUSH && best.ranks[0] === 14 ? "Royal flush" : best.name;
  return { category: best.category, cards: best.cards.slice(0, MAKING[best.category] ?? 5), text: name };
}
