/**
 * The cryptid camera's photo: the dice for a clear shot, the camera looks and frames, and the sizes
 * of things (shared by the tilt camera and the real AR one).
 */
import type { Creature } from "@/lib/cryptids";
import { wornEffects } from "@/lib/hunt-charms";
import { kitQ, knows, petAlong } from "@/lib/hunt-kit";
import { SPOTLIGHT_X } from "@/lib/photo-market";
import { catX, tortoiseMin } from "@/lib/station";
import { MASTER_CLEAR_X } from "@/lib/research";
import { clearMultiplier, type FilterId, type FrameId } from "@/lib/hunt-level";

/** Shots before it's gone. */
export const SHOTS = 3;
/** The low-res picture the filter draws (its width, in pixels): smaller is fuzzier. */
export const LO_W = 110;
/** How tall each kind is, and how far off the ground it hovers (meters). */
export const BODY_M: Record<Creature["body"], { tall: number; up: number }> = {
  biped: { tall: 2.2, up: 0 },
  beast: { tall: 1.4, up: 0 },
  hound: { tall: 0.9, up: 0 },
  small: { tall: 0.55, up: 0 },
  hopper: { tall: 0.5, up: 0 },
  serpent: { tall: 1.1, up: 0 },
  winged: { tall: 1.6, up: 2.5 },
  glow: { tall: 0.6, up: 1.2 },
};

/** How big each creature is, where it differs from its body type: [tall, up] in meters (from its
 *  stories: a 7-foot Bigfoot, a 3-foot goblin, a moose-sized hugag, a lake monster's hump-and-neck). */
const CREATURE_M: Record<string, [number, number?]> = {
  // Upright ones.
  "bigfoot-bluff-creek": [2.2], bigfoot: [2.4], sasquatch: [2.6], "ozark-bigfoot": [2.3], "hudson-valley-bigfoot": [2.3],
  "smoky-mountain-bigfoot": [2.3], "skunk-ape": [2.1], momo: [2.1], fouke: [2.1], mogollon: [2.3], "hairy-man": [2.4],
  "white-thang": [2.1], "ohio-grassman": [2.4], "grafton-monster": [2.7], sheepsquatch: [2.4], "glacier-blue-ape": [2.6],
  "wood-devils": [2.3], "big-thicket-wild-man": [2.0], woodbooger: [2.1], "huggin-molly": [2.1], "fresno-nightcrawler": [1.1],
  "pope-lick-monster": [2.0], "lake-worth-monster": [2.1], "flatwoods-monster": [3.0], "lizard-man": [2.1],
  "spottsville-monster": [2.1], "murphysboro-mud-monster": [2.2], "maryland-goatman": [2.0], "goatman-of-old-alton-bridge": [2.1],
  "pigman-of-vermont": [1.8], "bunny-man": [1.8], boojum: [2.4], "tennessee-wildman": [2.0], "wild-man-of-the-navidad": [1.9],
  "wolf-girl-of-devils-river": [1.5], "taku-he": [2.6], "selbyville-swamp-monster": [1.9], "pocomoke-swamp-monster": [2.1],
  // Little folk.
  "kelly-hopkinsville-goblins": [1.0], "dover-demon": [1.1], pukwudgie: [0.9], "pukwudgie-of-indiana": [0.9], menehune: [0.7],
  "melon-heads": [1.1], "michigan-nain-rouge": [0.8], albatwitch: [1.0], snipe: [0.35], agropelter: [1.0],
  // Fliers.
  mothman: [2.1], "jersey-devil": [1.3], thunderbird: [2.5], "piasa-bird": [3.0], batsquatch: [2.7], snallygaster: [2.5],
  "big-bird": [1.7], "lawndale-thunderbird": [2.0], "tombstone-thunderbird": [3.0], "van-meter-visitor": [2.4], "chicago-phantom": [2.1],
  // Hoppers.
  "loveland-frog": [1.2], jackalope: [0.45], "jackalope-wild": [0.4], "phantom-kangaroo": [1.5],
  // Hounds and cats.
  dogman: [2.0], "beast-of-bray-road": [1.8], rougarou: [1.9], chupacabra: [0.9], "wampus-cat": [1.1], "black-dog": [1.0],
  "beast-of-bladenboro": [0.9], "alien-big-cat": [0.9], "ozark-howler": [1.1], "shunka-warakin": [1.2], "wolfman-of-defiance": [2.0],
  "snarly-yow": [1.1], dwayyo: [1.8], "splinter-cat": [0.9], "beast-of-lbl": [1.8], wog: [1.4],
  // Beasts.
  hodag: [1.2], "paul-bunyans-babe": [3.5], "mesa-thunder-lizard": [2.5], gowrow: [1.5], kushtaka: [1.3], "enfield-horror": [1.5],
  "goatsucker-of-puerto-rico": [1.2], squonk: [0.6], "hide-behind": [2.0], "sidehill-gouger": [0.9], "beast-of-busco": [1.2],
  hugag: [2.4], "slide-rock-bolter": [3.0], gumberoo: [1.5], glawackus: [1.0], wapaloosie: [0.6], grunch: [1.0],
  // Water and snakes.
  hellbender: [0.25], "fur-bearing-trout": [0.4], "upland-trout": [0.4], "joint-snake": [0.3], "hoop-snake": [0.6],
  champ: [2.8], bessie: [2.4], chessie: [2.0], cassie: [2.0], "tahoe-tessie": [2.4], elsie: [2.0], illie: [2.5], tizheruk: [2.0],
  "white-river-monster": [2.5], "altamaha-ha": [1.8], "gloucester-sea-serpent": [3.0], cadborosaurus: [2.6], "the-interstate-wyrm": [3.5],
  "colossal-claude": [2.8], "bear-lake-monster": [2.5], "flathead-lake-monster": [2.5], "crater-lake-monster": [2.2], memphre: [2.4],
  "lake-norman-monster": [1.8], sharlie: [2.2],
  // Campus and big-box.
  "the-greeter": [2.3], "the-pledge": [2.1], "the-professor": [1.8], "the-associate": [1.85], "the-ra": [1.9, 0.5],
  "the-night-manager": [1.95], "the-registrar": [1.8], "the-tailgater": [2.0],
  // Everyday goofballs.
  "shopping-cart-stray": [1.0], "lawn-flamingo-lurker": [0.9], "sock-goblin": [0.3], "traffic-cone-gnome": [0.45],
  "inflatable-tube-man": [3.2], "leaf-pile-lump": [0.8], "porch-light-mothling": [0.2, 2.2], "drive-thru-speaker-spirit": [1.5, 0.3],
  "lost-balloon-drifter": [0.45, 2.2], "garden-gnome-night-shift": [0.35], "mailbox-mimic": [1.3], "curb-couch-crawler": [0.4],
  "ice-cream-truck-phantom": [1.2, 0.3], "squirrel-mob-boss": [0.35], "pigeon-prophet": [0.35], "sprinkler-serpent": [0.3], "speed-bump-sleeper": [0.3],
  // Small-town folklore and tall tales.
  bozho: [2.6], "dewey-lake-monster": [2.4], "billiwhack-monster": [2.2], "char-man": [1.9, 0.5], "crawfordsville-monster": [3.0, 6.0],
  "wolf-woman-of-mobile": [1.6], "gray-man-of-pawleys-island": [1.85, 0.5], "beaman-monster": [2.5], "lawton-wolfman": [2.0],
  elbedritsch: [0.5], teakettler: [0.4], "axehandle-hound": [0.7], "goofus-bird": [0.5], gillygaloo: [0.5], "whirling-whimpus": [2.2],
  "cactus-cat": [0.8], snoligoster: [1.5], rumptifusel: [1.2], tripodero: [2.0], "belled-buzzard": [0.9], "tote-road-shagamaw": [2.0],
  // The road cousins.
  "i-90-road-coyote": [1.0], "i-80-road-coyote": [1.0], "i-95-road-coyote": [1.0], "i-10-road-coyote": [1.0], "bumper-sticker-bigfoot": [2.4],
  // Spirits: person-sized, floating a little off the ground (the lights float higher).
  skinwalker: [1.9, 0.5], "la-llorona": [1.75, 0.5], "lady-in-white": [1.7, 0.5], "weeping-woman-of-the-bridge": [1.7, 0.5], wendigo: [3.0, 0.5],
  "stick-people": [2.4, 0.5], "dark-watchers": [3.0, 0.5], nightmarchers: [1.8, 0.5], "boo-hag": [1.6, 0.5], tommyknockers: [0.9, 0.5],
  "pascagoula-river-visitors": [1.6, 0.5],
};

/** How a catch's size trait scales it (rolled when it turns up, so the photo and the card agree). */
const SIZE_SCALE: Record<string, number> = { Runt: 0.72, Small: 0.86, Average: 1, Large: 1.15, Huge: 1.32, Giant: 1.6 };

/** How tall it stands and how high it hovers (meters): its own size, else its body type's, times its size trait. */
export function sizeOf(creature: Pick<Creature, "id" | "body">, size?: string): { tall: number; up: number } {
  const body = BODY_M[creature.body] ?? BODY_M.beast;
  const own = CREATURE_M[creature.id];
  const k = (size && SIZE_SCALE[size]) || 1;
  return { tall: (own?.[0] ?? body.tall) * k, up: own?.[1] ?? body.up };
}

// --- How it moves.

export type Moves = "still" | "drift" | "dash" | "peek";
/** Its way of moving (the same every time; legendary ones never stand still). */
export function movesFor(creature: Creature): Moves {
  let h = 0;
  for (const ch of creature.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const kinds: Moves[] = creature.tier === "legendary" ? ["dash", "peek"] : ["still", "drift", "dash", "peek"];
  return kinds[h % kinds.length]!;
}


// --- The dice.

/** The chance of a clear photo, by how rare it is. */
export const CLEAR_CHANCE: Record<Creature["tier"], number> = { common: 1 / 12, regional: 1 / 25, legendary: 1 / 60 };

/** A clear lens fitted: a much better chance. */
export const LENS_BOOST = 2.5;
/** Clarity: every time it moves, a little better or worse for a clear shot (never said, only hinted by how sharp it looks). */
export const CLARITY_MIN = 0.55;
export const CLARITY_MAX = 1.7;
/** A tripod (kit): the moment never gets as bad. */
export const TRIPOD_MIN = 0.8;
export const shiftClarity = (c: number) => {
  // A box tortoise along (fed) keeps things unhurried too.
  const turtle = petAlong("tortoise") ? tortoiseMin(petAlong("tortoise")) : CLARITY_MIN;
  // A tripod's brand sets how steady (a Squatchmaster more than a Wobbleton).
  const tripod = kitQ("tripod") ? CLARITY_MIN + (TRIPOD_MIN - CLARITY_MIN) * kitQ("tripod") : CLARITY_MIN;
  return Math.min(CLARITY_MAX, Math.max(tripod, turtle, c * (0.8 + Math.random() * 0.45)));
};
/** A barn cat along (fed): better odds after dark (the phone's clock). */
function nightEyes() {
  const h = new Date().getHours();
  const s = petAlong("cat");
  return s && (h >= 20 || h < 6) ? catX(s) : 1;
}
/** A spotlight (kit) after dark: better odds, more from a better brand. */
function spotlight() {
  const h = new Date().getHours();
  const q = kitQ("spotlight");
  return q && (h >= 20 || h < 6) ? SPOTLIGHT_X(q) : 1;
}
/** A telephoto lens (kit): a better chance at a clear one. */
export const TELEPHOTO_BOOST = 1.3;
/**
 * Streaks: each clear photo today makes the next one this much as likely (so a lucky player still
 * gets a good shot, but three in a day is rare). Counted on this phone, by its calendar day.
 */
export const STREAK_X = 0.5;
const STREAK_KEY = "atlas.clears-today";
const today = () => new Date().toLocaleDateString("en-CA");
export function clearsToday(): number {
  try {
    const v = JSON.parse(localStorage.getItem(STREAK_KEY) ?? "null") as { day: string; n: number } | null;
    return v && v.day === today() ? v.n : 0;
  } catch {
    return 0;
  }
}
function countClear() {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify({ day: today(), n: clearsToday() + 1 }));
  } catch {
    // Storage blocked: no streak kept.
  }
}

/** This shot's odds: the creature's, by its clarity right now, a lens and your level (less after clear ones today). */
export function rollOdds(creature: Creature, lens = false, clarity = 1) {
  // Higher levels: a little likelier.
  // Keen eyes (a charm): likelier still.
  const chance = Math.min(0.9, CLEAR_CHANCE[creature.tier] * clarity * (lens ? LENS_BOOST : 1) * (kitQ("telephoto") ? 1 + (TELEPHOTO_BOOST - 1) * kitQ("telephoto") : 1) * spotlight() * nightEyes() * clearMultiplier() * (1 + wornEffects().keen) * (knows("master") ? MASTER_CLEAR_X : 1));
  const odds = Math.max(2, Math.round(1 / (chance * STREAK_X ** clearsToday())));
  const clear = Math.random() < 1 / odds;
  if (clear) countClear();
  return { odds, clear };
}

// --- Looks and frames (unlocked by level).

/** The camera's color for each look (blur added on top live). */
export const LOOK_FILTER: Record<FilterId, string> = {
  trail: "grayscale(0.6) sepia(0.4) contrast(1.3) brightness(0.88)",
  vhs: "saturate(1.6) contrast(1.15) brightness(0.95) hue-rotate(-10deg)",
  sepia: "sepia(1) contrast(1.15) brightness(0.92)",
  infrared: "grayscale(1) contrast(1.6) brightness(1.1)",
};

/** A look's finishing touches, over the whole picture. */
export function lookPass(ctx: CanvasRenderingContext2D, look: FilterId, w: number, h: number, frame: number) {
  if (look === "vhs") {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
    if (frame % 40 < 6) {
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(0, (h * 0.7 + ((frame * 5) % (h * 0.3))) | 0, w, Math.max(2, h * 0.02));
    }
  } else if (look === "infrared") {
    // Heat colors, by how bright it is.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#3a0ca3");
    g.addColorStop(0.5, "#d00070");
    g.addColorStop(1, "#ff9500");
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (look === "sepia") {
    const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
    v.addColorStop(0, "rgba(60,30,0,0)");
    v.addColorStop(1, "rgba(60,30,0,0.45)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}

/** A frame around the photo. */
export function framed(photo: HTMLCanvasElement, frame: FrameId, caption: string): HTMLCanvasElement {
  if (frame === "none") return photo;
  const W = photo.width;
  const H = photo.height;
  const pad = frame === "evidence" ? Math.round(W * 0.03) : Math.round(W * 0.05);
  const bottom = frame === "polaroid" ? Math.round(W * 0.18) : frame === "guide" ? Math.round(W * 0.12) : Math.round(W * 0.09);
  const out = document.createElement("canvas");
  out.width = W + pad * 2;
  out.height = H + pad + bottom;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = frame === "polaroid" ? "#f7f5ef" : frame === "guide" ? "#f3e9d2" : "#111";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(photo, pad, pad);
  if (frame === "polaroid") {
    ctx.fillStyle = "#2a2a2a";
    ctx.font = `${Math.round(W * 0.06)}px "Bradley Hand", "Segoe Print", cursive`;
    ctx.fillText(caption, pad, H + pad + bottom * 0.6);
  } else if (frame === "guide") {
    ctx.strokeStyle = "#2a241c";
    ctx.lineWidth = 2;
    ctx.strokeRect(pad - 6, pad - 6, W + 12, H + 12);
    ctx.fillStyle = "#2a241c";
    ctx.font = `italic ${Math.round(W * 0.042)}px Georgia, serif`;
    ctx.fillText(`Fig. ${1 + Math.floor(Math.random() * 99)}. ${caption}`, pad, H + pad + bottom * 0.62);
  } else {
    const tagW = W * 0.62;
    ctx.fillStyle = "#f5d000";
    ctx.fillRect(pad, H + pad + bottom * 0.18, tagW, bottom * 0.64);
    ctx.fillStyle = "#111";
    ctx.font = `bold ${Math.round(W * 0.036)}px ui-monospace, monospace`;
    ctx.fillText(`EVIDENCE · CASE #${1000 + Math.floor(Math.random() * 9000)}`, pad + W * 0.02, H + pad + bottom * 0.62);
  }
  return out;
}

export const pickSaved = <T extends string>(key: string, list: readonly { id: T; level: number }[], level: number): T => {
  let saved = "";
  try {
    saved = localStorage.getItem(key) ?? "";
  } catch {
    saved = "";
  }
  return (list.find((x) => x.id === saved && x.level <= level)?.id ?? list[0]!.id) as T;
};

