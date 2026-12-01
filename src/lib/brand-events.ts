/**
 * What happens to the brands over time (shared by the phone and the server, from the clock, so
 * everyone sees the same thing):
 *   - Recalls: some weeks a flimsy brand is recalled on Tuesday. Its stock drops at 10 AM, Critter
 *     piles on, and that week anyone holding its gear can send it back for a full refund.
 *   - Earnings: each brand reports on a Wednesday, one brand a week (12 brands, a 13-week quarter,
 *     one quiet week). Beat or miss comes from how much players bought from it this quarter against
 *     last (the server works it out and sends it with the market's demand, as "E:<sym>"); the stock
 *     jumps or drops at 10 AM, and shareholders get a dividend (more on a beat).
 *   - Weekend drops: Friday to Sunday, one collab item, one each, gone Monday.
 *   - Sponsors: catch enough with a brand's kit and it offers you a weekly stipend, as long as all
 *     your branded kit is theirs.
 *   - Repairs and spares: broken kit can be fixed (cheaper for tough brands); kit you swap out
 *     becomes a spare you can use again, sell back or list for friends.
 */
import { ALL_BRANDS, BRANDS, brandById, type Brand, type BrandId, type EquipKind, type StockBrandId } from "@/lib/brands";
import { KIT, KIT_KINDS, marketDay, type KitKind } from "@/lib/photo-market";
import { GEAR_GLYPHS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";

function hash01(t: string) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Brand events start here (earlier prices stay as they were). Monday Nov 30, 2026. */
export const EVENTS_START = marketDay(Date.UTC(2026, 10, 30, 17));
/** Market weeks run Monday to Sunday. */
export const weekOf = (day: number) => Math.floor((day + 3) / 7);
export const weekStart = (week: number) => week * 7 - 3;
/** 0 Monday … 6 Sunday. */
export const weekdayOf = (day: number) => (day + 3) % 7;

// --- Recalls

export const RECALL_SWING = -0.14;
export const RECALL_CHANCE = 0.4;
const RECALLABLE = BRANDS.filter((b) => b.wear > 1.05);
/** This week's recall, if there is one: the brand and the day (Tuesday). */
export function recallOf(week: number): { brand: Brand; day: number } | null {
  const day = weekStart(week) + 1;
  if (day < EVENTS_START || hash01(`recall|${week}`) >= RECALL_CHANCE) return null;
  return { brand: RECALLABLE[Math.floor(hash01(`recallbrand|${week}`) * RECALLABLE.length)]!, day };
}
/** Development only (browser tests, server side): stage a recall now. */
let forcedRecall: BrandId | null = null;
export const devForceRecall = (b: BrandId | null) => (forcedRecall = b);
/** The recall going on now (its week, from Tuesday on), if any. */
export function recallNow(day = marketDay()) {
  if (forcedRecall) return { brand: brandById.get(forcedRecall)!, day };
  const r = recallOf(weekOf(day));
  return r && day >= r.day ? r : null;
}
export const RECALL_WHY = [
  "it was upside down the whole time",
  "it caught fire, but in a fun way",
  "the instructions were for a toaster",
  "a raccoon has been living in some of them",
  "the batteries were installed by optimism",
  "it took a photo of the factory owner without asking",
];
export const recallWhy = (week: number) => RECALL_WHY[Math.floor(hash01(`recallwhy|${week}`) * RECALL_WHY.length)]!;

// --- Earnings

export const QUARTER_WEEKS = 13;
export const EARN_SWING = 0.07;
/** Dividend per share, as a share of the price: more on a beat. */
export const DIVIDEND = { beat: 0.03, miss: 0.01 };
/** The brand reporting this week (Wednesday), if any. */
export function earningsOf(week: number): { brand: Brand; day: number } | null {
  const i = ((week % QUARTER_WEEKS) + QUARTER_WEEKS) % QUARTER_WEEKS;
  const brand = BRANDS[i];
  const day = weekStart(week) + 2;
  return brand && day >= EVENTS_START ? { brand, day } : null;
}
export const isEarningsDay = (sym: string, day: number) => {
  const e = earningsOf(weekOf(day));
  return Boolean(e && e.day === day && e.brand.sym === sym);
};
/** The next earnings for a brand, on or after a day. */
export function nextEarnings(sym: string, day = marketDay()) {
  for (let w = weekOf(day); w < weekOf(day) + QUARTER_WEEKS + 1; w++) {
    const e = earningsOf(w);
    if (e && e.brand.sym === sym && e.day >= day) return e.day;
  }
  return null;
}
/**
 * Beat (1) or miss (−1): from the server's numbers when the phone has them (demand "E:<sym>"),
 * else from the clock (the phone hasn't heard yet; it catches up on the next fetch).
 */
export function earningsSign(sym: string, day: number, fromServer?: number) {
  if (fromServer === 1 || fromServer === -1) return fromServer;
  return hash01(`earn|${sym}|${day}`) < 0.55 ? 1 : -1;
}
/** Sales this quarter against last (the server's rule): a beat if up, or if both are nothing and luck says so. */
export function earningsFrom(now: number, before: number, sym: string, day: number) {
  if (now > before) return 1;
  if (now < before) return -1;
  return now > 0 ? 1 : earningsSign(sym, day);
}

// --- Weekend drops

export const DROP_ORDER: BrandId[] = ["frontpage", "nightwatch", "dryspell", "steadyfoot"];
/** This week's drop (on sale Friday to Sunday). */
export function dropOf(week: number): Brand {
  return brandById.get(DROP_ORDER[((week % DROP_ORDER.length) + DROP_ORDER.length) % DROP_ORDER.length]!)!;
}
export const dropOpen = (day = marketDay()) => weekdayOf(day) >= 4;
export const dropNow = (day = marketDay()) => (dropOpen(day) ? dropOf(weekOf(day)) : null);

// --- Sponsors

export const SPONSOR_CATCHES = 12;
/** A week's stipend from a brand. */
export const stipendOf = (b: Brand) => Math.round(30 * b.price);

// --- Repairs and spares

/** Fixing broken kit: a share of its price, more for flimsy brands. */
export const repairCost = (price: number, b: Brand | null) => Math.max(1, Math.round(price * 0.35 * (b?.wear ?? 1)));
/** What the shop gives you for a spare. */
export const spareBack = (price: number) => Math.max(1, Math.floor(price * 0.4));

/** "spare:<kind>:<brand|plain>" and "broken:<kind>:<brand|plain>" bag items. */
export const spareItem = (kind: EquipKind, brand: BrandId | null, broken = false) => `${broken ? "broken" : "spare"}:${kind}:${brand ?? "plain"}`;
export function readSpare(item: string): { kind: KitKind; brand: BrandId | null; broken: boolean } | null {
  const m = /^(spare|broken):([a-z-]+):([a-z]+)$/.exec(item);
  if (!m || !(KIT_KINDS as string[]).includes(m[2]!)) return null;
  const brand = m[3] === "plain" ? null : brandById.has(m[3] as BrandId) ? (m[3] as BrandId) : undefined;
  if (brand === undefined) return null;
  return { kind: m[2] as KitKind, brand, broken: m[1] === "broken" };
}
/** A thing's name with its brand ("Squatchmaster tripod", "Plain tripod"). */
export function brandedName(kind: EquipKind, brand: BrandId | null) {
  const base = (KIT_KINDS as string[]).includes(kind) ? KIT[kind as KitKind].name : GEAR_NAMES[kind as GearKind];
  const low = /^[A-Z]{2}/.test(base) ? base : base[0]!.toLowerCase() + base.slice(1);
  return brand ? `${brandById.get(brand)!.name} ${low}` : `Plain ${low}`;
}
export function spareInfo(item: string): { name: string; emoji: string } | null {
  const s = readSpare(item);
  if (!s) return null;
  return { name: `${brandedName(s.kind, s.brand)}${s.broken ? " (broken)" : " (spare)"}`, emoji: KIT[s.kind].emoji };
}
export const emojiOf = (kind: EquipKind) => ((KIT_KINDS as string[]).includes(kind) ? KIT[kind as KitKind].emoji : GEAR_GLYPHS[kind as GearKind]);

// --- Reviews

export const REVIEWS_A_DAY = 3;
/** A review's push on the brand's stock (demand units): stars over 3 push it up, under push down. */
export const reviewPush = (stars: number) => (stars - 3) * 4;

export const stockBrandOf = (b: Brand): StockBrandId | null => (b.sym ? (b.id as StockBrandId) : null);
export { ALL_BRANDS };
