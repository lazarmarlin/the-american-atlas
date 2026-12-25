import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { STICKERS } from "@/lib/stickers";
import { useBackClose } from "@/lib/sheet-back";

/** The sky reactions, on a two-ring wheel that opens in the middle of the screen when you hold the chat's
 *  empty background. The inner ring is the kinds (your recent ones, weather, sky, party…); the outer ring is
 *  that kind's reactions, starting next to it. Slide onto a kind to switch, then out onto a reaction and let
 *  go to send it; or tap a kind, then tap a reaction. Tap off the wheel to put it away. */
export const SKY_PICKS = STICKERS.filter((s) => s.set === "sky");

export const SKY_CATS = [
  { id: "recent", label: "Recent", emoji: "🕘", ids: [] as string[] },
  { id: "weather", label: "Weather", emoji: "⛅", ids: ["sky-storm", "sky-drizzle", "sky-snow", "sky-rainbow", "sky-heat", "sky-whirlwind", "sky-autumn"] },
  { id: "sky", label: "Up above", emoji: "🌙", ids: ["sky-morning", "sky-night", "sky-meteors", "sky-zoom", "sky-saturn", "sky-eclipse", "sky-aurora", "sky-ufo", "sky-rocket"] },
  { id: "party", label: "Party", emoji: "🎉", ids: ["sky-fireworks", "sky-confetti", "sky-birthday", "sky-balloons", "sky-lanterns", "sky-highfive", "sky-newyear", "sky-trophy", "sky-disco", "sky-holidays", "sky-payday"] },
  { id: "feelings", label: "Feelings", emoji: "💖", ids: ["sky-love", "sky-thinking", "sky-laugh", "sky-mindblown", "sky-fuming", "sky-sigh", "sky-shook", "sky-coffee", "sky-roses", "sky-luck", "sky-wish", "sky-bubbles"] },
  { id: "cryptids", label: "Cryptids", emoji: "👣", ids: ["sky-bigfoot", "sky-mothman", "sky-jackalope", "sky-thunderbird", "sky-bats", "sky-lakemonster", "sky-ghosts"] },
  { id: "outdoors", label: "Outdoors", emoji: "🏕️", ids: ["sky-onmyway", "sky-tumbleweed", "sky-blossoms", "sky-campfire", "sky-beach"] },
];
// Anything new that hasn't been given a kind yet still shows up, under "Up above".
{
  const placed = new Set(SKY_CATS.flatMap((c) => c.ids));
  SKY_CATS[2]!.ids.push(...SKY_PICKS.map((s) => s.id).filter((id) => !placed.has(id)));
}

// The ones you've sent lately, newest first, for the "Recent" kind.
const RECENT_KEY = "sky-recent";
const RECENT_MAX = 10;
export function skyRecent(): string[] {
  try {
    const xs = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string" && SKY_PICKS.some((s) => s.id === x)).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}
export function noteSkyRecent(id: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...skyRecent().filter((x) => x !== id)].slice(0, RECENT_MAX)));
  } catch {
    // Private mode: no recents, that's all.
  }
}
// Before you've sent any: a starter set.
const STARTERS = ["sky-morning", "sky-night", "sky-love", "sky-laugh", "sky-fireworks", "sky-storm", "sky-bigfoot", "sky-highfive"];

const INNER_R = 58;
const INNER_D = 42;
const OUTER_R = 122;
const OUTER_D = 46;
const SIZE = 2 * (OUTER_R + OUTER_D / 2 + 6);
const catAngle = (k: number) => (k / SKY_CATS.length) * Math.PI * 2 - Math.PI / 2;

/** The wheel always opens in the middle of the screen, whichever spot you held. */
export function wheelCentre(_x: number, _y: number) {
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/** What's under a point on screen (for a finger sliding over the wheel): a reaction's id, or "cat:<kind>". */
export const pickAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-sky-pick]") as HTMLElement | null)?.dataset.skyPick ?? null;
export const isSkyCat = (pick: string | null) => Boolean(pick?.startsWith("cat:"));

export function SkyWheel({ at, hover, onPick, onClose }: { at: { x: number; y: number }; hover: string | null; onPick: (id: string) => void; onClose: () => void }) {
  useBackClose(onClose);
  const recent = useMemo(() => skyRecent(), []);
  const [cat, setCat] = useState(() => (recent.length ? "recent" : "party"));
  // Resting a finger on a kind switches to it. Just passing over one on the way out to a reaction doesn't.
  useEffect(() => {
    if (!hover?.startsWith("cat:")) return;
    const t = window.setTimeout(() => setCat(hover.slice(4)), 140);
    return () => window.clearTimeout(t);
  }, [hover]);
  const k = Math.max(0, SKY_CATS.findIndex((c) => c.id === cat));
  const kind = SKY_CATS[k]!;
  const ids = kind.id === "recent" ? (recent.length ? recent : STARTERS) : kind.ids;
  const picks = ids.map((id) => SKY_PICKS.find((s) => s.id === id)).filter((s) => s !== undefined);
  const named = SKY_PICKS.find((s) => s.id === hover);
  const hoverCat = hover?.startsWith("cat:") ? SKY_CATS.find((c) => `cat:${c.id}` === hover) : null;
  // The outer ring fans out round its kind, so sliding straight out lands among its reactions.
  const start = catAngle(k);
  const step = (Math.PI * 2) / Math.max(picks.length, 9);
  const first = start - (step * (picks.length - 1)) / 2;
  const c = SIZE / 2;
  return createPortal(
    <div className="fixed inset-0 z-[85]" role="dialog" aria-label="Sky reactions" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div aria-hidden className="sky-wheel-dim pointer-events-none absolute inset-0" />
      <div className="absolute" style={{ left: at.x - SIZE / 2, top: at.y - SIZE / 2, width: SIZE, height: SIZE, transform: `scale(${Math.min(1, (window.innerWidth - 12) / SIZE)})` }}>
        <div className="sky-wheel absolute inset-0">
          {/* Two glass rings: kinds inside, reactions outside. */}
          <div aria-hidden className="sky-wheel-ring pointer-events-none absolute inset-0 rounded-full" />
          <div aria-hidden className="sky-wheel-core pointer-events-none absolute rounded-full" style={{ left: c - (INNER_R + INNER_D / 2 + 6), top: c - (INNER_R + INNER_D / 2 + 6), width: 2 * (INNER_R + INNER_D / 2 + 6), height: 2 * (INNER_R + INNER_D / 2 + 6) }} />
          {/* A wedge of light from the middle towards the kind that's open. */}
          <div aria-hidden className="sky-wheel-wedge pointer-events-none absolute inset-0 rounded-full" style={{ ["--a" as string]: `${(k / SKY_CATS.length) * 360}deg`, ["--w" as string]: `${360 / SKY_CATS.length}deg` }} />
          <p aria-live="polite" className="pointer-events-none absolute top-1/2 left-1/2 w-[62px] -translate-x-1/2 -translate-y-1/2 text-center text-[11px] leading-tight font-semibold text-ink">
            {named ? named.label : hoverCat ? hoverCat.label : kind.label}
          </p>
          {SKY_CATS.map((s, i) => {
            const a = catAngle(i);
            const on = s.id === cat;
            return (
              <button
                key={s.id}
                type="button"
                data-sky-pick={`cat:${s.id}`}
                aria-label={s.label}
                aria-pressed={on}
                onClick={() => setCat(s.id)}
                className={"sky-wheel-cat absolute grid place-items-center rounded-full" + (on ? " sky-wheel-cat-on" : "")}
                style={{ left: c + Math.cos(a) * INNER_R - INNER_D / 2, top: c + Math.sin(a) * INNER_R - INNER_D / 2, width: INNER_D, height: INNER_D, fontSize: 19, animationDelay: `${i * 18}ms` }}
              >
                <span aria-hidden>{s.emoji}</span>
              </button>
            );
          })}
          {picks.map((s, i) => {
            const a = first + i * step;
            const on = hover === s.id;
            return (
              <button
                key={`${cat}-${s.id}`}
                type="button"
                data-sky-pick={s.id}
                aria-label={s.label}
                onClick={() => onPick(s.id)}
                className="sky-wheel-pick absolute grid place-items-center rounded-full"
                style={{
                  left: c + Math.cos(a) * OUTER_R - OUTER_D / 2,
                  top: c + Math.sin(a) * OUTER_R - OUTER_D / 2,
                  width: OUTER_D,
                  height: OUTER_D,
                  fontSize: on ? 30 : 24,
                  background: on ? "var(--color-accent)" : "color-mix(in srgb, var(--color-surface) 62%, transparent)",
                  transform: on ? "scale(1.2)" : undefined,
                  transition: "transform .12s, background .12s",
                  animationDelay: `${i * 22}ms`,
                }}
              >
                <span aria-hidden>{s.emoji}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
