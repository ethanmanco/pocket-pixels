import { describe, expect, it } from "vitest";
import type { LegalActions } from "../src/engine/game";
import { sizeChoices, stepBet } from "../src/ui/bet-sizes";
import { chipScaleFor, fitTable } from "../src/ui/layout";

const legal = (over: Partial<LegalActions> = {}): LegalActions => ({
  canCheck: false, toCall: 10, canRaise: true, isBet: false, minRaiseTo: 20, maxRaiseTo: 1000, ...over,
});

describe("bet sizes", () => {
  it("offers small, medium, big and all in, going up", () => {
    const c = sizeChoices(legal({ canCheck: true, toCall: 0, isBet: true, minRaiseTo: 10 }), 300, 0);
    expect(c.map((x) => [x.key, x.to])).toEqual([["small", 100], ["medium", 200], ["big", 300], ["all", 1000]]);
  });

  it("never offers less than the smallest legal raise", () => {
    const c = sizeChoices(legal(), 15, 10);
    expect(c[0]).toMatchObject({ key: "small", to: 20 });
    expect(c.every((x) => x.to >= 20)).toBe(true);
  });

  it("leaves out choices that are the same or reach the whole stack", () => {
    expect(sizeChoices(legal({ minRaiseTo: 400 }), 60, 200).map((x) => x.to)).toEqual([400, 1000]);
    expect(sizeChoices(legal(), 8000, 10).map((x) => x.to)).toEqual([20, 1000]);
    expect(sizeChoices(legal({ minRaiseTo: 90, maxRaiseTo: 90 }), 400, 80)).toEqual([{ key: "all", name: "All in", to: 90 }]);
  });

  it("steps through round amounts that grow with the bet", () => {
    const l = legal({ maxRaiseTo: 2350 });
    expect(stepBet(20, 1, l, 10)).toBe(30);
    expect(stepBet(35, 1, l, 10)).toBe(40);
    expect(stepBet(35, -1, l, 10)).toBe(30);
    expect(stepBet(200, 1, l, 10)).toBe(220);
    expect(stepBet(500, 1, l, 10)).toBe(550);
    expect(stepBet(1000, 1, l, 10)).toBe(1100);
  });

  it("stops at both ends", () => {
    const l = legal({ minRaiseTo: 25, maxRaiseTo: 1013 });
    expect(stepBet(25, -1, l, 10)).toBe(25);
    expect(stepBet(1000, 1, l, 10)).toBe(1013);
    expect(stepBet(1013, 1, l, 10)).toBe(1013);
    let to = l.minRaiseTo;
    let taps = 0;
    while (to < l.maxRaiseTo && taps < 500) { to = stepBet(to, 1, l, 10); taps++; }
    expect(to).toBe(1013);
    expect(taps).toBeLessThan(50);
    while (to > l.minRaiseTo && taps < 500) { to = stepBet(to, -1, l, 10); taps++; }
    expect(to).toBe(25);
  });
});

describe("table size", () => {
  it("shrinks on short screens and grows on big ones", () => {
    const phone = fitTable(345, 490).unit;
    expect(fitTable(345, 380).unit).toBeLessThan(phone);
    expect(fitTable(900, 800).unit).toBeGreaterThan(phone);
    expect(fitTable(5000, 5000).unit).toBeLessThanOrEqual(2.3);
  });

  it("makes a tall table taller for seats at the sides, and never squeezes the pot beside its chips there", () => {
    expect(fitTable(345, 560, true).unit).toBeLessThan(fitTable(345, 560).unit);
    expect(fitTable(345, 420, true).compact).toBe(false);
    expect(fitTable(345, 420).compact).toBe(true);
    // A wide table has room at the sides already.
    expect(fitTable(1000, 600, true).unit).toBe(fitTable(1000, 600).unit);
  });

  it("puts cards beside the picture only where there is room", () => {
    expect(fitTable(345, 490).wide).toBe(false);
    expect(fitTable(1000, 600).wide).toBe(true);
  });

  it("draws chips on whole screen pixels", () => {
    for (const ratio of [1, 2, 3]) {
      for (const unit of [0.7, 0.93, 1, 1.56, 2.2]) {
        const px = chipScaleFor(unit, ratio) * ratio;
        expect(Math.abs(px - Math.round(px))).toBeLessThan(1e-9);
        expect(chipScaleFor(unit, ratio)).toBeLessThanOrEqual(Math.max(1, 3 * unit + 0.01));
      }
    }
  });
});

describe("lucky hands", () => {
  it("celebrates three of a kind and better, each its own way", async () => {
    const { luckyKind } = await import("../src/ui/effects");
    const { evaluateHand } = await import("../src/engine/evaluate");
    const { parseCard } = await import("../src/engine/cards");
    const kind = (codes: string) => luckyKind(evaluateHand(codes.split(" ").map((c) => parseCard(c)!)));
    expect(kind("As Ad Kh Kc 2s")).toBeNull();
    expect(kind("As Ad Ah Kc 2s")).toBe("trips");
    expect(kind("9s Td Jh Qc Ks")).toBe("straight");
    expect(kind("2h 7h 9h Jh Kh")).toBe("flush");
    expect(kind("As Ad Ah Kc Ks")).toBe("fullHouse");
    expect(kind("As Ad Ah Ac Ks")).toBe("quads");
    expect(kind("9h Th Jh Qh Kh")).toBe("straightFlush");
    expect(kind("Th Jh Qh Kh Ah")).toBe("royal");
  });
});

describe("neon table grid", () => {
  it("is the same on both sides, at any table size", async () => {
    const { setTableTheme, tableSVG } = await import("../src/ui/table");
    setTableTheme("neon");
    for (const [W, H] of [[363, 520], [1068, 640], [700, 500], [364, 521]] as const) {
      const svg = tableSVG(W, H);
      const w = Math.floor(W / 3);
      const h = Math.floor(H / 3);
      const xs = [...svg.matchAll(/<rect x="(\d+)" y="\d+" width="1" height="\d+" fill="#33186a"/g)].map((m) => Number(m[1]));
      const ys = [...svg.matchAll(/<rect x="\d+" y="(\d+)" width="\d+" height="1" fill="#33186a"/g)].map((m) => Number(m[1]));
      expect(xs.length).toBeGreaterThan(2);
      expect(ys.length).toBeGreaterThan(2);
      expect(xs.map((x) => w - 1 - x).reverse()).toEqual(xs);
      expect(ys.map((y) => h - 1 - y).reverse()).toEqual(ys);
    }
    setTableTheme("neon");
  });
});
