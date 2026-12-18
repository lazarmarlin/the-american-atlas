/**
 * Sightings settings kept on the account. Sacred figures: on unless you turn them off. Off, you
 * never see or pull their cards; and since people feel differently about playing with them, if
 * either player in a friend game has them off, neither can use them in it (board-play.ts).
 */
import { useSyncExternalStore } from "react";
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

/** The people (of these) who play without the sacred figures. */
export async function sacredOffFor(sql: Sql, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return [];
  const rows = await sql<{ user_id: string }>`select user_id from sightings_prefs where user_id = any(${userIds}::text[]) and sacred = false`;
  return rows.map((r) => r.user_id);
}
export async function sacredOn(sql: Sql, userId: string): Promise<boolean> {
  return !(await sacredOffFor(sql, [userId])).length;
}

export const mySightingsPrefs = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    return { sacred: await sacredOn(await getSql(), context.userId) };
  });

export const setSacredFigures = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ on: (input as { on?: unknown } | null)?.on !== false }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`
      insert into sightings_prefs (user_id, sacred) values (${context.userId}, ${data.on})
      on conflict (user_id) do update set sacred = excluded.sacred, updated_at = now()
    `;
    return { sacred: data.on };
  });

// ---------------------------------------------------------------- on the phone

const KEY = "sightings-sacred";
const listeners = new Set<() => void>();
let loaded = false;
function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
function store(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode: the account still has it */
  }
  for (const l of listeners) l();
}
/** Play with the sacred figures? (Read from the phone at once, then checked with the account.) */
export function useSacredOn(): boolean {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    void mySightingsPrefs()
      .then((p) => store(p.sacred))
      .catch(() => {});
  }
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => true,
  );
}
export async function turnSacred(on: boolean) {
  store(on);
  await setSacredFigures({ data: { on } });
}
