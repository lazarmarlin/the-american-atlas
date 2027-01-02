/**
 * Encrypted chats between two people (the server's side; the locking and unlocking is on the phones,
 * e2e-client.ts). The server keeps:
 *  - each account's public keys (the current one, and older ones so old messages still open), and its
 *    private key locked with the owner's passphrase, which the server never sees and can't open;
 *  - which chats are encrypted (either person turns it on, or off);
 *  - the messages, as locked bytes it can't read.
 * Boards, group chats, places and the other cards aren't encrypted.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

/** A locked private key: PBKDF2-SHA-256 of the passphrase, then AES-GCM. */
export type KeyBackup = { salt: string; iter: number; iv: string; ct: string };
export type ChatSeal = {
  /** Encrypted, and both of you have keys: new messages are locked. */
  on: boolean;
  /** Turned on, but the friend hasn't set up encryption yet. */
  waiting: boolean;
  /** Who turned it on (you or them), and when. */
  by: "you" | "them" | null;
  at: number | null;
  /** Your current key's id (null: not set up). */
  mine: string | null;
  /** Their current key, and every key they've had (to open older messages). */
  theirs: { kid: string; pub: string } | null;
  theirKeys: Record<string, string>;
};

const pairOf = (a: string, b: string) => [a, b].sort().join("|");
const KID = /^[0-9a-f]{16}$/;
const B64 = /^[A-Za-z0-9+/=]+$/;

/** A key's id: the first 16 hex of SHA-256 of its public key (raw). */
export async function kidOf(pubB64: string) {
  const bytes = Uint8Array.from(atob(pubB64), (c) => c.charCodeAt(0));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function friendSql(me: string, friend: string) {
  const { openThread } = await import("@/lib/messages");
  return openThread(me, { kind: "friend", id: friend });
}

/** Whether a chat locks its messages now: turned on, and both have keys. */
export async function chatIsSealed(sql: Sql, me: string, friend: string) {
  const rows = await sql<{ n: number }>`
    select count(*)::int as n from e2e_keys where current and user_id in (${me}, ${friend})
      and exists (select 1 from e2e_chats where pair = ${pairOf(me, friend)} and state = 'on')
  `.catch(() => [{ n: 0 }]);
  return Number(rows[0]?.n ?? 0) === 2;
}

export async function sealOf(sql: Sql, me: string, friend: string): Promise<ChatSeal> {
  const [chat, keys] = await Promise.all([
    sql<{ state: string; on_by: string | null; on_at: unknown }>`select state, on_by, on_at from e2e_chats where pair = ${pairOf(me, friend)}`,
    sql<{ user_id: string; kid: string; public_key: string; current: boolean }>`select user_id, kid, public_key, current from e2e_keys where user_id in (${me}, ${friend}) order by created_at`,
  ]);
  const c = chat[0];
  const mine = keys.find((k) => k.user_id === me && k.current) ?? null;
  const cur = keys.find((k) => k.user_id === friend && k.current) ?? null;
  const turnedOn = c?.state === "on";
  return {
    on: turnedOn && Boolean(mine && cur),
    waiting: turnedOn && !(mine && cur),
    by: turnedOn && c?.on_by ? (c.on_by === me ? "you" : "them") : null,
    at: turnedOn && c?.on_at ? new Date(String(c.on_at)).getTime() : null,
    mine: mine?.kid ?? null,
    theirs: cur ? { kid: cur.kid, pub: cur.public_key } : null,
    theirKeys: Object.fromEntries(keys.filter((k) => k.user_id === friend).map((k) => [k.kid, k.public_key])),
  };
}

/** Your encryption key: its id and its locked copy (to open it on this device with your passphrase). */
export const myE2eKey = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ kid: string; public_key: string; backup: unknown }>`select kid, public_key, backup from e2e_keys where user_id = ${context.userId} and current`;
    const r = rows[0];
    if (!r) return null;
    // Older keys too (a device opening them all can read messages from before a passphrase change).
    const old = await sql<{ kid: string; backup: unknown }>`select kid, backup from e2e_keys where user_id = ${context.userId} and not current order by created_at desc limit 10`;
    const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v) as KeyBackup;
    return { kid: r.kid, pub: r.public_key, backup: json(r.backup), older: old.map((o) => ({ kid: o.kid, backup: json(o.backup) })) };
  });

const readBackup = (v: unknown): KeyBackup => {
  const b = (v ?? {}) as Record<string, unknown>;
  const iter = Math.floor(Number(b.iter));
  for (const k of ["salt", "iv", "ct"]) if (typeof b[k] !== "string" || !B64.test(b[k] as string) || (b[k] as string).length > 4000) throw new Error("That key isn't right.");
  if (!(iter >= 100_000 && iter <= 5_000_000)) throw new Error("That key isn't right.");
  return { salt: String(b.salt), iter, iv: String(b.iv), ct: String(b.ct) };
};

/**
 * Set up (or start over with) your key: its public half, and the private half locked with your
 * passphrase. Starting over keeps the old public keys (their messages can still be checked) but
 * messages locked to the old private key can't be opened without its passphrase.
 */
export const setE2eKey = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => {
    const row = (d ?? {}) as Record<string, unknown>;
    const pub = String(row.pub ?? "");
    if (!B64.test(pub) || pub.length < 80 || pub.length > 200) throw new Error("That key isn't right.");
    return { pub, kid: String(row.kid ?? ""), backup: readBackup(row.backup) };
  })
  .handler(async ({ context, data }) => {
    if ((await kidOf(data.pub)) !== data.kid || !KID.test(data.kid)) throw new Error("That key isn't right.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`update e2e_keys set current = false where user_id = ${context.userId} and kid <> ${data.kid}`;
    await sql`
      insert into e2e_keys (user_id, kid, public_key, backup, current) values (${context.userId}, ${data.kid}, ${data.pub}, ${JSON.stringify(data.backup)}::jsonb, true)
      on conflict (user_id, kid) do update set backup = excluded.backup, current = true
    `;
    return { kid: data.kid };
  });

/** A new passphrase: the same key, locked again. */
export const setE2eBackup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => {
    const row = (d ?? {}) as Record<string, unknown>;
    const kid = String(row.kid ?? "");
    if (!KID.test(kid)) throw new Error("Unknown key");
    return { kid, backup: readBackup(row.backup) };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const done = await sql`update e2e_keys set backup = ${JSON.stringify(data.backup)}::jsonb where user_id = ${context.userId} and kid = ${data.kid} returning kid`;
    if (!done[0]) throw new Error("Unknown key");
    return { ok: true as const };
  });

const readFriend = (d: unknown) => {
  const id = String(((d ?? {}) as { friendId?: unknown }).friendId ?? "");
  if (!id || id.length > 80) throw new Error("Unknown friend");
  return id;
};

/** How encryption stands in a chat with a friend, with their keys. */
export const chatSeal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => ({ friendId: readFriend(d) }))
  .handler(async ({ context, data }): Promise<ChatSeal> => {
    // Reading an old chat with someone who's not a friend now still needs their keys.
    const { readThread } = await import("@/lib/messages");
    const { sql, past } = await readThread(context.userId, { kind: "friend", id: data.friendId });
    const seal = await sealOf(sql, context.userId, data.friendId);
    return past ? { ...seal, on: false, waiting: false } : seal;
  });

/** Turn encryption on (needs your key) or off in a chat with a friend. Either of you can. */
export const setChatSeal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => ({ friendId: readFriend(d), on: ((d ?? {}) as { on?: unknown }).on === true }))
  .handler(async ({ context, data }): Promise<ChatSeal> => {
    const sql = await friendSql(context.userId, data.friendId);
    if (data.on) {
      const mine = await sql`select 1 from e2e_keys where user_id = ${context.userId} and current`;
      if (!mine[0]) throw new Error("Set up encryption first (a passphrase).");
    }
    await sql`
      insert into e2e_chats (pair, state, on_by, on_at) values (${pairOf(context.userId, data.friendId)}, ${data.on ? "on" : "off"}, ${context.userId}, now())
      on conflict (pair) do update set state = excluded.state, on_by = excluded.on_by, on_at = excluded.on_at
    `;
    return sealOf(sql, context.userId, data.friendId);
  });
