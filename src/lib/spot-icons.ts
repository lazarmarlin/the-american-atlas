/**
 * The game map's pictures for everyday places: our own little drawings (no
 * emoji), each on a squircle token with a darker edge underneath, like a board
 * game piece. Drawn once per look into the map's image set.
 *
 * The drawings themselves are in glyphs.ts (shared with the cards).
 */

import { CARD_GLYPHS, GLYPHS, type Glyph } from "@/lib/glyphs";
import { cardById } from "@/lib/square-cards";

/** The cards' colors (the same as on the cards themselves, square-card-art.tsx). */
const PAINT = { red: "#d64a3a", yellow: "#e3ad35", green: "#3f9a5c", blue: "#2f78c0", wild: "#1c1915" } as const;

/**
 * Each place on the game map: its drawing and color, the same as its card's
 * (a library looks like the Library card). Ball fields and playgrounds each get
 * their sport's drawing, in the "Play ball" card's green.
 */
export const SPOT_LOOKS: Record<string, { glyph: string; color: string }> = {
  library: { glyph: "library", color: PAINT.blue },
  church: { glyph: "church", color: PAINT.yellow },
  school: { glyph: "school", color: PAINT.red },
  hall: { glyph: "hall", color: PAINT.blue },
  post: { glyph: "post", color: PAINT.red },
  grocery: { glyph: "grocery", color: PAINT.green },
  fuel: { glyph: "fuel", color: PAINT.yellow },
  tower: { glyph: "tower", color: PAINT.blue },
  graves: { glyph: "graves", color: PAINT.green },
  bridge: { glyph: "bridge", color: PAINT.blue },
  crossing: { glyph: "crossing", color: PAINT.yellow },
  baseball: { glyph: "baseball", color: PAINT.green },
  football: { glyph: "football", color: PAINT.green },
  basketball: { glyph: "basketball", color: PAINT.green },
  soccer: { glyph: "soccer", color: PAINT.green },
  tennis: { glyph: "tennis", color: PAINT.green },
  volleyball: { glyph: "volleyball", color: PAINT.green },
  playground: { glyph: "playground", color: PAINT.green },
  field: { glyph: "field", color: PAINT.green },
  cafe: { glyph: "togo", color: PAINT.yellow },
  icecream: { glyph: "cone", color: PAINT.red },
  books: { glyph: "books", color: PAINT.blue },
  art: { glyph: "palette", color: PAINT.red },
  fountain: { glyph: "fountain", color: PAINT.blue },
  dogpark: { glyph: "bone", color: PAINT.green },
  view: { glyph: "binoculars", color: PAINT.green },
  picnic: { glyph: "basket", color: PAINT.green },
  minigolf: { glyph: "golfflag", color: PAINT.green },
  bowling: { glyph: "pin", color: PAINT.red },
  arcade: { glyph: "joystick", color: PAINT.yellow },
  thrift: { glyph: "tag", color: PAINT.yellow },
  carwash: { glyph: "carwash", color: PAINT.blue },
  pizza: { glyph: "pizza", color: PAINT.red },
  donut: { glyph: "donut", color: PAINT.yellow },
  bakery: { glyph: "bread", color: PAINT.yellow },
};

/** The superellipse ("squircle") a token is cut to, centered in a box. */
function squirclePath(cx: number, cy: number, r: number, n = 4.2) {
  const path = new Path2D();
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const x = cx + r * Math.sign(cos) * Math.abs(cos) ** (2 / n);
    const y = cy + r * Math.sign(sin) * Math.abs(sin) ** (2 / n);
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

/** Darker (k < 1) or lighter (k > 1) version of a #rrggbb color. */
function shade(hex: string, k: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** One token, 64 × 64 (shown at half size: pixelRatio 2): a drawing in white on a color. Null off the browser. */
function drawToken(glyph: Glyph, color: string): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return null;
  const r = 25;
  const cx = size / 2;
  const cy = size / 2 - 2;
  // The piece's edge underneath, a soft shadow, then the face with a light rim.
  g.save();
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 4;
  g.shadowOffsetY = 2;
  g.fillStyle = shade(color, 0.62);
  g.fill(squirclePath(cx, cy + 3.5, r));
  g.restore();
  const face = squirclePath(cx, cy, r);
  g.fillStyle = color;
  g.fill(face);
  g.lineWidth = 2.5;
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.stroke(squirclePath(cx, cy, r - 1.4));
  // The drawing, white.
  g.save();
  const scale = 1.42;
  g.translate(cx - 12 * scale, cy - 12 * scale);
  g.scale(scale, scale);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 2;
  g.strokeStyle = "#ffffff";
  g.fillStyle = "#ffffff";
  if (glyph.fill) g.fill(new Path2D(glyph.fill));
  if (glyph.line) g.stroke(new Path2D(glyph.line));
  g.restore();
  return g.getImageData(0, 0, size, size);
}

/** A place's token on the game map. */
export function drawSpotIcon(look: string): ImageData | null {
  const spec = SPOT_LOOKS[look] ?? SPOT_LOOKS.field!;
  return drawToken(GLYPHS[spec.glyph] ?? GLYPHS.field!, spec.color);
}

/** A card's token (where the card you're holding can send you): its drawing on its color. */
export function drawCardToken(cardId: string): ImageData | null {
  const card = cardById(cardId);
  return drawToken(GLYPHS[CARD_GLYPHS[cardId] ?? "star"] ?? GLYPHS.star!, PAINT[card?.color ?? "wild"]);
}

/** Which picture a spot gets: its own look (a ball field's sport) or its kind's. */
export function spotLookOf(kind: string, look?: string) {
  return look && SPOT_LOOKS[look] ? look : SPOT_LOOKS[kind] ? kind : "field";
}
