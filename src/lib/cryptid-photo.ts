/**
 * The cryptid camera's photo: the dice for a clear shot, the camera looks and frames, and the sizes
 * of things (shared by the tilt camera and the real AR one).
 */
import type { Creature } from "@/lib/cryptids";
import { wornEffects } from "@/lib/hunt-charms";
import { clearMultiplier, type FilterId, type FrameId } from "@/lib/hunt-level";

/** Shots before it's gone. */
export const SHOTS = 3;
/** The low-res picture the filter draws (its width, in pixels): smaller is fuzzier. */
export const LO_W = 110;
/** How tall each kind is, and how far off the ground it hovers (meters). */
export const BODY_M: Record<Creature["body"], { tall: number; up: number }> = {
  biped: { tall: 2.2, up: 0 },
  beast: { tall: 1.4, up: 0 },
  hound: { tall: 0.9, up: 0 },
  small: { tall: 0.55, up: 0 },
  hopper: { tall: 0.5, up: 0 },
  serpent: { tall: 1.1, up: 0 },
  winged: { tall: 1.6, up: 2.5 },
  glow: { tall: 0.6, up: 1.2 },
};

// --- The dice.

/** The chance of a clear photo, by how rare it is. */
export const CLEAR_CHANCE: Record<Creature["tier"], number> = { common: 1 / 12, regional: 1 / 25, legendary: 1 / 60 };

/** A clear lens fitted: a much better chance. */
export const LENS_BOOST = 2.5;
/** Clarity: every time it moves, a little better or worse for a clear shot (never said, only hinted by how sharp it looks). */
export const CLARITY_MIN = 0.55;
export const CLARITY_MAX = 1.7;
export const shiftClarity = (c: number) => Math.min(CLARITY_MAX, Math.max(CLARITY_MIN, c * (0.8 + Math.random() * 0.45)));
/** This shot's odds: the creature's, by its clarity right now, a lens and your level. */
export function rollOdds(creature: Creature, lens = false, clarity = 1) {
  // Higher levels: a little likelier.
  // Keen eyes (a charm): likelier still.
  const chance = Math.min(0.9, CLEAR_CHANCE[creature.tier] * clarity * (lens ? LENS_BOOST : 1) * clearMultiplier() * (1 + wornEffects().keen));
  const odds = Math.max(2, Math.round(1 / chance));
  return { odds, clear: Math.random() < 1 / odds };
}

// --- Looks and frames (unlocked by level).

/** The camera's color for each look (blur added on top live). */
export const LOOK_FILTER: Record<FilterId, string> = {
  trail: "grayscale(0.6) sepia(0.4) contrast(1.3) brightness(0.88)",
  vhs: "saturate(1.6) contrast(1.15) brightness(0.95) hue-rotate(-10deg)",
  sepia: "sepia(1) contrast(1.15) brightness(0.92)",
  infrared: "grayscale(1) contrast(1.6) brightness(1.1)",
};

/** A look's finishing touches, over the whole picture. */
export function lookPass(ctx: CanvasRenderingContext2D, look: FilterId, w: number, h: number, frame: number) {
  if (look === "vhs") {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
    if (frame % 40 < 6) {
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(0, (h * 0.7 + ((frame * 5) % (h * 0.3))) | 0, w, Math.max(2, h * 0.02));
    }
  } else if (look === "infrared") {
    // Heat colors, by how bright it is.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#3a0ca3");
    g.addColorStop(0.5, "#d00070");
    g.addColorStop(1, "#ff9500");
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (look === "sepia") {
    const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
    v.addColorStop(0, "rgba(60,30,0,0)");
    v.addColorStop(1, "rgba(60,30,0,0.45)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}

/** A frame around the photo. */
export function framed(photo: HTMLCanvasElement, frame: FrameId, caption: string): HTMLCanvasElement {
  if (frame === "none") return photo;
  const W = photo.width;
  const H = photo.height;
  const pad = frame === "evidence" ? Math.round(W * 0.03) : Math.round(W * 0.05);
  const bottom = frame === "polaroid" ? Math.round(W * 0.18) : frame === "guide" ? Math.round(W * 0.12) : Math.round(W * 0.09);
  const out = document.createElement("canvas");
  out.width = W + pad * 2;
  out.height = H + pad + bottom;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = frame === "polaroid" ? "#f7f5ef" : frame === "guide" ? "#f3e9d2" : "#111";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(photo, pad, pad);
  if (frame === "polaroid") {
    ctx.fillStyle = "#2a2a2a";
    ctx.font = `${Math.round(W * 0.06)}px "Bradley Hand", "Segoe Print", cursive`;
    ctx.fillText(caption, pad, H + pad + bottom * 0.6);
  } else if (frame === "guide") {
    ctx.strokeStyle = "#2a241c";
    ctx.lineWidth = 2;
    ctx.strokeRect(pad - 6, pad - 6, W + 12, H + 12);
    ctx.fillStyle = "#2a241c";
    ctx.font = `italic ${Math.round(W * 0.042)}px Georgia, serif`;
    ctx.fillText(`Fig. ${1 + Math.floor(Math.random() * 99)}. ${caption}`, pad, H + pad + bottom * 0.62);
  } else {
    const tagW = W * 0.62;
    ctx.fillStyle = "#f5d000";
    ctx.fillRect(pad, H + pad + bottom * 0.18, tagW, bottom * 0.64);
    ctx.fillStyle = "#111";
    ctx.font = `bold ${Math.round(W * 0.036)}px ui-monospace, monospace`;
    ctx.fillText(`EVIDENCE · CASE #${1000 + Math.floor(Math.random() * 9000)}`, pad + W * 0.02, H + pad + bottom * 0.62);
  }
  return out;
}

export const pickSaved = <T extends string>(key: string, list: readonly { id: T; level: number }[], level: number): T => {
  let saved = "";
  try {
    saved = localStorage.getItem(key) ?? "";
  } catch {
    saved = "";
  }
  return (list.find((x) => x.id === saved && x.level <= level)?.id ?? list[0]!.id) as T;
};

