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
/** Prices to the penny: what one share costs to buy (rounded up) and pays to sell (rounded down), in cents. */
export const askCents = (price: number) => Math.max(1, Math.ceil(price * BUY_X * 100 - 1e-9));
export const bidCents = (price: number) => Math.max(0, Math.floor(price * SELL_X * 100 + 1e-9));
export const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
  // Earnings (brand-events.ts): beat or miss, from what players bought from the brand this
  // quarter (the 91 days before) against the quarter before that. Sent as "E:<sym>": ±1.
  const { earningsOf, earningsFrom, weekOf, QUARTER_WEEKS } = await import("@/lib/brand-events");
  const sales = await sql<{ brand: string; day: number; spent: number }>`
    select split_part(ref, '|', 2) as brand, floor(extract(epoch from at) / 86400)::int as day, sum(-amount)::int as spent
    from hunt_ledger where reason = 'buy' and ref like '%|%' and at > now() - interval '200 days'
    group by 1, 2
  `.catch(() => [] as { brand: string; day: number; spent: number }[]);
  const between = (brand: string, from: number, to: number) => sales.filter((r) => r.brand === brand && Number(r.day) >= from && Number(r.day) < to).reduce((n, r) => n + Number(r.spent), 0);
  for (let w = weekOf(today) - QUARTER_WEEKS; w <= weekOf(today); w++) {
    const e = earningsOf(w);
    if (!e || e.day > today) continue;
    (out[String(e.day)] ??= {})[`E:${e.brand.sym}`] = earningsFrom(between(e.brand.id, e.day - 91, e.day), between(e.brand.id, e.day - 182, e.day - 91), e.brand.sym, e.day);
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

/** Your shares by ticker (for shareholder perks, exchange.ts). Server-side. */
export async function sharesOf(sql: Sql, userId: string): Promise<Record<string, number>> {
  const rows = await sql<{ sym: string; shares: number }>`select sym, shares from hunt_shares where user_id = ${userId} and shares > 0`.catch(() => []);
  return Object.fromEntries(rows.map((r) => [r.sym, Number(r.shares)]));
}

/** What you hold of a ticker, and what it cost you in all (dollars, to the cent). */
export type Holding = { sym: string; shares: number; spent: number };
export type Portfolio = { holdings: Holding[]; cash: number };

async function portfolioOf(sql: Sql, userId: string): Promise<Portfolio> {
  const [rows, w] = await Promise.all([
    sql<{ sym: string; shares: number; spent_cents: number }>`select sym, shares, spent_cents from hunt_shares where user_id = ${userId} and shares > 0 order by sym`,
    sql<{ cash: number; cents: number }>`select cash, cents from hunt_wallet where user_id = ${userId}`,
  ]);
  return { holdings: rows.map((r) => ({ sym: r.sym, shares: Number(r.shares), spent: Number(r.spent_cents) / 100 })), cash: Number(w[0]?.cash ?? 0) + Number(w[0]?.cents ?? 0) / 100 };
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
  if (!ex.marketOpen() && !g.__devMarketOpen) throw new Error(`The market's closed. It opens at ${ex.OPEN_MIN / 60} AM Eastern.`);
  return ex.priceAt(t);
}

export type Trade = { portfolio: Portfolio; price: number; total: number; n: number; /** A quick fortune brought on the wealth tax. */ tax?: Tax | null };

// --- The wealth tax (a gag with teeth): make TAX_TRIGGER or more on stocks within a day and a
// newly elected official taxes half your cash. Pay it, or wait out their term (TAX_TERM_DAYS) with
// your trading frozen. At most once a week.
export const TAX_TRIGGER = 300;
export const TAX_TERM_DAYS = 3;
export const TAX_OFFICIAL = { name: "Mildred Thistlewood", party: "the Fair Share Party", title: "Treasurer" };
export type Tax = { due: number; state: "due" | "waiting"; until: number | null; gains: number };

async function taxOf(sql: Sql, userId: string): Promise<Tax | null> {
  const rows = await sql<{ due: number; state: string; until: unknown }>`select due, state, until from hunt_tax where user_id = ${userId}`;
  const r = rows[0];
  if (!r || r.state === "paid" || r.state === "over") return null;
  const until = r.until ? new Date(String(r.until instanceof Date ? r.until.toISOString() : r.until)).getTime() : null;
  if (r.state === "waiting" && until && until <= Date.now()) {
    await sql`update hunt_tax set state = 'over' where user_id = ${userId}`;
    return null;
  }
  const g = await sql<{ gains: number }>`select coalesce(sum(profit), 0)::int as gains from hunt_gains where user_id = ${userId} and at > now() - interval '1 day'`;
  return { due: Number(r.due), state: r.state as Tax["state"], until, gains: Number(g[0]?.gains ?? 0) };
}

/** After a sale: a day's stock profits over the line bring on the tax (once a week at most). */
async function maybeTax(sql: Sql, userId: string): Promise<Tax | null> {
  const g = await sql<{ gains: number }>`select coalesce(sum(profit), 0)::int as gains from hunt_gains where user_id = ${userId} and at > now() - interval '1 day'`;
  if (Number(g[0]?.gains ?? 0) < TAX_TRIGGER) return null;
  const w = await sql<{ cash: number }>`select cash from hunt_wallet where user_id = ${userId}`;
  const due = Math.floor(Number(w[0]?.cash ?? 0) / 2);
  if (due < 1) return null;
  const made = await sql`
    insert into hunt_tax (user_id, due, state, started, until) values (${userId}, ${due}, 'due', now(), null)
    on conflict (user_id) do update set due = excluded.due, state = 'due', started = now(), until = null
    where hunt_tax.started < now() - interval '7 days'
    returning user_id
  `;
  return made[0] ? taxOf(sql, userId) : null;
}

/** Trading's frozen while the tax is owed (not yet decided) or while you wait out the term. */
async function taxBlocks(sql: Sql, userId: string) {
  const tax = await taxOf(sql, userId);
  if (!tax) return;
  if (tax.state === "due") throw new Error(`${TAX_OFFICIAL.title} ${TAX_OFFICIAL.name} wants a word: pay the wealth tax or wait out the term before trading again.`);
  throw new Error(`${TAX_OFFICIAL.title} ${TAX_OFFICIAL.name} is in office until ${new Date(tax.until!).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" })}. Your trading's frozen till then.`);
}

export const myTax = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Tax | null> => taxOf(await openSql(), context.userId));

/** Pay it: half your cash (as it was when the tax came in, or all you have now if less). */
export const payTax = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ paid: number; cash: number }> => {
    const sql = await openSql();
    const tax = await taxOf(sql, context.userId);
    if (!tax || tax.state !== "due") throw new Error("There's no tax to pay.");
    const rows = await sql<{ paid: number; cash: number }>`
      with owed as (
        select least(${tax.due}, cash) as paid from hunt_wallet where user_id = ${context.userId}
      ), paid as (
        update hunt_wallet set cash = cash - (select paid from owed) where user_id = ${context.userId} returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, -(select paid from owed), 'wealth-tax', ${TAX_OFFICIAL.name} from owed
      ), done as (
        update hunt_tax set state = 'paid' where user_id = ${context.userId} returning user_id
      )
      select (select paid from owed) as paid, (select cash from paid) as cash
    `;
    return { paid: Number(rows[0]?.paid ?? 0), cash: Number(rows[0]?.cash ?? 0) };
  });

/** Don't pay: wait out the term, with your trading frozen until it ends. */
export const waitOutTax = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Tax | null> => {
    const sql = await openSql();
    await sql`update hunt_tax set state = 'waiting', until = now() + make_interval(days => ${TAX_TERM_DAYS}) where user_id = ${context.userId} and state = 'due'`;
    return taxOf(sql, context.userId);
  });

export const buyShares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readTrade)
  .handler(async ({ context, data }): Promise<Trade> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    await taxBlocks(sql, context.userId);
    const price = await quoteFor(sql, data.sym);
    // To the penny: the ask (a hair over the price) times the shares.
    const cost = askCents(price) * data.n;
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = (cash * 100 + cents - ${cost}) / 100, cents = (cash * 100 + cents - ${cost}) % 100
        where user_id = ${context.userId} and cash * 100 + cents >= ${cost} returning cash
      ), held as (
        insert into hunt_shares (user_id, sym, shares, spent, spent_cents) select ${context.userId}, ${data.sym}, ${data.n}, ${Math.round(cost / 100)}, ${cost} from paid
        on conflict (user_id, sym) do update set shares = hunt_shares.shares + excluded.shares, spent = hunt_shares.spent + excluded.spent, spent_cents = hunt_shares.spent_cents + excluded.spent_cents
        returning shares
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${-Math.round(cost / 100)}, 'stock-buy', ${`${data.sym} x${data.n} ${usd(cost)}`} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error(`Not enough Bounty Bucks: ${data.n} share${data.n > 1 ? "s" : ""} of ${data.sym} cost ${usd(cost)}.`);
    await addDemand(sql, context.userId, data.sym, data.n);
    return { portfolio: await portfolioOf(sql, context.userId), price, total: cost / 100, n: data.n };
  });

export const sellShares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readTrade)
  .handler(async ({ context, data }): Promise<Trade> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    await taxBlocks(sql, context.userId);
    const price = await quoteFor(sql, data.sym);
    // To the penny: the bid (a hair under the price) times the shares.
    const pay = bidCents(price) * data.n;
    const held = await sql<{ shares: number; spent_cents: number }>`select shares, spent_cents from hunt_shares where user_id = ${context.userId} and sym = ${data.sym}`;
    const basis = held[0] && Number(held[0].shares) >= data.n ? Math.floor((Number(held[0].spent_cents) * data.n) / Number(held[0].shares)) : 0;
    // What these shares cost you, in proportion, comes off what you've spent on the rest.
    const rows = await sql<{ shares: number }>`
      with sold as (
        update hunt_shares set spent = spent - (spent * ${data.n}) / shares, spent_cents = spent_cents - (spent_cents * ${data.n}) / shares, shares = shares - ${data.n}
        where user_id = ${context.userId} and sym = ${data.sym} and shares >= ${data.n}
        returning shares
      ), paid as (
        update hunt_wallet set cash = (cash * 100 + cents + ${pay}) / 100, cents = (cash * 100 + cents + ${pay}) % 100
        where user_id = ${context.userId} and exists (select 1 from sold) returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${Math.round(pay / 100)}, 'stock-sell', ${`${data.sym} x${data.n} ${usd(pay)}`} from sold
      )
      select shares from sold
    `;
    if (!rows[0]) throw new Error(`You don't have ${data.n} share${data.n > 1 ? "s" : ""} of ${data.sym}.`);
    await addDemand(sql, context.userId, data.sym, -data.n);
    const profit = Math.round((pay - basis) / 100);
    await sql`insert into hunt_gains (user_id, profit) values (${context.userId}, ${profit})`;
    const tax = pay > basis ? await maybeTax(sql, context.userId) : null;
    return { portfolio: await portfolioOf(sql, context.userId), price, total: pay / 100, n: data.n, tax };
  });

// Development only (browser tests): trade outside market hours, and bring on the tax.
// (Kept on globalThis: in development a module can be loaded more than once.)
const g = globalThis as { __devMarketOpen?: boolean };
/** The market's open (or opened for a browser test): for funds.ts. */
export async function marketIsOpen() {
  return (await import("@/lib/exchange")).marketOpen() || Boolean(g.__devMarketOpen);
}
export const devMarket = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ open: (input as { open?: unknown })?.open === true }))
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    g.__devMarketOpen = data.open;
    return { open: data.open };
  });
export const devTax = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ gains: Math.floor(Number((input as { gains?: unknown })?.gains ?? 0)) }))
  .handler(async ({ context, data }): Promise<Tax | null> => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`insert into hunt_gains (user_id, profit) values (${context.userId}, ${data.gains})`;
    return maybeTax(sql, context.userId);
  });
