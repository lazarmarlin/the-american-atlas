/**
 * The Living sky's extras (chat-sky.tsx). Each is a switch in Settings › Chats; your switches are
 * kept on your account, and in a chat an extra shows for everyone if anyone in it has it on.
 * "sky" is the Living sky itself.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export { SKY_FX, SKY_FX_DEFAULT, cleanFx, type SkyFx } from "@/lib/sky-fx";
import { cleanFx, type SkyFx } from "@/lib/sky-fx";

/** Keep your switches on your account (and every chat heartbeat carries them too). */
export const saveSkyFx = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ opts: cleanFx((input as { opts?: unknown } | null)?.opts) ?? [] }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    await keepFx(await getSql(), context.userId, data.opts);
    return { ok: true };
  });

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
export async function keepFx(sql: Sql, userId: string, opts: SkyFx[]) {
  await sql`
    insert into sky_options (user_id, opts, updated_at) values (${userId}, ${opts}::text[], now())
    on conflict (user_id) do update set opts = excluded.opts, updated_at = now()
    where sky_options.opts is distinct from excluded.opts
  `;
}
/** Everything anyone else in the chat has on. */
export async function othersFx(sql: Sql, userIds: string[]): Promise<SkyFx[]> {
  if (!userIds.length) return [];
  const rows = await sql<{ opts: string[] }>`select opts from sky_options where user_id = any(${userIds}::text[])`.catch(() => []);
  return cleanFx(rows.flatMap((r) => r.opts)) ?? [];
}
