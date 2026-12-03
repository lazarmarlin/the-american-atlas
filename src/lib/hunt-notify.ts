/**
 * Cryptid Hunt's phone notifications (trail cam sightings, the paper coming out): scheduled on the
 * phone ahead of time, so they arrive with the app closed and nothing from the server.
 */
import { alertOn, huntKindOf, type AlertKind } from "@/lib/alert-prefs";
import { nativeApp } from "@/lib/native";

export type HuntOpen = { open: "trailcam"; cam: string } | { open: "newspaper"; issue: string } | { open: "radar" } | { open: "hunt" } | { open: "town" };

const CHANNEL = "cryptid-hunt";
let channelMade = false;

/** A stable notification id from a string. */
export function notifyId(key: string) {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 1) % 2_000_000_000;
}

type Note = { key: string; at: number; title: string; body: string; open: HuntOpen };

/** Schedule these (asking for permission the first time). Past ones are skipped. */
export async function scheduleHuntNotes(notes: Note[]) {
  if (!nativeApp) return;
  const future = notes.filter((n) => n.at > Date.now() + 5000).filter((n) => {
    const kind = huntKindOf(n.key);
    return !kind || alertOn(kind);
  });
  if (!future.length) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const perm = await LocalNotifications.checkPermissions().catch(() => ({ display: "denied" as const }));
    if (perm.display !== "granted") {
      const asked = await LocalNotifications.requestPermissions().catch(() => ({ display: "denied" as const }));
      if (asked.display !== "granted") return;
    }
    if (!channelMade) {
      await LocalNotifications.createChannel({ id: CHANNEL, name: "Cryptid Hunt", description: "Trail cam sightings and the local paper.", importance: 3 }).catch(() => {});
      channelMade = true;
    }
    await LocalNotifications.schedule({
      notifications: future.map((n) => ({
        id: notifyId(n.key),
        title: n.title,
        body: n.body,
        channelId: CHANNEL,
        smallIcon: "ic_stat_atlas",
        iconColor: "#e2b15a",
        schedule: { at: new Date(n.at), allowWhileIdle: true },
        extra: { ...n.open, kind: huntKindOf(n.key) ?? undefined },
      })),
    });
  } catch {
    // No notifications: the sightings still show when the app is opened.
  }
}

export async function cancelHuntNotes(keys: string[]) {
  if (!nativeApp || !keys.length) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: keys.map((k) => ({ id: notifyId(k) })) });
  } catch {
    // Nothing to cancel.
  }
}

/** Take back the ones already scheduled of a kind (its switch was turned off). */
export async function cancelHuntKind(kind: AlertKind) {
  if (!nativeApp) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const { notifications } = await LocalNotifications.getPending();
    const mine = notifications.filter((n) => (n.extra as { kind?: string } | undefined)?.kind === kind);
    if (mine.length) await LocalNotifications.cancel({ notifications: mine.map((n) => ({ id: n.id })) });
  } catch {
    // Nothing to cancel.
  }
}

// --- Tapping one: the hunt opens on it.

let pending: HuntOpen | null = null;
const listeners = new Set<(open: HuntOpen) => void>();

/** What a tapped notification asked to open (taken once). */
export function takeHuntOpen(): HuntOpen | null {
  const out = pending;
  pending = null;
  return out;
}

export function onHuntOpen(fn: (open: HuntOpen) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Listen for taps on our notifications (once, at start). `openHunt` brings the hunt up. */
export async function watchHuntNotes(openHunt: () => void) {
  if (!nativeApp) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
      const extra = action.notification.extra as HuntOpen | undefined;
      if (extra?.open !== "trailcam" && extra?.open !== "newspaper" && extra?.open !== "radar" && extra?.open !== "hunt") return;
      pending = extra;
      openHunt();
      listeners.forEach((fn) => fn(extra));
    });
  } catch {
    // No plugin.
  }
}
