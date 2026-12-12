/**
 * The safety check-in: before you go in somewhere, pick a friend and when you'll be out. They get a
 * note in your chat (where you are, when you're due). Check out and they hear you're back. Don't, and
 * once you're overdue they get a message with where your phone was last, and a push.
 *
 * Nothing on the server runs on a clock here, so "overdue" is noticed whenever anyone's phone checks
 * in: the phones' background check (/api/notify), the open app's unread poll, and your own check-in's
 * pings. The phone's background location service (/api/track) keeps your last location fresh even
 * with the app closed (when tracking's on), and the open app pings it every couple of minutes.
 *
 * The notes go as location cards ("here"), which work in encrypted chats too.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
export type Checkin = { id: string; friendId: string; friendName: string; placeName: string; dueAt: number; startedAt: number; lastAt: number | null; overdue: boolean; alerted: boolean };

const ms = (v: unknown) => (v == null ? null : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const MIN_MIN = 15;
const MAX_MIN = 12 * 60;

function zoneOk(zone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
const clock = (at: number, zone: string) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });

/** A note in the chat with the friend, as a location card (works in encrypted chats), and a push. */
async function tell(sql: Sql, from: string, to: string, label: string, lat: number | null, lon: number | null, placeId: string | null) {
  if (lat == null || lon == null) return;
  const body = JSON.stringify({ label: label.slice(0, 280), lat, lon, state: "", placeId });
  await sql`
    insert into messages (id, from_id, to_id, kind, body, lat, lon)
    values (${`m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`}, ${from}, ${to}, 'here', ${body}, ${lat}, ${lon})
  `;
  const { pushConfigured, pokeUsers } = await import("@/lib/push.server");
  if (pushConfigured()) await pokeUsers([to], "message", { thread: `friend:${from}` }).catch(() => undefined);
}

let lastSweep = 0;
/**
 * Anyone overdue: tell their friend, once, with where their phone was last. Cheap (an indexed look);
 * at most every 20 seconds per server.
 */
export async function sweepCheckins(sql: Sql, force = false) {
  if (!force && Date.now() - lastSweep < 20_000) return 0;
  lastSweep = Date.now();
  const due = await sql<{ id: string; user_id: string; friend_id: string; place_id: string | null; place_name: string; lat: number | null; lon: number | null; last_lat: number | null; last_lon: number | null; last_at: unknown; due_at: unknown; zone: string }>`
    update explorer_checkins set alerted_at = now()
    where id in (select id from explorer_checkins where due_at < now() and done_at is null and alerted_at is null order by due_at limit 20)
    returning id, user_id, friend_id, place_id, place_name, lat, lon, last_lat, last_lon, last_at, due_at, zone
  `;
  if (!due.length) return 0;
  const { nameOf } = await import("@/lib/bounty");
  for (const c of due) {
    const name = (await nameOf(sql, c.user_id)).split(" ")[0] || "Your friend";
    const lastAt = ms(c.last_at);
    const lat = c.last_lat ?? c.lat;
    const lon = c.last_lon ?? c.lon;
    const ago = lastAt ? Math.max(1, Math.round((Date.now() - lastAt) / 60_000)) : null;
    const where = c.last_lat != null && ago != null ? `This is where their phone was ${ago < 90 ? `${ago} min` : `${Math.round(ago / 60)} h`} ago.` : `This is where they were going.`;
    await tell(sql, c.user_id, c.friend_id, `⚠️ ${name} hasn't checked out of ${c.place_name}. They were due back at ${clock(ms(c.due_at)!, c.zone)}. ${where} Try calling them. If you can't reach them, call 911.`, lat, lon, c.place_id);
  }
  return due.length;
}

async function active(sql: Sql, me: string): Promise<Checkin | null> {
  const [c] = await sql<{ id: string; friend_id: string; place_name: string; due_at: unknown; started_at: unknown; last_at: unknown; alerted_at: unknown; name: string }>`
    select c.id, c.friend_id, c.place_name, c.due_at, c.started_at, c.last_at, c.alerted_at,
      coalesce(nullif(p.name, ''), nullif(u.name, ''), 'your friend') as name
    from explorer_checkins c left join profiles p on p.user_id = c.friend_id left join "user" u on u.id = c.friend_id
    where c.user_id = ${me} and c.done_at is null
    order by c.started_at desc limit 1
  `;
  if (!c) return null;
  const dueAt = ms(c.due_at)!;
  return { id: c.id, friendId: c.friend_id, friendName: c.name.split(" ")[0] ?? c.name, placeName: c.place_name, dueAt, startedAt: ms(c.started_at)!, lastAt: ms(c.last_at), overdue: Date.now() > dueAt, alerted: c.alerted_at != null };
}

/** Your check-in, if you're checked in somewhere. */
export const myCheckin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Checkin | null> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sweepCheckins(sql).catch(() => 0);
    return active(sql, context.userId);
  });

export const startCheckin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const friendId = String(row.friendId ?? "");
    const placeName = String(row.placeName ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    const placeId = /^p:[a-z0-9]+:[A-Z]{2}:[\w:.!-]{1,120}$/.test(String(row.placeId ?? "")) ? String(row.placeId) : null;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    const minutes = Math.round(Number(row.minutes));
    const zone = String(row.zone ?? "");
    if (!friendId || friendId.length > 80) throw new Error("Pick a friend to tell.");
    if (placeName.length < 2) throw new Error("Where are you going?");
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw new Error("Where are you going?");
    if (!(minutes >= MIN_MIN && minutes <= MAX_MIN)) throw new Error("Pick from 15 minutes to 12 hours.");
    return { friendId, placeName, placeId, lat, lon, minutes, zone: zoneOk(zone) ? zone : "America/New_York" };
  })
  .handler(async ({ data, context }): Promise<Checkin> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const friends = await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${context.userId} and friend_id = ${data.friendId}`;
    if (!friends[0]?.ok) throw new Error("You can only check in with a friend.");
    const now = await active(sql, context.userId);
    if (now) throw new Error(`You're checked in at ${now.placeName}. Check out first.`);
    const due = Date.now() + data.minutes * 60_000;
    await sql`
      insert into explorer_checkins (id, user_id, friend_id, place_id, place_name, zone, lat, lon, due_at, last_lat, last_lon, last_at)
      values (${`ck-${crypto.randomUUID()}`}, ${context.userId}, ${data.friendId}, ${data.placeId}, ${data.placeName}, ${data.zone}, ${data.lat}, ${data.lon}, ${new Date(due)}, ${data.lat}, ${data.lon}, now())
    `;
    await tell(sql, context.userId, data.friendId, `🧭 Exploring ${data.placeName}. Back out by ${clock(due, data.zone)}. If I haven't checked out by then, you'll get where my phone was last.`, data.lat, data.lon, data.placeId);
    return (await active(sql, context.userId))!;
  });

/** Where you are now (the open app every couple of minutes). */
export const pingCheckin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw new Error("Where?");
    return { lat, lon };
  })
  .handler(async ({ data, context }): Promise<Checkin | null> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`update explorer_checkins set last_lat = ${data.lat}, last_lon = ${data.lon}, last_at = now() where user_id = ${context.userId} and done_at is null`;
    await sweepCheckins(sql).catch(() => 0);
    return active(sql, context.userId);
  });

/** More time (from now, or from when you were due, whichever's later). */
export const extendCheckin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const minutes = Math.round(Number((input as { minutes?: unknown } | null)?.minutes));
    if (!(minutes >= 15 && minutes <= 240)) throw new Error("Pick from 15 minutes to 4 hours.");
    return { minutes };
  })
  .handler(async ({ data, context }): Promise<Checkin | null> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    // More time also means a fresh alert if this new time passes too.
    const [c] = await sql<{ friend_id: string; place_id: string | null; place_name: string; due_at: unknown; last_lat: number | null; last_lon: number | null; lat: number | null; lon: number | null; zone: string }>`
      update explorer_checkins set due_at = greatest(due_at, now()) + make_interval(mins => ${data.minutes}), alerted_at = null
      where user_id = ${context.userId} and done_at is null
      returning friend_id, place_id, place_name, due_at, last_lat, last_lon, lat, lon, zone
    `;
    if (c) await tell(sql, context.userId, c.friend_id, `⏱️ Staying longer at ${c.place_name}. New time to be out: ${clock(ms(c.due_at)!, c.zone)}.`, c.last_lat ?? c.lat, c.last_lon ?? c.lon, c.place_id);
    return active(sql, context.userId);
  });

/** Out, safe: your friend hears so. */
export const endCheckin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    return { lat: Math.abs(lat) <= 90 ? lat : null, lon: Math.abs(lon) <= 180 ? lon : null };
  })
  .handler(async ({ data, context }): Promise<{ done: boolean }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const [c] = await sql<{ friend_id: string; place_id: string | null; place_name: string; alerted_at: unknown; last_lat: number | null; last_lon: number | null; lat: number | null; lon: number | null }>`
      update explorer_checkins set done_at = now(), last_lat = coalesce(${data.lat}, last_lat), last_lon = coalesce(${data.lon}, last_lon)
      where user_id = ${context.userId} and done_at is null
      returning friend_id, place_id, place_name, alerted_at, last_lat, last_lon, lat, lon
    `;
    if (!c) return { done: false };
    await tell(sql, context.userId, c.friend_id, c.alerted_at ? `✅ Back out of ${c.place_name}, safe. Sorry for the scare: I'm fine.` : `✅ Back out of ${c.place_name}, safe.`, c.last_lat ?? c.lat, c.last_lon ?? c.lon, c.place_id);
    return { done: true };
  });

/** For browser tests in development: make a check-in overdue, and sweep. */
export const devOverdue = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`update explorer_checkins set due_at = now() - interval '5 minutes' where user_id = ${context.userId} and done_at is null`;
    return { told: await sweepCheckins(sql, true) };
  });
