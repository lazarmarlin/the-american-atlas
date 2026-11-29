/**
 * Chat reactions: the seven built in (stored by name, so older apps still show them) and any other
 * single emoji you add to your row in Settings (stored as the emoji itself).
 */
export type FixedMark = "up" | "heart" | "cry" | "pin" | "wave" | "been" | "car";

export const FIXED_MARKS: [FixedMark, string][] = [
  ["up", "👍"],
  ["heart", "❤️"],
  ["cry", "😢"],
  ["pin", "📌"],
  ["wave", "👋"],
  ["been", "🏕️"],
  ["car", "🚗"],
];
const FIXED_NAMES = new Set<string>(FIXED_MARKS.map(([mark]) => mark));

/** The row everyone starts with. */
export const DEFAULT_REACTIONS = FIXED_MARKS.map(([, glyph]) => glyph);
/** At most this many in your row. */
export const MAX_REACTIONS = 16;

/** Emoji compared without the "show as emoji" selector (❤ and ❤️ are the same). */
const bare = (text: string) => text.replace(/️/g, "");
const FIXED_BY_GLYPH = new Map(FIXED_MARKS.map(([mark, glyph]) => [bare(glyph), mark]));

// Emoji_Component covers the joiners, skin tones and the "show as emoji" selector.
const EMOJI_RE = /^[\p{Extended_Pictographic}\p{Emoji_Component}\p{Regional_Indicator}]+$/u;
const PICTURE_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

function graphemes(text: string) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length;
  }
  return [...text].length <= 8 ? 1 : 2;
}

/** One emoji (a flag, a skin tone and a family count as one), and nothing else. */
export function isEmoji(text: unknown): text is string {
  if (typeof text !== "string") return false;
  const t = text.trim();
  return t.length > 0 && t.length <= 16 && EMOJI_RE.test(t) && PICTURE_RE.test(t) && graphemes(t) === 1;
}

export function isFixedMark(mark: unknown): mark is FixedMark {
  return typeof mark === "string" && FIXED_NAMES.has(mark);
}

/** What's stored for an emoji: a built-in's name, or the emoji itself. Null if it isn't one. */
export function markOf(emoji: string): string | null {
  const t = emoji.trim();
  if (isFixedMark(t)) return t;
  if (!isEmoji(t)) return null;
  return FIXED_BY_GLYPH.get(bare(t)) ?? t;
}

/** What a stored mark looks like. */
export function glyphOf(mark: string): string {
  return FIXED_MARKS.find(([name]) => name === mark)?.[1] ?? mark;
}

/** Your row, tidied: real emoji only, no repeats, at most MAX_REACTIONS. Empty or broken: the default. */
export function cleanReactionRow(value: unknown): string[] {
  if (!Array.isArray(value)) return DEFAULT_REACTIONS;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isEmoji(item)) continue;
    const t = item.trim();
    const key = markOf(t) ?? t;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= MAX_REACTIONS) break;
  }
  return out.length ? out : DEFAULT_REACTIONS;
}
