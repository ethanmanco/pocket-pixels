import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the browser's audio, recording what the game asks of it.
class FakeContext {
  static made: FakeContext[] = [];
  state: AudioContextState = "running";
  currentTime = 0;
  sampleRate = 44100;
  destination = {};
  resumed = 0;
  closed = 0;
  started = 0;
  constructor() {
    FakeContext.made.push(this);
  }
  resume() { this.resumed++; return Promise.resolve(); }
  close() { this.closed++; this.state = "closed"; return Promise.resolve(); }
  createGain() { return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x }; }
  createBuffer() { return { getChannelData: () => new Float32Array(8) }; }
  createBufferSource() { return { connect: (x: unknown) => x, start: () => this.started++, stop() {} }; }
  createOscillator() {
    return { type: "", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x, start: () => this.started++, stop() {} };
  }
  createBiquadFilter() { return { type: "", frequency: { value: 0 }, connect: (x: unknown) => x }; }
}

let clock = 0;
beforeEach(() => {
  FakeContext.made = [];
  clock = 0;
  vi.resetModules();
  vi.stubGlobal("window", { AudioContext: FakeContext });
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const load = () => import("../src/ui/sfx");

describe("sound", () => {
  it("starts on the first tap and plays", async () => {
    const s = await load();
    s.unlockAudio();
    expect(FakeContext.made).toHaveLength(1);
    const before = FakeContext.made[0]!.started;
    s.sfx.turn();
    expect(FakeContext.made[0]!.started).toBeGreaterThan(before);
  });

  it("wakes up after an iPhone interruption, not just a pause", async () => {
    const s = await load();
    s.unlockAudio();
    const c = FakeContext.made[0]!;
    c.state = "interrupted" as AudioContextState;
    s.unlockAudio();
    expect(c.resumed).toBeGreaterThan(0);
    expect(FakeContext.made).toHaveLength(1);
  });

  it("turning sound off and on throws the old audio away and starts fresh", async () => {
    const s = await load();
    s.unlockAudio();
    const old = FakeContext.made[0]!;
    s.setMuted(true);
    s.resetAudio();
    s.setMuted(false);
    s.unlockAudio();
    expect(old.closed).toBe(1);
    expect(FakeContext.made).toHaveLength(2);
    const fresh = FakeContext.made[1]!;
    const before = fresh.started;
    s.sfx.chips();
    expect(fresh.started).toBeGreaterThan(before);
  });

  it("rebuilds audio whose clock has stopped", async () => {
    const s = await load();
    s.unlockAudio();
    s.unlockAudio(); // first look at the clock
    clock = 5000; // five seconds later, the audio clock hasn't moved
    s.unlockAudio();
    expect(FakeContext.made).toHaveLength(2);
  });

  it("keeps audio whose clock is moving", async () => {
    const s = await load();
    s.unlockAudio();
    s.unlockAudio();
    clock = 5000;
    FakeContext.made[0]!.currentTime = 5;
    s.unlockAudio();
    expect(FakeContext.made).toHaveLength(1);
  });

  it("plays nothing while muted", async () => {
    const s = await load();
    s.setMuted(true);
    s.unlockAudio();
    const c = FakeContext.made[0]!;
    const before = c.started;
    s.sfx.win();
    expect(c.started).toBe(before);
  });
});

describe("silent switch", () => {
  it("asks newer iPhones to play past the switch, and to follow it again when turned off", async () => {
    const session = { type: "auto" };
    vi.stubGlobal("navigator", { audioSession: session });
    const s = await load();
    s.setLoud(true);
    expect(session.type).toBe("playback");
    s.setLoud(false);
    expect(session.type).toBe("auto");
  });

  it("on older iPhones plays a silent clip on the next tap once sound is turned on", async () => {
    const played: string[] = [];
    vi.stubGlobal("navigator", {});
    URL.createObjectURL = () => "blob:silence";
    vi.stubGlobal("Blob", class { constructor(public parts: unknown[]) {} });
    vi.stubGlobal("Audio", class {
      loop = false;
      constructor(public src: string) {}
      setAttribute() {}
      play() { played.push(this.src); return Promise.resolve(); }
      pause() {}
    });
    const s = await load();
    s.unlockAudio();
    expect(played).toHaveLength(0);
    s.setLoud(true);
    s.unlockAudio();
    expect(played).toEqual(["blob:silence"]);
  });
});
