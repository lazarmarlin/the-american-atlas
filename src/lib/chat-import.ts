/**
 * Signal history into a chat here (chat-backup.ts › importIntoChat). The phone
 * reads the backup; this saves its texts and photos into the chat for everyone
 * in it, each marked as imported and by whom:
 *
 *  - Kept at their Signal dates, so they slot into the chat's past.
 *  - Only the chat's own people as senders (the phone matches Signal's names to them).
 *  - No notification, not unread, not counted toward streaks.
 *  - In an encrypted chat they come locked (sealed on the phone), like anything sent there.
 *  - The person who imported them can delete them (one at a time, or all at once).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { SEALED_BODY, SEALED_FILE, openThread, parseThread, type Thread } from "@/lib/messages";

const ID_RE = /^m-[a-z0-9]{6,24}$/;
const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
/** Signal launched in 2014; nothing older, nothing from the future. */
const EARLIEST = Date.UTC(2010, 0, 1);

export type ImportRow = {
  id: string;
  from: string;
  /** The sender's name in Signal. */
  name: string;
  at: number;
  kind: "text" | "photo";
  body: string;
  thumb?: string;
  image?: string;
  enc?: boolean;
};

function parseRows(input: unknown): ImportRow[] {
  if (!Array.isArray(input) || !input.length || input.length > 500) throw new Error("Send 1 to 500 messages at a time.");
  return input.map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!ID_RE.test(id)) throw new Error("Unknown message");
    const from = String(row.from ?? "");
    if (!USER_RE.test(from)) throw new Error("Unknown sender");
    const at = Number(row.at);
    if (!Number.isFinite(at) || at < EARLIEST || at > Date.now() + 86_400_000) throw new Error("A message has a date that isn't right.");
    const kind = row.kind === "photo" ? "photo" : "text";
    const enc = row.enc === true;
    const name = String(row.name ?? "").trim().slice(0, 60);
    if (enc) {
      const body = String(row.body ?? "");
      if (!SEALED_BODY.test(body) || body.length > 40000) throw new Error("That encrypted message isn't right.");
      const blob = (v: unknown, max: number) => {
        const t = String(v ?? "");
        if (!SEALED_FILE.test(t) || t.length > max) throw new Error("That encrypted photo is too big.");
        return t;
      };
      return { id, from, name, at, kind, body, enc, thumb: kind === "photo" ? blob(row.thumb, 170000) : "", image: kind === "photo" ? blob(row.image, 960000) : "" };
    }
    const body = String(row.body ?? "").slice(0, 4000);
    if (kind === "text" && !body.trim()) throw new Error("An empty message.");
    if (kind === "photo") {
      const thumb = String(row.thumb ?? "");
      const image = String(row.image ?? "");
      if (!JPEG.test(thumb) || thumb.length > 120000 || !JPEG.test(image) || image.length > 700000) throw new Error("A photo is too big.");
      return { id, from, name, at, kind, body: body.trim().slice(0, 500), enc, thumb, image };
    }
    return { id, from, name, at, kind, body, enc };
  });
}

export const importToThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { thread: parseThread(row.thread), rows: parseRows(row.rows) };
  })
  .handler(async ({ context, data }) => {
    const me = context.userId;
    const { thread, rows } = data;
    const sql = await openThread(me, thread);
    const people =
      thread.kind === "group"
        ? new Set((await sql<{ user_id: string }>`select user_id from chat_group_members where group_id = ${thread.id}`).map((r) => r.user_id))
        : new Set([me, thread.id]);
    if (rows.some((r) => !people.has(r.from))) throw new Error("Only people in this chat can be the senders.");
    if (thread.kind === "group" && rows.some((r) => r.enc)) throw new Error("Trip chats aren't encrypted.");
    if (thread.kind === "friend" && rows.some((r) => !r.enc)) {
      const { chatIsSealed } = await import("@/lib/e2e");
      if (await chatIsSealed(sql, me, thread.id)) throw new Error("This chat is encrypted: open encryption on this phone first.");
    }
    const files = await import("@/lib/files.server");
    // Already here (the same backup again): skipped before anything's uploaded.
    const ids = rows.map((r) => r.id);
    const have = new Set(
      (thread.kind === "group"
        ? await sql<{ id: string }>`select id from group_messages where id = any(${ids}::text[])`
        : await sql<{ id: string }>`select id from messages where id = any(${ids}::text[])`
      ).map((r) => r.id),
    );
    const fresh = rows.filter((r, i) => !have.has(r.id) && rows.findIndex((x) => x.id === r.id) === i);
    // Photos and their previews go to R2 (a few at a time); the row keeps just where they are.
    const stored = new Map<string, { image: string | null; thumb: string | null }>();
    const photos = fresh.filter((r) => r.kind === "photo");
    for (let i = 0; i < photos.length; i += 6) {
      await Promise.all(
        photos.slice(i, i + 6).map(async (r) => {
          const [image, thumb] = await Promise.all([r.image ? files.keepFile("chat", r.image) : null, r.thumb ? files.keepFile("thumb", r.thumb) : null]);
          stored.set(r.id, { image, thumb });
        }),
      );
    }
    let added = 0;
    if (fresh.length) {
      const col = <T,>(f: (r: ImportRow) => T) => fresh.map(f);
      const made =
        thread.kind === "group"
          ? await sql<{ id: string }>`
              insert into group_messages (id, group_id, from_id, kind, body, thumb, image, created_at, imported_by, orig_name)
              select id, ${thread.id}, from_id, kind, body, thumb, image, created_at, ${me}, orig_name
              from unnest(${col((r) => r.id)}::text[], ${col((r) => r.from)}::text[], ${col((r) => r.kind)}::text[], ${col((r) => r.body)}::text[],
                ${col((r) => stored.get(r.id)?.thumb ?? null)}::text[], ${col((r) => stored.get(r.id)?.image ?? null)}::text[],
                ${col((r) => new Date(r.at).toISOString())}::timestamptz[], ${col((r) => r.name || null)}::text[])
                as t(id, from_id, kind, body, thumb, image, created_at, orig_name)
              on conflict (id) do nothing
              returning id
            `
          : await sql<{ id: string }>`
              insert into messages (id, from_id, to_id, kind, body, thumb, image, created_at, enc, imported_by, orig_name)
              select id, from_id, case when from_id = ${me} then ${thread.id} else ${me} end, kind, body, thumb, image, created_at, enc, ${me}, orig_name
              from unnest(${col((r) => r.id)}::text[], ${col((r) => r.from)}::text[], ${col((r) => r.kind)}::text[], ${col((r) => r.body)}::text[],
                ${col((r) => stored.get(r.id)?.thumb ?? null)}::text[], ${col((r) => stored.get(r.id)?.image ?? null)}::text[],
                ${col((r) => new Date(r.at).toISOString())}::timestamptz[], ${col((r) => Boolean(r.enc))}::boolean[], ${col((r) => r.name || null)}::text[])
                as t(id, from_id, kind, body, thumb, image, created_at, enc, orig_name)
              on conflict (id) do nothing
              returning id
            `;
      added = made.length;
      // Lost a race with the same import running twice: that one's files are the ones kept.
      const kept = new Set(made.map((m) => m.id));
      const lost = [...stored.entries()].filter(([id]) => !kept.has(id)).flatMap(([, f]) => [f.image, f.thumb]);
      if (lost.length) await files.dropFiles(lost);
    }
    return { added, skipped: rows.length - added };
  });

/** Takes back everything I imported into this chat. */
export const removeImported = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ thread: parseThread((input as { thread?: unknown } | null)?.thread) }))
  .handler(async ({ context, data }) => {
    const me = context.userId;
    const thread: Thread = data.thread;
    const sql = await openThread(me, thread);
    const gone =
      thread.kind === "group"
        ? await sql<{ id: string; image: string | null; thumb: string | null }>`delete from group_messages where group_id = ${thread.id} and imported_by = ${me} returning id, image, thumb`
        : await sql<{ id: string; image: string | null; thumb: string | null }>`
            delete from messages
            where imported_by = ${me} and ((from_id = ${me} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${me}))
            returning id, image, thumb
          `;
    if (gone.length) {
      await (await import("@/lib/files.server")).dropFiles(gone.flatMap((g) => [g.image, g.thumb]));
      await sql`delete from message_hidden where message_id = any(${gone.map((g) => g.id)}::text[])`;
    }
    return { removed: gone.length };
  });

/**
 * Which of these are already in the chat (an earlier import of the same history): the phone asks
 * before getting anything ready, so bringing in a newer backup only does the work for what's new.
 */
export const importedAlready = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(row.ids) ? row.ids.map(String) : [];
    if (!ids.length || ids.length > 5000 || ids.some((id) => !ID_RE.test(id))) throw new Error("Ask about 1 to 5,000 messages at a time.");
    return { thread: parseThread(row.thread), ids };
  })
  .handler(async ({ context, data }) => {
    const me = context.userId;
    const { thread, ids } = data;
    const sql = await openThread(me, thread);
    // Only this chat's own messages count (and nothing's told about any other).
    const rows =
      thread.kind === "group"
        ? await sql<{ id: string }>`select id from group_messages where group_id = ${thread.id} and id = any(${ids}::text[])`
        : await sql<{ id: string }>`
            select id from messages
            where id = any(${ids}::text[]) and ((from_id = ${me} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${me}))
          `;
    return { have: rows.map((r) => r.id) };
  });
