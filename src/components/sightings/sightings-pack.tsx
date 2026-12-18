// Opening a pack: each card turns over on a tap with a soft chime (higher for rarer cards) and a glow
// in its tier's color. A Gold Cast gets its own moment: the card big, its serial counting up.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GOLD_PER_CARD, cardOf, goldSerial, nameWithVariant, variantOf } from "@/lib/sightings/cards";
import { CardPic } from "@/components/sightings/sightings-card";

const GLOW: Record<string, string> = { common: "", uncommon: "#8fd1a0", rare: "#8ec3ff", ultra: "#c89bff", legendary: "#ffd77a", sacred: "#ff9a86" };
const NOTE: Record<string, number> = { common: 440, uncommon: 523, rare: 659, ultra: 784, legendary: 880, sacred: 988 };

/** How a pulled card shines: its tier, or brighter for a variant. */
export function glowOf(id: string): string {
  const v = variantOf(id);
  if (v === "gold") return "#ffcf4a";
  const c = cardOf(id);
  if (v || (c.type === "cryptid" && c.field)) return "#b6f0ff";
  return GLOW[c.rarity] ?? "";
}

let audio: AudioContext | null = null;
/** A short, quiet chime: one note for a Common, a little chord for rarer cards. */
export function chime(id: string) {
  try {
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    audio ??= new AudioContext();
    const c = cardOf(id);
    const v = variantOf(id);
    const base = v === "gold" ? 1046 : NOTE[c.rarity] ?? 440;
    const notes = c.rarity === "common" && !v ? [base] : v === "gold" ? [base, base * 1.25, base * 1.5, base * 2] : [base, base * 1.5];
    const t0 = audio.currentTime;
    notes.forEach((f, i) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = t0 + i * 0.07;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(audio!.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
  } catch {
    /* no sound here: the look still works */
  }
}

/** One card of the pack: face down until tapped, then it turns over. */
export function PackCard({ id, up, width, onTurn }: { id: string; up: boolean; width: number; onTurn: () => void }) {
  const glow = up ? glowOf(id) : "";
  return (
    <button type="button" onClick={onTurn} className="[perspective:900px]" aria-label={up ? nameWithVariant(id) : "A face-down card"} data-testid="sg-pack-card">
      <span className="relative block transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none" style={{ width, height: width * 1.4, transform: up ? "rotateY(0deg)" : "rotateY(180deg)" }}>
        <span className="absolute inset-0 [backface-visibility:hidden]">
          <CardPic id={id} width={width} className={glow ? "animate-[sg-fx-pop_0.6s_ease-out]" : ""} />
          {glow ? <span aria-hidden className="pointer-events-none absolute -inset-1 rounded-[8%/6%]" style={{ boxShadow: `0 0 22px 4px ${glow}` }} /> : null}
        </span>
        <span className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <CardPic id="back" width={width} />
        </span>
      </span>
    </button>
  );
}

/** A Gold Cast's moment: big, gold light, and its number counting up to the one you pulled. */
export function GoldReveal({ id, onDone }: { id: string; onDone: () => void }) {
  const serial = goldSerial(id) ?? 1;
  const [n, setN] = useState(1);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return setN(serial);
    let k = 1;
    const step = Math.max(40, 1100 / serial);
    const t = window.setInterval(() => {
      k += 1;
      setN(Math.min(k, serial));
      if (k >= serial) window.clearInterval(t);
    }, step);
    return () => window.clearInterval(t);
  }, [serial]);
  const width = Math.min(300, window.innerWidth - 64);
  return createPortal(
    <div role="dialog" aria-label="A Gold Cast" onClick={onDone} className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-[#0d0b07]/95 p-6 text-center backdrop-blur-md" data-testid="sg-gold-reveal">
      <span aria-hidden className="pointer-events-none absolute size-[520px] rounded-full opacity-60 blur-3xl motion-safe:animate-pulse" style={{ background: "radial-gradient(circle, #ffcf4a 0%, rgba(255,207,74,0) 65%)" }} />
      <span className="relative motion-safe:animate-[sg-fx-pop_0.9s_ease-out]">
        <CardPic id={id} width={width} className="shadow-[0_0_60px_#ffcf4a]" />
      </span>
      <p className="relative mt-5 font-serif text-3xl text-[#ffd77a]">Gold Cast</p>
      <p className="relative mt-1 text-lg text-white tabular-nums" data-testid="sg-gold-serial">
        #{n} of {GOLD_PER_CARD}
      </p>
      <p className="relative mt-1 text-sm text-white/70">Only {GOLD_PER_CARD} will ever exist. Tap to keep going.</p>
    </div>,
    document.body,
  );
}
