/**
 * A creature as a picture to draw into a photo (the cryptid camera, trail cam shots, the paper):
 * its drawing if it has one, a dark silhouette of its outline if not, or a dark shape with eyes.
 * Plus the film grain and date stamps those photos share.
 */
import type { Creature } from "@/lib/cryptids";
import { creatureArt } from "@/lib/cryptid-art";
import { OUTLINES } from "@/lib/cryptid-outlines";

export type Sprite = HTMLImageElement | HTMLCanvasElement;

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("no image"));
    img.src = src;
  });
}

/** A dark silhouette of a picture (for creatures with only an outline so far). */
export function silhouette(img: HTMLImageElement, color = "#15120d") {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/** No drawing and no outline yet: a dark shape with eyes. */
export function blobShape() {
  const c = document.createElement("canvas");
  c.width = 200;
  c.height = 300;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#15120d";
  ctx.beginPath();
  ctx.ellipse(100, 170, 70, 120, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(100, 60, 45, 50, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8d27a";
  ctx.fillRect(80, 52, 10, 5);
  ctx.fillRect(110, 52, 10, 5);
  return c;
}

/** The outline as a silhouette, or the shape: what shows until the drawing is ready (or if there's none). */
export async function outlineSprite(creature: Creature): Promise<Sprite> {
  if (OUTLINES.has(creature.id)) {
    const img = await loadImage(`/hunt-outlines/${creature.id}.webp`).catch(() => null);
    if (img) return silhouette(img);
  }
  return blobShape();
}

/** The best picture there is of it. */
export async function creatureSprite(creature: Creature): Promise<Sprite> {
  const art = await creatureArt(creature.id, "full").catch(() => null);
  if (art) {
    const img = await loadImage(art).catch(() => null);
    if (img) return img;
  }
  return outlineSprite(creature);
}

/** Tiles of film grain, cycled. */
export function grainTiles(alpha = 95) {
  return Array.from({ length: 4 }, () => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const data = ctx.createImageData(64, 64);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = Math.random() * 255;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = alpha;
    }
    ctx.putImageData(data, 0, 0);
    return c;
  });
}

/** "NOV 29 2026  2:20:05 PM", camcorder style. */
export function stampText(now = new Date()) {
  const month = now.toLocaleString("en-US", { month: "short" }).toUpperCase();
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return `${month} ${now.getDate()} ${now.getFullYear()}  ${time}`;
}

/** A small random generator from a seed (so a photo comes out the same every time). */
export function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
