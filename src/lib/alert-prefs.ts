/**
 * The on/off switches for the app's phone alerts that don't have a switch of their own elsewhere
 * (all of them live on one screen: components/alerts-screen.tsx). On unless switched off.
 * The daily heads-up, share alerts, fund alerts and On this day keep their own settings
 * (lib/hunt-daily, lib/share-alerts, lib/fund-alerts, lib/memories).
 */
export const ALERT_KINDS = ["places", "friends", "trailcam", "paper", "radar", "critter", "story", "squatch", "streak"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

const key = (kind: AlertKind) => `alert-off:${kind}`;

export function alertOn(kind: AlertKind) {
  try {
    return localStorage.getItem(key(kind)) !== "1";
  } catch {
    return true;
  }
}

export function setAlertOn(kind: AlertKind, on: boolean) {
  try {
    if (on) localStorage.removeItem(key(kind));
    else localStorage.setItem(key(kind), "1");
  } catch {
    /* storage blocked */
  }
}

/** Which switch a hunt notification's key falls under (null: one with its own setting). */
export function huntKindOf(noteKey: string): AlertKind | null {
  const head = noteKey.split(":")[0];
  return head === "trailcam" || head === "paper" || head === "radar" || head === "critter" || head === "story" || head === "squatch" || head === "streak" ? head : null;
}
