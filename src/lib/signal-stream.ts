/**
 * Signal backups too big to hold in memory at once (a hundred thousand messages, thousands of
 * photos), read and written a piece at a time:
 *
 *  - AES-256-CBC a chunk at a time with Web Crypto (which only does whole messages): a middle chunk
 *    is decrypted with one extra block made to look like padding, and encrypted with the padding
 *    block it adds dropped; each chunk's last block is the next one's IV.
 *  - HMAC-SHA256 and gzip as they go (@noble/hashes, fflate).
 *  - What's written collects in Blobs (the browser keeps big ones out of the page's memory, on disk).
 */
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 as nobleSha256 } from "@noble/hashes/sha2.js";
import { Gzip, Inflate, Zip, ZipPassThrough } from "fflate";
import {
  MainParser,
  WRONG_KEY,
  aesCtr,
  backupIdOf,
  backupKeyOf,
  hex,
  messageKeysOf,
  metadataKeyOf,
  paddedSize,
  sealCbc,
  sha256,
  type BackupContents,
  type BackupRecipient,
} from "@/lib/signal-backup";
import { PbReader, concat, pb, readVarint, varint, type PbWriter } from "@/lib/signal-pb";

const subtle = () => globalThis.crypto.subtle;
const buf = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;
const PAD16 = new Uint8Array(16).fill(16);

/** A file's bytes, a piece at a time. */
export type ByteSource = { size: number; chunks: () => AsyncIterable<Uint8Array> };

export function blobSource(blob: Blob, piece = 4 << 20): ByteSource {
  return {
    size: blob.size,
    chunks: async function* () {
      for (let at = 0; at < blob.size; at += piece) yield new Uint8Array(await blob.slice(at, Math.min(blob.size, at + piece)).arrayBuffer());
    },
  };
}

export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    chunks: async function* () {
      for (let at = 0; at < bytes.length; at += 1 << 20) yield bytes.subarray(at, at + (1 << 20));
    },
  };
}

async function cbcKey(raw: Uint8Array) {
  return subtle().importKey("raw", buf(raw), "AES-CBC", false, ["encrypt", "decrypt"]);
}

/** CBC decryption a chunk (a multiple of 16 bytes) at a time; the last chunk keeps its padding. */
class CbcDecrypt {
  constructor(
    private key: CryptoKey,
    private iv: Uint8Array,
  ) {}
  async push(ct: Uint8Array): Promise<Uint8Array> {
    if (!ct.length) return new Uint8Array(0);
    const last = ct.slice(ct.length - 16);
    // A block that decrypts (after this chunk's last block) to sixteen 16s: valid padding, dropped.
    const fake = new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv: buf(last) }, this.key, buf(PAD16))).subarray(0, 16);
    const out = new Uint8Array(await subtle().decrypt({ name: "AES-CBC", iv: buf(this.iv) }, this.key, buf(concat([ct, fake]))));
    this.iv = last;
    return out;
  }
  async final(ct: Uint8Array): Promise<Uint8Array> {
    return new Uint8Array(await subtle().decrypt({ name: "AES-CBC", iv: buf(this.iv) }, this.key, buf(ct)));
  }
}

/** CBC encryption a chunk (a multiple of 16 bytes) at a time; the last chunk gets the padding. */
class CbcEncrypt {
  constructor(
    private key: CryptoKey,
    private iv: Uint8Array,
  ) {}
  async push(pt: Uint8Array): Promise<Uint8Array> {
    if (!pt.length) return new Uint8Array(0);
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv: buf(this.iv) }, this.key, buf(pt))).subarray(0, pt.length);
    this.iv = ct.slice(ct.length - 16);
    return ct;
  }
  async final(pt: Uint8Array): Promise<Uint8Array> {
    return new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv: buf(this.iv) }, this.key, buf(pt)));
  }
}

/** Bytes collected into a Blob as they come (handed over every few megabytes). */
export class BlobSink {
  private parts: BlobPart[] = [];
  private pending: Uint8Array[] = [];
  private pendingSize = 0;
  size = 0;
  push(bytes: Uint8Array) {
    if (!bytes.length) return;
    this.pending.push(bytes.slice());
    this.pendingSize += bytes.length;
    this.size += bytes.length;
    if (this.pendingSize >= 8 << 20) this.flush();
  }
  private flush() {
    if (!this.pending.length) return;
    this.parts.push(new Blob(this.pending.map((p) => buf(p))));
    this.pending = [];
    this.pendingSize = 0;
  }
  blob(type = "application/octet-stream") {
    this.flush();
    return new Blob(this.parts, { type });
  }
}

/** Varint-delimited messages from a stream of bytes, as each one is complete. */
class DelimitedReader {
  private buf: Uint8Array = new Uint8Array(0);
  constructor(private onMessage: (m: Uint8Array) => void) {}
  push(bytes: Uint8Array) {
    this.buf = this.buf.length ? concat([this.buf, bytes]) : bytes.slice();
    let at = 0;
    for (;;) {
      if (at >= this.buf.length) break;
      let len: bigint;
      let start: number;
      try {
        [len, start] = readVarint(this.buf, at);
      } catch {
        break; // its length isn't all here yet
      }
      const end = start + Number(len);
      if (end > this.buf.length) break;
      this.onMessage(this.buf.subarray(start, end));
      at = end;
    }
    this.buf = this.buf.slice(at);
  }
  done() {
    if (this.buf.length) throw new Error("The backup is cut off.");
  }
}

/**
 * Opens a backup's main file a piece at a time and reads it (MainParser): any size. The HMAC is
 * checked at the end; a wrong key shows long before, as the first piece won't unpack.
 */
export async function readBackupStream(recoveryKey: string, metadata: Uint8Array, main: ByteSource, onProgress?: (done: number, total: number) => void): Promise<BackupContents> {
  const backupKey = await backupKeyOf(recoveryKey);
  const meta = new PbReader(metadata);
  const enc = meta.msg(2);
  const iv12 = enc?.bytes(1);
  const encId = enc?.bytes(2);
  if (!iv12 || !encId) throw new Error("This backup's metadata file is missing its ID.");
  const backupId = await aesCtr(await metadataKeyOf(backupKey), iv12, encId);
  const keys = await messageKeysOf(backupKey, backupId);
  const mac = hmac.create(nobleSha256, keys.hmac);
  const aes = await cbcKey(keys.aes);
  if (main.size < 16 + 16 + 32) throw new Error("That file is too short to be a backup.");
  const ctEnd = main.size - 32;

  const parser = new MainParser();
  const frames = new DelimitedReader((m) => parser.frame(m));
  let inflateDone = false;
  const inflate = new Inflate((chunk, final) => {
    frames.push(chunk);
    if (final) inflateDone = true;
  });
  let header: Uint8Array | null = new Uint8Array(0);
  const unpack = (plain: Uint8Array, final = false) => {
    if (inflateDone || (!plain.length && !final)) return;
    if (header) {
      // The gzip header first (10 bytes, and any optional fields after it).
      header = concat([header, plain]);
      if (header.length < 10) return;
      if (header[0] !== 0x1f || header[1] !== 0x8b || header[2] !== 8) throw new Error(WRONG_KEY);
      const flags = header[3];
      let at = 10;
      if (flags & 4) at += 2 + (header[at] | (header[at + 1] << 8));
      if (flags & 8) while (at < header.length && header[at++] !== 0);
      if (flags & 16) while (at < header.length && header[at++] !== 0);
      if (flags & 2) at += 2;
      if (at > header.length) return;
      const rest = header.subarray(at);
      header = null;
      plain = rest;
      if (!plain.length && !final) return;
    }
    // The raw stream stops at its last block: the gzip trailer and any padding after it are ignored.
    inflate.push(plain, final);
  };

  let pos = 0;
  let cbc: CbcDecrypt | null = null;
  let ivBytes: Uint8Array = new Uint8Array(0);
  let pending: Uint8Array = new Uint8Array(0);
  const theirMac: Uint8Array[] = [];
  let sinceReport = 0;
  for await (const chunk of main.chunks()) {
    let piece = chunk;
    const startPos = pos;
    pos += chunk.length;
    // The HMAC's own 32 bytes, at the very end.
    if (pos > ctEnd) {
      const keep = Math.max(0, ctEnd - startPos);
      theirMac.push(piece.slice(keep));
      piece = piece.subarray(0, keep);
    }
    if (!piece.length) continue;
    mac.update(piece);
    if (!cbc) {
      const need = 16 - ivBytes.length;
      ivBytes = concat([ivBytes, piece.subarray(0, need)]);
      piece = piece.subarray(need);
      if (ivBytes.length < 16) continue;
      cbc = new CbcDecrypt(aes, ivBytes);
    }
    pending = pending.length ? concat([pending, piece]) : piece.slice();
    // All but the last block (it carries the padding: done at the end).
    const ready = Math.max(0, Math.floor((pending.length - 16) / 16) * 16);
    if (ready >= 1 << 20 || (ready && pos >= ctEnd)) {
      unpack(await cbc.push(pending.subarray(0, ready)));
      pending = pending.slice(ready);
    }
    sinceReport += chunk.length;
    if (sinceReport >= 4 << 20) {
      sinceReport = 0;
      onProgress?.(pos, main.size);
    }
  }
  if (cbc && pending.length > 16) {
    const ready = pending.length - 16;
    unpack(await cbc.push(pending.subarray(0, ready)));
    pending = pending.slice(ready);
  }
  if (!cbc || pending.length !== 16) throw new Error("The backup is cut off.");
  let last: Uint8Array;
  try {
    last = await cbc.final(pending);
  } catch {
    throw new Error(WRONG_KEY);
  }
  unpack(last, true);
  const mine = mac.digest();
  const theirs = concat(theirMac);
  if (theirs.length !== 32 || !mine.every((b, i) => b === theirs[i])) throw new Error(WRONG_KEY);
  if (!inflateDone) throw new Error("The backup is cut off.");
  frames.done();
  return parser.out;
}

/**
 * Writes a backup a piece at a time, straight into a .zip of a SignalBackups folder:
 * photos as they come (each its own file), frames through gzip and AES into the main file.
 * Recipients must be written before chats, chats before their messages (Signal's rule).
 */
export class BackupStreamWriter {
  private zipSink = new BlobSink();
  private zip!: Zip;
  private zipError: Error | null = null;
  private mainSink = new BlobSink();
  private gzip!: Gzip;
  private gzOut: Uint8Array[] = [];
  private gzFinal = false;
  private enc!: CbcEncrypt;
  private mac!: ReturnType<typeof hmac.create>;
  private iv!: Uint8Array;
  private keys!: { hmac: Uint8Array; aes: Uint8Array };
  private backupId!: Uint8Array;
  private backupKey!: Uint8Array;
  private encPending: Uint8Array = new Uint8Array(0);
  private mediaNames: string[] = [];
  readonly folder: string;
  /** Bytes in the zip so far (a .zip can't pass 4 GB). */
  get size() {
    return this.zipSink.size + this.mainSink.size;
  }

  private constructor(at: Date) {
    const p2 = (n: number) => String(n).padStart(2, "0");
    this.folder = `signal-backup-${at.getUTCFullYear()}-${p2(at.getUTCMonth() + 1)}-${p2(at.getUTCDate())}-${p2(at.getUTCHours())}-${p2(at.getUTCMinutes())}-${p2(at.getUTCSeconds())}`;
  }

  static async open(recoveryKey: string, aci: Uint8Array, info: { selfName: string; app: string }, at = new Date()) {
    const w = new BackupStreamWriter(at);
    w.backupKey = await backupKeyOf(recoveryKey);
    w.backupId = await backupIdOf(w.backupKey, aci);
    w.keys = await messageKeysOf(w.backupKey, w.backupId);
    w.iv = crypto.getRandomValues(new Uint8Array(16));
    w.enc = new CbcEncrypt(await cbcKey(w.keys.aes), w.iv);
    w.mac = hmac.create(nobleSha256, w.keys.hmac);
    w.mac.update(w.iv);
    w.zip = new Zip((err, chunk) => {
      if (err) w.zipError = err;
      else w.zipSink.push(chunk);
    });
    w.gzip = new Gzip({ level: 6 }, (chunk, final) => {
      w.gzOut.push(chunk);
      if (final) w.gzFinal = true;
    });
    const backupInfo = pb()
      .num(1, 1)
      .num(2, Date.now())
      .bytes(3, crypto.getRandomValues(new Uint8Array(32)))
      .str(4, info.app)
      .str(5, info.app)
      .finish();
    await w.write(backupInfo);
    await w.frame(
      pb().msg(
        1,
        pb()
          .bytes(1, crypto.getRandomValues(new Uint8Array(32)))
          .str(4, info.selfName || "Me")
          .msg(9, pb().num(1, true).num(2, true).num(3, true).num(4, true).num(17, 2).num(23, 1).msg(24, pb().num(1, 2).num(2, 2).num(3, 2).num(4, 2)).num(28, 1).num(29, 1)),
      ),
    );
    return w;
  }

  private async write(message: Uint8Array) {
    this.gzip.push(concat([varint(message.length), message]));
    await this.drain(false);
  }

  /** Encrypts what gzip has made so far (whole blocks; the rest waits). */
  private async drain(final: boolean) {
    if (this.gzOut.length) {
      this.encPending = concat([this.encPending, ...this.gzOut]);
      this.gzOut = [];
    }
    if (final) {
      const ct = await this.enc.final(this.encPending);
      this.mac.update(ct);
      this.mainSink.push(ct);
      this.encPending = new Uint8Array(0);
      return;
    }
    if (this.encPending.length < 1 << 20) return;
    const ready = Math.floor(this.encPending.length / 16) * 16;
    const ct = await this.enc.push(this.encPending.subarray(0, ready));
    this.mac.update(ct);
    this.mainSink.push(ct);
    this.encPending = this.encPending.slice(ready);
  }

  async frame(frame: PbWriter) {
    await this.write(frame.finish());
  }

  async recipient(r: BackupRecipient) {
    const w = pb().num(1, r.id);
    if (r.kind === "self") w.msg(5, pb());
    else if (r.kind === "contact") w.msg(2, pb().bytes(1, r.aci ?? null).msg(7, pb()).num(10, true).str(11, r.name).str(18, r.name));
    else if (r.kind === "group") w.msg(3, pb().bytes(1, crypto.getRandomValues(new Uint8Array(32))).num(2, true).msg(5, pb().msg(2, pb().str(1, r.name, true)).num(6, 1)));
    else w.msg(6, pb());
    await this.frame(pb().msg(2, w));
  }

  async chat(id: number, recipientId: number) {
    await this.frame(pb().msg(3, pb().num(1, id).num(2, recipientId)));
  }

  /** A photo into the zip (SignalBackups/files/xx/…), and the pointer its message carries. */
  async photo(data: Uint8Array, meta: { contentType: string; width?: number; height?: number }): Promise<PbWriter> {
    const localKey = crypto.getRandomValues(new Uint8Array(64));
    const plaintextHash = await sha256(data);
    const name = hex(await sha256(concat([plaintextHash, localKey])));
    const padded = new Uint8Array(paddedSize(data.length));
    padded.set(data);
    this.addFile(`SignalBackups/files/${name.slice(0, 2)}/${name}`, await sealCbc(localKey.slice(0, 32), localKey.slice(32), padded));
    this.mediaNames.push(name);
    return pb()
      .str(4, meta.contentType)
      .num(8, meta.width)
      .num(9, meta.height)
      .msg(13, pb().bytes(1, crypto.getRandomValues(new Uint8Array(64))).num(3, data.length, true).bytes(9, localKey).bytes(10, plaintextHash));
  }

  async item(it: { chatId: number; chatRecipientId: number; authorId: number; at: number; outgoing: boolean; text: string; photos: PbWriter[] }) {
    const std = pb();
    if (it.text) std.msg(2, pb().str(1, it.text));
    for (const p of it.photos) std.msg(3, pb().msg(1, p).num(3, true));
    const ci = pb().num(1, it.chatId).num(2, it.authorId).num(3, it.at);
    if (it.outgoing) ci.msg(9, pb().msg(1, pb().num(1, it.chatRecipientId).num(2, it.at).msg(6, pb().num(1, false))).num(2, it.at));
    else ci.msg(8, pb().num(1, it.at).num(3, true));
    ci.msg(11, std);
    await this.frame(pb().msg(4, ci));
  }

  private addFile(path: string, bytes: Uint8Array) {
    const f = new ZipPassThrough(path);
    this.zip.add(f);
    f.push(bytes, true);
    if (this.zipError) throw this.zipError;
  }

  /** Finishes the main file and the zip: the whole .zip, as a Blob. */
  async finish(): Promise<Blob> {
    this.gzip.push(new Uint8Array(0), true);
    if (!this.gzFinal) throw new Error("Couldn't pack the backup.");
    await this.drain(true);
    this.mainSink.push(this.mac.digest());
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const metadata = pb()
      .num(1, 1)
      .msg(2, pb().bytes(1, iv).bytes(2, await aesCtr(await metadataKeyOf(this.backupKey), iv, this.backupId)))
      .finish();
    this.addFile(`SignalBackups/${this.folder}/metadata`, metadata);
    this.addFile(`SignalBackups/${this.folder}/files`, concat(this.mediaNames.flatMap((n) => {
      const m = pb().str(1, n).finish();
      return [varint(m.length), m];
    })));
    // The main file: IV, then the ciphertext, then the HMAC (kept as a Blob, streamed in).
    const main = new Blob([buf(this.iv), this.mainSink.blob()]);
    const f = new ZipPassThrough(`SignalBackups/${this.folder}/main`);
    this.zip.add(f);
    const src = blobSource(main);
    let sent = 0;
    for await (const chunk of src.chunks()) {
      sent += chunk.length;
      f.push(chunk, sent >= main.size);
    }
    if (!main.size) f.push(new Uint8Array(0), true);
    this.zip.end();
    if (this.zipError) throw this.zipError;
    return this.zipSink.blob("application/zip");
  }
}
