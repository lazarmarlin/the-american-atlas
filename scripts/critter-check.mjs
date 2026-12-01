#!/usr/bin/env node
/**
 * npm run critter:check — checks every batch in /critter/posts and /critter/accounts:
 * JSON that parses, kinds and placeholders the game knows, no duplicates, handles that
 * don't clash, and an account for every kind of post. The app leaves out anything this
 * flags, so a bad row never breaks the feed; this just tells you which ones.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { KINDS, checkAccount, checkPost } from "../critter/rules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let problems = 0;
const say = (msg) => console.log(msg);
const flag = (msg) => {
  problems++;
  console.log(`  ✗ ${msg}`);
};

async function batches(dir) {
  const names = (await readdir(join(root, "critter", dir)).catch(() => [])).filter((n) => n.endsWith(".json")).sort();
  const out = [];
  for (const name of names) {
    try {
      const rows = JSON.parse(await readFile(join(root, "critter", dir, name), "utf8"));
      if (!Array.isArray(rows)) flag(`${dir}/${name}: should be a JSON array [ … ]`);
      else out.push({ name, rows });
    } catch (err) {
      flag(`${dir}/${name}: not valid JSON (${err.message.split("\n")[0]})`);
    }
  }
  return out;
}

// The built-in accounts (src/lib/critter.ts), so a batch doesn't reuse their handles.
const builtIn = new Set([...(await readFile(join(root, "src/lib/critter.ts"), "utf8")).matchAll(/handle: "([^"]+)"/g)].map((m) => m[1].toLowerCase()));

say("Critter accounts");
const handles = new Map();
const kindsCovered = new Set();
let accounts = 0;
for (const { name, rows } of await batches("accounts")) {
  let ok = 0;
  rows.forEach((row, i) => {
    const { account, error } = checkAccount(row);
    if (error) return flag(`accounts/${name} #${i + 1}: ${error}`);
    const key = account.handle.toLowerCase();
    if (builtIn.has(key)) return flag(`accounts/${name} #${i + 1}: @${account.handle} is a built-in account's handle`);
    if (handles.has(key)) return flag(`accounts/${name} #${i + 1}: @${account.handle} is already used in ${handles.get(key)}`);
    handles.set(key, `accounts/${name}`);
    account.kinds.forEach((k) => kindsCovered.add(k));
    ok++;
  });
  accounts += ok;
  say(`  ${name}: ${ok} of ${rows.length} ok`);
}

say("Critter posts");
const texts = new Map();
const byKind = Object.fromEntries(KINDS.map((k) => [k, 0]));
let posts = 0;
for (const { name, rows } of await batches("posts")) {
  let ok = 0;
  rows.forEach((row, i) => {
    const { post, error } = checkPost(row);
    if (error) return flag(`posts/${name} #${i + 1}: ${error}  — "${String(row?.text ?? "").slice(0, 60)}"`);
    const key = post.text.toLowerCase();
    if (texts.has(key)) return flag(`posts/${name} #${i + 1}: duplicate of one in ${texts.get(key)}  — "${post.text.slice(0, 60)}"`);
    texts.set(key, `posts/${name}`);
    byKind[post.kind]++;
    ok++;
  });
  posts += ok;
  say(`  ${name}: ${ok} of ${rows.length} ok`);
}

say(`\nIn the feed: ${posts} posts (${KINDS.map((k) => `${k} ${byKind[k]}`).join(", ")}) and ${accounts} accounts, plus the built-in ones.`);
// Every kind of post needs someone to post it (the built-in accounts cover every kind too, so this is a heads-up).
const missing = KINDS.filter((k) => byKind[k] && !kindsCovered.has(k));
if (missing.length) say(`  note: no batch account posts ${missing.join(", ")} (the built-in accounts will)`);
if (problems) {
  say(`\n${problems} row${problems === 1 ? "" : "s"} will be left out. Fix ${problems === 1 ? "it" : "them"} and run again.`);
  process.exit(1);
}
say("All good.");
