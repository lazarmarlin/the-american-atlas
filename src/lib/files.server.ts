/**
 * Pictures and voice notes kept on Cloudflare R2 instead of in the database.
 *
 * The database keeps the row (whose it is, who can see it) and, in the same
 * column the file itself used to fill, a reference: "r2:<key>". Rows from
 * before (or saved while R2 isn't set up) still hold the file inline as a
 * data: URL, and everything reads both.
 *
 * Off until the server has these secrets (then nothing changes at all):
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 * (R2_ENDPOINT overrides the address, for tests.)
 *
 * Reading: the server fetches the file from R2 and hands it to the app as
 * the same data: URL as before, so every app version works unchanged (R2's
 * downloads are free, and the bytes no longer come out of the database).
 * An app that asks for a link gets a signed address instead, the same one
 * all day, so it can download straight from R2.
 */
import { AwsClient } from "aws4fetch";
import { env } from "@/lib/env.server";

export const REF = "r2:";
/** Signed links: dated at the start of the day, good for two days (the same link all day). */
const LINK_SECONDS = 2 * 24 * 3600;

type Setup = { client: AwsClient; base: string };
let setup: Setup | null | undefined;

function r2(): Setup | null {
  if (setup !== undefined) return setup;
  const account = env("R2_ACCOUNT_ID");
  const accessKeyId = env("R2_ACCESS_KEY_ID");
  const secretAccessKey = env("R2_SECRET_ACCESS_KEY");
  const bucket = env("R2_BUCKET");
  if (!accessKeyId || !secretAccessKey || !bucket || (!account && !env("R2_ENDPOINT"))) {
    setup = null;
    return null;
  }
  const endpoint = (env("R2_ENDPOINT") ?? `https://${account}.r2.cloudflarestorage.com`).replace(/\/+$/, "");
  setup = { client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto", retries: 2 }), base: `${endpoint}/${encodeURIComponent(bucket)}` };
  return setup;
}

/** Whether R2 is set up on this server. */
export function filesOn() {
  return r2() != null;
}

export function isRef(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith(REF);
}

function keyOf(ref: string) {
  return ref.slice(REF.length);
}

function urlFor(base: string, key: string) {
  return `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** A data: URL's type and bytes (null if it isn't one). */
function decode(data: string): { type: string; bytes: ArrayBuffer } | null {
  const comma = data.indexOf(",");
  const head = data.slice(0, comma);
  if (!data.startsWith("data:") || comma < 0 || !head.endsWith(";base64")) return null;
  const type = head.slice(5, -";base64".length) || "application/octet-stream";
  const buf = Buffer.from(data.slice(comma + 1), "base64");
  return { type, bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer };
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/aac": "aac" };

/**
 * Keep a file (a data: URL). Returns what to store in its column: "r2:<key>",
 * or the data: URL itself when R2 isn't set up or the upload fails (so a send
 * never fails because of R2).
 */
export async function keepFile(kind: "photo" | "chat" | "voice" | "wall" | "thumb", data: string): Promise<string> {
  const files = r2();
  const file = files && data ? decode(data) : null;
  if (!files || !file) return data;
  const ext = EXT[file.type.split(";")[0]!.trim().toLowerCase()] ?? "bin";
  const key = `${kind}/${crypto.randomUUID()}.${ext}`;
  try {
    const res = await files.client.fetch(urlFor(files.base, key), {
      method: "PUT",
      body: file.bytes,
      headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=31536000, immutable" },
    });
    if (!res.ok) throw new Error(`R2 ${res.status}`);
    return REF + key;
  } catch {
    return data;
  }
}

/** The file as a data: URL, wherever it's kept. */
async function fileData(stored: string): Promise<string> {
  if (!isRef(stored)) return stored;
  const files = r2();
  if (!files) throw new Error("That file isn't available right now.");
  const res = await files.client.fetch(urlFor(files.base, keyOf(stored)));
  if (!res.ok) throw new Error(res.status === 404 ? "That file is gone." : "That file isn't available right now.");
  const type = res.headers.get("content-type") || "application/octet-stream";
  const bytes = Buffer.from(await res.arrayBuffer());
  return `data:${type};base64,${bytes.toString("base64")}`;
}

/** A signed link to the file (the same one all day), or the data: URL itself for a file kept inline. */
export async function fileLink(stored: string, now = Date.now()): Promise<string> {
  if (!isRef(stored)) return stored;
  const files = r2();
  if (!files) throw new Error("That file isn't available right now.");
  const day = new Date(now).toISOString().slice(0, 10).replace(/-/g, "");
  const url = new URL(urlFor(files.base, keyOf(stored)));
  url.searchParams.set("X-Amz-Expires", String(LINK_SECONDS));
  const signed = await files.client.sign(url.toString(), { method: "GET", aws: { signQuery: true, datetime: `${day}T000000Z` } });
  return signed.url;
}

/** What a reader asked for: the file itself (data: URL) or a link. */
export function serveFile(stored: string, link: boolean) {
  return link ? fileLink(stored) : fileData(stored);
}

/** Delete files (references only; inline ones went with their row). Best effort: the weekly sweep catches misses. */
export async function dropFiles(stored: (string | null | undefined)[]) {
  const files = r2();
  if (!files) return;
  const keys = stored.filter(isRef).map(keyOf);
  await Promise.all(keys.map((key) => files.client.fetch(urlFor(files.base, key), { method: "DELETE" }).catch(() => undefined)));
}

/** An upload the phone sends straight to R2 (videos, files): a signed PUT, good for an hour. */
export async function uploadUrl(kind: "video" | "file", ext: string): Promise<{ key: string; url: string }> {
  const files = r2();
  if (!files) throw new Error("Videos and files aren't set up on this server yet.");
  const key = `${kind}/${crypto.randomUUID()}.${ext}`;
  const url = new URL(urlFor(files.base, key));
  url.searchParams.set("X-Amz-Expires", "3600");
  const signed = await files.client.sign(url.toString(), { method: "PUT", aws: { signQuery: true } });
  return { key, url: signed.url };
}

/** Whether a key is in R2, and its size and type (null if it isn't there). */
export async function headFile(key: string): Promise<{ size: number; type: string } | null> {
  const files = r2();
  if (!files) return null;
  const res = await files.client.fetch(urlFor(files.base, key), { method: "HEAD" });
  if (!res.ok) return null;
  return { size: Number(res.headers.get("content-length") ?? 0), type: res.headers.get("content-type") ?? "" };
}

/** One page of the bucket's keys (for the sweep), oldest-first within the page as R2 lists them. */
export async function listFiles(after: string | null, max = 500): Promise<{ keys: { key: string; at: number; size: number }[]; next: string | null }> {
  const files = r2();
  if (!files) return { keys: [], next: null };
  const url = new URL(files.base);
  url.searchParams.set("list-type", "2");
  url.searchParams.set("max-keys", String(max));
  if (after) url.searchParams.set("start-after", after);
  const res = await files.client.fetch(url.toString());
  if (!res.ok) throw new Error(`R2 list ${res.status}`);
  const xml = await res.text();
  const keys = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map((m) => ({
    key: (/<Key>([\s\S]*?)<\/Key>/.exec(m[1]!)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"),
    at: Date.parse(/<LastModified>([\s\S]*?)<\/LastModified>/.exec(m[1]!)?.[1] ?? "") || 0,
    size: Number(/<Size>(\d+)<\/Size>/.exec(m[1]!)?.[1] ?? 0),
  }));
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  return { keys, next: truncated && keys.length ? keys[keys.length - 1]!.key : null };
}

// --- Plain keys (Cryptid Hunt's area files, written by the server).

/** A key's contents as text (null if it isn't there). */
export async function readText(key: string): Promise<string | null> {
  const files = r2();
  if (!files) throw new Error("Cloudflare R2 isn't set up on this server.");
  const res = await files.client.fetch(urlFor(files.base, key));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 ${res.status}`);
  return res.text();
}

export async function writeText(key: string, text: string, type = "application/json") {
  const files = r2();
  if (!files) throw new Error("Cloudflare R2 isn't set up on this server.");
  const res = await files.client.fetch(urlFor(files.base, key), { method: "PUT", body: text, headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400" } });
  if (!res.ok) throw new Error(`R2 ${res.status}`);
}

/** Bytes under a key, kept a year by anyone who caches them (content-named keys never change). */
export async function writeBytes(key: string, bytes: Uint8Array, type: string) {
  const files = r2();
  if (!files) throw new Error("Cloudflare R2 isn't set up on this server.");
  const res = await files.client.fetch(urlFor(files.base, key), { method: "PUT", body: bytes as unknown as ArrayBuffer, headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" } });
  if (!res.ok) throw new Error(`R2 ${res.status}`);
}

/** A signed link to a key (the same one all day). */
export function linkTo(key: string) {
  return fileLink(REF + key);
}
