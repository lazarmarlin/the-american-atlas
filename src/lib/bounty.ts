/**
 * Cryptid Hunt money and film, on the server (prices and rules: photo-market.ts).
 * Every change of cash or film is one SQL statement (so it can't half happen) and
 * goes in the ledger. The hidden photo quality never leaves the server.
 */
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { creatureById } from "@/lib/cryptids";
import {
  bureauPrice,
  COUPON_EVERY_MS,
  filmBuyback,
  filmHistory,
  filmPrice,
  marketDay,
  STATION_LEVEL,
  PAPER_EVERY_MS,
  paperPrice,
  photoQuality,
  ROLL,
  START_ROLLS,
  GEAR_PRICE,
  KIT,
  KIT_KINDS,
  storePrice,
  EXPRESS_MS,
  EXPRESS_X,
  GRADE_FEE,
  GRADE_MS,
  bountiesFor,
  credX,
  HOAX_CATCH,
  HOAX_PENALTY,
  bountyFits,
  bountyWeek,
  type Bounty,
  COUNTER_BRANDS,
  COUNTER_FEE,
  COUNTER_FEET,
  COUNTER_MAX,
  gradeFrom,
  gradeText,
  SLAB_LOOKS,
  SLAB_KINDS,
  STATIONS,
  STATION_KINDS,
  type StationLook,
  type SlabLook,
  type KitKind,
  type Price,
  type ShotFacts,
} from "@/lib/photo-market";
import { GEAR_KINDS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";
import type { BrandId } from "@/lib/brands";
import { PETS, petLevel, STYLE_ITEMS, styleByItem, wearing } from "@/lib/station";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function openSql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

/** A catch's photo (cs-) or a staged one (hx-, a hoax). */
const SPEC_RE = /^(cs|hx|tc)-[0-9a-f-]{36}$/;
const STATE_RE = /^[A-Z]{2}$/;
const ledgerId = () => `hl-${crypto.randomUUID()}`;
const ms = (v: unknown) => (v == null ? null : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());

export type Wallet = {
  /** Each piece of kit's model and wear (kit-life.ts). */
  kitLife?: Record<string, import("@/lib/kit-life").KitLife>;
  cash: number;
  /** Pennies on top of `cash` (from trading shares, which goes to the cent). */
  cents?: number;
  /** Shots of film left. */
  film: number;
  filmBuy: number;
  filmSell: number;
  /** The last 14 days' roll prices, oldest first. */
  filmChart: number[];
  /** When the paper buys again (0: now). */
  paperAt: number;
  /** A free roll from the drugstore is waiting (out of film and can't afford one). */
  coupon: boolean;
  /** The kit you own (one of each at most). */
  kit: KitKind[];
  /** Bag gear you carry, and how much of each fits. */
  gear: Record<string, number>;
  gearCap: number;
  /** Today's store prices: kit and bag gear (and slab label looks, which don't change). */
  prices: Record<string, number>;
  /** Slab label looks you own, and the one you use. */
  looks: SlabLook[];
  slabLook: SlabLook;
  /** Your credibility, 0-100 (photo-market.ts credX: what buyers pay you). */
  cred: number;
  /** Pet coats and accessories you own, and how many. */
  styles: Record<string, number>;
  /** What the market pays for them back today. */
  sellPrices: Record<string, number>;
  /** Field station looks you own, and the one you use. */
  stations: StationLook[];
  station: StationLook;
  /** Brands of what you carry (brands.ts): kind → brand → how many (the rest is plain). */
  brands?: Partial<Record<string, Partial<Record<BrandId, number>>>>;
  /** Today's branded prices, by "kit:tripod|squatchmaster". */
  brandPrices?: Record<string, number>;
};

// --- Speed limits and the hunter level, cached

/** How many of each action a player may do in a window (seconds). Generous for real play; stops scripts. */
const LIMITS: Record<string, [number, number]> = {
  goods: [60, 600],
  trade: [80, 600],
  shot: [40, 60],
  hoax: [10, 3600],
  cam: [30, 3600],
  file: [60, 600],
  offers: [150, 600],
  sell: [30, 600],
  film: [30, 600],
  coupon: [5, 3600],
  buy: [30, 600],
  break: [30, 600],
  grade: [20, 600],
  crack: [10, 600],
  counter: [10, 600],
  list: [20, 600],
  "market-buy": [30, 600],
  look: [20, 600],
  show: [30, 600],
  brand: [40, 600],
};

/** Count one try at an action; past its limit, it's refused (and the refusal noted for the admin view). */
async function guard(sql: Sql, userId: string, action: keyof typeof LIMITS) {
  const [max, secs] = LIMITS[action]!;
  // The window's start, in seconds (so old ones sweep the same way for every action).
  const win = Math.floor(Date.now() / 1000 / secs) * secs;
  const rows = await sql<{ n: number }>`
    insert into hunt_rate (user_id, action, win, n) values (${userId}, ${action}, ${win}, 1)
    on conflict (user_id, action, win) do update set n = hunt_rate.n + 1
    returning n
  `;
  // Now and then, sweep windows older than a day (ones with refusals stay a week, for the admin view).
  if (Math.random() < 0.01) {
    const now = Math.floor(Date.now() / 1000);
    await sql`delete from hunt_rate where (blocked = 0 and win < ${now - 86_400}) or win < ${now - 7 * 86_400}`.catch(() => {});
  }
  if (Number(rows[0]?.n ?? 0) > max) {
    await sql`update hunt_rate set blocked = blocked + 1 where user_id = ${userId} and action = ${action} and win = ${win}`;
    throw new Error("Slow down a little: try that again in a minute.");
  }
}

/** The hunter level only decides how much bag gear fits: worked out at most every 10 minutes per player. */
const capCache = new Map<string, { at: number; cap: number }>();
async function gearCapFor(sql: Sql, userId: string, fresh = false) {
  const kept = capCache.get(userId);
  if (!fresh && kept && Date.now() - kept.at < 10 * 60_000) return kept.cap;
  const { userLevel } = await import("@/lib/hunt");
  const { gearCap } = await import("@/lib/hunt-level");
  const cap = gearCap((await userLevel(sql, userId)).level);
  if (capCache.size > 5000) capCache.clear();
  capCache.set(userId, { at: Date.now(), cap });
  return cap;
}

/** Your wallet, made with the starting film the first time. */
async function walletRow(sql: Sql, userId: string) {
  await sql`
    insert into hunt_wallet (user_id, cash, film) values (${userId}, 0, ${START_ROLLS * ROLL})
    on conflict (user_id) do nothing
  `;
  const rows = await sql<{ cash: number; cents: number; film: number; coupon_at: unknown; slab_look: string | null; cred: number; station: string | null }>`
    select cash, cents, film, coupon_at, slab_look, cred, station from hunt_wallet where user_id = ${userId}
  `;
  const st = rows[0]?.station;
  const look = rows[0]?.slab_look;
  return { cash: Number(rows[0]?.cash ?? 0), cents: Number(rows[0]?.cents ?? 0), film: Number(rows[0]?.film ?? 0), couponAt: ms(rows[0]?.coupon_at), slabLook: (look && look in SLAB_LOOKS ? look : "red") as SlabLook, cred: Number(rows[0]?.cred ?? 50), station: (st && st in STATIONS ? st : "tent") as StationLook };
}

/** For other server modules (brand-life.ts). */
export const walletOf = (sql: Sql, userId: string) => walletFor(sql, userId);
export const rateGuard = (sql: Sql, userId: string, action: keyof typeof LIMITS) => guard(sql, userId, action);

async function walletFor(sql: Sql, userId: string): Promise<Wallet> {
  const w = await walletRow(sql, userId);
  const day = marketDay();
  const paper = await sql<{ at: unknown }>`
    select max(at) as at from hunt_ledger where user_id = ${userId} and reason = 'paper'
  `;
  const last = ms(paper[0]?.at);
  const bag = await sql<{ item: string; n: number }>`
    select item, n from cryptid_bag where user_id = ${userId} and (item like 'kit:%' or item like 'gear:%' or item like 'look:%' or item like 'station:%' or item like 'petcoat:%' or item like 'petacc:%') and n > 0
  `;
  const cap = await gearCapFor(sql, userId);
  // A jackalope kit along (fed): film and the outfitters cost less.
  const luck = await (await import("@/lib/pets")).petBoost(sql, userId).catch(() => ({ species: null, strength: 0 }));
  const lucky = (await import("@/lib/station")).jackalopeX((await import("@/lib/station")).boostOf(luck, "jackalope"));
  const cheap = (n: number) => Math.max(1, Math.round(n * lucky));
  // Shareholders in gear stocks get a discount at the outfitters.
  const off = (await import("@/lib/exchange")).outfitterOff(await (await import("@/lib/stocks")).sharesOf(sql, userId));
  // Haggling (research) doesn't stack with the others: the best discount applies.
  const haggle = (await sql<{ n: number }>`select 1 as n from hunt_research where user_id = ${userId} and node = 'haggle'`.catch(() => []))[0] ? 1 - (await import("@/lib/research")).HAGGLE_OFF : 1;
  const cheapGear = (n: number) => Math.max(1, Math.round(n * Math.min(lucky * (1 - off), haggle)));
  const prices: Record<string, number> = {};
  for (const k of KIT_KINDS) prices[`kit:${k}`] = cheapGear(storePrice(KIT[k].price, k, day));
  for (const g of GEAR_KINDS) prices[`gear:${g}`] = cheapGear(storePrice(GEAR_PRICE[g] ?? 5, g, day));
  for (const l of SLAB_KINDS) if (SLAB_LOOKS[l].price) prices[`look:${l}`] = SLAB_LOOKS[l].price;
  for (const st of STATION_KINDS) if (STATIONS[st].price) prices[`station:${st}`] = STATIONS[st].price;
  // Pet coats and accessories: market goods, priced daily; they sell back for 85%.
  const sellPrices: Record<string, number> = {};
  for (const st of STYLE_ITEMS) {
    prices[st.item] = cheap(storePrice(st.list, st.item, day));
    sellPrices[st.item] = Math.max(1, Math.floor(storePrice(st.list, st.item, day) * 0.85));
  }
  // Brands: what you carry, labeled (kept to what you have), and today's branded prices.
  const brands = await labelsOf(sql, userId, bag);
  const kitLife = await kitLifeOf(sql, userId, bag.filter((b) => b.item.startsWith("kit:")).map((b) => b.item.slice(4)), brands);
  const brandPrices = await brandPricesFor(sql, userId, prices);
  return {
    kitLife,
    brands,
    brandPrices,
    cred: w.cred,
    styles: Object.fromEntries(bag.filter((b) => STYLE_RE.test(b.item)).map((b) => [b.item, Number(b.n)])),
    sellPrices,
    stations: ["tent", ...bag.filter((b) => b.item.startsWith("station:")).map((b) => b.item.slice(8) as StationLook)],
    station: w.station,
    looks: ["red", ...bag.filter((b) => b.item.startsWith("look:")).map((b) => b.item.slice(5) as SlabLook)],
    slabLook: w.slabLook,
    kit: bag.filter((b) => b.item.startsWith("kit:")).map((b) => b.item.slice(4) as KitKind),
    gear: Object.fromEntries(bag.filter((b) => b.item.startsWith("gear:")).map((b) => [b.item.slice(5), Number(b.n)])),
    gearCap: cap,
    prices,
    cash: w.cash,
    cents: w.cents,
    film: w.film,
    filmBuy: cheap(filmPrice(day)),
    filmSell: filmBuyback(day),
    filmChart: filmHistory(day),
    paperAt: last && Date.now() - last < PAPER_EVERY_MS ? last + PAPER_EVERY_MS : 0,
    coupon: w.film === 0 && w.cash < filmPrice(day) && (!w.couponAt || Date.now() - w.couponAt >= COUPON_EVERY_MS),
  };
}

// --- Kit wear and model years (kit-life.ts)

/**
 * Each piece of kit's life. A piece with no row yet (from before, or just got) starts as this season's
 * model, unused; a piece whose brand changed (swapped) starts over too.
 */
async function kitLifeOf(sql: Sql, userId: string, kinds: string[], brands: Partial<Record<string, Partial<Record<string, number>>>>) {
  const { seasonOf } = await import("@/lib/kit-life");
  const rows = await sql<{ kind: string; model: number; uses: number; brand: string | null }>`select kind, model, uses, brand from kit_life where user_id = ${userId}`.catch(() => [] as { kind: string; model: number; uses: number; brand: string | null }[]);
  const have = new Map(rows.map((r) => [r.kind, r]));
  const out: Record<string, import("@/lib/kit-life").KitLife> = {};
  for (const kind of kinds) {
    const brand = Object.keys(brands[kind] ?? {})[0] ?? null;
    const r = have.get(kind);
    if (r && (r.brand ?? null) === brand) {
      out[kind] = { model: Number(r.model), uses: Number(r.uses), brand };
      continue;
    }
    out[kind] = { model: seasonOf(), uses: 0, brand };
    await sql`
      insert into kit_life (user_id, kind, model, uses, brand) values (${userId}, ${kind}, ${seasonOf()}, 0, ${brand})
      on conflict (user_id, kind) do update set model = excluded.model, uses = 0, brand = excluded.brand
    `.catch(() => undefined);
  }
  return out;
}

/** A catch filed: a use on each piece of kit you own. */
async function wearKit(sql: Sql, userId: string) {
  await sql`update kit_life set uses = uses + 1 where user_id = ${userId} and kind in (select substr(item, 5) from cryptid_bag where user_id = ${userId} and item like 'kit:%' and n > 0)`.catch(() => undefined);
}

/** New kit of a kind (bought, this season's model): its life starts over. */
async function freshKit(sql: Sql, userId: string, kind: string, brand: string | null) {
  const { seasonOf } = await import("@/lib/kit-life");
  await sql`
    insert into kit_life (user_id, kind, model, uses, brand) values (${userId}, ${kind}, ${seasonOf()}, 0, ${brand})
    on conflict (user_id, kind) do update set model = excluded.model, uses = 0, brand = excluded.brand
  `.catch(() => undefined);
}

// --- Brands (brands.ts)

/** Your brand labels, kept to what you have of each kind (the best kept first). */
async function labelsOf(sql: Sql, userId: string, bag?: { item: string; n: number }[]) {
  const { readLabel, trimLabels } = await import("@/lib/brands");
  const rows = await sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and (item like 'brand:%' or item like 'kit:%' or item like 'gear:%') and n > 0`;
  const counts: Record<string, number> = {};
  for (const r of bag ?? rows) {
    if (r.item.startsWith("kit:")) counts[r.item.slice(4)] = 1;
    else if (r.item.startsWith("gear:")) counts[r.item.slice(5)] = Number(r.n);
  }
  const labels = rows.map((r) => ({ l: readLabel(r.item), n: Number(r.n) })).filter((x) => x.l).map((x) => ({ kind: x.l!.kind, brand: x.l!.brand, n: x.n }));
  const kept = trimLabels(counts, labels);
  // Gear that left another way (sold, into the chest, given away): its labels go too, plainest first.
  for (const l of labels) {
    const n = kept[l.kind]?.[l.brand] ?? 0;
    if (n < l.n) await sql`update cryptid_bag set n = ${n} where user_id = ${userId} and item = ${`brand:${l.kind}:${l.brand}`}`;
  }
  return kept;
}

/** A brand's stock price against its base (it nudges the brand's prices). */
async function stockRatio(sym: string) {
  const ex = await import("@/lib/exchange");
  const t = ex.tickerBySym.get(sym);
  return t ? ex.priceAt(t) / t.base : 1;
}

/** Today's price for each brand of each kit and gear kind, after your shareholder discount. */
async function brandPricesFor(sql: Sql, userId: string, prices: Record<string, number>) {
  const { ALL_BRANDS, brandPrice, brandShareOff } = await import("@/lib/brands");
  const shares = await (await import("@/lib/stocks")).sharesOf(sql, userId).catch(() => ({}) as Record<string, number>);
  const out: Record<string, number> = {};
  for (const b of ALL_BRANDS) {
    // The knockoff and the collabs aren't on the Exchange: no stock nudge, no shareholders.
    const ratio = b.sym ? await stockRatio(b.sym) : 1;
    const off = b.sym ? brandShareOff(shares[b.sym] ?? 0) : 0;
    for (const kind of b.makes) {
      const item = (KIT_KINDS as string[]).includes(kind) ? `kit:${kind}` : `gear:${kind}`;
      const base = prices[item];
      if (base) out[`${item}|${b.id}`] = Math.max(1, Math.round(brandPrice(base, b, ratio) * (1 - off)));
    }
  }
  return out;
}

/** Add a label (a branded thing you just got). Kit carries one brand: a new one replaces the old. */
export async function addLabel(sql: Sql, userId: string, kind: string, brand: string | null, kit: boolean) {
  const { isBrand, labelItem } = await import("@/lib/brands");
  if (kit) await sql`delete from cryptid_bag where user_id = ${userId} and item like ${`brand:${kind}:%`}`;
  if (!brand || !isBrand(brand)) return;
  const item = labelItem(kind as never, brand);
  if (kit) await sql`insert into cryptid_bag (user_id, item, n) values (${userId}, ${item}, 1) on conflict (user_id, item) do update set n = 1`;
  else await sql`insert into cryptid_bag (user_id, item, n) values (${userId}, ${item}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
}

/** Take a label off (one of that kind used up or lost): this brand if given, else the plainest. */
export async function dropLabel(sql: Sql, userId: string, kind: string, brand?: string | null) {
  const { brandById } = await import("@/lib/brands");
  const rows = await sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${userId} and item like ${`brand:${kind}:%`} and n > 0`;
  if (!rows.length) return;
  const pick = brand ? rows.find((r) => r.item.endsWith(`:${brand}`)) : [...rows].sort((a, b) => (brandById.get(a.item.split(":")[2] as never)?.quality ?? 1) - (brandById.get(b.item.split(":")[2] as never)?.quality ?? 1))[0];
  if (pick) await sql`update cryptid_bag set n = n - 1 where user_id = ${userId} and item = ${pick.item} and n > 0`;
}

/** A kit you own: its brand's quality (plain: 1), or 0 if you don't have it. For the server's own checks. */
export async function kitQuality(sql: Sql, userId: string, kind: KitKind): Promise<number> {
  const own = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = ${`kit:${kind}`} and n > 0`;
  if (!own[0]) return 0;
  const label = (await labelsOf(sql, userId))[kind];
  const brand = label ? (Object.keys(label)[0] as BrandId | undefined) : undefined;
  return brand ? ((await import("@/lib/brands")).brandById.get(brand)?.quality ?? 1) : 1;
}

/** Buy a brand at one of the shops (brands.ts SHOPS). Kit you already have in another brand is swapped. */
export const buyBranded = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const item = String(row.item ?? "");
    const brand = String(row.brand ?? "");
    const shop = String(row.shop ?? "");
    const gear = GEAR_RE.exec(item)?.[1];
    if (!KIT_RE.test(item) && !(gear && GEAR_KINDS.includes(gear as GearKind))) throw new Error("They don't sell that.");
    return { item, brand, shop };
  })
  .handler(async ({ context, data }): Promise<Wallet> => {
    const { brandById, SHOPS, isBrand } = await import("@/lib/brands");
    const sql = await openSql();
    await guard(sql, context.userId, "buy");
    const kit = data.item.startsWith("kit:");
    const kind = data.item.slice(kit ? 4 : 5);
    const shop = SHOPS.find((x) => x.id === data.shop);
    // The weekend drop (brand-events.ts): Friday to Sunday, one each.
    const { dropNow, spareItem } = await import("@/lib/brand-events");
    const drop = data.shop === "drop" ? dropNow() : null;
    if (data.shop === "drop") {
      if (!drop || drop.id !== data.brand || !kit || !drop.makes.includes(kind as never)) throw new Error("That drop's over. The next one's Friday.");
      const got = await sql<{ n: number }>`select 1 as n from hunt_ledger where user_id = ${context.userId} and reason = 'buy' and ref = ${`${data.item}|${data.brand}`} and at > now() - interval '7 days'`;
      if (got[0]) throw new Error("One each: you've got yours.");
    } else if (!shop || !isBrand(data.brand) || !shop.brands.includes(data.brand) || !brandById.get(data.brand)!.makes.includes(kind as never)) throw new Error("That shop doesn't carry that.");
    const before = await walletFor(sql, context.userId);
    const price = before.brandPrices?.[`${data.item}|${data.brand}`];
    if (!price) throw new Error("They don't sell that.");
    const had = kit && before.kit.includes(kind as KitKind);
    // The same brand again: only to trade up to this season's model (yours goes in your spares).
    const { seasonOf } = await import("@/lib/kit-life");
    const mine = before.kitLife?.[kind];
    if (had && before.brands?.[kind]?.[data.brand] && (!mine || mine.model >= seasonOf())) throw new Error(`You already have this season's ${brandById.get(data.brand)!.name} one.`);
    // What you had of that kind (swapped out) goes in your bag as a spare.
    const old = had ? ((Object.keys(before.brands?.[kind] ?? {})[0] as BrandId | undefined) ?? null) : null;
    const cap = kit ? 1 : await gearCapFor(sql, context.userId, true);
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${price}
        where user_id = ${context.userId} and cash >= ${price}
          and (${had} or coalesce((select n from cryptid_bag where user_id = ${context.userId} and item = ${data.item}), 0) < ${cap})
        returning cash
      ), got as (
        insert into cryptid_bag (user_id, item, n) select ${context.userId}, ${data.item}, 1 from paid where not ${had}
        on conflict (user_id, item) do update set n = cryptid_bag.n + 1
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${-price}, 'buy', ${`${data.item}|${data.brand}`} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error(before.cash < price ? "Not enough Bounty Bucks for that." : `Your bag can't hold more.`);
    if (had) await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${spareItem(kind as KitKind, old)}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
    await addLabel(sql, context.userId, kind, data.brand, kit);
    if (kit) await freshKit(sql, context.userId, kind, data.brand);
    // (A rival brand's kit and your sponsor calls it off: the brand desk tells you, brand-life.ts.)
    return walletFor(sql, context.userId);
  });

export const myWallet = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => walletFor(await openSql(), context.userId));

const parseRolls = (input: unknown) => {
  const n = Math.floor(Number((input as { rolls?: unknown } | null)?.rolls ?? 1));
  if (!Number.isFinite(n) || n < 1 || n > 20) throw new Error("1 to 20 rolls at a time.");
  return n;
};

/** Buy rolls at today's price. */
export const buyFilm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseRolls)
  .handler(async ({ context, data: rolls }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "film");
    await walletRow(sql, context.userId);
    const cost = (await walletFor(sql, context.userId)).filmBuy * rolls;
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${cost}, film = film + ${rolls * ROLL}
        where user_id = ${context.userId} and cash >= ${cost}
        returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, film, reason, ref)
        select ${ledgerId()}, ${context.userId}, ${-cost}, ${rolls * ROLL}, 'film-buy', ${String(rolls)} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error("Not enough Bounty Bucks for that.");
    return walletFor(sql, context.userId);
  });

/** Sell whole rolls back at today's buyback price. */
export const sellFilm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseRolls)
  .handler(async ({ context, data: rolls }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "film");
    await walletRow(sql, context.userId);
    const pay = filmBuyback(marketDay()) * rolls;
    const rows = await sql<{ cash: number }>`
      with sold as (
        update hunt_wallet set cash = cash + ${pay}, film = film - ${rolls * ROLL}
        where user_id = ${context.userId} and film >= ${rolls * ROLL}
        returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, film, reason, ref)
        select ${ledgerId()}, ${context.userId}, ${pay}, ${-rolls * ROLL}, 'film-sell', ${String(rolls)} from sold
      )
      select cash from sold
    `;
    if (!rows[0]) throw new Error("You only sell whole rolls you have.");
    return walletFor(sql, context.userId);
  });

/** The drugstore's free roll (out of film, can't afford one, once every 3 days). */
export const claimCoupon = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "coupon");
    await walletRow(sql, context.userId);
    const price = filmPrice(marketDay());
    const since = new Date(Date.now() - COUPON_EVERY_MS);
    const rows = await sql<{ film: number }>`
      with got as (
        update hunt_wallet set film = ${ROLL}, coupon_at = now()
        where user_id = ${context.userId} and film = 0 and cash < ${price} and (coupon_at is null or coupon_at <= ${since})
        returning film
      ), led as (
        insert into hunt_ledger (id, user_id, amount, film, reason) select ${ledgerId()}, ${context.userId}, 0, ${ROLL}, 'coupon' from got
      )
      select film from got
    `;
    if (!rows[0]) throw new Error("No coupon right now.");
    return walletFor(sql, context.userId);
  });

/** A shot taken: one off the film. Returns what's left (0 when there was none). */
export const spendFilm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ film: number; ok: boolean }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "shot");
    await walletRow(sql, context.userId);
    const rows = await sql<{ film: number }>`
      update hunt_wallet set film = film - 1 where user_id = ${context.userId} and film > 0 returning film
    `;
    if (rows[0]) return { film: Number(rows[0].film), ok: true };
    return { film: 0, ok: false };
  });

// --- Photos

function parseShot(row: Record<string, unknown>): ShotFacts {
  const num = (v: unknown, lo: number, hi: number) => (v == null || !Number.isFinite(Number(v)) ? null : Math.min(hi, Math.max(lo, Number(v))));
  return { clear: row.clear === true, clarity: num(row.clarity, 0.55, 1.7), framing: num(row.framing, 0, 1), lens: row.lens === true, tripod: row.tripod === true };
}

type SpecRow = { user_id: string; kind: string; state: string; lat: number; caught_at: unknown; lon: number; traits: unknown; notable: unknown; test: boolean | null };

/**
 * A photo you own: your own catch's (filed the first time it's asked about), or one you bought
 * (cryptid_photos.user_id is the owner, whoever caught it).
 */
async function file(sql: Sql, userId: string, id: string, shot: ShotFacts) {
  if (id.startsWith("hx-")) return fileHoax(sql, userId, id, shot);
  if (id.startsWith("tc-")) return fileCam(sql, userId, id);
  const rows = await sql<SpecRow>`
    select user_id, kind, state, lat, lon, caught_at, traits, notable, coalesce(test, false) as test
    from cryptid_specimens where id = ${id}
  `;
  const row = rows[0];
  if (!row) throw new Error("Unknown catch");
  const creature = creatureById.get(row.kind);
  if (!creature) throw new Error("Unknown creature");
  const kept = await sql<{ user_id: string }>`select user_id from cryptid_photos where specimen_id = ${id}`;
  if (kept[0]) {
    if (kept[0].user_id !== userId) throw new Error("That photo isn't yours.");
    return { row, creature };
  }
  if (row.user_id !== userId) throw new Error("That catch isn't yours.");
  const caught = ms(row.caught_at) ?? 0;
  const fresh = Date.now() - caught < 10 * 60_000;
  let facts: ShotFacts = fresh ? shot : { clear: shot.clear, clarity: null, framing: null, lens: false };
  if (fresh && shot.tripod) {
    const has = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = 'kit:tripod' and n > 0`;
    facts = { ...facts, tripod: Boolean(has[0]) };
  }
  const quality = photoQuality(creature, facts, caught, Number(row.lon), Math.random);
  const filed = await sql<{ specimen_id: string }>`
    insert into cryptid_photos (specimen_id, user_id, kind, quality, clear)
    values (${id}, ${userId}, ${row.kind}, ${quality}, ${facts.clear})
    on conflict (specimen_id) do nothing returning specimen_id
  `;
  // A catch filed just now: a use on your kit (kit-life.ts).
  if (filed[0] && fresh) await wearKit(sql, userId);
  // A clear shot just now: your pet along earns a little XP.
  if (filed[0] && fresh && facts.clear) await (await import("@/lib/pets")).petXp(sql, userId, (await import("@/lib/station")).PET_XP.clear).catch(() => null);
  return { row, creature };
}

/** Trail cam footage's price against a camera photo of the same creature (blurry, grainy, a date stamp). */
export const TRAIL_CAM_X = 0.4;
/** Trail cam photos you can keep a day (each one's on the phone already; this keeps it honest). */
const CAM_SHOTS_A_DAY = 12;

/** A trail cam photo you kept: filed once, always blurry (it's trail cam footage). */
async function fileCam(sql: Sql, userId: string, id: string) {
  const rows = await sql<{ user_id: string; kind: string; taken_at: unknown; lat: number; lon: number }>`select user_id, kind, taken_at, lat, lon from cam_shots where id = ${id}`;
  const c = rows[0];
  if (!c) throw new Error("Unknown photo");
  const creature = creatureById.get(c.kind);
  if (!creature) throw new Error("Unknown creature");
  const row: SpecRow = { user_id: c.user_id, kind: c.kind, state: "", lat: Number(c.lat), lon: Number(c.lon), caught_at: c.taken_at, traits: { size: "Average" }, notable: null, test: false };
  const kept = await sql<{ user_id: string }>`select user_id from cryptid_photos where specimen_id = ${id}`;
  if (kept[0]) {
    if (kept[0].user_id !== userId) throw new Error("That photo isn't yours.");
    return { row, creature };
  }
  if (c.user_id !== userId) throw new Error("That photo isn't yours.");
  const quality = photoQuality(creature, { clear: false, clarity: null, framing: null, lens: false }, ms(c.taken_at) ?? Date.now(), Number(c.lon), Math.random);
  await sql`
    insert into cryptid_photos (specimen_id, user_id, kind, quality, clear)
    values (${id}, ${userId}, ${c.kind}, ${quality}, false)
    on conflict (specimen_id) do nothing
  `;
  return { row, creature };
}

/**
 * Keep a trail cam photo (from the trail cam's screen): filed like any photo, so it can be sold to
 * the Bureau (for less than a camera photo) or listed on Squatchslist. The same shot twice gives the
 * same photo. The phone picks what its trail cams catch (trail-cams.ts); here it has to be a real
 * creature that's out at that hour, a shot from the last two weeks, and a dozen a day at most.
 */
export const fileCamShot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const camId = String(row.camId ?? "");
    if (!/^[0-9a-f-]{36}$/.test(camId)) throw new Error("Unknown trail cam");
    const at = Math.round(Number(row.at));
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!Number.isFinite(at) || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw new Error("That photo isn't right.");
    return { camId, at, lat, lon, kind: String(row.kind ?? "") };
  })
  .handler(async ({ context, data }): Promise<{ id: string }> => {
    const sql = await openSql();
    const creature = creatureById.get(data.kind);
    if (!creature) throw new Error("Unknown creature");
    if (creature.sacred) throw new Error("Photos of sacred figures aren't for sale.");
    if (data.at > Date.now() + 60_000 || data.at < Date.now() - 14 * 86_400_000) throw new Error("That photo's too old to sell.");
    const { sunHour, whenOk } = await import("@/lib/cryptids");
    if (!whenOk(creature.when, sunHour(data.at, data.lon))) throw new Error("That photo isn't right.");
    const had = await sql<{ id: string }>`select id from cam_shots where user_id = ${context.userId} and cam_id = ${data.camId} and taken_at = ${new Date(data.at)}`;
    if (had[0]) return { id: had[0].id };
    await guard(sql, context.userId, "cam");
    const today = await sql<{ n: number }>`select count(*)::int as n from cam_shots where user_id = ${context.userId} and created_at > now() - interval '1 day'`;
    if (Number(today[0]?.n ?? 0) >= CAM_SHOTS_A_DAY) throw new Error(`That's ${CAM_SHOTS_A_DAY} trail cam photos today. Keep the rest tomorrow.`);
    const id = `tc-${crypto.randomUUID()}`;
    const made = await sql<{ id: string }>`
      insert into cam_shots (id, user_id, kind, cam_id, taken_at, lat, lon)
      values (${id}, ${context.userId}, ${creature.id}, ${data.camId}, ${new Date(data.at)}, ${data.lat}, ${data.lon})
      on conflict (user_id, cam_id, taken_at) do nothing returning id
    `;
    const kept = made[0]?.id ?? (await sql<{ id: string }>`select id from cam_shots where user_id = ${context.userId} and cam_id = ${data.camId} and taken_at = ${new Date(data.at)}`)[0]?.id;
    if (!kept) throw new Error("That didn't keep. Try again.");
    await file(sql, context.userId, kept, { clear: false, clarity: null, framing: null, lens: false });
    return { id: kept };
  });

/** A staged photo: its owner has it (whoever staged it, or bought it); filed once, looking about as good as a real one. */
async function fileHoax(sql: Sql, userId: string, id: string, shot: ShotFacts) {
  const rows = await sql<{ user_id: string; kind: string; created_at: unknown; costume_q: number }>`select user_id, kind, created_at, costume_q from hoax_photos where id = ${id}`;
  const h = rows[0];
  if (!h) throw new Error("Unknown photo");
  const creature = creatureById.get(h.kind);
  if (!creature) throw new Error("Unknown creature");
  const row: SpecRow = { user_id: h.user_id, kind: h.kind, state: "", lat: 0, lon: 0, caught_at: h.created_at, traits: { size: "Average" }, notable: null, test: false };
  const kept = await sql<{ user_id: string }>`select user_id from cryptid_photos where specimen_id = ${id}`;
  if (kept[0]) {
    if (kept[0].user_id !== userId) throw new Error("That photo isn't yours.");
    return { row, creature };
  }
  if (h.user_id !== userId) throw new Error("That photo isn't yours.");
  const quality = photoQuality(creature, { clear: shot.clear, clarity: shot.clarity, framing: shot.framing, lens: shot.lens }, Date.now(), -90, Math.random);
  await sql`
    insert into cryptid_photos (specimen_id, user_id, kind, quality, clear, hoax, hoaxer, costume_q)
    values (${id}, ${userId}, ${h.kind}, ${quality}, ${shot.clear}, true, ${userId}, ${Number(h.costume_q ?? 1)})
    on conflict (specimen_id) do nothing
  `;
  return { row, creature };
}

/** Caught: the photo's worthless now, and whoever staged it loses credibility. */
async function exposeHoax(sql: Sql, id: string) {
  const rows = await sql<{ hoaxer: string | null }>`update cryptid_photos set exposed = true, shown = false where specimen_id = ${id} and hoax and not exposed returning hoaxer`;
  const who = rows[0]?.hoaxer;
  if (who) {
    await sql`update hunt_wallet set cred = greatest(0, cred - ${HOAX_PENALTY}) where user_id = ${who}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${who}, 0, 'hoax-caught', ${id})`;
  }
}

/** How likely a staged photo is to be caught, by its costume's brand (plain: 1). */
async function costumeX(sql: Sql, id: string) {
  const r = await sql<{ costume_q: number }>`select costume_q from cryptid_photos where specimen_id = ${id}`.catch(() => []);
  return (await import("@/lib/brands")).hoaxCaughtX(Number(r[0]?.costume_q ?? 1));
}

/** Stage a hoax: uses up your costume; then photograph it with the camera (it's filed like any photo). */
export const createHoax = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const kind = String((input as { kind?: unknown } | null)?.kind ?? "");
    const c = creatureById.get(kind);
    if (!c || c.sacred) throw new Error("You can't fake that one.");
    return kind;
  })
  .handler(async ({ context, data: kind }): Promise<{ id: string; wallet: Wallet }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "hoax");
    const id = `hx-${crypto.randomUUID()}`;
    // The costume's brand: a better one gets caught less (brands.ts hoaxCaughtX).
    const label = (await labelsOf(sql, context.userId)).costume;
    const { brandById } = await import("@/lib/brands");
    const brand = label ? (Object.keys(label)[0] as BrandId | undefined) : undefined;
    const q = brand ? (brandById.get(brand)?.quality ?? 1) : 1;
    const rows = await sql<{ id: string }>`
      with used as (
        update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = 'kit:costume' and n > 0 returning n
      )
      insert into hoax_photos (id, user_id, kind, costume_q) select ${id}, ${context.userId}, ${kind}, ${q} from used returning id
    `;
    if (!rows[0]) throw new Error("You need a costume from the outfitters.");
    await addLabel(sql, context.userId, "costume", null, true);
    return { id, wallet: await walletFor(sql, context.userId) };
  });

/**
 * Hoaxes you've staged but haven't photographed yet (the camera closed, the app went away): the
 * costume's already spent on them, so they wait a week for their picture.
 */
export const pendingHoaxes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ id: string; kind: string; at: number }[]> => {
    const sql = await openSql();
    const rows = await sql<{ id: string; kind: string; created_at: unknown }>`
      select h.id, h.kind, h.created_at from hoax_photos h
      where h.user_id = ${context.userId} and h.created_at > now() - interval '7 days'
        and not exists (select 1 from cryptid_photos c where c.specimen_id = h.id)
      order by h.created_at desc limit 5
    `;
    return rows.map((r) => ({ id: r.id, kind: r.kind, at: ms(r.created_at) ?? 0 }));
  });

/** A staged hoax that went wrong in front of the camera (it got away): gone, costume and all. */
export const ruinHoax = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String(typeof input === "string" ? input : ((input as { id?: unknown } | null)?.id ?? ""));
    if (!/^hx-[0-9a-f-]{36}$/.test(id)) throw new Error("Unknown photo");
    return id;
  })
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    await sql`delete from hoax_photos where id = ${data} and user_id = ${context.userId} and not exists (select 1 from cryptid_photos c where c.specimen_id = ${data})`;
    return { ok: true as const };
  });

/** Right after a catch: file its photo (with what the camera knew). */
export const filePhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!SPEC_RE.test(id)) throw new Error("Unknown catch");
    return { id, shot: parseShot(row) };
  })
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    await guard(sql, context.userId, "file");
    await file(sql, context.userId, data.id, data.shot);
    return { ok: true as const };
  });

/**
 * The darkroom (components/hollow-games/darkroom.tsx): develop a photo once, before it's sold,
 * graded or listed. Quick changes nothing; developing by eye can add a little to its hidden quality;
 * the full process a little more, and a near-perfect full process saves a blurry photo, only just
 * (it comes out clear, at the bottom of clear). Small on purpose: the shot outside matters most.
 * The phone reports how well it went (0 to 1); the server keeps the effect small and once only.
 */
export const DEVELOP = { quick: 0, timing: 3, full: 6 } as const;
export const RESCUE_SCORE = 0.8;
export const developPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!SPEC_RE.test(id)) throw new Error("Unknown catch");
    const mode = String(row.mode) as keyof typeof DEVELOP;
    if (!(mode in DEVELOP)) throw new Error("Develop how?");
    const score = Math.max(0, Math.min(1, Number(row.score) || 0));
    return { id, mode, score: mode === "quick" ? 0 : score };
  })
  .handler(async ({ context, data }): Promise<{ clear: boolean; added: number; saved: boolean }> => {
    const sql = await openSql();
    await file(sql, context.userId, data.id, { clear: false, clarity: null, framing: null, lens: false });
    const rows = await sql<{ quality: number; clear: boolean; developed: string | null; sold_at: unknown; grade: number | null; grading_until: unknown; listed: boolean }>`
      select quality, clear, developed, sold_at, grade, grading_until, listed from cryptid_photos where specimen_id = ${data.id} and user_id = ${context.userId}`;
    const p = rows[0];
    if (!p) throw new Error("That photo isn't yours.");
    if (p.developed) throw new Error("Already developed.");
    if (p.sold_at || p.grade != null || p.grading_until || p.listed) throw new Error("Too late to develop that one.");
    const saved = data.mode === "full" && !p.clear && data.score >= RESCUE_SCORE;
    const before = Number(p.quality);
    const after = saved ? 55 : Math.min(p.clear ? 100 : 58, before + Math.round(DEVELOP[data.mode] * data.score));
    const done = await sql<{ clear: boolean }>`
      update cryptid_photos set developed = ${data.mode}, quality = ${after}, clear = ${saved || p.clear}
      where specimen_id = ${data.id} and developed is null returning clear`;
    if (!done[0]) throw new Error("Already developed.");
    return { clear: Boolean(done[0].clear), added: Math.max(0, after - before), saved };
  });

export type PhotoOffers = {
  /** Already sold: to whom and for how much. */
  sold: { to: string; amount: number; at: number } | null;
  bureau: Price | null;
  paper: Price | null;
  /** Why the paper won't take it (null: it will). */
  paperNote: string | null;
  /** Wanted posters this photo fits (and you haven't been paid for yet). */
  bounties: { id: string; title: string; reward: number; from: "bureau" | "paper" }[];
  /** Why nobody can buy it (a sacred figure). Lab catches (test app only) can be sold, to try it out. */
  notForSale: string | null;
  cash: number;
};

async function offersFor(sql: Sql, userId: string, id: string, clear: boolean, state: string): Promise<PhotoOffers & { clearKept: boolean; hoax?: boolean }> {
  const { row, creature } = await file(sql, userId, id, { clear, clarity: null, framing: null, lens: false });
  const w = await walletFor(sql, userId);
  const kept = await sql<{ clear: boolean; sold_at: unknown; sold_to: string | null; sold_for: number | null; grade: number | null; grading_until: unknown; enhanced: number; listed: boolean; hoax: boolean; exposed: boolean }>`
    select clear, sold_at, sold_to, sold_for, grade, grading_until, enhanced, listed, hoax, exposed from cryptid_photos where specimen_id = ${id}
  `;
  const photo = kept[0]!;
  const base = { cash: w.cash, clearKept: photo.clear, hoax: Boolean(photo.hoax) };
  if (photo.sold_at) return { ...base, sold: { to: photo.sold_to ?? "", amount: Number(photo.sold_for ?? 0), at: ms(photo.sold_at) ?? 0 }, bureau: null, paper: null, paperNote: null, notForSale: null, bounties: [] };
  if (creature.sacred) return { ...base, sold: null, bureau: null, paper: null, paperNote: null, notForSale: "Photos of sacred figures aren't for sale.", bounties: [] };
  if (photo.exposed) return { ...base, sold: null, bureau: null, paper: null, paperNote: null, notForSale: "Exposed as a hoax. Nobody will touch it now.", bounties: [] };
  if (photo.listed) return { ...base, sold: null, bureau: null, paper: null, paperNote: null, notForSale: "It's listed on the friends market. Take it down first.", bounties: [] };
  const gradingUntil = ms(photo.grading_until);
  if (gradingUntil && gradingUntil > Date.now()) return { ...base, sold: null, bureau: null, paper: null, paperNote: null, notForSale: "It's at the Bureau being graded.", bounties: [] };
  const grade = gradingUntil && photo.grade != null ? Number(photo.grade) : null;
  const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
  const traits = json<{ size?: string }>(row.traits) ?? {};
  const week = new Date(Date.now() - 7 * 86_400_000);
  const glut = await sql<{ n: number }>`
    select count(*)::int as n from cryptid_photos where kind = ${row.kind} and sold_at > ${week} and sold_to = 'The Bureau'
  `;
  const camera = bureauPrice({ creature, clear: photo.clear, size: traits.size ?? "Average", notable: row.notable != null, grade, enhanced: Number(photo.enhanced) > 0 }, state, Number(glut[0]?.n ?? 0));
  // Trail cam footage: grainy, a date stamp, nobody holding the camera. Worth less.
  const raw = id.startsWith("tc-") ? { amount: Math.max(1, Math.round(camera.amount * TRAIL_CAM_X)), parts: [...camera.parts, `Trail cam footage ×${TRAIL_CAM_X}`] } : camera;
  // Your credibility: what buyers think of your photos (and a ferret along, fed, charms them a little).
  const pet = await (await import("@/lib/pets")).petBoost(sql, userId).catch(() => ({ species: null, strength: 0 }));
  const charm = (await import("@/lib/station")).ferretX((await import("@/lib/station")).boostOf(pet, "ferret"));
  const cx = Math.round(credX(w.cred) * charm * 100) / 100;
  const bureau = cx === 1 ? raw : { amount: Math.max(1, Math.round(raw.amount * cx)), parts: [...raw.parts, charm > 1 ? `Your credibility and ferret ×${cx}` : `Your credibility ×${cx}`] };
  const paperNote = !photo.clear ? "The paper only prints clear photos." : w.paperAt ? "The paper already bought a photo today." : null;
  const posters = bountiesFor(bountyWeek(), state).filter((b) => bountyFits(b, { kind: row.kind, clear: photo.clear, grade, state: row.state }));
  const paid = posters.length
    ? await sql<{ bounty_id: string }>`select bounty_id from bounty_claims where user_id = ${userId} and bounty_id = any(${posters.map((b) => b.id)})`
    : [];
  // Bureau connections (research): posters pay 15% more.
  const connected = (await sql<{ n: number }>`select 1 as n from hunt_research where user_id = ${userId} and node = 'connections'`.catch(() => []))[0];
  const rx = connected ? (await import("@/lib/research")).CONNECTIONS_X : 1;
  const bounties = posters.filter((b) => !paid.some((p) => p.bounty_id === b.id)).map((b) => ({ id: b.id, title: b.title, reward: Math.round(b.reward * rx), from: b.from }));
  return { ...base, sold: null, bureau, paper: paperNote ? null : paperPrice(bureau), paperNote, notForSale: null, bounties };
}

const parseOfferInput = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const id = String(row.id ?? "");
  if (!SPEC_RE.test(id)) throw new Error("Unknown catch");
  const state = String(row.state ?? "");
  return { id, clear: row.clear === true, state: STATE_RE.test(state) ? state : "", to: row.to === "paper" ? ("paper" as const) : row.to === "bounty" ? ("bounty" as const) : ("bureau" as const), bounty: typeof row.bounty === "string" ? row.bounty.slice(0, 40) : "", paper: String(row.paper ?? "").replace(/[^\p{L}\p{N} .'&-]/gu, "").slice(0, 60) };
};

/** What buyers will pay for a catch's photo today. */
export const photoOffers = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseOfferInput)
  .handler(async ({ context, data }): Promise<PhotoOffers> => {
    const sql = await openSql();
    await guard(sql, context.userId, "offers");
    // Whether it's staged never leaves the server.
    const { clearKept: _c, hoax: _h, ...offers } = await offersFor(sql, context.userId, data.id, data.clear, data.state);
    return offers;
  });

/** Sell a catch's photo (the creature stays in your guide). The price is worked out again here. */
export const sellPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseOfferInput)
  .handler(async ({ context, data }): Promise<{ amount: number; to: string; cash: number; caught?: boolean }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "sell");
    const offers = await offersFor(sql, context.userId, data.id, data.clear, data.state);
    if (offers.sold) throw new Error("You already sold that photo.");
    if (offers.notForSale) throw new Error(offers.notForSale);
    // A staged photo: the buyer might notice.
    // A skunk along (fed): nobody looks too close.
    const stink = offers.hoax ? await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 })) : null;
    const nose = stink ? (await import("@/lib/station")).skunkX((await import("@/lib/station")).boostOf(stink, "skunk")) : 1;
    const caughtBy = async (who: string, chance: number) => {
      // A better costume (its brand) gets caught less.
      const costume = await costumeX(sql, data.id);
      if (!offers.hoax || Math.random() >= chance * nose * costume) return null;
      await sql`
        update cryptid_photos set sold_at = now(), sold_to = ${`${who} (caught it: a hoax)`}, sold_for = 0
        where specimen_id = ${data.id} and user_id = ${context.userId} and sold_at is null and not listed
      `;
      await exposeHoax(sql, data.id);
      const w = await walletRow(sql, context.userId);
      return { amount: 0, to: who, cash: w.cash, caught: true };
    };
    // An honest sale: a little credibility back. A parrot along (fed) repeats your story: twice as
    // much, and even a hoax that got past the buyer earns some.
    const along = await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 }));
    const parrot = (await import("@/lib/station")).parrotCred(along.species === "parrot" ? along.strength : 0);
    const honest = async () => {
      const gain = offers.hoax ? parrot.hoax : parrot.honest;
      if (gain) await sql`update hunt_wallet set cred = least(100, cred + ${gain}) where user_id = ${context.userId}`;
    };
    if (data.to === "bounty") {
      const poster = offers.bounties.find((b) => b.id === data.bounty);
      if (!poster) throw new Error("That poster doesn't fit this photo, or it's already paid you.");
      const who = poster.from === "paper" ? `${data.paper || "The local paper"} (wanted poster)` : "The Bureau (wanted poster)";
      const busted = await caughtBy(who, HOAX_CATCH.bounty);
      if (busted) return busted;
      const rows = await sql<{ cash: number }>`
        with claim as (
          insert into bounty_claims (user_id, bounty_id, specimen_id, reward) values (${context.userId}, ${poster.id}, ${data.id}, ${poster.reward})
          on conflict do nothing returning bounty_id
        ), sold as (
          update cryptid_photos set sold_at = now(), sold_to = ${who}, sold_for = ${poster.reward}, shown = false
          where specimen_id = ${data.id} and user_id = ${context.userId} and sold_at is null and not listed and exists (select 1 from claim)
          returning specimen_id
        ), paid as (
          update hunt_wallet set cash = cash + ${poster.reward} where user_id = ${context.userId} and exists (select 1 from sold) returning cash
        ), led as (
          insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${poster.reward}, 'bounty', ${poster.id} from sold
        )
        select cash from paid
      `;
      if (!rows[0]) throw new Error("That didn't go through. Try again.");
      await honest();
      return { amount: poster.reward, to: who, cash: Number(rows[0].cash) };
    }
    const price = data.to === "paper" ? offers.paper : offers.bureau;
    if (!price) throw new Error(offers.paperNote ?? "Nobody's buying that.");
    const to = data.to === "paper" ? data.paper || "The local paper" : "The Bureau";
    // Your first photo ever sold: the town pays a welcome (up to $50 more).
    const soldBefore = await sql<{ n: number }>`select 1 as n from cryptid_photos where user_id = ${context.userId} and sold_at is not null limit 1`;
    const amount = soldBefore[0] ? price.amount : price.amount + Math.min(50, price.amount);
    const busted = await caughtBy(to, data.to === "paper" ? HOAX_CATCH.paper : HOAX_CATCH.bureau);
    if (busted) return busted;
    const paperSince = new Date(Date.now() - PAPER_EVERY_MS);
    const paperGuard = data.to === "paper";
    const rows = await sql<{ cash: number }>`
      with sold as (
        update cryptid_photos set sold_at = now(), sold_to = ${to}, sold_for = ${amount}, shown = false
        where specimen_id = ${data.id} and user_id = ${context.userId} and sold_at is null and not listed
          and (${!paperGuard} or not exists (
            select 1 from hunt_ledger where user_id = ${context.userId} and reason = 'paper' and at > ${paperSince}
          ))
        returning specimen_id
      ), paid as (
        update hunt_wallet set cash = cash + ${amount}
        where user_id = ${context.userId} and exists (select 1 from sold)
        returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref)
        select ${ledgerId()}, ${context.userId}, ${amount}, ${data.to}, ${data.id} from sold
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error("That sale didn't go through. Try again.");
    await honest();
    return { amount, to, cash: Number(rows[0].cash) };
  });

// --- The outfitters, and things breaking

const KIT_RE = /^kit:(tripod|telephoto|rain-cover|cam-housing|costume|mic|spotlight|ghillie-suit|emf-meter|bait-cooler)$/;
const LOOK_RE = /^look:(black|gold|holo)$/;
const STATION_RE = /^station:(cabin|airstream|lookout|lighthouse)$/;
const STYLE_RE = /^(petcoat|petacc):[a-z-]{2,20}$/;
/** How many of a market good you can hold. */
const STYLE_CAP = 10;
const GEAR_RE = /^gear:([a-z-]{3,20})$/;

/** Buy a piece of kit (one of each) or a piece of bag gear (up to what fits), at today's price. */
export const buyItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const item = String((input as { item?: unknown } | null)?.item ?? "");
    const gear = GEAR_RE.exec(item)?.[1];
    if (!KIT_RE.test(item) && !LOOK_RE.test(item) && !STATION_RE.test(item) && !(STYLE_RE.test(item) && styleByItem.has(item)) && !(gear && GEAR_KINDS.includes(gear as GearKind))) throw new Error("They don't sell that.");
    return item;
  })
  .handler(async ({ context, data: item }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "buy");
    const before = await walletFor(sql, context.userId);
    const price = before.prices[item];
    if (!price) throw new Error("They don't sell that.");
    // Luxury accessories wait for higher levels.
    const lux = (await import("@/lib/station")).LUXURY_LEVEL(item);
    if (lux && (await (await import("@/lib/hunt")).userLevel(sql, context.userId)).level < lux) throw new Error(`That's for hunters at level ${lux} and up.`);
    if (item.startsWith("station:")) {
      const need = STATION_LEVEL[item.slice(8) as StationLook] ?? 1;
      const { userLevel } = await import("@/lib/hunt");
      const lvl = (await userLevel(sql, context.userId)).level;
      if (lvl < need) throw new Error(`The ${STATIONS[item.slice(8) as StationLook].name} is for hunters level ${need} and up (you're ${lvl}). Get out there.`);
    }
    const cap = item.startsWith("gear:") ? await gearCapFor(sql, context.userId, true) : STYLE_RE.test(item) ? STYLE_CAP : 1;
    const name = styleByItem.has(item) ? styleByItem.get(item)!.name : item.startsWith("station:") ? STATIONS[item.slice(8) as StationLook].name : item.startsWith("kit:") ? KIT[item.slice(4) as KitKind].name : item.startsWith("look:") ? `${SLAB_LOOKS[item.slice(5) as SlabLook].name} slab label` : GEAR_NAMES[item.slice(5) as GearKind];
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${price}
        where user_id = ${context.userId} and cash >= ${price}
          and coalesce((select n from cryptid_bag where user_id = ${context.userId} and item = ${item}), 0) < ${cap}
        returning cash
      ), got as (
        insert into cryptid_bag (user_id, item, n) select ${context.userId}, ${item}, 1 from paid
        on conflict (user_id, item) do update set n = cryptid_bag.n + 1
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${-price}, 'buy', ${item} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error(before.cash < price ? "Not enough Bounty Bucks for that." : cap === 1 ? `You already have a ${name.toLowerCase()}.` : `Your bag can't hold more ${name.toLowerCase()}.`);
    return walletFor(sql, context.userId);
  });

/**
 * Something broke or got lost (bad luck or the weather, decided on the phone: it only
 * ever costs you). Gone from your bag, and noted in the ledger with why.
 */
export const breakItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const item = String(row.item ?? "");
    if (!KIT_RE.test(item) && !GEAR_RE.test(item)) throw new Error("Unknown item");
    return { item, why: String(row.why ?? "").slice(0, 160), weather: row.weather === true, brand: typeof row.brand === "string" ? row.brand.slice(0, 20) : null };
  })
  .handler(async ({ context, data }): Promise<Wallet & { replaced?: boolean }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "break");
    // Insured, and it was the weather: Sasquatch Mutual replaces it (a claim on the policy).
    if (data.weather) {
      const { CLAIMS } = await import("@/lib/insurance");
      const claim = await sql<{ claims: number }>`
        update hunt_insurance set claims = claims + 1 where user_id = ${context.userId} and until > now() and claims < ${CLAIMS} returning claims
      `.catch(() => []);
      if (claim[0]) {
        await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${ledgerId()}, ${context.userId}, 0, 'insured', ${`${data.item}|${data.why}`})`;
        return { ...(await walletFor(sql, context.userId)), replaced: true };
      }
    }
    // Kit's brand, read before it goes (it goes to the repair bench with it).
    const kitKind = data.item.startsWith("kit:") ? data.item.slice(4) : null;
    const was = kitKind ? ((await sql<{ item: string }>`select item from cryptid_bag where user_id = ${context.userId} and item like ${`brand:${kitKind}:%`} and n > 0 limit 1`)[0]?.item.split(":")[2] as BrandId | undefined) ?? null : null;
    const broke = await sql<{ n: number }>`
      with gone as (
        update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${data.item} and n > 0 returning n
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, 0, 'broke', ${`${data.item}|${data.why}`} from gone
      )
      select n from gone
    `;
    // Its brand label goes with it (kit: the whole label; gear: the one that broke, or the plainest).
    const kind = data.item.slice(data.item.startsWith("kit:") ? 4 : 5);
    if (data.item.startsWith("kit:")) {
      // Broken kit goes to the repair bench (brand-life.ts), its brand with it.
      if (broke[0]) await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${(await import("@/lib/brand-events")).spareItem(kind as KitKind, was, true)}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
      await addLabel(sql, context.userId, kind, null, true);
    }
    else await dropLabel(sql, context.userId, kind, data.brand);
    return walletFor(sql, context.userId);
  });

// --- Grading

export type PhotoCard = {
  /** The slab's grade, once it's back. */
  grade: number | null;
  label: string | null;
  /** At the Bureau until then. */
  readyAt: number | null;
  enhanced: number;
  cracks: number;
  fee: number;
  expressFee: number;
  sold: boolean;
  /** Up on the friends market. */
  listed: boolean;
  /** In your display case. */
  shown: boolean;
  /** Can't be graded (a sacred figure). */
  no: string | null;
};

async function cardFor(sql: Sql, userId: string, id: string, clear: boolean): Promise<PhotoCard> {
  const { creature } = await file(sql, userId, id, { clear, clarity: null, framing: null, lens: false });
  const rows = await sql<{ grade: number | null; grading_until: unknown; enhanced: number; cracks: number; sold_at: unknown; listed: boolean; shown: boolean }>`
    select grade, grading_until, enhanced, cracks, sold_at, listed, shown from cryptid_photos where specimen_id = ${id}
  `;
  const r = rows[0]!;
  const until = ms(r.grading_until);
  const back = until != null && until <= Date.now() && r.grade != null;
  // Back stamped HOAX: exposed now (whoever staged it pays in credibility).
  if (back && Number(r.grade) === 0) await exposeHoax(sql, id);
  const fee = GRADE_FEE[creature.tier];
  return {
    grade: back ? Number(r.grade) : null,
    label: back ? (Number(r.grade) === 0 ? "CAB · HOAX" : gradeText(Number(r.grade))) : null,
    readyAt: until && until > Date.now() ? until : null,
    enhanced: Number(r.enhanced),
    cracks: Number(r.cracks),
    fee,
    expressFee: fee * EXPRESS_X,
    sold: Boolean(r.sold_at),
    listed: Boolean(r.listed),
    shown: Boolean(r.shown),
    no: creature.sacred ? "Sacred figures aren't graded." : null,
  };
}

const parseCardInput = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const id = String(row.id ?? "");
  if (!SPEC_RE.test(id)) throw new Error("Unknown catch");
  return { id, clear: row.clear === true, express: row.express === true };
};

/** A photo's grading state (and the fee to send it in). */
export const photoCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseCardInput)
  .handler(async ({ context, data }) => cardFor(await openSql(), context.userId, data.id, data.clear));

/** Send it to the Bureau: the fee now, the grade in a day (an hour, express). */
export const sendForGrading = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseCardInput)
  .handler(async ({ context, data }): Promise<PhotoCard> => {
    const sql = await openSql();
    await guard(sql, context.userId, "grade");
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.no) throw new Error(card.no);
    if (card.sold) throw new Error("You sold that photo.");
    if (card.readyAt) throw new Error("It's already at the Bureau.");
    if (card.listed) throw new Error("It's listed on the friends market. Take it down first.");
    if (card.grade != null) throw new Error("It's already graded. Crack the slab first to send it again.");
    await walletRow(sql, context.userId);
    const fee = data.express ? card.expressFee : card.fee;
    const q = await sql<{ quality: number; enhanced: number; hoax: boolean }>`select quality, enhanced, hoax from cryptid_photos where specimen_id = ${data.id}`;
    // A staged photo: graders usually spot it (grade 0: it comes back stamped HOAX).
    const stink = q[0]!.hoax ? await (await import("@/lib/pets")).petBoost(sql, context.userId).catch(() => ({ species: null, strength: 0 })) : null;
    const nose = stink ? (await import("@/lib/station")).skunkX((await import("@/lib/station")).boostOf(stink, "skunk")) : 1;
    const grade = q[0]!.hoax && Math.random() < HOAX_CATCH.grading * nose * (await costumeX(sql, data.id)) ? 0 : gradeFrom(Number(q[0]!.quality), Number(q[0]!.enhanced), Math.random);
    const until = new Date(Date.now() + (data.express ? EXPRESS_MS : GRADE_MS));
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${fee} where user_id = ${context.userId} and cash >= ${fee} returning cash
      ), sent as (
        update cryptid_photos set grade = ${grade}, grading_until = ${until}
        where specimen_id = ${data.id} and user_id = ${context.userId} and sold_at is null and grading_until is null and exists (select 1 from paid)
        returning specimen_id
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${-fee}, 'grading', ${data.id} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error(`Grading costs ${fee} Bounty Bucks.`);
    return cardFor(sql, context.userId, data.id, data.clear);
  });

/** Crack the slab: the grade's gone, and it can be sent in again. Handling it isn't free of risk. */
export const crackSlab = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseCardInput)
  .handler(async ({ context, data }): Promise<PhotoCard & { scuffed: boolean }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "crack");
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.grade == null) throw new Error("There's no slab to crack.");
    if (card.listed) throw new Error("It's listed on the friends market. Take it down first.");
    if (card.sold) throw new Error("You sold that photo.");
    // One in eight: you scuff it getting it out.
    const scuffed = Math.random() < 1 / 8;
    await sql`
      update cryptid_photos set grade = null, grading_until = null, cracks = cracks + 1, shown = false,
        quality = greatest(1, quality - ${scuffed ? 4 : 0})
      where specimen_id = ${data.id} and user_id = ${context.userId} and sold_at is null
    `;
    return { ...(await cardFor(sql, context.userId, data.id, data.clear)), scuffed };
  });

/** Dev only (tests): the Bureau's done now. */
export const devFinishGrading = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseCardInput)
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`update cryptid_photos set grading_until = now() - interval '1 second' where specimen_id = ${data.id} and user_id = ${context.userId} and grading_until is not null`;
    return { ok: true as const };
  });

// --- Photo counters

export type Counter = { id: string; name: string; feet: number };

const counterCache = new Map<string, { at: number; list: { id: string; name: string; lat: number; lon: number }[] }>();

/** Photo counters around a spot (OpenStreetMap, via Overpass on the server; kept an hour per ~1/4 mile). */
async function countersNear(lat: number, lon: number) {
  const key = `${Math.round(lat * 250)}:${Math.round(lon * 250)}`;
  const kept = counterCache.get(key);
  if (kept && Date.now() - kept.at < 3_600_000) return kept.list;
  const { askOverpass } = await import("@/lib/spots.server");
  const r = 400;
  const q =
    `[out:json][timeout:10];(` +
    `nwr(around:${r},${lat},${lon})[shop=photo];` +
    `nwr(around:${r},${lat},${lon})[amenity=pharmacy];` +
    `nwr(around:${r},${lat},${lon})[shop=chemist];` +
    `nwr(around:${r},${lat},${lon})[shop~"^(department_store|supermarket|wholesale|variety_store|general)$"][~"^(brand|name)$"~"Walmart|Target|Costco|Sam's Club|Meijer|Kroger|Kmart|Fred Meyer|H-E-B|Publix",i];` +
    `);out center tags 20;`;
  const found = (await askOverpass(q, "photo-counter", 9_000)) as { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[];
  const list = found
    .map((el) => {
      const t = el.tags ?? {};
      const at = el.lat != null ? { lat: el.lat, lon: el.lon! } : el.center;
      const name = (t.name || t.brand || "").trim();
      // A pharmacy or chemist only counts if it's one of the chains with a photo counter.
      if (!at || !name) return null;
      if ((t.amenity === "pharmacy" || t.shop === "chemist") && !COUNTER_BRANDS.test(`${t.brand ?? ""} ${name}`)) return null;
      return { id: `osm:${el.type[0]}${el.id}`, name: name.slice(0, 60), lat: at.lat, lon: at.lon };
    })
    .filter((x): x is { id: string; name: string; lat: number; lon: number } => x !== null);
  if (counterCache.size > 3000) counterCache.clear();
  counterCache.set(key, { at: Date.now(), list });
  return list;
}

function feetApart(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 20_902_231 * Math.asin(Math.min(1, Math.sqrt(a)));
}

async function counterAt(lat: number, lon: number): Promise<Counter | null> {
  const list = await countersNear(lat, lon).catch(() => []);
  const best = list.map((c) => ({ ...c, feet: feetApart(lat, lon, c.lat, c.lon) })).sort((a, b) => a.feet - b.feet)[0];
  return best && best.feet <= COUNTER_FEET ? { id: best.id, name: best.name, feet: Math.round(best.feet) } : null;
}

const parseWhere = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Where are you?");
  const id = String(row.id ?? "");
  return { lat, lon, id: SPEC_RE.test(id) ? id : "", clear: row.clear === true };
};

/** The photo counter you're standing at, if any (and whether it's touched a photo up for you today). */
export const nearCounter = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseWhere)
  .handler(async ({ context, data }): Promise<(Counter & { usedToday: boolean }) | null> => {
    const counter = await counterAt(data.lat, data.lon);
    if (!counter) return null;
    const sql = await openSql();
    const used = await sql<{ ok: boolean }>`
      select true as ok from photo_counter_visits where user_id = ${context.userId} and counter_id = ${counter.id} and day = ${marketDay()}
    `;
    return { ...counter, usedToday: Boolean(used[0]) };
  });

/** Have the counter touch a photo up: $3, +2 to +5 hidden quality (up to +10 a photo), once per counter a day. */
export const touchUp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseWhere)
  .handler(async ({ context, data }): Promise<{ counter: string; cash: number; maxed: boolean }> => {
    if (!data.id) throw new Error("Unknown catch");
    const sql = await openSql();
    await guard(sql, context.userId, "counter");
    const counter = await counterAt(data.lat, data.lon);
    if (!counter) throw new Error("You're not at a photo counter.");
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.sold) throw new Error("You sold that photo.");
    if (card.readyAt) throw new Error("It's at the Bureau.");
    if (card.listed) throw new Error("It's listed on the friends market. Take it down first.");
    if (card.grade != null) throw new Error("It's in a slab. Crack it open first.");
    if (card.no) throw new Error("They won't touch that one.");
    if (card.enhanced >= COUNTER_MAX) throw new Error("There's nothing more they can do for it.");
    await walletRow(sql, context.userId);
    const points = Math.min(COUNTER_MAX - card.enhanced, 2 + Math.floor(Math.random() * 4));
    const rows = await sql<{ cash: number }>`
      with seen as (
        insert into photo_counter_visits (user_id, counter_id, day, specimen_id, points)
        select ${context.userId}, ${counter.id}, ${marketDay()}, ${data.id}, ${points}
        where exists (select 1 from hunt_wallet where user_id = ${context.userId} and cash >= ${COUNTER_FEE})
        on conflict do nothing
        returning counter_id
      ), paid as (
        update hunt_wallet set cash = cash - ${COUNTER_FEE} where user_id = ${context.userId} and exists (select 1 from seen) returning cash
      ), done as (
        update cryptid_photos set enhanced = enhanced + ${points} where specimen_id = ${data.id} and user_id = ${context.userId} and exists (select 1 from seen)
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${-COUNTER_FEE}, 'counter', ${`${counter.id}|${data.id}`} from seen
      )
      select cash from paid
    `;
    if (!rows[0]) {
      const w = await walletRow(sql, context.userId);
      throw new Error(w.cash < COUNTER_FEE ? `It's ${COUNTER_FEE} Bounty Bucks.` : `${counter.name} already did one for you today. Try another counter, or tomorrow.`);
    }
    return { counter: counter.name, cash: Number(rows[0].cash), maxed: card.enhanced + points >= COUNTER_MAX };
  });

// --- The friends market: photos and film for sale to your friends. The Bureau takes 5%.

export const MARKET_FEE = 0.05;
const LISTING_RE = /^ml-[0-9a-f-]{36}$/;

export type Listing = {
  id: string;
  sellerId: string;
  seller: string;
  what: "photo" | "film" | "item" | "pet";
  /** A pet for sale: what it is, its name and level. */
  pet?: { id: string; species: string; breed: string | null; name: string; level: number; variant?: string | null } | null;
  /** A market good (a pet coat or accessory, or a Murkari listing: food, gear, ingredients): which, and how many. */
  item?: string | null;
  qty?: number;
  price: number;
  at: number;
  /** A photo: which creature, and what a buyer can see about it. */
  photo: { specimenId: string; kind: string; clear: boolean; size: string; notable: string | null; grade: number | null; label: string | null; enhanced: boolean; thumb: string } | null;
  rolls: number | null;
  /** Yours that sold: who bought it. */
  soldTo?: string;
  soldAt?: number;
};

export async function nameOf(sql: Sql, userId: string) {
  const rows = await sql<{ name: string }>`
    select coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A friend') as name
    from "user" u left join profiles p on p.user_id = u.id where u.id = ${userId}
  `;
  return rows[0]?.name ?? "A friend";
}

const parsePrice = (v: unknown) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1 || n > 1_000_000) throw new Error("Pick a price from $1.");
  return n;
};

/** Put one of your photos up for your friends (its picture goes up with it). */
export const listPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!SPEC_RE.test(id)) throw new Error("Unknown catch");
    const image = String(row.image ?? "");
    const thumb = String(row.thumb ?? "");
    if (!image.startsWith("data:image/jpeg;base64,") || image.length > 2_500_000) throw new Error("That picture won't go.");
    if (!thumb.startsWith("data:image/jpeg;base64,") || thumb.length > 60_000) throw new Error("That picture won't go.");
    return { id, clear: row.clear === true, price: parsePrice(row.price), image, thumb };
  })
  .handler(async ({ context, data }): Promise<{ id: string }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "list");
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.no) throw new Error("Photos of sacred figures aren't for sale.");
    if (card.sold) throw new Error("You sold that photo.");
    if (card.listed) throw new Error("It's already listed.");
    if (card.readyAt) throw new Error("It's at the Bureau.");
    await walletRow(sql, context.userId);
    const { row } = await file(sql, context.userId, data.id, { clear: data.clear, clarity: null, framing: null, lens: false });
    const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
    const kept = await sql<{ clear: boolean; image: string | null }>`select clear, image from cryptid_photos where specimen_id = ${data.id}`;
    const traits = json<{ size?: string }>(row.traits) ?? {};
    const notable = row.notable ? json<{ kind: string; nickname: string }>(row.notable) : null;
    const info = {
      kind: row.kind,
      clear: Boolean(kept[0]?.clear),
      size: traits.size ?? "",
      notable: notable ? `“${notable.nickname}” · ${notable.kind}` : null,
      grade: card.grade,
      label: card.label,
      enhanced: card.enhanced > 0,
    };
    const { keepFile } = await import("@/lib/files.server");
    // A bought photo already has its picture up; your own catch's goes up now.
    const image = kept[0]?.image ?? (await keepFile("photo", data.image));
    const id = `ml-${crypto.randomUUID()}`;
    const rows = await sql<{ id: string }>`
      with lock as (
        update cryptid_photos set listed = true, image = ${image}
        where specimen_id = ${data.id} and user_id = ${context.userId} and not listed and sold_at is null
        returning specimen_id
      )
      insert into market_listings (id, seller_id, what, specimen_id, price, image, thumb, info)
      select ${id}, ${context.userId}, 'photo', ${data.id}, ${data.price}, ${image}, ${data.thumb}, ${JSON.stringify(info)}::jsonb from lock
      returning id
    `;
    if (!rows[0]) throw new Error("That photo can't be listed right now.");
    return { id };
  });

/** Put rolls of film up for your friends (they come out of your bag until it sells or you take it down). */
export const listFilm = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { rolls: parseRolls(row), price: parsePrice(row.price) };
  })
  .handler(async ({ context, data }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "list");
    await walletRow(sql, context.userId);
    const rows = await sql<{ id: string }>`
      with held as (
        update hunt_wallet set film = film - ${data.rolls * ROLL} where user_id = ${context.userId} and film >= ${data.rolls * ROLL} returning film
      )
      insert into market_listings (id, seller_id, what, rolls, price)
      select ${`ml-${crypto.randomUUID()}`}, ${context.userId}, 'film', ${data.rolls}, ${data.price} from held
      returning id
    `;
    if (!rows[0]) throw new Error("You don't have that much film.");
    return walletFor(sql, context.userId);
  });

/** Take a listing down: the photo's yours to do things with again, the film goes back in your bag. */
export const cancelListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!LISTING_RE.test(id)) throw new Error("Unknown listing");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<Wallet> => {
    const sql = await openSql();
    // Sold before you got to it (a townsperson, a friend): say so, rather than "taken down" with the photo gone.
    if (!(await closeMarket(sql, context.userId, id))) throw new Error(await listingGone(sql, context.userId, id));
    return walletFor(sql, context.userId);
  });

/** A townsperson's name from their handle (cast.ts), for "sold to". */
function npcName(handle: string) {
  return npcNames.get(handle.toLowerCase()) ?? handle;
}
const npcNames = new Map<string, string>();
void import("@/lib/cast").then(({ CAST }) => {
  for (const c of CAST) npcNames.set(c.handle.toLowerCase(), c.name);
});

export function toListing(row: Record<string, unknown>, seller: string): Listing {
  const info = (typeof row.info === "string" ? JSON.parse(row.info) : row.info) as Record<string, unknown> | null;
  return {
    id: String(row.id),
    sellerId: String(row.seller_id),
    seller,
    what: row.what === "film" ? "film" : row.what === "item" ? "item" : row.what === "pet" ? "pet" : "photo",
    item: row.what === "item" && info ? String(info.item ?? "") : null,
    qty: row.what === "item" && info ? Math.max(1, Number(info.qty ?? 1)) : 1,
    pet: row.what === "pet" && info ? { id: String(info.petId ?? ""), species: String(info.species ?? ""), breed: info.breed ? String(info.breed) : null, name: String(info.name ?? "A pet"), level: petLevel(Number(info.xp ?? 0)), variant: info.variant ? String(info.variant) : null } : null,
    price: Number(row.price),
    at: ms(row.created_at) ?? 0,
    rolls: row.rolls == null ? null : Number(row.rolls),
    photo:
      row.what === "photo" && info
        ? {
            specimenId: String(row.specimen_id),
            kind: String(info.kind ?? ""),
            clear: info.clear === true,
            size: String(info.size ?? ""),
            notable: info.notable ? String(info.notable) : null,
            grade: info.grade == null ? null : Number(info.grade),
            label: info.label ? String(info.label) : null,
            enhanced: info.enhanced === true,
            thumb: String(row.thumb ?? ""),
          }
        : null,
    ...(row.sold_at ? { soldAt: ms(row.sold_at) ?? 0 } : {}),
  };
}

/** What your friends have up for sale, and your own listings (and what of yours sold lately). */
export const marketBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ friends: Listing[]; mine: Listing[]; sold: Listing[] }> => {
    const sql = await openSql();
    const theirs = await sql<Record<string, unknown> & { seller: string }>`
      select l.*, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A friend') as seller
      from market_listings l
      join friendships f on f.user_id = ${context.userId} and f.friend_id = l.seller_id
      left join profiles p on p.user_id = l.seller_id
      left join "user" u on u.id = l.seller_id
      where l.sold_at is null and l.closed_at is null
      order by l.created_at desc limit 60
    `;
    const mine = await sql<Record<string, unknown>>`
      select * from market_listings where seller_id = ${context.userId} and closed_at is null
        and (sold_at is null or sold_at > now() - interval '30 days')
      order by created_at desc limit 60
    `;
    const buyers = new Map<string, string>();
    for (const row of mine.filter((r) => r.buyer_id)) {
      const b = String(row.buyer_id);
      if (!buyers.has(b)) buyers.set(b, await nameOf(sql, b));
    }
    return {
      friends: theirs.map((r) => toListing(r, r.seller)),
      mine: mine.filter((r) => !r.sold_at).map((r) => toListing(r, "You")),
      sold: mine.filter((r) => r.sold_at).map((r) => ({ ...toListing(r, "You"), soldTo: r.buyer_npc ? (npcName(String(r.buyer_npc))) : (buyers.get(String(r.buyer_id)) ?? "A friend") })),
    };
  });

export type MarketBought = { specimenId: string; image: string; clear: boolean; kind: string; from: string; price: number } | null;

/** Buy a listing (on Squatchslist: anyone's). Photos come with their picture; film goes in your bag. */
export const buyMarket = createServerOnlyFn(async (sql: Sql, me: string, id: string): Promise<MarketBought> => {
  await guard(sql, me, "market-buy");
  await walletRow(sql, me);
  const rows = await sql<{ what: string; specimen_id: string | null; price: number; seller_id: string; image: string | null; info: unknown }>`
    with l as (
      update market_listings set sold_at = now(), buyer_id = ${me}
      where id = ${id} and sold_at is null and closed_at is null and seller_id <> ${me}
        and exists (select 1 from hunt_wallet where user_id = ${me} and cash >= market_listings.price)
        and (what <> 'pet' or (select count(*) from hunt_pets where user_id = ${me}) < 6)
      returning what, specimen_id, rolls, price, seller_id, image, info
    ), buyer as (
      update hunt_wallet set cash = cash - l.price, film = film + coalesce(l.rolls, 0) * ${ROLL}
      from l where hunt_wallet.user_id = ${me}
    ), seller as (
      update hunt_wallet set cash = cash + (l.price - (l.price * 5 + 99) / 100)
      from l where hunt_wallet.user_id = l.seller_id
    ), ph as (
      update cryptid_photos set user_id = ${me}, listed = false, shown = false
      from l where l.what = 'photo' and cryptid_photos.specimen_id = l.specimen_id
    ), it as (
      insert into cryptid_bag (user_id, item, n) select ${me}, l.info->>'item', coalesce((l.info->>'qty')::int, 1) from l where l.what = 'item'
      on conflict (user_id, item) do update set n = cryptid_bag.n + excluded.n
    ), pt as (
      update hunt_pets set user_id = ${me}, listed = false, bond = 50, played_at = null,
        active = not exists (select 1 from hunt_pets h where h.user_id = ${me} and h.active)
      from l where l.what = 'pet' and hunt_pets.id = l.info->>'petId'
    ), off as (
      update market_offers set state = 'gone' from l where market_offers.listing_id = ${id} and market_offers.state = 'open'
    ), led as (
      insert into hunt_ledger (id, user_id, amount, film, reason, ref)
      select ${ledgerId()}, ${me}, -l.price, coalesce(l.rolls, 0) * ${ROLL}, 'market-buy', ${id} from l
      union all
      select ${ledgerId()}, l.seller_id, (l.price - (l.price * 5 + 99) / 100), 0, 'market-sell', ${id} from l
    )
    select what, specimen_id, price, seller_id, image, info from l
  `;
  const got = rows[0];
  if (!got) throw new Error("That's gone, you're short on Bounty Bucks, or (for a pet) your station's full.");
  if (got.what === "photo" && got.specimen_id && got.image) {
    const { serveFile } = await import("@/lib/files.server");
    const info = (typeof got.info === "string" ? JSON.parse(got.info) : got.info) as { clear?: boolean; kind?: string };
    return { specimenId: got.specimen_id, image: await serveFile(got.image, false), clear: info.clear === true, kind: String(info.kind ?? ""), from: await nameOf(sql, got.seller_id), price: Number(got.price) };
  }
  return null;
});

/**
 * A townsperson buys a listing (squatch-market.ts), at the asking price or at an offer the seller took.
 * The thing leaves the game with them: a photo's sold, a pet goes to live with them, film and goods go.
 */
export const npcBuyMarket = createServerOnlyFn(async (sql: Sql, id: string, who: string, price: number, sellerId?: string): Promise<boolean> => {
  const rows = await sql<{ seller_id: string }>`
    with l as (
      update market_listings set sold_at = now(), buyer_npc = ${who}, price = ${price}
      where id = ${id} and sold_at is null and closed_at is null and (${sellerId ?? null}::text is null or seller_id = ${sellerId ?? null})
      returning what, specimen_id, price, seller_id, info
    ), seller as (
      update hunt_wallet set cash = cash + (l.price - (l.price * 5 + 99) / 100)
      from l where hunt_wallet.user_id = l.seller_id
    ), ph as (
      update cryptid_photos set listed = false, sold_at = now()
      from l where l.what = 'photo' and cryptid_photos.specimen_id = l.specimen_id
    ), pt as (
      update hunt_pets set user_id = ${`npc:${who}`}, listed = false, active = false
      from l where l.what = 'pet' and hunt_pets.id = l.info->>'petId'
    ), off as (
      update market_offers set state = case when market_offers.who = ${who} and market_offers.price = ${price} then 'taken' else 'gone' end
      from l where market_offers.listing_id = ${id} and market_offers.state = 'open'
    ), led as (
      insert into hunt_ledger (id, user_id, amount, film, reason, ref)
      select ${ledgerId()}, l.seller_id, (l.price - (l.price * 5 + 99) / 100), 0, 'market-sell', ${id} from l
    )
    select seller_id from l
  `;
  return Boolean(rows[0]);
});

/** Take a listing down (the seller): the photo's yours again, film and goods back in your bag, a pet home. */
export const closeMarket = createServerOnlyFn(async (sql: Sql, me: string, id: string) => {
  const rows = await sql<{ id: string }>`
    with l as (
      update market_listings set closed_at = now()
      where id = ${id} and seller_id = ${me} and sold_at is null and closed_at is null
      returning what, specimen_id, rolls, info
    ), ph as (
      update cryptid_photos set listed = false from l where l.what = 'photo' and cryptid_photos.specimen_id = l.specimen_id
    ), it as (
      insert into cryptid_bag (user_id, item, n) select ${me}, l.info->>'item', coalesce((l.info->>'qty')::int, 1) from l where l.what = 'item'
      on conflict (user_id, item) do update set n = cryptid_bag.n + excluded.n
    ), pt as (
      update hunt_pets set listed = false from l where l.what = 'pet' and hunt_pets.id = l.info->>'petId' and hunt_pets.user_id = ${me}
    ), off as (
      update market_offers set state = 'gone' where listing_id = ${id} and state = 'open' and exists (select 1 from l)
    ), w as (
      update hunt_wallet set film = film + coalesce((select rolls from l where what = 'film'), 0) * ${ROLL}
      where user_id = ${me} and exists (select 1 from l)
    )
    select ${id} as id from l
  `;
  return Boolean(rows[0]);
});

/** Change a listing's price while it's up (the seller): no taking it down. Offers already made stay as they were. */
export const repriceMarket = createServerOnlyFn(async (sql: Sql, me: string, id: string, price: number): Promise<boolean> => {
  const rows = await sql<{ id: string }>`
    update market_listings set price = ${price}
    where id = ${id} and seller_id = ${me} and sold_at is null and closed_at is null
    returning id
  `;
  return Boolean(rows[0]);
});

/** Why a listing of yours can't be changed or taken down: it sold (to whom, for what), or it's already down. */
export const listingGone = createServerOnlyFn(async (sql: Sql, me: string, id: string): Promise<string> => {
  const l = (await sql<{ sold_at: unknown; closed_at: unknown; buyer_npc: string | null; buyer_id: string | null; price: number; seller_id: string }>`
    select sold_at, closed_at, buyer_npc, buyer_id, price, seller_id from market_listings where id = ${id}
  `)[0];
  if (!l || l.seller_id !== me) return "That listing isn't yours.";
  if (l.sold_at) return `It already sold, to ${l.buyer_npc ? npcName(l.buyer_npc) : "a hunter"} for $${Number(l.price).toLocaleString("en-US")} (after Squatchslist's 5%, the money's yours).`;
  if (l.closed_at) return "It's already been taken down.";
  return "That didn't work.";
});

/** Where a listing's thing went when it came down: a photo to the photo desk; film and goods in your bag; a pet home. */
export const backFrom = createServerOnlyFn(async (_sql: Sql, _me: string, what: string, specimenId: string | null): Promise<string> => {
  if (what === "film" || what === "item") return "It's back in your bag.";
  if (what === "pet") return "They're back home at your station.";
  if (!specimenId) return "It's yours again.";
  if (specimenId.startsWith("tc-")) return "The photo's yours again: it's at the photo desk in the Bureau. List it again from there.";
  if (specimenId.startsWith("hx-")) return "The photo's yours again, at the photo desk in the Bureau. List it again from there.";
  return "The photo's yours again, at the photo desk in the Bureau. List it again from there.";
});

/** A new price for one of your listings (the photo's List panel). */
export const repriceListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!LISTING_RE.test(id)) throw new Error("Unknown listing");
    return { id, price: parsePrice(row.price) };
  })
  .handler(async ({ context, data }): Promise<{ price: number }> => {
    const sql = await openSql();
    if (!(await repriceMarket(sql, context.userId, data.id, data.price))) throw new Error(await listingGone(sql, context.userId, data.id));
    return { price: data.price };
  });

/** Buy a listing (Money's old friends market; Squatchslist uses buyMarket). */
export const buyListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!LISTING_RE.test(id)) throw new Error("Unknown listing");
    return id;
  })
  .handler(async ({ context, data: id }): Promise<{ wallet: Wallet; photo: MarketBought }> => {
    const sql = await openSql();
    const photo = await buyMarket(sql, context.userId, id);
    return { wallet: await walletFor(sql, context.userId), photo };
  });

export type OwnedPhoto = { specimenId: string; kind: string; clear: boolean; grade: number | null; label: string | null; listed: boolean; size: string; notable: string | null; exposed: boolean; staged: boolean };

/** Photos you own that aren't your catches: ones you bought, and ones you staged. */
export const myCollection = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<OwnedPhoto[]> => {
    const sql = await openSql();
    const rows = await sql<{ specimen_id: string; kind: string; clear: boolean; grade: number | null; grading_until: unknown; listed: boolean; exposed: boolean; hoaxer: string | null; traits: unknown; notable: unknown }>`
      select c.specimen_id, c.kind, c.clear, c.grade, c.grading_until, c.listed, c.exposed, c.hoaxer, s.traits, s.notable
      from cryptid_photos c left join cryptid_specimens s on s.id = c.specimen_id
      where c.user_id = ${context.userId} and c.sold_at is null
        and ((s.id is not null and s.user_id <> ${context.userId}) or c.specimen_id like 'hx-%' or c.specimen_id like 'tc-%')
      order by c.filed_at desc limit 200
    `;
    const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
    return rows.map((r) => {
      const back = ms(r.grading_until) != null && (ms(r.grading_until) ?? 0) <= Date.now() && r.grade != null;
      const n = r.notable ? json<{ kind: string; nickname: string }>(r.notable) : null;
      return {
        specimenId: r.specimen_id,
        kind: r.kind,
        clear: Boolean(r.clear),
        grade: back ? Number(r.grade) : null,
        label: back ? (Number(r.grade) === 0 ? "CAB · HOAX" : gradeText(Number(r.grade))) : null,
        listed: Boolean(r.listed),
        size: r.traits ? (json<{ size?: string }>(r.traits)?.size ?? "") : "",
        notable: n ? `“${n.nickname}” · ${n.kind}` : null,
        exposed: Boolean(r.exposed),
        // You staged it yourself (a buyer doesn't know).
        staged: r.hoaxer === context.userId,
      };
    });
  });

/** A bought photo's picture (for a phone that doesn't have it yet). */
export const collectionImage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!SPEC_RE.test(id)) throw new Error("Unknown photo");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const sql = await openSql();
    const rows = await sql<{ image: string | null }>`select image from cryptid_photos where specimen_id = ${id} and user_id = ${context.userId}`;
    if (!rows[0]?.image) throw new Error("That picture isn't here.");
    const { serveFile } = await import("@/lib/files.server");
    return { image: await serveFile(rows[0].image, false) };
  });

// --- Slab looks and the display case

export const setSlabLook = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const look = String((input as { look?: unknown } | null)?.look ?? "");
    if (!(look in SLAB_LOOKS)) throw new Error("Unknown look");
    return look as SlabLook;
  })
  .handler(async ({ context, data: look }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "look");
    const w = await walletFor(sql, context.userId);
    if (!w.looks.includes(look)) throw new Error("Buy that label first.");
    await sql`update hunt_wallet set slab_look = ${look} where user_id = ${context.userId}`;
    return walletFor(sql, context.userId);
  });

/** Put a graded photo in your display case (friends see it), or take it out. */
export const showInCase = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!SPEC_RE.test(id)) throw new Error("Unknown photo");
    const image = String(row.image ?? "");
    const thumb = String(row.thumb ?? "");
    const show = row.show !== false;
    if (show && (!image.startsWith("data:image/jpeg;base64,") || image.length > 2_500_000 || !thumb.startsWith("data:image/jpeg;base64,") || thumb.length > 60_000)) throw new Error("That picture won't go.");
    return { id, clear: row.clear === true, image, thumb, show };
  })
  .handler(async ({ context, data }): Promise<{ shown: boolean }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "show");
    if (!data.show) {
      await sql`update cryptid_photos set shown = false where specimen_id = ${data.id} and user_id = ${context.userId}`;
      return { shown: false };
    }
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.grade == null) throw new Error("Only graded photos go in the case.");
    if (card.grade === 0) throw new Error("Not a hoax. Not in the case.");
    if (card.sold) throw new Error("You sold that photo.");
    const kept = await sql<{ image: string | null }>`select image from cryptid_photos where specimen_id = ${data.id}`;
    const { keepFile } = await import("@/lib/files.server");
    const image = kept[0]?.image ?? (await keepFile("photo", data.image));
    await sql`update cryptid_photos set shown = true, image = ${image}, thumb = ${data.thumb} where specimen_id = ${data.id} and user_id = ${context.userId}`;
    return { shown: true };
  });

export type CaseSlab = { specimenId: string; kind: string; grade: number; label: string; thumb: string };

/** A friend's display case (or yours, with no friendId): their graded photos, in their slab look. */
export const displayCase = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { friendId?: unknown } | null)?.friendId ?? "");
    return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : "";
  })
  .handler(async ({ context, data: friendId }): Promise<{ look: SlabLook; slabs: CaseSlab[] }> => {
    const sql = await openSql();
    const who = friendId || context.userId;
    if (friendId) {
      const ok = await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${context.userId} and friend_id = ${friendId}`;
      if (!ok[0]) throw new Error("Unknown friend");
    }
    const w = await sql<{ slab_look: string | null }>`select slab_look from hunt_wallet where user_id = ${who}`;
    const rows = await sql<{ specimen_id: string; kind: string; grade: number; thumb: string }>`
      select specimen_id, kind, grade, thumb from cryptid_photos
      where user_id = ${who} and shown and grade is not null and grading_until <= now() and sold_at is null
      order by grade desc, filed_at desc limit 24
    `;
    const look = w[0]?.slab_look;
    return {
      look: (look && look in SLAB_LOOKS ? look : "red") as SlabLook,
      slabs: rows.map((r) => ({ specimenId: r.specimen_id, kind: r.kind, grade: Number(r.grade), label: gradeText(Number(r.grade)), thumb: r.thumb ?? "" })),
    };
  });

// --- Money history (yours), and the admin view

export type LedgerLine = { at: number; amount: number; film: number; reason: string; ref: string | null };

async function ledgerFor(sql: Sql, userId: string, limit: number): Promise<LedgerLine[]> {
  const rows = await sql<{ at: unknown; amount: number; film: number; reason: string; ref: string | null }>`
    select at, amount, film, reason, ref from hunt_ledger where user_id = ${userId} order by at desc limit ${limit}
  `;
  return rows.map((r) => ({ at: ms(r.at) ?? 0, amount: Number(r.amount), film: Number(r.film), reason: r.reason, ref: r.ref }));
}

/** Your last 40 money moves. */
export const myLedger = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => ledgerFor(await openSql(), context.userId, 40));

/** Admins: the emails in the server setting ADMIN_EMAILS (comma-separated). */
async function isAdmin(sql: Sql, userId: string) {
  const { env } = await import("@/lib/env.server");
  const list = (env("ADMIN_EMAILS") ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!list.length) return false;
  const rows = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
  return list.includes(String(rows[0]?.email ?? "").toLowerCase());
}

export type EconomyReport = {
  admin: boolean;
  cash?: number;
  film?: number;
  wallets?: number;
  /** Money made and spent, the last 7 days, by kind. */
  week?: { reason: string; amount: number; n: number }[];
  /** Who made the most, the last 7 days. */
  earners?: { email: string; name: string; earned: number; cash: number }[];
  /** Players who hit the speed limits this week. */
  blocked?: { email: string; action: string; tries: number }[];
};

/** The economy at a glance (admins only; everyone else gets { admin: false }). */
export const economyReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<EconomyReport> => {
    const sql = await openSql();
    if (!(await isAdmin(sql, context.userId))) return { admin: false };
    const week = new Date(Date.now() - 7 * 86_400_000);
    const [tot, byReason, earners, blocked] = await Promise.all([
      sql<{ cash: number; film: number; n: number }>`select coalesce(sum(cash), 0)::int as cash, coalesce(sum(film), 0)::int as film, count(*)::int as n from hunt_wallet`,
      sql<{ reason: string; amount: number; n: number }>`
        select reason, coalesce(sum(amount), 0)::int as amount, count(*)::int as n from hunt_ledger where at > ${week} group by reason order by 2 desc
      `,
      sql<{ email: string; name: string; earned: number; cash: number }>`
        select u.email, u.name, sum(l.amount)::int as earned, coalesce(w.cash, 0)::int as cash
        from hunt_ledger l join "user" u on u.id = l.user_id left join hunt_wallet w on w.user_id = l.user_id
        where l.at > ${week} and l.amount > 0
        group by u.email, u.name, w.cash order by earned desc limit 15
      `,
      sql<{ email: string; action: string; tries: number }>`
        select u.email, r.action, sum(r.blocked)::int as tries
        from hunt_rate r join "user" u on u.id = r.user_id
        where r.blocked > 0 group by u.email, r.action order by tries desc limit 20
      `,
    ]);
    return {
      admin: true,
      cash: Number(tot[0]?.cash ?? 0),
      film: Number(tot[0]?.film ?? 0),
      wallets: Number(tot[0]?.n ?? 0),
      week: byReason.map((r) => ({ reason: r.reason, amount: Number(r.amount), n: Number(r.n) })),
      earners: earners.map((r) => ({ email: r.email, name: r.name, earned: Number(r.earned), cash: Number(r.cash) })),
      blocked: blocked.map((r) => ({ email: r.email, action: r.action, tries: Number(r.tries) })),
    };
  });

/** Admins: one player's money history, by email. */
export const adminLedger = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => String((input as { email?: unknown } | null)?.email ?? "").trim().toLowerCase().slice(0, 200))
  .handler(async ({ context, data: email }): Promise<{ cash: number; film: number; lines: LedgerLine[] }> => {
    const sql = await openSql();
    if (!(await isAdmin(sql, context.userId))) throw new Error("Admins only.");
    const u = await sql<{ id: string }>`select id from "user" where lower(email) = ${email}`;
    if (!u[0]) throw new Error("No player with that email.");
    const w = await walletRow(sql, u[0].id);
    return { cash: w.cash, film: w.film, lines: await ledgerFor(sql, u[0].id, 200) };
  });

/** This week's wanted posters (the Bureau's, and your paper's for your state), and which have paid you. */
export const wantedPosters = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const st = String((input as { state?: unknown } | null)?.state ?? "");
    return STATE_RE.test(st) ? st : "";
  })
  .handler(async ({ context, data: state }): Promise<{ week: number; posters: (Bounty & { paid: boolean })[] }> => {
    const sql = await openSql();
    const week = bountyWeek();
    const posters = bountiesFor(week, state);
    const paid = await sql<{ bounty_id: string }>`select bounty_id from bounty_claims where user_id = ${context.userId} and bounty_id = any(${posters.map((b) => b.id)})`;
    return { week, posters: posters.map((b) => ({ ...b, paid: paid.some((p) => p.bounty_id === b.id) })) };
  });

// --- Case files

/** Close a case: the server checks the sighting, a clear photo of yours, and a specimen jar (tracks and trail cam footage are the phone's). */
export const closeCase = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { kind?: unknown; lab?: unknown };
    const kind = String(row.kind ?? "");
    const c = creatureById.get(kind);
    if (!c || c.sacred) throw new Error("No case file for that one.");
    // The test app's lab catches count there (to try it out).
    return { kind, lab: row.lab === true };
  })
  .handler(async ({ context, data: { kind, lab } }): Promise<{ closed: boolean }> => {
    const sql = await openSql();
    const [caught, photo, jar] = await Promise.all([
      sql<{ ok: boolean }>`select true as ok from cryptid_specimens where user_id = ${context.userId} and kind = ${kind} and (${lab} or not test) limit 1`,
      sql<{ ok: boolean }>`
        select true as ok from cryptid_photos c join cryptid_specimens s on s.id = c.specimen_id
        where s.user_id = ${context.userId} and c.kind = ${kind} and c.clear limit 1
      `,
      sql<{ ok: boolean }>`select true as ok from cryptid_relics where user_id = ${context.userId} and (kind = ${kind} or (${lab} and kind = ${`lab:${kind}`})) and found > 0 limit 1`,
    ]);
    if (!caught[0]) throw new Error("You need a sighting of your own.");
    if (!photo[0]) throw new Error("You need a clear photo of your own (open it once so it's on file).");
    if (!jar[0]) throw new Error("You need a specimen jar of it.");
    await sql`insert into case_files (user_id, kind) values (${context.userId}, ${kind}) on conflict do nothing`;
    return { closed: true };
  });

/** Closed cases (yours, or a friend's for their display case). */
export const closedCases = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { friendId?: unknown } | null)?.friendId ?? "");
    return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : "";
  })
  .handler(async ({ context, data: friendId }): Promise<{ kind: string; at: number }[]> => {
    const sql = await openSql();
    const who = friendId || context.userId;
    if (friendId) {
      const ok = await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${context.userId} and friend_id = ${friendId}`;
      if (!ok[0]) throw new Error("Unknown friend");
    }
    const rows = await sql<{ kind: string; closed_at: unknown }>`select kind, closed_at from case_files where user_id = ${who} order by closed_at desc`;
    return rows.map((r) => ({ kind: r.kind, at: ms(r.closed_at) ?? 0 }));
  });

// --- Field stations

export const setStation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const st = String((input as { station?: unknown } | null)?.station ?? "");
    if (!(st in STATIONS)) throw new Error("Unknown station");
    return st as StationLook;
  })
  .handler(async ({ context, data: st }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "look");
    const w = await walletFor(sql, context.userId);
    if (!w.stations.includes(st)) throw new Error("Buy that one first.");
    await sql`update hunt_wallet set station = ${st} where user_id = ${context.userId}`;
    return walletFor(sql, context.userId);
  });

export type Station = {
  name: string;
  look: StationLook;
  cred: number;
  trophies: { catches: number; kinds: number; legends: number; groups: number; cases: number; bestGrade: number | null; recordings: number };
};

/** A field station: yours (no friendId) or a friend's. */
export const fieldStation = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { friendId?: unknown } | null)?.friendId ?? "");
    return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : "";
  })
  .handler(async ({ context, data: friendId }): Promise<Station> => {
    const sql = await openSql();
    const who = friendId || context.userId;
    if (friendId) {
      const ok = await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${context.userId} and friend_id = ${friendId}`;
      if (!ok[0]) throw new Error("Unknown friend");
    }
    const [w, catches, cases, best, recs] = await Promise.all([
      sql<{ station: string | null; cred: number }>`select station, cred from hunt_wallet where user_id = ${who}`,
      sql<{ kind: string; form: string }>`select kind, form from cryptid_specimens where user_id = ${who} and not test`,
      sql<{ n: number }>`select count(*)::int as n from case_files where user_id = ${who}`,
      sql<{ g: number | null }>`select max(grade) as g from cryptid_photos where user_id = ${who} and grade > 0 and grading_until <= now()`,
      sql<{ n: number }>`select count(*)::int as n from hunt_recordings where user_id = ${who} and kind is not null`,
    ]);
    const st = w[0]?.station;
    const kinds = new Set(catches.map((c) => c.kind));
    return {
      name: await nameOf(sql, who),
      look: (st && st in STATIONS ? st : "tent") as StationLook,
      cred: Number(w[0]?.cred ?? 50),
      trophies: {
        catches: catches.length,
        kinds: kinds.size,
        legends: [...kinds].filter((k) => creatureById.get(k)?.tier === "legendary").length,
        groups: catches.filter((c) => c.form === "group").length,
        cases: Number(cases[0]?.n ?? 0),
        bestGrade: best[0]?.g == null ? null : Number(best[0].g),
        recordings: Number(recs[0]?.n ?? 0),
      },
    };
  });

// --- Market goods (pet coats and accessories): sell back, or list for friends

/** How many of an item you could part with (not counting what your pets are wearing). */
async function spare(sql: Sql, userId: string, item: string) {
  const [have, pets] = await Promise.all([
    sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = ${item}`,
    sql<{ coat: string; accessory: string }>`select coat, accessory from hunt_pets where user_id = ${userId}`,
  ]);
  return Number(have[0]?.n ?? 0) - wearing(pets, item);
}

const parseGood = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const item = String(row.item ?? "");
  if (!STYLE_RE.test(item) || !styleByItem.has(item)) throw new Error("Unknown item");
  return { item, price: row.price == null ? 0 : parsePrice(row.price) };
};

/** Sell a coat or accessory back to the market (85% of today's price). */
export const sellItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseGood)
  .handler(async ({ context, data }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "sell");
    if ((await spare(sql, context.userId, data.item)) < 1) throw new Error("A pet's wearing it: take it off first.");
    const pay = (await walletFor(sql, context.userId)).sellPrices[data.item] ?? 1;
    const rows = await sql<{ cash: number }>`
      with gone as (
        update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${data.item} and n > 0 returning n
      ), paid as (
        update hunt_wallet set cash = cash + ${pay} where user_id = ${context.userId} and exists (select 1 from gone) returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${pay}, 'item-sell', ${data.item} from gone
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error("You don't have one.");
    return walletFor(sql, context.userId);
  });

/** List a coat or accessory for your friends at your price (it's held until it sells or you take it down). */
export const listItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseGood)
  .handler(async ({ context, data }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "list");
    if (!data.price) throw new Error("Pick a price from $1.");
    if ((await spare(sql, context.userId, data.item)) < 1) throw new Error("A pet's wearing it: take it off first.");
    await walletRow(sql, context.userId);
    const rows = await sql<{ id: string }>`
      with held as (
        update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${data.item} and n > 0 returning n
      )
      insert into market_listings (id, seller_id, what, price, info)
      select ${`ml-${crypto.randomUUID()}`}, ${context.userId}, 'item', ${data.price}, ${JSON.stringify({ item: data.item })}::jsonb from held
      returning id
    `;
    if (!rows[0]) throw new Error("You don't have one.");
    return walletFor(sql, context.userId);
  });

/** Put a pet up for your friends (its coat and accessory come off: they stay yours). */
export const listPet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!/^pt-[0-9a-f-]{36}$/.test(id)) throw new Error("Unknown pet");
    return { id, price: parsePrice(row.price) };
  })
  .handler(async ({ context, data }): Promise<{ id: string }> => {
    const sql = await openSql();
    await guard(sql, context.userId, "list");
    await walletRow(sql, context.userId);
    const rows = await sql<{ species: string; breed: string | null; name: string; xp: number; variant: string | null }>`
      update hunt_pets set listed = true, active = false, coat = 'natural', accessory = 'none'
      where id = ${data.id} and user_id = ${context.userId} and not listed
      returning species, breed, name, xp, variant
    `;
    const p = rows[0];
    if (!p || !PETS[p.species as keyof typeof PETS]) throw new Error("That pet can't be listed right now.");
    const id = `ml-${crypto.randomUUID()}`;
    await sql`
      insert into market_listings (id, seller_id, what, price, info)
      values (${id}, ${context.userId}, 'pet', ${data.price}, ${JSON.stringify({ petId: data.id, species: p.species, breed: p.breed, name: p.name, xp: Number(p.xp), variant: p.variant ?? null })}::jsonb)
    `;
    return { id };
  });

// --- The Exchange (exchange.ts): sell gear and food from your bag at the market price, right now.

const GOOD_RE = /^(gear|ing|spec|bait):[\p{L}\p{N} &'.,()-]{1,60}$/u;
const CRAFTED_KINDS = ["lens", "radar", "rig"];

export type GoodsSale = { wallet: Wallet; paid: number; each: number; n: number };
/** What you've sold, per item, today and yesterday (for each item's daily limit). */
export type Sales = { today: Record<string, number>; yesterday: Record<string, number> };

async function salesOf(sql: Sql, userId: string): Promise<Sales> {
  const day = marketDay();
  const rows = await sql<{ day: number; item: string; n: number }>`select day, item, n from hunt_sales where user_id = ${userId} and day >= ${day - 1}`;
  const out: Sales = { today: {}, yesterday: {} };
  for (const r of rows) (Number(r.day) === day ? out.today : out.yesterday)[r.item] = Number(r.n);
  return out;
}

export const mySales = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Sales> => salesOf(await openSql(), context.userId));

/**
 * Sell n of an item at the market price, within its daily limit (saleLimit). Over the limit, the
 * error starts "FBRO:" (the Federal Bureau of Resale Oversight) and the phone shows its notice.
 * `take` takes the things (from the bag) in the same statement, or is null (built on the phone).
 */
async function sellAt(sql: Sql, userId: string, item: string, n: number, fromBag: boolean): Promise<GoodsSale> {
  const { applyServerDemand, addDemand } = await import("@/lib/stocks");
  await applyServerDemand(sql);
  const { sellValue, goodOf, saleLimit, CRAFTED_WEIGHT } = await import("@/lib/exchange");
  const each = sellValue(item);
  if (each == null) throw new Error("The Exchange doesn't trade that.");
  await guard(sql, userId, "goods");
  await walletRow(sql, userId);
  const sold = await salesOf(sql, userId);
  const limit = saleLimit(item, sold.yesterday[item] ?? 0);
  const today = sold.today[item] ?? 0;
  if (today + n > limit) throw new Error(`FBRO:${JSON.stringify({ item, limit, sold: today })}`);
  const paid = each * n;
  const day = marketDay();
  const rows = fromBag
    ? await sql<{ cash: number }>`
        with gone as (
          update cryptid_bag set n = n - ${n} where user_id = ${userId} and item = ${item} and n >= ${n} returning n
        ), counted as (
          insert into hunt_sales (user_id, day, item, n) select ${userId}, ${day}, ${item}, ${n} from gone
          on conflict (user_id, day, item) do update set n = hunt_sales.n + excluded.n returning n
        ), paid as (
          update hunt_wallet set cash = cash + ${paid} where user_id = ${userId} and exists (select 1 from gone) returning cash
        ), led as (
          insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${userId}, ${paid}, 'goods-sell', ${`${item} x${n}`} from gone
        )
        select cash from paid
      `
    : await sql<{ cash: number }>`
        with counted as (
          insert into hunt_sales (user_id, day, item, n) values (${userId}, ${day}, ${item}, ${n})
          on conflict (user_id, day, item) do update set n = hunt_sales.n + excluded.n returning n
        ), paid as (
          update hunt_wallet set cash = cash + ${paid} where user_id = ${userId} and exists (select 1 from counted) returning cash
        ), led as (
          insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${userId}, ${paid}, 'goods-sell', ${`${item} x${n}`} from counted
        )
        select cash from paid
      `;
  if (!rows[0]) throw new Error(n > 1 ? `You don't have ${n} of those.` : "You don't have one.");
  // The market notices: things built at home count extra toward tomorrow's price.
  await addDemand(sql, userId, goodOf(item)!.sym, -n * (item.startsWith("craft:") ? CRAFTED_WEIGHT : 1));
  return { wallet: await walletFor(sql, userId), paid, each, n };
}

export const sellGoods = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const item = String(row.item ?? "");
    const n = Math.floor(Number(row.n ?? 1));
    if (!GOOD_RE.test(item)) throw new Error("Unknown item");
    if (!(n >= 1 && n <= 50)) throw new Error("Sell 1 to 50 at a time.");
    return { item, n };
  })
  .handler(async ({ context, data }): Promise<GoodsSale> => sellAt(await openSql(), context.userId, data.item, data.n, true));

/**
 * Sell something you built on the phone (a lens, a radar, a ready trail cam rig). The phone takes
 * it out of your kit; the server can't see it, so the daily limit is what keeps it honest.
 */
export const sellCrafted = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const kind = String((input as { kind?: unknown })?.kind ?? "");
    if (!CRAFTED_KINDS.includes(kind)) throw new Error("Unknown item");
    return { kind };
  })
  .handler(async ({ context, data }): Promise<GoodsSale> => sellAt(await openSql(), context.userId, `craft:${data.kind}`, 1, false));

// --- Murkari (hollow-games/murkari.tsx): list what you make or find at your price; townsfolk buy
// it or make offers within hours (squatch-market.ts). Selling now at today's price is sellGoods.

/** What Murkari lists: bag food and gear (GOOD_RE), and pet coats and accessories. */
const murkariItem = (item: string) => GOOD_RE.test(item) || (STYLE_RE.test(item) && styleByItem.has(item));

export const listGoods = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const item = String(row.item ?? "");
    if (!murkariItem(item)) throw new Error("Murkari doesn't list that.");
    const n = Math.floor(Number(row.n ?? 1));
    if (!(n >= 1 && n <= 50)) throw new Error("List 1 to 50 at a time.");
    const price = Math.round(Number(row.price));
    if (!(price >= 1 && price <= 100_000)) throw new Error("Pick a price from $1.");
    return { item, n, price };
  })
  .handler(async ({ context, data }): Promise<Wallet> => {
    const sql = await openSql();
    await guard(sql, context.userId, "list");
    if (STYLE_RE.test(data.item) && (await spare(sql, context.userId, data.item)) < data.n) throw new Error("A pet's wearing it: take it off first.");
    await walletRow(sql, context.userId);
    const rows = await sql<{ id: string }>`
      with held as (
        update cryptid_bag set n = n - ${data.n} where user_id = ${context.userId} and item = ${data.item} and n >= ${data.n} returning n
      )
      insert into market_listings (id, seller_id, what, price, info)
      select ${`ml-${crypto.randomUUID()}`}, ${context.userId}, 'item', ${data.price}, ${JSON.stringify({ item: data.item, qty: data.n, murkari: true })}::jsonb from held
      returning id
    `;
    if (!rows[0]) throw new Error(data.n > 1 ? `You don't have ${data.n} of those.` : "You don't have one.");
    await sql`delete from cryptid_bag where user_id = ${context.userId} and item = ${data.item} and n <= 0`;
    return walletFor(sql, context.userId);
  });

export type MurkariListing = Listing & { offers: { id: string; name: string; emoji: string; price: number; expires: number }[]; fair: number };

/** Your Murkari listings (open ones with the town's offers, and what sold this week), after the town's had a look. */
export const murkariBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ open: MurkariListing[]; sold: Listing[] }> => {
    const sql = await openSql();
    const { stirMarket, offersOn, fairValue } = await import("@/lib/squatch-market");
    await stirMarket(sql);
    const rows = await sql<Record<string, unknown>>`
      select * from market_listings where seller_id = ${context.userId} and what = 'item' and closed_at is null
        and (sold_at is null or sold_at > now() - interval '7 days')
      order by created_at desc limit 80
    `;
    const open = rows.filter((r) => !r.sold_at);
    const offers = await offersOn(sql, open.map((r) => String(r.id)));
    const sold = rows.filter((r) => r.sold_at).map((r) => ({ ...toListing(r, "You"), soldTo: r.buyer_npc ? npcName(String(r.buyer_npc)) : "a hunter", soldAt: ms(r.sold_at) ?? 0 }));
    return {
      open: await Promise.all(open.map(async (r) => { const l = toListing(r, "You"); return { ...l, offers: offers.get(l.id) ?? [], fair: await fairValue(l) }; })),
      sold,
    };
  });

/** The speed limit for stock trades (stocks.ts). */
export async function guardTrade(sql: Sql, userId: string) {
  await guard(sql, userId, "trade");
}

// --- Gear insurance (insurance.ts)

async function forecastDays(lat: number, lon: number) {
  const { kindOfCode } = await import("@/lib/weather-ahead");
  const url = new URL(process.env.OPEN_METEO_URL || "https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", lat.toFixed(1));
  url.searchParams.set("longitude", lon.toFixed(1));
  url.searchParams.set("daily", "weather_code");
  url.searchParams.set("forecast_days", "4");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const json = (await res.json()) as { daily?: { weather_code?: (number | null)[] } };
    return (json.daily?.weather_code ?? []).filter((c): c is number => typeof c === "number").map(kindOfCode);
  } catch {
    return [];
  }
}

const where = (input: unknown) => {
  const row = (input ?? {}) as { lat?: unknown; lon?: unknown };
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : { lat: 39.8, lon: -98.6 };
};

/** Your policy, and what a week would cost now (by the forecast where you are). */
export const insuranceQuote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(where)
  .handler(async ({ data, context }) => {
    const sql = await openSql();
    const { premiumFor } = await import("@/lib/insurance");
    const days = await forecastDays(data.lat, data.lon);
    const row = (await sql<{ until: unknown; claims: number; premium: number }>`select until, claims, premium from hunt_insurance where user_id = ${context.userId}`)[0];
    return { premium: premiumFor(days), forecast: days, policy: row ? { until: ms(row.until) ?? 0, claims: Number(row.claims), premium: Number(row.premium) } : null };
  });

/** Buy (or renew) a week's policy at today's premium. */
export const buyInsurance = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(where)
  .handler(async ({ data, context }) => {
    const sql = await openSql();
    const { premiumFor, POLICY_DAYS, CLAIMS } = await import("@/lib/insurance");
    const premium = premiumFor(await forecastDays(data.lat, data.lon));
    const live = (await sql<{ until: unknown; claims: number }>`select until, claims from hunt_insurance where user_id = ${context.userId}`)[0];
    if (live && (ms(live.until) ?? 0) > Date.now() && Number(live.claims) < CLAIMS) throw new Error("You're already covered. Renew when this policy runs out or its claims are used up.");
    const paid = await sql<{ cash: number }>`
      with paid as (update hunt_wallet set cash = cash - ${premium} where user_id = ${context.userId} and cash >= ${premium} returning cash),
      led as (insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${-premium}, 'insurance', ${String(POLICY_DAYS)} from paid)
      select cash from paid
    `;
    if (!paid[0]) throw new Error("Not enough Bounty Bucks for the premium.");
    const until = new Date(Date.now() + POLICY_DAYS * 86_400_000).toISOString();
    await sql`
      insert into hunt_insurance (user_id, until, claims, premium) values (${context.userId}, ${until}, 0, ${premium})
      on conflict (user_id) do update set until = excluded.until, claims = 0, premium = excluded.premium
    `;
    return { premium, cash: Number(paid[0].cash), policy: { until: Date.parse(until), claims: 0, premium } };
  });

/** Hoaxes you've sold in the last couple of hours that nobody caught (Critter argues about them). */
/** Where a hoax of yours surfaced: who bought it, or that it's listed on Squatchslist. */
export type HoaxOut = { id: string; kind: string; at: number; where: "bureau" | "paper" | "poster" | "squatchslist" | "sold"; clear: boolean; caught: number | null };

/**
 * Your staged photos out in the world in the last day (Critter argues about each one, critter.ts
 * hoaxDebate): from when it first went public (sold to a buyer, or listed on Squatchslist), and when
 * somebody caught it, if they did.
 */
export const myHoaxBuzz = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<HoaxOut[]> => {
    const sql = await openSql();
    const rows = await sql<{ specimen_id: string; kind: string; clear: boolean; sold_at: unknown; sold_to: string | null; sold_for: number | null; listed_at: unknown; caught_at: unknown }>`
      select c.specimen_id, c.kind, c.clear, c.sold_at, c.sold_to, c.sold_for,
        (select min(l.created_at) from market_listings l where l.specimen_id = c.specimen_id) as listed_at,
        (select max(g.at) from hunt_ledger g where g.reason = 'hoax-caught' and g.ref = c.specimen_id) as caught_at
      from cryptid_photos c
      where c.hoax and c.hoaxer = ${context.userId}
        and (c.sold_at > now() - interval '1 day'
          or exists (select 1 from market_listings l where l.specimen_id = c.specimen_id and l.created_at > now() - interval '1 day'))
      order by coalesce(c.sold_at, now()) desc limit 20
    `;
    const out: HoaxOut[] = [];
    for (const r of rows) {
      const listed = ms(r.listed_at);
      const sold = ms(r.sold_at);
      const caught = ms(r.caught_at);
      // Caught at the counter before it ever went out: nothing to argue about (it never went public).
      if (!listed && caught && sold && Math.abs(caught - sold) < 60_000) continue;
      const to = (r.sold_to ?? "").toLowerCase();
      const where: HoaxOut["where"] = listed && (!sold || listed <= sold) ? "squatchslist" : to.includes("poster") ? "poster" : to.includes("bureau") ? "bureau" : to ? "paper" : "sold";
      const at = Math.min(...[listed, sold].filter((x): x is number => x != null));
      if (!Number.isFinite(at)) continue;
      out.push({ id: r.specimen_id, kind: r.kind, at, where, clear: Boolean(r.clear), caught: caught ?? null });
    }
    return out.slice(0, 5);
  });

/** Your latest staged photo (your parrot won't stop repeating it). */
export const myLastHoax = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await openSql();
    const rows = await sql<{ kind: string }>`select kind from cryptid_photos where user_id = ${context.userId} and hoax order by filed_at desc limit 1`;
    return rows[0]?.kind ?? null;
  });

/** Development only (browser tests): give yourself Bounty Bucks. */
/** For browser tests in development: set a piece of kit's model (seasons back) and uses. */
export const devKitLife = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { kind: string; back?: number; uses?: number }) => d)
  .handler(async ({ data, context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const { seasonOf } = await import("@/lib/kit-life");
    await sql`update kit_life set model = ${seasonOf() - Math.floor(data.back ?? 0)}, uses = coalesce(${data.uses ?? null}::int, uses) where user_id = ${context.userId} and kind = ${data.kind}`;
    return walletFor(sql, context.userId);
  });

export const devCash = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: { cash: number; film?: number }) => d)
  .handler(async ({ data, context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await walletFor(sql, context.userId);
    await sql`update hunt_wallet set cash = cash + ${Math.floor(data.cash)}, film = film + ${Math.floor(data.film ?? 0)} where user_id = ${context.userId}`;
    return walletFor(sql, context.userId);
  });

// --- Mail order: the station's computer and the catalog. Paid now; on your porch the next morning
// (8 AM Eastern, at least six hours on); handed over the next time you're home (myMail).

export type MailLine = { id: string; item: string; brand: BrandId | null; price: number; shop: string; arrives: number };
/** The catalog's own "only by mail" line: last week's weekend collab, one each. */
export async function catalogCollab(day = marketDay()) {
  const { dropOf, weekOf } = await import("@/lib/brand-events");
  return dropOf(weekOf(day) - 1);
}
function nextMorning(now: number) {
  const hourET = (t: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(t)));
  let t = Math.ceil((now + 6 * 3_600_000) / 3_600_000) * 3_600_000;
  for (let i = 0; i < 48 && hourET(t) !== 8; i++) t += 3_600_000;
  return t;
}

export const mailOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const item = String(row.item ?? "");
    const brand = row.brand == null || row.brand === "plain" ? null : String(row.brand);
    const shop = String(row.shop ?? "");
    const gear = GEAR_RE.exec(item)?.[1];
    if (!KIT_RE.test(item) && !(gear && GEAR_KINDS.includes(gear as GearKind))) throw new Error("That's not in the catalog.");
    if (!["ridgeway", "cheapskate", "pro", "catalog"].includes(shop)) throw new Error("That's not in the catalog.");
    return { item, brand, shop };
  })
  .handler(async ({ context, data }): Promise<{ wallet: Wallet; mail: MailLine[] }> => {
    const { brandById, SHOPS, isBrand } = await import("@/lib/brands");
    const sql = await openSql();
    await guard(sql, context.userId, "buy");
    const kit = data.item.startsWith("kit:");
    const kind = data.item.slice(kit ? 4 : 5);
    const collab = await catalogCollab();
    if (data.brand) {
      if (!isBrand(data.brand) || !brandById.get(data.brand)!.makes.includes(kind as never)) throw new Error("They don't make that.");
      const carried = data.shop === "catalog" ? data.brand === "abominable" || data.brand === collab.id : SHOPS.find((s) => s.id === data.shop)?.brands.includes(data.brand);
      if (!carried) throw new Error("That shop doesn't carry that.");
      if (data.shop === "catalog" && data.brand === collab.id) {
        const had = await sql<{ n: number }>`select 1 as n from hunt_mail where user_id = ${context.userId} and brand = ${data.brand} and item = ${data.item} and created_at > now() - interval '7 days'`;
        if (had[0]) throw new Error("One each: you've ordered yours.");
      }
    } else if (data.shop !== "ridgeway" && data.shop !== "catalog") throw new Error("That shop doesn't carry plain gear.");
    const before = await walletFor(sql, context.userId);
    const price = data.brand ? before.brandPrices?.[`${data.item}|${data.brand}`] : before.prices[data.item];
    if (!price) throw new Error("That's not in the catalog today.");
    const id = `mail-${crypto.randomUUID()}`;
    const rows = await sql<{ cash: number }>`
      with paid as (
        update hunt_wallet set cash = cash - ${price} where user_id = ${context.userId} and cash >= ${price} returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, ${-price}, 'buy', ${`mail|${data.item}|${data.brand ?? "plain"}`} from paid
      ), sent as (
        insert into hunt_mail (id, user_id, item, brand, price, shop, arrives_at) select ${id}, ${context.userId}, ${data.item}, ${data.brand}, ${price}, ${data.shop}, ${new Date(nextMorning(Date.now()))} from paid
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error("Not enough Bounty Bucks for that.");
    return { wallet: await walletFor(sql, context.userId), mail: await waitingMail(sql, context.userId) };
  });

async function waitingMail(sql: Sql, userId: string): Promise<MailLine[]> {
  const rows = await sql<{ id: string; item: string; brand: string | null; price: number; shop: string; arrives_at: unknown }>`select id, item, brand, price, shop, arrives_at from hunt_mail where user_id = ${userId} and delivered_at is null order by arrives_at`;
  return rows.map((r) => ({ id: r.id, item: r.item, brand: (r.brand as BrandId | null) ?? null, price: Number(r.price), shop: r.shop, arrives: new Date(r.arrives_at as string).getTime() }));
}

/** What's in the mail, and anything that's arrived handed over: bag gear if there's room (else it waits), kit swapped in (yours to your spares). */
export const myMail = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ wallet: Wallet; mail: MailLine[]; came: string[]; waiting: string[] }> => {
    const { brandById } = await import("@/lib/brands");
    const { spareItem } = await import("@/lib/brand-events");
    const sql = await openSql();
    const due = (await waitingMail(sql, context.userId)).filter((m) => m.arrives <= Date.now());
    const came: string[] = [];
    const waiting: string[] = [];
    const cap = await gearCapFor(sql, context.userId, true);
    for (const m of due) {
      const kit = m.item.startsWith("kit:");
      const kind = m.item.slice(kit ? 4 : 5);
      const name = `${m.brand ? `${brandById.get(m.brand)?.name ?? ""} ` : ""}${kit ? KIT[kind as KitKind].name : GEAR_NAMES[kind as GearKind]}`.trim();
      if (!kit) {
        const have = Number((await sql<{ n: number }>`select n from cryptid_bag where user_id = ${context.userId} and item = ${m.item}`)[0]?.n ?? 0);
        if (have >= cap) {
          waiting.push(name);
          continue;
        }
      }
      const mark = await sql`update hunt_mail set delivered_at = now() where id = ${m.id} and delivered_at is null returning id`;
      if (!mark[0]) continue;
      if (kit) {
        const had = Boolean((await sql<{ n: number }>`select n from cryptid_bag where user_id = ${context.userId} and item = ${m.item} and n > 0`)[0]);
        if (had) {
          const old = (Object.keys((await labelsOf(sql, context.userId))[kind as KitKind] ?? {})[0] as BrandId | undefined) ?? null;
          await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${spareItem(kind as KitKind, old)}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
        } else await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${m.item}, 1) on conflict (user_id, item) do update set n = 1`;
        await addLabel(sql, context.userId, kind, m.brand, true);
        await freshKit(sql, context.userId, kind, m.brand);
      } else {
        await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${m.item}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
        await addLabel(sql, context.userId, kind, m.brand, false);
      }
      came.push(name);
    }
    return { wallet: await walletFor(sql, context.userId), mail: await waitingMail(sql, context.userId), came, waiting };
  });

/** Dev and tests: everything in your mail arrives now. */
export const devMailNow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`update hunt_mail set arrives_at = now() - interval '1 minute' where user_id = ${context.userId} and delivered_at is null`;
    return { ok: true };
  });
