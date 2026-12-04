/**
 * Encrypting a chat's earlier messages, once encryption's on (e2e-client.ts › sealEarlier): the
 * phone reads each message that went before it was on, locks it with the chat's key, and hands it
 * back; this swaps the plain one for the locked one and deletes the plain files. Only in an
 * encrypted chat, only plain texts, photos, voice notes, videos and files of that chat (cards and
 * the rest stay as they are). Either of the two may do it: the lock opens for both.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { MEDIA_LIMIT, MEDIA_REF, SEALED_BODY, SEALED_FILE } from "@/lib/messages";

const ID_RE = /^m-[a-z0-9]{6,24}$/;
const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;

type Locked = { id: string; body: string; thumb: string; image: string; ref: string };

export const sealEarlier = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { friendId?: unknown; rows?: unknown };
    const friendId = String(row.friendId ?? "");
    if (!USER_RE.test(friendId)) throw new Error("Unknown friend");
    if (!Array.isArray(row.rows) || !row.rows.length || row.rows.length > 100) throw new Error("1 to 100 messages at a time.");
    const rows: Locked[] = row.rows.map((raw) => {
      const r = (raw ?? {}) as Record<string, unknown>;
      const id = String(r.id ?? "");
      if (!ID_RE.test(id)) throw new Error("Unknown message");
      const body = String(r.body ?? "");
      if (!SEALED_BODY.test(body) || body.length > 40000) throw new Error("That locked message isn't right.");
      const file = (v: unknown, max: number) => {
        const t = String(v ?? "");
        if (t && (!SEALED_FILE.test(t) || t.length > max)) throw new Error("That locked file isn't right.");
        return t;
      };
      return { id, body, thumb: file(r.thumb, 170000), image: file(r.image, 960000), ref: String(r.ref ?? "") };
    });
    return { friendId, rows };
  })
  .handler(async ({ context, data }) => {
    const me = context.userId;
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const { chatIsSealed } = await import("@/lib/e2e");
    if (!(await chatIsSealed(sql, me, data.friendId))) throw new Error("This chat isn't encrypted.");
    const files = await import("@/lib/files.server");
    const ids = data.rows.map((r) => r.id);
    const plain = await sql<{ id: string; kind: string; thumb: string | null; image: string | null }>`
      select id, kind, thumb, image from messages
      where id = any(${ids}::text[]) and enc = false
        and kind in ('text', 'photo', 'voice', 'video', 'file')
        and ((from_id = ${me} and to_id = ${data.friendId}) or (from_id = ${data.friendId} and to_id = ${me}))
    `;
    const byId = new Map(plain.map((p) => [p.id, p]));
    let done = 0;
    const old: (string | null)[] = [];
    for (const r of data.rows) {
      const was = byId.get(r.id);
      if (!was) continue; // locked already (the other phone got there first), or not this chat's
      let image: string | null = null;
      if (was.kind === "photo" || was.kind === "voice") {
        if (was.image && !r.image) continue;
        image = r.image ? await files.keepFile(was.kind === "voice" ? "voice" : "chat", r.image) : null;
      } else if (was.kind === "video" || was.kind === "file") {
        if (!MEDIA_REF[was.kind].test(r.ref)) continue;
        const head = await files.headFile(r.ref);
        if (!head || !head.size || head.size > MEDIA_LIMIT[was.kind] + 64) continue;
        image = files.REF + r.ref;
      }
      const thumb = r.thumb ? await files.keepFile("thumb", r.thumb) : null;
      const swapped = await sql`
        update messages set body = ${r.body}, thumb = ${thumb}, image = ${image}, enc = true
        where id = ${r.id} and enc = false
        returning id
      `;
      if (swapped.length) {
        done++;
        old.push(was.image, was.thumb);
      } else await files.dropFiles([image, thumb]);
    }
    // The plain files: gone (a database one just goes with the row).
    await files.dropFiles(old);
    return { done };
  });

export type PlainRow = { id: string; kind: string; body: string; thumb: string; media: import("@/lib/messages").ChatMedia | null };

/**
 * The chat's plain texts, photos, voice notes, videos and files still to encrypt (oldest first,
 * up to 100 at a time), with what the phone needs to lock them: the words, the preview, a video's
 * or file's details. Only once the chat's encrypted; the files themselves come as usual.
 */
export const plainToSeal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const friendId = String((input as { friendId?: unknown } | null)?.friendId ?? "");
    if (!USER_RE.test(friendId)) throw new Error("Unknown friend");
    return { friendId };
  })
  .handler(async ({ context, data }): Promise<{ rows: PlainRow[]; left: number }> => {
    const me = context.userId;
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const { chatIsSealed } = await import("@/lib/e2e");
    if (!(await chatIsSealed(sql, me, data.friendId))) return { rows: [], left: 0 };
    const left = await sql<{ n: number }>`
      select count(*)::int as n from messages
      where enc = false and kind in ('text', 'photo', 'voice', 'video', 'file')
        and ((from_id = ${me} and to_id = ${data.friendId}) or (from_id = ${data.friendId} and to_id = ${me}))
    `;
    const n = Number(left[0]?.n ?? 0);
    if (!n) return { rows: [], left: 0 };
    const rows = await sql<{ id: string; kind: string; body: string; thumb: string | null }>`
      select id, kind, body, thumb from messages
      where enc = false and kind in ('text', 'photo', 'voice', 'video', 'file')
        and ((from_id = ${me} and to_id = ${data.friendId}) or (from_id = ${data.friendId} and to_id = ${me}))
      order by created_at
      limit 100
    `;
    const { serveFile } = await import("@/lib/files.server");
    const out: PlainRow[] = [];
    for (const r of rows) {
      let media: PlainRow["media"] = null;
      let body = r.body;
      if (r.kind === "video" || r.kind === "file") {
        try {
          media = JSON.parse(r.body) as PlainRow["media"];
        } catch {
          media = null;
        }
        body = "";
      }
      const thumb = r.thumb ? await (serveFile(r.thumb, false) as Promise<string>).catch(() => "") : "";
      out.push({ id: r.id, kind: r.kind, body, thumb, media });
    }
    return { rows: out, left: n };
  });
