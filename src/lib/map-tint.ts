/**
 * The colored themes tint the map (theme.ts PALETTES): the ground takes the theme's background,
 * water leans toward its accent, and roads, parks and buildings drift toward its colors, so Neon
 * isn't sitting on the plain dark map. Labels stay as they are (readable first).
 */

type Rgba = [number, number, number, number];

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** A CSS color the map styles use (#rgb, #rrggbb, rgb(a), hsl(a)); null for anything else. */
export function parseColor(v: string): Rgba | null {
  const s = v.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (p.length < 3 || p.some(Number.isNaN)) return null;
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  m = /^hsla?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => parseFloat(x));
    if (p.length < 3 || p.some(Number.isNaN)) return null;
    const [r, g, b] = hslToRgb(p[0], p[1] / 100, p[2] / 100);
    return [r, g, b, p[3] ?? 1];
  }
  return null;
}

const css = ([r, g, b, a]: Rgba) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(3)})`;
const mix = (a: Rgba, b: Rgba, t: number): Rgba => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3]];

function rgbToHsl([r, g, b]: Rgba): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/**
 * Recolor one color: keep how light or dark it is, but take the theme color's hue
 * (and up to `sat` of saturation). `amount` is how far it goes (0 none, 1 all the way).
 */
function retint(c: Rgba, toward: Rgba, sat: number, amount: number): Rgba {
  const [h, s] = rgbToHsl(toward);
  const [, , l] = rgbToHsl(c);
  const [r, g, b] = hslToRgb(h, Math.min(s, sat), l);
  return mix(c, [r, g, b, c[3]], amount);
}

type Layer = { id: string; type: string; paint?: Record<string, unknown> };
type Style = { layers?: Layer[] } & Record<string, unknown>;

const WATER: Rgba = [59, 127, 191, 1];
const PAINT_COLORS = ["background-color", "fill-color", "fill-outline-color", "line-color", "fill-extrusion-color"];

function mapColors(value: unknown, fn: (c: Rgba) => Rgba): unknown {
  if (typeof value === "string") {
    const c = parseColor(value);
    return c ? css(fn(c)) : value;
  }
  if (Array.isArray(value)) return value.map((v) => mapColors(v, fn));
  if (value && typeof value === "object") {
    // Old-style {stops: [[z, color], …]}.
    const o = value as { stops?: unknown[] };
    if (Array.isArray(o.stops)) return { ...o, stops: o.stops.map((s) => (Array.isArray(s) ? [s[0], mapColors(s[1], fn)] : s)) };
  }
  return value;
}

/**
 * Roads, picked out against the ground whatever the theme: on a dark ground they're lighter than it,
 * on a light one darker (or white inside a darker edge), and motorways take the theme's accent.
 * null: not a road layer.
 */
function roadColor(id: string, ground: Rgba, accent: Rgba): Rgba | null {
  if (!/highway|road|motorway|street|tunnel|bridge|transportation/i.test(id) || /pier|rail|label|shield|area/i.test(id)) return null;
  const [gh, gs, gl] = rgbToHsl(ground);
  const [ah, as] = rgbToHsl(accent);
  const dark = gl < 0.5;
  const casing = /casing/.test(id);
  const subtle = /subtle/.test(id);
  const motorway = /motorway|trunk/.test(id);
  const major = motorway || /major|primary|secondary/.test(id);
  const path = /path|track|footway/.test(id);
  const tone = (l: number, h = gh, s = Math.min(gs, 0.25)): Rgba => [...hslToRgb(h, s, Math.max(0, Math.min(1, l))), 1] as Rgba;
  if (dark) {
    if (motorway && !casing) return tone(subtle ? 0.32 : 0.5, ah, Math.min(as, 0.55));
    if (casing) return tone(gl + (motorway ? 0.1 : 0.07));
    if (path) return tone(gl + 0.09);
    if (major) return tone(gl + (subtle ? 0.13 : 0.26));
    return tone(gl + 0.15);
  }
  if (motorway && !casing) return tone(subtle ? 0.66 : 0.66, ah, Math.min(as, 0.65));
  if (casing) return tone(gl - (motorway ? 0.32 : 0.24));
  if (path) return tone(gl - 0.1);
  if (major) return subtle ? tone(gl - 0.14) : [255, 255, 255, 1];
  return tone(gl - 0.15);
}

/**
 * A copy of the map style in the theme's colors. `tint`: a colored theme (the ground, water and the
 * rest take its colors). Roads are picked out in every theme, plain light and dark included.
 */
export function tintStyle<T extends object>(style: T, theme: { bg: string; accent: string; tint?: boolean }): T {
  const ground = parseColor(theme.bg);
  const accent = parseColor(theme.accent);
  const s = style as unknown as Style;
  if (!ground || !accent || !Array.isArray(s.layers)) return style;
  const tint = theme.tint !== false;
  const layers = s.layers.map((layer) => {
    if (!layer.paint) return layer;
    const paint = { ...layer.paint };
    const road = layer.type === "line" ? roadColor(layer.id, ground, accent) : null;
    if (road) {
      paint["line-color"] = mapColors(paint["line-color"], (c) => [road[0], road[1], road[2], Math.max(c[3], 0.9)]);
      return { ...layer, paint };
    }
    if (!tint) return layer;
    const water = /water|ocean|river|lake/i.test(layer.id);
    // Water stays water-colored (a muted blue) whatever the accent: yellow water reads as wrong.
    for (const key of PAINT_COLORS) {
      if (!(key in paint)) continue;
      if (key === "background-color") paint[key] = css(ground);
      else if (water) paint[key] = mapColors(paint[key], (c) => retint(c, WATER, 0.32, 0.85));
      else paint[key] = mapColors(paint[key], (c) => retint(c, ground, 0.5, 0.75));
    }
    if ("text-halo-color" in paint) paint["text-halo-color"] = mapColors(paint["text-halo-color"], (c) => mix(c, ground, 0.6));
    return { ...layer, paint };
  });
  return { ...(style as object), layers } as T;
}
