import { describe, expect, it } from "vitest";
import { parseCards } from "../src/engine/cards";
import { FLUSH, FULL_HOUSE, PAIR, STRAIGHT, THREE_OF_A_KIND, TWO_PAIR } from "../src/engine/evaluate";
import { madeHand, startingHand } from "../src/ui/hand-news";

const start = (codes: string) => startingHand(parseCards(codes));
const made = (hole: string, board: string) => madeHand(parseCards(hole), parseCards(board));

describe("starting hands", () => {
  it("cheers pairs, ace-king and two high cards", () => {
    expect(start("As Ad")).toEqual({ kind: "rockets", text: "Pocket aces!" });
    expect(start("Kh Kc")?.kind).toBe("bigPair");
    expect(start("Qh Qc")?.text).toBe("Pocket queens!");
    expect(start("7h 7c")).toEqual({ kind: "pair", text: "Pair of sevens" });
    expect(start("Ah Kh")).toEqual({ kind: "bigSlick", text: "Ace, king, suited!" });
    expect(start("Kd Ts")).toEqual({ kind: "highCards", text: "High cards" });
  });

  it("stays quiet for ordinary hands", () => {
    expect(start("9h 7c")).toBeNull();
    expect(start("As 4d")).toBeNull();
    expect(start("")).toBeNull();
  });
});

describe("made hands", () => {
  it("says what your cards make with the board", () => {
    expect(made("Ah Kd", "As 7c 2h")).toMatchObject({ category: PAIR, text: "Pair of aces" });
    expect(made("Ah 7d", "As 7c 2h")).toMatchObject({ category: TWO_PAIR });
    expect(made("7h 7d", "As 7c 2h")).toMatchObject({ category: THREE_OF_A_KIND });
    expect(made("8h 9d", "5s 6c 7h")).toMatchObject({ category: STRAIGHT, text: "Straight, nine high" });
    expect(made("Ah 2h", "5h 9h Kh")).toMatchObject({ category: FLUSH });
    expect(made("Th Jh", "Qh Kh Ah")?.text).toBe("Royal flush");
  });

  it("lists only the cards that make it, not the kickers", () => {
    const pair = made("Ah Kd", "As 7c 2h")!;
    expect(pair.cards.map((c) => c.rank)).toEqual([14, 14]);
    expect(made("8h 9d", "5s 6c 7h 2d")!.cards).toHaveLength(5);
  });

  it("ignores what the board gives everyone", () => {
    expect(made("Ah Kd", "7s 7c 2h")).toBeNull();
    expect(made("Ah Kd", "7s 7c 7h 2d")).toBeNull();
    expect(made("2c 3d", "5h 6h 7h 8h 9h")).toBeNull();
    expect(made("9c 3d", "5h 6s 7h 8d")).toMatchObject({ category: STRAIGHT });
    expect(made("Ah Kd", "7s 7c 2h 2d")).toBeNull();
  });

  it("counts your card when it lifts the board's hand", () => {
    expect(made("7d Kd", "7s 7c 2h")).toMatchObject({ category: THREE_OF_A_KIND });
    expect(made("2d Kd", "7s 7c 2h")).toMatchObject({ category: TWO_PAIR });
    expect(made("7d 2d", "7s 7c 2h")).toMatchObject({ category: FULL_HOUSE });
  });

  it("waits for the flop", () => {
    expect(made("As Ad", "")).toBeNull();
  });
});
