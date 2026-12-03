// Rules for Hollow Creek stories (/stories/*.json), shared by the app (src/lib/storylines.ts) and
// the check (npm run stories:check). Plain JavaScript so the check runs with plain Node.

/** The townsfolk (src/lib/cast.ts). */
export const CAST_IDS = ["luann", "dale", "bev", "halvorsen", "pam", "terry", "nancy", "otis", "hal", "sue", "pete", "bernard", "vance"];
/** Who can post in a story: the townsfolk, and Chip Hollister of Bucks Wild!. */
export const POSTERS = [...CAST_IDS, "chip"];
export const CLUE_WAYS = ["free", "ask", "night", "cam"];
export const SLOTS = ["wall", "floor", "desk"];

const slug = (v) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(v ?? "")) && String(v).length <= 40;
const text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/**
 * A story, cleaned up, or the reasons it can't be used. `start` is a date (yyyy-mm-dd, Eastern):
 * chapter days count from it, and each chapter comes out at 8 AM Eastern.
 */
export function checkStory(row) {
  const problems = [];
  const bad = (msg) => problems.push(msg);
  if (!row || typeof row !== "object" || Array.isArray(row)) return { problems: ["should be one JSON object { … }"] };
  const need = (v, what, max) => {
    const t = text(v);
    if (!t) bad(`${what}: missing`);
    else if (t.length > max) bad(`${what}: longer than ${max} characters (${t.length})`);
    return t;
  };
  if (!slug(row.id)) bad(`id: use lowercase words joined by dashes, like "quarry-lights"`);
  const title = need(row.title, "title", 60);
  const blurb = need(row.blurb, "blurb", 200);
  const start = String(row.start ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(`${start}T12:00:00Z`))) bad(`start: a date like "2026-12-02"`);

  const theories = (Array.isArray(row.theories) ? row.theories : []).map((t, i) => {
    if (!slug(t?.id)) bad(`theory ${i + 1}: id should be lowercase words joined by dashes`);
    return { id: String(t?.id ?? ""), label: need(t?.label, `theory ${i + 1} label`, 40), line: need(t?.line, `theory ${i + 1} line`, 160) };
  });
  if (theories.length < 3 || theories.length > 5) bad("theories: 3 to 5 of them");
  if (new Set(theories.map((t) => t.id)).size !== theories.length) bad("theories: two have the same id");
  const answer = String(row.answer ?? "");
  if (!theories.some((t) => t.id === answer)) bad(`answer: must be one of the theory ids (${theories.map((t) => t.id).join(", ")})`);

  const tr = row.trophy ?? {};
  if (!slug(tr.id)) bad("trophy.id: lowercase words joined by dashes");
  const trophy = { id: String(tr.id ?? ""), name: need(tr.name, "trophy.name", 40), emoji: text(tr.emoji) || "🏆", slot: String(tr.slot ?? "") };
  if (!SLOTS.includes(trophy.slot)) bad(`trophy.slot: one of ${SLOTS.join(", ")}`);
  const reward = Number(row.reward);
  const allClues = Number(row.allClues);
  if (!Number.isInteger(reward) || reward < 0 || reward > 200) bad("reward: a whole number of dollars, 0 to 200");
  if (!Number.isInteger(allClues) || allClues < 0 || allClues > 100) bad("allClues: a whole number of dollars, 0 to 100");
  const ending = { right: need(row.ending?.right, "ending.right", 240), wrong: need(row.ending?.wrong, "ending.wrong", 240) };

  const raw = Array.isArray(row.chapters) ? row.chapters : [];
  if (raw.length < 4 || raw.length > 10) bad("chapters: 4 to 10 of them");
  const clueIds = new Set();
  let lastDay = -1;
  const chapters = raw.map((c, i) => {
    const at = `chapter ${i + 1}`;
    const day = Number(c?.day);
    if (!Number.isInteger(day) || day < 0 || day > 30) bad(`${at}: day should be a whole number, 0 to 30`);
    else if (i === 0 && day !== 0) bad("chapter 1: day should be 0");
    else if (day <= lastDay) bad(`${at}: day should come after chapter ${i}'s`);
    lastDay = day;
    const posts = (Array.isArray(c?.posts) ? c.posts : []).map((p, j) => {
      if (!POSTERS.includes(p?.who)) bad(`${at} post ${j + 1}: who should be one of ${POSTERS.join(", ")}`);
      const min = Number(p?.min);
      if (!Number.isInteger(min) || min < 0 || min > 4 * 24 * 60) bad(`${at} post ${j + 1}: min should be minutes after the chapter, 0 to 5760`);
      return { who: String(p?.who ?? ""), min, text: need(p?.text, `${at} post ${j + 1}`, 240) };
    });
    if (!posts.length) bad(`${at}: needs at least one post`);
    const clues = (Array.isArray(c?.clues) ? c.clues : []).map((k, j) => {
      const id = String(k?.id ?? "");
      if (!slug(id)) bad(`${at} clue ${j + 1}: id should be lowercase words joined by dashes`);
      else if (clueIds.has(id)) bad(`${at} clue ${j + 1}: "${id}" is used twice`);
      clueIds.add(id);
      const by = String(k?.how?.by ?? "");
      if (!CLUE_WAYS.includes(by)) bad(`${at} clue ${j + 1}: how.by should be one of ${CLUE_WAYS.join(", ")}`);
      if (by === "ask" && !CAST_IDS.includes(k?.how?.who)) bad(`${at} clue ${j + 1}: an "ask" clue needs how.who, one of ${CAST_IDS.join(", ")}`);
      const how = by === "ask" ? { by, who: String(k.how.who) } : { by };
      return { id, title: need(k?.title, `${at} clue ${j + 1} title`, 40), text: need(k?.text, `${at} clue ${j + 1} text`, 360), how };
    });
    return { day, title: need(c?.title, `${at} title`, 60), headline: need(c?.headline, `${at} headline`, 80), clipping: need(c?.clipping, `${at} clipping`, 900), posts, clues, ...(c?.theories === true ? { theories: true } : {}) };
  });
  const theoryAt = chapters.findIndex((c) => c.theories);
  if (chapters.filter((c) => c.theories).length !== 1) bad(`chapters: exactly one should have "theories": true (where picking a theory opens)`);
  else if (theoryAt === 0 || theoryAt === chapters.length - 1) bad("the theories chapter can't be the first or the last");
  if (chapters.length && chapters[chapters.length - 1].clues.length) bad("the last chapter is the ending: no clues in it");
  if (clueIds.size < 5 || clueIds.size > 16) bad(`clues: 5 to 16 in all (there are ${clueIds.size})`);

  if (problems.length) return { problems };
  return { story: { id: row.id, title, blurb, start, theories, answer, trophy, reward, allClues, ending, chapters }, problems };
}
