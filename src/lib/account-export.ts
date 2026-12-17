/**
 * Full account backup ("Download my data" in Settings → Account).
 *
 * The server hands over everything that's yours, table by table, a page at a time (every page
 * stays well under the size a response may be). The phone or browser packs it into one .zip
 * (account-backup.ts) and fetches the pictures and voice notes itself, straight from storage,
 * so the server only reads the database.
 *
 * "Yours" is every row whose owner column is you, in every table, found from the database itself,
 * so a table added later is in the backup with nothing to change here. Sign-in secrets (passwords,
 * session and push tokens, keys) are left out, as whole tables or as columns.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

/** Columns that say whose a row is. */
const OWNER_COLUMNS = ["user_id", "owner_id", "from_id", "to_id", "buyer_id", "seller_id"];

/** Whole tables that are only sign-in machinery or shared caches, not your data. */
const SKIP_TABLES = new Set([
  "session",
  "account",
  "verification",
  "push_tokens",
  "native_auth_codes",
  "track_tokens",
  "link_previews",
  "ghost_cache",
  "explorer_osm_tiles",
  "explorer_osm_places",
  "file_chores",
]);

/** Columns never handed out, in any table. */
const SECRET_COLUMN = /token|secret|password|hash|private|refresh|salt/i;

/** A page of rows stops growing past this (as JSON); a response must stay under 4.5 MB. */
const PAGE_BYTES = 1_500_000;
/** Rows read from the database at a time while filling a page. */
const BATCH = 100;

export type ExportTable = { name: string; owners: string[]; rows: number };
/** `rows`: the rows as JSON text (whatever their columns hold). */
export type ExportPage = { rows: string; next: number | null };

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function ownedTables(sql: Sql): Promise<Map<string, string[]>> {
  const cols = await sql<{ table_name: string; column_name: string }>`
    select c.table_name, c.column_name
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name = any(${OWNER_COLUMNS})
    order by c.table_name, c.column_name
  `;
  const tables = new Map<string, string[]>();
  for (const { table_name, column_name } of cols) {
    if (SKIP_TABLES.has(table_name) || !/^[a-z_][a-z0-9_]*$/.test(table_name)) continue;
    tables.set(table_name, [...(tables.get(table_name) ?? []), column_name]);
  }
  return tables;
}

/** `where user_id = $1 or to_id = $1`: names come from the database's own list, never from the browser. */
function whereMine(owners: string[]) {
  return owners.map((col) => `"${col}" = $1`).join(" or ");
}

function clean(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (SECRET_COLUMN.test(key)) continue;
    out[key] = typeof value === "bigint" ? value.toString() : value;
  }
  return out;
}

/** Your account and which tables have something of yours (and how much). */
export const accountExportStart = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const [user] = await sql<{ id: string; name: string; email: string; createdAt: string }>`
      select id, name, email, "createdAt" from "user" where id = ${me}
    `;
    const tables: ExportTable[] = [];
    for (const [name, owners] of await ownedTables(sql)) {
      const [{ n }] = (await sql.query(`select count(*)::int as n from "${name}" where ${whereMine(owners)}`, [me])) as { n: number }[];
      if (n > 0) tables.push({ name, owners, rows: n });
    }
    return { user: user ?? { id: me, name: "", email: "", createdAt: "" }, tables, at: new Date().toISOString() };
  });

/** One page of a table's rows that are yours, from row `from` on. */
export const accountExportPage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const { table, from } = (data ?? {}) as { table?: unknown; from?: unknown };
    if (typeof table !== "string" || !/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error("Unknown table");
    return { table, from: typeof from === "number" && Number.isInteger(from) && from >= 0 ? from : 0 };
  })
  .handler(async ({ context, data }): Promise<ExportPage> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const owners = (await ownedTables(sql)).get(data.table);
    if (!owners) throw new Error("Unknown table");
    const files = await import("@/lib/files.server");
    const rows: Record<string, unknown>[] = [];
    let bytes = 0;
    let at = data.from;
    for (;;) {
      const batch = (await sql.query(`select * from "${data.table}" where ${whereMine(owners)} order by ctid limit ${BATCH} offset ${at}`, [
        context.userId,
      ])) as Record<string, unknown>[];
      for (const raw of batch) {
        const row = clean(raw);
        // A file kept in storage: a link the app downloads it from (good for a day or two).
        for (const [key, value] of Object.entries(row)) {
          if (typeof value === "string" && files.isRef(value)) row[key] = { file: await files.fileLink(value), ref: value };
        }
        const size = JSON.stringify(row).length;
        if (rows.length && bytes + size > PAGE_BYTES) return { rows: JSON.stringify(rows), next: at };
        rows.push(row);
        bytes += size;
        at++;
      }
      if (batch.length < BATCH) return { rows: JSON.stringify(rows), next: null };
    }
  });
