// The monthly ladder: wins against friends this month, you and your friends. Whoever tops it at the
// end of a month (with at least 3 wins) earns the Champion card back.
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type LadderRow = { id: string; name: string; wins: number; me: boolean };
const MIN_WINS = 3;

const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

export const monthLadder = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const now = new Date();
    const start = monthStart(now);
    const prev = monthStart(new Date(start.getTime() - 864e5));
    const people = await sql<{ id: string; name: string }>`
      select x.id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'Friend') as name
      from (select ${me}::text as id union select friend_id from friendships where user_id = ${me}) x
      left join profiles p on p.user_id = x.id
      left join "user" u on u.id = x.id
    `;
    const ids = people.map((p) => p.id);
    const count = async (from: Date, to: Date) =>
      sql<{ user_id: string; n: number }>`
        select user_id, count(*)::int as n from sightings_rewards
        where kind = 'win' and user_id = any(${ids}) and created_at >= ${from.toISOString()} and created_at < ${to.toISOString()}
        group by user_id
      `;
    const [thisMonth, lastMonth] = await Promise.all([count(start, new Date(now.getTime() + 864e5)), count(prev, start)]);
    const wins = (rows: { user_id: string; n: number }[], id: string) => Number(rows.find((r) => r.user_id === id)?.n ?? 0);
    const rows: LadderRow[] = people
      .map((p) => ({ id: p.id, name: p.id === me ? "You" : p.name, wins: wins(thisMonth, p.id), me: p.id === me }))
      .sort((a, b) => b.wins - a.wins || Number(b.me) - Number(a.me) || a.name.localeCompare(b.name));
    // Last month's top (ties share it).
    const best = Math.max(0, ...people.map((p) => wins(lastMonth, p.id)));
    const champion = best >= MIN_WINS && wins(lastMonth, me) === best;
    // Champions are remembered, so the back stays yours.
    if (champion) await sql`insert into sightings_rewards (user_id, ref, kind) values (${me}, ${`champion:${prev.toISOString().slice(0, 7)}`}, 'champion') on conflict do nothing`;
    const ever = await sql<{ n: number }>`select count(*)::int as n from sightings_rewards where user_id = ${me} and kind = 'champion'`;
    return { rows, month: start.toISOString().slice(0, 7), champion: Number(ever[0]?.n ?? 0) > 0, minWins: MIN_WINS };
  });
