/**
 * Card pictures for the app: each card drawn once (draw-card.ts) and kept as an image, plus the
 * art each card needs. The same drawing goes into the printable PDF (print-cards.ts).
 */
import { CATALOG } from "@/lib/cryptid-catalog";
import { cardOf, type Card } from "@/lib/sightings/cards";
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
        drawCard(ctx, card, 0, 0, width, await cardArt(card), legendOf(card));
      }
      const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/webp", 0.92));
      return blob ? URL.createObjectURL(blob) : c.toDataURL("image/png");
    })();
    pictures.set(key, job);
  }
  return job;
}
