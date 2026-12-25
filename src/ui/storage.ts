// Your chips, stats and settings, kept in this browser. Every read and write
// is wrapped in try/catch: private browsing or blocked storage just means
// nothing is remembered, and the game still works.

import { type Level, isLevel } from "../engine/brain";
import { DEFAULT_AVATAR, isAvatarKey } from "./avatars";
import { DEFAULT_THEME, type Theme, inSeason, isChristmasDay, isTheme } from "./themes";

export type { Theme };

export const START_STACK = 1000;

export interface BestHand {
  score: number;
  name: string;
  cards: string[];
}

export interface Stats {
  handsPlayed: number;
  handsWon: number;
  biggestPot: number;
  bestHand: BestHand | null;
  rebuys: number;
}

export interface Saved {
  chips: number;
  stats: Stats;
  muted: boolean;
  /** Sound was turned on by hand: play it even with the iPhone's silent switch on. */
  loud: boolean;
  players: number;
  /** Your name at the table. */
  name: string;
  /** Your avatar (a key from the avatar presets). */
  avatar: string;
  /** How well the bots play in solo games. */
  level: Level;
  /** The look of the table and backdrop. */
  theme: Theme;
  /** The theme you had before Christmas Day switched you over (null once you pick one yourself). */
  themeBefore: Theme | null;
  /** The Christmas Day (YYYY-12-25) you were last switched to the Christmas theme. */
  seasonDay: string;
  /** The backdrop shifts as the phone tilts (or the mouse moves). */
  tilt: boolean;
  /** The backdrops move: fish swim, stars twinkle, code falls. */
  motion: boolean;
}

const KEY = "pocket-pixels:v1";

export function emptyStats(): Stats {
  return { handsPlayed: 0, handsWon: 0, biggestPot: 0, bestHand: null, rebuys: 0 };
}

export function defaults(): Saved {
  return { chips: START_STACK, stats: emptyStats(), muted: false, loud: false, players: 5, name: "", avatar: DEFAULT_AVATAR, level: "regular", theme: DEFAULT_THEME, themeBefore: null, seasonDay: "", tilt: true, motion: true };
}

const count = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

/** Read saved data, falling back to defaults for anything missing or broken. */
export function load(storage: Pick<Storage, "getItem"> | null = safeStorage()): Saved {
  const d = defaults();
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return d;
    const v = JSON.parse(raw) as Partial<Omit<Saved, "stats">> & { stats?: Partial<Stats> };
    const s: Partial<Stats> = v.stats ?? {};
    const best = s.bestHand;
    return {
      chips: count(v.chips, d.chips),
      muted: v.muted === true,
      loud: v.loud === true,
      name: typeof v.name === "string" ? v.name.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 12) : "",
      avatar: isAvatarKey(v.avatar) ? v.avatar : DEFAULT_AVATAR,
      level: isLevel(v.level) ? v.level : "regular",
      theme: isTheme(v.theme) ? v.theme : DEFAULT_THEME,
      themeBefore: isTheme(v.themeBefore) ? v.themeBefore : null,
      seasonDay: typeof v.seasonDay === "string" ? v.seasonDay.slice(0, 10) : "",
      tilt: v.tilt !== false,
      motion: v.motion !== false,
      players: [2, 3, 4, 5, 6, 7].includes(v.players as number) ? (v.players as number) : d.players,
      stats: {
        handsPlayed: count(s.handsPlayed, 0),
        handsWon: count(s.handsWon, 0),
        biggestPot: count(s.biggestPot, 0),
        rebuys: count(s.rebuys, 0),
        bestHand:
          best && typeof best.name === "string" && typeof best.score === "number" && Array.isArray(best.cards)
            ? { score: best.score, name: best.name, cards: best.cards.filter((c: unknown): c is string => typeof c === "string" && /^([2-9TJQKA]|10)[shdc]$/.test(c)).slice(0, 5) }
            : null,
      },
    };
  } catch {
    return d;
  }
}

/**
 * Christmas Day: the first visit that day switches you to the Christmas theme
 * (you can still switch away). Any other day puts back the theme you had,
 * unless you picked Christmas yourself; out of season it goes either way.
 */
export function seasonal(s: Saved, d = new Date()): Saved {
  if (isChristmasDay(d)) {
    const day = `${d.getFullYear()}-12-25`;
    if (s.seasonDay === day) return s;
    return { ...s, theme: "christmas", themeBefore: s.theme === "christmas" ? s.themeBefore : s.theme, seasonDay: day };
  }
  if (s.theme === "christmas" && (s.themeBefore || !inSeason("christmas", d))) {
    return { ...s, theme: s.themeBefore ?? DEFAULT_THEME, themeBefore: null };
  }
  return s;
}

export function save(data: Saved, storage: Pick<Storage, "setItem"> | null = safeStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage full or blocked: keep playing without saving.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
