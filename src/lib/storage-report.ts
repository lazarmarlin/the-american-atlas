/**
 * How full the database and the file storage are (admins only: ADMIN_EMAILS). Settings › Storage.
 * The database: its size, the biggest tables, and photos still kept in it rather than on R2.
 * R2: every file counted, by kind (photo, chat photo, preview, voice note, video, file, …).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type StorageReport = {
  admin: boolean;
  at?: number;
  db?: {
    bytes: number;
    tables: { name: string; bytes: number; rows: number }[];
    /** Pictures still kept in the database itself (older ones not moved to R2 yet), in bytes. */
    inline: { what: string; n: number; bytes: number }[];
    messages: number;
    imported: number;
  };
  files?: {
    on: boolean;
    bytes: number;
    count: number;
    kinds: { kind: string; count: number; bytes: number }[];
    /** Stopped counting before the end (a very big bucket): the numbers are at least this. */
    partial: boolean;
  };
  error?: string;
};

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function isAdmin(sql: Sql, userId: string) {
  const { env } = await import("@/lib/env.server");
  const list = (env("ADMIN_EMAILS") ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!list.length) return false;
  const rows = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
  return list.includes(String(rows[0]?.email ?? "").toLowerCase());
}

/** What a file is, from its key ("thumb/…", "chat/…", or a hunt area file). */
function kindOf(key: string) {
  const head = key.split("/")[0] ?? "";
  return /^[a-z]{2,12}$/.test(head) ? head : "other";
}

export const storageReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<StorageReport> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    if (!(await isAdmin(sql, context.userId))) return { admin: false };
    const out: StorageReport = { admin: true, at: Date.now() };
    try {
      const size = await sql<{ bytes: string | number }>`select pg_database_size(current_database()) as bytes`;
      const tables = await sql<{ name: string; bytes: string | number; rows: string | number }>`
        select c.relname as name, pg_total_relation_size(c.oid) as bytes, greatest(c.reltuples, coalesce(st.n_live_tup, 0), 0)::bigint as rows
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        left join pg_stat_user_tables st on st.relid = c.oid
        where c.relkind = 'r' and n.nspname not in ('pg_catalog', 'information_schema')
        order by pg_total_relation_size(c.oid) desc
        limit 12
      `;
      const inline = await sql<{ what: string; n: string | number; bytes: string | number }>`
        select 'Chat previews' as what, count(*) as n, coalesce(sum(octet_length(thumb)), 0) as bytes from messages where thumb like 'data:%'
        union all select 'Chat photos', count(*), coalesce(sum(octet_length(image)), 0) from messages where image like 'data:%'
        union all select 'Group chat previews', count(*), coalesce(sum(octet_length(thumb)), 0) from group_messages where thumb like 'data:%'
        union all select 'Group chat photos', count(*), coalesce(sum(octet_length(image)), 0) from group_messages where image like 'data:%'
      `;
      const counts = await sql<{ messages: string | number; imported: string | number }>`
        select (select count(*) from messages) + (select count(*) from group_messages) as messages,
               (select count(*) from messages where imported_by is not null) + (select count(*) from group_messages where imported_by is not null) as imported
      `;
      out.db = {
        bytes: Number(size[0]?.bytes ?? 0),
        tables: tables.map((t) => ({ name: t.name, bytes: Number(t.bytes), rows: Number(t.rows) })),
        inline: inline.map((r) => ({ what: r.what, n: Number(r.n), bytes: Number(r.bytes) })).filter((r) => r.n > 0),
        messages: Number(counts[0]?.messages ?? 0),
        imported: Number(counts[0]?.imported ?? 0),
      };
    } catch (err) {
      out.error = `Database: ${err instanceof Error ? err.message : String(err)}`;
    }
    const files = await import("@/lib/files.server");
    if (!files.filesOn()) {
      out.files = { on: false, bytes: 0, count: 0, kinds: [], partial: false };
      return out;
    }
    // Every file, a thousand at a time; a very big bucket stops after ~20 seconds (said so).
    const kinds = new Map<string, { count: number; bytes: number }>();
    let after: string | null = null;
    let partial = false;
    const until = Date.now() + 20_000;
    try {
      do {
        if (Date.now() > until) {
          partial = true;
          break;
        }
        const page = await files.listFiles(after, 1000);
        for (const f of page.keys) {
          const k = kindOf(f.key);
          const row = kinds.get(k) ?? { count: 0, bytes: 0 };
          row.count += 1;
          row.bytes += f.size;
          kinds.set(k, row);
        }
        after = page.next;
      } while (after);
    } catch (err) {
      partial = true;
      out.error = [out.error, `File storage: ${err instanceof Error ? err.message : String(err)}`].filter(Boolean).join(" · ");
    }
    const list = [...kinds.entries()].map(([kind, v]) => ({ kind, ...v })).sort((a, b) => b.bytes - a.bytes);
    out.files = { on: true, bytes: list.reduce((n, k) => n + k.bytes, 0), count: list.reduce((n, k) => n + k.count, 0), kinds: list, partial };
    return out;
  });
