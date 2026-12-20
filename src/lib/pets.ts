/**
 * Pets and the station room, on the server (what they are and do: station.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { marketDay } from "@/lib/photo-market";
import { FINISHES, finishById, readFinish, homeHolds, takesRoom, resaleOf, storageFeePer, STORAGE_DAYS, type Finish, autoPlace, DECOR, PET_FURNITURE_COMFORT, petFurnitureOut, setsOut, type SetId, layoutComfort, layoutToRoom, placedIds, readLayout, roomSize, type Layout } from "@/lib/station";
import { giftFor, GIFT_FED_MS, GIFT_KEEP_DAYS, peekAt, peekSlot, PEEK_PAY, PEEK_PAY_NEW, type Gift } from "@/lib/room-life";
import { researchBoosts, type NodeId } from "@/lib/research";
import { BOND_FEED, BOND_HUNT, BOND_PLAY, BOND_START, bondNow, moodOf, pairExtras, PLAY_MS, RARE_ODDS, VARIANTS, variantById } from "@/lib/station";
import { ACCESSORIES, BREEDS, breedOf, COATS, styleItem, wearing, petShopPrice, randomPet, DELIVERY_CHANCE, DELIVERY_PETS, DELIVERY_NAMES, deliveryHow, deliverySystem, strayAt, decorById, FED_MS, PETS, SLOTS, TREAT_PRICE, petStrength, type DecorSlot, type Pet, type Room, type Species } from "@/lib/station";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function openSql() {
  // Live content (content.ts) first: trophies from live stories, accounts added since this build.
  await (await import("@/lib/content.server")).ensureLive();
  const { getSql } = await import("@/lib/db");
  return getSql();
}

const PET_RE = /^pt-[0-9a-f-]{36}$/;
const ms = (v: unknown) => (v == null ? 0 : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const ledgerId = () => `hl-${crypto.randomUUID()}`;
const cleanName = (v: unknown) =>
  String(v ?? "")
    .replace(/[^\p{L}\p{N} .'-]/gu, "")
    .trim()
    .slice(0, 24);

async function ensureWallet(sql: Sql, userId: string) {
  await sql`insert into hunt_wallet (user_id, cash, film) values (${userId}, 0, 36) on conflict (user_id) do nothing`;
}

type PetRow = { id: string; species: string; breed: string | null; name: string; coat: string; accessory: string; fed_at: unknown; active: boolean; xp: number; listed: boolean; bond?: number; played_at?: unknown; variant?: string | null; quirk?: string | null };
const toPet = (r: PetRow): Pet => ({
  id: r.id,
  species: r.species as Species,
  breed: breedOf(r.species as Species, r.breed)?.id ?? null,
  name: r.name,
  coat: r.coat,
  accessory: r.accessory,
  fedAt: ms(r.fed_at),
  active: Boolean(r.active),
  xp: Number(r.xp ?? 0),
  listed: Boolean(r.listed),
  // The bond as of now: it slips while they're left alone (station.ts bondNow).
  bond: bondNow(Number(r.bond ?? BOND_START), Math.max(ms(r.fed_at), ms(r.played_at))),
  playedAt: ms(r.played_at),
  variant: r.variant && variantById.has(r.variant) ? r.variant : null,
  quirk: r.quirk ?? null,
});

/** Some attention for a pet: settle the bond as of now, then add to it. */
async function bondUp(sql: Sql, userId: string, id: string, by: number, play = false) {
  const r = (await sql<PetRow>`select id, species, breed, name, coat, accessory, fed_at, active, xp, listed, bond, played_at, variant, quirk from hunt_pets where id = ${id} and user_id = ${userId}`)[0];
  if (!r) return;
  const next = Math.min(100, (toPet(r).bond ?? BOND_START) + by);
  if (play) await sql`update hunt_pets set bond = ${next}, played_at = now() where id = ${id} and user_id = ${userId}`;
  else await sql`update hunt_pets set bond = ${next} where id = ${id} and user_id = ${userId}`;
}

export type Den = { pets: Pet[]; room: Room; /** Where everything is (the isometric room), and the station look that sets its size. */ layout: Layout; station: string; comfort: number; owned: string[]; cash: number;
  /** Walls and floor (and their tints), and the finishes you can use. */
  finish: Finish;
  finishes: string[];
  /** Furniture at the storage unit (not usable at home), how much home holds and how much is there. */
  unit: string[];
  holds: number;
  atHome: number;
  /** The storage unit's bill: per piece, when it's next due, and whether it's overdue. */
  bill: { per: number; next: number | null; overdue: boolean }; /** Coats and accessories you own, and how many ("petcoat:gold": 1…). */ styles: Record<string, number>;
  /** Your own den only: gifts your pets left that you haven't picked up, feathers in the jar, and the kinds you've seen at the window. */
  gifts?: { petId: string; pet: string; species: string; day: number; gift: Gift }[];
  /** What you've learned (research.ts), and the kit that changes what some of it does. */
  research: NodeId[];
  researchKit: { tripod: boolean; nightWatch: boolean };
  feathers?: number;
  peeked?: string[] };

async function denFor(sql: Sql, userId: string): Promise<Den> {
  await ensureWallet(sql, userId);
  const [pets, w, bag] = await Promise.all([
    sql<PetRow>`select id, species, breed, name, coat, accessory, fed_at, active, xp, listed, bond, played_at, variant, quirk from hunt_pets where user_id = ${userId} order by adopted_at`,
    sql<{ room: unknown; cash: number; station: string | null }>`select room, cash, station from hunt_wallet where user_id = ${userId}`,
    sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and (item like 'decor:%' or item like 'petcoat:%' or item like 'petacc:%' or item like 'finish:%' or item like 'station:%') and n > 0`,
  ]);
  const [unitRows, billRows, learned, tripod] = await Promise.all([
    sql<{ decor: string }>`select decor from hunt_storage where user_id = ${userId}`.catch(() => []),
    sql<{ next_due: unknown; overdue: boolean }>`select next_due, overdue from hunt_storage_bill where user_id = ${userId}`.catch(() => []),
    sql<{ node: string }>`select node from hunt_research where user_id = ${userId}`.catch(() => []),
    sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = 'kit:tripod' and n > 0`.catch(() => []),
  ]);
  const station = w[0]?.station ?? "tent";
  const unit = unitRows.map((r) => r.decor);
  const raw = w[0]?.room ?? null;
  const layout0 = readLayout(raw, station);
  // What's at the storage unit isn't in the room.
  const layout = { floor: layout0.floor.filter((f) => !unit.includes(f.id)), wall: layout0.wall.filter((x) => !unit.includes(x.id)) };
  const owned = bag.filter((b) => b.item.startsWith("decor:")).map((b) => b.item.slice(6));
  const looks = ["tent", ...bag.filter((b) => b.item.startsWith("station:")).map((b) => b.item.slice(8))];
  const finishes = (["floor", "wall"] as const).flatMap((k) => FINISHES[k].filter((f) => !f.price || looks.includes(f.id) || bag.some((b) => b.item === `finish:${k}:${f.id}`)).map((f) => `${k}:${f.id}`));
  const due = billRows[0]?.next_due;
  return {
    pets: pets.map(toPet),
    room: layoutToRoom(layout),
    layout,
    station,
    comfort: layoutComfort(layout),
    owned,
    styles: Object.fromEntries(bag.filter((b) => b.item.startsWith("petcoat:") || b.item.startsWith("petacc:")).map((b) => [b.item, Number(b.n)])),
    cash: Number(w[0]?.cash ?? 0),
    finish: readFinish(raw, station),
    finishes,
    unit,
    holds: homeHolds(station),
    atHome: owned.filter((id) => takesRoom(id) && !unit.includes(id)).length,
    bill: { per: storageFeePer(marketDay()), next: due ? new Date(due instanceof Date ? due : String(due)).getTime() : null, overdue: Boolean(billRows[0]?.overdue) },
    research: learned.map((r) => r.node as NodeId),
    researchKit: { tripod: Boolean(tripod[0]), nightWatch: setsOut(layout).includes("night") },
  };
}

/** The pet that came along, and how strong its boost is (0: hungry, or none). For the server's own checks. */
export async function petBoost(sql: Sql, userId: string): Promise<{ species: Species | null; breed: string | null; quirk: string | null; strength: number; extra: Partial<Record<Species, number>>; research: Partial<Record<Species, number>> }> {
  const den = await denFor(sql, userId).catch(() => null);
  const pet = den?.pets.find((p) => p.active) ?? null;
  // Its own furniture in the room (a scratching post for a cat…) counts as a little more comfort.
  const comfort = pet && den ? den.comfort + (petFurnitureOut(den.layout, pet.species) ? PET_FURNITURE_COMFORT : 0) : 0;
  // Pairs at home add their knacks, whichever pet's along.
  return {
    species: pet?.species ?? null,
    breed: pet?.breed ?? null,
    quirk: pet?.quirk ?? null,
    strength: pet ? petStrength(pet, comfort) : 0,
    extra: den ? pairExtras(den.pets) : {},
    // Research: the stronger of it and your pet, kind by kind (research.ts).
    research: den ? researchBoosts(den.research, den.researchKit) : {},
  };
}

/** The sets that are all out in your room (their bonuses are on). For the server's own checks. */
export async function roomSets(sql: Sql, userId: string): Promise<SetId[]> {
  const den = await denFor(sql, userId).catch(() => null);
  return den ? setsOut(den.layout) : [];
}

/**
 * Trophies you've earned and the pieces that come with your station looks: given (once) and put
 * out in the room where they fit.
 */
async function grantEarned(sql: Sql, userId: string) {
  const { CREATURES } = await import("@/lib/cryptids");
  const legends = CREATURES.filter((c) => c.tier === "legendary").map((c) => c.id);
  const [have, legend, graded, cases, earned] = await Promise.all([
    sql<{ item: string }>`select item from cryptid_bag where user_id = ${userId} and (item like 'decor:%' or item like 'station:%') and n > 0`,
    sql<{ ok: number }>`select 1 as ok from cryptid_specimens where user_id = ${userId} and not test and kind = any(${legends}) limit 1`,
    sql<{ ok: number }>`select 1 as ok from cryptid_photos where user_id = ${userId} and grade >= 8 limit 1`,
    sql<{ ok: number }>`select 1 as ok from case_files where user_id = ${userId} limit 1`,
    sql<{ total: number }>`select coalesce(sum(amount), 0)::int as total from hunt_ledger where user_id = ${userId} and amount > 0`,
  ]);
  const items = new Set(have.map((h) => h.item));
  const looks = new Set(["tent", ...[...items].filter((i) => i.startsWith("station:")).map((i) => i.slice(8))]);
  const due: string[] = [];
  for (const d of DECOR) {
    if (!d.how || items.has(`decor:${d.id}`)) continue;
    const ok =
      d.how === "fixture"
        ? true
        : d.how === "station"
        ? looks.has(d.earn ?? "")
        : d.id === "legend-cast"
          ? Boolean(legend[0])
          : d.id === "graded-frame"
            ? Boolean(graded[0])
            : d.id === "case-plaque"
              ? Boolean(cases[0])
              : d.id === "chip-bobblehead"
                ? Number(earned[0]?.total ?? 0) >= 1000
                : false;
    if (ok) due.push(d.id);
  }
  if (!due.length) return;
  for (const id of due) await sql`insert into cryptid_bag (user_id, item, n) values (${userId}, ${`decor:${id}`}, 1) on conflict (user_id, item) do update set n = 1`;
  const den = await denFor(sql, userId);
  let layout = den.layout;
  for (const id of due) layout = autoPlace(layout, id, roomSize(den.station));
  await saveLayout(sql, userId, layout);
}

/** Give an earned trophy (a Bureau contract's) and set it out in the room. Trophies never take a furniture spot. */
export async function giveTrophy(sql: Sql, userId: string, id: string): Promise<"room" | "had"> {
  const had = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = ${`decor:${id}`} and n > 0`;
  if (had[0]) return "had";
  await sql`insert into cryptid_bag (user_id, item, n) values (${userId}, ${`decor:${id}`}, 1) on conflict (user_id, item) do update set n = 1`;
  const den = await denFor(sql, userId);
  await saveLayout(sql, userId, autoPlace(den.layout, id, roomSize(den.station)));
  return "room";
}

export const myDen = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await openSql();
    await grantEarned(sql, context.userId).catch(() => {});
    await settleStorage(sql, context.userId).catch(() => {});
    const den = await denFor(sql, context.userId);
    return { ...den, ...(await roomLife(sql, context.userId, den.pets).catch(() => ({}))) };
  });

/** Work out overnight gifts (for the last few mornings) and what's waiting, plus feathers and window kinds. */
async function roomLife(sql: Sql, userId: string, pets: Pet[]) {
  const now = Date.now();
  const today = marketDay(now);
  const adopted = await sql<{ id: string; adopted_at: unknown }>`select id, adopted_at from hunt_pets where user_id = ${userId}`;
  const since = new Map(adopted.map((a) => [a.id, ms(a.adopted_at)]));
  for (let day = today - GIFT_KEEP_DAYS + 1; day <= today; day++) {
    // Morning: 6 AM Eastern. A pet fed the evening before (within a day and a half) brings something.
    const morning = day * 86_400_000 + 5 * 3_600_000 + 6 * 3_600_000;
    if (now < morning) continue;
    for (const p of pets) {
      // A sulking pet brings you nothing.
      if (p.listed || moodOf(p.bond).id === "sulking" || (since.get(p.id) ?? now) > morning - 12 * 3_600_000) continue;
      if (!p.fedAt || p.fedAt > morning || morning - p.fedAt > GIFT_FED_MS) continue;
      const gift = giftFor(p.id, p.species, day);
      if (gift) await sql`insert into hunt_pet_gifts (user_id, pet_id, day, gift) values (${userId}, ${p.id}, ${day}, ${JSON.stringify(gift)}::jsonb) on conflict do nothing`;
    }
  }
  const [waiting, feather, seen] = await Promise.all([
    sql<{ pet_id: string; day: number; gift: unknown }>`select pet_id, day, gift from hunt_pet_gifts where user_id = ${userId} and taken_at is null and day > ${today - GIFT_KEEP_DAYS} order by day, pet_id`,
    sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = 'feather'`,
    sql<{ kind: string }>`select distinct kind from hunt_peeks where user_id = ${userId}`,
  ]);
  const byId = new Map(pets.map((p) => [p.id, p]));
  return {
    gifts: waiting
      .filter((w) => byId.has(w.pet_id))
      .map((w) => ({ petId: w.pet_id, pet: byId.get(w.pet_id)!.name, species: byId.get(w.pet_id)!.species, day: Number(w.day), gift: (typeof w.gift === "string" ? JSON.parse(w.gift) : w.gift) as Gift })),
    feathers: Number(feather[0]?.n ?? 0),
    peeked: seen.map((r) => r.kind),
  };
}

/** Pick up what your pets left: ingredients to the bag (up to the usual cap), feathers to the jar, keepsakes to the room. */
export const takeGifts = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await openSql();
    const { INGREDIENT_CAP } = await import("@/lib/hunt-recipes");
    const today = marketDay();
    const rows = await sql<{ pet_id: string; day: number; gift: unknown }>`
      update hunt_pet_gifts set taken_at = now() where user_id = ${context.userId} and taken_at is null and day > ${today - GIFT_KEEP_DAYS} returning pet_id, day, gift
    `;
    const got: string[] = [];
    let full = 0;
    for (const r of rows) {
      const g = (typeof r.gift === "string" ? JSON.parse(r.gift) : r.gift) as Gift;
      if (g.kind === "ing") {
        const put = await sql<{ n: number }>`
          insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${`ing:${g.ing}`}, 1)
          on conflict (user_id, item) do update set n = cryptid_bag.n + 1 where cryptid_bag.n < ${INGREDIENT_CAP} returning n
        `;
        if (put[0]) got.push(`ing:${g.ing}`);
        else full++;
      } else if (g.kind === "feather") {
        await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, 'feather', 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
        await giveTrophy(sql, context.userId, "feather-jar");
        got.push("feather");
      } else {
        // A keepsake you have already: it's a feather instead.
        const had = await giveTrophy(sql, context.userId, g.id);
        if (had === "had") await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, 'feather', 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
        got.push(had === "had" ? "feather" : `decor:${g.id}`);
      }
    }
    return { got, full };
  });

/** Photograph what's peeking in your window (this slot or the one just before). */
export const snapPeek = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { slot: number; kind: string; dev?: boolean }) => {
    if (!Number.isInteger(d?.slot) || typeof d?.kind !== "string") throw new Error("Bad photo.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const now = peekSlot();
    // (Browser tests run the page on a made-up clock.)
    const testing = import.meta.env.DEV && data.dev;
    if (!testing && data.slot !== now && data.slot !== now - 1) throw new Error("It's gone. Keep an eye on the window.");
    const who = peekAt(data.slot);
    if (!who || who.id !== data.kind) throw new Error("Nothing there but the dark.");
    const sql = await openSql();
    const seen = await sql<{ n: number }>`select count(*)::int as n from hunt_peeks where user_id = ${context.userId} and kind = ${who.id}`;
    const fresh = Number(seen[0]?.n ?? 0) === 0;
    const ins = await sql<{ slot: number }>`insert into hunt_peeks (user_id, slot, kind) values (${context.userId}, ${data.slot}, ${who.id}) on conflict do nothing returning slot`;
    if (!ins[0]) throw new Error("You got that one already.");
    const amount = fresh ? PEEK_PAY_NEW : PEEK_PAY;
    await ensureWallet(sql, context.userId);
    await sql`
      with paid as (update hunt_wallet set cash = cash + ${amount} where user_id = ${context.userId} returning cash)
      insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${amount}, 'window', ${who.id} from paid
    `;
    return { kind: who.id, name: who.name, pay: amount, fresh };
  });

/** A friend's station room and pet (for visiting). */
export const friendDen = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { friendId?: unknown } | null)?.friendId ?? "");
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("Unknown friend");
    return id;
  })
  .handler(async ({ context, data: friendId }): Promise<{ room: Room; layout: Layout; station: string; comfort: number; pet: Pet | null; pets: Pet[] }> => {
    const sql = await openSql();
    const ok = await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${context.userId} and friend_id = ${friendId}`;
    if (!ok[0]) throw new Error("Unknown friend");
    const den = await denFor(sql, friendId);
    return { room: den.room, layout: den.layout, station: den.station, comfort: den.comfort, pet: den.pets.find((p) => p.active) ?? null, pets: den.pets.filter((p) => !p.listed) };
  });

async function pay(sql: Sql, userId: string, amount: number, reason: string, ref: string) {
  const rows = await sql<{ cash: number }>`
    with paid as (update hunt_wallet set cash = cash - ${amount} where user_id = ${userId} and cash >= ${amount} returning cash),
    led as (insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${userId}, ${-amount}, ${reason}, ${ref} from paid)
    select cash from paid
  `;
  if (!rows[0]) throw new Error("Not enough Bounty Bucks for that.");
}

/** Adopt a pet (it comes along on hunts if it's your first). */
export const adoptPet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const species = String(row.species ?? "") as Species;
    if (!PETS[species]) throw new Error("Unknown pet");
    const breeds = BREEDS[species];
    const breed = breeds ? (breeds.find((b) => b.id === row.breed) ?? breeds[0]!) : null;
    return { species, breed: breed?.id ?? null, name: cleanName(row.name) || breed?.name || PETS[species].name };
  })
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    await ensureWallet(sql, context.userId);
    const have = await sql<{ n: number }>`select count(*)::int as n from hunt_pets where user_id = ${context.userId}`;
    if (Number(have[0]?.n ?? 0) >= 6) throw new Error("Your station's full of pets already.");
    const { marketDay } = await import("@/lib/photo-market");
    await pay(sql, context.userId, petShopPrice(data.species, data.breed, marketDay()), "pet", data.breed ?? data.species);
    const first = Number(have[0]?.n ?? 0) === 0;
    // A new pet comes fed.
    await sql`insert into hunt_pets (id, user_id, species, breed, name, fed_at, active) values (${`pt-${crypto.randomUUID()}`}, ${context.userId}, ${data.species}, ${data.breed}, ${data.name}, now(), ${first})`;
    return denFor(sql, context.userId);
  });

/** Name, coat and accessory. */
export const customizePet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!PET_RE.test(id)) throw new Error("Unknown pet");
    const coat = String(row.coat ?? "natural");
    const accessory = String(row.accessory ?? "none");
    return { id, name: cleanName(row.name), coat: COATS.some((c) => c.id === coat) ? coat : "natural", accessory: ACCESSORIES.some((a) => a.id === accessory) ? accessory : "none" };
  })
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    // Each one worn is one you own: count the others wearing it, plus this one.
    const others = den.pets.filter((p) => p.id !== data.id);
    const has = (kind: "coat" | "acc", id: string) =>
      (kind === "coat" ? COATS : ACCESSORIES).find((x) => x.id === id)?.price === 0 || (den.styles[styleItem(kind, id)] ?? 0) > wearing(others, styleItem(kind, id));
    if (!has("coat", data.coat)) throw new Error("You need that coat from the market (Money › Shops › Pets).");
    if (!has("acc", data.accessory)) throw new Error("You need that accessory from the market (Money › Shops › Pets).");
    await sql`
      update hunt_pets set name = coalesce(nullif(${data.name}, ''), name), coat = ${data.coat}, accessory = ${data.accessory}
      where id = ${data.id} and user_id = ${context.userId}
    `;
    return denFor(sql, context.userId);
  });

/** Treats: a day of boost. */
export const feedPet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!PET_RE.test(id)) throw new Error("Unknown pet");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Den> => {
    const sql = await openSql();
    const pet = await sql<{ fed_at: unknown; listed: boolean }>`select fed_at, listed from hunt_pets where id = ${id} and user_id = ${context.userId}`;
    if (!pet[0]) throw new Error("Unknown pet");
    if (pet[0].listed) throw new Error("It's up for sale on the friends market.");
    if (Date.now() - ms(pet[0].fed_at) < FED_MS / 2) throw new Error("It's not hungry yet.");
    await pay(sql, context.userId, TREAT_PRICE, "treats", id);
    // Treats: a little closer (settled before fed_at moves, so the slip is counted first).
    await bondUp(sql, context.userId, id, BOND_FEED);
    await sql`update hunt_pets set fed_at = now() where id = ${id} and user_id = ${context.userId}`;
    return denFor(sql, context.userId);
  });

/** Play with a pet (in your room): closer each time, once every PLAY_MS. */
export const playPet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!PET_RE.test(id)) throw new Error("Unknown pet");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Den> => {
    const sql = await openSql();
    const pet = await sql<{ played_at: unknown; listed: boolean }>`select played_at, listed from hunt_pets where id = ${id} and user_id = ${context.userId}`;
    if (!pet[0]) throw new Error("Unknown pet");
    if (pet[0].listed) throw new Error("It's up for sale on the friends market.");
    const wait = ms(pet[0].played_at) + PLAY_MS - Date.now();
    if (wait > 0) throw new Error(`It's worn out. Play again in ${Math.ceil(wait / 3_600_000)} hour${Math.ceil(wait / 3_600_000) === 1 ? "" : "s"}.`);
    await bondUp(sql, context.userId, id, BOND_PLAY, true);
    return denFor(sql, context.userId);
  });

/** Which pet comes along on hunts. */
export const bringPet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!PET_RE.test(id)) throw new Error("Unknown pet");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Den> => {
    const sql = await openSql();
    const listed = await sql<{ ok: boolean }>`select true as ok from hunt_pets where id = ${id} and user_id = ${context.userId} and listed`;
    if (listed[0]) throw new Error("It's up for sale on the friends market.");
    await sql`update hunt_pets set active = (id = ${id}) where user_id = ${context.userId}`;
    return denFor(sql, context.userId);
  });

/** Buy a piece of furniture or decoration. */
export const buyDecor = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    const d = decorById.get(id);
    if (!d) throw new Error("They don't sell that.");
    if (d.how === "trophy") throw new Error(`That one's earned, not bought: ${d.earn}`);
    if (d.how === "station") throw new Error("That one comes with its station look.");
    if (d.how === "fixture") throw new Error("Every station has one already.");
    if (d.only === "squatch") throw new Error("That one's only on Squatchslist.");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (den.owned.includes(id)) throw new Error("You have one already.");
    const need = decorById.get(id)!.level ?? 0;
    if (need && (await (await import("@/lib/hunt")).userLevel(sql, context.userId)).level < need) throw new Error(`That's for hunters at level ${need} and up.`);
    await pay(sql, context.userId, decorById.get(id)!.price, "decor", id);
    await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${`decor:${id}`}, 1) on conflict (user_id, item) do update set n = 1`;
    // Home's full: it goes to the storage unit. Else into the first spot it fits.
    if (takesRoom(id) && den.atHome >= den.holds) {
      await sql`insert into hunt_storage (user_id, decor) values (${context.userId}, ${id}) on conflict do nothing`;
      await startBill(sql, context.userId);
    } else await saveLayout(sql, context.userId, autoPlace(den.layout, id, roomSize(den.station)));
    return denFor(sql, context.userId);
  });

/**
 * A piece from Squatchslist (squatch-desk.ts pickups): into your room, or the storage unit if home's
 * full. False if you already have one.
 */
export async function giveDecor(sql: Sql, userId: string, id: string): Promise<boolean> {
  if (!decorById.get(id)) return false;
  const den = await denFor(sql, userId);
  if (den.owned.includes(id)) return false;
  await sql`insert into cryptid_bag (user_id, item, n) values (${userId}, ${`decor:${id}`}, 1) on conflict (user_id, item) do update set n = 1`;
  if (takesRoom(id) && den.atHome >= den.holds) {
    await sql`insert into hunt_storage (user_id, decor) values (${userId}, ${id}) on conflict do nothing`;
    await startBill(sql, userId);
  } else await saveLayout(sql, userId, autoPlace(den.layout, id, roomSize(den.station)));
  return true;
}

/** A pet from Squatchslist (squatch-desk.ts pickups), with its quirk and look. False if your station's full. */
export async function giveSquatchPet(sql: Sql, userId: string, pet: { species: Species; breed: string | null; name: string; variant: string | null; quirk: string }): Promise<boolean> {
  await ensureWallet(sql, userId);
  const have = Number((await sql<{ n: number }>`select count(*)::int as n from hunt_pets where user_id = ${userId}`)[0]?.n ?? 0);
  if (have >= 6) return false;
  await sql`insert into hunt_pets (id, user_id, species, breed, name, fed_at, active, origin, variant, quirk)
    values (${`pt-${crypto.randomUUID()}`}, ${userId}, ${pet.species}, ${pet.breed}, ${pet.name}, now(), ${have === 0}, 'squatchslist', ${pet.variant}, ${pet.quirk})`;
  return true;
}

/** Put something you own in a slot (or clear it with null). */
export const placeDecor = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const slot = String(row.slot ?? "") as DecorSlot;
    const index = Math.floor(Number(row.index));
    if (!(slot in SLOTS) || !(index >= 0 && index < SLOTS[slot])) throw new Error("Unknown spot");
    const id = row.id == null ? null : String(row.id);
    if (id && decorById.get(id)?.slot !== slot) throw new Error("That doesn't go there.");
    return { slot, index, id };
  })
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (data.id && !den.owned.includes(data.id)) throw new Error("Buy it first.");
    // Older versions of the app: taking a slot's thing out, or putting a thing in (wherever it fits).
    const was = den.room[data.slot][data.index];
    let layout = den.layout;
    if (was) layout = { floor: layout.floor.filter((f) => f.id !== was), wall: layout.wall.filter((w) => w.id !== was) };
    if (data.id) layout = autoPlace(layout, data.id, roomSize(den.station));
    await saveLayout(sql, context.userId, layout);
    return denFor(sql, context.userId);
  });

async function saveLayout(sql: Sql, userId: string, layout: Layout, finish?: Finish) {
  // Keep the walls and floor unless new ones come with it.
  await sql`
    update hunt_wallet set room = ${JSON.stringify({ v: 2, ...layout, ...(finish ? { finish } : {}) })}::jsonb
      || case when ${!finish} and room is not null and room ? 'finish' then jsonb_build_object('finish', room->'finish') else '{}'::jsonb end
    where user_id = ${userId}
  `;
}

/** Save the room as you've arranged it: everything placed must be yours and fit. */
export const arrangeRoom = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const floor = Array.isArray(row.floor) ? row.floor.slice(0, 40) : [];
    const wall = Array.isArray(row.wall) ? row.wall.slice(0, 40) : [];
    return { floor, wall, finish: row.finish && typeof row.finish === "object" ? row.finish : null };
  })
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    const layout = readLayout({ v: 2, floor: data.floor, wall: data.wall }, den.station);
    if (layout.floor.length !== data.floor.length || layout.wall.length !== data.wall.length) throw new Error("Something's in the way, or off the edge of the room. Move it and try again.");
    const notMine = placedIds(layout).find((id) => !den.owned.includes(id) || den.unit.includes(id));
    if (notMine) throw new Error(den.owned.includes(notMine) ? `The ${decorById.get(notMine)?.name.toLowerCase()} is at the storage unit. Bring it home first.` : `You don't own the ${decorById.get(notMine)?.name.toLowerCase() ?? "thing"} yet.`);
    let finish: Finish | undefined;
    if (data.finish) {
      finish = readFinish({ finish: data.finish }, den.station);
      if (!den.finishes.includes(`floor:${finish.floor}`) || !den.finishes.includes(`wall:${finish.wall}`)) throw new Error("Buy that floor or wall first.");
    }
    await saveLayout(sql, context.userId, layout, finish);
    return denFor(sql, context.userId);
  });

/** Buy a floor or wall finish (once). */
export const buyFinish = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const kind = row.kind === "wall" ? "wall" : "floor";
    const f = finishById(kind, String(row.id ?? ""));
    if (!f || !f.price) throw new Error("They don't sell that.");
    return { kind, id: f.id, price: f.price, level: f.level ?? 0 } as const;
  })
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    if (data.level && (await (await import("@/lib/hunt")).userLevel(sql, context.userId)).level < data.level) throw new Error(`That's for hunters at level ${data.level} and up.`);
    const item = `finish:${data.kind}:${data.id}`;
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${data.price}
        where user_id = ${context.userId} and cash >= ${data.price}
          and not exists (select 1 from cryptid_bag where user_id = ${context.userId} and item = ${item} and n > 0)
        returning cash
      ), got as (
        insert into cryptid_bag (user_id, item, n) select ${context.userId}, ${item}, 1 from paid on conflict (user_id, item) do update set n = 1
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${-data.price}, 'finish', ${item} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error(`Not enough Bounty Bucks ($${data.price}), or it's yours already.`);
    return denFor(sql, context.userId);
  });

// --- Ridgeway Self-Storage: furniture your home can't hold.

async function startBill(sql: Sql, userId: string) {
  await sql`insert into hunt_storage_bill (user_id, next_due) values (${userId}, now() + make_interval(days => ${STORAGE_DAYS})) on conflict (user_id) do nothing`;
}

/** Bill the storage unit if it's due (lazily, when you look at your station). */
async function settleStorage(sql: Sql, userId: string) {
  const [unit, bill] = await Promise.all([
    sql<{ n: number }>`select count(*)::int as n from hunt_storage where user_id = ${userId}`,
    sql<{ next_due: unknown; overdue: boolean }>`select next_due, overdue from hunt_storage_bill where user_id = ${userId}`,
  ]);
  const pieces = Number(unit[0]?.n ?? 0);
  if (!pieces) {
    await sql`delete from hunt_storage_bill where user_id = ${userId}`;
    return;
  }
  if (!bill[0]) return startBill(sql, userId);
  const due = new Date(bill[0].next_due instanceof Date ? bill[0].next_due : String(bill[0].next_due)).getTime();
  if (bill[0].overdue || due > Date.now()) return;
  await chargeStorage(sql, userId, pieces);
}

async function chargeStorage(sql: Sql, userId: string, pieces: number): Promise<boolean> {
  const fee = storageFeePer(marketDay()) * pieces;
  const rows = await sql<{ cash: number }>`
    with paid as (
      update hunt_wallet set cash = cash - ${fee} where user_id = ${userId} and cash >= ${fee} returning cash
    ), led as (
      insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${userId}, ${-fee}, 'storage-fee', ${`${pieces} pieces`} from paid
    ), billed as (
      update hunt_storage_bill set next_due = now() + make_interval(days => ${STORAGE_DAYS}), overdue = false where user_id = ${userId} and exists (select 1 from paid) returning user_id
    )
    select cash from paid
  `;
  if (!rows[0]) await sql`update hunt_storage_bill set overdue = true where user_id = ${userId}`;
  return Boolean(rows[0]);
}

const readDecor = (input: unknown) => {
  const id = String((input as { id?: unknown })?.id ?? "");
  if (!decorById.has(id)) throw new Error("Unknown furniture");
  return { id };
};

/** Send a piece to the storage unit (frees room at home; billed every two weeks). */
export const toStorage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readDecor)
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (!den.owned.includes(data.id) || !takesRoom(data.id)) throw new Error("That one stays home.");
    await saveLayout(sql, context.userId, { floor: den.layout.floor.filter((f) => f.id !== data.id), wall: den.layout.wall.filter((w) => w.id !== data.id) });
    await sql`insert into hunt_storage (user_id, decor) values (${context.userId}, ${data.id}) on conflict do nothing`;
    await startBill(sql, context.userId);
    return denFor(sql, context.userId);
  });

/** Bring a piece home from the storage unit (if home has room, and the bill's paid). */
export const fromStorage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readDecor)
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (!den.unit.includes(data.id)) throw new Error("That's not at the storage unit.");
    if (den.bill.overdue) throw new Error("Ridgeway Self-Storage has locked your unit until the bill's paid.");
    if (den.atHome >= den.holds) throw new Error(`Your ${den.station} holds ${den.holds} pieces and it's full. Sell or store something first.`);
    await sql`delete from hunt_storage where user_id = ${context.userId} and decor = ${data.id}`;
    const next = await denFor(sql, context.userId);
    await saveLayout(sql, context.userId, autoPlace(next.layout, data.id, roomSize(next.station)));
    await settleStorage(sql, context.userId);
    return denFor(sql, context.userId);
  });

/** Pay an overdue storage bill (unlocks the unit). */
export const payStorage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (!den.unit.length || !den.bill.overdue) throw new Error("Nothing's owed.");
    if (!(await chargeStorage(sql, context.userId, den.unit.length))) throw new Error(`Not enough Bounty Bucks: the bill is $${den.bill.per * den.unit.length}.`);
    return denFor(sql, context.userId);
  });

/** Sell a piece of furniture back for half what it cost (from home or the storage unit). */
export const sellDecor = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readDecor)
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (!den.owned.includes(data.id)) throw new Error("You don't own that.");
    if (!takesRoom(data.id)) throw new Error("Trophies and keepsakes aren't for sale.");
    if (den.unit.includes(data.id) && den.bill.overdue) throw new Error("Ridgeway Self-Storage has locked your unit until the bill's paid.");
    const back = resaleOf(data.id);
    const rows = await sql<{ n: number }>`
      with gone as (
        delete from cryptid_bag where user_id = ${context.userId} and item = ${`decor:${data.id}`} returning n
      ), paid as (
        update hunt_wallet set cash = cash + ${back} where user_id = ${context.userId} and exists (select 1 from gone) returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${back}, 'decor-sell', ${data.id} from gone
      )
      select n from gone
    `;
    if (!rows[0]) throw new Error("You don't own that.");
    await sql`delete from hunt_storage where user_id = ${context.userId} and decor = ${data.id}`;
    await saveLayout(sql, context.userId, { floor: den.layout.floor.filter((f) => f.id !== data.id), wall: den.layout.wall.filter((w) => w.id !== data.id) });
    await settleStorage(sql, context.userId);
    return denFor(sql, context.userId);
  });

/** The pet along (fed, not for sale) earns XP. Returns its new level if it went up. */
export async function petXp(sql: Sql, userId: string, amount: number): Promise<{ name: string; level: number } | null> {
  const { petLevel } = await import("@/lib/station");
  // Shareholders in that kind of pet (DOGS, CATS…) earn it a little more.
  const along = await sql<{ species: string }>`select species from hunt_pets where user_id = ${userId} and active limit 1`.catch(() => []);
  if (along[0]) amount *= (await import("@/lib/exchange")).petXpX(await (await import("@/lib/stocks")).sharesOf(sql, userId), along[0].species);
  const rows = await sql<{ name: string; xp: number }>`
    update hunt_pets set xp = xp + ${Math.round(amount)}, bond = least(100, bond + ${BOND_HUNT})
    where user_id = ${userId} and active and not listed and fed_at > ${new Date(Date.now() - FED_MS)}
    returning name, xp
  `.catch(() => []);
  const r = rows[0];
  if (!r) return null;
  const now = petLevel(Number(r.xp));
  return now > petLevel(Number(r.xp) - Math.round(amount)) ? { name: r.name, level: now } : null;
}

// --- The [Cat] Delivery System, and strays

export type Arrival = { pet: Pet; system: string; how: string } | { full: true; system: string } | null;

/** One stray or delivery in RARE_ODDS is born with a rare look. */
const rareBirth = () => (Math.random() * RARE_ODDS < 1 ? VARIANTS[Math.floor(Math.random() * VARIANTS.length)]!.id : null);

async function newPet(sql: Sql, userId: string, species: Species, breed: string | null, name: string, origin: string): Promise<string | null> {
  const have = await sql<{ n: number; active: number }>`select count(*)::int as n, count(*) filter (where active)::int as active from hunt_pets where user_id = ${userId}`;
  if (Number(have[0]?.n ?? 0) >= 6) return null;
  const id = `pt-${crypto.randomUUID()}`;
  await sql`
    insert into hunt_pets (id, user_id, species, breed, name, fed_at, active, origin, variant)
    values (${id}, ${userId}, ${species}, ${breed}, ${name}, now(), ${Number(have[0]?.active ?? 0) === 0}, ${origin}, ${rareBirth()})
  `;
  return id;
}

/** Once a day, the first time the hunt opens: a very small chance a pet's delivered. */
export const petDelivery = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Arrival> => {
    const sql = await openSql();
    const { marketDay } = await import("@/lib/photo-market");
    const first = await sql<{ day: number }>`
      insert into hunt_deliveries (user_id, day) values (${context.userId}, ${marketDay()}) on conflict do nothing returning day
    `;
    if (!first[0] || Math.random() >= DELIVERY_CHANCE) return null;
    const { species, breed } = randomPet(DELIVERY_PETS, Math.random(), Math.random());
    const system = deliverySystem(species, breed);
    const name = DELIVERY_NAMES[Math.floor(Math.random() * DELIVERY_NAMES.length)]!;
    await ensureWallet(sql, context.userId);
    const id = await newPet(sql, context.userId, species, breed, name, "delivery");
    if (!id) return { full: true, system };
    await sql`update hunt_deliveries set pet_id = ${id} where user_id = ${context.userId} and day = ${marketDay()}`;
    const den = await denFor(sql, context.userId);
    return { pet: den.pets.find((p) => p.id === id)!, system, how: deliveryHow(Math.random()) };
  });

/** Dev only (tests): the Delivery System, now, for sure. */
export const devDelivery = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Arrival> => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const { species, breed } = randomPet(DELIVERY_PETS, Math.random(), Math.random());
    await ensureWallet(sql, context.userId);
    const id = await newPet(sql, context.userId, species, breed, "Parcel", "delivery");
    const system = deliverySystem(species, breed);
    if (!id) return { full: true, system };
    const den = await denFor(sql, context.userId);
    return { pet: den.pets.find((p) => p.id === id)!, system, how: deliveryHow(Math.random()) };
  });

/** A stray hanging around a place to eat: give it a treat and it follows you home. */
export const befriendStray = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const place = String(row.place ?? "");
    const tile = String(row.tile ?? "");
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!/^osm:[nwr]\d{1,14}$/.test(place) || !/^\d{1,5}\/\d{1,5}$/.test(tile) || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown place");
    const accuracy = row.accuracy == null ? null : Number(row.accuracy);
    return { place, tile, lat, lon, accuracy: Number.isFinite(accuracy) ? accuracy : null, mocked: row.mocked === true, name: cleanName(row.name) };
  })
  .handler(async ({ context, data }): Promise<Den & { pet: Pet }> => {
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    const sql = await openSql();
    const { readServerTile } = await import("@/lib/hunt");
    const { feetBetween, windowOf } = await import("@/lib/cryptids");
    const { isIngredient } = await import("@/lib/hunt-supplies");
    const tile = await readServerTile(sql, data.tile);
    const sup = tile?.supplies.find((p) => p[0] === data.place);
    if (!sup || !isIngredient(sup[1])) throw new Error("That place isn't on the map anymore.");
    if (feetBetween(data.lat, data.lon, sup[3], sup[4]) > 150 + Math.min(50, Math.max(0, (data.accuracy ?? 0) * 3.28 - 30))) throw new Error("Get closer: it's shy.");
    const now = Date.now();
    const win = [windowOf(now), windowOf(now) - 1].find((w) => strayAt(sup[0], w));
    if (win == null) throw new Error("It wandered off.");
    const stray = strayAt(sup[0], win)!;
    const claimed = await sql<{ win: number }>`
      insert into hunt_strays (user_id, place_id, win) values (${context.userId}, ${sup[0]}, ${win}) on conflict do nothing returning win
    `;
    if (!claimed[0]) throw new Error("You already took that one home.");
    await ensureWallet(sql, context.userId);
    try {
      await pay(sql, context.userId, TREAT_PRICE, "treats", `stray:${sup[0]}`);
    } catch (e) {
      await sql`delete from hunt_strays where user_id = ${context.userId} and place_id = ${sup[0]} and win = ${win}`;
      throw e;
    }
    const id = await newPet(sql, context.userId, stray.species, stray.breed, data.name || (breedOf(stray.species, stray.breed)?.name ?? PETS[stray.species].name), "stray");
    if (!id) {
      await sql`delete from hunt_strays where user_id = ${context.userId} and place_id = ${sup[0]} and win = ${win}`;
      throw new Error("Your station's full (six pets). It ate the treat anyway.");
    }
    await sql`update hunt_strays set pet_id = ${id} where user_id = ${context.userId} and place_id = ${sup[0]} and win = ${win}`;
    const den = await denFor(sql, context.userId);
    return { ...den, pet: den.pets.find((p) => p.id === id)! };
  });

/** The room's layout, for the chest's space (chest.ts). */
export async function denForChest(sql: Sql, userId: string) {
  return denFor(sql, userId);
}

/** Development only (browser tests): make the storage bill due now. */
export const devStorageDue = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`update hunt_storage_bill set next_due = now() - interval '1 minute' where user_id = ${context.userId}`;
    return { ok: true };
  });

/** Development only (browser tests): leave a gift from your first pet for today. */
export const devGift = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { gift: Gift }) => d)
  .handler(async ({ data, context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const pet = (await sql<{ id: string }>`select id from hunt_pets where user_id = ${context.userId} order by adopted_at limit 1`)[0];
    if (!pet) throw new Error("No pet.");
    await sql`insert into hunt_pet_gifts (user_id, pet_id, day, gift) values (${context.userId}, ${pet.id}, ${marketDay()}, ${JSON.stringify(data.gift)}::jsonb) on conflict (user_id, pet_id, day) do update set gift = excluded.gift, taken_at = null`;
    return { ok: true };
  });

/** Development only (browser tests): set a pet's bond, rare look, or when it was last fed or played with. */
export const devPetState = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { id: string; bond?: number; variant?: string | null; fedHoursAgo?: number; playedHoursAgo?: number | null }) => d)
  .handler(async ({ data, context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    if (data.bond != null) await sql`update hunt_pets set bond = ${data.bond} where id = ${data.id} and user_id = ${context.userId}`;
    if (data.variant !== undefined) await sql`update hunt_pets set variant = ${data.variant} where id = ${data.id} and user_id = ${context.userId}`;
    if (data.fedHoursAgo != null) await sql`update hunt_pets set fed_at = ${new Date(Date.now() - data.fedHoursAgo * 3_600_000).toISOString()} where id = ${data.id} and user_id = ${context.userId}`;
    if (data.playedHoursAgo !== undefined) await sql`update hunt_pets set played_at = ${data.playedHoursAgo == null ? null : new Date(Date.now() - data.playedHoursAgo * 3_600_000).toISOString()} where id = ${data.id} and user_id = ${context.userId}`;
    return denFor(sql, context.userId);
  });
