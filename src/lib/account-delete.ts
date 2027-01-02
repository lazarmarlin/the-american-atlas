/** Delete my account: what the app calls (what it does is in account-delete.server.ts). */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    // Typed out on the screen: nothing else can set this off by accident.
    if (String((input as { confirm?: unknown } | null)?.confirm ?? "").trim().toLowerCase() !== "delete") throw new Error("Type delete to confirm.");
    return {};
  })
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const { deletePerson } = await import("@/lib/account-delete.server");
    await deletePerson(await getSql(), context.userId);
    return { ok: true as const };
  });

/** Development only (browser tests): every place in the database a person still turns up. */
export const devTraces = createServerFn({ method: "POST" })
  .validator((input: unknown) => String((input as { id?: unknown })?.id ?? ""))
  .handler(async ({ data: id }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const { columns, q } = await import("@/lib/account-delete.server");
    const sql = await getSql();
    const out: string[] = [];
    for (const c of await columns(sql)) {
      const rows = (await sql.query(`select 1 from ${q(c.table)} where strpos(${q(c.column)}::text, $1) > 0 limit 1`, [id])) as unknown[];
      if (rows.length) out.push(`${c.table}.${c.column}`);
    }
    return out;
  });
