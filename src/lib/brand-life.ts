/**
 * The brand desk (Money): sponsors, recalls, dividends, the repair bench, spare kit, the weekend
 * drop and gear reviews. The rules are in brand-events.ts; this is the server side.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Wallet } from "@/lib/bounty";
import type { BrandId, EquipKind } from "@/lib/brands";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}
const ledgerId = () => `hl-${crypto.randomUUID()}`;
const KIND_RE = /^[a-z-]{3,20}$/;

export type Desk = {
  sponsor: { brand: BrandId; stipend: number; paidThisWeek: boolean } | null;
  /** A sponsor that just dropped you (and why), shown once. */
  ended: { brand: BrandId; why: string } | null;
  offers: BrandId[];
  progress: { brand: BrandId; catches: number }[];
  need: number;
  recall: { brand: BrandId; week: number; why: string; yours: { kind: EquipKind; n: number; refund: number }[]; claimed: number | null } | null;
  /** Dividends just paid (this look), and the last few. */
  dividends: { sym: string; day: number; cents: number }[];
  paidNow: number;
  broken: { item: string; kind: EquipKind; brand: BrandId | null; cost: number }[];
  spares: { item: string; kind: EquipKind; brand: BrandId | null; back: number; n: number }[];
  drop: { brand: BrandId; kind: EquipKind; price: number; bought: boolean } | null;
  nextDrop: { brand: BrandId; kind: EquipKind; day: number };
  reviewsLeft: number;
  wallet: Wallet;
};

// --- Sponsors

/** Your kit's brands: one per kit you own (null for plain). */
function kitBrands(w: Wallet): { kind: string; brand: BrandId | null }[] {
  return w.kit.map((k) => {
    const l = w.brands?.[k];
    const b = l ? (Object.keys(l)[0] as BrandId | undefined) : undefined;
    return { kind: k, brand: b ?? null };
  });
}

/** Still loyal? Every branded kit you own is theirs (or a collab of theirs), and at least one is. */
async function loyalty(w: Wallet, sponsor: BrandId): Promise<{ ok: boolean; why: string }> {
  const { brandById } = await import("@/lib/brands");
  const { brandedName } = await import("@/lib/brand-events");
  const ofThem = (b: BrandId) => b === sponsor || (brandById.get(b)?.collab ?? []).includes(sponsor as never);
  const kit = kitBrands(w).filter((k) => k.brand);
  const rival = kit.find((k) => !ofThem(k.brand!));
  if (rival) return { ok: false, why: `${brandById.get(sponsor)!.name} saw your ${brandedName(rival.kind as EquipKind, rival.brand)}.` };
  if (!kit.length) return { ok: false, why: `You don't carry any ${brandById.get(sponsor)!.name} kit anymore.` };
  return { ok: true, why: "" };
}

/** Check your sponsor still wants you; if not, the deal's off (returns who left and why). */
export async function checkSponsor(sql: Sql, userId: string, w: Wallet): Promise<{ brand: BrandId; why: string } | null> {
  const row = (await sql<{ brand: string }>`select brand from hunt_sponsor where user_id = ${userId}`)[0];
  if (!row) return null;
  const l = await loyalty(w, row.brand as BrandId);
  if (l.ok) return null;
  await sql`delete from hunt_sponsor where user_id = ${userId}`;
  // They don't come back right away: the count toward another offer starts over.
  await sql`update hunt_brand_catches set n = 0 where user_id = ${userId} and brand = ${row.brand}`;
  return { brand: row.brand as BrandId, why: l.why };
}

/** A catch: it counts toward a sponsor's offer for each brand of kit you have along. Called from hunt.ts. */
export async function brandCatch(sql: Sql, userId: string) {
  const { brandById, isStockBrand } = await import("@/lib/brands");
  const labels = await sql<{ item: string }>`
    select b.item from cryptid_bag b where b.user_id = ${userId} and b.n > 0 and b.item like 'brand:%'
      and exists (select 1 from cryptid_bag k where k.user_id = ${userId} and k.n > 0 and k.item = 'kit:' || split_part(b.item, ':', 2))
  `.catch(() => []);
  const brands = new Set<string>();
  for (const l of labels) {
    const id = l.item.split(":")[2] as BrandId;
    const b = brandById.get(id);
    if (!b) continue;
    if (isStockBrand(id)) brands.add(id);
    for (const c of b.collab ?? []) brands.add(c);
  }
  for (const b of brands) {
    await sql`insert into hunt_brand_catches (user_id, brand, n) values (${userId}, ${b}, 1) on conflict (user_id, brand) do update set n = hunt_brand_catches.n + 1`.catch(() => {});
  }
}

// --- Dividends: the holders on earnings day, taken once; each paid when they next look.

/** Take the holders of a brand's stock for its earnings day (once). */
async function snapshot(sql: Sql, sym: string, day: number, rate: number) {
  const ex = await import("@/lib/exchange");
  const fresh = await sql<{ sym: string }>`insert into hunt_dividend_days (sym, day) values (${sym}, ${day}) on conflict do nothing returning sym`;
  const t = ex.tickerBySym.get(sym);
  if (!fresh[0] || !t) return;
  const perShare = ex.closeOn(t, day - 1) * rate * 100;
  await sql`
    insert into hunt_dividends (user_id, sym, day, cents)
    select user_id, ${sym}, ${day}, floor(shares * ${perShare}::float8)::int from hunt_shares where sym = ${sym} and shares > 0
    on conflict do nothing
  `;
}

async function payDividends(sql: Sql, userId: string): Promise<number> {
  const { earningsOf, weekOf, DIVIDEND, EVENTS_START } = await import("@/lib/brand-events");
  const { marketDay } = await import("@/lib/photo-market");
  const ex = await import("@/lib/exchange");
  await (await import("@/lib/stocks")).applyServerDemand(sql);
  const today = marketDay();
  for (let w = weekOf(today) - 3; w <= weekOf(today); w++) {
    const e = earningsOf(w);
    if (!e || e.day < EVENTS_START || e.day > today || (e.day === today && ex.marketMinute() < ex.REPORT_MIN)) continue;
    await snapshot(sql, e.brand.sym, e.day, ex.earningsResult(e.brand.sym, e.day) > 0 ? DIVIDEND.beat : DIVIDEND.miss);
  }
  const due = await sql<{ cents: number; sym: string }>`update hunt_dividends set paid = true where user_id = ${userId} and not paid returning cents, sym`;
  const cents = due.reduce((n, r) => n + Number(r.cents), 0);
  if (cents > 0) {
    await sql`update hunt_wallet set cash = (cash * 100 + cents + ${cents}) / 100, cents = (cash * 100 + cents + ${cents}) % 100 where user_id = ${userId}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${userId}, ${Math.round(cents / 100)}, 'dividend', ${due.map((d) => d.sym).join(",")})`;
  }
  return cents;
}

// --- The desk

async function priceOf(w: Wallet, kind: EquipKind, brand: BrandId | null) {
  const { KIT_KINDS } = await import("@/lib/photo-market");
  const item = (KIT_KINDS as string[]).includes(kind) ? `kit:${kind}` : `gear:${kind}`;
  return (brand ? w.brandPrices?.[`${item}|${brand}`] : undefined) ?? w.prices[item] ?? 10;
}

/** Recall refunds: the brand's price before its stock dropped (no stock nudge). */
async function recallRefunds(w: Wallet, brand: BrandId) {
  const { brandById, brandPrice } = await import("@/lib/brands");
  const { KIT_KINDS } = await import("@/lib/photo-market");
  const b = brandById.get(brand)!;
  const out: { kind: EquipKind; n: number; refund: number }[] = [];
  for (const [kind, labels] of Object.entries(w.brands ?? {})) {
    const n = labels?.[brand] ?? 0;
    if (!n) continue;
    const item = (KIT_KINDS as string[]).includes(kind) ? `kit:${kind}` : `gear:${kind}`;
    out.push({ kind: kind as EquipKind, n, refund: brandPrice(w.prices[item] ?? 10, b, 1) * n });
  }
  return out;
}

async function deskFor(sql: Sql, userId: string, ended: Desk["ended"] = null): Promise<Desk> {
  const { walletOf } = await import("@/lib/bounty");
  const ev = await import("@/lib/brand-events");
  const { brandById } = await import("@/lib/brands");
  const { marketDay } = await import("@/lib/photo-market");
  const paidNow = await payDividends(sql, userId);
  let w = await walletOf(sql, userId);
  ended = ended ?? (await checkSponsor(sql, userId, w));
  const day = marketDay();
  const week = ev.weekOf(day);
  const sp = (await sql<{ brand: string; paid_week: number }>`select brand, paid_week from hunt_sponsor where user_id = ${userId}`)[0];
  const catches = await sql<{ brand: string; n: number }>`select brand, n from hunt_brand_catches where user_id = ${userId} order by n desc`;
  const rc = ev.recallNow(day);
  const claim = rc ? (await sql<{ paid: number }>`select paid from hunt_recall_claims where user_id = ${userId} and week = ${week}`)[0] : undefined;
  const bag = await sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and n > 0 and (item like 'spare:%' or item like 'broken:%')`;
  const broken: Desk["broken"] = [];
  const spares: Desk["spares"] = [];
  for (const r of bag) {
    const s = ev.readSpare(r.item);
    if (!s) continue;
    const price = await priceOf(w, s.kind, s.brand);
    if (s.broken) for (let i = 0; i < Number(r.n); i++) broken.push({ item: r.item, kind: s.kind, brand: s.brand, cost: ev.repairCost(price, s.brand ? brandById.get(s.brand)! : null) });
    else spares.push({ item: r.item, kind: s.kind, brand: s.brand, back: ev.spareBack(price), n: Number(r.n) });
  }
  const drop = ev.dropNow(day);
  const dropKind = drop?.makes[0];
  const bought = drop ? Boolean((await sql<{ n: number }>`select 1 as n from hunt_ledger where user_id = ${userId} and reason = 'buy' and ref = ${`kit:${dropKind}|${drop.id}`} and at > now() - interval '7 days'`)[0]) : false;
  const nextWeek = ev.dropOpen(day) ? week + 1 : week;
  const nd = ev.dropOf(nextWeek);
  const reviews = await sql<{ n: number }>`select count(*)::int as n from critter_reviews where user_id = ${userId} and at > now() - interval '1 day'`;
  const recent = await sql<{ sym: string; day: number; cents: number }>`select sym, day, cents from hunt_dividends where user_id = ${userId} and paid order by day desc limit 5`;
  if (paidNow) w = await walletOf(sql, userId);
  return {
    sponsor: sp ? { brand: sp.brand as BrandId, stipend: ev.stipendOf(brandById.get(sp.brand as BrandId)!), paidThisWeek: Number(sp.paid_week) >= week } : null,
    ended,
    offers: sp ? [] : catches.filter((c) => Number(c.n) >= ev.SPONSOR_CATCHES && brandById.has(c.brand as BrandId)).map((c) => c.brand as BrandId),
    progress: catches.filter((c) => brandById.has(c.brand as BrandId)).slice(0, 3).map((c) => ({ brand: c.brand as BrandId, catches: Number(c.n) })),
    need: ev.SPONSOR_CATCHES,
    recall: rc ? { brand: rc.brand.id, week, why: ev.recallWhy(week), yours: await recallRefunds(w, rc.brand.id), claimed: claim ? Number(claim.paid) : null } : null,
    dividends: recent.map((r) => ({ sym: r.sym, day: Number(r.day), cents: Number(r.cents) })),
    paidNow,
    broken,
    spares,
    drop: drop && dropKind ? { brand: drop.id, kind: dropKind, price: w.brandPrices?.[`kit:${dropKind}|${drop.id}`] ?? 0, bought } : null,
    nextDrop: { brand: nd.id, kind: nd.makes[0]!, day: ev.weekStart(nextWeek) + 4 },
    reviewsLeft: Math.max(0, ev.REVIEWS_A_DAY - Number(reviews[0]?.n ?? 0)),
    wallet: w,
  };
}

export const brandDesk = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Desk> => deskFor(await openSql(), context.userId));

const readBrand = (input: unknown) => String((input as { brand?: unknown } | null)?.brand ?? "").slice(0, 20);

export const acceptSponsor = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readBrand)
  .handler(async ({ context, data: brand }): Promise<Desk> => {
    const sql = await openSql();
    const { rateGuard, walletOf } = await import("@/lib/bounty");
    const { SPONSOR_CATCHES } = await import("@/lib/brand-events");
    const { isStockBrand } = await import("@/lib/brands");
    await rateGuard(sql, context.userId, "brand");
    if (!isStockBrand(brand)) throw new Error("Unknown brand.");
    const c = (await sql<{ n: number }>`select n from hunt_brand_catches where user_id = ${context.userId} and brand = ${brand}`)[0];
    if (Number(c?.n ?? 0) < SPONSOR_CATCHES) throw new Error("They haven't noticed you yet. Keep catching with their kit.");
    if (!(await loyalty(await walletOf(sql, context.userId), brand)).ok) throw new Error("They only sponsor hunters who carry their kit and no one else's.");
    const rows = await sql<{ brand: string }>`insert into hunt_sponsor (user_id, brand) values (${context.userId}, ${brand}) on conflict (user_id) do nothing returning brand`;
    if (!rows[0]) throw new Error("You already have a sponsor. Drop them first.");
    return deskFor(sql, context.userId);
  });

export const dropSponsor = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Desk> => {
    const sql = await openSql();
    await sql`delete from hunt_sponsor where user_id = ${context.userId}`;
    return deskFor(sql, context.userId);
  });

export const claimStipend = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Desk> => {
    const sql = await openSql();
    const { rateGuard, walletOf } = await import("@/lib/bounty");
    const { stipendOf, weekOf } = await import("@/lib/brand-events");
    const { brandById } = await import("@/lib/brands");
    const { marketDay } = await import("@/lib/photo-market");
    await rateGuard(sql, context.userId, "brand");
    const ended = await checkSponsor(sql, context.userId, await walletOf(sql, context.userId));
    if (ended) return deskFor(sql, context.userId, ended);
    const week = weekOf(marketDay());
    const rows = await sql<{ brand: string }>`update hunt_sponsor set paid_week = ${week} where user_id = ${context.userId} and paid_week < ${week} returning brand`;
    if (!rows[0]) throw new Error("This week's is paid. Next one Monday.");
    const pay = stipendOf(brandById.get(rows[0].brand as BrandId)!);
    await sql`update hunt_wallet set cash = cash + ${pay} where user_id = ${context.userId}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${context.userId}, ${pay}, 'sponsor', ${rows[0].brand})`;
    return deskFor(sql, context.userId);
  });

/** Send recalled gear back: all of it, for a full refund (once a recall). */
export const claimRecall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Desk> => {
    const sql = await openSql();
    const { rateGuard, walletOf } = await import("@/lib/bounty");
    const { recallNow, weekOf } = await import("@/lib/brand-events");
    const { KIT_KINDS, marketDay } = await import("@/lib/photo-market");
    await rateGuard(sql, context.userId, "brand");
    const r = recallNow();
    if (!r) throw new Error("Nothing's recalled right now.");
    const w = await walletOf(sql, context.userId);
    const yours = await recallRefunds(w, r.brand.id);
    if (!yours.length) throw new Error(`You don't have any ${r.brand.name} gear.`);
    const total = yours.reduce((n, y) => n + y.refund, 0);
    const week = weekOf(marketDay());
    const ok = await sql<{ week: number }>`insert into hunt_recall_claims (user_id, week, brand, paid) values (${context.userId}, ${week}, ${r.brand.id}, ${total}) on conflict do nothing returning week`;
    if (!ok[0]) throw new Error("You've sent yours back already.");
    for (const y of yours) {
      const item = (KIT_KINDS as string[]).includes(y.kind) ? `kit:${y.kind}` : `gear:${y.kind}`;
      await sql`update cryptid_bag set n = greatest(0, n - ${y.n}) where user_id = ${context.userId} and item = ${item}`;
      await sql`update cryptid_bag set n = 0 where user_id = ${context.userId} and item = ${`brand:${y.kind}:${r.brand.id}`}`;
    }
    await sql`update hunt_wallet set cash = cash + ${total} where user_id = ${context.userId}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${context.userId}, ${total}, 'recall', ${r.brand.id})`;
    return deskFor(sql, context.userId);
  });

const readSpareIn = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const item = String(row.item ?? "");
  if (!/^(spare|broken):[a-z-]{3,20}:[a-z]{3,20}$/.test(item)) throw new Error("Unknown item");
  const price = Math.floor(Number(row.price ?? 0));
  return { item, price: Number.isFinite(price) ? price : 0 };
};

/** Take one spare or broken thing out of the bag (false if you don't have it). */
async function takeOne(sql: Sql, userId: string, item: string) {
  const rows = await sql<{ n: number }>`update cryptid_bag set n = n - 1 where user_id = ${userId} and item = ${item} and n > 0 returning n`;
  return Boolean(rows[0]);
}
async function putOne(sql: Sql, userId: string, item: string) {
  await sql`insert into cryptid_bag (user_id, item, n) values (${userId}, ${item}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
}
/** Kit back in use: what you had of that kind (if anything) becomes a spare. */
async function intoUse(sql: Sql, userId: string, kind: EquipKind, brand: BrandId | null) {
  const { walletOf, addLabel } = await import("@/lib/bounty");
  const { spareItem } = await import("@/lib/brand-events");
  const w = await walletOf(sql, userId);
  if (w.kit.includes(kind as never)) {
    const l = w.brands?.[kind];
    const had = l ? ((Object.keys(l)[0] as BrandId | undefined) ?? null) : null;
    await putOne(sql, userId, spareItem(kind, had));
  } else {
    await putOne(sql, userId, `kit:${kind}`);
  }
  await addLabel(sql, userId, kind, brand, true);
}

/** Fix broken kit at the repair bench. It goes back in use (what you have now becomes a spare). */
export const repairKit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readSpareIn)
  .handler(async ({ context, data }): Promise<Desk> => {
    const sql = await openSql();
    const { rateGuard, walletOf } = await import("@/lib/bounty");
    const { readSpare, repairCost } = await import("@/lib/brand-events");
    const { brandById } = await import("@/lib/brands");
    await rateGuard(sql, context.userId, "brand");
    const s = readSpare(data.item);
    if (!s?.broken) throw new Error("That isn't broken.");
    const w = await walletOf(sql, context.userId);
    const cost = repairCost(await priceOf(w, s.kind, s.brand), s.brand ? brandById.get(s.brand)! : null);
    if (w.cash < cost) throw new Error("Not enough Bounty Bucks for the repair.");
    if (!(await takeOne(sql, context.userId, data.item))) throw new Error("You don't have that.");
    const paid = await sql<{ cash: number }>`update hunt_wallet set cash = cash - ${cost} where user_id = ${context.userId} and cash >= ${cost} returning cash`;
    if (!paid[0]) {
      await putOne(sql, context.userId, data.item);
      throw new Error("Not enough Bounty Bucks for the repair.");
    }
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${context.userId}, ${-cost}, 'repair', ${data.item})`;
    await intoUse(sql, context.userId, s.kind, s.brand);
    return deskFor(sql, context.userId);
  });

/** Use a spare: it goes back in use, and what you had becomes the spare. */
export const useSpare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readSpareIn)
  .handler(async ({ context, data }): Promise<Desk> => {
    const sql = await openSql();
    const { readSpare } = await import("@/lib/brand-events");
    const s = readSpare(data.item);
    if (!s || s.broken) throw new Error("That's broken: fix it first.");
    if (!(await takeOne(sql, context.userId, data.item))) throw new Error("You don't have that.");
    await intoUse(sql, context.userId, s.kind, s.brand);
    return deskFor(sql, context.userId);
  });

/** Sell a spare (or junk a broken one) back to the shop. */
export const sellSpare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readSpareIn)
  .handler(async ({ context, data }): Promise<Desk> => {
    const sql = await openSql();
    const { rateGuard, walletOf } = await import("@/lib/bounty");
    const { readSpare, spareBack } = await import("@/lib/brand-events");
    await rateGuard(sql, context.userId, "brand");
    const s = readSpare(data.item);
    if (!s) throw new Error("Unknown item");
    const price = await priceOf(await walletOf(sql, context.userId), s.kind, s.brand);
    // Broken: scrap, a tenth of its price.
    const pay = s.broken ? Math.max(1, Math.floor(price * 0.1)) : spareBack(price);
    if (!(await takeOne(sql, context.userId, data.item))) throw new Error("You don't have that.");
    await sql`update hunt_wallet set cash = cash + ${pay} where user_id = ${context.userId}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${context.userId}, ${pay}, 'spare-sell', ${data.item})`;
    return deskFor(sql, context.userId);
  });

/** List a spare for your friends at your price (they buy it from the friends market). */
export const listSpare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(readSpareIn)
  .handler(async ({ context, data }): Promise<Desk> => {
    const sql = await openSql();
    const { rateGuard } = await import("@/lib/bounty");
    const { readSpare } = await import("@/lib/brand-events");
    await rateGuard(sql, context.userId, "list");
    const s = readSpare(data.item);
    if (!s || s.broken) throw new Error("Only working spares can be listed.");
    if (!(data.price >= 1 && data.price <= 100_000)) throw new Error("Pick a price from $1.");
    if (!(await takeOne(sql, context.userId, data.item))) throw new Error("You don't have that.");
    await sql`insert into market_listings (id, seller_id, what, price, info) values (${`ml-${crypto.randomUUID()}`}, ${context.userId}, 'item', ${data.price}, ${JSON.stringify({ item: data.item })}::jsonb)`;
    return deskFor(sql, context.userId);
  });

// --- Reviews

export type Review = { id: string; kind: EquipKind; brand: BrandId; stars: number; text: string; at: number };

export const postReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const kind = String(row.kind ?? "");
    const brand = String(row.brand ?? "");
    const stars = Math.floor(Number(row.stars));
    const text = String(row.text ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!KIND_RE.test(kind) || !/^[a-z]{3,20}$/.test(brand)) throw new Error("Unknown gear.");
    if (!(stars >= 1 && stars <= 5)) throw new Error("Pick 1 to 5 stars.");
    if (text.length < 3) throw new Error("Say a little something about it.");
    return { kind, brand, stars, text };
  })
  .handler(async ({ context, data }): Promise<{ review: Review; desk: Desk }> => {
    const sql = await openSql();
    const { rateGuard, walletOf } = await import("@/lib/bounty");
    const { REVIEWS_A_DAY, reviewPush, spareItem } = await import("@/lib/brand-events");
    const { brandById } = await import("@/lib/brands");
    await rateGuard(sql, context.userId, "brand");
    const b = brandById.get(data.brand as BrandId);
    if (!b) throw new Error("Unknown brand.");
    const w = await walletOf(sql, context.userId);
    const spare = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${context.userId} and item = ${spareItem(data.kind as EquipKind, data.brand as BrandId)} and n > 0`;
    if (!w.brands?.[data.kind]?.[data.brand as BrandId] && !spare[0]) throw new Error(`You'd need to own ${b.name}'s to review it.`);
    const today = await sql<{ n: number }>`select count(*)::int as n from critter_reviews where user_id = ${context.userId} and at > now() - interval '1 day'`;
    if (Number(today[0]?.n ?? 0) >= REVIEWS_A_DAY) throw new Error(`That's ${REVIEWS_A_DAY} reviews today. Critter needs a break from your opinions.`);
    const id = `rv-${crypto.randomUUID()}`;
    await sql`insert into critter_reviews (id, user_id, kind, brand, stars, text) values (${id}, ${context.userId}, ${data.kind}, ${data.brand}, ${data.stars}, ${data.text})`;
    // A review nudges the brand's stock (a little, like any one player's say).
    if (b.sym) await (await import("@/lib/stocks")).addDemand(sql, context.userId, b.sym, reviewPush(data.stars));
    return { review: { id, kind: data.kind as EquipKind, brand: data.brand as BrandId, stars: data.stars, text: data.text, at: Date.now() }, desk: await deskFor(sql, context.userId) };
  });

export const myReviews = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Review[]> => {
    const sql = await openSql();
    const rows = await sql<{ id: string; kind: string; brand: string; stars: number; text: string; at: unknown }>`
      select id, kind, brand, stars, text, (extract(epoch from at) * 1000)::float8 as at from critter_reviews
      where user_id = ${context.userId} and at > now() - interval '3 days' order by at desc limit 20
    `;
    return rows.map((r) => ({ id: r.id, kind: r.kind as EquipKind, brand: r.brand as BrandId, stars: Number(r.stars), text: r.text, at: Number(r.at) }));
  });

/** A review's text, for its Critter thread (critter-ai.ts): yours only. */
export async function reviewText(sql: Sql, userId: string, id: string): Promise<string | null> {
  const { brandedName } = await import("@/lib/brand-events");
  const r = (await sql<{ kind: string; brand: string; stars: number; text: string }>`select kind, brand, stars, text from critter_reviews where id = ${id} and user_id = ${userId}`)[0];
  return r ? `${"★".repeat(Number(r.stars))}${"☆".repeat(5 - Number(r.stars))} review of the ${brandedName(r.kind as EquipKind, r.brand as BrandId)}: ${r.text}` : null;
}

// --- Development only (browser tests)

export const devBrandCatches = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { brand: string; n: number }) => d)
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`insert into hunt_brand_catches (user_id, brand, n) values (${context.userId}, ${data.brand}, ${data.n}) on conflict (user_id, brand) do update set n = ${data.n}`;
    return { ok: true };
  });
export const devBrandEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { recall?: string | null; dividend?: string; catch?: boolean }) => d)
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const ev = await import("@/lib/brand-events");
    if (data.recall !== undefined) ev.devForceRecall((data.recall as BrandId) ?? null);
    // A made-up earnings day for this ticker (a beat), some past day (one a test run, so it's fresh).
    if (data.dividend) await snapshot(sql, data.dividend, (await import("@/lib/photo-market")).marketDay() - 30 - Math.floor(Math.random() * 600), ev.DIVIDEND.beat);
    if (data.catch) await brandCatch(sql, context.userId);
    return { ok: true };
  });
export const devBreak = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { item: string }) => d)
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await putOne(sql, context.userId, data.item);
    return { ok: true };
  });
