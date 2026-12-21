/**
 * Cryptid Hunt on the server: hunt spots (and gear and bait places) by map tile,
 * catches (checked again here: the right spot, the right window, close enough,
 * slow enough, under the daily cap, with the gear it takes), gear and bait
 * pickups, bait set out, and your specimens.
 */
import { withHaunts } from "@/lib/haunted";
import type { BrandId } from "@/lib/brands";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  type Creature,
  DAILY_CAP,
  HUNT_KIND_NAMES,
  HUNT_MAX_MPH,
  SIGHT_FEET,
  FAR_FEET,
  creatureById,
  feetBetween,
  HUNT_TILE_ZOOM,
  huntTile,
  rollTraits,
  catchSeed,
  seededRandom,
  spawnsFor,
  windowOf,
  WINDOW_MS,
  GROUP_MINUTES,
  TEAM_SHOT_MS,
  GROUP_PER_DAY,
  groupCreature,
  sunHour,
  type HuntKind,
  type HuntSpot,
  type Notable,
  type Specimen,
  type Traits,
  hash,
} from "@/lib/cryptids";
import {
  BAIT_ARRIVES_MS,
  BAIT_CAP,
  BAIT_STAYS_MS,
  GEAR_KINDS,
  GEAR_NAMES,
  PICKUP_FEET,
  PICKUP_SECONDS,
  baitCallers,
  baitPick,
  specialAt,
  gearFor,
  gearWords,
  isIngredient,
  isLegendSpot,
  pickupDay,
  type BaitOut,
  type GearKind,
  type Supply,
  type SupplyKind,
} from "@/lib/hunt-supplies";
import { CHARM_MS, charmSlots, effectsOf, FIND_ON_BOLT, FIND_ON_CATCH, FIND_ON_SEARCH } from "@/lib/hunt-charms";
import { gearCap, levelInfo, perksFor, SIGHTING_XP_A_DAY, XP_FOR, XP_FOR_TIER, xpParts, xpTotal, type LevelInfo, type XpSource } from "@/lib/hunt-level";
import { COOK_MS, INGREDIENTS, INGREDIENT_CAP, INGREDIENT_NAMES, RECIPES, secretByFood, type Ingredient, type Recipe } from "@/lib/hunt-recipes";

const TILE_RE = /^\d{1,5}\/\d{1,5}$/;
// OpenStreetMap spots, and ghost towns (haunted.ts).
const SPOT_RE = /^(osm:[nwr]\d{1,14}|haunt:wdQ\d{1,12}|legend:[a-z0-9-]{2,60})$/;

/**
 * Done with no signal (field-log.ts): when it happened. The phone keeps a field note with the time and
 * place and sends it once there's a connection; everything's checked then, as of that time. Up to
 * three days old (a long weekend in the backcountry), never from the future.
 */
export const OFFLINE_MS = 3 * 86_400_000;
function readAt(row: Record<string, unknown>): number | null {
  if (row.at == null) return null;
  const at = Number(row.at);
  if (!Number.isFinite(at)) throw new Error("Unknown time");
  const now = Date.now();
  if (at > now + 120_000) throw new Error("That's from the future: check the time on your phone.");
  if (now - at > OFFLINE_MS) throw new Error("That was more than 3 days ago: too long without signal for it to count.");
  return Math.min(at, now);
}
const ts = (ms: number) => new Date(ms);
const KINDS: HuntKind[] = ["woods", "high", "water", "park", "graves", "ruins", "bridge", "library"];
/** An area's spots are kept a month (for everyone), then looked up again. A lookup in progress holds the area 50 seconds. */
const KEEP_MS = 30 * 86_400_000;
const HOLD_MS = 55_000;

/** Where an area's spots are kept on R2. tiles3: with gear and ingredient places (an area kept before them is looked up again). */
const TILE_DIR = "hunt/tiles3/";
const tileKey = (tile: string) => `${TILE_DIR}${HUNT_TILE_ZOOM}/${tile}.json`;

function readSpots(value: unknown): HuntSpot[] {
  const list = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is HuntSpot => Array.isArray(p) && typeof p[0] === "string" && KINDS.includes(p[1]) && typeof p[3] === "number" && typeof p[4] === "number",
  );
}

const SUPPLY_KINDS: SupplyKind[] = [...GEAR_KINDS, ...INGREDIENTS];
function readSupplies(value: unknown): Supply[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (p): p is Supply => Array.isArray(p) && typeof p[0] === "string" && SUPPLY_KINDS.includes(p[1]) && typeof p[3] === "number" && typeof p[4] === "number",
  );
}

/** An area's file: { spots, supplies } (or, from before gear, just the spots). */
export type HuntTile = { spots: HuntSpot[]; supplies: Supply[] };
export function readTile(value: unknown): HuntTile {
  const data = typeof value === "string" ? JSON.parse(value) : value;
  if (Array.isArray(data)) return { spots: readSpots(data), supplies: [] };
  const row = (data ?? {}) as { spots?: unknown; supplies?: unknown };
  return { spots: readSpots(row.spots), supplies: readSupplies(row.supplies) };
}

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function openSql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

type Row = { file_key: string | null; looked: number | null; tried: number | null; error: string | null };

async function tileRow(sql: Sql, tile: string): Promise<Row | undefined> {
  const rows = await sql<Row>`
    select file_key, error, (extract(epoch from looked_at) * 1000)::float8 as looked, (extract(epoch from tried_at) * 1000)::float8 as tried
    from cryptid_spots where tile = ${tile}
  `;
  return rows[0];
}

/** Look an area up with the same Overpass code as City squares, and save its spots to R2. */
async function lookUp(sql: Sql, tile: string): Promise<{ key: string | null; why?: string }> {
  await sql`
    insert into cryptid_spots (tile, tried_at) values (${tile}, now())
    on conflict (tile) do update set tried_at = now()
  `;
  try {
    const [{ askOverpass }, { huntQuery, spotsFromOverpass, suppliesFromOverpass }, { writeText }] = await Promise.all([
      import("@/lib/spots.server"),
      import("@/lib/hunt-osm"),
      import("@/lib/files.server"),
    ]);
    // At most 50 seconds for all the tries (a server call may run 60).
    const elements = await askOverpass(huntQuery(tile), "cryptid hunt", 50_000);
    const spots = spotsFromOverpass(tile, elements);
    const supplies = suppliesFromOverpass(tile, elements, spots);
    const key = tileKey(tile);
    await writeText(key, JSON.stringify({ spots, supplies } satisfies HuntTile));
    await sql`update cryptid_spots set file_key = ${key}, spots_n = ${spots.length}, looked_at = now(), error = null, tried_at = null where tile = ${tile}`;
    tileCache.delete(tile);
    return { key };
  } catch (err) {
    const why = String((err as Error)?.message ?? err).slice(0, 300);
    await sql`update cryptid_spots set error = ${why}, tried_at = null where tile = ${tile}`.catch(() => undefined);
    return { key: null, why };
  }
}

/**
 * Hunt spots for the areas within a mile of you: a link to each area's file
 * on R2 (download it straight from there). One new area is looked up per ask
 * (others come back null: ask again); `why` says what went wrong.
 */
export const huntSpots = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { tiles?: unknown; missing?: unknown };
    const tiles = row.tiles;
    if (!Array.isArray(tiles) || !tiles.length || tiles.length > 5) throw new Error("Unknown areas");
    // Areas whose file the phone couldn't find on R2: looked up again.
    const missing = Array.isArray(row.missing) ? row.missing.map(String).filter((t) => TILE_RE.test(t)).slice(0, 5) : [];
    return { tiles: tiles.map(String).filter((t) => TILE_RE.test(t)).slice(0, 5), missing };
  })
  .handler(async ({ data }): Promise<{ links: Record<string, string | null>; why: Record<string, string> }> => {
    const sql = await openSql();
    const { filesOn, linkTo } = await import("@/lib/files.server");
    if (!filesOn()) throw new Error("Cloudflare R2 isn't set up on this server.");
    const links: Record<string, string | null> = {};
    const why: Record<string, string> = {};
    let lookedUp = false;
    for (const tile of data.tiles) {
      const row = await tileRow(sql, tile);
      const fresh =
        row?.file_key?.startsWith(TILE_DIR) && row.looked != null && Date.now() - Number(row.looked) < KEEP_MS && !data.missing.includes(tile);
      if (fresh && row?.file_key) {
        links[tile] = await linkTo(row.file_key);
        continue;
      }
      const busy = row?.tried != null && Date.now() - Number(row.tried) < HOLD_MS;
      if (lookedUp || busy) {
        links[tile] = row?.file_key && !data.missing.includes(tile) ? await linkTo(row.file_key) : null;
        if (!links[tile]) why[tile] = busy ? "Looking up this area…" : "Next area after this one…";
        continue;
      }
      lookedUp = true;
      // Answer within about 8 seconds whatever happens: a slower lookup carries on
      // after the answer and is saved for the next ask.
      const job = lookUp(sql, tile);
      const late = Symbol("late");
      const got = await Promise.race([job, new Promise<typeof late>((done) => setTimeout(() => done(late), 8_000))]);
      if (got === late) {
        const { waitUntil } = await import("@vercel/functions");
        waitUntil(job.catch(() => undefined));
        links[tile] = row?.file_key && !data.missing.includes(tile) ? await linkTo(row.file_key) : null;
        if (!links[tile]) why[tile] = "Looking up this area…";
        continue;
      }
      const key = got.key ?? (data.missing.includes(tile) ? null : (row?.file_key ?? null));
      links[tile] = key ? await linkTo(key) : null;
      if (!links[tile] && got.why) why[tile] = got.why;
    }
    return { links, why };
  });

/** Areas' spots read back from R2 on the server (to check catches), kept a while per server instance. */
const tileCache = new Map<string, { at: number; looked: number; tile: HuntTile }>();

async function serverTile(sql: Sql, tile: string): Promise<HuntTile | null> {
  const row = await tileRow(sql, tile);
  if (!row?.file_key) return null;
  const hit = tileCache.get(tile);
  if (hit && hit.looked === Number(row.looked) && Date.now() - hit.at < 10 * 60_000) return hit.tile;
  const { readText } = await import("@/lib/files.server");
  const text = await readText(row.file_key);
  if (text == null) return null;
  const read = readTile(text);
  tileCache.set(tile, { at: Date.now(), looked: Number(row.looked), tile: read });
  if (tileCache.size > 200) tileCache.delete(tileCache.keys().next().value!);
  return read;
}
/** The same, for other server modules (pets.ts strays); never shipped to the phone. */
export const readServerTile = createServerOnlyFn((sql: Sql, tile: string) => serverTile(sql, tile));

async function serverSpots(sql: Sql, tile: string): Promise<HuntSpot[] | null> {
  const data = await serverTile(sql, tile);
  // With its ghost towns, as the phone has them (haunted.ts).
  return data ? withHaunts(tile, data).spots : null;
}

function rowToSpecimen(row: Record<string, unknown>): Specimen {
  const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
  return {
    id: String(row.id),
    kind: String(row.kind),
    form: String(row.form ?? "normal"),
    spotId: String(row.spot_id ?? ""),
    win: Number(row.win),
    ...(row.test === true ? { test: true } : {}),
    spotName: String(row.spot_name ?? ""),
    spotKind: String(row.spot_kind ?? "") as HuntKind,
    state: String(row.state ?? ""),
    county: String(row.county ?? ""),
    lat: Number(row.lat),
    lon: Number(row.lon),
    traits: json<Traits>(row.traits),
    notable: row.notable == null ? null : json<Notable>(row.notable),
    caughtAt: Number(row.at),
  };
}

/** Catch what's at a spot. The server works the spawn out again and checks everything. */
export const catchCryptid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const spot = String(row.spot ?? "");
    const tile = String(row.tile ?? "");
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (row.lab !== true && row.bait == null && (!SPOT_RE.test(spot) || !TILE_RE.test(tile))) throw new Error("Unknown spot");
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown spot");
    const mph = row.mph == null ? null : Number(row.mph);
    const accuracy = row.accuracy == null ? null : Number(row.accuracy);
    const mocked = row.mocked === true;
    // The test app: it also sees creatures that aren't released yet.
    const preview = row.preview === true;
    // The test app's lab: a practice catch of any creature (marked as a test, never counted).
    const lab = row.lab === true ? String(row.kind ?? "") : null;
    if (lab != null && !creatureById.has(lab)) throw new Error("Unknown creature");
    // What came to your bait (the bait's id instead of a spot).
    const bait = row.bait == null ? null : String(row.bait);
    if (bait != null && !BAIT_ID_RE.test(bait)) throw new Error("Unknown bait");
    // The lab's seed for its traits (the camera showed that size); only the lab may choose one.
    const seed = lab != null && typeof row.seed === "string" ? row.seed.slice(0, 160) : undefined;
    // Spotted from afar with binoculars (a spot you can't get to): FAR_FEET, for a pair of binoculars.
    const far = row.far === true && lab == null && bait == null;
    return {
      lab,
      seed,
      far,
      bait,
      preview,
      spot,
      tile,
      lat,
      lon,
      mph: mph != null && Number.isFinite(mph) ? mph : null,
      accuracy: accuracy != null && Number.isFinite(accuracy) ? accuracy : null,
      mocked,
      county: String(row.county ?? "").slice(0, 60),
      // What the phone saw there (the weather it knew can differ from the server's): checked, never trusted.
      saw: typeof row.saw === "string" && creatureById.has(row.saw) ? row.saw : null,
      // Caught with no signal: when (field-log.ts).
      at: readAt(row),
    };
  })
  .handler(async ({ context, data }): Promise<Specimen> => {
    if (data.lab) return labCatch(context.userId, data.lab, data.lat, data.lon, data.county, data.seed);
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    if (data.mph != null && data.mph > HUNT_MAX_MPH) throw new Error("Too fast: stop first (no sightings above 15 mph).");
    if (data.bait) return baitCatch(context.userId, data.bait, data);
    if (huntTile(data.lat, data.lon) !== data.tile && !huntTilesNearOk(data)) throw new Error("That spot isn't near you.");
    const caughtAt = data.at ?? Date.now();
    const sql = await openSql();
    const spots = await serverSpots(sql, data.tile);
    const spot = spots?.find((p) => p[0] === data.spot);
    if (!spots || !spot) throw new Error("That spot isn't on the map anymore.");
    // Close enough: 100 feet, with a little room for a fuzzy fix (never more than 150). With
    // binoculars, from across the fence: FAR_FEET.
    const slack = Math.min(50, Math.max(0, (data.accuracy ?? 0) * 3.28 - 30));
    const reach = data.far ? FAR_FEET : SIGHT_FEET;
    if (feetBetween(data.lat, data.lon, spot[3], spot[4]) > reach + slack) throw new Error(data.far ? `Too far even for binoculars: get within ${FAR_FEET} feet.` : "Get closer: it's within 100 feet of the spot.");
    // This window, or the one just before it for a few minutes after it turns over (as of when it happened).
    const now = caughtAt;
    const { huntStateOf } = await import("@/lib/hunt-states");
    const win = windowOf(now);
    const into = now - win * WINDOW_MS;
    // Snow on the ground keeps tracks around: the window before counts for longer.
    const { snowOnGround, SNOW_GRACE_MIN } = await import("@/lib/hunt-sky");
    const snowy = into < SNOW_GRACE_MIN * 60_000 && into >= 10 * 60_000 && snowOnGround(await (await import("@/lib/hunt-weather")).weatherOver(sql, data.tile, win).catch(() => null));
    const candidates = [win, ...(into < 10 * 60_000 || snowy ? [win - 1] : [])];
    // What turns up for you goes by your level.
    const hunter = await userLevel(sql, context.userId);
    // Your Atlas: road-trip corridors and home-turf states (atlas-hunt.ts).
    const atlas = await atlasPerksFor(sql, context.userId).catch(() => ({ corridors: {}, turf: [] as string[] }));
    let found: { kind: string; win: number } | null = null;
    // The weather over the tile (as the phone was told), and, for a phone that didn't have it
    // or runs an older app, clear skies and the old rules.
    const { weatherOver } = await import("@/lib/hunt-weather");
    for (const w of candidates) {
      const sky = await weatherOver(sql, data.tile, w).catch(() => null);
      for (const rule of [() => sky, () => null, false] as const) {
        const spawn = spawnsFor(spots, w, huntStateOf, undefined, data.preview, hunter.level, rule, rule === false ? undefined : atlas.corridors).find((s) => s.spot[0] === spot[0]);
        if (spawn && (!data.saw || spawn.creature.id === data.saw)) {
          found = { kind: spawn.creature.id, win: w };
          break;
        }
      }
      if (found) break;
    }
    // Held for you (holdCryptid): it waits at its spot past its window.
    if (!found) {
      const held = await sql<{ creature: string; win: number }>`
        select creature, win from hunt_holds where user_id = ${context.userId} and spot_id = ${spot[0]} and held_until > ${ts(now)} and created_at <= ${ts(now + 120_000)} order by created_at desc limit 1`;
      if (held[0] && creatureById.has(held[0].creature) && (!data.saw || data.saw === held[0].creature)) found = { kind: held[0].creature, win: held[0].win };
    }
    if (!found) throw new Error("Nothing's here right now. It may have moved on.");
    const creature = creatureById.get(found.kind)!;
    // Already caught here this window?
    const dup = await sql<{ id: string }>`select id from cryptid_specimens where user_id = ${context.userId} and spot_id = ${spot[0]} and win = ${found.win}`;
    if (dup[0]) throw new Error("You already caught the one here. Another may turn up later.");
    await catchChecks(sql, context.userId, creature, spot[3], spot[4], now, atlas.turf.includes(huntStateOf(spot[3], spot[4]) ?? ""));
    // The gear it takes, used up (and given back if the catch doesn't go through); from afar, binoculars too.
    const used = await spendGear(sql, context.userId, creature, data.far ? ["binoculars"] : []);
    const { traits, notable } = traitsFor(creature, catchSeed(spot[0], found.win, creature.id));
    const id = `cs-${crypto.randomUUID()}`;
    const rows = await sql`
      insert into cryptid_specimens (id, user_id, kind, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable, caught_at)
      values (${id}, ${context.userId}, ${creature.id}, ${spot[0]}, ${spot[2]}, ${spot[1]}, ${huntStateOf(spot[3], spot[4]) ?? ""}, ${data.county},
              ${spot[3]}, ${spot[4]}, ${found.win}, ${JSON.stringify(traits)}::jsonb, ${notable ? JSON.stringify(notable) : null}::jsonb, ${ts(now)})
      on conflict (user_id, spot_id, win) do nothing
      returning *, (extract(epoch from caught_at) * 1000)::float8 as at
    `.catch(async (err: unknown) => {
      await giveBackGear(sql, context.userId, used);
      throw err;
    });
    if (!rows[0]) {
      await giveBackGear(sql, context.userId, used);
      throw new Error("You already caught the one here.");
    }
    // Caught at night (by the sun where it was): its Sightings card comes as a Night Vision print too.
    await (await import("@/lib/sightings/collection")).nightCatchCard(sql, context.userId, creature.id, now, spot[4]).catch(() => null);
    // Caught on its real trip (Bigfoot in Florida in February): its trip card.
    await (await import("@/lib/sightings/collection")).tripCatchCard(sql, context.userId, creature.id, now, huntStateOf(spot[3], spot[4]) ?? "").catch(() => null);
    // Caught in its own weather (Bigfoot in the snow): 1 in 20, its weather card.
    await (await import("@/lib/sightings/collection")).weatherCatchCard(sql, context.userId, creature.id, spot[3], spot[4]).catch(() => null);
    return afterCatch(sql, context.userId, creature, rowToSpecimen(rows[0] as Record<string, unknown>));
  });

/** The daily cap per kind, and no catches faster than you could get there on foot. */
/** Your Atlas's road-trip corridors and home-turf states, from your saved places. */
/** A hold: a cryptid kept at its spot for you through the next window too. */
export type Hold = { spot: string; tile: string; creature: string; win: number; until: number };
/** How many holds a day (one at a time). */
export const HOLDS_A_DAY = 3;

/**
 * Hold what's at a spot now for you, through the end of the next window (2 to 4 hours), so a
 * trip there doesn't end at an empty spot. The server checks it's really there this window.
 */
export const holdCryptid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const tile = String(row.tile ?? "").slice(0, 40);
    const spot = String(row.spot ?? "").slice(0, 80);
    if (!tile || !spot) throw new Error("Pick a spot to hold.");
    return { tile, spot, preview: row.preview === true };
  })
  .handler(async ({ context, data }): Promise<{ holds: Hold[]; left: number }> => {
    const sql = await openSql();
    const spots = await serverSpots(sql, data.tile);
    const spot = spots?.find((p) => p[0] === data.spot);
    if (!spots || !spot) throw new Error("That spot isn't on the map anymore.");
    const now = Date.now();
    const win = windowOf(now);
    const { huntStateOf } = await import("@/lib/hunt-states");
    const { weatherOver } = await import("@/lib/hunt-weather");
    const hunter = await userLevel(sql, context.userId);
    const atlas = await atlasPerksFor(sql, context.userId).catch(() => ({ corridors: {}, turf: [] as string[] }));
    const sky = await weatherOver(sql, data.tile, win).catch(() => null);
    let creature: Creature | null = null;
    for (const rule of [() => sky, () => null] as const) {
      creature = spawnsFor(spots, win, huntStateOf, undefined, data.preview, hunter.level, rule, atlas.corridors).find((x) => x.spot[0] === spot[0])?.creature ?? null;
      if (creature) break;
    }
    if (!creature) throw new Error("Nothing's there right now to hold.");
    if (creature.sacred) throw new Error("That one can't be held.");
    const caught = await sql<{ id: string }>`select id from cryptid_specimens where user_id = ${context.userId} and spot_id = ${spot[0]} and win = ${win}`;
    if (caught[0]) throw new Error("You already caught the one there.");
    const active = await sql<{ spot_id: string }>`select spot_id from hunt_holds where user_id = ${context.userId} and held_until > now()`;
    if (active[0]) throw new Error(active[0].spot_id === spot[0] ? "It's already held for you." : "You're holding one already: one at a time.");
    const today = await sql<{ n: number }>`select count(*)::int as n from hunt_holds where user_id = ${context.userId} and created_at > now() - interval '24 hours'`;
    if ((today[0]?.n ?? 0) >= HOLDS_A_DAY) throw new Error(`That's ${HOLDS_A_DAY} holds today. More tomorrow.`);
    const until = new Date((win + 2) * WINDOW_MS);
    await sql`insert into hunt_holds (id, user_id, tile, spot_id, creature, win, held_until)
      values (${`hold-${crypto.randomUUID()}`}, ${context.userId}, ${data.tile}, ${spot[0]}, ${creature.id}, ${win}, ${until})`;
    return { holds: await holdsOf(sql, context.userId), left: HOLDS_A_DAY - (today[0]?.n ?? 0) - 1 };
  });

/** Your holds still running, and how many you have left today. */
export const myHolds = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ holds: Hold[]; left: number }> => {
    const sql = await openSql();
    const today = await sql<{ n: number }>`select count(*)::int as n from hunt_holds where user_id = ${context.userId} and created_at > now() - interval '24 hours'`;
    return { holds: await holdsOf(sql, context.userId), left: Math.max(0, HOLDS_A_DAY - (today[0]?.n ?? 0)) };
  });

/**
 * A Long Road leg finished (long-road/outdoor.ts): its stops count toward your Hunt level, not their
 * own rewards. 15 XP a stop, 50 more for the landmark, one leg a day, and only with a real catch
 * in the last 12 hours (a leg is an outing, and outings catch things).
 */
export const ROAD_XP = { stop: 15, landmark: 50, max: 140 } as const;
export const roadLegXp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "").slice(0, 80);
    if (!/^leg-[a-z0-9-]{4,60}$/.test(id)) throw new Error("Unknown leg.");
    return { id, stops: Math.max(0, Math.min(6, Math.floor(Number(row.stops) || 0))), landmark: row.landmark === true };
  })
  .handler(async ({ context, data }): Promise<{ xp: number; level: LevelInfo }> => {
    const sql = await openSql();
    const out = await sql<{ id: string }>`select id from cryptid_specimens where user_id = ${context.userId} and not test and caught_at > now() - interval '12 hours' limit 1`;
    if (!out[0]) throw new Error("A leg counts once you've caught something on it.");
    const today = await sql<{ n: number }>`select count(*)::int as n from cryptid_xp where user_id = ${context.userId} and source = 'road' and at > now() - interval '20 hours'`;
    if ((today[0]?.n ?? 0) > 0) throw new Error("One leg a day counts toward your level.");
    const xp = Math.min(ROAD_XP.max, data.stops * ROAD_XP.stop + (data.landmark ? ROAD_XP.landmark : 0));
    await sql`insert into cryptid_xp (user_id, source, ref, xp) values (${context.userId}, 'road', ${data.id}, ${xp}) on conflict do nothing`;
    return { xp, level: await userLevel(sql, context.userId) };
  });

/** The walkthrough's gift after your first catch: Hal's binoculars, once ever. */
export const walkthroughGift = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ given: boolean }> => {
    const sql = await openSql();
    const caught = await sql<{ id: string }>`select id from cryptid_specimens where user_id = ${context.userId} and not test limit 1`;
    if (!caught[0]) throw new Error("Catch your first one, then come see Hal.");
    const first = await sql<{ user_id: string }>`insert into hunt_walkthrough (user_id) values (${context.userId}) on conflict (user_id) do nothing returning user_id`;
    if (!first[0]) return { given: false };
    await giveBackGear(sql, context.userId, ["binoculars"]);
    return { given: true };
  });

async function holdsOf(sql: Sql, userId: string): Promise<Hold[]> {
  const rows = await sql<{ spot_id: string; tile: string; creature: string; win: number; held_until: Date | string }>`
    select h.spot_id, h.tile, h.creature, h.win, h.held_until from hunt_holds h
    where h.user_id = ${userId} and h.held_until > now()
      and not exists (select 1 from cryptid_specimens c where c.user_id = h.user_id and c.spot_id = h.spot_id and c.win = h.win)`;
  return rows.map((r) => ({ spot: r.spot_id, tile: r.tile, creature: r.creature, win: Number(r.win), until: new Date(r.held_until).getTime() }));
}

async function atlasPerksFor(sql: Sql, userId: string) {
  const { corridorsFrom, turfFrom } = await import("@/lib/atlas-hunt");
  const rows = await sql<{ poi_id: string; category: string; state: string; sys: string }>`
    select poi_id, category, state, sys from marks where user_id = ${userId} and category in ('route', 'county')
  `;
  const marks = rows.map((r) => ({ id: r.poi_id, category: r.category, state: r.state, sys: r.sys }));
  return { corridors: corridorsFrom(marks), turf: turfFrom(marks) };
}

async function catchChecks(sql: Sql, userId: string, creature: Creature, lat: number, lon: number, now: number, turf = false) {
  const today = await sql<{ n: number }>`
    select count(*)::int as n from cryptid_specimens
    where user_id = ${userId} and kind = ${creature.id} and not test and caught_at > ${ts(now - 86_400_000)} and caught_at <= ${ts(now + 86_400_000)}
  `;
  // Home turf (every county in the state in your Atlas): half again as many.
  const cap = turf ? (await import("@/lib/atlas-hunt")).turfCap(DAILY_CAP[creature.tier]) : DAILY_CAP[creature.tier];
  if ((today[0]?.n ?? 0) >= cap) throw new Error(`That's enough ${creature.name} sightings for today.`);
  // Faster than 80 mph since your last catch? Not on foot.
  const last = await sql<{ lat: number; lon: number; at: number }>`
    select lat, lon, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens
    where user_id = ${userId} and not test and caught_at <= ${ts(now)} order by caught_at desc limit 1
  `;
  if (last[0]) {
    const hours = Math.max((now - Number(last[0].at)) / 3_600_000, 1 / 60);
    const miles = feetBetween(Number(last[0].lat), Number(last[0].lon), lat, lon) / 5280;
    if (miles > 1 && miles / hours > 80) throw new Error("That's a long way from your last sighting in a short time.");
  }
  // Toward a sponsor's offer (brand-life.ts): a catch for each brand of kit you have along.
  await (await import("@/lib/brand-life")).brandCatch(sql, userId);
}

// --- Gear and bait

const BAIT_ID_RE = /^cb-[0-9a-f-]{36}$/;
const gearItem = (kind: GearKind) => `gear:${kind}`;
const baitItem = (food: string) => `bait:${food}`;
const ingItem = (kind: Ingredient) => `ing:${kind}`;
const specItem = (special: string) => `spec:${special}`;

/** Use up the gear a creature takes: all of it, or none (and say what's missing). */
async function spendGear(sql: Sql, userId: string, creature: Creature, extra: GearKind[] = []): Promise<GearKind[]> {
  // What it takes, plus anything extra (binoculars, from afar); one of each, however it's needed.
  const need = [...new Set([...gearFor(creature), ...extra])];
  const used: GearKind[] = [];
  const { gearToUse, lastsChance, failsChance } = await import("@/lib/brands");
  const usedQ: number[] = [];
  for (const kind of need) {
    // The best you carry of it goes first (plain over a brand worse than plain), and a good brand
    // might not get used up at all.
    const labels = await sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and item like ${`brand:${kind}:%`} and n > 0`;
    const have = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = ${gearItem(kind)} and n > 0`;
    const best = gearToUse(Number(have[0]?.n ?? 0), labels.map((l) => ({ brand: l.item.split(":")[2] as BrandId, n: Number(l.n) })));
    usedQ.push(best?.quality ?? 1);
    if (have[0] && best && Math.random() < lastsChance(best.quality)) continue;
    const rows = await sql`update cryptid_bag set n = n - 1 where user_id = ${userId} and item = ${gearItem(kind)} and n > 0 returning n`;
    if (!rows[0]) {
      await giveBackGear(sql, userId, used);
      throw new Error(`You'll need ${gearWords(need)} to get a look at it.`);
    }
    if (best) await (await import("@/lib/bounty")).dropLabel(sql, userId, kind, best.id);
    used.push(kind);
  }
  // Cheap gear letting you down: it's used up all the same, and the creature gets away.
  if (usedQ.some((q) => Math.random() < failsChance(q))) throw new GearFailed();
  return used;
}

/** Cheap gear failed on a catch (brands.ts failsChance): the gear's gone, the creature too. */
export class GearFailed extends Error {
  constructor() {
    super("Your gear let you down (cheap stuff does) and it got away. Better gear fails less.");
  }
}

async function giveBackGear(sql: Sql, userId: string, kinds: GearKind[]) {
  for (const kind of kinds) {
    await sql`
      insert into cryptid_bag (user_id, item, n) values (${userId}, ${gearItem(kind)}, 1)
      on conflict (user_id, item) do update set n = cryptid_bag.n + 1
    `.catch(() => undefined);
  }
}

/** Slack for a fuzzy fix: up to 50 feet more. */
const slackFeet = (accuracy: number | null) => Math.min(50, Math.max(0, (accuracy ?? 0) * 3.28 - 30));

type BaitRow = {
  id: string;
  food: string;
  kind: string;
  spot_id: string;
  tile: string;
  spot_name: string;
  spot_kind: string;
  lat: number;
  lon: number;
  at: number;
  caught: number | null;
};

function baitOut(row: BaitRow, now: number): BaitOut {
  return {
    id: row.id,
    food: row.food,
    spotId: row.spot_id,
    tile: row.tile,
    spotName: row.spot_name,
    spotKind: row.spot_kind as HuntKind,
    lat: Number(row.lat),
    lon: Number(row.lon),
    setAt: Number(row.at),
    kind: now >= Number(row.at) + BAIT_ARRIVES_MS ? row.kind : null,
  };
}

/** Bait that's out: set, not caught, and its creature not gone yet. */
async function activeBait(sql: Sql, userId: string, at = Date.now()): Promise<BaitRow | null> {
  const rows = await sql<BaitRow>`
    select id, food, kind, spot_id, tile, spot_name, spot_kind, lat, lon,
           (extract(epoch from set_at) * 1000)::float8 as at, (extract(epoch from caught_at) * 1000)::float8 as caught
    from cryptid_baits
    where user_id = ${userId} and (caught_at is null or caught_at > ${ts(at)}) and set_at <= ${ts(at)} and set_at > ${ts(at - BAIT_ARRIVES_MS - BAIT_STAYS_MS)}
    order by set_at desc limit 1
  `;
  return rows[0] ?? null;
}

export type HuntBag = {
  gear: Partial<Record<GearKind, number>>;
  /** Ingredients for bait, local specialties (by name), and bait ready to set out (by food). */
  ingredients: Partial<Record<Ingredient, number>>;
  specials: Record<string, number>;
  bait: Record<string, number>;
  /** Bait on the stove, and when it's ready. */
  cooking: { food: string; readyAt: number } | null;
  out: BaitOut | null;
  /** Places you've picked up at today, and today (UTC days). */
  picked: string[];
  day: number;
  /** Secret recipes you've learned (Squatchslist, hunt-recipes.ts SECRET_RECIPES ids). */
  recipes: string[];
  /** The brand of each gear a catch would use (none listed: plain). */
  using?: Partial<Record<GearKind, BrandId>>;
};

async function bagFor(sql: Sql, userId: string): Promise<HuntBag> {
  const now = Date.now();
  const day = pickupDay(now);
  // Bait that's done cooking goes into the bag.
  const done = await sql<{ food: string }>`
    update cryptid_cooking set collected_at = now()
    where user_id = ${userId} and collected_at is null and started_at <= now() - make_interval(secs => coalesce(ms, ${COOK_MS}) / 1000.0)
    returning food
  `;
  for (const { food } of done) {
    await sql`
      insert into cryptid_bag (user_id, item, n) values (${userId}, ${baitItem(food)}, 1)
      on conflict (user_id, item) do update set n = least(cryptid_bag.n + 1, ${BAIT_CAP})
    `;
  }
  const [items, picks, out, stove] = await Promise.all([
    sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and n > 0`,
    sql<{ supply_id: string }>`select supply_id from cryptid_pickups where user_id = ${userId} and day = ${day} and done_at is not null`,
    activeBait(sql, userId),
    sql<{ food: string; at: number; ms: number | null }>`
      select food, ms, (extract(epoch from started_at) * 1000)::float8 as at from cryptid_cooking
      where user_id = ${userId} and collected_at is null order by started_at desc limit 1
    `,
  ]);
  const bag: HuntBag = { gear: {}, ingredients: {}, specials: {}, bait: {}, cooking: null, out: out ? baitOut(out, now) : null, picked: picks.map((p) => p.supply_id), day, recipes: [] };
  for (const { item, n } of items) {
    const [kind, ...rest] = item.split(":");
    const name = rest.join(":");
    if (kind === "gear") bag.gear[name as GearKind] = Number(n);
    else if (kind === "ing") bag.ingredients[name as Ingredient] = Number(n);
    else if (kind === "spec") bag.specials[name] = Number(n);
    else if (kind === "bait") bag.bait[name] = Number(n);
    else if (kind === "recipe") bag.recipes.push(name);
  }
  if (stove[0]) bag.cooking = { food: stove[0].food, readyAt: Number(stove[0].at) + Number(stove[0].ms ?? COOK_MS) };
  // Which brand of each gear a catch would use (the camera's clear-photo odds go by it).
  const { gearToUse } = await import("@/lib/brands");
  const labels = new Map<string, { brand: BrandId; n: number }[]>();
  for (const { item, n } of items) {
    const m = /^brand:([a-z-]+):([a-z]+)$/.exec(item);
    if (!m) continue;
    labels.set(m[1]!, [...(labels.get(m[1]!) ?? []), { brand: m[2] as BrandId, n: Number(n) }]);
  }
  bag.using = {};
  for (const [kind, n] of Object.entries(bag.gear)) {
    const b = gearToUse(Number(n), labels.get(kind) ?? []);
    if (b) bag.using[kind as GearKind] = b.id;
  }
  return bag;
}

/** The bag, for other server modules (the chest). */
export async function bagOf(sql: Sql, userId: string): Promise<HuntBag> {
  return bagFor(sql, userId);
}

/** What's in your bag, the bait you've got out, and where you've picked up today. */
export const huntBag = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<HuntBag> => bagFor(await openSql(), context.userId));

/**
 * A trail camera from your bag (bought, or picked up at an outdoor store), unpacked to put out as a
 * trail cam: one comes out of the bag. The phone then adds it to its trail cams (trail-cams.ts) and places it.
 */
export const unpackTrailCam = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<HuntBag> => {
    const sql = await openSql();
    const kind: GearKind = "trail-cam";
    // Which one goes (a brand's label with it), the same way a catch picks.
    const { gearToUse } = await import("@/lib/brands");
    const labels = await sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${context.userId} and item like ${`brand:${kind}:%`} and n > 0`;
    const have = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${context.userId} and item = ${gearItem(kind)} and n > 0`;
    const took = await sql<{ n: number }>`update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${gearItem(kind)} and n > 0 returning n`;
    if (!took.length) throw new Error("There's no trail camera in your bag.");
    const best = gearToUse(Number(have[0]?.n ?? 0), labels.map((l) => ({ brand: l.item.split(":")[2] as BrandId, n: Number(l.n) })));
    if (best) await (await import("@/lib/bounty")).dropLabel(sql, context.userId, kind, best.id);
    return bagFor(sql, context.userId);
  });

type Where = { tile: string; lat: number; lon: number; accuracy: number | null; mocked: boolean; /** How fast the phone says you were going. */ mph?: number | null };
function readWhere(row: Record<string, unknown>): Where {
  const tile = String(row.tile ?? "");
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!TILE_RE.test(tile) || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown spot");
  const accuracy = row.accuracy == null ? null : Number(row.accuracy);
  const mph = row.mph == null ? null : Number(row.mph);
  return { tile, lat, lon, accuracy: accuracy != null && Number.isFinite(accuracy) ? accuracy : null, mocked: row.mocked === true, mph: mph != null && Number.isFinite(mph) ? mph : null };
}

/** A place's pickup reach in feet (hunt-reach.ts): kept, or the plain 100 until it's been looked up. */
async function reachOf(sql: Sql, sup: Supply): Promise<number> {
  const { reachLookup } = await import("@/lib/hunt-reach");
  if (!reachLookup(sup)) return PICKUP_FEET;
  const rows = await sql<{ feet: number }>`select feet from cryptid_reach where supply_id = ${sup[0]}`;
  return Number(rows[0]?.feet ?? PICKUP_FEET);
}

/**
 * How far pickups reach at these places (feet): a big store's whole building. Looks up at most a
 * few new ones per ask (from their outlines on OpenStreetMap); the rest come back as they're found.
 */
export const supplyReach = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { tile?: unknown; ids?: unknown };
    const tile = String(row.tile ?? "");
    if (!TILE_RE.test(tile)) throw new Error("Unknown area");
    const ids = Array.isArray(row.ids) ? row.ids.map(String).filter((id) => SPOT_RE.test(id)).slice(0, 40) : [];
    return { tile, ids };
  })
  .handler(async ({ data }): Promise<Record<string, number>> => {
    const sql = await openSql();
    const tile = await serverTile(sql, data.tile);
    const sups = (tile?.supplies ?? []).filter((p) => data.ids.includes(p[0]));
    const { reachLookup, reachQuery, reachFrom } = await import("@/lib/hunt-reach");
    const out: Record<string, number> = {};
    const kept = sups.length
      ? await sql<{ supply_id: string; feet: number }>`select supply_id, feet from cryptid_reach where supply_id = any(${sups.map((p) => p[0])}::text[])`
      : [];
    for (const k of kept) out[k.supply_id] = Number(k.feet);
    let looked = 0;
    const started = Date.now();
    for (const sup of sups) {
      if (out[sup[0]] != null) continue;
      if (!reachLookup(sup)) {
        out[sup[0]] = PICKUP_FEET;
        continue;
      }
      // A few per ask, and not past 25 seconds (a server call may run 60).
      if (looked >= 4 || Date.now() - started > 25_000) continue;
      looked++;
      try {
        const { askOverpass } = await import("@/lib/spots.server");
        const shapes = (await askOverpass(reachQuery(sup), "pickup reach", 20_000)) as unknown as import("@/lib/hunt-reach").OsmShape[];
        const feet = reachFrom(sup, shapes);
        await sql`
          insert into cryptid_reach (supply_id, feet) values (${sup[0]}, ${feet})
          on conflict (supply_id) do update set feet = ${feet}, looked_at = now()
        `;
        out[sup[0]] = feet;
      } catch {
        // Overpass busy: the plain reach for now, asked again next time.
      }
    }
    return out;
  });

/**
 * Pick up gear or ingredients: "start" when you get there, "finish" 20 seconds later (still there).
 * Each place hands out once a day: its gear, or (a place to eat) its ingredient plus a local
 * specialty for one of its region's foods.
 */
export const pickUp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const supply = String(row.supply ?? "");
    if (!SPOT_RE.test(supply)) throw new Error("Unknown place");
    return { ...readWhere(row), supply, phase: row.phase === "finish" ? ("finish" as const) : ("start" as const), at: readAt(row) };
  })
  .handler(async ({ context, data }): Promise<{ startedAt?: number; items?: string[]; bag?: HuntBag }> => {
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    const sql = await openSql();
    const tile = await serverTile(sql, data.tile);
    const sup = tile?.supplies.find((p) => p[0] === data.supply);
    if (!sup) throw new Error("That place isn't on the map anymore.");
    const reach = await reachOf(sql, sup);
    if (feetBetween(data.lat, data.lon, sup[3], sup[4]) > reach + slackFeet(data.accuracy)) throw new Error(reach > PICKUP_FEET ? "Get closer: it's anywhere inside the ring." : "Get closer: it's within 100 feet.");
    const { PICKUP_MAX_MPH } = await import("@/lib/hunt-reach");
    if (data.mph != null && data.mph > PICKUP_MAX_MPH) throw new Error(`Slow down: you can pick up going ${PICKUP_MAX_MPH} mph or less.`);
    const now = data.at ?? Date.now();
    const day = pickupDay(now);
    const had = await sql<{ started: number; done: number | null; start_lat: number | null; start_lon: number | null }>`
      select (extract(epoch from started_at) * 1000)::float8 as started, (extract(epoch from done_at) * 1000)::float8 as done, start_lat, start_lon
      from cryptid_pickups where user_id = ${context.userId} and supply_id = ${sup[0]} and day = ${day}
    `;
    if (had[0]?.done != null) throw new Error("You've picked up here today. Come back tomorrow.");
    if (data.phase === "start") {
      await sql`
        insert into cryptid_pickups (user_id, supply_id, day, start_lat, start_lon, started_at) values (${context.userId}, ${sup[0]}, ${day}, ${data.lat}, ${data.lon}, ${ts(now)})
        on conflict (user_id, supply_id, day) do update set started_at = ${ts(now)}, start_lat = ${data.lat}, start_lon = ${data.lon} where cryptid_pickups.done_at is null
      `;
      return { startedAt: now };
    }
    // Quick feet (a charm): quicker pickups.
    const pickupSecs = PICKUP_SECONDS * (1 - effectsOf(await wornKinds(sql, context.userId)).quick);
    if (!had[0] || now - Number(had[0].started) < (pickupSecs - 2) * 1000) throw new Error(`Hang on: it takes ${Math.round(pickupSecs)} seconds.`);
    // Not driving past: from where it started to here, 15 mph or less on average (GPS wobble allowed for).
    if (had[0].start_lat != null && had[0].start_lon != null) {
      const feet = Math.max(0, feetBetween(Number(had[0].start_lat), Number(had[0].start_lon), data.lat, data.lon) - 2 * slackFeet(data.accuracy));
      const secs = Math.max(1, (now - Number(had[0].started)) / 1000);
      if ((feet / secs) * (3600 / 5280) > PICKUP_MAX_MPH) throw new Error(`Slow down: you can pick up going ${PICKUP_MAX_MPH} mph or less.`);
    }
    // What it hands out: [item, cap, name].
    const gets: [string, number, string][] = [];
    if (isIngredient(sup[1])) {
      gets.push([ingItem(sup[1]), INGREDIENT_CAP, INGREDIENT_NAMES[sup[1]]]);
      const { huntStateOf } = await import("@/lib/hunt-states");
      const local = specialAt(sup[0], huntStateOf(sup[3], sup[4]), day);
      if (local) gets.push([specItem(local.special), INGREDIENT_CAP, local.special]);
    } else {
      gets.push([gearItem(sup[1]), gearCap((await userLevel(sql, context.userId)).level), GEAR_NAMES[sup[1]]]);
    }
    const held = await sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${context.userId} and item = any(${gets.map((g) => g[0])})`;
    const heldOf = (item: string) => Number(held.find((h) => h.item === item)?.n ?? 0);
    const fits = gets.filter(([item, cap]) => heldOf(item) < cap);
    if (!fits.length) throw new Error(`Your bag can't hold more ${gets.map((g) => g[2].toLowerCase()).join(" or ")} (${gets[0]![1]}). Use some first.`);
    const claimed = await sql`
      update cryptid_pickups set done_at = ${ts(now)}, item = ${fits.map((f) => f[0]).join(",")}
      where user_id = ${context.userId} and supply_id = ${sup[0]} and day = ${day} and done_at is null returning day
    `;
    if (!claimed[0]) throw new Error("You've picked up here today. Come back tomorrow.");
    // A truffle pig along (fed): sometimes a second helping at places to eat.
    const pet = await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 }));
    // Food stock shareholders: sometimes a second helping of that food, too.
    const helping = isIngredient(sup[1]) ? (await import("@/lib/exchange")).helpingChance(await (await import("@/lib/stocks")).sharesOf(sql, context.userId), sup[1]) : 0;
    const twice = isIngredient(sup[1]) && (Math.random() < (await import("@/lib/station")).pigChance((await import("@/lib/station")).boostOf(pet, "pig")) || Math.random() < helping);
    for (const [item, cap] of fits) {
      await sql`
        insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${item}, ${twice ? 2 : 1})
        on conflict (user_id, item) do update set n = least(cryptid_bag.n + ${twice ? 2 : 1}, ${cap})
      `;
      // Gear from a place comes in the brand that place stocks (brands.ts placeBrand).
      if (item.startsWith("gear:")) {
        const { placeBrand } = await import("@/lib/brands");
        const brand = placeBrand(sup[0], item.slice(5) as never);
        if (brand) await (await import("@/lib/bounty")).addLabel(sql, context.userId, item.slice(5), brand, false);
      }
    }
    return { items: fits.map((f) => f[0]), bag: await bagFor(sql, context.userId) };
  });

/**
 * Cook bait from what's in your bag: its common ingredients and (a regional food) its local
 * specialty. It takes 20 minutes, one dish at a time, then it's in your bag ready to set out.
 */
export const cookBait = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const food = String((input as { food?: unknown })?.food ?? "");
    if (!RECIPES[food] && !secretByFood.has(food)) throw new Error("Unknown recipe");
    return { food, at: readAt((input ?? {}) as Record<string, unknown>) };
  })
  .handler(async ({ context, data }): Promise<HuntBag> => {
    const sql = await openSql();
    const bag = await bagFor(sql, context.userId);
    if (bag.cooking) throw new Error(`${bag.cooking.food} is still cooking.`);
    if ((bag.bait[data.food] ?? 0) >= BAIT_CAP) throw new Error(`You've got all the ${data.food.toLowerCase()} you can carry (${BAIT_CAP}).`);
    // A secret recipe (Squatchslist): only once you've learned it.
    const secret = secretByFood.get(data.food);
    if (secret && !bag.recipes.includes(secret.id)) throw new Error("You don't know that recipe. It's on Squatchslist, sometimes.");
    const recipe: Recipe = secret ? { special: null, needs: secret.needs } : RECIPES[data.food]!;
    const needs: [string, number, string][] = Object.entries(recipe.needs).map(([k, n]) => [ingItem(k as Ingredient), n!, INGREDIENT_NAMES[k as Ingredient]]);
    if (recipe.special) needs.push([specItem(recipe.special), 1, recipe.special]);
    // Take it all, or none.
    const taken: [string, number][] = [];
    for (const [item, n, name] of needs) {
      const rows = await sql`update cryptid_bag set n = n - ${n} where user_id = ${context.userId} and item = ${item} and n >= ${n} returning n`;
      if (!rows[0]) {
        for (const [back, m] of taken) await sql`update cryptid_bag set n = n + ${m} where user_id = ${context.userId} and item = ${back}`;
        throw new Error(`You need ${n > 1 ? `${n} ` : ""}${name.toLowerCase()} for ${data.food.toLowerCase()}.`);
      }
      taken.push([item, n]);
    }
    // Quicker at higher levels.
    // A pygmy goat along (fed): it all cooks faster.
    const pet = await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 }));
    const goat = (await import("@/lib/station")).goatX((await import("@/lib/station")).boostOf(pet, "goat"));
    // A bait cooler (kit): faster still, more so from a better brand.
    const coolerQ = await (await import("@/lib/bounty")).kitQuality(sql, context.userId, "bait-cooler").catch(() => 0);
    const cooler = coolerQ ? (await import("@/lib/photo-market")).COOLER_X(coolerQ) : 1;
    // The Kitchen set out in your room: 15% faster.
    const kitchen = (await (await import("@/lib/pets")).roomSets(sql, context.userId).catch((): string[] => [])).includes("kitchen") ? 0.85 : 1;
    // BAIT shareholders cook a little faster.
    const bait = (await import("@/lib/exchange")).cookX(await (await import("@/lib/stocks")).sharesOf(sql, context.userId));
    const ms = Math.round(COOK_MS * (1 - perksFor((await userLevel(sql, context.userId)).level).craftCut) * (1 - effectsOf(await wornKinds(sql, context.userId)).nose) * goat * kitchen * bait * cooler);
    // Started with no signal: it's been on the stove since then.
    await sql`insert into cryptid_cooking (id, user_id, food, ms, started_at) values (${`ck-${crypto.randomUUID()}`}, ${context.userId}, ${data.food}, ${ms}, ${ts(data.at ?? Date.now())})`;
    return bagFor(sql, context.userId);
  });

/**
 * Set bait out at the hunt spot you're at. It calls a creature that eats it and would turn up
 * here (its habitat, its states, its time of day and season): it arrives in 15 minutes and waits
 * two hours, for you only. One bait out at a time.
 */
export const setBait = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const spot = String(row.spot ?? "");
    const food = String(row.food ?? "").slice(0, 60);
    if (!SPOT_RE.test(spot) || !food) throw new Error("Unknown spot");
    // Set out with no signal: the phone named it (so it knew what would come) and kept the time.
    const id = row.id == null ? null : String(row.id);
    if (id != null && !BAIT_ID_RE.test(id)) throw new Error("Unknown bait");
    return { ...readWhere(row), spot, food, id, at: readAt(row) };
  })
  .handler(async ({ context, data }): Promise<HuntBag> => {
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    const setAt = data.at ?? Date.now();
    const sql = await openSql();
    const spots = await serverSpots(sql, data.tile);
    const spot = spots?.find((p) => p[0] === data.spot);
    if (!spots || !spot) throw new Error("That spot isn't on the map anymore.");
    if (feetBetween(data.lat, data.lon, spot[3], spot[4]) > SIGHT_FEET + slackFeet(data.accuracy)) throw new Error("Get closer: set it within 100 feet of the spot.");
    const out = await activeBait(sql, context.userId, setAt);
    if (out) throw new Error(`You've already got bait out${out.spot_name ? ` at ${out.spot_name}` : ""}.`);
    const { huntStateOf } = await import("@/lib/hunt-states");
    const state = huntStateOf(spot[3], spot[4]);
    const id = data.id ?? `cb-${crypto.randomUUID()}`;
    if (data.id && (await sql`select id from cryptid_baits where id = ${data.id}`)[0]) throw new Error("That bait's already out.");
    const callers = baitCallers(data.food, spot, state, setAt + BAIT_ARRIVES_MS, (c) => isLegendSpot(c, spot, spots));
    // A secret recipe that doesn't work (a dud, or a "sometimes" on an off day): it's set out, and nothing comes.
    const secret = secretByFood.get(data.food);
    const flop = secret && (secret.effect === "dud" || (secret.effect === "sometimes" && hash(`${id}|works`) % 2 === 0));
    const pick = flop ? null : baitPick(callers, id);
    if (!pick && secret && (flop || !callers.length)) {
      const used = await sql`update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${baitItem(data.food)} and n > 0 returning n`;
      if (!used[0]) throw new Error(`You're out of ${data.food.toLowerCase()}.`);
      await sql`delete from cryptid_bag where user_id = ${context.userId} and item = ${baitItem(data.food)} and n <= 0`;
      throw new Error(flop ? secret.fail : "You set it out. Nothing around here wanted it. Try somewhere with more going on.");
    }
    if (!pick) throw new Error(baitHint(data.food));
    const used = await sql`update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${baitItem(data.food)} and n > 0 returning n`;
    if (!used[0]) throw new Error(`You're out of ${data.food.toLowerCase()}.`);
    await sql`
      insert into cryptid_baits (id, user_id, food, kind, spot_id, tile, spot_name, spot_kind, lat, lon, set_at)
      values (${id}, ${context.userId}, ${data.food}, ${pick.id}, ${spot[0]}, ${data.tile}, ${spot[2]}, ${spot[1]}, ${spot[3]}, ${spot[4]}, ${ts(setAt)})
    `;
    return bagFor(sql, context.userId);
  });

/** Why nothing would come: where the things that eat it turn up (without naming them). */
function baitHint(food: string) {
  const eaters = [...creatureById.values()].filter((c) => c.bait === food && !c.sacred);
  const habitats = [...new Set(eaters.flatMap((c) => (c.tier === "legendary" ? [] : c.habitats)))].map((h) => HUNT_KIND_NAMES[h].toLowerCase());
  const states = [...new Set(eaters.flatMap((c) => c.states ?? (c.state ? [c.state] : [])))];
  const where = [habitats.length ? `at a ${habitats.slice(0, 3).join(", ")}` : "", states.length ? `in ${states.slice(0, 6).join(", ")}` : ""].filter(Boolean).join(" ");
  return `Nothing that eats ${food.toLowerCase()} would come here right now.${where ? ` Try ${where}` : ""}${eaters.some((c) => c.when !== "any") ? ", at the right time of day" : ""}.`;
}

/** Catch what came to your bait: at its spot, after it's arrived and before it wanders off. */
async function baitCatch(userId: string, baitId: string, data: { lat: number; lon: number; accuracy: number | null; county: string; at?: number | null }): Promise<Specimen> {
  const sql = await openSql();
  const rows = await sql<BaitRow>`
    select id, food, kind, spot_id, tile, spot_name, spot_kind, lat, lon,
           (extract(epoch from set_at) * 1000)::float8 as at, (extract(epoch from caught_at) * 1000)::float8 as caught
    from cryptid_baits where id = ${baitId} and user_id = ${userId}
  `;
  const bait = rows[0];
  if (!bait) throw new Error("That bait's gone.");
  if (bait.caught != null) throw new Error("You already caught what came to that bait.");
  const now = data.at ?? Date.now();
  if (now < Number(bait.at) + BAIT_ARRIVES_MS) throw new Error("It isn't here yet.");
  if (now > Number(bait.at) + BAIT_ARRIVES_MS + BAIT_STAYS_MS) throw new Error("It waited a while, then wandered off.");
  if (feetBetween(data.lat, data.lon, Number(bait.lat), Number(bait.lon)) > SIGHT_FEET + slackFeet(data.accuracy)) throw new Error("Get closer: it's at the bait.");
  const creature = creatureById.get(bait.kind);
  if (!creature) throw new Error("That bait's gone.");
  await catchChecks(sql, userId, creature, Number(bait.lat), Number(bait.lon), now);
  // Claim the bait, then the gear (giving the bait back if the gear isn't there).
  const claimed = await sql`update cryptid_baits set caught_at = ${ts(now)} where id = ${bait.id} and caught_at is null returning id`;
  if (!claimed[0]) throw new Error("You already caught what came to that bait.");
  let used: GearKind[];
  try {
    used = await spendGear(sql, userId, creature);
  } catch (err) {
    // Missing gear: the bait's still out. Gear that let you down: it got away, bait and all.
    if (!(err instanceof GearFailed)) await sql`update cryptid_baits set caught_at = null where id = ${bait.id}`;
    throw err;
  }
  const { huntStateOf } = await import("@/lib/hunt-states");
  const { traits, notable } = traitsFor(creature, `bait:${bait.id}`);
  const id = `cs-${crypto.randomUUID()}`;
  try {
    const made = await sql`
      insert into cryptid_specimens (id, user_id, kind, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable, caught_at)
      values (${id}, ${userId}, ${creature.id}, ${`bait:${bait.id}`}, ${bait.spot_name}, ${bait.spot_kind}, ${huntStateOf(Number(bait.lat), Number(bait.lon)) ?? ""}, ${data.county},
              ${Number(bait.lat)}, ${Number(bait.lon)}, ${windowOf(now)}, ${JSON.stringify(traits)}::jsonb, ${notable ? JSON.stringify(notable) : null}::jsonb, ${ts(now)})
      returning *, (extract(epoch from caught_at) * 1000)::float8 as at
    `;
    return afterCatch(sql, userId, creature, rowToSpecimen(made[0] as Record<string, unknown>));
  } catch (err) {
    await giveBackGear(sql, userId, used);
    await sql`update cryptid_baits set caught_at = null where id = ${bait.id}`.catch(() => undefined);
    throw err;
  }
}

/** The creature art on R2 (hunt/art/index.json, kept a few minutes). */
let artIndex: { at: number; index: Record<string, string> } | null = null;

export type ArtLinks = Record<string, { v: string; full: string; thumb: string }>;

/**
 * Creature drawings: for each creature that has one, its version and signed links (good for two
 * days). Phones keep each version they load, so they only ask for links to new or changed ones.
 */
export const huntArt = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async (): Promise<{ art: ArtLinks }> => {
    const { filesOn, linkTo, readText } = await import("@/lib/files.server");
    if (!filesOn()) return { art: {} };
    if (!artIndex || Date.now() - artIndex.at > 5 * 60_000) {
      const text = await readText("hunt/art/index.json").catch(() => null);
      let index: Record<string, string> = {};
      try {
        index = text ? (JSON.parse(text) as Record<string, string>) : {};
      } catch {
        index = {};
      }
      artIndex = { at: Date.now(), index };
    }
    const art: ArtLinks = {};
    for (const [id, v] of Object.entries(artIndex.index)) {
      if (!creatureById.has(id) || !/^[a-f0-9]{12}$/.test(v)) continue;
      const [full, thumb] = await Promise.all([linkTo(`hunt/art/${id}.${v}.webp`), linkTo(`hunt/art/${id}.${v}-t.webp`)]);
      art[id] = { v, full, thumb };
    }
    return { art };
  });

/** Rolled traits, except for a sacred figure: met as it is, with no size, temper or nickname. */
function traitsFor(creature: Creature | undefined, seed?: string) {
  if (creature?.sacred) return { traits: { size: "", markings: "", temperament: "" }, notable: null };
  return rollTraits(seed ? seededRandom(seed) : () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
}

/** A lab catch (test app only): whatever creature was asked for, right where you are, marked as a test. */
async function labCatch(userId: string, kind: string, lat: number, lon: number, county: string, seed?: string): Promise<Specimen> {
  const sql = await openSql();
  const { huntStateOf } = await import("@/lib/hunt-states");
  const { traits, notable } = traitsFor(creatureById.get(kind), seed);
  const id = `cs-${crypto.randomUUID()}`;
  const rows = await sql`
    insert into cryptid_specimens (id, user_id, kind, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable, test)
    values (${id}, ${userId}, ${kind}, ${`lab:${crypto.randomUUID()}`}, ${"Lab Trail"}, ${"woods"}, ${huntStateOf(lat, lon) ?? ""}, ${county},
            ${lat}, ${lon}, ${windowOf(Date.now())}, ${JSON.stringify(traits)}::jsonb, ${notable ? JSON.stringify(notable) : null}::jsonb, true)
    returning *, (extract(epoch from caught_at) * 1000)::float8 as at
  `;
  const specimen = rowToSpecimen(rows[0] as Record<string, unknown>);
  // The lab finds specimens much more often (lab jars: never on the real shelf).
  if (!creatureById.get(kind)?.sacred && Math.random() < LAB_FIND) {
    await addRelic(sql, userId, `${LAB_PREFIX}${kind}`);
    return { ...specimen, found: kind };
  }
  return specimen;
}

/** The test app's lab: its specimens and charms are kept apart ("lab:<creature>"), shown only there, and never give real XP or powers on the server. */
const LAB_PREFIX = "lab:";
const LAB_FIND = 0.25;
const realKind = (kind: string) => kind.replace(/^lab:/, "");

/** A spot can be in a neighboring tile when you're near a tile's edge. */
function huntTilesNearOk(data: { lat: number; lon: number; tile: string }) {
  const d = 1 / 69;
  for (const [a, b] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]] as const) {
    if (huntTile(data.lat + a, data.lon + b / Math.cos((data.lat * Math.PI) / 180)) === data.tile) return true;
  }
  return false;
}

/** Your specimens. Lab catches (test app) only when asked for. */
export const mySpecimens = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ lab: ((input ?? {}) as { lab?: unknown }).lab === true }))
  .handler(async ({ context, data }): Promise<Specimen[]> => {
    const sql = await openSql();
    const rows = await sql`
      select *, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens
      where user_id = ${context.userId} and (${data.lab} or not test) order by caught_at desc limit 2000
    `;
    return rows.map((row) => rowToSpecimen(row as Record<string, unknown>));
  });

/** Development only (browser tests): put an area's spots on R2 without OpenStreetMap. */
export const devHuntSpots = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { tile?: unknown; spots?: unknown; supplies?: unknown };
    return { tile: String(row.tile ?? ""), spots: readSpots(row.spots), supplies: readSupplies(row.supplies) };
  })
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const { writeText } = await import("@/lib/files.server");
    const key = tileKey(data.tile);
    await writeText(key, JSON.stringify({ spots: data.spots, supplies: data.supplies } satisfies HuntTile));
    await sql`
      insert into cryptid_spots (tile, file_key, looked_at, spots_n) values (${data.tile}, ${key}, now(), ${data.spots.length})
      on conflict (tile) do update set file_key = excluded.file_key, looked_at = now(), spots_n = excluded.spots_n, tried_at = null
    `;
    tileCache.delete(data.tile);
    return { ok: true };
  });

/** Development only (browser tests): make your bait out (and your cooking) older, as if its time had passed. */
export const devAgeBait = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ minutes: Math.min(600, Math.max(0, Number((input as { minutes?: unknown })?.minutes ?? 0))) }))
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`update cryptid_baits set set_at = set_at - make_interval(mins => ${data.minutes}) where user_id = ${context.userId} and caught_at is null`;
    await sql`update cryptid_cooking set started_at = started_at - make_interval(mins => ${data.minutes}) where user_id = ${context.userId} and collected_at is null`;
    return { ok: true };
  });

// --- Levels

/** A hunter's XP and level: catches, firsts, streaks and clippings from their tables, and the rest from cryptid_xp. */
export async function userLevel(sql: Sql, userId: string): Promise<LevelInfo> {
  const [catches, clips, extra] = await Promise.all([
    sql<{ kind: string; at: number }>`select kind, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens where user_id = ${userId} and not test`,
    sql<{ n: number }>`select count(*)::int as n from strange_clippings where user_id = ${userId}`,
    sql<{ n: number }>`select coalesce(sum(xp), 0)::int as n from cryptid_xp where user_id = ${userId}`,
  ]);
  const parts = xpParts({ catches: catches.map((c) => ({ kind: c.kind, at: Number(c.at) })), clippings: Number(clips[0]?.n ?? 0), extra: Number(extra[0]?.n ?? 0) });
  return levelInfo(xpTotal(parts), parts);
}

/** Your level (and where your XP came from). */
export const huntLevel = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<LevelInfo> => userLevel(await openSql(), context.userId));

/**
 * XP for something besides a catch: a clear photo (of one of your catches), a trail cam sighting
 * (up to 10 a day), or catching the creature a newspaper tipped you about. Each counts once.
 */
export const awardXp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const source = String(row.source ?? "") as XpSource;
    if (source !== "clear" && source !== "sighting" && source !== "tip") throw new Error("Unknown XP");
    const ref = String(row.ref ?? "").slice(0, 120);
    if (!ref) throw new Error("Unknown XP");
    return { source, ref, specimen: row.specimen == null ? null : String(row.specimen).slice(0, 80), kind: row.kind == null ? null : String(row.kind).slice(0, 60) };
  })
  .handler(async ({ context, data }): Promise<LevelInfo> => {
    const sql = await openSql();
    if (data.source === "clear" || data.source === "tip") {
      // One of your own catches (a tip: of the creature the paper named, in the last day).
      const id = data.source === "clear" ? data.ref : data.specimen;
      const own = await sql<{ kind: string; at: number }>`
        select kind, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens where id = ${id ?? ""} and user_id = ${context.userId} and not test
      `;
      if (!own[0]) throw new Error("That isn't one of your catches.");
      if (data.source === "tip" && (own[0].kind !== data.kind || Date.now() - Number(own[0].at) > 86_400_000)) throw new Error("That isn't the creature from the paper.");
    }
    if (data.source === "sighting") {
      const today = await sql<{ n: number }>`select count(*)::int as n from cryptid_xp where user_id = ${context.userId} and source = 'sighting' and at > now() - interval '1 day'`;
      if (Number(today[0]?.n ?? 0) >= SIGHTING_XP_A_DAY) return userLevel(sql, context.userId);
    }
    await sql`
      insert into cryptid_xp (user_id, source, ref, xp) values (${context.userId}, ${data.source}, ${data.ref}, ${XP_FOR[data.source]})
      on conflict do nothing
    `;
    return userLevel(sql, context.userId);
  });

export type HuntBoardRow = { id: string; name: string; me: boolean; level: number; rank: string; xp: number; catches: number; kinds: number; charms: string[] };

/** You and your friends: level, rank and catches. */
export const huntBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<HuntBoardRow[]> => {
    const sql = await openSql();
    const people = await sql<{ id: string; name: string }>`
      select ${context.userId}::text as id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'You') as name
      from (select 1) x left join profiles p on p.user_id = ${context.userId} left join "user" u on u.id = ${context.userId}
      union all
      select f.friend_id as id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'Friend') as name
      from friendships f left join profiles p on p.user_id = f.friend_id left join "user" u on u.id = f.friend_id
      where f.user_id = ${context.userId}
    `;
    const rows = await Promise.all(
      people.slice(0, 200).map(async (person) => {
        const [info, counts, charms] = await Promise.all([
          userLevel(sql, person.id),
          sql<{ n: number; k: number }>`select count(*)::int as n, count(distinct kind)::int as k from cryptid_specimens where user_id = ${person.id} and not test`,
          wornKinds(sql, person.id),
        ]);
        return { id: person.id, name: person.name, me: person.id === context.userId, level: info.level, rank: info.rank, xp: info.xp, catches: Number(counts[0]?.n ?? 0), kinds: Number(counts[0]?.k ?? 0), charms };
      }),
    );
    return rows.sort((a, b) => b.xp - a.xp || b.catches - a.catches);
  });

// --- The Shelf: specimens and charms

/** The charms someone's wearing (ready ones), by creature. */
async function wornKinds(sql: Sql, userId: string): Promise<string[]> {
  const rows = await sql<{ kind: string }>`select kind from cryptid_charms where user_id = ${userId} and worn and ready_at <= now() and kind not like 'lab:%'`;
  return rows.map((r) => r.kind);
}

/** Put a specimen in a jar. */
async function addRelic(sql: Sql, userId: string, kind: string) {
  await sql`
    insert into cryptid_relics (user_id, kind, n, found) values (${userId}, ${kind}, 1, 1)
    on conflict (user_id, kind) do update set n = cryptid_relics.n + 1, found = cryptid_relics.found + 1
  `;
}

/** After a catch: XP from the charms you're wearing, and now and then a specimen. */
async function afterCatch(sql: Sql, userId: string, creature: Creature, specimen: Specimen): Promise<Specimen> {
  const fx = effectsOf(await wornKinds(sql, userId));
  if (fx.xp > 0) {
    const bonus = Math.max(1, Math.round(XP_FOR_TIER[creature.tier] * fx.xp));
    await sql`insert into cryptid_xp (user_id, source, ref, xp) values (${userId}, 'charm', ${specimen.id}, ${bonus}) on conflict do nothing`.catch(() => undefined);
  }
  // A bloodhound along (fed): jars turn up more often.
  const pet = await (await import("@/lib/pets")).petBoost(sql, userId).catch(() => ({ species: null, strength: 0 }));
  const nose = (await import("@/lib/station")).houndX((await import("@/lib/station")).boostOf(pet, "hound"));
  const jar = !creature.sacred && Math.random() < FIND_ON_CATCH[creature.tier] * (1 + fx.lucky) * nose;
  if (jar) await addRelic(sql, userId, creature.id);
  // Your pet along (fed) earns XP: the catch, a legendary, a group hunt, a jar.
  const { PET_XP } = await import("@/lib/station");
  // (Lab catches count too, so the test app can try it.)
  const petUp = await (await import("@/lib/pets")).petXp(sql, userId, (creature.tier === "legendary" ? PET_XP.legendary : PET_XP.catch) + (specimen.form === "group" ? PET_XP.group : 0) + (jar ? PET_XP.jar : 0)).catch(() => null);
  return { ...specimen, ...(jar ? { found: creature.id } : {}), ...(petUp ? { petUp } : {}) };
}

export type Shelf = {
  relics: { kind: string; n: number; found: number }[];
  charms: { id: string; kind: string; readyAt: number; worn: boolean }[];
  slots: number;
  level: number;
};

async function shelfFor(sql: Sql, userId: string, lab = false): Promise<Shelf> {
  const [relics, charms, info] = await Promise.all([
    sql<{ kind: string; n: number; found: number }>`select kind, n, found from cryptid_relics where user_id = ${userId} and found > 0 and (${lab} or kind not like 'lab:%') order by kind`,
    sql<{ id: string; kind: string; ready: number; worn: boolean }>`
      select id, kind, worn, (extract(epoch from ready_at) * 1000)::float8 as ready from cryptid_charms where user_id = ${userId} and (${lab} or kind not like 'lab:%') order by made_at
    `,
    userLevel(sql, userId),
  ]);
  return {
    relics: relics.map((r) => ({ kind: r.kind, n: Number(r.n), found: Number(r.found) })),
    charms: charms.map((c) => ({ id: c.id, kind: c.kind, readyAt: Number(c.ready), worn: Boolean(c.worn) })),
    slots: charmSlots(info.level),
    level: info.level,
  };
}

/** Your Shelf: the specimens you've found and the charms you've made. */
export const huntShelf = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ lab: ((input ?? {}) as { lab?: unknown }).lab === true }))
  .handler(async ({ context, data }): Promise<Shelf> => shelfFor(await openSql(), context.userId, data.lab));

/** The test app's lab: find a specimen of any creature (a lab jar). */
export const labSpecimen = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const kind = String((input as { kind?: unknown })?.kind ?? "");
    if (!creatureById.has(kind) || creatureById.get(kind)?.sacred) throw new Error("Unknown creature");
    return { kind };
  })
  .handler(async ({ context, data }): Promise<Shelf> => {
    const sql = await openSql();
    await addRelic(sql, context.userId, `${LAB_PREFIX}${data.kind}`);
    return shelfFor(sql, context.userId, true);
  });

/** Make a charm from one of a creature's specimens (it takes a while, quicker as you level up). */
export const craftCharm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const kind = String((input as { kind?: unknown })?.kind ?? "");
    if (!creatureById.has(realKind(kind))) throw new Error("Unknown specimen");
    return { kind, at: readAt((input ?? {}) as Record<string, unknown>) };
  })
  .handler(async ({ context, data }): Promise<Shelf> => {
    const sql = await openSql();
    const lab = data.kind.startsWith(LAB_PREFIX);
    // Started with no signal: it's been in the works since then.
    const from = data.at ?? Date.now();
    const took = await sql`update cryptid_relics set n = n - 1 where user_id = ${context.userId} and kind = ${data.kind} and n >= 1 returning n`;
    if (!took[0]) throw new Error("You don't have that specimen.");
    const info = await userLevel(sql, context.userId);
    const ms = Math.round(CHARM_MS * (1 - perksFor(info.level).craftCut) * (1 - effectsOf(await wornKinds(sql, context.userId)).nose));
    // Lab charms are quick (it's for trying things out).
    await sql`insert into cryptid_charms (id, user_id, kind, ready_at) values (${`ch-${crypto.randomUUID()}`}, ${context.userId}, ${data.kind}, ${ts(from + (lab ? 10_000 : ms))})`;
    return shelfFor(sql, context.userId, lab);
  });

/** Put a charm on (if there's a free slot) or take it off. */
export const wearCharm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { id: String(row.id ?? "").slice(0, 60), on: row.on === true, lab: row.lab === true };
  })
  .handler(async ({ context, data }): Promise<Shelf> => {
    const sql = await openSql();
    const charm = await sql<{ ready: boolean; worn: boolean; kind: string }>`select ready_at <= now() as ready, worn, kind from cryptid_charms where id = ${data.id} and user_id = ${context.userId}`;
    if (!charm[0]) throw new Error("Unknown charm");
    const lab = data.lab || charm[0].kind.startsWith(LAB_PREFIX);
    if (data.on) {
      if (!charm[0].ready) throw new Error("It isn't finished yet.");
      const shelf = await shelfFor(sql, context.userId, lab);
      const worn = shelf.charms.filter((c) => c.worn && c.id !== data.id).length;
      if (worn >= shelf.slots) throw new Error(`You can wear ${shelf.slots} ${shelf.slots === 1 ? "charm" : "charms"} at your level. Take one off first.`);
    }
    await sql`update cryptid_charms set worn = ${data.on} where id = ${data.id} and user_id = ${context.userId}`;
    return shelfFor(sql, context.userId, lab);
  });

/**
 * Search a spot for traces: where a creature just bolted from your camera, or where something
 * you're not ready for yet has been. Once a spot a window; now and then there's a specimen.
 */
export const searchTraces = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const spot = String(row.spot ?? "");
    const tile = String(row.tile ?? "");
    const reason = row.reason === "gated" ? "gated" : "bolt";
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!SPOT_RE.test(spot) || !TILE_RE.test(tile) || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown spot");
    return { spot, tile, reason, lat, lon, preview: row.preview === true } as const;
  })
  .handler(async ({ context, data }): Promise<{ found: string | null; kind: string | null }> => {
    const sql = await openSql();
    const spots = await serverSpots(sql, data.tile);
    const spot = spots?.find((p) => p[0] === data.spot);
    if (!spots || !spot) throw new Error("That spot isn't on the map anymore.");
    if (feetBetween(data.lat, data.lon, spot[3], spot[4]) > SIGHT_FEET + 50) throw new Error("Get closer to the spot.");
    const { huntStateOf } = await import("@/lib/hunt-states");
    const win = windowOf(Date.now());
    const hunter = await userLevel(sql, context.userId);
    const mine = spawnsFor(spots, win, huntStateOf, undefined, data.preview, hunter.level).find((s) => s.spot[0] === spot[0]);
    let creature: Creature | null = null;
    if (data.reason === "bolt") creature = mine?.creature ?? null;
    else if (!mine) creature = spawnsFor(spots, win, huntStateOf, undefined, data.preview, 99).find((s) => s.spot[0] === spot[0])?.creature ?? null;
    if (!creature || creature.sacred) throw new Error("There's nothing to find here.");
    const fresh = await sql`insert into cryptid_searches (user_id, spot_id, win, reason) values (${context.userId}, ${spot[0]}, ${win}, ${data.reason}) on conflict do nothing returning win`;
    if (!fresh[0]) throw new Error("You've already searched here. Try again later.");
    const fx = effectsOf(await wornKinds(sql, context.userId));
    const pet = await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 }));
    const nose = (await import("@/lib/station")).houndX((await import("@/lib/station")).boostOf(pet, "hound"));
    const chance = (data.reason === "bolt" ? FIND_ON_BOLT : FIND_ON_SEARCH) * (1 + fx.lucky) * nose;
    if (Math.random() < chance) {
      await addRelic(sql, context.userId, creature.id);
      return { found: creature.id, kind: creature.id };
    }
    return { found: null, kind: creature.id };
  });

/** Development only (browser tests): put specimens on your shelf, and a finished charm. */
export const devShelf = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { kind: String(row.kind ?? ""), n: Math.min(9, Number(row.n) || 0), charm: row.charm === true };
  })
  .handler(async ({ context, data }): Promise<Shelf> => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    for (let i = 0; i < data.n; i++) await addRelic(sql, context.userId, data.kind);
    if (data.charm) await sql`insert into cryptid_charms (id, user_id, kind, ready_at) values (${`ch-${crypto.randomUUID()}`}, ${context.userId}, ${data.kind}, now() - interval '1 minute')`;
    return shelfFor(sql, context.userId);
  });

// --- Group hunts

export type Gathering = {
  /** Friends (and you) at this spot in the last GROUP_MINUTES, by name. */
  here: { id: string; name: string; me: boolean }[];
  /** What's turned up for the group (two or more of you), if anything. */
  creature: string | null;
  /** You've caught it already this window. */
  caught: boolean;
  /**
   * Why nothing's here for the group: nothing turned up at this spot this window, you've had your
   * group legendary today, or the team shot's minute ran out before everyone got theirs.
   */
  quiet?: "nothing" | "rested" | "missed";
  /** The team shot, once someone's taken the first one: who has to shoot, who has, and the minute. */
  team?: TeamShot;
  /** When it's worth trying again (with `quiet`): the next window, or when today's legendary wears off. */
  nextAt?: number;
};

export type TeamShot = {
  startedAt: number;
  endsAt: number;
  members: { id: string; name: string; me: boolean; shot: boolean }[];
  /** Everyone's shot: each can take the catch, with the best photo. */
  done: boolean;
  /** Whose shot is the best so far. */
  bestBy: string | null;
  bestClear: boolean;
};

const gatherInput = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const spot = String(row.spot ?? "");
  const tile = String(row.tile ?? "");
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!SPOT_RE.test(spot) || !TILE_RE.test(tile) || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown spot");
  const accuracy = row.accuracy == null ? null : Number(row.accuracy);
  return { spot, tile, lat, lon, accuracy: accuracy != null && Number.isFinite(accuracy) ? accuracy : null, preview: row.preview === true, county: String(row.county ?? "").slice(0, 60), mocked: row.mocked === true };
};

async function gatheringAt(sql: Sql, userId: string, spotId: string, win: number, preview: boolean): Promise<Gathering> {
  const since = new Date(Date.now() - GROUP_MINUTES * 60_000);
  const rows = await sql<{ user_id: string; name: string }>`
    select g.user_id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A friend') as name
    from hunt_gatherings g
    left join profiles p on p.user_id = g.user_id
    left join "user" u on u.id = g.user_id
    where g.spot_id = ${spotId} and g.at > ${since}
      and (g.user_id = ${userId} or exists (select 1 from friendships f where f.user_id = ${userId} and f.friend_id = g.user_id))
  `;
  const here = rows.map((r) => ({ id: r.user_id, name: r.name, me: r.user_id === userId }));
  const mine = here.some((h) => h.me);
  const drawn = mine ? groupCreature(spotId, win, here.length, preview) : null;
  const caught = drawn
    ? Boolean((await sql<{ ok: boolean }>`select true as ok from cryptid_specimens where user_id = ${userId} and spot_id = ${`${spotId}#group`} and win = ${win} and form = 'group'`)[0])
    : false;
  if (!mine || here.length < 2) return { here, creature: null, caught: false };
  const nextWindow = (win + 1) * WINDOW_MS;
  if (!drawn) return { here, creature: null, caught: false, quiet: "nothing", nextAt: nextWindow };
  // One group legendary a day each: had yours (somewhere else), this one's not for you today.
  if (!caught) {
    const today = await sql<{ n: number }>`
      select count(*)::int as n from cryptid_specimens
      where user_id = ${userId} and form = 'group' and caught_at > now() - interval '24 hours'
    `;
    const had = Number(today[0]?.n ?? 0);
    if (had >= GROUP_PER_DAY) {
      // The day's allowance comes back 24 hours after the catch that'll drop out first.
      const oldest = await sql<{ until: number }>`
        select (extract(epoch from caught_at + interval '24 hours') * 1000)::float8 as until from cryptid_specimens
        where user_id = ${userId} and form = 'group' and caught_at > now() - interval '24 hours'
        order by caught_at offset ${had - GROUP_PER_DAY} limit 1
      `;
      return { here, creature: null, caught: false, quiet: "rested", ...(oldest[0] ? { nextAt: oldest[0].until } : {}) };
    }
  }
  const team = await teamShotAt(sql, userId, spotId, win, here);
  if (team && !team.done && Date.now() > team.endsAt && !caught) return { here, creature: null, caught: false, quiet: "missed", team, nextAt: nextWindow };
  return { here, creature: drawn.id, caught, ...(team ? { team } : {}) };
}

/** The team shot at this spot this window, if it's started. */
async function teamShotAt(sql: Sql, userId: string, spotId: string, win: number, here: { id: string; name: string }[]): Promise<TeamShot | null> {
  const round = (
    await sql<{ started: number; members: string[] }>`
      select (extract(epoch from started_at) * 1000)::float8 as started, members from group_rounds where spot_id = ${spotId} and win = ${win}
    `.catch(() => [])
  )[0];
  if (!round) return null;
  const shots = await sql<{ user_id: string; clear: boolean; score: number }>`
    select user_id, clear, score from group_shots where spot_id = ${spotId} and win = ${win} order by score desc
  `;
  const names = new Map(here.map((h) => [h.id, h.name]));
  const missing = round.members.filter((id) => !names.has(id));
  if (missing.length) for (const [id, name] of await namesOf(sql, missing)) names.set(id, name);
  const shotBy = new Set(shots.map((r) => r.user_id));
  const members = round.members.map((id) => ({ id, name: names.get(id) ?? "A friend", me: id === userId, shot: shotBy.has(id) }));
  const best = shots[0];
  return {
    startedAt: round.started,
    endsAt: round.started + TEAM_SHOT_MS,
    members,
    done: members.length > 0 && members.every((m) => m.shot),
    bestBy: best ? (names.get(best.user_id) ?? "A friend") : null,
    bestClear: Boolean(best?.clear),
  };
}

async function namesOf(sql: Sql, ids: string[]) {
  const rows = await sql<{ id: string; name: string }>`
    select u.id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A friend') as name
    from "user" u left join profiles p on p.user_id = u.id where u.id = any(${ids}::text[])
  `;
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function atSpot(sql: Sql, data: ReturnType<typeof gatherInput>) {
  if (data.mocked) throw new Error("This phone is reporting a made-up location.");
  const spots = await serverSpots(sql, data.tile);
  const spot = spots?.find((p) => p[0] === data.spot);
  if (!spot) throw new Error("That spot isn't on the map anymore.");
  if (feetBetween(data.lat, data.lon, spot[3], spot[4]) > SIGHT_FEET + slackFeet(data.accuracy)) throw new Error("Get closer: gather within 100 feet of the spot.");
  return spot;
}

/** Check in at a hunt spot for a group hunt; who else is here, and what's turned up. */
export const gatherHere = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(gatherInput)
  .handler(async ({ context, data }): Promise<Gathering> => {
    const sql = await openSql();
    await atSpot(sql, data);
    const win = windowOf(Date.now());
    await sql`
      insert into hunt_gatherings (user_id, spot_id, win) values (${context.userId}, ${data.spot}, ${win})
      on conflict (user_id, spot_id, win) do update set at = now()
    `;
    return gatheringAt(sql, context.userId, data.spot, win, data.preview);
  });

/** Who's gathered at a spot (no check-in). */
export const gatheringNow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const spot = String(row.spot ?? "");
    if (!SPOT_RE.test(spot)) throw new Error("Unknown spot");
    return { spot, preview: row.preview === true };
  })
  .handler(async ({ context, data }) => gatheringAt(await openSql(), context.userId, data.spot, windowOf(Date.now()), data.preview));

/** Catch what turned up for the group (each of you catches your own). */
/**
 * Your shot of the group's legendary. The first one starts the minute; everyone gathered then
 * has to get theirs in before it's up. The best shot (and its picture) is kept for everyone.
 */
export const groupShot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const photo = typeof row.photo === "string" && row.photo.startsWith("data:image/jpeg;base64,") && row.photo.length < 900_000 ? row.photo : null;
    const odds = Math.max(1, Math.min(1_000_000, Math.round(Number(row.odds) || 1)));
    // How good it was (the same facts a catch files with bounty.ts filePhoto).
    const num = (v: unknown, lo: number, hi: number) => (v == null || !Number.isFinite(Number(v)) ? null : Math.min(hi, Math.max(lo, Number(v))));
    const shot = { clear: row.clear === true, clarity: num(row.clarity, 0.55, 1.7), framing: num(row.framing, 0, 1), lens: row.lens === true, tripod: row.tripod === true };
    return { ...gatherInput(input), photo, odds, shot };
  })
  .handler(async ({ context, data }): Promise<Gathering> => {
    const sql = await openSql();
    await atSpot(sql, data);
    const win = windowOf(Date.now());
    const g = await gatheringAt(sql, context.userId, data.spot, win, data.preview);
    if (g.quiet === "missed") throw new Error("The minute ran out before everyone got a shot, and it slipped away. Try again next window.");
    if (!g.creature) throw new Error(g.quiet === "rested" ? "You've had your legendary with friends today. Another tomorrow." : "Nothing's here for the group right now.");
    if (g.caught) throw new Error("You already caught the group's one here.");
    // Old rounds go (a day's plenty).
    await sql`delete from group_shots where at < now() - interval '1 day'`;
    await sql`delete from group_rounds where started_at < now() - interval '1 day'`;
    // The first shot starts the minute, for everyone gathered right now.
    await sql`
      insert into group_rounds (spot_id, win, members) values (${data.spot}, ${win}, ${g.here.map((h) => h.id)}::text[])
      on conflict (spot_id, win) do update set members = case when ${context.userId} = any(group_rounds.members) then group_rounds.members else array_append(group_rounds.members, ${context.userId}) end
    `;
    const round = (await sql<{ late: boolean }>`select now() > started_at + make_interval(secs => ${TEAM_SHOT_MS / 1000}) as late from group_rounds where spot_id = ${data.spot} and win = ${win}`)[0];
    if (round?.late) throw new Error("Too late: the minute's up.");
    const { shot } = data;
    // Clear beats blurry; then the sharper, better-framed one.
    const score = (shot.clear ? 1000 : 0) + (shot.clarity ?? 1) * 100 * (shot.framing ?? 0.5) + (shot.lens ? 5 : 0) + (shot.tripod ? 5 : 0);
    await sql`
      insert into group_shots (spot_id, win, user_id, clear, score, shot, odds, photo)
      values (${data.spot}, ${win}, ${context.userId}, ${shot.clear}, ${score}, ${JSON.stringify(shot)}::jsonb, ${data.odds}, ${data.photo})
      on conflict (spot_id, win, user_id) do update set clear = excluded.clear, score = excluded.score, shot = excluded.shot, odds = excluded.odds, photo = excluded.photo, at = now()
      where excluded.score > group_shots.score
    `;
    // Only the best picture is kept.
    await sql`
      update group_shots set photo = null
      where spot_id = ${data.spot} and win = ${win} and photo is not null
        and user_id <> (select user_id from group_shots where spot_id = ${data.spot} and win = ${win} order by score desc, at limit 1)
    `;
    return gatheringAt(sql, context.userId, data.spot, win, data.preview);
  });

export type TeamPhoto = { url: string; clear: boolean; odds: number; at: number; by: string; shot: { clarity: number | null; framing: number | null; lens: boolean; tripod: boolean } };

export const catchGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(gatherInput)
  .handler(async ({ context, data }): Promise<Specimen & { members: string[]; photo: TeamPhoto | null }> => {
    const sql = await openSql();
    const spot = await atSpot(sql, data);
    const win = windowOf(Date.now());
    const g = await gatheringAt(sql, context.userId, data.spot, win, data.preview);
    if (!g.creature)
      throw new Error(
        g.quiet === "rested"
          ? "You've had your legendary with friends today. Another tomorrow."
          : g.quiet === "nothing"
            ? "Nothing big turned up here this time."
            : g.quiet === "missed"
              ? "The minute ran out before everyone got a shot, and it slipped away. Try again next window."
              : "It takes at least two of you here to draw it out.",
      );
    if (g.caught) throw new Error("You already caught the group's one here.");
    // A team photo: everyone gathered when it started has to have their shot in.
    if (!g.team?.done) throw new Error("Everyone gathered has to get their shot in first.");
    const creature = creatureById.get(g.creature)!;
    const { huntStateOf } = await import("@/lib/hunt-states");
    const { traits, notable } = traitsFor(creature, `${spot[0]}|${win}|group|${context.userId}`);
    const id = `cs-${crypto.randomUUID()}`;
    // A group catch uses its own "spot" key so it doesn't take the spot's ordinary catch this window.
    const rows = await sql`
      insert into cryptid_specimens (id, user_id, kind, form, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable)
      values (${id}, ${context.userId}, ${creature.id}, 'group', ${`${spot[0]}#group`}, ${spot[2]}, ${spot[1]}, ${huntStateOf(spot[3], spot[4]) ?? ""}, ${data.county},
              ${spot[3]}, ${spot[4]}, ${win}, ${JSON.stringify(traits)}::jsonb, ${notable ? JSON.stringify(notable) : null}::jsonb)
      on conflict (user_id, spot_id, win) do nothing
      returning *, (extract(epoch from caught_at) * 1000)::float8 as at
    `;
    if (!rows[0]) throw new Error("You already caught the group's one here.");
    const members = g.team.members.map((m) => m.name);
    await sql`insert into group_catches (specimen_id, spot_id, win, members) values (${id}, ${spot[0]}, ${win}, ${members.join(", ")}) on conflict do nothing`;
    const specimen = await afterCatch(sql, context.userId, creature, rowToSpecimen(rows[0] as Record<string, unknown>));
    // The group's best shot is everyone's.
    const best = (
      await sql<{ user_id: string; clear: boolean; odds: number; shot: TeamPhoto["shot"]; photo: string | null; at: number }>`
        select user_id, clear, odds, shot, photo, (extract(epoch from at) * 1000)::float8 as at
        from group_shots where spot_id = ${spot[0]} and win = ${win} order by score desc, at limit 1
      `
    )[0];
    const by = best ? (g.team.members.find((m) => m.id === best.user_id)?.name ?? "A friend") : "";
    const photo: TeamPhoto | null = best?.photo
      ? { url: best.photo, clear: best.clear, odds: best.odds, at: best.at, by, shot: { clarity: best.shot?.clarity ?? null, framing: best.shot?.framing ?? null, lens: Boolean(best.shot?.lens), tripod: Boolean(best.shot?.tripod) } }
      : null;
    return { ...specimen, members, photo };
  });

// --- Night recordings

export type Recording = { id: string; kind: string | null; spotName: string; at: number; sold: { to: string; amount: number } | null; price: number; radio: number | null };

/** Record the night at the hunt spot you're at (a parabolic mic, after dark, once per spot a window). */
export const recordNight = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(gatherInput)
  .handler(async ({ context, data }): Promise<{ id: string; kind: string | null }> => {
    const sql = await openSql();
    const spot = await atSpot(sql, data);
    const { isNight } = await import("@/lib/photo-market");
    if (!isNight(sunHour(Date.now(), spot[4]))) throw new Error("Come back after dark: the night's what you're recording.");
    const mic = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${context.userId} and item = 'kit:mic' and n > 0`;
    if (!mic[0]) throw new Error("You need a parabolic mic from the outfitters.");
    const win = windowOf(Date.now());
    const { huntStateOf } = await import("@/lib/hunt-states");
    const { weatherOver } = await import("@/lib/hunt-weather");
    const spots = (await serverSpots(sql, data.tile)) ?? [];
    const sky = await weatherOver(sql, data.tile, win).catch(() => null);
    const hunter = await userLevel(sql, context.userId);
    const here = spawnsFor(spots, win, huntStateOf, undefined, data.preview, hunter.level, () => sky).find((s) => s.spot[0] === spot[0]);
    // What's here, or (now and then) something at another spot nearby; else crickets.
    let kind: string | null = here && !here.creature.sacred ? here.creature.id : null;
    // A barn owl along (fed) hears farther.
    const pet = await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 }));
    // The Night Watch set out in your room: something nearby, more often.
    const watch = (await (await import("@/lib/pets")).roomSets(sql, context.userId).catch((): string[] => [])).includes("night") ? 0.15 : 0;
    const farther = Math.min(0.9, ((await import("@/lib/station")).owlChance((await import("@/lib/station")).boostOf(pet, "owl"))) + watch);
    if (!kind && Math.random() < farther) {
      const near = spawnsFor(spots.filter((s) => feetBetween(s[3], s[4], spot[3], spot[4]) < 2640), win, huntStateOf, undefined, data.preview, hunter.level, () => sky).filter((s) => !s.creature.sacred);
      kind = near.length ? near[Math.floor(Math.random() * near.length)]!.creature.id : null;
    }
    // A better mic (its brand) records clearer: the quality roll goes further.
    const micQ = await (await import("@/lib/bounty")).kitQuality(sql, context.userId, "mic").catch(() => 1);
    const micQuality = Math.min(100, Math.max(1, Math.round((1 + Math.floor(Math.random() * 100)) * (micQ || 1))));
    const id = `nr-${crypto.randomUUID()}`;
    const rows = await sql<{ id: string }>`
      insert into hunt_recordings (id, user_id, kind, quality, spot_id, spot_name, win)
      values (${id}, ${context.userId}, ${kind}, ${micQuality}, ${spot[0]}, ${spot[2]}, ${win})
      on conflict (user_id, spot_id, win) do nothing returning id
    `;
    if (!rows[0]) throw new Error("You've recorded here already. Try another spot, or later.");
    if (kind) await (await import("@/lib/pets")).petXp(sql, context.userId, (await import("@/lib/station")).PET_XP.recording).catch(() => null);
    return { id, kind };
  });

/** Your recordings, newest first, with what they'd fetch today. */
export const myRecordings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Recording[]> => recordingsFor(await openSql(), context.userId));

async function recordingsFor(sql: Sql, userId: string): Promise<Recording[]> {
    const context = { userId };
    const { recordingPrice, RADIO_EVERY_MS } = await import("@/lib/photo-market");
    const rows = await sql<{ id: string; kind: string | null; quality: number; spot_name: string; at: unknown; sold_at: unknown; sold_to: string | null; sold_for: number | null }>`
      select id, kind, quality, spot_name, at, sold_at, sold_to, sold_for from hunt_recordings where user_id = ${context.userId} order by at desc limit 50
    `;
    const radio = await sql<{ at: unknown }>`select max(sold_at) as at from hunt_recordings where user_id = ${context.userId} and sold_to = 'The Midnight Caller'`;
    const last = radio[0]?.at ? new Date(String(radio[0].at)).getTime() : 0;
    const radioOpen = !last || Date.now() - last >= RADIO_EVERY_MS;
    return rows.map((r) => {
      const c = r.kind ? (creatureById.get(r.kind) ?? null) : null;
      const price = recordingPrice(c, Number(r.quality));
      return {
        id: r.id,
        kind: r.kind,
        spotName: r.spot_name,
        at: new Date(String(r.at)).getTime(),
        sold: r.sold_at ? { to: r.sold_to ?? "", amount: Number(r.sold_for ?? 0) } : null,
        price,
        radio: c && radioOpen ? Math.round(price * 1.5) : null,
      };
    });
}

/** Sell a recording to the Bureau, or to the Midnight Caller (one a night, with something on it). */
export const sellRecording = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!/^nr-[0-9a-f-]{36}$/.test(id)) throw new Error("Unknown recording");
    return { id, to: row.to === "radio" ? ("radio" as const) : ("bureau" as const) };
  })
  .handler(async ({ context, data }): Promise<{ amount: number; to: string }> => {
    const sql = await openSql();
    const mine = (await recordingsFor(sql, context.userId)).find((r) => r.id === data.id);
    // The wallet's there before the money goes in (it starts with the free film).
    await sql`insert into hunt_wallet (user_id, cash, film) values (${context.userId}, 0, 36) on conflict (user_id) do nothing`;
    if (!mine) throw new Error("Unknown recording");
    if (mine.sold) throw new Error("You sold that one.");
    const amount = data.to === "radio" ? mine.radio : mine.price;
    if (amount == null) throw new Error("The Midnight Caller only plays one a night, and only with something on it.");
    const to = data.to === "radio" ? "The Midnight Caller" : "The Bureau";
    const rows = await sql<{ cash: number }>`
      with sold as (
        update hunt_recordings set sold_at = now(), sold_to = ${to}, sold_for = ${amount}
        where id = ${data.id} and user_id = ${context.userId} and sold_at is null returning id
      ), paid as (
        update hunt_wallet set cash = cash + ${amount} where user_id = ${context.userId} and exists (select 1 from sold) returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${amount}, 'recording', ${data.id} from sold
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error("That didn't go through.");
    return { amount, to };
  });

/** Development only (browser tests): give yourself XP. */
export const devXp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { xp: number }) => d)
  .handler(async ({ data, context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`insert into cryptid_xp (user_id, source, ref, xp) values (${context.userId}, 'dev', ${crypto.randomUUID()}, ${Math.floor(data.xp)})`;
    return userLevel(sql, context.userId);
  });
