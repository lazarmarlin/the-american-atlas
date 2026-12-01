/**
 * The research tree on the server (research.ts has the rules): your points (earned from what
 * you've done, less what you've spent) and learning a node.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { canLearn, nodeById, pointsFrom, type NodeId } from "@/lib/research";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

export type ResearchView = { points: number; earned: number; have: NodeId[]; level: number; from: { kinds: number; cases: number; jars: number; clear: number; heard: number } };

async function view(sql: Sql, userId: string): Promise<ResearchView> {
  const { userLevel } = await import("@/lib/hunt");
  const one = async (q: Promise<{ n: number }[]>) => Number((await q.catch(() => []))[0]?.n ?? 0);
  const [kinds, cases, jars, clear, heard, learned, lv] = await Promise.all([
    one(sql<{ n: number }>`select count(distinct kind)::int as n from cryptid_specimens where user_id = ${userId} and not test`),
    one(sql<{ n: number }>`select count(*)::int as n from case_files where user_id = ${userId}`),
    one(sql<{ n: number }>`select coalesce(sum(found), 0)::int as n from cryptid_relics where user_id = ${userId}`),
    one(sql<{ n: number }>`select count(*)::int as n from cryptid_photos where user_id = ${userId} and clear and not hoax`),
    one(sql<{ n: number }>`select count(*)::int as n from hunt_recordings where user_id = ${userId} and kind is not null`),
    sql<{ node: string }>`select node from hunt_research where user_id = ${userId}`,
    userLevel(sql, userId),
  ]);
  const from = { kinds, cases, jars, clear, heard };
  const earned = pointsFrom(from);
  const have = learned.map((r) => r.node as NodeId).filter((n) => nodeById.has(n));
  const spent = have.reduce((a, n) => a + nodeById.get(n)!.cost, 0);
  return { points: Math.max(0, earned - spent), earned, have, level: lv.level, from };
}

export const myResearch = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => view(await openSql(), context.userId));

export const learnResearch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { id: string }) => {
    if (!nodeById.has(d?.id as NodeId)) throw new Error("No such research.");
    return { id: d.id as NodeId };
  })
  .handler(async ({ data, context }) => {
    const sql = await openSql();
    const v = await view(sql, context.userId);
    const why = canLearn(data.id, v.have, v.level, v.points);
    if (why) throw new Error(why);
    await sql`insert into hunt_research (user_id, node) values (${context.userId}, ${data.id}) on conflict do nothing`;
    return view(sql, context.userId);
  });
