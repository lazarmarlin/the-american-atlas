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

export type DecorSlot = "wall" | "floor" | "desk";
export const SLOTS: Record<DecorSlot, number> = { wall: 2, floor: 2, desk: 1 };

export type Decor = { id: string; name: string; emoji: string; slot: DecorSlot; price: number; comfort: number };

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
];
export const decorById = new Map(DECOR.map((d) => [d.id, d]));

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

/** How much stronger a comfortable station makes your pet's boost: 1x to 1.5x (at 10 comfort). */
export const comfortX = (comfort: number) => 1 + Math.min(10, comfort) * 0.05;

// --- Pets

export type Species = "hound" | "cat" | "raven" | "owl" | "ferret";
export type PetKind = { id: Species; name: string; emoji: string; price: number; boost: string; tall: number };

export const PETS: Record<Species, PetKind> = {
  hound: { id: "hound", name: "Bloodhound", emoji: "🐕", price: 60, boost: "Nose for it: finds specimen jars more often.", tall: 0.6 },
  cat: { id: "cat", name: "Barn cat", emoji: "🐈", price: 50, boost: "Night eyes: a better chance at a clear photo after dark.", tall: 0.3 },
  raven: { id: "raven", name: "Raven", emoji: "🐦‍⬛", price: 70, boost: "Weather-wise: gear breaks less, especially in bad weather.", tall: 0.35 },
  owl: { id: "owl", name: "Barn owl", emoji: "🦉", price: 90, boost: "Night ears: more on your night recordings.", tall: 0.4 },
  ferret: { id: "ferret", name: "Ferret", emoji: "🦦", price: 80, boost: "Charmer: buyers pay you a little more.", tall: 0.25 },
};
export const SPECIES = Object.keys(PETS) as Species[];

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

export const ACCESSORIES: { id: string; name: string; emoji: string; price: number }[] = [
  { id: "none", name: "None", emoji: "", price: 0 },
  { id: "bandana", name: "Red bandana", emoji: "🧣", price: 10 },
  { id: "collar", name: "Collar and tag", emoji: "🏷️", price: 12 },
  { id: "badge", name: "Bureau badge", emoji: "🎖️", price: 20 },
  { id: "goggles", name: "Aviator goggles", emoji: "🥽", price: 25 },
  { id: "tophat", name: "Tiny top hat", emoji: "🎩", price: 35 },
];

/** A coat or accessory's bag item ("petcoat:gold", "petacc:tophat"). The free ones need none. */
export const styleItem = (kind: "coat" | "acc", id: string) => `${kind === "coat" ? "petcoat" : "petacc"}:${id}`;

/** Treats: a day of boost. */
export const TREAT_PRICE = 2;
export const FED_MS = 24 * 3_600_000;

export type Pet = { id: string; species: Species; name: string; coat: string; accessory: string; fedAt: number; active: boolean };

/** A pet's boost strength now: 0 (hungry) or 1x-1.5x (fed, by your station's comfort). */
export const petStrength = (pet: Pick<Pet, "fedAt"> | null | undefined, comfort: number, now = Date.now()) =>
  pet && now - pet.fedAt < FED_MS ? comfortX(comfort) : 0;

// The boosts, by strength s (0 off, 1 to 1.5):
/** Bloodhound: specimen jars found this much more often. */
export const houndX = (s: number) => 1 + 0.5 * s;
/** Barn cat: clear photos at night this much more often. */
export const catX = (s: number) => 1 + 0.3 * s;
/** Raven: gear breaks this much as often (fewer). */
export const ravenX = (s: number) => 1 - 0.35 * Math.min(1.5, s);
/** Barn owl: a night recording picks up something nearby this often when nothing's at the spot. */
export const owlChance = (s: number) => 0.3 + 0.25 * s;
/** Ferret: buyers pay this much more. */
export const ferretX = (s: number) => 1 + 0.06 * s;
