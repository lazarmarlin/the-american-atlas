/**
 * Your own stickers: pictures you've made into stickers (or saved from one a friend sent), kept
 * with your account so they're on any phone you sign in on. Sent as a sticker message (messages.ts,
 * sticker id "custom"), not as a photo: no frame, no caption, and it doesn't fill the Photos tab.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type MySticker = { id: string; at: number };

const ID_RE = /^stk-[a-z0-9]{6,24}$/;
const IMAGE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MAX_STICKERS = 200;

export const listMyStickers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<MySticker[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ id: string; at: number }>`
      select id, (extract(epoch from created_at) * 1000)::float8 as at from my_stickers where user_id = ${context.userId} order by created_at desc
    `.catch(() => []);
    return rows.map((r) => ({ id: r.id, at: Math.round(Number(r.at)) }));
  });

/** A sticker's picture (a data URL). It never changes, so the phone keeps it once it has it. */
export const myStickerImage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!ID_RE.test(id)) throw new Error("Unknown sticker");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const row = (await sql<{ image: string }>`select image from my_stickers where id = ${data.id} and user_id = ${context.userId}`)[0];
    if (!row) throw new Error("That sticker's gone.");
    const { serveFile, isRef } = await import("@/lib/files.server");
    return { image: isRef(row.image) ? String(await serveFile(row.image, false)) : row.image };
  });

export const saveMySticker = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const image = String((input as { image?: unknown } | null)?.image ?? "");
    if (!IMAGE.test(image) || image.length > 220000) throw new Error("That picture's too big for a sticker.");
    return { image };
  })
  .handler(async ({ context, data }): Promise<MySticker> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const n = await sql<{ n: number }>`select count(*)::int as n from my_stickers where user_id = ${context.userId}`;
    if (Number(n[0]?.n ?? 0) >= MAX_STICKERS) throw new Error(`That's ${MAX_STICKERS} stickers. Remove some first.`);
    const { keepFile } = await import("@/lib/files.server");
    const image = await keepFile("chat", data.image);
    const id = `stk-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    await sql`insert into my_stickers (id, user_id, image) values (${id}, ${context.userId}, ${image})`;
    return { id, at: Date.now() };
  });

export const removeMySticker = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!ID_RE.test(id)) throw new Error("Unknown sticker");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const gone = await sql<{ image: string }>`delete from my_stickers where id = ${data.id} and user_id = ${context.userId} returning image`;
    if (gone.length) await (await import("@/lib/files.server")).dropFiles(gone.map((g) => g.image)).catch(() => undefined);
    return { ok: true as const };
  });
