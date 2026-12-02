/**
 * Your part in the running storylines (storylines.ts): the clues you've found, your theory, and the
 * payout for the right one. The story itself is the same for everyone; this is only what you did.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { castById } from "@/lib/cast";
import { ASK_ANYWHERE_MS, ASK_FEET, allClues, clueChapter, chapterAt, storyById, storyOver, storyStartAt, theoriesOpen, type Story } from "@/lib/storylines";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  // Live stories (content.ts) first, so a story published since this build counts.
  await (await import("@/lib/content.server")).ensureLive();
  const { getSql } = await import("@/lib/db");
  return getSql();
}

const g = globalThis as { __devStoryNow?: number | null };

/** The story clock: the real time, or (development only, for tests) a time set by devStoryClock. */
const clock = () => (import.meta.env.DEV && g.__devStoryNow ? g.__devStoryNow : Date.now());

export type MyStory = {
  story: string;
  clues: string[];
  theory: string | null;
  paid: boolean;
  /** The story clock, so the phone shows the same chapters the server counts. */
  now: number;
  /** After the finale: how you did. */
  result?: { right: boolean; reward: number; trophy: boolean; allClues: boolean };
};

const readStory = (input: unknown) => String(((input ?? {}) as { story?: unknown }).story ?? "").slice(0, 60);
/** Looked up after openSql (which loads live stories). */
const mustStory = (id: string) => {
  const story = storyById.get(id);
  if (!story) throw new Error("No such story.");
  return story;
};

async function rowFor(sql: Sql, userId: string, story: Story) {
  const rows = await sql<{ clues: string; theory: string | null; paid: boolean }>`select clues, theory, paid from hunt_story where user_id = ${userId} and story = ${story.id}`;
  return rows[0] ?? { clues: "", theory: null, paid: false };
}
const clueList = (s: string) => s.split(",").filter(Boolean);

async function saveClues(sql: Sql, userId: string, story: Story, clues: string[]) {
  const text = [...new Set(clues)].join(",");
  await sql`insert into hunt_story (user_id, story, clues) values (${userId}, ${story.id}, ${text}) on conflict (user_id, story) do update set clues = ${text}`;
}

/** A catch after dark (by the sun where it was caught) since the story began. */
async function caughtAfterDark(sql: Sql, userId: string, story: Story, now: number) {
  const rows = await sql<{ at: number; lon: number }>`
    select (extract(epoch from caught_at) * 1000)::float8 as at, lon from cryptid_specimens
    where user_id = ${userId} and caught_at >= ${new Date(storyStartAt(story)).toISOString()} and (${import.meta.env.DEV} or not test)
    order by caught_at desc limit 300
  `;
  return rows.some((r) => {
    const at = Number(r.at);
    if (at > now) return false;
    const hour = (((new Date(at).getUTCHours() + new Date(at).getUTCMinutes() / 60 + Number(r.lon) / 15) % 24) + 24) % 24;
    return hour >= 19 || hour < 5;
  });
}

async function view(sql: Sql, userId: string, story: Story): Promise<MyStory> {
  const now = clock();
  const row = await rowFor(sql, userId, story);
  let clues = clueList(row.clues);
  // Clues you get just for being there: the free ones out so far, and a catch after dark.
  const out = (id: string) => {
    const ch = clueChapter(story, id);
    return Boolean(ch && chapterAt(story, ch) <= now);
  };
  const add: string[] = [];
  for (const k of allClues(story)) {
    if (clues.includes(k.id) || !out(k.id) || now >= chapterAt(story, story.chapters[story.chapters.length - 1]!)) continue;
    if (k.how.by === "free") add.push(k.id);
    if (k.how.by === "night" && (await caughtAfterDark(sql, userId, story, now))) add.push(k.id);
  }
  // Free clues still count after the finale (they were in the paper).
  if (storyOver(story, now)) for (const k of allClues(story)) if (k.how.by === "free" && !clues.includes(k.id)) add.push(k.id);
  if (add.length) {
    clues = [...clues, ...add];
    await saveClues(sql, userId, story, clues);
  }
  const base: MyStory = { story: story.id, clues, theory: row.theory, paid: row.paid, now };
  if (!storyOver(story, now) || !row.theory) return base;
  const right = row.theory === story.answer;
  const every = allClues(story).every((k) => clues.includes(k.id));
  return { ...base, result: { right, reward: right ? story.reward + (every ? story.allClues : 0) : 0, trophy: right, allClues: every } };
}

export const myStory = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ story: readStory(input) }))
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    return view(sql, context.userId, mustStory(data.story));
  });

/** Ask around (or report a trail cam): a clue, if it's out and it's got that way. */
export const findClue = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    const where = Number.isFinite(lat) && Number.isFinite(lon) && /^\d{1,5}\/\d{1,5}$/.test(String(row.tile ?? "")) ? { lat, lon, tile: String(row.tile), accuracy: Number(row.accuracy) || 0, mocked: row.mocked === true } : null;
    return { story: readStory(input), clue: String(row.clue ?? ""), where };
  })
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const story = mustStory(data.story);
    const clue = allClues(story).find((k) => k.id === data.clue);
    if (!clue) throw new Error("No such clue.");
    const now = clock();
    const ch = clueChapter(story, clue.id)!;
    if (chapterAt(story, ch) > now) throw new Error("That hasn't happened yet.");
    if (storyOver(story, now)) throw new Error("The story's over: that's in the past now.");
    if (clue.how.by !== "ask" && clue.how.by !== "cam") throw new Error("That one turns up on its own.");
    const row = await rowFor(sql, context.userId, story);
    if (clueList(row.clues).includes(clue.id)) return view(sql, context.userId, story);
    // Asking someone: at their kind of place near you (after a couple of days word gets around and
    // anywhere will do), with what they want from your bag, which they keep.
    if (clue.how.by === "ask") {
      const person = castById.get(clue.how.who)!;
      const first = person.name.split(" ")[0];
      if (now < chapterAt(story, ch) + ASK_ANYWHERE_MS) {
        const w = data.where;
        if (!w) throw new Error(`Go and find ${first}: at ${person.ask.atWords} near you.`);
        if (w.mocked) throw new Error("This phone is reporting a made-up location.");
        const { readServerTile } = await import("@/lib/hunt");
        const { feetBetween } = await import("@/lib/cryptids");
        const tile = await readServerTile(sql, w.tile);
        const slack = Math.min(50, Math.max(0, w.accuracy * 3.28 - 30));
        const near = (tile?.supplies ?? []).some((p) => person.ask.at.includes(p[1]) && feetBetween(w.lat, w.lon, p[3], p[4]) <= ASK_FEET + slack);
        if (!near) throw new Error(`${first} isn't here. Find ${person.ask.atWords} near you (within ${ASK_FEET} feet), or wait: after two days, word gets around.`);
      }
      const kind = person.ask.wants.startsWith("gear:") ? person.ask.wants.slice(5) : null;
      const have = await sql<{ item: string }>`
        select item from cryptid_bag where user_id = ${context.userId} and n > 0
          and (item = ${person.ask.wants} or (${kind}::text is not null and item like ${`brand:${kind ?? "-"}:%`}))
        order by item = ${person.ask.wants} desc limit 1
      `;
      if (!have[0]) throw new Error(`${first} wants ${person.ask.wantsWords}. Bring some and ask again.`);
      const spent = await sql`update cryptid_bag set n = n - 1 where user_id = ${context.userId} and item = ${have[0].item} and n > 0 returning n`;
      if (!spent[0]) throw new Error(`${first} wants ${person.ask.wantsWords}. Bring some and ask again.`);
      await sql`delete from cryptid_bag where user_id = ${context.userId} and item = ${have[0].item} and n <= 0`;
    }
    await saveClues(sql, context.userId, story, [...clueList(row.clues), clue.id]);
    return view(sql, context.userId, story);
  });

/** Pick (or change) your theory, while theories are open. */
export const pickTheory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ story: readStory(input), theory: String(((input ?? {}) as { theory?: unknown }).theory ?? "") }))
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const story = mustStory(data.story);
    if (!story.theories.some((t) => t.id === data.theory)) throw new Error("No such theory.");
    if (!theoriesOpen(story, clock())) throw new Error(storyOver(story, clock()) ? "Too late: the story's over." : "Not yet: theories open later in the story.");
    await sql`insert into hunt_story (user_id, story, theory, theory_at) values (${context.userId}, ${story.id}, ${data.theory}, now())
      on conflict (user_id, story) do update set theory = ${data.theory}, theory_at = now()`;
    return view(sql, context.userId, story);
  });

/** After the finale: the trophy and the cash, once, for the right theory. */
export const claimStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ story: readStory(input) }))
  .handler(async ({ context, data }) => {
    const sql = await openSql();
    const story = mustStory(data.story);
    const v = await view(sql, context.userId, story);
    if (!v.result?.right || v.paid) return v;
    const claimed = await sql`update hunt_story set paid = true where user_id = ${context.userId} and story = ${story.id} and not paid returning story`;
    if (!claimed[0]) return v;
    const { giveTrophy } = await import("@/lib/pets");
    await giveTrophy(sql, context.userId, story.trophy.id);
    const cents = v.result.reward * 100;
    await sql`insert into hunt_wallet (user_id) values (${context.userId}) on conflict (user_id) do nothing`;
    await sql`update hunt_wallet set cash = cash + ${v.result.reward} where user_id = ${context.userId}`;
    await sql`insert into hunt_ledger (id, user_id, amount, reason, ref) values (${`hl-${crypto.randomUUID()}`}, ${context.userId}, ${Math.round(cents / 100)}, ${"story"}, ${story.id})`;
    return { ...v, paid: true };
  });

/** Development only (browser tests): set the story clock (null: back to real time). */
export const devStoryClock = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const at = ((input ?? {}) as { at?: unknown }).at;
    return { at: at == null ? null : Number(at) };
  })
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    g.__devStoryNow = data.at;
    return { now: clock() };
  });

/** Development only (browser tests): put an item in your bag. */
export const devStoryGive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ item: String(((input ?? {}) as { item?: unknown }).item ?? "").slice(0, 60) }))
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${data.item}, 1) on conflict (user_id, item) do update set n = cryptid_bag.n + 1`;
    return { ok: true };
  });
