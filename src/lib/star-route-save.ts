/**
 * Star Route's save, on your account as well as the phone. The phone's copy is the one being played;
 * this one brings the company back on another phone, or after the app's storage is cleared. It changes
 * every game day, so it's a row in the database rather than a file, and the last three are kept.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

/** Versions kept per person. */
const KEEP = 3;
/** A 1956 company with everything is around 60 KB; this leaves plenty of room. */
const MAX_BYTES = 1_000_000;

/** `rev` goes up with every upload: how the phone knows whether the account's copy is the one it sent. */
export type StarRouteSave = { rev: number; company: string; day: number; savedAt: string; save: string };

function readSave(input: unknown) {
  const text = String((input as { save?: unknown })?.save ?? "");
  if (!text || text.length > MAX_BYTES) throw new Error("That save can't be kept");
  let game: Record<string, unknown>;
  try {
    game = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("That save can't be read");
  }
  const day = Number(game?.day);
  if (!game || typeof game !== "object" || typeof game.k !== "string" || typeof game.home !== "string" || !Number.isInteger(day) || day < 0) throw new Error("That save can't be read");
  return { text, day, company: `${game.k}:${game.home}`.slice(0, 120) };
}

export const loadStarRoute = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<StarRouteSave | null> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const [row] = await sql<{ rev: string; company: string; day: number; saved_at: string; save: string }>`
      select id::text as rev, company, day, saved_at, save from star_route_saves where user_id = ${context.userId} order by id desc limit 1
    `;
    if (!row) return null;
    return { rev: Number(row.rev), company: row.company, day: Number(row.day), savedAt: new Date(row.saved_at).toISOString(), save: row.save };
  });

/**
 * Keep this save. `rev` is the version this phone last had: if the account has moved on since (another
 * phone), nothing's written and `conflict` comes back, so neither company is lost without being asked.
 */
export const keepStarRoute = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const rev = Number((input as { rev?: unknown })?.rev);
    return { ...readSave(input), rev: Number.isInteger(rev) && rev > 0 ? rev : 0 };
  })
  .handler(async ({ context, data }): Promise<{ rev: number; conflict: boolean }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const [row] = await sql<{ id: string }>`
      insert into star_route_saves (user_id, company, day, save)
      select ${me}, ${data.company}, ${data.day}, ${data.text}
      where coalesce((select max(id) from star_route_saves where user_id = ${me}), 0) = ${data.rev}
      returning id::text as id
    `;
    if (!row) {
      const [now] = await sql<{ rev: string | null }>`select max(id)::text as rev from star_route_saves where user_id = ${me}`;
      return { rev: Number(now?.rev ?? 0), conflict: true };
    }
    await sql`
      delete from star_route_saves where user_id = ${me}
        and id not in (select id from star_route_saves where user_id = ${me} order by id desc limit ${KEEP})
    `;
    return { rev: Number(row.id), conflict: false };
  });

// ---- On the phone

const KEY = "star-route-app";
const SYNC = "star-route-sync";

/** What this phone last had in step with the account: whose, which version, and the save's fingerprint. */
type Sync = { user: string; rev: number; mark: string };

function readSync(): Sync | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC) ?? "null") as Sync | null;
    return raw && typeof raw.user === "string" && typeof raw.rev === "number" ? raw : null;
  } catch {
    return null;
  }
}

function fingerprint(text: string) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}:${h.toString(36)}`;
}

function put(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage full or off: the account still has it */
  }
}
const phoneSave = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const dayOf = (text: string) => {
  try {
    const day = Number((JSON.parse(text) as { day?: unknown }).day);
    return Number.isInteger(day) ? day : null;
  } catch {
    return null;
  }
};

/** Both copies moved on since they last matched: which one? (Days as the game counts them aloud, from 1.) */
export type StarRouteChoice = { phone: number; account: number; use: (which: "phone" | "account") => void };

/**
 * Before the game opens: put the newer copy on the phone. Comes back with a choice when both changed.
 * With no signal the phone's copy is played, and sorted out next time.
 */
export async function openStarRoute(me: string): Promise<StarRouteChoice | null> {
  let sync = readSync();
  // Someone else's company on this phone: put aside for them, and yours brought back.
  if (sync && sync.user !== me) {
    const theirs = phoneSave();
    if (theirs) put(`${KEY}:${sync.user}`, theirs);
    put(`${SYNC}:${sync.user}`, JSON.stringify(sync));
    const mine = localStorage.getItem(`${KEY}:${me}`);
    const mySync = localStorage.getItem(`${SYNC}:${me}`);
    put(KEY, mine);
    put(SYNC, mySync);
    put(`${KEY}:${me}`, null);
    put(`${SYNC}:${me}`, null);
    sync = readSync();
  }
  const account = await Promise.race([loadStarRoute().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 6000))]);
  if (!account) return null;
  const phone = phoneSave();
  const inStep = (text: string) => put(SYNC, JSON.stringify({ user: me, rev: account.rev, mark: fingerprint(text) } satisfies Sync));
  const takeAccount = () => {
    put(KEY, account.save);
    inStep(account.save);
  };
  const phoneDay = phone ? dayOf(phone) : null;
  if (!phone || phoneDay == null) {
    takeAccount();
    return null;
  }
  if (phone === account.save) {
    inStep(phone);
    return null;
  }
  // The account hasn't moved since this phone sent its copy: the phone's is the newer one.
  if (sync?.rev === account.rev) return null;
  // The phone hasn't moved since: the account's is.
  if (sync && sync.mark === fingerprint(phone)) {
    takeAccount();
    return null;
  }
  return {
    phone: phoneDay + 1,
    account: account.day + 1,
    use: (which) => {
      if (which === "account") {
        put(`${KEY}-before`, phone);
        takeAccount();
      } else {
        // Sent over the account's copy, which stays as an older version.
        put(SYNC, JSON.stringify({ user: me, rev: account.rev, mark: "" } satisfies Sync));
      }
    },
  };
}

let sending: Promise<void> | null = null;

/** Send the phone's copy, if it's changed since it was last sent. */
export function sendStarRoute(me: string): Promise<void> {
  const run = async () => {
    const text = phoneSave();
    const sync = readSync();
    if (!text || dayOf(text) == null || (sync && sync.user !== me)) return;
    const mark = fingerprint(text);
    if (sync?.mark === mark) return;
    try {
      const { rev, conflict } = await keepStarRoute({ data: { save: text, rev: sync?.rev ?? 0 } });
      // A conflict (another phone got there first) is asked about the next time the game opens.
      if (!conflict) put(SYNC, JSON.stringify({ user: me, rev, mark } satisfies Sync));
    } catch {
      // No signal: the next game day tries again.
    }
  };
  sending = (sending ?? Promise.resolve()).then(run);
  return sending;
}

/** Calls back when a new game day is saved (or a new company starts). */
export function onStarRouteDay(tell: () => void) {
  let day = dayOf(phoneSave() ?? "");
  const look = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    // Taken away while you choose a home: the company you then start is news, whatever day it's on.
    const now = event.newValue ? dayOf(event.newValue) : null;
    if (now === day) return;
    day = now;
    if (now != null) tell();
  };
  window.addEventListener("storage", look);
  return () => window.removeEventListener("storage", look);
}
