#!/usr/bin/env node
/**
 * Put the repo's live content on Cloudflare R2 (runs at the end of every build), so phones get it
 * without an app update (src/lib/content.ts):
 *
 *   critter/posts/*.json, critter/accounts/*.json   Critter posts and accounts
 *   stories/*.json                                   Hollow Creek stories
 *   content/ads/*.json                               gear ads
 *   squatch/packs/*.json                             Squatchslist goods (sellers, furniture, pets, recipes)
 *   public/hunt-glyphs/*.webp                        every picture (so new art reaches old apps too)
 *
 * Packs and pictures are named by a hash of what's in them, so only new or changed ones are sent.
 * hunt/content/manifest.json lists what's live; packs and pictures published from the app (src
 * "admin") are left alone. With no R2 settings it does nothing; a failure warns but never fails or
 * holds up the build.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AwsClient } from "aws4fetch";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const say = (...args) => console.log("[live-content]", ...args);
const REQUEST_MS = 15_000;
const TOTAL_MS = 150_000;
const deadline = Date.now() + TOTAL_MS;
const late = () => Date.now() > deadline;

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT } = process.env;
if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || (!R2_ACCOUNT_ID && !R2_ENDPOINT)) {
  say("R2 isn't set up here: skipping.");
  process.exit(0);
}
const aws = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto", retries: 1 });
const client = { fetch: (url, init = {}) => aws.fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_MS) }) };
const base = `${(R2_ENDPOINT ?? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/+$/, "")}/${encodeURIComponent(R2_BUCKET)}`;
const url = (key) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
const ROOT = "hunt/content";
const MANIFEST = `${ROOT}/manifest.json`;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex").slice(0, 16);

const SOURCES = [
  { dir: "critter/posts", kind: "critter-posts" },
  { dir: "critter/accounts", kind: "critter-accounts" },
  { dir: "stories", kind: "story" },
  { dir: "content/ads", kind: "ads" },
  { dir: "squatch/packs", kind: "squatch" },
];

function localPacks() {
  const out = [];
  for (const { dir, kind } of SOURCES) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    for (const name of readdirSync(full).filter((n) => n.endsWith(".json")).sort()) {
      const bytes = readFileSync(join(full, name));
      try {
        JSON.parse(bytes.toString("utf8"));
      } catch {
        say(`${dir}/${name}: not valid JSON, skipped`);
        continue;
      }
      out.push({ id: `repo/${kind}/${name.slice(0, -5)}`, kind, h: hash(bytes), bytes });
    }
  }
  return out;
}

function localImages() {
  const dir = join(root, "public", "hunt-glyphs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /^[a-z0-9]+(-[a-z0-9]+)*\.webp$/.test(n))
    .map((n) => {
      const bytes = readFileSync(join(dir, n));
      return { name: n.slice(0, -5), h: hash(bytes), bytes };
    });
}

async function main() {
  const res = await client.fetch(url(MANIFEST));
  if (!res.ok && res.status !== 404) throw new Error(`reading the manifest: R2 ${res.status}`);
  const old = res.ok ? await res.json() : { v: 0, packs: [], images: {} };
  const have = new Set([...(old.packs ?? []).map((p) => `p:${p.h}`), ...Object.entries(old.images ?? {}).map(([n, i]) => `i:${n}.${i.h}`)]);

  const packs = localPacks();
  const images = localImages();
  const put = async (key, body, type) => {
    const r = await client.fetch(url(key), { method: "PUT", body, headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" } });
    if (!r.ok) throw new Error(`${key}: R2 ${r.status}`);
  };
  const jobs = [
    ...packs.filter((p) => !have.has(`p:${p.h}`)).map((p) => ({ key: `${ROOT}/p/${p.h}.json`, body: p.bytes, type: "application/json", done: p })),
    ...images.filter((i) => !have.has(`i:${i.name}.${i.h}`)).map((i) => ({ key: `${ROOT}/i/${i.name}.${i.h}.webp`, body: i.bytes, type: "image/webp", done: i })),
  ];
  const sent = new Set();
  let missed = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        if (late()) {
          missed++;
          continue;
        }
        try {
          await put(job.key, job.body, job.type);
          sent.add(job.done);
        } catch (err) {
          missed++;
          if (missed <= 3) say(err?.message ?? err);
        }
      }
    }),
  );
  if (missed) say(`${missed} file(s) didn't go up this time; they'll go with the next build.`);
  const up = (x) => sent.has(x) || have.has(x.name ? `i:${x.name}.${x.h}` : `p:${x.h}`);

  // The repo's packs and pictures, as they are now (only what's up); the app's own (admin) stay.
  const now = Date.now();
  const oldRepo = new Map((old.packs ?? []).filter((p) => p.src === "repo").map((p) => [p.id, p]));
  const nextPacks = [
    ...(old.packs ?? []).filter((p) => p.src === "admin"),
    ...packs.filter(up).map((p) => {
      const was = oldRepo.get(p.id);
      return { id: p.id, kind: p.kind, h: p.h, src: "repo", at: was && was.h === p.h ? was.at : now };
    }),
  ];
  const nextImages = {};
  for (const [n, i] of Object.entries(old.images ?? {})) if (i.src === "admin") nextImages[n] = i;
  for (const i of images.filter(up)) if (!nextImages[i.name]) nextImages[i.name] = { h: i.h, src: "repo" };

  const same =
    JSON.stringify([...(old.packs ?? [])].map((p) => `${p.id}:${p.h}`).sort()) === JSON.stringify(nextPacks.map((p) => `${p.id}:${p.h}`).sort()) &&
    JSON.stringify(Object.entries(old.images ?? {}).map(([n, i]) => `${n}:${i.h}`).sort()) === JSON.stringify(Object.entries(nextImages).map(([n, i]) => `${n}:${i.h}`).sort());
  if (same) {
    say(`Up to date: ${nextPacks.length} packs, ${Object.keys(nextImages).length} pictures.`);
    return;
  }
  const manifest = { v: Math.max(now, (old.v ?? 0) + 1), packs: nextPacks, images: nextImages };
  const w = await client.fetch(url(MANIFEST), { method: "PUT", body: JSON.stringify(manifest), headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" } });
  if (!w.ok) throw new Error(`writing the manifest: R2 ${w.status}`);
  say(`Live: ${nextPacks.length} packs, ${Object.keys(nextImages).length} pictures (sent ${sent.size}).`);
}

main()
  .catch((err) => console.warn("[live-content] Couldn't update live content on R2 (the build goes on):", err?.message ?? err))
  .finally(() => process.exit(0));
