/**
 * Signal's backup format (the newer "backup v2" / on-device backups), written
 * and read in the browser:
 *
 *  - A 64-character recovery key (Signal's "Account Entropy Pool", letters a–z
 *    and digits) is the only secret. Everything else comes from it with
 *    HKDF-SHA256:
 *      BackupKey        = HKDF(key, info "20240801_SIGNAL_BACKUP_KEY", 32)
 *      metadata key     = HKDF(BackupKey, "20241011_SIGNAL_LOCAL_BACKUP_METADATA_KEY", 32)
 *      MessageBackupKey = HKDF(BackupKey, "20241007_SIGNAL_BACKUP_ENCRYPT_MESSAGE_BACKUP:" ‖ backupId, 64)
 *  - A snapshot folder (SignalBackups/signal-backup-YYYY-MM-DD-HH-MM-SS/) holds
 *      metadata: Metadata { version, EncryptedBackupId { iv, AES-256-CTR(backupId) } }
 *      main:     IV(16) ‖ AES-256-CBC(gzip(BackupInfo, Frame, Frame, …)) ‖ HMAC-SHA256(IV ‖ ciphertext)
 *      files:    the media names this snapshot uses
 *  - Photos sit beside it in SignalBackups/files/<2 hex>/<name>, each
 *    IV ‖ AES-256-CBC(padded plaintext) ‖ HMAC, keyed by its own 64-byte localKey,
 *    named hex(SHA-256(plaintextHash ‖ localKey)).
 *
 * Field numbers are Signal's (Backup.proto, LocalArchive.proto in Signal-Android).
 */
import { gzipSync, inflateSync } from "fflate";
import { PbReader, concat, delimited, pb, readDelimited, type PbWriter } from "@/lib/signal-pb";

const te = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const buf = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;

// ---------- keys ----------

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** A new recovery key: 64 characters, like Signal's. */
export function newRecoveryKey(): string {
  const out: string[] = [];
  while (out.length < 64) {
    for (const b of crypto.getRandomValues(new Uint8Array(96))) {
      // 252 = 7 × 36: no bias.
      if (b < 252 && out.length < 64) out.push(ALPHABET[b % 36]);
    }
  }
  return out.join("");
}

/** Shown in groups of four, the way Signal shows it. */
export function showRecoveryKey(key: string): string {
  return (key.toUpperCase().match(/.{1,4}/g) ?? []).join(" ");
}

/**
 * What someone typed or pasted, back to the 64 characters. Spaces and dashes
 * don't matter, nor capitals; "#" and "=" (how some screens show O and 0) are read back.
 */
export function readRecoveryKey(typed: string): string | null {
  const key = typed.replace(/[\s-]/g, "").replace(/#/g, "o").replace(/=/g, "0").toLowerCase();
  return /^[0-9a-z]{64}$/.test(key) ? key : null;
}

export async function hkdf(ikm: Uint8Array, info: Uint8Array | string, length: number, salt?: Uint8Array): Promise<Uint8Array> {
  const key = await subtle().importKey("raw", buf(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await subtle().deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: buf(salt ?? new Uint8Array(0)), info: buf(typeof info === "string" ? te.encode(info) : info) },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

export async function backupKeyOf(recoveryKey: string): Promise<Uint8Array> {
  return hkdf(te.encode(recoveryKey), "20240801_SIGNAL_BACKUP_KEY", 32);
}

/** A backup ID for an account: HKDF(BackupKey, "20241024_SIGNAL_BACKUP_ID:" ‖ ACI bytes, 16). */
export async function backupIdOf(backupKey: Uint8Array, aci: Uint8Array): Promise<Uint8Array> {
  return hkdf(backupKey, concat([te.encode("20241024_SIGNAL_BACKUP_ID:"), aci]), 16);
}

export async function messageKeysOf(backupKey: Uint8Array, backupId: Uint8Array) {
  const both = await hkdf(backupKey, concat([te.encode("20241007_SIGNAL_BACKUP_ENCRYPT_MESSAGE_BACKUP:"), backupId]), 64);
  return { hmac: both.slice(0, 32), aes: both.slice(32) };
}

export async function metadataKeyOf(backupKey: Uint8Array) {
  return hkdf(backupKey, "20241011_SIGNAL_LOCAL_BACKUP_METADATA_KEY", 32);
}

// ---------- ciphers ----------

export async function aesCtr(key: Uint8Array, iv12: Uint8Array, data: Uint8Array) {
  // A 12-byte nonce then a 32-bit counter from 0 (libsignal's Aes256Ctr32).
  const counter = new Uint8Array(16);
  counter.set(iv12);
  const k = await subtle().importKey("raw", buf(key), "AES-CTR", false, ["encrypt"]);
  return new Uint8Array(await subtle().encrypt({ name: "AES-CTR", counter, length: 32 }, k, buf(data)));
}

async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await subtle().importKey("raw", buf(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await subtle().sign("HMAC", k, buf(data)));
}

function same(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** IV ‖ AES-256-CBC(PKCS7) ‖ HMAC-SHA256(IV ‖ ciphertext). */
export async function sealCbc(aesKey: Uint8Array, hmacKey: Uint8Array, plain: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const k = await subtle().importKey("raw", buf(aesKey), "AES-CBC", false, ["encrypt"]);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv }, k, buf(plain)));
  const body = concat([iv, ct]);
  return concat([body, await hmac(hmacKey, body)]);
}

export async function openCbc(aesKey: Uint8Array, hmacKey: Uint8Array, sealed: Uint8Array, wrongKey: string) {
  if (sealed.length < 16 + 16 + 32) throw new Error("That file is too short to be a backup.");
  const body = sealed.subarray(0, sealed.length - 32);
  if (!same(await hmac(hmacKey, body), sealed.subarray(sealed.length - 32))) throw new Error(wrongKey);
  const k = await subtle().importKey("raw", buf(aesKey), "AES-CBC", false, ["decrypt"]);
  return new Uint8Array(await subtle().decrypt({ name: "AES-CBC", iv: buf(body.subarray(0, 16)) }, k, buf(body.subarray(16))));
}

export async function sha256(data: Uint8Array) {
  return new Uint8Array(await subtle().digest("SHA-256", buf(data)));
}

export function hex(u: Uint8Array) {
  return [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Signal pads attachments to a size bucket (PaddingInputStream.getPaddedSize). */
export function paddedSize(size: number) {
  return Math.max(541, Math.floor(1.05 ** Math.ceil(Math.log(Math.max(size, 1)) / Math.log(1.05))));
}

/** gzip, from where its header ends: the raw stream stops at its last block, so padding after it doesn't matter. */
function gunzip(data: Uint8Array): Uint8Array {
  if (data[0] !== 0x1f || data[1] !== 0x8b || data[2] !== 8) throw new Error("The backup isn't packed the way Signal packs it.");
  const flags = data[3];
  let at = 10;
  if (flags & 4) at += 2 + (data[at] | (data[at + 1] << 8));
  if (flags & 8) while (data[at++] !== 0);
  if (flags & 16) while (data[at++] !== 0);
  if (flags & 2) at += 2;
  return inflateSync(data.subarray(at));
}

// ---------- the backup itself ----------

export type BackupRecipient =
  | { id: number; kind: "self" }
  | { id: number; kind: "contact"; name: string; aci?: Uint8Array | null; phone?: string }
  | { id: number; kind: "group"; name: string }
  | { id: number; kind: "other" };

export type BackupPhoto = {
  /** For a backup being read: where the bytes are (SignalBackups/files/…) and the key to open them. */
  mediaName?: string;
  localKey?: Uint8Array | null;
  /** For a backup being written: the photo itself. */
  data?: Uint8Array;
  contentType: string;
  fileName?: string;
  width?: number;
  height?: number;
  caption?: string;
  size?: number;
};

export type BackupItem = {
  chatId: number;
  authorId: number;
  at: number;
  /** Sent by the account the backup belongs to. */
  outgoing: boolean;
  text: string;
  photos: BackupPhoto[];
  quote?: string;
};

export type BackupContents = {
  name: string;
  backupAt: number;
  app: string;
  recipients: Map<number, BackupRecipient>;
  chats: Map<number, { id: number; recipientId: number }>;
  items: BackupItem[];
  /** Media names the backup lists (its "files" file), if it has one. */
  mediaNames?: string[];
};

function recipientFrame(r: BackupRecipient): PbWriter {
  const w = pb().num(1, r.id);
  if (r.kind === "self") w.msg(5, pb());
  else if (r.kind === "contact")
    w.msg(
      2,
      pb()
        .bytes(1, r.aci ?? null)
        .msg(7, pb()) // registered
        .num(10, true) // profileSharing
        .str(11, r.name)
        .str(18, r.name),
    );
  else if (r.kind === "group")
    w.msg(
      3,
      pb()
        .bytes(1, crypto.getRandomValues(new Uint8Array(32))) // masterKey
        .num(2, true) // whitelisted
        .msg(5, pb().msg(2, pb().str(1, r.name, true)).num(6, 1)), // snapshot.title, version
    );
  else w.msg(6, pb()); // release notes, the only other kind with nothing in it
  return w;
}

/**
 * The plaintext of a backup's main file: BackupInfo then the frames
 * (AccountData first, recipients before chats, chats before their items).
 */
export async function buildMain(input: {
  selfName: string;
  app: string;
  recipients: BackupRecipient[];
  chats: { id: number; recipientId: number }[];
  items: (BackupItem & { photoPointers: { pointer: PbWriter }[] })[];
}): Promise<Uint8Array> {
  const info = pb()
    .num(1, 1) // version
    .num(2, Date.now())
    .bytes(3, crypto.getRandomValues(new Uint8Array(32))) // mediaRootBackupKey
    .str(4, input.app)
    .str(5, input.app);
  const frames: Uint8Array[] = [];
  frames.push(
    pb()
      .msg(1, pb().bytes(1, crypto.getRandomValues(new Uint8Array(32))).str(4, input.selfName || "Me").msg(9, pb().num(1, true).num(2, true).num(3, true).num(4, true).num(17, 2).num(23, 1).msg(24, pb().num(1, 2).num(2, 2).num(3, 2).num(4, 2)).num(28, 1).num(29, 1)))
      .finish(),
  );
  for (const r of input.recipients) frames.push(pb().msg(2, recipientFrame(r)).finish());
  for (const c of input.chats) frames.push(pb().msg(3, pb().num(1, c.id).num(2, c.recipientId)).finish());
  for (const item of input.items) {
    const chat = input.chats.find((c) => c.id === item.chatId);
    const std = pb();
    if (item.text) std.msg(2, pb().str(1, item.text));
    for (const p of item.photoPointers) std.msg(3, pb().msg(1, p.pointer).num(3, true)); // wasDownloaded
    const ci = pb().num(1, item.chatId).num(2, item.authorId).num(3, item.at);
    if (item.outgoing)
      ci.msg(9, pb().msg(1, pb().num(1, chat?.recipientId ?? 0).num(2, item.at).msg(6, pb().num(1, false))).num(2, item.at));
    else ci.msg(8, pb().num(1, item.at).num(3, true));
    ci.msg(11, std);
    frames.push(pb().msg(4, ci).finish());
  }
  return delimited([info.finish(), ...frames]);
}

/**
 * A whole backup, as the files Signal's folder holds (paths inside SignalBackups/).
 * `aci` stands in for the account's ID: it only makes the backup ID.
 */
export async function writeBackup(
  recoveryKey: string,
  aci: Uint8Array,
  content: {
    selfName: string;
    app: string;
    recipients: BackupRecipient[];
    chats: { id: number; recipientId: number }[];
    items: BackupItem[];
  },
  at = new Date(),
): Promise<{ folder: string; files: Record<string, Uint8Array> }> {
  const backupKey = await backupKeyOf(recoveryKey);
  const backupId = await backupIdOf(backupKey, aci);
  const keys = await messageKeysOf(backupKey, backupId);
  const files: Record<string, Uint8Array> = {};
  const mediaNames: string[] = [];

  const items = [];
  for (const item of content.items) {
    const photoPointers = [];
    for (const photo of item.photos) {
      if (!photo.data) continue;
      const localKey = crypto.getRandomValues(new Uint8Array(64));
      const plaintextHash = await sha256(photo.data);
      const name = hex(await sha256(concat([plaintextHash, localKey])));
      const padded = new Uint8Array(paddedSize(photo.data.length));
      padded.set(photo.data);
      files[`files/${name.slice(0, 2)}/${name}`] = await sealCbc(localKey.slice(0, 32), localKey.slice(32), padded);
      mediaNames.push(name);
      const pointer = pb()
        .str(4, photo.contentType)
        .str(7, photo.fileName)
        .num(8, photo.width)
        .num(9, photo.height)
        .str(10, photo.caption)
        .msg(
          13,
          pb()
            .bytes(1, crypto.getRandomValues(new Uint8Array(64))) // transit key: required beside plaintextHash
            .num(3, photo.data.length, true)
            .bytes(9, localKey)
            .bytes(10, plaintextHash),
        );
      photoPointers.push({ pointer });
    }
    items.push({ ...item, photoPointers });
  }

  const plain = await buildMain({ ...content, items });
  const main = await sealCbc(keys.aes, keys.hmac, gzipSync(plain));

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const metadata = pb()
    .num(1, 1)
    .msg(2, pb().bytes(1, iv).bytes(2, await aesCtr(await metadataKeyOf(backupKey), iv, backupId)))
    .finish();

  const p2 = (n: number) => String(n).padStart(2, "0");
  const folder = `signal-backup-${at.getUTCFullYear()}-${p2(at.getUTCMonth() + 1)}-${p2(at.getUTCDate())}-${p2(at.getUTCHours())}-${p2(at.getUTCMinutes())}-${p2(at.getUTCSeconds())}`;
  files[`${folder}/metadata`] = metadata;
  files[`${folder}/main`] = main;
  files[`${folder}/files`] = delimited(mediaNames.map((n) => pb().str(1, n).finish()));
  return { folder, files };
}

export const WRONG_KEY = "That recovery key doesn't open this backup.";

/** Opens a snapshot's metadata and main with the recovery key, and reads what's in it. */
export async function readBackup(recoveryKey: string, metadata: Uint8Array, main: Uint8Array): Promise<BackupContents> {
  const backupKey = await backupKeyOf(recoveryKey);
  const meta = new PbReader(metadata);
  const enc = meta.msg(2);
  const iv = enc?.bytes(1);
  const encId = enc?.bytes(2);
  if (!iv || !encId) throw new Error("This backup's metadata file is missing its ID.");
  const backupId = await aesCtr(await metadataKeyOf(backupKey), iv, encId);
  const keys = await messageKeysOf(backupKey, backupId);
  // Backups uploaded to Signal's servers start with "SBACKUP\x01" and need a token
  // only Signal's servers hold; folder backups don't.
  if (main.length > 8 && new TextDecoder().decode(main.subarray(0, 7)) === "SBACKUP") {
    throw new Error("That's a backup from Signal's servers; only an on-device (folder) backup can be opened here.");
  }
  const plain = gunzip(await openCbc(keys.aes, keys.hmac, main, WRONG_KEY));
  return parseMain(plain);
}

function contactName(c: PbReader): { name: string; phone: string } {
  const join = (a: string, b: string) => [a, b].filter(Boolean).join(" ");
  const nick = c.msg(16);
  const phone = c.num(4) ? `+${c.num(4)}` : "";
  const name =
    (nick ? join(nick.str(1), nick.str(2)) : "") ||
    join(c.str(18), c.str(19)) ||
    c.str(20) ||
    join(c.str(11), c.str(12)) ||
    (c.msg(24) ? join(c.msg(24)!.str(1), c.msg(24)!.str(2)) : "") ||
    c.str(3) ||
    phone ||
    "Someone";
  return { name, phone };
}

/** Reads a backup's frames one at a time (BackupInfo first), into what's in it. */
export class MainParser {
  out: BackupContents = { name: "", backupAt: 0, app: "", recipients: new Map(), chats: new Map(), items: [] };
  private first = true;

  frame(bytes: Uint8Array) {
    const out = this.out;
    const m = new PbReader(bytes);
    if (this.first) {
      this.first = false;
      out.backupAt = m.num(2);
      out.app = m.str(4);
      return;
    }
    const account = m.msg(1);
    if (account) {
      out.name = [account.str(4), account.str(5)].filter(Boolean).join(" ");
      return;
    }
    const r = m.msg(2);
    if (r) {
      const id = r.num(1);
      const contact = r.msg(2);
      const group = r.msg(3);
      if (r.has(5)) out.recipients.set(id, { id, kind: "self" });
      else if (contact) out.recipients.set(id, { id, kind: "contact", ...contactName(contact), aci: contact.bytes(1)?.slice() ?? null });
      else if (group) out.recipients.set(id, { id, kind: "group", name: group.msg(5)?.msg(2)?.str(1) || "Group" });
      else out.recipients.set(id, { id, kind: "other" });
      return;
    }
    const chat = m.msg(3);
    if (chat) {
      out.chats.set(chat.num(1), { id: chat.num(1), recipientId: chat.num(2) });
      return;
    }
    const ci = m.msg(4);
    if (!ci) return;
    // The newest edit, if it was edited (revisions are the older ones).
    const std = ci.msg(11);
    if (!std) return;
    const text = (std.msg(2)?.str(1) ?? "").replace(/\uFFFC/g, "@");
    const photos: BackupPhoto[] = [];
    for (const att of std.msgs(3)) {
      const p = att.msg(1);
      if (!p) continue;
      const type = p.str(4);
      if (!type.startsWith("image/")) continue;
      const loc = p.msg(13);
      // Copies: the frame's bytes go once it's read (a big backup is read a piece at a time).
      const localKey = loc?.bytes(9)?.slice() ?? null;
      const hash = loc?.bytes(10) ?? null;
      photos.push({
        contentType: type,
        fileName: p.str(7),
        width: p.num(8),
        height: p.num(9),
        caption: p.str(10),
        size: loc?.num(3) ?? 0,
        localKey,
        // Named once it's looked up (needs SHA-256, which is async).
        mediaName: hash && localKey ? `${hex(hash)}|${hex(localKey)}` : undefined,
      });
    }
    if (!text && !photos.length) return;
    const quote = std.msg(1)?.msg(3)?.str(1);
    out.items.push({
      chatId: ci.num(1),
      authorId: ci.num(2),
      at: ci.num(3),
      outgoing: ci.has(9),
      text,
      photos,
      quote: quote || undefined,
    });
  }
}

export function parseMain(plain: Uint8Array): BackupContents {
  const parser = new MainParser();
  for (const bytes of readDelimited(plain)) parser.frame(bytes);
  return parser.out;
}

/** A photo's file name in SignalBackups/files/, from what parseMain kept. */
export async function mediaFileOf(photo: BackupPhoto): Promise<string | null> {
  if (!photo.mediaName) return null;
  const [hashHex, keyHex] = photo.mediaName.split("|");
  const bytes = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
  const name = hex(await sha256(concat([bytes(hashHex), bytes(keyHex)])));
  return `files/${name.slice(0, 2)}/${name}`;
}

/** Opens one attachment file with its localKey, cut back to its real size. */
export async function openMediaFile(photo: BackupPhoto, sealed: Uint8Array): Promise<Uint8Array> {
  if (!photo.localKey || photo.localKey.length !== 64) throw new Error("No key for that photo.");
  const plain = await openCbc(photo.localKey.slice(0, 32), photo.localKey.slice(32), sealed, "That photo doesn't open.");
  return photo.size ? plain.subarray(0, photo.size) : plain;
}
