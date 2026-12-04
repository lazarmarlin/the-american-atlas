import { createFileRoute } from "@tanstack/react-router";

/**
 * Squatchslist's weekly batch (squatch-gen.server.ts), for the cron (vercel.json: Mondays). Made once
 * a week whoever calls it, so calling it again does nothing. With CRON_SECRET set, only the cron
 * (which sends it) can start it.
 */
export const Route = createFileRoute("/api/squatch-weekly")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { env } = await import("@/lib/env.server");
        const secret = env("CRON_SECRET");
        if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not you.", { status: 401 });
        const { runSquatchWeek } = await import("@/lib/squatch-gen.server");
        return Response.json(await runSquatchWeek(), { headers: { "cache-control": "no-store" } });
      },
    },
  },
});
