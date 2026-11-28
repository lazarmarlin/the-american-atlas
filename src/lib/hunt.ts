/**
 * Cryptid Hunt on the server: hunt spots by map tile, catches (checked
 * again here: the right spot, the right window, close enough, slow enough,
 * under the daily cap), and your specimens.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  DAILY_CAP,
  HUNT_MAX_MPH,
  SIGHT_FEET,
  creatureById,
  feetBetween,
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

const TILE_RE = /^\d{1,4}\/\d{1,4}$/;
const SPOT_RE = /^osm:[nwr]\d{1,14}$/;
const KINDS: HuntKind[] = ["woods", "high", "water", "park", "graves", "ruins", "bridge", "library"];
/** Kept a month. A lookup in progress holds a tile for 40 seconds (so two phones don't both ask); after that anyone may try again. */
const KEEP_MS = 30 * 86_400_000;
const HOLD_MS = 45_000;

function readSpots(value: unknown): HuntSpot[] {
  const list = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is HuntSpot => Array.isArray(p) && typeof p[0] === "string" && KINDS.includes(p[1]) && typeof p[3] === "number" && typeof p[4] === "number",
  );
}

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

/**
 * The hunt's tables, made here too if the migration hasn't reached this
 * database (both are "if not exists", so this is harmless when it has).
 */
let tablesReady: Promise<void> | null = null;
function ensureTables(sql: Sql) {
  tablesReady ??= (async () => {
    await sql`create table if not exists cryptid_spots (tile text primary key, spots jsonb, looked_at timestamptz, tried_at timestamptz)`;
    await sql`alter table cryptid_spots add column if not exists error text`;
    await sql`
      create table if not exists cryptid_specimens (
        id text primary key, user_id text not null, kind text not null, form text not null default 'normal',
        spot_id text not null, spot_name text not null default '', spot_kind text not null default '',
        state text not null default '', county text not null default '', lat double precision not null, lon double precision not null,
        win integer not null, traits jsonb not null, notable jsonb, grade text, photo text, gifted_from text,
        caught_at timestamptz not null default now(), unique (user_id, spot_id, win)
      )`;
  })().catch((err) => {
    tablesReady = null;
    throw err;
  });
  return tablesReady;
}

type TileResult = { spots: HuntSpot[] | null; why?: string };

async function spotsOfTile(sql: Sql, tile: string, lookUp: boolean, freshOnly = false): Promise<TileResult> {
  const rows = await sql<{ spots: unknown; looked: number | null; tried: number | null; error: string | null }>`
    select spots, error, (extract(epoch from looked_at) * 1000)::float8 as looked, (extract(epoch from tried_at) * 1000)::float8 as tried
    from cryptid_spots where tile = ${tile}
  `;
  const row = rows[0];
  const saved = row?.spots != null ? readSpots(row.spots) : null;
  const fresh = row?.looked != null && Date.now() - Number(row.looked) < KEEP_MS;
  if (saved && fresh) return { spots: saved };
  if (freshOnly || !lookUp) return { spots: saved, why: row?.error ?? undefined };
  // Someone else's lookup is under way: wait for it.
  if (row?.tried != null && Date.now() - Number(row.tried) < HOLD_MS) return { spots: saved, why: row.error ?? "Looking up this area…" };
  await sql`
    insert into cryptid_spots (tile, tried_at) values (${tile}, now())
    on conflict (tile) do update set tried_at = now()
  `;
  try {
    const { lookUpHuntSpots } = await import("@/lib/hunt-spots.server");
    const spots = await lookUpHuntSpots(tile);
    await sql`update cryptid_spots set spots = ${JSON.stringify(spots)}::jsonb, looked_at = now(), error = null, tried_at = null where tile = ${tile}`;
    return { spots };
  } catch (err) {
    const why = String((err as Error)?.message ?? err).slice(0, 300);
    console.error("hunt spots", tile, why);
    // Free the tile so the next ask tries again.
    await sql`update cryptid_spots set error = ${why}, tried_at = null where tile = ${tile}`.catch(() => undefined);
    return { spots: saved, why };
  }
}

/**
 * Hunt spots for the tiles within a mile of you. Tiles already kept come
 * back at once; at most one new tile is looked up per call (a lookup can
 * take a while), and the others come back null: ask again. `why` says what
 * went wrong with a tile that has none yet.
 */
export const loadHuntSpots = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const tiles = ((input ?? {}) as { tiles?: unknown }).tiles;
    if (!Array.isArray(tiles) || !tiles.length || tiles.length > 5) throw new Error("Unknown tiles");
    return { tiles: tiles.map(String).filter((t) => TILE_RE.test(t)).slice(0, 5) };
  })
  .handler(async ({ data }): Promise<{ spots: Record<string, HuntSpot[] | null>; why: Record<string, string> }> => {
    const spots: Record<string, HuntSpot[] | null> = {};
    const why: Record<string, string> = {};
    let sql: Sql;
    try {
      const { getSql } = await import("@/lib/db");
      sql = await getSql();
      await ensureTables(sql);
    } catch (err) {
      const msg = `Database: ${String((err as Error)?.message ?? err).slice(0, 200)}`;
      for (const tile of data.tiles) {
        spots[tile] = null;
        why[tile] = msg;
      }
      return { spots, why };
    }
    let lookedUp = false;
    for (const tile of data.tiles) {
      try {
        const kept = await spotsOfTile(sql, tile, false, true);
        if (kept.spots) {
          spots[tile] = kept.spots;
          continue;
        }
        if (lookedUp) {
          spots[tile] = null;
          if (kept.why) why[tile] = kept.why;
          continue;
        }
        lookedUp = true;
        // Answer within about 8 seconds whatever happens: a slower lookup carries on
        // after the answer (and is kept for the next ask).
        const job = spotsOfTile(sql, tile, true);
        const late = Symbol("late");
        const got = await Promise.race([job, new Promise<typeof late>((done) => setTimeout(() => done(late), 8_000))]);
        if (got === late) {
          const { waitUntil } = await import("@vercel/functions");
          waitUntil(job.catch(() => undefined));
          spots[tile] = null;
          why[tile] = "Looking up this area…";
          continue;
        }
        spots[tile] = got.spots;
        if (!got.spots && got.why) why[tile] = got.why;
      } catch (err) {
        spots[tile] = null;
        why[tile] = String((err as Error)?.message ?? err).slice(0, 200);
      }
    }
    return { spots, why };
  });

/** For the app build from before loadHuntSpots. */
export const huntSpots = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const tiles = ((input ?? {}) as { tiles?: unknown }).tiles;
    if (!Array.isArray(tiles) || !tiles.length || tiles.length > 5) throw new Error("Unknown tiles");
    return { tiles: tiles.map(String).filter((t) => TILE_RE.test(t)).slice(0, 5) };
  })
  .handler(async ({ data }): Promise<Record<string, HuntSpot[] | null>> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await ensureTables(sql);
    const out: Record<string, HuntSpot[] | null> = {};
    let lookedUp = false;
    for (const tile of data.tiles) {
      try {
        const kept = await spotsOfTile(sql, tile, false, true);
        if (kept.spots || lookedUp) {
          out[tile] = kept.spots;
          continue;
        }
        lookedUp = true;
        out[tile] = (await spotsOfTile(sql, tile, true)).spots;
      } catch {
        out[tile] = null;
      }
    }
    return out;
  });

function rowToSpecimen(row: Record<string, unknown>): Specimen {
  const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
  return {
    id: String(row.id),
    kind: String(row.kind),
    form: String(row.form ?? "normal"),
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
    if (!SPOT_RE.test(spot) || !TILE_RE.test(tile) || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Unknown spot");
    const mph = row.mph == null ? null : Number(row.mph);
    const accuracy = row.accuracy == null ? null : Number(row.accuracy);
    const mocked = row.mocked === true;
    return {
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
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    if (data.mph != null && data.mph > HUNT_MAX_MPH) throw new Error("Too fast: stop first (no sightings above 15 mph).");
    if (huntTile(data.lat, data.lon) !== data.tile && !huntTilesNearOk(data)) throw new Error("That spot isn't near you.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await ensureTables(sql);
    const spots = (await spotsOfTile(sql, data.tile, false)).spots;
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
      const spawn = spawnsFor(spots, w, huntStateOf, w === win ? now : w * WINDOW_MS + WINDOW_MS - 1).find((s) => s.spot[0] === spot[0]);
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
      where user_id = ${context.userId} and kind = ${creature.id} and caught_at > now() - interval '1 day'
    `;
    if ((today[0]?.n ?? 0) >= DAILY_CAP[creature.tier]) throw new Error(`That's enough ${creature.name} sightings for today.`);
    // Faster than 15 mph since your last catch? Not on foot.
    const last = await sql<{ lat: number; lon: number; at: number }>`
      select lat, lon, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens
      where user_id = ${context.userId} order by caught_at desc limit 1
    `;
    if (last[0]) {
      const hours = Math.max((now - Number(last[0].at)) / 3_600_000, 1 / 60);
      const miles = feetBetween(Number(last[0].lat), Number(last[0].lon), spot[3], spot[4]) / 5280;
      if (miles > 1 && miles / hours > 80) throw new Error("That's a long way from your last sighting in a short time.");
    }
    const { traits, notable } = rollTraits(() => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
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

/** A spot can be in a neighboring tile when you're near a tile's edge. */
function huntTilesNearOk(data: { lat: number; lon: number; tile: string }) {
  const d = 1 / 69;
  for (const [a, b] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]] as const) {
    if (huntTile(data.lat + a, data.lon + b / Math.cos((data.lat * Math.PI) / 180)) === data.tile) return true;
  }
  return false;
}

export const mySpecimens = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Specimen[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await ensureTables(sql);
    const rows = await sql`
      select *, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens
      where user_id = ${context.userId} order by caught_at desc limit 2000
    `;
    return rows.map((row) => rowToSpecimen(row as Record<string, unknown>));
  });

/** Development only (browser tests): put hunt spots in a tile without OpenStreetMap. */
export const devHuntSpots = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { tile?: unknown; spots?: unknown };
    return { tile: String(row.tile ?? ""), spots: readSpots(row.spots) };
  })
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await ensureTables(sql);
    await sql`
      insert into cryptid_spots (tile, spots, looked_at, tried_at) values (${data.tile}, ${JSON.stringify(data.spots)}::jsonb, now(), now())
      on conflict (tile) do update set spots = excluded.spots, looked_at = now()
    `;
    return { ok: true };
  });
