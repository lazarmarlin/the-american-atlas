import { createFileRoute } from "@tanstack/react-router";
import { hashToken } from "@/lib/track-token";

/**
 * A reply typed into a message notification (MessageWatch in the Android app), sent with this
 * device's token like /api/notify. Body: {thread: "friend:<id>" | "group:<id>", id, text} and, for
 * an encrypted chat, `sealed`: the text locked on the phone (the server can't lock or read it).
 * An encrypted chat answered without `sealed`: 409 with the keys to lock it to ({mine, theirs}),
 * and the phone tries again.
 */
export const Route = createFileRoute("/api/notify-reply")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
        if (!/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 401 });
        const { getSql } = await import("@/lib/db");
        const sql = await getSql();
        const owner = await sql<{ user_id: string }>`select user_id from track_tokens where token_hash = ${await hashToken(token)}`;
        const me = owner[0]?.user_id;
        if (!me) return new Response(null, { status: 401 });
        const input = (await request.json().catch(() => null)) as { thread?: unknown; id?: unknown; text?: unknown; sealed?: unknown } | null;
        const [kind, id] = String(input?.thread ?? "").split(":");
        const thread = { kind: kind === "group" ? "group" : "friend", id: id ?? "" };
        const text = String(input?.text ?? "").trim();
        if (!text) return Response.json({ error: "Write something first." }, { status: 400 });
        try {
          const sealed = typeof input?.sealed === "string" && input.sealed ? input.sealed : "";
          if (thread.kind === "friend" && !sealed) {
            const { chatIsSealed, sealOf } = await import("@/lib/e2e");
            if (await chatIsSealed(sql, me, thread.id)) {
              const seal = await sealOf(sql, me, thread.id);
              return Response.json({ seal: { mine: seal.mine, theirs: seal.theirs } }, { status: 409 });
            }
          }
          const { sendReply } = await import("@/lib/messages");
          const sent = await sendReply(me, sealed ? { id: input?.id, thread, kind: "text", enc: true, body: sealed } : { id: input?.id, thread, kind: "text", body: text });
          return Response.json(sent, { headers: { "cache-control": "no-store" } });
        } catch (err) {
          return Response.json({ error: err instanceof Error ? err.message : "Couldn't send." }, { status: 400 });
        }
      },
    },
  },
});
