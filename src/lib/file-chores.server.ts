/**
 * Moving files that are still inline in the database over to R2, and a weekly
 * sweep for files in R2 that no row points to any more (a delete that didn't
 * reach R2, an upload whose row never got saved). See files.server.ts.
 *
 * Both run a little at a time, inside requests the phones make anyway
 * (/api/notify), within a time budget, so no scheduler is needed.
 */
type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
import { dropFiles, filesOn, isRef, keepFile, listFiles, REF } from "@/lib/files.server";

type Spec = { table: "photos" | "messages" | "group_messages" | "chat_wallpapers"; kind: (row: { kind?: string }) => "photo" | "chat" | "voice" | "wall" };
const SPECS: Spec[] = [
  { table: "photos", kind: () => "photo" },
  { table: "messages", kind: (row) => (row.kind === "voice" ? "voice" : "chat") },
  { table: "group_messages", kind: (row) => (row.kind === "voice" ? "voice" : "chat") },
  { table: "chat_wallpapers", kind: () => "wall" },
];

/** A row's key, to put the reference back on exactly that row. */
type RowKey = { table: Spec["table"]; a: string; b?: string };

/**
 * Swap a row's inline file for an R2 reference, only if the row still holds
 * that same file (someone else may have moved or changed it meanwhile).
 * Returns the new stored value (the old one if it didn't move).
 */
export async function moveRow(sql: Sql, row: RowKey, stored: string, kind: "photo" | "chat" | "voice" | "wall"): Promise<string> {
  if (!filesOn() || !stored.startsWith("data:")) return stored;
  const ref = await keepFile(kind, stored);
  if (!isRef(ref)) return stored;
  const done =
    row.table === "photos"
      ? await sql<{ ok: number }>`update photos set image = ${ref} where user_id = ${row.a} and id = ${row.b ?? ""} and image = ${stored} returning 1 as ok`
      : row.table === "messages"
        ? await sql<{ ok: number }>`update messages set image = ${ref} where id = ${row.a} and image = ${stored} returning 1 as ok`
        : row.table === "group_messages"
          ? await sql<{ ok: number }>`update group_messages set image = ${ref} where id = ${row.a} and image = ${stored} returning 1 as ok`
          : await sql<{ ok: number }>`update chat_wallpapers set image = ${ref} where owner_id = ${row.a} and thread = ${row.b ?? ""} and image = ${stored} returning 1 as ok`;
  if (done.length) return ref;
  await dropFiles([ref]);
  return stored;
}

/** Whether a chore has work: one under way (a cursor), or not run for `everyMs`. A plain read, so idle checks stay cheap. */
async function due(sql: Sql, name: string, everyMs: number, now: number) {
  const rows = await sql<{ cursor: string | null; ran_at: unknown }>`select cursor, ran_at from file_chores where name = ${name}`;
  const row = rows[0];
  if (!row || row.cursor) return true;
  return !row.ran_at || now - new Date(row.ran_at as string).getTime() >= everyMs;
}

/** A file had to stay in the database (R2 refused it): the move looks again at the next chance. */
export async function noteInline(sql: Sql, stored: string) {
  if (!filesOn() || !stored.startsWith("data:")) return;
  await sql`insert into file_chores (name, cursor) values ('move', 'more') on conflict (name) do update set cursor = 'more'`.catch(() => undefined);
}

async function claim(sql: Sql, name: string, seconds: number) {
  await sql`insert into file_chores (name) values (${name}) on conflict do nothing`;
  const rows = await sql<{ cursor: string | null; ran_at: unknown }>`
    update file_chores set locked_until = now() + make_interval(secs => ${seconds})
    where name = ${name} and (locked_until is null or locked_until < now())
    returning cursor, ran_at
  `;
  return rows[0] ?? null;
}

async function release(sql: Sql, name: string, patch: { cursor?: string | null; ranAt?: boolean }) {
  if (patch.ranAt) await sql`update file_chores set locked_until = null, cursor = ${patch.cursor ?? null}, ran_at = now() where name = ${name}`;
  else if (patch.cursor !== undefined) await sql`update file_chores set locked_until = null, cursor = ${patch.cursor} where name = ${name}`;
  else await sql`update file_chores set locked_until = null where name = ${name}`;
}

/** Once everything's moved, how often to look again (files saved while R2 was down stay inline). */
const MOVE_AGAIN_MS = 6 * 3600 * 1000;

/** Move up to a few inline files to R2 within the time budget. Returns how many moved. */
async function moveSome(sql: Sql, budgetMs: number, now = Date.now()): Promise<number> {
  if (!filesOn()) return 0;
  const until = Date.now() + budgetMs;
  if (!(await due(sql, "move", MOVE_AGAIN_MS, now))) return 0;
  if (!(await claim(sql, "move", Math.ceil(budgetMs / 1000) + 30))) return 0;
  let moved = 0;
  let left = true;
  try {
    for (const spec of SPECS) {
      while (Date.now() < until) {
        const rows =
          spec.table === "photos"
            ? (await sql<{ a: string; b: string; image: string }>`select user_id as a, id as b, image from photos where image like 'data:%' limit 3`).map((r) => ({ ...r, kind: undefined }))
            : spec.table === "messages"
              ? await sql<{ a: string; b: undefined; image: string; kind: string }>`select id as a, image, kind from messages where image like 'data:%' limit 3`
              : spec.table === "group_messages"
                ? await sql<{ a: string; b: undefined; image: string; kind: string }>`select id as a, image, kind from group_messages where image like 'data:%' limit 3`
                : (await sql<{ a: string; b: string; image: string }>`select owner_id as a, thread as b, image from chat_wallpapers where image like 'data:%' limit 3`).map((r) => ({ ...r, kind: undefined }));
        if (!rows.length) break;
        for (const row of rows) {
          if (Date.now() >= until) break;
          const after = await moveRow(sql, { table: spec.table, a: row.a, b: row.b }, row.image, spec.kind(row));
          if (isRef(after)) moved++;
          else return moved; // R2 didn't take it: try again another time.
        }
      }
    }
    // Chat photo previews too (kept inline before they went to R2).
    for (const table of ["messages", "group_messages"] as const) {
      while (Date.now() < until) {
        const rows =
          table === "messages"
            ? await sql<{ id: string; thumb: string }>`select id, thumb from messages where thumb like 'data:%' limit 5`
            : await sql<{ id: string; thumb: string }>`select id, thumb from group_messages where thumb like 'data:%' limit 5`;
        if (!rows.length) break;
        for (const row of rows) {
          if (Date.now() >= until) break;
          const ref = await keepFile("thumb", row.thumb);
          if (!isRef(ref)) return moved; // R2 didn't take it: another time.
          const done =
            table === "messages"
              ? await sql`update messages set thumb = ${ref} where id = ${row.id} and thumb = ${row.thumb} returning 1 as ok`
              : await sql`update group_messages set thumb = ${ref} where id = ${row.id} and thumb = ${row.thumb} returning 1 as ok`;
          if (done.length) moved++;
          else await dropFiles([ref]);
        }
      }
    }
    // Out of time with tables still to look through, or every table empty.
    left = Date.now() >= until;
  } finally {
    await release(sql, "move", left ? { cursor: "more" } : { cursor: null, ranAt: true });
  }
  return moved;
}

const SWEEP_EVERY_MS = 7 * 24 * 3600 * 1000;
/** Files younger than this are left alone (an upload whose row is still being saved). */
const SWEEP_MIN_AGE_MS = 24 * 3600 * 1000;

/** The weekly sweep, a page at a time: files no row points to are deleted. Returns how many. */
async function sweepSome(sql: Sql, budgetMs: number, now = Date.now()): Promise<number> {
  if (!filesOn()) return 0;
  const until = Date.now() + budgetMs;
  if (!(await due(sql, "sweep", SWEEP_EVERY_MS, now))) return 0;
  const state = await claim(sql, "sweep", Math.ceil(budgetMs / 1000) + 30);
  if (!state) return 0;
  const ranAt = state.ran_at ? new Date(state.ran_at as string).getTime() : 0;
  let cursor = state.cursor;
  if (!cursor && now - ranAt < SWEEP_EVERY_MS) {
    await release(sql, "sweep", {});
    return 0;
  }
  let dropped = 0;
  try {
    while (Date.now() < until) {
      const page = await listFiles(cursor, 200);
      // Cryptid Hunt's files (area spots, creature art) are kept by their place, not by a row: never swept.
      const old = page.keys.filter((k) => now - k.at >= SWEEP_MIN_AGE_MS && !k.key.startsWith("hunt/")).map((k) => REF + k.key);
      if (old.length) {
        const used = await sql<{ image: string }>`
          select image from photos where image = any(${old})
          union select image from messages where image = any(${old})
          union select image from group_messages where image = any(${old})
          union select image from chat_wallpapers where image = any(${old})
        `;
        // Previews kept on R2 (thumb/…): in use while a message's thumb points at them.
        const thumbs = old.filter((ref) => ref.startsWith(REF + "thumb/"));
        if (thumbs.length) {
          const usedThumbs = await sql<{ image: string }>`
            select thumb as image from messages where thumb like 'r2:%' and thumb = any(${thumbs})
            union select thumb as image from group_messages where thumb like 'r2:%' and thumb = any(${thumbs})
          `;
          used.push(...usedThumbs);
        }
        const keep = new Set(used.map((row) => row.image));
        const gone = old.filter((ref) => !keep.has(ref));
        await dropFiles(gone);
        dropped += gone.length;
      }
      cursor = page.next;
      if (!cursor) {
        await release(sql, "sweep", { cursor: null, ranAt: true });
        return dropped;
      }
    }
    await release(sql, "sweep", { cursor });
  } catch {
    await release(sql, "sweep", { cursor });
  }
  return dropped;
}

/** A little of each, inside a request a phone makes anyway. Never throws. */
export async function fileChores(sql: Sql, budgetMs = 2500) {
  if (!filesOn()) return;
  try {
    const start = Date.now();
    await moveSome(sql, budgetMs * 0.7);
    await sweepSome(sql, Math.max(300, budgetMs - (Date.now() - start)));
  } catch {
    // Next time.
  }
}
