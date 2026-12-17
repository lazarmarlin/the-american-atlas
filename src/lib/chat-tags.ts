/**
 * Extras that ride on a chat text's hidden last line (the words above it are what people read):
 *
 *   capsule:{…}   a time capsule, geo-drop or letter (capsules.ts)
 *   doodle:{…}    a scribble in the margin (chat-doodles.tsx); never shown as a message
 *   lyrics:{…}    lines from a song;  critter:{…}  a shared Critter post
 *   fx:slam       how the message arrives (chat-fx.tsx)
 *   reveal:scratch  on a photo's caption: scratch it to see it (chat-reveal.tsx)
 */
const TAGS = ["capsule", "doodle", "lyrics", "critter", "fx", "reveal"] as const;
// Only well-formed tags count, so someone typing "lyrics: la la" still sees their words.
const LAST = /(?:^|\n)(?:(capsule|doodle|lyrics|critter):(\{[^\n]*\})|(fx):([a-z]+)|(reveal):(scratch))$/;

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
export const isRevealBody = (body: string) => /(^|\n)reveal:scratch$/.test(body);
