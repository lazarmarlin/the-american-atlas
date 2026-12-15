/**
 * Packs a full account backup into one .zip, on the phone or in the browser (account-export.ts
 * hands over the rows). Pictures and voice notes are downloaded straight from storage and saved
 * as files beside the data; inline pictures (from before storage) are saved as files too.
 *
 *   README.txt              what's in it
 *   account.json            who, when, and every table with its row count
 *   data/<table>.json       your rows in that table
 *   files/<table>/<n>.<ext> each picture or recording, named in its row in place of the file
 *   missing.txt             files that couldn't be downloaded (if any)
 */
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import type { ExportTable } from "@/lib/account-export";

export type BackupProgress = { stage: "data" | "files" | "zip"; done: number; total: number; table?: string };
export type AccountBackup = { blob: Blob; filename: string; tables: number; rows: number; files: number; missing: number };

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "video/mp4": "mp4",
  "application/pdf": "pdf",
};
const extOf = (type: string) => EXT[type.split(";")[0].trim().toLowerCase()] ?? "bin";

type FileJob = { path: string; source: { link: string } | { data: string }; row: Record<string, unknown>; key: string };

function dataUrlBytes(url: string): { bytes: Uint8Array; type: string } | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  const type = m[1] ?? "application/octet-stream";
  if (m[2]) {
    const bin = atob(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, type };
  }
  return { bytes: strToU8(decodeURIComponent(m[3])), type };
}

/** Swap every file in a row (a storage link, or an inline data: URL) for its path in the zip. */
function pullFiles(table: string, row: Record<string, unknown>, jobs: FileJob[]) {
  for (const [key, value] of Object.entries(row)) {
    const n = jobs.length + 1;
    if (value && typeof value === "object" && typeof (value as { file?: unknown }).file === "string") {
      const path = `files/${table}/${n}`;
      jobs.push({ path, source: { link: (value as { file: string }).file }, row, key });
      row[key] = path;
    } else if (typeof value === "string" && value.startsWith("data:") && value.length > 100) {
      const type = /^data:([^;,]+)/.exec(value)?.[1] ?? "";
      const path = `files/${table}/${n}.${extOf(type)}`;
      jobs.push({ path, source: { data: value }, row, key });
      row[key] = path;
    }
  }
}

const README = (name: string, at: string) => `The American Atlas: account backup
${name ? `For ${name}, ` : ""}made ${at}

account.json      your account, and every kind of data in this backup with how many rows
data/*.json       your rows, one file per kind (trips, places, photos, boards, Cryptid Hunt…)
files/            your pictures and recordings; each row names its file in place of the picture
missing.txt       files that couldn't be downloaded when this was made (if there is one)

Passwords, sign-in and push tokens and encryption keys are left out on purpose.
Encrypted chat messages are here as they're stored (locked). For chats you can read,
use Settings → Chats → Export chats.
`;

export async function makeAccountBackup(onProgress: (p: BackupProgress) => void): Promise<AccountBackup> {
  const { accountExportStart, accountExportPage } = await import("@/lib/account-export");
  const start = await accountExportStart();
  const total = start.tables.reduce((n, t) => n + t.rows, 0);

  const parts: Uint8Array[] = [];
  let zipErr: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) zipErr = err;
    else parts.push(chunk);
  });
  const addText = (path: string, text: string) => {
    const entry = new ZipDeflate(path, { level: 6 });
    zip.add(entry);
    entry.push(strToU8(text), true);
  };
  const addBytes = (path: string, bytes: Uint8Array) => {
    // Pictures and recordings are compressed already.
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    entry.push(bytes, true);
  };

  // 1. The data, a table at a time.
  const jobs: FileJob[] = [];
  let rows = 0;
  const tables: (ExportTable & { file: string })[] = [];
  const data: { path: string; rows: Record<string, unknown>[] }[] = [];
  for (const table of start.tables) {
    const all: Record<string, unknown>[] = [];
    let from: number | null = 0;
    while (from !== null) {
      onProgress({ stage: "data", done: rows, total, table: table.name });
      const page: { rows: string; next: number | null } = await accountExportPage({ data: { table: table.name, from } });
      const got = JSON.parse(page.rows) as Record<string, unknown>[];
      for (const row of got) pullFiles(table.name, row, jobs);
      all.push(...got);
      rows += got.length;
      from = page.next;
    }
    data.push({ path: `data/${table.name}.json`, rows: all });
    tables.push({ ...table, rows: all.length, file: `data/${table.name}.json` });
  }

  // 2. The files, a few at a time.
  const missing: string[] = [];
  const done: { path: string; bytes: Uint8Array }[] = [];
  let next = 0;
  let finished = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        let got: { bytes: Uint8Array; type: string } | null;
        if ("data" in job.source) got = dataUrlBytes(job.source.data);
        else if (job.source.link.startsWith("data:")) got = dataUrlBytes(job.source.link);
        else {
          const res = await fetch(job.source.link);
          if (!res.ok) throw new Error(`${res.status}`);
          got = { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get("content-type") ?? "" };
        }
        if (!got) throw new Error("unreadable");
        // A downloaded file's type is known now: its name (and its row) get the extension.
        if (!/\.[a-z0-9]+$/.test(job.path)) job.path = `${job.path}.${extOf(got.type)}`;
        job.row[job.key] = job.path;
        done.push({ path: job.path, bytes: got.bytes });
      } catch {
        missing.push(job.path);
        job.row[job.key] = `${job.path} (missing)`;
      }
      finished++;
      onProgress({ stage: "files", done: finished, total: jobs.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
  for (const file of done) addBytes(file.path, file.bytes);

  onProgress({ stage: "zip", done: 0, total: 1 });
  const name = start.user.name || "";
  addText("README.txt", README(name, start.at));
  addText(
    "account.json",
    JSON.stringify({ app: "The American Atlas", made: start.at, user: start.user, tables, files: done.length, missing: missing.length }, null, 1),
  );
  for (const table of data) addText(table.path, JSON.stringify(table.rows, null, 1));
  if (missing.length) addText("missing.txt", missing.join("\n") + "\n");
  zip.end();
  if (zipErr) throw zipErr;

  const day = start.at.slice(0, 10);
  return {
    blob: new Blob(parts as BlobPart[], { type: "application/zip" }),
    filename: `american-atlas-backup-${day}.zip`,
    tables: tables.length,
    rows,
    files: done.length,
    missing: missing.length,
  };
}
