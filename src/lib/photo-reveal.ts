/**
 * Scratch-to-reveal photos: how much each person has scratched off, so the sender sees
 * "80% revealed". Only the number is kept (the photo stays in the chat, sealed as usual).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { openThread, type Thread } from "@/lib/messages";

const MSG_ID = /^[A-Za-z0-9_-]{4,64}$/;
const threadOf = (raw: unknown): Thread => {
  const t = (raw ?? {}) as { kind?: unknown; id?: unknown };
  if ((t.kind !== "friend" && t.kind !== "group") || typeof t.id !== "string" || !t.id) throw new Error("Unknown chat");
  return { kind: t.kind, id: t.id };
};

/** How much of a photo sent to you you've scratched off (only ever goes up). */
export const setReveal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!MSG_ID.test(id)) throw new Error("Unknown photo");
    return { thread: threadOf(row.thread), id, pct: Math.max(0, Math.min(100, Math.round(Number(row.pct) || 0))) };
  })
  .handler(async ({ context, data }) => {
    const me = context.userId;
    const sql = await openThread(me, data.thread);
    // A photo in this chat, sent by someone else.
    const found =
      data.thread.kind === "friend"
        ? await sql`select 1 from messages where id = ${data.id} and from_id = ${data.thread.id} and to_id = ${me} and kind = 'photo'`
        : await sql`select 1 from group_messages where id = ${data.id} and group_id = ${data.thread.id} and from_id <> ${me} and kind = 'photo'`;
    if (!found.length) throw new Error("Unknown photo");
    await sql`
      insert into photo_reveals (message_id, user_id, pct) values (${data.id}, ${me}, ${data.pct})
      on conflict (message_id, user_id) do update set pct = greatest(photo_reveals.pct, excluded.pct), updated_at = now()
    `;
    return { ok: true };
  });

/** For photos you sent: the most anyone has scratched off each (missing = not touched yet). */
export const revealsOf = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const ids = (Array.isArray(row.ids) ? row.ids : []).map(String).filter((id) => MSG_ID.test(id)).slice(0, 60);
    return { thread: threadOf(row.thread), ids };
  })
  .handler(async ({ context, data }): Promise<Record<string, number>> => {
    const me = context.userId;
    if (!data.ids.length) return {};
    const sql = await openThread(me, data.thread);
    const rows = await sql<{ message_id: string; pct: number }>`
      select r.message_id, max(r.pct)::int as pct
      from photo_reveals r
      where r.message_id = any(${data.ids}::text[]) and r.user_id <> ${me}
        and (exists (select 1 from messages m where m.id = r.message_id and m.from_id = ${me})
          or exists (select 1 from group_messages g where g.id = r.message_id and g.from_id = ${me}))
      group by r.message_id
    `;
    return Object.fromEntries(rows.map((r) => [r.message_id, Number(r.pct)]));
  });
