import { describe, expect, it } from "vitest";
import { defaults, load, save, seasonal } from "../src/ui/storage";
import { THEMES, inSeason } from "../src/ui/themes";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("saved data", () => {
  it("round-trips chips, stats and settings", () => {
    const s = memory();
    const data = defaults();
    data.chips = 2345;
    data.muted = true;
    data.loud = true;
    data.players = 3;
    data.stats = { handsPlayed: 12, handsWon: 4, biggestPot: 880, rebuys: 1, bestHand: { score: 99, name: "Flush, king high", cards: ["Kh", "Jh", "9h", "6h", "2h"] } };
    save(data, s);
    expect(load(s)).toEqual(data);
  });

  it("falls back to defaults when nothing is saved", () => {
    expect(load(memory())).toEqual(defaults());
    expect(load(null)).toEqual(defaults());
  });

  it("survives broken or tampered data", () => {
    const s = memory();
    s.setItem("pocket-pixels:v1", "{not json");
    expect(load(s)).toEqual(defaults());
    s.setItem("pocket-pixels:v1", JSON.stringify({ chips: -50, players: 9, muted: "yes", loud: 1, stats: { handsPlayed: "lots", bestHand: { name: 3 } } }));
    expect(load(s)).toEqual(defaults());
  });

  it("does not throw when storage itself throws", () => {
    const broken = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
    };
    expect(load(broken)).toEqual(defaults());
    expect(() => save(defaults(), broken)).not.toThrow();
  });

  it("keeps any of the thirteen themes, and starts new players on Vegas", () => {
    expect(THEMES).toHaveLength(13);
    expect(defaults().theme).toBe("vegas");
    const s = memory();
    for (const theme of THEMES) {
      s.setItem("pocket-pixels:v1", JSON.stringify({ theme }));
      expect(load(s).theme).toBe(theme);
    }
    s.setItem("pocket-pixels:v1", JSON.stringify({ theme: "disco" }));
    expect(load(s).theme).toBe("vegas");
  });

  it("switches everyone to Christmas on Christmas Day, and back the day after", () => {
    const xmas = new Date(2026, 11, 25, 9);
    const next = new Date(2026, 11, 26, 9);
    const mine = { ...defaults(), theme: "ocean" as const };
    const day = seasonal(mine, xmas);
    expect(day).toMatchObject({ theme: "christmas", themeBefore: "ocean", seasonDay: "2026-12-25" });
    // Switching away later that day sticks (no second switch the same day).
    const away = { ...day, theme: "neon" as const, themeBefore: null };
    expect(seasonal(away, new Date(2026, 11, 25, 20))).toBe(away);
    // The next day puts back what you had.
    expect(seasonal(day, next)).toMatchObject({ theme: "ocean", themeBefore: null });
    // A new player on Christmas Day goes back to Vegas.
    expect(seasonal(seasonal(defaults(), xmas), next).theme).toBe("vegas");
  });

  it("keeps Christmas you picked yourself through December, not after", () => {
    const picked = { ...defaults(), theme: "christmas" as const, themeBefore: null };
    expect(seasonal(picked, new Date(2026, 11, 28)).theme).toBe("christmas");
    expect(seasonal(picked, new Date(2027, 0, 2)).theme).toBe("vegas");
    expect(seasonal(picked, new Date(2026, 6, 4)).theme).toBe("vegas");
    // Any other day and theme is left alone.
    const ocean = { ...defaults(), theme: "ocean" as const };
    expect(seasonal(ocean, new Date(2026, 6, 4))).toBe(ocean);
  });

  it("shows Christmas in the menu only in December", () => {
    expect(inSeason("christmas", new Date(2026, 11, 1))).toBe(true);
    expect(inSeason("christmas", new Date(2027, 0, 1))).toBe(false);
    expect(inSeason("vegas", new Date(2027, 0, 1))).toBe(true);
  });

  it("has tilt on unless it was turned off", () => {
    expect(defaults().tilt).toBe(true);
    const s = new Map<string, string>();
    const store = { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v) };
    store.setItem("pocket-pixels:v1", JSON.stringify({ chips: 500 }));
    expect(load(store).tilt).toBe(true);
    store.setItem("pocket-pixels:v1", JSON.stringify({ tilt: false }));
    expect(load(store).tilt).toBe(false);
  });

  it("has moving backdrops on unless they were turned off", () => {
    expect(defaults().motion).toBe(true);
    const s = new Map<string, string>();
    const store = { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v) };
    store.setItem("pocket-pixels:v1", JSON.stringify({ chips: 500 }));
    expect(load(store).motion).toBe(true);
    store.setItem("pocket-pixels:v1", JSON.stringify({ motion: false }));
    expect(load(store).motion).toBe(false);
  });
});
