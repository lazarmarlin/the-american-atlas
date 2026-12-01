/**
 * Stocks on the Exchange: buy and sell shares of any ticker (but film) at the live price while the
 * market's open, and the demand players make (goods sold, shares traded), which nudges the next
 * day's close (exchange.ts). Each player's say in a day is capped (DEMAND_CAP units per ticker).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Demand } from "@/lib/exchange";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

export const DEMAND_CAP = 25;
/** Buying pays a little over the price, selling gets a little under (the spread). */
export const BUY_X = 1.005;
export const SELL_X = 0.995;
export const MAX_SHARES = 100;
const SYM_RE = /^[A-Z]{3,4}$/;

/** Count a player's buying (+) or selling (−) of a ticker today, their say capped either way. */
export async function addDemand(sql: Sql, userId: string, sym: string, units: number) {
  if (!units || sym === "FILM") return;
  const { marketDay } = await import("@/lib/photo-market");
  await sql`
    insert into hunt_demand (day, sym, user_id, net) values (${marketDay()}, ${sym}, ${userId}, ${Math.max(-DEMAND_CAP, Math.min(DEMAND_CAP, units))})
    on conflict (day, sym, user_id) do update set net = greatest(${-DEMAND_CAP}, least(${DEMAND_CAP}, hunt_demand.net + ${units}))
  `.catch(() => {});
}

// The pushes, worked out from the table: a day's net (all players) pushes the next day's close.
let cached: { day: number; at: number; demand: Demand } | null = null;
async function demandFrom(sql: Sql): Promise<Demand> {
  const { marketDay } = await import("@/lib/photo-market");
  const { pushFrom } = await import("@/lib/exchange");
  const today = marketDay();
  if (cached && cached.day === today && Date.now() - cached.at < 10 * 60_000) return cached.demand;
  const rows = await sql<{ day: number; sym: string; net: number }>`
    select day, sym, sum(net)::int as net from hunt_demand where day < ${today} group by day, sym having sum(net) <> 0
  `;
  const out: Demand = {};
  for (const r of rows) {
    const day = String(Number(r.day) + 1);
    (out[day] ??= {})[r.sym] = Math.round(pushFrom(Number(r.net)) * 1e6) / 1e6;
  }
  cached = { day: today, at: Date.now(), demand: out };
  return out;
}

/** Make this server's prices include the players' pushes (before pricing anything). */
export async function applyServerDemand(sql: Sql) {
  const { setDemand } = await import("@/lib/exchange");
  setDemand(await demandFrom(sql));
}

/** The players' pushes, for the phone to work prices out with (fetched once a day). */
export const marketDemand = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async (): Promise<{ day: number; demand: Demand }> => {
    const { marketDay } = await import("@/lib/photo-market");
    return { day: marketDay(), demand: await demandFrom(await openSql()) };
  });

export type Holding = { sym: string; shares: number; spent: number };
export type Portfolio = { holdings: Holding[]; cash: number };

async function portfolioOf(sql: Sql, userId: string): Promise<Portfolio> {
  const [rows, w] = await Promise.all([
    sql<{ sym: string; shares: number; spent: number }>`select sym, shares, spent from hunt_shares where user_id = ${userId} and shares > 0 order by sym`,
    sql<{ cash: number }>`select cash from hunt_wallet where user_id = ${userId}`,
  ]);
  return { holdings: rows.map((r) => ({ sym: r.sym, shares: Number(r.shares), spent: Number(r.spent) })), cash: Number(w[0]?.cash ?? 0) };
}

export const myPortfolio = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Portfolio> => portfolioOf(await openSql(), context.userId));

const readTrade = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const sym = String(row.sym ?? "");
  const n = Math.floor(Number(row.n ?? 0));
  if (!SYM_RE.test(sym)) throw new Error("Unknown ticker");
  if (!(n >= 1 && n <= MAX_SHARES)) throw new Error(`Trade 1 to ${MAX_SHARES} shares at a time.`);
  return { sym, n };
};

async function quoteFor(sql: Sql, sym: string) {
  await applyServerDemand(sql);
  const ex = await import("@/lib/exchange");
  const t = ex.tickerBySym.get(sym);
  if (!t || sym === "FILM") throw new Error("Film's bought by the roll, at the counter.");
  if (!ex.marketOpen()) throw new Error(`The market's closed. It opens at ${ex.OPEN_MIN / 60} AM Eastern.`);
  return ex.priceAt(t);
}

export type Trade = { portfolio: Portfolio; price: number; total: number; n: number };

export const buyShares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readTrade)
  .handler(async ({ context, data }): Promise<Trade> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    const price = await quoteFor(sql, data.sym);
    const total = Math.max(1, Math.round(price * data.n * BUY_X));
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${total} where user_id = ${context.userId} and cash >= ${total} returning cash
      ), held as (
        insert into hunt_shares (user_id, sym, shares, spent) select ${context.userId}, ${data.sym}, ${data.n}, ${total} from paid
        on conflict (user_id, sym) do update set shares = hunt_shares.shares + excluded.shares, spent = hunt_shares.spent + excluded.spent
        returning shares
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${-total}, 'stock-buy', ${`${data.sym} x${data.n}`} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error(`Not enough Bounty Bucks: ${data.n} share${data.n > 1 ? "s" : ""} of ${data.sym} cost $${total}.`);
    await addDemand(sql, context.userId, data.sym, data.n);
    return { portfolio: await portfolioOf(sql, context.userId), price, total, n: data.n };
  });

export const sellShares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readTrade)
  .handler(async ({ context, data }): Promise<Trade> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    const price = await quoteFor(sql, data.sym);
    const total = Math.max(0, Math.round(price * data.n * SELL_X));
    // What these shares cost you, in proportion, comes off what you've spent on the rest.
    const rows = await sql<{ shares: number }>`
      with sold as (
        update hunt_shares set spent = spent - (spent * ${data.n}) / shares, shares = shares - ${data.n}
        where user_id = ${context.userId} and sym = ${data.sym} and shares >= ${data.n}
        returning shares
      ), paid as (
        update hunt_wallet set cash = cash + ${total} where user_id = ${context.userId} and exists (select 1 from sold) returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${total}, 'stock-sell', ${`${data.sym} x${data.n}`} from sold
      )
      select shares from sold
    `;
    if (!rows[0]) throw new Error(`You don't have ${data.n} share${data.n > 1 ? "s" : ""} of ${data.sym}.`);
    await addDemand(sql, context.userId, data.sym, -data.n);
    return { portfolio: await portfolioOf(sql, context.userId), price, total, n: data.n };
  });
