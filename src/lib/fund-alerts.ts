/**
 * Fund alerts (opt-in): a notification when a house fund you're in has a sharp day, and, if you're
 * in Ponzi Pines, when the warning signs show up on Critter and when redemptions are "paused". Fund
 * prices and Ponzi Pines' saga come from the clock (hedge-funds.ts, critter.ts), so, like share
 * alerts, the phone works the day out ahead and schedules them itself: they arrive with the app
 * closed. Rescheduled when your stakes change or the hunt opens.
 */
import { cancelHuntNotes, scheduleHuntNotes } from "@/lib/hunt-notify";
import { CLOSE_MIN, marketMinute, OPEN_MIN } from "@/lib/exchange";
import { marketDay, money } from "@/lib/photo-market";
import { fundById, navAt, navClose, ponziName, ponziState, readUnitKey } from "@/lib/hedge-funds";

const ON_KEY = "fund-alerts-on";
const KEYS_KEY = "fund-alerts-keys";
/** A fund down this much on the day (from yesterday's close) gets an alert. */
export const DROP_PCT = 3;
const STEP_MIN = 5;

export type Stake = { key: string; units: number };
type Note = { key: string; at: number; title: string; body: string };

export function fundAlertsOn() {
  try {
    return localStorage.getItem(ON_KEY) === "1";
  } catch {
    return false;
  }
}

/** Today's fund alerts for these stakes, from `now` on (pure: no scheduling). */
export function fundNotes(stakes: Stake[], now = Date.now(), ponziPosts: { at: number; text: string }[] = []): Note[] {
  const day = marketDay(now);
  const dayStart = day * 86_400_000 + 5 * 3_600_000;
  const out: Note[] = [];
  for (const s of stakes) {
    const k = readUnitKey(s.key);
    if (!k || s.units <= 0) continue;
    const f = fundById.get(k.id)!;
    if (k.id === "ponzi") {
      const ps = ponziState(day);
      if (ps.era.n !== (k.era ?? 1) || ps.collapsed) continue;
      // The warning signs: when they go up on Critter.
      for (const p of ponziPosts) {
        if (p.at <= now) continue;
        out.push({ key: `funds:${day}:pz:${p.at}`, at: p.at, title: `🌲 People are talking about ${ponziName(ps.era.n)}`, body: `${p.text.length > 120 ? `${p.text.slice(0, 117)}…` : p.text} (You have ${money(s.units * navAt("ponzi", p.at, ps.era.n))} in it.)` });
      }
      if (ps.gated) {
        const at = Math.max(now + 60_000, dayStart + OPEN_MIN * 60_000);
        out.push({ key: `funds:${day}:pz:gate`, at, title: `🌲 ${ponziName(ps.era.n)} paused redemptions`, body: `"Totally normal," they say. You can't cash out today. Your stake: ${money(s.units * navAt("ponzi", at, ps.era.n))}.` });
      }
      continue;
    }
    // A sharp day: the first time today it's DROP_PCT down from yesterday's close.
    const prev = navClose(k.id, day - 1);
    const down = (at: number) => (navAt(k.id, at) / prev - 1) * 100 <= -DROP_PCT;
    if (marketMinute(now) > OPEN_MIN && down(now)) continue; // already down: no late alert
    for (let m = Math.max(OPEN_MIN, Math.ceil(marketMinute(now) / STEP_MIN) * STEP_MIN); m < CLOSE_MIN; m += STEP_MIN) {
      const at = dayStart + m * 60_000;
      if (at <= now || !down(at)) continue;
      const nav = navAt(k.id, at);
      out.push({ key: `funds:${day}:${k.id}`, at, title: `📉 ${f.name} is down ${Math.abs((nav / prev - 1) * 100).toFixed(1)}% today`, body: `Your stake: ${money(s.units * nav)} (${money(s.units * prev)} at yesterday's close). ${f.manager} has not commented.` });
      break;
    }
  }
  return out;
}

/** Ponzi Pines' warning posts today (from Critter's feed, the same for everyone). */
async function ponziWarnings(now: number) {
  const { feed } = await import("@/lib/critter");
  const day = marketDay(now);
  const end = day * 86_400_000 + 5 * 3_600_000 + 24 * 3_600_000 - 1;
  return feed(end, 24)
    .filter((p) => p.id === `pzw${day}`)
    .map((p) => ({ at: p.at, text: p.text }));
}

/** Replace any fund alerts scheduled before with today's for these stakes. */
export async function scheduleFundAlerts(stakes: Stake[]) {
  let old: string[] = [];
  try {
    old = JSON.parse(localStorage.getItem(KEYS_KEY) ?? "[]") as string[];
  } catch {
    /* none */
  }
  await cancelHuntNotes(old);
  if (!fundAlertsOn() || !stakes.length) {
    try {
      localStorage.removeItem(KEYS_KEY);
    } catch {
      /* fine */
    }
    return [];
  }
  await (await import("@/lib/exchange-store")).loadDemand().catch(() => {});
  const now = Date.now();
  const notes = fundNotes(stakes, now, stakes.some((s) => s.key.startsWith("ponzi")) ? await ponziWarnings(now) : []);
  await scheduleHuntNotes(notes.map((n) => ({ ...n, open: { open: "money" as const, view: "markets", sub: "funds" } })));
  try {
    localStorage.setItem(KEYS_KEY, JSON.stringify(notes.map((n) => n.key)));
  } catch {
    /* fine */
  }
  return notes;
}

export async function setFundAlerts(on: boolean, stakes: Stake[]) {
  try {
    if (on) localStorage.setItem(ON_KEY, "1");
    else localStorage.removeItem(ON_KEY);
  } catch {
    /* fine */
  }
  return scheduleFundAlerts(stakes);
}
