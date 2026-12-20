/**
 * Your field station's room and your pets (the Station tab).
 *
 * Furniture and decorations (bought with Bounty Bucks) go in the room's slots: two on the wall,
 * two on the floor, one on the desk. Each adds comfort; a comfortable station makes your pet's
 * boost stronger (up to half again).
 *
 * Pets come along on hunts: each kind has its own boost, on while it's been fed in the last day
 * (treats are cheap). Name it, pick its coat and an accessory, and see it in the app or in AR.
 * Shared by the phone and the server.
 */
import { STORIES } from "@/lib/storylines";

export type DecorSlot = "wall" | "floor" | "desk";
export const SLOTS: Record<DecorSlot, number> = { wall: 2, floor: 2, desk: 1 };

export type Decor = {
  id: string;
  name: string;
  emoji: string;
  slot: DecorSlot;
  price: number;
  comfort: number;
  /** Not for sale: a trophy you earn, or the piece that comes with a station look. */
  /** Earned (a trophy), part of a station look, or a fixture every station has (tap it to use it). */
  how?: "trophy" | "station" | "fixture";
  /** How to earn it (trophies), or the look it comes with (station pieces). */
  earn?: string;
  /** Part of a set: all of it out in the room gives the set's bonus. */
  set?: SetId;
  /** Furniture for these pets: they use it, and it makes them a little stronger. */
  pets?: string[];
  /** Who it's for, in words ("For cats"). */
  forWho?: string;
  /** A chest: how many things it holds. */
  chest?: number;
  /** Luxury: only for hunters at this level and up. */
  level?: number;
  /** Only sold on Squatchslist (squatch-shops.ts), by the folks there: not in the shop. */
  only?: "squatch";
};
export type SetId = "night" | "kitchen";
export const SETS: Record<SetId, { name: string; bonus: string }> = {
  night: { name: "Night Watch", bonus: "Night recordings pick up more (something nearby, more often)." },
  kitchen: { name: "Kitchen", bonus: "Bait cooks 15% faster." },
};

export const DECOR: Decor[] = [
  { id: "topo-map", name: "Topo map", emoji: "🗺️", slot: "wall", price: 20, comfort: 1 },
  { id: "photo-wall", name: "Wall of blurry photos", emoji: "🖼️", slot: "wall", price: 25, comfort: 1 },
  { id: "antlers", name: "Mounted antlers", emoji: "🦌", slot: "wall", price: 45, comfort: 2 },
  { id: "certificate", name: "Bureau certificate", emoji: "📜", slot: "wall", price: 35, comfort: 1 },
  { id: "rug", name: "Braided rug", emoji: "🧶", slot: "floor", price: 25, comfort: 1 },
  { id: "rocker", name: "Rocking chair", emoji: "🪑", slot: "floor", price: 50, comfort: 2 },
  { id: "woodstove", name: "Woodstove", emoji: "🔥", slot: "floor", price: 90, comfort: 3 },
  { id: "jackalope-mount", name: "Stuffed jackalope", emoji: "🐇", slot: "floor", price: 60, comfort: 2 },
  { id: "oil-lamp", name: "Oil lamp", emoji: "🪔", slot: "desk", price: 15, comfort: 1 },
  { id: "typewriter", name: "Typewriter", emoji: "⌨️", slot: "desk", price: 40, comfort: 1 },
  { id: "ham-radio", name: "Ham radio", emoji: "📻", slot: "desk", price: 70, comfort: 2 },
  { id: "evidence-board", name: "Evidence board", emoji: "🧷", slot: "desk", price: 100, comfort: 3 },
  { id: "desk", name: "Writing desk", emoji: "🗃️", slot: "floor", price: 60, comfort: 2 },
  { id: "cot", name: "Camp cot", emoji: "🛏️", slot: "floor", price: 45, comfort: 2 },
  { id: "bookshelf", name: "Bookshelf of field guides", emoji: "📚", slot: "floor", price: 55, comfort: 2 },
  { id: "pet-bed", name: "Pet bed", emoji: "🧺", slot: "floor", price: 30, comfort: 1 },
  // Chests: keep what you can't carry, at home. Each one out in the room adds its space.
  { id: "chest-wood", name: "Footlocker", emoji: "🧰", slot: "floor", price: 40, comfort: 1, chest: 30 },
  { id: "chest-strongbox", name: "Strongbox", emoji: "🔒", slot: "floor", price: 120, comfort: 1, chest: 60 },
  { id: "chest-trunk", name: "Steamer trunk", emoji: "🧳", slot: "floor", price: 250, comfort: 2, chest: 100 },
  // Sets: all of one out in the room gives its bonus.
  { id: "telescope", name: "Brass telescope", emoji: "🔭", slot: "floor", price: 60, comfort: 2, set: "night" },
  { id: "star-chart", name: "Star chart", emoji: "🌌", slot: "wall", price: 25, comfort: 1, set: "night" },
  { id: "thermos", name: "Thermos of coffee", emoji: "☕", slot: "desk", price: 10, comfort: 1, set: "night" },
  { id: "icebox", name: "Icebox", emoji: "🧊", slot: "floor", price: 55, comfort: 2, set: "kitchen" },
  { id: "spice-rack", name: "Spice rack", emoji: "🧂", slot: "wall", price: 20, comfort: 1, set: "kitchen" },
  { id: "cast-iron", name: "Cast-iron skillet", emoji: "🍳", slot: "desk", price: 25, comfort: 1, set: "kitchen" },
  // For pets.
  { id: "scratching-post", name: "Scratching post", emoji: "🐾", slot: "floor", price: 25, comfort: 1, pets: ["cat"], forWho: "For cats" },
  { id: "perch", name: "Bird perch", emoji: "🪶", slot: "floor", price: 30, comfort: 1, pets: ["raven", "owl", "bat"], forWho: "For ravens, owls and bats" },
  { id: "dog-house", name: "Dog house", emoji: "🛖", slot: "floor", price: 45, comfort: 2, pets: ["hound"], forWho: "For dogs" },
  { id: "terrarium", name: "Terrarium", emoji: "🪴", slot: "floor", price: 40, comfort: 1, pets: ["tortoise"], forWho: "For tortoises" },
  { id: "hay-bale", name: "Hay bale", emoji: "🌾", slot: "floor", price: 20, comfort: 1, pets: ["goat", "pig"], forWho: "For goats and pigs" },
  // Trophies: earned, never bought.
  { id: "legend-cast", name: "Plaster cast of a legend", emoji: "🦶", slot: "floor", price: 0, comfort: 2, how: "trophy", earn: "Catch a legendary." },
  { id: "graded-frame", name: "Framed graded photo", emoji: "🖼️", slot: "wall", price: 0, comfort: 2, how: "trophy", earn: "Get a photo graded 8 or better." },
  { id: "case-plaque", name: "Case Closed plaque", emoji: "🏅", slot: "wall", price: 0, comfort: 1, how: "trophy", earn: "Close a case file." },
  { id: "chip-bobblehead", name: "Chip Hollister bobblehead", emoji: "📣", slot: "desk", price: 0, comfort: 1, how: "trophy", earn: "Earn $1,000 in all." },
  // Gifts your pets bring home overnight (room-life.ts): keepsakes, never for sale.
  { id: "feather-jar", name: "Jar of feathers", emoji: "🪶", slot: "desk", price: 0, comfort: 1, how: "trophy", earn: "A pet brings you a feather." },
  { id: "old-compass", name: "Antique compass", emoji: "🧭", slot: "desk", price: 0, comfort: 2, how: "trophy", earn: "A rare gift from a pet." },
  { id: "arrowhead-box", name: "Arrowhead shadow box", emoji: "🪨", slot: "wall", price: 0, comfort: 2, how: "trophy", earn: "A rare gift from a pet." },
  { id: "driftwood", name: "Driftwood sculpture", emoji: "🪵", slot: "floor", price: 0, comfort: 2, how: "trophy", earn: "A rare gift from a pet." },
  { id: "brass-lantern", name: "Old brass lantern", emoji: "🏮", slot: "desk", price: 0, comfort: 2, how: "trophy", earn: "A rare gift from a pet." },
  // Luxury (for the well-off, at higher levels): mostly for show. Comfort still tops out at 10,
  // so they don't make your pets any stronger than ordinary furniture can.
  { id: "oil-portrait", name: "Oil portrait of you", emoji: "🖼️", slot: "wall", price: 1800, comfort: 2, level: 10 },
  { id: "grand-piano", name: "Grand piano", emoji: "🎹", slot: "floor", price: 2500, comfort: 3, level: 10 },
  { id: "gilded-telescope", name: "Gilded telescope", emoji: "🔭", slot: "floor", price: 2200, comfort: 2, level: 12 },
  { id: "crystal-chandelier", name: "Crystal chandelier", emoji: "💎", slot: "wall", price: 3000, comfort: 2, level: 12 },
  { id: "jukebox", name: "Vintage jukebox", emoji: "📻", slot: "floor", price: 3500, comfort: 2, level: 14 },
  { id: "bigfoot-statue", name: "Life-size Bigfoot statue", emoji: "🗿", slot: "floor", price: 6000, comfort: 3, level: 15 },
  { id: "lake-aquarium", name: "Lake-monster-sized aquarium", emoji: "🐠", slot: "floor", price: 8000, comfort: 3, level: 18 },
  { id: "antler-throne", name: "Antler throne", emoji: "🪑", slot: "floor", price: 12000, comfort: 3, level: 20 },
  // Bureau contracts (contracts.ts): each one's own trophy.
  { id: "deputy-flashlight", name: "Deputy's flashlight", emoji: "🔦", slot: "desk", price: 0, comfort: 1, how: "trophy", earn: "Finish the Night Shift contract." },
  { id: "survey-buoy", name: "Fish & Game survey buoy", emoji: "🛟", slot: "floor", price: 0, comfort: 2, how: "trophy", earn: "Finish the Lake Survey contract." },
  { id: "saw-it-coming", name: "\"Saw It Coming\" plaque", emoji: "🔍", slot: "wall", price: 0, comfort: 1, how: "trophy", earn: "Cash out of Ponzi Pines in the days before it collapses." },
  { id: "bernard-mug", name: "Bernard's #1 Fan mug", emoji: "☕", slot: "desk", price: 0, comfort: 1, how: "trophy", earn: "Ride Ponzi Pines all the way down." },
  { id: "museum-letter", name: "Letter from the Hollingsworth Museum", emoji: "📜", slot: "wall", price: 0, comfort: 1, how: "trophy", earn: "Finish the Specimen Request contract." },
  { id: "mile-marker", name: "Mile marker", emoji: "🪧", slot: "floor", price: 0, comfort: 1, how: "trophy", earn: "Finish the Road Survey contract." },
  { id: "lookout-bell", name: "Fire lookout bell", emoji: "🔔", slot: "desk", price: 0, comfort: 2, how: "trophy", earn: "Finish the High Ground contract." },
  { id: "pie-tin", name: "Luann's pie tin", emoji: "🥧", slot: "wall", price: 0, comfort: 1, how: "trophy", earn: "Finish the Pie Problem contract." },
  { id: "bureau-seal", name: "Bureau seal", emoji: "🏛️", slot: "wall", price: 0, comfort: 2, how: "trophy", earn: "Finish the Regional Report contract." },
  { id: "gilded-cast", name: "Gilded legend cast", emoji: "🏆", slot: "floor", price: 0, comfort: 3, how: "trophy", earn: "Finish the Big One contract." },
  // One with each station look.
  // Fixtures: every station has them, and tapping one opens what it's for.
  { id: "computer-desk", name: "The computer", emoji: "💻", slot: "floor", price: 0, comfort: 0, how: "fixture", earn: "Squatchslist and the shops" },
  { id: "coffee-table", name: "Coffee table (the Big Book)", emoji: "📖", slot: "floor", price: 0, comfort: 0, how: "fixture", earn: "The catalog" },
  { id: "specimen-shelf", name: "The Shelf", emoji: "🫙", slot: "floor", price: 0, comfort: 0, how: "fixture", earn: "Specimen jars and charms" },
  { id: "trophy-shelf", name: "Trophy shelf", emoji: "🏆", slot: "wall", price: 0, comfort: 0, how: "fixture", earn: "What you've earned" },
  { id: "pack-hook", name: "Your pack", emoji: "🎒", slot: "wall", price: 0, comfort: 0, how: "fixture", earn: "What you're carrying" },
  { id: "camp-stove", name: "Camp stove", emoji: "🏕️", slot: "floor", price: 0, comfort: 1, how: "station", earn: "tent" },
  { id: "fireplace", name: "Stone fireplace", emoji: "🔥", slot: "floor", price: 0, comfort: 3, how: "station", earn: "cabin" },
  { id: "dinette", name: "Chrome dinette", emoji: "🍽️", slot: "floor", price: 0, comfort: 2, how: "station", earn: "airstream" },
  { id: "fire-finder", name: "Fire finder", emoji: "🧭", slot: "floor", price: 0, comfort: 2, how: "station", earn: "lookout" },
  { id: "great-lens", name: "Fresnel lens", emoji: "💡", slot: "floor", price: 0, comfort: 3, how: "station", earn: "lighthouse" },
  // Only on Squatchslist (squatch-shops.ts), from Estate Sale Ethel and Grandpa's Garage. Price: what they ask, roughly.
  { id: "grandfather-clock", name: "Haunted grandfather clock", emoji: "🕰️", slot: "floor", price: 140, comfort: 3, only: "squatch" },
  { id: "fox-in-hat", name: "Taxidermy fox in a hat", emoji: "🦊", slot: "floor", price: 75, comfort: 2, only: "squatch" },
  { id: "velvet-bigfoot", name: "Velvet painting of Bigfoot", emoji: "🖼️", slot: "wall", price: 60, comfort: 2, only: "squatch" },
  { id: "lava-lamp", name: "Green lava lamp", emoji: "🧪", slot: "desk", price: 30, comfort: 1, only: "squatch" },
  { id: "beaded-curtain", name: "Beaded curtain", emoji: "🎐", slot: "wall", price: 25, comfort: 1, only: "squatch" },
  { id: "tub-planter", name: "Clawfoot tub planter", emoji: "🛁", slot: "floor", price: 120, comfort: 3, only: "squatch" },
  { id: "spirit-table", name: "Spirit-board coffee table", emoji: "🔮", slot: "floor", price: 90, comfort: 2, only: "squatch" },
  { id: "open-sign", name: "Neon OPEN sign (always open)", emoji: "🪧", slot: "wall", price: 55, comfort: 2, only: "squatch" },
  { id: "lumber-recliner", name: "Lumberjack's recliner", emoji: "🛋️", slot: "floor", price: 110, comfort: 3, only: "squatch" },
  { id: "bowling-trophy", name: "Somebody's bowling trophy", emoji: "🏆", slot: "desk", price: 20, comfort: 1, only: "squatch" },
];
export const decorById = new Map(DECOR.map((d) => [d.id, d]));
const BASE_DECOR = DECOR.length;
/** A trophy from each Hollow Creek story (storylines.ts), for the right theory. Again after live stories load. */
export function syncStoryDecor() {
  for (const d of DECOR.splice(BASE_DECOR)) decorById.delete(d.id);
  for (const s of STORIES) {
    if (decorById.has(s.trophy.id)) continue;
    const d: Decor = { id: s.trophy.id, name: s.trophy.name, emoji: s.trophy.emoji, slot: s.trophy.slot, price: 0, comfort: 2, how: "trophy", earn: `Work out what happened in "${s.title}" (Town › Story).` };
    DECOR.push(d);
    decorById.set(d.id, d);
  }
  // Squatchslist pieces from live packs (squatch-shops.ts setLiveSquatch).
  for (const d of liveSquatchDecor) {
    if (decorById.has(d.id)) continue;
    DECOR.push(d);
    decorById.set(d.id, d);
  }
}
let liveSquatchDecor: Decor[] = [];
/** Squatchslist pieces from live packs (squatch-shops.ts): only sold there. */
export function setSquatchDecor(list: { id: string; name: string; emoji: string; slot: DecorSlot; comfort: number; price: number }[]) {
  liveSquatchDecor = list.map((d) => ({ ...d, only: "squatch" as const }));
  syncStoryDecor();
}
syncStoryDecor();

export type Room = Record<DecorSlot, (string | null)[]>;
export const EMPTY_ROOM: Room = { wall: [null, null], floor: [null, null], desk: [null] };

export function readRoom(raw: unknown): Room {
  const r = (typeof raw === "string" ? JSON.parse(raw) : raw) as Partial<Room> | null;
  const out: Room = { wall: [null, null], floor: [null, null], desk: [null] };
  for (const slot of Object.keys(SLOTS) as DecorSlot[]) {
    const list = Array.isArray(r?.[slot]) ? r![slot]! : [];
    for (let i = 0; i < SLOTS[slot]; i++) {
      const id = list[i];
      out[slot][i] = typeof id === "string" && decorById.get(id)?.slot === slot ? id : null;
    }
  }
  return out;
}

export function comfortOf(room: Room) {
  return (Object.values(room).flat().filter(Boolean) as string[]).reduce((n, id) => n + (decorById.get(id)?.comfort ?? 0), 0);
}

// --- The room, laid out: an isometric floor grid (its size set by your station look) and two back
// walls. Floor things have a footprint (w × d tiles, turned with rot); flat ones (a rug) lie
// under the rest. Wall things hang in one slot on the left or right wall. One of each thing.
// Saved in hunt_wallet.room as { v: 2, floor, wall }; the old slots ({ wall, floor, desk } lists)
// are read as a starting layout.

export type FloorItem = { id: string; x: number; y: number; rot: 0 | 1 };
export type WallItem = { id: string; wall: "l" | "r"; at: number };
export type Layout = { floor: FloorItem[]; wall: WallItem[] };

/** Floor size (w along the right wall, d along the left) for each station look. */
export const ROOM_SIZE: Record<string, { w: number; d: number }> = {
  tent: { w: 4, d: 4 },
  cabin: { w: 6, d: 6 },
  airstream: { w: 4, d: 7 },
  lookout: { w: 6, d: 6 },
  lighthouse: { w: 7, d: 7 },
};
export const roomSize = (station: string | null | undefined) => ROOM_SIZE[station ?? "tent"] ?? ROOM_SIZE.tent!;

/** Footprints (tiles). Anything not listed is 1×1. */
const FOOT: Record<string, { w: number; d: number; flat?: boolean }> = {
  rug: { w: 2, d: 2, flat: true },
  desk: { w: 2, d: 1 },
  cot: { w: 2, d: 1 },
  fireplace: { w: 2, d: 1 },
  dinette: { w: 2, d: 1 },
};
/** Where pets like to settle (they nap on these, and sit on their own furniture). */
export const COZY = new Set(["rug", "pet-bed", "scratching-post", "perch", "dog-house", "terrarium", "hay-bale"]);

/** The sets that are all out in the room. */
export function setsOut(layout: Layout): SetId[] {
  const out = new Set(placedIds(layout));
  return (Object.keys(SETS) as SetId[]).filter((id) => DECOR.filter((d) => d.set === id).every((d) => out.has(d.id)));
}
/** How much your chests out in the room hold, together. */
export const chestSpace = (layout: Layout) => placedIds(layout).reduce((n, id) => n + (decorById.get(id)?.chest ?? 0), 0);
export const isChest = (id: string) => Boolean(decorById.get(id)?.chest);

/** Pet furniture out for this kind of pet (its own scratching post, perch…). */
export const petFurnitureOut = (layout: Layout, species: string) => placedIds(layout).some((id) => decorById.get(id)?.pets?.includes(species));
/** Its own furniture in the room counts as a little more comfort for that pet. */
export const PET_FURNITURE_COMFORT = 2;
export function footOf(id: string, rot: 0 | 1 = 0) {
  const f = FOOT[id] ?? { w: 1, d: 1 };
  return { w: rot ? f.d : f.w, d: rot ? f.w : f.d, flat: Boolean(f.flat) };
}
export const onWall = (id: string) => decorById.get(id)?.slot === "wall";

/**
 * Tables and other tops small things can sit on, and how high the top is (in tile widths, for
 * drawing). Small things (a lamp, a typewriter…) go on them, one to a tile.
 */
export const SURFACE: Record<string, number> = { desk: 0.5, dinette: 0.45, icebox: 0.85, bookshelf: 1.15, fireplace: 1.0 };
export const isSmall = (id: string) => decorById.get(id)?.slot === "desk";
export const isSurface = (id: string) => id in SURFACE;

function overlaps(a: FloorItem, b: FloorItem) {
  const fa = footOf(a.id, a.rot);
  const fb = footOf(b.id, b.rot);
  // A rug lies under things: only two flat things (or two standing things) can't share a tile.
  if (fa.flat !== fb.flat) return false;
  // A small thing can sit on a table (but not on another small thing).
  if ((isSmall(a.id) && isSurface(b.id)) || (isSmall(b.id) && isSurface(a.id))) return false;
  return a.x < b.x + fb.w && b.x < a.x + fa.w && a.y < b.y + fb.d && b.y < a.y + fa.d;
}

/** The table a small thing is sitting on (its tile is under the table's top), or null. */
export function surfaceUnder(layout: Layout, item: FloorItem): FloorItem | null {
  if (!isSmall(item.id)) return null;
  return (
    layout.floor.find((o) => {
      if (!isSurface(o.id)) return false;
      const f = footOf(o.id, o.rot);
      return item.x >= o.x && item.x < o.x + f.w && item.y >= o.y && item.y < o.y + f.d;
    }) ?? null
  );
}

/** Whether a floor thing fits here, among the others (not counting itself). */
export function fitsFloor(layout: Layout, item: FloorItem, size: { w: number; d: number }) {
  const f = footOf(item.id, item.rot);
  if (item.x < 0 || item.y < 0 || item.x + f.w > size.w || item.y + f.d > size.d) return false;
  return !layout.floor.some((o) => o.id !== item.id && overlaps(o, item));
}
export function fitsWall(layout: Layout, item: WallItem, size: { w: number; d: number }) {
  const n = item.wall === "r" ? size.w : size.d;
  if (item.at < 0 || item.at >= n) return false;
  return !layout.wall.some((o) => o.id !== item.id && o.wall === item.wall && o.at === item.at);
}

/** Put a thing in the first spot it fits (or leave the layout as it is if there's none). */
export function autoPlace(layout: Layout, id: string, size: { w: number; d: number }): Layout {
  const rest = { floor: layout.floor.filter((f) => f.id !== id), wall: layout.wall.filter((w) => w.id !== id) };
  if (onWall(id)) {
    for (const wall of ["r", "l"] as const)
      for (let at = 0; at < (wall === "r" ? size.w : size.d); at++) {
        const item = { id, wall, at };
        if (fitsWall(rest, item, size)) return { ...rest, wall: [...rest.wall, item] };
      }
    return layout;
  }
  // A small thing: on a table if there's room on one.
  if (isSmall(id)) {
    for (const t of rest.floor.filter((o) => isSurface(o.id))) {
      const f = footOf(t.id, t.rot);
      for (let i = 0; i < f.w; i++)
        for (let j = 0; j < f.d; j++) {
          const item = { id, x: t.x + i, y: t.y + j, rot: 0 as const };
          if (fitsFloor(rest, item, size)) return { ...rest, floor: [...rest.floor, item] };
        }
    }
  }
  // Spread out: first a spot with a free tile all around it (rugs toward the middle, the rest
  // against the back walls), then anywhere it fits.
  const flat = footOf(id).flat;
  const spots: FloorItem[] = [];
  for (let y = 0; y < size.d; y++) for (let x = 0; x < size.w; x++) for (const rot of [0, 1] as const) spots.push({ id, x, y, rot });
  const mid = (it: FloorItem) => Math.abs(it.x + footOf(id, it.rot).w / 2 - size.w / 2) + Math.abs(it.y + footOf(id, it.rot).d / 2 - size.d / 2);
  const back = (it: FloorItem) => Math.min(it.x, it.y) * 10 + it.x + it.y;
  spots.sort((a, b) => (flat ? mid(a) - mid(b) : back(a) - back(b)));
  const roomy = (it: FloorItem) => {
    const f = footOf(id, it.rot);
    const pad = { id, x: it.x - 1, y: it.y - 1, rot: it.rot };
    return rest.floor.every((o) => {
      if (footOf(o.id, o.rot).flat !== flat) return true;
      const of = footOf(o.id, o.rot);
      return !(pad.x < o.x + of.w && o.x < pad.x + f.w + 2 && pad.y < o.y + of.d && o.y < pad.y + f.d + 2);
    });
  };
  const pick = spots.find((it) => fitsFloor(rest, it, size) && roomy(it)) ?? spots.find((it) => fitsFloor(rest, it, size));
  return pick ? { ...rest, floor: [...rest.floor, pick] } : layout;
}

/**
 * A saved room as a layout that fits this station: unknown things, repeats, and anything that
 * doesn't fit (a smaller station) are left out of the room (still yours, in storage).
 */
export function readLayout(raw: unknown, station: string | null | undefined): Layout {
  const r = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
  const size = roomSize(station);
  let out: Layout = { floor: [], wall: [] };
  const seen = new Set<string>();
  if (r && r.v === 2) {
    for (const w of Array.isArray(r.wall) ? (r.wall as Record<string, unknown>[]) : []) {
      const id = String(w?.id ?? "");
      const item: WallItem = { id, wall: w?.wall === "l" ? "l" : "r", at: Math.floor(Number(w?.at)) };
      if (!onWall(id) || seen.has(id) || !fitsWall(out, item, size)) continue;
      seen.add(id);
      out.wall.push(item);
    }
    for (const f of Array.isArray(r.floor) ? (r.floor as Record<string, unknown>[]) : []) {
      const id = String(f?.id ?? "");
      const item: FloorItem = { id, x: Math.floor(Number(f?.x)), y: Math.floor(Number(f?.y)), rot: f?.rot ? 1 : 0 };
      if (!decorById.has(id) || onWall(id) || seen.has(id) || !fitsFloor(out, item, size)) continue;
      seen.add(id);
      out.floor.push(item);
    }
    return out;
  }
  // The old slots: lay them out in order.
  const old = readRoom(r);
  for (const id of [...old.wall, ...old.floor, ...old.desk]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out = autoPlace(out, id, size);
  }
  return out;
}

export const placedIds = (layout: Layout) => [...layout.floor.map((f) => f.id), ...layout.wall.map((w) => w.id)];
export const layoutComfort = (layout: Layout) => placedIds(layout).reduce((n, id) => n + (decorById.get(id)?.comfort ?? 0), 0);

/** The old slots, for older versions of the app (the first of each kind that's out). */
export function layoutToRoom(layout: Layout): Room {
  const room: Room = { wall: [null, null], floor: [null, null], desk: [null] };
  for (const id of placedIds(layout)) {
    const slot = decorById.get(id)?.slot;
    if (!slot) continue;
    const i = room[slot].indexOf(null);
    if (i >= 0) room[slot][i] = id;
  }
  return room;
}

/** How much stronger a comfortable station makes your pet's boost: 1x to 1.5x (at 10 comfort). */
export const comfortX = (comfort: number) => 1 + Math.min(10, comfort) * 0.05;

// --- Pets

export type Species = "hound" | "cat" | "raven" | "owl" | "ferret" | "bat" | "tortoise" | "possum" | "raccoon" | "skunk" | "goat" | "pig" | "jackalope" | "parrot";
export type PetKind = { id: Species; name: string; emoji: string; price: number; boost: string; tall: number };

export const PETS: Record<Species, PetKind> = {
  hound: { id: "hound", name: "Dog", emoji: "🐕", price: 60, boost: "Nose for it: finds specimen jars more often.", tall: 0.6 },
  cat: { id: "cat", name: "Cat", emoji: "🐈", price: 50, boost: "Night eyes: a better chance at a clear photo after dark.", tall: 0.3 },
  raven: { id: "raven", name: "Raven", emoji: "🐦‍⬛", price: 70, boost: "Weather-wise: gear breaks less, especially in bad weather.", tall: 0.35 },
  owl: { id: "owl", name: "Barn owl", emoji: "🦉", price: 90, boost: "Night ears: more on your night recordings.", tall: 0.4 },
  ferret: { id: "ferret", name: "Ferret", emoji: "🦦", price: 80, boost: "Charmer: buyers pay you a little more.", tall: 0.25 },
  bat: { id: "bat", name: "Little brown bat", emoji: "🦇", price: 55, boost: "Echolocation: you pick up tracks from farther away.", tall: 0.15 },
  tortoise: { id: "tortoise", name: "Box tortoise", emoji: "🐢", price: 65, boost: "Unhurried: the moment for a clear shot never gets as bad.", tall: 0.15 },
  possum: { id: "possum", name: "Opossum", emoji: "🐀", price: 45, boost: "Plays dead: one more shot before a creature bolts.", tall: 0.25 },
  raccoon: { id: "raccoon", name: "Raccoon (reformed)", emoji: "🦝", price: 60, boost: "Thrifty: now and then a shot doesn't use up film.", tall: 0.35 },
  skunk: { id: "skunk", name: "Skunk", emoji: "🦨", price: 75, boost: "Nobody looks too close: hoaxes get caught less.", tall: 0.3 },
  goat: { id: "goat", name: "Pygmy goat", emoji: "🐐", price: 70, boost: "Eats anything: bait cooks faster.", tall: 0.6 },
  pig: { id: "pig", name: "Truffle pig", emoji: "🐖", price: 85, boost: "Forager: pickups at places to eat sometimes give a second helping.", tall: 0.5 },
  jackalope: { id: "jackalope", name: "Jackalope kit", emoji: "🐇", price: 250, boost: "Lucky: film and the outfitters cost you less.", tall: 0.35 },
  parrot: { id: "parrot", name: "Parrot", emoji: "🦜", price: 110, boost: "Repeats your story: honest sales build credibility twice as fast, and a hoax that gets past the buyer earns credibility too.", tall: 0.35 },
};
export const SPECIES = Object.keys(PETS) as Species[];

/** Dogs and cats come in breeds (a look and a size; every dog has a dog's nose, every cat a cat's eyes). */
export type Breed = { id: string; name: string; emoji: string; tall: number; price: number };
export const BREEDS: Partial<Record<Species, Breed[]>> = {
  hound: [
    { id: "bloodhound", name: "Bloodhound", emoji: "🐕", tall: 0.6, price: 60 },
    { id: "beagle", name: "Beagle", emoji: "🐕", tall: 0.4, price: 55 },
    { id: "coonhound", name: "Coonhound", emoji: "🐕", tall: 0.6, price: 60 },
    { id: "shepherd", name: "German shepherd", emoji: "🐕‍🦺", tall: 0.65, price: 75 },
    { id: "retriever", name: "Golden retriever", emoji: "🦮", tall: 0.6, price: 70 },
    { id: "collie", name: "Border collie", emoji: "🐕", tall: 0.55, price: 70 },
    { id: "husky", name: "Husky", emoji: "🐺", tall: 0.6, price: 80 },
    { id: "corgi", name: "Corgi", emoji: "🐕", tall: 0.3, price: 85 },
    { id: "dachshund", name: "Dachshund", emoji: "🌭", tall: 0.25, price: 65 },
    { id: "chihuahua", name: "Chihuahua", emoji: "🐕", tall: 0.2, price: 50 },
  ],
  cat: [
    { id: "barn-cat", name: "Barn cat", emoji: "🐈", tall: 0.3, price: 50 },
    { id: "black-cat", name: "Black cat", emoji: "🐈‍⬛", tall: 0.3, price: 60 },
    { id: "orange-tabby", name: "Orange tabby", emoji: "🐈", tall: 0.3, price: 55 },
    { id: "calico", name: "Calico", emoji: "🐈", tall: 0.3, price: 55 },
    { id: "tuxedo", name: "Tuxedo cat", emoji: "🐈", tall: 0.3, price: 55 },
    { id: "siamese", name: "Siamese", emoji: "🐈", tall: 0.3, price: 70 },
    { id: "maine-coon", name: "Maine coon", emoji: "🦁", tall: 0.4, price: 80 },
    { id: "sphynx", name: "Sphynx", emoji: "🐈", tall: 0.3, price: 90 },
  ],
};

/**
 * Breeds have their own talent on top of their kind's boost: a share of another pet's boost (a
 * German shepherd guards your gear like a raven, a Siamese hears like an owl), or more of their
 * own kind's (a bloodhound's nose). Fed and along, same as any boost.
 */
/**
 * Quirks: the pets on Squatchslist (squatch-shops.ts) each come with one, for life. A quirk is a bit
 * of another kind's knack, on top of its own (a cat that thinks it's a dog has some of a dog's nose).
 */
export const QUIRKS: Record<string, { name: string; like: Species; share: number; line: string }> = {
  "dog-at-heart": { name: "Thinks it's a dog", like: "hound", share: 0.4, line: "Some of a dog's nose: specimen jars turn up more often." },
  haggler: { name: "Haggler", like: "ferret", share: 0.4, line: "Talks prices up: buyers pay you a little more." },
  "pack-rat": { name: "Pack rat", like: "raccoon", share: 0.4, line: "Now and then a shot doesn't use film." },
  lucky: { name: "Lucky", like: "jackalope", share: 0.25, line: "Film and the outfitters cost you a little less." },
  "kitchen-help": { name: "Kitchen help", like: "goat", share: 0.4, line: "Bait cooks faster." },
  "knows-the-way": { name: "Knows the way", like: "bat", share: 0.4, line: "You pick up tracks from farther away." },
  "moon-howler": { name: "Moon howler", like: "owl", share: 0.35, line: "Your night recordings pick up more." },
  "tall-tales": { name: "Tall tales", like: "parrot", share: 0.35, line: "Honest sales build credibility faster." },
  "storm-chaser": { name: "Storm chaser", like: "raven", share: 0.4, line: "Your gear breaks less." },
  "night-vision": { name: "Glow-in-the-dark eyes", like: "cat", share: 0.4, line: "A better chance at a clear photo after dark." },
};
export const quirkOf = (id: string | null | undefined) => (id ? (QUIRKS[id] ?? null) : null);

export const BREED_PERK: Record<string, { like: Species; share: number; perk: string }> = {
  bloodhound: { like: "hound", share: 0.5, perk: "The best nose there is: finds specimen jars even more often." },
  beagle: { like: "bat", share: 0.6, perk: "Nose to the ground: picks up tracks from farther away." },
  coonhound: { like: "owl", share: 0.6, perk: "Bays at the moon: your night recordings pick up more." },
  shepherd: { like: "raven", share: 0.6, perk: "On guard: your gear breaks less." },
  retriever: { like: "pig", share: 0.7, perk: "Fetches: pickups at places to eat sometimes give a second helping." },
  collie: { like: "goat", share: 0.6, perk: "Keeps everything moving: bait cooks faster." },
  husky: { like: "tortoise", share: 0.6, perk: "Patient in the cold: the moment for a clear shot never gets as bad." },
  corgi: { like: "ferret", share: 0.6, perk: "Irresistible: buyers pay you a little more." },
  dachshund: { like: "possum", share: 1, perk: "Low and stubborn: one more shot before a creature bolts." },
  chihuahua: { like: "skunk", share: 0.6, perk: "Nobody argues with it: your hoaxes get caught less." },
  "barn-cat": { like: "cat", share: 0.5, perk: "Born mouser: even more clear photos after dark." },
  "black-cat": { like: "jackalope", share: 0.5, perk: "Bad luck for the shopkeeper: film and the outfitters cost you less." },
  "orange-tabby": { like: "raccoon", share: 0.6, perk: "Light paws: now and then a shot doesn't use film." },
  calico: { like: "hound", share: 0.4, perk: "Brings you presents: finds specimen jars more often." },
  tuxedo: { like: "ferret", share: 0.6, perk: "Dressed for business: buyers pay you a little more." },
  siamese: { like: "owl", share: 0.6, perk: "Never stops talking back: your night recordings pick up more." },
  "maine-coon": { like: "raven", share: 0.6, perk: "Weatherproof coat: your gear breaks less, rain or snow." },
  sphynx: { like: "bat", share: 0.6, perk: "Stares at things you can't see: picks up tracks from farther away." },
};

/** How strong a kind of boost is from the pet along: its own kind's, plus its breed's talent. */
export function boostOf(
  pet: { species: string | null; breed?: string | null; quirk?: string | null; strength: number; extra?: Partial<Record<Species, number>>; research?: Partial<Record<Species, number>> } | null | undefined,
  kind: Species,
): number {
  if (!pet) return 0;
  // Pairs at home count whichever pet's along (or none).
  let s = pet.extra?.[kind] ?? 0;
  if (pet.species && pet.strength) {
    if (pet.species === kind) s += pet.strength;
    const talent = pet.breed ? BREED_PERK[breedOf(pet.species as Species, pet.breed)?.id ?? ""] : undefined;
    if (talent?.like === kind) s += pet.strength * talent.share;
    // Its quirk (a Squatchslist pet): a bit of another kind's knack.
    const quirk = quirkOf(pet.quirk);
    if (quirk?.like === kind) s += pet.strength * quirk.share;
  }
  // Research (research.ts) doesn't stack with pets: whichever is stronger.
  return Math.max(s, pet.research?.[kind] ?? 0);
}

/** A pet's breed (dogs and cats), or null. */
export const breedOf = (species: Species, breed: string | null | undefined) => BREEDS[species]?.find((b) => b.id === breed) ?? BREEDS[species]?.[0] ?? null;
/** What a pet's picture is called (public/hunt-glyphs/<name>.webp): its breed's, else its kind's. */
export const petGlyph = (species: Species, breed?: string | null) => `pet-${breedOf(species, breed)?.id ?? species}`;
/** What it's called and costs. */
export const petLabel = (species: Species, breed?: string | null) => breedOf(species, breed)?.name ?? PETS[species]?.name ?? "Pet";

/** Coats: a tint on the pet's picture (CSS filter). */
/** Coats and accessories are bought with Bounty Bucks (once; then any of your pets can wear them). */
export const COATS: { id: string; name: string; filter: string; price: number }[] = [
  { id: "natural", name: "Natural", filter: "none", price: 0 },
  { id: "pale", name: "Pale", filter: "brightness(1.35) saturate(0.6)", price: 15 },
  { id: "dark", name: "Dark", filter: "brightness(0.6) contrast(1.1)", price: 15 },
  { id: "red", name: "Russet", filter: "sepia(0.6) saturate(2.2) hue-rotate(-20deg)", price: 20 },
  { id: "gold", name: "Golden", filter: "sepia(0.8) saturate(1.8) brightness(1.1)", price: 30 },
  { id: "ghost", name: "Ghostly", filter: "grayscale(1) brightness(1.4) opacity(0.85)", price: 50 },
];
export const coatFilter = (id: string | null | undefined) => COATS.find((c) => c.id === id)?.filter ?? "none";

export const ACCESSORIES: { id: string; name: string; emoji: string; price: number; level?: number }[] = [
  { id: "none", name: "None", emoji: "", price: 0 },
  { id: "bandana", name: "Red bandana", emoji: "🧣", price: 10 },
  { id: "collar", name: "Collar and tag", emoji: "🏷️", price: 12 },
  { id: "badge", name: "Bureau badge", emoji: "🎖️", price: 20 },
  { id: "goggles", name: "Aviator goggles", emoji: "🥽", price: 25 },
  { id: "tophat", name: "Tiny top hat", emoji: "🎩", price: 35 },
  // Luxury, for hunters at higher levels.
  { id: "diamond-collar", name: "Diamond collar", emoji: "💎", price: 1200, level: 10 },
  { id: "crown", name: "Little gold crown", emoji: "👑", price: 2500, level: 14 },
  { id: "monocle", name: "Gold monocle", emoji: "🧐", price: 900, level: 10 },
];
/** Luxury things: the level each needs (decor, finishes, accessories), or 0. */
export const LUXURY_LEVEL = (item: string): number => {
  if (item.startsWith("petacc:")) return ACCESSORIES.find((a) => a.id === item.slice(7))?.level ?? 0;
  return 0;
};

/** A coat or accessory's bag item ("petcoat:gold", "petacc:tophat"). The free ones need none. */
export const styleItem = (kind: "coat" | "acc", id: string) => `${kind === "coat" ? "petcoat" : "petacc"}:${id}`;

/**
 * Coats and accessories are market goods like film: bought at the market (the price moves daily),
 * sold back for a bit less, or traded on the friends market. Each one a pet wears is one you own;
 * you can't sell the one off its back.
 */
export const STYLE_ITEMS: { item: string; name: string; emoji: string; list: number; kind: "coat" | "acc"; id: string }[] = [
  ...COATS.filter((c) => c.price).map((c) => ({ item: styleItem("coat", c.id), name: `${c.name} coat`, emoji: "🎨", list: c.price, kind: "coat" as const, id: c.id })),
  ...ACCESSORIES.filter((a) => a.price).map((a) => ({ item: styleItem("acc", a.id), name: a.name, emoji: a.emoji, list: a.price, kind: "acc" as const, id: a.id })),
];
export const styleByItem = new Map(STYLE_ITEMS.map((s) => [s.item, s]));
/** How many of your pets wear it. */
export const wearing = (pets: Pick<Pet, "coat" | "accessory">[], item: string) => {
  const st = styleByItem.get(item);
  if (!st) return 0;
  return pets.filter((p) => (st.kind === "coat" ? p.coat === st.id : p.accessory === st.id)).length;
};

/** Treats: a day of boost. */
export const TREAT_PRICE = 2;
export const FED_MS = 24 * 3_600_000;

export type Pet = {
  id: string; species: Species; breed: string | null; name: string; coat: string; accessory: string; fedAt: number; active: boolean; xp: number; listed: boolean;
  /** How close you two are (0-100, as of now: it slips when they're left alone). Sets their mood. */
  bond?: number;
  /** When you last played with them (ms), or 0. */
  playedAt?: number;
  /** A rare look it was born with (strays and deliveries only): it keeps it for life, even sold on. */
  variant?: string | null;
  /** Its quirk (Squatchslist pets only, QUIRKS): for life, even sold on. */
  quirk?: string | null;
};

// --- Moods and bonding: play with a pet (once every PLAY_MS), feed it and take it hunting and the
// bond grows; leave it alone more than BOND_GRACE_DAYS and it slips BOND_SLIP a day. The bond
// sets its mood, and its mood its boost.
export const PLAY_MS = 12 * 3_600_000;
export const BOND_START = 50;
export const BOND_PLAY = 6;
export const BOND_FEED = 3;
export const BOND_HUNT = 1;
export const BOND_GRACE_DAYS = 2;
export const BOND_SLIP = 4;
export type Mood = { id: "devoted" | "happy" | "lonely" | "sulking"; name: string; x: number; line: string };
export const MOODS: Mood[] = [
  { id: "devoted", name: "Devoted", x: 1.15, line: "Would follow you anywhere. Boost +15%." },
  { id: "happy", name: "Happy", x: 1, line: "Content and ready to go." },
  { id: "lonely", name: "Lonely", x: 0.85, line: "Misses you. Boost −15% until you spend some time together." },
  { id: "sulking", name: "Sulking", x: 0.6, line: "Won't look at you. Boost −40%, and no gifts, until you make it up to them." },
];
export const moodOf = (bond: number | undefined): Mood => {
  const b = bond ?? BOND_START;
  return b >= 75 ? MOODS[0]! : b >= 40 ? MOODS[1]! : b >= 15 ? MOODS[2]! : MOODS[3]!;
};
/** The bond as of now: what was kept, less the slip for days without attention. */
export function bondNow(kept: number, lastAttention: number, now = Date.now()) {
  const days = Math.floor((now - lastAttention) / 86_400_000) - BOND_GRACE_DAYS;
  return Math.max(0, Math.min(100, kept - Math.max(0, days) * BOND_SLIP));
}

// --- Rare variants: one stray or delivery in RARE_ODDS is born with a rare look. It keeps it for
// life (sold on, it's still rare), and it's a little stronger: RARE_X.
export const RARE_ODDS = 12;
export const RARE_X = 1.1;
export const VARIANTS: { id: string; name: string; filter: string }[] = [
  { id: "albino", name: "Albino", filter: "grayscale(1) brightness(1.55) contrast(0.85) sepia(0.15) hue-rotate(-30deg)" },
  { id: "melanistic", name: "Melanistic", filter: "brightness(0.38) contrast(1.25)" },
  { id: "moonlit", name: "Moonlit", filter: "grayscale(1) sepia(0.7) hue-rotate(175deg) saturate(2.6) brightness(1.1)" },
  { id: "aurora", name: "Aurora", filter: "hue-rotate(95deg) saturate(1.7) brightness(1.05)" },
  { id: "ember", name: "Ember", filter: "sepia(0.7) saturate(3) hue-rotate(-25deg) brightness(0.95)" },
];
export const variantById = new Map(VARIANTS.map((v) => [v.id, v]));

// --- Pairs: two pets at home together, both fed and neither sulking, pick up a knack between them
// (PAIR_SHARE of another pet's boost), whichever pet you take hunting.
export const PAIR_SHARE = 0.3;
export const PAIRS: { a: Species; b: Species; name: string; like: Species; perk: string }[] = [
  { a: "cat", b: "owl", name: "Night shift", like: "cat", perk: "Clearer photos after dark." },
  { a: "hound", b: "cat", name: "Cats and dogs", like: "hound", perk: "Specimen jars turn up more often." },
  { a: "hound", b: "goat", name: "Farm hands", like: "pig", perk: "Second helpings at places to eat." },
  { a: "raven", b: "bat", name: "Night flyers", like: "bat", perk: "Tracks show from farther away." },
  { a: "raccoon", b: "possum", name: "Trash pandas", like: "raccoon", perk: "Now and then a shot doesn't use film." },
  { a: "ferret", b: "parrot", name: "Smooth talkers", like: "ferret", perk: "Buyers pay you a little more." },
  { a: "tortoise", b: "pig", name: "Slow and steady", like: "tortoise", perk: "The moment for a clear shot never gets as bad." },
  { a: "skunk", b: "jackalope", name: "Tall tales", like: "skunk", perk: "Your hoaxes get caught less." },
  { a: "owl", b: "raven", name: "Wise birds", like: "raven", perk: "Your gear breaks less." },
  { a: "goat", b: "pig", name: "Barnyard", like: "goat", perk: "Bait cooks faster." },
];
/** The pairs that are on now, among your pets. */
export function pairsOn(pets: Pet[], now = Date.now()) {
  const ok = pets.filter((p) => !p.listed && now - p.fedAt < FED_MS && moodOf(p.bond).id !== "sulking");
  const has = (sp: Species) => ok.some((p) => p.species === sp);
  return PAIRS.filter((x) => has(x.a) && has(x.b) && (x.a !== x.b));
}
/** What the pairs add to each kind of boost. */
export function pairExtras(pets: Pet[], now = Date.now()): Partial<Record<Species, number>> {
  const out: Partial<Record<Species, number>> = {};
  for (const x of pairsOn(pets, now)) out[x.like] = (out[x.like] ?? 0) + PAIR_SHARE;
  return out;
}

// --- Pet levels: a pet that's along (and fed) earns XP when you hunt: catches, clear photos,
// specimen jars, night recordings, group hunts. Each level makes its boost a little stronger.

export const PET_MAX_LEVEL = 10;
/** XP to reach a level (level 1 is 0; 2 is 40, 3 is 120, … 10 is 1800). */
export const petXpFor = (level: number) => 20 * (level - 1) * level;
export function petLevel(xp: number) {
  let lv = 1;
  while (lv < PET_MAX_LEVEL && xp >= petXpFor(lv + 1)) lv++;
  return lv;
}
/** XP the pet earns for what you did with it along. */
export const PET_XP = { catch: 8, legendary: 25, group: 20, clear: 5, jar: 12, recording: 8 } as const;
/** Each level past the first: 6% stronger (up to +54% at level 10). */
export const levelX = (level: number) => 1 + 0.06 * (level - 1);

/** A pet's boost strength now: 0 (hungry, or up for sale) or more by your station's comfort and its level. */
export const petStrength = (pet: Pick<Pet, "fedAt"> & Partial<Pick<Pet, "xp" | "listed" | "bond" | "variant">> | null | undefined, comfort: number, now = Date.now()) =>
  pet && !pet.listed && now - pet.fedAt < FED_MS ? comfortX(comfort) * levelX(petLevel(pet.xp ?? 0)) * moodOf(pet.bond).x * (pet.variant && variantById.has(pet.variant) ? RARE_X : 1) : 0;

// The boosts, by strength s (0 off, 1 to 1.5):
/** Bloodhound: specimen jars found this much more often. */
export const houndX = (s: number) => 1 + 0.5 * s;
/** Barn cat: clear photos at night this much more often. */
export const catX = (s: number) => 1 + 0.3 * s;
/** Raven: gear breaks this much as often (fewer). */
export const ravenX = (s: number) => Math.max(0.3, 1 - 0.35 * s);
/** Barn owl: a night recording picks up something nearby this often when nothing's at the spot. */
export const owlChance = (s: number) => 0.3 + 0.25 * s;
/** Ferret: buyers pay this much more. */
export const ferretX = (s: number) => 1 + 0.06 * s;
/** Little brown bat: tracks show from this much farther. */
export const batX = (s: number) => 1 + 0.4 * s;
/** Box tortoise: the moment for a clear shot never drops below this (a tripod's is 0.8). */
export const tortoiseMin = (s: number) => Math.min(0.85, 0.55 + 0.17 * s);
/** Opossum: extra shots before it bolts. */
export const possumShots = (s: number) => (s > 0 ? 1 : 0);
/** Raccoon: the chance a shot doesn't use film. */
export const raccoonSave = (s: number) => 0.15 * s;
/** Skunk: hoaxes get caught this much as often. */
export const skunkX = (s: number) => Math.max(0.35, 1 - 0.3 * s);
/** Parrot (fed): credibility from an honest sale, and from a hoax nobody caught. */
export const parrotCred = (s: number) => ({ honest: s > 0 ? 2 : 1, hoax: s > 0 ? 1 : 0 });
/** Pygmy goat: bait cooks in this much of the time. */
export const goatX = (s: number) => Math.max(0.4, 1 - 0.3 * s);
/** Truffle pig: the chance a pickup at a place to eat gives a second helping. */
export const pigChance = (s: number) => 0.3 * s;
/** Jackalope kit: film and the outfitters cost this much. */
export const jackalopeX = (s: number) => Math.max(0.75, 1 - 0.1 * s);

// --- Pet shop, the Delivery System, and strays

function hashOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Pet shop prices move daily like everything at the market: 85%-120% of the list price. */
export function petShopPrice(species: Species, breed: string | null | undefined, day: number) {
  const b = breedOf(species, breed);
  const list = b?.price ?? PETS[species]?.price ?? 50;
  return Math.max(5, Math.round(list * (0.85 + ((hashOf(`pet|${b?.id ?? species}|${day}`) % 1000) / 1000) * 0.35)));
}

function pickWeighted<T>(list: [T, number][], roll: number): T {
  let r = roll * list.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of list) {
    r -= w;
    if (r < 0) return v;
  }
  return list[list.length - 1]![0];
}

/** A random kind (and breed) of pet, by how common each is. */
export function randomPet(weights: [Species, number][], roll: number, roll2: number): { species: Species; breed: string | null } {
  const species = pickWeighted(weights, roll);
  const breeds = BREEDS[species];
  return { species, breed: breeds ? breeds[Math.floor(roll2 * breeds.length)]!.id : null };
}

/**
 * The [Cat] Delivery System: once a day (the first time you open the hunt) there's a very small
 * chance a pet arrives out of nowhere, as unexplained as the Kentucky Meat Shower of 1876.
 */
export const DELIVERY_CHANCE = 1 / 40;
export const DELIVERY_PETS: [Species, number][] = [
  ["cat", 30], ["hound", 30], ["raccoon", 8], ["possum", 8], ["goat", 6], ["pig", 6], ["skunk", 5], ["tortoise", 5], ["bat", 4], ["raven", 4], ["owl", 2], ["ferret", 2], ["parrot", 1], ["jackalope", 0.5],
];
export const DELIVERY_NAMES = ["Parcel", "Postage", "Sir Shipsalot", "Tracking Number", "Fragile", "This Side Up", "Box", "C.O.D.", "Priority", "Mr. Bubblewrap", "Return to Sender", "Signature Required"];
const DELIVERY_HOW = [
  "It came down out of a clear blue sky, like the Kentucky Meat Shower of 1876. Nobody can explain it.",
  "It was in a slightly damp box on your doorstep. The return address is just a smudge.",
  "A parachute, a crate, and no explanation. There's a sticker on the crate: \"You're welcome.\"",
  "The driver said it was \"on the list.\" There is no list.",
  "It was just sitting in your bag. You didn't put it there.",
];
export const deliveryHow = (roll: number) => DELIVERY_HOW[Math.floor(roll * DELIVERY_HOW.length)]!;
/** "The Cat Delivery System", "The Truffle Pig Delivery System"… */
/** "a german shepherd" reads wrong: lowercase a pet's kind for a sentence, but keep place names capitalized. */
export function petKindWords(species: Species, breed: string | null): string {
  const name = (breedOf(species, breed)?.name ?? PETS[species].name).replace(/\s*\(.*\)$/, "");
  return /^(German|Siamese|Maine|Chihuahua)\b/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

export const deliverySystem = (species: Species, breed: string | null) =>
  `The ${(breedOf(species, breed)?.name ?? PETS[species].name).replace(/\s*\(.*\)$/, "").replace(/\b\w/g, (c) => c.toUpperCase())} Delivery System`;

/**
 * Strays: now and then an animal hangs around a place to eat in town (2.5% of places, a two-hour
 * window at a time; the same on every phone). Give it a treat and it follows you home.
 */
export const STRAY_PER_MILLE = 25;
export const STRAY_PETS: [Species, number][] = [["cat", 35], ["hound", 30], ["raccoon", 10], ["possum", 10], ["skunk", 5], ["goat", 4], ["pig", 4], ["tortoise", 2]];
export function strayAt(placeId: string, win: number): { species: Species; breed: string | null } | null {
  const h = hashOf(`${placeId}|${win}|stray`);
  if (h % 1000 >= STRAY_PER_MILLE) return null;
  return randomPet(STRAY_PETS, ((h >>> 10) % 1000) / 1000, ((h >>> 20) % 997) / 997);
}

// --- Walls and floors: any station look's floor or walls in your room, each with a tint.
// Your own station looks' finishes are free; the rest are bought once (bag "finish:floor:cabin").

export type FinishKind = "floor" | "wall";
export const FINISHES: Record<FinishKind, { id: string; name: string; price: number; level?: number }[]> = {
  floor: [
    { id: "tent", name: "Canvas groundsheet", price: 0 },
    { id: "cabin", name: "Pine floorboards", price: 25 },
    { id: "airstream", name: "Checkerboard linoleum", price: 30 },
    { id: "lookout", name: "Weathered planks", price: 30 },
    { id: "lighthouse", name: "Stone flags", price: 40 },
    { id: "parquet", name: "Herringbone parquet", price: 35 },
    { id: "braided", name: "Braided rag rug", price: 30 },
    { id: "tile", name: "Hexagon tile", price: 35 },
    { id: "barnwood", name: "Red barn boards", price: 30 },
    { id: "flagstone", name: "Mossy flagstones", price: 40 },
    { id: "carpet", name: "Shag carpet", price: 25 },
    { id: "cork", name: "Cork tiles", price: 25 },
    { id: "moss", name: "Forest moss", price: 45 },
    { id: "hide", name: "Patchwork hides", price: 45 },
    { id: "star", name: "Starry night", price: 50 },
    // Luxury floors, for hunters at higher levels.
    { id: "marble", name: "Polished marble", price: 2500, level: 12 },
    { id: "gold-parquet", name: "Gilded parquet", price: 5000, level: 16 },
  ],
  wall: [
    { id: "tent", name: "Tent canvas", price: 0 },
    { id: "cabin", name: "Log walls", price: 25 },
    { id: "airstream", name: "Riveted aluminum", price: 30 },
    { id: "lookout", name: "Painted boards", price: 30 },
    { id: "lighthouse", name: "Whitewashed brick", price: 40 },
    { id: "wallpaper", name: "Damask wallpaper", price: 35 },
    { id: "pine", name: "Knotty pine", price: 30 },
    { id: "shiplap", name: "White shiplap", price: 30 },
    { id: "stone", name: "Fieldstone", price: 40 },
    { id: "corkboard", name: "Evidence corkboard", price: 40 },
    { id: "wood-panel", name: "Wood paneling", price: 25 },
    { id: "map", name: "Map wallpaper", price: 40 },
    { id: "birch", name: "Birch bark", price: 35 },
    { id: "forest", name: "Forest mural", price: 50 },
    { id: "tin", name: "Pressed tin", price: 45 },
    // Luxury walls.
    { id: "velvet", name: "Crimson velvet", price: 2500, level: 12 },
    { id: "gold-leaf", name: "Gold leaf", price: 6000, level: 18 },
  ],
};
export const finishById = (kind: FinishKind, id: string) => FINISHES[kind].find((f) => f.id === id);
/** Tints laid over a wall or floor (a soft color wash). */
export const TINTS: { id: string; name: string; color: string }[] = [
  { id: "none", name: "Natural", color: "transparent" },
  { id: "rust", name: "Rust", color: "#b5482f" },
  { id: "forest", name: "Forest", color: "#2f6b3e" },
  { id: "lake", name: "Lake", color: "#2f5f8f" },
  { id: "gold", name: "Gold", color: "#c99a2e" },
  { id: "plum", name: "Plum", color: "#6b3a6b" },
  { id: "teal", name: "Teal", color: "#2a7a76" },
  { id: "rose", name: "Rose", color: "#b86a7a" },
  { id: "slate", name: "Slate", color: "#4a5560" },
  { id: "cream", name: "Cream", color: "#efe2c2" },
];
export type Finish = { floor: string; wall: string; floorTint: string; wallTint: string };
/** The room's finish (saved with its layout), defaulting to the station look's own. */
export function readFinish(raw: unknown, station: string): Finish {
  const r = (typeof raw === "string" ? JSON.parse(raw) : raw) as { finish?: Partial<Finish> } | null;
  const f = r?.finish ?? {};
  const pick = (kind: FinishKind, id: unknown) => (typeof id === "string" && finishById(kind, id) ? id : finishById(kind, station) ? station : "tent");
  const tint = (id: unknown) => (typeof id === "string" && TINTS.some((t) => t.id === id) ? id : "none");
  return { floor: pick("floor", f.floor), wall: pick("wall", f.wall), floorTint: tint(f.floorTint), wallTint: tint(f.wallTint) };
}

// --- How much furniture a home holds (bought pieces; trophies and station pieces don't count).
// More than that waits in a storage unit (Ridgeway Self-Storage), billed every two weeks.
export const HOME_HOLDS: Record<string, number> = { tent: 8, cabin: 14, airstream: 12, lookout: 16, lighthouse: 22 };
export const homeHolds = (station: string | null | undefined) => HOME_HOLDS[station ?? "tent"] ?? 8;
/** Counts toward what a home holds. */
export const takesRoom = (id: string) => Boolean(decorById.get(id)) && !decorById.get(id)!.how;
export const STORAGE_DAYS = 14;
/** Sold back: half what it cost. */
export const resaleOf = (id: string) => Math.floor((decorById.get(id)?.price ?? 0) / 2);
/**
 * The storage unit's fee, per piece per two weeks. "Rates indexed to an undisclosed commodity."
 * (It's the pet shop's price of a raccoon that day.)
 */
export const storageFeePer = (day: number) => Math.max(1, Math.round(petShopPrice("raccoon", null, day) / 20));
