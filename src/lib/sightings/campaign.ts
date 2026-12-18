// The Road Trip: a campaign against the computer, one region at a time. Each stop is a rival deck of
// that region's cryptids and food, with a twist of its own. Win a stop and you keep one of its
// cryptids; the next stop opens. Progress lives on the server (sightings_rewards, kind 'campaign').
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { CARDS, REGIONS, cardOf, deckProblem, isLegend, regionsOf, type Card, type CryptidCard, type Region, type Sky } from "@/lib/sightings/cards";
import type { AiLevel } from "@/lib/sightings/ai";
import type { HuntKind } from "@/lib/cryptids";
import type { Sightings } from "@/lib/sightings/rules";

export type Twist = { line: string; haunts?: [HuntKind, HuntKind, HuntKind]; sky?: Sky; clock?: "day" | "dusk" | "night"; theirHead?: number; fastDraw?: boolean };
export type Stop = { id: Region; title: string; blurb: string; level: AiLevel; twist: Twist };

export const STOPS: Stop[] = [
  { id: "appalachia", title: "Point Pleasant, WV", blurb: "Mountain hollows, the TNT area and a red-eyed thing on the bridge.", level: "rookie", twist: { line: "Starts at Night, in the Woods, Ruins and Footbridge.", clock: "night", haunts: ["woods", "ruins", "bridge"] } },
  { id: "northeast", title: "Pine Barrens, NJ", blurb: "Sand roads, cedar water and a devil with bat wings.", level: "rookie", twist: { line: "Fog over everything from the start.", sky: "fog" } },
  { id: "lakes", title: "Bray Road, WI", blurb: "Lake country, supper clubs and something kneeling by the road.", level: "ranger", twist: { line: "Cold lakes: Water's Edge, Cemetery and Park.", haunts: ["water", "graves", "park"] } },
  { id: "plains", title: "The Black Hills, SD", blurb: "Big sky, grass to the horizon and storms you can see coming.", level: "ranger", twist: { line: "A Storm rolls in, and everyone draws 2 a turn.", sky: "storm", fastDraw: true } },
  { id: "northwest", title: "Bluff Creek, CA", blurb: "Redwoods, the famous film site and footprints in the creek bed.", level: "ranger", twist: { line: "They start with a Photo: they've been out here longer.", theirHead: 1 } },
  { id: "southwest", title: "Marfa, TX to Roswell, NM", blurb: "Desert lights, roadside diners and a lot of sky.", level: "hermit", twist: { line: "Clear desert night: Overlook, Ruins and Trailhead.", clock: "night", haunts: ["high", "ruins", "woods"] } },
  { id: "south", title: "Honey Island Swamp, LA", blurb: "Cypress, Spanish moss and things that walk on two legs out of the bayou.", level: "hermit", twist: { line: "Rain on the swamp, and they start with a Photo.", sky: "rain", theirHead: 1 } },
  { id: "islands", title: "The Big Island, HI", blurb: "The last stop: night marches, little builders and the ocean all around.", level: "hermit", twist: { line: "The final stop: Water's Edge, Overlook and Park, and they start with 2 Photos.", haunts: ["water", "high", "park"], theirHead: 2 } },
];

/** A region's cryptids: plain cards (no variants), from its states. */
export function regionCryptids(r: Region): CryptidCard[] {
  return CARDS.filter((c): c is CryptidCard => c.type === "cryptid" && !c.of && c.rarity !== "sacred" && regionsOf(c).includes(r));
}

/** The rival's deck at a stop: its region's cryptids (two of each, one of a Legendary), its food, then Gear. */
export function stopDeck(r: Region): string[] {
  const cry = regionCryptids(r).sort((a, b) => b.power + b.grit - b.cost * 1.5 - (a.power + a.grit - a.cost * 1.5));
  const out: string[] = [];
  let legend = false;
  for (const c of cry) {
    if (out.length >= 20) break;
    if (isLegend(c)) {
      if (legend) continue;
      legend = true;
      out.push(c.id);
    } else out.push(c.id, c.id);
  }
  const food = CARDS.filter((c) => c.type === "bait" && c.region === r).map((c) => c.id);
  for (const f of food) out.push(f, f);
  const kit = CARDS.filter((c) => c.type === "gear" || c.type === "weather").map((c) => c.id);
  for (let i = 0; out.length < 30 && i < kit.length * 2; i++) {
    const k = kit[i % kit.length]!;
    if (out.filter((x) => x === k).length < 2) out.push(k);
  }
  const deck = out.slice(0, 30);
  return deckProblem(deck) ? fallback(deck) : deck;
}
function fallback(deck: string[]): string[] {
  // Trim anything over the copy limits, then fill with Commons.
  const seen = new Map<string, number>();
  const ok = deck.filter((id) => {
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return n <= (isLegend(cardOf(id)) ? 1 : 2);
  });
  const commons = CARDS.filter((c) => c.type === "cryptid" && !c.of && c.rarity === "common").map((c) => c.id);
  for (const c of commons) {
    if (ok.length >= 30) break;
    if (!ok.includes(c)) ok.push(c, c);
  }
  return ok.slice(0, 30);
}

/** Set a stop's twist on a fresh game (player 1 is the rival). */
export function applyTwist(g: Sightings, t: Twist): Sightings {
  if (t.haunts) g.haunts = [...t.haunts];
  if (t.sky) g.sky = t.sky;
  if (t.clock) g.clock = t.clock;
  if (t.fastDraw) g.fastDraw = true;
  if (t.theirHead) {
    g.players[1].proof = t.theirHead;
    g.players[1].ev = { photo: t.theirHead, footprint: 0, witness: 0 };
  }
  return g;
}

/** Which stops you've cleared. */
export const campaignProgress = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ ref: string }>`select ref from sightings_rewards where user_id = ${context.userId} and kind = 'campaign'`;
    return { cleared: rows.map((r) => r.ref.replace(/^campaign:/, "")).filter((id) => STOPS.some((s) => s.id === id)) };
  });

/** A stop won: once per stop, one of its cryptids for your collection (one you don't have, if any). */
export const claimStop = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const stop = String((input as { stop?: unknown })?.stop ?? "");
    if (!STOPS.some((s) => s.id === stop)) throw new Error("Unknown stop.");
    return { stop: stop as Region };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const i = STOPS.findIndex((s) => s.id === data.stop);
    const done = await sql<{ ref: string }>`select ref from sightings_rewards where user_id = ${me} and kind = 'campaign'`;
    const cleared = new Set(done.map((r) => r.ref.replace(/^campaign:/, "")));
    if (i > 0 && !cleared.has(STOPS[i - 1]!.id)) throw new Error("That stop isn't open yet.");
    const got = await sql`insert into sightings_rewards (user_id, ref, kind) values (${me}, ${`campaign:${data.stop}`}, 'campaign') on conflict do nothing returning ref`;
    if (!got.length) return { card: null as string | null };
    const owned = await sql<{ card_id: string }>`select card_id from sightings_cards where user_id = ${me} and count > 0`;
    const have = new Set(owned.map((r) => r.card_id));
    const pool: Card[] = regionCryptids(data.stop).filter((c) => c.rarity !== "common");
    const fresh = pool.filter((c) => !have.has(c.id));
    const from = fresh.length ? fresh : pool;
    const card = from[Math.floor(Math.random() * from.length)]!.id;
    await sql`
      insert into sightings_cards (user_id, card_id, count) values (${me}, ${card}, 1)
      on conflict (user_id, card_id) do update set count = sightings_cards.count + 1
    `;
    return { card };
  });

export const REGION_NAMES = REGIONS;
