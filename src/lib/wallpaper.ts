/**
 * One picture behind a chat. It stays on this phone unless "Same on their
 * phone" is on, in which case the other person (or the group) sees it too.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Thread } from "@/lib/messages";
import { getFile } from "@/lib/file-get";
import { cachedWall } from "@/lib/chat-cache";

export type Wallpaper = { image: string; filter: string; shared: boolean; at: number };

const FILTERS = new Set(["none", "soft", "blur", "pixel", "gray", "warm"]);
const JPEG = /^data:image\/jpeg;base64,/;

function parseThread(value: unknown): Thread {
  const row = (value ?? {}) as Record<string, unknown>;
  const id = String(row.id ?? "");
  if (row.kind === "group") {
    if (!/^cg-[a-z0-9]{6,24}$/.test(id)) throw new Error("Unknown chat");
    return { kind: "group", id };
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error("Unknown friend");
  return { kind: "friend", id };
}

const readKey = (thread: Thread) => (thread.kind === "group" ? `g:${thread.id}` : thread.id);

function toMs(value: unknown) {
  const t = value instanceof Date ? value.getTime() : new Date(String(value)).getTime();
  return Number.isFinite(t) ? t : 0;
}

async function open(userId: string, thread: Thread) {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows =
    thread.kind === "group"
      ? await sql<{ ok: boolean }>`select true as ok from chat_group_members where group_id = ${thread.id} and user_id = ${userId}`
      : await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${userId} and friend_id = ${thread.id}`;
  if (!rows[0]?.ok) throw new Error(thread.kind === "group" ? "You're not in that chat." : "You can only message a friend.");
  return sql;
}

/** Your wallpaper, plus one a friend published for this chat. */
export const loadWallpaper = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ thread: parseThread((input as { thread?: unknown } | null)?.thread), link: (input as { link?: unknown } | null)?.link === true }))
  .handler(async ({ context, data: { thread, link } }): Promise<{ mine: Wallpaper | null; shared: Wallpaper | null }> => {
    const sql = await open(context.userId, thread);
    const key = readKey(thread);
    const mineRows = await sql<{ image: string; filter: string; shared: boolean; updated_at: unknown }>`
      select image, filter, shared, updated_at from chat_wallpapers
      where owner_id = ${context.userId} and thread = ${key}
    `;
    const sharedRows =
      thread.kind === "group"
        ? await sql<{ image: string; filter: string; shared: boolean; updated_at: unknown }>`
            select image, filter, shared, updated_at from chat_wallpapers
            where thread = ${key} and shared = true
            order by updated_at desc
            limit 1
          `
        : await sql<{ image: string; filter: string; shared: boolean; updated_at: unknown }>`
            select image, filter, shared, updated_at from chat_wallpapers
            where owner_id = ${thread.id} and thread = ${context.userId} and shared = true
          `;
    // Kept in R2: fetched from there (or a link, for an app that asks for one).
    const { serveFile } = await import("@/lib/files.server");
    const asWall = async (row: { image: string; filter: string; shared: boolean; updated_at: unknown } | undefined): Promise<Wallpaper | null> =>
      row?.image ? { image: await serveFile(row.image, link).catch(() => ""), filter: row.filter, shared: row.shared, at: toMs(row.updated_at) } : null;
    const [mine, shared] = await Promise.all([asWall(mineRows[0]), asWall(sharedRows[0])]);
    return { mine: mine?.image ? mine : null, shared: shared?.image ? shared : null };
  });

export const saveWallpaper = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const thread = parseThread(row.thread);
    const shared = row.shared === true;
    const image = String(row.image ?? "");
    if (image && (!JPEG.test(image) || image.length > 220000)) throw new Error("Use a smaller picture");
    const filter = FILTERS.has(String(row.filter)) ? String(row.filter) : "none";
    return { thread, image, filter, shared };
  })
  .handler(async ({ context, data }) => {
    const sql = await open(context.userId, data.thread);
    const key = readKey(data.thread);
    const files = await import("@/lib/files.server");
    const before = await sql<{ image: string }>`select image from chat_wallpapers where owner_id = ${context.userId} and thread = ${key}`;
    if (!data.image) {
      await sql`delete from chat_wallpapers where owner_id = ${context.userId} and thread = ${key}`;
      await files.dropFiles(before.map((row) => row.image));
      return { ok: true };
    }
    // The picture goes to R2 when it's set up; the one it replaces is deleted.
    const image = await files.keepFile("wall", data.image);
    await (await import("@/lib/file-chores.server")).noteInline(sql, image);
    await sql`
      insert into chat_wallpapers (owner_id, thread, image, filter, shared, updated_at)
      values (${context.userId}, ${key}, ${image}, ${data.filter}, ${data.shared}, now())
      on conflict (owner_id, thread) do update
        set image = excluded.image, filter = excluded.filter, shared = excluded.shared, updated_at = now()
    `;
    await files.dropFiles(before.map((row) => row.image).filter((old) => old !== image));
    return { ok: true };
  });

/** What this phone should show: your own picture, or a shared one if you haven't set one just for yourself. */
export async function wallpaperFor(meId: string, thread: Thread): Promise<string | null> {
  const local = await cachedWall(meId, thread);
  let shared: Wallpaper | null = null;
  try {
    // Asked for as links (downloaded straight from R2); the server sends the pictures itself if that fails.
    const remote = await loadWallpaper({ data: { thread, link: true } });
    const pick = newestShared(remote.mine, remote.shared);
    if (pick) {
      const side = pick === remote.mine ? "mine" : "shared";
      shared = { ...pick, image: await getFile(async (link) => (link ? pick : ((await loadWallpaper({ data: { thread } }))[side] ?? pick))) };
    }
  } catch {
    /* offline: the saved picture still shows */
  }
  if (local?.image && !local.sync) return local.image;
  // A friend's picture you removed stays gone, until they share a new one.
  if (shared && !(local?.hideShared && shared.at <= local.hideShared)) return shared.image;
  return local?.image || null;
}

/** What the chat shows now, for the wallpaper screen: whose it is, the picture, and whether it's shared. */
export async function currentWall(meId: string, thread: Thread): Promise<{ image: string; filter: string; sync: boolean; theirs: Wallpaper | null } | null> {
  const local = await cachedWall(meId, thread);
  if (local?.image && !local.sync) return { image: local.image, filter: local.filter, sync: false, theirs: null };
  try {
    const remote = await loadWallpaper({ data: { thread, link: true } });
    const pick = newestShared(remote.mine, remote.shared) ?? remote.mine;
    if (!pick) return local?.image ? { image: local.image, filter: local.filter, sync: local.sync, theirs: null } : null;
    const theirs = pick === remote.mine ? null : pick;
    if (theirs && local?.hideShared && theirs.at <= local.hideShared) return null;
    const side = pick === remote.mine ? "mine" : "shared";
    const image = await getFile(async (link) => (link ? pick : ((await loadWallpaper({ data: { thread } }))[side] ?? pick)));
    return { image, filter: pick.filter, sync: pick === remote.mine ? pick.shared : false, theirs };
  } catch {
    return local?.image ? { image: local.image, filter: local.filter, sync: local.sync, theirs: null } : null;
  }
}

export function newestShared(mine: Wallpaper | null, theirs: Wallpaper | null) {
  const rows = [mine?.shared ? mine : null, theirs?.shared ? theirs : null].filter((row): row is Wallpaper => !!row);
  rows.sort((a, b) => b.at - a.at);
  return rows[0] ?? null;
}
