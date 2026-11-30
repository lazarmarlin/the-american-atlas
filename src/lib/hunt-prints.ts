/**
 * The tracks a creature leaves: which print (public/hunt-prints, from art/prints via
 * scripts/make-prints.py), and how they lie on the ground (sized to the creature).
 *
 * The camera shows a trail of them leading to where it is, before it's seen: look down for tracks,
 * follow them, look up.
 */
import type { Creature } from "@/lib/cryptids";

export type PrintName =
  | "foot"
  | "foot-3toe"
  | "small"
  | "paw"
  | "cat"
  | "hoof"
  | "claw"
  | "webbed"
  | "hop"
  | "drag"
  | "feather"
  | "feather-2"
  | "glow"
  | "scorch";

/**
 * How a trail lies: `steps` (left, right, left: the left ones mirrored), `line` (one long mark, end to
 * end), `scatter` (dropped here and there, any which way), `spots` (patches along the way).
 * Sizes in meters: the print's box, the distance between prints, and how far each sits off the line.
 */
export type Trail = { prints: PrintName[]; pattern: "steps" | "line" | "scatter" | "spots"; size: number; stride: number; side: number };

export const printUrl = (name: PrintName) => `/hunt-prints/print-${name}.webp`;

const THREE_TOED = new Set(["fouke", "lizard-man", "honey-island-swamp-monster", "spottsville-monster", "murphysboro-mud-monster"]);
const HOOVED = new Set(["billiwhack-monster", "maryland-goatman", "goatman-of-old-alton-bridge", "pigman-of-vermont", "jersey-devil", "paul-bunyans-babe", "hugag", "sheepsquatch", "snallygaster"]);
const CATS = new Set(["cactus-cat", "wampus-cat", "alien-big-cat", "splinter-cat", "beast-of-bladenboro", "ozark-howler", "glawackus"]);
const LITTLE = new Set(["sock-goblin", "traffic-cone-gnome", "garden-gnome-night-shift", "kelly-hopkinsville-goblins", "dover-demon", "pukwudgie", "pukwudgie-of-indiana", "menehune", "melon-heads", "michigan-nain-rouge", "albatwitch", "tommyknockers"]);
const WEBBED = new Set(["loveland-frog", "gumberoo"]);
const SCORCHED = new Set(["flatwoods-monster", "skinwalker", "wendigo", "char-man"]);

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The tracks it leaves, for how tall it stands (meters). */
export function trailFor(creature: Pick<Creature, "id" | "body">, tall: number): Trail {
  const id = creature.id;
  const steps = (print: PrintName, size: number, stride: number, side = size * 0.38): Trail => ({ prints: [print], pattern: "steps", size, stride, side });
  if (SCORCHED.has(id)) return steps("scorch", clamp(tall * 0.17, 0.2, 0.5), clamp(tall * 0.42, 0.5, 1.3));
  if (LITTLE.has(id)) return steps("small", clamp(tall * 0.17, 0.1, 0.22), clamp(tall * 0.4, 0.25, 0.5));
  if (THREE_TOED.has(id)) return steps("foot-3toe", clamp(tall * 0.17, 0.25, 0.5), clamp(tall * 0.42, 0.6, 1.2));
  if (HOOVED.has(id)) return steps("hoof", clamp(tall * 0.12, 0.1, 0.3), clamp(tall * 0.45, 0.4, 1.4), clamp(tall * 0.05, 0.05, 0.15));
  if (CATS.has(id)) return steps("cat", clamp(tall * 0.16, 0.1, 0.22), clamp(tall * 0.55, 0.35, 0.8), 0.07);
  if (WEBBED.has(id)) return steps("webbed", clamp(tall * 0.25, 0.15, 0.4), clamp(tall * 0.5, 0.35, 0.9));
  switch (creature.body) {
    case "biped":
      return steps("foot", clamp(tall * 0.17, 0.25, 0.5), clamp(tall * 0.42, 0.6, 1.3));
    case "hound":
      return steps("paw", clamp(tall * 0.18, 0.1, 0.3), clamp(tall * 0.55, 0.35, 1.0), clamp(tall * 0.06, 0.05, 0.12));
    case "beast":
      return steps("claw", clamp(tall * 0.22, 0.15, 0.45), clamp(tall * 0.5, 0.4, 1.4), clamp(tall * 0.08, 0.06, 0.2));
    case "hopper":
      return { prints: ["hop"], pattern: "steps", size: clamp(tall * 0.55, 0.15, 0.5), stride: clamp(tall * 1.6, 0.5, 1.6), side: 0 };
    case "small":
      return steps("small", clamp(tall * 0.2, 0.08, 0.18), clamp(tall * 0.5, 0.2, 0.45));
    case "serpent": {
      const size = clamp(tall * 0.35, 0.3, 0.8);
      return { prints: ["drag"], pattern: "line", size, stride: size * 0.92, side: 0 };
    }
    case "winged":
      return { prints: ["feather", "feather-2"], pattern: "scatter", size: 0.28, stride: 0.9, side: 0.5 };
    default:
      return { prints: ["glow"], pattern: "spots", size: 0.5, stride: 1.0, side: 0.15 };
  }
}
