/** Which naturalist glyph goes with what (the files in art/glyphs). */
import type { Creature } from "@/lib/cryptids";
import { STRANGE_DAYS } from "@/lib/strange-days";

/** A specimen part's glyph, by the kind of creature. */
export const PART_GLYPH_NAME: Record<Creature["body"], string> = {
  biped: "hair-tuft",
  beast: "claw",
  winged: "feather",
  serpent: "scale",
  glow: "glowing-residue",
  hound: "tooth",
  small: "whisker",
  hopper: "foot",
};

const STRANGE: Record<string, string> = {
  "meat-from-a-clear-sky": "strange-meat",
  "fish-on-dry-ground": "strange-fish",
  "a-giant-in-the-dirt": "strange-giant",
  "a-second-giant": "strange-giant",
  "something-just-landed": "strange-cylinder",
  "the-turtle-nobody-caught": "strange-turtle",
  "pits-in-the-glass": "strange-pits",
  "the-night-the-stars-fell": "strange-meteors",
  "a-ship-before-airplanes": "strange-airship",
  "life-on-the-moon": "strange-moon",
  "the-mermaid-in-the-jar": "strange-mermaid",
  "a-serpent-for-the-hotel": "strange-serpent",
};
/** A Strange Day's glyph: by its id, or by its emoji. */
export function strangeGlyph(idOrEmoji: string): string | undefined {
  if (STRANGE[idOrEmoji]) return STRANGE[idOrEmoji];
  const ev = STRANGE_DAYS.find((e) => e.glyph === idOrEmoji);
  return ev ? STRANGE[ev.id] : undefined;
}

/** A supply place's glyph (hardware stores: the hammer). */
export const supplyGlyphName = (kind: string) => (kind === "plaster-kit" ? "hammer" : kind);
