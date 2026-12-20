/**
 * What a night recording sounds like: a real night bed (wind and crickets) under everything, and
 * the creature's real voice by its body — a howl, a screech, a hum, thumps and a whoop, a hiss,
 * chittering — from the recordings in public/sounds (night-*.mp3, see SOUNDS.md). Seeded by the
 * recording, so it's the same tape every time: the seed sets when the voice comes in and its pitch.
 * If a recording file can't load, the made-up Web Audio version covers for it.
 */
import type { Body } from "@/lib/cryptids";

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let ctx: AudioContext | null = null;
const bufs = new Map<string, Promise<AudioBuffer | null>>();
function load(ac: AudioContext, name: string): Promise<AudioBuffer | null> {
  let job = bufs.get(name);
  if (!job) {
    job = fetch(`/sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ac.decodeAudioData(b))
      .catch(() => null);
    bufs.set(name, job);
  }
  return job;
}

/** Which recording each body speaks with. */
const VOICE_FILES: Partial<Record<Body, string[]>> = {
  hound: ["night-howl"],
  beast: ["night-howl"],
  winged: ["night-screech", "night-thumps"],
  glow: ["night-hum"],
  biped: ["night-thumps", "night-whoop"],
  serpent: ["night-hiss", "night-hum"],
  small: ["night-chitter"],
  hopper: ["night-chitter"],
};

/** Play a recording (about 8 seconds). Returns a stop function. */
export function playNight(seed: string, body: Body | null): () => void {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx ??= new AC();
  const ac = ctx;
  void ac.resume();
  const r = seeded(seed);
  // A short head start so the recordings can load before the tape rolls.
  const t0 = ac.currentTime + 0.3;
  const out = ac.createGain();
  out.gain.value = 0.5;
  out.connect(ac.destination);
  const srcs: AudioBufferSourceNode[] = [];
  let stopped = false;
  let stopSynth: (() => void) | null = null;

  const playBuf = (b: AudioBuffer, at: number, o: { vol?: number; rate?: number; loop?: boolean; dur?: number; fadeIn?: number; fadeOutAt?: number }) => {
    if (stopped) return;
    const src = ac.createBufferSource();
    src.buffer = b;
    src.loop = o.loop ?? false;
    src.playbackRate.value = o.rate ?? 1;
    const g = ac.createGain();
    const vol = o.vol ?? 1;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + (o.fadeIn ?? 0.05));
    if (o.fadeOutAt) {
      g.gain.setValueAtTime(vol, o.fadeOutAt - 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, o.fadeOutAt);
    }
    src.connect(g).connect(out);
    src.start(at);
    if (o.dur) src.stop(at + o.dur + 0.1);
    srcs.push(src);
  };

  void (async () => {
    const p = 0.85 + r() * 0.4; // this tape's pitch, same every listen
    const voiceAt = t0 + 2 + r() * 2;
    const bed = await load(ac, "night-bed");
    if (stopped) return;
    if (!bed) {
      // No recordings on this build: the made-up tape, as before.
      stopSynth = synthNight(ac, out, seeded(seed), body, t0, true, true);
      return;
    }
    playBuf(bed, t0, { vol: 0.55, rate: 0.95 + r() * 0.1, loop: true, dur: 8.5, fadeIn: 0.6, fadeOutAt: t0 + 8.3 });
    const names = body ? (VOICE_FILES[body] ?? []) : [];
    const loaded = await Promise.all(names.map((n) => load(ac, n)));
    if (stopped) return;
    if (names.length && loaded.some((b) => !b)) {
      // A voice recording is missing: the made-up voice covers, over the real bed.
      stopSynth = synthNight(ac, out, seeded(seed), body, t0, false, true);
      return;
    }
    const [first, second] = loaded;
    if (first) playBuf(first, voiceAt, { vol: 0.9, rate: body === "biped" ? 1 : p, fadeIn: 0.08 });
    if (second) {
      if (body === "winged") playBuf(second, voiceAt + 1.2, { vol: 0.22, rate: 1.5, fadeIn: 0.05 }); // wings beating away
      else if (body === "biped") playBuf(second, voiceAt + 1.7, { vol: 0.85, rate: p, fadeIn: 0.08 });
      else if (body === "serpent") playBuf(second, voiceAt + 0.4, { vol: 0.35, rate: 0.7, fadeIn: 0.3 });
    }
    if ((body === "small" || body === "hopper") && first) playBuf(first, voiceAt + 2.2, { vol: 0.65, rate: p * 1.12, fadeIn: 0.08 });
  })();

  return () => {
    stopped = true;
    stopSynth?.();
    srcs.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    });
    out.disconnect();
  };
}

/** The made-up tape, kept as a cover for any recording file that can't load. */
function synthNight(ac: AudioContext, out: GainNode, r: () => number, body: Body | null, t0: number, withBed: boolean, withVoice: boolean): () => void {
  const stops: (() => void)[] = [];
  let silenced = false;
  const noise = (dur: number) => {
    const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    return src;
  };
  if (withBed) {
    // Wind: filtered noise.
    const wind = noise(8.5);
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 500;
    const wg = ac.createGain();
    wg.gain.value = 0.12;
    wind.connect(lp).connect(wg).connect(out);
    wind.start(t0);
    stops.push(() => wind.stop());
    // Crickets: little high chirps.
    for (let i = 0; i < 18; i++) {
      const at = t0 + i * 0.45 + r() * 0.1;
      const o = ac.createOscillator();
      o.frequency.value = 4200 + r() * 400;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.03, at + 0.02);
      g.gain.linearRampToValueAtTime(0, at + 0.12);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + 0.15);
      stops.push(() => {
        try {
          o.stop();
        } catch {
          /* done */
        }
      });
    }
  }
  if (!withVoice) return () => {};
  const voiceAt = t0 + 2 + r() * 2;
  const tone = (type: OscillatorType, f0: number, path: [number, number][], vol: number, vibrato = 0) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, voiceAt);
    for (const [dt, f] of path) o.frequency.linearRampToValueAtTime(f, voiceAt + dt);
    if (vibrato) {
      const lfo = ac.createOscillator();
      lfo.frequency.value = 5 + r() * 2;
      const lg = ac.createGain();
      lg.gain.value = vibrato;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(voiceAt);
      lfo.stop(voiceAt + path.at(-1)![0] + 0.2);
    }
    const g = ac.createGain();
    const end = path.at(-1)![0];
    g.gain.setValueAtTime(0, voiceAt);
    g.gain.linearRampToValueAtTime(vol, voiceAt + 0.3);
    g.gain.setValueAtTime(vol, voiceAt + end - 0.4);
    g.gain.linearRampToValueAtTime(0, voiceAt + end);
    o.connect(g).connect(out);
    o.start(voiceAt);
    o.stop(voiceAt + end + 0.05);
    stops.push(() => {
      try {
        o.stop();
      } catch {
        /* done */
      }
    });
  };
  const burst = (at: number, dur: number, freq: number, vol: number) => {
    const n = noise(dur);
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    n.connect(bp).connect(g).connect(out);
    n.start(at);
    stops.push(() => {
      try {
        n.stop();
      } catch {
        /* done */
      }
    });
  };
  const p = 0.8 + r() * 0.5;
  switch (body) {
    case "hound":
    case "beast":
      tone("sawtooth", 260 * p, [[0.8, 480 * p], [2.4, 420 * p], [3.2, 230 * p]], 0.12, 8);
      break;
    case "winged":
      tone("square", 1600 * p, [[0.3, 2400 * p], [0.9, 1400 * p]], 0.06);
      for (let i = 0; i < 6; i++) burst(voiceAt + 1.2 + i * 0.22, 0.15, 300, 0.4);
      break;
    case "glow":
      tone("sine", 180 * p, [[3.5, 190 * p]], 0.18, 12);
      break;
    case "biped":
      for (let i = 0; i < 3; i++) burst(voiceAt + i * 0.7, 0.3, 90, 0.9);
      tone("triangle", 420 * p, [[0.4, 700 * p], [1.4, 380 * p]], 0.12, 4);
      break;
    case "serpent":
      burst(voiceAt, 1.2, 900, 0.6);
      tone("sine", 70 * p, [[2.5, 55 * p]], 0.3);
      break;
    case "small":
    case "hopper":
      for (let i = 0; i < 10; i++) {
        const at = voiceAt + i * 0.12;
        const o = ac.createOscillator();
        o.type = "square";
        o.frequency.value = 900 + r() * 700;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.05, at);
        g.gain.linearRampToValueAtTime(0, at + 0.07);
        o.connect(g).connect(out);
        o.start(at);
        o.stop(at + 0.08);
        stops.push(() => {
          try {
            o.stop();
          } catch {
            /* done */
          }
        });
      }
      break;
    default:
      break;
  }
  return () => {
    if (silenced) return;
    silenced = true;
    stops.forEach((s) => {
      try {
        s();
      } catch {
        /* already stopped */
      }
    });
  };
}
