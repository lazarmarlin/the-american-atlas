/**
 * Becoming friends, and not hearing from someone.
 *
 * Two links, both `/?friend=CODE`: your public link (friend_links) sends you a
 * request to accept or decline, and an invite (friend_invites) is for one
 * person, works once within 7 days, and adds them straight away. Either one
 * first says who it's from and what friends can see (linkInfo); a public link
 * gives away only a name.
 *
 * Blocking ends the friendship and hides requests, notifications and group
 * messages from that person. They aren't told: their request looks sent.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { endFriendship, friendName, makeCode, parseCode, parseUserId } from "@/lib/friends";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
type Person = { id: string; name: string; photo: string };

export const INVITE_DAYS = 7;
/** Asking again after a no: not before this many days (until then it's quietly kept). */
const ASK_AGAIN_DAYS = 7;

const db = async () => (await import("@/lib/db")).getSql();
const idOf = (input: unknown) => parseUserId((input as { id?: unknown } | null)?.id);

async function areFriends(sql: Sql, me: string, other: string) {
  return (await sql`select 1 from friendships where user_id = ${me} and friend_id = ${other}`).length > 0;
}

export async function hasBlocked(sql: Sql, who: string, other: string) {
  return (await sql`select 1 from blocks where user_id = ${who} and blocked_id = ${other}`).length > 0;
}

async function befriend(sql: Sql, a: string, b: string) {
  await sql`
    insert into friendships (user_id, friend_id) values (${a}, ${b}), (${b}, ${a})
    on conflict do nothing
  `;
  await sql`delete from friend_requests where (from_id = ${a} and to_id = ${b}) or (from_id = ${b} and to_id = ${a})`;
}

/** Whose link a code is, and which kind. */
async function ownerOf(sql: Sql, code: string): Promise<{ id: string; invite: boolean; live: boolean } | null> {
  const link = await sql<{ user_id: string }>`select user_id from friend_links where code = ${code}`;
  if (link[0]) return { id: link[0].user_id, invite: false, live: true };
  const invite = await sql<{ user_id: string; live: boolean }>`
    select user_id, (used_by is null and expires_at > now()) as live from friend_invites where code = ${code}
  `;
  return invite[0] ? { id: invite[0].user_id, invite: true, live: invite[0].live } : null;
}

/** Asks someone to be friends. If they'd already asked you, that's a yes from both. */
async function ask(sql: Sql, me: string, to: string): Promise<"added" | "sent"> {
  const blocked = await hasBlocked(sql, to, me);
  if (!blocked) {
    const theirs = await sql`select 1 from friend_requests where from_id = ${to} and to_id = ${me} and declined_at is null`;
    if (theirs.length) {
      await befriend(sql, me, to);
      return "added";
    }
  }
  const fresh = await sql`
    insert into friend_requests (from_id, to_id) values (${me}, ${to})
    on conflict (from_id, to_id) do update set created_at = now(), declined_at = null
      where friend_requests.declined_at < now() - make_interval(days => ${ASK_AGAIN_DAYS})
    returning from_id
  `;
  if (fresh.length && !blocked) {
    const { pokeUsers } = await import("@/lib/push.server");
    await pokeUsers([to], "message").catch(() => undefined);
  }
  return "sent";
}

/** Opening a friend link and saying yes to it. */
export async function useLink(sql: Sql, me: string, code: string): Promise<{ state: "added" | "sent" | "already"; friend: Person }> {
  const owner = await ownerOf(sql, code);
  if (!owner) throw new Error("That friend link isn't valid.");
  if (owner.id === me) throw new Error("That's your own link.");
  const who = await friendName(sql, owner.id);
  if (await areFriends(sql, me, owner.id)) return { state: "already", friend: who };
  if (await hasBlocked(sql, me, owner.id)) throw new Error(`You blocked ${who.name}. Unblock them first, in Settings › Account.`);
  // Only a name from a link anyone could have, until they say yes.
  const stranger = { ...who, photo: "" };
  if (!owner.invite) {
    const state = await ask(sql, me, owner.id);
    return { state, friend: state === "added" ? who : stranger };
  }
  // They blocked you: it looks the same as any request.
  if (owner.live && (await hasBlocked(sql, owner.id, me))) return { state: await ask(sql, me, owner.id), friend: stranger };
  // Once only, even opened twice at the same moment.
  const mine = await sql`
    update friend_invites set used_by = ${me}, used_at = now()
    where code = ${code} and used_by is null and expires_at > now() returning code
  `;
  if (!mine.length) throw new Error("That invite has been used or has run out. Ask for a new one.");
  await befriend(sql, me, owner.id);
  return { state: "added", friend: who };
}

export type LinkInfo = {
  name: string;
  photo: string;
  invite: boolean;
  /** open: you can say yes. asked: your request is waiting. over: an invite that's used or run out. */
  state: "open" | "asked" | "friends" | "self" | "blocked" | "over";
};

/** Who a friend link is from, before anything happens. A public link gives only the name. */
export const linkInfo = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseCode((input as { code?: unknown } | null)?.code))
  .handler(async ({ context, data: code }): Promise<LinkInfo> => {
    const sql = await db();
    const me = context.userId;
    const owner = await ownerOf(sql, code);
    if (!owner) throw new Error("That friend link isn't valid.");
    const who = await friendName(sql, owner.id);
    const friends = await areFriends(sql, me, owner.id);
    const asked = !owner.invite && (await sql`select 1 from friend_requests where from_id = ${me} and to_id = ${owner.id}`).length > 0;
    const state = owner.id === me ? "self" : friends ? "friends" : (await hasBlocked(sql, me, owner.id)) ? "blocked" : !owner.live ? "over" : asked ? "asked" : "open";
    return { name: who.name, photo: friends || (owner.invite && owner.live) ? who.photo : "", invite: owner.invite, state };
  });

export const openLink = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseCode((input as { code?: unknown } | null)?.code))
  .handler(async ({ context, data: code }) => useLink(await db(), context.userId, code));

/** A new invite: one person, once, within 7 days. */
export const newFriendInvite = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    await sql`delete from friend_invites where user_id = ${context.userId} and expires_at < now() - interval '30 days'`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = makeCode();
      // Never the same as someone's public link.
      if ((await sql`select 1 from friend_links where code = ${code}`).length) continue;
      const made = await sql`
        insert into friend_invites (code, user_id, expires_at)
        values (${code}, ${context.userId}, now() + make_interval(days => ${INVITE_DAYS}))
        on conflict (code) do nothing returning code
      `;
      if (made.length) return { code };
    }
    throw new Error("Couldn't make an invite. Try again.");
  });

/** "Add again" in an old chat: a request to someone you've talked to. */
export const askAgain = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(idOf)
  .handler(async ({ context, data: id }) => {
    const { readThread } = await import("@/lib/messages");
    const { sql, past } = await readThread(context.userId, { kind: "friend", id });
    if (!past) return { state: "added" as const };
    if (!(await sql`select 1 from "user" where id = ${id}`).length) throw new Error("They've deleted their account.");
    if (await hasBlocked(sql, context.userId, id)) throw new Error("You blocked them. Unblock them first, in Settings › Account.");
    return { state: await ask(sql, context.userId, id) };
  });

export type FriendRequest = Person & { at: number };

async function waiting(sql: Sql, me: string) {
  return sql<{ from_id: string; at: number }>`
    select r.from_id, (extract(epoch from r.created_at) * 1000)::float8 as at from friend_requests r
    where r.to_id = ${me} and r.declined_at is null
      and not exists (select 1 from blocks b where b.user_id = ${me} and b.blocked_id = r.from_id)
    order by r.created_at desc limit 50
  `;
}

export const friendRequests = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<FriendRequest[]> => {
    const sql = await db();
    const rows = await waiting(sql, context.userId);
    return Promise.all(rows.map(async (row) => ({ ...(await friendName(sql, row.from_id)), at: Number(row.at) })));
  });

export const answerRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input), yes: (input as { yes?: unknown }).yes === true }))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const me = context.userId;
    const rows = await sql`select 1 from friend_requests where from_id = ${data.id} and to_id = ${me} and declined_at is null`;
    if (!rows.length) throw new Error("That request is gone.");
    if (data.yes) {
      if (await hasBlocked(sql, me, data.id)) throw new Error("You blocked them. Unblock them first, in Settings › Account.");
      await befriend(sql, me, data.id);
    } else await sql`update friend_requests set declined_at = now() where from_id = ${data.id} and to_id = ${me}`;
    return { ok: true as const };
  });

/** New requests, for the phone's notifications (/api/notify, board-play.ts › myGameNotices). Tapping one opens Friends. */
export async function requestNotices(me: string): Promise<{ id: string; title: string; body: string; thread: string }[]> {
  try {
    const sql = await db();
    const rows = (await waiting(sql, me)).filter((row) => Date.now() - Number(row.at) < 12 * 3600_000).slice(0, 3);
    return Promise.all(
      rows.map(async (row) => ({
        id: `fr:${row.from_id}:${Math.round(Number(row.at))}`,
        title: "Friend request",
        body: `${(await friendName(sql, row.from_id)).name} wants to be friends`,
        thread: "likes",
      })),
    );
  } catch {
    return [];
  }
}

export const blockPerson = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(idOf)
  .handler(async ({ context, data: id }) => {
    const sql = await db();
    const me = context.userId;
    if (id === me) throw new Error("That's you.");
    if (!(await sql`select 1 from "user" where id = ${id}`).length) throw new Error("Unknown person");
    await sql`insert into blocks (user_id, blocked_id) values (${me}, ${id}) on conflict do nothing`;
    await sql`delete from friend_requests where (from_id = ${id} and to_id = ${me}) or (from_id = ${me} and to_id = ${id})`;
    await endFriendship(sql, me, id);
    return { ok: true as const };
  });

export const unblockPerson = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(idOf)
  .handler(async ({ context, data: id }) => {
    const sql = await db();
    await sql`delete from blocks where user_id = ${context.userId} and blocked_id = ${id}`;
    // Anything they asked meanwhile doesn't pop up now.
    await sql`delete from friend_requests where from_id = ${id} and to_id = ${context.userId}`;
    return { ok: true as const };
  });

export const myBlocks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ id: string; name: string }[]> => {
    const sql = await db();
    const rows = await sql<{ id: string }>`select blocked_id as id from blocks where user_id = ${context.userId} order by created_at desc`;
    return Promise.all(rows.map(async (row) => ({ id: row.id, name: (await friendName(sql, row.id)).name })));
  });

/** "Show friends the dates I visited". */
export const friendPrivacy = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const rows = await sql<{ hide: boolean }>`select hide_visit_dates as hide from profiles where user_id = ${context.userId}`;
    return { showDates: !rows[0]?.hide };
  });

export const setFriendPrivacy = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ showDates: (input as { showDates?: unknown } | null)?.showDates !== false }))
  .handler(async ({ context, data }) => {
    const sql = await db();
    await sql`
      insert into profiles (user_id, name, photo, hide_visit_dates) values (${context.userId}, '', '', ${!data.showDates})
      on conflict (user_id) do update set hide_visit_dates = excluded.hide_visit_dates
    `;
    return data;
  });
