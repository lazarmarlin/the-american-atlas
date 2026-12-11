import { createFileRoute } from "@tanstack/react-router";
import { hashToken } from "@/lib/track-token";

/**
 * A chat photo's (or video's) small preview, for its notification (MessageWatch in the Android app),
 * asked for with this device's token like /api/notify: ?thread=friend:<id>|group:<id>&id=<message>.
 * The picture's bytes; for an encrypted chat, still locked (application/octet-stream) for the phone
 * to open with its key.
 */
export const Route = createFileRoute("/api/notify-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        if (!/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 401 });
        const { getSql } = await import("@/lib/db");
        const sql = await getSql();
        const owner = await sql<{ user_id: string }>`select user_id from track_tokens where token_hash = ${await hashToken(token)}`;
        const me = owner[0]?.user_id;
        if (!me) return new Response(null, { status: 401 });
        const url = new URL(request.url);
        const [kind, threadId] = (url.searchParams.get("thread") ?? "").split(":");
        const id = url.searchParams.get("id") ?? "";
        if (!/^m-[a-z0-9]{6,24}$/.test(id) || !threadId) return new Response(null, { status: 404 });
        const { openThread } = await import("@/lib/messages");
        try {
          await openThread(me, kind === "group" ? { kind: "group", id: threadId } : { kind: "friend", id: threadId });
        } catch {
          return new Response(null, { status: 404 });
        }
        const rows =
          kind === "group"
            ? await sql<{ thumb: string | null }>`select thumb from group_messages where id = ${id} and group_id = ${threadId} and kind in ('photo', 'video')`
            : await sql<{ thumb: string | null }>`
                select thumb from messages where id = ${id} and kind in ('photo', 'video')
                  and ((from_id = ${me} and to_id = ${threadId}) or (from_id = ${threadId} and to_id = ${me}))
              `;
        let thumb = rows[0]?.thumb ?? "";
        if (thumb && !thumb.startsWith("data:")) {
          const { serveFile } = await import("@/lib/files.server");
          thumb = String(await serveFile(thumb, false).catch(() => ""));
        }
        const m = /^data:([^;,]+);base64,(.+)$/.exec(thumb);
        if (!m) return new Response(null, { status: 404 });
        return new Response(Buffer.from(m[2], "base64"), { headers: { "content-type": m[1], "cache-control": "private, max-age=3600" } });
      },
    },
  },
});
