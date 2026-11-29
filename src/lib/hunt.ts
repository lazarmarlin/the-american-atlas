/**
 * Cryptid Hunt on the server: hunt spots by map tile, catches (checked
 * again here: the right spot, the right window, close enough, slow enough,
 * under the daily cap), and your specimens.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  type Creature,
  DAILY_CAP,
  HUNT_MAX_MPH,
  SIGHT_FEET,
  creatureById,
  feetBetween,
  HUNT_TILE_ZOOM,
  huntTile,
  rollTraits,
  spawnsFor,
  windowOf,
  WINDOW_MS,
  type HuntKind,
  type HuntSpot,
  type Notable,
  type Specimen,
  type Traits,
} from "@/lib/cryptids";

const TILE_RE = /^\d{1,5}\/\d{1,5}$/;
const SPOT_RE = /^osm:[nwr]\d{1,14}$/;
const KINDS: HuntKind[] = ["woods", "high", "water", "park", "graves", "ruins", "bridge", "library"];
/** An area's spots are kept a month (for everyone), then looked up again. A lookup in progress holds the area 50 seconds. */
const KEEP_MS = 30 * 86_400_000;
const HOLD_MS = 55_000;

/** Where an area's spots are kept on R2. */
const tileKey = (tile: string) => `hunt/tiles/${HUNT_TILE_ZOOM}/${tile}.json`;

function readSpots(value: unknown): HuntSpot[] {
  const list = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is HuntSpot => Array.isArray(p) && typeof p[0] === "string" && KINDS.includes(p[1]) && typeof p[3] === "number" && typeof p[4] === "number",
  );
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
    const [{ askOverpass }, { huntQuery, spotsFromOverpass }, { writeText }] = await Promise.all([
      import("@/lib/spots.server"),
      import("@/lib/hunt-osm"),
      import("@/lib/files.server"),
    ]);
    // At most 50 seconds for all the tries (a server call may run 60).
    const spots = spotsFromOverpass(tile, await askOverpass(huntQuery(tile), "cryptid hunt", 50_000));
    const key = tileKey(tile);
    await writeText(key, JSON.stringify(spots));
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
      const fresh = row?.file_key && row.looked != null && Date.now() - Number(row.looked) < KEEP_MS && !data.missing.includes(tile);
      if (fresh) {
        links[tile] = await linkTo(row.file_key!);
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
const tileCache = new Map<string, { at: number; looked: number; spots: HuntSpot[] }>();

async function serverSpots(sql: Sql, tile: string): Promise<HuntSpot[] | null> {
  const row = await tileRow(sql, tile);
  if (!row?.file_key) return null;
  const hit = tileCache.get(tile);
  if (hit && hit.looked === Number(row.looked) && Date.now() - hit.at < 10 * 60_000) return hit.spots;
  const { readText } = await import("@/lib/files.server");
  const text = await readText(row.file_key);
  if (text == null) return null;
  const spots = readSpots(text);
  tileCache.set(tile, { at: Date.now(), looked: Number(row.looked), spots });
  if (tileCache.size > 200) tileCache.delete(tileCache.keys().next().value!);
  return spots;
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
    if (row.lab !== true && (!SPOT_RE.test(spot) || !TILE_RE.test(tile))) throw new Error("Unknown spot");
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown spot");
    const mph = row.mph == null ? null : Number(row.mph);
    const accuracy = row.accuracy == null ? null : Number(row.accuracy);
    const mocked = row.mocked === true;
    // The test app's lab: a practice catch of any creature (marked as a test, never counted).
    const lab = row.lab === true ? String(row.kind ?? "") : null;
    if (lab != null && !creatureById.has(lab)) throw new Error("Unknown creature");
    return {
      lab,
      spot,
      tile,
      lat,
      lon,
      mph: mph != null && Number.isFinite(mph) ? mph : null,
      accuracy: accuracy != null && Number.isFinite(accuracy) ? accuracy : null,
      mocked,
      county: String(row.county ?? "").slice(0, 60),
    };
  })
  .handler(async ({ context, data }): Promise<Specimen> => {
    if (data.lab) return labCatch(context.userId, data.lab, data.lat, data.lon, data.county);
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    if (data.mph != null && data.mph > HUNT_MAX_MPH) throw new Error("Too fast: stop first (no sightings above 15 mph).");
    if (huntTile(data.lat, data.lon) !== data.tile && !huntTilesNearOk(data)) throw new Error("That spot isn't near you.");
    const sql = await openSql();
    const spots = await serverSpots(sql, data.tile);
    const spot = spots?.find((p) => p[0] === data.spot);
    if (!spots || !spot) throw new Error("That spot isn't on the map anymore.");
    // Close enough: 100 feet, with a little room for a fuzzy fix (never more than 150).
    const slack = Math.min(50, Math.max(0, (data.accuracy ?? 0) * 3.28 - 30));
    if (feetBetween(data.lat, data.lon, spot[3], spot[4]) > SIGHT_FEET + slack) throw new Error("Get closer: it's within 100 feet of the spot.");
    // This window, or the one just before it for a few minutes after it turns over.
    const now = Date.now();
    const { huntStateOf } = await import("@/lib/hunt-states");
    const win = windowOf(now);
    const candidates = [win, ...(now - win * WINDOW_MS < 10 * 60_000 ? [win - 1] : [])];
    let found: { kind: string; win: number } | null = null;
    for (const w of candidates) {
      const spawn = spawnsFor(spots, w, huntStateOf).find((s) => s.spot[0] === spot[0]);
      if (spawn) {
        found = { kind: spawn.creature.id, win: w };
        break;
      }
    }
    if (!found) throw new Error("Nothing's here right now. It may have moved on.");
    const creature = creatureById.get(found.kind)!;
    // Already caught here this window?
    const dup = await sql<{ id: string }>`select id from cryptid_specimens where user_id = ${context.userId} and spot_id = ${spot[0]} and win = ${found.win}`;
    if (dup[0]) throw new Error("You already caught the one here. Another may turn up later.");
    // The daily cap per kind.
    const today = await sql<{ n: number }>`
      select count(*)::int as n from cryptid_specimens
      where user_id = ${context.userId} and kind = ${creature.id} and not test and caught_at > now() - interval '1 day'
    `;
    if ((today[0]?.n ?? 0) >= DAILY_CAP[creature.tier]) throw new Error(`That's enough ${creature.name} sightings for today.`);
    // Faster than 15 mph since your last catch? Not on foot.
    const last = await sql<{ lat: number; lon: number; at: number }>`
      select lat, lon, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens
      where user_id = ${context.userId} and not test order by caught_at desc limit 1
    `;
    if (last[0]) {
      const hours = Math.max((now - Number(last[0].at)) / 3_600_000, 1 / 60);
      const miles = feetBetween(Number(last[0].lat), Number(last[0].lon), spot[3], spot[4]) / 5280;
      if (miles > 1 && miles / hours > 80) throw new Error("That's a long way from your last sighting in a short time.");
    }
    const { traits, notable } = traitsFor(creature);
    const id = `cs-${crypto.randomUUID()}`;
    const rows = await sql`
      insert into cryptid_specimens (id, user_id, kind, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable)
      values (${id}, ${context.userId}, ${creature.id}, ${spot[0]}, ${spot[2]}, ${spot[1]}, ${huntStateOf(spot[3], spot[4]) ?? ""}, ${data.county},
              ${spot[3]}, ${spot[4]}, ${found.win}, ${JSON.stringify(traits)}::jsonb, ${notable ? JSON.stringify(notable) : null}::jsonb)
      on conflict (user_id, spot_id, win) do nothing
      returning *, (extract(epoch from caught_at) * 1000)::float8 as at
    `;
    if (!rows[0]) throw new Error("You already caught the one here.");
    return rowToSpecimen(rows[0] as Record<string, unknown>);
  });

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
function traitsFor(creature: Creature | undefined) {
  if (creature?.sacred) return { traits: { size: "", markings: "", temperament: "" }, notable: null };
  return rollTraits(() => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
}

/** A lab catch (test app only): whatever creature was asked for, right where you are, marked as a test. */
async function labCatch(userId: string, kind: string, lat: number, lon: number, county: string): Promise<Specimen> {
  const sql = await openSql();
  const { huntStateOf } = await import("@/lib/hunt-states");
  const { traits, notable } = traitsFor(creatureById.get(kind));
  const id = `cs-${crypto.randomUUID()}`;
  const rows = await sql`
    insert into cryptid_specimens (id, user_id, kind, spot_id, spot_name, spot_kind, state, county, lat, lon, win, traits, notable, test)
    values (${id}, ${userId}, ${kind}, ${`lab:${crypto.randomUUID()}`}, ${"Lab Trail"}, ${"woods"}, ${huntStateOf(lat, lon) ?? ""}, ${county},
            ${lat}, ${lon}, ${windowOf(Date.now())}, ${JSON.stringify(traits)}::jsonb, ${notable ? JSON.stringify(notable) : null}::jsonb, true)
    returning *, (extract(epoch from caught_at) * 1000)::float8 as at
  `;
  return rowToSpecimen(rows[0] as Record<string, unknown>);
}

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
    const row = (input ?? {}) as { tile?: unknown; spots?: unknown };
    return { tile: String(row.tile ?? ""), spots: readSpots(row.spots) };
  })
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const { writeText } = await import("@/lib/files.server");
    const key = tileKey(data.tile);
    await writeText(key, JSON.stringify(data.spots));
    await sql`
      insert into cryptid_spots (tile, file_key, looked_at, spots_n) values (${data.tile}, ${key}, now(), ${data.spots.length})
      on conflict (tile) do update set file_key = excluded.file_key, looked_at = now(), spots_n = excluded.spots_n, tried_at = null
    `;
    tileCache.delete(data.tile);
    return { ok: true };
  });
