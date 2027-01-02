import { createFileRoute } from "@tanstack/react-router";
import { hashToken } from "@/lib/track-token";

/**
 * What the phone's own background check asks for (MessageWatch in the Android
 * app): your newest unread messages and the thumbs-up count. That check runs
 * natively, so it works with the app in the background or closed, where the
 * web code's own check is paused. It signs in with this device's token, the
 * same one the location service posts with (src/routes/api/track.ts).
 */
export const Route = createFileRoute("/api/notify")({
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
        const { unreadFor, reactionNotices } = await import("@/lib/messages");
        // Meanwhile, a little of the R2 chores (moving old files over, the weekly sweep): phones ask
        // this every so often in the background, so it needs no scheduler. Nothing when R2 isn't set up.
        const { fileChores } = await import("@/lib/file-chores.server");
        const { gameNotices } = await import("@/lib/board-play");
        // And anyone overdue on a safety check-in: their friend hears (explorer-checkin.ts).
        const { sweepCheckins } = await import("@/lib/explorer-checkin");
        await sweepCheckins(sql).catch(() => 0);
        // A letter that's arrived (capsules.ts): ready to open.
        const { letterNotices } = await import("@/lib/capsules");
        const { requestNotices } = await import("@/lib/friend-requests");
        const [summary, reactions, games, letters, requests] = await Promise.all([unreadFor(me), reactionNotices(me), gameNotices(me), letterNotices(me), requestNotices(me), fileChores(sql, 2000)]);
        // Encrypted ones: the locked body and both keys' public halves, so the phone (which holds its
        // private key) can say what it says. The server still can't read it.
        const kids = new Set<string>();
        for (const m of summary.latest) {
          if (!m.sealed) continue;
          try {
            const env = JSON.parse(m.sealed) as { s?: string; r?: string };
            if (env.s) kids.add(env.s);
            if (env.r) kids.add(env.r);
          } catch {
            /* not one */
          }
        }
        const pubs = kids.size ? await sql<{ kid: string; public_key: string }>`select kid, public_key from e2e_keys where kid = any(${[...kids]}::text[])` : [];
        const pubOf = Object.fromEntries(pubs.map((k) => [k.kid, k.public_key]));
        return Response.json(
          {
            likes: summary.likes,
            messages: [
              ...requests,
              ...letters,
              ...games,
              ...reactions,
              ...summary.latest.map((m) => ({
                id: m.id,
                title: m.from,
                body: m.preview,
                thread: `${m.thread.kind}:${m.thread.id}`,
                ...(m.picture ? { picture: true } : {}),
                ...(m.wpm ? { wpm: m.wpm } : {}),
                ...(m.sealed ? { sealed: { body: m.sealed, kind: m.kind ?? "text", keys: pubOf } } : {}),
              })),
            ].slice(0, 8),
          },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
