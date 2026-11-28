/**
 * Cryptid Hunt on the server: hunt spots by map tile, catches (checked
 * again here: the right spot, the right window, close enough, slow enough,
 * under the daily cap), and your specimens.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { env } from "@/lib/env.server";
import { TILE_MAX_SPOTS } from "@/lib/hunt-osm";
import {
  DAILY_CAP,
  HUNT_MAX_MPH,
  SIGHT_FEET,
  creatureById,
  feetBetween,
  HUNT_TILE_ZOOM,
  huntTile,
  huntTileBox,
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
/** An area's file is kept a month, then looked up again by the next phone there. */
const KEEP_MS = 30 * 86_400_000;
/** A phone looking an area up holds it this long (others wait), then anyone may. */
const CLAIM_MS = 90_000;

/** Where an area's spots are kept on R2 (written only by the server, after checking an upload). */
const tileKey = (tile: string) => `hunt/tiles/${HUNT_TILE_ZOOM}/${tile}.json`;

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
 * database (all "if not exists", so harmless when it has).
 */
let tablesReady: Promise<void> | null = null;
function ensureTables(sql: Sql) {
  tablesReady ??= (async () => {
    await sql`create table if not exists cryptid_spots (tile text primary key, spots jsonb, looked_at timestamptz, tried_at timestamptz)`;
    await sql`alter table cryptid_spots add column if not exists error text`;
    await sql`alter table cryptid_spots add column if not exists file_key text`;
    await sql`alter table cryptid_spots add column if not exists claimed_by text`;
    await sql`alter table cryptid_spots add column if not exists spots_n integer`;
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

async function openSql() {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  await ensureTables(sql);
  return sql;
}

/** overpass.ch with the server's key in the path (its documented form); a stand-in in tests. */
function overpassUrl(): string | null {
  const only = env("OVERPASS_URL");
  if (only) return only;
  const key = env("OVERPASS_KEY");
  return key ? `https://api.overpass.ch/v1/${encodeURIComponent(key)}/interpreter` : null;
}

export type TilePlan = { url: string } | { lookup: { upload: string; up: string } } | { wait: string };

/**
 * For the areas within a mile of you: a link to each area's spots on R2, or
 * (for one new area per ask) the job of looking it up: ask overpass.ch,
 * upload the spots to `upload`, then call finishHuntTile. Areas someone else
 * is looking up come back as wait. `overpass` (with the key) only comes with
 * a lookup, and only to a signed-in phone.
 */
export const huntTiles = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const tiles = ((input ?? {}) as { tiles?: unknown }).tiles;
    if (!Array.isArray(tiles) || !tiles.length || tiles.length > 5) throw new Error("Unknown areas");
    return { tiles: tiles.map(String).filter((t) => TILE_RE.test(t)).slice(0, 5) };
  })
  .handler(async ({ context, data }): Promise<{ tiles: Record<string, TilePlan>; overpass?: string }> => {
    const sql = await openSql();
    const files = await import("@/lib/files.server");
    if (!files.filesOn()) throw new Error("Cloudflare R2 isn't set up on this server.");
    const out: Record<string, TilePlan> = {};
    let overpass: string | undefined;
    for (const tile of data.tiles) {
      const rows = await sql<{ file_key: string | null; looked: number | null; tried: number | null; claimed_by: string | null; error: string | null }>`
        select file_key, claimed_by, error, (extract(epoch from looked_at) * 1000)::float8 as looked, (extract(epoch from tried_at) * 1000)::float8 as tried
        from cryptid_spots where tile = ${tile}
      `;
      const row = rows[0];
      const fresh = row?.file_key && row.looked != null && Date.now() - Number(row.looked) < KEEP_MS;
      if (fresh) {
        out[tile] = { url: await files.linkTo(row.file_key!) };
        continue;
      }
      const claimed = row?.tried != null && Date.now() - Number(row.tried) < CLAIM_MS;
      if (claimed && row?.claimed_by !== context.userId) {
        out[tile] = { wait: "Someone nearby is mapping this area…" };
        continue;
      }
      // One lookup at a time per phone (overpass.ch takes one query at a time).
      if (overpass) {
        out[tile] = { wait: "Next area after this one…" };
        continue;
      }
      const url = overpassUrl();
      if (!url) throw new Error("The server has no OVERPASS_KEY secret.");
      await sql`
        insert into cryptid_spots (tile, tried_at, claimed_by) values (${tile}, now(), ${context.userId})
        on conflict (tile) do update set tried_at = now(), claimed_by = ${context.userId}
      `;
      const up = `hunt/up/${crypto.randomUUID()}.json`;
      out[tile] = { lookup: { upload: await files.signedPut(up, 600), up } };
      overpass = url;
    }
    return { tiles: out, ...(overpass ? { overpass } : {}) };
  });

/** What a phone uploaded, checked: real-looking spots, all inside the area. */
function checkUpload(tile: string, text: string): HuntSpot[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That upload isn't readable.");
  }
  if (!Array.isArray(raw)) throw new Error("That upload isn't a list of spots.");
  if (raw.length > TILE_MAX_SPOTS) throw new Error("Too many spots for one area.");
  const [s, w, n, e] = huntTileBox(tile);
  const pad = 0.0005;
  const seen = new Set<string>();
  const out: HuntSpot[] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 5) throw new Error("A spot in that upload isn't right.");
    const [id, kind, name, lat, lon] = p as unknown[];
    if (typeof id !== "string" || !SPOT_RE.test(id) || !KINDS.includes(kind as HuntKind) || typeof name !== "string" || name.length > 80) throw new Error("A spot in that upload isn't right.");
    if (typeof lat !== "number" || typeof lon !== "number" || lat < s - pad || lat > n + pad || lon < w - pad || lon > e + pad) throw new Error("A spot in that upload is outside the area.");
    if (seen.has(id)) continue;
    seen.add(id);
    out.push([id, kind as HuntKind, [...name].filter((c) => c.charCodeAt(0) >= 32).join(""), Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]);
  }
  return out;
}

/**
 * The phone uploaded an area's spots (or couldn't: `failed` says why). The
 * server reads the upload, checks it, writes the area's file itself and
 * points everyone at it.
 */
export const finishHuntTile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const tile = String(row.tile ?? "");
    const up = String(row.up ?? "");
    if (!TILE_RE.test(tile)) throw new Error("Unknown area");
    if (row.failed == null && !/^hunt\/up\/[0-9a-f-]{36}\.json$/.test(up)) throw new Error("Unknown upload");
    return { tile, up, failed: row.failed == null ? null : String(row.failed).slice(0, 200) };
  })
  .handler(async ({ context, data }): Promise<{ url: string; count: number } | { ok: true }> => {
    const sql = await openSql();
    const files = await import("@/lib/files.server");
    const rows = await sql<{ claimed_by: string | null }>`select claimed_by from cryptid_spots where tile = ${data.tile}`;
    if (rows[0]?.claimed_by !== context.userId) throw new Error("That area wasn't yours to map.");
    if (data.failed) {
      await sql`update cryptid_spots set error = ${data.failed}, tried_at = null, claimed_by = null where tile = ${data.tile}`;
      if (data.up) await files.dropKey(data.up).catch(() => undefined);
      return { ok: true };
    }
    const text = await files.readText(data.up);
    if (text == null) throw new Error("The upload didn't arrive.");
    if (text.length > 4_000_000) throw new Error("That upload is too big.");
    let spots: HuntSpot[];
    try {
      spots = checkUpload(data.tile, text);
    } finally {
      await files.dropKey(data.up).catch(() => undefined);
    }
    const key = tileKey(data.tile);
    await files.writeText(key, JSON.stringify(spots));
    await sql`
      update cryptid_spots set file_key = ${key}, looked_at = now(), spots_n = ${spots.length}, error = null, tried_at = null, claimed_by = null
      where tile = ${data.tile}
    `;
    tileCache.delete(data.tile);
    return { url: await files.linkTo(key), count: spots.length };
  });

/** Areas' spots read back from R2 on the server (to check catches), kept a while per server instance. */
const tileCache = new Map<string, { at: number; looked: number; spots: HuntSpot[] }>();

async function serverSpots(sql: Sql, tile: string): Promise<HuntSpot[] | null> {
  const rows = await sql<{ file_key: string | null; looked: number | null }>`
    select file_key, (extract(epoch from looked_at) * 1000)::float8 as looked from cryptid_spots where tile = ${tile}
  `;
  const row = rows[0];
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
    const sql = await openSql();
    const rows = await sql`
      select *, (extract(epoch from caught_at) * 1000)::float8 as at from cryptid_specimens
      where user_id = ${context.userId} order by caught_at desc limit 2000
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
      on conflict (tile) do update set file_key = excluded.file_key, looked_at = now(), spots_n = excluded.spots_n, tried_at = null, claimed_by = null
    `;
    tileCache.delete(data.tile);
    return { ok: true };
  });
