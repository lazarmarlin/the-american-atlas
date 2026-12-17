import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { parseVisits, readVisits, type Visit } from "@/lib/visits";

export type Mark = {
  id: string;
  name: string;
  category: string;
  state: string;
  lat: number | null;
  lon: number | null;
  points: number;
  sys: string;
  paths: number[][][];
  visitedOn: string | null;
  note: string;
  photo: string;
  visits: Visit[];
  /** When it was added to the map (ms), for visits saved before they carried a date. */
  addedAt?: number;
  /** The server's fingerprint of this place as last downloaded (syncMarks): gone once it's changed on the phone. */
  sig?: string;
};

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

const SYSTEMS = new Set(["", "I", "US", "SR", "PK"]);

function cleanPaths(value: unknown): number[][][] {
  if (!Array.isArray(value)) return [];
  const paths: number[][][] = [];
  for (const line of value.slice(0, 8)) {
    if (!Array.isArray(line)) continue;
    const pts: number[][] = [];
    for (const point of line.slice(0, 180)) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const lon = Number(point[0]);
      const lat = Number(point[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
      pts.push([Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4]);
    }
    if (pts.length >= 2) paths.push(pts);
  }
  return paths;
}

function parseMark(input: unknown): Mark {
  if (!input || typeof input !== "object") throw new Error("Missing place");
  const row = input as Record<string, unknown>;
  const id = String(row.id ?? "").trim();
  const name = String(row.name ?? "").trim().slice(0, 160);
  const category = String(row.category ?? "").trim().slice(0, 32);
  const state = String(row.state ?? "").trim().toUpperCase();
  if (!/^[A-Za-z0-9:._ -]{1,140}$/.test(id)) throw new Error("That place can't be saved");
  if (!name || !/^[a-z]{2,16}$/.test(category)) throw new Error("That place can't be saved");
  if (state && !/^[A-Z]{2}$/.test(state)) throw new Error("That place can't be saved");
  const lat = row.lat == null || row.lat === "" ? null : Number(row.lat);
  const lon = row.lon == null || row.lon === "" ? null : Number(row.lon);
  if (lat != null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) throw new Error("Bad coordinates");
  if (lon != null && (!Number.isFinite(lon) || lon < -180 || lon > 180)) throw new Error("Bad coordinates");
  const sys = String(row.sys ?? "");
  if (!SYSTEMS.has(sys)) throw new Error("That place can't be saved");
  return {
    id,
    name,
    category,
    state,
    lat,
    lon,
    // Set by the server from the atlas in saveMark; whatever the browser sends is ignored.
    points: 0,
    sys,
    paths: cleanPaths(row.paths),
    visitedOn: null,
    note: "",
    photo: "",
    visits: parseVisits(row.visits),
  };
}

function pathsFrom(raw: string | null): number[][][] {
  if (!raw) return [];
  try {
    return cleanPaths(JSON.parse(raw));
  } catch {
    return [];
  }
}

/**
 * National Register listings that turned out to be places already in the
 * atlas were merged into them (src/lib/register-also.json, place id →
 * Register id). Anyone who saved the Register copy gets it moved onto the
 * place, with its trip stops and photos; if they saved both, the place's own
 * entry wins and the Register copy goes, so it's never counted twice.
 */
async function foldMergedRegister(sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>, userId: string) {
  const saved = await sql<{ poi_id: string }>`
    select poi_id from marks where user_id = ${userId} and poi_id like 'p:register:%'
  `;
  if (!saved.length) return;
  const also = (await import("@/lib/register-also.json")).default as Record<string, string>;
  const placeFor = new Map(Object.entries(also).map(([place, register]) => [register, place]));
  for (const { poi_id: from } of saved) {
    const to = placeFor.get(from);
    if (!to) continue;
    const both = await sql<{ n: number }>`select 1 as n from marks where user_id = ${userId} and poi_id = ${to}`;
    if (both.length) {
      await sql`delete from marks where user_id = ${userId} and poi_id = ${from}`;
      await sql`delete from trip_stops where user_id = ${userId} and poi_id = ${from}`;
    } else {
      await sql`update marks set poi_id = ${to} where user_id = ${userId} and poi_id = ${from}`;
      await sql`update trip_stops set poi_id = ${to} where user_id = ${userId} and poi_id = ${from} and not exists (
        select 1 from trip_stops t where t.user_id = ${userId} and t.trip_id = trip_stops.trip_id and t.poi_id = ${to})`;
      await sql`delete from trip_stops where user_id = ${userId} and poi_id = ${from}`;
    }
    await sql`update photos set poi_id = ${to} where user_id = ${userId} and poi_id = ${from}`;
  }
}

type MarkRow = {
  poi_id: string;
  name: string;
  category: string;
  state: string;
  lat: number | null;
  lon: number | null;
  points: number;
  sys: string;
  geom: string | null;
  visited_on: string | null;
  note: string | null;
  photo: string | null;
  visits: string | null;
  added_at: number | string | null;
};

/**
 * Your places, in full, newest first; `only`: just these. The photo column is only read when a
 * place has no visit list (old rows): otherwise its latest visit holds the same photo, and reading
 * both sent every photo twice.
 */
async function markRows(sql: Sql, userId: string, only: string[] | null) {
  return only
    ? sql<MarkRow>`
        select poi_id, name, category, state, lat, lon, points, sys, geom, visited_on::text as visited_on, note,
          case when coalesce(visits, '') in ('', '[]') then photo else '' end as photo, visits,
          (extract(epoch from created_at) * 1000)::bigint as added_at
        from marks
        where user_id = ${userId} and poi_id = any(${only}::text[])
        order by created_at desc
      `
    : sql<MarkRow>`
        select poi_id, name, category, state, lat, lon, points, sys, geom, visited_on::text as visited_on, note,
          case when coalesce(visits, '') in ('', '[]') then photo else '' end as photo, visits,
          (extract(epoch from created_at) * 1000)::bigint as added_at
        from marks
        where user_id = ${userId}
        order by created_at desc
      `;
}

async function markOf(row: MarkRow): Promise<Mark> {
  const { canonicalPlace } = await import("@/lib/catalog.server");
  const visits = readVisits(row.visits, { visitedOn: row.visited_on || null, note: row.note || "", photo: row.photo || "" });
  const latest = visits[visits.length - 1];
  // Name, category, state, system and points come from the atlas, not the
  // stored row, so rows saved with tampered values are corrected on read.
  // A place no longer in the atlas keeps its row but is worth nothing.
  const real = await canonicalPlace(row.poi_id, row.state);
  return {
    id: row.poi_id,
    name: real?.name ?? row.name,
    category: real?.category ?? row.category,
    state: real?.state ?? row.state,
    lat: row.lat,
    lon: row.lon,
    points: real?.points ?? 0,
    sys: real?.sys ?? (row.sys || ""),
    paths: pathsFrom(row.geom),
    visitedOn: latest?.visitedOn ?? null,
    note: latest?.note ?? "",
    photo: latest?.photo ?? "",
    visits,
    addedAt: Number(row.added_at) || undefined,
  };
}

/** Every place, in full (the phone app before syncMarks; syncMarks is the one to use). */
export const listMarks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await foldMergedRegister(sql, context.userId);
    return Promise.all((await markRows(sql, context.userId, null)).map(markOf));
  });

/** Bump when what markOf makes of a row changes, so every phone downloads its places afresh once. */
const SYNC_FORMAT = 1;

/**
 * Your places, sending only what the phone doesn't already have. The phone says which places it
 * has and each one's fingerprint (from the last sync); the database fingerprints every place
 * itself (nothing big leaves it), and only new or changed places come back in full. `order`: every
 * place's id, newest first, so the phone keeps the rest from its own copy and drops what's gone.
 * The fingerprints include the catalog's, so a catalog change (a name, points) sends everything once.
 */
export const syncMarks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = (input as { have?: unknown } | null)?.have;
    const have = new Map<string, string>();
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [id, sig] of Object.entries(raw as Record<string, unknown>).slice(0, 50_000)) if (typeof sig === "string" && sig.length <= 80) have.set(id, sig);
    }
    return { have };
  })
  .handler(async ({ context, data }): Promise<{ order: string[]; marks: Mark[] }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await foldMergedRegister(sql, context.userId);
    const { CATALOG_STAMP } = await import("@/lib/catalog-stamp");
    const prints = await sql<{ poi_id: string; v: string }>`
      select poi_id, md5(concat_ws('|', name, category, state, lat::text, lon::text, points::text, sys, coalesce(geom, ''),
        coalesce(visited_on::text, ''), coalesce(note, ''), coalesce(photo, ''), coalesce(visits, ''), created_at::text)) as v
      from marks
      where user_id = ${context.userId}
      order by created_at desc
    `;
    const sigOf = (v: string) => `${v}.${CATALOG_STAMP}.${SYNC_FORMAT}`;
    const want = prints.filter((p) => data.have.get(p.poi_id) !== sigOf(p.v)).map((p) => p.poi_id);
    const sigs = new Map(prints.map((p) => [p.poi_id, sigOf(p.v)]));
    const rows = want.length ? await markRows(sql, context.userId, want) : [];
    const marks = await Promise.all(rows.map(async (row) => ({ ...(await markOf(row)), sig: sigs.get(row.poi_id) })));
    return { order: prints.map((p) => p.poi_id), marks };
  });

export const saveMark = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseMark(input))
  .handler(async ({ context, data: input }) => {
    const { canonicalPlace } = await import("@/lib/catalog.server");
    const real = await canonicalPlace(input.id, input.state);
    if (!real) throw new Error("That place can't be saved");
    // Everything that feeds points and badges is taken from the atlas.
    const data: Mark = { ...input, ...real };
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const geom = data.paths.length ? JSON.stringify(data.paths) : null;
    const visits = JSON.stringify(data.visits);
    const latest = data.visits[data.visits.length - 1];
    await sql`
      insert into marks (user_id, poi_id, name, category, state, lat, lon, points, sys, geom, visits, visited_on, note, photo)
      values (
        ${context.userId},
        ${data.id},
        ${data.name},
        ${data.category},
        ${data.state},
        ${data.lat},
        ${data.lon},
        ${data.points},
        ${data.sys},
        ${geom},
        ${visits},
        ${latest?.visitedOn ?? null},
        ${latest?.note ?? ""},
        ${latest?.photo ?? ""}
      )
      on conflict (user_id, poi_id) do update set
        name = excluded.name,
        category = excluded.category,
        state = excluded.state,
        lat = excluded.lat,
        lon = excluded.lon,
        points = excluded.points,
        sys = excluded.sys,
        geom = coalesce(excluded.geom, marks.geom),
        visits = case when excluded.visits = '[]' then marks.visits else excluded.visits end,
        visited_on = case when excluded.visits = '[]' then marks.visited_on else excluded.visited_on end,
        note = case when excluded.visits = '[]' then marks.note else excluded.note end,
        photo = case when excluded.visits = '[]' then marks.photo else excluded.photo end
    `;
    return data;
  });

export const removeMark = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: unknown) => {
    const value = String(id ?? "").trim();
    if (!/^[A-Za-z0-9:._ -]{1,140}$/.test(value)) throw new Error("Missing place");
    return value;
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from trip_stops where user_id = ${context.userId} and poi_id = ${data}`;
    await sql`delete from marks where user_id = ${context.userId} and poi_id = ${data}`;
    return data;
  });

export const updateJournal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    if (!input || typeof input !== "object") throw new Error("Missing place");
    const row = input as Record<string, unknown>;
    const id = String(row.id ?? "").trim();
    if (!/^[A-Za-z0-9:._ -]{1,140}$/.test(id)) throw new Error("Missing place");
    const rawDate = String(row.visitedOn ?? "").trim();
    const visitedOn = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
    const note = String(row.note ?? "").trim().slice(0, 500);
    const photo = String(row.photo ?? "");
    if (photo && (!photo.startsWith("data:image/jpeg;base64,") || photo.length > 140000)) {
      throw new Error("Use a smaller photo");
    }
    return { id, visitedOn, note, photo };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ visits: string | null; visited_on: string | null; note: string | null; photo: string | null }>`
      select visits, visited_on::text as visited_on, note, photo
      from marks
      where user_id = ${context.userId} and poi_id = ${data.id}
    `;
    const current = readVisits(rows[0]?.visits, {
      visitedOn: rows[0]?.visited_on || null,
      note: rows[0]?.note || "",
      photo: rows[0]?.photo || "",
    });
    current[0] = { ...current[0], visitedOn: data.visitedOn, note: data.note, photo: data.photo };
    const latest = current[current.length - 1];
    await sql`
      update marks
      set visits = ${JSON.stringify(current)},
          visited_on = ${latest?.visitedOn ?? null},
          note = ${latest?.note ?? ""},
          photo = ${latest?.photo ?? ""}
      where user_id = ${context.userId} and poi_id = ${data.id}
    `;
    return data;
  });

export const updateVisits = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    if (!input || typeof input !== "object") throw new Error("Missing place");
    const row = input as Record<string, unknown>;
    const id = String(row.id ?? "").trim();
    if (!/^[A-Za-z0-9:._ -]{1,140}$/.test(id)) throw new Error("Missing place");
    const visits = parseVisits(row.visits);
    if (!visits.length) throw new Error("Keep at least one visit");
    return { id, visits };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const latest = data.visits[data.visits.length - 1];
    await sql`
      update marks
      set visits = ${JSON.stringify(data.visits)},
          visited_on = ${latest?.visitedOn ?? null},
          note = ${latest?.note ?? ""},
          photo = ${latest?.photo ?? ""}
      where user_id = ${context.userId} and poi_id = ${data.id}
    `;
    return data;
  });
