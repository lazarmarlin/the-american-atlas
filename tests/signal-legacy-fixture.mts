/**
 * An older Signal for Android .backup file, written the way Signal-Android's
 * BackupFrameOutputStream writes one (version 1: encrypted frame lengths),
 * with a small database: a contact, a group, texts, a photo, a voice note, a call
 * and an older edit. Passphrase 12345 12345 12345 12345 12345 12345.
 *
 *   npx tsx --tsconfig tsconfig.json tests/signal-legacy-fixture.mts out.backup
 */
import { writeFileSync } from "node:fs";
import { stretchPassphrase } from "../src/lib/signal-legacy";
import { hkdf } from "../src/lib/signal-backup";
import { pb, concat } from "../src/lib/signal-pb";

/** A real (tiny, 24×16) JPEG, so it can be shown and re-sent. */
export const PHOTO = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDNooor6o+ZCiiigD//2Q=="), (c) => c.charCodeAt(0));

export async function legacyBackup(): Promise<Uint8Array> {
  const T = Date.UTC(2024, 5, 1, 15, 0, 0); // dates in June 2024
  const passphrase = "123451234512345123451234512345";
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const derived = await hkdf(stretchPassphrase(passphrase, salt), "Backup Export", 64);
  const aes = await crypto.subtle.importKey("raw", derived.slice(0, 32), "AES-CTR", false, ["encrypt"]);
  const macKey = await crypto.subtle.importKey("raw", derived.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  let counter = ((iv[0] << 24) | (iv[1] << 16) | (iv[2] << 8) | iv[3]) >>> 0;
  const parts: Uint8Array[] = [];
  const be = (n: number) => Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const header = pb().msg(1, pb().bytes(1, iv).bytes(2, salt).num(3, 1)).finish();
  parts.push(be(header.length), header);
  const nextIv = () => {
    iv.set(be(counter++ >>> 0));
    return iv.slice();
  };
  const ctr = async (block: Uint8Array, data: Uint8Array) => new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CTR", counter: block, length: 128 }, aes, data));
  const frame = async (f: Uint8Array) => {
    const block = nextIv();
    const both = await ctr(block, concat([be(f.length + 10), f]));
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", macKey, both)).subarray(0, 10);
    parts.push(both, mac);
  };
  const file = async (data: Uint8Array) => {
    const block = nextIv();
    const ct = await ctr(block, data);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", macKey, concat([block, ct]))).subarray(0, 10);
    parts.push(ct, mac);
  };
  const sql = (statement: string, params: (string | number | null)[] = []) => {
    const s = pb().str(1, statement);
    for (const p of params) s.msg(2, typeof p === "string" ? pb().str(1, p, true) : typeof p === "number" ? pb().num(2, p, true) : pb().num(5, true));
    return frame(pb().msg(2, s).finish());
  };
  await frame(pb().msg(5, pb().num(1, 200)).finish());
  await sql("CREATE TABLE recipient (_id INTEGER PRIMARY KEY AUTOINCREMENT, e164 TEXT UNIQUE DEFAULT NULL, group_id TEXT, system_joined_name TEXT, profile_joined_name TEXT)");
  await sql("CREATE TABLE thread (_id INTEGER PRIMARY KEY AUTOINCREMENT, date INTEGER DEFAULT 0, recipient_id INTEGER UNIQUE REFERENCES recipient (_id))");
  await sql("CREATE TABLE groups (_id INTEGER PRIMARY KEY, group_id TEXT, recipient_id INTEGER, title TEXT)");
  await sql('CREATE TABLE message (_id INTEGER PRIMARY KEY AUTOINCREMENT, date_sent INTEGER NOT NULL, date_received INTEGER NOT NULL, thread_id INTEGER NOT NULL REFERENCES thread (_id) ON DELETE CASCADE, from_recipient_id INTEGER NOT NULL, type INTEGER NOT NULL, body TEXT, latest_revision_id INTEGER DEFAULT NULL, story_type INTEGER DEFAULT 0, UNIQUE(date_sent, from_recipient_id, thread_id) ON CONFLICT IGNORE)');
  await sql("CREATE TABLE attachment (_id INTEGER PRIMARY KEY AUTOINCREMENT, message_id INTEGER, content_type TEXT, data_size INTEGER)");
  await sql("INSERT INTO recipient VALUES (?,?,?,?,?)", [1, "+15550001", null, null, "Me Myself"]);
  await sql("INSERT INTO recipient VALUES (?,?,?,?,?)", [2, "+15550002", null, "Dana Scully", null]);
  await sql("INSERT INTO recipient VALUES (?,?,?,?,?)", [3, null, "__signal_group__abc", null, null]);
  await sql("INSERT INTO groups VALUES (?,?,?,?)", [1, "__signal_group__abc", 3, "Camping crew"]);
  await sql("INSERT INTO thread VALUES (?,?,?)", [1, 5, 2]);
  await sql("INSERT INTO thread VALUES (?,?,?)", [2, 5, 3]);
  await sql("INSERT INTO message VALUES (?,?,?,?,?,?,?,?,?)", [1, T + 1000, T + 1000, 1, 2, 20 | 0x800000, "The truth is out there", null, 0]);
  await sql("INSERT INTO message VALUES (?,?,?,?,?,?,?,?,?)", [2, T + 2000, T + 2000, 1, 1, 23 | 0x800000, "Here's the cabin", null, 0]);
  await sql("INSERT INTO message VALUES (?,?,?,?,?,?,?,?,?)", [3, T + 3000, T + 3000, 1, 1, 2, null, null, 0]); // a call: skipped
  await sql("INSERT INTO message VALUES (?,?,?,?,?,?,?,?,?)", [4, T + 4000, T + 4000, 2, 2, 20, "Tents packed", null, 0]);
  await sql("INSERT INTO message VALUES (?,?,?,?,?,?,?,?,?)", [5, T + 5000, T + 5000, 2, 2, 20, "old edit", 6, 0]); // an older version: skipped
  await sql("INSERT INTO attachment VALUES (?,?,?,?)", [10, 2, "image/jpeg", PHOTO.length]);
  await frame(pb().msg(4, pb().num(1, 10).num(2, 10).num(3, PHOTO.length)).finish());
  await file(PHOTO);
  await sql("INSERT INTO attachment VALUES (?,?,?,?)", [11, 4, "audio/aac", 3]);
  await frame(pb().msg(4, pb().num(1, 11).num(2, 11).num(3, 3)).finish());
  await file(Uint8Array.of(1, 2, 3));
  await frame(pb().num(6, true).finish());
  return concat(parts);
}

if (process.argv[2]) writeFileSync(process.argv[2], await legacyBackup());
