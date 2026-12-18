/**
 * SIGHTINGS cards, drawn: one renderer for the app (card pictures) and for printing (the PDF), so a
 * printed card looks exactly like the one on screen. The look is an old naturalist's specimen card:
 * parchment, engraved rules, the creature's own field-guide drawing.
 *
 * Sizes are in "u" (a hundredth of the card's width); a card is 100 × 140 u (2.5 × 3.5 in).
 */
import { CARDS, HAUNTS, HOURS, PERKS, fieldText, REGIONS, SKIES, TIERS, TRAITS, type Body, type Card, type CryptidCard, type Hour, type Sky } from "@/lib/sightings/cards";
import type { HuntKind } from "@/lib/cryptids";

export const CARD_RATIO = 1.4;
type Ctx = CanvasRenderingContext2D;

/** The drawing on each card that isn't a creature (from the Hunt's own engraved drawings). */
export const GLYPHS: Record<string, string> = {
  "trail-camera": "trail-cam",
  "thermal-camera": "thermal",
  "night-vision": "night-vision",
  "plaster-cast-kit": "plaster-kit",
  binoculars: "binoculars",
  "old-newspaper": "newspaper",
  lantern: "decor-brass-lantern",
  "salt-line": "sugar",
  "full-moon": "strange-moon",
  "guy-in-a-suit": "costume",
  "fake-footprints": "foot",
  "doctored-photo": "film-roll",
  "decoy-call": "mic",
  "weather-balloon": "strange-airship",
  "pepperoni-roll": "meat",
  "audio-recorder": "decor-ham-radio",
  "camera-drone": "decor-quarry-drone",
  "emf-meter": "emf-meter",
  spotlight: "spotlight",
  "hunting-blind": "ghillie-suit",
  "field-journal": "decor-topo-map",
  "game-feeder": "bait-cooler",
  hail: "strange-meteors",
  blizzard: "mishap-snow-cam",
  "dust-devil": "decor-old-compass",
  drizzle: "rain-cover",
  "harvest-moon": "strange-moon",
  "morning-mist": "lens",
  "rubber-mask": "sq-mascot",
  "fishing-line-puppet": "tripod",
  "blurry-video": "telephoto",
  "planted-hair-sample": "hair-tuft",
  "tall-tale": "newspaper",
  "green-chile-stew": "decor-cast-iron",
  runza: "flour",
  "spam-musubi": "jar",
  "clam-chowder": "fish",
  "shoofly-pie": "decor-pie-tin",
  "smoked-salmon": "fish",
  "cheese-curds": "jar",
  hushpuppies: "pot",
  "pork-roll": "bait",
  "night-shift-trucker": "decor-mile-marker",
  "sheriffs-deputy": "decor-deputy-flashlight",
  "old-timer": "decor-rocker",
  "hunting-party": "decor-antlers",
  "local-reporter": "decor-typewriter",
  "flash-flood": "decor-survey-buoy",
  "unmarked-graves": "decor-case-plaque",
  bookmobile: "decor-bookshelf",
  "new-footbridge": "decor-driftwood",
  "ghost-town": "decor-open-sign",
  "hoax-hunter": "decor-great-lens",
  "bluebird-day": "decor-perch",
  "viral-video": "cam-housing",
  "costume-contest": "costume",
  "burnt-ends": "meat",
  sopaipillas: "flour",
  "boiled-peanuts": "pot",
  pasty: "decor-pie-tin",
  "marionberry-pie": "decor-pie-tin",
  malasadas: "flour",
  debunk: "decor-evidence-board",
  "unreliable-witness": "decor-rocker",
  "skeptics-report": "decor-typewriter",
  retraction: "ad-frontpage",
};

const FRAME: Record<string, { frame: string; accent: string; label?: string }> = {
  common: { frame: "#55533a", accent: "#a39d6c" },
  uncommon: { frame: "#2d4b37", accent: "#7d9d68" },
  rare: { frame: "#1f3d5c", accent: "#7fa6c9" },
  ultra: { frame: "#4a2452", accent: "#c59ad0" },
  legendary: { frame: "#5a1d1a", accent: "#c9a24a" },
  sacred: { frame: "#123f45", accent: "#d8c58f" },
  gear: { frame: "#37464f", accent: "#9fb3bd", label: "GEAR" },
  weather: { frame: "#2a4669", accent: "#a9c3df", label: "WEATHER" },
  hoax: { frame: "#47294f", accent: "#c08bd0", label: "HOAX" },
  bait: { frame: "#73441c", accent: "#d9a05b", label: "BAIT" },
  witness: { frame: "#5b3f2a", accent: "#d1a77a", label: "WITNESS" },
  haunt: { frame: "#2f4a35", accent: "#9cc08f", label: "HAUNT" },
};
export const frameOf = (card: Card) =>
  FRAME[card.type === "cryptid" ? card.rarity : card.type === "gear" && (card.gear === "witness" || card.gear === "haunt") ? card.gear : card.type]!;

const INK = "#2b2118";
const SOFT = "#5c5040";
const PAPER = "#f3e9d3";
const SERIF = '"Newsreader", Georgia, serif';
const SANS = '"Outfit", "Helvetica Neue", Arial, sans-serif';

/** Fonts must be in before the canvas uses them (else the first cards come out in a fallback). */
let fontsReady: Promise<unknown> | null = null;
export function loadCardFonts() {
  if (typeof document === "undefined") return Promise.resolve();
  fontsReady ??= Promise.all([
    document.fonts.load(`600 40px ${SERIF}`),
    document.fonts.load(`italic 400 40px ${SERIF}`),
    document.fonts.load(`700 40px ${SANS}`),
    document.fonts.load(`500 40px ${SANS}`),
  ]).catch(() => undefined);
  return fontsReady;
}

// ---------------------------------------------------------------- small drawing helpers

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A tiny seeded random, so a card's paper grain is the same every time. */
function grainRand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Wraps text into lines that fit `width`. */
function lines(ctx: Ctx, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(tryLine).width > width && line) {
        out.push(line);
        line = word;
      } else line = tryLine;
    }
    out.push(line);
  }
  return out;
}

/** Text runs (bold lead-in, then plain) wrapped together. */
type Run = { text: string; font: string; color?: string };
function layoutRuns(ctx: Ctx, runs: Run[], width: number): { words: { text: string; font: string; color: string; x: number }[]; line: number }[] {
  const out: { words: { text: string; font: string; color: string; x: number }[]; line: number }[] = [{ words: [], line: 0 }];
  let x = 0;
  for (const run of runs) {
    ctx.font = run.font;
    const space = ctx.measureText(" ").width;
    for (const word of run.text.split(/\s+/).filter(Boolean)) {
      const w = ctx.measureText(word).width;
      if (x > 0 && x + w > width) {
        out.push({ words: [], line: out.length });
        x = 0;
      }
      out.at(-1)!.words.push({ text: word, font: run.font, color: run.color ?? INK, x });
      x += w + space;
    }
  }
  return out;
}

/** Draws paragraphs of runs in a box, shrinking the type (sizes in u) until it fits. Returns the size used. */
function textBox(ctx: Ctx, paras: (size: number) => Run[][], x: number, y: number, w: number, h: number, start: number, min: number, u: number) {
  for (let size = start; size >= min; size -= 0.1) {
    const px = size * u;
    const lead = px * 1.24;
    const gap = px * 0.5;
    const laid = paras(size).map((runs) => layoutRuns(ctx, runs, w));
    const total = laid.reduce((n, p) => n + p.length * lead, 0) + (laid.length - 1) * gap;
    if (total <= h || size - 0.1 < min) {
      let cy = y + px;
      for (const para of laid) {
        for (const line of para) {
          for (const word of line.words) {
            ctx.font = word.font;
            ctx.fillStyle = word.color;
            ctx.fillText(word.text, x + word.x, cy);
          }
          cy += lead;
        }
        cy += gap;
      }
      return size;
    }
  }
  return min;
}

/** Name text, shrunk to fit one line. */
function fitLine(ctx: Ctx, text: string, font: (size: number) => string, max: number, min: number, width: number) {
  let size = max;
  for (; size > min; size -= 0.25) {
    ctx.font = font(size);
    if (ctx.measureText(text).width <= width) break;
  }
  ctx.font = font(size);
  return size;
}

// ---------------------------------------------------------------- icons (simple engraved marks)

function hourIcon(ctx: Ctx, hour: Hour | null, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.18;
  if (hour === "day") {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.65, cy + Math.sin(a) * r * 0.65);
      ctx.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
      ctx.stroke();
    }
  } else if (hour === "dusk") {
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.2, r * 0.6, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - r, cy + r * 0.35);
    ctx.lineTo(cx + r, cy + r * 0.35);
    ctx.stroke();
  } else if (hour === "night") {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(cx + r * 0.38, cy - r * 0.2, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.45);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + r * 0.35, cy + r * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

function skyIcon(ctx: Ctx, sky: Sky, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = "round";
  const cloud = (ox = 0, oy = 0, s = 1) => {
    ctx.beginPath();
    ctx.arc(cx - r * 0.35 * s + ox, cy + oy, r * 0.32 * s, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(cx + ox, cy - r * 0.18 * s + oy, r * 0.42 * s, Math.PI, 0);
    ctx.arc(cx + r * 0.4 * s + ox, cy + oy, r * 0.3 * s, Math.PI * 1.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.fill();
  };
  switch (sky) {
    case "clear":
      hourIcon(ctx, "day", cx, cy, r, color);
      break;
    case "fog":
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.85 + (i === 0 ? r * 0.2 : 0), cy + i * r * 0.42);
        ctx.lineTo(cx + r * 0.85 - (i === 0 ? 0 : r * 0.2), cy + i * r * 0.42);
        ctx.stroke();
      }
      break;
    case "rain":
      cloud(0, -r * 0.25);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * r * 0.4, cy + r * 0.2);
        ctx.lineTo(cx + i * r * 0.4 - r * 0.12, cy + r * 0.75);
        ctx.stroke();
      }
      break;
    case "storm":
      cloud(0, -r * 0.3);
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.05, cy + r * 0.05);
      ctx.lineTo(cx - r * 0.2, cy + r * 0.5);
      ctx.lineTo(cx + r * 0.08, cy + r * 0.45);
      ctx.lineTo(cx - r * 0.12, cy + r * 0.95);
      ctx.stroke();
      break;
    case "snow":
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(a) * r * 0.8, cy - Math.sin(a) * r * 0.8);
        ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
      break;
    case "wind":
      for (let i = 0; i < 3; i++) {
        const y = cy + (i - 1) * r * 0.42;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.85, y);
        ctx.lineTo(cx + r * (i === 1 ? 0.55 : 0.3), y);
        ctx.arc(cx + r * (i === 1 ? 0.55 : 0.3), y - r * 0.17, r * 0.17, Math.PI * 0.5, -Math.PI * 0.7, true);
        ctx.stroke();
      }
      break;
    case "moon":
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(cx - r * 0.2, cy - r * 0.15, r * 0.16, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.25, cy + r * 0.2, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();
}

/** The mark of each body kind, top right of a cryptid card. */
function bodyIcon(ctx: Ctx, body: Body, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.16;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (body) {
    case "biped": // a big footprint
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.15, r * 0.32, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(cx - r * 0.33 + i * r * 0.22, cy - r * 0.55 - (i === 0 ? 0 : r * 0.05), r * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "beast": // three claw marks
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * r * 0.35 - r * 0.15, cy - r * 0.75);
        ctx.quadraticCurveTo(cx + i * r * 0.35 + r * 0.2, cy, cx + i * r * 0.35 - r * 0.05, cy + r * 0.8);
        ctx.stroke();
      }
      break;
    case "hound": // a paw
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.3, r * 0.38, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [dx, dy] of [
        [-0.5, -0.15],
        [-0.18, -0.55],
        [0.18, -0.55],
        [0.5, -0.15],
      ]) {
        ctx.beginPath();
        ctx.ellipse(cx + dx! * r, cy + dy! * r, r * 0.15, r * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "serpent": // humps in the water
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy + r * 0.35);
      for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(cx - r * 0.6 + i * r * 0.6, cy - r * 0.55, cx - r * 0.3 + i * r * 0.6, cy + r * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.95, cy + r * 0.7);
      ctx.lineTo(cx + r * 0.95, cy + r * 0.7);
      ctx.stroke();
      break;
    case "winged": // a wing
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.8, cy + r * 0.5);
      ctx.quadraticCurveTo(cx - r * 0.2, cy - r * 0.9, cx + r * 0.9, cy - r * 0.6);
      ctx.quadraticCurveTo(cx + r * 0.3, cy - r * 0.1, cx + r * 0.6, cy + r * 0.1);
      ctx.quadraticCurveTo(cx + r * 0.1, cy + r * 0.15, cx + r * 0.25, cy + r * 0.45);
      ctx.quadraticCurveTo(cx - r * 0.2, cy + r * 0.35, cx - r * 0.8, cy + r * 0.5);
      ctx.fill();
      break;
    case "small": // two big eyes
      for (const dx of [-0.35, 0.35]) {
        ctx.beginPath();
        ctx.ellipse(cx + dx * r, cy, r * 0.28, r * 0.42, dx * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "glow": // a four-point glint
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 === 0 ? r * 0.95 : r * 0.25;
        ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case "hopper": // a leap
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.85, cy + r * 0.6);
      ctx.quadraticCurveTo(cx, cy - r * 1.1, cx + r * 0.85, cy + r * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.55, cy + r * 0.25);
      ctx.lineTo(cx + r * 0.88, cy + r * 0.62);
      ctx.lineTo(cx + r * 0.45, cy + r * 0.7);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

/** The little Haunt pictograms (Haunt cards, the board). */
export function hauntIcon(ctx: Ctx, kind: HuntKind, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const tri = (x: number, base: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.moveTo(x - w, base);
    ctx.lineTo(x, base - h);
    ctx.lineTo(x + w, base);
    ctx.closePath();
    ctx.fill();
  };
  switch (kind) {
    case "woods":
      tri(cx - r * 0.35, cy + r * 0.55, r * 0.35, r * 1.2);
      tri(cx + r * 0.3, cy + r * 0.65, r * 0.42, r * 1.45);
      ctx.fillRect(cx - r * 0.38, cy + r * 0.5, r * 0.06, r * 0.25);
      ctx.fillRect(cx + r * 0.27, cy + r * 0.6, r * 0.06, r * 0.2);
      break;
    case "high":
      tri(cx - r * 0.2, cy + r * 0.7, r * 0.8, r * 1.5);
      tri(cx + r * 0.5, cy + r * 0.7, r * 0.5, r * 0.9);
      break;
    case "water":
      for (let i = 0; i < 3; i++) {
        const y = cy - r * 0.4 + i * r * 0.45;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.9, y);
        for (let k = 0; k < 3; k++) ctx.quadraticCurveTo(cx - r * 0.6 + k * r * 0.6, y - r * 0.25, cx - r * 0.3 + k * r * 0.6, y);
        ctx.stroke();
      }
      break;
    case "park":
      ctx.fillRect(cx - r * 0.8, cy, r * 1.6, r * 0.14);
      ctx.fillRect(cx - r * 0.8, cy - r * 0.35, r * 1.6, r * 0.12);
      ctx.fillRect(cx - r * 0.7, cy, r * 0.1, r * 0.6);
      ctx.fillRect(cx + r * 0.6, cy, r * 0.1, r * 0.6);
      break;
    case "graves":
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.45, cy + r * 0.75);
      ctx.lineTo(cx - r * 0.45, cy - r * 0.2);
      ctx.arc(cx, cy - r * 0.2, r * 0.45, Math.PI, 0);
      ctx.lineTo(cx + r * 0.45, cy + r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PAPER;
      ctx.fillRect(cx - r * 0.05, cy - r * 0.45, r * 0.1, r * 0.55);
      ctx.fillRect(cx - r * 0.22, cy - r * 0.3, r * 0.44, r * 0.1);
      break;
    case "ruins":
      ctx.fillRect(cx - r * 0.7, cy - r * 0.6, r * 0.25, r * 1.3);
      ctx.fillRect(cx + r * 0.1, cy - r * 0.1, r * 0.25, r * 0.8);
      ctx.fillRect(cx - r * 0.85, cy + r * 0.65, r * 1.7, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.45, cy - r * 0.6);
      ctx.lineTo(cx - r * 0.1, cy - r * 0.45);
      ctx.stroke();
      break;
    case "bridge":
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.95, cy + r * 0.2);
      ctx.quadraticCurveTo(cx, cy - r * 0.55, cx + r * 0.95, cy + r * 0.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.95, cy + r * 0.2);
      ctx.lineTo(cx + r * 0.95, cy + r * 0.2);
      ctx.stroke();
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * r * 0.35, cy + r * 0.2);
        ctx.lineTo(cx + i * r * 0.35, cy + r * 0.2 - (r * 0.75 - Math.abs(i) * r * 0.2));
        ctx.stroke();
      }
      break;
    case "library":
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - r * 0.75 + i * r * 0.38, cy - r * 0.6 + (i % 2) * r * 0.1, r * 0.28, r * 1.2 - (i % 2) * r * 0.1);
      ctx.fillRect(cx - r * 0.85, cy + r * 0.62, r * 1.7, r * 0.1);
      break;
  }
  ctx.restore();
}

// ---------------------------------------------------------------- pieces of a card

function paper(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, seed: number, tint = PAPER) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = tint;
  ctx.fill();
  // Grain and a faint foxing near the edges.
  ctx.save();
  rr(ctx, x, y, w, h, r);
  ctx.clip();
  const rand = grainRand(seed);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = rand() < 0.5 ? "rgba(120,95,60,0.06)" : "rgba(255,255,255,0.18)";
    const s = 0.4 + rand() * 1.4;
    ctx.fillRect(x + rand() * w, y + rand() * h, (s * w) / 200, (s * w) / 200);
  }
  const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(110,80,40,0.16)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** Fine diagonal hatching, like an engraving's shading. */
function hatch(ctx: Ctx, x: number, y: number, w: number, h: number, gap: number, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = gap * 0.12;
  for (let i = -h; i < w; i += gap) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Where the creature lives, faded to an old print behind it (Dec 18: the user's pick over plain tints):
 * the Haunt's picture at a third strength, taken to sepia with blend modes (no ctx.filter, which
 * Safari's canvas lacks), and lightened in the middle so the drawing stands clear.
 */
function fadedHaunt(ctx: Ctx, img: NonNullable<CardArt>, r: { x: number; y: number; w: number; h: number }) {
  ctx.save();
  ctx.fillStyle = "#f1e8d2";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const s = Math.max(r.w / img.width, r.h / img.height);
  ctx.globalAlpha = 0.33;
  ctx.drawImage(img, r.x + (r.w - img.width * s) / 2, r.y + (r.h - img.height * s) / 2, img.width * s, img.height * s);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "saturation";
  ctx.fillStyle = "#808080";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.globalCompositeOperation = "color";
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = "#a8875a";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  const g = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, r.h * 0.05, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.55);
  g.addColorStop(0, "rgba(246,239,222,0.75)");
  g.addColorStop(1, "rgba(246,239,222,0.05)");
  ctx.fillStyle = g;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
}

const ART_TINT: Record<string, [string, string]> = {
  day: ["#f1e2b0", "#f8f1dc"],
  dusk: ["#e8c3b0", "#f5e6d8"],
  night: ["#bcc5da", "#e5e8f1"],
  any: ["#ded7c3", "#f1ecdf"],
  gear: ["#d4dde0", "#eef2f2"],
  hoax: ["#dccde2", "#f3edf5"],
  bait: ["#ecd2ae", "#f8eedd"],
};

/** A weather card's art: the sky itself, engraved. */
function skyScene(ctx: Ctx, sky: Sky, x: number, y: number, w: number, h: number, u: number) {
  const tops: Record<Sky, [string, string]> = {
    clear: ["#9cc3e4", "#f4e7c2"],
    fog: ["#c9ccc8", "#eeeeea"],
    rain: ["#8d9aa6", "#d8dde0"],
    storm: ["#4d566b", "#a3a9b5"],
    snow: ["#c7d3df", "#f5f7f9"],
    wind: ["#a9c1cf", "#eaf0ee"],
    moon: ["#1f2b4a", "#56618a"],
  };
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, tops[sky][0]);
  g.addColorStop(1, tops[sky][1]);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  hatch(ctx, x, y, w, h, 1.6 * u, "rgba(40,40,60,0.08)");
  // Hills along the bottom.
  ctx.fillStyle = sky === "moon" || sky === "storm" ? "rgba(20,25,35,0.8)" : "rgba(70,80,60,0.55)";
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + h * 0.78);
  ctx.quadraticCurveTo(x + w * 0.25, y + h * 0.62, x + w * 0.5, y + h * 0.8);
  ctx.quadraticCurveTo(x + w * 0.75, y + h * 0.66, x + w, y + h * 0.76);
  ctx.lineTo(x + w, y + h);
  ctx.fill();
  // Pines.
  for (let i = 0; i < 7; i++) {
    const px = x + w * (0.06 + i * 0.14);
    const base = y + h * (0.86 + (i % 2) * 0.04);
    const ph = h * (0.18 + (i % 3) * 0.05);
    ctx.beginPath();
    ctx.moveTo(px - ph * 0.28, base);
    ctx.lineTo(px, base - ph);
    ctx.lineTo(px + ph * 0.28, base);
    ctx.fill();
  }
  const line = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
  };
  switch (sky) {
    case "clear": {
      const cx = x + w * 0.68;
      const cy = y + h * 0.32;
      ctx.fillStyle = "rgba(255,236,170,0.95)";
      ctx.beginPath();
      ctx.arc(cx, cy, h * 0.12, 0, Math.PI * 2);
      ctx.fill();
      line("rgba(200,150,60,0.6)", 0.5 * u);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * h * 0.16, cy + Math.sin(a) * h * 0.16);
        ctx.lineTo(cx + Math.cos(a) * h * (i % 2 ? 0.22 : 0.27), cy + Math.sin(a) * h * (i % 2 ? 0.22 : 0.27));
        ctx.stroke();
      }
      break;
    }
    case "fog":
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.35 + (i % 2) * 0.15})`;
        rr(ctx, x - w * 0.1 + (i % 3) * w * 0.12, y + h * (0.35 + i * 0.09), w * 0.9, h * 0.06, h * 0.03);
        ctx.fill();
      }
      break;
    case "rain":
    case "storm": {
      ctx.fillStyle = sky === "storm" ? "rgba(40,45,60,0.85)" : "rgba(110,120,130,0.75)";
      for (const [cx, cy, s] of [
        [0.3, 0.22, 1],
        [0.6, 0.18, 1.3],
        [0.85, 0.26, 0.9],
      ] as const) {
        ctx.beginPath();
        ctx.ellipse(x + w * cx, y + h * cy, w * 0.17 * s, h * 0.09 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      line("rgba(220,230,245,0.7)", 0.35 * u);
      for (let i = 0; i < 26; i++) {
        const rx = x + ((i * 37) % 100) * (w / 100);
        const ry = y + h * (0.32 + ((i * 13) % 40) / 100);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 1.2 * u, ry + 5 * u);
        ctx.stroke();
      }
      if (sky === "storm") {
        line("rgba(255,240,170,0.95)", 0.9 * u);
        ctx.beginPath();
        ctx.moveTo(x + w * 0.58, y + h * 0.26);
        ctx.lineTo(x + w * 0.5, y + h * 0.46);
        ctx.lineTo(x + w * 0.57, y + h * 0.45);
        ctx.lineTo(x + w * 0.47, y + h * 0.7);
        ctx.stroke();
      }
      break;
    }
    case "snow":
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      for (let i = 0; i < 40; i++) {
        ctx.beginPath();
        ctx.arc(x + ((i * 29) % 100) * (w / 100), y + h * (((i * 17) % 80) / 100), (0.5 + (i % 3) * 0.35) * u, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "wind":
      line("rgba(70,90,110,0.55)", 0.6 * u);
      for (let i = 0; i < 5; i++) {
        const wy = y + h * (0.2 + i * 0.1);
        const wx = x + w * (0.1 + (i % 2) * 0.15);
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.bezierCurveTo(wx + w * 0.25, wy - h * 0.05, wx + w * 0.45, wy + h * 0.05, wx + w * 0.6, wy);
        ctx.arc(wx + w * 0.6, wy - h * 0.035, h * 0.035, Math.PI * 0.5, -Math.PI * 0.8, true);
        ctx.stroke();
      }
      break;
    case "moon": {
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      for (let i = 0; i < 30; i++) {
        ctx.beginPath();
        ctx.arc(x + ((i * 41) % 100) * (w / 100), y + h * (((i * 23) % 55) / 100), (0.25 + (i % 3) * 0.15) * u, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
}

function drawImageContain(ctx: Ctx, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function badge(ctx: Ctx, kind: "power" | "grit", value: number, cx: number, cy: number, r: number, u: number) {
  ctx.save();
  ctx.fillStyle = kind === "power" ? "#8b2f2a" : "#33536b";
  ctx.strokeStyle = "#f3e9d3";
  ctx.lineWidth = 0.7 * u;
  ctx.beginPath();
  if (kind === "power") {
    // A rough burst.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.82;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
  } else {
    // A shield.
    ctx.moveTo(cx - r * 0.85, cy - r * 0.8);
    ctx.lineTo(cx + r * 0.85, cy - r * 0.8);
    ctx.lineTo(cx + r * 0.8, cy + r * 0.1);
    ctx.quadraticCurveTo(cx + r * 0.6, cy + r * 0.75, cx, cy + r);
    ctx.quadraticCurveTo(cx - r * 0.6, cy + r * 0.75, cx - r * 0.8, cy + r * 0.1);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff8ea";
  ctx.font = `700 ${r * 1.05}px ${SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(value), cx, cy + (kind === "grit" ? -r * 0.02 : r * 0.04));
  ctx.restore();
}

function rarityMark(ctx: Ctx, card: Card, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  if (card.rarity === "common") ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
  else if (card.rarity === "sacred") {
    // A ring around a dot.
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2, true);
    ctx.moveTo(cx + r * 0.32, cy);
    ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2);
  }
  else if (card.rarity === "uncommon") {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.75, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.75, cy);
  } else if (card.rarity === "rare") {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.95, cy + r * 0.7);
    ctx.lineTo(cx - r * 0.95, cy + r * 0.7);
  } else if (card.rarity === "ultra") {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.62;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
  } else
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.45;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- the card

export type CardArt = (CanvasImageSource & { width: number; height: number }) | null;
export type CardExtras = { legend?: string; home?: string; scene?: CardArt; /** A Haunt's picture, faded behind the drawing. */ backdrop?: CardArt };

/** Draws a card at (x, y), `w` wide (its height is 1.4 × w). */
export function drawCard(ctx: Ctx, card: Card, x: number, y: number, w: number, art: CardArt, extras: CardExtras = {}) {
  const u = w / 100;
  const h = w * CARD_RATIO;
  const { frame, accent, label } = frameOf(card);
  ctx.save();
  ctx.translate(x, y);
  // The frame and the paper.
  rr(ctx, 0, 0, w, h, 4.5 * u);
  ctx.fillStyle = frame;
  ctx.fill();
  if (card.rarity === "legendary" || card.rarity === "sacred") {
    // Gilt edge.
    rr(ctx, 1.2 * u, 1.2 * u, w - 2.4 * u, h - 2.4 * u, 3.6 * u);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.6 * u;
    ctx.stroke();
  }
  paper(ctx, 3 * u, 3 * u, w - 6 * u, h - 6 * u, 2.6 * u, card.no * 7919);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // Cost medallion.
  const medal = { x: 11 * u, y: 11.5 * u, r: 6.6 * u };
  ctx.beginPath();
  ctx.arc(medal.x, medal.y, medal.r, 0, Math.PI * 2);
  ctx.fillStyle = frame;
  ctx.fill();
  ctx.lineWidth = 0.9 * u;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.fillStyle = "#fff8ea";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${7.4 * u}px ${SANS}`;
  ctx.fillText(card.type === "hoax" ? "?" : String(card.cost), medal.x, medal.y + 0.3 * u);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // Name.
  fitLine(ctx, card.name, (s) => `600 ${s}px ${SERIF}`, 7.2 * u, 3.8 * u, 63 * u);
  ctx.fillStyle = INK;
  ctx.fillText(card.name, 20 * u, 14.2 * u);
  // Top right: the body mark, or the card's type.
  if (card.type === "cryptid") {
    ctx.beginPath();
    ctx.arc(89 * u, 11.5 * u, 5.2 * u, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.6 * u;
    ctx.stroke();
    bodyIcon(ctx, card.body, 89 * u, 11.5 * u, 3.6 * u, frame);
  } else {
    ctx.font = `700 ${2.9 * u}px ${SANS}`;
    ctx.fillStyle = frame;
    ctx.textAlign = "right";
    ctx.fillText(label ?? "", 94 * u, 9 * u);
    ctx.textAlign = "left";
  }

  // The art window.
  // Cryptids need room for their habits and words; other cards have a bigger picture.
  const art_ = card.type === "cryptid" ? { x: 6.5 * u, y: 19 * u, w: 87 * u, h: 55 * u } : { x: 6.5 * u, y: 19 * u, w: 87 * u, h: 66 * u };
  ctx.save();
  rr(ctx, art_.x, art_.y, art_.w, art_.h, 1.5 * u);
  ctx.clip();
  if (extras.scene) {
    // Full art: a painted scene fills the window.
    const img = extras.scene;
    const s = Math.max(art_.w / img.width, art_.h / img.height);
    ctx.drawImage(img, art_.x + (art_.w - img.width * s) / 2, art_.y + (art_.h - img.height * s) / 2, img.width * s, img.height * s);
  } else if (card.type === "weather") skyScene(ctx, card.sky, art_.x, art_.y, art_.w, art_.h, u);
  else {
    if (extras.backdrop) fadedHaunt(ctx, extras.backdrop, art_);
    else {
    const tint = ART_TINT[card.type === "cryptid" ? (card.hour ?? "any") : card.type] ?? ART_TINT.any!;
    const g = ctx.createRadialGradient(art_.x + art_.w / 2, art_.y + art_.h * 0.45, art_.h * 0.1, art_.x + art_.w / 2, art_.y + art_.h / 2, art_.w * 0.7);
    g.addColorStop(0, tint[1]);
    g.addColorStop(1, tint[0]);
    ctx.fillStyle = g;
    ctx.fillRect(art_.x, art_.y, art_.w, art_.h);
    hatch(ctx, art_.x, art_.y, art_.w, art_.h, 1.4 * u, "rgba(60,45,30,0.07)");
    }
    if (card.type === "cryptid") {
      // The ground line.
      ctx.strokeStyle = "rgba(60,45,30,0.25)";
      ctx.lineWidth = 0.35 * u;
      ctx.beginPath();
      ctx.moveTo(art_.x + 8 * u, art_.y + art_.h - 5 * u);
      ctx.lineTo(art_.x + art_.w - 8 * u, art_.y + art_.h - 5 * u);
      ctx.stroke();
    }
    if (art) drawImageContain(ctx, art, art_.x + 3 * u, art_.y + 2 * u, art_.w - 6 * u, art_.h - 4 * u);
  }
  if (card.type === "weather" && art && !extras.scene) drawImageContain(ctx, art, art_.x + art_.w * 0.52, art_.y + art_.h * 0.3, art_.w * 0.45, art_.h * 0.65);
  if (card.type === "hoax") {
    // A rubber stamp.
    ctx.save();
    ctx.translate(art_.x + art_.w * 0.73, art_.y + art_.h * 0.22);
    ctx.rotate(-0.22);
    ctx.strokeStyle = "rgba(160,30,40,0.8)";
    ctx.lineWidth = 0.8 * u;
    rr(ctx, -12 * u, -4.5 * u, 24 * u, 9 * u, 1.2 * u);
    ctx.stroke();
    ctx.fillStyle = "rgba(160,30,40,0.85)";
    ctx.font = `700 ${5.4 * u}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("HOAX", 0, 0.3 * u);
    ctx.restore();
  }
  ctx.restore();
  rr(ctx, art_.x, art_.y, art_.w, art_.h, 1.5 * u);
  ctx.strokeStyle = frame;
  ctx.lineWidth = 0.55 * u;
  ctx.stroke();
  if (card.rarity === "legendary" || card.rarity === "sacred") {
    rr(ctx, art_.x + 1 * u, art_.y + 1 * u, art_.w - 2 * u, art_.h - 2 * u, 1 * u);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.35 * u;
    ctx.stroke();
  }

  if (card.type === "cryptid") cryptidFace(ctx, card, u, w, h, frame, accent, extras);
  else otherFace(ctx, card, u, w, h, frame, accent);

  // Footer: set number and rarity.
  ctx.fillStyle = SOFT;
  ctx.font = `500 ${2.15 * u}px ${SANS}`;
  ctx.textAlign = "center";
  const kind = card.type === "cryptid" ? `${TRAITS[card.body].name} · ${TIERS[card.rarity].name}` : `${label![0]}${label!.slice(1).toLowerCase()} · ${TIERS[card.rarity].name}`;
  ctx.fillText(kind, 50 * u, 130.6 * u);
  ctx.font = `500 ${1.9 * u}px ${SANS}`;
  ctx.fillText(`SIGHTINGS · ${String(card.no).padStart(3, "0")}/${CARDS.length}`, 50 * u, 134 * u);
  rarityMark(ctx, card, 50 * u, 126.2 * u, 1.5 * u, card.rarity === "legendary" ? "#b48a2c" : card.rarity === "sacred" ? "#9c8642" : frame);
  ctx.restore();
}

function cryptidFace(ctx: Ctx, card: CryptidCard, u: number, w: number, h: number, frame: string, accent: string, extras: CardExtras) {
  // The habits strip: hour, places, sky; and home.
  const y = 79.2 * u;
  hourIcon(ctx, card.hour, 9.5 * u, y - 1.1 * u, 2.4 * u, frame);
  ctx.fillStyle = INK;
  ctx.font = `700 ${2.6 * u}px ${SANS}`;
  ctx.fillText(card.hour ? HOURS[card.hour].toUpperCase() : "ANY HOUR", 13 * u, y);
  const hourWidth = ctx.measureText(card.hour ? HOURS[card.hour].toUpperCase() : "ANY HOUR").width;
  // A small mark, then the places by name.
  let px = 13 * u + hourWidth + 2.6 * u;
  hauntIcon(ctx, card.habitats[0]!, px + 1.6 * u, y - 1.1 * u, 2 * u, frame);
  px += 4.4 * u;
  const places = card.habitats.map((hab) => HAUNTS[hab]).join(" · ");
  const right = card.sky ? 82 * u : 93 * u;
  fitLine(ctx, places, (s) => `500 ${s}px ${SANS}`, 2.5 * u, 1.6 * u, right - px - 1 * u);
  ctx.fillStyle = SOFT;
  ctx.fillText(places, px, y);
  if (card.sky) {
    skyIcon(ctx, card.sky, 86 * u, y - 1.1 * u, 2.4 * u, frame);
    ctx.font = `700 ${1.9 * u}px ${SANS}`;
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.fillText(SKIES[card.sky].toUpperCase(), 86 * u, y + 2.6 * u);
    ctx.textAlign = "left";
  }
  // Home, tucked into the art's corner.
  const home = card.states.length ? (card.states.length > 3 ? `${card.states.slice(0, 3).join(" ")} +${card.states.length - 3}` : card.states.join(" ")) : "ANYWHERE";
  ctx.font = `700 ${2.2 * u}px ${SANS}`;
  const hw = ctx.measureText(home).width + 2.4 * u;
  rr(ctx, 93.5 * u - hw - 1 * u, 69.2 * u, hw, 3.8 * u, 1 * u);
  ctx.fillStyle = "rgba(243,233,211,0.92)";
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 0.3 * u;
  ctx.stroke();
  ctx.fillStyle = frame;
  ctx.fillText(home, 93.5 * u - hw + 0.2 * u, 71.95 * u);

  // A rule under the strip.
  ctx.strokeStyle = accent;
  ctx.lineWidth = 0.3 * u;
  ctx.beginPath();
  ctx.moveTo(7 * u, 83 * u);
  ctx.lineTo(93 * u, 83 * u);
  ctx.stroke();

  // Words: trait, ability, legend.
  const trait = TRAITS[card.body];
  textBox(
    ctx,
    (s) => [
      [
        { text: `${trait.name}.`, font: `700 ${s * u}px ${SANS}` },
        { text: trait.text, font: `400 ${s * u}px ${SANS}` },
      ],
      ...(card.perk ? [[{ text: `${PERKS[card.perk].name}.`, font: `700 ${s * u}px ${SANS}` }, { text: PERKS[card.perk].text, font: `400 ${s * u}px ${SANS}` }]] : []),
      ...(card.field ? [[{ text: `${fieldText(card.field).name}.`, font: `700 ${s * u}px ${SANS}`, color: "#2a6f86" }, { text: fieldText(card.field).text, font: `400 ${s * u}px ${SANS}` }]] : []),
      ...(card.ability ? [[{ text: `${card.abilityName}.`, font: `700 ${s * u}px ${SANS}`, color: frame }, { text: card.text ?? "", font: `400 ${s * u}px ${SANS}` }]] : []),
      ...(extras.legend ? [[{ text: extras.legend, font: `italic 400 ${s * 1.02 * u}px ${SERIF}`, color: SOFT }]] : []),
    ],
    8 * u,
    85 * u,
    84 * u,
    33 * u,
    3.6,
    2.3,
    u,
  );

  // Power and Grit.
  badge(ctx, "power", card.power, 12.5 * u, 126 * u, 6.2 * u, u);
  badge(ctx, "grit", card.grit, 87.5 * u, 126 * u, 6.2 * u, u);
  ctx.font = `700 ${1.7 * u}px ${SANS}`;
  ctx.fillStyle = SOFT;
  ctx.textAlign = "center";
  ctx.fillText("POWER", 12.5 * u, 134.3 * u);
  ctx.fillText("GRIT", 87.5 * u, 134.3 * u);
  ctx.textAlign = "left";
  void w;
  void h;
}

function otherFace(ctx: Ctx, card: Exclude<Card, CryptidCard>, u: number, w: number, h: number, frame: string, accent: string) {
  ctx.strokeStyle = accent;
  ctx.lineWidth = 0.3 * u;
  ctx.beginPath();
  ctx.moveTo(7 * u, 89 * u);
  ctx.lineTo(93 * u, 89 * u);
  ctx.stroke();
  const lead: Run[] = [];
  if (card.type === "weather") lead.push({ text: `Set the Sky to ${SKIES[card.sky]}.`, font: "", color: frame });
  if (card.type === "hoax") lead.push({ text: "Only played face-down, as a Rumor. When an enemy cryptid Prowls into it:", font: "", color: SOFT });
  if (card.type === "bait") lead.push({ text: `${card.food}, from ${REGIONS[card.region].name}.`, font: "", color: SOFT });
  textBox(
    ctx,
    (s) => [
      ...lead.map((r) => [{ ...r, font: `${r.color === frame ? 700 : 400} ${s * u}px ${SANS}` }]),
      [{ text: card.text ?? "", font: `500 ${s * 1.08 * u}px ${SANS}` }],
    ],
    9 * u,
    92 * u,
    82 * u,
    29 * u,
    4.4,
    2.5,
    u,
  );
  void w;
  void h;
}

/** The back of every card (and a face-down Rumor). */
export function drawCardBack(ctx: Ctx, x: number, y: number, w: number, look: { bg: string; pine: string; line: string; eye: string } = { bg: "#1d3024", pine: "#264032", line: "#b8975a", eye: "#d9b86c" }) {
  const u = w / 100;
  const h = w * CARD_RATIO;
  ctx.save();
  ctx.translate(x, y);
  rr(ctx, 0, 0, w, h, 4.5 * u);
  ctx.fillStyle = look.bg;
  ctx.fill();
  rr(ctx, 3 * u, 3 * u, w - 6 * u, h - 6 * u, 2.8 * u);
  ctx.strokeStyle = look.line;
  ctx.lineWidth = 0.6 * u;
  ctx.stroke();
  rr(ctx, 4.6 * u, 4.6 * u, w - 9.2 * u, h - 9.2 * u, 2.2 * u);
  ctx.lineWidth = 0.25 * u;
  ctx.stroke();
  hatch(ctx, 5 * u, 5 * u, w - 10 * u, h - 10 * u, 2.2 * u, look.line + "14");
  // A watching eye among the pines.
  const cx = 50 * u;
  const cy = 62 * u;
  ctx.fillStyle = look.pine;
  for (let i = -3; i <= 3; i++) {
    const px = cx + i * 12 * u;
    const ph = (34 - Math.abs(i) * 5) * u;
    ctx.beginPath();
    ctx.moveTo(px - ph * 0.3, cy + 22 * u);
    ctx.lineTo(px, cy + 22 * u - ph);
    ctx.lineTo(px + ph * 0.3, cy + 22 * u);
    ctx.fill();
  }
  ctx.strokeStyle = look.eye;
  ctx.lineWidth = 0.9 * u;
  ctx.beginPath();
  ctx.moveTo(cx - 20 * u, cy);
  ctx.quadraticCurveTo(cx, cy - 13 * u, cx + 20 * u, cy);
  ctx.quadraticCurveTo(cx, cy + 13 * u, cx - 20 * u, cy);
  ctx.stroke();
  ctx.fillStyle = look.eye;
  ctx.beginPath();
  ctx.arc(cx, cy, 6 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.6 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f1d98f";
  ctx.beginPath();
  ctx.arc(cx - 1.3 * u, cy - 1.5 * u, 0.9 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.eye;
  ctx.textAlign = "center";
  ctx.font = `600 ${10 * u}px ${SERIF}`;
  ctx.fillText("SIGHTINGS", cx, 30 * u);
  ctx.font = `500 ${2.6 * u}px ${SANS}`;
  ctx.fillStyle = look.line;
  ctx.fillText("THE CRYPTID CARD GAME", cx, 36 * u);
  ctx.font = `italic 400 ${3.2 * u}px ${SERIF}`;
  ctx.fillText("I know what I saw.", cx, 112 * u);
  ctx.restore();
}

/** A Haunt card (for printing: deal 3 between the players). */
export function drawHauntCard(ctx: Ctx, kind: HuntKind, x: number, y: number, w: number, art?: CanvasImageSource & { width: number; height: number } | null) {
  const u = w / 100;
  const h = w * CARD_RATIO;
  ctx.save();
  ctx.translate(x, y);
  rr(ctx, 0, 0, w, h, 4.5 * u);
  ctx.fillStyle = "#4a4436";
  ctx.fill();
  paper(ctx, 3 * u, 3 * u, w - 6 * u, h - 6 * u, 2.6 * u, kind.length * 3571);
  ctx.textAlign = "center";
  ctx.fillStyle = "#4a4436";
  ctx.font = `700 ${2.8 * u}px ${SANS}`;
  ctx.fillText("HAUNT", 50 * u, 13 * u);
  ctx.fillStyle = INK;
  fitLine(ctx, HAUNTS[kind], (s) => `600 ${s}px ${SERIF}`, 9 * u, 5 * u, 84 * u);
  ctx.fillText(HAUNTS[kind], 50 * u, 24 * u);
  if (art) {
    // Its picture, filling the window (cropped from the middle), with a thin frame.
    const bx = 12 * u, by = 31 * u, bw = 76 * u, bh = 54 * u;
    ctx.save();
    rr(ctx, bx, by, bw, bh, 1.5 * u);
    ctx.clip();
    const sc = Math.max(bw / art.width, bh / art.height);
    ctx.drawImage(art, bx + (bw - art.width * sc) / 2, by + (bh - art.height * sc) / 2, art.width * sc, art.height * sc);
    ctx.restore();
    rr(ctx, bx, by, bw, bh, 1.5 * u);
    ctx.strokeStyle = "#4a4436";
    ctx.lineWidth = 0.6 * u;
    ctx.stroke();
  } else {
    hatch(ctx, 15 * u, 32 * u, 70 * u, 50 * u, 1.6 * u, "rgba(60,45,30,0.08)");
    hauntIcon(ctx, kind, 50 * u, 57 * u, 22 * u, "#4a4436");
  }
  ctx.font = `400 ${3.6 * u}px ${SANS}`;
  ctx.fillStyle = INK;
  const said = lines(ctx, "Cryptids that live here (it's one of their habitats) get +1 Power while they're in this Haunt's slots.", 80 * u);
  said.forEach((line, i) => ctx.fillText(line, 50 * u, 95 * u + i * 4.6 * u));
  ctx.font = `500 ${1.9 * u}px ${SANS}`;
  ctx.fillStyle = SOFT;
  ctx.fillText("SIGHTINGS · HAUNT", 50 * u, 134 * u);
  ctx.restore();
}

/** The Clock and Sky card, with a turn guide on it. */
export function drawClockCard(ctx: Ctx, x: number, y: number, w: number) {
  const u = w / 100;
  const h = w * CARD_RATIO;
  ctx.save();
  ctx.translate(x, y);
  rr(ctx, 0, 0, w, h, 4.5 * u);
  ctx.fillStyle = "#2a4669";
  ctx.fill();
  paper(ctx, 3 * u, 3 * u, w - 6 * u, h - 6 * u, 2.6 * u, 4242);
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = `600 ${8 * u}px ${SERIF}`;
  ctx.fillText("The Clock", 50 * u, 16 * u);
  const hours: Hour[] = ["day", "dusk", "night"];
  hours.forEach((hour, i) => {
    const cx = 22 * u + i * 28 * u;
    ctx.beginPath();
    ctx.arc(cx, 30 * u, 9 * u, 0, Math.PI * 2);
    ctx.strokeStyle = "#2a4669";
    ctx.lineWidth = 0.5 * u;
    ctx.stroke();
    hourIcon(ctx, hour, cx, 30 * u, 5.5 * u, "#2a4669");
    ctx.fillStyle = INK;
    ctx.font = `700 ${2.8 * u}px ${SANS}`;
    ctx.fillText(HOURS[hour].toUpperCase(), cx, 44 * u);
  });
  ctx.font = `400 ${2.7 * u}px ${SANS}`;
  ctx.fillText("Put a coin on the hour. It moves on at the", 50 * u, 50 * u);
  ctx.fillText("start of every turn: Day, Dusk, Night, Day…", 50 * u, 54 * u);
  ctx.font = `600 ${6 * u}px ${SERIF}`;
  ctx.fillText("The Sky", 50 * u, 66 * u);
  (Object.keys(SKIES) as Sky[]).forEach((sky, i) => {
    const cx = 14 * u + (i % 4) * 24 * u;
    const cy = 75 * u + Math.floor(i / 4) * 14 * u;
    skyIcon(ctx, sky, cx, cy, 4 * u, "#2a4669");
    ctx.fillStyle = INK;
    ctx.font = `600 ${2.3 * u}px ${SANS}`;
    ctx.fillText(SKIES[sky].toUpperCase(), cx, cy + 7.5 * u);
  });
  ctx.font = `400 ${2.7 * u}px ${SANS}`;
  const guide = ["Turn: Clock on · Camp +1 (max 6) · Lure refills ·", "cryptids ready · draw. Then Lure, Rumor, Confirm,", "play cards, Prowl / Roam / Dive. 5 Proof wins."];
  guide.forEach((line, i) => ctx.fillText(line, 50 * u, 110 * u + i * 4 * u));
  ctx.font = `500 ${1.9 * u}px ${SANS}`;
  ctx.fillStyle = SOFT;
  ctx.fillText("SIGHTINGS · CLOCK & SKY", 50 * u, 134 * u);
  ctx.restore();
}

export { lines as wrapLines, paper as drawPaper, hatch as drawHatch, rr as roundRect, SERIF as CARD_SERIF, SANS as CARD_SANS, INK as CARD_INK };
