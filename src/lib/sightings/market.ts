/**
 * SIGHTINGS card market, in the Hunt's Bounty Bucks. Server side (market-prices.ts has the prices).
 *
 *  - The counter at the Trading Post buys any card you pulled from a pack, and sells a few cards each
 *    day (one of each per person) and up to two packs a day.
 *  - Hunters list cards for each other. A listed card leaves your collection until it sells or you
 *    take it down; the sale pays you the price less the market's cut.
 *  - Townsfolk (cast.ts) look over the listings too: a card that's been up a couple of hours, priced at
 *    or under what they think it's worth, sometimes gets bought.
 *
 * Unopened packs sell too: to the counter (for less than their cards would fetch), or listed (the
 * listing's card id is "pack"; buying one adds a pack to open).
 *
 * Only cards from packs (and from the market) can be sold: starter decks and the cards for cryptids
 * you've caught are yours for good. Earned packs live here too: a first win against each computer
 * opponent, and one for every three wins against friends.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { GOLD_PER_CARD, baseOf, goldSerial, isCardId, isSacred as isSacredCard, nameWithVariant, variantOf } from "@/lib/sightings/cards";
import { MARKET_FEE, MAX_LISTINGS, PACK, PACKS_PER_DAY, TOWN_AFTER_MS, WINS_PER_PACK, buyPrice, packSellPrice, packTownValue, counterStock, deckCap, marketDay, packPrice, sellPrice, townValue } from "@/lib/sightings/market-prices";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
const sqlNow = async () => (await import("@/lib/db")).getSql();
const isSacred = (id: string) => isSacredCard(baseOf(id));
const ms = (v: unknown) => (v instanceof Date ? v.getTime() : v ? new Date(String(v)).getTime() : 0);

export type MarketView = {
  day: number;
  cash: number;
  stock: { id: string; price: number; bought: boolean }[];
  pack: { price: number; left: number };
  /** Your unopened packs: how many, and what the counter pays for one today. */
  packs: { have: number; sell: number; town: number };
  /** Cards you could sell (pulled from packs or bought): how many, how many in all, and today's price. */
  sellable: { id: string; count: number; owned: number; spare: number; price: number }[];
  /** Other hunters' listings. */
  listings: { id: string; card: string; price: number; seller: string; at: number }[];
  /** Yours: up, sold, or taken down (newest first). */
  mine: { id: string; card: string; price: number; at: number; soldTo: string | null; soldAt: number | null; closed: boolean }[];
  fee: number;
  /** Who pulled each Gold Cast on show here (by card id), and the newest Gold Casts pulled anywhere. */
  goldBy: Record<string, string>;
  goldNews: { card: string; serial: number; by: string; at: number; last: boolean }[];
};

// ---------------------------------------------------------------- money (hunt_wallet, in cents)

async function charge(sql: Sql, userId: string, dollars: number, ref: string) {
  const c = Math.round(dollars * 100);
  await sql`insert into hunt_wallet (user_id) values (${userId}) on conflict (user_id) do nothing`;
  const rows = await sql`
    update hunt_wallet set cash = (cash * 100 + cents - ${c}) / 100, cents = (cash * 100 + cents - ${c}) % 100
    where user_id = ${userId} and cash * 100 + cents >= ${c} returning cash
  `;
  if (!rows[0]) return false;
  await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${`hl-${crypto.randomUUID()}`}, ${userId}, ${-Math.round(dollars)}, ${"cards"}, ${ref})`;
  return true;
}
async function credit(sql: Sql, userId: string, cents: number, ref: string) {
  if (cents <= 0) return;
  await sql`insert into hunt_wallet (user_id) values (${userId}) on conflict (user_id) do nothing`;
  await sql`update hunt_wallet set cash = (cash * 100 + cents + ${cents}) / 100, cents = (cash * 100 + cents + ${cents}) % 100 where user_id = ${userId}`;
  await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${`hl-${crypto.randomUUID()}`}, ${userId}, ${Math.round(cents / 100)}, ${"cards"}, ${ref})`;
}
async function cashOf(sql: Sql, userId: string) {
  const w = await sql<{ cash: number; cents: number }>`select cash, cents from hunt_wallet where user_id = ${userId}`;
  return Number(w[0]?.cash ?? 0) + Number(w[0]?.cents ?? 0) / 100;
}

// ---------------------------------------------------------------- cards in and out

async function giveCard(sql: Sql, userId: string, card: string, n = 1) {
  await sql`
    insert into sightings_cards (user_id, card_id, count) values (${userId}, ${card}, ${n})
    on conflict (user_id, card_id) do update set count = sightings_cards.count + ${n}
  `;
}
/** Takes n of a card (from packs or the market) out of a collection: all or nothing. */
async function takeCard(sql: Sql, userId: string, card: string, n = 1) {
  const done = await sql`update sightings_cards set count = count - ${n} where user_id = ${userId} and card_id = ${card} and count >= ${n} returning count`;
  return done.length > 0;
}

// ---------------------------------------------------------------- townsfolk

/**
 * Townsfolk buy fairly priced listings that have been up a while. The same answer all day for each
 * listing (worked out from its id and the day), so looking twice changes nothing.
 */
async function stir(sql: Sql, sure = false) {
  const day = marketDay();
  const open = await sql<{ id: string; seller_id: string; card_id: string; price: number; created_at: unknown }>`
    select id, seller_id, card_id, price, created_at from sightings_listings
    where sold_at is null and closed_at is null and created_at < now() - make_interval(secs => ${TOWN_AFTER_MS / 1000})
    limit 200
  `;
  if (!open.length) return;
  const { CAST } = await import("@/lib/cast");
  for (const l of open) {
    if (Number(l.price) > (l.card_id === PACK ? packTownValue(day) : townValue(l.card_id, day))) continue;
    const roll = hash01(`town|${l.id}|${day}`);
    if (roll >= 0.35 && !sure) continue;
    const who = CAST[Math.floor(hash01(`who|${l.id}`) * CAST.length)]?.name ?? "Someone in town";
    const took = await sql`update sightings_listings set sold_at = now(), buyer_npc = ${who} where id = ${l.id} and sold_at is null and closed_at is null returning id`;
    if (took.length) await credit(sql, l.seller_id, Math.round(Number(l.price) * 100 * (1 - MARKET_FEE)), `card sold ${l.id}`);
  }
}
function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

// ---------------------------------------------------------------- the view

async function viewFor(sql: Sql, me: string): Promise<MarketView> {
  await stir(sql);
  const day = marketDay();
  const [cash, rewards, pulled, theirs, mine, { owned }] = await Promise.all([
    cashOf(sql, me),
    sql<{ ref: string }>`select ref from sightings_rewards where user_id = ${me} and (ref like ${`single:${day}:%`} or ref like ${`buy:${day}:%`})`,
    sql<{ card_id: string; count: number }>`select card_id, count from sightings_cards where user_id = ${me} and count > 0`,
    sql<{ id: string; card_id: string; price: number; seller_id: string; created_at: unknown }>`
      select id, card_id, price, seller_id, created_at from sightings_listings
      where sold_at is null and closed_at is null and seller_id <> ${me} order by created_at desc limit 60
    `,
    sql<{ id: string; card_id: string; price: number; created_at: unknown; sold_at: unknown; buyer_id: string | null; buyer_npc: string | null; closed_at: unknown }>`
      select id, card_id, price, created_at, sold_at, buyer_id, buyer_npc, closed_at from sightings_listings
      where seller_id = ${me} and (closed_at is null or closed_at > now() - interval '3 days') order by created_at desc limit 30
    `,
    import("@/lib/sightings/collection").then((m) => m.ownedBy(sql, me)),
  ]);
  const packsNow = await (await import("@/lib/sightings/collection")).packsFor(sql, me);
  // Playing without the sacred figures: their cards aren't offered (any you have can still be sold).
  const sacredOk = await (await import("@/lib/sightings/prefs")).sacredOn(sql, me);
  const offered = (id: string) => sacredOk || !isSacred(id);
  const { nameOf } = await import("@/lib/bounty");
  const names = new Map<string, string>();
  for (const id of new Set([...theirs.map((r) => r.seller_id), ...mine.flatMap((r) => (r.buyer_id ? [r.buyer_id] : []))])) names.set(id, await nameOf(sql, id));
  const boughtToday = new Set(rewards.map((r) => r.ref));
  // Gold Casts: who pulled the ones on show, and the newest pulled anywhere.
  const news = await sql<{ card_id: string; serial: number; user_id: string; pulled_at: unknown }>`select card_id, serial, user_id, pulled_at from sightings_gold order by pulled_at desc limit 8`;
  const goldIds = [...new Set([...theirs.map((r) => r.card_id), ...mine.map((r) => r.card_id), ...pulled.map((r) => r.card_id)].filter((id) => goldSerial(id) !== null))];
  const goldRows = goldIds.length ? await sql<{ card_id: string; serial: number; user_id: string }>`select card_id, serial, user_id from sightings_gold where card_id || '~gold~' || serial = any(${goldIds}::text[])` : [];
  for (const r of [...news, ...goldRows]) if (!names.has(r.user_id)) names.set(r.user_id, await nameOf(sql, r.user_id));
  const goldBy: Record<string, string> = {};
  for (const r of goldRows) goldBy[`${r.card_id}~gold~${r.serial}`] = names.get(r.user_id) ?? "A hunter";
  const packsBought = rewards.filter((r) => r.ref.startsWith("buy:")).length;
  return {
    day,
    cash,
    stock: counterStock(day).filter(offered).map((id) => ({ id, price: buyPrice(id, day), bought: boughtToday.has(`single:${day}:${id}`) })),
    pack: { price: packPrice(day), left: Math.max(0, PACKS_PER_DAY - packsBought) },
    packs: { have: packsNow.left, sell: packSellPrice(day), town: packTownValue(day) },
    sellable: pulled
      .filter((r) => isCardId(r.card_id))
      .map((r) => {
        // Variants are never spares: they're kept unless sold one by one.
        const all = owned[baseOf(r.card_id)] ?? 0;
        const spare = variantOf(r.card_id) ? 0 : Math.min(Number(r.count), Math.max(0, all - deckCap(r.card_id)));
        return { id: r.card_id, count: Number(r.count), owned: all, spare, price: sellPrice(r.card_id, day) };
      })
      .sort((a, b) => b.spare - a.spare || b.price - a.price),
    listings: theirs.filter((r) => offered(r.card_id)).map((r) => ({ id: r.id, card: r.card_id, price: Number(r.price), seller: names.get(r.seller_id) ?? "A hunter", at: ms(r.created_at) })),
    mine: mine.map((r) => ({
      id: r.id,
      card: r.card_id,
      price: Number(r.price),
      at: ms(r.created_at),
      soldTo: r.buyer_npc ?? (r.buyer_id ? (names.get(r.buyer_id) ?? "A hunter") : null),
      soldAt: r.sold_at ? ms(r.sold_at) : null,
      closed: !!r.closed_at,
    })),
    fee: MARKET_FEE,
    goldBy,
    goldNews: news.map((r) => ({ card: `${r.card_id}~gold~${r.serial}`, serial: Number(r.serial), by: names.get(r.user_id) ?? "A hunter", at: ms(r.pulled_at), last: Number(r.serial) === GOLD_PER_CARD })),
  };
}

export const cardMarket = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => viewFor(await sqlNow(), context.userId));

// ---------------------------------------------------------------- moves

const nameOf = (id: string) => (id === PACK ? "A pack" : nameWithVariant(id));
const cardIn = (v: unknown) => {
  const id = String(v ?? "");
  if (!isCardId(id)) throw new Error("That's not a Sightings card.");
  return id;
};
async function guard(sql: Sql, me: string) {
  const { guardTrade } = await import("@/lib/bounty");
  await guardTrade(sql, me);
}

/** Sell cards to the counter. */
export const sellCards = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const d = (input ?? {}) as Record<string, unknown>;
    const n = Math.floor(Number(d.n ?? 1));
    if (!(n >= 1 && n <= 99)) throw new Error("Sell 1 to 99 at a time.");
    return { card: cardIn(d.card), n };
  })
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    await guard(sql, me);
    if (!(await takeCard(sql, me, data.card, data.n))) throw new Error("You only sell cards you got from packs or the market, and you don't have that many.");
    const each = sellPrice(data.card);
    await credit(sql, me, each * data.n * 100, `sold ${data.n} ${data.card}`);
    return { ...(await viewFor(sql, me)), note: `Sold ${data.n === 1 ? "a" : data.n} ${nameOf(data.card)} for $${each * data.n}.` };
  });

/** Sell every spare (copies past what a deck can use) the counter will take. */
export const sellSpares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await sqlNow();
    const me = context.userId;
    await guard(sql, me);
    const view = await viewFor(sql, me);
    let total = 0;
    let cards = 0;
    for (const s of view.sellable) {
      if (!s.spare) continue;
      if (!(await takeCard(sql, me, s.id, s.spare))) continue;
      total += s.price * s.spare;
      cards += s.spare;
    }
    if (!cards) throw new Error("No spares: you don't have more of any card than a deck can use.");
    await credit(sql, me, total * 100, `sold ${cards} spares`);
    return { ...(await viewFor(sql, me)), note: `Sold ${cards} spare card${cards === 1 ? "" : "s"} for $${total}.` };
  });

/** Buy one of today's cards at the counter. */
export const buyFromCounter = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ card: cardIn((input as { card?: unknown })?.card) }))
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    const day = marketDay();
    if (!counterStock(day).includes(data.card)) throw new Error("That one's not at the counter today.");
    if (isSacred(data.card) && !(await (await import("@/lib/sightings/prefs")).sacredOn(sql, me))) throw new Error("You play without the sacred figures.");
    await guard(sql, me);
    const ref = `single:${day}:${data.card}`;
    const claimed = await sql`insert into sightings_rewards (user_id, ref, kind) values (${me}, ${ref}, 'single') on conflict do nothing returning ref`;
    if (!claimed.length) throw new Error("One of each a day: come back tomorrow.");
    const price = buyPrice(data.card, day);
    if (!(await charge(sql, me, price, ref))) {
      await sql`delete from sightings_rewards where user_id = ${me} and ref = ${ref}`;
      throw new Error(`That's $${price}. Not enough Bounty Bucks.`);
    }
    await giveCard(sql, me, data.card);
    return { ...(await viewFor(sql, me)), note: `${nameOf(data.card)} is yours.` };
  });

/** Buy a pack at the counter (it joins your packs to open). */
export const buyPack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await sqlNow();
    const me = context.userId;
    const day = marketDay();
    await guard(sql, me);
    let ref = "";
    for (let n = 1; n <= PACKS_PER_DAY && !ref; n++) {
      const got = await sql`insert into sightings_rewards (user_id, ref, kind) values (${me}, ${`buy:${day}:${n}`}, 'buy') on conflict do nothing returning ref`;
      if (got.length) ref = `buy:${day}:${n}`;
    }
    if (!ref) throw new Error(`${PACKS_PER_DAY} packs a day at the counter: come back tomorrow.`);
    const price = packPrice(day);
    if (!(await charge(sql, me, price, ref))) {
      await sql`delete from sightings_rewards where user_id = ${me} and ref = ${ref}`;
      throw new Error(`A pack is $${price} today. Not enough Bounty Bucks.`);
    }
    return { ...(await viewFor(sql, me)), note: "A pack's waiting for you on the Packs tab." };
  });

/** Put a card up for other hunters. */
export const listCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const d = (input ?? {}) as Record<string, unknown>;
    const price = Math.round(Number(d.price));
    if (!(price >= 1 && price <= 2000)) throw new Error("Pick a price from $1 to $2,000.");
    return { card: d.card === PACK ? PACK : cardIn(d.card), price };
  })
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    await guard(sql, me);
    const up = await sql<{ n: number }>`select count(*)::int as n from sightings_listings where seller_id = ${me} and sold_at is null and closed_at is null`;
    if (Number(up[0]?.n ?? 0) >= MAX_LISTINGS) throw new Error(`Up to ${MAX_LISTINGS} cards listed at once.`);
    if (data.card === PACK) {
      const { packsFor, usePack } = await import("@/lib/sightings/collection");
      const packs = await packsFor(sql, me);
      if (packs.left <= 0 || !(await usePack(sql, me, packs.opened))) throw new Error("No unopened packs to list.");
    } else if (!(await takeCard(sql, me, data.card))) throw new Error("You can list cards you got from packs or the market.");
    const id = `sl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    await sql`insert into sightings_listings (id, seller_id, card_id, price) values (${id}, ${me}, ${data.card}, ${data.price})`;
    return { ...(await viewFor(sql, me)), note: `${nameOf(data.card)} is up for $${data.price}.` };
  });

/** Take a listing down: the card comes back. */
export const unlistCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "").slice(0, 40) }))
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    const done = await sql<{ card_id: string }>`update sightings_listings set closed_at = now() where id = ${data.id} and seller_id = ${me} and sold_at is null and closed_at is null returning card_id`;
    if (!done[0]) throw new Error("That one's already gone.");
    if (done[0].card_id === PACK) await (await import("@/lib/sightings/collection")).returnPack(sql, me);
    else await giveCard(sql, me, done[0].card_id);
    return { ...(await viewFor(sql, me)), note: done[0].card_id === PACK ? "The pack is back with your packs." : `${nameOf(done[0].card_id)} is back in your collection.` };
  });

/** Buy another hunter's card. */
export const buyListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "").slice(0, 40) }))
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    await guard(sql, me);
    const l = (await sql<{ seller_id: string; card_id: string; price: number }>`select seller_id, card_id, price from sightings_listings where id = ${data.id} and sold_at is null and closed_at is null`)[0];
    if (!l) throw new Error("Someone beat you to it.");
    if (l.seller_id === me) throw new Error("That's your own listing.");
    if (isSacred(l.card_id) && !(await (await import("@/lib/sightings/prefs")).sacredOn(sql, me))) throw new Error("You play without the sacred figures. Turn them on in Play to buy that one.");
    const price = Number(l.price);
    if (!(await charge(sql, me, price, `card ${data.id}`))) throw new Error(`That's $${price}. Not enough Bounty Bucks.`);
    const took = await sql`update sightings_listings set sold_at = now(), buyer_id = ${me} where id = ${data.id} and sold_at is null and closed_at is null returning id`;
    if (!took.length) {
      await credit(sql, me, price * 100, `refund ${data.id}`);
      throw new Error("Someone beat you to it.");
    }
    await credit(sql, l.seller_id, Math.round(price * 100 * (1 - MARKET_FEE)), `card sold ${data.id}`);
    if (l.card_id === PACK) await sql`insert into sightings_rewards (user_id, ref, kind) values (${me}, ${`got:${data.id}`}, 'got') on conflict do nothing`;
    else await giveCard(sql, me, l.card_id);
    return { ...(await viewFor(sql, me)), note: l.card_id === PACK ? "A pack's waiting for you on the Packs tab." : `${nameOf(l.card_id)} is yours.` };
  });

// ---------------------------------------------------------------- packs earned by playing

/** Your first win against a computer opponent: a pack (once per opponent). */
export const claimSoloWin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const level = String((input as { level?: unknown })?.level ?? "");
    if (!["rookie", "ranger", "hermit"].includes(level)) throw new Error("Unknown opponent.");
    return { level };
  })
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const got = await sql`insert into sightings_rewards (user_id, ref, kind) values (${context.userId}, ${`solo:${data.level}`}, 'solo') on conflict do nothing returning ref`;
    return { pack: got.length > 0 };
  });

/** Today's puzzle solved (once a day): every 5th solved earns a pack. */
export const claimPuzzle = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .handler(async ({ context, data }) => {
    const { puzzleId } = await import("@/lib/sightings/puzzle");
    // Today's (or yesterday's, for a puzzle started before midnight UTC) only.
    const ok = [puzzleId(), puzzleId(new Date(Date.now() - 864e5)), puzzleId(new Date(Date.now() + 864e5))].includes(data.id);
    if (!ok) return { solved: 0, pack: false };
    const sql = await sqlNow();
    const got = await sql`insert into sightings_rewards (user_id, ref, kind) values (${context.userId}, ${`puzzle:${data.id}`}, 'puzzle') on conflict do nothing returning ref`;
    const n = await sql<{ n: number }>`select count(*)::int as n from sightings_rewards where user_id = ${context.userId} and kind = 'puzzle'`;
    const solved = Number(n[0]?.n ?? 0);
    return { solved, pack: got.length > 0 && solved % 5 === 0 };
  });

/** A win under this week's field report: a pack, once a week. */
export const claimReportWin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ week: String((input as { week?: unknown })?.week ?? "") }))
  .handler(async ({ context, data }) => {
    const { reportFor } = await import("@/lib/sightings/report");
    if (data.week !== reportFor().week) return { pack: false };
    const sql = await sqlNow();
    const got = await sql`insert into sightings_rewards (user_id, ref, kind) values (${context.userId}, ${`report:${data.week}`}, 'report') on conflict do nothing returning ref`;
    return { pack: got.length > 0 };
  });

/** A win against a friend (board-play.ts calls this when a Sightings game ends). */
export async function recordFriendWin(sql: Sql, userId: string, boardId: string, round: number, report?: string) {
  await sql`insert into sightings_rewards (user_id, ref, kind) values (${userId}, ${`win:${boardId}:${round}`}, 'win') on conflict do nothing`;
  const { reportFor } = await import("@/lib/sightings/report");
  if (report && report === reportFor().week) await sql`insert into sightings_rewards (user_id, ref, kind) values (${userId}, ${`report:${report}`}, 'report') on conflict do nothing`;
}

/** Packs earned besides travel: bought, first wins against the computer, every few wins against friends. */
export async function bonusPacks(sql: Sql, userId: string): Promise<{ bought: number; solo: number; wins: number; goals: number; packs: number }> {
  const rows = await sql<{ kind: string; n: number }>`select kind, count(*)::int as n from sightings_rewards where user_id = ${userId} and kind in ('buy', 'solo', 'win', 'got', 'goal', 'report', 'puzzle') group by kind`;
  const n = (k: string) => Number(rows.find((r) => r.kind === k)?.n ?? 0);
  // bought: at the counter or from another hunter. goals: a pack for each collection goal met.
  // report: the first win under each week's field report. puzzle: every 5th daily puzzle solved.
  return { bought: n("buy") + n("got"), solo: n("solo"), wins: n("win"), goals: n("goal"), packs: n("buy") + n("got") + n("solo") + n("goal") + n("report") + Math.floor(n("puzzle") / 5) + Math.floor(n("win") / WINS_PER_PACK) };
}

/** Sell an unopened pack to the counter. */
export const sellPack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await sqlNow();
    const me = context.userId;
    await guard(sql, me);
    const { packsFor, usePack } = await import("@/lib/sightings/collection");
    const packs = await packsFor(sql, me);
    if (packs.left <= 0 || !(await usePack(sql, me, packs.opened))) throw new Error("No unopened packs to sell.");
    const price = packSellPrice();
    await credit(sql, me, price * 100, "sold a pack");
    return { ...(await viewFor(sql, me)), note: `Sold a pack for $${price}.` };
  });

/** Tests only (dev): make your listings a few hours old and let townsfolk look now, without the dice. */
export const devTownBuys = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await sqlNow();
    await sql`update sightings_listings set created_at = now() - interval '3 hours' where seller_id = ${context.userId} and sold_at is null and closed_at is null`;
    await stir(sql, true);
    return viewFor(sql, context.userId);
  });

/** Tests only (dev): give yourself a card or variant, as if pulled from a pack. */
export const devGiveCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ card: cardIn((input as { card?: unknown })?.card) }))
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await sqlNow();
    await giveCard(sql, context.userId, data.card);
    return { ok: true };
  });

/**
 * A card-for-card trade between friends (a Sightings board in a chat): each side's cards must be
 * from packs or the market. All or nothing: if either side is short, nothing moves.
 */
export async function swapCards(sql: Sql, a: string, aGives: string[], b: string, bGives: string[]): Promise<string | null> {
  if (isSacredAny([...aGives, ...bGives])) {
    const { sacredOffFor } = await import("@/lib/sightings/prefs");
    if ((await sacredOffFor(sql, [a, b])).length) return "One of you plays without the sacred figures, so they can't be traded here.";
  }
  const taken: [string, string][] = [];
  const undo = async () => {
    for (const [who, id] of taken) await giveCard(sql, who, id);
  };
  for (const [who, ids] of [[a, aGives], [b, bGives]] as const) {
    for (const id of ids) {
      if (!(await takeCard(sql, who, id))) {
        await undo();
        const { nameOf } = await import("@/lib/bounty");
        return `${await nameOf(sql, who)} doesn't have ${nameWithVariant(id)} to trade (only cards from packs and the market can be traded).`;
      }
      taken.push([who, id]);
    }
  }
  for (const id of aGives) await giveCard(sql, b, id);
  for (const id of bGives) await giveCard(sql, a, id);
  return null;
}
const isSacredAny = (ids: string[]) => ids.some((id) => isSacred(id));
