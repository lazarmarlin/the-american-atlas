/**
 * Cryptid photos as money. You sell the photo, never the creature (your guide
 * keeps the catch). Money is Bounty Bucks, game money only: it can't be bought.
 *
 * Every photo has a hidden quality, 1–100, worked out on the server when it's
 * filed (photoQuality). Nobody sees it yet; grading (later) turns it into a
 * grade, and then it decides the price. Until then a buyer only sees what
 * anyone can see: clear or blurry, which creature, its size, a notable.
 *
 * Buyers:
 *  - The Bureau (the made-up market): buys any photo. Its prices move every day
 *    (the same for everyone), drop for a creature lots of people sold this
 *    week, and are higher far from where the creature lives.
 *  - Your local paper: one clear photo a day, for the front page, half again
 *    what the Bureau pays.
 *
 * Shared by the phone (to show a price) and the server (which decides it).
 */
import type { Creature } from "@/lib/cryptids";
import { CREATURES, statesNow } from "@/lib/cryptids";
import { movesFor } from "@/lib/cryptid-photo";

export const CASH = "Bounty Bucks";
export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** What the camera knew when the shutter went (the server adds the rest). */
export type ShotFacts = {
  clear: boolean;
  /** How good a moment it was (cryptid-photo.ts CLARITY_MIN…MAX); null for a photo from before this. */
  clarity: number | null;
  /** How well framed: 0 (edge of the frame, far off) to 1 (centered, close). */
  framing: number | null;
  lens: boolean;
  /** Owned a tripod at the time (the server checks). */
  tripod?: boolean;
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The sun's hour where it was taken (roughly: by longitude). */
function sunHour(at: number, lon: number) {
  const d = new Date(at);
  return (((d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15) % 24) + 24) % 24;
}

/**
 * The hidden quality, 1–100. Clear shots land about 55–100, blurry ones 1–58.
 * `random` is the server's (0 ≤ n < 1), so the phone can't pick it.
 */
export function photoQuality(creature: Creature, shot: ShotFacts, at: number, lon: number, random: () => number): number {
  const known = shot.clarity != null;
  let q = shot.clear ? 58 : 10;
  q += known ? ((clamp(shot.clarity!, 0.55, 1.7) - 0.55) / 1.15) * 18 : 9;
  q += (shot.framing == null ? 0.5 : clamp(shot.framing, 0, 1)) * 10;
  q += { still: 6, peek: 4, drift: 3, dash: 0 }[movesFor(creature)];
  if (shot.lens) q += 4;
  if (shot.tripod) q += 5;
  const h = sunHour(at, lon);
  if (h < 5.5 || h > 20.5) q -= 6;
  else if (h < 7 || h > 19) q -= 2;
  q += (random() - 0.5) * (known ? 12 : 24);
  return Math.round(shot.clear ? clamp(q, 55, 100) : clamp(q, 1, 58));
}

/** The day number prices go by (Eastern time days, the same for everyone). */
export function marketDay(at = Date.now()) {
  return Math.floor((at - 5 * 3_600_000) / 86_400_000);
}

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Today's swing for a creature, 0.7–1.4, drifting from yesterday's. */
export function dailySwing(kind: string, day: number) {
  const today = hash01(`${kind}|${day}`);
  const before = hash01(`${kind}|${day - 1}`);
  return 0.7 + (0.6 * today + 0.4 * before) * 0.7;
}

const BASE: Record<Creature["tier"], number> = { common: 3, regional: 12, legendary: 50 };
const SIZE_X: Record<string, number> = { Runt: 0.9, Small: 0.95, Average: 1, Large: 1.1, Huge: 1.25, Giant: 1.25 };

export type PhotoForSale = {
  creature: Creature;
  clear: boolean;
  size: string;
  notable: boolean;
  /** Graded: the slab's grade (instead of clear or blurry). */
  grade?: number | null;
  /** Touched up at a photo counter (it says so once graded). */
  enhanced?: boolean;
};

export type Price = {
  amount: number;
  /** Why it's what it is, for the offer ("Far from home ×1.5"…). */
  parts: string[];
};

/**
 * What the Bureau pays today. `state` is where you're selling from; `soldThisWeek`
 * is how many photos of this creature everyone sold it in the last week.
 */
export function bureauPrice(photo: PhotoForSale, state: string, soldThisWeek: number, at = Date.now()): Price {
  const c = photo.creature;
  const parts: string[] = [];
  let p = BASE[c.tier];
  if (photo.grade != null) {
    const gx = gradeX(photo.grade);
    p *= gx;
    parts.push(`${gradeText(photo.grade)} ×${gx % 1 ? gx.toFixed(1) : gx}`);
    if (photo.enhanced) {
      p *= ENHANCED_X;
      parts.push(`Enhanced ×${ENHANCED_X}`);
    }
  } else if (photo.clear) {
    p *= 4;
    parts.push("Clear ×4");
  }
  if (photo.notable) {
    p *= 3;
    parts.push("Notable ×3");
  }
  const sx = SIZE_X[photo.size] ?? 1;
  if (sx !== 1) {
    p *= sx;
    parts.push(`${photo.size} ×${sx}`);
  }
  const home = statesNow(c, at);
  if (home && state && !home.includes(state)) {
    p *= 1.5;
    parts.push("Far from home ×1.5");
  }
  const swing = dailySwing(c.id, marketDay(at));
  p *= swing;
  parts.push(`Today ${swing >= 1 ? "up" : "down"} ${Math.abs(Math.round((swing - 1) * 100))}%`);
  const glut = Math.max(0.6, 1 - 0.04 * soldThisWeek);
  if (glut < 1) {
    p *= glut;
    parts.push(`${soldThisWeek} sold this week ×${glut.toFixed(2)}`);
  }
  return { amount: Math.max(1, Math.round(p)), parts };
}

/** The paper pays half again, clear photos only, and at least $5. */
export function paperPrice(bureau: Price): Price {
  return { amount: Math.max(5, Math.round(bureau.amount * 1.5)), parts: [...bureau.parts, "Front page ×1.5"] };
}

/** One photo a day for the paper (a rolling 20 hours, so a daily habit works). */
export const PAPER_EVERY_MS = 20 * 3_600_000;

// --- Film. A roll is 12 shots; you start with three. Its price moves every day
// (the same for everyone); selling a roll back gets 85% of the day's price, so
// it only pays when you bought on a cheap day.

export const ROLL = 12;
export const START_ROLLS = 3;
/** Out of film and can't afford a roll: the drugstore gives you one, every this often. */
export const COUPON_EVERY_MS = 3 * 86_400_000;

/** A roll's price on a day: about $5–$16, drifting. */
export function filmPrice(day: number) {
  const swing = 0.5 + (0.5 * hash01(`film|${day}`) + 0.3 * hash01(`film|${day - 1}`) + 0.2 * hash01(`film|${day - 2}`)) * 1.1;
  return Math.max(5, Math.round(10 * swing));
}

/** What the market pays for a roll back today. */
export function filmBuyback(day: number) {
  return Math.floor(filmPrice(day) * 0.85);
}

/** The last `days` prices, oldest first (for the little chart). */
export function filmHistory(day: number, days = 14) {
  return Array.from({ length: days }, (_, i) => filmPrice(day - days + 1 + i));
}

export const filmText = (shots: number) => {
  const rolls = Math.floor(shots / ROLL);
  const rest = shots % ROLL;
  if (!shots) return "No film";
  return [rolls ? `${rolls} ${rolls === 1 ? "roll" : "rolls"}` : "", rest ? `${rest} ${rest === 1 ? "shot" : "shots"}` : ""].filter(Boolean).join(" + ");
};

// --- The outfitters: kit (bought with cash, one of each, and it can break) and
// bag gear (also found free around town; buying it saves the walk). Prices swing
// a little every day like everything else.

export type KitKind = "tripod" | "telephoto" | "rain-cover" | "cam-housing" | "costume" | "mic" | "spotlight" | "ghillie-suit" | "emf-meter" | "bait-cooler";
export const KIT_KINDS: KitKind[] = ["tripod", "telephoto", "rain-cover", "cam-housing", "mic", "costume", "spotlight", "ghillie-suit", "emf-meter", "bait-cooler"];
export const KIT: Record<KitKind, { name: string; emoji: string; price: number; what: string }> = {
  tripod: { name: "Tripod", emoji: "🎥", price: 40, what: "Steadier shots: the moment never gets as bad for a clear photo, and your photos come out better." },
  telephoto: { name: "Telephoto lens", emoji: "📸", price: 65, what: "A better chance at a clear photo, every shot." },
  "rain-cover": { name: "Rain cover", emoji: "☂️", price: 25, what: "Rain, snow and ice can't wreck your gear. A storm can still blow it away." },
  "cam-housing": { name: "Trail cam housings", emoji: "🧰", price: 30, what: "Your trail cams out in the field shrug off rain, snow and flooding. Nothing stops lightning." },
  mic: { name: "Parabolic mic", emoji: "📡", price: 45, what: "Record the night at a hunt spot after dark: whatever's about may be on the tape. Sell the recordings." },
  costume: { name: "Cheap costume", emoji: "🦍", price: 15, what: "Stage a hoax photo of any cryptid (used up). It sells like the real thing… unless someone notices." },
  spotlight: { name: "Spotlight", emoji: "🔦", price: 50, what: "Light up the dark: better odds of a clear photo after dark." },
  "ghillie-suit": { name: "Ghillie suit", emoji: "🌿", price: 55, what: "Blend in: a creature waits for an extra shot before it bolts (two, from the best brands)." },
  "emf-meter": { name: "EMF meter", emoji: "📟", price: 60, what: "It beeps near something: you pick up tracks from farther away." },
  "bait-cooler": { name: "Bait cooler", emoji: "🧊", price: 35, what: "Keeps ingredients fresh: bait cooks faster." },
};
/** The new kit's effects, at a brand's quality q (plain: 1). */
export const SPOTLIGHT_X = (q: number) => 1 + 0.2 * q;
export const GHILLIE_SHOTS = (q: number) => (q >= 1.2 ? 2 : 1);
export const EMF_X = (q: number) => 1 + 0.12 * q;
export const COOLER_X = (q: number) => Math.max(0.6, 1 - 0.15 * q);

/** Bag gear at the store: a little more than finding it free. */
export const GEAR_PRICE: Record<string, number> = { binoculars: 6, "night-vision": 10, thermal: 14, "trail-cam": 8, "plaster-kit": 4, newspaper: 2 };

/** A store price on a day: 85%–120% of the list price. */
export function storePrice(list: number, item: string, day: number) {
  return Math.max(1, Math.round(list * (0.85 + hash01(`store|${item}|${day}`) * 0.35)));
}

// --- Grading: the Cryptozoological Authentication Bureau (CAB). Send a photo in
// with a fee; it comes back a day later (an hour, express) in a slab with a grade,
// 1-10 in halves, from the hidden quality with a little grader's mood on top.
// Crack the slab and send it again for another opinion (it can come back worse).
// Touched-up photos (photo counters) say so on the label, and never get a 10.

export const GRADE_FEE: Record<Creature["tier"], number> = { common: 4, regional: 9, legendary: 25 };
export const EXPRESS_X = 3;
export const GRADE_MS = 24 * 3_600_000;
export const EXPRESS_MS = 3_600_000;

export function gradeFrom(quality: number, enhanced: number, random: () => number): number {
  const q = Math.min(100, quality + enhanced);
  const mood = (random() + random() + random() - 1.5) * 0.7;
  let g = Math.round((q / 10 + mood) * 2) / 2;
  if (g >= 10 && (quality < 97 || enhanced > 0)) g = 9.5;
  return Math.min(10, Math.max(1, g));
}

export function gradeName(g: number): string {
  if (g >= 10) return "GEM MINT";
  if (g >= 9) return "MINT";
  if (g >= 8) return "NM-MT";
  if (g >= 7) return "NM";
  if (g >= 6) return "EX-MT";
  if (g >= 5) return "EX";
  if (g >= 4) return "VG-EX";
  if (g >= 3) return "VG";
  if (g >= 2) return "GOOD";
  return "POOR";
}

export const gradeText = (g: number) => `CAB ${g % 1 ? g.toFixed(1) : g.toFixed(0)} ${gradeName(g)}`;

/** What a grade does to the price, instead of clear ×4 / blurry ×1. */
export function gradeX(g: number) {
  const table: [number, number][] = [[1, 0.5], [3, 1], [5, 2], [6, 3], [7, 4], [8, 6], [9, 10], [9.5, 16], [10, 40]];
  for (let i = table.length - 1; i >= 0; i--) {
    const [at, x] = table[i]!;
    if (g >= at) {
      const next = table[i + 1];
      return next ? x + ((g - at) / (next[0] - at)) * (next[1] - x) : x;
    }
  }
  return 0.5;
}

/** Touched up at a photo counter: buyers knock some off. */
export const ENHANCED_X = 0.8;

// --- Photo counters: a drugstore, a big-box store or a camera shop with a photo
// counter can touch a photo up a little (+2 to +5 hidden quality, $3), once per
// counter a day, up to +10 a photo. Graded photos come out of the slab first.
// Buyers see "Enhanced" on the slab and pay a bit less (ENHANCED_X).

export const COUNTER_FEE = 3;
export const COUNTER_MAX = 10;
/** How close counts as at the counter: big stores have big parking lots. */
export const COUNTER_FEET = 800;
export const COUNTER_BRANDS = /walmart|target|costco|sam's club|meijer|kroger|kmart|rite aid|cvs|walgreens|duane reade|fred meyer|h-e-b|publix/i;

// --- Slab labels: red comes free; the rest you buy (cosmetic), and friends see
// yours in your display case.

export type SlabLook = "red" | "black" | "gold" | "holo";
export const SLAB_LOOKS: Record<SlabLook, { name: string; price: number; css: string }> = {
  red: { name: "Bureau red", price: 0, css: "background:#b3261e;color:#fff" },
  black: { name: "Midnight", price: 35, css: "background:#111;color:#e8e1c9" },
  gold: { name: "Gold foil", price: 60, css: "background:linear-gradient(135deg,#8a6a1f,#e7c96a 45%,#8a6a1f);color:#1c1405" },
  holo: { name: "Holographic", price: 150, css: "background:linear-gradient(115deg,#ff6ad5,#c774e8 25%,#ad8cff 45%,#8795e8 65%,#94d0ff 85%);color:#13072e" },
};
export const SLAB_KINDS = Object.keys(SLAB_LOOKS) as SlabLook[];
export const slabStyle = (look: string | null | undefined): Record<string, string> =>
  Object.fromEntries((SLAB_LOOKS[(look as SlabLook) ?? "red"] ?? SLAB_LOOKS.red).css.split(";").map((kv) => kv.split(":") as [string, string]).map(([k, v]) => [k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), v]));

// --- The Cryptid Index (CRYX): every creature's Bureau price swing, averaged, as
// a number that goes up and down every day, with movers and an analyst who
// always has an explanation.


const INDEXED = () => CREATURES.filter((c) => !c.sacred && !c.preview);

export function cryptidIndex(day: number) {
  const list = INDEXED();
  const avg = list.reduce((a, c) => a + dailySwing(c.id, day), 0) / Math.max(1, list.length);
  return Math.round(avg * 1000) / 10;
}

export function indexHistory(day: number, days = 30) {
  return Array.from({ length: days }, (_, i) => cryptidIndex(day - days + 1 + i));
}

/** Today's biggest moves (percent vs yesterday), up and down. */
export function movers(day: number, n = 3) {
  const all = INDEXED().map((c) => ({ id: c.id, name: c.name, pct: Math.round((dailySwing(c.id, day) / dailySwing(c.id, day - 1) - 1) * 100) }));
  const up = [...all].sort((a, b) => b.pct - a.pct).slice(0, n);
  const down = [...all].sort((a, b) => a.pct - b.pct).slice(0, n);
  return { up, down };
}

const WHY_UP = ["a blurry video out of {state} going around", "short supply after a quiet weekend", "a rumor that the Bureau is buying", "a collector in Ohio who won't stop", "fog in the forecast", "a podcast episode"];
const WHY_DOWN = ["too many people at the same lake", "a hoax confession (later retracted)", "profit-taking by a guy named Doug", "a sunny week: nobody believes anything", "the Bureau losing a whole box of them", "everyone checking their own photos again"];

/** One line from the market's analyst, the same for everyone all day. */
export function analystLine(day: number) {
  const { up, down } = movers(day, 1);
  const r = (s: string) => hash01(`${s}|${day}`);
  const u = up[0];
  const d = down[0];
  const why = (list: string[], k: string) => list[Math.floor(r(k) * list.length)]!.replace("{state}", ["West Virginia", "Oregon", "New Jersey", "Michigan", "Texas"][Math.floor(r(k + "s") * 5)]!);
  return u && d ? `Analysts credit ${why(WHY_UP, "u")} for ${u.name} photos (▲${u.pct}%), and blame ${d.name} (▼${Math.abs(d.pct)}%) on ${why(WHY_DOWN, "d")}.` : "A quiet day at the Bureau.";
}

// --- Wanted posters: each week the Bureau posts three bounties (the same for
// everyone) and your local paper two (for your state). Turn in a photo that fits
// for the reward (the photo goes to them; the creature stays in your guide).
// Each poster pays once per player.

export type Bounty = {
  id: string;
  from: "bureau" | "paper";
  kind: string;
  /** What the photo has to be: any, clear, graded at least `grade`, or taken in `state`. */
  need: "any" | "clear" | "graded" | "state";
  grade?: number;
  state?: string;
  reward: number;
  title: string;
};

/** The week posters go by (Monday to Sunday, Eastern). */
export const bountyWeek = (at = Date.now()) => Math.floor((marketDay(at) + 3) / 7);

function pickFrom<T>(list: T[], seed: string): T | null {
  return list.length ? list[Math.floor(hash01(seed) * list.length)]! : null;
}

const forSale = () => CREATURES.filter((c) => !c.sacred && !c.preview);

export function bountiesFor(week: number, state: string): Bounty[] {
  const all = forSale();
  const commons = all.filter((c) => c.tier === "common");
  const regionals = all.filter((c) => c.tier === "regional");
  const out: Bounty[] = [];
  const add = (b: Omit<Bounty, "title">, title: string) => out.push({ ...b, title });
  const a = pickFrom(commons, `wb1|${week}`);
  if (a) add({ id: `w${week}-b1`, from: "bureau", kind: a.id, need: "clear", reward: Math.round(BASE.common * 4 * 3) }, `Clear photo of a ${a.name}`);
  const b = pickFrom(regionals, `wb2|${week}`);
  if (b) {
    const home = (statesNow(b, Date.now()) ?? b.states ?? [])[0];
    add({ id: `w${week}-b2`, from: "bureau", kind: b.id, need: home ? "state" : "any", state: home, reward: Math.round(BASE.regional * (home ? 6 : 2.5)) }, home ? `${b.name}, photographed in ${home}` : `Any photo of a ${b.name}`);
  }
  const c = pickFrom([...commons, ...regionals], `wb3|${week}`);
  if (c) add({ id: `w${week}-b3`, from: "bureau", kind: c.id, need: "graded", grade: 7, reward: Math.round(BASE[c.tier] * gradeX(7) * 4) }, `${c.name}, graded 7 or better`);
  if (state) {
    const here = all.filter((x) => (x.tier === "regional" && (statesNow(x, Date.now()) ?? []).includes(state)) || x.tier === "common");
    const p1 = pickFrom(here.filter((x) => x.tier === "regional").length ? here.filter((x) => x.tier === "regional") : here, `wp1|${week}|${state}`);
    if (p1) add({ id: `w${week}-${state}-p1`, from: "paper", kind: p1.id, need: "any", reward: Math.round(BASE[p1.tier] * 3) }, `Any photo of the ${p1.name}`);
    const p2 = pickFrom(here.filter((x) => x.id !== p1?.id), `wp2|${week}|${state}`);
    if (p2) add({ id: `w${week}-${state}-p2`, from: "paper", kind: p2.id, need: "clear", reward: Math.round(BASE[p2.tier] * 4 * 2.5) }, `Clear photo of the ${p2.name}`);
  }
  return out;
}

/** Does a photo fit a poster? */
export function bountyFits(b: Bounty, photo: { kind: string; clear: boolean; grade: number | null; state: string }) {
  if (photo.kind !== b.kind) return false;
  if (b.need === "clear") return photo.clear;
  if (b.need === "graded") return photo.grade != null && photo.grade >= (b.grade ?? 7);
  if (b.need === "state") return photo.state === b.state;
  return true;
}

// --- Hoaxes and credibility. A staged photo (a costume) passes for real until
// someone looks closely: the Bureau's buyers catch 1 in 4, the paper 1 in 7,
// wanted posters 2 in 5, graders 3 in 5 (and a friend who buys one and has it
// graded exposes you just the same). Caught, you lose credibility; honest sales
// earn it back. Credibility (0-100, start 50) sets what buyers pay you.

export const CRED_START = 50;
export const HOAX_CATCH = { bureau: 0.25, paper: 1 / 7, bounty: 0.4, grading: 0.6 } as const;
export const HOAX_PENALTY = 15;

/** What buyers pay you, by your credibility: 0.6x (a known crank) to 1.4x (renowned). */
export const credX = (cred: number) => Math.round((0.6 + Math.max(0, Math.min(100, cred)) * 0.008) * 100) / 100;

export function credName(cred: number) {
  if (cred >= 85) return "Renowned";
  if (cred >= 65) return "Respected";
  if (cred >= 40) return "Hobbyist";
  if (cred >= 20) return "Questionable";
  return "Known crank";
}

// --- Night recordings: a parabolic mic at a hunt spot after dark. What's there
// this window is on the tape (sometimes something farther off, sometimes only
// crickets), with a hidden quality like a photo's. The Bureau buys them; the
// Midnight Caller (a late-night radio show) pays more for one a night with
// something on it.

export const isNight = (hour: number) => hour >= 19.5 || hour < 5.5;
export const RADIO_EVERY_MS = 20 * 3_600_000;

export function recordingPrice(c: Creature | null, quality: number, at = Date.now()): number {
  if (!c) return 1;
  return Math.max(1, Math.round(BASE[c.tier] * 2 * (0.5 + quality / 100) * dailySwing(`${c.id}|audio`, marketDay(at))));
}

// --- Field stations: your home base (display case, plaques, trophies), in the look you've
// bought. Friends can visit.

export type StationLook = "tent" | "cabin" | "airstream" | "lookout" | "lighthouse";
export const STATIONS: Record<StationLook, { name: string; emoji: string; price: number; bg: string }> = {
  tent: { name: "Pup tent", emoji: "⛺", price: 0, bg: "linear-gradient(180deg,#1d2a22,#121815)" },
  cabin: { name: "Log cabin", emoji: "🛖", price: 80, bg: "linear-gradient(180deg,#3a2718,#1a120b)" },
  airstream: { name: "Airstream", emoji: "🚐", price: 120, bg: "linear-gradient(180deg,#3b4048,#191c20)" },
  lookout: { name: "Fire lookout", emoji: "🗼", price: 200, bg: "linear-gradient(180deg,#2d3b4d,#141b24)" },
  lighthouse: { name: "Lighthouse", emoji: "🏠", price: 300, bg: "linear-gradient(180deg,#24364a,#0d1620)" },
};
export const STATION_KINDS = Object.keys(STATIONS) as StationLook[];
/** The bigger station looks need a hunter level too, not just cash: they're earned in the field. */
export const STATION_LEVEL: Record<StationLook, number> = { tent: 1, cabin: 3, airstream: 6, lookout: 10, lighthouse: 15 };
