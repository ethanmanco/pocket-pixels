// The amounts offered when you bet or raise: a few plain choices instead of a
// slider, and minus and plus steps that grow with the amount.

import type { LegalActions } from "../engine/game";

export type SizeKey = "small" | "medium" | "big" | "all";

export interface SizeChoice {
  key: SizeKey;
  name: string;
  /** Your total bet this round if you pick it. */
  to: number;
}

const round5 = (n: number) => Math.round(n / 5) * 5;

/**
 * Small, medium and big are a third, two thirds and all of the pot (counting
 * your call), never below the smallest legal raise. Choices that come out the
 * same, or reach your whole stack, are left out; all in is always last.
 */
export function sizeChoices(legal: LegalActions, pot: number, currentBet: number): SizeChoice[] {
  const afterCall = pot + legal.toCall;
  const out: SizeChoice[] = [];
  const shares: [SizeKey, string, number][] = [["small", "Small", 1 / 3], ["medium", "Medium", 2 / 3], ["big", "Big", 1]];
  for (const [key, name, share] of shares) {
    const to = Math.max(legal.minRaiseTo, currentBet + round5(afterCall * share));
    if (to >= legal.maxRaiseTo || to <= (out.at(-1)?.to ?? 0)) continue;
    out.push({ key, name, to });
  }
  // A pot bigger than your stack still leaves the smallest raise to pick.
  if (!out.length && legal.minRaiseTo < legal.maxRaiseTo) out.push({ key: "small", name: "Small", to: legal.minRaiseTo });
  out.push({ key: "all", name: "All in", to: legal.maxRaiseTo });
  return out;
}

/** About a tenth of the amount, as a round number (1, 2 or 5 and zeros), at least the big blind. */
function stepSize(amount: number, bigBlind: number): number {
  const raw = Math.max(1, amount / 10);
  const zeros = 10 ** Math.floor(Math.log10(raw));
  const lead = raw / zeros;
  const nice = (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * zeros;
  return Math.max(nice, bigBlind);
}

/** The next round amount up (+1) or down (-1), kept within the legal raise. */
export function stepBet(amount: number, direction: 1 | -1, legal: LegalActions, bigBlind: number): number {
  let next: number;
  if (direction === 1) {
    const step = stepSize(amount, bigBlind);
    next = (Math.floor(amount / step) + 1) * step;
  } else {
    const step = stepSize(amount - 1, bigBlind);
    next = (Math.ceil(amount / step) - 1) * step;
  }
  return Math.min(Math.max(next, legal.minRaiseTo), legal.maxRaiseTo);
}
