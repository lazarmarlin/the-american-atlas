/**
 * Extras that ride on a chat text's hidden last line (the words above it are what people read):
 *
 *   capsule:{…}   a time capsule, geo-drop or letter (capsules.ts)
 *   ink:{…}       drawing on the chat (chat-ink.tsx); drawn over the messages, never shown as one
 *   doodle:{…}    the old margin doodles (retired): hidden
 *   lyrics:{…}    lines from a song;  critter:{…}  a shared Critter post
 *   telegram:{…}  the words above are Morse code, keyed on the telegraph (morse.ts)
 *   gif:{…}       a GIF from GIPHY (gifs.ts)
 *   fx:slam       how the message arrives (chat-fx.tsx)
 *   reveal:scratch  on a photo's caption: scratch it to see it (chat-reveal.tsx)
 */
const TAGS = ["capsule", "doodle", "ink", "lyrics", "critter", "telegram", "gif", "fx", "reveal"] as const;
// Only well-formed tags count, so someone typing "lyrics: la la" still sees their words.
const LAST = /(?:^|\n)(?:(capsule|doodle|ink|lyrics|critter|telegram|gif):(\{[^\n]*\})|(fx):([a-z]+)|(reveal):(scratch))$/;

export function splitTag(body: string): { text: string; tag: (typeof TAGS)[number] | null; value: string } {
  const m = LAST.exec(body);
  if (!m) return { text: body, tag: null, value: "" };
  const tag = (m[1] ?? m[3] ?? m[5]) as (typeof TAGS)[number];
  return { text: body.slice(0, m.index), tag, value: m[2] ?? m[4] ?? m[6] ?? "" };
}

/** One line for a preview, a reply quote or a notification. */
export function shownText(body: string): string {
  const { text, tag } = splitTag(body);
  if (tag === "lyrics") return text.split("\n").slice(0, 2).join(" · ");
  return text;
}

export const FX = ["bounce", "slam", "whisper", "balloon", "airplane", "shatter", "confetti", "hearts", "gravity", "boomerang", "typewriter", "melt"] as const;
export type Fx = (typeof FX)[number];
export function fxOf(body: string): Fx | null {
  const { tag, value } = splitTag(body);
  return tag === "fx" && (FX as readonly string[]).includes(value) ? (value as Fx) : null;
}
export const isDoodleBody = (body: string) => splitTag(body).tag === "doodle";
export const isInkBody = (body: string) => splitTag(body).tag === "ink";
/** Not shown as a message: ink on the chat, and the old margin doodles. */
export const isOverlayBody = (body: string) => {
  const tag = splitTag(body).tag;
  return tag === "ink" || tag === "doodle";
};
export const isRevealBody = (body: string) => /(^|\n)reveal:scratch$/.test(body);
