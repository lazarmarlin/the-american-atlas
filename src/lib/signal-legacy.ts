/**
 * Signal for Android's older backups: one "signal-YYYY-MM-DD-HH-MM-SS.backup"
 * file, opened with the 30-digit passphrase Signal showed when backups were
 * turned on. Read in the browser, a piece at a time (they can be gigabytes).
 *
 *  - The file starts with a plain Header frame (iv, salt, version).
 *  - The passphrase is stretched with 250,000 rounds of SHA-512 (salted once),
 *    then HKDF-SHA256(info "Backup Export") gives a 32-byte cipher key and a 32-byte MAC key.
 *  - Every frame after that is AES-CTR, with a counter (the IV's first 4 bytes) that
 *    goes up by one per frame, and a 10-byte HMAC-SHA256. From version 1 the frame's
 *    length is encrypted too.
 *  - Frames are mostly the SQL of Signal's database (CREATE TABLE … / INSERT INTO … VALUES (?,…)),
 *    plus attachments, each straight after its frame.
 *
 * Only texts and photos come out of it, as read-only history.
 */
import { sha512 } from "@noble/hashes/sha2.js";
import { PbReader } from "@/lib/signal-pb";
import { hkdf } from "@/lib/signal-backup";

const subtle = () => globalThis.crypto.subtle;
const buf = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;
const te = new TextEncoder();

/** Reads a Blob from the front, a chunk at a time. */
class BlobReader {
  private chunk = new Uint8Array(0);
  private chunkAt = 0;
  pos = 0;
  constructor(private blob: Blob) {}

  get size() {
    return this.blob.size;
  }

  async read(n: number): Promise<Uint8Array> {
    if (n < 0 || this.pos + n > this.blob.size) throw new Error("The backup file is cut off.");
    const local = this.pos - this.chunkAt;
    if (local >= 0 && local + n <= this.chunk.length) {
      this.pos += n;
      return this.chunk.subarray(local, local + n);
    }
    if (n > 1 << 20) {
      const out = new Uint8Array(await this.blob.slice(this.pos, this.pos + n).arrayBuffer());
      this.pos += n;
      return out;
    }
    this.chunkAt = this.pos;
    this.chunk = new Uint8Array(await this.blob.slice(this.pos, Math.min(this.blob.size, this.pos + (2 << 20))).arrayBuffer());
    return this.read(n);
  }

  skip(n: number) {
    if (this.pos + n > this.blob.size) throw new Error("The backup file is cut off.");
    this.pos += n;
  }
}

const int32 = (b: Uint8Array) => ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;

/** The 30 digits, however they were typed (spaces, dashes). */
export function readPassphrase(typed: string): string | null {
  const digits = typed.replace(/\D/g, "");
  return digits.length === 30 ? digits : null;
}

export function stretchPassphrase(passphrase: string, salt: Uint8Array | null): Uint8Array {
  const input = te.encode(passphrase);
  let hash = input;
  for (let i = 0; i < 250_000; i++) {
    const h = sha512.create();
    if (i === 0 && salt) h.update(salt);
    h.update(hash);
    h.update(input);
    hash = h.digest();
  }
  return hash.slice(0, 32);
}

type Row = Record<string, unknown>;

/** Column names from a CREATE TABLE statement, in order. */
export function columnsOf(create: string): { table: string; columns: string[] } | null {
  const m = /^\s*create\s+(?:virtual\s+)?table\s+(?:if\s+not\s+exists\s+)?["'`[]?([\w]+)["'`\]]?\s*\(([\s\S]*)\)\s*$/i.exec(create);
  if (!m) return null;
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of m[2]) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  const columns = parts
    .map((p) => p.trim())
    .filter((p) => p && !/^(primary\s+key|unique|foreign\s+key|check|constraint)\b/i.test(p))
    .map((p) => p.split(/\s+/)[0].replace(/^["'`[]|["'`\]]$/g, ""));
  return { table: m[1].toLowerCase(), columns };
}

const KEEP = new Set(["recipient", "thread", "message", "sms", "mms", "attachment", "part", "groups"]);

export type LegacyProgress = { at: number; size: number };

export type LegacyResult = {
  chats: { id: string; title: string; group: boolean; items: { at: number; mine: boolean; from: string; text: string; photos: string[] }[] }[];
  /** Photos in it (whether or not they were kept) and their size in bytes. */
  photoCount: number;
  photoBytes: number;
};

/**
 * Reads the backup. `keepPhoto` is handed each photo's bytes as it comes past
 * and returns a key to find it again later. Without it, photos are only counted
 * (their messages get "att:<row>" in their place), which is much quicker.
 */
export async function readLegacyBackup(
  file: Blob,
  typedPassphrase: string,
  keepPhoto: ((bytes: Uint8Array, type: string) => Promise<string>) | null,
  progress?: (p: LegacyProgress) => void,
): Promise<LegacyResult> {
  const passphrase = readPassphrase(typedPassphrase);
  if (!passphrase) throw new Error("A Signal backup passphrase is 30 digits.");
  const r = new BlobReader(file);
  const headerLen = int32(await r.read(4));
  if (headerLen <= 0 || headerLen > 4096) throw new Error("That isn't a Signal .backup file.");
  const header = new PbReader(await r.read(headerLen)).msg(1);
  const iv = header?.bytes(1)?.slice();
  if (!header || !iv || iv.length !== 16) throw new Error("That isn't a Signal .backup file.");
  const version = header.num(3);
  if (version > 1) throw new Error("This backup is from a newer Signal than this app can read.");

  // Give the page a moment to show "Opening…" before the long stretch.
  await new Promise((res) => setTimeout(res, 30));
  const key = stretchPassphrase(passphrase, header.bytes(2));
  const derived = await hkdf(key, "Backup Export", 64);
  const aes = await subtle().importKey("raw", buf(derived.slice(0, 32)), "AES-CTR", false, ["decrypt"]);
  const macKey = await subtle().importKey("raw", buf(derived.slice(32)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  let counter = int32(iv);

  const nextIv = () => {
    const c = counter++ >>> 0;
    iv[0] = c >>> 24;
    iv[1] = (c >>> 16) & 255;
    iv[2] = (c >>> 8) & 255;
    iv[3] = c & 255;
    return iv.slice();
  };
  const ctr = async (block: Uint8Array, data: Uint8Array) =>
    new Uint8Array(await subtle().decrypt({ name: "AES-CTR", counter: buf(block), length: 128 }, aes, buf(data)));
  const mac10 = async (data: Uint8Array) => new Uint8Array(await subtle().sign("HMAC", macKey, buf(data))).subarray(0, 10);
  const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

  const tables = new Map<string, string[]>();
  const rows = new Map<string, Row[]>();
  const photoOf = new Map<string, string[]>(); // message id → photo keys
  const attachmentRows = new Map<string, Row>(); // attachment row id → row
  let first = true;
  let photoCount = 0;
  let photoBytes = 0;

  for (;;) {
    progress?.({ at: r.pos, size: r.size });
    if (r.pos >= r.size) break;
    const lenBytes = await r.read(4);
    const block = nextIv();
    let frame: Uint8Array;
    if (version >= 1) {
      const lenPlain = await ctr(block, lenBytes);
      const len = int32(lenPlain);
      if (len <= 10 || len > 64 << 20) throw new Error(first ? "That passphrase doesn't open this backup." : "The backup file is damaged.");
      const body = await r.read(len);
      const ct = body.subarray(0, len - 10);
      const macInput = new Uint8Array(4 + ct.length);
      macInput.set(lenBytes);
      macInput.set(ct, 4);
      if (!same(await mac10(macInput), body.subarray(len - 10))) throw new Error(first ? "That passphrase doesn't open this backup." : "The backup file is damaged.");
      // The length used the first 4 bytes of this frame's key stream.
      frame = (await ctr(block, macInput)).subarray(4);
    } else {
      const len = int32(lenBytes);
      if (len <= 10 || len > 64 << 20) throw new Error("The backup file is damaged.");
      const body = await r.read(len);
      const ct = body.subarray(0, len - 10);
      if (!same(await mac10(ct), body.subarray(len - 10))) throw new Error(first ? "That passphrase doesn't open this backup." : "The backup file is damaged.");
      frame = await ctr(block, ct);
    }
    first = false;
    const f = new PbReader(frame);
    if (f.bool(6)) break; // end

    const statement = f.msg(2);
    if (statement) {
      const sql = statement.str(1);
      if (/^\s*create\s+table/i.test(sql)) {
        const t = columnsOf(sql);
        if (t && KEEP.has(t.table)) tables.set(t.table, t.columns);
      } else {
        const m = /^\s*insert\s+into\s+["'`]?(\w+)["'`]?\s+values/i.exec(sql);
        const table = m?.[1].toLowerCase();
        const columns = table ? tables.get(table) : undefined;
        if (table && columns) {
          const row: Row = {};
          statement.msgs(2).forEach((p, i) => {
            const col = columns[i];
            if (!col) return;
            row[col] = p.has(1) ? p.str(1) : p.has(2) ? p.num(2) : p.has(3) ? p.double(3) : p.has(4) ? p.bytes(4) : null;
          });
          if (table === "attachment" || table === "part") attachmentRows.set(String(row._id), row);
          else {
            const list = rows.get(table) ?? [];
            if (table === "message" || table === "sms" || table === "mms") {
              // Only what's needed, so a big history stays small in memory.
              list.push(pick(row, ["_id", "thread_id", "date_sent", "date", "type", "msg_box", "body", "from_recipient_id", "recipient_id", "address", "story_type", "original_message_id", "latest_revision_id", "remote_deleted"]));
            } else list.push(row);
            rows.set(table, list);
          }
        }
      }
      continue;
    }

    // Files ride straight after their frame: attachments (photos kept), stickers and avatars (skipped).
    const att = f.msg(4);
    const sticker = f.msg(8);
    const avatar = f.msg(7);
    const length = att ? att.num(3) : sticker ? sticker.num(2) : avatar ? avatar.num(2) : -1;
    if (length >= 0) {
      const fileIv = nextIv();
      const row = att ? attachmentRows.get(String(att.num(1))) : undefined;
      const type = String(row?.content_type ?? row?.ct ?? "");
      if (att && row && type.startsWith("image/") && length <= 40 << 20) {
        photoCount++;
        photoBytes += length;
      }
      if (att && row && type.startsWith("image/") && length <= 40 << 20 && !keepPhoto) {
        const mid = String(row.message_id ?? row.mid ?? "");
        const list = photoOf.get(mid) ?? [];
        list.push(`att:${att.num(1)}`);
        photoOf.set(mid, list);
        r.skip(length + 10);
      } else if (att && row && type.startsWith("image/") && length <= 40 << 20 && keepPhoto) {
        const ct = await r.read(length);
        const theirs = await r.read(10);
        const macInput = new Uint8Array(16 + ct.length);
        macInput.set(fileIv);
        macInput.set(ct, 16);
        if (same(await mac10(macInput), theirs)) {
          const plain = await ctr(fileIv, ct);
          const keyName = await keepPhoto(plain, type);
          const mid = String(row.message_id ?? row.mid ?? "");
          const list = photoOf.get(mid) ?? [];
          list.push(keyName);
          photoOf.set(mid, list);
        }
      } else r.skip(length + 10);
    }
  }
  return { ...assemble(rows, photoOf), photoCount, photoBytes };
}

function pick(row: Row, keys: string[]): Row {
  const out: Row = {};
  for (const k of keys) if (k in row) out[k] = row[k];
  return out;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : 0);

function nameOf(rec: Row | undefined, groups: Map<string, string>): string {
  if (!rec) return "Someone";
  const g = groups.get(String(rec._id)) || str(rec.group_title);
  if (g) return g;
  const join = (a: unknown, b: unknown) => [str(a), str(b)].filter(Boolean).join(" ");
  return (
    str(rec.nickname_joined_name) ||
    str(rec.system_joined_name) ||
    str(rec.system_display_name) ||
    join(rec.system_given_name, rec.system_family_name) ||
    str(rec.profile_joined_name) ||
    join(rec.profile_given_name, rec.profile_family_name) ||
    str(rec.signal_profile_name) ||
    str(rec.username) ||
    str(rec.e164) ||
    str(rec.phone) ||
    "Someone"
  );
}

function assemble(rows: Map<string, Row[]>, photoOf: Map<string, string[]>): Pick<LegacyResult, "chats"> {
  const recipients = new Map<string, Row>();
  for (const rec of rows.get("recipient") ?? []) recipients.set(String(rec._id), rec);
  const groups = new Map<string, string>();
  for (const g of rows.get("groups") ?? []) if (g.recipient_id != null) groups.set(String(g.recipient_id), str(g.title));
  const threadRecipient = new Map<string, string>();
  for (const t of rows.get("thread") ?? []) {
    const rid = t.recipient_id ?? t.thread_recipient_id ?? t.recipient_ids;
    if (rid != null) threadRecipient.set(String(t._id), String(rid));
  }

  const chats = new Map<string, LegacyResult["chats"][number]>();
  const all = [...(rows.get("message") ?? []), ...(rows.get("sms") ?? []), ...(rows.get("mms") ?? [])];
  for (const m of all) {
    if (num(m.story_type) > 0 || num(m.remote_deleted) > 0) continue;
    // An edited message: only the newest version.
    if (m.latest_revision_id != null && m.latest_revision_id !== "" && num(m.latest_revision_id) > 0) continue;
    const type = num(m.type ?? m.msg_box);
    const base = type & 0x1f;
    if (base < 20 || base > 26) continue; // calls, joins, safety-number changes…
    const mine = base !== 20;
    const thread = String(m.thread_id ?? "");
    const photos = photoOf.get(String(m._id)) ?? [];
    const text = str(m.body).replace(/￼/g, "@");
    if (!text && !photos.length) continue;
    let chat = chats.get(thread);
    if (!chat) {
      const rid = threadRecipient.get(thread);
      const rec = rid ? recipients.get(rid) : undefined;
      chat = { id: thread, title: nameOf(rec, groups), group: !!(rid && groups.has(rid)) || !!str(rec?.group_id), items: [] };
      chats.set(thread, chat);
    }
    const author = m.from_recipient_id ?? m.recipient_id ?? m.address;
    chat.items.push({
      at: num(m.date_sent) || num(m.date),
      mine,
      from: mine ? "You" : nameOf(recipients.get(String(author)), groups),
      text,
      photos,
    });
  }
  const list = [...chats.values()].filter((c) => c.items.length);
  for (const c of list) c.items.sort((a, b) => a.at - b.at);
  return { chats: list.sort((a, b) => (b.items.at(-1)?.at ?? 0) - (a.items.at(-1)?.at ?? 0)) };
}
