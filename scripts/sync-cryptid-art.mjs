#!/usr/bin/env node
/**
 * Put Cryptid Hunt's creature art on Cloudflare R2 (runs at the end of every build).
 *
 * art/cryptids/<id>.webp and <id>-t.webp (made by scripts/prep-cryptid-art.py) go up under a
 * versioned key, hunt/art/<id>.<version>.webp, so a phone that has a version keeps it forever and a
 * changed drawing is a new key. hunt/art/index.json says which version is current; the server hands
 * phones signed links from it (huntArt in src/lib/hunt.ts). Only new or changed drawings are sent.
 *
 * With no R2 settings (local builds, previews) it does nothing. A failure warns but never fails the build,
 * and it never holds the build up: every request has a timeout, and the whole step stops after
 * TOTAL_MS (what didn't go up goes next build).
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AwsClient } from "aws4fetch";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "art", "cryptids");
const say = (...args) => console.log("[cryptid-art]", ...args);
/** Per request, and for the whole step. */
const REQUEST_MS = 15_000;
const TOTAL_MS = 120_000;
const deadline = Date.now() + TOTAL_MS;
const late = () => Date.now() > deadline;

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT } = process.env;
if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || (!R2_ACCOUNT_ID && !R2_ENDPOINT)) {
  say("R2 isn't set up here: skipping.");
  process.exit(0);
}
if (!existsSync(dir)) {
  say("No art yet.");
  process.exit(0);
}

const aws = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto", retries: 1 });
// Every request gives up after REQUEST_MS (a build machine that can't reach R2 mustn't hang the build).
const client = { fetch: (url, init = {}) => aws.fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_MS) }) };
const base = `${(R2_ENDPOINT ?? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/+$/, "")}/${encodeURIComponent(R2_BUCKET)}`;
const url = (key) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
const INDEX = "hunt/art/index.json";

async function main() {
  // The drawings in the repo: <id>.webp needs its <id>-t.webp.
  const files = readdirSync(dir).filter((f) => /^[a-z0-9-]+\.webp$/.test(f) && !f.endsWith("-t.webp"));
  const local = {};
  for (const f of files) {
    const id = f.slice(0, -5);
    const thumb = join(dir, `${id}-t.webp`);
    if (!existsSync(thumb)) {
      say(`${id}: no ${id}-t.webp, skipped (run scripts/prep-cryptid-art.py again)`);
      continue;
    }
    const full = readFileSync(join(dir, f));
    const small = readFileSync(thumb);
    const v = createHash("sha256").update(full).update(small).digest("hex").slice(0, 12);
    local[id] = { v, full, small };
  }

  const res = await client.fetch(url(INDEX));
  const index = res.ok ? await res.json() : {};
  if (!res.ok && res.status !== 404) throw new Error(`reading the index: R2 ${res.status}`);

  const put = async (key, body) => {
    const r = await client.fetch(url(key), { method: "PUT", body, headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
    if (!r.ok) throw new Error(`${key}: R2 ${r.status}`);
  };
  const next = { ...index };
  const old = [];
  let sent = 0;
  let missed = 0;
  // Eight at a time; a drawing counts only once both its files are up.
  const todo = Object.entries(local).filter(([id, { v }]) => index[id] !== v);
  const work = todo.slice();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let job = work.shift(); job; job = work.shift()) {
        const [id, { v, full, small }] = job;
        if (late()) {
          missed++;
          continue;
        }
        try {
          await put(`hunt/art/${id}.${v}.webp`, full);
          await put(`hunt/art/${id}.${v}-t.webp`, small);
        } catch (err) {
          missed++;
          if (missed <= 3) say(`${id}: ${err?.message ?? err}`);
          continue;
        }
        if (index[id]) old.push(`hunt/art/${id}.${index[id]}.webp`, `hunt/art/${id}.${index[id]}-t.webp`);
        next[id] = v;
        sent++;
      }
    }),
  );
  if (missed) say(`${missed} drawing(s) didn't go up this time; they'll go with the next build.`);
  // Drawings taken out of the repo come off the index (their files go with the old versions).
  for (const id of Object.keys(index)) {
    if (!local[id]) {
      old.push(`hunt/art/${id}.${index[id]}.webp`, `hunt/art/${id}.${index[id]}-t.webp`);
      delete next[id];
      sent++;
    }
  }
  if (!sent) {
    say(`Up to date (${Object.keys(next).length} drawings).`);
    return;
  }
  const w = await client.fetch(url(INDEX), { method: "PUT", body: JSON.stringify(next), headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" } });
  if (!w.ok) throw new Error(`writing the index: R2 ${w.status}`);
  for (const key of old) {
    if (late()) break;
    await client.fetch(url(key), { method: "DELETE" }).catch(() => {});
  }
  say(`Sent ${sent} new or changed; ${Object.keys(next).length} drawings on R2.`);
}

main()
  .catch((err) => {
    console.warn("[cryptid-art] Couldn't update the art on R2 (the build goes on):", err?.message ?? err);
  })
  // Never fail or hold up the build, whatever is still open.
  .finally(() => process.exit(0));
