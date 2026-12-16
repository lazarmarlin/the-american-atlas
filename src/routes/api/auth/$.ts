import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@/lib/auth/server";

/** Signing out with a token (the phone app): forget the cached check for it here too. */
async function handle(request: Request) {
  if (request.method === "POST" && new URL(request.url).pathname.endsWith("/sign-out")) {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (token) {
      const { forgetToken } = await import("@/lib/auth/verify.server");
      forgetToken(token);
    }
  }
  return auth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => auth.handler(request),
      POST: ({ request }) => handle(request),
    },
  },
});
