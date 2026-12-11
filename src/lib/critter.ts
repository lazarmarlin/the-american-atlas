/**
 * Critter: the hunt's social network (Basecamp → Money → Critter). Like the Exchange, the feed is
 * worked out from the clock, so everyone sees the same posts at the same time:
 *
 * - A post every few minutes (POST_MS), from accounts across the country: sightings of real
 *   creatures in their home states, skeptics, small-town gossip, gear talk, hoaxes.
 * - The analysts' desk: market commentary built from the Exchange's real moves (what happened).
 * - Chip Hollister, host of "Bucks Wild!": a call every CHIP_MS during the session. He looks at a
 *   ticker, and about two calls in three are the opposite of what it really does over the next
 *   few hours (exchange.ts knows). Doing the opposite of Chip mostly works. Mostly.
 *
 * To add posts or accounts, drop a JSON file in /critter/posts or /critter/accounts (see
 * /critter/README.md): no code changes. Posts use {creature} {place} {town} {state} {time} {weather}.
 */
import { CREATURES, creatureById, HUNT_KIND_NAMES, LEGEND_LEVEL, WINDOW_MS, wandererAt, type Creature } from "@/lib/cryptids";
import type { Local } from "@/lib/hunt-local";
import { STATE_NAMES } from "@/lib/state-names";
import { CONTENT_ACCOUNTS, CONTENT_POSTS } from "@/lib/critter-content";
import { castById, castByHandle } from "@/lib/cast";
import { chapterAt, STORIES, storyStartAt, finaleAt } from "@/lib/storylines";
import { marketDay } from "@/lib/photo-market";
import { AD_LINES, BRANDS, COLLABS, type Brand, type BrandId, type StockBrandId } from "@/lib/brands";
import { dropOf, earningsOf, recallOf, recallWhy, weekdayOf, weekOf } from "@/lib/brand-events";
import { eraOf, FUNDS, FUNDS_START, hedgePicks, navClose, ponziName, type FundId } from "@/lib/hedge-funds";
import { earningsResult, CLOSE_MIN, demandOn, headlines, isReportDay, marketMinute, OPEN_MIN, priceAt, quote, REPORT_MIN, reportOf, SECTOR_NAMES, TICKERS, fieldIndexAt, fieldIndexPrev, type Ticker } from "@/lib/exchange";

export const POST_MS = 7 * 60_000;
export const CHIP_MS = 75 * 60_000;
/** How far ahead Chip's calls are (wrong) about. */
export const CHIP_HORIZON_MS = 3 * 3_600_000;
/** How often Chip's call is right (a coin he mostly loses). */
export const CHIP_RIGHT = 0.35;
const FEED_HOURS = 6;

export type Account = { handle: string; name: string; emoji: string; glyph?: string; bio: string; badge?: "analyst" | "bureau" | "tv"; kinds: Kind[] };
export type Kind = "sighting" | "skeptic" | "local" | "hoax" | "gear" | "bait" | "meta";

export const CHIP: Account = { handle: "BucksWildChip", name: "Chip Hollister", emoji: "📣", glyph: "critter-chip", bio: "Host of BUCKS WILD! weeknights. I've never been wrong about anything. BOOYAH-ish.", badge: "tv", kinds: [] };
/** The house hedge funds (hedge-funds.ts), each with its own account. */
export const FUND_ACCOUNTS: Account[] = FUNDS.map((f) => ({ handle: f.handle, name: f.name, emoji: f.emoji, glyph: `fund-${f.id}`, bio: `${f.pitch} Managed by ${f.manager}.`, badge: "analyst" as const, kinds: [] }));
const fundAccount = (id: FundId) => FUND_ACCOUNTS[FUNDS.findIndex((f) => f.id === id)]!;
export const ANALYSTS: Account[] = [
  { handle: "DougPemberton", name: "Doug Pemberton, CFA", emoji: "🧐", glyph: "analyst-doug", bio: "Cryptid Financial Analyst. Yes, that Doug. The profit-taking was one time.", badge: "analyst", kinds: [] },
  { handle: "MFenwickBureau", name: "Marjorie Fenwick", emoji: "📊", bio: "Chief economist, Cryptozoological Authentication Bureau. Views my own, and the Bureau's.", badge: "bureau", kinds: [] },
  { handle: "QuantSquatch", name: "QuantSquatch 🤖", emoji: "🤖", bio: "An algorithm. Watches every ticker every minute. Does not sleep. Does not believe in Bigfoot.", badge: "analyst", kinds: [] },
  { handle: "KettleCalls", name: "Vance Kettle (Kettle & Co.)", emoji: "🫖", glyph: "cast-vance", bio: "Discount broker, upstairs from Brandt Hardware. Short seller. Ponzi Pines is a fraud and I have charts. $1 a trade.", badge: "analyst", kinds: [] },
  { handle: "TinaOnFood", name: "Tina Okafor", emoji: "🥧", bio: "Food desk. Flour, fish, bait and the occasional pie futures scandal.", badge: "analyst", kinds: [] },
];

export const ACCOUNTS: Account[] = [
  { handle: "RangerBev_Ret", name: "Bev (Ranger, ret.)", emoji: "🌲", bio: "31 years with the park service. I've seen things. Most of them were elk.", kinds: ["sighting", "skeptic", "local"] },
  { handle: "PineHollowGhostClub", name: "Pine Hollow Paranormal Society", emoji: "👻", bio: "Six of us, one van, a lot of flashlights. Meetings Thursdays at the library.", kinds: ["sighting", "meta", "gear"] },
  { handle: "DrHalvorsenBCZ", name: "Dr. E. Halvorsen, BCZ", emoji: "🔬", bio: "Bureau-certified cryptozoologist. I will not be commenting on the Dale situation.", kinds: ["skeptic", "hoax", "meta"] },
  { handle: "LuannsDiner", name: "Luann's Diner", emoji: "🍳", bio: "Pie, coffee, and the best view of the ridge. Sightings get you a free refill.", kinds: ["local", "bait"] },
  { handle: "BassBoatBobby", name: "Bobby", emoji: "🎣", bio: "Out on the water by 4. Back by noon. Saw something in between.", kinds: ["sighting", "bait"] },
  { handle: "NightShiftNancy", name: "Nancy on nights", emoji: "🌙", bio: "Overnight at the truck stop. The 3 AM crowd is something else.", kinds: ["sighting", "local"] },
  { handle: "TrailCamTerry", name: "Terry", emoji: "📷", bio: "Nine trail cams. 40,000 photos of deer. One that isn't.", kinds: ["gear", "sighting"] },
  { handle: "CountyClerkPam", name: "Pam at the County", emoji: "📋", bio: "I just process the permits. Why is there a permit for this.", kinds: ["local", "meta"] },
  { handle: "SquatchMom", name: "SquatchMom", emoji: "🧺", bio: "Hunting with the whole family on weekends. Packed lunches, plaster kit, patience.", kinds: ["bait", "meta", "sighting"] },
  { handle: "OldManRiverOtis", name: "Otis", emoji: "🛶", bio: "Lived on this river 70 years. You don't believe me, that's fine.", kinds: ["sighting", "local"] },
];

export type Template = { kind: Kind; text: string };
export const POSTS: Template[] = [
  { kind: "sighting", text: "Okay I know how this sounds but I just saw {creature} at {place} {time}. It looked right at me. I'm still in the truck." },
  { kind: "sighting", text: "{time} near {place}, {town}, out in the {weather}. Something big crossed the road. My dog won't get out of the back seat. {creature}?" },
  { kind: "sighting", text: "Not saying it was {creature}. Saying it was tall, it was fast, and {place} is closed until further notice for 'unrelated reasons.'" },
  { kind: "sighting", text: "Third night in a row at {place}. Tonight: footprints. Big ones. {state} folks, is {creature} back?" },
  { kind: "sighting", text: "Whoever left the pie on the porch at {place}: it's gone, the plate's licked clean, and there are prints out there in the {weather}. Thanks I guess." },
  { kind: "sighting", text: "Pulled over outside {town} for what I thought was a deer. It was not a deer. Pretty sure it was {creature}. Photo is blurry because I was screaming." },
  { kind: "sighting", text: "Heard it before I saw it. That low hum everyone talks about. {place}, {time}. {creature} season is ON in {state}." },
  { kind: "sighting", text: "Fishing off the dock at {place} {time} and the whole lake went quiet. Then the ripple. {creature}, I'm told. I'm told by me." },
  { kind: "skeptic", text: "Everyone posting about {creature} at {place}: that was a black bear. I've seen the photo. It's a bear. It's wearing a bear's face." },
  { kind: "skeptic", text: "Friendly reminder that an owl in the {weather} at {time} looks like literally anything. Including {creature}. Especially {creature}." },
  { kind: "skeptic", text: "Went to {place} to debunk the {creature} thing. Will report back. (If I don't report back, it was real.)" },
  { kind: "skeptic", text: "The {town} {creature} 'footage' is a guy named Dale in a rented costume. I know because I rented it to him." },
  { kind: "local", text: "Diner's out of cherry pie AGAIN. Line out the door since the {creature} thing at {place}. Not complaining. Order the peach." },
  { kind: "local", text: "{town} church bulletin this week: 'Please do not leave bait for {creature} in the fellowship hall.' Who did this." },
  { kind: "local", text: "Sheriff's office says there is 'no ongoing situation' at {place}. Every deputy in {town} is parked out there with binoculars." },
  { kind: "local", text: "Somebody painted '{creature} XING' on the sign outside {town}. County's not taking it down. It's kind of growing on us." },
  { kind: "local", text: "New mural going up on Main Street in {town}: {creature} holding a fishing pole. Tourism's up 40%." },
  { kind: "hoax", text: "Okay, confession. The {creature} photo from {place} last spring was my cousin and a garbage bag. We're sorry. Mostly sorry." },
  { kind: "hoax", text: "That viral {creature} pic from {state}? Zoom in on the left. You can see the price tag on the costume." },
  { kind: "gear", text: "Night vision fogged up at {place} {time}, right as something walked past. The {weather} wins again. Buying the good kind tomorrow." },
  { kind: "gear", text: "Trail cam at {place} got 912 photos last night. 911 raccoons. One I'm sending to the Bureau." },
  { kind: "gear", text: "Out of film at {place} with {creature} RIGHT THERE. If you're reading this, buy film before you go. Learn from me." },
  { kind: "gear", text: "Cast a print at {place} the size of a cookie sheet. Plaster's setting now. Garage is going to need a bigger shelf." },
  { kind: "bait", text: "Left a pasty out at {place} {time}. Gone by sunup. Paper plate folded neatly. {creature} has manners." },
  { kind: "bait", text: "Pro tip for {state}: {creature} does not want your granola bar. Cook something. Something with butter." },
  { kind: "bait", text: "Bait report, {town}: hushpuppies got two raccoons and a confused neighbor. Pie got something much bigger." },
  { kind: "meta", text: "Who else is out at {place} tonight? I see three headlamps and none of them are mine." },
  { kind: "meta", text: "Group hunt at {place} {time}. Bring a thermos, a flashlight and your credibility. {creature} turns up for groups." },
  { kind: "meta", text: "Got my first photo graded and it came back a 4. A FOUR. The {creature} was RIGHT THERE. Sending it back." },
  { kind: "meta", text: "Unpopular opinion: {creature} is the most underrated cryptid in {state}. Fight me at {place}. Not at night, though." },
];

/**
 * Every post template and account: the built-in starters, each batch in /critter (critter-content.ts),
 * and whatever's been added on Cloudflare since this build (live content: content.ts).
 */
const ALL_POSTS: Template[] = [];
const ALL_ACCOUNTS: Account[] = [];
/** Live posts and accounts (content.ts), on top of what came with the app. Calling it again replaces the last set. */
export function setLiveCritter(posts: Template[], accounts: Account[]) {
  const seenText = new Set<string>();
  ALL_POSTS.length = 0;
  for (const p of [...POSTS, ...CONTENT_POSTS, ...posts]) {
    const k = p.text.toLowerCase();
    if (seenText.has(k)) continue;
    seenText.add(k);
    ALL_POSTS.push(p);
  }
  const seen = new Set<string>();
  ALL_ACCOUNTS.length = 0;
  for (const a of [...ACCOUNTS, ...CONTENT_ACCOUNTS, ...accounts]) {
    const k = a.handle.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    // The Hollow Creek townsfolk (cast.ts) post with their portraits.
    const person = castByHandle.get(k);
    ALL_ACCOUNTS.push(person && !a.glyph ? { ...a, glyph: `cast-${person.id}` } : a);
  }
}
setLiveCritter([], []);
/** An account by its handle (for posts and comments the AI writes: critter-ai.ts). */
export const accountByHandle = (handle: string): Account | null => [...ALL_ACCOUNTS, ...ANALYSTS, CHIP, ...FUND_ACCOUNTS, ...BRAND_ACCOUNTS].find((a) => a.handle.toLowerCase() === handle.toLowerCase()) ?? null;

const PLACES = ["the old quarry", "the county fairgrounds", "the boat ramp", "Riverside Park", "the cemetery on Hill Road", "the fire tower trail", "the train trestle overlook", "the reservoir", "the picnic shelter", "the covered bridge", "the state park campground", "the rest stop on 41", "the marina", "the abandoned drive-in", "the cranberry bogs", "the ridge trail"];
const TOWNS = ["Millbrook", "Cedar Falls", "Point Pleasant", "Harlan", "Fouke", "Willow Bend", "Bluff City", "Lake Ellis", "Granite Gap", "Two Rivers", "Hollow Creek", "Pine Ridge", "Shady Grove", "Fox Lake", "Clearwater", "Bear Run"];
const TIMES = ["around 2 AM", "at dusk", "just before sunrise", "around midnight", "right after supper", "at 4:15 this morning", "in broad daylight", "around 11 last night"];
/** Plain words: used mid-sentence ("in the {weather}") as well as to start one. */
const WEATHERS = ["fog", "rain", "drizzle", "snow", "mist", "dark", "moonlight", "wind", "sleet", "low clouds"];

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const pick = <T,>(list: T[], seed: string) => list[Math.floor(hash01(seed) * list.length)]!;

const POSTABLE = () => CREATURES.filter((c) => !c.sacred && !c.preview);
function stateOf(c: Creature, seed: string): string {
  const abbr = c.state ?? (c.states?.length ? pick(c.states, `${seed}|st`) : pick(Object.keys(STATE_NAMES), `${seed}|any`));
  return STATE_NAMES[abbr] ?? abbr;
}

/** A legendary's home as a place name, if it reads like one (some are notes, like "… (pick later)"). */
function homeName(c: Creature): string | null {
  const h = c.home?.trim();
  return h && h.length <= 40 && !/[()/;:]/.test(h) && !/pick|later|tbd|todo/i.test(h) ? h : null;
}

export type Post = {
  id: string;
  at: number;
  who: Account;
  text: string;
  /** Ticker it's about ($SYM in the text). */
  sym?: string;
  /** Chip's call: which way he says it goes. */
  call?: "up" | "down";
  replies: number;
  reposts: number;
  likes: number;
  kind: "sighting" | "market" | "chip";
  /** Part of the argument about a hoax you sold. */
  debate?: "real" | "fake";
  /** A "near you" clue: how far the spot is (miles). True or not; see localClues. */
  near?: number;
  /** About the wandering legendary (roamer.ts). */
  roam?: boolean;
  /** Your own gear review (brand-life.ts). */
  review?: boolean;
  /** A promoted post: a gear brand's ad (brands.ts). */
  ad?: BrandId;
  /** A live ad's own picture (a glyph name), instead of the brand's usual ad-<brand>. */
  adImage?: string;
  /** Part of a Hollow Creek story (storylines.ts): its title. */
  story?: string;
};

function engagement(id: string, base: number) {
  const r = (k: string) => hash01(`${id}|${k}`);
  const likes = Math.round(base * (0.3 + r("l") * 3) ** 2);
  return { replies: Math.round(likes * (0.05 + r("r") * 0.2)), reposts: Math.round(likes * (0.1 + r("p") * 0.4)), likes };
}

function sightingPost(slot: number): Post {
  const seed = `post|${slot}`;
  const t = pick(ALL_POSTS, `${seed}|t`);
  const who = pick(ALL_ACCOUNTS.filter((a) => a.kinds.includes(t.kind)), `${seed}|a`);
  const c = pick(POSTABLE(), `${seed}|c`);
  const text = t.text
    .replaceAll("{creature}", c.name)
    .replaceAll("{place}", c.tier === "legendary" && homeName(c) && hash01(`${seed}|home`) < 0.4 ? homeName(c)! : pick(PLACES, `${seed}|p`))
    .replaceAll("{town}", pick(TOWNS, `${seed}|tn`))
    .replaceAll("{state}", stateOf(c, seed))
    .replaceAll("{time}", pick(TIMES, `${seed}|tm`))
    .replaceAll("{weather}", pick(WEATHERS, `${seed}|w`))
    // A filled-in place can start a sentence ("the county fairgrounds, …").
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  return { id: `p${slot}`, at: slot * POST_MS + Math.floor(hash01(`${seed}|m`) * POST_MS * 0.8), who, text, kind: "sighting", ...engagement(`p${slot}`, 9) };
}

const money = (n: number) => `$${n.toFixed(2)}`;
const pct = (p: number) => `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(1)}%`;

/** The analysts: what the market actually did (as of the post). */
function marketPost(slot: number, at: number): Post | null {
  const seed = `mkt|${slot}`;
  const m = marketMinute(at);
  if (m < OPEN_MIN || m >= CLOSE_MIN + 30) return null;
  const qs = TICKERS.map((t) => quote(t, at)).sort((a, b) => b.pct - a.pct);
  const top = qs[0]!;
  const bottom = qs.at(-1)!;
  const fld = fieldIndexAt(at);
  const fldPct = (fld / fieldIndexPrev(at) - 1) * 100;
  const who = pick(ANALYSTS, `${seed}|a`);
  const food = qs.filter((q) => q.t.sector === "food");
  const options: { text: string; sym?: string }[] = [];
  if (who.handle === "MFenwickBureau") options.push({ text: `Field Index ${fld.toFixed(1)} (${pct(fldPct)}). Leading: $${top.t.sym} ${pct(top.pct)}. Lagging: $${bottom.t.sym} ${pct(bottom.pct)}. Nobody panic. Except $${bottom.t.sym} holders.`, sym: top.t.sym });
  options.push(
    { text: `$${top.t.sym} up ${pct(top.pct)} today on volume of ${Math.round(top.volume / 1000)}K. ${top.t.name} hasn't commented. They rarely do.`, sym: top.t.sym },
    { text: `Rough one for $${bottom.t.sym}: ${pct(bottom.pct)} to ${money(bottom.price)}. I'd want to know more before I touched it. I'd also want a sandwich.`, sym: bottom.t.sym },
    { text: `${SECTOR_NAMES[top.t.sector]} names are carrying the board today. $${top.t.sym} ${pct(top.pct)}. Selling your ${top.t.sector === "food" ? "pantry" : "spare kit"} into strength is a strategy.`, sym: top.t.sym },
  );
  if (who.handle === "TinaOnFood") {
    const f = food.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0]!;
    options.push({ text: `Food desk: $${f.t.sym} ${pct(f.pct)} at ${money(f.price)}. Reminder that cooked bait trades well above its ingredients. Cook before you sell.`, sym: f.t.sym });
  }
  const news = headlines(at)[0];
  if (news && who.handle !== "QuantSquatch") options.push({ text: `Re: "${news.text}". Priced in? Partly. $${news.sym} is ${pct(quote(TICKERS.find((t) => t.sym === news.sym)!, at).pct)} on the day.`, sym: news.sym });
  if (who.handle === "QuantSquatch") options.push({ text: `SIGNAL REPORT ${new Date(at).toISOString().slice(11, 16)}Z. Advancers ${qs.filter((q) => q.pct > 0).length}, decliners ${qs.filter((q) => q.pct < 0).length}. Volatility: ${Math.abs(fldPct) > 1.5 ? "elevated" : "nominal"}. Bigfoot probability: unchanged.` });
  // What players did yesterday, pushing today's prices.
  const day = marketDay(at);
  const flows = TICKERS.map((t) => ({ t, push: demandOn(t.sym, day) })).filter((f) => f.push).sort((a, b) => Math.abs(b.push) - Math.abs(a.push));
  if (flows[0]) {
    const f = flows[0];
    options.push({
      text:
        who.handle === "QuantSquatch"
          ? `PLAYER FLOWS: net ${f.push > 0 ? "buying" : "selling"} in $${f.t.sym} yesterday. Impact at today's open: ${pct(f.push * 100)}. Humans remain predictable.`
          : f.push > 0
            ? `Hunters piled into $${f.t.sym} yesterday and it shows: ${pct(f.push * 100)} of today's move is them. Don't chase it.`
            : `Everyone dumped their ${f.t.sector === "food" ? "pantry" : "kit"} into $${f.t.sym} yesterday. That's ${pct(f.push * 100)} off today's price. Bargain hunters, take note.`,
      sym: f.t.sym,
    });
  }
  const o = pick(options, `${seed}|o`);
  return { id: `m${slot}`, at, who, text: o.text, sym: o.sym, kind: "market", ...engagement(`m${slot}`, 6) };
}

const CHIP_UP = [
  "BUY BUY BUY $SYM!!! {name} is going to the MOON. I'm telling you, this is the one. Back up the truck!",
  "$SYM is a SCREAMING buy right now. Screaming! I'm screaming! The bell is ringing! BUY!",
  "I've done the research (I looked at it) and $SYM only goes up from here. Mark my words.",
  "If you don't own $SYM by tonight, don't call me crying tomorrow. GOING UP. Book it.",
];
const CHIP_DOWN = [
  "SELL $SYM! SELL IT ALL! {name} is DONE. Get out while you can! Run, don't walk!",
  "$SYM is headed straight down. I've never been more sure of anything. Dump it!",
  "Do NOT buy $SYM. Do not even LOOK at $SYM. It's falling and it's not getting up.",
  "Everyone loves $SYM and that's exactly why it's about to tank. SELL. Trust me.",
];
const CHIP_FILM_DOWN = [
  "Film prices? Going DOWN, my friends. Way down. Don't buy a roll today, wait. Wait!",
  "Holding film? SELL your rolls back today. Tomorrow they'll be worth nothing. NOTHING!",
  "The film counter is about to have a fire sale. Do not pay today's price. Patience, people!",
];
const CHIP_FILM_UP = [
  "Film is about to EXPLODE higher. Buy every roll at the counter today. Every roll!",
  "Load up on $FILM today. Tomorrow's price is going to make you cry. Happy tears if you listened!",
  "I'm buying film by the CRATE today. You should too. It's never going to be this cheap again!",
];

/** When a Chip call is judged: film (the counter changes once a day) at noon tomorrow; anything else, a few hours on. */
function judgedAt(sym: string, at: number) {
  if (sym !== "FILM") return at + CHIP_HORIZON_MS;
  return (marketDay(at) + 1) * 86_400_000 + 5 * 3_600_000 + 12 * 3_600_000;
}

/** Report day: Chip's special, a call every SPECIAL_MS from 10 AM to noon Eastern. */
export const SPECIAL_MS = 20 * 60_000;
const SPECIAL_OPEN = [
  "🚨 BUCKS WILD! REPORT DAY SPECIAL 🚨 ",
  "🚨 SPECIAL EDITION 🚨 The report's out and I've read it (the cover). ",
  "🚨 LIVE FROM THE BUREAU STEPS 🚨 ",
];

/** Chip's call at a moment: a ticker, and the opposite of what it really does next. */
export function chipCall(slot: number, every = CHIP_MS, special = false): Post {
  const at = slot * every + (special ? 0 : 5 * 60_000);
  const seed = special ? `chipsp|${slot}` : `chip|${slot}`;
  // Of a few tickers, the one that'll move most (so he's clearly wrong).
  const pool = [0, 1, 2, 3].map((i) => pick(TICKERS, `${seed}|t${i}`));
  const move = (t: Ticker) => priceAt(t, judgedAt(t.sym, at)) / priceAt(t, at) - 1;
  const t = pool.sort((a, b) => Math.abs(move(b)) - Math.abs(move(a)))[0]!;
  // Mostly wrong: about one call in three, he's right.
  const really = move(t) >= 0 ? "up" : "down";
  const call = hash01(`${seed}|right`) < CHIP_RIGHT ? really : really === "up" ? "down" : "up";
  const text =
    t.sym === "FILM"
      ? pick(call === "down" ? CHIP_FILM_DOWN : CHIP_FILM_UP, `${seed}|f`)
      : pick(call === "up" ? CHIP_UP : CHIP_DOWN, `${seed}|x`).replaceAll("$SYM", `$${t.sym}`).replaceAll("{name}", t.name);
  const lead = special ? pick(SPECIAL_OPEN, `${seed}|lead`) : "";
  return { id: special ? `cs${slot}` : `c${slot}`, at, who: CHIP, text: lead + text, sym: t.sym, call, kind: "chip", ...engagement(special ? `cs${slot}` : `c${slot}`, special ? 60 : 30) };
}

/** Whether a Chip call is during the session (he's only on air then). */
function onAir(at: number) {
  const m = marketMinute(at);
  return m >= OPEN_MIN && m < CLOSE_MIN;
}

// --- The great debate: once a staged photo of yours goes public (sold to a buyer, or listed on
// Squatchslist), Critter argues about whether it's real, believers and skeptics trading posts for
// a few hours (DEBATE_MIN), with a poll that swings. Caught, the thread turns to "called it". With a
// parrot, it joins in.

export const DEBATE_MIN = 6 * 60;
/** Minutes after it goes public when each post lands: thick at first, then trailing off. */
const DEBATE_AT = [2, 6, 11, 17, 24, 32, 41, 52, 65, 80, 98, 120, 145, 175, 210, 250, 295, 345];
/** Who argues: the believers and the skeptics, by handle (anyone of the right kind if they're not around). */
const BELIEVERS = ["OldManRiverOtis", "PineHollowGhostClub", "TrailCamTerry", "NightShiftNancy", "BassBoatBobby", "SquatchMom"];
const SKEPTICS = ["DrHalvorsenBCZ", "RangerBev_Ret", "QuantSquatch", "CountyClerkPam"];

type Where = "bureau" | "paper" | "poster" | "squatchslist" | "sold";
const OPEN: Record<Where, string[]> = {
  bureau: [
    "The Bureau just paid for a {creature} photo. Not a sketch. A PHOTO. Has anyone seen it yet?",
    "Sources say a {creature} photo just went across the Bureau's desk and they bought it on the spot.",
  ],
  paper: [
    "The {creature} photo is in the paper. Front section. People are buying extra copies at the gas station.",
    "Did everyone see the paper this morning? There's a {creature} on page one. An actual {creature}.",
  ],
  poster: [
    "Somebody just collected on the {creature} wanted poster. With a PHOTO. The Bureau paid out.",
    "Wanted poster for a {creature}: claimed. Photo attached. The Bureau says it checks out. I have questions.",
  ],
  squatchslist: [
    "Somebody's selling a {creature} photo on Squatchslist and I can't stop looking at it.",
    "Squatchslist, photos section, a {creature}. Asking price is steep. Is it worth it? Is it REAL?",
  ],
  sold: ["A {creature} photo just changed hands and everybody's talking about it. Is it real?"],
};
const BELIEVE = [
  "That {creature} photo going around? Look at the shadows. You can't fake shadows like that. It's REAL.",
  "I've studied {creature} for 20 years and that photo is the best evidence I've ever seen. I'm shaking.",
  "Everyone calling the {creature} pic fake has never been in the woods after dark. It's real. Sit down.",
  "Zoomed in on the {creature} photo. The eyes. THE EYES. That's not a costume.",
  "The {creature} in that photo moves like nothing I've ever seen. It's mid-step. You can't stage mid-step.",
  "My grandfather described a {creature} to me in 1971. That photo is EXACTLY what he described. Exactly.",
  "Our whole paranormal society looked at the {creature} photo tonight. Six for real, zero for fake.",
  "I've been out where that {creature} photo was taken. The smell alone. Trust me. It's real.",
  "Counted the toes on the {creature}. Wrong number for a person, right number for a {creature}. Real.",
  "If it's a costume, where's the guy? Nobody's come forward. Nobody ever does, because it's REAL.",
  "Look at the size of it next to the trees in the {creature} photo. Nobody's that tall. Nobody.",
  "I printed the {creature} photo and put it on my fridge. My dog won't go in the kitchen. Dogs know.",
];
const DOUBT = [
  "The {creature} photo is fake. The lighting's wrong, the fur's wrong, and is that a zipper?",
  "Funny how the clearest {creature} photo ever was taken by someone with a costume budget.",
  "I'm not saying the {creature} picture is a hoax. I'm saying I've seen that exact pose at a Halloween store.",
  "Ran the {creature} photo through my brain's filter: 80% guy in a suit, 20% wishful thinking.",
  "If the {creature} photo is real, why is it standing like it's waiting for a bus?",
  "Hal Brandt rented out a gorilla suit last week. Just putting that out there. Next to the {creature} photo.",
  "Look at the left edge of the {creature} photo. That's a sneaker. That is a size 11 sneaker.",
  "My cat looks more like a {creature} than the thing in that photo, and my cat is asleep.",
  "Professionally: the proportions in the {creature} photo are off by about one person in a suit.",
  "The {creature} photo has the exact same lighting as the Halloween aisle at the drugstore. Coincidence?",
  "Every real {creature} photo is blurry. This one's suspiciously sharp. Real ones don't pose.",
  "Asked around. Somebody bought a cheap costume at the outfitters right before the {creature} photo. Hmm.",
];
const BLURRY_DOUBT = [
  "It's a blob. The {creature} photo is a blob. I could photograph my laundry pile and call it a {creature}.",
  "Blurry {creature} photo, very convenient. Always blurry. Never once in focus. Wonder why.",
];
const CALLED_IT = [
  "CALLED IT. The {creature} photo was a guy in a suit. I said so from the start. Screenshot this.",
  "And there it is: the {creature} photo was staged. Some of you owe me an apology. A big one.",
  "Hoax confirmed. Every single person who said the {creature} was real: I forgive you. I don't, actually.",
];
const STILL_BELIEVE = [
  "They're saying the {creature} photo was staged. That's exactly what they'd say. I know what I saw.",
  "I'm not deleting my {creature} post. Hoax or not, I know what's out there.",
];
const SETTLE = "Okay, we've argued about the {creature} photo all afternoon. Nobody changed their mind. See you all next time.";

/** The poll on a hoax: how many say real, going up and down as the argument goes (clear ones convince more). */
export function hoaxPoll(b: { id: string; clear: boolean; caught: number | null }, at: number, start: number): number {
  if (b.caught != null && at >= b.caught) return Math.max(3, Math.round(9 + hash01(`${b.id}|poll|caught`) * 8));
  const base = b.clear ? 58 : 41;
  const hours = (at - start) / 3_600_000;
  const drift = Math.round((hash01(`${b.id}|poll|drift`) - 0.5) * 18 * Math.min(1, hours / 3));
  const wobble = Math.round((hash01(`${b.id}|poll|${Math.floor(hours * 2)}`) - 0.5) * 8);
  return Math.max(12, Math.min(88, base + drift + wobble));
}

/** The argument about each hoax of yours that's gone public lately (bounty.ts myHoaxBuzz), as posts up to now. */
export function hoaxDebate(buzz: { id: string; kind: string; at: number; where?: Where; clear?: boolean; caught?: number | null }[], now = Date.now(), parrot?: string | null): Post[] {
  const out: Post[] = [];
  const talkers = ALL_ACCOUNTS.filter((a) => a.kinds.some((k) => k === "sighting" || k === "skeptic" || k === "meta"));
  const voice = (handles: string[], seed: string, skeptic: boolean) =>
    accountByHandle(pick(handles, seed)) ?? pick(talkers.filter((a) => a.kinds.includes("skeptic") === skeptic), `${seed}|any`) ?? pick(talkers, `${seed}|any2`);
  for (const b of buzz) {
    const name = creatureById.get(b.kind)?.name ?? "creature";
    const fill = (t: string) => t.replaceAll("{creature}", name);
    const clear = b.clear !== false;
    const caught = b.caught ?? null;
    const used = new Set<string>();
    const fresh = (list: string[], seed: string) => {
      // No line twice in one argument.
      for (let k = 0; k < list.length; k++) {
        const t = list[(Math.floor(hash01(seed) * list.length) + k) % list.length]!;
        if (!used.has(t)) {
          used.add(t);
          return t;
        }
      }
      return list[0]!;
    };
    DEBATE_AT.forEach((min, i) => {
      const at = b.at + min * 60_000;
      if (at > now) return;
      // Caught: no more arguing, just the fallout (below).
      if (caught != null && at >= caught) return;
      const seed = `debate|${b.id}|${i}`;
      const eng = engagement(seed, i === 0 ? 30 : 12);
      if (i === 0) {
        out.push({ id: `d${b.id}-${i}`, at, who: voice(BELIEVERS, `${seed}|a`, false), text: fill(pick(OPEN[b.where ?? "sold"], `${seed}|t`)), kind: "sighting", ...eng });
        return;
      }
      // A parrot gets a word in about a third of the way through.
      if (parrot && i === 5) {
        out.push({ id: `d${b.id}-${i}`, at, who: { handle: `${parrot.replace(/[^A-Za-z0-9]/g, "") || "Polly"}TheParrot`, name: `${parrot} 🦜`, emoji: "🦜", bio: "A parrot. Repeats what it hears.", kinds: [] }, text: `SQUAWK! REAL ${name.toUpperCase()}! REAL ${name.toUpperCase()}! SAW IT MYSELF! SQUAWK!`, kind: "sighting", debate: "real", ...engagement(seed, 20) });
        return;
      }
      // The poll, now and then, from the Bureau's desk.
      if (i === 4 || i === 10 || i === 15) {
        const real = hoaxPoll({ id: b.id, clear, caught }, at, b.at);
        out.push({ id: `d${b.id}-${i}`, at, who: BUREAU_DESK, text: `POLL: Is the ${name} photo real? Real ${real}% · Fake ${100 - real}% (${(400 + Math.floor(hash01(`${seed}|n`) * 3000)).toLocaleString()} votes)`, kind: "sighting", ...eng });
        return;
      }
      if (i === DEBATE_AT.length - 1) {
        out.push({ id: `d${b.id}-${i}`, at, who: voice(BELIEVERS, `${seed}|a`, false), text: fill(SETTLE), kind: "sighting", ...eng });
        return;
      }
      // Believers and skeptics trade posts, the skeptics louder about a blurry one.
      const real = i % 2 === 1 ? !(clear === false && hash01(`${seed}|tilt`) < 0.3) : false;
      const pool = real ? BELIEVE : clear ? DOUBT : [...DOUBT, ...BLURRY_DOUBT];
      out.push({ id: `d${b.id}-${i}`, at, who: voice(real ? BELIEVERS : SKEPTICS, `${seed}|a`, !real), text: fill(fresh(pool, `${seed}|t`)), kind: "sighting", debate: real ? "real" : "fake", ...eng });
    });
    // Caught: the skeptics take a victory lap, and somebody still believes.
    if (caught != null && caught >= b.at) {
      [3, 12, 40].forEach((min, k) => {
        const at = caught + min * 60_000;
        if (at > now) return;
        const seed = `caught|${b.id}|${k}`;
        const believer = k === 2;
        out.push({ id: `dc${b.id}-${k}`, at, who: voice(believer ? BELIEVERS : SKEPTICS, `${seed}|a`, !believer), text: fill(pick(believer ? STILL_BELIEVE : CALLED_IT, `${seed}|t`)), kind: "sighting", debate: believer ? "real" : "fake", ...engagement(seed, 40) });
      });
    }
  }
  return out;
}

// --- Near you: clues about what's really out there this window, and some that aren't.

export const BUREAU_DESK: Account = { handle: "CABAdvisories", name: "Bureau Field Advisories", emoji: "🛰️", glyph: "critter-bureau-desk", bio: "Official sighting advisories from the Cryptozoological Authentication Bureau. Accuracy not guaranteed.", badge: "bureau", kinds: [] };
const CLUE_AT_MIN = [12, 47, 83];
/** About a third of near-you clues are wrong: somebody saw a bear, or wants the spot to themselves. */
export const CLUE_TRUE = 0.65;
const CLUE_TEXT = [
  "Anybody near {spot}? Just saw {creature} out there. Not kidding. Going back for my camera.",
  "Heads up, {spot} right now. {creature}. I'd go quick, these things don't hang around.",
  "Walked the dog by {spot} and he would NOT go past the {kind}. Pretty sure it's {creature}.",
  "{creature} at {spot}. That's all. That's the post.",
  "Neighbor swears {creature} is down at {spot} this morning. Neighbor also swears a lot. Still.",
  "Fresh tracks at {spot}. My money's on {creature}. Somebody with a camera go look.",
];
const CLUE_LEGEND = [
  "I am not joking. {creature}. At {spot}. RIGHT NOW. Somebody please get there before it's gone.",
  "Every hair on my arms is standing up. {spot}. It's {creature}. It's really {creature}.",
];

/**
 * Personal clues for this window from what the hunt worked out around you (hunt-local.ts): about
 * two in three name a real, uncaught creature at a spot within CLUE_MILES; the rest name a spot
 * where nothing is. Worked out from the spots and the window, so they don't change as you reopen.
 */
export function localClues(local: Local | null, now = Date.now()): Post[] {
  if (!local || !local.spots.length) return [];
  const start = local.window * WINDOW_MS;
  const live = local.spots.filter((l) => l.spawn && !l.caught);
  const empty = local.spots.filter((l) => !l.spawn);
  const out: Post[] = [];
  const used = new Set<string>();
  let bigUsed = false;
  CLUE_AT_MIN.forEach((min, i) => {
    const at = start + min * 60_000;
    if (at > now) return;
    const seed = `near|${local.window}|${i}`;
    const truth = hash01(`${seed}|true`) < CLUE_TRUE;
    const from = (truth ? live : empty).filter((l) => !used.has(l.spot[0]));
    if (!from.length) return;
    const l = pick(from, `${seed}|s`);
    used.add(l.spot[0]);
    // A decoy names something that could plausibly be there (it fits the spot), and now and then
    // even a legendary, so a big name isn't a sure thing either.
    const fits = POSTABLE().filter((k) => k.tier === "common" && k.habitats.includes(l.spot[1]));
    const bigLie = !bigUsed && local.level >= LEGEND_LEVEL && hash01(`${seed}|big`) < 0.12;
    const fake = bigLie ? POSTABLE().filter((k) => k.tier === "legendary") : fits.length ? fits : POSTABLE().filter((k) => k.tier === "common");
    const c = l.spawn?.creature ?? pick(fake, `${seed}|c`);
    const legend = c.tier === "legendary";
    if (legend) bigUsed = true;
    const text = pick(legend ? CLUE_LEGEND : CLUE_TEXT, `${seed}|t`)
      .replaceAll("{creature}", c.name)
      .replaceAll("{spot}", l.spot[2] || HUNT_KIND_NAMES[l.spot[1]])
      .replaceAll("{kind}", HUNT_KIND_NAMES[l.spot[1]].toLowerCase())
      .replace(/(^|[.!?]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
    const who = pick(ALL_ACCOUNTS.filter((a) => a.kinds.includes("sighting") || a.kinds.includes("local")), `${seed}|a`);
    out.push({ id: `n${local.window}-${i}`, at, who, text, kind: "sighting", near: Math.round(l.miles * 10) / 10, ...engagement(seed, 2) });
  });
  return out;
}

// --- The Wanderer: where this month's roaming legendary is, and hints where it's going.

const ROAM_SLOT_MS = 3 * 3_600_000;
const ROAM_SEEN = [
  "Something enormous just crossed the road {miles} miles {toward} of {metro}. I've lived here my whole life. That was {creature}. In {state}.",
  "{metro} people: why is {creature} on the {toward} side of town?? That's not where it lives!",
  "Saw it again tonight, {toward} of {metro}. Same one everybody's talking about. {creature} is a long way from home.",
  "Local news won't say it but {creature} has been out past the {toward} edge of {metro} for two days now.",
];
const ROAM_LEAVING = [
  "Tracks heading out of {metro}. Big ones. Pointed toward {next}. Somebody out there get ready.",
  "Whatever was outside {metro} is moving on. Last seen heading for {next}.",
];

function roamPost(slot: number): Post | null {
  const at = slot * ROAM_SLOT_MS + Math.floor(hash01(`roam|${slot}|m`) * ROAM_SLOT_MS * 0.6);
  const r = wandererAt(at);
  const c = r && creatureById.get(r.id);
  if (!r || !c) return null;
  const seed = `roam|${slot}`;
  const first = at - r.since < ROAM_SLOT_MS;
  const last = r.until - at < ROAM_SLOT_MS * 2;
  const next = wandererAt(r.until + 60_000);
  const fill = (t: string) =>
    t
      .replaceAll("{creature}", c.name)
      .replaceAll("{metro}", r.metro.name)
      .replaceAll("{state}", STATE_NAMES[r.metro.state] ?? r.metro.state)
      .replaceAll("{miles}", String(r.miles))
      .replaceAll("{toward}", r.toward)
      .replaceAll("{next}", next ? STATE_NAMES[next.metro.state] ?? next.metro.state : "parts unknown");
  if (first)
    return { id: `r${slot}`, at, who: BUREAU_DESK, text: fill(`ADVISORY: ${c.name} has left its home range and been reported near {metro}, {state}. Hunters at level 5 and up in the area: it won't stay long.`), kind: "sighting", roam: true, ...engagement(seed, 25) };
  // Not every slot: about half.
  if (!last && hash01(`${seed}|on`) > 0.5) return null;
  const who = pick(ALL_ACCOUNTS.filter((a) => a.kinds.includes("sighting")), `${seed}|a`);
  return { id: `r${slot}`, at, who, text: fill(pick(last ? ROAM_LEAVING : ROAM_SEEN, `${seed}|t`)), kind: "sighting", roam: true, ...engagement(seed, 15) };
}

// --- The hedge funds' own posts (hedge-funds.ts): their day after the close, the odd thought in
// the morning, brand news, and Ponzi Pines: bragging, the warning signs, the collapse, the comeback.

const FUND_UP: Record<FundId, string[]> = {
  sasquatch: ["Up {pct} today. Momentum is a state of mind, and our mind is rich.", "Another green day at Sasquatch Capital: {pct}. We bought what went up and it kept going up. Genius is simple.", "{pct} today. Brock here. I don't want to say I'm a visionary, but my assistant does."],
  inverse: ["{pct} today. Chip said sell, we bought. Thank you for your service, Chip.", "Up {pct}. Our entire research department is a TV set on mute, and it's never been better.", "Chip was wrong again and we're {pct} richer. A beautiful system."],
  arb: ["{pct} today. Thad says it's the spreadsheet. Chad says it's Chad.", "Up {pct}. Two brothers, one spreadsheet, one more yacht deposit.", "{pct} on the brands today. We'd explain the strategy but Thad lost the password."],
  hedge: ["Up {pct}. We bought the funds that bought the stocks that went up. You're welcome. That'll be two sets of fees.", "{pct} today. Hedging the hedge funds is working. Next: a fund that hedges us.", "Up {pct}. Our edge: we read the other funds' posts. Very carefully."],
  lazy: ["Gus woke up long enough to note the fund's up {pct}. He's back asleep now.", "Up {pct} doing absolutely nothing. As intended.", "{pct}. Bought everything, sold nothing, napped. Recommended."],
  ponzi: [],
};
const FUND_DOWN: Record<FundId, string[]> = {
  sasquatch: ["Down {pct}. A rare buying opportunity, which we already bought, which is why we're down.", "{pct} today. Momentum is temporarily resting. Like a sasquatch. In a cave. Briefly.", "Down {pct}. Brock is 'taking some calls.' Brock is on the golf course."],
  inverse: ["Down {pct}. Chip was RIGHT today. We're reviewing the footage.", "{pct}. Chip had a good day, which means we didn't. This happens about one day in three. We're fine.", "Down {pct}. Note to self: Chip is occasionally a stopped clock."],
  arb: ["Down {pct}. Chad and Thad are not speaking. Thad is still updating the spreadsheet.", "{pct} today. The arbitrage was there. Then it wasn't. Classic arbitrage.", "Down {pct}. In our defense, there were a lot of tabs."],
  hedge: ["Down {pct}. The hedge funds we hedge let us down. We're hedging against them now. Somehow.", "{pct}. Turns out if the funds we're in go down, we go down. The consultants are looking into it.", "Down {pct}. A setback for hedging hedges. Hedgeworth is pruning the hedge out front to calm down."],
  lazy: ["Down {pct}. Gus didn't notice. Gus is asleep. Gus will be fine.", "{pct} today. The whole market dipped and so did we, because we are the whole market. Zzz.", "Down {pct}. If you're worried, try a nap. Works for Gus."],
  ponzi: [],
};
const FUND_MORNING: Record<FundId, string[]> = {
  sasquatch: ["Good morning to everyone who buys what's going up and no one else.", "Reminder: past performance is the only performance. Up is up."],
  inverse: ["Chip's on air at 6. Our analysts are ready. (Our analysts are a coin and a mirror.)", "Morning! Whatever Chip says today, we've already disagreed with it."],
  arb: ["Earnings season never ends if you squint at the calendar. Morning from the Bros.", "Chad's at the gym. Thad's at the spreadsheet. The fund is in good hands. Two of them."],
  hedge: ["Today's picks: {picks}. Chosen by a rigorous process of looking at which ones went up.", "Good morning! We're in {picks} today. If they're smart, we're smart. Two smarts.", "Reminder: we charge 3% a year and 30% of the profit, on top of their fees. Hedging isn't free. It isn't even cheap."],
  lazy: ["Gus says good morning. (Gus has said nothing. We're paraphrasing.)", "Low fees, no drama. Our biggest risk is Gus rolling over onto the keyboard."],
  ponzi: ["Another day, another 0.45%. Like clockwork. Don't think about the clock.", "We're often asked our secret. The secret is: don't ask. Have a lovely morning!", "Steady returns aren't a strategy. They're a lifestyle. Our lifestyle. Paid for by you!"],
};
const PONZI_DAILY_POST = ["Up {pct} today. Up yesterday, too. Up tomorrow, probably. Who's counting? (We are. Carefully.)", "{pct} today. Smooth as a pine plank. Join the {n} days in a row club.", "Day {n} of never having a down day. Volatility is for other funds."];
/** Days before the collapse (6 … 1): the warning signs, and who posts them. */
const PONZI_WARN: Record<number, { who: "fund" | "skeptic" | "bureau" | "analyst"; text: string }> = {
  6: { who: "fund", text: "Some news: our auditor, Gary, has decided to pursue other opportunities. In Belize. We wish Gary well. Nothing else has changed." },
  5: { who: "skeptic", text: "Ponzi Pines has been up {n} days in a row. Not one red day. Has anyone ever seen a single trade they made? Asking for everyone." },
  4: { who: "fund", text: "Thrilled to unveil our new office! (It floats.) Investor money hard at work. 🛥️" },
  3: { who: "bureau", text: "The Bureau of Cryptid Commerce confirms it has 'a few routine questions' for Ponzi Pines Capital. Routine. Very routine." },
  2: { who: "fund", text: "Rumors about this fund are false, irresponsible and frankly hurtful. The fund has never been stronger. Please stop calling Gary." },
  1: { who: "fund", text: "Quick note: redemptions are paused today while we rebalance. Totally normal. Nothing to see. New money also paused. Also normal." },
};

function fundPosts(day: number, dayStart: number, push: (p: Post) => void) {
  if (day < FUNDS_START) return;
  const close = dayStart + 22 * 3_600_000 + 10 * 60_000;
  const morning = dayStart + 7 * 3_600_000 + 20 * 60_000;
  const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
  // Each house fund's day, after the close (Ponzi Pines its own way, below).
  for (const f of FUNDS) {
    if (f.id === "ponzi") continue;
    const r = navClose(f.id, day) / navClose(f.id, day - 1) - 1;
    const id = `fd${day}${f.id}`;
    push({ id, at: close + FUNDS.indexOf(f) * 4 * 60_000, who: fundAccount(f.id), text: pick(r >= 0 ? FUND_UP[f.id] : FUND_DOWN[f.id], id).replace("{pct}", pct(r)), kind: "market", ...engagement(id, 14) });
    if (hash01(`fm|${day}|${f.id}`) < 0.35) {
      const mid = `fm${day}${f.id}`;
      const picks = hedgePicks(day).map((p) => fundAccount(p).name).join(" and ");
      push({ id: mid, at: morning + FUNDS.indexOf(f) * 9 * 60_000, who: fundAccount(f.id), text: pick(FUND_MORNING[f.id], mid).replace("{picks}", picks), kind: "market", ...engagement(mid, 8) });
    }
  }
  // The Bros on brand news.
  const e = earningsOf(weekOf(day));
  if (e && e.day === day) {
    const id = `fa${day}`;
    push({ id, at: dayStart + 10 * 3_600_000 + 20 * 60_000, who: fundAccount("arb"), text: `Earnings day for $${e.brand.sym}. We loaded up on ${e.brand.name} all week. Chad is doing breathing exercises. Thad is refreshing.`, sym: e.brand.sym, kind: "market", ...engagement(id, 12) });
  }
  const rc = recallOf(weekOf(day));
  if (rc && rc.day === day) {
    const id = `fr${day}`;
    push({ id, at: dayStart + 10 * 3_600_000 + 35 * 60_000, who: fundAccount("arb"), text: `We sold our $${rc.brand.sym} the second the recall hit. (We sold it this morning. Thad, how did you know?) (Thad, please answer.)`, sym: rc.brand.sym, kind: "market", ...engagement(id, 12) });
  }
  // Ponzi Pines.
  const era = eraOf(day);
  const pz = fundAccount("ponzi");
  const toGo = era.collapse - day;
  const streak = day - era.start + 1;
  const name = ponziName(era.n);
  if (day >= era.start && toGo >= 1) {
    const id = `pz${day}`;
    if (toGo > 1) push({ id, at: close + 30 * 60_000, who: pz, text: pick(PONZI_DAILY_POST, id).replace("{pct}", pct(navClose("ponzi", day, era.n) / navClose("ponzi", day - 1, era.n) - 1)).replace("{n}", String(streak)), kind: "market", ...engagement(id, 18) });
    if (hash01(`pzm|${day}`) < 0.5) push({ id: `pzm${day}`, at: morning + 50 * 60_000, who: pz, text: pick(FUND_MORNING.ponzi, `pzm${day}`), kind: "market", ...engagement(`pzm${day}`, 10) });
    const w = PONZI_WARN[toGo];
    if (w) {
      const who = w.who === "fund" ? pz : w.who === "bureau" ? BUREAU_DESK : w.who === "analyst" ? ANALYSTS[0]! : pick(ALL_ACCOUNTS.filter((a) => a.kinds.includes("skeptic")), `pzw|${day}`);
      push({ id: `pzw${day}`, at: dayStart + 12 * 3_600_000 + Math.floor(hash01(`pzwt|${day}`) * 4 * 3_600_000), who, text: w.text.replace("{n}", String(streak - 1)), kind: "market", ...engagement(`pzw${day}`, 30) });
    }
  }
  if (day === era.collapse) {
    const at = dayStart + 10 * 3_600_000;
    push({ id: `pzc${day}a`, at, who: BUREAU_DESK, text: `${name.toUpperCase()} COLLAPSES. The fund's "returns" were, in the Bureau's words, "made up, every one, going back to day one." Investors will get about 8 cents on the dollar.`, kind: "market", ...engagement(`pzc${day}a`, 80) });
    push({ id: `pzc${day}b`, at: at + 12 * 60_000, who: pz, text: "Effective today I'm stepping away from the fund to spend more time with my family. Somewhere warm. Without phones. Or treaties. — Bernard", kind: "market", ...engagement(`pzc${day}b`, 90) });
    push({ id: `pzc${day}c`, at: at + 40 * 60_000, who: CHIP, text: "For the record, I NEVER recommended Ponzi Pines. (I recommended it eleven times. Those clips are taken out of context.) BOOYAH.", kind: "chip", ...engagement(`pzc${day}c`, 60) });
    push({
      id: `pzc${day}h`,
      at: at + 25 * 60_000,
      who: fundAccount("hedge"),
      text: hedgePicks(day).includes("ponzi") ? `Update: half of the Hedgefund Hedgefund was in ${name}. That half is now mostly a feeling. We'd like to thank our other half.` : `We were NOT in ${name} today. Pure skill. (We were in it all last week.)`,
      kind: "market",
      ...engagement(`pzc${day}h`, 60),
    });
    push({ id: `pzc${day}d`, at: at + 75 * 60_000, who: fundAccount("lazy"), text: "Gus woke up, heard about Ponzi Pines, said 'called it,' and went back to sleep. He did not call it. He was asleep.", kind: "market", ...engagement(`pzc${day}d`, 40) });
    push({ id: `pzc${day}e`, at: at + 2 * 3_600_000, who: pick(ALL_ACCOUNTS.filter((a) => a.kinds.includes("skeptic")), `pzce|${day}`), text: `Up every single day for ${streak - 1} days and nobody thought that was weird? I thought it was weird. I said so. Five days ago.`, kind: "market", ...engagement(`pzc${day}e`, 50) });
  }
  // The comeback: a week after the collapse, a new numeral.
  const prev = era.n > 1 && day === era.start ? era.n : 0;
  if (prev) {
    const id = `pzr${day}`;
    push({ id: `${id}h`, at: dayStart + 9 * 3_600_000, who: fundAccount("hedge"), text: `${ponziName(era.n)} is back and its first day looks GREAT. Adding it to the watch list. Lessons were learned. (Not by us.)`, kind: "market", ...engagement(`${id}h`, 30) });
    push({ id, at: dayStart + 8 * 3_600_000, who: pz, text: `Introducing ${ponziName(era.n)}! New fund, new name, same great steady returns. Under new management. (Bernard's cousin, also Bernard.) Doors open now.`, kind: "market", ...engagement(id, 50) });
  }
}

/** Ads: one slot every 40 minutes, about half of them filled by a gear brand. */
export const AD_MS = 40 * 60_000;
const brandAccount = (b: Brand): Account => ({ handle: b.name.replace(/[^A-Za-z]/g, ""), name: b.name, emoji: b.emoji, glyph: `brand-${b.id}`, bio: b.tagline, kinds: [] });
/** The gear brands' accounts (their ads and drops), so they can answer in a thread too. */
export const BRAND_ACCOUNTS: Account[] = [...BRANDS, ...COLLABS].map((b) => ({ ...brandAccount(b), bio: `${b.tagline} A gear brand; it advertises on Critter and takes any criticism personally.` }));
/** A live ad (content.ts): a gear brand's line, with its own picture if it has one. */
export type LiveAd = { id: string; brand: BrandId; text: string; image?: string };
const LIVE_ADS: LiveAd[] = [];
export function setLiveAds(ads: LiveAd[]) {
  LIVE_ADS.length = 0;
  LIVE_ADS.push(...ads);
}
export function adPost(slot: number): Post | null {
  const seed = `ad|${slot}`;
  if (hash01(`${seed}|on`) > 0.5) return null;
  const at = slot * AD_MS + Math.floor(hash01(`${seed}|m`) * AD_MS * 0.8);
  // About one ad in three is a live one, while there are any.
  const live = LIVE_ADS.length && hash01(`${seed}|live`) < 0.35 ? pick(LIVE_ADS, `${seed}|la`) : null;
  const brand = live ? [...BRANDS, ...COLLABS].find((x) => x.id === live.brand) : null;
  if (live && brand) {
    return { id: `ad${slot}`, at, who: brandAccount(brand), text: brand.sym ? `${live.text} $${brand.sym}` : live.text, sym: brand.sym || undefined, kind: "market", ad: brand.id, adImage: live.image, ...engagement(seed, 6) };
  }
  const b = pick(BRANDS, `${seed}|b`);
  return { id: `ad${slot}`, at, who: brandAccount(b), text: `${pick(AD_LINES[b.id as StockBrandId], `${seed}|t`)} $${b.sym}`, sym: b.sym, kind: "market", ad: b.id, ...engagement(seed, 6) };
}

/** The feed up to now, newest first. */
/** The townsfolk posting about the running story (storylines.ts), chapter by chapter. */
export function storyPosts(from: number, now: number): Post[] {
  const out: Post[] = [];
  for (const story of STORIES) {
    if (storyStartAt(story) > now || finaleAt(story) + 3 * 86_400_000 < from) continue;
    story.chapters.forEach((ch, ci) => {
      const t0 = chapterAt(story, ch);
      ch.posts.forEach((sp, pi) => {
        const at = t0 + sp.min * 60_000;
        if (at < from || at > now) return;
        const handle = sp.who === "chip" ? CHIP.handle : castById.get(sp.who)!.handle;
        const who = accountByHandle(handle);
        if (!who) return;
        const id = `st-${story.id}-${ci}-${pi}`;
        out.push({ id, at, who, text: sp.text, kind: sp.who === "chip" ? "chip" : who.badge === "analyst" || who.badge === "bureau" ? "market" : "sighting", story: story.title, ...engagement(id, 30) });
      });
    });
  }
  return out;
}

export function feed(now = Date.now(), hours = FEED_HOURS): Post[] {
  const from = now - hours * 3_600_000;
  const out: Post[] = [];
  for (let s = Math.floor(from / POST_MS); s <= Math.floor(now / POST_MS); s++) {
    const p = sightingPost(s);
    if (p.at >= from && p.at <= now) out.push(p);
    // About every third slot, an analyst too.
    if (hash01(`mslot|${s}`) < 0.33) {
      const at = s * POST_MS + Math.floor(POST_MS * 0.9);
      if (at >= from && at <= now) {
        const m = marketPost(s, at);
        // Analysts don't repeat each other word for word (ignoring the numbers).
        const gist = (t: string) => t.replace(/[\d.,%+−-]+/g, "#");
        if (m && !out.some((o) => o.kind === "market" && gist(o.text) === gist(m.text))) out.push(m);
      }
    }
  }
  // Report day: the Bureau's report, the desk's take, and Chip's special.
  for (const day of new Set([marketDay(from), marketDay(now), marketDay(now) + 1])) {
    const dayStart = day * 86_400_000 + 5 * 3_600_000;
    if (isReportDay(day + 1)) {
      const at = dayStart + 18 * 3_600_000;
      if (at >= from && at <= now) out.push({ id: `rp-pre${day}`, at, who: ANALYSTS[1]!, text: "Reminder: the Bureau's Monthly Cryptid Economy Report drops tomorrow at 10 AM Eastern. Expect big moves in gear, food and pets. Chip will be live. Brace yourselves.", kind: "market", ...engagement(`rp-pre${day}`, 20) });
    }
    if (!isReportDay(day)) continue;
    const at = dayStart + REPORT_MIN * 60_000 + 60_000;
    if (at >= from && at <= now) {
      const words = (["gear", "food", "pets"] as const).map((sec) => `${SECTOR_NAMES[sec]} ${reportOf(sec, day) > 0 ? "▲ raised" : "▼ cut"}`).join(", ");
      out.push({ id: `rp${day}`, at, who: ANALYSTS[1]!, text: `THE MONTHLY REPORT IS OUT. ${words}. Film unaffected. Positions accordingly, everyone. Not financial advice. Somewhat financial advice.`, kind: "market", ...engagement(`rp${day}`, 40) });
    }
    for (let k = 0; k < 6; k++) {
      const s0 = Math.floor((dayStart + REPORT_MIN * 60_000) / SPECIAL_MS) + k;
      const p = chipCall(s0, SPECIAL_MS, true);
      if (p.at >= from && p.at <= now) out.push(p);
    }
  }
  for (let s = Math.floor(from / ROAM_SLOT_MS); s <= Math.floor(now / ROAM_SLOT_MS); s++) {
    const p = roamPost(s);
    if (p && p.at >= from && p.at <= now && !out.some((o) => o.roam && o.text === p.text)) out.push(p);
  }
  // Brand news (brand-events.ts): recalls, earnings, weekend drops.
  for (let day = marketDay(from); day <= marketDay(now); day++) {
    const dayStart = day * 86_400_000 + 5 * 3_600_000;
    const week = weekOf(day);
    const push = (p: Post) => p.at >= from && p.at <= now && out.push(p);
    const r = recallOf(week);
    if (r && r.day === day) {
      const at = dayStart + REPORT_MIN * 60_000 + 2 * 60_000;
      push({ id: `rc${week}`, at, who: BUREAU_DESK, text: `RECALL: ${r.brand.name} is pulling its gear after reports ${recallWhy(week)}. Hunters can send theirs back for a full refund this week (Money › Shops › Brand deals). $${r.brand.sym}`, sym: r.brand.sym, kind: "market", ...engagement(`rc${week}`, 30) });
      const who = pick(ALL_ACCOUNTS.filter((a) => a.kinds.includes("gear") || a.kinds.includes("skeptic")), `rcw|${week}`);
      push({ id: `rc${week}b`, at: at + 25 * 60_000, who, text: pick([`I KNEW something was off about my ${r.brand.name} stuff. I thought it was me.`, `Sending my ${r.brand.name} gear back. Keeping the box. It's a good box.`, `${r.brand.name} recall? I've used mine for a year. That explains a lot of my photos.`], `rct|${week}`), kind: "sighting", ...engagement(`rc${week}b`, 12) });
    }
    const e = earningsOf(week);
    if (e && e.day === day) {
      const at = dayStart + REPORT_MIN * 60_000 + 3 * 60_000;
      const beat = earningsResult(e.brand.sym, day) > 0;
      push({ id: `er${week}`, at, who: ANALYSTS[0]!, text: beat ? `$${e.brand.sym} BEATS. ${e.brand.name} sold more gear than last quarter and is paying shareholders a fat dividend. Hunters are buying. I said so. (I didn't, but I would have.)` : `$${e.brand.sym} misses. ${e.brand.name} sold less gear than last quarter; the dividend's a token. Someone at ${e.brand.name} is having a long lunch.`, sym: e.brand.sym, kind: "market", ...engagement(`er${week}`, 25) });
      push({ id: `er${week}p`, at: dayStart + 9 * 3_600_000, who: ANALYSTS[2]!, text: `Earnings today at 10 AM: $${e.brand.sym} (${e.brand.name}). My model says it depends on whether you all bought their stuff. Did you?`, sym: e.brand.sym, kind: "market", ...engagement(`er${week}p`, 10) });
    }
    fundPosts(day, dayStart, push);
    if (weekdayOf(day) === 4) {
      const d = dropOf(week);
      const at = dayStart + 4 * 3_600_000;
      push({ id: `dr${week}`, at, who: brandAccount(d), text: `WEEKEND DROP: the ${d.name} ${d.tagline} Friday to Sunday only, one per hunter, in the Shops. Then it's gone.`, kind: "market", ad: d.id, ...engagement(`dr${week}`, 30) });
    }
  }
  for (let s = Math.floor(from / AD_MS); s <= Math.floor(now / AD_MS); s++) {
    const p = adPost(s);
    if (p && p.at >= from && p.at <= now) out.push(p);
  }
  out.push(...storyPosts(from, now));
  for (let s = Math.floor(from / CHIP_MS); s <= Math.floor(now / CHIP_MS); s++) {
    const at = s * CHIP_MS + 5 * 60_000;
    if (at >= from && at <= now && onAir(at)) out.push(chipCall(s));
  }
  return out.sort((a, b) => b.at - a.at);
}

/** How Chip's call turned out, once its time is up (null before then). */
export function chipResult(p: Post, now = Date.now()): "right" | "wrong" | null {
  if (p.kind !== "chip" || !p.sym || !p.call) return null;
  const until = judgedAt(p.sym, p.at);
  if (now < until) return null;
  const t = TICKERS.find((k) => k.sym === p.sym)!;
  const went = priceAt(t, until) >= priceAt(t, p.at) ? "up" : "down";
  return went === p.call ? "right" : "wrong";
}

export function ago(at: number, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h`;
}
