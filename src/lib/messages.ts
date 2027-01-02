/**
 * Conversations: one friend, or a trip group (src/lib/chat-groups.ts). Text, a
 * Google Photos link, a photo, or a place card. A photo stays in the chat until
 * someone adds it to the map themselves; it keeps where and when it was taken,
 * so the app can suggest the place.
 */
import { isEmoji, markOf } from "@/lib/reaction-emoji";
import { shownText } from "@/lib/chat-tags";
import { readTelegram } from "@/lib/morse";
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { TripCard } from "@/lib/trips";
import { trailCard, type ChatTrail } from "@/lib/trail-card";
import { ALL_KINDS, type BoardCard } from "@/lib/boards";
import { isStickerId, stickerText } from "@/lib/stickers";
import { DEFAULT_MARKER_COLOR, DEFAULT_MARKER_ICON, isMarkerColor, isMarkerIcon } from "@/lib/you-marker";

export type ChatPlace = {
  id: string;
  name: string;
  category: string;
  state: string;
  lat: number | null;
  lon: number | null;
  points: number;
  visitedOn: string | null;
  /** The sender has it on their map ("I was here"); otherwise it's just a place they're sharing. */
  visited: boolean;
};

export type ChatReaction = {
  up: number;
  heart: number;
  cry: number;
  pin: number;
  wave: number;
  been: number;
  car: number;
  /** Any other emoji people reacted with (from their own reaction rows), and how many. */
  more?: Record<string, number>;
  /** Yours: built-in names, or the emoji itself. */
  mine: string[];
};

function readSticker(body: string): ChatSticker | null {
  try {
    const row = JSON.parse(body) as Partial<ChatSticker>;
    if (row?.id === "custom") return { id: "custom", icon: "", color: "" };
    if (!row || !isStickerId(row.id)) return null;
    return {
      id: row.id,
      icon: isMarkerIcon(row.icon) ? row.icon : DEFAULT_MARKER_ICON,
      color: isMarkerColor(row.color) ? row.color : DEFAULT_MARKER_COLOR,
    };
  } catch {
    return null;
  }
}

export function emptyReactions(): ChatReaction {
  return { up: 0, heart: 0, cry: 0, pin: 0, wave: 0, been: 0, car: 0, more: {}, mine: [] };
}

export type ChatReply = {
  id: string;
  name: string;
  text: string;
  /** The quoted message is encrypted: its locked body (and kind), for the phone to open. */
  sealed?: string;
  kind?: string;
};

export type { ChatTrail };

export type ChatHere = {
  label: string;
  lat: number;
  lon: number;
  state: string;
  placeId: string | null;
};

export type ChatDay = {
  day: string;
  places: { id: string; name: string; state: string; lat: number | null; lon: number | null }[];
  stops: { label: string; lat: number; lon: number }[];
  trail: ChatTrail | null;
};

/** A quick poll: a question and 2–6 choices. One vote each; tap another to change it. */
export type ChatPoll = {
  q: string;
  options: string[];
  /** Votes per option, and who voted for what (names), for this chat only. */
  votes: number[];
  voters: string[][];
  /** The option I picked, or -1. */
  mine: number;
};

/**
 * "Where am I?": a spot friends guess by picking a state. The spot stays
 * hidden from each of them until they've guessed.
 */
export type ChatAi = { q: string; a: string; s: { title: string; url: string }[] };

export type ChatWhere = {
  /** Shown to the sender, and to anyone who has guessed. */
  spot: { label: string; state: string; lat: number; lon: number } | null;
  /** My guess (a state, and how many miles off; 0 = the right state). */
  mine: { state: string; miles: number } | null;
  guesses: { name: string; state: string; miles: number }[];
};

export type ChatMessage = {
  id: string;
  fromId: string;
  fromName: string;
  /** In a group, from someone you've blocked: folded away. */
  blocked?: true;
  kind: "text" | "link" | "photo" | "place" | "trip" | "trail" | "here" | "day" | "voice" | "board" | "poll" | "where" | "sticker" | "video" | "file" | "ai";
  body: string;
  thumb: string;
  at: number;
  lat: number | null;
  lon: number | null;
  takenAt: number | null;
  place: ChatPlace | null;
  trip?: TripCard | null;
  trail?: ChatTrail | null;
  here?: ChatHere | null;
  day?: ChatDay | null;
  board?: BoardCard | null;
  poll?: ChatPoll | null;
  where?: ChatWhere | null;
  /** An AI answer sent to the chat (chat-ai.ts): the question, the answer, and its sources. */
  ai?: ChatAi | null;
  sticker?: ChatSticker | null;
  /** A video or a file: its name, type and size (and a video's length and shape). */
  media?: ChatMedia | null;
  reply?: ChatReply | null;
  reactions?: ChatReaction;
  /** Stuck to the top of this chat. */
  pinned?: boolean;
  /** Changed by its sender after it was sent. */
  edited?: boolean;
  /** True on a message you sent once everyone else in the chat has opened it. */
  read?: boolean;
  /** When they last opened the chat, if they've seen this message. */
  readAt?: number | null;
  /** Someone else's, come in since you last had this chat open (so its sky reaction still plays). */
  fresh?: boolean;
  /** Photos sent together: the album they're in (shown as one bubble). */
  album?: string | null;
  /** End-to-end encrypted (e2e.ts): body, preview and file are locked; the phone opens them. */
  sealed?: boolean;
  /** Sealed, and this device couldn't open it (a key it doesn't have). Set on the phone. */
  locked?: boolean;
  /** Brought in from a Signal backup: by whom (they may delete it; it's locked with their key if encrypted). */
  imported?: { byId: string; by: string } | null;
};

export type Thread = { kind: "friend" | "group"; id: string };

/** A sticker; the "you" ones carry the sender's map avatar as it was when sent. */
/** A built-in sticker (stickers.ts), or "custom": a picture of your own, carried in the message's thumb. */
export type ChatSticker = { id: string; icon: string; color: string };
/** A custom sticker's picture: PNG (cut-outs stay cut out), WebP or JPEG, up to about 150 KB. */
const STICKER_IMAGE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;

/**
 * A video or a file sent in a chat. The phone shrinks a video (720p MP4) and
 * packs a file with gzip when that saves room (gz), then uploads it straight
 * to R2; `bytes` is what's stored, `size` the file as it was picked.
 */
export type ChatMedia = { name: string; type: string; size: number; bytes: number; seconds?: number; w?: number; h?: number; gz?: boolean };

/** Most a video or a file can be once shrunk or packed. */
export const MEDIA_LIMIT = { video: 100 * 1024 * 1024, file: 50 * 1024 * 1024 } as const;
export const MEDIA_REF = { video: /^video\/[0-9a-f-]{36}\.(mp4|webm)$/, file: /^file\/[0-9a-f-]{36}\.[a-z0-9]{1,10}$/ } as const;
/** Files nobody should be handed in a chat. */
const RISKY_EXT = new Set(["exe", "apk", "bat", "cmd", "com", "msi", "scr", "vbs", "ps1", "jar", "dll", "sh", "app", "dmg"]);

function extOf(name: string) {
  const m = /\.([a-z0-9]{1,10})$/i.exec(name.trim());
  return m ? m[1]!.toLowerCase() : "";
}

function cleanMedia(kind: "video" | "file", value: unknown): ChatMedia {
  const row = (value ?? {}) as Record<string, unknown>;
  const name = [...String(row.name ?? "")].filter((c) => c.charCodeAt(0) >= 32 && c !== "/" && c !== "\\").join("").trim().slice(0, 120) || (kind === "video" ? "Video" : "File");
  if (kind === "file" && RISKY_EXT.has(extOf(name))) throw new Error("That kind of file can't be sent.");
  const num = (v: unknown, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(max, Math.round(n)) : undefined;
  };
  return {
    name,
    type: String(row.type ?? "").slice(0, 100).replace(/[^\w.+/;=-]/g, "") || "application/octet-stream",
    size: num(row.size, 4e9) ?? 0,
    bytes: 0,
    ...(kind === "video" ? { seconds: num(row.seconds, 3600), w: num(row.w, 8000), h: num(row.h, 8000) } : { gz: row.gz === true }),
  };
}

function readMedia(body: string): ChatMedia | null {
  try {
    const row = JSON.parse(body) as ChatMedia;
    return row && typeof row.name === "string" ? row : null;
  } catch {
    return null;
  }
}

/** What an app from before videos and files shows instead. */
function mediaFallback(kind: string, body: string) {
  const media = readMedia(body);
  return kind === "video" ? "🎥 Sent a video (update the app to watch it)" : `📎 ${media?.name ?? "A file"} (update the app to open it)`;
}

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;
const GROUP_RE = /^cg-[a-z0-9]{6,24}$/;
const ID_RE = /^m-[a-z0-9]{6,24}$/;
const PLACE_RE = /^[\w:._ -]{1,140}$/;
const JPEG = /^data:image\/jpeg;base64,/;
/** What an encrypted chat locks (e2e.ts). */
const SEALABLE: string[] = ["text", "photo", "voice", "video", "file"];
/** A locked message's body: {"e":1,"s":sender key,"r":recipient key,"d":…}. */
export const SEALED_BODY = /^\{"e":1,"s":"[0-9a-f]{16}","r":"[0-9a-f]{16}","d":"[A-Za-z0-9+/=]+"\}$/;
/** A locked preview, photo or voice note: bytes nobody but the two phones can read. */
export const SEALED_FILE = /^data:application\/octet-stream;base64,[A-Za-z0-9+/=]+$/;
const AUDIO = /^data:audio\/[a-z0-9.+-]+(?:;[^,]*)?;base64,/i;
const PHOTO_LINK = /^https?:\/\/(?:photos\.app\.goo\.gl|photos\.google\.com|goo\.gl\/photos)\/[^\s]+$/i;

export function parseThread(value: unknown): Thread {
  const row = (value ?? {}) as Record<string, unknown>;
  const id = String(row.id ?? "");
  if (row.kind === "group") {
    if (!GROUP_RE.test(id)) throw new Error("Unknown chat");
    return { kind: "group", id };
  }
  if (!USER_RE.test(id)) throw new Error("Unknown friend");
  return { kind: "friend", id };
}

function parseMessageId(value: unknown) {
  const id = String(value ?? "");
  if (!ID_RE.test(id)) throw new Error("Unknown message");
  return id;
}

function jpeg(value: unknown, max: number, label: string) {
  const text = String(value ?? "");
  if (!JPEG.test(text) || text.length > max) throw new Error(label);
  return text;
}

const num = (value: unknown, limit: number) => {
  const n = value == null || value === "" ? NaN : Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

function toMs(value: unknown) {
  const t = value instanceof Date ? value.getTime() : new Date(String(value)).getTime();
  return Number.isFinite(t) ? t : Date.now();
}

export const readKey = (thread: Thread) => (thread.kind === "group" ? `g:${thread.id}` : thread.id);

/** The time through which everyone else in the chat has opened it. 0 if someone hasn't. */
async function readThroughAt(sql: Sql, me: string, thread: Thread) {
  if (thread.kind === "friend") {
    const rows = await sql<{ read_at: unknown }>`
      select read_at from message_reads where user_id = ${thread.id} and thread = ${me}
    `;
    return rows[0] ? toMs(rows[0].read_at) : 0;
  }
  const members = await sql<{ user_id: string }>`
    select user_id from chat_group_members where group_id = ${thread.id} and user_id <> ${me}
  `;
  if (!members.length) return 0;
  const reads = await sql<{ user_id: string; read_at: unknown }>`
    select user_id, read_at from message_reads where thread = ${readKey(thread)} and user_id <> ${me}
  `;
  const at = new Map(reads.map((row) => [row.user_id, toMs(row.read_at)]));
  if (!members.every((member) => at.has(member.user_id))) return 0;
  return Math.min(...members.map((member) => at.get(member.user_id) ?? 0));
}

/** Throws unless you may read and write this conversation. */
export async function openThread(userId: string, thread: Thread): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows =
    thread.kind === "group"
      ? await sql<{ ok: boolean }>`select true as ok from chat_group_members where group_id = ${thread.id} and user_id = ${userId}`
      : await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${userId} and friend_id = ${thread.id}`;
  if (!rows[0]?.ok) throw new Error(thread.kind === "group" ? "You're not in that chat." : "You can only message a friend.");
  return sql;
}

/**
 * For reading only: a chat you're in, or an old one with someone who isn't your friend any more
 * (`past`): the messages stay for you both, with nothing new going either way. openThread stays
 * strict for anything that writes.
 */
export async function readThread(userId: string, thread: Thread): Promise<{ sql: Sql; past: boolean }> {
  if (thread.kind === "group") return { sql: await openThread(userId, thread), past: false };
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{ friend: boolean; talked: boolean }>`
    select exists (select 1 from friendships where user_id = ${userId} and friend_id = ${thread.id}) as friend,
      exists (select 1 from messages where (from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId})) as talked
  `;
  if (rows[0]?.friend) return { sql, past: false };
  if (!rows[0]?.talked) throw new Error("You can only message a friend.");
  return { sql, past: true };
}

/** The people this person has blocked. */
export async function blockedBy(sql: Sql, me: string): Promise<Set<string>> {
  return new Set((await sql<{ id: string }>`select blocked_id as id from blocks where user_id = ${me}`).map((row) => row.id));
}

export async function namesFor(sql: Sql, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await sql<{ id: string; name: string }>`
    select u.id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'Friend') as name
    from "user" u left join profiles p on p.user_id = u.id
    where u.id = any(${ids}::text[])
  `;
  return new Map(rows.map((row) => [row.id, row.name]));
}

const KINDS = ["link", "photo", "place", "trip", "trail", "here", "day", "voice", "board", "poll", "where", "sticker", "video", "file", "ai"] as const;
function kindOf(value: unknown): ChatMessage["kind"] {
  return (KINDS as readonly unknown[]).includes(value) ? (value as ChatMessage["kind"]) : "text";
}

function fin(value: unknown, max: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
}

/** A trip recap from a phone, checked and trimmed to sensible sizes. */
function cleanTripCard(value: unknown): TripCard {
  const row = (value ?? {}) as Record<string, unknown>;
  const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
  const coord = (v: unknown): [number, number] | null => {
    if (!Array.isArray(v)) return null;
    const lon = Number(v[0]);
    const lat = Number(v[1]);
    return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90
      ? [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4]
      : null;
  };
  let budget = 500;
  const lines: [number, number][][] = [];
  for (const line of Array.isArray(row.lines) ? row.lines.slice(0, 40) : []) {
    if (!Array.isArray(line) || budget <= 0) continue;
    const pts = line.slice(0, budget).map(coord).filter((p): p is [number, number] => !!p);
    budget -= pts.length;
    if (pts.length > 1) lines.push(pts);
  }
  const dots = (Array.isArray(row.dots) ? row.dots.slice(0, 200) : [])
    .map((d) => {
      const c = coord(d);
      return c ? ([c[0], c[1], Array.isArray(d) && d[2] ? 1 : 0] as [number, number, number]) : null;
    })
    .filter((d): d is [number, number, number] => !!d);
  const name = String(row.name ?? "").trim().slice(0, 80);
  if (!name) throw new Error("Missing trip");
  return {
    name,
    from: day(row.from),
    to: day(row.to),
    miles: Math.round(fin(row.miles, 50000) * 10) / 10,
    places: Math.round(fin(row.places, 100000)),
    fresh: Math.round(fin(row.fresh, 100000)),
    states: (Array.isArray(row.states) ? row.states : []).map((s) => String(s).toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s)).slice(0, 60),
    counties: Math.round(fin(row.counties, 4000)),
    points: Math.round(fin(row.points, 10000000)),
    lines,
    dots,
  };
}

function readTrip(body: string): TripCard | null {
  try {
    return cleanTripCard(JSON.parse(body));
  } catch {
    return null;
  }
}

function readPlace(body: string): ChatPlace | null {
  try {
    const row = JSON.parse(body) as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.name !== "string") return null;
    return {
      id: row.id,
      name: row.name,
      category: String(row.category ?? ""),
      state: String(row.state ?? ""),
      lat: num(row.lat, 90),
      lon: num(row.lon, 180),
      points: Number(row.points) || 0,
      visitedOn: typeof row.visitedOn === "string" ? row.visitedOn : null,
      // Cards sent before this was recorded: a visit date meant they'd been there.
      visited: typeof row.visited === "boolean" ? row.visited : typeof row.visitedOn === "string",
    };
  } catch {
    return null;
  }
}

type Row = {
  id: string;
  from_id: string;
  kind: string;
  body: string;
  thumb: string | null;
  lat: number | null;
  lon: number | null;
  taken_at: number | null;
  reply_to: string | null;
  created_at: unknown;
  album?: string | null;
  enc?: boolean;
  /** Brought in from a Signal backup by this person (importToThread). */
  imported_by?: string | null;
};

const MARKS = ["up", "heart", "cry", "pin", "wave", "been", "car"] as const;
type Mark = (typeof MARKS)[number];

/** A locked message's body (e2e.ts): nothing here can read it. */
const isSealedBody = (body: string) => body.startsWith('{"e":1,"s":');

function quoteOf(kind: ChatMessage["kind"], body: string) {
  if (isSealedBody(body)) return kind === "sticker" ? "Sticker" : kind === "photo" ? "Encrypted photo" : kind === "voice" ? "Encrypted voice note" : kind === "video" ? "Encrypted video" : kind === "file" ? "Encrypted file" : "Encrypted message";
  if (kind === "photo") return shownText(body).trim().slice(0, 80) || "Photo";
  if (kind === "voice") return "Voice note";
  if (kind === "video") return "Video";
  if (kind === "file") return readMedia(body)?.name || "A file";
  if (kind === "link") return "Google Photos";
  if (kind === "place") return readPlace(body)?.name || "A place";
  if (kind === "trip") return readTrip(body)?.name || "A trip";
  if (kind === "trail") return readTrail(body)?.name || "A trail";
  if (kind === "here") return readHere(body)?.label || "I'm here";
  if (kind === "day") return readDay(body)?.day || "A day";
  if (kind === "board") return readBoard(body)?.title || "A board";
  if (kind === "poll") return readPollCard(body)?.q || "A poll";
  if (kind === "where") return "Where am I?";
  if (kind === "ai") return readAi(body) ? `AI: ${readAi(body)!.q}` : "An AI answer";
  if (kind === "sticker") return stickerText(readSticker(body)?.id ?? "");
  return (body || "").slice(0, 80);
}

function readTrail(body: string): ChatTrail | null {
  try {
    const row = JSON.parse(body) as ChatTrail;
    if (!row || typeof row.name !== "string" || !Array.isArray(row.lines)) return null;
    return row;
  } catch {
    return null;
  }
}

function readHere(body: string): ChatHere | null {
  try {
    const row = JSON.parse(body) as ChatHere;
    if (!row || typeof row.label !== "string" || !Number.isFinite(row.lat) || !Number.isFinite(row.lon)) return null;
    return row;
  } catch {
    return null;
  }
}

function readAi(body: string): ChatAi | null {
  try {
    const row = JSON.parse(body) as ChatAi;
    if (!row || typeof row.q !== "string" || typeof row.a !== "string") return null;
    return { q: row.q, a: row.a, s: Array.isArray(row.s) ? row.s.filter((x) => x && typeof x.url === "string" && /^https?:\/\//.test(x.url)).slice(0, 5) : [] };
  } catch {
    return null;
  }
}

function readBoard(body: string): BoardCard | null {
  try {
    const row = JSON.parse(body) as BoardCard;
    if (!row || typeof row.id !== "string" || typeof row.title !== "string") return null;
    const kind = ALL_KINDS.find((k) => k === row.kind) ?? "todo";
    return { id: row.id, title: row.title, kind };
  } catch {
    return null;
  }
}

function cleanPoll(value: unknown): { q: string; options: string[] } {
  const row = (value ?? {}) as Record<string, unknown>;
  const q = String(row.q ?? "").trim().slice(0, 140);
  const seen = new Set<string>();
  const options = (Array.isArray(row.options) ? row.options : [])
    .map((option) => String(option ?? "").trim().slice(0, 60))
    .filter((option) => option && !seen.has(option.toLowerCase()) && seen.add(option.toLowerCase()))
    .slice(0, 6);
  if (!q) throw new Error("Ask a question first.");
  if (options.length < 2) throw new Error("Give at least two choices.");
  return { q, options };
}

function readPollCard(body: string): { q: string; options: string[] } | null {
  try {
    return cleanPoll(JSON.parse(body));
  } catch {
    return null;
  }
}

function readDay(body: string): ChatDay | null {
  try {
    const row = JSON.parse(body) as ChatDay;
    if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)) return null;
    return row;
  } catch {
    return null;
  }
}

function cleanHere(value: unknown): ChatHere {
  const row = (value ?? {}) as Record<string, unknown>;
  const lat = num(row.lat, 90);
  const lon = num(row.lon, 180);
  if (lat == null || lon == null) throw new Error("No location");
  const placeId = typeof row.placeId === "string" && PLACE_RE.test(row.placeId) ? row.placeId : null;
  const state = String(row.state ?? "").toUpperCase();
  return {
    label: String(row.label ?? "").trim().slice(0, 80) || "Here",
    lat,
    lon,
    state: /^[A-Z]{2}$/.test(state) ? state : "",
    placeId,
  };
}

type WhereSpot = NonNullable<ChatWhere["spot"]>;

function cleanWhere(value: unknown): WhereSpot {
  const here = cleanHere(value);
  if (!here.state) throw new Error("Can't tell which state you're in.");
  // To about a tenth of a mile: close enough to score, not your doorstep.
  return { label: here.label, state: here.state, lat: Math.round(here.lat * 1000) / 1000, lon: Math.round(here.lon * 1000) / 1000 };
}

function readWhere(body: string): WhereSpot | null {
  try {
    const row = JSON.parse(body) as WhereSpot;
    if (!row || typeof row.label !== "string" || !/^[A-Z]{2}$/.test(row.state) || !Number.isFinite(row.lat) || !Number.isFinite(row.lon)) return null;
    return row;
  } catch {
    return null;
  }
}

function milesApart(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function cleanDay(value: unknown): ChatDay {
  const row = (value ?? {}) as Record<string, unknown>;
  const day = String(row.day ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Unknown day");
  const places = (Array.isArray(row.places) ? row.places : []).slice(0, 40).flatMap((item) => {
    const place = item as Record<string, unknown>;
    const id = String(place.id ?? "");
    const state = String(place.state ?? "").toUpperCase();
    if (!PLACE_RE.test(id) || !/^[A-Z]{2}$/.test(state)) return [];
    return [{ id, name: String(place.name ?? "").trim().slice(0, 80) || "A place", state, lat: num(place.lat, 90), lon: num(place.lon, 180) }];
  });
  const stops = (Array.isArray(row.stops) ? row.stops : []).slice(0, 24).flatMap((item) => {
    const stop = item as Record<string, unknown>;
    const lat = num(stop.lat, 90);
    const lon = num(stop.lon, 180);
    if (lat == null || lon == null) return [];
    return [{ label: String(stop.label ?? "").trim().slice(0, 80) || "A stop", lat, lon }];
  });
  let trail: ChatTrail | null = null;
  if (row.trail && typeof row.trail === "object") {
    const card = row.trail as Record<string, unknown>;
    try {
      trail = trailCard(String(card.name ?? "This day"), card.points, day);
    } catch {
      trail = null;
    }
  }
  if (!places.length && !stops.length && !trail) throw new Error("Nothing from that day to send.");
  return { day, places, stops, trail };
}

/** One page of a conversation, newest first: the latest messages, or (with `before`) the ones before that message. */
export const PAGE_SIZE = 100;
/**
 * Shared in this chat: only these kinds (and, with `links`, texts with a web address in them),
 * from the whole conversation, a page at a time. Encrypted texts can't be looked in; they're left out.
 */
export type SharedOnly = { kinds: string[]; links: boolean; q?: string };
const SHARED_TABS: Record<string, SharedOnly> = {
  all: { kinds: ["photo", "video", "file", "link", "place", "here", "trail", "day", "trip", "board", "poll", "where", "voice"], links: true },
  photos: { kinds: ["photo", "video"], links: false },
  files: { kinds: ["file"], links: false },
  links: { kinds: ["link"], links: true },
  places: { kinds: ["place", "here"], links: false },
  trails: { kinds: ["trail", "day"], links: false },
  trips: { kinds: ["trip"], links: false },
  // Search this chat: every message, plain texts too.
  messages: { kinds: ["text", "photo", "video", "file", "link", "place", "here", "trail", "day", "trip", "board", "poll", "voice"], links: false },
};
/**
 * A page of the chat, newest first. `skip`: messages whose preview the phone already has: the
 * database leaves those previews out (they're most of the bytes, and a chat checks every few seconds).
 */
async function listRows(sql: Sql, userId: string, thread: Thread, before: string | null, only: SharedOnly | null = null, skip: string[] = []): Promise<Row[]> {
  if (only) return listShared(sql, userId, thread, before, only);
  if (thread.kind === "group") {
    const anchor = before ? (await sql<{ created_at: unknown }>`select created_at from group_messages where id = ${before} and group_id = ${thread.id}`)[0] : null;
    if (before && !anchor) return [];
    return anchor
      ? sql<Row>`
          select id, from_id, kind, body, case when id = any(${skip}::text[]) then '' else thumb end as thumb, lat, lon, taken_at, reply_to, created_at, album, false as enc, imported_by
          from group_messages m
          where group_id = ${thread.id}
            and (created_at < ${anchor.created_at} or (created_at = ${anchor.created_at} and id < ${before}))
            and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
          order by created_at desc, id desc
          limit ${PAGE_SIZE}
        `
      : sql<Row>`
          select id, from_id, kind, body, case when id = any(${skip}::text[]) then '' else thumb end as thumb, lat, lon, taken_at, reply_to, created_at, album, false as enc, imported_by
          from group_messages m
          where group_id = ${thread.id}
            and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
          order by created_at desc, id desc
          limit ${PAGE_SIZE}
        `;
  }
  const anchor = before
    ? (
        await sql<{ created_at: unknown }>`
          select created_at from messages
          where id = ${before} and ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
        `
      )[0]
    : null;
  if (before && !anchor) return [];
  return anchor
    ? sql<Row>`
        select id, from_id, kind, body, case when id = any(${skip}::text[]) then '' else thumb end as thumb, lat, lon, taken_at, reply_to, created_at, album, enc, imported_by
        from messages m
        where ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
          and (created_at < ${anchor.created_at} or (created_at = ${anchor.created_at} and id < ${before}))
          and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
        order by created_at desc, id desc
        limit ${PAGE_SIZE}
      `
    : sql<Row>`
        select id, from_id, kind, body, case when id = any(${skip}::text[]) then '' else thumb end as thumb, lat, lon, taken_at, reply_to, created_at, album, enc, imported_by
        from messages m
        where ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
          and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
        order by created_at desc, id desc
        limit ${PAGE_SIZE}
      `;
}

/** From a message on (it included), oldest first, `limit` of them: the stretch after it, for going to it. */
async function listFrom(sql: Sql, userId: string, thread: Thread, from: string, limit = 80): Promise<Row[]> {
  if (thread.kind === "group") {
    const anchor = (await sql<{ created_at: unknown }>`select created_at from group_messages where id = ${from} and group_id = ${thread.id}`)[0];
    if (!anchor) return [];
    return sql<Row>`
      select id, from_id, kind, body, thumb, lat, lon, taken_at, reply_to, created_at, album, false as enc, imported_by
      from group_messages m
      where group_id = ${thread.id}
        and (created_at > ${anchor.created_at} or (created_at = ${anchor.created_at} and id >= ${from}))
        and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
      order by created_at, id
      limit ${limit}
    `;
  }
  const anchor = (
    await sql<{ created_at: unknown }>`
      select created_at from messages
      where id = ${from} and ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
    `
  )[0];
  if (!anchor) return [];
  return sql<Row>`
    select id, from_id, kind, body, thumb, lat, lon, taken_at, reply_to, created_at, album, enc, imported_by
    from messages m
    where ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
      and (created_at > ${anchor.created_at} or (created_at = ${anchor.created_at} and id >= ${from}))
      and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
    order by created_at, id
    limit ${limit}
  `;
}

async function listShared(sql: Sql, userId: string, thread: Thread, before: string | null, only: SharedOnly): Promise<Row[]> {
  const { kinds, links } = only;
  // Searching: words anywhere in it (a caption, a link, a file's or a place's name). % and _ taken as themselves.
  const like = only.q ? `%${only.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  if (thread.kind === "group") {
    const anchor = before ? (await sql<{ created_at: unknown }>`select created_at from group_messages where id = ${before} and group_id = ${thread.id}`)[0] : null;
    if (before && !anchor) return [];
    return sql<Row>`
      select id, from_id, kind, body, thumb, lat, lon, taken_at, reply_to, created_at, album, false as enc, imported_by
      from group_messages m
      where group_id = ${thread.id}
        and (kind = any(${kinds}::text[]) or (${links} and kind = 'text' and body ~* 'https?://'))
        and (${!like} or body ilike ${like})
        and (${!anchor} or created_at < ${anchor?.created_at ?? null} or (created_at = ${anchor?.created_at ?? null} and id < ${before}))
        and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
      order by created_at desc, id desc
      limit ${PAGE_SIZE}
    `;
  }
  const anchor = before
    ? (
        await sql<{ created_at: unknown }>`
          select created_at from messages
          where id = ${before} and ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
        `
      )[0]
    : null;
  if (before && !anchor) return [];
  return sql<Row>`
    select id, from_id, kind, body, thumb, lat, lon, taken_at, reply_to, created_at, album, enc, imported_by
    from messages m
    where ((from_id = ${userId} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${userId}))
      and (kind = any(${kinds}::text[]) or (${links} and kind = 'text' and not enc and body ~* 'https?://'))
      and (${!like} or (not enc and body ilike ${like}))
      and (${!anchor} or created_at < ${anchor?.created_at ?? null} or (created_at = ${anchor?.created_at ?? null} and id < ${before}))
      and not exists (select 1 from message_hidden h where h.user_id = ${userId} and h.message_id = m.id)
    order by created_at desc, id desc
    limit ${PAGE_SIZE}
  `;
}

/** The conversation, oldest first. Opening it marks it read. */
export const listThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { thread?: unknown; have?: unknown; media?: unknown; before?: unknown; only?: unknown; q?: unknown; around?: unknown };
    // Photo messages whose preview the phone already has: their preview isn't sent again,
    // so checking for new messages every few seconds stays small.
    const have = Array.isArray(row.have) ? row.have.filter((id): id is string => typeof id === "string").slice(0, 500) : [];
    // An app that shows videos and files says so; older ones get a line of text for those.
    // Older messages: the page before this one (scrolling back, or saving the whole chat on the phone).
    const before = row.before == null ? null : parseMessageId(row.before);
    // Shared in this chat: one kind of thing, from the whole conversation.
    const tab = typeof row.only === "string" ? (SHARED_TABS[row.only] ?? null) : null;
    const q = typeof (row as { q?: unknown }).q === "string" ? (row as { q: string }).q.trim().slice(0, 80) : "";
    const only = tab ? { ...tab, ...(q ? { q } : {}) } : null;
    // Going to a message far back: the stretch around it (it, what came before, and after).
    const aroundRaw = (row as { around?: unknown }).around;
    const around = typeof aroundRaw === "string" && /^[A-Za-z0-9_.:-]{1,80}$/.test(aroundRaw) ? aroundRaw : null;
    return { thread: parseThread(row.thread), have: new Set(have), media: row.media === true, before, only, around };
  })
  .handler(async ({ context, data: { thread, have, media, before, only, around } }): Promise<ChatMessage[]> => {
    const { sql, past } = await readThread(context.userId, thread);
    const blocked = thread.kind === "group" ? await blockedBy(sql, context.userId) : new Set<string>();
    const rows = around
      ? [...(await listFrom(sql, context.userId, thread, around)).reverse(), ...(await listRows(sql, context.userId, thread, around))].reverse()
      : (await listRows(sql, context.userId, thread, before, only, [...have])).reverse();
    const names = await namesFor(sql, [...new Set(rows.flatMap((row) => (row.imported_by ? [row.from_id, row.imported_by] : [row.from_id])))]);
    // Where you'd read up to before this look: what came in after it is new to you. (Opening a chat
    // checks a few times in a row, so a read under 20 seconds old doesn't count as having seen it.)
    // An old chat with someone who's not a friend now: reading it leaves no trace.
    const reads = past
      ? []
      : await sql<{ seen_before: unknown }>`
      insert into message_reads (user_id, thread, read_at, seen_before) values (${context.userId}, ${readKey(thread)}, now(), to_timestamp(0))
      on conflict (user_id, thread) do update set
        seen_before = case when message_reads.read_at < now() - interval '20 seconds' then message_reads.read_at else coalesce(message_reads.seen_before, message_reads.read_at) end,
        read_at = now()
      returning seen_before
    `;
    const readBefore = past ? Date.now() : reads[0]?.seen_before ? toMs(reads[0].seen_before) : 0;
    const readThrough = past ? 0 : await readThroughAt(sql, context.userId, thread);
    // Previews kept on R2: fetched here and sent as the picture itself, unless the phone has it.
    // (Not a link: the phone would have to fetch it from R2 itself, which a locked one, to be
    // opened, can't do without R2 allowing it, and a kept chat would hold links that go stale.)
    const thumbLinks = new Map<string, string>();
    const onR2 = rows.filter((row) => row.thumb?.startsWith("r2:") && !have.has(row.id));
    if (onR2.length) {
      const { serveFile } = await import("@/lib/files.server");
      for (let i = 0; i < onR2.length; i += 12) {
        await Promise.all(
          onR2.slice(i, i + 12).map(async (row) => {
            // A hiccup fetching one shouldn't leave the photo with no picture: once more before giving up.
            const fetchThumb = () => serveFile(row.thumb!, false) as Promise<string>;
            const got = await fetchThumb().catch(() => fetchThumb()).catch(() => "");
            thumbLinks.set(row.id, got);
          }),
        );
      }
    }
    const ids = rows.map((row) => row.id);
    const reactionRows = ids.length
      ? await sql<{ message_id: string; user_id: string; mark: string }>`
          select message_id, user_id, mark from message_reactions where message_id = any(${ids}::text[])
        `
      : [];
    const pollIds = rows.filter((row) => row.kind === "poll").map((row) => row.id);
    const voteRows = pollIds.length
      ? await sql<{ message_id: string; user_id: string; choice: number }>`
          select message_id, user_id, choice from poll_votes where message_id = any(${pollIds}::text[]) order by voted_at
        `
      : [];
    const whereIds = rows.filter((row) => row.kind === "where").map((row) => row.id);
    const guessRows = whereIds.length
      ? await sql<{ message_id: string; user_id: string; state: string; miles: number }>`
          select message_id, user_id, state, miles from where_guesses where message_id = any(${whereIds}::text[]) order by miles, guessed_at
        `
      : [];
    const guesserNames = guessRows.length ? await namesFor(sql, [...new Set(guessRows.map((row) => row.user_id))]) : new Map<string, string>();
    const whereOf = (row: Row): ChatWhere | null => {
      const spot = readWhere(row.body);
      if (!spot) return null;
      const all = guessRows.filter((g) => g.message_id === row.id);
      const mineRow = all.find((g) => g.user_id === context.userId);
      const open = row.from_id === context.userId || !!mineRow;
      return {
        spot: open ? spot : null,
        mine: mineRow ? { state: mineRow.state, miles: mineRow.miles } : null,
        // Others' guesses only once you've had yours (or it's your spot).
        guesses: open ? all.map((g) => ({ name: g.user_id === context.userId ? "You" : guesserNames.get(g.user_id) ?? "Friend", state: g.state, miles: g.miles })) : [],
      };
    };
    const voterNames = voteRows.length ? await namesFor(sql, [...new Set(voteRows.map((row) => row.user_id))]) : new Map<string, string>();
    const pollOf = (row: Row): ChatPoll | null => {
      const card = readPollCard(row.body);
      if (!card) return null;
      const votes = card.options.map(() => 0);
      const voters: string[][] = card.options.map(() => []);
      let mine = -1;
      for (const vote of voteRows) {
        if (vote.message_id !== row.id || vote.choice < 0 || vote.choice >= card.options.length) continue;
        votes[vote.choice] += 1;
        voters[vote.choice].push(vote.user_id === context.userId ? "You" : voterNames.get(vote.user_id) ?? "Friend");
        if (vote.user_id === context.userId) mine = vote.choice;
      }
      return { ...card, votes, voters, mine };
    };
    // Boards in the chat: when each last changed (a move, a tick, an edit), so the chat can bring a
    // board that's changed since it was sent down to the bottom.
    const boardIds = [...new Set(rows.filter((row) => row.kind === "board").map((row) => readBoard(row.body)?.id).filter((id): id is string => Boolean(id)))];
    const boardTimes = new Map(
      (boardIds.length
        ? await sql<{ id: string; at: number }>`select id, (extract(epoch from updated_at) * 1000)::float8 as at from boards where id = any(${boardIds}::text[])`.catch(() => [])
        : []
      ).map((b) => [b.id, Number(b.at)]),
    );
    const textIds = rows.filter((row) => row.kind === "text").map((row) => row.id);
    const editedRows = textIds.length
      ? thread.kind === "group"
        ? await sql<{ id: string }>`select id from group_messages where id = any(${textIds}::text[]) and edited_at is not null`
        : await sql<{ id: string }>`select id from messages where id = any(${textIds}::text[]) and edited_at is not null`
      : [];
    const editedIds = new Set(editedRows.map((row) => row.id));
    const pinRows = await sql<{ message_id: string }>`
      select message_id from thread_pins where thread = ${readKey(thread)}
    `;
    const pinId = pinRows[0]?.message_id ?? "";
    const byId = new Map(rows.map((row) => [row.id, row]));
    return rows.map((row) => {
      const raw = kindOf(row.kind);
      const isMedia = raw === "video" || raw === "file";
      const kind = isMedia && !media ? "text" : raw;
      if (isMedia && !media) row = { ...row, body: mediaFallback(raw, row.body), thumb: null };
      const at = toMs(row.created_at);
      const marks = reactionRows.filter((item) => item.message_id === row.id);
      const reactions = emptyReactions();
      for (const mark of marks) {
        if (MARKS.includes(mark.mark as Mark)) {
          const key = mark.mark as Mark;
          reactions[key] += 1;
          if (mark.user_id === context.userId) reactions.mine.push(key);
        } else if (isEmoji(mark.mark)) {
          const more = (reactions.more ??= {});
          more[mark.mark] = (more[mark.mark] ?? 0) + 1;
          if (mark.user_id === context.userId) reactions.mine.push(mark.mark);
        }
      }
      const source = row.reply_to ? byId.get(row.reply_to) : undefined;
      const reply: ChatReply | null = row.reply_to
        ? {
            id: row.reply_to,
            name: source ? names.get(source.from_id) ?? "Friend" : "",
            text: source ? (source.enc ? "Encrypted message" : quoteOf(kindOf(source.kind), source.body)) : "Earlier message",
            ...(source?.enc && isSealedBody(source.body) ? { sealed: source.body, kind: source.kind } : {}),
          }
        : null;
      return {
        id: row.id,
        fromId: row.from_id,
        fromName: names.get(row.from_id) ?? "Friend",
        ...(blocked.has(row.from_id) ? { blocked: true as const } : {}),
        kind,
        body: row.enc ? row.body || "" : kind === "place" || kind === "trip" || kind === "trail" || kind === "here" || kind === "day" || kind === "board" || kind === "poll" || kind === "where" || kind === "sticker" || kind === "video" || kind === "file" || kind === "ai" ? "" : row.body || "",
        sealed: Boolean(row.enc),
        thumb: have.has(row.id) ? "" : thumbLinks.get(row.id) ?? row.thumb ?? "",
        at,
        lat: row.lat ?? null,
        lon: row.lon ?? null,
        takenAt: row.taken_at ?? null,
        album: kind === "photo" ? (row.album ?? null) : null,
        place: kind === "place" ? readPlace(row.body) : null,
        trip: kind === "trip" ? readTrip(row.body) : null,
        trail: kind === "trail" ? readTrail(row.body) : null,
        here: kind === "here" ? readHere(row.body) : null,
        day: kind === "day" ? readDay(row.body) : null,
        board: kind === "board" ? (() => {
          const b = readBoard(row.body);
          return b ? { ...b, ...(boardTimes.has(b.id) ? { updatedAt: boardTimes.get(b.id) } : {}) } : null;
        })() : null,
        poll: kind === "poll" ? pollOf(row) : null,
        where: kind === "where" ? whereOf(row) : null,
        ai: kind === "ai" ? readAi(row.body) : null,
        sticker: kind === "sticker" ? readSticker(row.body) : null,
        media: (kind === "video" || kind === "file") && !row.enc ? readMedia(row.body) : null,
        reply,
        reactions,
        pinned: row.id === pinId,
        edited: editedIds.has(row.id),
        imported: row.imported_by ? { byId: row.imported_by, by: row.imported_by === context.userId ? "you" : names.get(row.imported_by) ?? "Friend" } : null,
        read: !row.imported_by && row.from_id === context.userId && readThrough > 0 && at <= readThrough,
        readAt: !row.imported_by && row.from_id === context.userId && readThrough > 0 && at <= readThrough ? readThrough : null,
        ...(row.from_id !== context.userId && at > readBefore ? { fresh: true } : {}),
      };
    });
  });

function parseSend(input: unknown) {
  if (!input || typeof input !== "object") throw new Error("Missing message");
  const row = input as Record<string, unknown>;
  // Older app builds send a friendId instead of a thread.
  const thread = parseThread(row.thread ?? { kind: "friend", id: row.friendId });
  const id = parseMessageId(row.id);
  const kind = kindOf(row.kind);
  const base = {
    thread,
    id,
    kind,
    // Ink drawn on the chat: no notification (it shows when they look).
    quiet: row.quiet === true,
    body: "",
    thumb: "",
    image: "",
    /** A video's or file's key in R2 (uploaded by the phone, see startUpload). */
    ref: "",
    lat: null as number | null,
    lon: null as number | null,
    takenAt: null as number | null,
    replyTo: row.replyTo ? parseMessageId(row.replyTo) : "",
    album: "",
    enc: false,
  };
  // End-to-end encrypted (e2e.ts): what's locked can't be checked here, only its shape and size.
  if (row.enc === true) {
    if (thread.kind !== "friend") throw new Error("Only chats between two people can be encrypted.");
    // A custom sticker's picture is locked like a photo's preview.
    if (!SEALABLE.includes(kind) && kind !== "sticker") throw new Error("That can't be sent encrypted.");
    const body = String(row.body ?? "");
    if (!SEALED_BODY.test(body) || body.length > 20000) throw new Error("That encrypted message isn't right.");
    const blob = (v: unknown, max: number) => {
      const t = String(v ?? "");
      if (!t) return "";
      if (!SEALED_FILE.test(t) || t.length > max) throw new Error("That encrypted message is too big.");
      return t;
    };
    const album = String(row.album ?? "");
    const ref = String(row.ref ?? "");
    if ((kind === "video" || kind === "file") && !MEDIA_REF[kind].test(ref)) throw new Error("That upload isn't right. Try again.");
    return {
      ...base,
      enc: true,
      body,
      thumb: kind === "photo" || kind === "video" || kind === "sticker" ? blob(row.thumb, kind === "sticker" ? 240000 : 170000) : "",
      image: kind === "photo" ? blob(row.image, 960000) : kind === "voice" ? blob(row.image, 560000) : "",
      ref: kind === "video" || kind === "file" ? ref : "",
      album: kind === "photo" && /^al-[a-z0-9]{6,32}$/.test(album) ? album : "",
    };
  }
  if (kind === "photo") {
    const taken = num(row.takenAt, 1e13);
    const album = String(row.album ?? "");
    return {
      ...base,
      album: /^al-[a-z0-9]{6,32}$/.test(album) ? album : "",
      thumb: jpeg(row.thumb, 120000, "That thumbnail is too large"),
      image: jpeg(row.image, 700000, "Use a smaller photo"),
      lat: num(row.lat, 90),
      lon: num(row.lon, 180),
      takenAt: taken && taken > 0 ? Math.round(taken) : null,
      body: photoCaption(row.body),
    };
  }
  if (kind === "video" || kind === "file") {
    const ref = String(row.ref ?? "");
    if (!MEDIA_REF[kind].test(ref)) throw new Error("That upload isn't right. Try again.");
    return {
      ...base,
      ref,
      thumb: kind === "video" && row.thumb ? jpeg(row.thumb, 120000, "That preview is too large") : "",
      body: JSON.stringify(cleanMedia(kind, row.media)),
    };
  }
  if (kind === "voice") {
    const audio = String(row.image ?? "");
    if (!AUDIO.test(audio) || audio.length > 400000) throw new Error("That voice note is too long.");
    const seconds = Math.max(1, Math.min(30, Math.round(Number(row.body) || 0)));
    return { ...base, image: audio, body: String(seconds) };
  }
  if (kind === "trip") {
    return { ...base, body: JSON.stringify(cleanTripCard(row.trip)) };
  }
  if (kind === "trail") {
    const card = (row.trail ?? {}) as Record<string, unknown>;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(card.day ?? "")) ? String(card.day) : null;
    return { ...base, body: JSON.stringify(trailCard(String(card.name ?? ""), card.points, day)) };
  }
  if (kind === "here") {
    const card = cleanHere(row.here);
    return { ...base, body: JSON.stringify(card), lat: card.lat, lon: card.lon };
  }
  if (kind === "day") {
    return { ...base, body: JSON.stringify(cleanDay(row.day)) };
  }
  if (kind === "board") {
    const card = (row.board ?? {}) as Record<string, unknown>;
    const id = String(card.id ?? "");
    if (!/^bd-[a-z0-9]{8,24}$/.test(id)) throw new Error("Unknown board");
    return { ...base, body: JSON.stringify({ id, role: card.role === "edit" ? "edit" : "check" }) };
  }
  if (kind === "poll") {
    return { ...base, body: JSON.stringify(cleanPoll(row.poll)) };
  }
  if (kind === "sticker") {
    // The app sends the sticker as its own field, and a readable body ("🌮 Hangry")
    // that a server from before stickers keeps as a plain text message.
    const card = (row.sticker ?? {}) as Record<string, unknown>;
    if (card.id === "custom") {
      // One of your own: its picture rides in the thumb (kept like a photo's preview).
      const image = String(row.thumb ?? "");
      if (!STICKER_IMAGE.test(image) || image.length > 220000) throw new Error("That sticker's picture isn't right (PNG or WebP, up to about 150 KB).");
      return { ...base, thumb: image, body: JSON.stringify({ id: "custom", icon: "", color: "" }) };
    }
    if (!isStickerId(card.id)) throw new Error("Unknown sticker");
    const sticker: ChatSticker = {
      id: card.id,
      icon: isMarkerIcon(card.icon) ? card.icon : DEFAULT_MARKER_ICON,
      color: isMarkerColor(card.color) ? String(card.color).toLowerCase() : DEFAULT_MARKER_COLOR,
    };
    return { ...base, body: JSON.stringify(sticker) };
  }
  if (kind === "ai") {
    // Just which answer: the handler puts the kept answer in (so it's really the AI's).
    const ask = String(row.ask ?? "");
    if (!/^ai-[a-z0-9]{8,24}$/.test(ask)) throw new Error("That answer's gone. Ask again.");
    return { ...base, body: JSON.stringify({ ask }) };
  }
  if (kind === "where") {
    // Not on the message's own lat/lon, so it stays hidden until guessed.
    return { ...base, body: JSON.stringify(cleanWhere(row.where)) };
  }
  if (kind === "place") {
    const place = (row.place ?? {}) as Record<string, unknown>;
    const poiId = String(place.id ?? "");
    const state = String(place.state ?? "").toUpperCase();
    if (!PLACE_RE.test(poiId) || !/^[A-Z]{2}$/.test(state)) throw new Error("Unknown place");
    const visitedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(place.visitedOn ?? "")) ? String(place.visitedOn) : null;
    // Name, kind and points are filled in from the atlas by the handler.
    const card: ChatPlace = { id: poiId, name: "", category: "", state, lat: num(place.lat, 90), lon: num(place.lon, 180), points: 0, visitedOn, visited: false };
    return { ...base, body: JSON.stringify(card), lat: card.lat, lon: card.lon };
  }
  const body = textBody(row.body);
  if (!body) throw new Error("Write something first.");
  if (kind === "link" && !PHOTO_LINK.test(body)) throw new Error("That isn't a Google Photos link.");
  return { ...base, body };
}

export const sendToThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseSend)
  .handler(({ context, data }) => deliverMessage(context.userId, data));

type SendInput = ReturnType<typeof parseSend>;

/**
 * A reply typed into a message notification (the Android app, /api/notify/reply): checked and sent
 * like any message. `input` is what the app would send (id, thread, kind "text", body, enc).
 */
export async function sendReply(userId: string, input: unknown) {
  const data = parseSend(input);
  if (data.kind !== "text") throw new Error("Only texts can be sent from a notification.");
  return deliverMessage(userId, data);
}

async function deliverMessage(userId: string, data: SendInput) {
  const sql = await openThread(userId, data.thread);
  // An encrypted chat takes only locked messages of the kinds it locks (an older app can't send plain ones in).
  if (data.thread.kind === "friend" && !data.enc && SEALABLE.includes(data.kind)) {
    const { chatIsSealed } = await import("@/lib/e2e");
    if (await chatIsSealed(sql, userId, data.thread.id)) throw new Error("This chat is encrypted. Update the app to send messages in it.");
  }
  if (data.kind === "place") {
    // The atlas's own name, kind and points, not what the phone says.
    const card = JSON.parse(data.body) as ChatPlace;
    const { canonicalPlace } = await import("@/lib/catalog.server");
    const real = await canonicalPlace(card.id, card.state);
    if (!real) throw new Error("Unknown place");
    // "I was here" only if it's on the sender's own map.
    const onMap = await sql<{ ok: boolean }>`select true as ok from marks where user_id = ${userId} and poi_id = ${card.id} limit 1`;
    const visited = Boolean(onMap[0]?.ok);
    data = {
      ...data,
      body: JSON.stringify({ ...card, name: real.name, category: real.category, points: real.points, visited, visitedOn: visited ? card.visitedOn : null }),
    };
  }
  if (data.kind === "here") {
    const card = JSON.parse(data.body) as ChatHere;
    if (card.placeId) {
      const { canonicalPlace } = await import("@/lib/catalog.server");
      const real = await canonicalPlace(card.placeId, card.state || undefined);
      if (real) data = { ...data, body: JSON.stringify({ ...card, label: real.name, state: real.state }) };
    }
  }
  if (data.kind === "ai") {
    const { ask } = JSON.parse(data.body) as { ask: string };
    const { keptAnswer } = await import("@/lib/chat-ai");
    const card = await keptAnswer(sql, userId, ask);
    if (!card) throw new Error("That answer's gone. Ask again.");
    data = { ...data, body: JSON.stringify(card) };
  }
  if (data.kind === "board") {
    const card = JSON.parse(data.body) as { id: string; role: "check" | "edit" };
    const { grantBoard } = await import("@/lib/boards");
    const real = await grantBoard(sql, userId, card.id, data.thread, card.role === "edit" ? "edit" : "check");
    data = { ...data, body: JSON.stringify(real) };
  }
  if (data.replyTo) {
    const found =
      data.thread.kind === "group"
        ? await sql<{ id: string }>`select id from group_messages where id = ${data.replyTo} and group_id = ${data.thread.id}`
        : await sql<{ id: string }>`
            select id from messages
            where id = ${data.replyTo}
              and ((from_id = ${userId} and to_id = ${data.thread.id}) or (from_id = ${data.thread.id} and to_id = ${userId}))
          `;
    if (!found.length) data = { ...data, replyTo: "" };
  }
  // The full photo or voice note goes to R2 when it's set up (the small preview stays here).
  const files = data.image || data.ref ? await import("@/lib/files.server") : null;
  let image = files && data.image ? await files.keepFile(data.kind === "voice" ? "voice" : "chat", data.image) : null;
  if (image) await (await import("@/lib/file-chores.server")).noteInline(sql, image);
  // The preview goes to R2 too (the row keeps just where it is); inline if R2's down.
  if (data.thumb && data.thumb.startsWith("data:")) {
    const f = files ?? (await import("@/lib/files.server"));
    if (f.filesOn()) {
      const kept = await f.keepFile("thumb", data.thumb);
      if (f.isRef(kept)) data = { ...data, thumb: kept };
    }
  }
  // Made just now for this message (so a repeat send drops it); a video's or file's upload is the phone's.
  const fresh = Boolean(image && files?.isRef(image));
  if (files && data.ref && (data.kind === "video" || data.kind === "file")) {
    const head = await files.headFile(data.ref);
    if (!head || !head.size) throw new Error("The upload didn't finish. Try again.");
    if (head.size > MEDIA_LIMIT[data.kind]) {
      await files.dropFiles([files.REF + data.ref]);
      throw new Error(data.kind === "video" ? "That video is too big." : "That file is too big.");
    }
    image = files.REF + data.ref;
    // Each upload goes with one message (deleting it deletes the file).
    const taken = await sql<{ id: string }>`select id from messages where image = ${image} union select id from group_messages where image = ${image}`;
    if (taken.some((row) => row.id !== data.id)) throw new Error("That was sent already.");
    // (Locked: what it is, its name and size are inside the lock, so nothing to note here.)
    if (!data.enc) data = { ...data, body: JSON.stringify({ ...(readMedia(data.body) ?? {}), bytes: head.size }) };
  }
  if (data.thread.kind === "group") {
    const made = await sql<{ id: string }>`
      insert into group_messages (id, group_id, from_id, kind, body, thumb, image, lat, lon, taken_at, reply_to, album)
      values (${data.id}, ${data.thread.id}, ${userId}, ${data.kind}, ${data.body},
        ${data.thumb || null}, ${image}, ${data.lat}, ${data.lon}, ${data.takenAt}, ${data.replyTo || null}, ${data.album || null})
      on conflict (id) do nothing
      returning id
    `;
    // Sent twice (the phone retried): the first one's file is the one kept.
    if (!made.length && files && image && fresh) await files.dropFiles([image]);
    if (!made.length && data.thumb.startsWith("r2:")) await (await import("@/lib/files.server")).dropFiles([data.thumb]);
  } else {
    const made = await sql<{ id: string }>`
      insert into messages (id, from_id, to_id, kind, body, thumb, image, lat, lon, taken_at, reply_to, album, enc)
      values (${data.id}, ${userId}, ${data.thread.id}, ${data.kind}, ${data.body},
        ${data.thumb || null}, ${image}, ${data.lat}, ${data.lon}, ${data.takenAt}, ${data.replyTo || null}, ${data.album || null}, ${data.enc})
      on conflict (id) do nothing
      returning id
    `;
    if (!made.length && files && image && fresh) await files.dropFiles([image]);
    if (!made.length && data.thumb.startsWith("r2:")) await (await import("@/lib/files.server")).dropFiles([data.thumb]);
  }
  // Sending counts as reading what came before.
  await sql`
    insert into message_reads (user_id, thread, read_at) values (${userId}, ${readKey(data.thread)}, now())
    on conflict (user_id, thread) do update set read_at = now()
  `;
  // Wake the other phones (push); they fetch and show the notification themselves.
  const { pushConfigured, pokeUsers } = await import("@/lib/push.server");
  if (pushConfigured() && !data.quiet) {
    const to =
      data.thread.kind === "group"
        ? (await sql<{ user_id: string }>`select user_id from chat_group_members where group_id = ${data.thread.id} and user_id <> ${userId}`).map((r) => r.user_id)
        : [data.thread.id];
    // Which chat, as the people getting it see it: an open app pulls it straight away.
    await pokeUsers(to, "message", { thread: data.thread.kind === "group" ? `group:${data.thread.id}` : `friend:${userId}` });
  }
  return { id: data.id };
}

/**
 * A chat photo's full picture, or a voice note. As a data: URL (what every app
 * version expects), or with `link: true` a link to download it from (see files.server.ts).
 */
export const loadThreadPhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { thread: parseThread(row.thread), id: parseMessageId(row.id), link: row.link === true };
  })
  .handler(async ({ context, data }) => {
    const { sql } = await readThread(context.userId, data.thread);
    const group = data.thread.kind === "group";
    const rows = group
      ? await sql<{ image: string | null; kind: string }>`select image, kind from group_messages where id = ${data.id} and group_id = ${data.thread.id}`
      : await sql<{ image: string | null; kind: string }>`
          select image, kind from messages
          where id = ${data.id} and (from_id = ${context.userId} or to_id = ${context.userId})
        `;
    const image = rows[0]?.image;
    if (!image) throw new Error("That photo isn't in the chat.");
    // Still in the database: over to R2 now that it's being looked at.
    // A video or a file: always a link (they're far too big to send through here).
    if (rows[0]?.kind === "video" || rows[0]?.kind === "file") return { image: await (await import("@/lib/files.server")).fileLink(image) };
    const { moveRow } = await import("@/lib/file-chores.server");
    const stored = await moveRow(sql, { table: group ? "group_messages" : "messages", a: data.id }, image, rows[0]?.kind === "voice" ? "voice" : "chat");
    return { image: await (await import("@/lib/files.server")).serveFile(stored, data.link) };
  });

/**
 * Start sending a video or a file: a signed address to upload it to, straight
 * to R2 (it never passes through here). The phone sends the message after,
 * with the key; the server checks the upload then (sendToThread).
 */
export const startUpload = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const kind: "video" | "file" | null = row.kind === "video" ? "video" : row.kind === "file" ? "file" : null;
    if (!kind) throw new Error("Only videos and files are uploaded this way.");
    const size = Number(row.size);
    if (!Number.isFinite(size) || size <= 0) throw new Error("That file is empty.");
    if (size > MEDIA_LIMIT[kind]) throw new Error(kind === "video" ? "That video is too big, even shrunk (100 MB at most)." : "That file is too big (50 MB at most).");
    const name = String(row.name ?? "");
    if (kind === "file" && RISKY_EXT.has(extOf(name))) throw new Error("That kind of file can't be sent.");
    const type = String(row.type ?? "");
    const ext = kind === "video" ? (/webm/i.test(type) ? "webm" : "mp4") : row.gz === true ? "gz" : extOf(name) || "bin";
    return { thread: parseThread(row.thread), kind: kind as "video" | "file", ext };
  })
  .handler(async ({ context, data }) => {
    await openThread(context.userId, data.thread);
    const { uploadUrl } = await import("@/lib/files.server");
    return uploadUrl(data.kind, data.ext);
  });

/** Your own message: gone for everyone. Someone else's: hidden for you. */
export const deleteMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { thread: parseThread(row.thread), id: parseMessageId(row.id) };
  })
  .handler(async ({ context, data }) => {
    const { sql, past } = await readThread(context.userId, data.thread);
    // In an old chat, only your own copy: the other person keeps theirs.
    const mine = past
      ? []
      : data.thread.kind === "group"
        ? await sql<{ id: string; image: string | null; thumb: string | null }>`delete from group_messages where id = ${data.id} and group_id = ${data.thread.id} and (from_id = ${context.userId} or imported_by = ${context.userId}) returning id, image, thumb`
        : await sql<{ id: string; image: string | null; thumb: string | null }>`delete from messages where id = ${data.id} and (from_id = ${context.userId} or imported_by = ${context.userId}) and ((from_id = ${context.userId} and to_id = ${data.thread.id}) or (from_id = ${data.thread.id} and to_id = ${context.userId})) returning id, image, thumb`;
    if (mine.length) {
      await (await import("@/lib/files.server")).dropFiles(mine.flatMap((row) => [row.image, row.thumb]));
      await sql`delete from message_hidden where message_id = ${data.id}`;
      await sql`delete from message_reactions where message_id = ${data.id}`;
      await sql`delete from thread_pins where message_id = ${data.id}`;
      return { removed: "everyone" as const };
    }
    await sql`
      insert into message_hidden (user_id, message_id) values (${context.userId}, ${data.id})
      on conflict do nothing
    `;
    return { removed: "you" as const };
  });

/** "Delete conversation": everything in it so far, gone for you only. */
export const clearThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseThread((input as { thread?: unknown } | null)?.thread))
  .handler(async ({ context, data: thread }) => {
    const { sql } = await readThread(context.userId, thread);
    const me = context.userId;
    if (thread.kind === "group") {
      await sql`insert into message_hidden (user_id, message_id) select ${me}, id from group_messages where group_id = ${thread.id} on conflict do nothing`;
    } else {
      await sql`
        insert into message_hidden (user_id, message_id)
        select ${me}, id from messages where (from_id = ${me} and to_id = ${thread.id}) or (from_id = ${thread.id} and to_id = ${me})
        on conflict do nothing
      `;
    }
    return { ok: true as const };
  });

/** Whether you can write in a chat, or only read it (you're not friends any more). */
export const threadStanding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseThread((input as { thread?: unknown } | null)?.thread))
  .handler(async ({ context, data: thread }) => {
    const { sql, past } = await readThread(context.userId, thread);
    const asked = past ? await sql`select 1 from friend_requests where from_id = ${context.userId} and to_id = ${thread.id}` : [];
    const blocked = past ? (await blockedBy(sql, context.userId)).has(thread.id) : false;
    const gone = past && !(await sql`select 1 from "user" where id = ${thread.id}`).length;
    return { past, asked: asked.length > 0, blocked, gone };
  });

/** Change the words of a text message you sent. */
export const editMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const enc = row.enc === true;
    const body = enc ? String(row.body ?? "") : textBody(row.body);
    if (!body) throw new Error("Write something first.");
    if (enc && (!SEALED_BODY.test(body) || body.length > 20000)) throw new Error("That encrypted message isn't right.");
    return { thread: parseThread(row.thread), id: parseMessageId(row.id), body, enc };
  })
  .handler(async ({ context, data }) => {
    const sql = await openThread(context.userId, data.thread);
    // A locked message stays locked (and a plain one plain).
    if (data.thread.kind === "friend") {
      const was = (await sql<{ enc: boolean }>`select enc from messages where id = ${data.id} and from_id = ${context.userId}`)[0];
      if (was && Boolean(was.enc) !== data.enc) throw new Error(was.enc ? "Update the app to edit encrypted messages." : "That message wasn't encrypted.");
    }
    const changed =
      data.thread.kind === "group"
        ? await sql<{ id: string }>`
            update group_messages set body = ${data.body}, edited_at = now()
            where id = ${data.id} and group_id = ${data.thread.id} and from_id = ${context.userId} and kind = 'text' and imported_by is null
            returning id
          `
        : await sql<{ id: string }>`
            update messages set body = ${data.body}, edited_at = now()
            where id = ${data.id} and from_id = ${context.userId} and kind = 'text' and imported_by is null
            returning id
          `;
    if (!changed.length) throw new Error("You can only edit your own messages.");
    return { edited: true as const };
  });

export const toggleReaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    // A built-in (by name or by its emoji) is stored by name; any other single emoji as itself.
    const mark = markOf(String(row.mark ?? ""));
    if (!mark) throw new Error("Unknown reaction");
    return { thread: parseThread(row.thread), id: parseMessageId(row.id), mark };
  })
  .handler(async ({ context, data }) => {
    const sql = await openThread(context.userId, data.thread);
    const found =
      data.thread.kind === "group"
        ? await sql<{ id: string }>`select id from group_messages where id = ${data.id} and group_id = ${data.thread.id}`
        : await sql<{ id: string }>`
            select id from messages
            where id = ${data.id}
              and ((from_id = ${context.userId} and to_id = ${data.thread.id}) or (from_id = ${data.thread.id} and to_id = ${context.userId}))
          `;
    if (!found.length) throw new Error("That message is gone.");
    const existing = await sql<{ ok: boolean }>`
      select true as ok from message_reactions
      where message_id = ${data.id} and user_id = ${context.userId} and mark = ${data.mark}
    `;
    if (existing.length) {
      await sql`delete from message_reactions where message_id = ${data.id} and user_id = ${context.userId} and mark = ${data.mark}`;
      return { on: false as const };
    }
    await sql`
      insert into message_reactions (message_id, user_id, mark) values (${data.id}, ${context.userId}, ${data.mark})
      on conflict do nothing
    `;
    const ownerRows =
      data.thread.kind === "group"
        ? await sql<{ from_id: string }>`select from_id from group_messages where id = ${data.id}`
        : await sql<{ from_id: string }>`select from_id from messages where id = ${data.id}`;
    const owner = ownerRows[0]?.from_id;
    if (owner && owner !== context.userId) {
      const { pokeUsers } = await import("@/lib/push.server");
      await pokeUsers([owner], "like");
    }
    return { on: true as const };
  });

/** Stick one message to the top of the chat, or clear it. */
export const setThreadPin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { thread: parseThread(row.thread), id: row.id ? parseMessageId(row.id) : "" };
  })
  .handler(async ({ context, data }) => {
    const sql = await openThread(context.userId, data.thread);
    const key = readKey(data.thread);
    if (!data.id) {
      await sql`delete from thread_pins where thread = ${key}`;
      return { pinned: false as const };
    }
    const found =
      data.thread.kind === "group"
        ? await sql<{ id: string }>`select id from group_messages where id = ${data.id} and group_id = ${data.thread.id}`
        : await sql<{ id: string }>`
            select id from messages
            where id = ${data.id}
              and ((from_id = ${context.userId} and to_id = ${data.thread.id}) or (from_id = ${data.thread.id} and to_id = ${context.userId}))
          `;
    if (!found.length) throw new Error("That message is gone.");
    await sql`
      insert into thread_pins (thread, message_id, by_id) values (${key}, ${data.id}, ${context.userId})
      on conflict (thread) do update set message_id = ${data.id}, by_id = ${context.userId}
    `;
    return { pinned: true as const };
  });

export type ChatHit = {
  messageId: string;
  thread: Thread;
  title: string;
  preview: string;
  at: number;
};

/** Find a place name, a caption, or some text across your chats. */
export const searchChats = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const raw = String((input as { q?: unknown } | null)?.q ?? "")
      .trim()
      .slice(0, 40);
    const q = raw.replace(/[\\%_]/g, "");
    if (q.length < 2) throw new Error("Type at least two letters");
    return q;
  })
  .handler(async ({ context, data: q }): Promise<ChatHit[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const like = `%${q}%`;
    const direct = await sql<{ id: string; other_id: string; kind: string; body: string; created_at: unknown }>`
      select m.id,
        case when m.from_id = ${me} then m.to_id else m.from_id end as other_id,
        m.kind, m.body, m.created_at
      from messages m
      where (m.from_id = ${me} or m.to_id = ${me})
        and m.body ilike ${like}
        and m.kind <> 'where'
        and not exists (select 1 from message_hidden h where h.user_id = ${me} and h.message_id = m.id)
      order by m.created_at desc
      limit 20
    `;
    const group = await sql<{ id: string; group_id: string; name: string; kind: string; body: string; created_at: unknown }>`
      select m.id, m.group_id, g.name, m.kind, m.body, m.created_at
      from group_messages m
      join chat_groups g on g.id = m.group_id
      join chat_group_members mem on mem.group_id = m.group_id and mem.user_id = ${me}
      where m.body ilike ${like}
        and m.kind <> 'where'
        and not exists (select 1 from message_hidden h where h.user_id = ${me} and h.message_id = m.id)
      order by m.created_at desc
      limit 20
    `;
    const names = await namesFor(sql, [...new Set(direct.map((row) => row.other_id))]);
    return [
      ...direct.map((row) => ({
        messageId: row.id,
        thread: { kind: "friend" as const, id: row.other_id },
        title: names.get(row.other_id) ?? "Friend",
        preview: preview(row.kind, row.body),
        at: toMs(row.created_at),
      })),
      ...group.map((row) => ({
        messageId: row.id,
        thread: { kind: "group" as const, id: row.group_id },
        title: row.name,
        preview: preview(row.kind, row.body),
        at: toMs(row.created_at),
      })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 20);
  });

export type UnreadSummary = {
  friends: Record<string, number>;
  groups: Record<string, number>;
  likes: number;
  /** The newest unread messages, for phone notifications. */
  latest: { id: string; thread: Thread; from: string; preview: string; at: number; sealed?: string; kind?: string; picture?: boolean; /** A telegram: the speed it was keyed at, for playing it out loud on the phone. */ wpm?: number }[];
};

/** A shared Critter post's last line (critter-share.ts) is for drawing its card, not for reading. */
/** A text's words: up to 500 letters; a time capsule, letter or margin doodle carries more (locked words, a drawing). */
const textBody = (raw: unknown) => {
  const body = String(raw ?? "").trim();
  const big = Math.max(body.lastIndexOf("\ncapsule:{"), body.lastIndexOf("\ndoodle:{"), body.lastIndexOf("\nink:{"));
  if (big >= 0 && big < 120 && body.length <= 8000) return body;
  // An effect on the last line survives a long text.
  const fx = /\nfx:[a-z]+$/.exec(body);
  if (fx) return body.slice(0, fx.index).slice(0, 500) + fx[0];
  return body.slice(0, 500);
};

/** A photo's caption, keeping a "scratch to reveal" mark on its last line (chat-reveal.tsx). */
const photoCaption = (raw: unknown) => {
  const text = String(raw ?? "");
  const reveal = /(^|\n)reveal:scratch\s*$/.test(text);
  const words = text.replace(/(^|\n)reveal:scratch\s*$/, "").trim().slice(0, 140);
  return reveal ? `${words}\nreveal:scratch` : words;
};

export const withoutShareTag = (body: string) => shownText(body);

const preview = (kind: string, body: string) =>
  isSealedBody(body) ? quoteOf(kindOf(kind), body) :
  kind === "text" ? withoutShareTag(body) :
  kind === "day"
    ? `A day: ${readDay(body)?.day ?? ""}`.trim()
    : kind === "here"
      ? `I'm here: ${readHere(body)?.label ?? ""}`.trim()
      : kind === "trail"
        ? `Shared a trail: ${readTrail(body)?.name ?? ""}`.trim()
        : kind === "trip"
          ? `Shared a trip: ${readTrip(body)?.name ?? ""}`.trim()
          : kind === "photo"
            ? body.trim()
              ? `Photo: ${body.trim().slice(0, 80)}`
              : "Sent a photo"
            : kind === "voice"
              ? "Voice note"
            : kind === "video"
              ? "Sent a video"
            : kind === "file"
              ? `Sent a file: ${readMedia(body)?.name ?? ""}`.trim()
            : kind === "board"
              ? `Board: ${readBoard(body)?.title ?? ""}`.trim()
            : kind === "poll"
              ? `Poll: ${readPollCard(body)?.q ?? ""}`.trim()
            : kind === "where"
              ? "Where am I? Guess the state"
            : kind === "ai"
              ? `Asked AI: ${readAi(body)?.q ?? ""}`.trim()
            : kind === "sticker"
              ? readSticker(body)?.id === "custom" || !readSticker(body)
                ? "Sent a sticker"
                : `Sent a sticker: ${stickerText(readSticker(body)?.id ?? "")}`
            : kind === "place"
              ? `Shared ${readPlace(body)?.name ?? "a place"}`
              : kind === "link"
                ? "Sent a Google Photos link"
                : body.slice(0, 120);

function reactionBody(mark: string, quote: string) {
  const line =
    mark === "been" ? "Been here" : mark === "wave" ? "Waved" : mark === "car" ? "On the road" : mark === "heart" ? "Loved this" : mark === "cry" ? "Cried at this" : mark === "pin" ? "Pinned this" : mark === "up" ? "Liked this" : `Reacted ${mark}`;
  return quote && quote !== "Voice note" ? `${line} · ${quote}` : line;
}

/** Recent reactions on your messages, for the phone's own notification check. */
export async function reactionNotices(me: string): Promise<{ id: string; title: string; body: string; thread: string }[]> {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  try {
    const rows = await sql<{ message_id: string; user_id: string; mark: string; body: string; kind: string; group_id: string | null }>`
      select r.message_id, r.user_id, r.mark,
        coalesce(m.body, g.body, '') as body,
        coalesce(m.kind, g.kind, 'text') as kind,
        g.group_id
      from message_reactions r
      left join messages m on m.id = r.message_id and m.from_id = ${me}
      left join group_messages g on g.id = r.message_id and g.from_id = ${me}
      where r.user_id <> ${me}
        and not exists (select 1 from blocks b where b.user_id = ${me} and b.blocked_id = r.user_id)
        and r.created_at > now() - interval '12 hours'
        and (m.id is not null or g.id is not null)
      order by r.created_at desc
      limit 8
    `;
    const names = await namesFor(sql, [...new Set(rows.map((row) => row.user_id))]);
    return rows.map((row) => ({
      id: `rx:${row.message_id}:${row.user_id}:${row.mark}`,
      title: names.get(row.user_id) ?? "A friend",
      body: reactionBody(row.mark, quoteOf(kindOf(row.kind), row.body)),
      thread: row.group_id ? `group:${row.group_id}` : `friend:${row.user_id}`,
    }));
  } catch {
    return [];
  }
}

/** One chat read up to now (leaving it: what came in since its last check counts too). */
export const markThreadRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => parseThread((data as { thread?: unknown })?.thread))
  .handler(async ({ context, data: thread }) => {
    const { sql, past } = await readThread(context.userId, thread);
    if (past) return { ok: true };
    await sql`
      insert into message_reads (user_id, thread, read_at) values (${context.userId}, ${readKey(thread)}, now())
      on conflict (user_id, thread) do update set read_at = now()
    `;
    return { ok: true };
  });

/** Every chat and the thumbs-up read up to now ("Mark all as read"). */
export const markAllRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    await sql`
      insert into message_reads (user_id, thread, read_at)
      select ${me}, key, now() from (
        select f.friend_id as key from friendships f where f.user_id = ${me}
        union select 'g:' || g.group_id from chat_group_members g where g.user_id = ${me}
        union select 'likes'
      ) k
      on conflict (user_id, thread) do update set read_at = now()
    `;
    return { ok: true };
  });

/** What's new since you last looked: messages per friend and group, and likes. */
export const unreadSummary = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<UnreadSummary> => {
    // The open app asks this often: a good moment to notice anyone overdue on a safety check-in.
    const { getSql } = await import("@/lib/db");
    const { sweepCheckins } = await import("@/lib/explorer-checkin");
    await sweepCheckins(await getSql()).catch(() => 0);
    return unreadFor(context.userId);
  });

/**
 * The work behind unreadSummary, also used by /api/notify (where the phone's
 * own background check asks, with its device token instead of the cookie).
 */
export async function unreadFor(me: string): Promise<UnreadSummary> {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const direct = await sql<{ id: string; from_id: string; kind: string; body: string; created_at: unknown }>`
    select m.id, m.from_id, m.kind, m.body, m.created_at
    from messages m
    left join message_reads r on r.user_id = ${me} and r.thread = m.from_id
    where m.to_id = ${me}
      and m.imported_by is null
      and m.created_at > coalesce(r.read_at, to_timestamp(0))
      and exists (select 1 from friendships f where f.user_id = ${me} and f.friend_id = m.from_id)
      and not exists (select 1 from message_hidden h where h.user_id = ${me} and h.message_id = m.id)
    order by m.created_at desc
    limit 200
  `;
  const group = await sql<{ id: string; group_id: string; from_id: string; kind: string; body: string; created_at: unknown }>`
    select m.id, m.group_id, m.from_id, m.kind, m.body, m.created_at
    from group_messages m
    join chat_group_members g on g.group_id = m.group_id and g.user_id = ${me}
    left join message_reads r on r.user_id = ${me} and r.thread = 'g:' || m.group_id
    where m.from_id <> ${me}
      and not exists (select 1 from blocks b where b.user_id = ${me} and b.blocked_id = m.from_id)
      and m.imported_by is null
      and m.created_at > coalesce(r.read_at, to_timestamp(0))
      and not exists (select 1 from message_hidden h where h.user_id = ${me} and h.message_id = m.id)
    order by m.created_at desc
    limit 200
  `;
  const likes = await sql<{ n: number }>`
    select count(*)::int as n from reactions x
    left join message_reads r on r.user_id = ${me} and r.thread = 'likes'
    where x.owner_id = ${me} and x.created_at > coalesce(r.read_at, to_timestamp(0))
  `;
  const friends: Record<string, number> = {};
  for (const row of direct) friends[row.from_id] = (friends[row.from_id] ?? 0) + 1;
  const groups: Record<string, number> = {};
  for (const row of group) groups[row.group_id] = (groups[row.group_id] ?? 0) + 1;
  const newest = [
    ...direct.map((row) => ({ ...row, thread: { kind: "friend" as const, id: row.from_id } })),
    ...group.map((row) => ({ ...row, thread: { kind: "group" as const, id: row.group_id } })),
  ]
    .sort((a, b) => toMs(b.created_at) - toMs(a.created_at))
    .slice(0, 5);
  const names = await namesFor(sql, [...new Set(newest.map((row) => row.from_id))]);
  return {
    friends,
    groups,
    likes: Number(likes[0]?.n) || 0,
    latest: newest.map((row) => ({
      id: row.id,
      thread: row.thread,
      from: names.get(row.from_id) ?? "A friend",
      preview: preview(row.kind, row.body),
      at: toMs(row.created_at),
      // A photo or a video: its preview can go in the notification (/api/notify-photo).
      ...(row.kind === "photo" || row.kind === "video" ? { picture: true } : {}),
      // Encrypted: the locked body, for the phone to open (the server can't).
      ...(row.thread.kind === "friend" && isSealedBody(row.body) ? { sealed: row.body, kind: row.kind } : {}),
      // A telegram (morse.ts): its speed, so the phone can tap it out in the notification.
      ...(row.kind === "text" && !isSealedBody(row.body) && readTelegram(row.body) ? { wpm: readTelegram(row.body)!.wpm } : {}),
    })),
  };
}

export type BoardItem = {
  thread: Thread;
  title: string;
  preview: string;
  at: number;
  /** Profile pictures: the friend's, or up to three people in a trip chat. */
  photos?: string[];
  /** The newest message is yours ("You: …"). */
  mine?: boolean;
  kind?: string;
  members?: number;
  /** The newest message is encrypted: its locked body, for the phone to open. */
  sealed?: string;
  /** An old chat with someone who isn't a friend any more: for reading only. */
  past?: true;
};

function goodPhoto(photo: string | null | undefined) {
  const value = photo ?? "";
  return value.startsWith("https://") || value.startsWith("data:image/") ? value : "";
}

/** Every friend and trip chat, newest message first. Chats with nothing yet stay at the bottom. */
export const messageBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<BoardItem[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const friends = await sql<{ id: string; name: string; photo: string }>`
      select f.friend_id as id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'Friend') as name, coalesce(p.photo, '') as photo
      from friendships f
      left join profiles p on p.user_id = f.friend_id
      left join "user" u on u.id = f.friend_id
      where f.user_id = ${me}
    `;
    const direct = await sql<{ other_id: string; from_id: string; kind: string; body: string; created_at: unknown }>`
      select distinct on (other_id) other_id, from_id, kind, body, created_at
      from (
        select case when from_id = ${me} then to_id else from_id end as other_id, from_id, kind, body, created_at
        from messages m
        where (m.from_id = ${me} or m.to_id = ${me})
          and not exists (select 1 from message_hidden h where h.user_id = ${me} and h.message_id = m.id)
      ) s
      order by other_id, created_at desc
    `;
    const lastDirect = new Map(direct.map((row) => [row.other_id, row]));
    const friendIds = new Set(friends.map((friend) => friend.id));
    const past = direct.filter((row) => !friendIds.has(row.other_id));
    const pastNames = await namesFor(sql, past.map((row) => row.other_id));
    const blocked = await blockedBy(sql, me);
    const groups = await sql<{ id: string; name: string }>`
      select g.id, g.name from chat_groups g
      join chat_group_members m on m.group_id = g.id and m.user_id = ${me}
    `;
    const groupLast = groups.length
      ? await sql<{ group_id: string; from_id: string; kind: string; body: string; created_at: unknown }>`
          select distinct on (group_id) group_id, from_id, kind, body, created_at
          from group_messages m
          where m.group_id = any(${groups.map((g) => g.id)}::text[])
            and not exists (select 1 from message_hidden h where h.user_id = ${me} and h.message_id = m.id)
          order by group_id, created_at desc
        `
      : [];
    const lastGroup = new Map(groupLast.map((row) => [row.group_id, row]));
    const memberRows = groups.length
      ? await sql<{ group_id: string; user_id: string; photo: string }>`
          select m.group_id, m.user_id, coalesce(p.photo, '') as photo
          from chat_group_members m left join profiles p on p.user_id = m.user_id
          where m.group_id = any(${groups.map((g) => g.id)}::text[]) and m.user_id <> ${me}
        `
      : [];
    const members = new Map<string, { photos: string[]; count: number }>();
    for (const row of memberRows) {
      const entry = members.get(row.group_id) ?? { photos: [], count: 0 };
      entry.count += 1;
      const photo = goodPhoto(row.photo);
      if (photo && entry.photos.length < 3) entry.photos.push(photo);
      members.set(row.group_id, entry);
    }
    const items: BoardItem[] = [
      ...friends.map((friend) => {
        const last = lastDirect.get(friend.id);
        return {
          thread: { kind: "friend" as const, id: friend.id },
          title: friend.name || "Friend",
          preview: last ? preview(last.kind, last.body) : "No messages yet",
          at: last ? toMs(last.created_at) : 0,
          photos: goodPhoto(friend.photo) ? [goodPhoto(friend.photo)] : [],
          mine: last?.from_id === me,
          kind: last?.kind,
          ...(last && isSealedBody(last.body) ? { sealed: last.body } : {}),
        };
      }),
      ...groups.map((group) => {
        const last = lastGroup.get(group.id);
        return {
          thread: { kind: "group" as const, id: group.id },
          title: group.name,
          preview: last && blocked.has(last.from_id) ? "Blocked message" : last ? preview(last.kind, last.body) : "No messages yet",
          at: last ? toMs(last.created_at) : 0,
          photos: members.get(group.id)?.photos ?? [],
          members: (members.get(group.id)?.count ?? 0) + 1,
          mine: last?.from_id === me,
          kind: last?.kind,
        };
      }),
      ...past.map((last) => ({
        thread: { kind: "friend" as const, id: last.other_id },
        title: pastNames.get(last.other_id) ?? "Deleted account",
        preview: preview(last.kind, last.body),
        at: toMs(last.created_at),
        photos: [],
        mine: last.from_id === me,
        kind: last.kind,
        past: true as const,
        ...(isSealedBody(last.body) ? { sealed: last.body } : {}),
      })),
    ];
    items.sort((a, b) => b.at - a.at || a.title.localeCompare(b.title));
    return items;
  });

// ---------------------------------------------------------------- older app builds
// Phones that haven't updated yet still call these.

export const listMessages = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parseThread({ kind: "friend", id: (input as { id?: unknown } | null)?.id }))
  .handler(async ({ context, data: thread }) => {
    const { sql } = await readThread(context.userId, thread);
    const rows = (await listRows(sql, context.userId, thread, null)).reverse().filter((row) => row.kind !== "place");
    return rows.map((row) => ({
      id: row.id,
      fromId: row.from_id,
      kind: (row.kind === "link" || row.kind === "photo" ? row.kind : "text") as "text" | "link" | "photo",
      body: row.kind === "video" || row.kind === "file" ? mediaFallback(row.kind, row.body) : row.body || "",
      thumb: row.kind === "video" ? "" : row.thumb || "",
      at: toMs(row.created_at),
    }));
  });


export const loadMessagePhoto = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: parseMessageId((input as { id?: unknown } | null)?.id), link: (input as { link?: unknown } | null)?.link === true }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ image: string | null }>`
      select image from messages
      where id = ${data.id} and (from_id = ${context.userId} or to_id = ${context.userId})
    `;
    const image = rows[0]?.image;
    if (!image) throw new Error("That photo isn't in the chat.");
    return { image: await (await import("@/lib/files.server")).serveFile(image, data.link) };
  });

/** Vote in a poll (choice -1 takes your vote back). Returns the poll as it stands. */
export const votePoll = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const choice = Math.round(Number(row.choice));
    if (!Number.isFinite(choice) || choice < -1 || choice > 5) throw new Error("Unknown choice");
    return { thread: parseThread(row.thread), id: parseMessageId(row.id), choice };
  })
  .handler(async ({ context, data }) => {
    const sql = await openThread(context.userId, data.thread);
    const found =
      data.thread.kind === "group"
        ? await sql<{ body: string }>`select body from group_messages where id = ${data.id} and group_id = ${data.thread.id} and kind = 'poll'`
        : await sql<{ body: string }>`
            select body from messages
            where id = ${data.id} and kind = 'poll'
              and ((from_id = ${context.userId} and to_id = ${data.thread.id}) or (from_id = ${data.thread.id} and to_id = ${context.userId}))
          `;
    const card = found[0] ? readPollCard(found[0].body) : null;
    if (!card) throw new Error("That poll is gone.");
    if (data.choice >= card.options.length) throw new Error("Unknown choice");
    if (data.choice < 0) await sql`delete from poll_votes where message_id = ${data.id} and user_id = ${context.userId}`;
    else
      await sql`
        insert into poll_votes (message_id, user_id, choice) values (${data.id}, ${context.userId}, ${data.choice})
        on conflict (message_id, user_id) do update set choice = excluded.choice, voted_at = now()
      `;
    return { ok: true };
  });

/**
 * A guess at "Where am I?": a state, and the middle of it (from the phone's
 * atlas) for how many miles off it is. The right state scores 0. One guess
 * each; it can't be changed once the spot is shown.
 */
export const guessWhere = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const state = String(row.state ?? "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(state)) throw new Error("Pick a state");
    const lat = num(row.lat, 90);
    const lon = num(row.lon, 180);
    if (lat == null || lon == null) throw new Error("Pick a state");
    return { thread: parseThread(row.thread), id: parseMessageId(row.id), state, lat, lon };
  })
  .handler(async ({ context, data }) => {
    const sql = await openThread(context.userId, data.thread);
    const found =
      data.thread.kind === "group"
        ? await sql<{ body: string; from_id: string }>`select body, from_id from group_messages where id = ${data.id} and group_id = ${data.thread.id} and kind = 'where'`
        : await sql<{ body: string; from_id: string }>`
            select body, from_id from messages
            where id = ${data.id} and kind = 'where'
              and ((from_id = ${context.userId} and to_id = ${data.thread.id}) or (from_id = ${data.thread.id} and to_id = ${context.userId}))
          `;
    const spot = found[0] ? readWhere(found[0].body) : null;
    if (!spot) throw new Error("That one's gone.");
    if (found[0].from_id === context.userId) throw new Error("That's your own spot.");
    const miles = data.state === spot.state ? 0 : Math.max(1, Math.round(milesApart(data.lat, data.lon, spot.lat, spot.lon)));
    await sql`
      insert into where_guesses (message_id, user_id, state, miles) values (${data.id}, ${context.userId}, ${data.state}, ${miles})
      on conflict (message_id, user_id) do nothing
    `;
    const mine = await sql<{ state: string; miles: number }>`select state, miles from where_guesses where message_id = ${data.id} and user_id = ${context.userId}`;
    return { state: mine[0]?.state ?? data.state, miles: mine[0]?.miles ?? miles, spot };
  });

/** A line in a group chat from one of its people (someone added someone): an ordinary text, and a poke so it shows up. */
export async function noteInGroup(sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>, group: string, from: string, body: string) {
  const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  await sql`insert into group_messages (id, group_id, from_id, kind, body) values (${id}, ${group}, ${from}, 'text', ${body.slice(0, 4000)}) on conflict (id) do nothing`;
  const to = (await sql<{ user_id: string }>`select user_id from chat_group_members where group_id = ${group} and user_id <> ${from}`).map((r) => r.user_id);
  const { pokeUsers } = await import("@/lib/push.server");
  await pokeUsers(to, "message", { thread: `group:${group}` }).catch(() => undefined);
}
