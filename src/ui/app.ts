// The table screen. It draws whatever its source sends (solo play on this
// phone, or a table on the server), animates cards and chips, plays sounds,
// keeps your stats, and passes your moves back to the source.
//
// Layout, top to bottom: opponents along the top arc, each in a column of its
// own with its bet below it, then the board, the pot, your bet, and you. Every
// part has its own space, and one scale fits them all to the screen (layout.ts),
// so nothing covers anything else. You are always seat 0 on screen.

import { type Card, cardCode, parseCard, rankName, sameCard } from "../engine/cards";
import { LEVELS, LEVEL_NAMES } from "../engine/brain";
import { evaluateHand } from "../engine/evaluate";
import type { Action, GameEvent, HandResult, LegalActions } from "../engine/game";
import { type SeatView, type TableView, viewBetweenHands } from "../engine/view";
import { type RoomView, isValidCode, randomCode } from "../online/protocol";
import { AVATAR_CHOICES, AVATAR_GROUPS, avatarBg, avatarName, avatarSVG } from "./avatars";
import { cardBackEl, cardEl, cardList, emptySlotEl } from "./cards";
import { type SizeKey, sizeChoices, stepBet } from "./bet-sizes";
import { betColumns, chipsSVG, pileColumns } from "./chips";
import { DOWNLOAD_ICON, initInstall } from "./install";
import { Effects, LUCKY, luckyKind } from "./effects";
import { madeHand, startingHand } from "./hand-news";
import { chipScaleFor, fitTable } from "./layout";
import { flipIn, slide } from "./motion";
import { pixelSVG } from "./pixels";
import { isMuted, resetAudio, setLoud, setMuted, sfx, unlockAudio } from "./sfx";
import { LocalSource, OnlineSource, type Opponent, type TableSource, type Update } from "./source";
import { type Saved, START_STACK, type Theme, defaults, emptyStats, load, save, seasonal } from "./storage";
import { initMotion, setClearSky, setMotion, setOpenSky } from "./scenery";
import { askForTilt, backdropBeat, GHOST, GHOST_PALETTE, paintSpace, setBackdropTheme, setTilt, tiltNeedsAsking } from "./space";
import { paintTable, setTableTheme, SPIDER, tableSwatch } from "./table";
import { THEMES, THEME_COLORS, THEME_NAMES, inSeason, isTheme } from "./themes";
import { type HandStory, handImage, shareText } from "./share";
import { devSeed, isFast, reducedMotion, sleep } from "./timing";

export type { Opponent } from "./source";

const HUMAN = 0;

export type Mode = { kind: "local"; roster: Opponent[] } | { kind: "online"; code: string };

const ICONS = {
  soundOn: ["....X.....", "...XX..X..", "XXXXX...X.", "XXXXX.X.X.", "XXXXX.X.X.", "XXXXX...X.", "...XX..X..", "....X....."],
  soundOff: ["....X.....", "...XX.....", "XXXXX.X.X.", "XXXXX..X..", "XXXXX.X.X.", "XXXXX.....", "...XX.....", "....X....."],
  menu: ["XXXXXXXXX", "XXXXXXXXX", ".........", "XXXXXXXXX", "XXXXXXXXX", ".........", "XXXXXXXXX", "XXXXXXXXX"],
  close: ["XX....XX", "XXX..XXX", ".XXXXXX.", "..XXXX..", "..XXXX..", ".XXXXXX.", "XXX..XXX", "XX....XX"],
  star: ["....X....", "....X....", "...XXX...", "XXXXXXXXX", ".XXXXXXX.", "..XXXXX..", ".XXX.XXX.", ".XX...XX."],
  share: ["....X....", "...XXX...", "..X.X.X..", "....X....", "XX..X..XX", "X.......X", "X.......X", "XXXXXXXXX"],
};
const icon = (rows: string[]) => pixelSVG(rows, { X: "currentColor" }, 3, "icon");

const fmt = (n: number) => n.toLocaleString("en-US");
/** Names from the server are already letters, digits and spaces; escape anyway. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const REPO_URL = "https://github.com/ethanmanco/pocket-pixels";
const homeUrl = () => `${location.origin}${location.pathname}`;

function emptyView(): TableView {
  return { me: 0, seats: [], hand: null, smallBlind: 5, bigBlind: 10, legal: null };
}

/** A note to show once on the next page (for example, after the host removes you). */
const NOTICE_KEY = "pocket-pixels:notice";

export class TableApp {
  private source: TableSource | null = null;
  private view: TableView = emptyView();
  private room: RoomView | null = null;
  private avatars: string[] = [];
  private saved: Saved;
  private queue: { u: Update; done: () => void }[] = [];
  private draining = false;
  private animating = false;
  private joined = false;

  /** Board cards shown so far (all-in runouts reveal one street at a time). */
  private shownBoard = 0;
  /** Chips shown in front of each player this street (lags the engine while chips animate). */
  private bets: number[] = [];
  private drawnBets: number[] = [];
  /** Winnings not yet slid over to the winners' stacks. */
  private pendingWin: number[] | null = null;
  private message = "";
  private raiseTo = 0;
  /** Choosing how much to bet or raise (the second step of the controls). */
  private sizing = false;
  /** Screen pixels per chip-art pixel, set with the table's scale. */
  private chipScale = 3;
  /** Seats drawn (you included): spare online seats nobody sits in are left out. */
  private shownSeats = 0;
  /** Seats at the sides of a tall table leave the pot and your bet a narrower column. */
  private get narrowMiddle(): boolean {
    return this.el.felt.classList.contains("has-sides") && !this.el.felt.classList.contains("is-wide");
  }
  private fx: Effects;
  /** The menu row left open (one at a time), kept while the page is open. Null until the menu first opens. */
  private menuGroup: string | null = null;
  private menuWired = false;
  /** The best hand you've been shown this hand (engine hand category), so each is shown once. */
  private madeShown = 0;
  private turnKey = "";
  private turnDeadline: number | null = null;
  private sentAction = false;
  /** Hold showdown cards face down until the hand-end moment in the animation. */
  private holdReveal = false;
  /** Cards a player is about to show stay face down until the show plays. */
  private hideShown = new Set<number>();
  /** The last hand you were dealt into, ready to share. */
  private lastHand: HandStory | null = null;

  private el: {
    felt: HTMLElement; upper: HTMLElement; left: HTMLElement; right: HTMLElement; board: HTMLElement; pot: HTMLElement; myBet: HTMLElement;
    me: HTMLElement; log: HTMLElement; live: HTMLElement; controls: HTMLElement; handNo: HTMLElement;
    mute: HTMLButtonElement; menuBtn: HTMLButtonElement; menu: HTMLDialogElement;
  };

  constructor(root: HTMLElement, private mode: Mode) {
    // A demo seed starts from a clean slate so the hand plays out the same way.
    this.saved = devSeed() === null ? load() : defaults();
    // Christmas Day switches everyone to the Christmas theme, and the day after switches back.
    if (devSeed() === null) {
      const before = this.saved;
      this.saved = seasonal(before);
      if (this.saved !== before) save(this.saved);
    }
    setMuted(this.saved.muted);
    setLoud(this.saved.loud && !this.saved.muted);
    this.applyTheme(this.saved.theme);

    root.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <h1 class="title">Pocket Pixels</h1>
          <span class="hand-no"></span>
        </div>
        <button class="icon-btn icon-btn--install" data-ui="install" hidden>${pixelSVG(DOWNLOAD_ICON, { X: "currentColor" }, 2, "icon")}</button>
        <button class="icon-btn" data-ui="mute"></button>
        <button class="icon-btn" data-ui="menu" aria-label="Menu and stats" aria-haspopup="dialog">${icon(ICONS.menu)}</button>
      </header>
      <main class="felt" aria-label="Poker table">
        <div class="spider" aria-hidden="true">${pixelSVG(SPIDER, { X: "#6a5a7e", E: "#ff3b3b" }, 3)}</div>
        <div class="felt-life" aria-hidden="true">${`<i>${pixelSVG(GHOST, GHOST_PALETTE, 4)}</i>`.repeat(3)}</div>
        <div class="upper"></div>
        <div class="side side--left"></div>
        <div class="middle">
          <div class="board" role="group" aria-label="Board"></div>
          <div class="pot"></div>
        </div>
        <div class="side side--right"></div>
        <div class="my-bet" aria-hidden="true"></div>
        <div class="me"></div>
      </main>
      <p class="log" aria-hidden="true"></p>
      <p class="sr-only" role="status" aria-live="polite"></p>
      <footer class="controls" aria-label="Your actions"></footer>
      <p class="keys" aria-hidden="true">Keys: F fold, C check or call, R bet or raise, A all in, N next hand. Choosing an amount: up, down, Enter, Esc</p>
      <dialog class="menu" aria-labelledby="menu-title"></dialog>`;
    const q = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
    this.el = {
      felt: q(".felt"), upper: q(".upper"), left: q(".side--left"), right: q(".side--right"), board: q(".board"), pot: q(".pot"), myBet: q(".my-bet"), me: q(".me"),
      log: q(".log"), live: q('[role="status"]'), controls: q(".controls"), handNo: q(".hand-no"),
      mute: q('[data-ui="mute"]'), menuBtn: q('[data-ui="menu"]'), menu: q("dialog"),
    };
    paintTable(this.el.felt);
    this.fx = new Effects(this.el.felt);
    initInstall(q<HTMLButtonElement>('[data-ui="install"]'));
    // The starfield behind everything.
    const space = document.createElement("canvas");
    space.className = "space";
    space.setAttribute("aria-hidden", "true");
    // The moving layer over it (fish, stars, lights): see scenery.ts.
    const scenery = document.createElement("canvas");
    scenery.className = "space space--live";
    scenery.setAttribute("aria-hidden", "true");
    initMotion(scenery);
    setMotion(this.saved.motion);
    const twinkles = document.createElement("div");
    twinkles.className = "twinkles";
    twinkles.setAttribute("aria-hidden", "true");
    document.body.prepend(space, scenery, twinkles);
    paintSpace(space, twinkles);
    // The backdrop leans with the phone. iPhones ask first, and only from a tap.
    setTilt(this.saved.tilt);
    if (this.saved.tilt && tiltNeedsAsking()) {
      const ask = () => {
        for (const type of ["click", "touchend"] as const) document.removeEventListener(type, ask, true);
        if (this.saved.tilt) void askForTilt();
      };
      for (const type of ["click", "touchend"] as const) document.addEventListener(type, ask, true);
    }
    // Everything on the table is scaled to its size: refit when that changes.
    this.fit();
    new ResizeObserver(() => {
      if (this.fit()) this.render();
    }).observe(this.el.felt);

    // Browsers only start audio after a tap.
    // Browsers only allow audio after a tap. iOS counts some of these and not others, so listen to all.
    for (const type of ["pointerdown", "touchend", "click", "keydown"] as const) document.addEventListener(type, unlockAudio, true);
    // Coming back to the game: try to wake the sound (the next tap will, if this can't).
    const wake = () => document.visibilityState === "visible" && unlockAudio();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    this.el.mute.onclick = () => this.toggleMute();
    document.addEventListener("keydown", (e) => this.onKey(e));
    this.el.menuBtn.onclick = () => this.openMenu();
    this.renderMute();
    // The turn timer counts down on screen.
    setInterval(() => {
      if (this.turnDeadline !== null && !document.hidden) this.renderTimer();
    }, 500);
    this.render();
    try {
      const notice = sessionStorage.getItem(NOTICE_KEY);
      if (notice) {
        sessionStorage.removeItem(NOTICE_KEY);
        this.toast(notice);
      }
    } catch {
      // Storage blocked: nothing to show.
    }
  }

  /** Scale the table's contents to the space inside its rails. True if anything changed. */
  private fit(): boolean {
    const felt = this.el.felt;
    const css = getComputedStyle(felt);
    const pad = (side: string) => parseFloat(css.getPropertyValue(`padding-${side}`)) || 0;
    const width = felt.clientWidth - pad("left") - pad("right");
    const height = felt.clientHeight - pad("top") - pad("bottom");
    if (width < 10 || height < 10) return false;
    const { unit, wide, compact } = fitTable(width, height, felt.classList.contains("has-sides"));
    const key = `${unit.toFixed(3)}px`;
    if (felt.style.getPropertyValue("--u") === key && felt.classList.contains("is-wide") === wide
      && felt.classList.contains("is-compact") === compact) return false;
    felt.style.setProperty("--u", key);
    felt.classList.toggle("is-wide", wide);
    felt.classList.toggle("is-compact", compact);
    this.chipScale = chipScaleFor(unit, window.devicePixelRatio);
    return true;
  }

  start(): void {
    if (this.mode.kind === "local") {
      this.source = new LocalSource(this.mode.roster, this.saved, () => this.persist());
      this.source.start((u) => this.enqueue(u));
    } else if (!this.saved.name) {
      this.askName();
    } else {
      this.connect();
    }
  }

  private get local(): LocalSource | null {
    return this.source instanceof LocalSource ? this.source : null;
  }

  private get online(): OnlineSource | null {
    return this.source instanceof OnlineSource ? this.source : null;
  }

  private connect(): void {
    if (this.mode.kind !== "online") return;
    const src = new OnlineSource(this.mode.code, this.saved.name, this.saved.avatar, {
      status: (text) => {
        this.say(text);
        this.render();
      },
      left: (reason) => {
        if (reason === "kicked") {
          try {
            sessionStorage.setItem(NOTICE_KEY, "The host removed you from the table.");
          } catch {
            // No storage: you just land on the home screen without the note.
          }
        }
        location.href = homeUrl();
      },
    });
    this.source = src;
    src.start((u) => this.enqueue(u));
  }

  /** Desktop shortcuts, listed under the controls. While choosing an amount: up, down and Esc too. */
  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || this.el.menu.open) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    const click = (sel: string) => {
      const b = this.el.controls.querySelector<HTMLButtonElement>(sel);
      if (!b || b.disabled) return false;
      b.click();
      e.preventDefault();
      return true;
    };
    switch (e.key.toLowerCase()) {
      case "f": this.closeSizing(); click('[data-act="fold"]'); break;
      case "c": this.closeSizing(); if (!click('[data-act="check"]')) click('[data-act="call"]'); break;
      case "r": click('[data-open="raise"]'); break;
      case "a": click('[data-open="raise"]'); click('[data-preset="all"]'); break;
      case "arrowup": click('[data-step="1"]'); break;
      case "arrowdown": click('[data-step="-1"]'); break;
      case "escape": click('[data-open="back"]'); break;
      case "n": click('[data-do="next"]') || click('[data-do="rebuy"]'); break;
    }
  }

  /** Table, backdrop and colors for a theme; cards look the same in all of them. */
  private applyTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    setTableTheme(theme);
    setBackdropTheme(theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme].bg);
  }

  // ---------------------------------------------------------------- saving

  private persist(): void {
    this.saved.muted = isMuted();
    save(this.saved);
  }

  private recordHand(result: HandResult): void {
    const me = this.view.seats[HUMAN];
    const h = this.view.hand;
    if (!me || !me.cardCount || !h) return;
    const st = this.saved.stats;
    st.handsPlayed++;
    const won = result.won[HUMAN] ?? 0;
    if (won > 0) {
      st.handsWon++;
      st.biggestPot = Math.max(st.biggestPot, won);
    }
    this.keepStory(result);
    if (me.status !== "folded" && me.hole.length === 2 && h.board.length === 5) {
      const hand = evaluateHand([...me.hole, ...h.board]);
      if (!st.bestHand || hand.score > st.bestHand.score) {
        st.bestHand = { score: hand.score, name: hand.name, cards: hand.cards.map(cardCode) };
      }
    }
    this.persist();
    this.refreshMenu();
  }

  /** Remember the hand just played, and draw its picture, for sharing. */
  private keepStory(result: HandResult): void {
    const me = this.view.seats[HUMAN];
    const h = this.view.hand;
    if (!me || !h || me.hole.length !== 2) return;
    const won = result.won[HUMAN] ?? 0;
    const name = (seat: number) => this.view.seats[seat]?.name ?? "";
    const lower = (s: string | null | undefined) => (s ?? "").replace(/^./, (c) => c.toLowerCase());
    const mine = result.pots.find((p) => p.winners.includes(HUMAN));
    const top = result.pots[0];
    const taker = top?.winners.find((w) => w !== HUMAN) ?? -1;
    let headline: string, detail: string, sentence: string;
    if (won > 0) {
      headline = `Won ${fmt(won)}`;
      detail = result.showdown ? mine?.handText ?? "" : "Everyone else folded";
      sentence = result.showdown ? `I won ${fmt(won)} chips with my ${lower(mine?.handText)}.` : `I won ${fmt(won)} chips. Everyone else folded.`;
    } else if (me.status === "folded") {
      headline = "Folded";
      detail = taker >= 0 ? `${name(taker)} took the pot` : "";
      sentence = "I folded this one.";
    } else {
      headline = "Lost";
      detail = top?.handText ? `${name(taker)} won with ${lower(top.handText)}` : `${name(taker)} won`;
      sentence = top?.handText ? `I lost to ${name(taker)}'s ${lower(top.handText)}.` : `I lost to ${name(taker)}.`;
    }
    const story: HandStory = {
      number: h.number, hole: [...me.hole], board: [...h.board], headline, detail, sentence, theme: this.saved.theme,
    };
    this.lastHand = story;
    void handImage(story).then((b) => (story.image = b), () => (story.image = null));
  }

  /** Share the last hand: the share sheet with its picture, or copy it. */
  private async shareHand(): Promise<void> {
    const s = this.lastHand;
    if (!s) {
      this.say("Play a hand first, then share it.");
      this.render();
      return;
    }
    const text = shareText(s, homeUrl());
    const file = s.image ? new File([s.image], `pocket-pixels-hand-${s.number}.png`, { type: "image/png" }) : null;
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Pocket Pixels", text });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: "Pocket Pixels", text });
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // share sheet closed
    }
    try {
      if (s.image && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": s.image, "text/plain": new Blob([text], { type: "text/plain" }) })]);
      } else await navigator.clipboard.writeText(text);
      this.say("Hand copied. Paste it anywhere.");
    } catch {
      this.say("Sharing isn't available here.");
    }
    this.render();
  }

  // ---------------------------------------------------------------- updates

  /** Updates are shown one at a time, in order; solo play waits for each. */
  private enqueue(u: Update): Promise<void> {
    return new Promise((done) => {
      this.queue.push({ u, done });
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    while (this.queue.length) {
      const { u, done } = this.queue.shift()!;
      // Catching up (the phone was asleep): skip the animations.
      const fast = this.queue.length > 2 || document.hidden;
      await this.apply(u, fast);
      done();
    }
    this.draining = false;
  }

  private async apply(u: Update, fast: boolean): Promise<void> {
    const before = this.view.seats.length;
    this.view = u.view;
    this.avatars = u.avatars;
    this.room = u.room;
    this.joined = true;
    this.refreshMenu();
    this.sentAction = false;
    const n = u.view.seats.length;
    if (n !== before) {
      this.bets = new Array<number>(n).fill(0);
      this.drawnBets = [...this.bets];
    }
    this.turnDeadline = u.room?.turnMsLeft != null ? Date.now() + u.room.turnMsLeft : null;

    if (fast) {
      for (const e of u.events) if (e.type === "handEnd") this.recordHand(e.result);
      this.pendingWin = null;
    } else {
      this.animating = true;
      this.holdReveal = u.events.some((e) => e.type === "handEnd");
      for (const e of u.events) if (e.type === "show") this.hideShown.add(e.seat);
      await this.show(u.events);
      this.holdReveal = false;
      this.hideShown.clear();
      this.animating = false;
    }
    // Settle the display on the final state of this update.
    // (Once a hand is over its bets are in the pot, even when it ended with a fold
    // and the engine still remembers the last street's bets.)
    const over = this.view.hand?.street === "complete";
    this.bets = this.view.seats.map((s) => (over ? 0 : s.streetBet));
    this.drawnBets = [...this.bets];
    this.shownBoard = this.view.hand?.board.length ?? 0;

    const legal = this.view.legal;
    if (legal) {
      const h = this.view.hand!;
      const key = `${h.number}:${h.street}:${h.currentBet}`;
      if (key !== this.turnKey) {
        this.turnKey = key;
        this.sizing = false;
        this.raiseTo = legal.canRaise ? this.choices(legal)[0]!.to : 0;
        sfx.turn();
      }
    }
    this.render();
  }

  private async show(events: GameEvent[]): Promise<void> {
    const name = (seat: number) => (seat === HUMAN ? "You" : this.view.seats[seat]?.name ?? "");
    let streets = 0;
    let blindSound = false;
    for (const e of events) {
      switch (e.type) {
        case "handStart":
          this.bets.fill(0);
          this.drawnBets.fill(0);
          this.shownBoard = 0;
          this.pendingWin = null;
          this.madeShown = 0;
          this.say(`Hand ${e.handNo}. ${e.dealer === HUMAN ? "You have" : `${name(e.dealer)} has`} the button.`);
          break;
        case "blind":
          this.bets[e.seat] = e.amount;
          if (!blindSound) sfx.chips();
          blindSound = true;
          break;
        case "deal": {
          const me = this.view.seats[HUMAN];
          if (me?.hole.length) this.say(`Your cards: ${cardList(me.hole)}.`);
          this.render();
          await this.dealAnimation(e.seats);
          this.newsOnDeal();
          break;
        }
        case "action": {
          // Folded cards vanish when the table redraws: note where they were first.
          const folded = e.kind === "fold" ? this.seatNode(e.seat)?.querySelector(".seat-cards")?.getBoundingClientRect() : undefined;
          this.bets[e.seat] = e.amount;
          this.say(actionText(name(e.seat), e.seat === HUMAN, e.kind, e.amount, e.allIn));
          const pushes = e.kind !== "fold" && e.kind !== "check";
          if (e.kind === "fold") sfx.fold();
          else if (e.kind === "check") sfx.check();
          else if (e.allIn) sfx.allIn();
          else if (e.kind === "raise" || e.kind === "bet") sfx.raise();
          else sfx.chips();
          this.render();
          if (!reducedMotion()) {
            const seat = this.seatNode(e.seat)?.getBoundingClientRect();
            const slot = e.seat === HUMAN ? this.el.myBet : this.seatNode(e.seat)?.closest(".spot")?.querySelector(".bet-slot");
            if (folded && folded.width > 0) this.fx.fold(folded);
            else if (seat && pushes && e.allIn) this.fx.allIn(seat, this.el.pot.getBoundingClientRect());
            else if (seat && slot && (e.kind === "raise" || e.kind === "bet")) {
              this.fx.raise(seat, slot.getBoundingClientRect(), e.amount * 2 >= this.totalPot());
            }
            if (pushes && e.allIn) backdropBeat("big");
            else if (e.kind === "raise" || e.kind === "bet") backdropBeat("small");
          }
          break;
        }
        case "returned":
          this.bets[e.seat] = Math.max(0, (this.bets[e.seat] ?? 0) - e.amount);
          this.say(`${fmt(e.amount)} uncalled ${e.seat === HUMAN ? "comes back to you" : `goes back to ${name(e.seat)}`}.`);
          this.render();
          break;
        case "street": {
          await sleep(streets++ === 0 ? 300 : 900);
          await this.gatherBets();
          const before = this.shownBoard;
          this.shownBoard += e.cards.length;
          const label = e.street === "flop" ? "Flop" : e.street === "turn" ? "Turn" : "River";
          this.say(`${label}: ${cardList(e.cards)}.`);
          this.render();
          await this.flipBoard(before, this.shownBoard);
          backdropBeat("small");
          this.newsOnBoard();
          break;
        }
        case "handEnd":
          await sleep(250);
          this.pendingWin = [...e.result.won];
          await this.gatherBets();
          this.shownBoard = this.view.hand?.board.length ?? 0;
          this.recordHand(e.result);
          this.holdReveal = false;
          this.say(resultText(this.view, e.result));
          this.render();
          if (e.result.showdown) await this.flipShowdown();
          {
            // A lucky hand shown at showdown gets its own scene before the pot moves.
            let wait = e.result.showdown ? 1000 : 450;
            const best = e.result.showdown ? e.result.pots[0]?.hand : null;
            const kind = best ? luckyKind(best) : null;
            if (best && kind && !isFast()) {
              sfx.lucky(LUCKY[kind].tier);
              backdropBeat("big");
              wait = Math.max(wait, this.fx.lucky(kind, best.cards, this.el.board.getBoundingClientRect(), !reducedMotion()));
            }
            await sleep(wait);
          }
          if ((e.result.won[HUMAN] ?? 0) > 0) {
            sfx.win();
            backdropBeat("big");
          } else sfx.potSlide();
          await this.slideWinnings();
          this.pendingWin = null;
          this.render();
          break;
        case "show": {
          // The winner turns their cards face up for the table.
          await sleep(350);
          this.hideShown.delete(e.seat);
          this.say(`${e.seat === HUMAN ? "You show" : `${name(e.seat)} shows`} ${cardList(e.cards)}.`);
          this.render();
          const shown = e.seat === HUMAN ? [] : [...(this.seatNode(e.seat)?.querySelectorAll<HTMLElement>(".seat-cards .card:not(.card--back)") ?? [])];
          if (shown.length && !reducedMotion()) {
            sfx.flip();
            await Promise.all(shown.map((c, i) => flipIn(c, i * 120)));
          }
          await sleep(400);
          break;
        }
      }
    }
  }

  /** Good cards just dealt to you: say so, with a little show. */
  private newsOnDeal(): void {
    const me = this.view.seats[HUMAN];
    if (isFast() || !me || me.hole.length !== 2) return;
    const start = startingHand(me.hole);
    if (!start) return;
    if (start.kind === "rockets" || start.kind === "bigPair" || start.kind === "pair") this.madeShown = 1;
    sfx.goodStart(start.kind === "rockets");
    this.fx.start(start.kind, me.hole, start.text, !reducedMotion());
  }

  /** The board just gave you something better: show which cards make it, so you can bet it. */
  private newsOnBoard(): void {
    const me = this.view.seats[HUMAN];
    const h = this.view.hand;
    if (isFast() || !me || !h || me.hole.length !== 2 || me.status === "folded" || me.status === "out") return;
    const made = madeHand(me.hole, h.board.slice(0, this.shownBoard));
    if (!made || made.category <= this.madeShown) return;
    this.madeShown = made.category;
    sfx.made(made.category);
    this.fx.made(made.category, made.cards, me.hole, made.text, !reducedMotion());
  }

  /** A note that stays on screen for a few seconds, above the game's own messages. Tap to close. */
  private toast(text: string): void {
    const el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "alert");
    el.textContent = text;
    const close = () => el.remove();
    el.onclick = close;
    document.body.append(el);
    setTimeout(close, 7000);
  }

  private say(text: string): void {
    this.message = text;
    // Re-set the live region so repeated text is announced too.
    this.el.live.textContent = "";
    this.el.live.textContent = text;
    this.el.log.textContent = text;
  }

  private act(action: Action): void {
    if (!this.view.legal || this.animating || this.sentAction) return;
    this.sentAction = true;
    this.sizing = false;
    this.source?.act(action);
    this.renderControls();
  }

  // ---------------------------------------------------------------- card animation

  /** Deal hole cards from the middle of the table, one at a time around the table. */
  private async dealAnimation(seats: number[]): Promise<void> {
    if (reducedMotion()) return;
    const order: HTMLElement[] = [];
    for (const round of [0, 1]) {
      for (const seat of seats) {
        const card = this.seatNode(seat)?.querySelectorAll<HTMLElement>(".seat-cards .card")[round];
        if (card) order.push(card);
      }
    }
    const step = 70;
    order.forEach((_, i) => sfx.deal((i * step) / 1000));
    await Promise.all(order.map((card, i) => slide(card, this.el.board, card, { duration: 220, delay: i * step, fade: "in" })));
  }

  private async flipBoard(from: number, to: number): Promise<void> {
    if (reducedMotion()) return;
    const cards = [...this.el.board.querySelectorAll<HTMLElement>(".card")].slice(from, to);
    cards.forEach((_, i) => sfx.flip(i * 0.11));
    await Promise.all(cards.map((c, i) => flipIn(c, i * 110)));
  }

  private async flipShowdown(): Promise<void> {
    if (reducedMotion()) return;
    const cards = [...this.el.upper.querySelectorAll<HTMLElement>(".seat-cards .card:not(.card--back)")];
    if (!cards.length) return;
    sfx.flip();
    await Promise.all(cards.map((c, i) => flipIn(c, Math.floor(i / 2) * 120)));
  }

  // ---------------------------------------------------------------- chip animation

  private seatNode(seat: number): HTMLElement | null {
    return this.el.felt.querySelector<HTMLElement>(`.seat[data-seat="${seat}"]`);
  }

  /** Slide every bet into the pot. */
  private async gatherBets(): Promise<void> {
    if (!this.bets.some((b) => b > 0)) return;
    if (!reducedMotion()) {
      const bets = [...this.el.felt.querySelectorAll<HTMLElement>(".bet")];
      sfx.chips();
      await Promise.all(bets.map((el) => slide(el, el, this.el.pot, { duration: 320, fade: "out" })));
    }
    this.bets.fill(0);
    this.drawnBets.fill(0);
    this.render();
  }

  /** Slide the pot to the winners. */
  private async slideWinnings(): Promise<void> {
    const won = this.pendingWin;
    if (!won || reducedMotion() || !this.el.pot.querySelector(".chips-svg")) return;
    const feltBox = this.el.felt.getBoundingClientRect();
    const potBox = this.el.pot.getBoundingClientRect();
    const moves = won.flatMap((w, seat) => {
      const target = w > 0 ? this.seatNode(seat) : null;
      if (!target) return [];
      // A copy of the pile, pinned over the real one, travels to each winner.
      const ghost = this.el.pot.cloneNode(true) as HTMLElement;
      ghost.classList.add("pot--ghost");
      Object.assign(ghost.style, {
        left: `${potBox.left - feltBox.left - this.el.felt.clientLeft}px`,
        top: `${potBox.top - feltBox.top - this.el.felt.clientTop}px`,
        width: `${potBox.width}px`,
        height: `${potBox.height}px`,
      });
      this.el.felt.append(ghost);
      return [slide(ghost, ghost, target, { duration: 480, fade: "out", shrink: true }).then(() => ghost.remove())];
    });
    this.el.pot.style.visibility = "hidden";
    await Promise.all(moves);
    this.el.pot.style.visibility = "";
  }

  // ---------------------------------------------------------------- sound, name, menu

  private toggleMute(): void {
    setMuted(!isMuted());
    // Turning sound on by hand means you want it: play it even with the
    // iPhone's silent switch on, until you turn it off again.
    this.saved.loud = !isMuted();
    setLoud(this.saved.loud);
    // Off and on again starts the sound fresh, whatever state it was stuck in.
    resetAudio();
    if (!isMuted()) {
      unlockAudio();
      sfx.chips();
    }
    this.persist();
    this.renderMute();
    if (this.el.menu.open) this.renderMenu();
  }

  private renderMute(): void {
    const off = isMuted();
    this.el.mute.innerHTML = icon(off ? ICONS.soundOff : ICONS.soundOn);
    this.el.mute.setAttribute("aria-label", "Sound");
    this.el.mute.setAttribute("aria-pressed", String(!off));
    this.el.mute.title = off ? "Sound is off" : "Sound is on";
  }

  /** Online: ask for a name before sitting down. */
  private askName(): void {
    const m = this.el.menu;
    m.innerHTML = `
      <form method="dialog" class="name-form">
        <h2 id="menu-title" class="menu-title">Join table ${this.mode.kind === "online" ? this.mode.code : ""}</h2>
        <label class="menu-section" for="name-input"><h3>Your name</h3></label>
        <input id="name-input" class="text-input" maxlength="12" autocomplete="nickname" value="${esc(this.saved.name)}" placeholder="Player">
        <p class="menu-note">Letters and numbers, up to 12. Other players see it.</p>
        <div class="menu-actions">
          <button type="button" class="btn btn--small" data-m="solo">Play solo</button>
          <button class="btn btn--small btn--go" data-m="sit">Sit down</button>
        </div>
      </form>`;
    const input = m.querySelector<HTMLInputElement>("input")!;
    m.querySelector<HTMLButtonElement>('[data-m="solo"]')!.onclick = () => (location.href = homeUrl());
    m.querySelector("form")!.onsubmit = (e) => {
      e.preventDefault();
      this.saved.name = input.value.replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, 12) || "Player";
      this.persist();
      m.close();
      this.connect();
    };
    m.showModal();
    input.focus();
  }

  private openMenu(): void {
    // First time: online, the table row starts open (that's where breaks and inviting are).
    if (this.menuGroup === null) this.menuGroup = this.online ? "table" : "";
    this.renderMenu();
    if (!this.el.menu.open) this.el.menu.showModal();
  }

  private inviteLink(): string {
    return this.mode.kind === "online" ? `${homeUrl()}?table=${this.mode.code}` : homeUrl();
  }

  private async invite(): Promise<void> {
    const url = this.inviteLink();
    try {
      if (navigator.share) {
        await navigator.share({ title: "Pocket Pixels", text: "Join my poker table (play chips only).", url });
        return;
      }
    } catch {
      // Share sheet closed; fall back to copying.
    }
    try {
      await navigator.clipboard.writeText(url);
      this.say("Invite link copied. Send it to a friend.");
    } catch {
      this.say(`Invite link: ${url}`);
    }
    this.render();
  }

  /** One row of the menu that opens and closes. Only one is open at a time. */
  private group(key: string, title: string, peek: string, body: string): string {
    return `
      <details class="menu-group" name="menu" data-group="${key}"${this.menuGroup === key ? " open" : ""}>
        <summary><span class="menu-group-title" id="g-${key}">${title}</span><span class="menu-peek" data-live="peek-${key}">${peek}</span></summary>
        <div class="menu-group-body">${body}</div>
      </details>`;
  }

  /** Every row of the menu, in order. Also used to refresh the live parts. */
  private menuGroups(confirmReset = false): string {
    const local = this.local;
    const online = this.online;
    const st = this.saved.stats;
    const level = online ? this.room?.level ?? "regular" : this.saved.level;
    const seated = (this.room?.seats ?? []).filter((s) => s.kind !== "open").length;
    const mine = this.room?.seats[HUMAN];
    const tablePeek = !online ? "" : this.room?.paused ? "Paused" : mine?.away ? "On a break" : `${seated} seated`;
    return [
      this.group("table", online ? `Table ${online.code}` : "Play with friends", tablePeek, this.tableSection()),
      local ? this.group("size", "Players", String(local.seats), `
        <section class="menu-section" data-live="size">
          <div class="seg" role="radiogroup" aria-labelledby="g-size">
            ${[2, 3, 4, 5, 6, 7].map((n) => `<button class="btn btn--small" role="radio" aria-checked="${n === local.seats}" data-m="size" data-n="${n}">${n}</button>`).join("")}
          </div>
          <p class="menu-note">${local.busy ? "Changes when this hand ends." : "You plus computer opponents."}</p>
        </section>`) : "",
      this.group("theme", "Theme", THEME_NAMES[this.saved.theme], `
        <div class="theme-grid" role="radiogroup" aria-labelledby="g-theme">
          ${THEMES.filter((t) => inSeason(t) || t === this.saved.theme).map((t) => `<button class="theme-pick" role="radio" aria-checked="${t === this.saved.theme}" data-m="theme" data-theme="${t}">
            <span class="theme-swatch" aria-hidden="true" style="--sky:${THEME_COLORS[t].bg};background-image:url('data:image/svg+xml,${encodeURIComponent(tableSwatch(t))}')"></span>${THEME_NAMES[t]}</button>`).join("")}
        </div>`),
      this.group("level", "Bots", LEVEL_NAMES[level], this.levelSection()),
      this.group("profile", "Name and avatar", esc(this.saved.name || "You"), this.profileSection()),
      this.group("stats", "Your stats", `${fmt(st.handsWon)} of ${fmt(st.handsPlayed)} won`, this.statsSection(confirmReset)),
    ].join("");
  }

  private renderMenu(confirmReset = false): void {
    const m = this.el.menu;
    const online = this.online;
    const local = this.local;

    m.innerHTML = `
      <div class="menu-head">
        <h2 id="menu-title" class="menu-title">Menu</h2>
        <button class="icon-btn menu-close" data-m="close" aria-label="Close menu">${icon(ICONS.close)}</button>
      </div>
      <div class="menu-quick">
        <div class="menu-quick-item">
          <h3>Sound</h3>
          <button class="btn btn--small toggle" data-m="sound" aria-pressed="${!isMuted()}">${isMuted() ? "Off" : "On"}</button>
        </div>
        <div class="menu-quick-item">
          <h3>Tilt</h3>
          <button class="btn btn--small toggle" data-m="tilt" aria-pressed="${this.saved.tilt}" aria-label="Tilt: the backdrop moves as you tilt your phone">${this.saved.tilt ? "On" : "Off"}</button>
        </div>
        <div class="menu-quick-item">
          <h3>Motion</h3>
          <button class="btn btn--small toggle" data-m="motion" aria-pressed="${this.saved.motion}" aria-label="Motion: the backdrop's fish, stars and lights move">${this.saved.motion ? "On" : "Off"}</button>
        </div>
        <p class="menu-note menu-quick-note">iPhone on silent? Turn sound off and on to hear it.</p>
        <div class="menu-quick-item menu-quick-item--wide">
          <button class="btn btn--small menu-share" data-m="share" ${this.lastHand ? "" : "disabled"}>${icon(ICONS.share)} Share last hand</button>
        </div>
      </div>
      <div class="menu-groups">${this.menuGroups(confirmReset)}</div>
      <a class="rate" href="${REPO_URL}" target="_blank" rel="noopener">
        <span class="rate-star" aria-hidden="true">${icon(ICONS.star)}</span>
        <span>Enjoying it? Rate it with a star on GitHub</span>
      </a>
      <p class="menu-note">Play chips only. No real money.</p>`;
    if (!this.menuWired) {
      this.menuWired = true;
      // Remember which row is open (toggle doesn't bubble, so listen while it travels down).
      m.addEventListener("toggle", (e) => {
        const d = e.target as HTMLDetailsElement;
        if (!d.matches?.("details[data-group]")) return;
        if (d.open) this.menuGroup = d.dataset.group!;
        else if (this.menuGroup === d.dataset.group) this.menuGroup = "";
      }, true);
      // A tap outside the menu box closes it.
      m.addEventListener("click", (e) => {
        if (e.target !== m) return;
        const r = m.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) m.close();
      });
    }
    this.wireProfile();

    m.querySelector<HTMLFormElement>('form[data-m="join"]')?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = (e.target as HTMLFormElement).querySelector("input")!;
      const code = input.value.trim().toUpperCase();
      if (isValidCode(code)) location.href = `${homeUrl()}?table=${code}`;
      else {
        input.setCustomValidity("Codes are 5 letters and numbers.");
        input.reportValidity();
      }
    });
    // One handler for the whole menu, so the parts redrawn live keep working.
    m.onclick = (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>("button[data-m]");
      if (!b || b.disabled || !m.contains(b)) return;
      switch (b.dataset.m) {
        case "sound": this.toggleMute(); break;
        case "share": void this.shareHand(); break;
        case "motion":
          this.saved.motion = !this.saved.motion;
          setMotion(this.saved.motion);
          this.persist();
          this.renderMenu();
          break;
        case "tilt":
          this.saved.tilt = !this.saved.tilt;
          // Ask while this tap still counts as a tap.
          if (this.saved.tilt && tiltNeedsAsking()) void askForTilt();
          setTilt(this.saved.tilt);
          this.persist();
          this.renderMenu();
          break;
        case "size":
          this.saved.players = Number(b.dataset.n);
          this.persist();
          local?.setSize(this.saved.players);
          this.renderMenu();
          break;
        case "create": location.href = `${homeUrl()}?table=${randomCode()}`; break;
        case "invite": void this.invite(); break;
        case "break":
          online?.sitOut();
          this.say("You're on a break. Your seat and chips are saved.");
          m.close();
          this.render();
          break;
        case "back":
          online?.back();
          this.say("Welcome back. You're in from the next hand.");
          break;
        case "leave":
          // A second tap confirms: leaving gives up your seat and chips.
          if (!b.dataset.armed) {
            b.dataset.armed = "1";
            b.textContent = "Tap again to leave";
            return;
          }
          online?.leave();
          setTimeout(() => (location.href = homeUrl()), 400);
          break;
        case "addbot": online?.addBot(); break;
        case "remove":
          // People get a confirming second tap; bots go straight away.
          if (b.dataset.kind === "human" && !b.dataset.armed) {
            b.dataset.armed = "1";
            b.textContent = "Sure?";
            return;
          }
          b.disabled = true;
          online?.kick(Number(b.dataset.seat));
          break;
        case "reset":
          if (!confirmReset) return this.renderMenu(true);
          this.saved.stats = emptyStats();
          this.persist();
          this.renderMenu();
          break;
        case "close": m.close(); break;
        case "pause": online?.pause(!this.room?.paused); break;
        case "refuel":
          this.saved.stats.rebuys++;
          this.persist();
          online?.rebuy();
          this.say(`You refuel ${fmt(START_STACK)} chips. You're back in from the next hand.`);
          m.close();
          break;
        case "theme":
          if (!isTheme(b.dataset.theme)) break;
          this.saved.theme = b.dataset.theme;
          // Your own pick: Christmas Day won't switch it back tomorrow.
          this.saved.themeBefore = null;
          this.persist();
          this.applyTheme(this.saved.theme);
          this.renderMenu();
          break;
        case "level": {
          const level = b.dataset.level as (typeof LEVELS)[number];
          if (online) online.setLevel(level);
          else {
            this.saved.level = level;
            this.persist();
          }
          this.renderMenu();
          break;
        }
      }
    };
  }

  /** Redraw the parts of an open menu that follow the table: seats, host controls, bots, stats. */
  private refreshMenu(): void {
    const m = this.el.menu;
    if (!m.open) return;
    const fresh = document.createElement("div");
    fresh.innerHTML = this.menuGroups();
    m.querySelector<HTMLButtonElement>('[data-m="share"]')?.toggleAttribute("disabled", !this.lastHand);
    for (const next of fresh.querySelectorAll<HTMLElement>("[data-live]")) {
      const cur = m.querySelector<HTMLElement>(`[data-live="${next.dataset.live}"]`);
      if (cur && cur.outerHTML !== next.outerHTML) cur.replaceWith(next);
    }
  }

  /** Online: who's at the table, breaks, leaving, and the host's controls. Solo: make or join a table. */
  private tableSection(): string {
    const online = this.online;
    if (!online) {
      return `
      <section class="menu-section">
        <div class="menu-actions menu-actions--flat">
          <button class="btn btn--small btn--go" data-m="create">New table</button>
        </div>
        <form class="join-form" data-m="join">
          <input class="text-input" name="code" maxlength="5" autocapitalize="characters" autocomplete="off" placeholder="CODE" aria-label="Table code">
          <button class="btn btn--small">Join</button>
        </form>
        <p class="menu-note">Make a table and send the link, or type a friend's code.</p>
      </section>`;
    }
    const me = this.view.seats[HUMAN];
    const mine = this.room?.seats[HUMAN];
    const host = !!mine?.host;
    const away = !!mine?.away;
    const others = (this.room?.seats ?? [])
      .map((s, i) => ({ s, i }))
      .filter(({ s, i }) => i !== HUMAN && s.kind !== "open");
    const tags = (s: NonNullable<typeof mine>) =>
      [
        s.kind === "bot" ? "bot" : "",
        s.host ? "host" : "",
        s.leaving ? "leaving" : s.kind === "human" && !s.connected ? "offline" : s.away ? "on a break" : "",
      ].filter(Boolean);
    const rows = others.length
      ? others.map(({ s, i }) => `<li>
            <span class="seat-list-name">${esc(s.name)}${tags(s).length ? ` <span class="seat-list-tag">(${tags(s).join(", ")})</span>` : ""}</span>
            ${host && !s.leaving ? `<button class="btn btn--small btn--mini" data-m="remove" data-seat="${i}" data-kind="${s.kind}" aria-label="Remove ${esc(s.name)}">Remove</button>` : ""}
          </li>`).join("")
      : `<li><span class="seat-list-tag">Nobody else yet. Invite a friend${host ? " or add a bot" : ""}.</span></li>`;
    return `
      <section class="menu-section" data-live="table">
        <div class="menu-actions menu-actions--flat menu-actions--wrap">
          <button class="btn btn--small" data-m="invite">Invite friends</button>
          ${away
            ? `<button class="btn btn--small btn--go" data-m="back">I'm back</button>`
            : `<button class="btn btn--small" data-m="break">Take a break</button>`}
          <button class="btn btn--small btn--fold" data-m="leave">Leave game</button>
        </div>
        <p class="menu-note">${away
          ? "You're on a break. Your seat and chips are saved, and you skip hands until you tap I'm back."
          : "Take a break keeps your seat and chips while you step away. Leave game gives up your seat."}</p>
        ${me && me.stack === 0 && me.status !== "active" && me.status !== "allin" ? `<button class="btn btn--small btn--go" data-m="refuel">Refuel ${fmt(START_STACK)} chips</button>` : ""}
        <h3 class="seat-list-title">At the table</h3>
        <ul class="seat-list">${rows}</ul>
        ${host ? `
        <div class="menu-actions menu-actions--flat">
          <button class="btn btn--small" data-m="addbot">Add a bot</button>
          <button class="btn btn--small" data-m="pause">${this.room?.paused ? "Resume game" : "Pause game"}</button>
        </div>
        <p class="menu-note">You are the host: you can pause, add bots, and remove anyone. Someone holding cards leaves when the hand ends.</p>` : ""}
      </section>`;
  }

  private statsSection(confirmReset = false): string {
    const st = this.saved.stats;
    const best = st.bestHand;
    const me = this.view.seats[HUMAN];
    return `
      <section class="menu-section" data-live="stats">
        <dl class="stats">
          ${this.local && me ? `<dt>Chips</dt><dd>${fmt(me.stack)}</dd>` : ""}
          <dt>Hands played</dt><dd>${fmt(st.handsPlayed)}</dd>
          <dt>Hands won</dt><dd>${fmt(st.handsWon)}</dd>
          <dt>Hands lost</dt><dd>${fmt(Math.max(0, st.handsPlayed - st.handsWon))}</dd>
          <dt>Biggest pot</dt><dd>${fmt(st.biggestPot)}</dd>
          <dt>Rebuys</dt><dd>${fmt(st.rebuys)}</dd>
          <dt>Best hand</dt><dd>${best ? best.name : "None yet"}</dd>
        </dl>
        <div class="best-cards" role="group" aria-label="${best ? `Best hand cards: ${cardList(best.cards.map(parseCard))}` : ""}">${
          best ? best.cards.map((c) => cardEl(parseCard(c), "sm").outerHTML).join("") : ""
        }</div>
        <div class="menu-actions menu-actions--flat"><button class="btn btn--small" data-m="reset">${confirmReset ? "Tap again to reset" : "Reset stats"}</button></div>
      </section>`;
  }

  /** Name and avatar picker. */
  private profileSection(): string {
    const pick = (a: (typeof AVATAR_CHOICES)[number]) =>
      `<button class="avatar-pick" role="radio" aria-checked="${a.key === this.saved.avatar}" aria-label="${esc(a.name)}" data-avatar="${a.key}" style="--c:${avatarBg(a.key)}">${avatarSVG(a.key)}</button>`;
    const choices = AVATAR_GROUPS.map(
      (g) => `<p class="avatar-group">${g.title}</p>${AVATAR_CHOICES.filter((a) => a.group === g.group).map(pick).join("")}`,
    ).join("");
    return `
      <section class="menu-section">
        <h3><label for="profile-name">Your name</label></h3>
        <input id="profile-name" class="text-input" maxlength="12" autocomplete="nickname" value="${esc(this.saved.name)}" placeholder="You">
        <h3 class="pick-title" id="avatar-label">Avatar: <span class="avatar-current">${esc(avatarName(this.saved.avatar))}</span></h3>
        <div class="avatar-grid" role="radiogroup" aria-labelledby="avatar-label">${choices}</div>
      </section>`;
  }

  /** Bot skill: solo games use your setting; online, the host sets it for the table. */
  private levelSection(): string {
    const online = this.online;
    const current = online ? this.room?.level ?? "regular" : this.saved.level;
    const canSet = !online || !!this.room?.seats[HUMAN]?.host;
    return `
      <section class="menu-section" data-live="level">
        <div class="seg" role="radiogroup" aria-labelledby="g-level">
          ${LEVELS.map((l) => `<button class="btn btn--small" role="radio" aria-checked="${l === current}" data-m="level" data-level="${l}" ${canSet ? "" : "disabled"}>${LEVEL_NAMES[l]}</button>`).join("")}
        </div>
        <p class="menu-note">${canSet ? "Changes how the bots play, never the cards you are dealt." : "The host picks how the bots play."}</p>
      </section>`;
  }

  private wireProfile(): void {
    const m = this.el.menu;
    const input = m.querySelector<HTMLInputElement>("#profile-name");
    const push = () => {
      this.persist();
      this.local?.updateProfile();
      this.online?.profile(this.saved.name || "Player", this.saved.avatar);
    };
    input?.addEventListener("change", () => {
      this.saved.name = input.value.replace(/[^A-Za-z0-9 ]/g, "").trim().slice(0, 12);
      input.value = this.saved.name;
      const peek = m.querySelector('[data-live="peek-profile"]');
      if (peek) peek.textContent = this.saved.name || "You";
      push();
    });
    m.querySelectorAll<HTMLButtonElement>("[data-avatar]").forEach((b) => {
      b.onclick = () => {
        this.saved.avatar = b.dataset.avatar!;
        m.querySelectorAll("[data-avatar]").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
        m.querySelector(".avatar-current")!.textContent = avatarName(this.saved.avatar);
        push();
      };
    });
  }

  // ---------------------------------------------------------------- drawing

  private render(): void {
    const v = this.view;
    const h = v.hand;
    this.el.handNo.textContent = this.online ? `Table ${this.online.code}` : h ? `Hand ${h.number}` : "";
    this.el.log.textContent = this.message;

    const result = h?.result ?? null;
    const winners = new Set<number>();
    if (result && this.pendingWin !== null) for (const pot of result.pots) pot.winners.forEach((w) => winners.add(w));
    const winCards = result?.pots[0]?.hand?.cards ?? [];
    const showdown = !!result?.showdown && !this.holdReveal;
    const mark = (c: Card) => (showdown ? (winCards.some((w) => sameCard(w, c)) ? "is-win" : "is-dim") : "");

    // Seats and bets: one column per opponent, clockwise from your left, with
    // the bet in its own space under the seat. Online, the two seats beyond the
    // first five are left out while nobody sits in them. With six or seven
    // players the nearest opponents on each side sit at the table's sides.
    const shown = v.seats.filter((p) => p.id !== HUMAN && !this.room?.seats[p.id]?.spare);
    this.shownSeats = shown.length + 1;
    const sides = shown.length >= 5;
    if (this.el.felt.classList.contains("has-sides") !== sides) {
      this.el.felt.classList.toggle("has-sides", sides);
      this.fit();
    }
    const left = sides ? shown[0]!.id : -1;
    const right = sides ? shown[shown.length - 1]!.id : -1;
    const top = shown.filter((p) => p.id !== left && p.id !== right).map((p) => p.id);
    const spots: HTMLElement[] = [];
    const newBets: [HTMLElement, number][] = [];
    this.el.me.replaceChildren();
    this.el.myBet.replaceChildren();
    this.el.left.replaceChildren();
    this.el.right.replaceChildren();
    for (const p of v.seats) {
      if (p.id !== HUMAN && !shown.includes(p)) continue;
      const seatEl = this.seatEl(p, winners.has(p.id), mark);
      const betEl = this.betEl(p.id);
      if (p.id === HUMAN) {
        this.el.me.replaceChildren(seatEl);
        if (betEl) this.el.myBet.replaceChildren(betEl);
      } else {
        const spot = document.createElement("div");
        // The outer seats along the top sit a little lower, following the table's curve.
        const outer = top.length >= 3 && (p.id === top[0] || p.id === top[top.length - 1]);
        spot.className = outer ? "spot spot--outer" : "spot";
        const betSlot = document.createElement("div");
        betSlot.className = "bet-slot";
        if (betEl) betSlot.append(betEl);
        spot.append(seatEl, betSlot);
        if (p.id === left) this.el.left.replaceChildren(spot);
        else if (p.id === right) this.el.right.replaceChildren(spot);
        else spots.push(spot);
      }
      if (betEl && (this.bets[p.id] ?? 0) > (this.drawnBets[p.id] ?? 0)) newBets.push([betEl, p.id]);
    }
    this.el.upper.style.setProperty("--spots", String(Math.max(1, spots.length)));
    this.el.upper.replaceChildren(...spots);
    this.drawnBets = [...this.bets];
    if (!reducedMotion()) {
      for (const [betEl, seat] of newBets) {
        const from = this.seatNode(seat);
        if (from) void slide(betEl, from, betEl, { duration: 260, fade: "in" });
      }
    }

    // Board
    const board = h ? h.board.slice(0, this.shownBoard) : [];
    const cards: HTMLElement[] = [];
    for (let i = 0; i < 5; i++) {
      const c = board[i];
      cards.push(c ? cardEl(c, "md", mark(c)) : emptySlotEl("md"));
    }
    this.el.board.replaceChildren(...cards);
    this.el.board.setAttribute("aria-label", board.length ? `Board: ${cardList(board)}` : "Board: no cards yet");

    // Pot: chips gathered in the middle (bets still in front of players are not in it yet).
    const committed = v.seats.reduce((sum, p) => sum + p.committed, 0);
    const pending = this.bets.reduce((sum, b) => sum + b, 0);
    const finished = h?.street === "complete" && this.pendingWin === null;
    const pot = h && !finished ? committed - pending : 0;
    this.el.pot.innerHTML = pot > 0
      ? `<span class="pot-amount">Pot ${fmt(pot)}</span>${chipsSVG(pileColumns(pot, 6, 5), this.chipScale, this.narrowMiddle ? 44 : Infinity)}`
      : "";
    this.el.pot.setAttribute("aria-label", pot > 0 ? `Pot ${fmt(pot)}` : "");
    // Where planes can cross the table and be seen through it (Vegas).
    setOpenSky(this.el.upper.getBoundingClientRect().bottom, this.el.board.getBoundingClientRect().bottom);

    this.renderControls();
    // Open sky with nothing in front (Santa), between the table and the
    // buttons. Not with the panel beside the table: there he crosses the open
    // felt, in line with the clear sky over the panel.
    const felt = this.el.felt.getBoundingClientRect();
    const log = this.el.log.getBoundingClientRect();
    const buttons = this.el.controls.querySelector(".row--main")?.getBoundingClientRect() ?? this.el.controls.getBoundingClientRect();
    setClearSky(log.left >= felt.right - 1 ? [0, 0] : [felt.bottom - 4, buttons.top + 4]);
  }

  private betEl(seat: number): HTMLElement | null {
    const amount = this.bets[seat] ?? 0;
    if (amount <= 0) return null;
    const el = document.createElement("div");
    el.className = amount >= 10_000 ? "bet bet--long" : "bet";
    el.dataset.seat = String(seat);
    // Every chip of the bet is drawn; in narrow seats the stacks overlap to fit.
    // (An opponent's five-digit bet, rare, has a wide label, so fewer stacks.)
    const crowded = seat !== HUMAN && this.shownSeats >= 5;
    const huge = seat !== HUMAN && amount >= 10_000;
    // Your bet shares its row with the side seats at a six or seven player table on a phone.
    const room = seat === HUMAN ? (this.narrowMiddle ? 30 : 48) : huge ? (crowded ? 12 : 24) : crowded ? 16 : 28;
    const stacks = huge ? (crowded ? 1 : 2) : crowded ? 3 : 4;
    el.innerHTML = `${chipsSVG(betColumns(amount, stacks), this.chipScale, room)}<span class="bet-amount">${fmt(amount)}</span>`;
    return el;
  }

  private seatEl(p: SeatView, winner: boolean, mark: (c: Card) => string): HTMLElement {
    const h = this.view.hand;
    const isMe = p.id === HUMAN;
    const roomSeat = this.room?.seats[p.id];
    const el = document.createElement("div");
    el.dataset.seat = String(p.id);

    if (roomSeat?.kind === "open" && !isMe) {
      el.className = "seat seat--opp seat--open";
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", "Open seat");
      el.innerHTML = `<div class="seat-face" aria-hidden="true"><div class="avatar avatar--open"></div></div><div class="seat-info" aria-hidden="true"><span class="name">Open</span></div>`;
      return el;
    }

    const running = !!h && h.street !== "complete";
    const toAct = running && h!.toAct === p.id;
    const away = roomSeat?.kind === "human" && (roomSeat.away || !roomSeat.connected);
    el.className = [
      "seat", isMe ? "seat--me" : "seat--opp", toAct ? "is-turn" : "", p.status === "folded" ? "is-folded" : "",
      p.status === "out" || away ? "is-out" : "", winner ? "is-winner" : "",
    ].filter(Boolean).join(" ");

    const stack = p.stack - (this.pendingWin?.[p.id] ?? 0);
    const outOfChips = !!this.room && p.stack === 0 && (p.status === "out" || !running);
    const tag = outOfChips && (!h || h.street !== "complete" || !this.pendingWin) ? "Out" : away ? "Away" : p.status === "allin" ? "All in" : p.status === "folded" ? "Fold"
      : p.lastAction ? tagText(p.lastAction.kind) : "";
    const thinking = toAct && !isMe && !this.animating;
    const name = isMe ? this.saved.name || "You" : p.name;
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", [
      name,
      `${fmt(stack)} chips`,
      roomSeat?.host ? "host" : "",
      h?.dealer === p.id ? "dealer button" : "",
      this.bets[p.id] ? `bet ${fmt(this.bets[p.id]!)}` : "",
      tag && !isMe ? tag.toLowerCase() : "",
      thinking ? "thinking" : "",
    ].filter(Boolean).join(", "));

    const key = this.avatars[p.id] ?? "you";
    const avatar = `<div class="avatar" style="--c:${avatarBg(key)}" aria-hidden="true">${avatarSVG(key)}</div>`;
    const timer = toAct && this.turnDeadline !== null ? '<span class="timer" aria-hidden="true"><i></i></span>' : "";
    const dealer = h?.dealer === p.id ? '<span class="dealer" aria-hidden="true">D</span>' : "";
    // One line above an opponent: their last move, or dots while they think.
    const status = thinking ? '<span class="thinking"><i></i><i></i><i></i></span>' : tag ? `<span class="tag">${tag}</span>` : "";
    const info = `
      <div class="seat-info" aria-hidden="true">
        <span class="name">${esc(name)}</span>
        <span class="stack">${fmt(stack)}</span>
      </div>`;
    // You just won this hand: a small button beside your name shares it.
    const shareable = isMe && h?.street === "complete" && this.pendingWin === null && !this.animating
      && (h.result?.won[HUMAN] ?? 0) > 0 && this.lastHand?.number === h.number;
    const share = shareable ? `<button class="seat-share" data-share aria-label="Share this hand">${icon(ICONS.share)}</button>` : "";
    el.innerHTML = isMe
      ? `<div class="seat-cards"></div><div class="seat-side"><div class="seat-id">${avatar}${info}${dealer}${share}</div></div>${timer}`
      : `<div class="seat-status" aria-hidden="true">${status}</div><div class="seat-face">${avatar}${dealer}</div>${info}<div class="seat-cards"></div>${timer}`;

    el.querySelector<HTMLButtonElement>("[data-share]")?.addEventListener("click", () => void this.shareHand());
    const cards = el.querySelector<HTMLElement>(".seat-cards")!;
    if (isMe && h && p.hole.length && p.status === "folded") {
      // Your folded hand stays in view, faintly.
      for (const c of p.hole) cards.append(cardEl(c, "lg", "is-folded-card"));
      cards.setAttribute("aria-label", `Your folded cards: ${cardList(p.hole)}`);
      cards.setAttribute("role", "group");
    } else if (h && p.cardCount && p.status !== "folded") {
      if (isMe) {
        for (const c of p.hole) cards.append(cardEl(c, "lg", mark(c)));
        cards.setAttribute("aria-label", `Your cards: ${cardList(p.hole)}`);
      } else {
        const reveal = p.hole.length > 0 && !this.holdReveal && !this.hideShown.has(p.id);
        if (reveal) for (const c of p.hole) cards.append(cardEl(c, "sm", mark(c)));
        else for (let i = 0; i < p.cardCount; i++) cards.append(cardBackEl("sm"));
        cards.setAttribute("aria-label", reveal ? `${p.name}'s cards: ${cardList(p.hole)}` : `${p.name}'s cards, face down`);
        if (reveal) cards.classList.add("is-revealed");
      }
      cards.setAttribute("role", "group");
    }
    if (isMe && h && p.hole.length) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = p.status === "folded" ? "You folded" : handHint(p.hole, h.board.slice(0, this.shownBoard));
      el.querySelector(".seat-side")!.append(hint);
    }
    return el;
  }

  /** Shrink the turn timer bar to the time left. */
  private renderTimer(): void {
    const bar = this.el.felt.querySelector<HTMLElement>(".timer i");
    const total = this.room?.turnMs ?? 30_000;
    if (!bar || this.turnDeadline === null) return;
    const left = Math.max(0, this.turnDeadline - Date.now());
    bar.style.transform = `scaleX(${left / total})`;
    bar.classList.toggle("is-low", left < 8000);
    const note = this.el.controls.querySelector<HTMLElement>(".turn-left");
    if (note) note.textContent = `${Math.ceil(left / 1000)}s`;
  }

  private renderControls(): void {
    const v = this.view;
    const c = this.el.controls;
    const legal = this.animating || this.sentAction ? null : v.legal;
    const me = v.seats[HUMAN];
    const online = this.online;
    const room = this.room;

    const sizing = !!legal?.canRaise && this.sizing;
    c.closest("#app")?.classList.toggle("is-sizing", sizing);

    const shell = (quick: string, note: string, row: string) => {
      c.innerHTML = `<p class="controls-note">${note}</p>${quick ? `<div class="row row--quick">${quick}</div>` : ""}<div class="row row--main">${row}</div>`;
    };
    const wire = () =>
      c.querySelectorAll<HTMLButtonElement>("button[data-do]").forEach((b) => {
        b.onclick = () => {
          switch (b.dataset.do) {
            case "next": void this.local?.next(); break;
            case "show": b.disabled = true; this.source?.show(); break;
            case "rebuy":
              b.disabled = true;
              this.saved.stats.rebuys++;
              this.persist();
              sfx.chips();
              this.source?.rebuy();
              this.say(online ? `You refuel ${fmt(START_STACK)} chips. You're back in from the next hand.` : `You rebuy for ${fmt(START_STACK)}.`);
              break;
            case "start": online?.startGame(); break;
            case "addbot": online?.addBot(); break;
            case "invite": void this.invite(); break;
            case "back": online?.back(); break;
            case "resume": online?.pause(false); break;
            case "solo": location.href = homeUrl(); break;
          }
        };
      });
    const disabledRow = ["Fold", "Check", "Raise"].map((t) => `<button class="btn" disabled>${label(t)}</button>`).join("");

    // Online, before the table has answered.
    if (online && !this.joined) {
      shell("", "", '<button class="btn btn--small" data-do="solo">Play solo instead</button>');
      return wire();
    }

    // The host paused the game.
    if (online && room?.paused) {
      if (room.seats[HUMAN]?.host) shell("", "You paused the game.", '<button class="btn btn--go" data-do="resume">Resume</button>');
      else shell("", "The host paused the game.", disabledRow);
      return wire();
    }

    // On a break (chosen, or after missing turns): one tap to come back.
    if (online && room?.seats[HUMAN]?.away) {
      shell("", "You are sitting out. Your seat and chips are saved.", `<button class="btn btn--go" data-do="back">I'm back</button>`);
      return wire();
    }

    // Online lobby: the host adds bots and starts; everyone can invite.
    if (online && room && !room.started) {
      const seated = room.seats.filter((s) => s.kind !== "open").length;
      if (room.seats[HUMAN]?.host) {
        shell(
          `<button class="btn btn--small" data-do="invite">Invite</button><button class="btn btn--small" data-do="addbot">Add bot</button>`,
          seated < 2 ? "Invite a friend or add a bot." : `${seated} players seated.`,
          `<button class="btn btn--go" data-do="start" ${seated < 2 ? "disabled" : ""}>Start game</button>`,
        );
      } else {
        shell(`<button class="btn btn--small" data-do="invite">Invite</button>`, "Waiting for the host to start.", disabledRow);
      }
      return wire();
    }

    if (!legal) {
      const h = v.hand;
      const running = !!h && h.street !== "complete";
      const broke = !!me && me.stack === 0 && (!running || me.status === "out");
      // Online the table keeps playing without you, so the refuel button must not
      // blink away while other players' moves animate.
      if (broke && (online || (!this.animating && !this.local?.busy))) {
        shell(
          "",
          online ? "You are out of chips. Refuel to get back in the game." : "You are out of chips.",
          `<button class="btn btn--go" data-do="rebuy">${online ? `Refuel ${fmt(START_STACK)} and rejoin` : `Rebuy ${fmt(START_STACK)}`}</button>`,
        );
        return wire();
      }
      // You won with everyone else folded: you may show your cards.
      const show = v.canShow && !this.animating ? '<button class="btn btn--small" data-do="show">Show my cards</button>' : "";
      if (!online && !this.animating && !this.local?.busy && viewBetweenHands(v)) {
        shell(show, "", `<button class="btn btn--go" data-do="next">${h ? "Next hand" : "Deal"}</button>`);
        return wire();
      }
      let note = "";
      if (online && running && me?.status === "out") note = "You're back in from the next hand.";
      else if (running && h!.toAct !== null && h!.toAct !== HUMAN) note = `Waiting for ${esc(v.seats[h!.toAct]?.name ?? "")}`;
      else if (online && !running) note = "Next hand starting soon.";
      shell(online && !running ? show : "", note, disabledRow);
      return wire();
    }

    if (sizing) this.renderSizing(legal!);
    else this.renderMoves(legal);
    this.renderTimer();
  }

  /** Step one: fold, check or call, or go on to choose a bet. Each says what it does. */
  private renderMoves(legal: LegalActions): void {
    const c = this.el.controls;
    const me = this.view.seats[HUMAN]!;
    const allInCall = !legal.canCheck && legal.toCall === me.stack;
    const note = legal.canCheck
      ? legal.isBet ? "No bets yet. You can check for free." : "Nothing more to pay. You can check for free."
      : allInCall ? `Calling takes your last ${fmt(legal.toCall)} chips.`
      : `Pay ${fmt(legal.toCall)} to stay in. ${fmt(this.totalPot())} to win.`;
    c.innerHTML = `
      <p class="controls-note"><span>${note}</span>${this.turnLeft()}</p>
      <div class="row row--main">
        <button class="btn btn--fold" data-act="fold" ${legal.canCheck ? "disabled" : ""}>${label("Fold", legal.canCheck ? "No need" : "Give up")}</button>
        ${legal.canCheck
          ? `<button class="btn btn--call" data-act="check">${label("Check", "Free")}</button>`
          : `<button class="btn btn--call" data-act="call">${label("Call", allInCall ? "All in" : "Stay in", legal.toCall)}</button>`}
        <button class="btn btn--raise" data-open="raise" ${legal.canRaise ? "" : "disabled"}>${label(legal.isBet ? "Bet" : "Raise", !legal.canRaise ? "Not now" : legal.isBet ? "Add chips" : "Bet more")}</button>
      </div>`;
    c.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) => {
      b.onclick = () => this.act({ type: b.dataset.act as "fold" | "check" | "call" });
    });
    c.querySelector<HTMLButtonElement>('[data-open="raise"]')!.onclick = () => {
      this.sizing = true;
      this.renderControls();
      c.querySelector<HTMLButtonElement>('[data-act="raise"]')?.focus({ preventScroll: true });
    };
  }

  /** Step two: pick a size, fine-tune it with minus and plus, confirm. */
  private renderSizing(legal: LegalActions): void {
    const c = this.el.controls;
    const me = this.view.seats[HUMAN]!;
    const choices = this.choices(legal);
    c.innerHTML = `
      <div class="row row--amount">
        <button class="btn btn--step" data-step="-1" aria-label="Less">-</button>
        <p class="amount" aria-live="polite"><b></b><span></span></p>
        <button class="btn btn--step" data-step="1" aria-label="More">+</button>
      </div>
      <div class="row row--sizes" role="group" aria-label="Bet size">${choices.map((s) => `
        <button class="btn btn--size" data-preset="${s.key}"><span class="btn-sub">${s.name}</span><span class="btn-amount">${fmt(s.to)}</span></button>`).join("")}
      </div>
      <div class="row row--confirm">
        <button class="btn btn--back" data-open="back">Back</button>
        <button class="btn btn--raise" data-act="raise"></button>
        ${this.turnLeft()}
      </div>`;

    const confirm = c.querySelector<HTMLButtonElement>('[data-act="raise"]')!;
    const [amount, left] = [c.querySelector<HTMLElement>(".amount b")!, c.querySelector<HTMLElement>(".amount span")!];
    const steps = [...c.querySelectorAll<HTMLButtonElement>("[data-step]")];
    const setTo = (to: number) => {
      this.raiseTo = Math.min(Math.max(to, legal.minRaiseTo), legal.maxRaiseTo);
      const all = this.raiseTo === legal.maxRaiseTo;
      const word = legal.isBet ? "Bet" : "Raise to";
      amount.textContent = fmt(this.raiseTo);
      left.textContent = all ? "All your chips" : `${fmt(me.stack + me.streetBet - this.raiseTo)} left after`;
      confirm.textContent = all ? `All in ${fmt(this.raiseTo)}` : `${word} ${fmt(this.raiseTo)}`;
      steps[0]!.disabled = this.raiseTo <= legal.minRaiseTo;
      steps[1]!.disabled = all;
      c.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) => {
        b.setAttribute("aria-pressed", String(choices.find((s) => s.key === b.dataset.preset)?.to === this.raiseTo));
      });
    };
    setTo(this.raiseTo);

    for (const b of steps) {
      const step = () => setTo(stepBet(this.raiseTo, Number(b.dataset.step) as 1 | -1, legal, this.view.bigBlind));
      // Hold to keep going.
      let timer = 0;
      let held = false;
      const stop = () => clearTimeout(timer);
      const repeat = () => {
        if (!b.isConnected || b.disabled) return;
        held = true;
        step();
        timer = window.setTimeout(repeat, 110);
      };
      b.onpointerdown = () => {
        held = false;
        stop();
        timer = window.setTimeout(repeat, 420);
      };
      b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
      b.onclick = () => {
        if (!held) step();
        held = false;
      };
    }
    c.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) => {
      b.onclick = () => setTo(choices.find((s) => s.key === (b.dataset.preset as SizeKey))!.to);
    });
    confirm.onclick = () => this.act({ type: "raise", to: this.raiseTo });
    c.querySelector<HTMLButtonElement>('[data-open="back"]')!.onclick = () => {
      this.closeSizing();
      c.querySelector<HTMLButtonElement>('[data-open="raise"]')?.focus({ preventScroll: true });
    };
  }

  private closeSizing(): void {
    if (!this.sizing) return;
    this.sizing = false;
    this.renderControls();
  }

  /** Every chip bet this hand, gathered or not. */
  private totalPot(): number {
    return this.view.seats.reduce((s, p) => s + p.committed, 0);
  }

  private choices(legal: LegalActions) {
    return sizeChoices(legal, this.totalPot(), this.view.hand!.currentBet);
  }

  private turnLeft(): string {
    return this.online && this.turnDeadline !== null ? '<span class="turn-left" aria-hidden="true"></span>' : "";
  }
}

/** Button text: what it's called, how much (if any), and what it means in plain words. */
function label(verb: string, meaning = "", amount?: number): string {
  return `<span class="btn-verb">${verb}</span>${amount === undefined ? "" : `<span class="btn-amount">${fmt(amount)}</span>`}${
    meaning ? `<span class="btn-sub">${meaning}</span>` : ""}`;
}

function tagText(kind: string): string {
  switch (kind) {
    case "sb": return "SB";
    case "bb": return "BB";
    default: return kind[0]!.toUpperCase() + kind.slice(1);
  }
}

function actionText(name: string, isMe: boolean, kind: string, amount: number, allIn: boolean): string {
  const who = isMe ? "You" : name;
  const s = isMe ? "" : "s";
  if (allIn && kind !== "fold" && kind !== "check") return `${who} ${isMe ? "go" : "goes"} all in for ${fmt(amount)}.`;
  switch (kind) {
    case "fold": return `${who} fold${s}.`;
    case "check": return `${who} check${s}.`;
    case "call": return `${who} call${s} ${fmt(amount)}.`;
    case "bet": return `${who} bet${s} ${fmt(amount)}.`;
    default: return `${who} raise${s} to ${fmt(amount)}.`;
  }
}

function resultText(view: TableView, r: HandResult): string {
  const name = (seat: number) => (seat === HUMAN ? "You" : view.seats[seat]?.name ?? "");
  const verb = (seat: number) => (seat === HUMAN ? "win" : "wins");
  const first = r.pots[0];
  if (!first) return "";
  // One player took every pot: say it once, with the total.
  if (first.winners.length === 1 && r.pots.every((p) => p.winners.length === 1 && p.winners[0] === first.winners[0])) {
    const w = first.winners[0]!;
    const total = r.pots.reduce((s, p) => s + p.amount, 0);
    return `${name(w)} ${verb(w)} ${fmt(total)}${first.handText ? ` with ${lowerFirst(first.handText)}` : ""}.`;
  }
  return r.pots
    .map((pot, i) => {
      const tag = r.pots.length > 1 ? (i === 0 ? "Main pot: " : r.pots.length > 2 ? `Side pot ${i}: ` : "Side pot: ") : "";
      const how = pot.handText ? ` with ${lowerFirst(pot.handText)}` : "";
      if (pot.winners.length > 1) {
        // "You, Pebble and Bo": you first, commas, "and" before the last.
        const names = [...pot.winners].sort((a, b) => (a === HUMAN ? -1 : b === HUMAN ? 1 : 0)).map(name);
        const list = names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join(" and ");
        return `${tag}Split. ${list} each win ${fmt(pot.shares[pot.winners.length - 1]!)}${how}.`;
      }
      const w = pot.winners[0]!;
      return `${tag}${name(w)} ${verb(w)} ${fmt(pot.amount)}${how}.`;
    })
    .join(" ");
}

function lowerFirst(s: string): string {
  return s[0]!.toLowerCase() + s.slice(1);
}

/** Short description of your current hand under your cards. */
function handHint(hole: Card[], board: Card[]): string {
  if (board.length >= 3) return evaluateHand([...hole, ...board]).name;
  const [a, b] = hole;
  if (!a || !b) return "";
  if (a.rank === b.rank) return `Pair of ${rankName(a.rank, true)}`;
  const hi = a.rank > b.rank ? a : b;
  const lo = hi === a ? b : a;
  const name = rankName(hi.rank);
  return `${name[0]!.toUpperCase()}${name.slice(1)}, ${rankName(lo.rank)}${a.suit === b.suit ? " suited" : ""}`;
}
