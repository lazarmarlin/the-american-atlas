/**
 * Chat backups, in Signal's format (signal-backup.ts):
 *
 *  - Export: chats (all, or one) read from the server page by page, encrypted
 *    chats opened on this phone first, then written as a Signal folder backup
 *    (SignalBackups/signal-backup-…/{metadata,main,files} and SignalBackups/files/…)
 *    in a .zip, locked with a new 64-character recovery key. Texts and photos;
 *    places, trips and other cards as a line of text; voice notes, videos and
 *    files left out.
 *  - Import: one of those, a Signal on-device backup (the SignalBackups folder,
 *    or a .zip of it) with its recovery key, or an older Signal .backup file with
 *    its 30-digit passphrase. What's in it is kept on this phone as read-only
 *    history (Settings › Chats › Backups); nothing goes to the server.
 */
import { zipSync } from "fflate";
import { kvStore } from "@/lib/idb-kv";
import { PAGE_SIZE, listThread, loadThreadPhoto, type ChatMessage, type Thread } from "@/lib/messages";
import { hex, mediaFileOf, newRecoveryKey, openMediaFile, readBackup, readRecoveryKey, sha256, writeBackup, type BackupItem, type BackupRecipient } from "@/lib/signal-backup";

const store = kvStore("atlas-history");

export type BackupStep = { label: string; done: number; total: number };

// ---------- export ----------

export type ExportChat = { thread: Thread; title: string };

function cardText(m: ChatMessage): string {
  switch (m.kind) {
    case "text":
      return m.body;
    case "link":
      return m.body;
    case "photo":
      return m.body.trim();
    case "place":
      return m.place ? `Place: ${m.place.name}${m.place.state ? `, ${m.place.state}` : ""}` : "A place";
    case "trip":
      return m.trip ? `Trip: ${m.trip.name}` : "A trip";
    case "trail":
      return m.trail ? `Trail: ${m.trail.name}` : "A trail";
    case "here":
      return m.here ? `I'm here: ${m.here.label}` : "I'm here";
    case "day":
      return m.day ? `Day: ${m.day.day}` : "A day";
    case "board":
      return m.board ? `Board: ${m.board.title}` : "A board";
    case "poll":
      return m.poll ? `Poll: ${m.poll.q} (${m.poll.options.join(" / ")})` : "A poll";
    case "where":
      return "Where am I?";
    case "sticker":
      return "Sticker";
    default:
      return "";
  }
}

const SKIPPED = new Set(["voice", "video", "file"]);

async function aciOf(userId: string) {
  return (await sha256(new TextEncoder().encode(`atlas-user:${userId}`))).slice(0, 16);
}

function dataUrlBytes(url: string): { bytes: Uint8Array; type: string } {
  const comma = url.indexOf(",");
  const type = /^data:([^;,]+)/.exec(url)?.[1] ?? "image/jpeg";
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type };
}

async function photoBytes(meId: string, thread: Thread, m: ChatMessage): Promise<{ bytes: Uint8Array; type: string } | null> {
  try {
    const { getFile } = await import("@/lib/file-get");
    let url = await getFile((link) => loadThreadPhoto({ data: { thread, id: m.id, link } }));
    if (m.sealed) url = await (await import("@/lib/e2e-client")).chatFile(meId, thread, m.id, url);
    if (url.startsWith("data:")) return dataUrlBytes(url);
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type || "image/jpeg" };
  } catch {
    // The full photo is gone: its preview, if the message has one.
    return m.thumb?.startsWith("data:image/") ? dataUrlBytes(m.thumb) : null;
  }
}

async function imageSize(bytes: Uint8Array, type: string): Promise<{ width?: number; height?: number }> {
  try {
    const bmp = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer], { type }));
    const out = { width: bmp.width, height: bmp.height };
    bmp.close();
    return out;
  } catch {
    return {};
  }
}

/** Every message in a chat, oldest first, opened if encrypted. */
async function wholeChat(meId: string, thread: Thread): Promise<ChatMessage[]> {
  const all: ChatMessage[] = [];
  let before: string | undefined;
  for (let guard = 0; guard < 2000; guard++) {
    const page = await listThread({ data: { thread, media: true, ...(before ? { before } : {}) } });
    if (!page.length) break;
    all.unshift(...page);
    if (page.length < PAGE_SIZE) break;
    before = page[0].id;
  }
  if (thread.kind === "friend" && all.some((m) => m.sealed)) {
    const { openRows } = await import("@/lib/e2e-client");
    return openRows(meId, thread.id, all);
  }
  return all;
}

export type ExportResult = { key: string; zip: Uint8Array; filename: string; messages: number; photos: number; locked: number };

export async function exportChats(meId: string, meName: string, chats: ExportChat[], step: (s: BackupStep) => void): Promise<ExportResult> {
  const recipients: BackupRecipient[] = [{ id: 1, kind: "self" }];
  const people = new Map<string, number>(); // user id → recipient id
  const personFor = async (userId: string, name: string) => {
    let id = people.get(userId);
    if (!id) {
      id = recipients.length + 1;
      people.set(userId, id);
      recipients.push({ id, kind: "contact", name: name || "Friend", aci: await aciOf(userId) });
    }
    return id;
  };
  const backupChats: { id: number; recipientId: number }[] = [];
  const items: BackupItem[] = [];
  let photos = 0;
  let locked = 0;

  for (const [i, chat] of chats.entries()) {
    step({ label: `Reading ${chat.title}`, done: i, total: chats.length });
    const rows = await wholeChat(meId, chat.thread);
    const recipientId =
      chat.thread.kind === "friend"
        ? await personFor(chat.thread.id, chat.title)
        : (() => {
            const id = recipients.length + 1;
            recipients.push({ id, kind: "group", name: chat.title || "Trip chat" });
            return id;
          })();
    const chatId = backupChats.length + 1;
    backupChats.push({ id: chatId, recipientId });
    for (const [n, m] of rows.entries()) {
      if (SKIPPED.has(m.kind)) continue;
      if (m.locked) {
        locked++;
        continue;
      }
      const mine = m.fromId === meId;
      const authorId = mine ? 1 : await personFor(m.fromId, m.fromName);
      const item: BackupItem = { chatId, authorId, at: m.at, outgoing: mine, text: cardText(m), photos: [] };
      if (m.kind === "photo") {
        step({ label: `Photos from ${chat.title}`, done: n, total: rows.length });
        const got = await photoBytes(meId, chat.thread, m);
        if (got) {
          item.photos.push({ data: got.bytes, contentType: got.type, ...(await imageSize(got.bytes, got.type)) });
          photos++;
        }
      }
      if (item.text || item.photos.length) items.push(item);
    }
  }

  step({ label: "Locking the backup", done: chats.length, total: chats.length });
  const key = newRecoveryKey();
  const { files, folder } = await writeBackup(key, await aciOf(meId), { selfName: meName, app: "The American Atlas", recipients, chats: backupChats, items });
  const zipped: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const [path, bytes] of Object.entries(files)) zipped[`SignalBackups/${path}`] = [bytes, { level: 0 }];
  const zip = zipSync(zipped);
  const one = chats.length === 1 ? `-${chats[0].title.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "chat"}` : "";
  return { key, zip, filename: `${folder}${one}.zip`, messages: items.length, photos, locked };
}

// ---------- imported history (on this phone) ----------

export type HistoryImport = {
  id: string;
  /** What was imported: the file's name. */
  name: string;
  source: "signal" | "signal-old" | "atlas";
  at: number;
  chats: { id: string; title: string; group: boolean; count: number; last: number }[];
  photos: number;
};

export type HistoryItem = { at: number; mine: boolean; from: string; text: string; photos: string[]; quote?: string };

export async function listImports(): Promise<HistoryImport[]> {
  return (await store.get<HistoryImport[]>("index")) ?? [];
}

export async function importedChat(importId: string, chatId: string): Promise<HistoryItem[]> {
  return (await store.get<HistoryItem[]>(`chat:${importId}:${chatId}`)) ?? [];
}

export async function importedPhoto(key: string): Promise<Blob | null> {
  return (await store.get<Blob>(key)) ?? null;
}

export async function deleteImport(id: string) {
  const all = await listImports();
  const imp = all.find((x) => x.id === id);
  await store.put(
    "index",
    all.filter((x) => x.id !== id),
  );
  if (!imp) return;
  const keys = imp.chats.map((c) => `chat:${id}:${c.id}`);
  for (let n = 1; n <= imp.photos; n++) keys.push(`ph:${id}:${n}`);
  await store.drop(keys);
}

// ---------- import ----------

/** A picked file or folder: paths (inside the folder or .zip) and a way to read each. */
type Source = Map<string, { open: () => Promise<Uint8Array> }>;

export type ImportKind = "legacy" | "folder" | "unknown";

/** What the picked files look like, so the right secret can be asked for. */
export function kindOf(files: File[]): ImportKind {
  if (files.length === 1 && /\.backup$/i.test(files[0].name)) return "legacy";
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) return "folder";
  if (files.some((f) => /(^|\/)main$/.test(f.webkitRelativePath || f.name))) return "folder";
  return "unknown";
}

async function sourceOf(files: File[]): Promise<Source> {
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    const { readZip } = await import("@/lib/zip-read");
    return readZip(files[0]);
  }
  const out: Source = new Map();
  for (const f of files) out.set(f.webkitRelativePath || f.name, { open: async () => new Uint8Array(await f.arrayBuffer()) });
  return out;
}

export async function importBackup(files: File[], secret: string, step: (s: BackupStep) => void): Promise<HistoryImport> {
  const kind = kindOf(files);
  if (kind === "unknown") throw new Error("Pick a Signal backup: the SignalBackups folder, a .zip of it, or a .backup file.");
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  let photoCount = 0;
  const keepPhoto = async (bytes: Uint8Array, type: string) => {
    photoCount++;
    const key = `ph:${id}:${photoCount}`;
    await store.put(key, new Blob([bytes.slice().buffer as ArrayBuffer], { type }));
    return key;
  };

  let chats: { id: string; title: string; group: boolean; items: HistoryItem[] }[];
  let source: HistoryImport["source"];
  const name = files.length === 1 ? files[0].name : (files[0].webkitRelativePath.split("/")[0] || "SignalBackups");

  try {
    if (kind === "legacy") {
      const { readLegacyBackup } = await import("@/lib/signal-legacy");
      step({ label: "Opening the backup (this takes a moment)", done: 0, total: files[0].size });
      const r = await readLegacyBackup(files[0], secret, keepPhoto, (p) => step({ label: "Reading the backup", done: p.at, total: p.size }));
      chats = r.chats;
      source = "signal-old";
    } else {
      const key = readRecoveryKey(secret);
      if (!key) throw new Error("A recovery key is 64 letters and numbers.");
      step({ label: "Finding the backup", done: 0, total: 1 });
      const src = await sourceOf(files);
      // The newest snapshot: …/signal-backup-YYYY-MM-DD-HH-MM-SS/main (not a half-written "-tmp" one).
      const mains = [...src.keys()].filter((p) => /(^|\/)signal-backup-[^/]+\/main$/.test(p) && !/-tmp\/main$/i.test(p)).sort();
      const mainPath = mains.at(-1);
      if (!mainPath) throw new Error("There's no Signal backup in that. Pick the SignalBackups folder, or a .zip of it.");
      const snapshot = mainPath.slice(0, -"main".length);
      const root = snapshot.replace(/signal-backup-[^/]+\/$/, "");
      const meta = src.get(`${snapshot}metadata`);
      if (!meta) throw new Error("That backup is missing its metadata file.");
      step({ label: "Opening the backup", done: 0, total: 1 });
      const contents = await readBackup(key, await meta.open(), await src.get(mainPath)!.open());
      source = /american atlas/i.test(contents.app) ? "atlas" : "signal";
      const titleOf = (rid: number) => {
        const r = contents.recipients.get(rid);
        if (!r) return "Chat";
        if (r.kind === "self") return "Note to self";
        if (r.kind === "contact" || r.kind === "group") return r.name;
        return "Signal";
      };
      const byChat = new Map<number, HistoryItem[]>();
      const total = contents.items.reduce((n, it) => n + it.photos.length, 0);
      let seen = 0;
      for (const it of contents.items) {
        const photos: string[] = [];
        for (const p of it.photos) {
          seen++;
          if (seen % 5 === 0) step({ label: "Opening photos", done: seen, total });
          const path = await mediaFileOf(p);
          const file = path ? src.get(`${root}${path}`) : undefined;
          if (!file) continue;
          try {
            photos.push(await keepPhoto(await openMediaFile(p, await file.open()), p.contentType));
          } catch {
            // That one didn't open: the rest still come in.
          }
        }
        const author = contents.recipients.get(it.authorId);
        const from = it.outgoing || author?.kind === "self" ? "You" : author && "name" in author ? author.name : "Someone";
        const text = [it.text, ...it.photos.map((p) => p.caption).filter(Boolean)].filter(Boolean).join("\n");
        const list = byChat.get(it.chatId) ?? [];
        list.push({ at: it.at, mine: it.outgoing, from, text: text || (photos.length ? "" : "Photo"), photos, ...(it.quote ? { quote: it.quote } : {}) });
        byChat.set(it.chatId, list);
      }
      chats = [...byChat.entries()].map(([chatId, items]) => {
        const chat = contents.chats.get(chatId);
        const rec = chat ? contents.recipients.get(chat.recipientId) : undefined;
        return { id: String(chatId), title: chat ? titleOf(chat.recipientId) : "Chat", group: rec?.kind === "group", items };
      });
    }
  } catch (err) {
    // Nothing half-kept.
    const keys: string[] = [];
    for (let n = 1; n <= photoCount; n++) keys.push(`ph:${id}:${n}`);
    await store.drop(keys);
    throw err;
  }

  if (!chats.length) throw new Error("That backup has no texts or photos in it.");
  step({ label: "Keeping it on this phone", done: 1, total: 1 });
  for (const c of chats) await store.put(`chat:${id}:${c.id}`, c.items);
  const record: HistoryImport = {
    id,
    name,
    source,
    at: Date.now(),
    photos: photoCount,
    chats: chats
      .map((c) => ({ id: c.id, title: c.title, group: c.group, count: c.items.length, last: c.items.at(-1)?.at ?? 0 }))
      .sort((a, b) => b.last - a.last),
  };
  await store.put("index", [record, ...(await listImports())]);
  return record;
}

// ---------- imported history into a chat here ----------

/** The people (other than you) who wrote in an imported chat, by their Signal name. */
export async function sendersOf(importId: string, chatId: string): Promise<{ name: string; count: number }[]> {
  const counts = new Map<string, number>();
  for (const it of await importedChat(importId, chatId)) if (!it.mine) counts.set(it.from, (counts.get(it.from) ?? 0) + 1);
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

/**
 * A best first guess at who's who: the same name (or first name). A Signal chat with one
 * other person going into a chat with one friend: that friend.
 */
export function guessMatch(senders: string[], people: { id: string; name: string }[], oneOnOne = false): Record<string, string | null> {
  const norm = (s: string) => s.trim().toLowerCase();
  const first = (s: string) => norm(s).split(/\s+/)[0] ?? "";
  const out: Record<string, string | null> = {};
  for (const s of senders) {
    const hit = people.find((p) => norm(p.name) === norm(s)) ?? people.find((p) => first(p.name) && first(p.name) === first(s));
    out[s] = hit?.id ?? null;
  }
  if (oneOnOne && senders.length === 1 && people.length === 1 && !out[senders[0]]) out[senders[0]] = people[0].id;
  return out;
}

async function idFor(parts: string) {
  return `m-${hex(await sha256(new TextEncoder().encode(parts))).slice(0, 22)}`;
}

/**
 * Puts an imported chat's texts and photos into a chat here, for everyone in it
 * (chat-import.ts). `who` says which person here each Signal sender is (null: left out);
 * your own Signal messages are yours. Locked first if the chat is encrypted. The same
 * messages twice are only added once.
 */
export async function importIntoChat(
  meId: string,
  importId: string,
  chatId: string,
  thread: Thread,
  who: Record<string, string | null>,
  step: (s: BackupStep) => void,
): Promise<{ added: number; skipped: number; leftOut: number }> {
  const items = await importedChat(importId, chatId);
  const { importToThread } = await import("@/lib/chat-import");
  const { chatPhotoData } = await import("@/lib/chat-photo");
  const { sealForSend } = await import("@/lib/e2e-client");
  const threadKey = thread.kind === "group" ? `g:${thread.id}` : [meId, thread.id].sort().join(":");
  let batch: Record<string, unknown>[] = [];
  let size = 0;
  let added = 0;
  let skipped = 0;
  let leftOut = 0;
  const flush = async () => {
    if (!batch.length) return;
    const r = await importToThread({ data: { thread, rows: batch } });
    added += r.added;
    skipped += r.skipped;
    batch = [];
    size = 0;
  };
  const push = async (row: { id: string; from: string; name: string; at: number; kind: "text" | "photo"; body: string; thumb?: string; image?: string }) => {
    let out: Record<string, unknown> = { ...row };
    if (thread.kind === "friend") {
      const sealed = await sealForSend(meId, { ...row, thread });
      out = { id: row.id, from: row.from, name: row.name, at: row.at, kind: row.kind, body: sealed.body, thumb: sealed.thumb, image: sealed.image, enc: sealed.enc === true };
    }
    const bytes = JSON.stringify(out).length;
    if (batch.length >= 50 || (batch.length && size + bytes > 2_500_000)) await flush();
    batch.push(out);
    size += bytes;
  };

  for (const [n, it] of items.entries()) {
    if (n % 10 === 0) step({ label: "Adding messages", done: n, total: items.length });
    const from = it.mine ? meId : who[it.from] ?? null;
    if (!from) {
      leftOut++;
      continue;
    }
    const base = `${threadKey}|${it.at}|${it.mine ? "me" : it.from}|${it.text}`;
    const caption = it.text.length <= 500 ? it.text : "";
    if (it.text && (!it.photos.length || !caption)) await push({ id: await idFor(`${base}|t`), from, name: it.from, at: it.at, kind: "text", body: it.text.slice(0, 4000) });
    for (const [k, key] of it.photos.entries()) {
      const blob = await importedPhoto(key);
      if (!blob) continue;
      try {
        const { image, thumb } = await chatPhotoData(blob);
        await push({ id: await idFor(`${base}|p${k}`), from, name: it.from, at: it.at, kind: "photo", body: k === 0 ? caption : "", image, thumb });
      } catch {
        // A photo that won't shrink small enough: the rest still go.
      }
    }
  }
  await flush();
  step({ label: "Done", done: items.length, total: items.length });
  return { added, skipped, leftOut };
}
