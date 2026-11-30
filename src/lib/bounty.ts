/**
 * Cryptid Hunt money and film, on the server (prices and rules: photo-market.ts).
 * Every change of cash or film is one SQL statement (so it can't half happen) and
 * goes in the ledger. The hidden photo quality never leaves the server.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { creatureById } from "@/lib/cryptids";
import {
  bureauPrice,
  COUPON_EVERY_MS,
  filmBuyback,
  filmHistory,
  filmPrice,
  marketDay,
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
  COUNTER_BRANDS,
  COUNTER_FEE,
  COUNTER_FEET,
  COUNTER_MAX,
  gradeFrom,
  gradeText,
  type KitKind,
  type Price,
  type ShotFacts,
} from "@/lib/photo-market";
import { GEAR_KINDS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function openSql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

const SPEC_RE = /^cs-[0-9a-f-]{36}$/;
const STATE_RE = /^[A-Z]{2}$/;
const ledgerId = () => `hl-${crypto.randomUUID()}`;
const ms = (v: unknown) => (v == null ? null : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());

export type Wallet = {
  cash: number;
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
  /** Today's store prices: kit and bag gear. */
  prices: Record<string, number>;
};

/** Your wallet, made with the starting film the first time. */
async function walletRow(sql: Sql, userId: string) {
  await sql`
    insert into hunt_wallet (user_id, cash, film) values (${userId}, 0, ${START_ROLLS * ROLL})
    on conflict (user_id) do nothing
  `;
  const rows = await sql<{ cash: number; film: number; coupon_at: unknown }>`
    select cash, film, coupon_at from hunt_wallet where user_id = ${userId}
  `;
  return { cash: Number(rows[0]?.cash ?? 0), film: Number(rows[0]?.film ?? 0), couponAt: ms(rows[0]?.coupon_at) };
}

async function walletFor(sql: Sql, userId: string): Promise<Wallet> {
  const w = await walletRow(sql, userId);
  const day = marketDay();
  const paper = await sql<{ at: unknown }>`
    select max(at) as at from hunt_ledger where user_id = ${userId} and reason = 'paper'
  `;
  const last = ms(paper[0]?.at);
  const bag = await sql<{ item: string; n: number }>`
    select item, n from cryptid_bag where user_id = ${userId} and (item like 'kit:%' or item like 'gear:%') and n > 0
  `;
  const { userLevel } = await import("@/lib/hunt");
  const { gearCap } = await import("@/lib/hunt-level");
  const level = await userLevel(sql, userId);
  const prices: Record<string, number> = {};
  for (const k of KIT_KINDS) prices[`kit:${k}`] = storePrice(KIT[k].price, k, day);
  for (const g of GEAR_KINDS) prices[`gear:${g}`] = storePrice(GEAR_PRICE[g] ?? 5, g, day);
  return {
    kit: bag.filter((b) => b.item.startsWith("kit:")).map((b) => b.item.slice(4) as KitKind),
    gear: Object.fromEntries(bag.filter((b) => b.item.startsWith("gear:")).map((b) => [b.item.slice(5), Number(b.n)])),
    gearCap: gearCap(level.level),
    prices,
    cash: w.cash,
    film: w.film,
    filmBuy: filmPrice(day),
    filmSell: filmBuyback(day),
    filmChart: filmHistory(day),
    paperAt: last && Date.now() - last < PAPER_EVERY_MS ? last + PAPER_EVERY_MS : 0,
    coupon: w.film === 0 && w.cash < filmPrice(day) && (!w.couponAt || Date.now() - w.couponAt >= COUPON_EVERY_MS),
  };
}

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
    await walletRow(sql, context.userId);
    const cost = filmPrice(marketDay()) * rolls;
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

type SpecRow = { kind: string; lat: number; caught_at: unknown; lon: number; traits: unknown; notable: unknown; test: boolean | null };

async function ownSpecimen(sql: Sql, userId: string, id: string) {
  const rows = await sql<SpecRow>`
    select kind, lat, lon, caught_at, traits, notable, coalesce(test, false) as test
    from cryptid_specimens where id = ${id} and user_id = ${userId}
  `;
  const row = rows[0];
  if (!row) throw new Error("That catch isn't yours.");
  const creature = creatureById.get(row.kind);
  if (!creature) throw new Error("Unknown creature");
  return { row, creature };
}

/** Keep a photo's hidden quality (once; the first filing stands). Shot facts only count right after the catch. */
async function file(sql: Sql, userId: string, id: string, shot: ShotFacts) {
  const { row, creature } = await ownSpecimen(sql, userId, id);
  const caught = ms(row.caught_at) ?? 0;
  const fresh = Date.now() - caught < 10 * 60_000;
  let facts: ShotFacts = fresh ? shot : { clear: shot.clear, clarity: null, framing: null, lens: false };
  if (fresh && shot.tripod) {
    const has = await sql<{ n: number }>`select n from cryptid_bag where user_id = ${userId} and item = 'kit:tripod' and n > 0`;
    facts = { ...facts, tripod: Boolean(has[0]) };
  }
  const quality = photoQuality(creature, facts, caught, Number(row.lon), Math.random);
  await sql`
    insert into cryptid_photos (specimen_id, user_id, kind, quality, clear)
    values (${id}, ${userId}, ${row.kind}, ${quality}, ${facts.clear})
    on conflict (specimen_id) do nothing
  `;
  return { row, creature };
}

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
    await file(await openSql(), context.userId, data.id, data.shot);
    return { ok: true as const };
  });

export type PhotoOffers = {
  /** Already sold: to whom and for how much. */
  sold: { to: string; amount: number; at: number } | null;
  bureau: Price | null;
  paper: Price | null;
  /** Why the paper won't take it (null: it will). */
  paperNote: string | null;
  /** Why nobody can buy it (a sacred figure). Lab catches (test app only) can be sold, to try it out. */
  notForSale: string | null;
  cash: number;
};

async function offersFor(sql: Sql, userId: string, id: string, clear: boolean, state: string): Promise<PhotoOffers & { clearKept: boolean }> {
  const { row, creature } = await file(sql, userId, id, { clear, clarity: null, framing: null, lens: false });
  const w = await walletFor(sql, userId);
  const kept = await sql<{ clear: boolean; sold_at: unknown; sold_to: string | null; sold_for: number | null; grade: number | null; grading_until: unknown; enhanced: number }>`
    select clear, sold_at, sold_to, sold_for, grade, grading_until, enhanced from cryptid_photos where specimen_id = ${id}
  `;
  const photo = kept[0]!;
  const base = { cash: w.cash, clearKept: photo.clear };
  if (photo.sold_at) return { ...base, sold: { to: photo.sold_to ?? "", amount: Number(photo.sold_for ?? 0), at: ms(photo.sold_at) ?? 0 }, bureau: null, paper: null, paperNote: null, notForSale: null };
  if (creature.sacred) return { ...base, sold: null, bureau: null, paper: null, paperNote: null, notForSale: "Photos of sacred figures aren't for sale." };
  const gradingUntil = ms(photo.grading_until);
  if (gradingUntil && gradingUntil > Date.now()) return { ...base, sold: null, bureau: null, paper: null, paperNote: null, notForSale: "It's at the Bureau being graded." };
  const grade = gradingUntil && photo.grade != null ? Number(photo.grade) : null;
  const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
  const traits = json<{ size?: string }>(row.traits) ?? {};
  const week = new Date(Date.now() - 7 * 86_400_000);
  const glut = await sql<{ n: number }>`
    select count(*)::int as n from cryptid_photos where kind = ${row.kind} and sold_at > ${week} and sold_to = 'The Bureau'
  `;
  const bureau = bureauPrice({ creature, clear: photo.clear, size: traits.size ?? "Average", notable: row.notable != null, grade, enhanced: Number(photo.enhanced) > 0 }, state, Number(glut[0]?.n ?? 0));
  const paperNote = !photo.clear ? "The paper only prints clear photos." : w.paperAt ? "The paper already bought a photo today." : null;
  return { ...base, sold: null, bureau, paper: paperNote ? null : paperPrice(bureau), paperNote, notForSale: null };
}

const parseOfferInput = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const id = String(row.id ?? "");
  if (!SPEC_RE.test(id)) throw new Error("Unknown catch");
  const state = String(row.state ?? "");
  return { id, clear: row.clear === true, state: STATE_RE.test(state) ? state : "", to: row.to === "paper" ? ("paper" as const) : ("bureau" as const), paper: String(row.paper ?? "").replace(/[^\p{L}\p{N} .'&-]/gu, "").slice(0, 60) };
};

/** What buyers will pay for a catch's photo today. */
export const photoOffers = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseOfferInput)
  .handler(async ({ context, data }): Promise<PhotoOffers> => {
    const { clearKept: _c, ...offers } = await offersFor(await openSql(), context.userId, data.id, data.clear, data.state);
    return offers;
  });

/** Sell a catch's photo (the creature stays in your guide). The price is worked out again here. */
export const sellPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseOfferInput)
  .handler(async ({ context, data }): Promise<{ amount: number; to: string; cash: number }> => {
    const sql = await openSql();
    const offers = await offersFor(sql, context.userId, data.id, data.clear, data.state);
    if (offers.sold) throw new Error("You already sold that photo.");
    if (offers.notForSale) throw new Error(offers.notForSale);
    const price = data.to === "paper" ? offers.paper : offers.bureau;
    if (!price) throw new Error(offers.paperNote ?? "Nobody's buying that.");
    const to = data.to === "paper" ? data.paper || "The local paper" : "The Bureau";
    const paperSince = new Date(Date.now() - PAPER_EVERY_MS);
    const paperGuard = data.to === "paper";
    const rows = await sql<{ cash: number }>`
      with sold as (
        update cryptid_photos set sold_at = now(), sold_to = ${to}, sold_for = ${price.amount}
        where specimen_id = ${data.id} and user_id = ${context.userId} and sold_at is null
          and (${!paperGuard} or not exists (
            select 1 from hunt_ledger where user_id = ${context.userId} and reason = 'paper' and at > ${paperSince}
          ))
        returning specimen_id
      ), paid as (
        update hunt_wallet set cash = cash + ${price.amount}
        where user_id = ${context.userId} and exists (select 1 from sold)
        returning cash
      ), led as (
        insert into hunt_ledger (id, user_id, amount, reason, ref)
        select ${ledgerId()}, ${context.userId}, ${price.amount}, ${data.to}, ${data.id} from sold
      )
      select cash from paid
    `;
    if (!rows[0]) throw new Error("That sale didn't go through. Try again.");
    return { amount: price.amount, to, cash: Number(rows[0].cash) };
  });

// --- The outfitters, and things breaking

const KIT_RE = /^kit:(tripod|telephoto|rain-cover|cam-housing)$/;
const GEAR_RE = /^gear:([a-z-]{3,20})$/;

/** Buy a piece of kit (one of each) or a piece of bag gear (up to what fits), at today's price. */
export const buyItem = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const item = String((input as { item?: unknown } | null)?.item ?? "");
    const gear = GEAR_RE.exec(item)?.[1];
    if (!KIT_RE.test(item) && !(gear && GEAR_KINDS.includes(gear as GearKind))) throw new Error("They don't sell that.");
    return item;
  })
  .handler(async ({ context, data: item }): Promise<Wallet> => {
    const sql = await openSql();
    const before = await walletFor(sql, context.userId);
    const price = before.prices[item];
    if (!price) throw new Error("They don't sell that.");
    const cap = item.startsWith("kit:") ? 1 : before.gearCap;
    const name = item.startsWith("kit:") ? KIT[item.slice(4) as KitKind].name : GEAR_NAMES[item.slice(5) as GearKind];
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
    return { item, why: String(row.why ?? "").slice(0, 160) };
  })
  .handler(async ({ context, data }): Promise<Wallet> => {
    const sql = await openSql();
    await sql`
      with gone as (
        update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${data.item} and n > 0 returning n
      )
      insert into hunt_ledger (id, user_id, amount, reason, ref) select ${ledgerId()}, ${context.userId}, 0, 'broke', ${`${data.item}|${data.why}`} from gone
    `;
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
  /** Can't be graded (a sacred figure). */
  no: string | null;
};

async function cardFor(sql: Sql, userId: string, id: string, clear: boolean): Promise<PhotoCard> {
  const { creature } = await file(sql, userId, id, { clear, clarity: null, framing: null, lens: false });
  const rows = await sql<{ grade: number | null; grading_until: unknown; enhanced: number; cracks: number; sold_at: unknown }>`
    select grade, grading_until, enhanced, cracks, sold_at from cryptid_photos where specimen_id = ${id}
  `;
  const r = rows[0]!;
  const until = ms(r.grading_until);
  const back = until != null && until <= Date.now() && r.grade != null;
  const fee = GRADE_FEE[creature.tier];
  return {
    grade: back ? Number(r.grade) : null,
    label: back ? gradeText(Number(r.grade)) : null,
    readyAt: until && until > Date.now() ? until : null,
    enhanced: Number(r.enhanced),
    cracks: Number(r.cracks),
    fee,
    expressFee: fee * EXPRESS_X,
    sold: Boolean(r.sold_at),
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
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.no) throw new Error(card.no);
    if (card.sold) throw new Error("You sold that photo.");
    if (card.readyAt) throw new Error("It's already at the Bureau.");
    if (card.grade != null) throw new Error("It's already graded. Crack the slab first to send it again.");
    await walletRow(sql, context.userId);
    const fee = data.express ? card.expressFee : card.fee;
    const q = await sql<{ quality: number; enhanced: number }>`select quality, enhanced from cryptid_photos where specimen_id = ${data.id}`;
    const grade = gradeFrom(Number(q[0]!.quality), Number(q[0]!.enhanced), Math.random);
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
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.grade == null) throw new Error("There's no slab to crack.");
    if (card.sold) throw new Error("You sold that photo.");
    // One in eight: you scuff it getting it out.
    const scuffed = Math.random() < 1 / 8;
    await sql`
      update cryptid_photos set grade = null, grading_until = null, cracks = cracks + 1,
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
    const counter = await counterAt(data.lat, data.lon);
    if (!counter) throw new Error("You're not at a photo counter.");
    const card = await cardFor(sql, context.userId, data.id, data.clear);
    if (card.sold) throw new Error("You sold that photo.");
    if (card.readyAt) throw new Error("It's at the Bureau.");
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
