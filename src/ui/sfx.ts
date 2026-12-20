// Chiptune sound effects synthesized with Web Audio: square and triangle
// waves plus a little noise. No audio files.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let noiseBuffer: AudioBuffer | null = null;

export function setMuted(value: boolean): void {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted(): boolean {
  return muted;
}

// ------------------------------------------------------------- silent switch
// On iPhone, game sound follows the silent switch. Turning sound on with the
// game's own button means "I want sound", so from then on it plays anyway:
// newer iPhones have a setting for that (navigator.audioSession); older ones
// play like a video does once a silent clip is playing.

let loud = false;
let silentClip: HTMLAudioElement | null = null;

type AudioSessionLike = { type: string };
const audioSession = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession);

/** Play even with the silent switch on (true), or follow it (false). */
export function setLoud(on: boolean): void {
  loud = on;
  const session = audioSession();
  if (session) {
    try {
      session.type = on ? "playback" : "auto";
    } catch {
      // Not allowed here: sound just follows the switch.
    }
  } else if (!on) {
    silentClip?.pause();
  }
}

export function isLoud(): boolean {
  return loud;
}

/** A tenth of a second of silence, as a WAV file. */
function silence(): string {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + samples, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, "data"); view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

/** Older iPhones: keep a silent clip looping, which moves game sound past the switch. Needs a tap. */
function playSilentClip(): void {
  if (audioSession() || typeof Audio === "undefined") return;
  try {
    if (!silentClip) {
      silentClip = new Audio(silence());
      silentClip.loop = true;
      silentClip.setAttribute("playsinline", "");
    }
    void silentClip.play().catch(() => {});
  } catch {
    silentClip = null;
  }
}

/** The audio clock at the last tap, to spot a clock that has stopped. */
let lastTap: { audio: number; wall: number } | null = null;

function build(): boolean {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return true;
}

/** Throw the audio away; the next tap builds it fresh. Turning sound off and on does this. */
export function resetAudio(): void {
  const old = ctx;
  ctx = null;
  master = null;
  noiseBuffer = null;
  lastTap = null;
  try {
    void old?.close().catch(() => {});
  } catch {
    // Already closed.
  }
}

/**
 * iOS can leave the audio "running" with its clock stopped after an
 * interruption: nothing plays, and nothing says why. Seen between two taps
 * more than a second apart.
 */
function stalled(c: AudioContext): boolean {
  if (c.state !== "running") {
    lastTap = null;
    return false;
  }
  const now = performance.now();
  const before = lastTap;
  lastTap = { audio: c.currentTime, wall: now };
  return !!before && now - before.wall > 1000 && c.currentTime === before.audio;
}

/**
 * Browsers only allow audio after a tap, so this runs on every tap. It starts
 * the audio the first time, wakes it after a pause (phones pause it for calls,
 * Siri, other apps' sound or the lock screen, and iOS calls that "interrupted",
 * not "suspended"), and rebuilds it if it is closed or stuck.
 */
export function unlockAudio(): void {
  try {
    if (loud && !muted) playSilentClip();
    if (ctx && (ctx.state === "closed" || stalled(ctx))) resetAudio();
    if (!ctx && !build()) return;
    const c = ctx!;
    if (c.state !== "running") void c.resume().catch(() => {});
    // A silent blip inside the tap wakes iOS audio for good.
    const blip = c.createBufferSource();
    blip.buffer = c.createBuffer(1, 1, c.sampleRate);
    blip.connect(c.destination);
    blip.start();
  } catch {
    resetAudio();
  }
}

function ready(): AudioContext | null {
  if (muted || !ctx || !master || ctx.state === "closed") return null;
  // Not awake yet (the tap that wakes it is still settling): sounds wait and play once it is.
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  return ctx;
}

function tone(
  freq: number,
  at: number,
  dur: number,
  opts: { type?: OscillatorType; vol?: number; to?: number } = {},
): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = opts.type ?? "square";
  osc.frequency.setValueAtTime(freq, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
  const vol = opts.vol ?? 0.12;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(master!);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(at: number, dur: number, vol: number, highpass: number): void {
  const c = ready();
  if (!c) return;
  if (!noiseBuffer) {
    noiseBuffer = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = c.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = highpass;
  const gain = c.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(gain).connect(master!);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const sfx = {
  /** A card sliding across the felt. */
  deal(at = 0): void {
    noise(at, 0.06, 0.25, 3000);
    tone(1400, at, 0.03, { vol: 0.03 });
  },
  /** A card turning over. */
  flip(at = 0): void {
    noise(at, 0.04, 0.2, 2000);
    tone(700, at + 0.01, 0.05, { type: "triangle", vol: 0.1, to: 1100 });
  },
  /** Chips hitting the table. */
  chips(): void {
    tone(1800, 0, 0.04, { vol: 0.06 });
    tone(2400, 0.05, 0.04, { vol: 0.05 });
    noise(0, 0.05, 0.12, 5000);
  },
  /** Two knocks on the table. */
  check(): void {
    tone(180, 0, 0.06, { type: "triangle", vol: 0.25 });
    tone(180, 0.1, 0.06, { type: "triangle", vol: 0.25 });
  },
  fold(): void {
    tone(440, 0, 0.14, { type: "triangle", vol: 0.12, to: 180 });
  },
  /** A bet or raise: chips, and a thruster zap. */
  raise(): void {
    sfx.chips();
    tone(330, 0.02, 0.14, { type: "triangle", vol: 0.08, to: 990 });
  },
  allIn(): void {
    tone(262, 0, 0.3, { vol: 0.08, to: 1046 });
    tone(392, 0.05, 0.3, { vol: 0.05, to: 1568 });
    noise(0, 0.28, 0.14, 180);
  },
  /** A strong starting hand: a quick twinkle, a lift-off for pocket aces. */
  goodStart(rockets: boolean): void {
    if (rockets) {
      noise(0, 0.4, 0.1, 600);
      tone(220, 0, 0.45, { type: "triangle", vol: 0.08, to: 1760 });
    }
    tone(1319, rockets ? 0.3 : 0, 0.06, { type: "triangle", vol: 0.06 });
    tone(1760, rockets ? 0.37 : 0.07, 0.1, { type: "triangle", vol: 0.06 });
  },
  /** Lightning between matching cards: a short electric crackle. */
  zap(): void {
    noise(0, 0.05, 0.07, 3000);
    noise(0.07, 0.04, 0.05, 3000);
    noise(0.15, 0.06, 0.04, 2500);
    tone(1400, 0, 0.12, { type: "square", vol: 0.025, to: 220 });
  },
  /** You made a hand: a short rising chime, higher for better hands (category 1 to 8). */
  made(category: number): void {
    this.zap();
    const base = 523 * 2 ** (category / 12);
    [1, 1.25, 1.5].forEach((m, i) => tone(base * m, i * 0.06, 0.08, { vol: 0.05 }));
    tone(base * 2, 0.18, 0.18, { type: "triangle", vol: 0.06 });
  },
  /** A lucky hand at showdown: a longer, higher fanfare for rarer hands (tier 1 to 7). */
  lucky(tier: number): void {
    const scale = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];
    const notes = scale.slice(0, Math.min(scale.length, tier + 3));
    notes.forEach((f, i) => tone(f, i * 0.07, 0.1, { vol: 0.07 }));
    const end = notes.length * 0.07;
    tone(notes.at(-1)! * 2, end, 0.35, { type: "triangle", vol: 0.08 });
    for (let i = 0; i < tier; i++) tone(2093 + i * 180, end + 0.08 + i * 0.05, 0.05, { type: "triangle", vol: 0.035 });
    if (tier >= 6) noise(end, 0.3, 0.1, 4000);
  },
  /** It's your turn. */
  turn(): void {
    tone(988, 0, 0.08, { vol: 0.07 });
    tone(1319, 0.09, 0.12, { vol: 0.07 });
  },
  /** The pot sliding to the winner. */
  potSlide(): void {
    for (let i = 0; i < 4; i++) tone(1600 + i * 200, i * 0.05, 0.04, { vol: 0.04 });
  },
  /** You won the pot. */
  win(): void {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => tone(f, i * 0.08, i === notes.length - 1 ? 0.3 : 0.09, { vol: 0.09 }));
  },
};
