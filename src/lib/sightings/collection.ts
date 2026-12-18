/**
 * SIGHTINGS collections: which cards you own, packs to open, saved decks.
 *
 * You own: both starter decks (everyone does); a card for each cryptid you've caught in the Hunt
 * (two once you've caught it twice); and what you've pulled from packs or bought (market.ts). Packs
 * come from travel (3 to start, 1 for each state you've collected a county in, 1 for every 10
 * counties) and from playing and the market (market.ts bonusPacks).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { CARDS, CARD_BY_ID, REGIONS, STARTERS, TIERS, VARIANTS, VARIANT_IDS, baseOf, cardOf, deckProblem, isLegend, regionsOf, variantId, variantOf, type Card, type Region } from "@/lib/sightings/cards";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

export const WELCOME_PACKS = 3;
export const COUNTIES_PER_PACK = 10;
export const PACK_SIZE = 5;
const MAX_DECKS = 20;

export type Owned = Record<string, number>;
export type Collection = {
  owned: Owned;
  /** Where each owned card came from (for the collection screen). */
  from: { starter: Owned; caught: Owned; packs: Owned };
  packs: { earned: number; opened: number; left: number; counties: number; states: number; nextIn: number; bonus: { bought: number; solo: number; wins: number; goals: number; packs: number } };
  decks: { id: string; name: string; cards: string[]; at: number }[];
  goals: Goal[];
};

// ---------------------------------------------------------------- collection goals

/** A collection goal: have every card of a kind. Meeting one earns a pack (and its title). */
export type Goal = { id: string; name: string; title: string; have: number; need: number; done: boolean };
const GOAL_LIST: { id: string; name: string; title: string; cards: () => string[] }[] = [
  ...(Object.keys(REGIONS) as Region[]).map((r) => ({
    id: `region:${r}`,
    name: `Every cryptid from ${REGIONS[r].name}`,
    title: `Expert on ${REGIONS[r].name.replace(/^the /, "")}`,
    cards: () => CARDS.filter((c) => c.type === "cryptid" && c.rarity !== "sacred" && regionsOf(c).includes(r)).map((c) => c.id),
  })),
  ...(["common", "uncommon", "rare", "ultra", "legendary"] as const).map((t) => ({
    id: `tier:${t}`,
    name: `Every ${TIERS[t].name} card`,
    title: `${TIERS[t].name} collector`,
    cards: () => CARDS.filter((c) => c.rarity === t).map((c) => c.id),
  })),
  { id: "kind:gear", name: "Every Gear card", title: "Fully kitted out", cards: () => CARDS.filter((c) => c.type === "gear").map((c) => c.id) },
  { id: "kind:weather", name: "Every Weather card", title: "Weather watcher", cards: () => CARDS.filter((c) => c.type === "weather").map((c) => c.id) },
  { id: "kind:hoax", name: "Every Hoax", title: "Master hoaxer", cards: () => CARDS.filter((c) => c.type === "hoax").map((c) => c.id) },
  { id: "kind:bait", name: "Every Bait card", title: "Road-trip foodie", cards: () => CARDS.filter((c) => c.type === "bait").map((c) => c.id) },
];
/** The goals as they stand for what you own (variants: your first of each counts as a goal too). */
export function goalsFor(owned: Owned): Goal[] {
  const out: Goal[] = GOAL_LIST.map((g) => {
    const cards = g.cards();
    const have = cards.filter((id) => (owned[id] ?? 0) > 0).length;
    return { id: g.id, name: g.name, title: g.title, have, need: cards.length, done: cards.length > 0 && have === cards.length };
  });
  for (const v of VARIANT_IDS) {
    const have = Object.entries(owned).some(([id, n]) => n > 0 && variantOf(id) === v) ? 1 : 0;
    out.push({ id: `variant:${v}`, name: `Pull your first ${VARIANTS[v].name} card`, title: `${VARIANTS[v].name} finder`, have, need: 1, done: have === 1 });
  }
  return out;
}

const STARTER_OWNED: Owned = (() => {
  const out: Owned = {};
  for (const deck of STARTERS) for (const id of deck.cards) out[id] = (out[id] ?? 0) + 1;
  return out;
})();

/** What a person owns (and how they came by it), from the database. */
export async function ownedBy(sql: Sql, userId: string): Promise<{ owned: Owned; caught: Owned; packs: Owned }> {
  const cryptids = CARDS.filter((c) => c.type === "cryptid");
  const arts = cryptids.map((c) => (c.type === "cryptid" ? c.art : ""));
  const [caughtRows, pulled] = await Promise.all([
    sql<{ kind: string; n: number }>`select kind, count(*)::int as n from cryptid_specimens where user_id = ${userId} and kind = any(${arts}::text[]) group by kind`,
    sql<{ card_id: string; count: number }>`select card_id, count from sightings_cards where user_id = ${userId}`,
  ]);
  const caught: Owned = {};
  for (const row of caughtRows) {
    const card = cryptids.find((c) => c.type === "cryptid" && c.art === row.kind);
    if (card) caught[card.id] = Math.min(isLegend(card) ? 1 : 2, Number(row.n));
  }
  // Variant copies count as the card itself (packs[] keeps them apart, by their own ids).
  const packs: Owned = {};
  for (const row of pulled) {
    const base = baseOf(row.card_id);
    if (!CARD_BY_ID.has(base)) continue;
    packs[base] = (packs[base] ?? 0) + Number(row.count);
    if (base !== row.card_id) packs[row.card_id] = Number(row.count);
  }
  const owned: Owned = {};
  for (const src of [STARTER_OWNED, caught, packs]) for (const [id, n] of Object.entries(src)) owned[id] = (owned[id] ?? 0) + n;
  return { owned, caught, packs };
}

/**
 * Uses up one of your packs (opened, sold, or listed: `opened` counts them all). Only from the count
 * just read, so two taps landing together can't use the same pack twice.
 */
export async function usePack(sql: Sql, userId: string, seen: number) {
  const claimed = await sql<{ opened: number }>`
    insert into sightings_packs (user_id, opened) values (${userId}, 1)
    on conflict (user_id) do update set opened = sightings_packs.opened + 1
      where sightings_packs.opened = ${seen}
    returning opened
  `;
  return claimed.length > 0;
}
/** A pack back (a listing taken down). */
export async function returnPack(sql: Sql, userId: string) {
  await sql`update sightings_packs set opened = greatest(0, opened - 1) where user_id = ${userId}`;
}

export async function packsFor(sql: Sql, userId: string) {
  const [travel, opened] = await Promise.all([
    sql<{ counties: number; states: number }>`
      select count(*)::int as counties, count(distinct nullif(state, ''))::int as states
      from marks where user_id = ${userId} and category = 'county'
    `,
    sql<{ opened: number }>`select opened from sightings_packs where user_id = ${userId}`,
  ]);
  const counties = Number(travel[0]?.counties ?? 0);
  const states = Number(travel[0]?.states ?? 0);
  const { bonusPacks } = await import("@/lib/sightings/market");
  const bonus = await bonusPacks(sql, userId);
  const earned = WELCOME_PACKS + states + Math.floor(counties / COUNTIES_PER_PACK) + bonus.packs;
  const done = Number(opened[0]?.opened ?? 0);
  return { earned, opened: done, left: Math.max(0, earned - done), counties, states, nextIn: COUNTIES_PER_PACK - (counties % COUNTIES_PER_PACK), bonus };
}

export const myCollection = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Collection> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    // Goals met since last time earn their packs first, so the count below includes them.
    const mine = await ownedBy(sql, me);
    const goals = goalsFor(mine.owned);
    for (const g of goals.filter((g) => g.done)) await sql`insert into sightings_rewards (user_id, ref, kind) values (${me}, ${`goal:${g.id}`}, 'goal') on conflict do nothing`;
    const [{ owned, caught, packs: pulled }, packs, decks] = await Promise.all([
      Promise.resolve(mine),
      packsFor(sql, me),
      sql<{ id: string; name: string; cards: unknown; updated_at: string | Date }>`select id, name, cards, updated_at from sightings_decks where user_id = ${me} order by updated_at desc limit ${MAX_DECKS}`,
    ]);
    return {
      owned,
      from: { starter: STARTER_OWNED, caught, packs: pulled },
      packs,
      decks: decks.map((d) => ({ id: d.id, name: d.name, cards: (typeof d.cards === "string" ? JSON.parse(d.cards) : d.cards) as string[], at: new Date(d.updated_at).getTime() })),
      goals,
    };
  });

/** A pack's five cards: 3 Commons, 1 Uncommon, and a rare slot: a Rare, sometimes an Ultra Rare or a Legendary. */
export const PACK_ODDS = { sacred: 0.02, legendary: 0.1, ultra: 0.25 };
/** `sacred`: false for someone who plays without the sacred figures (their share goes to Legendaries). */
export function rollPack(rand: () => number, sacred = true): string[] {
  const of = (tier: Card["rarity"]) => CARDS.filter((c) => c.rarity === tier);
  const pick = (pool: Card[], taken: string[]) => {
    const left = pool.filter((c) => !taken.includes(c.id));
    const from = left.length ? left : pool;
    return from[Math.floor(rand() * from.length)]!.id;
  };
  const out: string[] = [];
  for (let i = 0; i < 3; i++) out.push(pick(of("common"), out));
  out.push(pick(of("uncommon"), out));
  const r = rand();
  const { sacred: s, legendary: l, ultra: u } = PACK_ODDS;
  out.push(pick(of(r < s ? (sacred ? "sacred" : "legendary") : r < s + l ? "legendary" : r < s + l + u ? "ultra" : "rare"), out));
  // Now and then a card comes out a print variant (the rarest it rolls), revealed last.
  const rolled = out.map((id) => {
    const card = cardOf(id);
    const v = [...VARIANT_IDS].reverse().find((v) => (!VARIANTS[v].cryptidsOnly || card.type === "cryptid") && rand() < VARIANTS[v].odds);
    return v ? variantId(id, v) : id;
  });
  return [...rolled.filter((id) => !variantOf(id)), ...rolled.filter((id) => variantOf(id))];
}

export const openPack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ cards: string[]; left: number }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const packs = await packsFor(sql, me);
    if (packs.left <= 0) throw new Error("No packs to open. Collect counties and states, win games, or buy one in the Market.");
    if (!(await usePack(sql, me, packs.opened))) throw new Error("That pack's already open. Try again.");
    const rand = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296;
    const { sacredOn } = await import("@/lib/sightings/prefs");
    const cards = rollPack(rand, await sacredOn(sql, me));
    for (const id of cards) {
      await sql`
        insert into sightings_cards (user_id, card_id, count) values (${me}, ${id}, 1)
        on conflict (user_id, card_id) do update set count = sightings_cards.count + 1
      `;
    }
    return { cards, left: packs.left - 1 };
  });

/** The cards in a deck that you don't own enough of (empty: all good). */
export async function deckShortfall(sql: Sql, userId: string, cards: string[]): Promise<string[]> {
  const { owned } = await ownedBy(sql, userId);
  const need = new Map<string, number>();
  for (const id of cards) need.set(id, (need.get(id) ?? 0) + 1);
  return [...need].filter(([id, n]) => (owned[id] ?? 0) < n).map(([id]) => cardOf(id).name);
}

const DECK_ID = /^dk-[a-z0-9]{6,24}$/;

export const saveDeck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = row.id === undefined || row.id === null ? null : String(row.id);
    if (id !== null && !DECK_ID.test(id)) throw new Error("That deck isn't right.");
    const cards = Array.isArray(row.cards) ? row.cards.map(String) : [];
    const problem = deckProblem(cards);
    if (problem) throw new Error(problem);
    return { id, name: String(row.name ?? "").trim().slice(0, 40) || "My deck", cards };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const short = await deckShortfall(sql, me, data.cards);
    if (short.length) throw new Error(`You don't have enough of: ${short.slice(0, 4).join(", ")}${short.length > 4 ? "…" : ""}.`);
    const id = data.id ?? `dk-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    if (!data.id) {
      const n = await sql<{ n: number }>`select count(*)::int as n from sightings_decks where user_id = ${me}`;
      if (Number(n[0]?.n ?? 0) >= MAX_DECKS) throw new Error(`Up to ${MAX_DECKS} decks: delete one first.`);
    }
    const saved = await sql`
      insert into sightings_decks (id, user_id, name, cards) values (${id}, ${me}, ${data.name}, ${JSON.stringify(data.cards)}::jsonb)
      on conflict (id) do update set name = excluded.name, cards = excluded.cards, updated_at = now()
        where sightings_decks.user_id = ${me}
      returning id
    `;
    if (!saved.length) throw new Error("That deck isn't yours.");
    return { id };
  });

export const deleteDeck = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown })?.id ?? "");
    if (!DECK_ID.test(id)) throw new Error("That deck isn't right.");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from sightings_decks where id = ${data.id} and user_id = ${context.userId}`;
    return { ok: true };
  });
