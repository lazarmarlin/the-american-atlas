/**
 * A phone notification when a new chapter of a Hollow Creek story comes out (storylines.ts), and when
 * the next story starts. Scheduled on the phone (like the other hunt alerts), for the chapters still
 * to come; on by default, switched off in Alerts ("Hollow Creek stories").
 */
import { chapterAt, STORIES, storyStartAt } from "@/lib/storylines";

export async function scheduleStoryAlerts(now = Date.now()) {
  const notes: { key: string; at: number; title: string; body: string; open: { open: "town" } }[] = [];
  for (const story of STORIES) {
    story.chapters.forEach((ch, i) => {
      const at = chapterAt(story, ch);
      if (at <= now) return;
      const first = i === 0;
      const last = i === story.chapters.length - 1;
      notes.push({
        key: `story:${story.id}:${i}`,
        at,
        title: first ? `New in Hollow Creek: ${story.title}` : last ? `${story.title}: the ending` : `${story.title}, chapter ${i + 1}`,
        body: first ? story.blurb : last ? "The last chapter is out. Were you right?" : `${ch.headline[0]}${ch.headline.slice(1).toLowerCase()}. New clues to find.`,
        open: { open: "town" },
      });
    });
  }
  // Only the next few (phones keep a limited number of scheduled notifications).
  notes.sort((a, b) => a.at - b.at);
  if (!notes.length || storyStartAt(STORIES[0]!) > now + 365 * 86_400_000) return;
  const { scheduleHuntNotes } = await import("@/lib/hunt-notify");
  await scheduleHuntNotes(notes.slice(0, 8));
}

/**
 * "New this week on Squatchslist": Monday mornings, when the weekly batch lands (squatch-gen.server.ts,
 * 13:00 UTC; this goes 30 minutes later). The next four, scheduled on the phone like the rest.
 * Switched off in Alerts ("New on Squatchslist"). Tapped: Basecamp › Town › Squatchslist.
 */
export async function scheduleSquatchAlerts(now = Date.now()) {
  const day = 86_400_000;
  const notes: { key: string; at: number; title: string; body: string; open: { open: "town"; screen: string } }[] = [];
  const today = new Date(now);
  const monday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) + ((8 - today.getUTCDay()) % 7) * day + 13.5 * 3_600_000;
  for (let i = 0; notes.length < 4 && i < 5; i++) {
    const at = monday + i * 7 * day;
    if (at <= now) continue;
    const week = Math.floor((Math.floor((at - 5 * 3_600_000) / day) + 3) / 7);
    notes.push({ key: `squatch:week-${week}`, at, title: "New this week on Squatchslist", body: "Fresh pets, furniture and secret recipes just went up. One of each per hunter, while they last.", open: { open: "town", screen: "list" } });
  }
  const { scheduleHuntNotes } = await import("@/lib/hunt-notify");
  await scheduleHuntNotes(notes);
}
