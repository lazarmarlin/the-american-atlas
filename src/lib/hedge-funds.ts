/**
 * Hedge funds (shared by the phone and the server, from the clock, so everyone sees the same thing).
 *
 * The house funds: gag-named, each trading the real Exchange tickers its own way, so its unit price
 * (NAV) follows the market everyone sees. A fund rebalances every day at the open; its NAV moves
 * with its holdings through the day. Fees: a management fee folded into the NAV every day, and a
 * performance fee (a share of your profit) taken when you cash out. Money's locked in for a few days
 * after you put it in.
 *
 * Ponzi Pines Capital is different: its "returns" are made up (smooth, steady, too good), and every
 * month or two it collapses. Investors get back a few cents on the dollar. There are warning signs
 * for those who look (an auditor quits, a yacht, the Bureau asks questions), and the day before it
 * goes, redemptions are "paused". A week later it's back, under a new numeral.
 *
 * Player funds (funds.ts) price their units the same way (cash plus holdings), but from the
 * database: they're real money in real shares.
 */
import { closeOn, marketMinute, OPEN_MIN, priceAt, tickerBySym, TICKERS, type Ticker } from "@/lib/exchange";
import { earningsOf, recallOf, weekOf } from "@/lib/brand-events";
import { marketDay } from "@/lib/photo-market";

function hash01(t: string) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export type FundId = "sasquatch" | "inverse" | "arb" | "lazy" | "ponzi" | "hedge";
export type Fund = {
  id: FundId;
  name: string;
  manager: string;
  handle: string;
  pitch: string;
  /** How it picks, in a line. */
  how: string;
  /** A year's management fee, and the performance fee (share of profit), as fractions. */
  mgmt: number;
  perf: number;
  emoji: string;
};

export const FUNDS: Fund[] = [
  { id: "sasquatch", name: "Sasquatch Capital Partners", manager: "Brock Hollingsworth III", handle: "SasquatchCap", pitch: "We buy what's going up. We call it conviction.", how: "Buys the four tickers that rose the most over the last week.", mgmt: 0.02, perf: 0.2, emoji: "🦍" },
  { id: "inverse", name: "Inverse Chip Fund", manager: "Dana Contrario", handle: "InverseChip", pitch: "Whatever Chip Hollister says, we do the opposite. Mostly works.", how: "Takes the other side of Chip's picks for the day.", mgmt: 0.02, perf: 0.2, emoji: "🙃" },
  { id: "arb", name: "Brand Arbitrage Bros.", manager: "Chad & Thad Pemberton", handle: "ArbBros", pitch: "Two brothers. One spreadsheet. Zero sleep.", how: "Holds the gear brands, heavy on the one reporting this week, out of anything recalled.", mgmt: 0.02, perf: 0.25, emoji: "👬" },
  { id: "lazy", name: "Lazy River Index Fund", manager: "Gus (asleep)", handle: "LazyRiverGus", pitch: "Buys a little of everything and takes a nap. Low fees, no surprises.", how: "A little of every ticker but film, in equal parts.", mgmt: 0.005, perf: 0.1, emoji: "🛶" },
  { id: "hedge", name: "The Hedgefund Hedgefund", manager: "Hedgeworth Hedgington IV", handle: "HedgeHedge", pitch: "We hedge the hedge funds. You pay our fees on top of their fees. That's the hedge.", how: "Buys the two hedge funds that did best last week, every day. Yes, including that one.", mgmt: 0.03, perf: 0.3, emoji: "🌳" },
  { id: "ponzi", name: "Ponzi Pines Capital", manager: "Bernard Pines", handle: "PonziPines", pitch: "Steady returns. Every single day. Don't ask how.", how: "Proprietary. Very proprietary.", mgmt: 0.01, perf: 0.2, emoji: "🌲" },
];
export const fundById = new Map(FUNDS.map((f) => [f.id, f]));

/** The funds open here (earlier days: a flat $10). Monday Nov 30, 2026. */
export const FUNDS_START = marketDay(Date.UTC(2026, 10, 30, 17));
export const START_NAV = 10;
export const LOCK_DAYS = 3;
export const MIN_IN = 10;
export const MAX_IN = 5000;

const tradable = TICKERS.filter((t) => t.sym !== "FILM");
const ret = (t: Ticker, d: number) => closeOn(t, d) / closeOn(t, d - 1) - 1;

/** A house fund's holdings for a day: tickers and weights (adding to 1), decided at the open. */
export function weightsOf(id: FundId, d: number): [Ticker, number][] {
  if (id === "lazy") return tradable.map((t) => [t, 1 / tradable.length]);
  if (id === "sasquatch") {
    const top = [...tradable].sort((a, b) => closeOn(b, d - 1) / closeOn(b, d - 6) - closeOn(a, d - 1) / closeOn(a, d - 6)).slice(0, 4);
    return top.map((t) => [t, 0.25]);
  }
  if (id === "inverse") {
    // Chip's picks for the day (a handful of tickers), and the other side of each: he's wrong about
    // two times in three, so the other side's right about as often. Long only: what he says goes down.
    const picks = [0, 1, 2, 3, 4, 5].map((i) => tradable[Math.floor(hash01(`invchip|${d}|${i}`) * tradable.length)]!);
    const buy = [...new Set(picks)].filter((t) => {
      const really = ret(t, d) >= 0 ? 1 : -1;
      const chipSays = hash01(`invchipright|${d}|${t.sym}`) < 0.35 ? really : -really;
      return chipSays < 0;
    });
    const hold = buy.length ? buy : tradable;
    return hold.map((t) => [t, 1 / hold.length]);
  }
  if (id === "arb") {
    const w = weekOf(d);
    const recalled = recallOf(w);
    const brands = tradable.filter((t) => t.sector === "brands" && !(recalled && d >= recalled.day && recalled.brand.sym === t.sym));
    const e = earningsOf(w);
    const heavy = e && d <= e.day ? e.brand.sym : null;
    const parts = brands.map((t) => [t, t.sym === heavy ? 4 : 1] as [Ticker, number]);
    const sum = parts.reduce((n, [, x]) => n + x, 0);
    return parts.map(([t, x]) => [t, x / sum]);
  }
  return [];
}

// --- Ponzi Pines: eras (each launch until its collapse, then a week shut)

export const PONZI_DAILY = 0.0045;
export const PONZI_LEFT = 0.08;
export const PONZI_SHUT_DAYS = 7;
export type Era = { n: number; start: number; collapse: number };
const eras: Era[] = [];
export function eraOf(d: number): Era {
  if (!eras.length) eras.push({ n: 1, start: FUNDS_START, collapse: FUNDS_START + 35 + Math.floor(hash01("ponzi|1") * 35) });
  while (eras[eras.length - 1]!.collapse + PONZI_SHUT_DAYS <= d) {
    const last = eras[eras.length - 1]!;
    const n = last.n + 1;
    const start = last.collapse + PONZI_SHUT_DAYS;
    eras.push({ n, start, collapse: start + 35 + Math.floor(hash01(`ponzi|${n}`) * 35) });
  }
  return [...eras].reverse().find((e) => e.start <= d) ?? eras[0]!;
}
/** Development only (browser tests, server side): Ponzi Pines' current era collapses today. */
export function devCollapseNow(d = marketDay()) {
  const e = eraOf(d);
  if (e.collapse > d) e.collapse = d;
}
/** Development only: Ponzi Pines' current era collapses in n days (to stage the warning days). */
export function devCollapseIn(n: number, d = marketDay()) {
  const e = eraOf(d);
  e.collapse = d + n;
}
export const eraByN = (n: number) => {
  eraOf(FUNDS_START);
  while (eras[eras.length - 1]!.n < n) eraOf(eras[eras.length - 1]!.collapse + PONZI_SHUT_DAYS);
  return eras.find((e) => e.n === n)!;
};
const roman = (n: number) => ["", "", " II", " III", " IV", " V", " VI", " VII", " VIII", " IX", " X"][n] ?? ` ${n}`;
export const ponziName = (n: number) => `Ponzi Pines Capital${roman(n)}`;
/** Ponzi's made-up NAV: smooth, up every day (a hair of wiggle, never down). */
function ponziNav(era: Era, d: number) {
  let nav = START_NAV;
  for (let i = era.start; i <= Math.min(d, era.collapse - 1); i++) nav *= 1 + PONZI_DAILY + hash01(`pz|${i}`) * 0.0012;
  return d >= era.collapse ? nav * PONZI_LEFT : nav;
}
/** Where Ponzi Pines stands on a day: open, gated (the day before), collapsed, or shut. */
export function ponziState(d = marketDay()) {
  const era = eraOf(d);
  const toGo = era.collapse - d;
  return { era, gated: toGo === 1, collapsed: d >= era.collapse, shut: d >= era.collapse, toGo };
}

// --- The Hedgefund Hedgefund: a fund of the other house funds

const UNDERLYING: FundId[] = ["sasquatch", "inverse", "arb", "lazy", "ponzi"];
/** A house fund's return on a day (Ponzi: its era's; nothing while it's shut). */
export function fundReturn(id: FundId, d: number) {
  if (id === "ponzi") {
    const e = eraOf(d);
    if (d < e.start || d > e.collapse) return 0;
    return navClose("ponzi", d, e.n) / (d === e.start ? START_NAV : navClose("ponzi", d - 1, e.n)) - 1;
  }
  return navClose(id, d) / navClose(id, d - 1) - 1;
}
/** Its two picks for a day: the funds that did best over the five days before (open ones only). */
export function hedgePicks(d: number): FundId[] {
  const week = (id: FundId) => [1, 2, 3, 4, 5].reduce((n, k) => n * (1 + fundReturn(id, d - k)), 1);
  const open = UNDERLYING.filter((id) => id !== "ponzi" || !ponziState(d).shut);
  return [...open].sort((a, b) => week(b) - week(a)).slice(0, 2);
}

// --- NAV

const navs = new Map<string, number[]>();
/** A house fund's NAV at a day's close (Ponzi: its era's). */
export function navClose(id: FundId, d: number, era?: number): number {
  if (id === "ponzi") return ponziNav(era ? eraByN(era) : eraOf(d), d);
  if (d < FUNDS_START) return START_NAV;
  const f = fundById.get(id)!;
  let list = navs.get(id);
  if (!list) navs.set(id, (list = []));
  for (let i = list.length; i <= d - FUNDS_START; i++) {
    const day = FUNDS_START + i;
    const prev = i ? list[i - 1]! : START_NAV;
    const r = id === "hedge" ? hedgePicks(day).reduce((n, p) => n + 0.5 * fundReturn(p, day), 0) : weightsOf(id, day).reduce((n, [t, w]) => n + w * ret(t, day), 0);
    list.push(prev * (1 + r) * (1 - f.mgmt / 365));
  }
  return list[d - FUNDS_START]!;
}
/** The NAV now: yesterday's close, moved by what it holds today. */
export function navAt(id: FundId, at = Date.now(), era?: number): number {
  const d = marketDay(at);
  if (id === "ponzi") {
    const e = era ? eraByN(era) : eraOf(d);
    if (d >= e.collapse) return ponziNav(e, d);
    if (d < e.start) return START_NAV;
    // Smooth through the day too.
    const prev = d > e.start ? ponziNav(e, d - 1) : START_NAV;
    const frac = Math.min(1, Math.max(0, (marketMinute(at) - OPEN_MIN) / (16 * 60)));
    return prev + (ponziNav(e, d) - prev) * frac;
  }
  if (d < FUNDS_START) return START_NAV;
  const prev = navClose(id, d - 1);
  if (id === "hedge") {
    // Its picks, as they stand right now (Ponzi: from its own day's start).
    const live = hedgePicks(d).reduce((n, p) => {
      if (p === "ponzi") {
        const e = eraOf(d);
        return n + 0.5 * (navAt("ponzi", at, e.n) / (d === e.start ? START_NAV : navClose("ponzi", d - 1, e.n)) - 1);
      }
      return n + 0.5 * (navAt(p, at) / navClose(p, d - 1) - 1);
    }, 0);
    return prev * (1 + live);
  }
  const live = weightsOf(id, d).reduce((n, [t, w]) => n + w * (priceAt(t, at) / closeOn(t, d - 1) - 1), 0);
  return prev * (1 + live);
}
/** A fund's daily closes for a chart (last n days). */
export function navHistory(id: FundId, n = 30, d = marketDay()) {
  const out: { day: number; nav: number }[] = [];
  const era = id === "ponzi" ? eraOf(d) : null;
  for (let day = Math.max(FUNDS_START, era?.start ?? 0, d - n); day < d; day++) out.push({ day, nav: navClose(id, day, era?.n) });
  return out;
}
/** A fund's unit key: Ponzi's by era (units in a collapsed era stay worth what's left). */
export const unitKey = (id: FundId, d = marketDay()) => (id === "ponzi" ? `ponzi:${eraOf(d).n}` : id);
export function readUnitKey(key: string): { id: FundId; era?: number } | null {
  const m = /^(sasquatch|inverse|arb|lazy|ponzi|hedge)(?::(\d+))?$/.exec(key);
  return m ? { id: m[1] as FundId, era: m[2] ? Number(m[2]) : undefined } : null;
}

// --- Player funds

export const OWN_FUND_LEVEL = 8;
export const OWN_PERF = 0.2;
export const FUND_NAME_MAX = 32;
export const cleanFundName = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/[^\p{L}\p{N} &'.,-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, FUND_NAME_MAX);

export { tickerBySym };
