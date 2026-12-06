import { createFileRoute } from "@tanstack/react-router";
import { hashToken } from "@/lib/track-token";

/**
 * Where the phone posts what's playing (NowPlayingService.java), when the song changes and you
 * share it: {title, artist, app}, or {stopped: true} when nothing's playing (or you stopped
 * sharing). Signs in with the device's token, like /api/notify. Friends see it in your chat
 * (chat-pulse.ts) while it's fresh.
 */
const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export const Route = createFileRoute("/api/now-playing")({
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
        const body = (await request.json().catch(() => ({}))) as { title?: unknown; artist?: unknown; app?: unknown; stopped?: unknown };
        const title = clip(body.title, 200);
        if (body.stopped === true || !title) {
          await sql`delete from now_playing where user_id = ${me}`;
          return new Response(null, { status: 204 });
        }
        const artist = clip(body.artist, 200);
        const app = clip(body.app, 60);
        await sql`
          insert into now_playing (user_id, title, artist, app, updated_at) values (${me}, ${title}, ${artist}, ${app}, now())
          on conflict (user_id) do update set title = excluded.title, artist = excluded.artist, app = excluded.app, updated_at = now()
        `;
        return new Response(null, { status: 204 });
      },
    },
  },
});
