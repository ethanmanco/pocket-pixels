import { describe, expect, it } from "vitest";
import { DENOMINATIONS, betColumns, columnStep, chipBreakdown, pileColumns, stackColumn } from "../src/ui/chips";

const values = (ds: { value: number }[]) => ds.map((d) => d.value);
const sum = (ds: { value: number }[]) => ds.reduce((s, d) => s + d.value, 0);

describe("chips", () => {
  it("breaks an amount into the fewest chips", () => {
    expect(values(chipBreakdown(10))).toEqual([10]);
    expect(values(chipBreakdown(40))).toEqual([25, 10, 5]);
    expect(values(chipBreakdown(135))).toEqual([100, 25, 10]);
    expect(values(chipBreakdown(1613))).toEqual([1000, 500, 100, 10, 1, 1, 1]);
    expect(chipBreakdown(0)).toEqual([]);
  });

  it("always adds back up to the amount", () => {
    for (const n of [1, 7, 12, 99, 240, 999, 4321]) expect(sum(chipBreakdown(n))).toBe(n);
  });

  it("groups a pile into columns by color, capped in size", () => {
    const cols = pileColumns(1240, 5, 8);
    expect(cols.map(values)).toEqual([[1000], [100, 100], [25], [10], [5]]);
    expect(pileColumns(9000, 3, 4).map((c) => c.length)).toEqual([4, 4, 1]);
  });

  it("caps a bet stack's height", () => {
    expect(stackColumn(95, 4)).toHaveLength(4);
    expect(values(stackColumn(130, 6))).toEqual([100, 25, 5]);
  });

  it("draws a bet's exact chips, spilling into a second stack", () => {
    expect(betColumns(10).map(values)).toEqual([[10]]);
    expect(betColumns(335).map(values)).toEqual([[100, 100, 100, 25], [10]]);
    expect(sum(betColumns(4885).flat())).toBe(4885);
    expect(columnStep(1, 18)).toBe(12);
    expect(columnStep(2, 24)).toBe(12);
    expect(columnStep(3, 18)).toBe(3);
    expect(columnStep(4, 15)).toBe(2);
    expect(columnStep(2, 18)).toBe(6);
    for (const n of [5, 15, 40, 85, 335, 625, 1613]) expect(sum(betColumns(n).flat())).toBe(n);
    // Only a bet needing more than sixteen chips is trimmed, smallest chips first.
    const big = betColumns(9999);
    expect(big).toHaveLength(4);
    expect(big.every((c) => c.length <= 4)).toBe(true);
    expect(values(big[0]!)).toEqual([1000, 1000, 1000, 1000]);
  });

  it("every chip color is its own", () => {
    const faces = DENOMINATIONS.map((d) => d.face);
    expect(new Set(faces).size).toBe(faces.length);
    expect(values([...DENOMINATIONS])).toEqual([1000, 500, 100, 25, 10, 5, 1]);
  });
});
