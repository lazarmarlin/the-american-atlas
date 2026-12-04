/**
 * A shared pair of bubble colors. Yours and theirs swap on the other phone,
 * so a message you send is the same color for both of you.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Thread } from "@/lib/messages";

export type SharedTheme = {
  owner: string;
  mine: string;
  theirs: string;
  mineFade: number;
  theirFade: number;
  mineText: string;
  theirText: string;
  at: number;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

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
const color = (value: unknown) => (HEX.test(String(value ?? "")) ? String(value) : "");
const fade = (value: unknown) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 100;
  return Math.max(30, Math.min(100, Math.round(n)));
};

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

type Row = { owner_id: string; mine: string; theirs: string; mine_fade: number; their_fade: number; mine_text: string | null; their_text: string | null; shared: boolean; updated_at: unknown };

function asTheme(row: Row | undefined): SharedTheme | null {
  if (!row?.shared) return null;
  return {
    owner: row.owner_id,
    mine: color(row.mine),
    theirs: color(row.theirs),
    mineFade: fade(row.mine_fade),
    theirFade: fade(row.their_fade),
    mineText: color(row.mine_text),
    theirText: color(row.their_text),
    at: toMs(row.updated_at),
  };
}

export const loadTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseThread((input as { thread?: unknown } | null)?.thread))
  .handler(async ({ context, data: thread }): Promise<SharedTheme | null> => {
    const sql = await open(context.userId, thread);
    const key = readKey(thread);
    const rows =
      thread.kind === "group"
        ? await sql<Row>`
            select owner_id, mine, theirs, mine_fade, their_fade, mine_text, their_text, shared, updated_at
            from chat_themes where thread = ${key} and shared = true
            order by updated_at desc limit 1
          `
        : await sql<Row>`
            select owner_id, mine, theirs, mine_fade, their_fade, mine_text, their_text, shared, updated_at
            from chat_themes
            where shared = true
              and ((owner_id = ${context.userId} and thread = ${key}) or (owner_id = ${thread.id} and thread = ${context.userId}))
            order by updated_at desc limit 1
          `;
    return asTheme(rows[0]);
  });

export const saveTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return {
      thread: parseThread(row.thread),
      mine: color(row.mine),
      theirs: color(row.theirs),
      mineFade: fade(row.mineFade),
      theirFade: fade(row.theirFade),
      mineText: color(row.mineText),
      theirText: color(row.theirText),
      shared: row.shared === true,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await open(context.userId, data.thread);
    const key = readKey(data.thread);
    if (!data.shared && !data.mine && !data.theirs && !data.mineText && !data.theirText) {
      await sql`delete from chat_themes where owner_id = ${context.userId} and thread = ${key}`;
      return { ok: true };
    }
    await sql`
      insert into chat_themes (owner_id, thread, mine, theirs, mine_fade, their_fade, mine_text, their_text, shared, updated_at)
      values (${context.userId}, ${key}, ${data.mine}, ${data.theirs}, ${data.mineFade}, ${data.theirFade}, ${data.mineText}, ${data.theirText}, ${data.shared}, now())
      on conflict (owner_id, thread) do update set
        mine = excluded.mine,
        theirs = excluded.theirs,
        mine_text = excluded.mine_text,
        their_text = excluded.their_text,
        mine_fade = excluded.mine_fade,
        their_fade = excluded.their_fade,
        shared = excluded.shared,
        updated_at = now()
    `;
    return { ok: true };
  });

// --- Your own themes: bubble and text colors you've saved, kept with your account (any chat, any phone).

export type SavedTheme = { id: string; name: string; mine: string; theirs: string; mineFade: number; theirFade: number; mineText: string; theirText: string; plain: string };

const THEME_ID = /^th-[a-z0-9]{6,24}$/;

function readSaved(row: Record<string, unknown>): Omit<SavedTheme, "id"> {
  return {
    name: String(row.name ?? "").trim().replace(/\s+/g, " ").slice(0, 40),
    mine: color(row.mine),
    theirs: color(row.theirs),
    mineFade: fade(row.mineFade),
    theirFade: fade(row.theirFade),
    mineText: color(row.mineText),
    theirText: color(row.theirText),
    plain: color(row.plain),
  };
}

async function sqlNow() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

export const myThemes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<SavedTheme[]> => {
    const sql = await sqlNow();
    const rows = await sql<{ id: string; name: string; look: Record<string, unknown> }>`
      select id, name, look from saved_chat_themes where user_id = ${context.userId} order by created_at
    `;
    return rows.map((r) => ({ ...readSaved({ ...(r.look ?? {}), name: r.name }), id: r.id }));
  });

/** Save a theme (a new one, or `id` to change one of yours). At most 30. */
export const saveMyTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const theme = readSaved(row);
    if (!theme.name) throw new Error("Give the theme a name.");
    const id = row.id == null ? null : String(row.id);
    if (id != null && !THEME_ID.test(id)) throw new Error("Unknown theme");
    return { id, theme };
  })
  .handler(async ({ context, data }): Promise<SavedTheme> => {
    const sql = await sqlNow();
    const { name, ...look } = data.theme;
    if (data.id) {
      const done = await sql`update saved_chat_themes set name = ${name}, look = ${JSON.stringify(look)}::jsonb where user_id = ${context.userId} and id = ${data.id} returning id`;
      if (!done.length) throw new Error("That theme is gone.");
      return { ...data.theme, id: data.id };
    }
    const n = await sql<{ n: number }>`select count(*)::int as n from saved_chat_themes where user_id = ${context.userId}`;
    if (Number(n[0]?.n ?? 0) >= 30) throw new Error("You've got 30 themes saved: delete one first.");
    const id = `th-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await sql`insert into saved_chat_themes (user_id, id, name, look) values (${context.userId}, ${id}, ${name}, ${JSON.stringify(look)}::jsonb)`;
    return { ...data.theme, id };
  });

export const deleteMyTheme = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!THEME_ID.test(id)) throw new Error("Unknown theme");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    await sql`delete from saved_chat_themes where user_id = ${context.userId} and id = ${data.id}`;
    return { ok: true };
  });
