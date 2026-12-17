/**
 * Trip group chats: you and friends you pick, in one conversation
 * (messages in src/lib/messages.ts). Everyone in a group can see who's in it.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { namesFor } from "@/lib/messages";

export type ChatGroup = { id: string; name: string; ownerId: string; members: { id: string; name: string }[] };

const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;
const GROUP_RE = /^cg-[a-z0-9]{6,24}$/;

export const createGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const name = String(row.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
    if (!name) throw new Error("Give the chat a name.");
    const members = [...new Set((Array.isArray(row.members) ? row.members : []).map(String))].filter((id) => USER_RE.test(id));
    if (!members.length) throw new Error("Pick at least one friend.");
    if (members.length > 12) throw new Error("Up to 12 friends in a chat.");
    return { name, members };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const ok = await sql<{ friend_id: string }>`
      select friend_id from friendships where user_id = ${context.userId} and friend_id = any(${data.members}::text[])
    `;
    if (ok.length !== data.members.length) throw new Error("You can only add friends.");
    const id = `cg-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    await sql`insert into chat_groups (id, name, owner_id) values (${id}, ${data.name}, ${context.userId})`;
    for (const userId of [context.userId, ...data.members]) {
      await sql`insert into chat_group_members (group_id, user_id) values (${id}, ${userId}) on conflict do nothing`;
    }
    return { id };
  });

export const listGroups = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ChatGroup[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const groups = await sql<{ id: string; name: string; owner_id: string }>`
      select g.id, g.name, g.owner_id from chat_groups g
      join chat_group_members m on m.group_id = g.id and m.user_id = ${context.userId}
      order by g.created_at desc
    `;
    if (!groups.length) return [];
    const members = await sql<{ group_id: string; user_id: string }>`
      select group_id, user_id from chat_group_members where group_id = any(${groups.map((g) => g.id)}::text[])
    `;
    const names = await namesFor(sql, [...new Set(members.map((m) => m.user_id))]);
    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      ownerId: g.owner_id,
      members: members
        .filter((m) => m.group_id === g.id)
        .map((m) => ({ id: m.user_id, name: m.user_id === context.userId ? "You" : names.get(m.user_id) ?? "Friend" })),
    }));
  });

/**
 * Add people to a group you're in: your own friends (the same as picking them when it's made),
 * up to 12 in all. Anyone in the group can. The chat gets a note saying who added whom.
 */
export const addGroupMembers = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!GROUP_RE.test(id)) throw new Error("Unknown chat");
    const members = [...new Set((Array.isArray(row.members) ? row.members : []).map(String))].filter((m) => USER_RE.test(m));
    if (!members.length) throw new Error("Pick at least one friend.");
    return { id, members };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const inIt = await sql<{ user_id: string }>`select user_id from chat_group_members where group_id = ${data.id}`;
    const ids = new Set(inIt.map((r) => r.user_id));
    if (!ids.has(context.userId)) throw new Error("You're not in that chat.");
    const fresh = data.members.filter((m) => !ids.has(m));
    if (!fresh.length) return { added: 0 };
    const ok = await sql<{ friend_id: string }>`select friend_id from friendships where user_id = ${context.userId} and friend_id = any(${fresh}::text[])`;
    if (ok.length !== fresh.length) throw new Error("You can only add your friends.");
    // 12 friends plus whoever made it.
    if (ids.size + fresh.length > 13) throw new Error(`That's more than 13 in a chat (there are ${ids.size}).`);
    for (const m of fresh) await sql`insert into chat_group_members (group_id, user_id) values (${data.id}, ${m}) on conflict do nothing`;
    const names = await namesFor(sql, [context.userId, ...fresh]);
    const list = fresh.map((m) => names.get(m) ?? "a friend");
    const who = list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
    const { noteInGroup } = await import("@/lib/messages");
    await noteInGroup(sql, data.id, context.userId, `${names.get(context.userId) ?? "Someone"} added ${who} to the chat.`).catch(() => undefined);
    return { added: fresh.length };
  });

/** Leave a group. The last one out takes the conversation with them. */
export const leaveGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!GROUP_RE.test(id)) throw new Error("Unknown chat");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from chat_group_members where group_id = ${id} and user_id = ${context.userId}`;
    await sql`delete from message_reads where user_id = ${context.userId} and thread = ${`g:${id}`}`;
    const left = await sql<{ n: number }>`select count(*)::int as n from chat_group_members where group_id = ${id}`;
    if (!Number(left[0]?.n)) {
      await sql`delete from message_hidden where message_id in (select id from group_messages where group_id = ${id})`;
      const gone = await sql<{ image: string | null }>`delete from group_messages where group_id = ${id} returning image`;
      await (await import("@/lib/files.server")).dropFiles(gone.map((row) => row.image));
      await sql`delete from chat_groups where id = ${id}`;
    }
    return { ok: true as const };
  });
