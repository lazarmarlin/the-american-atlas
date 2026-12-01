/**
 * The Exchange: a stock market for hunt goods (gear, food, film and pets), worked out from the clock
 * alone, so every phone (and the server) sees the same prices at the same minute without asking.
 *
 * - Each ticker has a close for every market day (marketDay, Eastern), a seeded random walk that
 *   drifts back toward its base (so prices wander but stay sane): a market-wide shock, a sector
 *   shock, its own shock, and now and then a jump with a headline.
 * - During the session (6 AM–10 PM Eastern) the price walks minute by minute from yesterday's
 *   close (plus an opening gap) to today's close: a seeded Brownian bridge, part shared by the whole
 *   market. Before the open it sits at yesterday's close; after the close, at today's.
 * - Film's closes are the film counter's price (filmPrice), so the ticker and the counter agree.
 *
 * Goods sell at the bid (a little under the price): gear and food you carry, local specialties, and
 * cooked bait, which is worth more than what went into it (COOKED_X).
 */
import { filmPrice, marketDay } from "@/lib/photo-market";
import { RECIPES, INGREDIENTS, type Ingredient } from "@/lib/hunt-recipes";
import type { GearKind } from "@/lib/hunt-supplies";
import { EARN_SWING, earningsSign, isEarningsDay, RECALL_SWING, recallOf, recallWhy, weekOf, earningsOf } from "@/lib/brand-events";

export type Sector = "gear" | "food" | "film" | "pets" | "brands";
export type Ticker = {
  sym: string;
  name: string;
  sector: Sector;
  /** Its long-run price, $. */
  base: number;
  /** Daily volatility (log). */
  vol: number;
  /** How much it moves with the market. */
  beta: number;
  /** Shares out, millions (for the market cap). */
  shares: number;
  about: string;
};

export const TICKERS: Ticker[] = [
  { sym: "BINO", name: "Farsight Optical", sector: "gear", base: 42, vol: 0.018, beta: 0.9, shares: 120, about: "Binoculars for birders, hunters and people who are definitely just birders." },
  { sym: "NITE", name: "Owl-Eye Night Systems", sector: "gear", base: 88, vol: 0.026, beta: 1.2, shares: 64, about: "Night vision. Sales spike every full moon and nobody at the company will say why." },
  { sym: "THRM", name: "Heatseeker Thermal", sector: "gear", base: 131, vol: 0.031, beta: 1.4, shares: 40, about: "Thermal cameras. Its quarterly reports are mostly photos of warm raccoons." },
  { sym: "TCAM", name: "Stakeout Camera Corp", sector: "gear", base: 57, vol: 0.022, beta: 1.0, shares: 90, about: "Trail cameras that catch deer, raccoons and, allegedly, other things." },
  { sym: "PLST", name: "Cast & Co. Plaster", sector: "gear", base: 23, vol: 0.015, beta: 0.7, shares: 210, about: "Plaster of Paris, by the bag. A steady dividend and a lot of footprint casts." },
  { sym: "NEWS", name: "Yesterday's News Inc.", sector: "gear", base: 6, vol: 0.035, beta: 0.5, shares: 800, about: "Old newspapers. A penny stock with a loyal following among people who line drawers." },
  { sym: "LENS", name: "Clearview Lensworks", sector: "gear", base: 64, vol: 0.024, beta: 1.1, shares: 75, about: "Hand-ground clear lenses, built one at a time at hardware stores across the country." },
  { sym: "RDAR", name: "Pingback Radar", sector: "gear", base: 39, vol: 0.033, beta: 1.3, shares: 110, about: "Cryptid radar. Has never found a cryptid. Has never been sued for it either." },
  { sym: "RIGS", name: "Backwoods Rigging", sector: "gear", base: 71, vol: 0.021, beta: 1.0, shares: 70, about: "Homemade trail cam rigs: bungee cords, a camera and optimism." },
  { sym: "FLOR", name: "Prairie Mills Flour", sector: "food", base: 18, vol: 0.012, beta: 0.4, shares: 400, about: "Flour from the plains. As boring as stocks get, which is the point." },
  { sym: "MEAT", name: "Butcher's Block Holdings", sector: "food", base: 47, vol: 0.017, beta: 0.6, shares: 150, about: "Meat for diners, delis and bait. Rumored to be Bigfoot's favorite supplier." },
  { sym: "FISH", name: "Great Lakes Fish Co.", sector: "food", base: 34, vol: 0.019, beta: 0.6, shares: 180, about: "Fish from five lakes, one of which may contain a monster." },
  { sym: "PROD", name: "Roadside Produce Partners", sector: "food", base: 15, vol: 0.016, beta: 0.5, shares: 300, about: "Fruit stands and farm stands, rolled up into one company with a lot of tables." },
  { sym: "SUGR", name: "Sweet Tooth Refining", sector: "food", base: 21, vol: 0.014, beta: 0.5, shares: 260, about: "Sugar. Every bait recipe in America seems to need it." },
  { sym: "SPEC", name: "Local Specialties Trust", sector: "food", base: 52, vol: 0.02, beta: 0.7, shares: 95, about: "A trust that owns a little of every regional food you can't get anywhere else." },
  { sym: "BAIT", name: "American Bait & Supper", sector: "food", base: 76, vol: 0.023, beta: 0.9, shares: 85, about: "Cooked bait: worth more than what went into it, especially on a foggy weekend." },
  { sym: "FILM", name: "Silver Halide Film Co.", sector: "film", base: 10, vol: 0.05, beta: 0.6, shares: 500, about: "35mm film, still. Its price is the film counter's price, every day." },
  { sym: "DOGS", name: "Good Boy Kennels", sector: "pets", base: 61, vol: 0.016, beta: 0.6, shares: 140, about: "Dogs of every breed. Has never had a down year in public opinion." },
  { sym: "CATS", name: "Nine Lives Cattery", sector: "pets", base: 55, vol: 0.021, beta: 0.7, shares: 150, about: "Cats. The board meets whenever it feels like it." },
  { sym: "BIRD", name: "Feather & Talon", sector: "pets", base: 44, vol: 0.024, beta: 0.8, shares: 100, about: "Ravens and owls for the discerning cryptid hunter." },
  { sym: "CRTR", name: "Critter Rescue Group", sector: "pets", base: 29, vol: 0.027, beta: 0.9, shares: 160, about: "Ferrets, possums, raccoons (reformed), skunks, bats and one very slow tortoise." },
  { sym: "FARM", name: "Hobby Farm Holdings", sector: "pets", base: 37, vol: 0.02, beta: 0.6, shares: 120, about: "Pygmy goats and truffle pigs, mostly for people with a big backyard." },
  { sym: "JACK", name: "Jackalope Ventures", sector: "pets", base: 120, vol: 0.06, beta: 1.8, shares: 20, about: "Jackalopes. A meme stock. Analysts are divided on whether the product exists." },
  // Equipment brands (brands.ts): their stock moves their gear's price at the shops.
  { sym: "SQCH", name: "Squatchmaster", sector: "brands", base: 148, vol: 0.022, beta: 1.1, shares: 45, about: "Premium everything. The logo is a footprint; the price tag is also a footprint, a large one." },
  { sym: "BLUR", name: "Blurrytech", sector: "brands", base: 12, vol: 0.04, beta: 1.3, shares: 600, about: "Budget optics. Its annual report is one photo, and nobody can tell what it's of." },
  { sym: "WOBL", name: "Wobbleton Tripod Co.", sector: "brands", base: 26, vol: 0.028, beta: 0.9, shares: 180, about: "Tripods, since 1974. The stock wobbles too, which the company calls on-brand." },
  { sym: "DAMP", name: "Probably Waterproof Co.", sector: "brands", base: 33, vol: 0.02, beta: 0.7, shares: 140, about: "Rain covers and housings. Rallies every storm, sinks every sunny week." },
  { sym: "HOOT", name: "Night Owl & Associates", sector: "brands", base: 96, vol: 0.027, beta: 1.2, shares: 55, about: "Night vision and spotlights. The board only meets after 10 PM." },
  { sym: "PETE", name: "Plastercast Pete's", sector: "brands", base: 28, vol: 0.018, beta: 0.6, shares: 160, about: "Plaster kits and coolers. Pete is a real guy, and he'd like you to know that." },
  { sym: "GRNY", name: "Grainy Images Inc.", sector: "brands", base: 9, vol: 0.045, beta: 1.4, shares: 700, about: "Cheap trail cams and lenses. A favorite of hoaxers and very trusting people." },
  { sym: "ABOM", name: "Abominable Supply Co.", sector: "brands", base: 54, vol: 0.016, beta: 0.8, shares: 120, about: "Makes a bit of everything, all of it fine. The safest stock in the sector." },
  { sym: "HOAX", name: "Hoaxmart", sector: "brands", base: 41, vol: 0.05, beta: 1.6, shares: 90, about: "Costumes and ghillie suits. The SEC has questions. So does everyone else." },
  { sym: "SPKY", name: "Spooky Signals Ltd.", sector: "brands", base: 62, vol: 0.034, beta: 1.3, shares: 70, about: "Mics and EMF meters. Quarterly calls are mostly static, which investors find reassuring." },
  { sym: "SKAT", name: "Cheapskate Outdoors", sector: "brands", base: 7, vol: 0.03, beta: 1, shares: 900, about: "Discount gear. Its stock is cheap too, but nobody's sure it's a bargain." },
  { sym: "RUMR", name: "The Weekly Rumor", sector: "brands", base: 18, vol: 0.038, beta: 0.8, shares: 220, about: "A newspaper of sightings. Sells best right after nobody can confirm anything." },
];
export const tickerBySym = new Map(TICKERS.map((t) => [t.sym, t]));
export const SECTOR_NAMES: Record<Sector, string> = { gear: "Gear", food: "Food", film: "Film", pets: "Pets", brands: "Brands" };

export const OPEN_MIN = 6 * 60;
export const CLOSE_MIN = 22 * 60;
const SESSION = CLOSE_MIN - OPEN_MIN;
/** Day one of the market's history (2024-01-01, Eastern: years of charts before the game). */
const EPOCH = marketDay(Date.UTC(2024, 0, 1, 17));
const REVERT = 0.04;

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return (((h ^ (h >>> 15)) >>> 0) + 0.5) / 4294967297;
}
/** A seeded standard normal. */
function normal(s: string) {
  return Math.sqrt(-2 * Math.log(hash01(`${s}|a`))) * Math.cos(2 * Math.PI * hash01(`${s}|b`));
}

/** Minutes into the market day (Eastern, the same clock as marketDay). */
export function marketMinute(at = Date.now()) {
  return Math.floor((((at - 5 * 3_600_000) % 86_400_000) + 86_400_000) % 86_400_000 / 60_000);
}
export function marketOpen(at = Date.now()) {
  const m = marketMinute(at);
  return m >= OPEN_MIN && m < CLOSE_MIN;
}

/** A day's jump for a ticker (rare), as a log move, or 0. */
function jumpOf(sym: string, day: number) {
  if (hash01(`jump|${sym}|${day}`) >= 0.015) return 0;
  return normal(`jumpsize|${sym}|${day}`) * 0.1 + (hash01(`jumpsign|${sym}|${day}`) < 0.5 ? -0.06 : 0.06);
}

// --- Bureau report days: the first Thursday of each month, the Bureau's Monthly Cryptid Economy
// Report comes out and every sector swings hard (REPORT_SWING or so, either way), each ticker
// a little differently. From REPORT_START on (earlier prices stay as they were).

export const REPORT_START = marketDay(Date.UTC(2026, 11, 1, 17));
export const REPORT_SWING = 0.09;
/** The report comes out at 10 AM Eastern. */
export const REPORT_MIN = 10 * 60;
/** Is this market day a report day (the first Thursday of its month)? */
export function isReportDay(day: number) {
  if (day < REPORT_START) return false;
  const d = new Date(day * 86_400_000 + 12 * 3_600_000);
  return d.getUTCDay() === 4 && d.getUTCDate() <= 7;
}
/** The next report day on or after a market day. */
export function nextReportDay(day: number) {
  let d = Math.max(day, REPORT_START);
  while (!isReportDay(d)) d++;
  return d;
}
/** A sector's report: up or down, and how hard (log move). */
export function reportOf(sector: Sector, day: number) {
  const sign = hash01(`report|${sector}|${day}`) < 0.5 ? -1 : 1;
  return sign * REPORT_SWING * (0.7 + 0.6 * hash01(`reportsize|${sector}|${day}`));
}
function bureauShock(t: Ticker, day: number) {
  if (t.sym === "FILM" || !isReportDay(day)) return 0;
  return reportOf(t.sector, day) * (0.75 + 0.5 * hash01(`reportown|${t.sym}|${day}`));
}
/** A brand recalled today (brand-events.ts): down hard at 10 AM. */
function recallShock(t: Ticker, day: number) {
  if (t.sector !== "brands") return 0;
  const r = recallOf(weekOf(day));
  return r && r.day === day && r.brand.sym === t.sym ? RECALL_SWING : 0;
}
/** A brand's earnings day: beat or miss (the server's call, sent as demand "E:<sym>"), at 10 AM. */
export function earningsResult(sym: string, day: number) {
  return isEarningsDay(sym, day) ? earningsSign(sym, day, demand[String(day)]?.[`E:${sym}`]) : 0;
}
function earningsShock(t: Ticker, day: number) {
  if (t.sector !== "brands") return 0;
  return earningsResult(t.sym, day) * EARN_SWING;
}
/** Everything that lands at 10 AM: the Bureau's report, a recall, earnings. */
function reportShock(t: Ticker, day: number) {
  return bureauShock(t, day) + recallShock(t, day) + earningsShock(t, day);
}

// --- Players move the market (a little): the server counts each day's net buying and selling per
// ticker (goods sold, shares bought and sold; each player's say capped) and turns it into a push on
// the next day's close, at most DEMAND_MAX either way. Phones fetch those pushes once a day
// (marketDemand); everything else still comes from the clock, so everyone sees the same prices.

export const DEMAND_MAX = 0.03;
/** A day's pushes: day → ticker → log move. */
export type Demand = Record<string, Record<string, number>>;
let demand: Demand = {};
export function setDemand(next: Demand) {
  if (JSON.stringify(next) === JSON.stringify(demand)) return;
  demand = next;
  closes.clear();
  sessions.clear();
}
export const demandOn = (sym: string, day: number) => demand[String(day)]?.[sym] ?? 0;
// (Earnings results ride along as "E:<sym>": ±1, read by earningsResult, not a push.)
/** From a day's net units (summed, each player capped) to the push on the next day's close. */
export const pushFrom = (net: number) => DEMAND_MAX * Math.tanh(net / 60);

// Log-closes from EPOCH, kept per ticker as they're worked out.
const closes = new Map<string, number[]>();
function logClose(t: Ticker, day: number): number {
  if (t.sym === "FILM") return Math.log(filmPrice(day) / t.base);
  const d = Math.max(0, day - EPOCH);
  let list = closes.get(t.sym);
  if (!list) closes.set(t.sym, (list = [0]));
  for (let i = list.length; i <= d; i++) {
    const at = EPOCH + i;
    const shock = t.vol * (0.45 * t.beta * normal(`mkt|${at}`) + 0.45 * normal(`sector|${t.sector}|${at}`) + 0.8 * normal(`own|${t.sym}|${at}`));
    list.push(list[i - 1]! * (1 - REVERT) + shock + jumpOf(t.sym, at) + demandOn(t.sym, at) + reportShock(t, at));
  }
  return list[d]!;
}
export function closeOn(t: Ticker, day: number) {
  return t.base * Math.exp(logClose(t, day));
}

// A day's session, minute by minute (log prices), kept for the last few days.
type Session = { path: Float64Array; volume: Float64Array };
const sessions = new Map<string, Session>();
function sessionOf(t: Ticker, day: number): Session {
  const key = `${t.sym}|${day}`;
  const hit = sessions.get(key);
  if (hit) return hit;
  const from = logClose(t, day - 1);
  const to = logClose(t, day);
  const open = from + normal(`gap|${t.sym}|${day}`) * t.vol * 0.3;
  const sMin = (t.vol * 0.7) / Math.sqrt(SESSION);
  const walk = new Float64Array(SESSION + 1);
  const volume = new Float64Array(SESSION + 1);
  for (let j = 1; j <= SESSION; j++) {
    const n = 0.5 * t.beta * normal(`mmin|${day}|${j}`) + 0.85 * normal(`min|${t.sym}|${day}|${j}`);
    walk[j] = walk[j - 1]! + sMin * n;
    // Busy at the open and the close, quiet at midday (the usual U), more on a big move.
    const x = j / SESSION;
    const u = 0.6 + 2.2 * (x - 0.5) * (x - 0.5) * 4;
    volume[j] = volume[j - 1]! + t.shares * 1000 * 0.004 * u * (0.6 + Math.abs(n)) / SESSION * 60;
  }
  // Report day: the report's move lands all at once at 10 AM (and the volume with it).
  const report = reportShock(t, day);
  const at10 = REPORT_MIN - OPEN_MIN;
  if (report) for (let j = at10; j <= SESSION; j++) volume[j] = volume[j]! + t.shares * 1000 * 0.08 * Math.min(1, (j - at10 + 1) / 30);
  const path = new Float64Array(SESSION + 1);
  for (let k = 0; k <= SESSION; k++) path[k] = open + (to - report - open) * (k / SESSION) + (walk[k]! - (k / SESSION) * walk[SESSION]!) + (k >= at10 ? report : 0);
  path[SESSION] = to;
  const s = { path, volume };
  sessions.set(key, s);
  if (sessions.size > TICKERS.length * 8) sessions.delete(sessions.keys().next().value!);
  return s;
}

export type Quote = {
  t: Ticker;
  price: number;
  prevClose: number;
  change: number;
  pct: number;
  open: number | null;
  high: number;
  low: number;
  /** Shares traded today so far. */
  volume: number;
  open_: boolean;
};

/** A ticker's price at a moment. */
export function priceAt(t: Ticker, at = Date.now()) {
  const day = marketDay(at);
  const m = marketMinute(at);
  if (m < OPEN_MIN) return closeOn(t, day - 1);
  if (m >= CLOSE_MIN) return closeOn(t, day);
  return t.base * Math.exp(sessionOf(t, day).path[m - OPEN_MIN]!);
}

export function quote(t: Ticker, at = Date.now()): Quote {
  const day = marketDay(at);
  const m = marketMinute(at);
  const prevClose = closeOn(t, day - 1);
  const price = priceAt(t, at);
  const upto = m < OPEN_MIN ? -1 : Math.min(SESSION, m - OPEN_MIN);
  let high = price;
  let low = price;
  let volume = 0;
  let open: number | null = null;
  if (upto >= 0) {
    const s = sessionOf(t, day);
    open = t.base * Math.exp(s.path[0]!);
    for (let k = 0; k <= upto; k++) {
      const p = t.base * Math.exp(s.path[k]!);
      if (p > high) high = p;
      if (p < low) low = p;
    }
    volume = Math.round(s.volume[upto]!);
  }
  const change = price - prevClose;
  return { t, price, prevClose, change, pct: (change / prevClose) * 100, open, high, low, volume, open_: m >= OPEN_MIN && m < CLOSE_MIN };
}

/** Today's session so far, every `step` minutes (for the 1D chart). */
export function intraday(t: Ticker, at = Date.now(), step = 5): number[] {
  const day = marketDay(at);
  const m = marketMinute(at);
  if (m < OPEN_MIN) return [closeOn(t, day - 1)];
  const s = sessionOf(t, day);
  const upto = Math.min(SESSION, m - OPEN_MIN);
  const out: number[] = [];
  for (let k = 0; k <= upto; k += step) out.push(t.base * Math.exp(s.path[k]!));
  out.push(priceAt(t, at));
  return out;
}

/** The last `days` closes up to yesterday, then the price now. */
export function history(t: Ticker, days: number, at = Date.now()): number[] {
  const day = marketDay(at);
  const out: number[] = [];
  for (let d = day - days; d < day; d++) out.push(closeOn(t, d));
  out.push(priceAt(t, at));
  return out;
}

/** Five days at hourly steps (for the 5D chart). */
export function fiveDay(t: Ticker, at = Date.now()): number[] {
  const day = marketDay(at);
  const out: number[] = [];
  for (let d = day - 4; d < day; d++) {
    const s = sessionOf(t, d);
    for (let k = 0; k <= SESSION; k += 60) out.push(t.base * Math.exp(s.path[k]!));
  }
  return [...out, ...intraday(t, at, 60)];
}

export function yearRange(t: Ticker, at = Date.now()) {
  const h = history(t, 365, at);
  return { low: Math.min(...h), high: Math.max(...h) };
}

/** The Field Index (FLD): every ticker, each weighted to its base, scaled to 1,000. */
export function fieldIndexAt(at = Date.now()) {
  return (TICKERS.reduce((a, t) => a + priceAt(t, at) / t.base, 0) / TICKERS.length) * 1000;
}
export function fieldIndexPrev(at = Date.now()) {
  const day = marketDay(at);
  return (TICKERS.reduce((a, t) => a + closeOn(t, day - 1) / t.base, 0) / TICKERS.length) * 1000;
}
export function fieldIntraday(at = Date.now(), step = 10) {
  const day = marketDay(at);
  const m = marketMinute(at);
  if (m < OPEN_MIN) return [fieldIndexPrev(at)];
  const upto = Math.min(SESSION, m - OPEN_MIN);
  const out: number[] = [];
  for (let k = 0; k <= upto; k += step) out.push((TICKERS.reduce((a, t) => a + Math.exp(sessionOf(t, day).path[k]!), 0) / TICKERS.length) * 1000);
  out.push(fieldIndexAt(at));
  return out;
}

// --- News: the day's big movers and jumps, each at a seeded minute (shown once it's past).

const UP: Record<Sector, string[]> = {
  gear: ["{name} jumps after a blurry video from {state} goes viral", "{name} rallies on rumors the Bureau is re-equipping", "Hunters stock up: {name} climbs", "{name} beats expectations; CEO credits 'a feeling in the woods'"],
  food: ["{name} rises as bait season heats up", "Foggy forecast lifts {name}", "{name} up after a celebrity chef mentions it on a podcast", "Diners report record pie sales; {name} gains"],
  film: ["Film rallies as everyone suddenly wants a clear photo", "{name} up: a big order from 'a guy in Ohio'"],
  pets: ["{name} climbs as Delivery System sightings rise", "Adoptions surge; {name} up", "{name} gains after a pet wins a county fair"],
  brands: ["{name} jumps after an influencer in {state} swears by it", "{name} up on a big order from the Bureau", "{name} rallies: 'our best quarter since the lawsuit,' says CEO"],
};
const DOWN: Record<Sector, string[]> = {
  gear: ["{name} slides after a product recall (it was upside down)", "{name} falls as a sunny week leaves nobody believing anything", "Profit-taking by a guy named Doug weighs on {name}", "{name} drops: shipment lost in a swamp"],
  food: ["{name} slips on a glut at farm stands", "{name} falls after a health inspector visits", "Sunny skies, fewer hunters: {name} down"],
  film: ["Film slips as everyone checks their old photos instead", "{name} down after a warehouse leak (it was the roof)"],
  pets: ["{name} slips as the Delivery System goes quiet", "{name} down after a stray shortage", "{name} falls: 'nobody wants a goat this week,' says analyst"],
  brands: ["{name} slides after a product review titled 'Why?'", "{name} down: a recall in {state} (it was on fire)", "{name} falls as a rival undercuts it by a dollar"],
};
const STATES = ["West Virginia", "Oregon", "New Jersey", "Michigan", "Texas", "Ohio", "Maine", "Montana"];

export type Headline = { at: number; sym: string; text: string; up: boolean };

/** Today's headlines that have happened by now, newest first. */
export function headlines(at = Date.now()): Headline[] {
  const day = marketDay(at);
  const dayStart = Math.floor(at / 60_000) * 60_000 - marketMinute(at) * 60_000;
  const moves = TICKERS.map((t) => {
    const r = logClose(t, day) - logClose(t, day - 1);
    return { t, r, z: Math.abs(r) / t.vol, jump: jumpOf(t.sym, day) !== 0 };
  });
  const picked = moves.filter((m) => m.jump || m.z > 1.4).sort((a, b) => b.z - a.z).slice(0, 6);
  const out: Headline[] = [];
  for (const m of picked) {
    const list = (m.r >= 0 ? UP : DOWN)[m.t.sector];
    const text = list[Math.floor(hash01(`news|${m.t.sym}|${day}`) * list.length)]!
      .replace("{name}", m.t.name)
      .replace("{state}", STATES[Math.floor(hash01(`newsstate|${m.t.sym}|${day}`) * STATES.length)]!);
    const minute = OPEN_MIN + Math.floor(hash01(`newsmin|${m.t.sym}|${day}`) * (SESSION - 60));
    const when = dayStart + minute * 60_000;
    if (when <= at) out.push({ at: when, sym: m.t.sym, text, up: m.r >= 0 });
  }
  if (isReportDay(day) && marketMinute(at) >= REPORT_MIN) {
    for (const sector of ["gear", "food", "pets"] as Sector[]) {
      const r = reportOf(sector, day);
      const sym = TICKERS.find((t) => t.sector === sector)!.sym;
      out.push({ at: dayStart + REPORT_MIN * 60_000, sym, text: `Bureau report: ${SECTOR_NAMES[sector]} outlook ${r > 0 ? "raised" : "cut"}; sector ${r > 0 ? "soars" : "tumbles"}`, up: r > 0 });
    }
  }
  if (marketMinute(at) >= REPORT_MIN) {
    const r = recallOf(weekOf(day));
    if (r && r.day === day) out.push({ at: dayStart + REPORT_MIN * 60_000, sym: r.brand.sym, text: `RECALL: ${r.brand.name} pulls its gear after reports ${recallWhy(weekOf(day))}`, up: false });
    const e = earningsOf(weekOf(day));
    if (e && e.day === day) {
      const beat = earningsResult(e.brand.sym, day) > 0;
      out.push({ at: dayStart + REPORT_MIN * 60_000, sym: e.brand.sym, text: beat ? `${e.brand.name} beats on earnings; dividend raised` : `${e.brand.name} misses on earnings; small dividend, smaller smiles`, up: beat });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

// --- Goods: what your things are worth at the market price.

/** Cooked bait is worth this much more than what went into it. */
export const COOKED_X = 1.6;
/** Sold at the bid: a little under the price. */
export const BID_X = 0.97;
const GEAR_VALUE: Record<GearKind, [string, number]> = {
  binoculars: ["BINO", 6],
  "night-vision": ["NITE", 9],
  thermal: ["THRM", 12],
  "trail-cam": ["TCAM", 8],
  "plaster-kit": ["PLST", 5],
  newspaper: ["NEWS", 2],
};
const FOOD_VALUE: Record<Ingredient, [string, number]> = {
  flour: ["FLOR", 1.5],
  meat: ["MEAT", 2.5],
  fish: ["FISH", 3],
  produce: ["PROD", 1.5],
  sugar: ["SUGR", 1.2],
};
const SPECIAL_VALUE = 3;
/** Things you build on the phone: a clear lens, a radar, a trail cam rig (ready, not out). */
export const CRAFTED = { lens: ["LENS", 10], radar: ["RDAR", 7], rig: ["RIGS", 14] } as const;
export type Crafted = keyof typeof CRAFTED;

/** The ticker and list value of a bag item ("gear:binoculars", "ing:fish", "spec:…", "bait:Pasty", "craft:lens"). */
export function goodOf(item: string): { sym: string; value: number } | null {
  const [kind, ...rest] = item.split(":");
  const name = rest.join(":");
  if (kind === "gear" && name in GEAR_VALUE) {
    const [sym, value] = GEAR_VALUE[name as GearKind];
    return { sym, value };
  }
  if (kind === "ing" && (INGREDIENTS as string[]).includes(name)) {
    const [sym, value] = FOOD_VALUE[name as Ingredient];
    return { sym, value };
  }
  if (kind === "spec" && name) return { sym: "SPEC", value: SPECIAL_VALUE };
  if (kind === "bait") {
    const recipe = RECIPES[name];
    if (!recipe) return null;
    const parts = Object.entries(recipe.needs).reduce((a, [ing, n]) => a + FOOD_VALUE[ing as Ingredient][1] * (n ?? 0), 0) + (recipe.special ? SPECIAL_VALUE : 0);
    return { sym: "BAIT", value: parts * COOKED_X };
  }
  if (kind === "craft" && name in CRAFTED) {
    const [sym, value] = CRAFTED[name as Crafted];
    return { sym, value };
  }
  return null;
}

/** What one sells for now (whole Bounty Bucks, at least $1). */
export function sellValue(item: string, at = Date.now()): number | null {
  const g = goodOf(item);
  const t = g && tickerBySym.get(g.sym);
  if (!g || !t) return null;
  return Math.max(1, Math.round(g.value * (priceAt(t, at) / t.base) * BID_X));
}

// --- How much of a thing one player can sell in a day (the Federal Bureau of Resale Oversight).
// About SALE_DOLLARS' worth at today's price (cheap things more, dear things fewer), fewer when
// its ticker is down (a glut: nobody's buying), and halved if you sold your whole limit yesterday.

export const SALE_DOLLARS = 40;
/** A day's limit before yesterday's selling is counted. */
function baseLimit(item: string, at: number): number {
  const g = goodOf(item);
  const t = g && tickerBySym.get(g.sym);
  const each = sellValue(item, at);
  if (!g || !t || !each) return 0;
  const base = Math.max(2, Math.min(20, Math.floor(SALE_DOLLARS / each)));
  const glut = Math.max(0.4, Math.min(1.2, (priceAt(t, at) / t.base) ** 2));
  return Math.max(1, Math.floor(base * glut));
}
/** How many of this item you can sell today, given how many you sold yesterday. */
export function saleLimit(item: string, soldYesterday = 0, at = Date.now()): number {
  const today = baseLimit(item, at);
  const yesterday = Math.max(1, baseLimit(item, at - 86_400_000));
  const tired = 1 - 0.5 * Math.min(1, soldYesterday / yesterday);
  return Math.max(1, Math.floor(today * tired));
}
/** Things built at home flood the market: each one sold counts this much toward tomorrow's price. */
export const CRAFTED_WEIGHT = 3;

// --- Shareholder perks: own enough of a ticker and it helps in the field (10, 25, 50 shares).
export const PERK_TIERS = [10, 25, 50];
export const tierOf = (shares: number) => PERK_TIERS.filter((t) => shares >= t).length;
export const GEAR_SYMS = ["BINO", "NITE", "THRM", "TCAM", "PLST"];
export const FOOD_PERK: Record<string, string> = { FLOR: "flour", MEAT: "meat", FISH: "fish", PROD: "produce", SUGR: "sugar" };
export const PET_PERK: Record<string, string[]> = {
  DOGS: ["hound"],
  CATS: ["cat"],
  BIRD: ["raven", "owl", "bat", "parrot"],
  CRTR: ["ferret", "possum", "raccoon", "skunk", "tortoise"],
  FARM: ["goat", "pig"],
  JACK: ["jackalope"],
};
type Shares = Record<string, number>;
/** Off the outfitters' gear and kit: 5% a tier, from your best gear stock. */
export const outfitterOff = (shares: Shares) => 0.05 * Math.max(0, ...GEAR_SYMS.map((s) => tierOf(shares[s] ?? 0)));
/** Cooking time with BAIT shares: 5% faster a tier. */
export const cookX = (shares: Shares) => 1 - 0.05 * tierOf(shares.BAIT ?? 0);
/** Pet XP with shares in that kind of pet: +10% a tier. */
export const petXpX = (shares: Shares, species: string) => 1 + 0.1 * Math.max(0, ...Object.entries(PET_PERK).filter(([, sp]) => sp.includes(species)).map(([sym]) => tierOf(shares[sym] ?? 0)));
/** A second helping of an ingredient at pickups: 5% a tier with that food's shares. */
export const helpingChance = (shares: Shares, ingredient: string) => 0.05 * Math.max(0, ...Object.entries(FOOD_PERK).filter(([, ing]) => ing === ingredient).map(([sym]) => tierOf(shares[sym] ?? 0)));

/** What a ticker's shares do for you, at a tier (1–3), in words; null if nothing. */
export function perkText(sym: string, tier: number): string | null {
  const t = Math.max(1, tier);
  if (GEAR_SYMS.includes(sym)) return `${5 * t}% off gear and kit at the outfitters`;
  if (sym === "BAIT") return `Bait cooks ${5 * t}% faster`;
  if (FOOD_PERK[sym]) return `${5 * t}% chance of a second helping of ${FOOD_PERK[sym]} at pickups`;
  if (PET_PERK[sym]) return `+${10 * t}% XP for your ${sym === "DOGS" ? "dog" : sym === "CATS" ? "cat" : sym === "BIRD" ? "raven, owl, bat or parrot" : sym === "FARM" ? "goat or pig" : sym === "JACK" ? "jackalope" : "critter"}`;
  return null;
}
