/**
 * Hollow Creek's and the Long Road's sounds, made on the spot with Web Audio (nothing to download),
 * like the night recordings (night-sound.ts) and the pack chimes: voices that blip as the townsfolk
 * talk, the shop-door bell, the car, the camera, the register, Bigfoot in the trees, the town at
 * day and at night. One switch turns them all off (kept on the phone).
 *
 * Custom sounds: a file in public/sounds/ named in its manifest.json (e.g. "door-bell" for
 * door-bell.mp3) plays instead of the made-up one. Until a file is there, the made-up one plays.
 */
import { schedule as morseSchedule } from "@/lib/morse";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const KEY = "hollow-sound";
const subs = new Set<() => void>();

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* fine */
  }
  if (!on) {
    stopAmbience();
    stopRoomAmbience();
  }
  subs.forEach((f) => f());
}
/** Your levels for each sound (1 is as made, 0 silent, 2 twice as loud), and for everything. */
const LEVELS = "sfx-levels";
export type Levels = Record<string, number>;
export function levels(): Levels {
  try {
    return JSON.parse(localStorage.getItem(LEVELS) || "{}") as Levels;
  } catch {
    return {};
  }
}
export function setLevel(name: string, v: number) {
  const next = { ...levels(), [name]: Math.max(0, Math.min(2, v)) };
  try {
    localStorage.setItem(LEVELS, JSON.stringify(next));
  } catch {
    /* fine */
  }
  if (master) master.gain.value = BASE * (next.all ?? 1);
  subs.forEach((f) => f());
}
const levelOf = (name: string) => levels()[name] ?? 1;
const BASE = 0.55;

export function onSoundChange(f: () => void) {
  subs.add(f);
  return () => void subs.delete(f);
}

// Out of sight, out of earshot: when the app goes to the background (or the phone locks), every sound
// stops, including the town's birds and crickets, and nothing starts again until it's back on screen.
let away = false;
function goAway(on: boolean) {
  away = on;
  if (!ctx) return;
  if (on) void ctx.suspend().catch(() => {});
  else if (soundOn()) void ctx.resume().catch(() => {});
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => goAway(document.hidden));
  window.addEventListener("pagehide", () => goAway(true));
  window.addEventListener("pageshow", () => goAway(document.hidden));
  // In the Android app, the app's own pause and resume (the WebView doesn't always say it's hidden).
  void import("@capacitor/core")
    .then(({ Capacitor }) => (Capacitor.isNativePlatform() ? import("@capacitor/app") : null))
    .then((m) => {
      if (!m) return;
      void m.App.addListener("pause", () => goAway(true));
      void m.App.addListener("resume", () => goAway(false));
    })
    .catch(() => {});
}

function ac(): AudioContext | null {
  if (typeof window === "undefined" || !soundOn() || away) return null;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    if (!master) {
      master = ctx.createGain();
      master.gain.value = BASE * levelOf("all");
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- custom sound files
let manifest: Promise<Set<string>> | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
function files(): Promise<Set<string>> {
  manifest ??= fetch("/sounds/manifest.json")
    .then((r) => (r.ok ? r.json() : []))
    .then((names: string[]) => new Set(names))
    .catch(() => new Set<string>());
  return manifest;
}
function buffer(a: AudioContext, name: string): Promise<AudioBuffer | null> {
  let job = buffers.get(name);
  if (!job) {
    job = fetch(`/sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => a.decodeAudioData(b))
      .catch(() => null);
    buffers.set(name, job);
  }
  return job;
}
/**
 * Load the sound list early, and the recordings a screen is about to need (names starting with
 * these), so the first one plays on time. Everything else loads the first time it plays: all 116
 * at once would be megabytes to download and far more to hold in memory on a phone.
 */
export function preloadSounds(prefixes: string[] = []) {
  const a = ac();
  if (!a) return;
  void files().then((have) => have.forEach((n) => prefixes.some((p) => n.startsWith(p)) && void buffer(a, n)));
}
/** Play the custom file for `name` if there is one, else the made-up sound. */
function play(name: string, made: (a: AudioContext) => void, vol = 1, level = name) {
  const a = ac();
  if (!a) return;
  const lv = levelOf(level);
  if (lv <= 0) return;
  const makeUp = () => {
    const g = a.createGain();
    g.gain.value = lv;
    g.connect(master!);
    out = g;
    try {
      made(a);
    } finally {
      out = null;
    }
  };
  void files().then(async (have) => {
    if (!have.has(name)) return makeUp();
    const b = await buffer(a, name);
    if (!b) return makeUp();
    const src = a.createBufferSource();
    const g = a.createGain();
    g.gain.value = vol * lv;
    src.buffer = b;
    // A little variety, so repeated sounds don't feel stamped out.
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    src.connect(g).connect(master!);
    src.start();
  });
}

/** Where the made-up sounds go: the sound's own level, then the master. */
let out: AudioNode | null = null;
const dest = () => out ?? master!;

function tone(a: AudioContext, { f, t = 0, dur = 0.12, type = "sine", vol = 0.2, to, attack = 0.005 }: { f: number; t?: number; dur?: number; type?: OscillatorType; vol?: number; to?: number; attack?: number }) {
  const o = a.createOscillator();
  const g = a.createGain();
  const t0 = a.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(dest());
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function noise(a: AudioContext, { t = 0, dur = 0.2, vol = 0.2, freq = 1200, q = 0.8, type = "bandpass", attack = 0.005 }: { t?: number; dur?: number; vol?: number; freq?: number; q?: number; type?: BiquadFilterType; attack?: number }) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  const t0 = a.currentTime + t;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(dest());
  src.start(t0, Math.random());
  src.stop(t0 + dur + 0.05);
}

/** One syllable of someone talking: a soft blip at their pitch, a little different each time. */
export function voice(pitch: number, ch: string, who?: string) {
  play(who ? `voice-${who}` : "voice", (a) => blip(a, pitch, ch), 0.5, "voice");
}
function blip(a: AudioContext, pitch: number, ch: string) {
  const vowel = "aeiouy".includes(ch.toLowerCase());
  const f = 190 * pitch * (vowel ? 1.18 : 1) * (0.94 + Math.random() * 0.12);
  tone(a, { f, dur: 0.055, type: "triangle", vol: 0.07, to: f * 0.92 });
}

/** A tap on something in the town. */
export function tap() {
  play("tap", (a) => {
    noise(a, { dur: 0.035, vol: 0.08, freq: 2400, q: 2 });
  });
}

// ---------------------------------------------------------------- the darkroom bench
/** The darkroom timer's tick. */
export function timerTick(hi = false) {
  play("timer-tick", (a) => tone(a, { f: hi ? 1760 : 1320, dur: 0.05, type: "square", vol: 0.02 }), 1, "darkroom");
}
/** The print sliding into a tray: a slosh. */
export function slosh() {
  play("slosh", (a) => {
    noise(a, { dur: 0.45, vol: 0.12, freq: 700, q: 0.7, attack: 0.04 });
    noise(a, { t: 0.12, dur: 0.3, vol: 0.06, freq: 1600, q: 1, attack: 0.03 });
  }, 1, "darkroom");
}
/** Running water over the print. */
export function rinse() {
  play("rinse", (a) => noise(a, { dur: 0.7, vol: 0.08, freq: 2600, q: 0.4, attack: 0.08 }), 1, "darkroom");
}
/** A clothespin snapping onto the line. */
export function clip() {
  play("clip", (a) => (noise(a, { dur: 0.03, vol: 0.16, freq: 3200, q: 3 }), noise(a, { t: 0.04, dur: 0.05, vol: 0.06, freq: 900, q: 2 })), 1, "darkroom");
}
/** The enlarger lamp switching on. */
export function lampOn() {
  play("lamp-on", (a) => (noise(a, { dur: 0.04, vol: 0.12, freq: 1800, q: 2 }), tone(a, { f: 120, t: 0.02, dur: 0.4, vol: 0.02 })), 1, "darkroom");
}

/** The bell over a shop door, as you go in. */
export function doorBell() {
  play("door-bell", (a) => {
    tone(a, { f: 1568, dur: 0.9, vol: 0.06 });
    tone(a, { f: 2093, t: 0.07, dur: 0.8, vol: 0.05 });
    tone(a, { f: 1568, t: 0.16, dur: 0.6, vol: 0.035 });
    noise(a, { dur: 0.06, vol: 0.05, freq: 300, q: 1, type: "lowpass" }); // the door
  });
}

/** A sheet sliding up: the phone, the backpack, the album. */
export function swoosh() {
  play("sheet", (a) => {
    noise(a, { dur: 0.22, vol: 0.05, freq: 900, q: 0.6, attack: 0.08 });
  });
}

/** The car to the next stop: the engine turns over, pulls away, and fades down the road. */
export function drive() {
  play("drive", (a) => {
    const o = a.createOscillator();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    const t0 = a.currentTime;
    o.type = "sawtooth";
    o.frequency.setValueAtTime(42, t0);
    o.frequency.linearRampToValueAtTime(70, t0 + 0.5);
    o.frequency.linearRampToValueAtTime(58, t0 + 1.4);
    f.type = "lowpass";
    f.frequency.value = 320;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.6);
    o.connect(f).connect(g).connect(master!);
    o.start(t0);
    o.stop(t0 + 1.7);
    noise(a, { dur: 1.5, vol: 0.05, freq: 500, q: 0.5, type: "lowpass", attack: 0.3 }); // tires on gravel
  });
}

/** The camera: the shutter's click-clack and the film advancing. */
export function shutter() {
  play("shutter", (a) => {
    noise(a, { dur: 0.03, vol: 0.25, freq: 3500, q: 1.5 });
    noise(a, { t: 0.06, dur: 0.04, vol: 0.18, freq: 2200, q: 1.5 });
    for (let i = 0; i < 4; i++) noise(a, { t: 0.18 + i * 0.05, dur: 0.02, vol: 0.06, freq: 1600, q: 3 });
  });
}

/** The register: money for a photo. */
export function cash() {
  play("cash", (a) => {
    noise(a, { dur: 0.05, vol: 0.1, freq: 1800, q: 2 });
    tone(a, { f: 2637, t: 0.08, dur: 0.5, vol: 0.06 });
    tone(a, { f: 3136, t: 0.14, dur: 0.6, vol: 0.05 });
  });
}

/** It got away. */
export function lost() {
  play("got-away", (a) => {
    tone(a, { f: 330, dur: 0.35, type: "triangle", vol: 0.08, to: 247 });
    tone(a, { f: 247, t: 0.3, dur: 0.6, type: "triangle", vol: 0.07, to: 185 });
  });
}

/** Something big in the trees: branches, two heavy steps. */
export function bigfoot() {
  play("bigfoot", (a) => {
    noise(a, { dur: 0.7, vol: 0.09, freq: 1400, q: 0.7, attack: 0.15 });
    tone(a, { f: 70, t: 0.35, dur: 0.25, vol: 0.18, to: 40 });
    tone(a, { f: 64, t: 0.8, dur: 0.25, vol: 0.15, to: 38 });
  });
}

/** A strange event: a wavering note that doesn't resolve. */
export function eerie() {
  play("strange", (a) => {
    tone(a, { f: 466, dur: 1.4, vol: 0.04, to: 440, attack: 0.3 });
    tone(a, { f: 698, t: 0.2, dur: 1.2, vol: 0.025, to: 659, attack: 0.3 });
  });
}

/** The legend: a low drone and something high, like wind in cables. */
export function legend() {
  play("legend", (a) => {
    tone(a, { f: 55, dur: 3, type: "sawtooth", vol: 0.05, attack: 0.8 });
    tone(a, { f: 1760, t: 0.5, dur: 2.2, vol: 0.015, to: 1661, attack: 0.6 });
    noise(a, { dur: 3, vol: 0.03, freq: 700, q: 4, attack: 1 });
  });
}

// The town at day (birds) and at night (crickets), very quietly, while Hollow Creek is open.
let amb: number | null = null;
let ambSrc: AudioBufferSourceNode | null = null;
export function startAmbience(night: boolean) {
  stopAmbience();
  if (!soundOn() || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const a0 = ac();
  if (!a0) return;
  // A recorded loop if there is one (ambience-day / ambience-night), else birds or crickets made up.
  const name = night ? "ambience-night" : "ambience-day";
  void files().then(async (have) => {
    if (!have.has(name)) return;
    const b = await buffer(a0, name);
    if (!b || amb === null) return;
    window.clearInterval(amb);
    const src = a0.createBufferSource();
    const g = a0.createGain();
    g.gain.value = 0.35 * levelOf("ambience");
    src.buffer = b;
    src.loop = true;
    src.connect(g).connect(master!);
    src.start();
    ambSrc = src;
  });
  const step = () =>
    play(
      "ambience-made",
      (a) => {
        if (night) {
          // A cricket: three quick chirps.
          const f = 4200 + Math.random() * 600;
          for (let i = 0; i < 3; i++) tone(a, { f, t: i * 0.06, dur: 0.035, vol: 0.012 });
        } else {
          // A bird: a little up-and-down whistle.
          const f = 2200 + Math.random() * 1400;
          tone(a, { f, dur: 0.09, vol: 0.014, to: f * 1.3 });
          tone(a, { f: f * 1.2, t: 0.12, dur: 0.12, vol: 0.012, to: f * 0.9 });
        }
      },
      1,
      "ambience",
    );
  amb = window.setInterval(step, night ? 900 : 2600);
}
export function stopAmbience() {
  if (amb !== null) window.clearInterval(amb);
  amb = null;
  try {
    ambSrc?.stop();
  } catch {
    /* already stopped */
  }
  ambSrc = null;
}

// ---------------------------------------------------------------- your station's room
/** A note of a little tune: a soft plucked tone. */
const pluck = (a: AudioContext, f: number, t: number, vol = 0.07, dur = 0.35) => tone(a, { f, t, dur, type: "triangle", vol });
const wood = (a: AudioContext, t = 0, f = 900) => noise(a, { t, dur: 0.06, vol: 0.12, freq: f, q: 3 });
const creak = (a: AudioContext, t = 0) => tone(a, { f: 180, t, dur: 0.45, type: "sawtooth", vol: 0.018, to: 240, attack: 0.08 });
const chime = (a: AudioContext, f: number, t = 0) => {
  tone(a, { f, t, dur: 1.6, vol: 0.06 });
  tone(a, { f: f * 2.01, t, dur: 1.1, vol: 0.02 });
};
const crackle = (a: AudioContext, n = 6) => {
  for (let i = 0; i < n; i++) noise(a, { t: Math.random() * 0.9, dur: 0.02 + Math.random() * 0.03, vol: 0.05 + Math.random() * 0.08, freq: 1500 + Math.random() * 3000, q: 1.5 });
};
const bubble = (a: AudioContext, t = 0) => {
  const f = 500 + Math.random() * 500;
  tone(a, { f, t, dur: 0.08, vol: 0.05, to: f * 2.2 });
};
/** What each piece in your room sounds like when you tap it. */
const PIECE: Record<string, (a: AudioContext) => void> = {
  jukebox: (a) => [392, 494, 587, 494, 440, 523, 659, 587].forEach((f, i) => pluck(a, f, i * 0.2, 0.06, 0.3)),
  "grand-piano": (a) => [262, 330, 392, 523, 392, 330].forEach((f, i) => tone(a, { f, t: i * 0.14, dur: 0.9, vol: 0.05 })),
  typewriter: (a) => {
    for (let i = 0; i < 7; i++) wood(a, i * 0.09 + Math.random() * 0.03, 2600);
    tone(a, { f: 2100, t: 0.75, dur: 0.5, vol: 0.05 });
  },
  "ham-radio": (a) => {
    noise(a, { dur: 0.9, vol: 0.05, freq: 1800, q: 0.4 });
    [0, 0.12, 0.2, 0.4, 0.48].forEach((t, i) => tone(a, { f: 700, t: 0.3 + t, dur: i % 2 ? 0.05 : 0.12, type: "square", vol: 0.02 }));
  },
  rocker: (a) => (creak(a), creak(a, 0.6)),
  cot: (a) => creak(a),
  "antler-throne": (a) => creak(a),
  "lumber-recliner": (a) => (creak(a), noise(a, { t: 0.1, dur: 0.3, vol: 0.03, freq: 400, q: 0.5 })),
  "grandfather-clock": (a) => [523, 659, 587, 392].forEach((f, i) => chime(a, f, i * 0.55)),
  "lookout-bell": (a) => chime(a, 880),
  "survey-buoy": (a) => (chime(a, 440), chime(a, 446, 0.02)),
  "crystal-chandelier": (a) => [2400, 3000, 2700, 3300].forEach((f, i) => tone(a, { f, t: i * 0.09, dur: 0.4, vol: 0.02 })),
  "beaded-curtain": (a) => {
    for (let i = 0; i < 10; i++) wood(a, Math.random() * 0.4, 3000 + Math.random() * 2000);
  },
  "chest-wood": (a) => (creak(a), wood(a, 0.35, 300)),
  "chest-trunk": (a) => (creak(a), wood(a, 0.35, 300)),
  "chest-strongbox": (a) => [0, 0.1, 0.2].forEach((t) => wood(a, t, 4000)),
  telescope: (a) => tone(a, { f: 300, dur: 0.4, type: "sawtooth", vol: 0.012, to: 600 }),
  "gilded-telescope": (a) => tone(a, { f: 300, dur: 0.4, type: "sawtooth", vol: 0.012, to: 600 }),
  icebox: (a) => (wood(a, 0, 250), wood(a, 0.05, 2000)),
  fireplace: (a) => crackle(a, 9),
  woodstove: (a) => (crackle(a, 6), wood(a, 0, 220)),
  "camp-stove": (a) => tone(a, { f: 1800, dur: 1.2, vol: 0.03, to: 2300, attack: 0.3 }),
  "lake-aquarium": (a) => {
    for (let i = 0; i < 5; i++) bubble(a, i * 0.12 + Math.random() * 0.05);
  },
  "computer-desk": (a) => (tone(a, { f: 880, dur: 0.15, type: "square", vol: 0.02 }), tone(a, { f: 1320, t: 0.16, dur: 0.2, type: "square", vol: 0.02 })),
  "coffee-table": (a) => noise(a, { dur: 0.25, vol: 0.06, freq: 3500, q: 0.6, attack: 0.05 }),
  bookshelf: (a) => noise(a, { dur: 0.25, vol: 0.06, freq: 3500, q: 0.6, attack: 0.05 }),
  "specimen-shelf": (a) => [0, 0.08].forEach((t) => tone(a, { f: 2600 + Math.random() * 600, t, dur: 0.25, vol: 0.03 })),
  "trophy-shelf": (a) => tone(a, { f: 3100, dur: 0.4, vol: 0.03 }),
  "pack-hook": (a) => noise(a, { dur: 0.3, vol: 0.06, freq: 2500, q: 1, attack: 0.02 }),
  "hay-bale": (a) => noise(a, { dur: 0.4, vol: 0.05, freq: 5000, q: 0.4, attack: 0.05 }),
  "scratching-post": (a) => [0, 0.15, 0.3].forEach((t) => noise(a, { t, dur: 0.1, vol: 0.05, freq: 4200, q: 0.8 })),
  "oil-lamp": (a) => wood(a, 0, 3000),
  "lava-lamp": (a) => wood(a, 0, 3000),
  "brass-lantern": (a) => wood(a, 0, 3000),
  "open-sign": (a) => creak(a),
  "spirit-table": (a) => tone(a, { f: 220, dur: 1.4, vol: 0.04, to: 160, attack: 0.3 }),
  "great-lens": (a) => tone(a, { f: 110, dur: 1.2, vol: 0.05, attack: 0.2 }),
  "fire-finder": (a) => [0, 0.06, 0.12, 0.18].forEach((t) => wood(a, t, 3500)),
};
export const pieceSound = (id: string) => play(`room-${id}`, (a) => (PIECE[id] ?? ((x: AudioContext) => wood(x, 0, 700)))(a), 1, "room");

let roomTimers: number[] = [];
let rainSrc: AudioBufferSourceNode | null = null;
let roomLoops: AudioBufferSourceNode[] = [];
/** Your room's own sounds while you're in it: the fire, the clock, the aquarium, rain on the roof.
 * Recorded loops (fireplace.mp3 and friends in public/sounds) play when present; the made-up
 * crackles and ticks cover for any that aren't. */
let roomGen = 0;
export function startRoomAmbience(o: { fire: boolean; clock: boolean; bubbles: boolean; rain: boolean }) {
  stopRoomAmbience();
  // The recordings load in the background: if the room's been left (or its sounds changed) by the
  // time one's ready, it doesn't start.
  const gen = roomGen;
  const live = () => gen === roomGen;
  if (!soundOn()) return;
  const a0 = ac();
  if (!a0) return;
  const lv = levelOf("room-ambience");
  const loopFile = async (name: string, gain: number): Promise<boolean> => {
    const have = await files();
    if (!have.has(name)) return false;
    const b = await buffer(a0, name);
    if (!b) return false;
    if (!live()) return true;
    const src = a0.createBufferSource();
    const g = a0.createGain();
    g.gain.value = gain * lv;
    src.buffer = b;
    src.loop = true;
    src.connect(g).connect(master!);
    src.start();
    roomLoops.push(src);
    return true;
  };
  const every = (ms: number, f: (a: AudioContext) => void) => live() && roomTimers.push(window.setInterval(() => play("room-ambience", f, 1, "room-ambience"), ms));
  if (o.fire)
    void loopFile("fireplace", 0.5).then((ok) => {
      if (!ok) every(1400, (a) => crackle(a, 3));
    });
  if (o.clock)
    void loopFile("clock-tick", 0.35).then((ok) => {
      if (ok) return;
      let tock = false;
      every(1000, (a) => {
        tock = !tock;
        noise(a, { dur: 0.03, vol: 0.05, freq: tock ? 1400 : 1900, q: 6 });
      });
    });
  if (o.bubbles)
    void loopFile("aquarium-bubbles", 0.4).then((ok) => {
      if (!ok) every(2300, (a) => bubble(a));
    });
  if (o.rain && lv > 0)
    void loopFile("rain-roof", 0.5).then((ok) => {
      if (ok || !live()) return;
      // A soft, steady patter: noise through a low filter, looped.
      const buf = a0.createBuffer(1, a0.sampleRate * 2, a0.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.002 ? 3 : 1);
      const src = a0.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = a0.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 1800;
      const g = a0.createGain();
      g.gain.value = 0.05 * lv;
      src.connect(f).connect(g).connect(master!);
      src.start();
      rainSrc = src;
    });
}
export function stopRoomAmbience() {
  roomGen++;
  roomTimers.forEach((t) => window.clearInterval(t));
  roomTimers = [];
  roomLoops.forEach((s) => {
    try {
      s.stop();
    } catch {
      /* already stopped */
    }
  });
  roomLoops = [];
  try {
    rainSrc?.stop();
  } catch {
    /* already stopped */
  }
  rainSrc = null;
}

/** A sky reaction's sound (sky-reaction.tsx): thunder, a sunrise, fireworks… */
export function skySound(id: string) {
  play(`sky-${id}`, (a) => {
    if (id === "sky-storm") {
      [1.15, 2.75].forEach((t) => {
        noise(a, { t, dur: 0.12, vol: 0.25, freq: 3000, q: 0.5 });
        noise(a, { t: t + 0.1, dur: 2.2, vol: 0.35, freq: 90, q: 0.7, type: "lowpass", attack: 0.08 });
      });
      noise(a, { dur: 5, vol: 0.05, freq: 2500, q: 0.3, attack: 0.6 });
    } else if (id === "sky-morning") {
      [392, 494, 587, 784].forEach((f, i) => tone(a, { f, t: 0.4 + i * 0.45, dur: 1.8, vol: 0.05, attack: 0.2 }));
    } else if (id === "sky-night") {
      [784, 659, 523, 392].forEach((f, i) => tone(a, { f, t: 0.3 + i * 0.6, dur: 2, vol: 0.045, attack: 0.15 }));
    } else if (id === "sky-meteors") {
      for (let i = 0; i < 7; i++) noise(a, { t: 0.3 + i * 0.55, dur: 0.5, vol: 0.05, freq: 3000 + i * 300, q: 2, attack: 0.1 });
    } else if (id === "sky-zoom") {
      tone(a, { f: 120, dur: 3.2, type: "sawtooth", vol: 0.03, to: 1400, attack: 0.3 });
      tone(a, { f: 523, t: 3.2, dur: 2.2, vol: 0.04, attack: 0.4 });
      tone(a, { f: 784, t: 3.3, dur: 2.2, vol: 0.03, attack: 0.4 });
    } else if (id === "sky-fireworks") {
      for (let k = 0; k < 7; k++) {
        const t = 0.2 + k * 0.6;
        noise(a, { t: t - 0.45, dur: 0.45, vol: 0.03, freq: 1800, q: 1, attack: 0.2 });
        noise(a, { t, dur: 0.35, vol: 0.22, freq: 300, q: 0.6, type: "lowpass" });
        for (let i = 0; i < 5; i++) noise(a, { t: t + 0.25 + Math.random() * 0.6, dur: 0.03, vol: 0.06, freq: 4000, q: 2 });
      }
    } else if (id === "sky-aurora") {
      [330, 415, 494, 659].forEach((f, i) => tone(a, { f, t: i * 0.3, dur: 4, vol: 0.025, attack: 1.2 }));
    } else if (id === "sky-rainbow") {
      noise(a, { dur: 2, vol: 0.05, freq: 2500, q: 0.3, attack: 0.4 });
      [523, 659, 784, 988, 1175].forEach((f, i) => tone(a, { f, t: 2.3 + i * 0.12, dur: 1.4, vol: 0.035 }));
    } else if (id === "sky-snow") {
      for (let i = 0; i < 10; i++) tone(a, { f: 1800 + Math.random() * 1600, t: Math.random() * 4.5, dur: 0.6, vol: 0.015 });
      noise(a, { dur: 5, vol: 0.02, freq: 500, q: 0.4, attack: 1 });
    } else if (id === "sky-whirlwind") {
      noise(a, { dur: 4.5, vol: 0.09, freq: 700, q: 1.5, attack: 0.8 });
      noise(a, { t: 1, dur: 3, vol: 0.05, freq: 1400, q: 2, attack: 0.6 });
    } else if (id === "sky-saturn") {
      [196, 247, 294].forEach((f, i) => tone(a, { f, t: i * 0.2, dur: 5, vol: 0.03, attack: 1.5 }));
    } else if (id === "sky-eclipse") {
      tone(a, { f: 110, dur: 3, vol: 0.05, to: 80, attack: 1 });
      tone(a, { f: 880, t: 3.4, dur: 1.4, vol: 0.04 });
    } else if (id === "sky-ufo") {
      tone(a, { f: 400, dur: 4.4, type: "sine", vol: 0.03, to: 900, attack: 0.3 });
      [0.3, 0.6, 0.9, 1.2].forEach((t) => tone(a, { f: 1200, t: 1.8 + t, dur: 0.2, type: "square", vol: 0.012, to: 600 }));
      tone(a, { f: 300, t: 4.2, dur: 0.6, vol: 0.04, to: 2400 });
    } else if (id === "sky-love") {
      [523, 659, 784, 659, 1047].forEach((f, i) => tone(a, { f, t: 0.3 + i * 0.35, dur: 0.9, vol: 0.05 }));
    } else if (id === "sky-confetti") {
      [0, 0.6, 1.2].forEach((t) => noise(a, { t, dur: 0.18, vol: 0.2, freq: 1800, q: 0.7 }));
      [784, 988, 1175, 1568].forEach((f, i) => tone(a, { f, t: 0.1 + i * 0.1, dur: 0.4, vol: 0.04 }));
    } else if (id === "sky-fuming") {
      noise(a, { dur: 5, vol: 0.18, freq: 70, q: 0.8, type: "lowpass", attack: 0.6 });
      for (let i = 0; i < 6; i++) noise(a, { t: 0.4 + i * 0.6, dur: 0.25, vol: 0.12, freq: 160, q: 0.6, type: "lowpass" });
    } else if (id === "sky-drizzle") {
      noise(a, { dur: 5, vol: 0.06, freq: 3500, q: 0.4, attack: 0.5 });
      [392, 349, 330, 294].forEach((f, i) => tone(a, { f, t: 0.5 + i * 0.7, dur: 1, vol: 0.03 }));
    } else if (id === "sky-heat") {
      tone(a, { f: 3800, dur: 4.5, type: "sine", vol: 0.008, attack: 1 });
      noise(a, { dur: 4.5, vol: 0.04, freq: 6000, q: 6, attack: 1 });
    } else if (id === "sky-bigfoot") {
      [0.2, 0.9, 1.6, 2.3, 3, 3.7].forEach((t) => noise(a, { t, dur: 0.18, vol: 0.14, freq: 120, q: 0.8, type: "lowpass" }));
      tone(a, { f: 330, t: 3.2, dur: 1.4, type: "sawtooth", vol: 0.03, to: 220, attack: 0.2 });
    } else if (id === "sky-bats") {
      for (let i = 0; i < 24; i++) tone(a, { f: 5200 + Math.random() * 2000, t: Math.random() * 3.6, dur: 0.04, vol: 0.012 });
      noise(a, { dur: 3.6, vol: 0.05, freq: 900, q: 0.8, attack: 0.3 });
    } else if (id === "sky-tumbleweed") {
      noise(a, { dur: 5, vol: 0.07, freq: 500, q: 0.6, attack: 0.8 });
      tone(a, { f: 1200, t: 0.4, dur: 1.6, vol: 0.02, to: 900, attack: 0.3 });
      for (let i = 0; i < 5; i++) noise(a, { t: 0.6 + i * 1.1, dur: 0.12, vol: 0.05, freq: 2400, q: 1 });
    } else if (id === "sky-mindblown") {
      tone(a, { f: 80, dur: 2.2, type: "sawtooth", vol: 0.03, to: 900, attack: 0.5 });
      noise(a, { t: 2.2, dur: 1.8, vol: 0.3, freq: 160, q: 0.6, type: "lowpass" });
      noise(a, { t: 2.2, dur: 0.4, vol: 0.12, freq: 3000, q: 0.5 });
    } else if (id === "sky-wish") {
      noise(a, { t: 0.6, dur: 2.4, vol: 0.04, freq: 4200, q: 2, attack: 0.6 });
      [1047, 1319, 1568, 2093].forEach((f, i) => tone(a, { f, t: 2.9 + i * 0.12, dur: 1.4, vol: 0.03 }));
    } else if (id === "sky-thinking") {
      for (let i = 0; i < 14; i++) tone(a, { f: 1300 + i * 60, t: 0.25 + i * 0.09, dur: 0.4, vol: 0.015 });
      [523, 659, 784].forEach((f, i) => tone(a, { f, t: 1.8 + i * 0.25, dur: 2.2, vol: 0.035, attack: 0.3 }));
    } else if (id === "sky-highfive") {
      noise(a, { t: 0.2, dur: 1.1, vol: 0.05, freq: 2500, q: 1.5, attack: 0.6 });
      noise(a, { t: 1.35, dur: 0.12, vol: 0.4, freq: 1500, q: 0.6 });
      [784, 1047].forEach((f, i) => tone(a, { f, t: 1.4 + i * 0.1, dur: 0.6, vol: 0.04 }));
    } else if (id === "sky-laugh") {
      for (let i = 0; i < 12; i++) tone(a, { f: 520 + (i % 2) * 90, t: 0.8 + i * 0.22, dur: 0.14, vol: 0.04, to: 440 });
    } else if (id === "sky-sigh") {
      noise(a, { dur: 3.2, vol: 0.09, freq: 600, q: 0.5, attack: 1.2 });
      tone(a, { f: 392, t: 0.5, dur: 2.6, vol: 0.03, to: 262, attack: 0.4 });
    } else if (id === "sky-birthday") {
      [262, 262, 294, 262, 349, 330].forEach((f, i) => tone(a, { f: f * 2, t: 0.2 + i * 0.36, dur: 0.34, vol: 0.04 }));
      noise(a, { t: 3, dur: 0.1, vol: 0.35, freq: 2000, q: 0.6 });
    } else if (id === "sky-blossoms") {
      noise(a, { dur: 5, vol: 0.04, freq: 1800, q: 0.4, attack: 1 });
      [659, 784, 880, 1047, 1175].forEach((f, i) => tone(a, { f, t: 0.5 + i * 0.6, dur: 1.4, vol: 0.025, attack: 0.1 }));
    } else if (id === "sky-lanterns") {
      [294, 370, 440, 587].forEach((f, i) => tone(a, { f, t: i * 0.5, dur: 3, vol: 0.03, attack: 0.8 }));
    } else if (id === "sky-onmyway") {
      tone(a, { f: 70, dur: 4.6, type: "sawtooth", vol: 0.025, to: 110, attack: 0.4 });
      [0.9, 1.2].forEach((t) => tone(a, { f: 440, t, dur: 0.18, type: "square", vol: 0.02 }));
    } else if (id === "sky-balloons") {
      [0.6, 2, 3.4].forEach((t) => noise(a, { t, dur: 0.7, vol: 0.12, freq: 260, q: 0.7, type: "lowpass", attack: 0.05 }));
    } else if (id === "sky-mothman") {
      tone(a, { f: 55, dur: 5, vol: 0.05, attack: 1 });
      [0.8, 1.5].forEach((t) => tone(a, { f: 1900, t, dur: 0.5, vol: 0.015, to: 2100 }));
      for (let i = 0; i < 9; i++) noise(a, { t: 2.6 + i * 0.32, dur: 0.12, vol: 0.06, freq: 300, q: 0.8, type: "lowpass" });
    } else if (id === "sky-jackalope") {
      for (let i = 0; i < 5; i++) noise(a, { t: 0.2 + i * 0.45, dur: 0.06, vol: 0.08, freq: 400, q: 1, type: "lowpass" });
      tone(a, { f: 1600, t: 2.4, dur: 0.3, vol: 0.03, to: 2200 });
      for (let i = 0; i < 8; i++) noise(a, { t: 3.5 + i * 0.25, dur: 0.05, vol: 0.08, freq: 400, q: 1, type: "lowpass" });
    } else if (id === "sky-thunderbird") {
      noise(a, { t: 1, dur: 3.2, vol: 0.12, freq: 220, q: 0.6, type: "lowpass", attack: 0.8 });
      for (let i = 0; i < 5; i++) noise(a, { t: 1.1 + i * 0.7, dur: 0.35, vol: 0.1, freq: 140, q: 0.7, type: "lowpass" });
      noise(a, { t: 2.1, dur: 2, vol: 0.25, freq: 90, q: 0.7, type: "lowpass", attack: 0.05 });
      tone(a, { f: 900, t: 1.6, dur: 1.2, type: "sawtooth", vol: 0.02, to: 500, attack: 0.2 });
    } else if (id === "sky-autumn") {
      noise(a, { dur: 5, vol: 0.07, freq: 700, q: 0.5, attack: 1 });
      for (let i = 0; i < 10; i++) noise(a, { t: 0.4 + i * 0.45, dur: 0.08, vol: 0.05, freq: 3000 + Math.random() * 2000, q: 2 });
      [440, 392, 330, 294].forEach((f, i) => tone(a, { f, t: 0.4 + i * 0.8, dur: 1.4, vol: 0.03, attack: 0.15 }));
    } else if (id === "sky-rocket") {
      noise(a, { t: 0.2, dur: 1.2, vol: 0.12, freq: 110, q: 0.6, type: "lowpass", attack: 0.3 });
      noise(a, { t: 1, dur: 3.6, vol: 0.2, freq: 260, q: 0.5, type: "lowpass", attack: 0.2 });
      tone(a, { f: 90, t: 1, dur: 3.6, type: "sawtooth", vol: 0.025, to: 600, attack: 0.4 });
      tone(a, { f: 1568, t: 4.9, dur: 0.5, vol: 0.04 });
      tone(a, { f: 2093, t: 5.05, dur: 0.5, vol: 0.035 });
    } else if (id === "sky-newyear") {
      [0.9, 1.9, 2.9].forEach((t) => tone(a, { f: 880, t, dur: 0.18, type: "square", vol: 0.025 }));
      tone(a, { f: 1760, t: 3.65, dur: 0.6, type: "square", vol: 0.03 });
      for (let i = 0; i < 6; i++) {
        noise(a, { t: 3.75 + i * 0.22, dur: 0.15, vol: 0.18, freq: 2200, q: 0.6 });
        noise(a, { t: 3.8 + i * 0.22, dur: 0.8, vol: 0.06, freq: 5000, q: 0.5 });
      }
      [523, 659, 784, 1047].forEach((f, i) => tone(a, { f, t: 3.7 + i * 0.12, dur: 1.4, vol: 0.035 }));
    } else if (id === "sky-trophy") {
      [392, 523, 659].forEach((f, i) => tone(a, { f, t: 0.3 + i * 0.15, dur: 0.25, type: "triangle", vol: 0.06 }));
      [784, 784, 1047].forEach((f, i) => tone(a, { f, t: 0.85 + i * 0.22, dur: i === 2 ? 1.6 : 0.2, type: "triangle", vol: 0.06 }));
      noise(a, { t: 1.55, dur: 2.4, vol: 0.06, freq: 4000, q: 0.6, attack: 0.1 });
    } else if (id === "sky-disco") {
      for (let i = 0; i < 9; i++) {
        noise(a, { t: 0.8 + i * 0.45, dur: 0.12, vol: 0.2, freq: 90, q: 0.8, type: "lowpass" });
        noise(a, { t: 1.025 + i * 0.45, dur: 0.05, vol: 0.06, freq: 7000, q: 1 });
      }
      [196, 196, 233, 262].forEach((f, i) => tone(a, { f, t: 0.8 + i * 0.9, dur: 0.4, type: "sawtooth", vol: 0.02 }));
    } else if (id === "sky-fishing") {
      noise(a, { dur: 5, vol: 0.05, freq: 500, q: 0.4, attack: 1 });
      for (let i = 0; i < 6; i++) tone(a, { f: 1400 + (i % 2) * 200, t: 0.3 + i * 0.07, dur: 0.03, type: "square", vol: 0.015 });
      tone(a, { f: 300, t: 2.05, dur: 0.25, vol: 0.05, to: 140 });
      noise(a, { t: 2.3, dur: 0.4, vol: 0.18, freq: 1400, q: 0.6 });
      noise(a, { t: 3.4, dur: 0.5, vol: 0.2, freq: 1000, q: 0.6 });
      [2.4, 2.55, 3.5, 3.62].forEach((t) => tone(a, { f: 900 + Math.random() * 500, t, dur: 0.08, vol: 0.03, to: 1800 }));
    } else if (id === "sky-payday") {
      tone(a, { f: 1319, t: 0.2, dur: 0.12, type: "square", vol: 0.03 });
      tone(a, { f: 1760, t: 0.32, dur: 0.5, type: "square", vol: 0.03 });
      for (let i = 0; i < 14; i++) tone(a, { f: 2400 + Math.random() * 1600, t: 0.6 + Math.random() * 3.6, dur: 0.12, vol: 0.02 });
      for (let i = 0; i < 8; i++) noise(a, { t: 0.5 + i * 0.4, dur: 0.1, vol: 0.05, freq: 2500, q: 1.2 });
    } else if (id === "sky-roses") {
      [523, 659, 784, 880, 784, 659].forEach((f, i) => tone(a, { f, t: 0.4 + i * 0.45, dur: 1.2, vol: 0.035, attack: 0.1 }));
      tone(a, { f: 262, t: 0.4, dur: 3, vol: 0.03, attack: 0.5 });
    } else if (id === "sky-shook") {
      noise(a, { t: 0.3, dur: 4, vol: 0.4, freq: 60, q: 0.7, type: "lowpass", attack: 0.2 });
      noise(a, { t: 0.7, dur: 0.3, vol: 0.2, freq: 1200, q: 0.6 });
      noise(a, { t: 1.4, dur: 0.25, vol: 0.15, freq: 900, q: 0.6 });
      for (let i = 0; i < 10; i++) noise(a, { t: 0.5 + Math.random() * 3.4, dur: 0.05, vol: 0.08, freq: 2500, q: 1.5 });
    } else if (id === "sky-bubbles") {
      for (let i = 0; i < 22; i++) {
        const f = 500 + Math.random() * 900;
        tone(a, { f, t: Math.random() * 4, dur: 0.12, vol: 0.03, to: f * 2.2 });
      }
    } else if (id === "sky-coffee") {
      noise(a, { t: 0.2, dur: 0.15, vol: 0.08, freq: 600, q: 1 });
      noise(a, { t: 0.5, dur: 3.5, vol: 0.05, freq: 1800, q: 0.4, attack: 0.8 });
      tone(a, { f: 392, t: 3.1, dur: 1.4, vol: 0.035, attack: 0.2 });
      tone(a, { f: 494, t: 3.4, dur: 1.4, vol: 0.03, attack: 0.2 });
    } else if (id === "sky-hug") {
      for (let i = 0; i < 4; i++) tone(a, { f: 520 + i * 40, t: 0.2 + i * 0.22, dur: 0.1, vol: 0.03, to: 700 });
      tone(a, { f: 440, t: 1.5, dur: 1.4, vol: 0.04, to: 392, attack: 0.15 });
      tone(a, { f: 554, t: 1.5, dur: 1.4, vol: 0.03, to: 494, attack: 0.15 });
      for (let i = 0; i < 8; i++) tone(a, { f: 1200 + Math.random() * 900, t: 1.55 + i * 0.08, dur: 0.1, vol: 0.02, to: 2400 });
    } else if (id === "sky-lakemonster") {
      noise(a, { dur: 5, vol: 0.05, freq: 400, q: 0.5, attack: 1 });
      noise(a, { t: 0.6, dur: 1.6, vol: 0.12, freq: 300, q: 0.6, type: "lowpass", attack: 0.4 });
      tone(a, { f: 110, t: 1.8, dur: 2.2, type: "sawtooth", vol: 0.03, to: 82, attack: 0.5 });
      noise(a, { t: 4.4, dur: 1, vol: 0.12, freq: 350, q: 0.6, type: "lowpass" });
    } else if (id === "sky-ghosts") {
      tone(a, { f: 440, t: 0.3, dur: 3, vol: 0.025, to: 330, attack: 0.6 });
      tone(a, { f: 466, t: 0.5, dur: 2.8, vol: 0.02, to: 349, attack: 0.6 });
      noise(a, { dur: 4, vol: 0.05, freq: 900, q: 0.8, attack: 1 });
      noise(a, { t: 3.4, dur: 0.6, vol: 0.2, freq: 500, q: 0.6, attack: 0.02 });
      tone(a, { f: 220, t: 3.4, dur: 0.6, type: "sawtooth", vol: 0.05, to: 110 });
    } else if (id === "sky-campfire") {
      noise(a, { dur: 5.2, vol: 0.06, freq: 500, q: 0.5, type: "lowpass", attack: 0.5 });
      for (let i = 0; i < 30; i++) noise(a, { t: Math.random() * 5, dur: 0.02 + Math.random() * 0.03, vol: 0.06 + Math.random() * 0.08, freq: 1500 + Math.random() * 2500, q: 1.5 });
    } else if (id === "sky-beach") {
      [0, 2.6].forEach((t) => noise(a, { t, dur: 2.6, vol: 0.12, freq: 700, q: 0.4, attack: 1.2 }));
      [0.9, 1.1, 3.2].forEach((t) => tone(a, { f: 1800, t, dur: 0.25, vol: 0.015, to: 1300 }));
    }
  }, 1, "sky-reaction");
}

// ---------------------------------------------------------------- Sightings, the card game
type CardEvent = { e: string; side: 0 | 1; n?: number };

/** A card coming off the deck. */
export function cardDraw() {
  play("card-draw", (a) => noise(a, { dur: 0.09, vol: 0.15, freq: 3200, q: 0.8, attack: 0.02 }));
}
/** A card set down on the table, face up. */
export function cardPlace() {
  play("card-place", (a) => {
    noise(a, { dur: 0.06, vol: 0.22, freq: 900, q: 0.9 });
    tone(a, { f: 140, dur: 0.08, vol: 0.15, to: 90 });
  });
}
/** A card set down face down: quieter, a little secretive. */
export function cardFaceDown() {
  play("card-face-down", (a) => noise(a, { dur: 0.1, vol: 0.14, freq: 600, q: 0.7, attack: 0.02 }));
}
/** A face-down card turned over. */
export function cardFlip() {
  play("card-flip", (a) => {
    noise(a, { dur: 0.07, vol: 0.16, freq: 2600, q: 1.2 });
    tone(a, { f: 880, t: 0.06, dur: 0.18, vol: 0.09, to: 1175 });
  });
}
/** Two cryptids spooking each other off the same spot. */
export function clash() {
  play("clash", (a) => {
    tone(a, { f: 110, dur: 0.22, type: "triangle", vol: 0.2, to: 55 });
    noise(a, { dur: 0.15, vol: 0.14, freq: 700, q: 0.6 });
  });
}
/** An ambush from the trees. */
export function ambush() {
  play("ambush", (a) => {
    noise(a, { dur: 0.12, vol: 0.18, freq: 1500, q: 0.8 });
    tone(a, { f: 220, t: 0.02, dur: 0.18, type: "square", vol: 0.05, to: 110 });
  });
}
/** A hoax goes off: a comic deflating honk. */
export function hoax() {
  play("hoax", (a) => {
    tone(a, { f: 392, dur: 0.18, type: "square", vol: 0.07, to: 330 });
    tone(a, { f: 330, t: 0.18, dur: 0.35, type: "square", vol: 0.07, to: 196 });
  });
}
/** A bluff called. */
export function bluff() {
  play("bluff", (a) => noise(a, { dur: 0.25, vol: 0.14, freq: 1200, q: 0.5, attack: 0.1 }));
}
/** A cryptid scared off: a quick retreat into the brush. */
export function scared() {
  play("scared", (a) => {
    noise(a, { dur: 0.35, vol: 0.15, freq: 1800, q: 0.6, attack: 0.03 });
    tone(a, { f: 660, dur: 0.3, vol: 0.07, to: 330 });
  });
}
/** A Proof: a bright note that climbs as you get closer to making your case. */
export function proof(total = 1) {
  play("proof", (a) => {
    const f = 660 * Math.pow(2, Math.min(6, total) / 12);
    tone(a, { f, dur: 0.35, vol: 0.12 });
    tone(a, { f: f * 1.5, t: 0.07, dur: 0.4, vol: 0.08 });
  });
}
/** A cryptid takes a wound. */
export function wound() {
  play("wound", (a) => tone(a, { f: 160, dur: 0.12, type: "triangle", vol: 0.17, to: 100 }));
}
/** Your turn. */
export function yourTurn() {
  play("your-turn", (a) => {
    tone(a, { f: 784, dur: 0.18, vol: 0.09 });
    tone(a, { f: 1047, t: 0.12, dur: 0.3, vol: 0.09 });
  });
}
/** A game won: a little fanfare. */
export function won() {
  play("win", (a) => [523, 659, 784, 1047].forEach((f, i) => tone(a, { f, t: i * 0.1, dur: 0.45, type: "triangle", vol: 0.07 })));
}
/** Shuffling the deck at the start. */
export function shuffle() {
  play("shuffle", (a) => {
    for (let i = 0; i < 7; i++) noise(a, { t: i * 0.045, dur: 0.05, vol: 0.1, freq: 2800, q: 0.9 });
  });
}

/** Opening a pack: a chime that climbs with the card's rarity (pack-<tier>.mp3 when present). */
const PACK_NOTE: Record<string, number> = { common: 440, uncommon: 523, rare: 659, ultra: 784, legendary: 880, sacred: 988, gold: 1046 };
export function packChime(tier: string) {
  play(
    `pack-${tier}`,
    (a) => {
      const base = PACK_NOTE[tier] ?? 440;
      const notes = tier === "common" ? [base] : tier === "gold" ? [base, base * 1.25, base * 1.5, base * 2] : [base, base * 1.5];
      notes.forEach((f, i) => tone(a, { f, t: i * 0.07, dur: 0.6, vol: 0.09 }));
    },
    1,
    "pack",
  );
}

/** The sounds for a move on the Sightings table (what the table animates, in order). */
export function cardEvents(events: CardEvent[], me: 0 | 1, proofs: number) {
  const seen = new Set<string>();
  events.forEach((ev, i) => {
    // One sound per kind of thing a move does, a beat apart.
    if (seen.has(ev.e)) return;
    seen.add(ev.e);
    window.setTimeout(() => {
      switch (ev.e) {
        case "draw":
          return cardDraw();
        case "lure":
        case "play":
          return cardPlace();
        case "rumor":
          return cardFaceDown();
        case "confirm":
          return cardFlip();
        case "sighting":
          return shutter();
        case "clash":
          return clash();
        case "ambush":
          return ambush();
        case "hoax":
          return hoax();
        case "bluff":
          return bluff();
        case "scared":
          return scared();
        case "proof":
          return ev.side === me && (ev.n ?? 1) > 0 ? proof(proofs) : wound();
        case "wound":
          return wound();
      }
    }, i * 140);
  });
}

/** Every sound, as the sound menu lists them: what it's called, and how to hear it. */
export const SOUND_LIST: { group: string; items: { id: string; label: string; test: () => void }[] }[] = [
  {
    group: "Sightings",
    items: [
      { id: "shuffle", label: "Shuffle", test: () => shuffle() },
      { id: "card-draw", label: "Draw a card", test: () => cardDraw() },
      { id: "card-place", label: "Play a card", test: () => cardPlace() },
      { id: "card-face-down", label: "Face-down card", test: () => cardFaceDown() },
      { id: "card-flip", label: "Card turned over", test: () => cardFlip() },
      { id: "shutter", label: "Sighting (the shutter)", test: () => shutter() },
      { id: "clash", label: "Clash", test: () => clash() },
      { id: "ambush", label: "Ambush", test: () => ambush() },
      { id: "hoax", label: "Hoax", test: () => hoax() },
      { id: "bluff", label: "Bluff", test: () => bluff() },
      { id: "scared", label: "Scared off", test: () => scared() },
      { id: "proof", label: "Proof", test: () => proof(3) },
      { id: "wound", label: "Wound", test: () => wound() },
      { id: "your-turn", label: "Your turn", test: () => yourTurn() },
      { id: "win", label: "You win", test: () => won() },
      { id: "got-away", label: "You lose", test: () => lost() },
    ],
  },
  {
    group: "Hollow Creek and the road",
    items: [
      { id: "voice", label: "Voices", test: () => ["h", "e", "l", "l", "o"].forEach((c, i) => window.setTimeout(() => voice(1, c), i * 60)) },
      { id: "tap", label: "Taps", test: () => tap() },
      { id: "door-bell", label: "Shop door", test: () => doorBell() },
      { id: "sheet", label: "Phone and backpack", test: () => swoosh() },
      { id: "ambience", label: "Birds and crickets", test: () => play("ambience-made", (a) => tone(a, { f: 2600, dur: 0.12, vol: 0.014, to: 3300 }), 1, "ambience") },
      { id: "drive", label: "Driving", test: () => drive() },
      { id: "cash", label: "Getting paid", test: () => cash() },
      { id: "bigfoot", label: "Bigfoot", test: () => bigfoot() },
      { id: "strange", label: "Strange things", test: () => eerie() },
      { id: "legend", label: "The legend", test: () => legend() },
    ],
  },
  {
    group: "Your station",
    items: [
      { id: "room", label: "Tapping your furniture", test: () => pieceSound("jukebox") },
      { id: "sky-reaction", label: "Sky reactions in chat", test: () => skySound("sky-storm") },
      { id: "room-ambience", label: "The fire, the clock, rain on the roof", test: () => play("room-ambience", (a) => crackle(a, 6), 1, "room-ambience") },
    ],
  },
];

// ---------------------------------------------------------------- the chat's telegraph key
// A telegram is a message, not a sound effect: it has its own audio, which plays (like a voice note)
// even with the game's sound effects switched off. Only its own level in the levels list turns it down.
const TELEGRAPH_HZ = 680;
let tgCtx: AudioContext | null = null;
let tgOut: GainNode | null = null;
function telegraphAudio(): { a: AudioContext; out: GainNode } | null {
  if (typeof window === "undefined") return null;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    tgCtx ??= new AC();
    if (!tgOut) {
      tgOut = tgCtx.createGain();
      tgOut.connect(tgCtx.destination);
    }
    tgOut.gain.value = 0.9 * levelOf("telegraph");
    if (tgCtx.state !== "running") void tgCtx.resume().catch(() => {});
    return { a: tgCtx, out: tgOut };
  } catch {
    return null;
  }
}

/** A tone that sounds like an old oscillator, not a test beep: a sine with a little edge on it. */
function telegraphVoice(a: AudioContext, out: GainNode) {
  const g = a.createGain();
  g.gain.value = 0;
  g.connect(out);
  const o = a.createOscillator();
  o.type = "sine";
  o.frequency.value = TELEGRAPH_HZ;
  const edge = a.createOscillator();
  edge.type = "triangle";
  edge.frequency.value = TELEGRAPH_HZ * 2;
  const eg = a.createGain();
  eg.gain.value = 0.18;
  o.connect(g);
  edge.connect(eg).connect(g);
  return {
    g,
    start: (t: number) => {
      o.start(t);
      edge.start(t);
    },
    stop: (t: number) => {
      try {
        o.stop(t);
        edge.stop(t);
      } catch {
        /* already stopped */
      }
    },
  };
}

/** The brass key's own clack: a short knock, louder going down than coming up. */
function keyClick(a: AudioContext, out: GainNode, vol: number) {
  const len = Math.floor(a.sampleRate * 0.02);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 1800;
  const g = a.createGain();
  g.gain.value = 0.5 * vol;
  src.connect(f).connect(g).connect(out);
  src.start();
}

/** The key held down: a click, then the tone until you let go. Returns the let-go. */
export function keyDown(): () => void {
  const au = telegraphAudio();
  if (!au) return () => {};
  const { a, out } = au;
  const v = telegraphVoice(a, out);
  const t = a.currentTime;
  v.start(t);
  v.g.gain.setTargetAtTime(0.32, t, 0.004);
  keyClick(a, out, 1);
  return () => {
    const t2 = a.currentTime;
    v.g.gain.cancelScheduledValues(t2);
    v.g.gain.setTargetAtTime(0, t2, 0.006);
    v.stop(t2 + 0.1);
    keyClick(a, out, 0.6);
  };
}

/** A telegram played back at its sender's speed. Returns a stop. */
export function playMorse(morse: string, wpm: number): () => void {
  const au = telegraphAudio();
  if (!au) return () => {};
  const { a, out } = au;
  const { marks, total } = morseSchedule(morse, wpm);
  const v = telegraphVoice(a, out);
  const t0 = a.currentTime + 0.06;
  for (const m of marks) {
    const s0 = t0 + m.at / 1000;
    const s1 = s0 + m.len / 1000;
    v.g.gain.setValueAtTime(0, s0);
    v.g.gain.linearRampToValueAtTime(0.32, s0 + 0.005);
    v.g.gain.setValueAtTime(0.32, s1 - 0.005);
    v.g.gain.linearRampToValueAtTime(0, s1);
  }
  v.start(t0);
  v.stop(t0 + total / 1000 + 0.1);
  return () => {
    const t = a.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setValueAtTime(0, t);
    v.stop(t + 0.02);
  };
}
