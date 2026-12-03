/**
 * Running storylines: a mystery in Hollow Creek told over a couple of weeks, the same for everyone.
 * Each chapter comes out at 8 AM Eastern on its day, with a clipping from the Hollow Creek Courier
 * and the cast (cast.ts) posting about it on Critter. Clues turn up as you play: some come with a
 * chapter, some you get by asking around town, some by going out (a catch after dark, a trail cam).
 * Near the end you pick what you think is going on; the last chapter says who was right. Get it
 * right for a trophy and some cash (story.ts keeps your clues and your theory).
 *
 * To add a story: drop a JSON file in /stories (see /stories/README.md). Basecamp → Town → Story.
 */
import type { CastId } from "@/lib/cast";
import { checkStory } from "../../stories/rules.mjs";

export type ClueHow =
  /** Comes with its chapter. */
  | { by: "free" }
  /** Ask this person (Town → Story, or their page in People). */
  | { by: "ask"; who: CastId }
  /** Catch anything after dark while the story's running. */
  | { by: "night" }
  /** Put out a trail cam while the story's running. */
  | { by: "cam" };

export type Clue = { id: string; title: string; text: string; how: ClueHow };
export type StoryPost = { who: CastId | "chip"; text: string; /** Minutes after the chapter comes out. */ min: number };
export type Chapter = {
  /** Days after the story starts. */
  day: number;
  title: string;
  /** The Courier's clipping. */
  headline: string;
  clipping: string;
  posts: StoryPost[];
  clues: Clue[];
  /** Picking a theory opens with this chapter. */
  theories?: boolean;
};
export type Theory = { id: string; label: string; line: string };
export type Story = {
  id: string;
  title: string;
  blurb: string;
  /** The market day it starts (photo-market.ts marketDay). */
  start: number;
  chapters: Chapter[];
  theories: Theory[];
  answer: string;
  /** What you get for the right answer: a trophy for your station (glyph decor-<id>). */
  trophy: { id: string; name: string; emoji: string; slot: "wall" | "floor" | "desk" };
  reward: number;
  /** And for every clue as well. */
  allClues: number;
  ending: { right: string; wrong: string };
};

const DAY = 86_400_000;
/** Asking someone (story.ts): within this many feet of their kind of place. */
export const ASK_FEET = 150;
/** After this long from its chapter, word gets around: ask from anywhere (still with what they want). */
export const ASK_ANYWHERE_MS = 2 * DAY;
const marketDayOf = (y: number, m: number, d: number) => Math.floor((Date.UTC(y, m - 1, d, 12) - 5 * 3_600_000) / DAY);
/** When a chapter comes out: 8 AM Eastern (13:00 UTC) on its day. */
export const chapterAt = (story: Story, ch: Chapter) => (story.start + ch.day) * DAY + 13 * 3_600_000;
export const storyStartAt = (story: Story) => chapterAt(story, story.chapters[0]!);
export const finaleOf = (story: Story) => story.chapters[story.chapters.length - 1]!;
export const finaleAt = (story: Story) => chapterAt(story, finaleOf(story));

/** Every story in /stories (one JSON file each, in name order), checked (stories/rules.mjs). */
const files = import.meta.glob("/stories/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const bundled = Object.keys(files)
  .sort()
  .map((name) => files[name]);

/** The stories: the ones that came with the app, then live ones (content.ts), one at a time. */
export const STORIES: Story[] = [];
export const storyById = new Map<string, Story>();

/** Live stories (raw JSON, checked here) on top of the app's own. A live story replaces one with the same id. */
export function setLiveStories(rows: unknown[]) {
  const byId = new Map<string, Story>();
  for (const row of [...bundled, ...rows]) {
    const { story } = checkStory(row);
    if (!story) continue;
    const s = story as Omit<Story, "start"> & { start: string };
    const [y, m, d] = s.start.split("-").map(Number) as [number, number, number];
    byId.set(s.id, { ...s, start: marketDayOf(y, m, d) });
  }
  const loaded = [...byId.values()].sort((a, b) => a.start - b.start);
  STORIES.length = 0;
  storyById.clear();
  // One at a time: a story that would start before the last one's ending is left out (stories:check says so).
  for (const s of loaded) {
    const prev = STORIES[STORIES.length - 1];
    if (prev && storyStartAt(s) <= finaleAt(prev)) continue;
    STORIES.push(s);
    storyById.set(s.id, s);
  }
}
setLiveStories([]);

/** The story that's on (or the last one, after it's over), and the next one if it's announced. */
export function currentStory(now = Date.now()): Story | null {
  const started = STORIES.filter((s) => storyStartAt(s) <= now);
  return started[started.length - 1] ?? null;
}
export const nextStory = (now = Date.now()) => STORIES.find((s) => storyStartAt(s) > now) ?? null;

/** The chapters out so far. */
export const chaptersOut = (story: Story, now = Date.now()) => story.chapters.filter((c) => chapterAt(story, c) <= now);
export const allClues = (story: Story) => story.chapters.flatMap((c) => c.clues);
export const clueChapter = (story: Story, clueId: string) => story.chapters.find((c) => c.clues.some((k) => k.id === clueId)) ?? null;
/** Theories can be picked from the chapter that opens them until the finale. */
export const theoriesOpen = (story: Story, now = Date.now()) => {
  const ch = story.chapters.find((c) => c.theories);
  return Boolean(ch && chapterAt(story, ch) <= now && now < finaleAt(story));
};
export const storyOver = (story: Story, now = Date.now()) => finaleAt(story) <= now;
