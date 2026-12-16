/**
 * Chat streak alerts: a few hours before a streak with a friend runs out (midnight where you are) and
 * you haven't sent them anything today, a notification to keep it going. Scheduled on the phone like
 * the hunt's alerts, from the streaks the chats already know (chat-pulse.ts), and redone whenever the
 * app opens or goes to the background, so one you've already answered is taken back. Switched off in
 * Alerts ("Chat streaks"). Tapped: that chat.
 */
import { alertOn } from "@/lib/alert-prefs";
import { nativeApp } from "@/lib/native";

/** How long before the end the reminder comes (or right away, if it's later than that already). */
export const STREAK_WARN_MS = 3 * 3_600_000;

export async function refreshStreakAlerts(now = Date.now()) {
  if (!nativeApp) return;
  const { cancelHuntKind, scheduleHuntNotes } = await import("@/lib/hunt-notify");
  await cancelHuntKind("streak");
  if (!alertOn("streak")) return;
  const { friendFaces } = await import("@/lib/chat-pulse");
  const { loadStreaks } = await import("@/lib/chat-pulse-live");
  const [streaks, faces] = await Promise.all([loadStreaks(), friendFaces()]);
  const names = new Map(faces.map((f) => [f.id, f.name]));
  await scheduleHuntNotes(streakNotes(streaks, names, now));
}

/** The reminders for these streaks (shared with the tests). */
export function streakNotes(streaks: Record<string, { days: number; today: { me: boolean; them: boolean }; endsAt: number | null }>, names: Map<string, string>, now = Date.now()) {
  const notes: { key: string; at: number; title: string; body: string; open: { open: "chat"; thread: string } }[] = [];
  for (const [friend, s] of Object.entries(streaks)) {
    if (!s.endsAt || s.today.me || s.endsAt <= now + 60_000) continue;
    const name = names.get(friend) ?? "your friend";
    const at = Math.max(now + 30_000, s.endsAt - STREAK_WARN_MS);
    const hours = Math.max(1, Math.round((s.endsAt - at) / 3_600_000));
    notes.push({
      key: `streak:${friend}:${new Date(s.endsAt).toISOString().slice(0, 10)}`,
      at,
      title: `🔥 ${s.days}-day streak with ${name}`,
      body: s.today.them ? `${name} already sent something today. Your turn, in the next ${hours === 1 ? "hour" : `${hours} hours`}.` : `It ends at midnight. Send ${name} something to keep it going.`,
      open: { open: "chat", thread: `friend:${friend}` },
    });
  }
  return notes;
}
