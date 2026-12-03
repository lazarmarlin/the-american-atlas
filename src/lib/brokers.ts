/**
 * The brokers (Money › Markets › Brokers): betting against things. Shared by the phone and the server.
 *
 * Two of them, who can't stand each other:
 *  - Kettle & Co. (Vance Kettle, cast.ts): a short seller who thinks Ponzi Pines is a fraud. Fair
 *    terms, a commission on every trade, and he'll let you bet against anything, Ponzi Pines most of all.
 *  - Pines Brokerage (Bernard Pines): "zero commission!", but a worse fill on every trade and a dearer
 *    borrow, and nobody bets against Ponzi Pines at his desk.
 *
 * What you can do:
 *  - **Short** an Exchange ticker or a house hedge fund: you sell what you don't own and buy it back
 *    later, keeping the difference if it fell. You put up collateral, pay a little a day to borrow,
 *    and pick how much risk to take (RISKS):
 *      1. margin call: half the value up; if the loss eats MARGIN_CALL of it, the broker closes you out.
 *      2. capped: the whole value up; it closes when the loss eats all of it, never more.
 *      3. full risk: a quarter up, nothing closes it; a loss beyond your cash is a debt to the broker.
 *  - **Buy a put**: pay a premium now for the right to "sell" at a strike price on a date. If the
 *    price is under the strike when it expires, you get the difference; if not, the premium's gone.
 *
 * A short's auto-close is worked out from the prices themselves (the same for everyone), checked minute
 * by minute between visits, at the exact price that set it off.
 */
import { closeOn, marketMinute, OPEN_MIN, CLOSE_MIN, priceAt, tickerBySym, TICKERS } from "@/lib/exchange";
import { FUNDS, fundById, navAt, navClose, eraOf, ponziName, type FundId } from "@/lib/hedge-funds";
import { marketDay } from "@/lib/photo-market";

export type BrokerId = "kettle" | "pines";
export type Broker = {
  id: BrokerId;
  name: string;
  /** Who you talk to (cast.ts). */
  who: "vance" | "bernard";
  emoji: string;
  tagline: string;
  /** Dollars a trade (opening or closing). */
  commission: number;
  /** How much worse than the market price you get (as a fraction): shorts open lower, close higher; puts cost more. */
  slip: number;
  /** The borrow fee for a short, a day, as a fraction of what you shorted. */
  borrow: number;
  /** What they say when you sit down, and about the other one. */
  hello: string;
  aboutRival: string;
  /** Assets they won't let you bet against (and what they say about it). */
  wont: { asset: string; line: string }[];
};

export const BROKERS: Broker[] = [
  {
    id: "kettle",
    name: "Kettle & Co.",
    who: "vance",
    emoji: "🫖",
    tagline: "Discount brokerage, upstairs from Brandt Hardware. Shorts welcome.",
    commission: 1,
    slip: 0,
    borrow: 0.002,
    hello: "Sit down. You want to bet something goes down? Good. Most things do. Some of them are run by a man in a green blazer.",
    aboutRival: "Bernard doesn't charge commission because Bernard IS the commission. Read the fill price, kid.",
    wont: [],
  },
  {
    id: "pines",
    name: "Pines Brokerage",
    who: "bernard",
    emoji: "🌲",
    tagline: "Zero commission! A Ponzi Pines Capital company. Booth one at Luann's.",
    commission: 0,
    slip: 0.01,
    borrow: 0.004,
    hello: "Welcome, welcome! Zero commission, friend. Zero! Now, what are we betting against today? Anything but my fund, ha ha. Seriously, anything but my fund.",
    aboutRival: "Vance Kettle is a bitter little man in a rented office who bets against America. And against me, which is worse.",
    wont: [{ asset: "F:ponzi", line: "Bet against Ponzi Pines? At my own desk? Ha! No. Absolutely not. Have you tried the Lazy River fund?" }],
  },
];
export const brokerById = new Map(BROKERS.map((b) => [b.id, b]));

// --- What you can bet against: "T:<sym>" (a ticker) or "F:<fund id>" (a house fund; Ponzi Pines by era).

export type Asset = { key: string; name: string; sym: string; fund: boolean };
export const ASSETS: Asset[] = [
  ...TICKERS.filter((t) => t.sym !== "FILM").map((t) => ({ key: `T:${t.sym}`, name: t.name, sym: t.sym, fund: false })),
  ...FUNDS.map((f) => ({ key: `F:${f.id}`, name: f.name, sym: f.emoji, fund: true })),
];
export const assetByKey = new Map(ASSETS.map((a) => [a.key, a]));

/** The asset's name, Ponzi Pines with its era. */
export function assetName(key: string, era?: number | null) {
  if (key === "F:ponzi") return ponziName(era ?? eraOf(marketDay()).n);
  return assetByKey.get(key)?.name ?? key;
}

/** Its price at a moment (a fund: its unit price; Ponzi Pines: the era you bet on). */
export function assetPrice(key: string, at = Date.now(), era?: number | null): number {
  if (key.startsWith("T:")) return priceAt(tickerBySym.get(key.slice(2))!, at);
  const id = key.slice(2) as FundId;
  return navAt(id, at, id === "ponzi" ? (era ?? eraOf(marketDay(at)).n) : undefined);
}

/** Its close on a market day (for puts expiring). */
export function assetClose(key: string, day: number, era?: number | null): number {
  if (key.startsWith("T:")) return closeOn(tickerBySym.get(key.slice(2))!, day);
  const id = key.slice(2) as FundId;
  return navClose(id, day, id === "ponzi" ? (era ?? eraOf(day).n) : undefined);
}

export const validAsset = (key: string) => assetByKey.has(key);

// --- Shorts

export type Risk = 1 | 2 | 3;
export const RISKS: Record<Risk, { name: string; up: number; line: string }> = {
  1: { name: "Margin call", up: 0.5, line: "Put up half. If it runs against you far enough, I close you out before it gets ugly." },
  2: { name: "Capped", up: 1, line: "Put up the full value. It closes when that's gone, and not a penny more." },
  3: { name: "Full risk", up: 0.25, line: "A quarter up and nothing stops it. If it runs, you owe me. I will collect." },
};
/** Margin call: the broker closes you out when the loss reaches this share of what you put up. */
export const MARGIN_CALL = 0.8;
export const MAX_SHORT_UNITS = 100;

/** The loss (per unit) at which an auto-close goes off, or null (full risk). */
export function triggerPrice(entry: number, collateral: number, units: number, risk: Risk) {
  if (risk === 3) return null;
  const room = (risk === 1 ? MARGIN_CALL : 1) * (collateral / units);
  return entry + room;
}

/** The borrow fee for a short held from `from` to `to` (whole days, at least one). */
export function borrowFee(b: Broker, entry: number, units: number, from: number, to: number) {
  const days = Math.max(1, Math.ceil((to - from) / 86_400_000));
  return Math.round(b.borrow * entry * units * days * 100) / 100;
}

/**
 * When the price first reached `trigger` between `from` and `to` (every market minute), or null.
 * Prices only move while the market's open.
 */
export function firstCross(key: string, trigger: number, from: number, to: number, era?: number | null): number | null {
  // Prices move a minute at a time: look at every market minute (on the minute) since.
  const STEP = 60_000;
  let t = Math.floor(from / STEP) * STEP;
  while (t < to) {
    const m = marketMinute(t);
    // Outside market hours nothing moves: on to the next open.
    if (m < OPEN_MIN) {
      t += (OPEN_MIN - m) * 60_000;
      continue;
    }
    if (m >= CLOSE_MIN) {
      t += (24 * 60 - m + OPEN_MIN) * 60_000;
      continue;
    }
    const next = Math.min(to, t + STEP);
    if (assetPrice(key, next, era) >= trigger) return next;
    t = next;
  }
  return null;
}

// --- Puts

export const PUT_DAYS = [3, 7, 14] as const;
export type PutDays = (typeof PUT_DAYS)[number];
/** At the money (strike = price now) or out of the money (10% under). */
export const STRIKES = { atm: 1, otm: 0.9 } as const;
export type StrikeKind = keyof typeof STRIKES;
export const MAX_PUT_UNITS = 100;

/** How jumpy it is, a day (roughly): funds are calmer, Ponzi Pines "never" moves. */
function vol(key: string) {
  if (key === "F:ponzi") return 0.012;
  if (key.startsWith("F:")) return 0.015;
  return 0.03;
}

/** The premium for one unit's put (dollars, before the broker's slip). */
export function putPremium(key: string, price: number, strike: StrikeKind, days: PutDays) {
  const sigma = vol(key) * Math.sqrt(days);
  // A plain rule of thumb: at the money ~ 0.4 σ√t of the price; 10% out, much less.
  const atm = 0.4 * sigma * price;
  const out = strike === "atm" ? atm : atm * Math.max(0.08, Math.exp(-((0.1 / sigma) ** 2) / 2)) * 0.6;
  return Math.max(0.01, Math.round(out * 100) / 100);
}

/** The market day a put bought now expires (at that day's close). */
export const putExpiry = (days: PutDays, at = Date.now()) => marketDay(at) + days;

/** What a put pays at expiry, per unit. */
export const putPayout = (strike: number, close: number) => Math.max(0, Math.round((strike - close) * 100) / 100);

/** Every asset's name for the picker, funds last. */
export const assetsFor = (b: Broker) => ASSETS.filter((a) => !b.wont.some((w) => w.asset === a.key));
export { fundById };
