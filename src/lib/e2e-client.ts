/**
 * Encrypted chats, on the phone (the server's side: e2e.ts). Everything is the browser's own Web
 * Crypto:
 *  - Your key: an ECDH P-256 key pair. The public half goes to the server; the private half is
 *    locked with your passphrase (PBKDF2-SHA-256, 310,000 rounds, then AES-GCM) and that locked copy
 *    is kept on the server, so a new phone or the website can open it with the passphrase. On a
 *    device it's kept unlocked in IndexedDB, as a key the page can use but not read out.
 *  - A chat's key: ECDH between your private key and theirs, through HKDF, to AES-GCM-256. You both
 *    arrive at the same key without it ever being sent.
 *  - A message: AES-GCM with a fresh 12-byte IV. The text (or a photo's caption, a voice note's
 *    type, a video's or file's name and size) goes in the body, locked; a photo's preview and full
 *    picture, a voice note, and a video's or file's bytes are locked the same way.
 * Group chats, boards, places and the other cards aren't encrypted.
 */
import { create } from "zustand";
import { kvStore } from "@/lib/idb-kv";
import type { ChatMessage, Thread } from "@/lib/messages";
import type { ChatSeal, KeyBackup } from "@/lib/e2e";

const te = new TextEncoder();
const td = new TextDecoder();
export const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

const ROUNDS = 310_000;
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
const OCTET = "data:application/octet-stream;base64,";
/** What an encrypted chat locks. */
export const SEALABLE = ["text", "photo", "voice", "video", "file"];

// --- Your key on this device

type Held = { current: string | null; keys: Record<string, CryptoKey> };
const store = kvStore("atlas-e2e");
export const useE2e = create<{ held: Held | null; status: "unknown" | "none" | "locked" | "ready"; kid: string | null }>(() => ({ held: null, status: "unknown", kid: null }));

async function held(userId: string): Promise<Held> {
  const cur = useE2e.getState().held;
  if (cur) return cur;
  // Throws when the phone can't be read: "no keys" would mean setting up again over the real ones.
  const saved = (await store.read<Held>(`keys:${userId}`)) ?? { current: null, keys: {} };
  useE2e.setState({ held: saved });
  return saved;
}
/** One of your keys on this device (looked for again on the phone if this page hasn't seen it yet). */
async function heldKey(userId: string, kid: string): Promise<CryptoKey | undefined> {
  const h = await held(userId);
  if (h.keys[kid]) return h.keys[kid];
  const saved = await store.read<Held>(`keys:${userId}`).catch(() => undefined);
  if (saved?.keys[kid]) {
    useE2e.setState({ held: saved });
    return saved.keys[kid];
  }
  return undefined;
}
async function keep(userId: string, next: Held) {
  useE2e.setState({ held: next });
  await store.put(`keys:${userId}`, next);
}

export async function kidOfPub(pub: Uint8Array) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", buf(pub))).slice(0, 8));
}

async function passKey(passphrase: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey("raw", buf(te.encode(passphrase.normalize("NFKC"))), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function lockPrivate(pkcs8: Uint8Array, passphrase: string): Promise<KeyBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await passKey(passphrase, salt, ROUNDS);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, key, buf(pkcs8)));
  return { salt: b64(salt), iter: ROUNDS, iv: b64(iv), ct: b64(ct) };
}
async function openPrivate(backup: KeyBackup, passphrase: string): Promise<CryptoKey> {
  const key = await passKey(passphrase, unb64(backup.salt), backup.iter);
  const pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(unb64(backup.iv)) }, key, buf(unb64(backup.ct)));
  // Usable on this device, never readable out of it.
  return crypto.subtle.importKey("pkcs8", pkcs8, ECDH, false, ["deriveBits"]);
}

/** The key's raw (PKCS#8) bytes from its backup: only to hand to the Android app for notifications. */
async function openPkcs8(backup: KeyBackup, passphrase: string): Promise<Uint8Array> {
  const key = await passKey(passphrase, unb64(backup.salt), backup.iter);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(unb64(backup.iv)) }, key, buf(unb64(backup.ct))));
}

/**
 * The Android app shows notifications itself (with the app closed, too), so it needs this phone's
 * keys to say what an encrypted message says: kept by Android, locked with a key of its own that
 * never leaves the phone (MessageWatch.setChatKeys). Nothing on the web.
 */
async function handToNotifications(keys: { kid: string; pkcs8: Uint8Array }[]) {
  const { nativeApp } = await import("@/lib/native");
  if (!nativeApp || !keys.length) return;
  const { setChatKeys } = await import("@/lib/message-watch");
  await setChatKeys(keys.map((k) => ({ kid: k.kid, pkcs8: b64(k.pkcs8) }))).catch(() => undefined);
}

/** Show what encrypted messages say in notifications on this phone (the Android app): the passphrase opens the keys. */
export async function notifyWithKeys(passphrase: string) {
  const { myE2eKey } = await import("@/lib/e2e");
  const mine = await myE2eKey();
  if (!mine) throw new Error("Encryption isn't set up yet.");
  const keys: { kid: string; pkcs8: Uint8Array }[] = [];
  try {
    keys.push({ kid: mine.kid, pkcs8: await openPkcs8(mine.backup, passphrase) });
  } catch {
    throw new Error("That passphrase doesn't open it.");
  }
  for (const o of mine.older) {
    const p = await openPkcs8(o.backup, passphrase).catch(() => null);
    if (p) keys.push({ kid: o.kid, pkcs8: p });
  }
  await handToNotifications(keys);
}

/** Where you stand: no key yet, a key not opened on this device, or ready. */
export async function e2eStatus(userId: string): Promise<"none" | "locked" | "ready"> {
  const { myE2eKey } = await import("@/lib/e2e");
  const mine = await myE2eKey();
  if (!mine) {
    useE2e.setState({ status: "none", kid: null });
    return "none";
  }
  const status = (await heldKey(userId, mine.kid)) ? "ready" : "locked";
  useE2e.setState({ status, kid: mine.kid });
  return status;
}

export const PASS_MIN = 8;
/** Set up encryption (or start over): a new key, locked with this passphrase. */
export async function setUpE2e(userId: string, passphrase: string) {
  if (passphrase.length < PASS_MIN) throw new Error(`A passphrase of at least ${PASS_MIN} characters.`);
  const pair = (await crypto.subtle.generateKey(ECDH, true, ["deriveBits"])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const kid = await kidOfPub(pub);
  const backup = await lockPrivate(pkcs8, passphrase);
  const { setE2eKey } = await import("@/lib/e2e");
  await setE2eKey({ data: { pub: b64(pub), kid, backup } });
  const usable = await crypto.subtle.importKey("pkcs8", buf(pkcs8), ECDH, false, ["deriveBits"]);
  const h = await held(userId);
  await keep(userId, { current: kid, keys: { ...h.keys, [kid]: usable } });
  useE2e.setState({ status: "ready", kid });
  seals.clear();
  await handToNotifications([{ kid, pkcs8 }]);
  return kid;
}

/** Open your key on this device with your passphrase (and any older keys it also opens). */
export async function unlockE2e(userId: string, passphrase: string) {
  const { myE2eKey } = await import("@/lib/e2e");
  const mine = await myE2eKey();
  if (!mine) throw new Error("Encryption isn't set up yet.");
  let current: CryptoKey;
  try {
    current = await openPrivate(mine.backup, passphrase);
  } catch {
    throw new Error("That passphrase doesn't open it.");
  }
  const h = await held(userId);
  const keys: Record<string, CryptoKey> = { ...h.keys, [mine.kid]: current };
  for (const o of mine.older) {
    if (keys[o.kid]) continue;
    const k = await openPrivate(o.backup, passphrase).catch(() => null);
    if (k) keys[o.kid] = k;
  }
  await keep(userId, { current: mine.kid, keys });
  useE2e.setState({ status: "ready", kid: mine.kid });
  opened.clear();
  void notifyWithKeys(passphrase).catch(() => undefined);
}

/** A new passphrase for the same key (the old one's needed to open it). */
export async function changePassphrase(oldPass: string, newPass: string) {
  if (newPass.length < PASS_MIN) throw new Error(`A passphrase of at least ${PASS_MIN} characters.`);
  const { myE2eKey, setE2eBackup } = await import("@/lib/e2e");
  const mine = await myE2eKey();
  if (!mine) throw new Error("Encryption isn't set up yet.");
  const key = await passKey(oldPass, unb64(mine.backup.salt), mine.backup.iter);
  let pkcs8: Uint8Array;
  try {
    pkcs8 = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(unb64(mine.backup.iv)) }, key, buf(unb64(mine.backup.ct))));
  } catch {
    throw new Error("That's not your current passphrase.");
  }
  await setE2eBackup({ data: { kid: mine.kid, backup: await lockPrivate(pkcs8, newPass) } });
}

/** Forget the key on this device (signing out). */
export async function forgetE2e(userId: string) {
  await keep(userId, { current: null, keys: {} });
  const { nativeApp } = await import("@/lib/native");
  if (nativeApp) await (await import("@/lib/message-watch")).clearChatKeys().catch(() => undefined);
  useE2e.setState({ status: "unknown", kid: null });
}

// --- A chat's state and key

const seals = new Map<string, { at: number; seal: ChatSeal }>();
/** How encryption stands with a friend (asked again after half a minute, or when `fresh`). */
export async function sealWith(friendId: string, fresh = false): Promise<ChatSeal> {
  const have = seals.get(friendId);
  if (have && !fresh && Date.now() - have.at < 30_000) return have.seal;
  const { chatSeal } = await import("@/lib/e2e");
  const seal = await chatSeal({ data: { friendId } });
  seals.set(friendId, { at: Date.now(), seal });
  return seal;
}
export function setSealCache(friendId: string, seal: ChatSeal) {
  seals.set(friendId, { at: Date.now(), seal });
}

const pairKeys = new Map<string, Promise<CryptoKey>>();
function pairKey(mine: CryptoKey, myKid: string, theirKid: string, theirPub: string) {
  const id = `${myKid}|${theirKid}`;
  let p = pairKeys.get(id);
  if (!p) {
    p = (async () => {
      const pub = await crypto.subtle.importKey("raw", buf(unb64(theirPub)), ECDH, false, []);
      const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, mine, 256);
      const hk = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
      const salt = await crypto.subtle.digest("SHA-256", buf(te.encode(`atlas-e2e|${[myKid, theirKid].sort().join("|")}`)));
      return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: buf(te.encode("chat-v1")) }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    })();
    pairKeys.set(id, p);
    p.catch(() => pairKeys.delete(id));
  }
  return p;
}

async function lockBytes(key: CryptoKey, bytes: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, key, buf(bytes)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
async function openBytes(key: CryptoKey, bytes: Uint8Array) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(bytes.slice(0, 12)) }, key, buf(bytes.slice(12))));
}
const dataBytes = (url: string) => unb64(url.slice(url.indexOf(",") + 1));
const typeOf = (url: string) => url.slice(5, url.indexOf(";")) || "application/octet-stream";

/** The key to lock a message to a friend with now, or null when the chat isn't encrypted. */
export async function sendingKey(userId: string, friendId: string) {
  const seal = await sealWith(friendId);
  if (!seal.on || !seal.theirs || !seal.mine) return null;
  const mine = await heldKey(userId, seal.mine);
  if (!mine) throw new Error("This chat is encrypted: open encryption on this phone first (the chat's menu › Encryption).");
  return { key: await pairKey(mine, seal.mine, seal.theirs.kid, seal.theirs.pub), s: seal.mine, r: seal.theirs.kid };
}

type SendData = { id: string; thread: Thread; kind: string; [field: string]: unknown };

/**
 * Lock a message before it goes (when its chat is encrypted): its words (or caption, a voice note's
 * type, a video's or file's details) into the body, and a photo's preview and picture, a voice note,
 * a video's preview. Anything else goes as it is. A video's or file's bytes were locked before upload
 * (lockUpload).
 */
export async function sealForSend(userId: string, data: SendData): Promise<SendData> {
  // A custom sticker (its picture in the thumb) is locked too; a built-in one is just its name.
  const customSticker = data.kind === "sticker" && typeof data.thumb === "string" && data.thumb.startsWith("data:");
  if (data.thread.kind !== "friend" || (!SEALABLE.includes(data.kind) && !customSticker) || data.enc) return data;
  const k = await sendingKey(userId, data.thread.id);
  if (!k) return data;
  if ((data.kind === "video" || data.kind === "file") && data.sealedUpload !== true) throw new Error("This chat just got encrypted: send that again.");
  const payload: Record<string, unknown> = { t: String(data.body ?? "") };
  if (data.kind === "voice" && typeof data.image === "string") payload.a = typeOf(data.image);
  if (data.media) payload.m = data.media;
  const d = b64(await lockBytes(k.key, te.encode(JSON.stringify(payload))));
  const lockUrl = async (url: unknown) => (typeof url === "string" && url.startsWith("data:") ? OCTET + b64(await lockBytes(k.key, dataBytes(url))) : "");
  const out: SendData = { ...data, enc: true, body: `{"e":1,"s":"${k.s}","r":"${k.r}","d":"${d}"}`, thumb: await lockUrl(data.thumb), image: await lockUrl(data.image) };
  delete out.media;
  delete out.sealedUpload;
  return out;
}

/** An edited text, locked again (for a message that was sent locked). */
export async function sealText(userId: string, friendId: string, text: string) {
  const k = await sendingKey(userId, friendId);
  if (!k) throw new Error("Encryption's off in this chat now, so that message can't be changed.");
  const d = b64(await lockBytes(k.key, te.encode(JSON.stringify({ t: text }))));
  return `{"e":1,"s":"${k.s}","r":"${k.r}","d":"${d}"}`;
}

/** A video's or file's bytes, locked before they're uploaded (null: the chat isn't encrypted). */
export async function lockUpload(userId: string, thread: Thread, blob: Blob): Promise<Blob | null> {
  if (thread.kind !== "friend") return null;
  const k = await sendingKey(userId, thread.id);
  if (!k) return null;
  return new Blob([buf(await lockBytes(k.key, new Uint8Array(await blob.arrayBuffer())))], { type: "application/octet-stream" });
}

// --- Opening what came in

type Envelope = { e: 1; s: string; r: string; d: string };
const readEnvelope = (body: string): Envelope | null => {
  try {
    const v = JSON.parse(body) as Envelope;
    return v && v.e === 1 && typeof v.s === "string" && typeof v.r === "string" && typeof v.d === "string" ? v : null;
  } catch {
    return null;
  }
};

/**
 * The key a message was locked with, from this device's side: whichever of its two keys this
 * device holds is mine, the other is theirs (so it doesn't matter who locked it: sent, imported,
 * or an older message locked later when the chat was encrypted).
 */
async function keyFor(userId: string, friendId: string, row: { body: string }) {
  const env = readEnvelope(row.body);
  if (!env) return null;
  let mine = env.s;
  let theirs = env.r;
  let my = await heldKey(userId, env.s);
  if (!my) {
    my = await heldKey(userId, env.r);
    mine = env.r;
    theirs = env.s;
  }
  if (!my) return null;
  let seal = await sealWith(friendId);
  if (!seal.theirKeys[theirs]) seal = await sealWith(friendId, true);
  const pub = seal.theirKeys[theirs];
  if (!pub) return null;
  return { key: await pairKey(my, mine, theirs, pub), env };
}

/** What a locked body says, as a one-line preview (for the chat list, notifications and replies); null if this device can't open it. */
export async function openPreview(userId: string, friendId: string, body: string, kind: string): Promise<string | null> {
  try {
    const k = await keyFor(userId, friendId, { body });
    if (!k) return null;
    const raw = ((JSON.parse(td.decode(await openBytes(k.key, unb64(k.env.d)))) as { t?: string }).t ?? "").trim();
    // A shared Critter post: its words, not the card's details on the last line.
    const tag = raw.lastIndexOf("\ncritter:{");
    const song = raw.lastIndexOf("\nlyrics:{");
    const capsule = raw.lastIndexOf("\ncapsule:{");
    const t = capsule >= 0 ? raw.slice(0, capsule) : song >= 0 ? raw.slice(0, song).split("\n").slice(0, 2).join(" · ") : tag >= 0 ? raw.slice(0, tag) : raw;
    const label = kind === "photo" ? "Photo" : kind === "voice" ? "Voice note" : kind === "video" ? "Video" : kind === "file" ? "File" : "";
    return label ? (t ? `${label}: ${t}` : label) : t;
  } catch {
    return null;
  }
}

type Opened = { body: string; thumb: string; media: ChatMessage["media"]; audio?: string; locked: boolean };
const opened = new Map<string, Opened>();
export const LOCKED_TEXT = "Encrypted with a key this device doesn't have. Open encryption with your passphrase to read it.";

/** Open what's locked in these messages (as far as this device can), for showing. */
export async function openRows(userId: string, friendId: string, rows: ChatMessage[]): Promise<ChatMessage[]> {
  if (!rows.some((r) => r.sealed || r.reply?.sealed)) return rows;
  rememberSealed(rows);
  const withQuotes = await Promise.all(
    rows.map(async (row) => {
      // A reply to an encrypted message: what it quotes, opened too.
      if (!row.reply?.sealed) return row;
      const text = await openPreview(userId, friendId, row.reply.sealed, row.reply.kind ?? "text");
      return text == null ? row : { ...row, reply: { ...row.reply, text: text.length > 140 ? `${text.slice(0, 139)}…` : text } };
    }),
  );
  return Promise.all(
    withQuotes.map(async (row) => {
      if (!row.sealed) return row;
      const sig = `${row.id}|${row.body.length}|${row.body.slice(-24)}|${row.thumb ? row.thumb.length : 0}`;
      let o = opened.get(sig);
      if (!o) {
        o = { body: LOCKED_TEXT, thumb: "", media: null, locked: true };
        try {
          const k = await keyFor(userId, friendId, row);
          if (k) {
            const payload = JSON.parse(td.decode(await openBytes(k.key, unb64(k.env.d)))) as { t?: string; m?: ChatMessage["media"]; a?: string };
            // The locked preview: inline, or (imported ones) a link to it on R2.
            const lockedThumb = row.thumb?.startsWith(OCTET) ? dataBytes(row.thumb) : /^https?:\/\//.test(row.thumb ?? "") ? await fetch(row.thumb).then((r) => (r.ok ? r.arrayBuffer().then((a) => new Uint8Array(a)) : null)).catch(() => null) : null;
            const thumb = lockedThumb ? `data:image/jpeg;base64,${b64(await openBytes(k.key, lockedThumb))}` : "";
            o = { body: payload.t ?? "", thumb, media: payload.m ?? null, audio: payload.a, locked: false };
          }
        } catch {
          // Stays locked.
        }
        // Only remember what opened: a key that turns up later (unlocked) gets another go.
        if (!o.locked) opened.set(sig, o);
      }
      return { ...row, body: o.body, thumb: o.thumb || (row.thumb && !row.thumb.startsWith(OCTET) && !/^https?:\/\//.test(row.thumb) ? row.thumb : ""), media: o.media, locked: o.locked };
    }),
  );
}

/** Locked messages as they came (by id), for opening their files after they're shown opened. */
const sealedRows = new Map<string, { fromId: string; body: string; kind: string; imported?: { byId: string } | null }>();
export function rememberSealed(rows: ChatMessage[]) {
  for (const r of rows) if (r.sealed && r.body.startsWith('{"e":1')) sealedRows.set(r.id, { fromId: r.fromId, body: r.body, kind: r.kind, imported: r.imported ?? null });
}

/**
 * A chat's photo, voice note, video or file, ready to use: `got` is what the server gave (a data:
 * URL, or a link). Not locked: as it is. Locked: fetched, opened, and given back as a data: URL (or,
 * with `blob`, an object URL: better for a big video).
 */
/** What kind of picture these bytes really are (brought-in photos aren't always JPEGs). */
export function pictureKind(b: Uint8Array): string {
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(4, 0x66, 0x74, 0x79, 0x70)) {
    const brand = String.fromCharCode(...b.slice(8, 12));
    return brand.startsWith("avi") ? "image/avif" : "image/heic";
  }
  return "image/jpeg";
}

export async function chatFile(userId: string, thread: Thread, id: string, got: string, blob = false): Promise<string> {
  const row = sealedRows.get(id);
  if (!row || thread.kind !== "friend") return got;
  const k = await keyFor(userId, thread.id, row);
  if (!k) throw new Error("This device doesn't have the key for that. Open encryption with your passphrase.");
  const bytes = got.startsWith("data:") ? dataBytes(got) : new Uint8Array(await (await fetch(got)).arrayBuffer());
  const plain = await openBytes(k.key, bytes);
  const payload = JSON.parse(td.decode(await openBytes(k.key, unb64(k.env.d)))) as { a?: string; m?: { type?: string; gz?: boolean } };
  // A packed file stays packed (the opener unpacks it); otherwise its real type.
  const type = row.kind === "photo" ? pictureKind(plain) : row.kind === "voice" ? (payload.a ?? "audio/webm") : payload.m?.gz ? "application/gzip" : (payload.m?.type ?? "application/octet-stream");
  if (blob) return URL.createObjectURL(new Blob([buf(plain)], { type }));
  return `data:${type};base64,${b64(plain)}`;
}

// --- Earlier messages, encrypted once the chat is

const sealingNow = new Set<string>();

/**
 * Encrypts what was said before encryption was on (e2e-past.ts): every plain text, photo, voice
 * note, video and file in the chat, read here, locked with the chat's key and swapped in on the
 * server (the plain files deleted). Either phone may do it; the other's lock opens just the same.
 * `step` hears how far it's got. Returns how many were locked (0: nothing to do, or not now).
 */
export async function sealEarlier(userId: string, friendId: string, step?: (done: number, total: number) => void): Promise<number> {
  if (sealingNow.has(friendId)) return 0;
  sealingNow.add(friendId);
  try {
    const k = await sendingKey(userId, friendId).catch(() => null);
    if (!k) return 0;
    const thread: Thread = { kind: "friend", id: friendId };
    const { loadThreadPhoto, startUpload } = await import("@/lib/messages");
    const { plainToSeal } = await import("@/lib/e2e-past");
    // Asked a hundred at a time (oldest first) until none are left.
    let first = await plainToSeal({ data: { friendId } });
    if (!first.rows.length) return 0;
    const total = first.left;
    const { getFile } = await import("@/lib/file-get");
    const { put } = await import("@/lib/chat-media");
    const { sealEarlier: swap } = await import("@/lib/e2e-past");
    const lockUrl = async (url: string) => (url.startsWith("data:") ? OCTET + b64(await lockBytes(k.key, dataBytes(url))) : "");
    let batch: Record<string, string>[] = [];
    let size = 0;
    let done = 0;
    const flush = async () => {
      if (!batch.length) return;
      done += (await swap({ data: { friendId, rows: batch } })).done;
      batch = [];
      size = 0;
    };
    let n = 0;
    const failed = new Set<string>();
    for (let round = 0; round < 5000 && first.rows.length; round++) {
     const fresh = first.rows.filter((m) => !failed.has(m.id));
     if (!fresh.length) break;
     for (const m of fresh) {
      step?.(n++, total);
      try {
        const media = m.media;
        const payload: Record<string, unknown> = { t: m.body };
        let image = "";
        let ref = "";
        if (m.kind === "photo" || m.kind === "voice") {
          const file = await getFile((link) => loadThreadPhoto({ data: { thread, id: m.id, link } }));
          if (m.kind === "voice") payload.a = typeOf(file);
          image = await lockUrl(file);
        } else if (m.kind === "video" || m.kind === "file") {
          if (media) payload.m = media;
          const link = (await loadThreadPhoto({ data: { thread, id: m.id, link: true } })).image;
          const bytes = new Uint8Array(await (await fetch(link)).arrayBuffer());
          const locked = new Blob([buf(await lockBytes(k.key, bytes))], { type: "application/octet-stream" });
          const up = await startUpload({ data: { thread, kind: m.kind, type: "application/octet-stream", size: locked.size, name: "locked.bin", gz: media?.gz === true } });
          await put(m.id, up.url, locked, "application/octet-stream", () => undefined);
          ref = up.key;
        }
        const d = b64(await lockBytes(k.key, te.encode(JSON.stringify(payload))));
        const row = { id: m.id, body: `{"e":1,"s":"${k.s}","r":"${k.r}","d":"${d}"}`, thumb: m.thumb ? await lockUrl(m.thumb) : "", image, ref };
        const bytes = row.body.length + row.thumb.length + row.image.length;
        if (batch.length >= 40 || (batch.length && size + bytes > 3_000_000)) await flush();
        batch.push(row);
        size += bytes;
      } catch {
        // That one stays as it was (a file gone, no signal): tried again next time the chat opens.
        failed.add(m.id);
      }
     }
     await flush();
     first = await plainToSeal({ data: { friendId } });
    }
    await flush();
    step?.(total, total);
    opened.clear();
    return done;
  } finally {
    sealingNow.delete(friendId);
  }
}
