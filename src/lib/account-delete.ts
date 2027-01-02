/**
 * Delete my account (Settings › Account). Everything of yours goes: every row in every table that
 * says it's yours, your files, your sign-in. Tables are found from the database itself, like the
 * account backup (account-export.ts), so one added later is covered with nothing to change here.
 *
 * What other people keep: what they wrote to you themselves (the chat turns into an old one, marked
 * as a deleted account), and boards they made. Games in progress are called off and stakes go back;
 * your fund pays its people out; a group you made passes to someone else in it.
 *
 * It can be run again if it's cut short: your sign-in is the last thing to go.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

/** A row with you in one of these is yours: deleted. (`friend_id`, `blocked_id`, `to_id`: friendships, blocks and requests, the other way round.) */
const YOURS = ["user_id", "owner_id", "owner", "from_id", "seller_id", "manager_id", "imported_by", "blocked_id", "friend_id", "to_id"];
/** Someone else's row that mentions you: they keep the row, you come off it. */
const MENTIONS = ["buyer_id", "opened_by", "closed_by", "used_by", "made_by", "by_user", "by_id", "lost_by", "gifted_from", "on_by"];
/** Columns above that mean something else in this table. */
const KEEP_ROW: Record<string, string[]> = {
  // What they wrote to you is theirs.
  messages: ["to_id"],
  // Their check-in, with you as the person to tell.
  explorer_checkins: ["friend_id"],
};
/** Sign-in tables go with the "user" row, last. Keys are handled on their own (below). */
const NOT_HERE = new Set(["user", "session", "account", "verification", "e2e_keys", "boards"]);

const SAFE = /^[a-z_][a-z0-9_]*$/;
const q = (name: string) => `"${name}"`;

async function inChunks<T>(rows: T[], run: (row: T) => Promise<unknown>, size = 8) {
  for (let i = 0; i < rows.length; i += size) await Promise.all(rows.slice(i, i + size).map(run));
}

type Column = { table: string; column: string; type: string };
async function columns(sql: Sql): Promise<Column[]> {
  const rows = await sql<Column>`
    select c.table_name as "table", c.column_name as "column", c.data_type as type
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
  `;
  return rows.filter((row) => SAFE.test(row.table) && SAFE.test(row.column));
}

/** Take `me` off everything and delete it. Safe to run twice. */
export async function deletePerson(sql: Sql, me: string) {
  const files = await import("@/lib/files.server");

  // 1. What other people have riding on you: games, stakes, a fund.
  const { partBoards } = await import("@/lib/boards");
  const shared = await sql<{ id: string }>`
    select s.user_id as id from boards b join board_shares s on s.board_id = b.id where b.owner_id = ${me}
    union select b.owner_id from boards b join board_shares s on s.board_id = b.id where s.user_id = ${me}
  `;
  for (const { id } of shared) if (id !== me) await partBoards(sql, me, id);
  const { shutFund } = await import("@/lib/funds");
  await shutFund(sql, me);

  const cols = await columns(sql);
  const has = (table: string, column: string) => cols.some((c) => c.table === table && c.column === column);

  // 2. Boards you made, and everything kept by board.
  const boards = (await sql<{ id: string }>`select id from boards where owner_id = ${me}`).map((row) => row.id);
  if (boards.length) {
    const byBoard = cols.filter((c) => c.column === "board_id" && !NOT_HERE.has(c.table));
    await inChunks(byBoard, (c) => sql.query(`delete from ${q(c.table)} where board_id = any($1::text[])`, [boards]));
    await sql`delete from boards where id = any(${boards}::text[])`;
  }

  // 3. Groups: you leave; one you made passes on; one with nobody left goes.
  const groups = (await sql<{ id: string }>`delete from chat_group_members where user_id = ${me} returning group_id as id`).map((row) => row.id);
  await sql`
    update chat_groups g set owner_id = (select user_id from chat_group_members m where m.group_id = g.id order by user_id limit 1)
    where owner_id = ${me} and exists (select 1 from chat_group_members m where m.group_id = g.id)
  `;
  const refs = new Set<string>();
  const empty = (
    await sql<{ id: string }>`select id from chat_groups g where (owner_id = ${me} or id = any(${groups}::text[])) and not exists (select 1 from chat_group_members m where m.group_id = g.id)`
  ).map((row) => row.id);
  if (empty.length) {
    for (const row of await sql<{ image: string | null; thumb: string | null }>`delete from group_messages where group_id = any(${empty}::text[]) returning image, thumb`)
      for (const ref of [row.image, row.thumb]) if (files.isRef(ref)) refs.add(ref as string);
    await sql`delete from chat_groups where id = any(${empty}::text[])`;
  }

  // 4. What hangs off the messages you sent (reactions, votes, who's deleted them).
  const sent = `select id from messages where from_id = $1 or imported_by = $1 or (to_id = $1 and not exists (select 1 from "user" u where u.id = from_id)) union all select id from group_messages where from_id = $1 or imported_by = $1`;
  await inChunks(
    cols.filter((c) => c.column === "message_id" && !NOT_HERE.has(c.table)),
    (c) => sql.query(`delete from ${q(c.table)} where message_id in (${sent})`, [me]),
  );
  await sql`delete from capsules where thread_kind = 'friend' and thread_id = ${me}`;
  // Nobody's left to read these.
  for (const row of await sql<{ image: string | null; thumb: string | null }>`
    delete from messages where to_id = ${me} and not exists (select 1 from "user" u where u.id = from_id) returning image, thumb
  `)
    for (const ref of [row.image, row.thumb]) if (files.isRef(ref)) refs.add(ref as string);

  // 5. Every row that's yours, in every table, noting the files they pointed to.
  const yours = new Map<string, string[]>();
  for (const c of cols) {
    if (!YOURS.includes(c.column) || NOT_HERE.has(c.table) || KEEP_ROW[c.table]?.includes(c.column)) continue;
    yours.set(c.table, [...(yours.get(c.table) ?? []), c.column]);
  }
  const fileCols = new Map<string, Set<string>>();
  const clear = async ([table, owners]: [string, string[]]) => {
    const where = owners.map((col) => `${q(col)} = $1`).join(" or ");
    const texts = cols.filter((c) => c.table === table && c.type === "text").map((c) => c.column);
    if (texts.length) {
      const found = (await sql.query(
        `select distinct c, v from (select ${texts.map((t) => q(t)).join(", ")} from ${q(table)} where ${where}) r cross join lateral (values ${texts.map((t) => `('${t}', r.${q(t)})`).join(", ")}) x(c, v) where v like 'r2:%'`,
        [me],
      )) as { c: string; v: string }[];
      for (const { c, v } of found) {
        refs.add(v);
        fileCols.set(table, (fileCols.get(table) ?? new Set()).add(c));
      }
    }
    await sql.query(`delete from ${q(table)} where ${where}`, [me]);
  };
  await inChunks([...yours], clear);

  // 6. Other people's rows that mention you.
  await inChunks(
    cols.filter((c) => c.type === "text" && !NOT_HERE.has(c.table) && (MENTIONS.includes(c.column) || KEEP_ROW[c.table]?.includes(c.column)) && !(c.table === "messages" && c.column === "to_id")),
    (c) => sql.query(`update ${q(c.table)} set ${q(c.column)} = '' where ${q(c.column)} = $1`, [me]),
  );
  await inChunks(
    cols.filter((c) => c.column === "members" && c.type === "ARRAY"),
    (c) => sql.query(`update ${q(c.table)} set members = array_remove(members, $1) where $1 = any(members)`, [me]),
  );

  // 7. Your keys. Someone you had an encrypted chat with needs the public half to read what they wrote.
  const locked = await sql`select 1 from messages where to_id = ${me} and enc limit 1`;
  if (locked.length) await sql`update e2e_keys set backup = null where user_id = ${me}`;
  else await sql`delete from e2e_keys where user_id = ${me}`;

  // 8. Your files, unless a row that's still here points to the same one (a picture sent on, say).
  const gone = new Set(refs);
  for (const [table, set] of [...fileCols, ["messages", new Set(["image", "thumb"])], ["group_messages", new Set(["image", "thumb"])]] as [string, Set<string>][]) {
    if (!gone.size) break;
    for (const col of set) {
      if (!has(table, col)) continue;
      const used = (await sql.query(`select distinct ${q(col)} as v from ${q(table)} where ${q(col)} = any($1::text[])`, [[...gone]])) as { v: string }[];
      for (const { v } of used) gone.delete(v);
    }
  }
  await inChunks([...gone], (ref) => files.dropFiles([ref]), 20);

  // 9. Your sign-in, last (sessions on every phone go with it).
  await sql`delete from verification where identifier in (select email from "user" where id = ${me})`;
  await sql`delete from "user" where id = ${me}`;
  // Anything a phone sent in the meantime (a location, a read marker): nothing more can come now.
  await inChunks([...yours], clear).catch(() => undefined);
}

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    // Typed out on the screen: nothing else can set this off by accident.
    if (String((input as { confirm?: unknown } | null)?.confirm ?? "").trim().toLowerCase() !== "delete") throw new Error("Type delete to confirm.");
    return {};
  })
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    await deletePerson(await getSql(), context.userId);
    return { ok: true as const };
  });

/** Development only (browser tests): every place in the database a person still turns up. */
export const devTraces = createServerFn({ method: "POST" })
  .validator((input: unknown) => String((input as { id?: unknown })?.id ?? ""))
  .handler(async ({ data: id }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const out: string[] = [];
    for (const c of await columns(sql)) {
      const rows = (await sql.query(`select 1 from ${q(c.table)} where strpos(${q(c.column)}::text, $1) > 0 limit 1`, [id])) as unknown[];
      if (rows.length) out.push(`${c.table}.${c.column}`);
    }
    return out;
  });
