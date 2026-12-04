/**
 * Share alerts: a notification when the stocks you own move. Prices come from the clock (and the
 * day's player pushes, which the phone already has), so the phone can work out today's session
 * ahead of time and schedule the alerts itself: they arrive with the app closed and need nothing
 * from the server. Rescheduled whenever your holdings change or the hunt opens.
 *
 * - A move: the first time today a stock you own is up or down by your threshold (2, 3 or 5%)
 *   from yesterday's close (and again at twice that), one notification with everything that crossed at that minute.
 * - The close: your shares' day, if they moved CLOSE_PCT or more together.
 * Can be switched off in Money.
 */
import { cancelHuntNotes, scheduleHuntNotes } from "@/lib/hunt-notify";
import { closeOn, CLOSE_MIN, marketMinute, OPEN_MIN, priceAt, tickerBySym } from "@/lib/exchange";
import { marketDay, money } from "@/lib/photo-market";

/** How big a move gets an alert (you pick; a second alert at twice that). */
export const MOVE_CHOICES = [2, 3, 5] as const;
export const MOVE_PCT = 3;
export const CLOSE_PCT = 3;
const PCT_KEY = "share-alerts-pct";
export function alertPct(): number {
  try {
    const v = Number(localStorage.getItem(PCT_KEY));
    return (MOVE_CHOICES as readonly number[]).includes(v) ? v : MOVE_PCT;
  } catch {
    return MOVE_PCT;
  }
}
export function setAlertPct(v: number) {
  try {
    localStorage.setItem(PCT_KEY, String(v));
  } catch {
    /* fine */
  }
}
const OFF_KEY = "share-alerts-off";
const KEYS_KEY = "share-alerts-keys";
const STEP_MIN = 5;

export type Held = { sym: string; shares: number };
type Note = { key: string; at: number; title: string; body: string };

export function shareAlertsOn() {
  try {
    return localStorage.getItem(OFF_KEY) !== "1";
  } catch {
    return true;
  }
}

const pct = (p: number) => `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(1)}%`;

/** Today's alerts for these holdings, from `now` to the close (pure: no scheduling). */
export function shareNotes(held: Held[], now = Date.now(), movePct = MOVE_PCT): Note[] {
  const BIG_PCT = movePct * 2;
  const MOVE = movePct;
  const day = marketDay(now);
  const dayStart = day * 86_400_000 + 5 * 3_600_000;
  const list = held.map((h) => ({ ...h, t: tickerBySym.get(h.sym) })).filter((h) => h.t && h.shares > 0) as (Held & { t: NonNullable<ReturnType<typeof tickerBySym.get>> })[];
  if (!list.length) return [];
  const prev = new Map(list.map((h) => [h.sym, closeOn(h.t, day - 1)]));
  const out: Note[] = [];
  const crossed = new Map<string, number>(); // sym → highest band crossed (1: MOVE, 2: BIG)
  const from = Math.max(OPEN_MIN, Math.ceil(marketMinute(now) / STEP_MIN) * STEP_MIN);
  // What already crossed before now doesn't get a late alert.
  if (marketMinute(now) > OPEN_MIN) {
    for (const h of list) {
      const p = (priceAt(h.t, now) / prev.get(h.sym)! - 1) * 100;
      crossed.set(h.sym, Math.abs(p) >= BIG_PCT ? 2 : Math.abs(p) >= MOVE ? 1 : 0);
    }
  }
  for (let m = from; m < CLOSE_MIN; m += STEP_MIN) {
    const at = dayStart + m * 60_000;
    const moved: string[] = [];
    let up = 0;
    for (const h of list) {
      const p = (priceAt(h.t, at) / prev.get(h.sym)! - 1) * 100;
      const band = Math.abs(p) >= BIG_PCT ? 2 : Math.abs(p) >= MOVE ? 1 : 0;
      if (band > (crossed.get(h.sym) ?? 0)) {
        crossed.set(h.sym, band);
        const worth = priceAt(h.t, at) * h.shares;
        const change = worth - prev.get(h.sym)! * h.shares;
        moved.push(`$${h.sym} ${pct(p)} (your ${h.shares}: ${money(worth)}, ${change >= 0 ? "+" : "−"}${money(Math.abs(change))})`);
        up += p >= 0 ? 1 : -1;
      }
    }
    if (moved.length) {
      out.push({
        key: `shares:${day}:${m}`,
        at,
        title: up > 0 ? "📈 Your shares are up" : up < 0 ? "📉 Your shares are down" : "📊 Your shares are moving",
        body: moved.join(" · "),
      });
    }
  }
  // The close: your day, if it was a big one.
  const closeAt = dayStart + CLOSE_MIN * 60_000;
  if (closeAt > now) {
    const was = list.reduce((a, h) => a + prev.get(h.sym)! * h.shares, 0);
    const is = list.reduce((a, h) => a + closeOn(h.t, day) * h.shares, 0);
    const p = (is / was - 1) * 100;
    if (Math.abs(p) >= CLOSE_PCT) out.push({ key: `shares:${day}:close`, at: closeAt, title: p >= 0 ? "🔔 Good day on the Exchange" : "🔔 Rough day on the Exchange", body: `Your shares closed ${pct(p)} today: ${money(is)} (${p >= 0 ? "+" : "−"}${money(Math.abs(is - was))}).` });
  }
  return out;
}

/** Replace any alerts scheduled before with today's for these holdings. */
export async function scheduleShareAlerts(held: Held[]) {
  let old: string[] = [];
  try {
    old = JSON.parse(localStorage.getItem(KEYS_KEY) ?? "[]") as string[];
  } catch {
    /* none */
  }
  await cancelHuntNotes(old);
  if (!shareAlertsOn()) {
    localStorage.removeItem(KEYS_KEY);
    return [];
  }
  // Today's player pushes first, so the prices match the Exchange's.
  await (await import("@/lib/exchange-store")).loadDemand().catch(() => {});
  const notes = shareNotes(held, Date.now(), alertPct());
  await scheduleHuntNotes(notes.map((n) => ({ ...n, open: { open: "money" as const, view: "markets", sub: "stocks" } })));
  try {
    localStorage.setItem(KEYS_KEY, JSON.stringify(notes.map((n) => n.key)));
  } catch {
    /* fine */
  }
  return notes;
}

export async function setShareAlerts(on: boolean, held: Held[]) {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    /* fine */
  }
  await scheduleShareAlerts(held);
}
