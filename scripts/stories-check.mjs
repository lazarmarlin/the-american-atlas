#!/usr/bin/env node
/**
 * npm run stories:check — checks every story in /stories: JSON that parses, the rules
 * (stories/rules.mjs: townsfolk who exist, clue ids, the answer, lengths), no two stories at
 * once, and a trophy id that isn't already furniture. The app leaves out a story this flags;
 * this tells you why. It also lists the art the story still needs (it works without it).
 */
import { readdir, readFile, access } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkStory } from "../stories/rules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let problems = 0;
const flag = (msg) => {
  problems++;
  console.log(`  ✗ ${msg}`);
};
const has = (p) => access(join(root, p)).then(() => true, () => false);
const decorIds = new Set([...(await readFile(join(root, "src/lib/station.ts"), "utf8")).matchAll(/\{ id: "([^"]+)", name:/g)].map((m) => m[1]));

const names = (await readdir(join(root, "stories"))).filter((n) => n.endsWith(".json")).sort();
const ok = [];
for (const name of names) {
  console.log(`stories/${name}`);
  let row;
  try {
    row = JSON.parse(await readFile(join(root, "stories", name), "utf8"));
  } catch (err) {
    flag(`not valid JSON (${err.message.split("\n")[0]})`);
    continue;
  }
  const { story, problems: list } = checkStory(row);
  for (const p of list) flag(p);
  if (!story) continue;
  if (decorIds.has(story.trophy.id)) flag(`trophy.id "${story.trophy.id}" is already a piece of furniture; pick another`);
  if (ok.some((s) => s.id === story.id)) flag(`id "${story.id}" is already used by another story`);
  const DAY = 86_400_000;
  const startMs = Date.parse(`${story.start}T13:00:00Z`);
  const endMs = startMs + story.chapters[story.chapters.length - 1].day * DAY;
  const prev = ok[ok.length - 1];
  if (prev && startMs <= prev.endMs) flag(`starts ${story.start}, before "${prev.title}" ends (${new Date(prev.endMs).toISOString().slice(0, 10)}): one story at a time`);
  const clues = story.chapters.flatMap((c) => c.clues);
  console.log(`  ✓ "${story.title}": ${story.chapters.length} chapters over ${story.chapters[story.chapters.length - 1].day} days, ${clues.length} clues, answer "${story.answer}"`);
  if (!(await has(`art/glyphs/decor-${story.trophy.id}.png`))) console.log(`  · art still to draw: decor-${story.trophy.id} (${story.trophy.name}); the emoji stands in`);
  ok.push({ ...story, endMs });
}
const portraits = [];
for (const id of ["luann", "dale", "bev", "halvorsen", "pam", "terry", "nancy", "otis", "hal", "sue", "pete", "bernard"]) if (!(await has(`art/glyphs/cast-${id}.png`))) portraits.push(`cast-${id}`);
if (portraits.length) console.log(`\nPortraits still to draw (emoji stand in): ${portraits.join(", ")}`);
console.log(problems ? `\n${problems} problem${problems === 1 ? "" : "s"}: the app leaves those stories out.` : "\nAll good.");
process.exit(problems ? 1 : 0);
