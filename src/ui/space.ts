// The backdrop behind the table, one scene per theme (ui/themes.ts), drawn once
// per screen size into a low-resolution canvas and scaled up with crisp pixels.
//   space    starfield, dithered nebula, a ringed planet and a small moon
//   neon     a synthwave sunset over a glowing grid
//   vegas    a night skyline with lit windows and searchlights
//   ocean    deep water with light rays and a coral reef along the bottom edge
//   haunted  a full moon over a foggy graveyard: bats, ghosts, glowing eyes
//            and ghouls' hands clawing up from the graves
//   jungle   a night jungle: hanging vines and fronds, tiki torches, fireflies
//   arctic   an aurora over snowy mountains, with snowfall
//   desert   a sunset over mesas and saguaro cacti
//   volcano  an erupting volcano over a river of lava, with rising embers
//   sakura   cherry blossom branches, Mount Fuji and the moon, falling petals
//   terminal green code raining down a black screen
//   christmas a snowy village on Christmas Eve: string lights, chimney smoke,
//            a big decorated tree, and Santa's sleigh going over
//   classic  plain (drawn by CSS)
// Big set pieces (planet, sun, moon) only appear on wide screens: on a phone
// the table covers the middle. What moves (fish, twinkling stars, city lights,
// the aurora, falling code) is drawn on a second canvas by scenery.ts, and a
// few CSS-animated bits (snow, petals, embers) drift over both. The Motion
// switch and reduced motion hold all of it still.

import { Rng } from "../engine/rng";
import { ball, BLEED, dim, dither, gradient, hex, hexes, PX, sprite, sprite2, stars, type Notes, type Paint, type RGB } from "./paint";
import { motionBeat, setMotionScene } from "./scenery";
import { SUIT_SHAPES } from "./cards";
import { pixelSVG } from "./pixels";
import { DEFAULT_THEME, type Theme } from "./themes";

// ------------------------------------------------------------------ scenes

function space(p: Paint): void {
  const { w, h } = p;
  gradient(p, hexes(["#05050f", "#080a1c", "#0c0d27"]));
  // Nebula: two soft clouds, dithered out at the edges.
  const NEBULA = hexes(["#1b1240", "#2a1652", "#102d4a"]);
  const clouds = [
    { cx: w * 0.2, cy: h * 0.3, r: Math.max(w, h) * 0.45, c: 0 },
    { cx: w * 0.85, cy: h * 0.8, r: Math.max(w, h) * 0.4, c: 2 },
  ];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (const cl of clouds) {
        const d = Math.hypot(x - cl.cx, (y - cl.cy) * 1.4) / cl.r;
        const wave = 0.5 + 0.25 * Math.sin(x * 0.09 + y * 0.05) + 0.25 * Math.sin(y * 0.11 - x * 0.03);
        const v = (1 - d) * wave;
        if (v > 0.12 + dither(x, y) * 0.5) p.put(x, y, NEBULA[v > 0.45 ? 1 : cl.c]!);
      }
    }
  }
  stars(p, 90, hexes(["#ffffff", "#cfe3ff", "#ffe9b0", "#b9a8ff"]));
  if (!p.wide) return;

  // Ringed planet, below the top bar, in the open space above the side panel on desktop.
  const RING = hexes(["#d9a441", "#f3d27a"]);
  const pr = Math.max(14, Math.round(Math.min(w, h) * 0.16));
  const px = Math.round(w * 0.86);
  const py = Math.round(h * 0.34);
  const back: [number, number][] = [];
  const front: [number, number][] = [];
  for (let a = 0; a < Math.PI * 2; a += 0.004) {
    for (const k of [1.55, 1.65, 1.75]) {
      const pt: [number, number] = [Math.round(px + Math.cos(a) * pr * k), Math.round(py + Math.sin(a) * pr * k * 0.28)];
      (Math.sin(a) < 0 ? back : front).push(pt);
    }
  }
  for (const [x, y] of back) p.put(x, y, RING[0]!);
  const PLANET = hexes(["#3b2d7a", "#5b46b0", "#8b74e6", "#c4b3ff"]);
  for (let y = -pr; y <= pr; y++) {
    for (let x = -pr; x <= pr; x++) {
      if (x * x + y * y > pr * pr) continue;
      const light = (-(x + y) / (pr * 1.6) + 0.55) * (PLANET.length - 1);
      const band = Math.max(0, Math.min(PLANET.length - 1, Math.floor(light + dither(x + px, y + py))));
      // Faint stripes, like bands of cloud.
      const stripe = Math.sin((y / pr) * 9) > 0.75 ? 1 : 0;
      p.put(px + x, py + y, PLANET[Math.min(PLANET.length - 1, band + stripe)]!);
    }
  }
  for (const [x, y] of front) p.put(x, y, RING[1]!);
  // A small moon.
  ball(p, Math.round(w * 0.1), Math.round(h * 0.88), Math.max(5, Math.round(pr * 0.32)), hexes(["#5e6a80", "#9aa7bd", "#d7deea"]), 0.5);
}

function neon(p: Paint): void {
  const { w, h } = p;
  // On a phone the floor shows under the buttons; on a wide screen the sun
  // sits in the open space above the side panel.
  const horizon = Math.round(h * (p.wide ? 0.5 : 0.72));
  gradient(p, hexes(["#0b0418", "#12062a", "#1e0838", "#34093f"]), 0, horizon);
  stars(p, 140, hexes(["#ffffff", "#ffb8f0", "#9fe8ff"]), Math.round(horizon * 0.8));

  // A striped sunset sun, half below the horizon.
  const sunX = Math.round(p.wide ? w * 0.84 : w * 0.5);
  if (p.wide) {
    const r = Math.max(14, Math.round(Math.min(w, h) * 0.2));
    const SUN = hexes(["#ffe66d", "#ffd166", "#ff9f1c", "#ff6b6b", "#ff4fd8"]);
    for (let y = -r; y <= 0; y++) {
      // Gaps that get wider toward the horizon.
      const fromBottom = -y;
      if (fromBottom < r * 0.55) {
        const gap = Math.max(1, Math.round((r * 0.55 - fromBottom) / 6));
        if (fromBottom % 6 < gap) continue;
      }
      const t = ((y + r) / r) * (SUN.length - 1);
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y > r * r) continue;
        p.put(sunX + x, horizon + y, SUN[Math.min(SUN.length - 1, Math.floor(t + dither(x, y)))]!);
      }
    }
  }

  // The floor: dark, with a glowing grid running to the horizon.
  const FLOOR = hex("#0d0320");
  const LINE = hex("#7a1a8a");
  const BRIGHT = hex("#ff4fd8");
  for (let y = horizon; y < h; y++) for (let x = 0; x < w; x++) p.put(x, y, FLOOR);
  // The bright horizon line; the lines across the floor roll toward you (scenery.ts).
  for (let x = 0; x < w; x++) p.put(x, horizon, BRIGHT);
  // Lines fanning out from under the sun, in mirrored pairs so both sides
  // match. They already have some room at the horizon (instead of meeting in
  // a point), and each is drawn solid: where a line moves more than a pixel
  // between rows, the gap is filled in.
  const depth = h - horizon;
  const mid = p.wide ? sunX : (w - 1) / 2;
  const step = Math.max(16, Math.round(w / 9));
  const atHorizon = 0.3;
  for (let k = 0; mid + (k + 0.5) * step * atHorizon < w * 1.5; k++) {
    const off = (k + 0.5) * step;
    let prev = -1;
    for (let y = horizon + 1; y < h; y++) {
      const t = atHorizon + (1 - atHorizon) * ((y - horizon) / depth);
      const x = Math.round(mid + off * t);
      const from = prev < 0 ? x : Math.min(x, prev + 1);
      for (let fx = from; fx <= x; fx++) {
        p.put(fx, y, LINE);
        p.put(Math.round(2 * mid - fx), y, LINE);
      }
      prev = x;
    }
  }
}

function vegas(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#07060a", "#0d0a18", "#170d22", "#26112c"]));

  // (The searchlights sweep in scenery.ts, behind the buildings.)
  const windows: NonNullable<Notes["windows"]> = [];
  const skyline = new Array<number>(w).fill(h);
  p.notes.windows = windows;
  p.notes.skyline = skyline;

  // Two rows of buildings: a taller, lighter one behind, a darker one in front.
  const WINDOWS = hexes(["#ffd166", "#ffb347", "#fff1c1", "#ff6b9d", "#36e2ff"]);
  for (const [shade, tall, lit] of [["#120e1e", 0.34, 0.18], ["#08060e", 0.22, 0.3]] as const) {
    const c = hex(shade);
    for (let x = -rng.int(6); x < w; ) {
      const bw = 6 + rng.int(p.wide ? 12 : 8);
      const bh = Math.round(h * (0.06 + rng.next() * tall));
      const top = h - bh;
      for (let y = top; y < h; y++) for (let dx = 0; dx < bw; dx++) p.put(x + dx, y, c);
      for (let dx = 0; dx < bw; dx++) if (x + dx >= 0 && x + dx < w) skyline[x + dx] = Math.min(skyline[x + dx]!, top);
      for (let y = top + 2; y < h - 1; y += 3) {
        for (let dx = 2; dx < bw - 1; dx += 2) {
          const on = rng.next() < lit;
          const color = dim(WINDOWS[rng.int(WINDOWS.length)]!, 0.75);
          if (on) p.put(x + dx, y, color);
          windows.push({ x: x + dx, y, lit: on ? color : null, wall: c });
        }
      }
      // A red light on the tallest towers.
      if (bh > h * 0.25) p.put(x + (bw >> 1), top - 1, hex("#ff4f4f"));
      x += bw + rng.int(2);
    }
  }

  // The Strip along the bottom edge: a sidewalk, then the road, its lanes
  // split by a dashed line, glowing with the casinos' neon (cars drive along
  // it in scenery.ts).
  const bottom = h - Math.round(BLEED / PX);
  const roadTop = bottom - (p.wide ? 13 : 11);
  p.notes.ground = new Array<number>(w).fill(roadTop);
  for (let i = windows.length - 1; i >= 0; i--) if (windows[i]!.y >= roadTop - 2) windows.splice(i, 1);
  const WALK = hex("#2a2236");
  const CURB = hex("#4a3e5c");
  const ROAD = hexes(["#120e18", "#17121f"]);
  const LINE = hex("#b8902c");
  const GLOW = hexes(["#ff4f9d", "#36e2ff", "#ffd166"]);
  const mid = roadTop + Math.round((bottom - roadTop) / 2);
  for (let x = 0; x < w; x++) {
    p.put(x, roadTop - 2, WALK);
    p.put(x, roadTop - 1, CURB);
    for (let y = roadTop; y < h; y++) p.put(x, y, ROAD[dither(x, y) < 0.5 ? 0 : 1]!);
    if (x % 8 < 4) p.put(x, mid, LINE);
  }
  // Neon reflected in the road, in soft patches.
  for (let i = 0; i < w / 6; i++) {
    const c = GLOW[rng.int(GLOW.length)]!;
    const x0 = rng.int(w);
    const y0 = roadTop + 1 + rng.int(Math.max(1, bottom - roadTop - 2));
    for (let k = 0; k < 6; k++) p.mix(x0 + k, y0, c, 0.12 + 0.1 * Math.sin((k / 5) * Math.PI));
  }

  // Stars all the way down to the rooftops, fading as they near the city's glow.
  const STARS = hexes(["#ffffff", "#ffe9b0"]);
  const starCount = Math.floor((w * h * 0.8) / 160);
  for (let i = 0; i < starCount; i++) {
    const x = rng.int(w);
    const roof = skyline[x]! - 2;
    const y = rng.int(h);
    if (y >= roof) continue;
    const fade = 1 - 0.85 * (y / roof) ** 1.6;
    const c = STARS[rng.int(STARS.length)]!;
    const faint = rng.next() < 0.6;
    p.put(x, y, dim(c, (faint ? 0.55 : 1) * fade));
    if (!faint && fade > 0.6 && rng.next() < 0.12) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) p.put(x + dx, y + dy, dim(c, 0.5 * fade));
    }
  }

  // A casino sign: the four suits in a box ringed with bulbs.
  if (p.wide) {
    // About a quarter of the screen wide, at most twice the art size.
    const scale = Math.max(1, Math.min(2, Math.floor((w * 0.26) / 51)));
    const cell = 9 * scale;
    const gap = 3 * scale;
    const bw = cell * 4 + gap * 5;
    const bh = cell + gap * 2 + 2;
    const x0 = Math.round(w * 0.84 - bw / 2);
    const y0 = Math.round(h * 0.3 - bh / 2);
    const BOX = hex("#1a0a14");
    const EDGE = hex("#b8862b");
    for (let y = -2; y < bh + 2; y++) for (let x = -2; x < bw + 2; x++) {
      const edge = y < 0 || x < 0 || y >= bh || x >= bw;
      p.put(x0 + x, y0 + y, edge ? EDGE : BOX);
    }
    const BULBS = hexes(["#fff1c1", "#ffd166"]);
    // Clockwise around the sign, so lights can chase around it (scenery.ts).
    const bulbs: [number, number][] = [];
    for (let x = 0; x < bw; x += 3) bulbs.push([x0 + x, y0 - 4]);
    for (let y = 0; y < bh; y += 3) bulbs.push([x0 + bw + 3, y0 + y]);
    for (let x = bw - 1 - ((bw - 1) % 3); x >= 0; x -= 3) bulbs.push([x0 + x, y0 + bh + 3]);
    for (let y = bh - 1 - ((bh - 1) % 3); y >= 0; y -= 3) bulbs.push([x0 - 4, y0 + y]);
    bulbs.forEach(([x, y], i) => p.put(x, y, BULBS[i % 2]!));
    p.notes.bulbs = bulbs;
    // A post down to the skyline.
    for (let y = y0 + bh + 5; y < h; y++) { p.put(Math.round(w * 0.84) - 1, y, hex("#120e1e")); p.put(Math.round(w * 0.84), y, hex("#120e1e")); }
    const INK = { s: hex("#36e2ff"), h: hex("#ff4f6d"), d: hex("#ff4f6d"), c: hex("#36e2ff") };
    (["s", "h", "d", "c"] as const).forEach((suit, i) => {
      SUIT_SHAPES[suit].forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === ".") return;
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
          p.put(x0 + gap + i * (cell + gap) + x * scale + sx, y0 + gap + 1 + y * scale + sy, INK[suit]);
        }
      }));
    });
  }
}

/** A snowy pine: rows of branches that step in, snow on the tips, a stub of trunk. */
function pine(p: Paint, cx: number, base: number, tall: number, green: RGB, snow: RGB, trunk: RGB): void {
  p.put(cx, base - 1, trunk);
  for (let i = 0; i < tall - 1; i++) {
    const y = base - 2 - i;
    const left = tall - 1 - i;
    const half = Math.floor(left * 0.42) + (left % 3 === 0 ? 1 : 0);
    for (let dx = -half; dx <= half; dx++) p.put(cx + dx, y, green);
    // Snow sits on the tips of each layer.
    if (left % 3 === 0 && half > 0) { p.put(cx - half, y, snow); p.put(cx + half, y, snow); }
  }
  p.put(cx, base - tall, snow);
}

function christmas(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#030714", "#060f26", "#0b1a3a", "#13264c"]));
  const bottom = h - Math.round(BLEED / PX);
  const snowTop = bottom - (p.wide ? 9 : 7);

  // Pale snowy hills in the distance, with pines along them.
  const hills = new Array<number>(w);
  const HILL = hexes(["#2a3e66", "#314873"]);
  const CREST = hex("#9ab4d8");
  for (let x = 0; x < w; x++) {
    const y = Math.round(snowTop - (p.wide ? 20 : 13) - 6 * Math.sin(x * 0.035 + 1) - 3 * Math.sin(x * 0.11));
    hills[x] = y;
    for (let yy = y; yy < snowTop; yy++) p.put(x, yy, yy === y ? CREST : HILL[dither(x, yy) < 0.5 ? 0 : 1]!);
  }
  p.notes.skyline = hills;
  for (let x = rng.int(5); x < w; x += 3 + rng.int(6)) {
    pine(p, x, hills[x]! + 3 + rng.int(3), 5 + rng.int(p.wide ? 6 : 4), hex("#13243c"), hex("#7a94bc"), hex("#13243c"));
  }

  // Stars down to the hills, fading as they get close.
  const STARS = hexes(["#ffffff", "#cfe3ff", "#ffe9b0"]);
  for (let i = 0; i < Math.floor((w * h) / 180); i++) {
    const x = rng.int(w);
    const y = rng.int(h);
    const floor = hills[x]! - 8;
    if (y >= floor) continue;
    const fade = 1 - 0.8 * (y / floor) ** 1.6;
    p.put(x, y, dim(STARS[rng.int(STARS.length)]!, (rng.next() < 0.6 ? 0.55 : 1) * fade));
  }

  // A big decorated tree in the open space above the side panel.
  const lights: NonNullable<Notes["lights"]> = [];
  if (p.wide) {
    const cx = Math.round(w * 0.84);
    const topY = Math.round(h * 0.13);
    const tall = snowTop - topY;
    const most = Math.round(Math.min(w * 0.11, tall * 0.38));
    const GREEN = hexes(["#0a341c", "#0f4626", "#17602f", "#22783a"]);
    const halfAt = (y: number) => {
      const t = (y - topY) / tall;
      const tier = (t * 6) % 1;
      return Math.round(most * (0.12 + 0.88 * t) * (0.62 + 0.38 * tier));
    };
    for (let y = topY + 4; y < snowTop - 3; y++) {
      const half = halfAt(y);
      for (let dx = -half; dx <= half; dx++) {
        // Lit from the upper left, darker at the edges.
        const light = 1.6 - (dx + half) / (half + 1) + dither(cx + dx, y) * 0.9 - (Math.abs(dx) > half - 2 ? 0.8 : 0);
        p.put(cx + dx, y, GREEN[Math.max(0, Math.min(3, Math.floor(light * 1.4)))]!);
      }
      // Snow along the bottom edge of each tier.
      if (halfAt(y + 1) < half - 2) for (let dx = -half; dx <= half; dx += 2) p.put(cx + dx, y, hex("#e8f0ff"));
    }
    for (let y = snowTop - 3; y < snowTop; y++) for (let dx = -2; dx <= 2; dx++) p.put(cx + dx, y, hex("#4a2c1a"));
    // A gold garland sweeping across, tier by tier.
    for (let k = 0; k < 6; k++) {
      const y0 = topY + Math.round(tall * (0.12 + k * 0.14));
      const half = halfAt(y0 + 6);
      for (let dx = -half + 1; dx < half; dx += 2) p.put(cx + dx, y0 + Math.round(((dx + half) / (half * 2)) * 7), hex("#ffd166"));
    }
    // Ornaments and lights (they twinkle in scenery.ts).
    const BAUBLES = hexes(["#ff3b3b", "#ffd166", "#4fa3ff", "#e8e8ff", "#ff8ad8", "#3bd16f"]);
    for (let i = 0; i < Math.round(tall * most * 0.04); i++) {
      const y = topY + 6 + rng.int(tall - 10);
      const half = halfAt(y) - 2;
      if (half < 1) continue;
      const x = cx - half + rng.int(half * 2 + 1);
      const c = BAUBLES[rng.int(BAUBLES.length)]!;
      p.put(x, y, c);
      lights.push({ x, y, c });
    }
    // The star on top.
    const STAR = [
      "...Y...",
      "...Y...",
      "YYYYYYY",
      ".YYYYY.",
      "..YYY..",
      ".YY.YY.",
      "YY...YY",
    ];
    sprite(p, STAR, cx - 3, topY - 3, hex("#ffd166"));
    p.put(cx, topY, hex("#fff6c8"));
    p.notes.treeTop = [cx, topY];
  }
  p.notes.lights = lights;

  // The village along the bottom: little houses with snowy roofs, warm
  // windows and string lights along the eaves, with pines in between.
  const WALLS = hexes(["#6a2a2a", "#3a4a6e", "#7a5430", "#2a5040", "#5a3a62"]);
  const ROOF = hexes(["#2a1418", "#1e2234"]);
  const SNOW = hexes(["#f4f8ff", "#d6e2f4"]);
  const WIN = hexes(["#ffd166", "#ffb347"]);
  const bulbs: [number, number][] = [];
  const chimneys: [number, number][] = [];
  for (let x = rng.int(4); x < w; ) {
    if (rng.next() < 0.3) {
      pine(p, x + 3, snowTop + 1, 7 + rng.int(p.wide ? 6 : 4), hex("#0f3a22"), SNOW[0]!, hex("#3a2414"));
      x += 8;
      continue;
    }
    const bw = 10 + rng.int(p.wide ? 8 : 6);
    const wh = 5 + rng.int(p.wide ? 4 : 3);
    const top = snowTop - wh;
    const wall = WALLS[rng.int(WALLS.length)]!;
    for (let y = top; y < snowTop; y++) for (let dx = 0; dx < bw; dx++) p.put(x + dx, y, wall);
    // A door in the middle, windows either side.
    const door = x + (bw >> 1) - 1;
    for (let y = snowTop - 3; y < snowTop; y++) { p.put(door, y, hex("#2a1810")); p.put(door + 1, y, hex("#2a1810")); }
    for (let dx = 2; dx < bw - 2; dx += 4) {
      if (Math.abs(x + dx - door) < 3) continue;
      const c = WIN[rng.int(WIN.length)]!;
      for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) p.put(x + dx + ox, top + 2 + oy, c);
    }
    // A pitched roof, overhanging, snow along its slopes and ridge.
    const roof = ROOF[rng.int(ROOF.length)]!;
    let row = 0;
    for (let inset = -1; inset * 2 < bw - 1; inset += 2, row++) {
      const y = top - 1 - row;
      for (let dx = inset; dx < bw - inset; dx++) p.put(x + dx, y, roof);
      p.put(x + inset, y, SNOW[0]!);
      p.put(x + bw - 1 - inset, y, SNOW[0]!);
    }
    for (let dx = 0; dx < bw; dx++) {
      const y = top - row;
      const inset = row * 2 - 1;
      if (dx >= inset && dx < bw - inset) p.put(x + dx, y, SNOW[1]!);
    }
    // String lights along the eave.
    for (let dx = 0; dx < bw; dx += 2) bulbs.push([x + dx, top]);
    // Some have a chimney.
    if (rng.next() < 0.6) {
      const chx = x + Math.round(bw * 0.72);
      const chTop = top - row - 1;
      for (let y = chTop; y < top - 1; y++) { p.put(chx, y, hex("#5a2a22")); p.put(chx + 1, y, hex("#5a2a22")); }
      p.put(chx, chTop - 1, SNOW[0]!); p.put(chx + 1, chTop - 1, SNOW[0]!);
      chimneys.push([chx, chTop - 2]);
    }
    x += bw + 2 + rng.int(3);
  }
  bulbs.forEach(([x, y], i) => p.put(x, y, hexes(["#ff3b3b", "#3bd16f", "#ffd166", "#4fa3ff"])[i % 4]!));
  p.notes.bulbs = bulbs;
  p.notes.chimneys = chimneys;

  // Snow on the ground, with soft drifts, moonlit (a little blue, not glaring).
  const GROUND = hexes(["#d4deee", "#b6c6de"]);
  const ground = new Array<number>(w).fill(snowTop);
  for (let x = 0; x < w; x++) {
    const bump = Math.round(Math.sin(x * 0.21) + Math.sin(x * 0.07 + 2));
    const y0 = snowTop - (bump > 0 ? 1 : 0);
    ground[x] = y0;
    for (let y = y0; y < h; y++) p.put(x, y, GROUND[(y - y0 > 2 && dither(x, y) < 0.35) || y === y0 + 1 ? 1 : 0]!);
  }
  p.notes.ground = ground;
}

function ocean(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#0b3a58", "#072c46", "#041d32", "#02111e"]));

  // Light rays slanting down from the surface.
  const RAY = hex("#0e4566");
  for (let i = 0; i < (p.wide ? 6 : 3); i++) {
    const x0 = rng.int(w) - w * 0.1;
    const width = 3 + rng.int(6);
    const slope = 0.35;
    for (let y = 0; y < h * 0.7; y++) {
      const fade = 1 - y / (h * 0.7);
      for (let dx = 0; dx < width; dx++) {
        const x = Math.round(x0 + dx + y * slope);
        if (dither(x, y) < fade * 0.6) p.put(x, y, RAY);
      }
    }
  }
  // Specks drifting in the water.
  stars(p, 200, hexes(["#3f7f9f", "#2f6a88"]));

  // A thin sandy floor right along the bottom edge, so the reef shows below
  // the table and the buttons instead of behind them.
  const SAND = hexes(["#2e2618", "#3d3220", "#4a3d28"]);
  const bottom = h - Math.round(BLEED / PX);
  const sand = p.wide ? 5 : 3;
  const floorY = (x: number) => Math.round(bottom - sand + Math.sin(x * 0.07) + Math.sin(x * 0.023) * 1.5);
  p.notes.ground = Array.from({ length: w }, (_, x) => floorY(x));
  for (let x = 0; x < w; x++) {
    const top = floorY(x);
    for (let y = top; y < h; y++) {
      const t = ((y - top) / Math.max(1, bottom - top)) * (SAND.length - 1);
      p.put(x, y, SAND[SAND.length - 1 - Math.min(SAND.length - 1, Math.floor(t + dither(x, y)))]!);
    }
  }
  // A coral reef along the floor (seaweed sways and fish swim in scenery.ts).
  reef(p, floorY);
}

/** Coral of a few kinds, packed along the sea floor: branches, brains, fans, tubes. */
function reef(p: Paint, floorY: (x: number) => number): void {
  const { w, h, rng } = p;
  // Bright, so it reads through the gaps between the buttons on a phone.
  const PINK = hexes(["#c43a74", "#ff6b9d", "#ffc2d8"]);
  const ORANGE = hexes(["#c2581c", "#ff9f1c", "#ffd08a"]);
  const PURPLE = hexes(["#6a48c0", "#9a7aff", "#d4c6ff"]);
  const TEAL = hexes(["#17907f", "#3fd0b8", "#a8fff0"]);
  const YELLOW = hexes(["#b8901c", "#ffd166", "#fff0b0"]);
  const RED = hexes(["#a8243a", "#ff4f6d", "#ffb0bc"]);
  const kinds = [PINK, ORANGE, PURPLE, TEAL, YELLOW, RED];
  const scale = p.wide ? 1.3 : 0.85;
  for (let x = rng.int(3); x < w; x += 4 + rng.int(7)) {
    const base = floorY(x) + 1;
    const c = kinds[rng.int(kinds.length)]!;
    const kind = rng.int(4);
    const size = Math.round((5 + rng.int(9)) * scale);
    if (kind === 0) {
      // Branching coral: a trunk that forks upward.
      const grow = (bx: number, by: number, ang: number, len: number, depth: number): void => {
        let gx = bx, gy = by;
        for (let k = 0; k < len; k++) {
          gx += Math.cos(ang); gy += Math.sin(ang);
          p.put(Math.round(gx), Math.round(gy), c[depth > 1 ? 1 : 2]!);
          p.put(Math.round(gx) + 1, Math.round(gy), c[0]!);
        }
        p.put(Math.round(gx), Math.round(gy) - 1, c[2]!);
        if (depth > 0) {
          grow(gx, gy, ang - 0.5 - rng.next() * 0.3, len * 0.7, depth - 1);
          grow(gx, gy, ang + 0.5 + rng.next() * 0.3, len * 0.7, depth - 1);
        }
      };
      grow(x, base, -Math.PI / 2, size * 0.5, 2);
    } else if (kind === 1) {
      // Brain coral: a dome with wavy grooves.
      const r = Math.max(3, Math.round(size * 0.5));
      for (let y = -r; y <= 0; y++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + y * y > r * r) continue;
        const groove = Math.sin(dx * 1.3 + Math.sin(y * 1.1) * 2) > 0.5;
        p.put(x + dx, base + y, groove ? c[0]! : c[(-y > r * 0.6 ? 2 : 1)]!);
      }
    } else if (kind === 2) {
      // A sea fan: a flat lattice spreading from a short stem.
      const r = size;
      for (let y = 0; y < 3; y++) p.put(x, base - y, c[0]!);
      for (let y = 3; y < r; y++) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - (y - r) * (y - r))) * 0.7);
        for (let dx = -half; dx <= half; dx++) {
          if ((dx + y) % 3 === 0 || (dx - y) % 3 === 0 || Math.abs(dx) === half) p.put(x + dx, base - y, c[(y + dx) % 4 === 0 ? 2 : 1]!);
        }
      }
    } else {
      // Tube coral: a cluster of open pipes.
      for (let k = 0; k < 3 + rng.int(3); k++) {
        const tx = x + k * 2 - 2;
        const tall = Math.max(2, Math.round(size * (0.4 + rng.next() * 0.6)));
        for (let y = 0; y < tall; y++) p.put(tx, base - y, c[1]!);
        p.put(tx, base - tall, c[2]!);
      }
    }
  }
  // Sand ripples in front of the reef.
  for (let x = 0; x < w; x++) if ((x * 7) % 11 === 0) p.put(x, Math.min(h - 1, floorY(x) + 2 + ((x >> 2) % 2)), hex("#5a4a30"));
}

function graveyard(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#07050c", "#0e0818", "#170c24", "#21102c"]));
  stars(p, 170, hexes(["#ffffff", "#d9c8ff"]), Math.round(h * 0.6));

  // A big full moon with a soft glow, and bats.
  if (p.wide) {
    const mx = Math.round(w * 0.84);
    const my = Math.round(h * 0.28);
    const r = Math.max(10, Math.round(Math.min(w, h) * 0.13));
    const GLOW = hex("#2a1d3c");
    for (let y = -r * 2; y <= r * 2; y++) {
      for (let x = -r * 2; x <= r * 2; x++) {
        const d = Math.hypot(x, y) / r;
        if (d > 1 && d < 2 && dither(mx + x, my + y) < (2 - d) * 0.7) p.put(mx + x, my + y, GLOW);
      }
    }
    ball(p, mx, my, r, hexes(["#b8b090", "#d8d2b0", "#efe9cc", "#fbf7e4"]), 0.75);
    const CRATER = hex("#c9c19f");
    for (const [cx, cy, cr] of [[-0.3, -0.2, 0.18], [0.25, 0.2, 0.22], [0.1, -0.45, 0.1], [-0.35, 0.4, 0.12]] as const) {
      const rr = Math.max(1, Math.round(r * cr));
      for (let y = -rr; y <= rr; y++) for (let x = -rr; x <= rr; x++) if (x * x + y * y <= rr * rr) p.put(mx + Math.round(cx * r) + x, my + Math.round(cy * r) + y, CRATER);
    }
    const BAT = ["X.....X", "XX.X.XX", ".XXXXX.", "..X.X.."];
    const BLACK = hex("#040208");
    for (const [bx, by] of [[-1.6, -0.6], [-1.1, 0.9], [1.4, -1.2], [-2.4, 0.2], [0.6, 1.6]] as const) {
      sprite(p, BAT, Math.round(mx + bx * r), Math.round(my + by * r), BLACK);
    }
  }

  // Fog drifting low.
  const FOG = hex("#241b33");
  for (let y = Math.round(h * 0.72); y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = 0.5 + 0.5 * Math.sin(x * 0.05 + y * 0.3) * Math.sin(x * 0.013 - y * 0.08);
      if (v * 0.6 > dither(x, y)) p.put(x, y, FOG);
    }
  }

  // A hill of graves, and a bare tree.
  const HILL = hex("#0a0612");
  const STONE = hex("#1f1a2c");
  const hillY = (x: number) => Math.round(h * 0.9 - Math.sin((x / w) * Math.PI) * h * 0.04 + Math.sin(x * 0.05) * 1.5);
  for (let x = 0; x < w; x++) for (let y = hillY(x); y < h; y++) p.put(x, y, HILL);
  for (let x = 4 + rng.int(8); x < w - 6; x += 10 + rng.int(p.wide ? 18 : 10)) {
    const sw = 4 + rng.int(2);
    const sh = 5 + rng.int(4);
    const base = hillY(x + (sw >> 1)) + 1;
    (p.notes.graves ??= []).push([x + (sw >> 1), base - sh]);
    const cross = rng.next() < 0.3;
    if (cross) {
      for (let y = 0; y < sh + 2; y++) p.put(x + 2, base - y, STONE);
      for (let dx = 0; dx < 5; dx++) p.put(x + dx, base - sh + 1, STONE);
    } else {
      for (let y = 0; y < sh; y++) for (let dx = 0; dx < sw; dx++) {
        // Rounded top.
        if (y === sh - 1 && (dx === 0 || dx === sw - 1)) continue;
        p.put(x + dx, base - y, STONE);
      }
    }
  }
  if (p.wide) {
    // Trunk and a few crooked branches, from the left edge of the hill.
    const tx = Math.round(w * 0.07);
    const ty = hillY(tx);
    const tall = Math.round(h * 0.3);
    for (let k = 0; k < tall; k++) {
      const x = tx + Math.round(Math.sin(k * 0.08) * 1.5);
      p.put(x, ty - k, HILL);
      if (k < tall * 0.4) p.put(x + 1, ty - k, HILL);
    }
    for (const [at, dir, len] of [[0.5, 1, 0.35], [0.65, -1, 0.3], [0.8, 1, 0.25], [0.9, -1, 0.15]] as const) {
      let x = tx;
      let y = ty - Math.round(tall * at);
      for (let k = 0; k < tall * len; k++) {
        x += dir;
        if (k % 3 === 0) y--;
        p.put(x, y, HILL);
      }
    }
  }
}


/** A little ghost, also used drifting over the Haunted table (see app.ts). */
export const GHOST = [
  "...XXX...",
  ".XXXXXXX.",
  "XXXXXXXXX",
  "XXEEXEEXX",
  "XXEEXEEXX",
  "XXXXXXXXX",
  "XXXXOXXXX",
  "XXXXXXXXX",
  "XXXXXXXXX",
  "X.XX.XX.X",
];
export const GHOST_PALETTE = { X: "#d8def5", E: "#120a1c", O: "#120a1c" };
const GHOST_COLORS = { X: hex(GHOST_PALETTE.X), E: hex(GHOST_PALETTE.E), O: hex(GHOST_PALETTE.O) };
const HAND = [
  "X.X.X..",
  "X.X.X..",
  "XXXXX.X",
  "XXXXXXX",
  ".XXXXX.",
  ".XXXX..",
  ".XXXX..",
  ".SSSS..",
  ".S.SS..",
];

/** The graveyard, then its residents: ghosts, eyes in the dark, and ghouls clawing out of the ground. */
function haunted(p: Paint): void {
  graveyard(p);
  const { w, h, rng } = p;
  const hillY = (x: number) => Math.round(h * 0.9 - Math.sin((x / w) * Math.PI) * h * 0.04 + Math.sin(x * 0.05) * 1.5);
  // Ghoul hands reaching up out of the hill.
  const SKIN = { X: hex("#6f9a52"), S: hex("#3a3046") };
  for (let i = 0, x = 6 + rng.int(10); x < w - 8; i++, x += 22 + rng.int(p.wide ? 40 : 24)) {
    sprite2(p, HAND, x, hillY(x + 3) - HAND.length + 2 + rng.int(2), SKIN);
    // Dirt kicked up around the wrist.
    for (let k = 0; k < 5; k++) p.put(x + rng.int(9) - 1, hillY(x + 3) + rng.int(2), hex("#1e1426"));
  }
  // Pairs of glowing eyes, low in the dark.
  const EYES = hexes(["#ff3b3b", "#9dff8a", "#ffd166"]);
  for (let i = 0; i < (p.wide ? 7 : 4); i++) {
    const x = 4 + rng.int(w - 8);
    const y = hillY(x) + 3 + rng.int(Math.max(2, h - hillY(x) - 5));
    const c = EYES[rng.int(EYES.length)]!;
    p.put(x, y, c);
    p.put(x + 3, y, c);
    (p.notes.eyes ??= []).push({ x, y, back: hex("#0a0612") });
  }
  // Ghosts drifting in the sky (see-through), and one over the graves.
  const spots: [number, number][] = p.wide
    ? [[0.74, 0.16], [0.93, 0.4], [0.62, 0.32], [0.05, 0.12], [0.45, 0.07]]
    : [[0.82, 0.02], [0.08, 0.86]];
  spots.forEach(([gx, gy], i) => sprite2(p, GHOST, Math.round(w * gx), Math.round(h * gy), GHOST_COLORS, 0.45 + (i % 2) * 0.2, i % 2 ? 1 : 2));
}

function jungle(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#03100b", "#051a12", "#082318", "#0b2a1c"]));
  stars(p, 180, hexes(["#ffffff", "#d4ffb0"]), Math.round(h * 0.4));
  if (p.wide) ball(p, Math.round(w * 0.84), Math.round(h * 0.22), Math.max(8, Math.round(Math.min(w, h) * 0.09)), hexes(["#bdb880", "#e0daa4", "#f7f2c8"]), 0.7);

  // Tree line far off, then nearer bushes at the bottom.
  for (const [shade, base, size] of [["#06180f", 0.72, 0.1], ["#041209", 0.86, 0.08]] as const) {
    const c = hex(shade);
    for (let x = -4; x < w + 4; x += 3 + rng.int(5)) {
      const r = Math.round(h * size * (0.5 + rng.next() * 0.6));
      const cy = Math.round(h * base) + rng.int(4);
      for (let y = -r; y <= r; y++) for (let dx = -r; dx <= r; dx++) if (dx * dx + y * y <= r * r) p.put(x + dx, cy + y, c);
      for (let y = cy; y < h; y++) for (let dx = -r; dx <= r; dx++) p.put(x + dx, y, c);
    }
  }

  // Fronds reaching in from the top corners, and vines hanging between.
  const LEAF = hexes(["#0e3a20", "#145028", "#1b6a34"]);
  for (const side of [1, -1]) {
    const ox = side > 0 ? -2 : w + 1;
    for (let f = 0; f < 3; f++) {
      const ang = 0.35 + f * 0.35;
      const len = Math.round(Math.min(w, h) * (0.32 - f * 0.05));
      const c = LEAF[f % LEAF.length]!;
      for (let d = 0; d < len; d++) {
        const t = d / len;
        const x = Math.round(ox + side * Math.cos(ang) * d);
        const y = Math.round(-2 + Math.sin(ang) * d + t * t * len * 0.35);
        p.put(x, y, c);
        if (d % 2 === 0 && d > 3) {
          // Leaflets on both sides of the spine, shorter toward the tip.
          const leaf = Math.round((1 - t) * 7) + 2;
          for (let k = 1; k <= leaf; k++) {
            p.put(x + side * Math.round(k * 0.4), y - k, c);
            p.put(x - side * Math.round(k * 0.2), y + k, c);
          }
        }
      }
    }
  }
  for (let i = 0; i < (p.wide ? 9 : 4); i++) {
    const x0 = Math.round(w * (0.15 + rng.next() * 0.7));
    const len = Math.round(h * (0.05 + rng.next() * 0.15));
    for (let y = 0; y < len; y++) {
      const x = x0 + Math.round(Math.sin(y * 0.2) * 1.2);
      p.put(x, y, LEAF[0]!);
      if (y % 4 === 2) { p.put(x + 1, y, LEAF[1]!); p.put(x - 1, y + 1, LEAF[1]!); }
    }
  }

  // Tiki torches at the edges.
  const POLE = hex("#4a3018");
  const BAND = hex("#2a1a0c");
  for (const tx of [Math.round(w * 0.04), Math.round(w * 0.96) - 2]) {
    const top = Math.round(h * 0.74);
    for (let y = top; y < h; y++) for (let dx = 0; dx < 3; dx++) p.put(tx + dx, y, (y - top) % 9 === 3 ? BAND : POLE);
    for (let dx = -1; dx < 4; dx++) p.put(tx + dx, top, BAND);
    (p.notes.torches ??= []).push([tx + 1, top - 1]);
  }
}

function arctic(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#020814", "#04102a", "#081a3a", "#0c2446"]));
  stars(p, 120, hexes(["#ffffff", "#cfe3ff"]), Math.round(h * 0.7));

  // (The aurora ripples in scenery.ts.)

  // Jagged peaks lit from the left: white above the snow line, with a sunlit
  // face and a shadowed one, and streaks of snow down the gullies. Below the
  // snow line the rock stays dark, so the game's text reads over it. A phone
  // gets the back range only (the front one would sit behind the text).
  const ranges = [
    { base: 0.8, tall: 0.34, rock: ["#2c4466", "#1a2a44"], snow: ["#ffffff", "#e4eefc", "#a9bfdc"] },
    { base: 0.88, tall: 0.25, rock: ["#1c2e48", "#0f1a2e"], snow: ["#f4f8ff", "#d2e0f4", "#8ea6c8"] },
  ].slice(0, p.wide ? 2 : 1);
  for (const r of ranges) {
    const ROCK = hexes(r.rock);
    const SNOW = hexes(r.snow);
    const peaks: { x: number; y: number; slope: number }[] = [];
    for (let x = -24; x < w + 24; x += 16 + rng.int(24)) {
      peaks.push({ x, y: h * (r.base - r.tall * (0.35 + rng.next() * 0.65)), slope: 0.75 + rng.next() * 0.5 });
    }
    // A little jaggedness along every ridge, and a few gullies that carry
    // streaks of snow down below the snow line, two pixels wide.
    const jag = Array.from({ length: w }, () => rng.int(3));
    const gullies = new Array<number>(w + 1).fill(0);
    for (let x = 0; x < w; x++) {
      if (rng.next() < 0.05) gullies[x] = gullies[x + 1] = h * r.tall * (0.06 + rng.next() * 0.16);
    }
    for (let x = 0; x < w; x++) {
      let top = h;
      let owner = peaks[0]!;
      for (const pk of peaks) {
        const t = pk.y + Math.abs(x - pk.x) * pk.slope;
        if (t < top) { top = t; owner = pk; }
      }
      top = Math.round(top + (jag[x]! === 0 ? 1 : 0));
      const lit = x <= owner.x;
      // The snow line, ragged, with a few long streaks down the gullies.
      const line = h * (r.base - r.tall * 0.5) + Math.sin(x * 0.31 + owner.x) * 2 + Math.sin(x * 0.11) * 3;
      const gully = gullies[x]! * (lit ? 1 : 0.6);
      for (let y = Math.max(0, top); y < h; y++) {
        const d = y - top;
        if (y < line + gully || d < 2) {
          // Snow: brightest on the lit face, with a white ridge line on top.
          const c = d === 0 && lit ? SNOW[0]! : lit ? (dither(x, y) < 0.8 ? SNOW[0]! : SNOW[1]!) : d < 2 ? SNOW[1]! : SNOW[2]!;
          p.put(x, y, c);
        } else {
          // Rock, with a few faint snowy ledges across it.
          const ledge = (y + (x >> 1)) % 13 === 0 && dither(x, y) < 0.4 && y < line + h * r.tall * 0.25;
          p.put(x, y, ledge ? SNOW[2]! : ROCK[lit ? 0 : 1]!);
        }
      }
    }
  }

  // Snowdrifts along the bottom edge, in two layers: rolling crests, bright
  // where the light catches them and blue in the hollows. (Glints, blowing
  // snow and the odd penguin are in scenery.ts.)
  const bottom = h - Math.round(BLEED / PX);
  const deep = p.wide ? 9 : 6;
  const DRIFT = hexes(["#ffffff", "#dce8f6", "#b4c8e2", "#8aa4c8"]);
  const back = (x: number) => Math.round(bottom - deep - 2 + Math.sin(x * 0.045 + 1) * 2.5 + Math.sin(x * 0.11) * 1.2);
  const front = (x: number) => Math.round(bottom - deep + Math.sin(x * 0.06) * 2 + Math.sin(x * 0.017 + 2) * 2);
  p.notes.ground = Array.from({ length: w }, (_, x) => front(x));
  for (let x = 0; x < w; x++) {
    for (let y = back(x); y < h; y++) p.put(x, y, y === back(x) ? DRIFT[2]! : DRIFT[3]!);
    const top = front(x);
    // Facing the light (rising to the right) is bright; falling away is shaded.
    const facing = front(x + 1) - top <= 0;
    for (let y = top; y < h; y++) {
      const d = y - top;
      const c = d === 0 ? DRIFT[0]! : d < 3 ? (facing ? DRIFT[0]! : DRIFT[1]!) : dither(x, y) < 0.5 ? DRIFT[1]! : DRIFT[2]!;
      p.put(x, y, c);
    }
  }
}

function desert(p: Paint): void {
  const { w, h, rng } = p;
  const horizon = Math.round(h * (p.wide ? 0.66 : 0.8));
  gradient(p, hexes(["#1a0a2e", "#3a1240", "#7a2244", "#c4462e", "#f08a3a"]), 0, horizon);
  stars(p, 220, hexes(["#ffffff", "#ffe9b0"]), Math.round(horizon * 0.3));
  if (p.wide) {
    const r = Math.max(10, Math.round(Math.min(w, h) * 0.14));
    const SUN = hexes(["#ffb347", "#ffd166", "#ffe9a0"]);
    const sx = Math.round(w * 0.84);
    for (let y = -r; y <= 0; y++) for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      p.put(sx + x, horizon + y, SUN[Math.min(2, Math.floor(((-y) / r) * 2.5 + dither(x, y)))]!);
    }
  }
  // Flat-topped mesas: far ones dusky, near ones darker.
  for (const [shade, tall, gap] of [["#5a1e34", 0.16, 30], ["#3a1220", 0.11, 22]] as const) {
    const c = hex(shade);
    for (let x = -10 + rng.int(10); x < w; x += gap + rng.int(gap)) {
      const mw = 12 + rng.int(28);
      const top = horizon - Math.round(h * tall * (0.4 + rng.next() * 0.6));
      for (let dx = 0; dx < mw; dx++) {
        // Sloped sides, a flat top.
        const edge = Math.min(dx, mw - 1 - dx);
        const y0 = top + Math.max(0, 4 - edge) * 2;
        for (let y = y0; y < horizon; y++) p.put(x + dx, y, c);
      }
    }
  }
  gradient(p, hexes(["#3a1418", "#24100e", "#160a08"]), horizon, h);
  // Saguaro cacti standing on the sand.
  const CACTUS = hex("#0f0606");
  for (let x = 4 + rng.int(10); x < w - 6; x += 26 + rng.int(p.wide ? 60 : 30)) {
    const base = horizon + 3 + rng.int(Math.max(2, h - horizon - 4));
    const tall = Math.round(h * (0.06 + rng.next() * 0.1));
    for (let y = 0; y < tall; y++) for (let dx = 0; dx < 3; dx++) if (!(y === tall - 1 && dx !== 1)) p.put(x + dx, base - y, CACTUS);
    for (const [side, at, up] of [[-1, 0.4, 0.35], [1, 0.55, 0.3]] as const) {
      const ay = base - Math.round(tall * at);
      const ax = side < 0 ? x - 3 : x + 3;
      for (let dx = 0; dx < 3; dx++) { p.put(ax + dx, ay, CACTUS); p.put(ax + dx, ay - 1, CACTUS); }
      const armX = side < 0 ? ax : ax + 1;
      for (let y = 0; y < Math.round(tall * up); y++) { p.put(armX, ay - y, CACTUS); p.put(armX + 1, ay - y, CACTUS); }
    }
  }
}

function volcano(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#0a0204", "#160406", "#240806", "#3a0e06"]));
  // Ash clouds.
  const ASH = hexes(["#2a1414", "#3a1a16"]);
  for (let y = 0; y < h * 0.5; y++) for (let x = 0; x < w; x++) {
    const v = 0.5 + 0.5 * Math.sin(x * 0.04 + y * 0.09) * Math.sin(x * 0.017 - y * 0.05);
    if (v * (1 - y / (h * 0.5)) > 0.25 + dither(x, y) * 0.4) p.put(x, y, ASH[v > 0.7 ? 1 : 0]!);
  }
  stars(p, 400, hexes(["#ffb0a0"]), Math.round(h * 0.3));

  if (p.wide) {
    // The volcano, glowing at the top, lava running down.
    const cx = Math.round(w * 0.84);
    const peak = Math.round(h * 0.34);
    const base = Math.round(h * 0.78);
    const ROCK = hex("#160a08");
    const LIT = hex("#3a160c");
    const crater = 5;
    p.notes.crater = [cx, peak];
    for (let y = peak; y < h; y++) {
      const half = crater + (y - peak) * 1.1;
      for (let x = Math.round(cx - half); x <= cx + half; x++) p.put(x, y, x < cx - half + 2 || x > cx + half - 2 ? LIT : ROCK);
    }
    const LAVA = hexes(["#ff4f1f", "#ff8a2a", "#ffd166"]);
    for (const dir of [-1, 1, -0.4]) {
      let x = cx + dir * 2;
      for (let y = peak; y < base + 10; y++) {
        x += dir * 0.55 + Math.sin(y * 0.3) * 0.4;
        p.put(Math.round(x), y, LAVA[(y >> 2) % 2]!);
        p.put(Math.round(x) + 1, y, LAVA[0]!);
      }
    }
    // The eruption: a glow over the crater and blobs thrown up.
    const GLOW = hex("#5a1a0a");
    for (let y = -26; y < 0; y++) for (let x = -20; x <= 20; x++) {
      const d = Math.hypot(x, y * 1.3) / 24;
      if (d < 1 && dither(cx + x, peak + y) < (1 - d) * 0.6) p.mix(cx + x, peak + y, GLOW, 0.8);
    }
    for (let i = 0; i < 26; i++) {
      const a = -Math.PI / 2 + rand(rng, -0.7, 0.7);
      const d = rand(rng, 3, 22);
      const x = Math.round(cx + Math.cos(a) * d);
      const y = Math.round(peak + Math.sin(a) * d * 1.2);
      p.put(x, y, LAVA[rng.int(3)]!);
      if (rng.next() < 0.4) p.put(x + 1, y, LAVA[1]!);
    }
  }

  // Dark rock, then a river of lava along the bottom.
  const riverTop = (x: number) => Math.round(h * 0.92 + Math.sin(x * 0.06) * 1.5 + Math.sin(x * 0.019) * 2);
  for (let x = 0; x < w; x++) {
    const top = riverTop(x);
    for (let y = top - 6; y < top; y++) p.put(x, y, hex("#120606"));
    for (let y = top; y < h; y++) {
      const v = 0.5 + 0.5 * Math.sin(x * 0.13 + y * 0.5) * Math.sin(x * 0.05 - y * 0.2);
      p.put(x, y, v > 0.75 ? hex("#ffd166") : v > 0.35 + dither(x, y) * 0.2 ? hex("#ff8a2a") : v > 0.15 ? hex("#e0401a") : hex("#4a1408"));
    }
  }
}

function sakura(p: Paint): void {
  const { w, h, rng } = p;
  gradient(p, hexes(["#120a24", "#1e0f34", "#2e1442", "#46184a"]));
  stars(p, 160, hexes(["#ffffff", "#ffd8e8"]), Math.round(h * 0.5));
  if (p.wide) {
    // Mount Fuji, with the moon over it.
    ball(p, Math.round(w * 0.9), Math.round(h * 0.18), Math.max(7, Math.round(Math.min(w, h) * 0.08)), hexes(["#e0c8d4", "#f5e8ee", "#fff8fb"]), 0.7);
    const fx = Math.round(w * 0.8);
    const peak = Math.round(h * 0.4);
    const base = Math.round(h * 0.8);
    const BODY = hex("#2a1a40");
    const CAP = hex("#e8e0f0");
    for (let y = peak; y < h; y++) {
      const half = 6 + (y - peak) * 1.6 + ((y - peak) * (y - peak)) / (base - peak) * 0.6;
      for (let x = Math.round(fx - half); x <= fx + half; x++) {
        const capLine = peak + 10 + Math.round(Math.sin(x * 0.9) * 2);
        p.put(x, y, y < capLine ? CAP : BODY);
      }
    }
  }
  // Still water at the bottom, with the moon's light on it.
  const WATER = hexes(["#1a1036", "#22143e"]);
  const shore = Math.round(h * 0.92);
  for (let y = shore; y < h; y++) for (let x = 0; x < w; x++) p.put(x, y, WATER[(y + (x >> 3)) % 2]!);
  for (let y = shore + 1; y < h; y += 2) {
    const mx = Math.round(p.wide ? w * 0.9 : w * 0.5);
    const len = 3 + rng.int(8);
    for (let dx = -len; dx <= len; dx++) p.put(mx + dx + rng.int(3), y, hex("#5a3a6a"));
  }
  // Cherry branches reaching in from the top corners, heavy with blossom.
  const BARK = hex("#1a0a12");
  const BLOOM = hexes(["#e86a9a", "#ff8fb3", "#ffb8d0", "#ffe0ec"]);
  const branch = (x: number, y: number, ang: number, len: number, depth: number): void => {
    for (let d = 0; d < len; d++) {
      x += Math.cos(ang);
      y += Math.sin(ang);
      const thick = Math.max(1, Math.round((depth + 1) * 0.8));
      for (let k = 0; k < thick; k++) p.put(Math.round(x), Math.round(y) + k, BARK);
      if (depth < 2 && d > 3 && d % 3 === 0 && rng.next() < 0.6) {
        // A cluster of blossoms.
        const r = 2 + rng.int(3);
        for (let by = -r; by <= r; by++) for (let bx = -r; bx <= r; bx++) {
          if (bx * bx + by * by > r * r || rng.next() < 0.25) continue;
          p.put(Math.round(x) + bx, Math.round(y) + by, BLOOM[Math.min(3, Math.floor(rng.next() * 3 + (by < 0 ? 1 : 0)))]!);
        }
      }
      if (depth > 0 && d > 4 && rng.next() < 0.08) branch(x, y, ang + rand(rng, -0.9, 0.9), len * 0.5, depth - 1);
      ang += rand(rng, -0.12, 0.12);
    }
  };
  const reach = Math.min(w, h) * (p.wide ? 0.4 : 0.55);
  branch(-2, Math.round(h * 0.02), 0.35, reach, 3);
  branch(w + 1, Math.round(h * 0.06), Math.PI - 0.4, reach * 0.85, 3);
  // A few petals already drifting.
  for (let i = 0; i < Math.round((w * h) / 900); i++) p.put(rng.int(w), rng.int(h), BLOOM[1 + rng.int(3)]!);
}

function terminal(p: Paint): void {
  const { w, h } = p;
  // Black: the code rains down in scenery.ts.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.put(x, y, [0, 0, 0]);
}

/** A random number between a and b from the scene's own generator. */
function rand(rng: Rng, a: number, b: number): number {
  return a + rng.next() * (b - a);
}

const SCENES: Record<Theme, ((p: Paint) => void) | null> = { christmas, space, neon, vegas, ocean, haunted, jungle, arctic, desert, volcano, sakura, terminal, classic: null };

/**
 * The slow moving bits over the backdrop (their look and motion are in
 * style.css): stars, bubbles, snow, embers, petals, fireflies, ghosts.
 * `top` is how far down the screen they start; `secs` how long one lasts.
 */
const SPARKLES: Record<Theme, { count: number; top: number; secs?: [number, number]; sprite?: string }> = {
  christmas: { count: 26, top: 0.9, secs: [6, 11] },
  space: { count: 14, top: 1 },
  neon: { count: 10, top: 0.6 },
  vegas: { count: 10, top: 0.45 },
  ocean: { count: 0, top: 1 },
  haunted: { count: 7, top: 0.9, secs: [10, 16], sprite: pixelSVG(GHOST, GHOST_PALETTE, 4) },
  jungle: { count: 16, top: 1, secs: [3, 6] },
  arctic: { count: 28, top: 0.9, secs: [6, 11] },
  desert: { count: 8, top: 0.3 },
  volcano: { count: 18, top: 1, secs: [4, 7] },
  sakura: { count: 16, top: 0.8, secs: [7, 12] },
  terminal: { count: 14, top: 1, secs: [1.5, 3] },
  classic: { count: 0, top: 0 },
};

let theme: Theme = DEFAULT_THEME;
let redraw: (() => void) | null = null;

/** Switch the backdrop to a theme's scene. */
export function setBackdropTheme(t: Theme): void {
  theme = t;
  redraw?.();
}

/** The big set pieces (planet, sun, casino sign) are drawn on wide screens unless turned off (the link preview). */
let setPieces = true;
export function setBackdropSetPieces(on: boolean): void {
  setPieces = on;
  redraw?.();
}

export function paintSpace(canvas: HTMLCanvasElement, twinkleLayer: HTMLElement): void {
  layer = twinkleLayer;
  let last = "";
  const draw = () => {
    const w = Math.ceil((window.innerWidth + BLEED * 2) / PX);
    const h = Math.ceil((window.innerHeight + BLEED * 2) / PX);
    const key = `${theme}:${w}x${h}`;
    if (key === last) return;
    last = key;
    const scene = SCENES[theme];
    const rng = new Rng(20261115);
    const notes: Notes = {};
    if (scene) {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      scene({
        w, h, rng,
        wide: window.innerWidth >= 700 && setPieces,
        notes,
        put(x, y, c) {
          if (x < 0 || y < 0 || x >= w || y >= h) return;
          const i = (y * w + x) * 4;
          d[i] = c[0];
          d[i + 1] = c[1];
          d[i + 2] = c[2];
          d[i + 3] = 255;
        },
        mix(x, y, c, a) {
          if (x < 0 || y < 0 || x >= w || y >= h) return;
          const i = (y * w + x) * 4;
          for (let k = 0; k < 3; k++) d[i + k] = d[i + k]! * (1 - a) + c[k]! * a;
          d[i + 3] = 255;
        },
      });
      ctx.putImageData(img, 0, 0);
    }
    setMotionScene(theme, { w, h, wide: window.innerWidth >= 700, notes });

    // A few sparkles that move slowly (CSS, so reduced motion can stop them).
    const { count, top, secs = [4, 8], sprite: art } = SPARKLES[theme];
    const tw: HTMLElement[] = [];
    for (let i = 0; i < count; i++) {
      const s = document.createElement("i");
      s.style.left = `${(rng.next() * 100).toFixed(2)}%`;
      s.style.top = `${(rng.next() * 100 * top).toFixed(2)}%`;
      const secsLong = secs[0] + rng.next() * (secs[1] - secs[0]);
      s.style.animationDelay = `${(rng.next() * -secsLong).toFixed(2)}s`;
      s.style.animationDuration = `${secsLong.toFixed(2)}s`;
      if (art) s.innerHTML = art;
      tw.push(s);
    }
    twinkleLayer.replaceChildren(...tw);
  };
  redraw = draw;
  draw();
  window.addEventListener("resize", draw);
}

// ------------------------------------------------- the backdrop comes alive
// It answers the game (a pulse on bets and new cards, a flash and a gust of the
// theme's own moving bits on all-ins and wins) and leans as the phone tilts.

let layer: HTMLElement | null = null;
let beatTimer = 0;

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Motion switched off, or the device asks for less motion. */
const still = () => document.documentElement.classList.contains("is-still") || reduced();

/** React to the game: "small" for bets and new cards, "big" for all-ins and wins. */
export function backdropBeat(size: "small" | "big"): void {
  if (still() || typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("beat-small", "beat-big");
  void root.offsetWidth; // Restart the animation if one is already playing.
  root.classList.add(`beat-${size}`);
  motionBeat(size);
  clearTimeout(beatTimer);
  beatTimer = window.setTimeout(() => root.classList.remove("beat-small", "beat-big"), 1600);

  // A gust of the theme's moving bits: ghosts swoop, embers fly, petals blow.
  const { count, top, sprite: art } = SPARKLES[theme];
  if (!layer || count === 0) return;
  const n = size === "big" ? 12 : 4;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("i");
    s.className = "is-burst";
    s.style.left = `${(Math.random() * 96).toFixed(1)}%`;
    s.style.top = `${(Math.random() * 100 * Math.max(top, 0.6)).toFixed(1)}%`;
    s.style.animationDuration = `${size === "big" ? 1.8 : 1.3}s`;
    s.style.animationDelay = `${(i * 0.05).toFixed(2)}s`;
    if (art) s.innerHTML = art;
    layer.append(s);
    window.setTimeout(() => s.remove(), 2600);
  }
}

// Tilt: how far the phone leans from where it's been held lately, -1 to 1 each
// way. The resting point drifts toward the current angle, so a phone held at
// any angle settles back to the middle.
const tilt = { on: false, x: 0, y: 0, goalX: 0, goalY: 0, base: null as null | { x: number; y: number }, frame: 0 };
const LEAN = 18; // degrees for a full lean

function onOrient(e: DeviceOrientationEvent): void {
  if (e.beta === null || e.gamma === null) return;
  const angle = (screen.orientation?.angle ?? 0) % 360;
  // Left-right and front-back, whichever way the screen is turned.
  const [x, y] = angle === 90 ? [e.beta, -e.gamma] : angle === 270 || angle === -90 ? [-e.beta, e.gamma] : [e.gamma, e.beta];
  if (!tilt.base) tilt.base = { x, y };
  tilt.base.x += (x - tilt.base.x) * 0.01;
  tilt.base.y += (y - tilt.base.y) * 0.01;
  aim((x - tilt.base.x) / LEAN, (y - tilt.base.y) / LEAN);
}

function onPointer(e: PointerEvent): void {
  if (e.pointerType !== "mouse") return;
  aim((e.clientX / window.innerWidth - 0.5) * 1.2, (e.clientY / window.innerHeight - 0.5) * 1.2);
}

function aim(x: number, y: number): void {
  tilt.goalX = Math.max(-1, Math.min(1, x));
  tilt.goalY = Math.max(-1, Math.min(1, y));
  if (!tilt.frame) tilt.frame = requestAnimationFrame(glide);
}

function glide(): void {
  tilt.x += (tilt.goalX - tilt.x) * 0.12;
  tilt.y += (tilt.goalY - tilt.y) * 0.12;
  const root = document.documentElement.style;
  root.setProperty("--tilt-x", tilt.x.toFixed(3));
  root.setProperty("--tilt-y", tilt.y.toFixed(3));
  const moving = Math.abs(tilt.goalX - tilt.x) + Math.abs(tilt.goalY - tilt.y) > 0.002;
  tilt.frame = moving ? requestAnimationFrame(glide) : 0;
}

/** iPhones ask before sharing tilt, and only from a tap. */
export function tiltNeedsAsking(): boolean {
  const D = typeof DeviceOrientationEvent === "undefined" ? null : (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> });
  return typeof D?.requestPermission === "function";
}

/** Call from a tap. Resolves once the phone has said yes or no. */
export async function askForTilt(): Promise<void> {
  try {
    await (DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }).requestPermission();
  } catch {
    // Said no, or not from a tap: the backdrop just stays put.
  }
}

/** Turn tilting on or off. */
export function setTilt(on: boolean): void {
  on = on && !reduced();
  if (on === tilt.on || typeof window === "undefined") return;
  tilt.on = on;
  if (on) {
    window.addEventListener("deviceorientation", onOrient);
    window.addEventListener("pointermove", onPointer);
  } else {
    window.removeEventListener("deviceorientation", onOrient);
    window.removeEventListener("pointermove", onPointer);
    tilt.base = null;
    aim(0, 0);
  }
}
