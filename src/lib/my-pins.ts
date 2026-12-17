/**
 * Your own pins (hold a finger on the map): any spot you want to remember, with a name, a color
 * and a note. Only you see them, and they don't count toward places, points or badges, which come
 * from the atlas's own places (marks.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type MyPin = { id: string; name: string; color: string; note: string; lat: number; lon: number; at: number };

/** The colors a pin can be. */
export const PIN_COLORS = ["#e0607a", "#e0a040", "#3fa45b", "#3d8fd4", "#b06ad6", "#5b5b5b"] as const;
const MAX_PINS = 500;
const ID_RE = /^pin-[a-z0-9]{6,24}$/;

export const listMyPins = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<MyPin[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ id: string; name: string; color: string; note: string; lat: number; lon: number; at: number }>`
      select id, name, color, note, lat, lon, (extract(epoch from created_at) * 1000)::float8 as at
      from my_pins where user_id = ${context.userId} order by created_at desc
    `.catch(() => []);
    return rows.map((r) => ({ id: r.id, name: r.name, color: r.color, note: r.note, lat: Number(r.lat), lon: Number(r.lon), at: Math.round(Number(r.at)) }));
  });

/** A new pin (no id) or changes to one of yours. */
export const saveMyPin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = row.id == null || row.id === "" ? null : String(row.id);
    if (id != null && !ID_RE.test(id)) throw new Error("Unknown pin");
    const name = String(row.name ?? "").trim().slice(0, 60);
    if (!name) throw new Error("Give it a name.");
    const color = (PIN_COLORS as readonly string[]).includes(String(row.color)) ? String(row.color) : PIN_COLORS[0];
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Where's the pin?");
    return { id, name, color, note: String(row.note ?? "").trim().slice(0, 500), lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
  })
  .handler(async ({ context, data }): Promise<MyPin> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    if (data.id) {
      const rows = await sql<{ at: number }>`
        update my_pins set name = ${data.name}, color = ${data.color}, note = ${data.note}, lat = ${data.lat}, lon = ${data.lon}
        where id = ${data.id} and user_id = ${context.userId}
        returning (extract(epoch from created_at) * 1000)::float8 as at
      `;
      if (!rows.length) throw new Error("That pin's gone.");
      return { ...data, id: data.id, at: Math.round(Number(rows[0]!.at)) };
    }
    const n = await sql<{ n: number }>`select count(*)::int as n from my_pins where user_id = ${context.userId}`;
    if (Number(n[0]?.n ?? 0) >= MAX_PINS) throw new Error(`That's ${MAX_PINS} pins. Remove some first.`);
    const id = `pin-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    await sql`insert into my_pins (id, user_id, name, color, note, lat, lon) values (${id}, ${context.userId}, ${data.name}, ${data.color}, ${data.note}, ${data.lat}, ${data.lon})`;
    return { ...data, id, at: Date.now() };
  });

export const removeMyPin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown } | null)?.id ?? "");
    if (!ID_RE.test(id)) throw new Error("Unknown pin");
    return { id };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from my_pins where id = ${data.id} and user_id = ${context.userId}`;
    return { ok: true as const };
  });
