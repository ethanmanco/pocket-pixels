// Table overlap check: draws the table at many screen sizes, with 2 to 7
// players, every seat's turn, every dealer position, big bets, long names and
// showdowns, and measures that nothing covers anything else.
//   node scripts/overlap-check.mjs [screenshot folder]
import puppeteer from "puppeteer-core";
import { createServer } from "vite";

const shots = process.argv[2];
const server = await createServer({ logLevel: "error", server: { port: 5391, strictPort: false } });
await server.listen();
const url = `${server.resolvedUrls.local[0]}?fast&seed=7`;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});

// [width, height, status bar height when running from an iPhone's home screen]
const sizes = [
  [320, 568], [360, 640], [360, 740], [375, 553], [375, 667], [375, 667, 20], [390, 664], [393, 700], [390, 844, 47],
  [393, 852, 59], [402, 874, 62], [412, 839], [430, 739], [440, 956, 62], [768, 1024], [899, 700],
  [900, 560], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1300],
];

let failed = 0;
const check = async ([w, h, inset]) => {
  const out = [];
  const page = await browser.newPage();
  const mobile = w < 800;
  await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  page.on("pageerror", (e) => { failed++; out.push(`   page error: ${e.message}`); });
  await page.goto(url, { waitUntil: "networkidle0" });
  await page.evaluate(async (inset) => {
    if (inset) {
      document.documentElement.classList.add("is-app", "is-ios-app");
      document.documentElement.style.setProperty("--inset-top", `${inset}px`, "important");
      document.documentElement.style.setProperty("--inset-bottom", `${inset > 20 ? 34 : 0}px`, "important");
    }
    const { TableApp } = await import("/src/ui/app.ts");
    document.querySelectorAll(".space, .twinkles").forEach((e) => e.remove());
    const old = document.getElementById("app");
    const root = document.createElement("div");
    root.id = "app";
    old.replaceWith(root);
    const roster = [1, 2, 3, 4, 5, 6].map(() => ({ name: "Bot", personality: "steady", avatar: "rook" }));
    window.app = new TableApp(root, { kind: "local", roster });
    await document.fonts.ready;
  }, inset ?? 0);
  await new Promise((r) => setTimeout(r, 300));

  const result = await page.evaluate(() => {
    const app = window.app;
    const problems = new Map();
    const note = (what, where, px) => {
      const p = problems.get(what) ?? { count: 0, worst: 0, where };
      p.count++;
      if (px > p.worst) { p.worst = px; p.where = where; }
      problems.set(what, p);
    };
    const card = (rank, suit) => ({ rank, suit });
    const board = [card(10, "h"), card(12, "s"), card(4, "d"), card(14, "c"), card(8, "h")];
    const NAMES = {
      plain: ["You", "Pebble", "Juniper", "Blaze", "Rook", "Moss", "Nova"],
      long: ["Maximilian12", "Bartholomew1", "WWWWWWWWWWWW", "Alexandria99", "Christopher4", "Wolfgang1234", "Persephone12"],
    };
    const make = ({ n, turn, dealer, scene }) => {
      const long = scene === "long";
      const show = scene === "showdown";
      const amount = scene === "pre" ? 10 : long ? 12345 : 975;
      const seats = Array.from({ length: n }, (_, i) => ({
        id: i, name: NAMES[long ? "long" : "plain"][i], personality: "steady", stack: long ? 23456 : 1030,
        streetBet: show ? 0 : amount, committed: amount + (scene === "pre" ? 0 : 140),
        status: scene === "folds" && i % 2 === 1 ? "folded" : "active",
        lastAction: { kind: ["raise", "call", "sb", "bb", "check", "call", "raise"][i] },
        cardCount: 2, hole: i === 0 || show ? [card(14, "s"), card(10, "c")] : [],
      }));
      const won = seats.map((_, i) => (i === 1 ? 5000 : 0));
      app.view = {
        me: 0, seats, smallBlind: 5, bigBlind: 10,
        hand: {
          number: 12, street: show ? "complete" : "river", board, dealer, toAct: show ? null : turn, currentBet: amount,
          result: show
            ? { showdown: true, won, hands: {}, pots: [{ amount: 5000, winners: [1], shares: [5000], hand: { cards: board }, handText: "A straight" }] }
            : null,
        },
        legal: turn === 0 && !show
          ? { canCheck: false, toCall: 40, canRaise: true, isBet: false, minRaiseTo: amount + 40, maxRaiseTo: amount + seats[0].stack }
          : null,
      };
      app.avatars = ["you", "pebble", "juniper", "blaze", "rook", "moss", "nova"];
      app.bets = seats.map((s) => s.streetBet);
      app.drawnBets = [...app.bets];
      app.shownBoard = 5;
      app.animating = false;
      app.holdReveal = false;
      app.pendingWin = show ? won : null;
      if (app.view.legal) app.raiseTo = app.choices(app.view.legal)[0].to;
      app.message = "Blaze raises to 975.";
      app.render();
    };
    window.make = make;
    const union = (els) => {
      const b = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
      if (!b.length) return null;
      return {
        left: Math.min(...b.map((r) => r.left)), right: Math.max(...b.map((r) => r.right)),
        top: Math.min(...b.map((r) => r.top)), bottom: Math.max(...b.map((r) => r.bottom)),
      };
    };
    const shared = (a, b) => Math.min(
      Math.min(a.right, b.right) - Math.max(a.left, b.left),
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
    );
    const all = (s, root = document) => [...root.querySelectorAll(s)];
    const measure = (where) => {
      const boxes = [];
      const add = (name, els) => { const box = union(els); if (box) boxes.push({ name, ...box }); };
      for (const s of all(".seat")) {
        add(s.dataset.seat === "0" ? "my seat" : "a player's seat", [s, ...all(".card, .tag, .name, .stack, .dealer", s)]);
      }
      for (const b of all(".bet")) add(b.closest(".my-bet") ? "my bet" : "a player's bet", [b, ...b.children]);
      add("the board", all(".board > *"));
      add("the pot", all(".pot > *"));
      add("the message line", all(".log"));
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const px = shared(boxes[i], boxes[j]);
          if (px > 1) note(`${boxes[i].name} and ${boxes[j].name} overlap`, where, Math.round(px));
        }
      }
      // Inside the rail (the outer edge of the table).
      const felt = document.querySelector(".felt").getBoundingClientRect();
      for (const b of boxes) {
        if (b.name === "the message line") continue;
        const out = Math.max(felt.left + 8 - b.left, b.right - felt.right + 8, felt.top - b.top, b.bottom - felt.bottom + 8);
        if (out > 1) note(`${b.name} sticks out of the table`, where, Math.round(out));
      }
      // The dealer chip is on top at every point, and covers no card or text.
      const d = document.querySelector(".dealer");
      if (!d) note("no dealer chip", where, 1);
      else {
        const r = d.getBoundingClientRect();
        const covered = [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]]
          .filter(([fx, fy]) => document.elementsFromPoint(r.left + r.width * fx, r.top + r.height * fy)[0] !== d).length;
        if (covered) note("the dealer chip is covered", where, covered);
        for (const el of all(".seat .card, .seat .name, .seat .stack, .tag")) {
          const px = shared(el.getBoundingClientRect(), r);
          if (px > 1) note(`the dealer chip covers a ${el.className.split(" ")[0]}`, where, Math.round(px));
        }
      }
      // Controls on screen and tappable, with their text inside.
      for (const b of all(".controls button")) {
        const r = b.getBoundingClientRect();
        const off = Math.max(r.bottom - innerHeight, r.right - innerWidth);
        if (off > 1) note("a control is off the screen", where, Math.round(off));
        if (r.height < 39) note("a control is under 40px tall", where, Math.round(40 - r.height));
        if (b.textContent.trim()) {
          const range = document.createRange();
          range.selectNodeContents(b);
          const c = range.getBoundingClientRect();
          const text = [...b.childNodes].flatMap((n) => { const t = document.createRange(); t.selectNodeContents(n); return [...t.getClientRects()]; });
          c.x = Math.min(...text.map((x) => x.left)); c.width = Math.max(...text.map((x) => x.right)) - c.x;
          const over = Math.max(r.left + 2 - c.left, c.right - r.right + 2, r.top - c.top, c.bottom - r.bottom);
          if (over > 1) note("text spills out of a button", `${where} "${b.textContent.trim()}"`, Math.round(over));
        }
      }
    };
    let drawn = 0;
    for (const n of [2, 3, 4, 5, 6, 7]) {
      for (const scene of ["pre", "bets", "long", "folds", "showdown"]) {
        for (let dealer = 0; dealer < n; dealer++) {
          for (let turn = 0; turn < (scene === "showdown" ? 1 : n); turn++) {
            make({ n, turn, dealer, scene });
            drawn++;
            measure(`${n} players, ${scene}, dealer ${dealer}, turn ${turn}`);
            // Open the bet panel too, when there is one.
            const open = document.querySelector('.controls [data-open="raise"]');
            if (open) {
              open.click();
              measure(`${n} players, ${scene}, dealer ${dealer}, choosing a raise`);
              document.querySelector('.controls [data-open="back"]').click();
            }
          }
        }
      }
    }
    return {
      drawn,
      unit: getComputedStyle(document.querySelector(".felt")).getPropertyValue("--u"),
      problems: [...problems].map(([what, p]) => ({ what, ...p })),
    };
  });
  const label = `${w}x${h}${inset ? " app" : ""}`;
  out.unshift(`${label}: ${result.drawn} tables${result.unit ? `, scale ${result.unit}` : ""}${result.problems.length ? "" : ", ok"}`);
  for (const p of result.problems) {
    failed++;
    out.push(`   ${p.what}: ${p.count} times, up to ${p.worst}px (${p.where})`);
  }
  if (shots) {
    const views = [
      ["turn", { n: 5, turn: 3, dealer: 2, scene: "bets" }],
      ["mine", { n: 5, turn: 0, dealer: 0, scene: "bets" }],
      ["raise", { n: 5, turn: 0, dealer: 4, scene: "bets" }],
      ["showdown", { n: 5, turn: 0, dealer: 1, scene: "showdown" }],
      ["two", { n: 2, turn: 1, dealer: 1, scene: "bets" }],
      ["long", { n: 5, turn: 2, dealer: 2, scene: "long" }],
      ["seven", { n: 7, turn: 1, dealer: 3, scene: "bets" }],
      ["six", { n: 6, turn: 0, dealer: 5, scene: "bets" }],
      ["seven-long", { n: 7, turn: 6, dealer: 6, scene: "long" }],
      ["seven-showdown", { n: 7, turn: 0, dealer: 1, scene: "showdown" }],
    ];
    for (const [name, scene] of views) {
      await page.evaluate((s, open) => {
        window.make(s);
        if (open) document.querySelector('[data-open="raise"]')?.click();
      }, scene, name === "raise");
      await new Promise((r) => setTimeout(r, 120));
      await page.screenshot({ path: `${shots}/${w}x${h}${inset ? "app" : ""}-${name}.png` });
    }
  }
  await page.close();
  console.log(out.join("\n"));
};
// Four screens at a time. ONLY=393x852 checks one size (or a list: ONLY=393x852,1440x900).
const queue = sizes.filter(([w, h]) => !process.env.ONLY || process.env.ONLY.split(",").includes(`${w}x${h}`));
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let size = queue.shift(); size; size = queue.shift()) await check(size);
}));
await browser.close();
await server.close();
console.log(failed ? "PROBLEM: see above." : "Overlap check passed.");
process.exit(failed ? 1 : 0);
