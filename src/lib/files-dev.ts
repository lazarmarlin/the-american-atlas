/**
 * Development only (browser tests): start the R2 chores over, so the weekly
 * sweep can be tried again (see file-chores.server.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export const devResetFileChores = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async () => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from file_chores`;
    return { ok: true as const };
  });
