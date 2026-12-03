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
