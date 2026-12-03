/**
 * The brokers' desks (brokers.ts): open and close shorts, buy puts, pay what you owe. Short positions
 * that hit their margin call or cap are closed when they're next looked at, at the price and the
 * moment that set them off; puts past their expiry are paid out (or not) the same way.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import {
  MAX_PUT_UNITS,
  MAX_SHORT_UNITS,
  PUT_DAYS,
  RISKS,
  STRIKES,
  assetClose,
  assetName,
  assetPrice,
  borrowFee,
  brokerById,
  firstCross,
  putExpiry,
  putPayout,
  putPremium,
  triggerPrice,
  validAsset,
  type BrokerId,
  type PutDays,
  type Risk,
  type StrikeKind,
} from "@/lib/brokers";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

const cents = (dollars: number) => Math.round(dollars * 100);
const g = globalThis as { __devBrokerNow?: number | null };
/** The clock (development tests can move it). */
const clock = () => (import.meta.env.DEV && g.__devBrokerNow ? g.__devBrokerNow : Date.now());

export type ShortView = {
  id: string;
  broker: BrokerId;
  asset: string;
  name: string;
  units: number;
  entry: number;
  price: number;
  collateral: number;
  risk: Risk;
  trigger: number | null;
  /** What closing now would hand back (collateral plus or minus the move, less fees); negative: what you'd owe. */
  value: number;
  openedAt: number;
  closed: null | { at: number; exit: number; returned: number; how: string };
};
export type PutView = {
  id: string;
  broker: BrokerId;
  asset: string;
  name: string;
  units: number;
  strike: number;
  premium: number;
  expires: number;
  price: number;
  /** Worth now, if it expired at today's price. */
  worth: number;
  settled: null | { at: number; paid: number };
};
export type Desk = { now: number; cash: number; debt: Record<BrokerId, number>; shorts: ShortView[]; puts: PutView[]; note: string[] };

async function cashCents(sql: Sql, userId: string) {
  const w = await sql<{ cash: number; cents: number }>`select cash, cents from hunt_wallet where user_id = ${userId}`;
  return Number(w[0]?.cash ?? 0) * 100 + Number(w[0]?.cents ?? 0);
}
/** Take money (in cents) if it's there; false if not. */
async function charge(sql: Sql, userId: string, c: number, reason: string, ref: string) {
  if (c <= 0) return true;
  const rows = await sql`
    update hunt_wallet set cash = (cash * 100 + cents - ${c}) / 100, cents = (cash * 100 + cents - ${c}) % 100
    where user_id = ${userId} and cash * 100 + cents >= ${c} returning cash
  `;
  if (!rows[0]) return false;
  await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${`hl-${crypto.randomUUID()}`}, ${userId}, ${-Math.round(c / 100)}, ${reason}, ${ref})`;
  return true;
}
async function credit(sql: Sql, userId: string, c: number, reason: string, ref: string) {
  if (c <= 0) return;
  await sql`insert into hunt_wallet (user_id) values (${userId}) on conflict (user_id) do nothing`;
  await sql`update hunt_wallet set cash = (cash * 100 + cents + ${c}) / 100, cents = (cash * 100 + cents + ${c}) % 100 where user_id = ${userId}`;
  await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${`hl-${crypto.randomUUID()}`}, ${userId}, ${Math.round(c / 100)}, ${reason}, ${ref})`;
}

async function debtsOf(sql: Sql, userId: string): Promise<Record<BrokerId, number>> {
  const rows = await sql<{ broker: string; cents: number }>`select broker, cents from broker_debt where user_id = ${userId} and cents > 0`;
  const out = { kettle: 0, pines: 0 } as Record<BrokerId, number>;
  for (const r of rows) out[r.broker as BrokerId] = Number(r.cents) / 100;
  return out;
}

/**
 * Settle money coming back from a position: to what you owe that broker first, the rest to your cash.
 * Money going out beyond your cash becomes a debt.
 */
async function settle(sql: Sql, userId: string, broker: BrokerId, c: number, ref: string) {
  if (c >= 0) {
    const owed = Number((await sql<{ cents: number }>`select cents from broker_debt where user_id = ${userId} and broker = ${broker}`)[0]?.cents ?? 0);
    const toDebt = Math.min(owed, c);
    if (toDebt) await sql`update broker_debt set cents = cents - ${toDebt} where user_id = ${userId} and broker = ${broker}`;
    await credit(sql, userId, c - toDebt, "broker", ref);
    return;
  }
  const need = -c;
  const have = Math.max(0, await cashCents(sql, userId));
  const take = Math.min(have, need);
  if (take) await charge(sql, userId, take, "broker", ref);
  if (need > take) {
    await sql`insert into broker_debt (user_id, broker, cents) values (${userId}, ${broker}, ${need - take})
      on conflict (user_id, broker) do update set cents = broker_debt.cents + ${need - take}`;
  }
}

type ShortRow = { id: string; broker: string; asset: string; era: number | null; units: number; entry: number; collateral_cents: number; risk: number; opened_at: Date; checked_at: Date; closed_at: Date | null; exit: number | null; returned_cents: number | null; how: string | null };

/** What a short hands back closed at `exit` at time `at` (cents; negative: you owe). */
function shortReturn(r: ShortRow, exit: number, at: number) {
  const b = brokerById.get(r.broker as BrokerId)!;
  const pnl = (Number(r.entry) - exit) * r.units;
  const fee = borrowFee(b, Number(r.entry), r.units, new Date(r.opened_at).getTime(), at);
  let back = Number(r.collateral_cents) + cents(pnl - fee - b.commission);
  // Margin call and capped: never less than nothing back.
  if (Number(r.risk) !== 3) back = Math.max(0, back);
  return back;
}

async function closeShortRow(sql: Sql, userId: string, r: ShortRow, exit: number, at: number, how: string) {
  const back = shortReturn(r, exit, at);
  const done = await sql`update broker_short set closed_at = ${new Date(at)}, exit = ${exit}, returned_cents = ${back}, how = ${how} where id = ${r.id} and closed_at is null returning id`;
  if (!done[0]) return null;
  await settle(sql, userId, r.broker as BrokerId, back, `short ${r.asset} x${r.units} ${how}`);
  await sql`insert into hunt_gains (user_id, profit) values (${userId}, ${Math.round((back - Number(r.collateral_cents)) / 100)})`.catch(() => {});
  if (r.asset.startsWith("T:")) {
    const { addDemand } = await import("@/lib/stocks");
    await addDemand(sql, userId, r.asset.slice(2), r.units);
  }
  return back;
}

/** Margin calls and caps since you last looked, and puts that have expired. Notes for each. */
async function sweep(sql: Sql, userId: string, now: number) {
  const notes: string[] = [];
  const open = await sql<ShortRow>`select * from broker_short where user_id = ${userId} and closed_at is null`;
  for (const r of open) {
    const trig = triggerPrice(Number(r.entry), Number(r.collateral_cents) / 100, r.units, Number(r.risk) as Risk);
    if (trig == null) continue;
    const from = new Date(r.checked_at).getTime();
    const hit = firstCross(r.asset, trig, from, now, r.era);
    if (hit != null) {
      const back = await closeShortRow(sql, userId, r, trig, hit, Number(r.risk) === 1 ? "margin call" : "cap");
      if (back != null) {
        const b = brokerById.get(r.broker as BrokerId)!;
        notes.push(`${b.name} closed your short on ${assetName(r.asset, r.era)} (${Number(r.risk) === 1 ? "margin call" : "it hit the cap"}). ${back > 0 ? `$${(back / 100).toFixed(2)} came back.` : "Nothing came back."}`);
      }
    } else await sql`update broker_short set checked_at = ${new Date(now)} where id = ${r.id}`;
  }
  const { marketDay } = await import("@/lib/photo-market");
  const { CLOSE_MIN, marketMinute } = await import("@/lib/exchange");
  const today = marketDay(now);
  const closedToday = marketMinute(now) >= CLOSE_MIN;
  const puts = await sql<{ id: string; broker: string; asset: string; era: number | null; units: number; strike: number; expires_day: number }>`
    select id, broker, asset, era, units, strike, expires_day from broker_put where user_id = ${userId} and settled_at is null
  `;
  for (const p of puts) {
    if (p.expires_day > today || (p.expires_day === today && !closedToday)) continue;
    const close = assetClose(p.asset, p.expires_day, p.era);
    const pay = cents(putPayout(Number(p.strike), close) * p.units);
    const done = await sql`update broker_put set settled_at = ${new Date(now)}, paid_cents = ${pay} where id = ${p.id} and settled_at is null returning id`;
    if (!done[0]) continue;
    await settle(sql, userId, p.broker as BrokerId, pay, `put ${p.asset} x${p.units}`);
    notes.push(pay > 0 ? `Your put on ${assetName(p.asset, p.era)} paid $${(pay / 100).toFixed(2)}.` : `Your put on ${assetName(p.asset, p.era)} expired worthless.`);
  }
  return notes;
}

async function deskOf(sql: Sql, userId: string, notes: string[] = []): Promise<Desk> {
  const now = clock();
  notes = [...notes, ...(await sweep(sql, userId, now))];
  const shorts = await sql<ShortRow>`select * from broker_short where user_id = ${userId} and (closed_at is null or closed_at > now() - interval '14 days') order by opened_at desc limit 40`;
  const puts = await sql<{ id: string; broker: string; asset: string; era: number | null; units: number; strike: number; premium_cents: number; expires_day: number; settled_at: Date | null; paid_cents: number | null }>`
    select * from broker_put where user_id = ${userId} and (settled_at is null or settled_at > now() - interval '14 days') order by bought_at desc limit 40
  `;
  return {
    now,
    cash: (await cashCents(sql, userId)) / 100,
    debt: await debtsOf(sql, userId),
    note: notes,
    shorts: shorts.map((r) => {
      const price = assetPrice(r.asset, now, r.era);
      return {
        id: r.id,
        broker: r.broker as BrokerId,
        asset: r.asset,
        name: assetName(r.asset, r.era),
        units: r.units,
        entry: Number(r.entry),
        price,
        collateral: Number(r.collateral_cents) / 100,
        risk: Number(r.risk) as Risk,
        trigger: triggerPrice(Number(r.entry), Number(r.collateral_cents) / 100, r.units, Number(r.risk) as Risk),
        value: shortReturn(r, price * (1 + brokerById.get(r.broker as BrokerId)!.slip), now) / 100,
        openedAt: new Date(r.opened_at).getTime(),
        closed: r.closed_at ? { at: new Date(r.closed_at).getTime(), exit: Number(r.exit), returned: Number(r.returned_cents) / 100, how: r.how ?? "closed" } : null,
      };
    }),
    puts: puts.map((p) => {
      const price = assetPrice(p.asset, now, p.era);
      return {
        id: p.id,
        broker: p.broker as BrokerId,
        asset: p.asset,
        name: assetName(p.asset, p.era),
        units: p.units,
        strike: Number(p.strike),
        premium: Number(p.premium_cents) / 100,
        expires: p.expires_day,
        price,
        worth: putPayout(Number(p.strike), price) * p.units,
        settled: p.settled_at ? { at: new Date(p.settled_at).getTime(), paid: Number(p.paid_cents) / 100 } : null,
      };
    }),
  };
}

export const myDesk = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => deskOf(await openSql(), context.userId));

async function readyToTrade(sql: Sql, userId: string, brokerId: BrokerId, asset: string) {
  const b = brokerById.get(brokerId);
  if (!b) throw new Error("No such broker.");
  if (!validAsset(asset)) throw new Error("You can't bet against that here.");
  const wont = b.wont.find((w) => w.asset === asset);
  if (wont) throw new Error(wont.line);
  const { guardTrade } = await import("@/lib/bounty");
  await guardTrade(sql, userId);
  const { marketIsOpen } = await import("@/lib/stocks");
  if (!(await marketIsOpen())) throw new Error("The market's closed. Come back after 6 AM Eastern.");
  const debt = await debtsOf(sql, userId);
  const owed = Object.entries(debt).filter(([, d]) => d > 0);
  if (owed.length) {
    const [who, d] = owed[0]!;
    throw new Error(`You owe ${brokerById.get(who as BrokerId)!.name} $${d.toFixed(2)}. Pay that first.`);
  }
  // Ponzi Pines, while it's shut (after a collapse): nothing to trade.
  if (asset === "F:ponzi") {
    const { ponziState } = await import("@/lib/hedge-funds");
    const { marketDay } = await import("@/lib/photo-market");
    const st = ponziState(marketDay(clock())) as { shut?: boolean } | null;
    if (st && st.shut) throw new Error("Ponzi Pines is shut this week. Nothing to bet against.");
  }
  return b;
}

const readBroker = (row: Record<string, unknown>) => String(row.broker ?? "") as BrokerId;

export const openShort = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const units = Math.floor(Number(row.units ?? 0));
    const risk = Number(row.risk) as Risk;
    if (!(units >= 1 && units <= MAX_SHORT_UNITS)) throw new Error(`Short 1 to ${MAX_SHORT_UNITS} at a time.`);
    if (risk !== 1 && risk !== 2 && risk !== 3) throw new Error("Pick how much risk to take.");
    return { broker: readBroker(row), asset: String(row.asset ?? ""), units, risk };
  })
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const b = await readyToTrade(sql, context.userId, data.broker, data.asset);
    const now = clock();
    const { eraOf } = await import("@/lib/hedge-funds");
    const { marketDay } = await import("@/lib/photo-market");
    const era = data.asset === "F:ponzi" ? eraOf(marketDay(now)).n : null;
    const entry = Math.round(assetPrice(data.asset, now, era) * (1 - b.slip) * 10_000) / 10_000;
    const collateral = cents(entry * data.units * RISKS[data.risk].up);
    const total = collateral + cents(b.commission);
    if (!(await charge(sql, context.userId, total, "broker", `short ${data.asset} x${data.units}`))) {
      throw new Error(`That takes $${(total / 100).toFixed(2)} up front (collateral${b.commission ? " and commission" : ""}). Not enough Bounty Bucks.`);
    }
    await sql`insert into broker_short (id, user_id, broker, asset, era, units, entry, collateral_cents, risk, opened_at, checked_at)
      values (${`bs-${crypto.randomUUID()}`}, ${context.userId}, ${b.id}, ${data.asset}, ${era}, ${data.units}, ${entry}, ${collateral}, ${data.risk}, ${new Date(now)}, ${new Date(now)})`;
    if (data.asset.startsWith("T:")) {
      const { addDemand } = await import("@/lib/stocks");
      await addDemand(sql, context.userId, data.asset.slice(2), -data.units);
    }
    return deskOf(sql, context.userId);
  });

export const closeShort = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: String(((input ?? {}) as { id?: unknown }).id ?? "") }))
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const now = clock();
    // Anything that went off since you last looked goes first.
    const notes = await sweep(sql, context.userId, now);
    const r = (await sql<ShortRow>`select * from broker_short where id = ${data.id} and user_id = ${context.userId}`)[0];
    if (!r) throw new Error("No such position.");
    if (r.closed_at) return deskOf(sql, context.userId, notes);
    const { marketIsOpen } = await import("@/lib/stocks");
    if (!(await marketIsOpen())) throw new Error("The market's closed. Come back after 6 AM Eastern.");
    const b = brokerById.get(r.broker as BrokerId)!;
    const exit = assetPrice(r.asset, now, r.era) * (1 + b.slip);
    const back = await closeShortRow(sql, context.userId, r, exit, now, "closed");
    if (back != null && back < 0) notes.push(`That cost more than you had: the rest is owed to ${b.name}.`);
    return deskOf(sql, context.userId, notes);
  });

export const buyPut = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const units = Math.floor(Number(row.units ?? 0));
    const days = Number(row.days) as PutDays;
    const strike = String(row.strike ?? "") as StrikeKind;
    if (!(units >= 1 && units <= MAX_PUT_UNITS)) throw new Error(`1 to ${MAX_PUT_UNITS} at a time.`);
    if (!PUT_DAYS.includes(days)) throw new Error("Pick when it expires.");
    if (!(strike in STRIKES)) throw new Error("Pick a strike.");
    return { broker: readBroker(row), asset: String(row.asset ?? ""), units, days, strike };
  })
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const b = await readyToTrade(sql, context.userId, data.broker, data.asset);
    const now = clock();
    const { eraOf } = await import("@/lib/hedge-funds");
    const { marketDay } = await import("@/lib/photo-market");
    const era = data.asset === "F:ponzi" ? eraOf(marketDay(now)).n : null;
    const price = assetPrice(data.asset, now, era);
    const strike = Math.round(price * STRIKES[data.strike] * 100) / 100;
    const premium = cents(putPremium(data.asset, price, data.strike, data.days) * (1 + b.slip) * data.units);
    const total = premium + cents(b.commission);
    if (!(await charge(sql, context.userId, total, "broker", `put ${data.asset} x${data.units}`))) throw new Error(`That costs $${(total / 100).toFixed(2)}. Not enough Bounty Bucks.`);
    await sql`insert into broker_put (id, user_id, broker, asset, era, units, strike, premium_cents, expires_day, bought_at)
      values (${`bp-${crypto.randomUUID()}`}, ${context.userId}, ${b.id}, ${data.asset}, ${era}, ${data.units}, ${strike}, ${premium}, ${putExpiry(data.days, now)}, ${new Date(now)})`;
    return deskOf(sql, context.userId);
  });

export const payBroker = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ broker: readBroker((input ?? {}) as Record<string, unknown>) }))
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const owed = Number((await sql<{ cents: number }>`select cents from broker_debt where user_id = ${context.userId} and broker = ${data.broker}`)[0]?.cents ?? 0);
    const pay = Math.min(owed, Math.max(0, await cashCents(sql, context.userId)));
    if (!pay) throw new Error(owed ? "You've no cash to pay with." : "You don't owe them anything.");
    if (await charge(sql, context.userId, pay, "broker", `debt ${data.broker}`)) await sql`update broker_debt set cents = cents - ${pay} where user_id = ${context.userId} and broker = ${data.broker}`;
    return deskOf(sql, context.userId);
  });

/** Development only (browser tests): move the brokers' clock (null: real time). */
export const devBrokerClock = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const at = ((input ?? {}) as { at?: unknown }).at;
    return { at: at == null ? null : Number(at) };
  })
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    g.__devBrokerNow = data.at;
    return { at: data.at };
  });

/** Development only (browser tests): put a short on the books as if it had been opened earlier. */
export const devBrokerShort = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { broker: String(row.broker ?? "kettle"), asset: String(row.asset ?? ""), units: Number(row.units), entry: Number(row.entry), collateral: Number(row.collateral), risk: Number(row.risk), at: Number(row.at) };
  })
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const id = `bs-${crypto.randomUUID()}`;
    await sql`insert into broker_short (id, user_id, broker, asset, era, units, entry, collateral_cents, risk, opened_at, checked_at)
      values (${id}, ${context.userId}, ${data.broker}, ${data.asset}, ${null}, ${data.units}, ${data.entry}, ${cents(data.collateral)}, ${data.risk}, ${new Date(data.at)}, ${new Date(data.at)})`;
    return { id };
  });
