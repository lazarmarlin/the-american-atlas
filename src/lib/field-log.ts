/**
 * The field log: hunting with no signal.
 *
 * Out of service, what you do in the hunt is kept on the phone as a field note (what, where and
 * when) and the phone shows it done straight away: a catch lands in your bag marked "waiting for
 * signal", cooking starts on the stove, a pickup fills your bag. Once there's a connection the
 * notes go to the server in the order you made them, each checked as of the time it happened
 * (hunt.ts readAt: up to three days old). One the server turns down is taken back, with why.
 *
 * The bag, wallet and your catches are also kept on the phone (last seen), so the hunt opens
 * with no signal at all.
 */
import { create } from "zustand";
import { kvStore } from "@/lib/idb-kv";
import type { HuntBag } from "@/lib/hunt";
import type { Specimen } from "@/lib/cryptids";

export type FieldKind = "catch" | "cook" | "pickup" | "bait" | "cam" | "film" | "craft";
export type FieldNote = {
  id: string;
  kind: FieldKind;
  /** When it happened (sent along: the server checks it as of then). */
  at: number;
  /** What the server call takes (without `at`). */
  data: Record<string, unknown>;
  /** What it was, in a few words ("Caught a Bigfoot"). */
  label: string;
  /** A catch: the stand-in specimen shown until the real one comes back. */
  stand?: Specimen;
};
export type Turned = { label: string; why: string; at: number };

const store = kvStore("hunt-field-log");
const NOTES = "notes";
const TURNED = "turned";

type FieldLog = {
  notes: FieldNote[];
  syncing: boolean;
  /** Notes the server turned down (newest first), until you've seen them. */
  turned: Turned[];
  /** The last sync: how many went through, and when. */
  synced: { n: number; at: number } | null;
  loaded: boolean;
};
export const useFieldLog = create<FieldLog>(() => ({ notes: [], syncing: false, turned: [], synced: null, loaded: false }));

let ready: Promise<void> | null = null;
export function loadFieldLog() {
  ready ??= (async () => {
    const [notes, turned] = await Promise.all([store.get<FieldNote[]>(NOTES).catch(() => undefined), store.get<Turned[]>(TURNED).catch(() => undefined)]);
    useFieldLog.setState({ notes: Array.isArray(notes) ? notes : [], turned: Array.isArray(turned) ? turned : [], loaded: true });
  })();
  return ready;
}
const saveNotes = (notes: FieldNote[]) => store.put(NOTES, notes).catch(() => undefined);
const saveTurned = (turned: Turned[]) => store.put(TURNED, turned.slice(0, 20)).catch(() => undefined);

/**
 * Did that fail for want of a connection (not the server saying no)? No signal, a request that
 * never got an answer, or the server not answering properly (a gateway timeout).
 */
export function noSignal(err?: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (!err) return false;
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /Failed to fetch|NetworkError|Load failed|Network request failed|network error|ERR_INTERNET|ERR_NETWORK|timed? ?out|AbortError|TypeError: fetch|\b50[234]\b|<!DOCTYPE|Unexpected token </i.test(msg);
}

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-4000-8000-000000000000`);

/** Keep something done with no signal, to send later. */
export async function addNote(note: Omit<FieldNote, "id">): Promise<FieldNote> {
  await loadFieldLog();
  const full = { ...note, id: uid() };
  const notes = [...useFieldLog.getState().notes, full];
  useFieldLog.setState({ notes });
  await saveNotes(notes);
  return full;
}

/** The catches still waiting for signal, as their stand-ins (newest first). */
export function standIns(): Specimen[] {
  return useFieldLog
    .getState()
    .notes.flatMap((n) => (n.stand ? [n.stand] : []))
    .reverse();
}

/** A catch's stand-in id (and a bait's id, made on the phone so it knows what will come). */
export const pendingId = () => `pending-${uid()}`;
export const newBaitId = () => `cb-${uid()}`;
export const isPending = (id: string) => id.startsWith("pending-");

// --- What happens when a note goes through, or doesn't (the hunt listens).

type Synced = { note: FieldNote; result: unknown };
const onDone = new Set<(s: Synced) => void>();
const onTurned = new Set<(note: FieldNote, why: string) => void>();
export function whenSynced(fn: (s: Synced) => void) {
  onDone.add(fn);
  return () => void onDone.delete(fn);
}
export function whenTurned(fn: (note: FieldNote, why: string) => void) {
  onTurned.add(fn);
  return () => void onTurned.delete(fn);
}

async function send(note: FieldNote): Promise<unknown> {
  const at = note.at;
  if (note.kind === "film") return (await import("@/lib/bounty")).spendFilm();
  const hunt = await import("@/lib/hunt");
  switch (note.kind) {
    case "catch":
      return hunt.catchCryptid({ data: { ...note.data, at } });
    case "cook":
      return hunt.cookBait({ data: { ...note.data, at } as unknown as { food: string } });
    case "pickup":
      return hunt.pickUp({ data: { ...note.data, at } });
    case "bait":
      return hunt.setBait({ data: { ...note.data, at } });
    case "cam":
      return hunt.unpackTrailCam();
    case "craft":
      return hunt.craftCharm({ data: { ...note.data, at } as unknown as { kind: string } });
  }
}

let flushing: Promise<number> | null = null;
/**
 * Send what's waiting, oldest first. Stops at the first one that can't get through (still no
 * signal); one the server turns down is taken back and listed with why. How many went through.
 */
export function flushFieldLog(): Promise<number> {
  flushing ??= (async () => {
    await loadFieldLog();
    if (!useFieldLog.getState().notes.length) {
      flushing = null;
      return 0;
    }
    useFieldLog.setState({ syncing: true });
    let sent = 0;
    try {
      for (;;) {
        const note = useFieldLog.getState().notes[0];
        if (!note) break;
        let result: unknown;
        try {
          result = await send(note);
        } catch (err) {
          if (noSignal(err)) break;
          const why = err instanceof Error ? err.message : "It didn't go through.";
          const turned = [{ label: note.label, why, at: Date.now() }, ...useFieldLog.getState().turned];
          useFieldLog.setState({ turned });
          void saveTurned(turned);
          for (const fn of onTurned) fn(note, why);
          // A pickup that started but whose finish was turned down: nothing else to undo.
        }
        if (result !== undefined) {
          sent++;
          for (const fn of onDone) fn({ note, result });
        }
        const notes = useFieldLog.getState().notes.filter((n) => n.id !== note.id);
        useFieldLog.setState({ notes });
        await saveNotes(notes);
      }
    } finally {
      useFieldLog.setState({ syncing: false, ...(sent ? { synced: { n: sent, at: Date.now() } } : {}) });
      flushing = null;
    }
    return sent;
  })();
  return flushing;
}

/** Seen the ones that didn't count: clear them. */
export function clearTurned() {
  useFieldLog.setState({ turned: [] });
  void saveTurned([]);
}

/** Send what's waiting whenever the phone comes back online, the app comes back, and every minute. */
let started = false;
export function startFieldLog() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Browser tests (dev only): the app's own copy of the log (a test's import can be a second one).
  if (import.meta.env.DEV) (window as unknown as { __fieldLog?: unknown }).__fieldLog = { useFieldLog, flushFieldLog, addNote };
  const go = () => {
    if (navigator.onLine !== false) void flushFieldLog();
  };
  void loadFieldLog().then(go);
  window.addEventListener("online", go);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && go());
  window.setInterval(go, 60_000);
}

// --- Kept on the phone: the last bag, and your catches, for opening the hunt with no signal.

const keep = kvStore("hunt-kept");
export const keptBag = () => keep.get<HuntBag>("bag").catch(() => undefined);
export const keepBag = (bag: HuntBag) => void keep.put("bag", bag).catch(() => undefined);
export const keptSpecimens = () => keep.get<Specimen[]>("mine").catch(() => undefined);
export const keepSpecimens = (mine: Specimen[]) => void keep.put("mine", mine.slice(0, 1500)).catch(() => undefined);
