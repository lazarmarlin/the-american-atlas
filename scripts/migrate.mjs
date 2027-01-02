#!/usr/bin/env node
/**
 * Deploy-time database migrator (node-postgres, `pg`).
 *
 * Runs during `npm run build` — on every Vercel deploy — applying pending files
 * in ../migrations to DATABASE_URL. Each file is applied in one transaction and
 * recorded in a `_migrations` table, so it runs once and is safe to re-run.
 *
 * The read is non-recursive, so the opt-in auth schema under migrations/auth/
 * is not applied to an app that never asked for sign-in.
 *
 * No DATABASE_URL (local / preview builds) -> skip; the PGLite fallback applies
 * the same files at startup instead (see src/lib/db.ts).
 */
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { pendingMigrations } from "./migration-plan.mjs";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.log(
    "[migrate] DATABASE_URL not set — skipping (the PGLite fallback migrates itself).",
  );
  process.exit(0);
}

// A Vercel preview (a test/… branch) must have a database of its own. If its settings were ever
// left pointing at the real one, this build would change it: stop here, and the preview never goes live.
// Set TEST_DATABASE=1 next to the test DATABASE_URL (Preview environment only) to say it's safe.
if (process.env.VERCEL_ENV === "preview" && process.env.TEST_DATABASE !== "1") {
  console.error(
    "[migrate] This is a preview, and nothing says DATABASE_URL is a test database. Give the Preview environment its own DATABASE_URL and TEST_DATABASE=1.",
  );
  process.exit(1);
}

/**
 * pg 8 treats `sslmode=require` as verify-full, and that rejects Neon's
 * certificate on some build machines, which fails the whole publish. Encrypt
 * the connection and don't verify the certificate. A local database stays
 * unencrypted.
 * @param {string} url
 */
function pgOptions(url) {
  let connectionString = url;
  let ssl = /** @type {false | { rejectUnauthorized: boolean } | undefined} */ (undefined);
  try {
    const parsed = new URL(url);
    const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    parsed.searchParams.delete("sslmode");
    connectionString = parsed.toString();
    ssl = local ? undefined : { rejectUnauthorized: false };
  } catch {
    ssl = { rejectUnauthorized: false };
  }
  return { connectionString, max: 1, connectionTimeoutMillis: 20000, ssl };
}

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

async function main() {
  let entries;
  try {
    entries = await readdir(migrationsDir);
  } catch {
    console.log("[migrate] no migrations/ directory — nothing to do.");
    return;
  }
  // An app with no schema of its own must not pay for a database connection.
  if (pendingMigrations(entries, []).length === 0) {
    console.log("[migrate] no migrations — nothing to do.");
    return;
  }

  const pool = new pg.Pool(pgOptions(databaseUrl));
  const client = await pool.connect();
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    const applied = (await client.query("SELECT name FROM _migrations")).rows.map(
      (r) => r.name,
    );

    let count = 0;
    for (const { name } of pendingMigrations(entries, applied)) {
      const text = await readFile(join(migrationsDir, name), "utf8");
      try {
        await client.query("BEGIN");
        // pg's simple-query protocol runs a whole multi-statement file at once.
        await client.query(text);
        await client.query("INSERT INTO _migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (err) {
        console.error(`[migrate] error applying ${name}`);
        try {
          await client.query("ROLLBACK");
        } catch {
          // ROLLBACK fails when the connection died — keep the original error.
        }
        throw err;
      }
      console.log(`[migrate] applied ${name}`);
      count += 1;
    }
    console.log(count ? `[migrate] done — ${count} migration(s) applied.` : "[migrate] up to date.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[migrate] failed:", err?.message || err);
  // pg errors carry the context needed to debug a bad SQL file.
  for (const key of ["code", "detail", "hint", "position", "where"]) {
    if (err?.[key] != null) console.error(`[migrate]   ${key}: ${err[key]}`);
  }
  // A SQL mistake must still fail the publish. A connection problem (the build
  // machine often can't see Neon) must not: the server applies whatever is
  // still pending the first time it reaches the database.
  const code = typeof err?.code === "string" ? err.code : "";
  if (/^[0-9A-Z]{5}$/.test(code)) process.exit(1);
  console.error("[migrate] could not reach the database — publishing anyway");
  process.exit(0);
});
