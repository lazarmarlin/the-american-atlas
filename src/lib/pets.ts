/**
 * Pets and the station room, on the server (what they are and do: station.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { autoPlace, DECOR, PET_FURNITURE_COMFORT, petFurnitureOut, setsOut, type SetId, layoutComfort, layoutToRoom, placedIds, readLayout, roomSize, type Layout } from "@/lib/station";
import { ACCESSORIES, BREEDS, breedOf, COATS, styleItem, wearing, petShopPrice, randomPet, DELIVERY_CHANCE, DELIVERY_PETS, DELIVERY_NAMES, deliveryHow, deliverySystem, strayAt, decorById, FED_MS, PETS, SLOTS, TREAT_PRICE, petStrength, type DecorSlot, type Pet, type Room, type Species } from "@/lib/station";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function openSql() {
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

type PetRow = { id: string; species: string; breed: string | null; name: string; coat: string; accessory: string; fed_at: unknown; active: boolean; xp: number; listed: boolean };
const toPet = (r: PetRow): Pet => ({ id: r.id, species: r.species as Species, breed: breedOf(r.species as Species, r.breed)?.id ?? null, name: r.name, coat: r.coat, accessory: r.accessory, fedAt: ms(r.fed_at), active: Boolean(r.active), xp: Number(r.xp ?? 0), listed: Boolean(r.listed) });

export type Den = { pets: Pet[]; room: Room; /** Where everything is (the isometric room), and the station look that sets its size. */ layout: Layout; station: string; comfort: number; owned: string[]; cash: number; /** Coats and accessories you own, and how many ("petcoat:gold": 1…). */ styles: Record<string, number> };

async function denFor(sql: Sql, userId: string): Promise<Den> {
  await ensureWallet(sql, userId);
  const [pets, w, bag] = await Promise.all([
    sql<PetRow>`select id, species, breed, name, coat, accessory, fed_at, active, xp, listed from hunt_pets where user_id = ${userId} order by adopted_at`,
    sql<{ room: unknown; cash: number; station: string | null }>`select room, cash, station from hunt_wallet where user_id = ${userId}`,
    sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and (item like 'decor:%' or item like 'petcoat:%' or item like 'petacc:%') and n > 0`,
  ]);
  const station = w[0]?.station ?? "tent";
  const layout = readLayout(w[0]?.room ?? null, station);
  return {
    pets: pets.map(toPet),
    room: layoutToRoom(layout),
    layout,
    station,
    comfort: layoutComfort(layout),
    owned: bag.filter((b) => b.item.startsWith("decor:")).map((b) => b.item.slice(6)),
    styles: Object.fromEntries(bag.filter((b) => !b.item.startsWith("decor:")).map((b) => [b.item, Number(b.n)])),
    cash: Number(w[0]?.cash ?? 0),
  };
}

/** The pet that came along, and how strong its boost is (0: hungry, or none). For the server's own checks. */
export async function petBoost(sql: Sql, userId: string): Promise<{ species: Species | null; strength: number }> {
  const den = await denFor(sql, userId).catch(() => null);
  const pet = den?.pets.find((p) => p.active) ?? null;
  // Its own furniture in the room (a scratching post for a cat…) counts as a little more comfort.
  const comfort = pet && den ? den.comfort + (petFurnitureOut(den.layout, pet.species) ? PET_FURNITURE_COMFORT : 0) : 0;
  return { species: pet?.species ?? null, strength: pet ? petStrength(pet, comfort) : 0 };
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
      d.how === "station"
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

export const myDen = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await openSql();
    await grantEarned(sql, context.userId).catch(() => {});
    return denFor(sql, context.userId);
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
    if (!has("coat", data.coat)) throw new Error("You need that coat from the market (Money tab).");
    if (!has("acc", data.accessory)) throw new Error("You need that accessory from the market (Money tab).");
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
    await sql`update hunt_pets set fed_at = now() where id = ${id} and user_id = ${context.userId}`;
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
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    if (den.owned.includes(id)) throw new Error("You have one already.");
    await pay(sql, context.userId, decorById.get(id)!.price, "decor", id);
    await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${`decor:${id}`}, 1) on conflict (user_id, item) do update set n = 1`;
    // Into the first spot it fits (else it waits in storage).
    await saveLayout(sql, context.userId, autoPlace(den.layout, id, roomSize(den.station)));
    return denFor(sql, context.userId);
  });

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

async function saveLayout(sql: Sql, userId: string, layout: Layout) {
  await sql`update hunt_wallet set room = ${JSON.stringify({ v: 2, ...layout })}::jsonb where user_id = ${userId}`;
}

/** Save the room as you've arranged it: everything placed must be yours and fit. */
export const arrangeRoom = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const floor = Array.isArray(row.floor) ? row.floor.slice(0, 40) : [];
    const wall = Array.isArray(row.wall) ? row.wall.slice(0, 40) : [];
    return { floor, wall };
  })
  .handler(async ({ context, data }): Promise<Den> => {
    const sql = await openSql();
    const den = await denFor(sql, context.userId);
    const layout = readLayout({ v: 2, floor: data.floor, wall: data.wall }, den.station);
    if (layout.floor.length !== data.floor.length || layout.wall.length !== data.wall.length) throw new Error("Something's in the way, or off the edge of the room. Move it and try again.");
    const notMine = placedIds(layout).find((id) => !den.owned.includes(id));
    if (notMine) throw new Error(`You don't own the ${decorById.get(notMine)?.name.toLowerCase() ?? "thing"} yet.`);
    await saveLayout(sql, context.userId, layout);
    return denFor(sql, context.userId);
  });

/** The pet along (fed, not for sale) earns XP. Returns its new level if it went up. */
export async function petXp(sql: Sql, userId: string, amount: number): Promise<{ name: string; level: number } | null> {
  const { petLevel } = await import("@/lib/station");
  // Shareholders in that kind of pet (DOGS, CATS…) earn it a little more.
  const along = await sql<{ species: string }>`select species from hunt_pets where user_id = ${userId} and active limit 1`.catch(() => []);
  if (along[0]) amount *= (await import("@/lib/exchange")).petXpX(await (await import("@/lib/stocks")).sharesOf(sql, userId), along[0].species);
  const rows = await sql<{ name: string; xp: number }>`
    update hunt_pets set xp = xp + ${Math.round(amount)}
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

async function newPet(sql: Sql, userId: string, species: Species, breed: string | null, name: string, origin: string): Promise<string | null> {
  const have = await sql<{ n: number; active: number }>`select count(*)::int as n, count(*) filter (where active)::int as active from hunt_pets where user_id = ${userId}`;
  if (Number(have[0]?.n ?? 0) >= 6) return null;
  const id = `pt-${crypto.randomUUID()}`;
  await sql`
    insert into hunt_pets (id, user_id, species, breed, name, fed_at, active, origin)
    values (${id}, ${userId}, ${species}, ${breed}, ${name}, now(), ${Number(have[0]?.active ?? 0) === 0}, ${origin})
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
