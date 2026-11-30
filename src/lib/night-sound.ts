/**
 * What a night recording sounds like, made up on the spot with Web Audio (nothing's stored):
 * crickets and wind under everything, and the creature's voice by its body: a howl, a screech,
 * a hum, thumps and a whoop, a splash, chittering. Seeded by the recording, so it's the same
 * tape every time.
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

/** Play a recording (about 8 seconds). Returns a stop function. */
export function playNight(seed: string, body: Body | null): () => void {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx ??= new AC();
  const ac = ctx;
  void ac.resume();
  const r = seeded(seed);
  const t0 = ac.currentTime + 0.05;
  const out = ac.createGain();
  out.gain.value = 0.5;
  out.connect(ac.destination);
  const stops: (() => void)[] = [];
  const noise = (dur: number) => {
    const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    return src;
  };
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
  }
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
      }
      break;
    default:
      break;
  }
  return () => {
    stops.forEach((s) => {
      try {
        s();
      } catch {
        /* already stopped */
      }
    });
    out.disconnect();
  };
}
