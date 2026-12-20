/**
 * Squatchslist (Basecamp › Town › Squatchslist): local listings, mostly legitimate. A Craigslist for
 * Hollow Creek and everyone hunting. Shared by the phone and the server.
 *
 * Sections:
 *  - For sale: gear or ingredients out of your bag, at your price ("or best offer" is just the vibe).
 *    The item leaves your bag when you post it; it comes back if you take the post down or it expires.
 *  - Wanted: what you'll pay for something. The money's held when you post it.
 *  - Free: for sale at $0.
 *  - Missed connections and Community: words only.
 * Townsfolk post too (an AI batch a day, squatch-desk.ts), and every few days SQ_admin, who is very
 * clearly Bigfoot, lists something of his own.
 *
 * The market (it was Money › Friends) lives here too: photos (their own section), film, pet goods and
 * used kit (for sale), and pets players rehome (pets). Anyone can buy, townsfolk make offers and
 * sometimes buy (squatch-market.ts), and the Bureau's 5% applies.
 *
 * Nobody meets anybody: what you buy waits for you at any post office place near you, or turns up at
 * Basecamp by mail after a day. Player posts go through a filter (no links, phone numbers, emails or
 * addresses, and an AI check where it's set up), can be reported, and expire after a week.
 */
import { GEAR_GLYPHS, GEAR_KINDS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";
import { INGREDIENTS, INGREDIENT_GLYPHS, INGREDIENT_NAMES, RECIPES, SECRET_RECIPES, type Ingredient } from "@/lib/hunt-recipes";
import { specialEmoji, specialName } from "@/lib/squatch-shops";
import { KIT, type KitKind } from "@/lib/photo-market";

/** A used piece of camera kit a townsperson sells ("spare:<kind>:plain"): which, or null. */
export const spareKind = (item: string): KitKind | null => {
  const m = /^spare:([a-z-]+):plain$/.exec(item);
  return m && m[1]! in KIT ? (m[1] as KitKind) : null;
};

export type Section = "sale" | "photos" | "furniture" | "pets" | "recipes" | "wanted" | "free" | "missed" | "community";
export const SECTIONS: { id: Section; name: string; blurb: string; item: boolean; shops?: boolean; listFrom?: string }[] = [
  { id: "sale", name: "for sale", blurb: "gear, ingredients, cooked bait, local specialties, film, used kit, junk", item: true },
  { id: "photos", name: "photos", blurb: "cryptid pictures, blurry and otherwise", item: true, listFrom: "List a photo from its viewer (List), or a trail cam photo from its trail cam." },
  { id: "furniture", name: "furniture & decor", blurb: "estate sales, garages, nobody's sure whose", item: true, shops: true },
  { id: "pets", name: "pets", blurb: "rescues and exotics, each one a character", item: true, shops: true },
  { id: "recipes", name: "recipes", blurb: "secret bait recipes. some even work.", item: true, shops: true },
  { id: "wanted", name: "wanted", blurb: "what people will pay for", item: true },
  { id: "free", name: "free", blurb: "curb alert", item: true },
  { id: "missed", name: "missed connections", blurb: "you: tall. me: also there.", item: false },
  { id: "community", name: "community", blurb: "sightings, lost & found, bake sales", item: false },
];
export const sectionById = new Map(SECTIONS.map((s) => [s.id, s]));
/** Where a sale goes: the shops' own sections for their things, for sale for the rest. */
export const saleSection = (item: string | null): Section => (item?.startsWith("decor:") ? "furniture" : item?.startsWith("pet:") ? "pets" : item?.startsWith("recipe:") ? "recipes" : "sale");
/** Sections where things are bought (as opposed to wanted, or words). */
export const BUY_SECTIONS: Section[] = ["sale", "photos", "furniture", "pets", "recipes", "free"];

/** What can change hands: gear and ingredients (bag items). */
export const TRADE_ITEMS: string[] = [...GEAR_KINDS.map((k) => `gear:${k}`), ...INGREDIENTS.map((k) => `ing:${k}`)];
/** Everything you make or find can be sold too: bait you cooked, and local specialties you picked up. */
const BAIT_FOODS = new Set([...Object.keys(RECIPES), ...SECRET_RECIPES.map((r) => r.food)]);
const SPECIALS = new Set(Object.values(RECIPES).flatMap((r) => (r.special ? [r.special] : [])));
export const madeOrFound = (item: string) => (item.startsWith("bait:") && BAIT_FOODS.has(item.slice(5))) || (item.startsWith("spec:") && SPECIALS.has(item.slice(5)));
export const tradeable = (item: string) => TRADE_ITEMS.includes(item) || madeOrFound(item);
export function itemName(item: string) {
  const special = specialName(item);
  if (special) return special;
  const kit = spareKind(item);
  if (kit) return `${KIT[kit].name} (used)`;
  if (item.startsWith("gear:")) return GEAR_NAMES[item.slice(5) as GearKind] ?? item;
  if (item.startsWith("ing:")) return INGREDIENT_NAMES[item.slice(4) as Ingredient] ?? item;
  if (item.startsWith("bait:")) return `${item.slice(5)} (cooked bait)`;
  if (item.startsWith("spec:")) return item.slice(5);
  return item;
}
export function itemEmoji(item: string) {
  const special = specialEmoji(item);
  if (special) return special;
  const kit = spareKind(item);
  if (kit) return KIT[kit].emoji;
  if (item.startsWith("gear:")) return GEAR_GLYPHS[item.slice(5) as GearKind] ?? "📦";
  if (item.startsWith("ing:")) return INGREDIENT_GLYPHS[item.slice(4) as Ingredient] ?? "📦";
  if (item.startsWith("bait:")) return "🍲";
  if (item.startsWith("spec:")) return "🧺";
  return "📦";
}

export const TITLE_MAX = 70;
export const BODY_MAX = 400;
export const MAX_PRICE = 500;
export const MAX_QTY = 9;
/** Posts a day each, and open at once. */
export const POSTS_A_DAY = 5;
export const OPEN_POSTS = 8;
export const POST_DAYS = 7;
/** Squatchslist's cut of a sale (keeps the money supply honest). */
export const FEE = 0.05;
/** Reports before a post comes down for everyone. */
export const REPORTS_HIDE = 3;
/** How near a post office has to be to pick up there, and how long until it comes by mail. */
export const PICKUP_FEET = 150;
export const MAIL_MS = 24 * 3_600_000;

/**
 * What a player can't write: links, emails, phone numbers, street addresses, @handles of real
 * sites, and a short list of words. The reason, or null if it's fine. (The server also asks the AI.)
 */
export function textProblem(text: string): string | null {
  const t = text.toLowerCase();
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|co|me|ly|app|tv|xyz)\b)/i.test(text)) return "No links.";
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) return "No email addresses.";
  if (/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(text)) return "No phone numbers.";
  if (/\b\d{1,6}\s+([a-z]+\s){0,3}(street|st|avenue|ave|road|rd|lane|ln|drive|dr|court|ct|boulevard|blvd|way|place|pl)\b/i.test(t)) return "No addresses: pickup's at the post office.";
  if (/\b(snap(chat)?|insta(gram)?|discord|whatsapp|telegram|venmo|cashapp|paypal|text me|dm me|call me)\b/i.test(t)) return "Keep it on Squatchslist: no contact details or outside apps.";
  if (/\b(meet (me|up)|my (house|address|place))\b/i.test(t)) return "Nobody meets anybody: pickup's at the post office.";
  const words = t.split(/[^a-z]+/);
  if (words.some((w) => BLOCKED.has(w))) return "Keep it family friendly.";
  return null;
}
// A short list for the obvious ones; the AI check catches the rest.
const BLOCKED = new Set(
  ["fuck", "fucking", "shit", "bitch", "cunt", "dick", "pussy", "cock", "nigger", "nigga", "faggot", "fag", "retard", "whore", "slut", "rape", "porn", "nude", "nudes", "suicide"].map((w) => w),
);

// --- SQ_admin: the site's admin, who is very clearly Bigfoot. One of these every three days.

export const SQ_ADMIN = { handle: "SQ_admin", name: "SQ_admin", emoji: "🦶" };
export const ADMIN_POSTS: { title: string; body: string; price: number }[] = [
  { title: "Size 24 boots, barely worn", body: "Barely worn. No questions. Will not fit you. Pickup by the creek, leave cash on the big rock, do not wait around.", price: 40 },
  { title: "Comb (wide-tooth, extra wide)", body: "Used once. Did not help. Still has some hair in it, which is NORMAL hair, from a NORMAL person.", price: 3 },
  { title: "Blurry photo of a man (me) (not me)", body: "Very clear photo of a regular guy walking. Some say it's blurry. It is not blurry, it's art. Frame included.", price: 12 },
  { title: "Shampoo, 40 bottles, all empty", body: "Moving to dry shampoo. Long story. Bottles great for crafts.", price: 5 },
  { title: "Gently used tent", body: "Found it. Sat in it. Too small. Smells like campers. Free if you can get it out of the tree.", price: 0 },
  { title: "WANTED: hat that fits", body: "Head size: yes. Will pay in pinecones (I have a lot of pinecones).", price: 0 },
  { title: "Trail cam footage, 1 hr, of a tree", body: "Nothing happens. I promise nothing happens in it. Please buy it so nobody else does.", price: 25 },
  { title: "Leaf blower", body: "Bought for grooming. Do not do this. Works great on leaves though.", price: 30 },
  { title: "Bigfoot costume, VERY realistic", body: "So realistic. Too realistic, some say. It's a costume. Zipper's in the back. You won't find it but it's there.", price: 80 },
  { title: "Gift card, Luann's Diner, $10", body: "She won't let me in. Something about 'the smell' and 'the booth.' Her loss.", price: 8 },
  { title: "Tinsel, a lot, slightly piney", body: "Decorated a tree. Undecorating it now. Do not ask which tree.", price: 2 },
  { title: "Self-help book: Being Seen", body: "Didn't finish it. Felt watched.", price: 4 },
];
/** Which SQ_admin post is up on a day, if any (one every three days, a different one each time). */
export function adminPostOn(day: number) {
  if (day % 3 !== 0) return null;
  return { n: day / 3, ...ADMIN_POSTS[Math.floor(day / 3) % ADMIN_POSTS.length]! };
}

/** The days of Squatchslist, as the post office reckons them (Eastern time). */
export const sqDay = (at = Date.now()) => Math.floor((at - 5 * 3_600_000) / 86_400_000);

export const money = (cents: number) => (cents === 0 ? "free" : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);
