/**
 * Card pictures for the app: each card drawn once (draw-card.ts) and kept as an image, plus the
 * art each card needs. The same drawing goes into the printable PDF (print-cards.ts).
 */
import { CATALOG } from "@/lib/cryptid-catalog";
import { cardOf, variantOf, type Card } from "@/lib/sightings/cards";
import DRAWN from "@/lib/sightings/drawn.json";
import { GLYPHS, drawCard, drawCardBack, loadCardFonts, type CardArt, type CardExtras } from "@/lib/sightings/draw-card";

const LEGENDS = new Map(CATALOG.map((c) => [c.id, c.legend]));
export const legendOf = (card: Card): CardExtras => (card.type === "cryptid" ? { legend: card.flavor ?? LEGENDS.get(card.art) } : {});

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${src}`));
    img.src = src;
  });
}

/** A Haunt's picture (scripts/prep-card-art.py --haunt), or null while there's none. */
export const hauntArtUrl = (kind: string): string | null => ((DRAWN.haunt as string[]).includes(kind) ? `/sightings-art/haunt-${kind}.webp` : null);
/** The game card's backdrop (--lobby), or null. */
export const lobbyArtUrl: string | null = (DRAWN.lobby as string[]).includes("lobby") ? "/sightings-art/lobby.webp" : null;
const haunts = new Map<string, Promise<HTMLImageElement | null>>();
export function hauntArt(kind: string): Promise<HTMLImageElement | null> {
  const url = hauntArtUrl(kind);
  if (!url) return Promise.resolve(null);
  let job = haunts.get(kind);
  if (!job) {
    job = loadImage(url).catch(() => null);
    haunts.set(kind, job);
  }
  return job;
}

const scenes = new Map<string, Promise<CardArt>>();
/** A card's words and, for the full-art versions, the painted scene that fills its picture. */
export async function cardExtras(card: Card): Promise<CardExtras> {
  if (!(DRAWN.scene as string[]).includes(card.id)) return legendOf(card);
  let job = scenes.get(card.id);
  if (!job) {
    job = loadImage(`/sightings-art/${card.id}-scene.webp`).catch(() => null);
    scenes.set(card.id, job);
  }
  return { ...legendOf(card), scene: await job };
}

const arts = new Map<string, Promise<CardArt>>();
/** The drawing on a card: the creature's own, or a Hunt glyph for gear, weather, hoaxes and bait. */
export function cardArt(card: Card): Promise<CardArt> {
  let job = arts.get(card.id);
  if (!job) {
    job = (async () => {
      try {
        if (card.type === "cryptid") {
          const { creatureArt } = await import("@/lib/cryptid-art");
          const url = await creatureArt(card.art, "full");
          return url ? await loadImage(url) : null;
        }
        // A drawing made for the card (scripts/prep-card-art.py), else a Hunt glyph.
        if ((DRAWN.spot as string[]).includes(card.id)) return await loadImage(`/sightings-art/${card.id}.webp`);
        const glyph = GLYPHS[card.id];
        return glyph ? await loadImage(`/hunt-glyphs/${glyph}.webp`) : null;
      } catch {
        return null;
      }
    })();
    arts.set(card.id, job);
  }
  return job;
}

/** Shimmer: a foil sheen across the card, and a few glints. */
function shimmer(ctx: CanvasRenderingContext2D, w: number, no: number) {
  const h = w * 1.4;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, w * 0.045);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, w, h);
  const hues = [330, 40, 90, 170, 220, 280, 330];
  hues.forEach((hue, i) => g.addColorStop(i / (hues.length - 1), `hsla(${hue}, 85%, 70%, 0.38)`));
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "screen";
  const band = ctx.createLinearGradient(0, h * 0.15, w, h * 0.55);
  band.addColorStop(0, "rgba(255,255,255,0)");
  band.addColorStop(0.5, "rgba(255,255,255,0.22)");
  band.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, w, h);
  // Glints, placed by the card's number (the same every time).
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 7; i++) {
    // In the picture only, never over the words.
    const x = w * (0.1 + (((no * 37 + i * 131) % 97) / 97) * 0.8);
    const y = w * (0.22 + (((no * 53 + i * 71) % 89) / 89) * 0.48);
    const r = w * (0.006 + ((i * 7) % 5) * 0.002);
    ctx.beginPath();
    ctx.moveTo(x, y - r * 3);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r * 3);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Night Vision: the card in green through the goggles, scan lines, and the camera's REC mark. */
function nightVision(ctx: CanvasRenderingContext2D, w: number, no: number) {
  const h = Math.round(w * 1.4);
  const img = ctx.getImageData(0, 0, Math.round(w), h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!;
    const v = 18 + l * 0.9;
    d[i] = v * 0.32;
    d[i + 1] = Math.min(255, v * 1.08);
    d[i + 2] = v * 0.4;
  }
  ctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < h; y += Math.max(2, Math.round(w / 180))) ctx.fillRect(0, y, w, 1);
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.35, w / 2, h / 2, w * 0.85);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,20,0,0.45)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  const u = w / 100;
  ctx.fillStyle = "#ff3b30";
  ctx.beginPath();
  ctx.arc(11 * u, 24 * u, 1.3 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `700 ${2.8 * u}px ui-monospace, Menlo, monospace`;
  ctx.fillStyle = "#c8ffcf";
  ctx.textBaseline = "middle";
  ctx.fillText("REC", 13.5 * u, 24.2 * u);
  const hh = 1 + (no % 4), mm = (no * 7) % 60, ss = (no * 13) % 60;
  ctx.textAlign = "right";
  ctx.fillText(`0${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")} AM`, 91 * u, 24.2 * u);
  ctx.restore();
}

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

const pictures = new Map<string, Promise<string>>();
/** A card as an image URL, `width` pixels wide (made once). */
export function cardPicture(id: string, width = 360): Promise<string> {
  const key = `${id}@${width}`;
  let job = pictures.get(key);
  if (!job) {
    job = (async () => {
      await loadCardFonts();
      const c = canvasOf(width, width * 1.4);
      const ctx = c.getContext("2d")!;
      if (id === "back") drawCardBack(ctx, 0, 0, width);
      else {
        const card = cardOf(id);
        drawCard(ctx, card, 0, 0, width, await cardArt(card), await cardExtras(card));
        const v = variantOf(id);
        if (v === "shimmer") shimmer(ctx, width, card.no);
        if (v === "nightvision") nightVision(ctx, width, card.no);
      }
      const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/webp", 0.92));
      return blob ? URL.createObjectURL(blob) : c.toDataURL("image/png");
    })();
    pictures.set(key, job);
  }
  return job;
}
