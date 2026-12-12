/**
 * Condition reports: what an explorer place looks like now, from people who went (still standing,
 * falling apart, collapsed, gone, fenced off, posted, restored, open to visitors), with a short note.
 * A timeline of a place falling down (or coming back), and a warning for the next visitor when the
 * latest says it's fenced or posted. One report a place a day each, twenty a day in all; no links,
 * contact details or worse in the notes.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export const CONDITIONS = {
  standing: { label: "Still standing", emoji: "🏚️" },
  crumbling: { label: "Falling apart", emoji: "🧱" },
  collapsed: { label: "Collapsed", emoji: "💥" },
  gone: { label: "Gone: nothing left", emoji: "🕳️" },
  fenced: { label: "Fenced off", emoji: "🚧" },
  posted: { label: "No trespassing signs", emoji: "⛔" },
  restored: { label: "Restored", emoji: "🛠️" },
  open: { label: "Open to visitors", emoji: "🎟️" },
} as const;
export type Condition = keyof typeof CONDITIONS;
export const WARN: Condition[] = ["fenced", "posted"];

export type Report = { id: string; state: Condition; note: string; at: number; by: string; mine: boolean };
export type Reports = { reports: Report[]; warn: Report | null };

const NOTE_MAX = 280;
const A_DAY = 20;
const ID_RE = /^p:[a-z0-9]+:[A-Z]{2}:[\w:.!-]{1,120}$/;
const ms = (v: unknown) => (v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const BLOCKED = new Set(["fuck", "fucking", "shit", "bitch", "cunt", "dick", "pussy", "cock", "nigger", "nigga", "faggot", "fag", "retard", "whore", "slut", "porn", "nude", "nudes"]);

/** Why a note can't go up, or null. */
export function noteProblem(text: string): string | null {
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|co|me|ly|app|tv|xyz)\b)/i.test(text)) return "No links.";
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) return "No email addresses.";
  if (/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(text)) return "No phone numbers.";
  if (text.toLowerCase().split(/[^a-z]+/).some((w) => BLOCKED.has(w))) return "Keep it family friendly.";
  return null;
}

async function listFor(sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>, me: string, placeId: string): Promise<Reports> {
  const rows = await sql<{ id: string; state: Condition; note: string; created_at: unknown; user_id: string; name: string }>`
    select r.id, r.state, r.note, r.created_at, r.user_id, coalesce(nullif(split_part(coalesce(nullif(p.name, ''), u.name, ''), ' ', 1), ''), 'An explorer') as name
    from explorer_reports r left join profiles p on p.user_id = r.user_id left join "user" u on u.id = r.user_id
    where r.place_id = ${placeId}
    order by r.created_at desc limit 30
  `;
  const reports = rows.map((r) => ({ id: r.id, state: r.state, note: r.note, at: ms(r.created_at), by: r.user_id === me ? "You" : r.name, mine: r.user_id === me }));
  // The latest from the last two years: if it says fenced or posted, the next visitor hears it first.
  const latest = reports.find((r) => Date.now() - r.at < 2 * 365 * 86_400_000) ?? null;
  return { reports, warn: latest && WARN.includes(latest.state) ? latest : null };
}

export const placeReports = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { placeId?: unknown } | null)?.placeId ?? "");
    if (!ID_RE.test(id)) throw new Error("Which place?");
    return { placeId: id };
  })
  .handler(async ({ data, context }): Promise<Reports> => {
    const { getSql } = await import("@/lib/db");
    return listFor(await getSql(), context.userId, data.placeId);
  });

export const addReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const placeId = String(row.placeId ?? "");
    if (!ID_RE.test(placeId)) throw new Error("Which place?");
    const state = String(row.state ?? "") as Condition;
    if (!(state in CONDITIONS)) throw new Error("Pick what it's like now.");
    const note = String(row.note ?? "").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
    const why = note ? noteProblem(note) : null;
    if (why) throw new Error(why);
    return { placeId, state, note };
  })
  .handler(async ({ data, context }): Promise<Reports> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const { canonicalPlace } = await import("@/lib/catalog.server");
    if (!(await canonicalPlace(data.placeId))) throw new Error("That place isn't in the atlas.");
    const [counts] = await sql<{ here: number; today: number }>`
      select count(*) filter (where place_id = ${data.placeId})::int as here, count(*)::int as today
      from explorer_reports where user_id = ${context.userId} and created_at > now() - interval '1 day'
    `;
    if ((counts?.here ?? 0) > 0) throw new Error("You've reported on this place today. Thanks!");
    if ((counts?.today ?? 0) >= A_DAY) throw new Error(`That's ${A_DAY} reports today. More tomorrow.`);
    await sql`
      insert into explorer_reports (id, place_id, user_id, state, note)
      values (${`er-${crypto.randomUUID()}`}, ${data.placeId}, ${context.userId}, ${data.state}, ${data.note})
    `;
    return listFor(sql, context.userId, data.placeId);
  });

export const removeReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    const placeId = String(row.placeId ?? "");
    if (!/^er-[0-9a-f-]{36}$/.test(id) || !ID_RE.test(placeId)) throw new Error("Which report?");
    return { id, placeId };
  })
  .handler(async ({ data, context }): Promise<Reports> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from explorer_reports where id = ${data.id} and user_id = ${context.userId}`;
    return listFor(sql, context.userId, data.placeId);
  });
