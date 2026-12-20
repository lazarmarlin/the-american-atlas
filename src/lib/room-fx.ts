/**
 * The room coming to life (hunt-room.tsx): where pets sit on the furniture, what moves on each piece
 * (a fire, steam, bubbles, a screen, a pendulum), what gives off light after dark, and what each piece
 * sounds like (room-sound.ts). Positions are fractions of a piece's picture (0,0 top left, 1,1 bottom
 * right; mirrored when it's turned).
 */
import type { Species } from "@/lib/station";

const BIRDS: Species[] = ["raven", "owl", "bat", "parrot"];
const SMALL: Species[] = ["cat", "ferret", "possum", "raccoon", "skunk", "jackalope"];

/**
 * Where a pet can sit on a piece: who (by kind), how high the seat is (a share of the piece's picture,
 * from its feet), and where across it (x). `nap` seats are where they doze.
 */
export type Seat = { who: Species[]; lift: number; x?: number; nap?: boolean; inside?: boolean };
export const SEATS: Record<string, Seat> = {
  bookshelf: { who: ["cat", ...BIRDS], lift: 0.93 },
  "specimen-shelf": { who: ["cat", ...BIRDS], lift: 0.93 },
  icebox: { who: ["cat", "raccoon", ...BIRDS], lift: 0.88 },
  "grandfather-clock": { who: BIRDS, lift: 0.97 },
  perch: { who: BIRDS, lift: 0.9 },
  "scratching-post": { who: ["cat", "ferret"], lift: 0.78, nap: true },
  "pet-bed": { who: ["hound", "cat", ...SMALL, "tortoise", "goat", "pig"], lift: 0.15, nap: true },
  "dog-house": { who: ["hound"], lift: 0.04, x: 0.36, nap: true, inside: true },
  terrarium: { who: ["tortoise"], lift: 0.18, inside: true },
  "hay-bale": { who: ["goat", "pig", "cat"], lift: 0.55, nap: true },
  cot: { who: ["hound", "cat", ...SMALL], lift: 0.36, nap: true },
  "lumber-recliner": { who: ["hound", "cat", ...SMALL], lift: 0.42, x: 0.42, nap: true },
  rocker: { who: ["cat", ...SMALL], lift: 0.42, x: 0.45, nap: true },
  "coffee-table": { who: ["cat"], lift: 0.55 },
  desk: { who: ["cat", "ferret"], lift: 0.62 },
  "antler-throne": { who: ["cat", "raccoon", "jackalope"], lift: 0.4, nap: true },
  "chest-trunk": { who: ["cat", ...SMALL, ...BIRDS], lift: 0.62 },
  "chest-wood": { who: ["cat", ...SMALL, ...BIRDS], lift: 0.58 },
  "bigfoot-statue": { who: BIRDS, lift: 0.97 },
  telescope: { who: ["owl", "raven", "parrot"], lift: 0.85, x: 0.62 },
};

/** Something moving on a piece. */
export type Fx =
  | { kind: "fire"; x: number; y: number; r: number }
  | { kind: "flame"; x: number; y: number; r: number }
  | { kind: "steam"; x: number; y: number }
  | { kind: "bubbles"; x: number; y: number }
  | { kind: "screen"; x: number; y: number; r: number }
  | { kind: "jukebox"; x: number; y: number; r: number }
  | { kind: "pendulum"; x: number; y: number; r: number }
  | { kind: "sweep"; x: number; y: number; r: number }
  | { kind: "blink"; x: number; y: number }
  | { kind: "rock" };
export const FX: Record<string, Fx[]> = {
  fireplace: [{ kind: "fire", x: 0.44, y: 0.74, r: 0.15 }],
  woodstove: [{ kind: "fire", x: 0.4, y: 0.62, r: 0.11 }],
  "camp-stove": [{ kind: "steam", x: 0.5, y: 0.3 }],
  "lake-aquarium": [{ kind: "bubbles", x: 0.5, y: 0.55 }],
  "computer-desk": [{ kind: "screen", x: 0.47, y: 0.22, r: 0.11 }],
  jukebox: [{ kind: "jukebox", x: 0.5, y: 0.42, r: 0.3 }],
  "grandfather-clock": [{ kind: "pendulum", x: 0.48, y: 0.58, r: 0.07 }],
  "great-lens": [{ kind: "sweep", x: 0.5, y: 0.38, r: 0.32 }],
  "oil-lamp": [{ kind: "flame", x: 0.5, y: 0.3, r: 0.16 }],
  "brass-lantern": [{ kind: "flame", x: 0.5, y: 0.55, r: 0.16 }],
  "lava-lamp": [{ kind: "flame", x: 0.5, y: 0.45, r: 0.14 }],
  "ham-radio": [{ kind: "blink", x: 0.32, y: 0.42 }],
  rocker: [{ kind: "rock" }],
};

/** What gives off light after dark: its color, how far (in tile widths), and where on the piece. */
export type Light = { color: string; reach: number; x: number; y: number };
export const LIGHTS: Record<string, Light> = {
  fireplace: { color: "255,170,80", reach: 2.6, x: 0.44, y: 0.74 },
  woodstove: { color: "255,160,70", reach: 2.1, x: 0.4, y: 0.62 },
  "camp-stove": { color: "120,170,255", reach: 0.9, x: 0.4, y: 0.45 },
  "oil-lamp": { color: "255,200,120", reach: 1.9, x: 0.5, y: 0.3 },
  "brass-lantern": { color: "255,200,120", reach: 1.9, x: 0.5, y: 0.55 },
  "lava-lamp": { color: "150,255,140", reach: 1.2, x: 0.5, y: 0.45 },
  jukebox: { color: "255,140,90", reach: 1.6, x: 0.5, y: 0.42 },
  "computer-desk": { color: "170,210,255", reach: 1.3, x: 0.47, y: 0.22 },
  "lake-aquarium": { color: "120,220,200", reach: 1.3, x: 0.5, y: 0.5 },
  "great-lens": { color: "255,240,190", reach: 2.2, x: 0.5, y: 0.38 },
  "grandfather-clock": { color: "255,220,140", reach: 0.8, x: 0.48, y: 0.5 },
  "ham-radio": { color: "255,190,110", reach: 0.6, x: 0.32, y: 0.42 },
  "crystal-chandelier": { color: "255,225,160", reach: 2.6, x: 0.5, y: 0.5 },
  "open-sign": { color: "255,110,90", reach: 1.1, x: 0.5, y: 0.6 },
};

/** How dark the room is at each time of day (0 none), and its tint. */
export const DARK: Record<string, { a: number; tint: string }> = {
  night: { a: 0.72, tint: "16,20,46" },
  dusk: { a: 0.3, tint: "70,40,60" },
  dawn: { a: 0.18, tint: "90,60,70" },
  day: { a: 0, tint: "0,0,0" },
};
