/**
 * Hedge funds, the server side (rules and the house funds' prices: hedge-funds.ts).
 *
 * House funds: put Bounty Bucks in at today's NAV (units), cash out at the NAV then (after the
 * lock-up), less the performance fee on any profit. Ponzi Pines units in a collapsed era are worth
 * what's left (8%), and can't be cashed the day before it goes ("paused").
 *
 * Player funds: one open fund per manager (hunter level OWN_FUND_LEVEL and up). The manager and
 * their friends put money in for units; the manager buys and sells Exchange shares with the pool
 * (at the same ask and bid as anyone); a unit's worth the fund's cash and shares (at the bid) over
 * the units out. Cashing out sells a slice of every holding if the cash isn't there (market hours);
 * the manager gets OWN_PERF of a friend's profit. Closing the fund sells everything and pays
 * everyone out.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { FundId } from "@/lib/hedge-funds";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}
const ledgerId = () => `hl-${crypto.randomUUID()}`;
const toMs = (v: unknown) => new Date(v instanceof Date ? v.toISOString() : String(v)).getTime();

async function credit(sql: Sql, userId: string, cents: number, reason: string, ref: string) {
  if (cents <= 0) return;
  await sql`update hunt_wallet set cash = (cash * 100 + cents + ${cents}) / 100, cents = (cash * 100 + cents + ${cents}) % 100 where user_id = ${userId}`;
  await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${userId}, ${Math.round(cents / 100)}, ${reason}, ${ref})`;
}
/** Take whole dollars from your wallet (false if you haven't got them). */
async function debit(sql: Sql, userId: string, dollars: number, reason: string, ref: string) {
  const rows = await sql<{ cash: number }>`update hunt_wallet set cash = cash - ${dollars} where user_id = ${userId} and cash >= ${dollars} returning cash`;
  if (!rows[0]) return false;
  await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${userId}, ${-dollars}, ${reason}, ${ref})`;
  return true;
}

// --- The board

export type HouseFund = {
  id: FundId;
  key: string;
  name: string;
  nav: number;
  prevNav: number;
  history: { day: number; nav: number }[];
  ponzi?: { gated: boolean; shut: boolean; era: number; reopens: number | null; warnings: number };
  mine: { units: number; value: number; cost: number; lockedUntil: number } | null;
};
export type OldUnits = { key: string; name: string; units: number; value: number; cost: number };
export type PlayerFund = {
  id: string;
  name: string;
  manager: string;
  managerId: string;
  nav: number;
  aum: number;
  /** Since it started ($10 a unit). */
  ret: number;
  investors: number;
  mine: { units: number; value: number; cost: number; lockedUntil: number } | null;
};
export type MyFund = PlayerFund & { cash: number; holdings: { sym: string; shares: number; value: number; spent: number }[] };
export type FundsBoard = {
  house: HouseFund[];
  old: OldUnits[];
  level: number;
  needLevel: number;
  myFund: MyFund | null;
  friends: PlayerFund[];
  cash: number;
};

async function nameOf(sql: Sql, userId: string) {
  const rows = await sql<{ name: string }>`
    select coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A friend') as name
    from "user" u left join profiles p on p.user_id = u.id where u.id = ${userId}
  `;
  return rows[0]?.name ?? "A friend";
}

/** A player fund's worth: cash plus its shares at the bid (cents), and a unit's worth ($). */
async function worthOf(sql: Sql, fundId: string) {
  const { applyServerDemand, bidCents } = await import("@/lib/stocks");
  const ex = await import("@/lib/exchange");
  await applyServerDemand(sql);
  const f = (await sql<{ cash_cents: number; units: number }>`select cash_cents, units from hunt_pfunds where id = ${fundId}`)[0];
  const rows = await sql<{ sym: string; shares: number; spent_cents: number }>`select sym, shares, spent_cents from hunt_pfund_shares where fund_id = ${fundId} and shares > 0 order by sym`;
  const holdings = rows.map((r) => {
    const t = ex.tickerBySym.get(r.sym);
    const value = t ? bidCents(ex.priceAt(t)) * Number(r.shares) : 0;
    return { sym: r.sym, shares: Number(r.shares), value: value / 100, spent: Number(r.spent_cents) / 100 };
  });
  const cash = Number(f?.cash_cents ?? 0);
  const total = cash + holdings.reduce((n, h) => n + Math.round(h.value * 100), 0);
  const units = Number(f?.units ?? 0);
  return { cash, total, units, nav: units > 1e-9 ? total / 100 / units : 10, holdings };
}

async function playerFund(sql: Sql, row: { id: string; name: string; manager_id: string }, me: string): Promise<PlayerFund> {
  const w = await worthOf(sql, row.id);
  const mine = (await sql<{ units: number; cost_cents: number; locked_until: unknown }>`select units, cost_cents, locked_until from hunt_pfund_units where fund_id = ${row.id} and user_id = ${me} and units > 1e-9`)[0];
  const n = await sql<{ n: number }>`select count(*)::int as n from hunt_pfund_units where fund_id = ${row.id} and units > 1e-9`;
  return {
    id: row.id,
    name: row.name,
    manager: await nameOf(sql, row.manager_id),
    managerId: row.manager_id,
    nav: w.nav,
    aum: w.total / 100,
    ret: w.nav / 10 - 1,
    investors: Number(n[0]?.n ?? 0),
    mine: mine ? { units: Number(mine.units), value: Number(mine.units) * w.nav, cost: Number(mine.cost_cents) / 100, lockedUntil: toMs(mine.locked_until) } : null,
  };
}

async function boardFor(sql: Sql, userId: string): Promise<FundsBoard> {
  const hf = await import("@/lib/hedge-funds");
  const { applyServerDemand } = await import("@/lib/stocks");
  const { marketDay } = await import("@/lib/photo-market");
  const { userLevel } = await import("@/lib/hunt");
  await applyServerDemand(sql);
  const d = marketDay();
  const units = await sql<{ fund: string; units: number; cost_cents: number; locked_until: unknown }>`select fund, units, cost_cents, locked_until from hunt_fund_units where user_id = ${userId} and units > 1e-9`;
  const byKey = new Map(units.map((u) => [u.fund, u]));
  const house: HouseFund[] = hf.FUNDS.map((f) => {
    const key = hf.unitKey(f.id, d);
    const k = hf.readUnitKey(key)!;
    const nav = hf.navAt(f.id, Date.now(), k.era);
    const prevNav = hf.navClose(f.id, d - 1, k.era);
    const u = byKey.get(key);
    const ps = f.id === "ponzi" ? hf.ponziState(d) : null;
    return {
      id: f.id,
      key,
      name: f.id === "ponzi" ? hf.ponziName(ps!.era.n) : f.name,
      nav,
      prevNav,
      history: hf.navHistory(f.id, 30, d),
      ...(ps ? { ponzi: { gated: ps.gated, shut: ps.shut, era: ps.era.n, reopens: ps.shut ? ps.era.collapse + hf.PONZI_SHUT_DAYS : null, warnings: ps.toGo >= 1 && ps.toGo <= 6 ? 7 - ps.toGo : 0 } } : {}),
      mine: u ? { units: Number(u.units), value: Number(u.units) * nav, cost: Number(u.cost_cents) / 100, lockedUntil: toMs(u.locked_until) } : null,
    };
  });
  // Ponzi units from eras before this one: worth what was left.
  const old: OldUnits[] = units
    .filter((u) => u.fund.startsWith("ponzi:") && !house.some((h) => h.key === u.fund))
    .map((u) => {
      const era = hf.readUnitKey(u.fund)!.era!;
      const nav = hf.navClose("ponzi", hf.eraByN(era).collapse, era);
      return { key: u.fund, name: hf.ponziName(era), units: Number(u.units), value: Number(u.units) * nav, cost: Number(u.cost_cents) / 100 };
    });
  const mineRow = (await sql<{ id: string; name: string; manager_id: string }>`select id, name, manager_id from hunt_pfunds where manager_id = ${userId} and closed_at is null`)[0];
  let myFund: MyFund | null = null;
  if (mineRow) {
    const pf = await playerFund(sql, mineRow, userId);
    const w = await worthOf(sql, mineRow.id);
    myFund = { ...pf, cash: w.cash / 100, holdings: w.holdings };
  }
  // Your friends' open funds, and any fund you're in.
  const others = await sql<{ id: string; name: string; manager_id: string }>`
    select id, name, manager_id from hunt_pfunds f where closed_at is null and manager_id <> ${userId}
      and (exists (select 1 from friendships where user_id = ${userId} and friend_id = f.manager_id)
        or exists (select 1 from hunt_pfund_units u where u.fund_id = f.id and u.user_id = ${userId} and u.units > 1e-9))
    order by created_at limit 30
  `;
  const friends = (await Promise.all(others.map((r) => playerFund(sql, r, userId)))).sort((a, b) => b.ret - a.ret);
  const w = await sql<{ cash: number; cents: number }>`select cash, cents from hunt_wallet where user_id = ${userId}`;
  return {
    house,
    old,
    level: (await userLevel(sql, userId)).level,
    needLevel: hf.OWN_FUND_LEVEL,
    myFund,
    friends,
    cash: Number(w[0]?.cash ?? 0) + Number(w[0]?.cents ?? 0) / 100,
  };
}

export const fundsBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<FundsBoard> => boardFor(await openSql(), context.userId));

const readAmount = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const amount = Math.floor(Number(row.amount ?? 0));
  return { id: String(row.id ?? "").slice(0, 60), amount };
};

/** Your stakes in the house funds (for fund alerts, fund-alerts.ts): light, no prices. */
export const myFundStakes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await openSql();
    const rows = await sql<{ fund: string; units: number }>`select fund, units from hunt_fund_units where user_id = ${context.userId} and units > 1e-9`;
    return rows.map((r) => ({ key: r.fund, units: Number(r.units) }));
  });

// --- House funds

export const investHouse = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readAmount)
  .handler(async ({ context, data }): Promise<FundsBoard> => {
    const sql = await openSql();
    const hf = await import("@/lib/hedge-funds");
    const { guardTrade } = await import("@/lib/bounty");
    const { applyServerDemand } = await import("@/lib/stocks");
    await guardTrade(sql, context.userId);
    const f = hf.fundById.get(data.id as FundId);
    if (!f) throw new Error("Unknown fund.");
    if (!(data.amount >= hf.MIN_IN && data.amount <= hf.MAX_IN)) throw new Error(`Put in $${hf.MIN_IN} to $${hf.MAX_IN.toLocaleString()} at a time.`);
    if (f.id === "ponzi") {
      const ps = hf.ponziState();
      if (ps.shut) throw new Error("Ponzi Pines is closed while the Bureau looks into a few things.");
      if (ps.gated) throw new Error("Ponzi Pines isn't taking new money today. (It's \"rebalancing.\")");
    }
    await applyServerDemand(sql);
    const key = hf.unitKey(f.id);
    const nav = hf.navAt(f.id, Date.now(), hf.readUnitKey(key)!.era);
    const held = (await sql<{ cost_cents: number }>`select cost_cents from hunt_fund_units where user_id = ${context.userId} and fund = ${key}`)[0];
    if (Number(held?.cost_cents ?? 0) / 100 + data.amount > hf.MAX_IN * 2) throw new Error(`That's as much as ${f.name} takes from one hunter.`);
    if (!(await debit(sql, context.userId, data.amount, "fund-in", key))) throw new Error("Not enough Bounty Bucks.");
    const units = data.amount / nav;
    await sql`
      insert into hunt_fund_units (user_id, fund, units, cost_cents, locked_until) values (${context.userId}, ${key}, ${units}, ${data.amount * 100}, now() + make_interval(days => ${hf.LOCK_DAYS}))
      on conflict (user_id, fund) do update set units = hunt_fund_units.units + excluded.units, cost_cents = hunt_fund_units.cost_cents + excluded.cost_cents, locked_until = excluded.locked_until
    `;
    return boardFor(sql, context.userId);
  });

/** Cash out all your units in a house fund (or a dead Ponzi era's), less the performance fee on profit. */
export const redeemHouse = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ key: String((input as { key?: unknown })?.key ?? "").slice(0, 20) }))
  .handler(async ({ context, data }): Promise<{ board: FundsBoard; paid: number; fee: number; trophy?: string }> => {
    const sql = await openSql();
    const hf = await import("@/lib/hedge-funds");
    const { guardTrade } = await import("@/lib/bounty");
    const { applyServerDemand } = await import("@/lib/stocks");
    await guardTrade(sql, context.userId);
    let trophy: string | undefined;
    const k = hf.readUnitKey(data.key);
    if (!k) throw new Error("Unknown fund.");
    const f = hf.fundById.get(k.id)!;
    const row = (await sql<{ units: number; cost_cents: number; locked_until: unknown }>`select units, cost_cents, locked_until from hunt_fund_units where user_id = ${context.userId} and fund = ${data.key} and units > 1e-9`)[0];
    if (!row) throw new Error("You're not in that fund.");
    let nav: number;
    if (k.id === "ponzi") {
      const era = hf.eraByN(k.era ?? 1);
      const ps = hf.ponziState();
      const dead = ps.era.n !== era.n || ps.collapsed;
      if (!dead && ps.gated) throw new Error("Redemptions at Ponzi Pines are paused today while the fund \"rebalances.\" Check back tomorrow.");
      if (!dead && toMs(row.locked_until) > Date.now()) throw new Error(`Your money's locked in until ${new Date(toMs(row.locked_until)).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" })}.`);
      nav = dead ? hf.navClose("ponzi", era.collapse, era.n) : hf.navAt("ponzi", Date.now(), era.n);
      // Ponzi Pines' trophies (station.ts): out in the warning days, or in all the way down.
      const { giveTrophy } = await import("@/lib/pets");
      if (dead && (await giveTrophy(sql, context.userId, "bernard-mug")) !== "had") trophy = "Bernard's #1 Fan mug";
      if (!dead && ps.toGo >= 2 && ps.toGo <= 6 && (await giveTrophy(sql, context.userId, "saw-it-coming")) !== "had") trophy = "\"Saw It Coming\" plaque";
    } else {
      if (toMs(row.locked_until) > Date.now()) throw new Error(`Your money's locked in until ${new Date(toMs(row.locked_until)).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" })}.`);
      await applyServerDemand(sql);
      nav = hf.navAt(k.id);
    }
    const gone = await sql<{ units: number }>`delete from hunt_fund_units where user_id = ${context.userId} and fund = ${data.key} and units > 1e-9 returning units`;
    if (!gone[0]) throw new Error("You're not in that fund.");
    const value = Math.floor(Number(gone[0].units) * nav * 100);
    const fee = Math.max(0, Math.floor((value - Number(row.cost_cents)) * f.perf));
    await credit(sql, context.userId, value - fee, "fund-out", data.key);
    return { board: await boardFor(sql, context.userId), paid: (value - fee) / 100, fee: fee / 100, ...(trophy ? { trophy } : {}) };
  });

// --- Player funds

const fundOf = async (sql: Sql, id: string) => (await sql<{ id: string; name: string; manager_id: string }>`select id, name, manager_id from hunt_pfunds where id = ${id} and closed_at is null`)[0] ?? null;

export const createFund = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ name: String((input as { name?: unknown })?.name ?? "") }))
  .handler(async ({ context, data }): Promise<FundsBoard> => {
    const sql = await openSql();
    const hf = await import("@/lib/hedge-funds");
    const { userLevel } = await import("@/lib/hunt");
    const name = hf.cleanFundName(data.name);
    if (name.length < 3) throw new Error("Give it a name (3 letters or more).");
    const lvl = (await userLevel(sql, context.userId)).level;
    if (lvl < hf.OWN_FUND_LEVEL) throw new Error(`Running a fund is for hunters level ${hf.OWN_FUND_LEVEL} and up (you're ${lvl}).`);
    const made = await sql<{ id: string }>`insert into hunt_pfunds (id, manager_id, name) values (${`pf-${crypto.randomUUID()}`}, ${context.userId}, ${name}) on conflict do nothing returning id`;
    if (!made[0]) throw new Error("You already run a fund.");
    return boardFor(sql, context.userId);
  });

export const investFund = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readAmount)
  .handler(async ({ context, data }): Promise<FundsBoard> => {
    const sql = await openSql();
    const hf = await import("@/lib/hedge-funds");
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    const f = await fundOf(sql, data.id);
    if (!f) throw new Error("That fund's closed.");
    if (f.manager_id !== context.userId) {
      const ok = await sql`select 1 from friendships where user_id = ${context.userId} and friend_id = ${f.manager_id}`;
      if (!ok[0]) throw new Error("Only the manager's friends can put money in.");
    }
    if (!(data.amount >= hf.MIN_IN && data.amount <= hf.MAX_IN)) throw new Error(`Put in $${hf.MIN_IN} to $${hf.MAX_IN.toLocaleString()} at a time.`);
    const w = await worthOf(sql, f.id);
    if (!(await debit(sql, context.userId, data.amount, "pfund-in", f.id))) throw new Error("Not enough Bounty Bucks.");
    const units = data.amount / w.nav;
    await sql`update hunt_pfunds set cash_cents = cash_cents + ${data.amount * 100}, units = units + ${units} where id = ${f.id}`;
    await sql`
      insert into hunt_pfund_units (fund_id, user_id, units, cost_cents, locked_until) values (${f.id}, ${context.userId}, ${units}, ${data.amount * 100}, now() + make_interval(days => ${hf.LOCK_DAYS}))
      on conflict (fund_id, user_id) do update set units = hunt_pfund_units.units + excluded.units, cost_cents = hunt_pfund_units.cost_cents + excluded.cost_cents, locked_until = excluded.locked_until
    `;
    return boardFor(sql, context.userId);
  });

/** Raise cash in a fund: sell a slice of every holding (at the bid). Market hours only. */
async function raiseCash(sql: Sql, fundId: string, needCents: number) {
  const { addDemand, bidCents, marketIsOpen } = await import("@/lib/stocks");
  const ex = await import("@/lib/exchange");
  const w = await worthOf(sql, fundId);
  if (w.cash >= needCents) return;
  if (!w.holdings.length) return;
  if (!(await marketIsOpen())) throw new Error(`The fund's money is in stocks: cashing out goes through when the market's open (${ex.OPEN_MIN / 60} AM Eastern).`);
  const held = w.total - w.cash;
  const frac = Math.min(1, (needCents - w.cash) / Math.max(1, held));
  for (const h of w.holdings) {
    const n = Math.min(h.shares, Math.ceil(h.shares * frac - 1e-9));
    if (n < 1) continue;
    const t = ex.tickerBySym.get(h.sym)!;
    const got = bidCents(ex.priceAt(t)) * n;
    const spent = Math.round((h.spent * 100 * n) / h.shares);
    await sql`update hunt_pfund_shares set shares = shares - ${n}, spent_cents = spent_cents - ${spent} where fund_id = ${fundId} and sym = ${h.sym} and shares >= ${n}`;
    await sql`update hunt_pfunds set cash_cents = cash_cents + ${got} where id = ${fundId}`;
    await addDemand(sql, fundId, h.sym, -n);
  }
}

/** Pay one investor out of a fund: all their units, less the manager's cut of a friend's profit. */
async function payOut(sql: Sql, fundId: string, managerId: string, userId: string) {
  const { OWN_PERF } = await import("@/lib/hedge-funds");
  const row = (await sql<{ units: number; cost_cents: number }>`select units, cost_cents from hunt_pfund_units where fund_id = ${fundId} and user_id = ${userId} and units > 1e-9`)[0];
  if (!row) return { paid: 0, fee: 0 };
  let w = await worthOf(sql, fundId);
  const want = Math.floor(Number(row.units) * w.nav * 100);
  await raiseCash(sql, fundId, want);
  w = await worthOf(sql, fundId);
  // What the cash covers (selling rounds down a little): never more than the fund has.
  const value = Math.min(Math.floor(Number(row.units) * w.nav * 100), w.cash);
  const gone = await sql<{ units: number }>`delete from hunt_pfund_units where fund_id = ${fundId} and user_id = ${userId} and units > 1e-9 returning units`;
  if (!gone[0]) return { paid: 0, fee: 0 };
  await sql`update hunt_pfunds set cash_cents = cash_cents - ${value}, units = greatest(0, units - ${Number(gone[0].units)}) where id = ${fundId}`;
  const fee = userId === managerId ? 0 : Math.max(0, Math.floor((value - Number(row.cost_cents)) * OWN_PERF));
  await credit(sql, userId, value - fee, "pfund-out", fundId);
  await credit(sql, managerId, fee, "pfund-fee", fundId);
  return { paid: (value - fee) / 100, fee: fee / 100 };
}

export const redeemFund = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "").slice(0, 60) }))
  .handler(async ({ context, data }): Promise<{ board: FundsBoard; paid: number; fee: number }> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    const f = await fundOf(sql, data.id);
    if (!f) throw new Error("That fund's closed.");
    const row = (await sql<{ locked_until: unknown }>`select locked_until from hunt_pfund_units where fund_id = ${f.id} and user_id = ${context.userId} and units > 1e-9`)[0];
    if (!row) throw new Error("You're not in that fund.");
    if (toMs(row.locked_until) > Date.now()) throw new Error(`Your money's locked in until ${new Date(toMs(row.locked_until)).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" })}.`);
    const r = await payOut(sql, f.id, f.manager_id, context.userId);
    return { board: await boardFor(sql, context.userId), ...r };
  });

/** The manager trades the fund's money on the Exchange: buy or sell shares, at the ask or the bid. */
export const tradeFund = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const n = Math.floor(Number(row.n ?? 0));
    const sym = String(row.sym ?? "");
    if (!/^[A-Z]{3,5}$/.test(sym)) throw new Error("Unknown ticker");
    if (!(n >= 1 && n <= 100)) throw new Error("Trade 1 to 100 shares at a time.");
    return { id: String(row.id ?? "").slice(0, 60), sym, n, side: row.side === "sell" ? ("sell" as const) : ("buy" as const) };
  })
  .handler(async ({ context, data }): Promise<FundsBoard> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    const { addDemand, applyServerDemand, askCents, bidCents, marketIsOpen, usd } = await import("@/lib/stocks");
    const ex = await import("@/lib/exchange");
    await guardTrade(sql, context.userId);
    const f = await fundOf(sql, data.id);
    if (!f || f.manager_id !== context.userId) throw new Error("Only the manager trades for the fund.");
    const t = ex.tickerBySym.get(data.sym);
    if (!t || t.sym === "FILM") throw new Error("Unknown ticker");
    if (!(await marketIsOpen())) throw new Error(`The market's closed. It opens at ${ex.OPEN_MIN / 60} AM Eastern.`);
    await applyServerDemand(sql);
    const price = ex.priceAt(t);
    if (data.side === "buy") {
      const cost = askCents(price) * data.n;
      const paid = await sql`update hunt_pfunds set cash_cents = cash_cents - ${cost} where id = ${f.id} and cash_cents >= ${cost} returning id`;
      if (!paid[0]) throw new Error(`The fund hasn't got the cash: ${data.n} of ${data.sym} cost ${usd(cost)}.`);
      await sql`
        insert into hunt_pfund_shares (fund_id, sym, shares, spent_cents) values (${f.id}, ${data.sym}, ${data.n}, ${cost})
        on conflict (fund_id, sym) do update set shares = hunt_pfund_shares.shares + excluded.shares, spent_cents = hunt_pfund_shares.spent_cents + excluded.spent_cents
      `;
      await addDemand(sql, context.userId, data.sym, data.n);
    } else {
      const held = (await sql<{ shares: number; spent_cents: number }>`select shares, spent_cents from hunt_pfund_shares where fund_id = ${f.id} and sym = ${data.sym}`)[0];
      if (!held || Number(held.shares) < data.n) throw new Error(`The fund hasn't got ${data.n} of ${data.sym}.`);
      const spent = Math.round((Number(held.spent_cents) * data.n) / Number(held.shares));
      const sold = await sql`update hunt_pfund_shares set shares = shares - ${data.n}, spent_cents = spent_cents - ${spent} where fund_id = ${f.id} and sym = ${data.sym} and shares >= ${data.n} returning sym`;
      if (!sold[0]) throw new Error(`The fund hasn't got ${data.n} of ${data.sym}.`);
      await sql`update hunt_pfunds set cash_cents = cash_cents + ${bidCents(price) * data.n} where id = ${f.id}`;
      await addDemand(sql, context.userId, data.sym, -data.n);
    }
    return boardFor(sql, context.userId);
  });

/** Sell a manager's fund and pay everyone out (also when they delete their account). False: they don't run one. */
export async function shutFund(sql: Sql, manager: string) {
  const f = (await sql<{ id: string; manager_id: string }>`select id, manager_id from hunt_pfunds where manager_id = ${manager} and closed_at is null`)[0];
  if (!f) return false;
  const w = await worthOf(sql, f.id);
  await raiseCash(sql, f.id, w.total + 1);
  const people = await sql<{ user_id: string }>`select user_id from hunt_pfund_units where fund_id = ${f.id} and units > 1e-9`;
  for (const p of people) await payOut(sql, f.id, f.manager_id, p.user_id);
  // Anything left over (rounding, a stray share's worth) goes to the manager.
  const left = (await sql<{ cash_cents: number }>`update hunt_pfunds set closed_at = now(), cash_cents = 0, units = 0 where id = ${f.id} returning (select cash_cents from hunt_pfunds where id = ${f.id}) as cash_cents`)[0];
  if (left) await credit(sql, f.manager_id, Math.max(0, Number(left.cash_cents)), "pfund-close", f.id);
  return true;
}

/** Close your fund: sell everything and pay everyone out (your friends less your cut). */
export const closeFund = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<FundsBoard> => {
    const sql = await openSql();
    const { guardTrade } = await import("@/lib/bounty");
    await guardTrade(sql, context.userId);
    if (!(await shutFund(sql, context.userId))) throw new Error("You don't run a fund.");
    return boardFor(sql, context.userId);
  });

// --- Development only (browser tests)

export const devFunds = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { unlock?: boolean; collapse?: boolean; warnIn?: number }) => d)
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    if (data.unlock) {
      await sql`update hunt_fund_units set locked_until = now() - interval '1 minute' where user_id = ${context.userId}`;
      await sql`update hunt_pfund_units set locked_until = now() - interval '1 minute' where user_id = ${context.userId}`;
    }
    if (data.collapse) (await import("@/lib/hedge-funds")).devCollapseNow();
    if (data.warnIn) (await import("@/lib/hedge-funds")).devCollapseIn(data.warnIn);
    return { ok: true };
  });
