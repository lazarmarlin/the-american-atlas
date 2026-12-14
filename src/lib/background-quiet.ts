import { nativeApp } from "@/lib/native";

/**
 * The phone app in the background: the app's repeating timers (redraws, checks for this and that)
 * skip their turns, so it isn't busy all day on a screen nobody's looking at. Travel tracking
 * keeps the app alive in the background, and without this every timer kept going.
 *
 * What still runs is driven by events, not timers: the location service (which posts to the
 * server itself, live sharing included, and keeps a log the app catches up from on opening),
 * spoken "coming up"s while driving, and the phone's own message checks (MessageWatch.java).
 * A short trip away (a glance at another app) changes nothing: only after QUIET_AFTER_MS.
 * Back on screen, everything carries on at its next turn.
 *
 * On the web too: a tab left open in the background used to ask the server for updates all day.
 * Tracking's own timers (live sharing, stop and visit uploads) use `keepTicking`, which never
 * goes quiet.
 */
const QUIET_AFTER_MS = 20_000;
let hiddenAt = 0;

/** Away long enough for the app to be quiet? */
export function quietNow() {
  return hiddenAt > 0 && Date.now() - hiddenAt > QUIET_AFTER_MS;
}

let realInterval: typeof window.setInterval | null = null;

/**
 * A repeating timer that keeps going in a background web tab: for tracking only. In the phone
 * app it goes quiet like the rest, as before (the location service does this work there).
 */
export function keepTicking(fn: () => void, ms: number): number {
  if (nativeApp || !realInterval) return window.setInterval(fn, ms);
  return realInterval(fn, ms);
}

let installed = false;
/** On the phone and on the web alike (`always` is kept for the tests). */
export function installBackgroundQuiet(_always = false) {
  if (installed || typeof window === "undefined" || typeof document === "undefined") return;
  installed = true;
  const note = () => {
    hiddenAt = document.visibilityState === "hidden" ? hiddenAt || Date.now() : 0;
  };
  note();
  document.addEventListener("visibilitychange", note);
  const real = window.setInterval.bind(window);
  realInterval = real;
  window.setInterval = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
    if (typeof handler !== "function") return real(handler, ms, ...args);
    const fn = handler as (...a: unknown[]) => void;
    return real((...a: unknown[]) => {
      if (quietNow()) return;
      fn(...a);
    }, ms, ...args);
  }) as typeof window.setInterval;
}

installBackgroundQuiet();
