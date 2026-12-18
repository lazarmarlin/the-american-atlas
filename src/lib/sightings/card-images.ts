/**
 * Card pictures for the app: each card drawn once (draw-card.ts) and kept as an image, plus the
 * art each card needs. The same drawing goes into the printable PDF (print-cards.ts).
 */
import { CATALOG } from "@/lib/cryptid-catalog";
import { GOLD_PER_CARD, cardOf, goldSerial, variantOf, type Card } from "@/lib/sightings/cards";
import DRAWN from "@/lib/sightings/drawn.json";
import { backOf } from "@/lib/sightings/cards";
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
/** The Haunt faded behind a card's drawing: where the cryptid lives; the woods for Gear, ruins for a Hoax, a park for Bait. */
export function backdropKind(card: Card): string | null {
  const have = DRAWN.haunt as string[];
  if (card.type === "cryptid") return card.habitats.find((h) => have.includes(h)) ?? (have.includes("woods") ? "woods" : null);
  const kind = ({ gear: "woods", hoax: "ruins", bait: "park" } as Record<string, string>)[card.type];
  return kind && have.includes(kind) ? kind : null;
}

export async function cardExtras(card: Card, fullArt = false): Promise<CardExtras> {
  // Full art: a field variant's own scene, a Weather card's sky, or a Field Photo print. A plain
  // Legendary or Sacred card shows its creature, like the rest.
  const own = (card.type === "cryptid" && !!card.of) || card.type === "weather";
  if (!(DRAWN.scene as string[]).includes(card.id) || !(own || fullArt)) {
    const kind = backdropKind(card);
    return { ...legendOf(card), ...(kind ? { backdrop: await hauntArt(kind) } : {}) };
  }
  let job = scenes.get(card.id);
  if (!job) {
    job = loadImage(`/sightings-art/${card.id}-scene.webp`).catch(() => null);
    scenes.set(card.id, job);
  }
  return { ...legendOf(card), scene: await job };
}

const arts = new Map<string, Promise<CardArt>>();
/** The drawing on a card: the creature's own, or a Hunt glyph for gear, weather, hoaxes and bait. */
export function cardArt(card: Card, small = false): Promise<CardArt> {
  const key = small && card.type === "cryptid" ? `${card.id}~t` : card.id;
  let job = arts.get(key);
  if (!job) {
    job = (async () => {
      try {
        if (card.type === "cryptid") {
          const { creatureArt } = await import("@/lib/cryptid-art");
          const url = await creatureArt(card.art, small ? "thumb" : "full");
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
    arts.set(key, job);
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
  hues.forEach((hue, i) => g.addColorStop(i / (hues.length - 1), `hsla(${hue}, 90%, 62%, 0.5)`));
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "screen";
  const band = ctx.createLinearGradient(0, h * 0.15, w, h * 0.55);
  band.addColorStop(0, "rgba(255,255,255,0)");
  band.addColorStop(0.5, "rgba(255,255,255,0.4)");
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

/** Field Photo: a trail-cam frame over the full art (corner marks, the date stamp). */
function trailCam(ctx: CanvasRenderingContext2D, w: number, no: number) {
  const u = w / 100;
  const x0 = 6.5 * u, y0 = 19 * u, x1 = 93.5 * u, y1 = 74 * u, k = 6 * u;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 0.7 * u;
  for (const [x, y, dx, dy] of [[x0 + 2 * u, y0 + 2 * u, 1, 1], [x1 - 2 * u, y0 + 2 * u, -1, 1], [x0 + 2 * u, y1 - 2 * u, 1, -1], [x1 - 2 * u, y1 - 2 * u, -1, -1]] as const) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * k);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * k, y);
    ctx.stroke();
  }
  ctx.font = `700 ${2.4 * u}px ui-monospace, Menlo, monospace`;
  ctx.fillStyle = "rgba(255,240,200,0.95)";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 2;
  ctx.textAlign = "right";
  ctx.fillText(`CAM ${1 + (no % 9)}  ${String(1 + (no % 12)).padStart(2, "0")}/${String(1 + ((no * 7) % 28)).padStart(2, "0")}  ${String(no % 24).padStart(2, "0")}:${String((no * 11) % 60).padStart(2, "0")}`, x1 - 3 * u, y1 - 3 * u);
  ctx.restore();
}

/** Gold Cast: a gold frame over the card's own, and its number. */
function goldCast(ctx: CanvasRenderingContext2D, w: number, serial: number | null) {
  const u = w / 100;
  const h = w * 1.4;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#f7e3a1");
  g.addColorStop(0.35, "#c99a2e");
  g.addColorStop(0.55, "#fff1c2");
  g.addColorStop(0.8, "#a8781c");
  g.addColorStop(1, "#e9c86a");
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.2 * u;
  ctx.beginPath();
  ctx.roundRect(1.6 * u, 1.6 * u, w - 3.2 * u, h - 3.2 * u, 3.6 * u);
  ctx.stroke();
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = "rgba(255, 214, 120, 0.35)";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  if (serial !== null) {
    const label = `${serial} / ${GOLD_PER_CARD}`;
    ctx.font = `800 ${3 * u}px ui-sans-serif, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width + 4 * u;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(w / 2 - tw / 2, 16 * u, tw, 4.4 * u, 2.2 * u);
    ctx.fill();
    ctx.fillStyle = "#3a2a06";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, 18.3 * u);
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

declare const __SG_DRAW_HASH__: string;
/** Which look drawn cards are kept under ("dev" while developing: nothing is kept). */
const DRAW_HASH = typeof __SG_DRAW_HASH__ === "string" ? __SG_DRAW_HASH__ : "dev";

/**
 * Drawn cards are kept on the phone (Cache Storage), so the collection opens straight away the
 * next time. Kept under the look's hash; looks from before are cleared out the first time.
 */
let shelf: Promise<Cache | null> | null = null;
function keptCards(): Promise<Cache | null> {
  if (!shelf) {
    shelf = (async () => {
      if (DRAW_HASH === "dev" || typeof caches === "undefined") return null;
      try {
        const name = `sg-cards-${DRAW_HASH}`;
        for (const old of await caches.keys()) if (old.startsWith("sg-cards-") && old !== name) void caches.delete(old);
        return await caches.open(name);
      } catch {
        return null;
      }
    })();
  }
  return shelf;
}
const shelfKey = (key: string) => `${location.origin}/__sg-card/${encodeURIComponent(key)}`;

/**
 * Drawing is the slow part: two at a time, so the cards asked for first come first. A big card
 * (one tapped to see, or at the table) goes to the front, ahead of a grid still filling in.
 */
const waiting: (() => void)[] = [];
let drawing = 0;
async function turn<T>(job: () => Promise<T>, urgent = false): Promise<T> {
  if (drawing >= 2) await new Promise<void>((go) => (urgent ? waiting.unshift(go) : waiting.push(go)));
  drawing++;
  try {
    return await job();
  } finally {
    drawing--;
    waiting.shift()?.();
  }
}

async function drawPicture(id: string, width: number): Promise<Blob | null> {
  await loadCardFonts();
  const c = canvasOf(width, width * 1.4);
  const ctx = c.getContext("2d")!;
  if (id === "back" || id.startsWith("back~")) drawCardBack(ctx, 0, 0, width, backOf(id.split("~")[1] ?? "classic"));
  else {
    const card = cardOf(id);
    const v = variantOf(id);
    // Small cards (the collection's grid) use the small drawings: a third of the size to load.
    drawCard(ctx, card, 0, 0, width, await cardArt(card, width <= SMALL_CARD), await cardExtras(card, v === "photo"));
    if (v === "shimmer") shimmer(ctx, width, card.no);
    if (v === "nightvision") nightVision(ctx, width, card.no);
    if (v === "photo") trailCam(ctx, width, card.no);
    if (v === "gold") goldCast(ctx, width, goldSerial(id));
  }
  return new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/webp", 0.9));
}

/** The widest card drawn with the small drawings. */
export const SMALL_CARD = 240;

const pictures = new Map<string, Promise<string>>();
/** A card as an image URL, `width` pixels wide: kept from before, or drawn (and kept). */
export function cardPicture(id: string, width = 360): Promise<string> {
  const key = `${id}@${width}`;
  let job = pictures.get(key);
  if (!job) {
    job = (async () => {
      const kept = await keptCards();
      if (kept) {
        try {
          const hit = await kept.match(shelfKey(key));
          if (hit) return URL.createObjectURL(await hit.blob());
        } catch {
          /* draw it instead */
        }
      }
      const blob = await turn(() => drawPicture(id, width), width > SMALL_CARD);
      if (!blob) throw new Error(`Couldn't draw ${id}`);
      if (kept) void kept.put(shelfKey(key), new Response(blob, { headers: { "content-type": "image/webp" } })).catch(() => {});
      return URL.createObjectURL(blob);
    })();
    // A failed drawing can be tried again later.
    job.catch(() => pictures.delete(key));
    pictures.set(key, job);
  }
  return job;
}
