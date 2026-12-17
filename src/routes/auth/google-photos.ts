import { createFileRoute } from "@tanstack/react-router";

// Where Google sends you back after allowing Google Photos (src/lib/google-photos.server.ts).
export const Route = createFileRoute("/auth/google-photos")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleCallback } = await import("@/lib/google-photos.server");
        return handleCallback(request);
      },
    },
  },
});
