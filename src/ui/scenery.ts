// The moving layer over each backdrop: a second low-resolution canvas, cleared
// and redrawn about 30 times a second, on top of the still scene (space.ts).
// It only holds what moves: twinkling stars, shooting stars and comets, city
// lights and planes, fish and swaying seaweed, bats and ghosts, flickering
// torches, the aurora, lava, lanterns, falling code. Most of it is slow and
// small, so it never pulls the eye from the table; the game's big moments
// (motionBeat) send something bigger across.
//
// It stops when the page is hidden, and freezes on its current frame when the
// Motion switch is off or the device asks for reduced motion.

import { BLEED, dim, dither, hex, hexes, PX, sprite2, type Notes, type RGB } from "./paint";
import type { Theme } from "./themes";

export interface MotionScene {
  w: number;
  h: number;
  wide: boolean;
  notes: Notes;
}

/** Drawing on the moving layer, over a clear canvas. */
interface Pen {
  w: number;
  h: number;
  put(x: number, y: number, c: RGB): void;
  mix(x: number, y: number, c: RGB, a: number): void;
}

interface Live {
  /** Draw a frame. `t` is seconds since the scene began, `dt` since the last frame. */
  frame(p: Pen, t: number, dt: number): void;
  /** The game's moments: "small" for bets and new cards, "big" for all-ins and wins. */
  beat?(size: "small" | "big"): void;
  /** Frames a second; 30 unless something moves fast enough to stutter at that (cars). */
  fps?: number;
}

// ------------------------------------------------------------------ helpers

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const flipped = new Map<readonly string[], string[]>();
/** A sprite facing the other way. */
const flip = (rows: readonly string[]) => {
  let f = flipped.get(rows);
  if (!f) flipped.set(rows, (f = rows.map((r) => [...r].reverse().join(""))));
  return f;
};

/** Every so often, at random: call with dt, true when it's time. */
function every(min: number, max: number, first = rand(min * 0.3, max * 0.6)) {
  let next = first;
  return (dt: number) => {
    next -= dt;
    if (next > 0) return false;
    next = rand(min, max);
    return true;
  };
}

/** Stars that slowly brighten and fade, each at its own pace. */
/**
 * Stars that brighten and fade. With `floor` (the height of the ground under
 * each column) they reach down to it, growing dimmer as they get close.
 */
function twinkler(n: number, w: number, y0: number, y1: number, palette: RGB[], floor?: number[]) {
  const pts = Array.from({ length: n }, () => {
    const x = Math.floor(rand(0, w));
    const bottom = floor ? Math.max(y0 + 1, (floor[x] ?? y1) - 2) : y1;
    const y = Math.floor(rand(y0, bottom));
    const fade = floor ? 1 - 0.85 * (y / bottom) ** 1.6 : 1;
    return { x, y, c: pick(palette), sp: rand(0.5, 1.4), ph: rand(0, 7), fade };
  });
  return (p: Pen, t: number) => {
    for (const s of pts) {
      const b = Math.sin(t * s.sp + s.ph);
      if (b < 0.35) continue;
      const a = ((b - 0.35) / 0.65) * s.fade;
      p.mix(s.x, s.y, s.c, a);
      if (b > 0.94) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) p.mix(s.x + dx, s.y + dy, s.c, a * 0.5);
    }
  };
}

/** Shooting stars now and then, and comets on request. */
function shooter(w: number, maxY: number, gap: [number, number]) {
  type Streak = { x: number; y: number; vx: number; vy: number; age: number; life: number; len: number; comet: boolean };
  const list: Streak[] = [];
  const due = every(gap[0], gap[1]);
  const TAIL = hex("#9fd8ff");
  const add = (comet = false) => {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const speed = comet ? rand(30, 42) : rand(80, 120);
    list.push({
      x: dir > 0 ? rand(-10, w * 0.6) : rand(w * 0.4, w + 10), y: rand(2, maxY),
      vx: dir * speed, vy: speed * rand(0.2, 0.4), age: 0,
      life: comet ? (w + 80) / speed : rand(0.5, 0.9), len: comet ? 30 : rand(7, 13), comet,
    });
  };
  return {
    add,
    frame(p: Pen, dt: number) {
      if (due(dt)) add();
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i]!;
        s.age += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.age > s.life) { list.splice(i, 1); continue; }
        const fade = s.comet ? 1 : Math.min(1, (s.life - s.age) / 0.2, s.age / 0.08);
        const sp = Math.hypot(s.vx, s.vy);
        for (let k = 0; k < s.len; k++) {
          const x = Math.round(s.x - (s.vx / sp) * k);
          const y = Math.round(s.y - (s.vy / sp) * k);
          const a = fade * (1 - k / s.len);
          p.mix(x, y, k < 2 ? [255, 255, 255] : TAIL, a);
          // A comet's tail spreads out behind it.
          if (s.comet && k > 3 && dither(x, y + k) < 0.5 * (1 - k / s.len)) { p.mix(x, y - 1, TAIL, a * 0.6); p.mix(x, y + 1, TAIL, a * 0.6); }
        }
        if (s.comet) {
          const hx = Math.round(s.x);
          const hy = Math.round(s.y);
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) p.put(hx + dx, hy + dy, [255, 255, 255]);
          for (const [dx, dy] of [[-1, 0], [2, 0], [0, -1], [1, -1], [0, 2], [1, 2], [-1, 1], [2, 1]] as const) p.mix(hx + dx, hy + dy, TAIL, 0.6);
        }
      }
    },
  };
}

/**
 * A slow-changing pattern (fog, flowing lava): worked out only `fps` times a
 * second and redrawn from memory in between, to keep the work down.
 */
function cached(fps: number, work: (t: number, put: (x: number, y: number, c: RGB) => void) => void) {
  let stamp = -1;
  let xs: number[] = [];
  let ys: number[] = [];
  let cs: RGB[] = [];
  return (p: Pen, t: number, alpha = 1) => {
    const now = Math.floor(t * fps);
    if (now !== stamp) {
      stamp = now;
      xs = []; ys = []; cs = [];
      work(now / fps, (x, y, c) => { xs.push(x); ys.push(y); cs.push(c); });
    }
    for (let i = 0; i < xs.length; i++) {
      if (alpha >= 1) p.put(xs[i]!, ys[i]!, cs[i]!);
      else p.mix(xs[i]!, ys[i]!, cs[i]!, alpha);
    }
  };
}

/** Things that cross the screen: fish, birds, bats, planes. */
interface Mover {
  x: number; y: number; vx: number; vy: number; age: number;
  frames: (readonly string[])[]; colors: Record<string, RGB>; scale: number; alpha: number;
  /** Frames per second of its animation, and how far it bobs up and down. */
  fps: number; bob: number; phase: number;
  /** Turned to face right (sprites face left). */
  right: boolean;
}

function movers() {
  const list: Mover[] = [];
  return {
    list,
    add(m: Partial<Mover> & Pick<Mover, "frames" | "colors" | "x" | "y" | "vx">) {
      list.push({ vy: 0, age: 0, scale: 1, alpha: 1, fps: 0, bob: 0, phase: rand(0, 6), right: m.vx > 0, ...m });
    },
    frame(p: Pen, dt: number) {
      for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i]!;
        m.age += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const rows = m.frames[m.fps ? Math.floor(m.age * m.fps) % m.frames.length : 0]!;
        const width = rows[0]!.length * m.scale;
        if ((m.vx > 0 && m.x > p.w + 4) || (m.vx < 0 && m.x < -width - 4) || m.y < -40 || m.y > p.h + 40) {
          list.splice(i, 1);
          continue;
        }
        const y = Math.round(m.y + Math.sin(m.age * 2 + m.phase) * m.bob);
        sprite2(p, m.right ? flip(rows) : rows, Math.round(m.x), y, m.colors, m.alpha, m.scale);
      }
    },
  };
}

/** Start just off one side, heading across. */
function across(w: number, speed: number, width = 30): { x: number; vx: number } {
  return Math.random() < 0.5 ? { x: -width, vx: speed } : { x: w + 2, vx: -speed };
}

// ------------------------------------------------------------------ themes

function neon(s: MotionScene): Live {
  const { w, h } = s;
  const horizon = Math.round(h * (s.wide ? 0.5 : 0.72));
  const LINE = hex("#7a1a8a");
  const stars = twinkler(Math.round((w * horizon) / 700) + 6, w, 0, horizon * 0.8, hexes(["#ffffff", "#ffb8f0", "#9fe8ff"]));
  const shooting = shooter(w, horizon * 0.5, [14, 30]);
  let speed = 1;
  let travel = 0;
  return {
    frame(p, t, dt) {
      stars(p, t);
      shooting.frame(p, dt);
      // The floor rolls slowly toward you, as if driving into the sunset.
      speed += (1 - speed) * Math.min(1, dt * 1.2);
      travel = (travel + dt * 0.35 * speed) % 1;
      for (let i = 0; ; i++) {
        const k = i + travel;
        const y = horizon + Math.round(k * k * 0.9 + k * 3);
        if (y >= h) break;
        if (y <= horizon) continue;
        const a = Math.min(1, k);
        for (let x = 0; x < w; x++) p.mix(x, y, LINE, a);
      }
    },
    beat(size) {
      speed = size === "big" ? 7 : 3;
      if (size === "big") shooting.add();
    },
  };
}

function space(s: MotionScene): Live {
  const { w, h } = s;
  const stars = twinkler(Math.round((w * h) / 500), w, 0, h, hexes(["#ffffff", "#cfe3ff", "#ffe9b0", "#b9a8ff"]));
  const shooting = shooter(w, h * 0.6, [5, 12]);
  return {
    frame(p, t, dt) {
      stars(p, t);
      shooting.frame(p, dt);
    },
    beat(size) {
      if (size === "big") shooting.add(true);
      else shooting.add();
    },
  };
}

// Planes face left. Far ones are a speck; near ones are an airliner with lit
// windows. R and S mark the red light and the white strobe (drawn by hand).
const PLANE_FAR = ["..X....", "XXXXXXX", "..X...."];
const PLANE_NEAR = [
  ".........XX...XS",
  "........XXX..XXX",
  ".XWXWXWXWXWXWXXX",
  "XXXXXXXXXXXXXXX.",
  ".......XXX......",
  "........R.......",
];

// Cars on the Strip, side on, facing left (turned around to drive right).
// B body, L its lit top edge, D the shadowed sill, G glass, K tires, W hubs,
// H headlight, T taillight, Y a badge, E exhausts, C chrome, PQR an M stripe.
// Sports cars, BMW coupes, Cadillac SUVs and limos, and now and then a
// supercar: a low wedge, or a long-hood coupe with a badge and a spoiler.
const CARS = {
  // A stretch limo: a long hood and raked windshield, then one long band of
  // tinted glass under a flat roof.
  limo: [
    "............LLLLLLLLLLLLLLLLLLLLLLL.......",
    ".........LLGGGGGGBGGGGGGGGGGGGGBGGGGGGLLL.",
    "HLLLLLLLLBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBT",
    ".BBBKKKKBBBBBBBBBBBBBBBBBBBBBBBBBBBKKKKBBB",
    ".DDDKWWKDDDDDDDDDDDDDDDDDDDDDDDDDDDKWWKDDD",
    ".....KK.............................KK....",
  ],
  sport: [
    "..........LLLLLL........",
    "........LLGGGGGGLLL.....",
    "....LLLLGGGGGGGGGBBLLLL.",
    "HLLLBBBBBBBBBBBBBBBBBBBT",
    "BBBBKKKKBBBBBBBBBKKKKBBB",
    "DDDDKWWKDDDDDDDDDKWWKDDD",
    ".....KK...........KK....",
  ],
  ferrari: [
    "............LLLL.........",
    "..........LLGGGGLL.......",
    "....LLLLLLGGGGGGGBLLLLL.L",
    "HLLLBBBBBBBBBBBBBBBBBBBLT",
    "BBBBKKKKBBBBYBBBBBKKKKBBB",
    "DDDDKWWKDDDDDDDDDDKWWKDDD",
    ".....KK............KK....",
  ],
  // A BMW-style coupe: a long hood with a dark grille at the nose, and a small M stripe.
  bmw: [
    "..........LLLLLL........",
    "........LLGGGGGBL.......",
    "....LLLLGGGGGGGGGLLLLLL.",
    "KHLLBBBBBBBBBBBBBBBBBBBT",
    "BBBBKKKKBPQRBBBBBKKKKBBB",
    "DDDDKWWKDDDDDDDDDKWWKDDE",
    ".....KK...........KK....",
  ],
  // A Cadillac Escalade-style SUV: tall and square, a chrome grille, tall taillights.
  cadillac: [
    "....LLLLLLLLLLLLLLLLLLL.",
    "...LGGGGBGGGGGBGGGGGGBBT",
    "..LBGGGGBGGGGGBGGGGGGBBT",
    "CHBBBBBBBBBBBBBBBBBBBBBT",
    "CCBBBBBBBBBBBBBBBBBBBBBB",
    "BBBKKKKBBBBBBBBBKKKKBBBB",
    "DDDKWWKDDDDDDDDDKWWKDDDD",
    "....KK..........KK......",
  ],
  // A long, low wedge.
  lambo: [
    ".........LLLLLLL..........",
    "....LLLLGGGGGGGGGLLLLLLL..",
    "HLLLBBBBBBBBBBBBBBBBBBBBLT",
    "BBBBKKKKBBBBBBBBBBBKKKKBBB",
    "DDDDKWWKDDDDDDDDDDDKWWKDDD",
    ".....KK.............KK....",
  ],
} as const;
type CarKind = keyof typeof CARS;
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** Lighter, for the edge that catches the light (dark paint gets a little lift). */
const brighten = (c: RGB, k: number): RGB => c.map((v) => Math.min(255, v * k + 22)) as RGB;

function vegas(s: MotionScene): Live {
  const { w, h, notes } = s;
  const windows = notes.windows ?? [];
  const lit = windows.map((win) => win.lit);
  const want = lit.filter(Boolean).length;
  let litCount = want;
  const WINDOWS = hexes(["#ffd166", "#ffb347", "#fff1c1", "#ff6b9d", "#36e2ff"]).map((c) => c.map((v) => v * 0.75) as RGB);
  const flicker = every(0.15, 0.5, 0.2);
  let allOn = 0;
  const bulbs = notes.bulbs ?? [];
  const BULB_ON = hex("#fff1c1");
  const BULB_OFF = hex("#7a5a2a");
  let flash = 0;
  const planes = movers();
  const planeDue = every(7, 15, rand(1, 4));
  const PLANE_BODY = hex("#6a6290");
  const fly = () => {
    // Close ones through the open glass between the top seats and the board
    // (where they can be seen through the table), some far off up high.
    const near = Math.random() < 0.65;
    const go = across(w, near ? rand(20, 28) : rand(7, 10), 34);
    const tall = PLANE_NEAR.length * 2;
    const [top, bottom] = openSky
      ? [(openSky[0] + BLEED) / PX, (openSky[1] + BLEED) / PX - tall]
      : [h * 0.2, h * 0.55];
    planes.add({
      ...go, y: Math.round(near ? rand(top, Math.max(top, bottom)) : h * rand(0.04, 0.16)),
      vy: near ? rand(-0.4, 0.2) : 0,
      frames: [near ? PLANE_NEAR : PLANE_FAR],
      colors: { X: near ? PLANE_BODY : hex("#3a3452"), W: hex("#ffd166"), S: PLANE_BODY, R: PLANE_BODY },
      scale: near ? 2 : 1,
    });
  };
  // Traffic on the Strip, both ways: the far lane drives right, the near one left.
  const roadTop = notes.ground?.[0] ?? h - 14;
  const bottom = h - Math.round(BLEED / PX);
  type Car = { kind: CarKind; x: number; vx: number; lane: 0 | 1; colors: Record<string, RGB> };
  const cars: Car[] = [];
  const carDue = [every(0.9, 2.6, 0.2), every(0.9, 2.6, 0.6)];
  let flare = 0;
  const PAINT: Record<CarKind, string[]> = {
    limo: ["#141418", "#141418", "#f0f0f4", "#f0f0f4", "#c8ccd6", "#ff8fc8"],
    sport: ["#d8202a", "#2f74f0", "#f4f4f8", "#ff7a1c", "#14141a", "#ffd23a"],
    lambo: ["#a6ff3a", "#ffd23a", "#ff7a1c"],
    ferrari: ["#e0202a"],
    bmw: ["#1c69d4", "#f2f2f2", "#16161c", "#1f5a3a", "#e8c21a", "#8a929e"],
    cadillac: ["#101014", "#101014", "#f0f0f4", "#3a3c44"],
  };
  const LIGHT_ON = hex("#fff3c0");
  const TAIL = hex("#ff3040");
  const carLen = (c: Car) => CARS[c.kind][0].length;
  const drive = (lane: 0 | 1, special = false) => {
    // Wait while the lane's entrance is still taken (limos are long and slow).
    if (cars.some((c) => c.lane === lane && (lane === 0 ? c.x < 6 : c.x + carLen(c) > w - 6))) return;
    const roll = Math.random();
    const kind: CarKind = special
      ? pick(["lambo", "ferrari"] as const)
      // Most to least often: sports cars, BMWs, Cadillacs, Lamborghinis, limos, Ferraris.
      : roll < 0.3 ? "sport" : roll < 0.52 ? "bmw" : roll < 0.7 ? "cadillac" : roll < 0.82 ? "lambo"
        : roll < 0.93 ? "limo" : "ferrari";
    const body = hex(pick(PAINT[kind]));
    const len = CARS[kind][0].length;
    // Supercars are quicker.
    const speed = (kind === "limo" ? rand(22, 30) : kind === "cadillac" ? rand(26, 36) : kind === "sport" || kind === "bmw" ? rand(34, 46) : rand(46, 60)) * (lane ? 1 : 0.85);
    const vx = lane === 0 ? speed : -speed;
    cars.push({
      kind, lane, vx, x: vx > 0 ? -len - 2 : w + 2,
      colors: {
        B: lane ? body : shade(body, 0.8), D: shade(body, lane ? 0.55 : 0.45), L: brighten(body, lane ? 1.18 : 1.05),
        // Limos and Cadillacs have dark tinted glass.
        G: hex(kind === "limo" || kind === "cadillac" ? (lane ? "#2c3648" : "#232b3a") : lane ? "#5a8ac0" : "#46709c"),
        K: hex("#0a0a0e"), W: hex(lane ? "#c0c4cc" : "#8a8e98"), H: LIGHT_ON, T: TAIL, Y: hex("#ffd23a"), E: hex("#ff9f1c"),
        C: hex(lane ? "#dce0e8" : "#a8acb6"), P: hex("#5ac8fa"), Q: hex("#1c3fa0"), R: hex("#e0202a"),
      },
    });
  };
  const BEAM = hex("#241a3a");
  const skyline = notes.skyline ?? [];
  const stars = twinkler(Math.round((w * h) / 1800), w, 0, h, hexes(["#ffffff", "#ffe9b0"]), skyline.length ? skyline : undefined);
  return {
    frame(p, t, dt) {
      stars(p, t);
      // Searchlights sweeping slowly back and forth, behind the buildings.
      if (s.wide) {
        const base = h * 0.85;
        [[w * 0.18, -0.35], [w * 0.7, 0.3]].forEach(([bx, angle], k) => {
          const a = angle! + Math.sin(t * 0.22 + k * 2) * 0.22;
          for (let y = 0; y < base; y++) {
            const along = (base - y) / base;
            const cx = bx! + Math.tan(a) * (base - y);
            const half = 2 + along * w * 0.05;
            for (let x = Math.floor(cx - half); x <= cx + half; x++) {
              if (x < 0 || x >= w || y >= (skyline[x] ?? h)) continue;
              if (dither(x, y) < 0.55 - along * 0.4) p.put(x, y, BEAM);
            }
          }
        });
      }
      // Windows going dark and lighting up, about as many on as before.
      if (windows.length && flicker(dt)) {
        const turnOn = litCount < want ? true : litCount > want ? false : Math.random() < 0.5;
        for (let tries = 0; tries < 20; tries++) {
          const i = Math.floor(Math.random() * windows.length);
          if (Boolean(lit[i]) === turnOn) continue;
          lit[i] = turnOn ? pick(WINDOWS) : null;
          litCount += turnOn ? 1 : -1;
          break;
        }
      }
      allOn = Math.max(0, allOn - dt);
      windows.forEach((win, i) => {
        const now = allOn > 0 && (i * 7) % 3 !== 0 ? lit[i] ?? WINDOWS[i % WINDOWS.length]! : lit[i];
        if (now === win.lit) return;
        p.put(win.x, win.y, now ?? win.wall);
      });
      // Bulbs chasing around the sign (all flashing together on a big moment).
      flash = Math.max(0, flash - dt);
      const step = Math.floor(t * 5);
      bulbs.forEach(([x, y], i) => {
        const on = flash > 0 ? Math.floor(flash * 8) % 2 === 0 : (i + step) % 3 !== 0;
        p.put(x, y, on ? BULB_ON : BULB_OFF);
      });
      // Traffic on the Strip, the far lane first so the near one passes in front.
      flare = Math.max(0, flare - dt);
      for (const lane of [0, 1] as const) {
        if (cars.filter((c) => c.lane === lane).length < Math.max(2, Math.round(w / 45)) && carDue[lane]!(dt)) drive(lane);
      }
      cars.sort((a, b) => a.lane - b.lane);
      // No driving through each other: a car that catches up keeps the speed of the one ahead.
      for (const c of cars) {
        for (const o of cars) {
          if (o === c || o.lane !== c.lane || Math.abs(c.vx) <= Math.abs(o.vx)) continue;
          const gap = c.vx > 0 ? o.x - (c.x + carLen(c)) : c.x - (o.x + carLen(o));
          if (gap >= 0 && gap < 4) c.vx = o.vx;
        }
      }
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i]!;
        c.x += c.vx * dt;
        const rows = CARS[c.kind];
        const len = rows[0]!.length;
        if ((c.vx > 0 && c.x > w + 2) || (c.vx < 0 && c.x < -len - 4)) cars.splice(i, 1);
      }
      const span = bottom - roadTop;
      for (const c of cars) {
        const rows = CARS[c.kind];
        const len = rows[0]!.length;
        const right = c.vx > 0;
        const x = Math.round(c.x);
        // Wheels on the lane: the far one just past the curb, the near one at the bottom.
        const y = (c.lane === 0 ? roadTop + Math.round(span * 0.6) : bottom - 1) - rows.length + 1;
        // Headlight beams on the road ahead, brighter (and longer) on a big moment.
        const lightRow = rows.findIndex((r) => r.includes("H"));
        const front = right ? x + len : x - 1;
        const dir = right ? 1 : -1;
        const reach = 7 + Math.round(flare * 8);
        for (let k = 0; k < reach; k++) {
          const a = (0.35 + flare * 0.35) * (1 - k / reach);
          for (let dy = 0; dy <= Math.floor(k / 4); dy++) p.mix(front + dir * k, y + lightRow + dy, LIGHT_ON, a);
        }
        // A red glow behind.
        p.mix(right ? x - 1 : x + len, y + lightRow, TAIL, 0.45 + flare * 0.3);
        sprite2(p, right ? flip(rows) : rows, x, y, c.colors);
        // On a big moment every car flashes its lights.
        if (flare > 0 && Math.floor(flare * 10) % 2 === 0) {
          for (const dy of [-1, 0, 1]) p.mix(front - dir, y + lightRow + dy, [255, 255, 255], 0.8);
        }
      }

      // Now and then a plane goes over, its lights blinking.
      if (planes.list.length < 3 && planeDue(dt)) fly();
      planes.frame(p, dt);
      for (const m of planes.list) {
        const rows = m.frames[0]!;
        const wide = rows[0]!.length;
        const x = Math.round(m.x);
        const y = Math.round(m.y);
        const k = m.scale;
        const at = (cx: number) => x + (m.right ? wide - 1 - cx : cx) * k;
        const strobe = (m.age * 1.2) % 1 < 0.12;
        const light = (cx: number, cy: number, c: RGB) => {
          for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) p.put(at(cx) + dx, y + cy * k + dy, c);
        };
        if (rows === PLANE_NEAR) {
          if (Math.floor(m.age * 2) % 2 === 0) light(8, 5, hex("#ff4f4f"));
          if (strobe) light(15, 0, [255, 255, 255]);
        } else {
          p.put(at(6), y + 1, hex("#ff4f4f"));
          if (strobe) p.put(at(3), y, [255, 255, 255]);
        }
      }
    },
    beat(size) {
      flash = size === "big" ? 1.2 : 0.5;
      flare = size === "big" ? 1.4 : 0.4;
      if (size === "big") { allOn = 1.4; fly(); drive(1, true); }
    },
    // The traffic moves up to a pixel a frame at 60, so it glides instead of jumping.
    fps: 60,
  };
}

// Fish face left; they're turned around to swim right.
const FISH = {
  small: ["..XXX..X", ".XEXXXXX", "XXXXXXX.", ".XXXXXXX", "..XXX..X"],
  clown: ["..OOWOO.O", ".OEWOOWOO", "OOOWOOWO.", ".OOWOOWOO", "..OOWOO.O"],
  angel: ["....Y..", "...YY..", "..YBYY.", ".YYBYYY", "YEYBYYY", ".YYBYYY", "..YBYY.", "...YY..", "....Y.."],
  puffer: [".x.x.x..", "xYYYYYx.", "YEYYYYYY", "YYYYYYYx", "xYYYYYYY", ".YYYYYx.", "x.x.x..."],
  turtle: [".....BBBBB....", "...BBSBBSBBB..", "GGBBBBSBBSBBBG", "GEGBBSBBSBBBB.", ".GGBBBBBBBBB..", "...GG....GG...", "..GG......GG.."],
  shark: ["..........GG..........", ".........GGG..........", "....GGGGGGGGGGGGG...GG", "..GGEGGGGGGGGGGGGGGGG.", ".GGGWWWWWWWWWGGGGGGG..", "..WWWWWWWWWWWWG.....GG", "........GG............"],
  whale: ["......WWWWWWWWWW........", "...WWWWWWWWWWWWWWWW.....", ".WWWWWWWWWWWWWWWWWWWW..T", "WEWWWWWWWWWWWWWWWWWWWWTT", "WWLLLLLLLLWWWWWWWWWWW..T", ".LLLLLLLLLLLWWWWWW......", "...LL.....FF............"],
  angler: ["....L.......", "...l........", "..lDDDDD....", ".DDEDDDDDD.D", "DWDDDDDDDDDD", "DWDDDDDDDD.D", ".DDDDDDDD...", "...DDDD....."],
} as const;
const JELLY = [
  ["..XXX..", ".XXXXX.", "XXLXXLX", "XXXXXXX", "T.T.T.T", ".T.T.T.", "T.T.T.T"],
  ["..XXX..", ".XXXXX.", "XXLXXLX", ".XXXXX.", ".T.T.T.", "T.T.T.T", ".T.T.T."],
];
const EYE = hex("#0a0a14");
// A boat on the surface, bow to the left: mast, cabin, trim, hull.
const BOAT = [
  "..............M.........",
  "..............M.........",
  "..........CCCCCCCCC.....",
  "..........CWWCWWCCC.....",
  "..........CCCCCCCCC.....",
  "TTTTTTTTTTTTTTTTTTTTTTTT",
  ".HHHHHHHHHHHHHHHHHHHHHHH",
  "...HHHHHHHHHHHHHHHHHHHHH",
  ".....HHHHHHHHHHHHHHHHHH.",
];
const BOAT_COLORS = { M: hex("#d8dce8"), C: hex("#eef0f6"), W: hex("#36e2ff"), T: hex("#ffffff"), H: hex("#c8553d") };

function ocean(s: MotionScene): Live {
  const { w, h } = s;
  // The sea floor the still scene drew (space.ts), along the bottom edge.
  const floor = s.notes.ground ?? [];
  const floorY = (x: number) => floor[Math.max(0, Math.min(floor.length - 1, x))] ?? h - 8;
  // A little seaweed in among the coral, swaying in the current.
  const WEED = hexes(["#137044", "#1b8a52", "#27a862"]);
  const weeds = Array.from({ length: Math.max(3, Math.round(w / 34)) }, () => {
    const x = Math.floor(rand(0, w));
    return { x, base: floorY(x), tall: Math.round(h * rand(0.03, s.wide ? 0.09 : 0.06)), c: pick(WEED), ph: rand(0, 6) };
  });
  type Bubble = { x: number; y: number; vy: number; ph: number; ring: boolean };
  const bubbles: Bubble[] = [];
  const BUBBLE = hex("#9fe8ff");
  const stream = (x = rand(0, w), n = Math.floor(rand(3, 7))) => {
    for (let i = 0; i < n; i++) bubbles.push({ x, y: floorY(Math.round(x)) - 2 + i * 5, vy: rand(10, 16), ph: rand(0, 6), ring: Math.random() < 0.4 });
  };
  const bubbleDue = every(2.5, 6, 1);
  const fish = movers();
  const fishDue = every(2.5, 6, 0.8);
  // About once a minute a boat chugs by on the surface, up under the status
  // bar's blur on a phone, with a little wake behind it.
  const boats = movers();
  const boatDue = every(50, 75, rand(10, 20));
  const boatScale = s.wide ? 2 : 1;
  const TOP = 5; // the canvas bleeds about 5 art pixels past the screen's top
  const deep = () => Math.round(rand(h * 0.08, h * 0.8));
  const COLORS = hexes(["#ff9f1c", "#ffd166", "#ff6b9d", "#36e2ff", "#b9a8ff", "#7cff9b"]);
  const school = (n: number, speed: number) => {
    const go = across(w, speed, 10);
    const y = deep();
    const c = pick(COLORS);
    for (let i = 0; i < n; i++) {
      fish.add({ ...go, x: go.x - Math.sign(go.vx) * (i * 9 + rand(0, 5)), y: y + rand(-8, 8), frames: [FISH.small], colors: { X: c, E: EYE }, bob: 1, alpha: 0.9 });
    }
  };
  const spawn = () => {
    const roll = Math.random() * 100;
    if (roll < 0.25) {
      // Rarest of all: a whale, far off in the blue.
      const go = across(w, rand(4, 6), 60);
      fish.add({ ...go, y: Math.round(h * rand(0.1, 0.4)), frames: [FISH.whale], colors: { W: hex("#1d3d64"), L: hex("#4a6a90"), E: EYE, T: hex("#1d3d64"), F: hex("#1d3d64") }, scale: 2, alpha: 0.55, bob: 2 });
    } else if (roll < 0.75) {
      const go = across(w, rand(9, 13), 14);
      fish.add({ ...go, y: Math.round(h * rand(0.55, 0.85)), frames: [FISH.angler], colors: { D: hex("#2a2440"), E: hex("#ffd166"), W: hex("#e8e8f0"), l: hex("#3a3456"), L: hex("#d8ff6a") }, bob: 1 });
    } else if (roll < 1.4) {
      // A golden fish, with a sparkle.
      const go = across(w, rand(14, 20), 16);
      fish.add({ ...go, y: deep(), frames: [FISH.small], colors: { X: hex("#ffd166"), E: EYE }, scale: 2, bob: 2 });
    } else if (roll < 5) {
      const go = across(w, rand(16, 22), 22);
      fish.add({ ...go, y: deep(), frames: [FISH.shark], colors: { G: hex("#5a6a7a"), W: hex("#a8b4c0"), E: EYE }, bob: 1 });
    } else if (roll < 11) {
      const go = across(w, rand(6, 9), 14);
      fish.add({ ...go, y: deep(), frames: [FISH.turtle], colors: { B: hex("#5a6a2a"), S: hex("#8a9a3a"), G: hex("#6aa05a"), E: EYE }, bob: 2 });
    } else if (roll < 20) {
      // A jellyfish drifting up, pulsing.
      fish.add({ x: rand(0, w - 8), y: h * 0.95, vx: rand(-1.5, 1.5), vy: -rand(4, 7), frames: JELLY, fps: 1.5, colors: { X: hex("#ff8fd0"), L: hex("#ffd0ee"), T: hex("#c860a8") }, alpha: 0.75 });
    } else if (roll < 30) {
      const go = across(w, rand(8, 12), 8);
      fish.add({ ...go, y: deep(), frames: [FISH.puffer], colors: { Y: hex("#ffd166"), x: hex("#b8901c"), E: EYE }, bob: 2 });
    } else if (roll < 42) {
      const go = across(w, rand(10, 14), 8);
      fish.add({ ...go, y: deep(), frames: [FISH.angel], colors: { Y: hex("#ffe066"), B: hex("#2a6ad0"), E: EYE }, bob: 1 });
    } else if (roll < 55) {
      const go = across(w, rand(14, 20), 10);
      fish.add({ ...go, y: Math.round(h * rand(0.6, 0.85)), frames: [FISH.clown], colors: { O: hex("#ff7a1c"), W: hex("#ffffff"), E: EYE }, bob: 1 });
    } else if (roll < 75) {
      school(Math.floor(rand(3, 7)), rand(16, 24));
    } else {
      const go = across(w, rand(12, 22), 8);
      fish.add({ ...go, y: deep(), frames: [FISH.small], colors: { X: pick(COLORS), E: EYE }, bob: 1 });
    }
  };
  return {
    frame(p, t, dt) {
      for (const wd of weeds) {
        for (let k = 0; k < wd.tall; k++) {
          const lean = k / wd.tall;
          const x = Math.round(wd.x + Math.sin(k * 0.25 + wd.ph + t * 1.1) * 2 * lean + Math.sin(t * 0.6 + wd.ph) * 3 * lean * lean);
          p.put(x, wd.base - k, wd.c);
          p.put(x + 1, wd.base - k, wd.c);
        }
      }
      if (boats.list.length === 0 && boatDue(dt)) {
        const go = across(w, rand(10, 14) * boatScale, BOAT[0]!.length * boatScale);
        boats.add({ ...go, y: TOP + 1, frames: [BOAT], colors: BOAT_COLORS, scale: boatScale, bob: 0.6 });
      }
      for (const b of boats.list) {
        const width = BOAT[0]!.length * boatScale;
        const sternX = b.right ? b.x : b.x + width - 1;
        const sternY = TOP + 1 + 7 * boatScale;
        const back = b.right ? -1 : 1;
        // A short wake of bubbles behind it.
        for (let i = 0; i < 6; i++) {
          const wx = Math.round(sternX + back * (2 + i * 3 + rand(0, 2)));
          p.mix(wx, sternY - 1 + Math.round(rand(-1, 2)), BUBBLE, 0.5 - i * 0.07);
        }
      }
      boats.frame(p, dt);
      if (fish.list.length < 9 && fishDue(dt)) spawn();
      fish.frame(p, dt);
      // The golden fish sparkles.
      for (const m of fish.list) {
        if (m.scale === 2 && m.colors.X && m.alpha === 1 && Math.sin(m.age * 6) > 0.7) {
          p.put(Math.round(m.x + rand(0, 16)), Math.round(m.y + rand(-2, 10)), [255, 255, 255]);
        }
        // The angler's lure glows on and off.
        if (m.frames[0] === FISH.angler && Math.sin(m.age * 3) > 0) {
          const lx = Math.round(m.right ? m.x + 7 : m.x + 4);
          for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) p.mix(lx + dx, Math.round(m.y) + dy, hex("#d8ff6a"), 0.5);
        }
      }
      if (bubbleDue(dt)) stream();
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i]!;
        b.y -= b.vy * dt;
        if (b.y < 2) { bubbles.splice(i, 1); continue; }
        const x = Math.round(b.x + Math.sin(b.y * 0.15 + b.ph) * 1.5);
        const y = Math.round(b.y);
        const a = Math.min(0.8, b.y / (h * 0.15));
        if (b.ring) for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) p.mix(x + dx, y + dy, BUBBLE, a);
        else p.mix(x, y, BUBBLE, a);
      }
    },
    beat(size) {
      if (size === "big") {
        school(8, 40);
        for (let i = 0; i < 3; i++) stream();
      } else stream(rand(0, w), 8);
    },
  };
}

const BAT = [["X.....X", "XX.X.XX", ".XXXXX.", "..X.X.."], [".......", "..XXX..", "XXXXXXX", "X.X.X.X"]];
const GHOST_UP = ["...XXX...", ".XXXXXXX.", "XXXXXXXXX", "XXEEXEEXX", "XXEEXEEXX", "XXXXXXXXX", "XXXXOXXXX", "XXXXXXXXX", "XXXXXXXXX", "X.XX.XX.X"];
const WITCH = ["....X.......", "...XXX......", "..XXXXX.....", "....XX......", "...XXXX.....", "XXXXXXXXXXXX", "..X.X......."];

function haunted(s: MotionScene): Live {
  const { w, h, notes } = s;
  const bats = movers();
  const batDue = every(4, 10, 2);
  const BAT_COLORS = { X: hex("#05020a") };
  const flap = (n: number, from?: [number, number]) => {
    for (let i = 0; i < n; i++) {
      const go = across(w, rand(22, 36), 8);
      bats.add({ ...go, x: from ? from[0] : go.x, y: from ? from[1] + rand(-6, 6) : Math.round(h * rand(0.05, 0.5)), vy: from ? -rand(4, 12) : rand(-2, 2), frames: BAT, fps: 7, colors: BAT_COLORS, bob: 3 });
    }
  };
  const FOG = hex("#3a2e4a");
  const fog = cached(8, (t, put) => {
    for (let y = Math.round(h * 0.74); y < h * 0.97; y++) {
      for (let x = 0; x < w; x++) {
        const v = 0.5 + 0.5 * Math.sin((x + t * 5) * 0.05 + y * 0.3) * Math.sin((x - t * 3) * 0.013 - y * 0.08);
        if (v * 0.5 > dither(x, y) + 0.1) put(x, y, FOG);
      }
    }
  });
  const eyes = (notes.eyes ?? []).map((e) => ({ ...e, next: rand(1, 6), shut: 0 }));
  type Rising = { x: number; y: number; age: number };
  const risers: Rising[] = [];
  const riseDue = every(8, 16, 4);
  const witches = movers();
  const witchDue = every(60, 120, rand(20, 40));
  const GHOST = { X: hex("#d8def5"), E: hex("#120a1c"), O: hex("#120a1c") };
  return {
    frame(p, t, dt) {
      // Fog rolling slowly along the ground.
      fog(p, t, 0.45);
      if (batDue(dt)) flap(Math.random() < 0.3 ? 3 : 1);
      bats.frame(p, dt);
      // A ghost now and then, rising out of a grave and fading away.
      const graves = notes.graves ?? [];
      if (graves.length && riseDue(dt)) {
        const [gx, gy] = pick(graves);
        risers.push({ x: gx - 4, y: gy - 6, age: 0 });
      }
      for (let i = risers.length - 1; i >= 0; i--) {
        const r = risers[i]!;
        r.age += dt;
        if (r.age > 4) { risers.splice(i, 1); continue; }
        const a = Math.min(1, r.age / 0.8, (4 - r.age) / 1.2) * 0.6;
        sprite2(p, GHOST_UP, Math.round(r.x + Math.sin(r.age * 2) * 2), Math.round(r.y - r.age * 9), GHOST, a);
      }
      // Eyes in the dark blink.
      for (const e of eyes) {
        e.next -= dt;
        if (e.next <= 0) { e.shut = 0.15; e.next = rand(2, 7); }
        if (e.shut > 0) {
          e.shut -= dt;
          p.put(e.x, e.y, e.back);
          p.put(e.x + 3, e.y, e.back);
        }
      }
      // Very rarely, a witch crosses the moon.
      if (s.wide && witchDue(dt)) witches.add({ x: w + 2, vx: -rand(14, 18), y: Math.round(h * 0.24), frames: [WITCH], colors: { X: hex("#05020a") }, bob: 2 });
      witches.frame(p, dt);
      void t;
    },
    beat(size) {
      if (size === "big") flap(10, [Math.round(w * 0.07), Math.round(h * 0.6)]);
      else flap(1);
      if (size === "big" && notes.graves?.length) {
        const [gx, gy] = pick(notes.graves);
        risers.push({ x: gx - 4, y: gy - 6, age: 0 });
      }
    },
  };
}

const PARROT = [
  ["....BBB...", "...BYY....", ".RRRRRRR..", "KRWRRRRRRR", "..RRR..RRR"],
  ["..........", ".RRRRRRR..", "KRWRRRRRRR", "..RRYBBRRR", "....YBB..."],
];

function jungle(s: MotionScene): Live {
  const { w, h, notes } = s;
  const FLAME = hexes(["#c8301a", "#ff4f1f", "#ff9f1c", "#ffd166", "#fff1c1"]);
  const GLOW = hex("#ff9f1c");
  let flare = 0;
  const birds = movers();
  const birdDue = every(10, 22, 5);
  const fly = (n: number) => {
    const go = across(w, rand(28, 40), 10);
    const y = Math.round(h * rand(0.08, 0.35));
    for (let i = 0; i < n; i++) {
      birds.add({ ...go, x: go.x - Math.sign(go.vx) * i * 14, y: y + rand(-6, 6), frames: PARROT, fps: 6, colors: { R: hex("#e03a2a"), Y: hex("#ffd166"), B: hex("#2a6ad0"), W: hex("#ffffff"), K: hex("#e8d8a0") }, bob: 2 });
    }
  };
  return {
    frame(p, t, dt) {
      flare = Math.max(0, flare - dt);
      for (const [fx, fy] of notes.torches ?? []) {
        // A soft glow, then a flame that flickers and leans.
        for (let y = -12; y <= 4; y++) for (let x = -9; x <= 9; x++) {
          const d = Math.hypot(x, y * 1.2) / 10;
          if (d < 1 && dither(fx + x, fy + y) < (1 - d) * 0.35) p.mix(fx + x, fy - 4 + y, GLOW, 0.25);
        }
        const tall = 8 + Math.round(Math.sin(t * 11 + fx) * 1.2 + Math.sin(t * 17) * 0.8) + (flare > 0 ? 4 : 0);
        for (let k = 0; k < tall; k++) {
          const up = k / tall;
          const half = Math.max(0, Math.round(2.6 * Math.pow(1 - up, 0.8) - (k === 0 ? 0.5 : 0)));
          const sway = Math.round(Math.sin(t * 7 + k * 0.6 + fx) * up * 1.5);
          for (let dx = -half; dx <= half; dx++) {
            const heat = (1 - Math.abs(dx) / (half + 1)) * 2.2 + (1 - up) * 1.6 + dither(dx + 9, k) * 0.6;
            p.put(fx + dx + sway, fy - k, FLAME[Math.min(FLAME.length - 1, Math.floor(heat))]!);
          }
        }
      }
      if (birdDue(dt)) fly(Math.random() < 0.3 ? 2 : 1);
      birds.frame(p, dt);
    },
    beat(size) {
      flare = size === "big" ? 1 : 0.5;
      if (size === "big") fly(4);
    },
  };
}

const OWL = [["WW.....WW", ".WWW.WWW.", "..WWWWW..", "...WEW...", "....W...."], [".........", "WWWW.WWWW", "..WWWWW..", "...WEW...", "....W...."]];

// A penguin, facing left, in two waddling steps.
const PENGUIN = [
  ["..KKK.", "OKEKK.", ".KWWKK", ".KWWKK", ".KWWKK", "..WWK.", ".O..O."],
  ["..KKK.", "OKEKK.", ".KWWKK", ".KWWKK", "KKWWK.", "..WWK.", "..OO.."],
];
const PENGUIN_COLORS = { K: hex("#14141c"), W: hex("#f4f4f8"), E: hex("#ffffff"), O: hex("#ff9f1c") };

// Santa's sleigh, pulled by Rudolph and one more reindeer, facing left (it is
// turned around to fly right). Two frames, so the reindeer gallop.
const DEER = [
  ["A.A......", ".AA......", "NHHB.....", "..BBBBBBB", "..BBBBBB.", ".L.L..L.L"],
  ["A.A......", ".AA......", "NHHB.....", "..BBBBBBB", "..BBBBBB.", "..LL..LL."],
];
const SLEIGH = [
  "......RRRW...",
  "......FFRR...",
  "......WWRR.SS",
  "G.....RRRRSSS",
  "GCCCCCCCCCCCC",
  ".CCCCCCCCCCC.",
  "GGGGGGGGGGGG.",
];
/** The whole team in one sprite: Rudolph in front, reins back to the sleigh. */
const SANTA = DEER.map((deer) =>
  SLEIGH.map((sleigh, y) => {
    const d = deer[y] ?? ".........";
    const rein = y === 3 ? "r" : ".";
    return d + rein + d.replace("N", "K") + (y === 3 ? "rr" : "..") + sleigh;
  }),
);
// Bright, so the team shows clearly through the glass table.
const SANTA_COLORS: Record<string, RGB> = {
  A: hex("#f4e6c0"), N: hex("#ff3030"), K: hex("#3a2414"), H: hex("#c89058"), B: hex("#b87c44"), L: hex("#80522c"),
  R: hex("#ff3b3b"), W: hex("#ffffff"), F: hex("#ffd8b0"), S: hex("#c09858"), C: hex("#ff2a3a"), G: hex("#ffe08a"), r: hex("#ffd166"),
};

function christmas(s: MotionScene): Live {
  const { w, h, notes } = s;
  const bulbs = notes.bulbs ?? [];
  const lights = notes.lights ?? [];
  const chimneys = notes.chimneys ?? [];
  const star = notes.treeTop;
  const stars = twinkler(Math.round((w * h) / 1800), w, 0, h, hexes(["#ffffff", "#cfe3ff"]), notes.skyline);
  const BULB = hexes(["#ff3b3b", "#3bd16f", "#ffd166", "#4fa3ff"]);
  const GOLD = hex("#ffd166");
  const WHITE: RGB = [255, 255, 255];
  let flash = 0;
  let allOn = 0;
  // Smoke curling up from the chimneys.
  type Puff = { x: number; y: number; age: number; drift: number };
  const puffs: Puff[] = [];
  const puffDue = every(0.5, 1.1, 0.2);
  const SMOKE = hex("#8a96b0");
  // Santa now and then, through the open part of the table; sparkles behind.
  const sleighs = movers();
  const santaDue = every(40, 70, rand(6, 14));
  type Dust = { x: number; y: number; age: number };
  const dust: Dust[] = [];
  const fly = () => {
    if (sleighs.list.length) return;
    // Big enough to make out: twice the art size on a phone, three times on a wide screen.
    const k = s.wide ? 3 : 2;
    const go = across(w, rand(18, 24) * k, SANTA[0]![0]!.length * k + 2);
    const tall = SANTA[0]!.length * k;
    // Through clear sky where he shows in full color (the glass table tints him), else over the table.
    const sky = clearSky && clearSky[1] - clearSky[0] >= tall * PX ? clearSky : openSky;
    const [top, bottom] = sky
      ? [(sky[0] + BLEED) / PX, (sky[1] + BLEED) / PX - tall]
      : [h * 0.15, h * 0.45];
    sleighs.add({ ...go, y: Math.round(rand(top, Math.max(top, bottom))), vy: sky === clearSky ? 0 : rand(-0.8, 0.3), frames: SANTA, fps: 6, colors: SANTA_COLORS, scale: k, bob: 1.5 });
  };
  return {
    frame(p, t, dt) {
      stars(p, t);
      flash = Math.max(0, flash - dt);
      allOn = Math.max(0, allOn - dt);
      // String lights: the colors chase along each strand; a big moment flashes them all.
      const step = Math.floor(t * 2.5);
      const blink = flash > 0 && Math.floor(flash * 8) % 2 === 0;
      bulbs.forEach(([x, y], i) => {
        const c = blink ? WHITE : BULB[(i + step) % BULB.length]!;
        p.put(x, y, c);
        p.mix(x, y + 1, c, 0.3);
      });
      // Tree lights twinkling, each at its own pace (all on for a big moment).
      lights.forEach((l, i) => {
        const b = Math.sin(t * (1.2 + (i % 5) * 0.35) + i * 1.7);
        if (allOn > 0 || b > 0.1) {
          p.put(l.x, l.y, l.c);
          if (allOn > 0 || b > 0.8) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) p.mix(l.x + dx, l.y + dy, l.c, 0.4);
        } else p.put(l.x, l.y, dim(l.c, 0.4));
      });
      // The star's glow, breathing.
      if (star) {
        const a = 0.18 + 0.1 * Math.sin(t * 1.8) + (allOn > 0 ? 0.3 : 0);
        for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
          const d = Math.hypot(dx, dy);
          if (d > 3 && d < 7.5) p.mix(star[0] + dx, star[1] + dy, GOLD, a * (1 - (d - 3) / 4.5));
        }
      }
      // Chimney smoke.
      if (chimneys.length && puffs.length < chimneys.length * 6 && puffDue(dt)) {
        const [x, y] = pick(chimneys);
        puffs.push({ x, y, age: 0, drift: rand(2, 4) });
      }
      for (let i = puffs.length - 1; i >= 0; i--) {
        const f = puffs[i]!;
        f.age += dt;
        if (f.age > 4) { puffs.splice(i, 1); continue; }
        const x = Math.round(f.x + f.drift * f.age + Math.sin(f.age * 2) * 0.8);
        const y = Math.round(f.y - f.age * 3.2);
        const a = 0.45 * (1 - f.age / 4);
        const r = f.age > 1.5 ? 1 : 0;
        for (let dy = 0; dy <= r; dy++) for (let dx = 0; dx <= r; dx++) p.mix(x + dx, y + dy, SMOKE, a);
      }
      // Santa going over, leaving a trail of sparkles.
      if (santaDue(dt)) fly();
      sleighs.frame(p, dt);
      for (const m of sleighs.list) {
        const width = SANTA[0]![0]!.length * m.scale;
        if (Math.random() < 0.6) dust.push({ x: m.right ? m.x - 1 : m.x + width, y: m.y + (4 + rand(-1, 3)) * m.scale, age: 0 });
      }
      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i]!;
        d.age += dt;
        if (d.age > 1.2) { dust.splice(i, 1); continue; }
        p.mix(Math.round(d.x), Math.round(d.y + d.age * 3), Math.random() < 0.5 ? GOLD : WHITE, 0.9 * (1 - d.age / 1.2));
      }
    },
    beat(size) {
      flash = size === "big" ? 1.2 : 0.4;
      if (size === "big") { allOn = 1.5; fly(); }
    },
    // Santa moves a pixel or more a frame at his size: 60 keeps him smooth.
    fps: 60,
  };
}

function arctic(s: MotionScene): Live {
  const { w, h } = s;
  // The snowdrifts the still scene drew (space.ts) along the bottom edge.
  const ground = s.notes.ground ?? [];
  const groundY = (x: number) => ground[Math.max(0, Math.min(ground.length - 1, Math.round(x)))] ?? h - 10;
  const WHITE: RGB = [255, 255, 255];
  // Glints: spots on the drifts that sparkle now and then.
  const glints = Array.from({ length: Math.max(6, Math.round(w / 10)) }, () => {
    const x = Math.floor(rand(0, w));
    return { x, y: groundY(x) + Math.floor(rand(0, 3)), sp: rand(0.6, 1.6), ph: rand(0, 7) };
  });
  // Gusts of wind lift snow off the crests of the drifts.
  type Flake = { x: number; y: number; vx: number; vy: number; age: number };
  const flakes: Flake[] = [];
  const gustDue = every(6, 12, rand(1, 3));
  let gust = 0;
  let wind = 1;
  // Now and then a penguin waddles along the snow.
  let penguin: { x: number; vx: number; age: number } | null = null;
  const penguinDue = every(35, 70, rand(8, 16));
  const AURORA = hexes(["#0c3a4a", "#137a64", "#2fd49a", "#8affc8"]);
  const FRINGE = hex("#3a2470");
  const stars = twinkler(Math.round((w * h) / 1800), w, 0, h * 0.6, hexes(["#ffffff", "#cfe3ff"]));
  const shooting = shooter(w, h * 0.3, [12, 26]);
  const owls = movers();
  const owlDue = every(40, 80, rand(15, 30));
  let glow = 0;
  return {
    frame(p, t, dt) {
      stars(p, t);
      shooting.frame(p, dt);
      glow = Math.max(0, glow - dt * 0.6);
      // The aurora's curtains ripple and drift.
      for (let x = 0; x < w; x++) {
        const base = h * (0.32 + 0.06 * Math.sin(x * 0.03 + t * 0.12) + 0.03 * Math.sin(x * 0.071 + 1 - t * 0.2));
        const tall = h * (0.16 + 0.05 * Math.sin(x * 0.05 + 2 + t * 0.17)) * (1 + glow * 0.3);
        const curtain = Math.min(1, (0.55 + 0.45 * Math.sin(x * 0.45 + t * 0.5) * Math.sin(x * 0.09 - t * 0.08)) * (1 + glow * 0.5));
        for (let y = Math.floor(base - tall - 4); y < base; y++) {
          const v = (1 - (base - y) / tall) * curtain;
          if (y < base - tall) { if (dither(x, y) < 0.3) p.put(x, y, FRINGE); continue; }
          if (v < 0.08 + dither(x, y) * 0.35) continue;
          p.put(x, y, AURORA[Math.min(AURORA.length - 1, Math.floor(v * AURORA.length))]!);
        }
      }
      if (owlDue(dt)) {
        const go = across(w, rand(14, 20), 10);
        owls.add({ ...go, y: Math.round(h * rand(0.45, 0.6)), frames: OWL, fps: 3, colors: { W: hex("#eef4ff"), E: hex("#ffd166") }, bob: 3 });
      }
      owls.frame(p, dt);

      for (const g of glints) {
        const v = Math.sin(t * g.sp + g.ph);
        if (v < 0.9) continue;
        p.put(g.x, g.y, WHITE);
        if (v > 0.97) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) p.mix(g.x + dx, g.y + dy, WHITE, 0.6);
      }
      if (gustDue(dt)) { gust = rand(2, 3.5); wind = Math.random() < 0.5 ? -1 : 1; }
      if (gust > 0) {
        gust -= dt;
        for (let i = 0; i < 3; i++) {
          const x = rand(0, w);
          // Off the higher crests only.
          if (groundY(x) > groundY(x - 3) || groundY(x) > groundY(x + 3)) continue;
          flakes.push({ x, y: groundY(x), vx: wind * rand(18, 34), vy: -rand(3, 9), age: 0 });
        }
      }
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i]!;
        f.age += dt;
        f.vy += 6 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.age > 1.6 || f.y > groundY(f.x) + 1) { flakes.splice(i, 1); continue; }
        p.mix(Math.round(f.x), Math.round(f.y), WHITE, 0.85 * (1 - f.age / 1.6));
      }
      if (!penguin && penguinDue(dt)) {
        const go = across(w, rand(6, 9), 8);
        penguin = { ...go, age: 0 };
      }
      if (penguin) {
        const pg = penguin;
        pg.age += dt;
        pg.x += pg.vx * dt;
        if ((pg.vx > 0 && pg.x > w + 8) || (pg.vx < 0 && pg.x < -10)) penguin = null;
        else {
          const step = Math.floor(pg.age * 4) % 2;
          const rows = PENGUIN[step]!;
          // Feet on the snow, with a little sway as it waddles.
          const y = groundY(pg.x + 3) - rows.length + 1 - (step ? 0 : 1);
          sprite2(p, pg.vx > 0 ? flip(rows) : rows, Math.round(pg.x), y, PENGUIN_COLORS);
        }
      }
    },
    beat(size) {
      glow = size === "big" ? 1.5 : 0.6;
      if (size === "big") { shooting.add(true); gust = 3; }
    },
  };
}

const WEED_BALL = [[".X.XX.", "X.X..X", ".X.XX.", "X..X.X", ".XX.X."], ["X.XX.X", ".X..X.", "X.XX.X", ".X..X.", "X.X.X."]];
const BIRD = [["X...X", ".X.X.", "..X.."], [".....", "XX.XX", "..X.."]];

function desert(s: MotionScene): Live {
  const { w, h } = s;
  const horizon = Math.round(h * (s.wide ? 0.66 : 0.8));
  const stars = twinkler(Math.round((w * horizon) / 3000) + 4, w, 0, horizon * 0.3, hexes(["#ffffff", "#ffe9b0"]));
  const shooting = shooter(w, horizon * 0.25, [16, 32]);
  type Roll = { x: number; vx: number; age: number; ground: number };
  const weeds: Roll[] = [];
  const rollDue = every(14, 28, 6);
  const roll = () => {
    const go = across(w, rand(14, 22), 8);
    weeds.push({ ...go, age: 0, ground: Math.round(rand(horizon + 4, h - 4)) });
  };
  const WEEDC = { X: hex("#8a6a3a") };
  const birds = Array.from({ length: s.wide ? 2 : 1 }, (_, i) => ({ r: rand(14, 24), sp: rand(0.15, 0.25) * (i ? -1 : 1), ph: rand(0, 6), cx: w * (s.wide ? 0.62 : 0.5) + i * 10, cy: horizon * 0.35 }));
  const BIRDC = { X: hex("#120608") };
  return {
    frame(p, t, dt) {
      stars(p, t);
      shooting.frame(p, dt);
      // Vultures circling, far off.
      for (const b of birds) {
        const a = t * b.sp + b.ph;
        sprite2(p, BIRD[Math.floor(t * 3 + b.ph) % 2]!, Math.round(b.cx + Math.cos(a) * b.r), Math.round(b.cy + Math.sin(a) * b.r * 0.4), BIRDC);
      }
      // Tumbleweeds bouncing past.
      if (rollDue(dt)) roll();
      for (let i = weeds.length - 1; i >= 0; i--) {
        const r = weeds[i]!;
        r.age += dt;
        r.x += r.vx * dt;
        if (r.x < -10 || r.x > w + 10) { weeds.splice(i, 1); continue; }
        const hop = Math.abs(Math.sin(r.age * 3)) * 4;
        sprite2(p, WEED_BALL[Math.floor(r.age * 6) % 2]!, Math.round(r.x), Math.round(r.ground - 5 - hop), WEEDC);
      }
    },
    beat(size) {
      roll();
      if (size === "big") { roll(); shooting.add(); }
    },
  };
}

function volcano(s: MotionScene): Live {
  const { w, h, notes } = s;
  const riverTop = (x: number) => Math.round(h * 0.92 + Math.sin(x * 0.06) * 1.5 + Math.sin(x * 0.019) * 2);
  const LAVA = hexes(["#4a1408", "#e0401a", "#ff8a2a", "#ffd166"]);
  type Blob = { x: number; y: number; vx: number; vy: number; age: number; c: RGB };
  const blobs: Blob[] = [];
  const throwDue = every(1.5, 4, 0.5);
  const toss = (n: number) => {
    if (!notes.crater) return;
    const [cx, cy] = notes.crater;
    for (let i = 0; i < n; i++) blobs.push({ x: cx + rand(-2, 2), y: cy, vx: rand(-14, 14), vy: -rand(20, 38), age: 0, c: pick(LAVA.slice(1)) });
  };
  // Fireballs shot up now and then, from the lava river (and on a wide
  // screen the crater too), trailing fire, then splashing back down.
  type Fireball = { x: number; y: number; vx: number; vy: number; trail: [number, number][] };
  const fireballs: Fireball[] = [];
  const fireDue = every(3.5, 8, rand(1, 3));
  const FIRE_CORE = hex("#fff3b0");
  const shoot = () => {
    const fromCrater = notes.crater && Math.random() < 0.4;
    const x = fromCrater ? notes.crater![0] : rand(w * 0.05, w * 0.95);
    const y = fromCrater ? notes.crater![1] : riverTop(Math.round(x));
    fireballs.push({ x, y, vx: rand(-10, 10), vy: -rand(55, 80), trail: [] });
  };
  let surge = 0;
  let flow = 0;
  const river = cached(12, (_t, put) => {
    for (let x = 0; x < w; x++) {
      for (let y = riverTop(x); y < h; y++) {
        const v = 0.5 + 0.5 * Math.sin((x - flow) * 0.13 + y * 0.5) * Math.sin((x - flow * 0.6) * 0.05 - y * 0.2);
        put(x, y, v > 0.75 ? LAVA[3]! : v > 0.35 + dither(x, y) * 0.2 ? LAVA[2]! : v > 0.15 ? LAVA[1]! : LAVA[0]!);
      }
    }
  });
  return {
    frame(p, t, dt) {
      surge = Math.max(0, surge - dt);
      flow += dt * (6 + surge * 10);
      // The lava river flowing along the bottom.
      river(p, t);
      // Lava thrown up from the crater, falling back.
      if (throwDue(dt)) toss(Math.floor(rand(2, 5)));
      for (let i = blobs.length - 1; i >= 0; i--) {
        const b = blobs[i]!;
        b.age += dt;
        b.vy += 30 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.age > 2.5 || b.y > h) { blobs.splice(i, 1); continue; }
        p.put(Math.round(b.x), Math.round(b.y), b.c);
        if (b.age < 1) p.mix(Math.round(b.x), Math.round(b.y) + 1, LAVA[1]!, 0.6);
      }
      if (fireDue(dt)) { shoot(); if (Math.random() < 0.35) shoot(); }
      for (let i = fireballs.length - 1; i >= 0; i--) {
        const f = fireballs[i]!;
        f.trail.unshift([Math.round(f.x), Math.round(f.y)]);
        if (f.trail.length > 18) f.trail.pop();
        f.vy += 40 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.vy > 0 && f.y >= riverTop(Math.round(f.x))) {
          // A splash where it lands.
          for (let k = 0; k < 5; k++) blobs.push({ x: f.x, y: f.y - 1, vx: rand(-12, 12), vy: -rand(10, 22), age: 1.2, c: pick(LAVA.slice(1)) });
          fireballs.splice(i, 1);
          continue;
        }
        // A flickering trail of fire, two pixels wide, fading out behind it.
        f.trail.forEach(([tx, ty], k) => {
          const a = 0.85 * (1 - k / f.trail.length);
          const c = LAVA[k < 4 ? 3 : k < 9 ? 2 : 1]!;
          p.mix(tx, ty + 1, c, a);
          p.mix(tx + 1, ty + 1, c, a * (Math.random() < 0.6 ? 1 : 0.4));
          if (k > 3 && Math.random() < 0.25) p.mix(tx + (Math.random() < 0.5 ? -1 : 2), ty + 1, LAVA[1]!, a);
        });
        // The ball: a soft glow, an orange rim and a white-hot core.
        const x = Math.round(f.x) - 1, y = Math.round(f.y);
        for (let dy = -2; dy <= 4; dy++) for (let dx = -2; dx <= 4; dx++) {
          const d = Math.hypot(dx - 1, dy - 1);
          if (d > 1.6 && d < 3.2) p.mix(x + dx, y + dy, LAVA[1]!, 0.45);
        }
        for (let dy = 0; dy < 3; dy++) for (let dx = -1; dx <= 3; dx++) p.put(x + dx, y + dy, LAVA[2]!);
        for (let dx = 0; dx < 3; dx++) { p.put(x + dx, y - 1, LAVA[2]!); p.put(x + dx, y + 3, LAVA[2]!); }
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) p.put(x + dx, y + dy, dx === 1 && dy === 1 ? FIRE_CORE : LAVA[3]!);
      }
    },
    beat(size) {
      toss(size === "big" ? 26 : 6);
      if (size === "big") for (let i = 0; i < 4; i++) shoot();
      surge = size === "big" ? 1.5 : 0.6;
    },
  };
}

const LANTERN = [".T.", "LLL", "LCL", "LLL", ".T."];

function sakura(s: MotionScene): Live {
  const { w, h } = s;
  type Lantern = { x: number; y: number; vy: number; ph: number };
  const lanterns: Lantern[] = [];
  const due = every(6, 12, 2);
  const release = () => lanterns.push({ x: rand(w * 0.05, w * 0.95), y: h + 4, vy: rand(5, 8), ph: rand(0, 6) });
  const GLOW = hex("#ff9f4a");
  const shore = Math.round(h * 0.92);
  const SHINE = hex("#9a7aaa");
  const stars = twinkler(Math.round((w * h) / 3000), w, 0, h * 0.5, hexes(["#ffffff", "#ffd8e8"]));
  return {
    frame(p, t, dt) {
      stars(p, t);
      // The moon's light shimmering on the water.
      const mx = s.wide ? w * 0.9 : w * 0.5;
      for (let y = shore + 1; y < h; y += 2) {
        const len = 2 + Math.round((Math.sin(t * 1.3 + y * 1.7) * 0.5 + 0.5) * 6);
        const off = Math.round(Math.sin(t * 0.8 + y * 0.9) * 2);
        for (let dx = -len; dx <= len; dx++) p.mix(Math.round(mx) + dx + off, y, SHINE, 0.6);
      }
      // Paper lanterns floating up, swaying.
      if (lanterns.length < 6 && due(dt)) release();
      for (let i = lanterns.length - 1; i >= 0; i--) {
        const l = lanterns[i]!;
        l.y -= l.vy * dt;
        if (l.y < -8) { lanterns.splice(i, 1); continue; }
        const x = Math.round(l.x + Math.sin(t * 0.7 + l.ph) * 3);
        const y = Math.round(l.y);
        for (let gy = -4; gy <= 8; gy++) for (let gx = -4; gx <= 6; gx++) {
          const d = Math.hypot(gx - 1, (gy - 2) * 0.9) / 5.5;
          if (d < 1 && dither(x + gx, y + gy) < (1 - d) * 0.5) p.mix(x + gx, y + gy, GLOW, 0.3);
        }
        const flick = Math.sin(t * 9 + l.ph) > 0 ? hex("#fff1c1") : hex("#ffd166");
        sprite2(p, LANTERN, x, y, { L: hex("#ff7a3a"), C: flick, T: hex("#3a1a10") });
      }
    },
    beat(size) {
      const n = size === "big" ? 5 : 1;
      for (let i = 0; i < n; i++) release();
    },
  };
}

function terminal(s: MotionScene): Live {
  const { w, h } = s;
  const TAIL = hexes(["#c8ffd8", "#3cff7a", "#22c45a", "#16903f", "#0d5a28", "#08381a"]);
  const rows = Math.ceil(h / 7);
  const newDrop = (top = false) => ({ head: top ? -rand(0, rows) : rand(0, rows), len: Math.floor(rand(4, 18)), speed: rand(2, 6) });
  const cols = Array.from({ length: Math.floor((w - 1) / 5) }, () => newDrop());
  let surge = 0;
  const glyph = (c: number, r: number, k: number) => {
    // The same bits for a while, then a new glyph (the head changes fastest).
    let v = (c * 73856093) ^ (r * 19349663) ^ (k * 83492791);
    v = (v ^ (v >>> 13)) * 1274126177;
    return v ^ (v >>> 16);
  };
  return {
    frame(p, t, dt) {
      surge = Math.max(0, surge - dt);
      cols.forEach((col, c) => {
        col.head += col.speed * dt * (1 + surge * 2);
        if (col.head - col.len > rows) Object.assign(col, newDrop(true));
        const headRow = Math.floor(col.head);
        for (let k = 0; k < col.len; k++) {
          const r = headRow - k;
          if (r < 0 || r >= rows) continue;
          const shade = TAIL[k === 0 ? 0 : Math.min(TAIL.length - 1, 1 + Math.floor((k / col.len) * (TAIL.length - 1)))]!;
          const bits = glyph(c, r, Math.floor(t * (k === 0 ? 8 : 0.5) + c));
          for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) {
            if ((bits >>> (gy * 3 + gx)) & 1 || (gy === 2 && gx === 1)) p.put(1 + c * 5 + gx, r * 7 + gy, shade);
          }
        }
      });
    },
    beat(size) {
      surge = size === "big" ? 1.5 : 0.6;
    },
  };
}

const MAKERS: Partial<Record<Theme, (s: MotionScene) => Live>> = { christmas, neon, space, vegas, ocean, haunted, jungle, arctic, desert, volcano, sakura, terminal };

// ------------------------------------------------------------------ the loop

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let img: ImageData | null = null;
let live: Live | null = null;
let enabled = true;
let t = 0;
let last = 0;
let raf = 0;

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const running = () => Boolean(enabled && live && img && !document.hidden && !reduced());

/** The open part of the table, top and bottom in screen pixels (set by the table screen). */
let openSky: [number, number] | null = null;
export function setOpenSky(top: number, bottom: number): void {
  openSky = bottom - top > 20 ? [top, bottom] : null;
}

/** Open sky with nothing in front of it, top and bottom in screen pixels (set by the table screen). */
let clearSky: [number, number] | null = null;
export function setClearSky([top, bottom]: [number, number]): void {
  clearSky = bottom - top > 20 ? [top, bottom] : null;
}

/** Put the moving layer in the page (just above the still backdrop). */
export function initMotion(c: HTMLCanvasElement): void {
  canvas = c;
  ctx = c.getContext("2d");
  document.addEventListener("visibilitychange", () => { last = 0; schedule(); });
}

/** Called by the still backdrop each time it redraws (new theme or screen size). */
export function setMotionScene(theme: Theme, scene: MotionScene): void {
  if (!canvas || !ctx) return;
  const make = MAKERS[theme];
  live = make ? make(scene) : null;
  canvas.width = scene.w;
  canvas.height = scene.h;
  img = live ? ctx.createImageData(scene.w, scene.h) : null;
  t = 0;
  // Draw once, so a frozen scene still has its seaweed, flames and code.
  if (live) draw(0);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);
  schedule();
}

/** The Motion switch: off freezes the scenes (and the CSS-animated bits, via .is-still). */
export function setMotion(on: boolean): void {
  enabled = on;
  document.documentElement.classList.toggle("is-still", !on);
  last = 0;
  schedule();
}

export function motionBeat(size: "small" | "big"): void {
  if (running()) live?.beat?.(size);
}

function schedule(): void {
  if (running() && !raf) raf = requestAnimationFrame(tick);
}

function tick(now: number): void {
  raf = 0;
  if (!running()) return;
  const dt = last ? (now - last) / 1000 : 0;
  // About 30 frames a second is plenty for most pixel art (and easier on batteries).
  if (last && dt < 1 / ((live?.fps ?? 30) + 2)) {
    raf = requestAnimationFrame(tick);
    return;
  }
  last = now;
  const step = Math.min(dt, 0.1);
  t += step;
  draw(step);
  raf = requestAnimationFrame(tick);
}

function draw(dt: number): void {
  if (!img || !live || !ctx) return;
  const d = img.data;
  const { width: w, height: h } = img;
  d.fill(0);
  live.frame({
    w, h,
    put(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    },
    mix(x, y, c, a) {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
      const i = (y * w + x) * 4;
      const old = d[i + 3]! / 255;
      if (old === 0) {
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.round(Math.min(1, a) * 255);
        return;
      }
      for (let k = 0; k < 3; k++) d[i + k] = d[i + k]! * (1 - a) + c[k]! * a;
      d[i + 3] = Math.round(Math.max(old, Math.min(1, a)) * 255);
    },
  }, t, dt);
  ctx.putImageData(img, 0, 0);
}
