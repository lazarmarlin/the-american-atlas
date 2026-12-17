/**
 * Card pictures for the app: each card drawn once (draw-card.ts) and kept as an image, plus the
 * art each card needs. The same drawing goes into the printable PDF (print-cards.ts).
 */
import { CATALOG } from "@/lib/cryptid-catalog";
import { cardOf, type Card } from "@/lib/sightings/cards";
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
      }
      const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/webp", 0.92));
      return blob ? URL.createObjectURL(blob) : c.toDataURL("image/png");
    })();
    pictures.set(key, job);
  }
  return job;
}
