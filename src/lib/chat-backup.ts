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
import { kvStore } from "@/lib/idb-kv";
import { keepAwake } from "@/lib/keep-awake";
import { PAGE_SIZE, listThread, loadThreadPhoto, type ChatMessage, type Thread } from "@/lib/messages";
import { hex, mediaFileOf, newRecoveryKey, openMediaFile, readRecoveryKey, sha256, type BackupContents, type BackupRecipient } from "@/lib/signal-backup";
import type { ByteSource } from "@/lib/signal-stream";
import type { PickedFolder } from "@/lib/folder-pick";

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

async function photoBytes(meId: string, thread: Thread, m: { id: string; sealed: boolean }): Promise<{ bytes: Uint8Array; type: string } | null> {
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
    // The full photo is gone: left out.
    return null;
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

/** What's kept of each message while a big chat is read (not its preview: that's fetched again if needed). */
type Slim = { id: string; at: number; fromId: string; fromName: string; kind: ChatMessage["kind"]; text: string; sealed: boolean; locked: boolean };

/**
 * Every message in a chat, oldest first, opened if encrypted: a page (100) at a time from the newest,
 * keeping only what the backup needs, so a chat of a hundred thousand messages fits.
 */
async function wholeChat(meId: string, thread: Thread, step: (n: number) => void): Promise<Slim[]> {
  const pages: Slim[][] = [];
  let before: string | undefined;
  let n = 0;
  for (let guard = 0; guard < 20_000; guard++) {
    let page = await listThread({ data: { thread, media: true, ...(before ? { before } : {}) } });
    if (!page.length) break;
    const oldest = page[0].id;
    if (thread.kind === "friend" && page.some((m) => m.sealed)) page = await (await import("@/lib/e2e-client")).openRows(meId, thread.id, page);
    pages.push(page.map((m) => ({ id: m.id, at: m.at, fromId: m.fromId, fromName: m.fromName, kind: m.kind, text: cardText(m), sealed: Boolean(m.sealed), locked: Boolean(m.locked) })));
    n += page.length;
    step(n);
    if (page.length < PAGE_SIZE) break;
    before = oldest;
  }
  return pages.reverse().flat();
}

export type ExportResult = { key: string; blob: Blob; filename: string; messages: number; photos: number; locked: number };

/** A .zip can't pass 4 GB (and a phone shouldn't be asked to hold more). */
const ZIP_MAX = 3_900_000_000;

/**
 * Exports chats a piece at a time (signal-stream.ts › BackupStreamWriter): messages go through
 * gzip and AES into the main file as they're read, photos straight into the zip, so neither a big
 * chat nor lots of photos has to fit in memory. The screen's kept on meanwhile.
 */
export async function exportChats(meId: string, meName: string, chats: ExportChat[], step: (s: BackupStep) => void): Promise<ExportResult> {
  const release = keepAwake();
  try {
    const { BackupStreamWriter } = await import("@/lib/signal-stream");
    const key = newRecoveryKey();
    const w = await BackupStreamWriter.open(key, await aciOf(meId), { selfName: meName, app: "The American Atlas" });
    await w.recipient({ id: 1, kind: "self" });
    let nextId = 2;
    const people = new Map<string, number>(); // user id → recipient id (written already)
    const personFor = async (userId: string, name: string) => {
      let id = people.get(userId);
      if (!id) {
        id = nextId++;
        people.set(userId, id);
        await w.recipient({ id, kind: "contact", name: name || "Friend", aci: await aciOf(userId) });
      }
      return id;
    };
    let messages = 0;
    let photos = 0;
    let locked = 0;
    for (const [i, chat] of chats.entries()) {
      const rows = await wholeChat(meId, chat.thread, (n) => step({ label: `Reading ${chat.title} (${n.toLocaleString()})`, done: i, total: chats.length }));
      let recipientId: number;
      if (chat.thread.kind === "friend") recipientId = await personFor(chat.thread.id, chat.title);
      else {
        recipientId = nextId++;
        await w.recipient({ id: recipientId, kind: "group", name: chat.title || "Trip chat" } satisfies BackupRecipient);
      }
      const chatId = i + 1;
      await w.chat(chatId, recipientId);
      for (const [n, m] of rows.entries()) {
        if (SKIPPED.has(m.kind)) continue;
        if (m.locked) {
          locked++;
          continue;
        }
        if (n % 200 === 0) step({ label: `Writing ${chat.title} (${n.toLocaleString()} of ${rows.length.toLocaleString()})`, done: i + n / Math.max(1, rows.length), total: chats.length });
        const mine = m.fromId === meId;
        const authorId = mine ? 1 : await personFor(m.fromId, m.fromName);
        const pointers = [];
        if (m.kind === "photo") {
          const got = await photoBytes(meId, chat.thread, m);
          if (got) {
            pointers.push(await w.photo(got.bytes, { contentType: got.type, ...(await imageSize(got.bytes, got.type)) }));
            photos++;
          }
        }
        if (!m.text && !pointers.length) continue;
        await w.item({ chatId, chatRecipientId: recipientId, authorId, at: m.at, outgoing: mine, text: m.text, photos: pointers });
        messages++;
        if (w.size > ZIP_MAX) throw new Error("That's more than one backup file can hold (4 GB). Export the biggest chats one at a time, from each chat's menu.");
      }
    }
    step({ label: "Finishing the backup file", done: chats.length, total: chats.length });
    const blob = await w.finish();
    const one = chats.length === 1 ? `-${chats[0].title.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "chat"}` : "";
    return { key, blob, filename: `${w.folder}${one}.zip`, messages, photos, locked };
  } finally {
    release();
  }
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

export type HistoryItem = {
  at: number;
  mine: boolean;
  from: string;
  text: string;
  photos: string[];
  /** Photos in the backup that weren't brought in ("texts only"). */
  photosLeft?: number;
  quote?: string;
};

export async function listImports(): Promise<HistoryImport[]> {
  // Throws when the phone can't be read (an empty list would be saved over the real one).
  const all = (await store.read<HistoryImport[]>("index")) ?? [];
  const tidy = await dropOlderCopies(all);
  if (tidy !== all) await store.put("index", tidy);
  return tidy;
}

/**
 * The same chat from more than one backup (a newer backup of it imported later): only the copy
 * with the newest messages is kept, and the others go with their photos, so the phone doesn't
 * fill up with whole copies of a long history. "The same chat": the same Signal chat name (and
 * group or not), since a newer backup numbers its chats afresh. An import left with no chats goes.
 */
async function dropOlderCopies(all: HistoryImport[]): Promise<HistoryImport[]> {
  const sameAs = (imp: HistoryImport, c: HistoryImport["chats"][number]) => `${imp.source === "atlas" ? "atlas" : "signal"}|${c.group ? "g" : "1"}|${c.title.trim().toLowerCase()}`;
  // Which copy of each chat to keep: the newest messages (then the latest import).
  const best = new Map<string, { importId: string; last: number; at: number }>();
  for (const imp of all)
    for (const c of imp.chats) {
      const k = sameAs(imp, c);
      const cur = best.get(k);
      if (!cur || c.last > cur.last || (c.last === cur.last && imp.at > cur.at)) best.set(k, { importId: imp.id, last: c.last, at: imp.at });
    }
  let changed = false;
  const out: HistoryImport[] = [];
  for (const imp of all) {
    const keep = imp.chats.filter((c) => best.get(sameAs(imp, c))?.importId === imp.id);
    if (keep.length === imp.chats.length) {
      out.push(imp);
      continue;
    }
    changed = true;
    const gone = imp.chats.filter((c) => !keep.includes(c));
    if (!keep.length) {
      // Nothing left in it: the whole import goes (all its photos with it).
      const keys = gone.map((c) => `chat:${imp.id}:${c.id}`);
      for (let n = 1; n <= imp.photos; n++) keys.push(`ph:${imp.id}:${n}`);
      await store.drop(keys);
      continue;
    }
    // Only some of its chats were replaced: those chats and their photos go.
    for (const c of gone) {
      const items = (await store.get<HistoryItem[]>(`chat:${imp.id}:${c.id}`)) ?? [];
      await store.drop([`chat:${imp.id}:${c.id}`, ...items.flatMap((it) => it.photos)]);
    }
    out.push({ ...imp, chats: keep });
  }
  return changed ? out : all;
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
type Entry = { size: number; open: () => Promise<Uint8Array>; source: () => Promise<ByteSource> };
type Source = Map<string, Entry>;

export type ImportKind = "legacy" | "folder" | "unknown";

/** What the picked files look like, so the right secret can be asked for. A picked folder (the app): a newer backup. */
export function kindOf(files: File[] | PickedFolder): ImportKind {
  if (!Array.isArray(files)) return [...files.entries.keys()].some((p) => /(^|\/)main$/.test(p)) ? "folder" : "unknown";
  if (files.length === 1 && /\.backup$/i.test(files[0].name)) return "legacy";
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) return "folder";
  if (files.some((f) => /(^|\/)main$/.test(f.webkitRelativePath || f.name))) return "folder";
  return "unknown";
}

async function sourceOf(files: File[] | PickedFolder): Promise<Source> {
  if (!Array.isArray(files)) return files.entries;
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    const { readZip } = await import("@/lib/zip-read");
    return readZip(files[0]);
  }
  const { blobSource } = await import("@/lib/signal-stream");
  const out: Source = new Map();
  for (const f of files) out.set(f.webkitRelativePath || f.name, { size: f.size, open: async () => new Uint8Array(await f.arrayBuffer()), source: async () => blobSource(f) });
  return out;
}

/** A backup that's been read (texts) and can now be kept, with or without its photos. */
export type PreparedImport = {
  name: string;
  kind: "legacy" | "folder";
  messages: number;
  chats: number;
  photos: number;
  /** About how much room the photos take. */
  photoBytes: number;
  /** Something to tell (the photos aren't in what was picked). */
  note?: string;
  keep: (withPhotos: boolean, step: (s: BackupStep) => void) => Promise<HistoryImport>;
};

/** Ask first when this many photos (or this much) would come in. */
export const ASK_PHOTOS = 100;
export const ASK_PHOTO_BYTES = 100 * 1024 * 1024;

/** Free room on the phone for the app (where the browser says). */
export async function roomLeft(): Promise<number | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    return est && est.quota != null ? Math.max(0, est.quota - (est.usage ?? 0)) : null;
  } catch {
    return null;
  }
}

/**
 * Reads a backup: its texts and who's who, and how many photos are in it (not opened yet).
 * Newer backups are read a piece at a time, so a hundred thousand messages fit.
 */
export async function prepareImport(files: File[] | PickedFolder, secret: string, step: (s: BackupStep) => void): Promise<PreparedImport> {
  const kind = kindOf(files);
  if (kind === "unknown") throw new Error("Pick a Signal backup: the SignalBackups folder, a .zip of it, or a .backup file.");
  const name = !Array.isArray(files) ? files.name : files.length === 1 ? files[0].name : files[0].webkitRelativePath.split("/")[0] || "SignalBackups";
  const release = keepAwake();
  try {
    if (kind === "legacy" && Array.isArray(files)) {
      const { readLegacyBackup } = await import("@/lib/signal-legacy");
      step({ label: "Opening the backup (this takes a moment)", done: 0, total: files[0].size });
      let last = 0;
      const counted = await readLegacyBackup(files[0], secret, null, (p) => {
        if (p.at - last < 2 << 20) return;
        last = p.at;
        step({ label: "Reading the backup", done: p.at, total: p.size });
      });
      const messages = counted.chats.reduce((n, c) => n + c.items.length, 0);
      return {
        name,
        kind,
        messages,
        chats: counted.chats.length,
        photos: counted.photoCount,
        photoBytes: counted.photoBytes,
        keep: async (withPhotos, keepStep) => {
          const release2 = keepAwake();
          try {
            return await keepHistory(name, "signal-old", keepStep, async (keepPhoto) => {
              if (!withPhotos) return counted.chats;
              let l2 = 0;
              return (
                await readLegacyBackup(files[0], secret, keepPhoto, (p) => {
                  if (p.at - l2 < 2 << 20) return;
                  l2 = p.at;
                  keepStep({ label: "Keeping the photos", done: p.at, total: p.size });
                })
              ).chats;
            });
          } finally {
            release2();
          }
        },
      };
    }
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
    // Only a snapshot folder picked (not SignalBackups around it): its photos are in the "files" folder beside it.
    const photosHere = [...src.keys()].some((p) => p.startsWith(`${root}files/`));
    const { readBackupStream } = await import("@/lib/signal-stream");
    const main = await src.get(mainPath)!.source();
    const contents = await readBackupStream(key, await meta.open(), main, (done, total) => step({ label: "Reading the backup", done, total }));
    const photos = contents.items.reduce((n, it) => n + it.photos.length, 0);
    const photoBytes = contents.items.reduce((n, it) => n + it.photos.reduce((m, p) => m + (p.size ?? 0), 0), 0);
    return {
      name,
      kind,
      messages: contents.items.length,
      chats: new Set(contents.items.map((it) => it.chatId)).size,
      photos,
      photoBytes,
      ...(photos && !photosHere ? { note: "The photos are in the \"files\" folder beside this one: pick the SignalBackups folder to bring them in too." } : {}),
      keep: async (withPhotos, keepStep) => {
        const release2 = keepAwake();
        try {
          return await keepHistory(name, /american atlas/i.test(contents.app) ? "atlas" : "signal", keepStep, (keepPhoto) => chatsOf(contents, src, root, withPhotos ? keepPhoto : null, keepStep));
        } finally {
          release2();
        }
      },
    };
  } finally {
    release();
  }
}

type HistoryChat = { id: string; title: string; group: boolean; items: HistoryItem[] };

/** A newer backup's messages as history, by chat (photos opened and kept, or counted as left out). */
async function chatsOf(contents: BackupContents, src: Source, root: string, keepPhoto: ((bytes: Uint8Array, type: string) => Promise<string>) | null, step: (s: BackupStep) => void): Promise<HistoryChat[]> {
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
    let left = 0;
    for (const p of it.photos) {
      seen++;
      if (!keepPhoto) {
        left++;
        continue;
      }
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
    if (!text && !photos.length && !left) continue;
    const list = byChat.get(it.chatId) ?? [];
    list.push({ at: it.at, mine: it.outgoing, from, text, photos, ...(left ? { photosLeft: left } : {}), ...(it.quote ? { quote: it.quote } : {}) });
    byChat.set(it.chatId, list);
  }
  return [...byChat.entries()].map(([chatId, items]) => {
    const chat = contents.chats.get(chatId);
    const rec = chat ? contents.recipients.get(chat.recipientId) : undefined;
    return { id: String(chatId), title: chat ? titleOf(chat.recipientId) : "Chat", group: rec?.kind === "group", items };
  });
}

/** Keeps history on the phone: its photos as they're opened, then each chat, then the index. */
async function keepHistory(
  name: string,
  source: HistoryImport["source"],
  step: (s: BackupStep) => void,
  read: (keepPhoto: (bytes: Uint8Array, type: string) => Promise<string>) => Promise<{ id: string; title: string; group: boolean; items: { at: number; mine: boolean; from: string; text: string; photos: string[]; photosLeft?: number; quote?: string }[] }[]>,
): Promise<HistoryImport> {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  let photoCount = 0;
  const keepPhoto = async (bytes: Uint8Array, type: string) => {
    photoCount++;
    const key = `ph:${id}:${photoCount}`;
    await store.put(key, new Blob([bytes.slice().buffer as ArrayBuffer], { type }));
    return key;
  };
  let chats;
  try {
    chats = await read(keepPhoto);
  } catch (err) {
    // Nothing half-kept.
    const keys: string[] = [];
    for (let n = 1; n <= photoCount; n++) keys.push(`ph:${id}:${n}`);
    await store.drop(keys);
    throw err;
  }
  // Photos counted but not kept (the older backup, read without them): "att:" stand-ins out.
  const clean = chats
    .map((c) => ({
      ...c,
      items: c.items
        .map((it) => {
          const stand = it.photos.filter((p) => p.startsWith("att:")).length;
          return stand ? { ...it, photos: it.photos.filter((p) => !p.startsWith("att:")), photosLeft: (it.photosLeft ?? 0) + stand } : it;
        })
        .filter((it) => it.text || it.photos.length || it.photosLeft),
    }))
    .filter((c) => c.items.length);
  if (!clean.length) throw new Error("That backup has no texts or photos in it.");
  step({ label: "Keeping it on this phone", done: 1, total: 1 });
  for (const c of clean) await store.put(`chat:${id}:${c.id}`, c.items);
  const record: HistoryImport = {
    id,
    name,
    source,
    at: Date.now(),
    photos: photoCount,
    chats: clean.map((c) => ({ id: c.id, title: c.title, group: c.group, count: c.items.length, last: c.items.at(-1)?.at ?? 0 })).sort((a, b) => b.last - a.last),
  };
  // A newer backup of chats already here replaces the older copies (dropOlderCopies).
  const all = await dropOlderCopies([record, ...(await listImports())]);
  await store.put("index", all);
  // An older backup than the one already here: what's kept is the newer copy.
  const title = record.chats[0]?.title;
  return all.find((x) => x.id === record.id) ?? all.find((x) => x.chats.some((c) => c.title === title && c.group === record.chats[0]?.group)) ?? record;
}

/** Reads and keeps a backup in one go, photos and all (prepareImport, then keep). */
export async function importBackup(files: File[] | PickedFolder, secret: string, step: (s: BackupStep) => void, withPhotos = true): Promise<HistoryImport> {
  const prepared = await prepareImport(files, secret, step);
  return prepared.keep(withPhotos, step);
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

/** How far an import into a chat got (kept on the phone), so a stopped one can carry on. */
export type IntoProgress = { done: number; total: number; photos: boolean };

function progressKey(importId: string, chatId: string, threadKey: string) {
  return `into:${importId}:${chatId}:${threadKey}`;
}

function threadKeyOf(meId: string, thread: Thread) {
  return thread.kind === "group" ? `g:${thread.id}` : [meId, thread.id].sort().join(":");
}

export async function intoProgress(meId: string, importId: string, chatId: string, thread: Thread): Promise<IntoProgress | null> {
  return (await store.get<IntoProgress>(progressKey(importId, chatId, threadKeyOf(meId, thread)))) ?? null;
}

export async function clearIntoProgress(meId: string, importId: string, chatId: string, thread: Thread) {
  await store.drop([progressKey(importId, chatId, threadKeyOf(meId, thread))]);
}

/** How many messages and photos an imported chat would add, for these people. */
export async function intoCounts(importId: string, chatId: string, who: Record<string, string | null>) {
  let messages = 0;
  let photos = 0;
  let photoBytes = 0;
  for (const it of await importedChat(importId, chatId)) {
    if (!it.mine && !who[it.from]) continue;
    if (it.text) messages++;
    photos += it.photos.length;
  }
  // Each photo goes up shrunk (about 300 kB with its preview).
  photoBytes = photos * 300_000;
  return { messages, photos, photoBytes };
}

/**
 * Puts an imported chat's texts (and photos, if asked) into a chat here, for everyone in it
 * (chat-import.ts): up to 500 messages a request. `who` says which person here each Signal sender
 * is (null: left out); your own Signal messages are yours. Locked first if the chat is encrypted.
 * The same messages twice are only added once, and how far it got is kept on the phone, so one
 * that stopped (the app closed, no signal) carries on from there. The screen's kept on meanwhile.
 */
export async function importIntoChat(
  meId: string,
  importId: string,
  chatId: string,
  thread: Thread,
  who: Record<string, string | null>,
  step: (s: BackupStep) => void,
  opts: { photos?: boolean; resume?: boolean } = {},
): Promise<{ added: number; skipped: number; leftOut: number }> {
  const withPhotos = opts.photos !== false;
  const release = keepAwake();
  try {
    const items = await importedChat(importId, chatId);
    const { importToThread } = await import("@/lib/chat-import");
    const { chatPhotoData } = await import("@/lib/chat-photo");
    const { sealForSend } = await import("@/lib/e2e-client");
    const threadKey = threadKeyOf(meId, thread);
    const pKey = progressKey(importId, chatId, threadKey);
    const from0 = opts.resume ? Math.min(items.length, (await store.get<IntoProgress>(pKey))?.done ?? 0) : 0;
    let batch: Record<string, unknown>[] = [];
    let size = 0;
    let added = 0;
    let skipped = 0;
    let leftOut = 0;
    // The item the current batch ends after: saved as done once that batch is in.
    let upTo = from0;
    const flush = async () => {
      if (batch.length) {
        const r = await importToThread({ data: { thread, rows: batch } });
        added += r.added;
        skipped += r.skipped;
        batch = [];
        size = 0;
      }
      await store.put(pKey, { done: upTo, total: items.length, photos: withPhotos } satisfies IntoProgress);
    };
    const push = async (row: { id: string; from: string; name: string; at: number; kind: "text" | "photo"; body: string; thumb?: string; image?: string }) => {
      let out: Record<string, unknown> = { ...row };
      if (thread.kind === "friend") {
        const sealed = await sealForSend(meId, { ...row, thread });
        out = { id: row.id, from: row.from, name: row.name, at: row.at, kind: row.kind, body: sealed.body, thumb: sealed.thumb, image: sealed.image, enc: sealed.enc === true };
      }
      const bytes = JSON.stringify(out).length;
      // Within what a request can carry (4.5 MB on Vercel).
      if (batch.length >= 500 || (batch.length && size + bytes > 3_500_000)) await flush();
      batch.push(out);
      size += bytes;
    };

    // 1. Each message's id here (the same message always gets the same one), worked out up front…
    type Planned = { n: number; it: (typeof items)[number]; from: string; textId: string | null; photoIds: string[] };
    const planned: Planned[] = [];
    for (let n = from0; n < items.length; n += 500) {
      step({ label: "Checking what's already in the chat", done: n - from0, total: items.length - from0 });
      const chunk = await Promise.all(
        items.slice(n, n + 500).map(async (it, i): Promise<Planned | null> => {
          const from = it.mine ? meId : (who[it.from] ?? null);
          if (!from) return null;
          const base = `${threadKey}|${it.at}|${it.mine ? "me" : it.from}|${it.text}`;
          const photos = withPhotos ? it.photos : [];
          const caption = it.text.length <= 500 ? it.text : "";
          const textId = it.text && (!photos.length || !caption) ? await idFor(`${base}|t`) : null;
          const photoIds = await Promise.all(photos.map((_, k) => idFor(`${base}|p${k}`)));
          return { n: n + i, it, from, textId, photoIds };
        }),
      );
      for (const p of chunk) {
        if (p) planned.push(p);
        else leftOut++;
      }
    }
    // 2. …so the chat can say which it already has (an earlier import of the same history):
    // those are skipped before any photo's opened, anything's locked, or anything's sent.
    const { importedAlready } = await import("@/lib/chat-import");
    const ids = planned.flatMap((p) => [...(p.textId ? [p.textId] : []), ...p.photoIds]);
    const have = new Set<string>();
    for (let i = 0; i < ids.length; i += 5000) {
      step({ label: "Checking what's already in the chat", done: items.length - from0, total: items.length - from0 });
      for (const id of (await importedAlready({ data: { thread, ids: ids.slice(i, i + 5000) } })).have) have.add(id);
    }
    skipped += have.size;
    const todo = planned.filter((p) => (p.textId && !have.has(p.textId)) || p.photoIds.some((id) => !have.has(id)));
    // 3. Only what's new gets ready and sent.
    for (const [done, p] of todo.entries()) {
      const { it, from } = p;
      if (done % 50 === 0) step({ label: `Adding new messages (${done.toLocaleString()} of ${todo.length.toLocaleString()})`, done, total: todo.length });
      const caption = it.text.length <= 500 ? it.text : "";
      if (p.textId && !have.has(p.textId)) await push({ id: p.textId, from, name: it.from, at: it.at, kind: "text", body: it.text.slice(0, 4000) });
      for (const [k, key] of (withPhotos ? it.photos : []).entries()) {
        const id = p.photoIds[k]!;
        if (have.has(id)) continue;
        const blob = await importedPhoto(key);
        if (!blob) continue;
        try {
          const { image, thumb } = await chatPhotoData(blob);
          await push({ id, from, name: it.from, at: it.at, kind: "photo", body: k === 0 ? caption : "", image, thumb });
        } catch {
          // A photo that won't shrink small enough: the rest still go.
        }
      }
      // Done once whatever's in the batch now has gone (the next flush).
      upTo = p.n + 1;
    }
    upTo = items.length;
    await flush();
    await store.drop([pKey]);
    step({ label: "Done", done: items.length, total: items.length });
    return { added, skipped, leftOut };
  } finally {
    release();
  }
}
