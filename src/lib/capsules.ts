/**
 * Time capsules and geo-drops: a chat message that stays sealed until a time comes or until the
 * friend is standing at a place.
 *
 * The words are locked on the sender's phone with a fresh key (AES-GCM). The message carries only
 * the locked words (and, in a friend chat, is end-to-end sealed as usual); the key waits here on the
 * server and is handed over only when the capsule may open. The server never has the words.
 *
 * A capsule is an ordinary text with a last line the chat reads to draw it (like lyric cards):
 *
 *   🔒 A time capsule: opens Dec 25, 9:00 AM
 *   capsule:{"id":"cap_…","k":"time","u":1766671200000,"c":"<locked words>"}
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { openThread, type Thread } from "@/lib/messages";

const TAG = "capsule:";
/** The words a capsule may hold. */
export const CAPSULE_MAX = 400;
export const RADII = [50, 200, 1000] as const;

export type CapsuleTag = {
  id: string;
  k: "time" | "place" | "letter";
  /** Opens at (ms). */
  u?: number;
  lat?: number;
  lon?: number;
  /** How close to the spot, in meters. */
  r?: number;
  /** The place's name. */
  n?: string;
  /** The locked words (base64: 12-byte iv, then the cipher). */
  c: string;
  /** A letter: how it travels, when it was sent, where from and to (roughly, for its little map), the postmark and the stamp. */
  sp?: Speed;
  t?: number;
  f?: [number, number];
  to?: [number, number];
  pm?: string;
  st?: string;
};

/** How a letter travels: miles an hour, and the shortest and longest trip (minutes). */
export const SPEEDS = {
  pigeon: { label: "Carrier pigeon", mph: 25, min: 6 * 60, max: 5 * 24 * 60 },
  pony: { label: "Pony Express", mph: 50, min: 3 * 60, max: 3 * 24 * 60 },
  air: { label: "Airmail", mph: 300, min: 60, max: 24 * 60 },
} as const;
export type Speed = keyof typeof SPEEDS;
/** Not knowing where they are: as if 300 miles away. */
const UNKNOWN_MILES = 300;

/** How long a letter takes, in minutes. */
export function travelMinutes(speed: Speed, miles: number | null) {
  const s = SPEEDS[speed];
  return Math.round(Math.max(s.min, Math.min(s.max, ((miles ?? UNKNOWN_MILES) / s.mph) * 60)));
}
export const milesBetween = (a: [number, number], b: [number, number]) => meters(a[0], a[1], b[0], b[1]) / 1609.34;

export const isCapsule = (body: string) => body.includes(`\n${TAG}{`);

export function readCapsule(body: string): CapsuleTag | null {
  const at = body.lastIndexOf(`\n${TAG}`);
  if (at < 0) return null;
  try {
    const tag = JSON.parse(body.slice(at + 1 + TAG.length)) as CapsuleTag;
    if (!tag || typeof tag.id !== "string" || typeof tag.c !== "string" || (tag.k !== "time" && tag.k !== "place" && tag.k !== "letter")) return null;
    return tag;
  } catch {
    return null;
  }
}

/** The line shown above the card (and in the chat list): what it is and when or where it opens. */
export function capsuleHeadline(tag: Pick<CapsuleTag, "k" | "u" | "n" | "pm">) {
  if (tag.k === "letter") return `✉️ A letter${tag.pm ? ` from ${tag.pm}` : ""}`;
  if (tag.k === "place") return `📍 A geo-drop: opens at ${tag.n || "a spot on the map"}`;
  const when = tag.u ? new Date(tag.u).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "later";
  return `🔒 A time capsule: opens ${when}`;
}

export function capsuleBody(tag: CapsuleTag) {
  return `${capsuleHeadline(tag)}\n${TAG}${JSON.stringify(tag)}`;
}

// ---------------------------------------------------------------- locking (on the phone)

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));

/** Locks the words with a new key: the locked words, and the key (for the server to keep). */
export async function lockWords(words: string): Promise<{ cipher: string; key: string }> {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(words)));
  const both = new Uint8Array(iv.length + sealed.length);
  both.set(iv);
  both.set(sealed, iv.length);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  return { cipher: b64(both), key: b64(raw) };
}

export async function unlockWords(cipher: string, key: string): Promise<string> {
  const both = unb64(cipher);
  const k = await crypto.subtle.importKey("raw", unb64(key), { name: "AES-GCM" }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: both.slice(0, 12) }, k, both.slice(12));
  return new TextDecoder().decode(plain);
}

// ---------------------------------------------------------------- the server's side

const CAP_ID = /^cap_[A-Za-z0-9_-]{8,40}$/;
const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
/** Some give in the phone's position (it's rarely exact), on top of the drop's own radius. */
const SLACK_M = 25;

function meters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(a));
}

const parseThread = (raw: unknown): Thread => {
  const t = (raw ?? {}) as { kind?: unknown; id?: unknown };
  if ((t.kind !== "friend" && t.kind !== "group") || typeof t.id !== "string" || !t.id) throw new Error("Unknown chat");
  return { kind: t.kind, id: t.id };
};

/** Keeps a capsule's key (before its message is sent). */
export const sealCapsule = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!CAP_ID.test(id)) throw new Error("That capsule isn't right.");
    const key = String(row.key ?? "");
    if (!KEY_RE.test(key)) throw new Error("That capsule isn't right.");
    const kind = row.kind === "place" ? "place" : row.kind === "letter" ? "letter" : "time";
    const thread = parseThread(row.thread);
    if (kind === "letter") {
      const speed = (["pigeon", "pony", "air"] as const).find((s) => s === row.speed) ?? "pony";
      const pt = (v: unknown): [number, number] | null => {
        const a = Array.isArray(v) ? v.map(Number) : [];
        return a.length === 2 && Math.abs(a[0]!) <= 90 && Math.abs(a[1]!) <= 180 ? [a[0]!, a[1]!] : null;
      };
      const from = pt(row.from);
      const to = pt(row.to);
      const minutes = travelMinutes(speed, from && to ? milesBetween(from, to) : null);
      return { id, key, kind, thread, unlockAt: Date.now() + minutes * 60_000, lat: null, lon: null, radius: null, place: "" };
    }
    if (kind === "time") {
      const at = Number(row.unlockAt);
      if (!Number.isFinite(at) || at < Date.now() - 60_000 || at > Date.now() + 20 * 365 * 86400_000) throw new Error("Pick when it opens.");
      return { id, key, kind, thread, unlockAt: at, lat: null, lon: null, radius: null, place: "" };
    }
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    const radius = Math.round(Number(row.radius));
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !(radius >= 20 && radius <= 5000)) throw new Error("Pick where it opens.");
    return { id, key, kind, thread, unlockAt: null, lat, lon, radius, place: String(row.place ?? "").slice(0, 80) };
  })
  .handler(async ({ context, data }) => {
    const sql = await openThread(context.userId, data.thread);
    await sql`
      insert into capsules (id, from_id, thread_kind, thread_id, kind, unlock_at, lat, lon, radius_m, place, key)
      values (${data.id}, ${context.userId}, ${data.thread.kind}, ${data.thread.id}, ${data.kind},
        ${data.unlockAt ? new Date(data.unlockAt) : null}, ${data.lat}, ${data.lon}, ${data.radius}, ${data.place}, ${data.key})
      on conflict (id) do nothing
    `;
    // A letter's arrival is worked out here, so the card shows the real one.
    return { ok: true, unlockAt: data.unlockAt };
  });

export type CapsuleOpen =
  | { open: true; key: string; openedAt: number | null; mine: boolean }
  | { open: false; reason: "time"; unlockAt: number }
  | { open: false; reason: "place"; meters: number | null; radius: number; place: string };

/**
 * Asks for a capsule's key. The sender always gets it (it's their words). Anyone else in the chat:
 * a time capsule once its time has come; a geo-drop when the position they send is at the spot.
 */
export const openCapsule = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    if (!CAP_ID.test(id)) throw new Error("Unknown capsule");
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    return { id, at: Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && row.lat !== undefined && row.lon !== undefined ? { lat, lon } : null };
  })
  .handler(async ({ context, data }): Promise<CapsuleOpen> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const rows = await sql<{
      from_id: string;
      thread_kind: "friend" | "group";
      thread_id: string;
      kind: "time" | "place" | "letter";
      unlock_at: string | Date | null;
      lat: number | null;
      lon: number | null;
      radius_m: number | null;
      place: string;
      key: string;
      opened_at: string | Date | null;
    }>`select from_id, thread_kind, thread_id, kind, unlock_at, lat, lon, radius_m, place, key, opened_at from capsules where id = ${data.id}`;
    const cap = rows[0];
    if (!cap) throw new Error("Unknown capsule");
    const openedAt = cap.opened_at ? new Date(cap.opened_at).getTime() : null;
    if (cap.from_id === me) return { open: true, key: cap.key, openedAt, mine: true };
    // In the chat: the friend it was sent to, or someone in the group.
    if (cap.thread_kind === "friend") {
      if (cap.thread_id !== me) throw new Error("Unknown capsule");
    } else await openThread(me, { kind: "group", id: cap.thread_id });
    if (cap.kind === "time" || cap.kind === "letter") {
      const at = cap.unlock_at ? new Date(cap.unlock_at).getTime() : 0;
      if (Date.now() < at) return { open: false, reason: "time", unlockAt: at };
    } else {
      const radius = Number(cap.radius_m ?? 100);
      const away = data.at && cap.lat !== null && cap.lon !== null ? meters(data.at.lat, data.at.lon, cap.lat, cap.lon) : null;
      if (away === null || away > radius + SLACK_M) return { open: false, reason: "place", meters: away === null ? null : Math.round(away), radius, place: cap.place };
    }
    if (!openedAt) await sql`update capsules set opened_at = now(), opened_by = ${me} where id = ${data.id} and opened_at is null`;
    return { open: true, key: cap.key, openedAt: openedAt ?? Date.now(), mine: false };
  });

export type DropPin = { id: string; from: string; place: string; lat: number; lon: number; radius: number; thread: Thread };

/** Geo-drops left for you that you haven't opened yet: for the map. */
export const myDrops = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<DropPin[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const rows = await sql<{ id: string; from_id: string; from_name: string; place: string; lat: number; lon: number; radius_m: number; thread_kind: "friend" | "group"; thread_id: string }>`
      select c.id, c.from_id, coalesce(u.name, '') as from_name, c.place, c.lat, c.lon, c.radius_m, c.thread_kind, c.thread_id
      from capsules c
      left join "user" u on u.id = c.from_id
      where c.kind = 'place' and c.opened_at is null and c.from_id <> ${me}
        and ((c.thread_kind = 'friend' and c.thread_id = ${me})
          or (c.thread_kind = 'group' and c.thread_id in (select group_id from chat_group_members where user_id = ${me})))
      order by c.created_at desc
      limit 100
    `;
    return rows.map((r) => ({
      id: r.id,
      from: r.from_name || "A friend",
      place: r.place,
      lat: Number(r.lat),
      lon: Number(r.lon),
      radius: Number(r.radius_m),
      // The chat, as you see it: the sender (a friend chat), or the group.
      thread: r.thread_kind === "friend" ? { kind: "friend", id: r.from_id } : { kind: "group", id: r.thread_id },
    }));
  });

/**
 * Letters that have just arrived for you, as notifications: the phone's background check
 * (/api/notify) and the open app's own check (board-play.ts › myGameNotices) show each once (by its
 * id). Ones that arrived in the last 12 hours and aren't opened yet.
 */
export async function letterNotices(me: string): Promise<{ id: string; title: string; body: string; thread: string }[]> {
  try {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ id: string; from_id: string; from_name: string; thread_kind: "friend" | "group"; thread_id: string; group_name: string }>`
      select c.id, c.from_id, coalesce(u.name, '') as from_name, c.thread_kind, c.thread_id, coalesce(g.name, '') as group_name
      from capsules c
      left join "user" u on u.id = c.from_id
      left join chat_groups g on c.thread_kind = 'group' and g.id = c.thread_id
      where c.kind = 'letter' and c.opened_at is null and c.from_id <> ${me}
        and c.unlock_at <= now() and c.unlock_at > now() - interval '12 hours'
        and ((c.thread_kind = 'friend' and c.thread_id = ${me})
          or (c.thread_kind = 'group' and c.thread_id in (select group_id from chat_group_members where user_id = ${me})))
      order by c.unlock_at desc limit 4
    `;
    return rows.map((r) => ({
      id: `letter:${r.id}`,
      title: r.thread_kind === "group" && r.group_name ? r.group_name : r.from_name || "A friend",
      body: `✉️ ${r.thread_kind === "group" ? `${r.from_name || "Someone"}'s` : "Your"} letter has arrived. Open the chat to read it.`,
      thread: r.thread_kind === "friend" ? `friend:${r.from_id}` : `group:${r.thread_id}`,
    }));
  } catch {
    return [];
  }
}
