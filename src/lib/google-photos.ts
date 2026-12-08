/**
 * Google Photos: connect, pick photos in Google's picker, and fetch the ones picked, to add to the
 * map (photos-panel.tsx). Google strips the location from photos it hands to apps, so each picked
 * photo comes with when it was taken and, when one of your recorded trips was running then, where
 * your route had you; the rest you place yourself. Server details: google-photos.server.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type GooglePhotosStatus = { ready: boolean; connected: boolean };
export type PickSession = { id: string; pickerUri: string; pollMs: number; expiresAt: number };
export type PickedPhoto = { id: string; name: string; takenAt: number | null; baseUrl: string; mime: string; spot: { lat: number; lon: number } | null };
export type PickState = { done: boolean; photos: PickedPhoto[]; videos: number };

const MAX_PICKED = 40;

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function tokenFor(userId: string) {
  const { accessToken } = await import("@/lib/google-photos.server");
  const token = await accessToken(await db(), userId);
  if (!token) throw new Error("Connect Google Photos first.");
  return token;
}

const cleanSession = (input: unknown) => {
  const id = String(input ?? "");
  if (!/^[\w-]{1,200}$/.test(id)) throw new Error("No such pick.");
  return id;
};

/** Whether Google Photos is set up on this server, and whether you've connected yours. */
export const googlePhotosStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<GooglePhotosStatus> => {
    const { photosKeys } = await import("@/lib/google-photos.server");
    if (!photosKeys()) return { ready: false, connected: false };
    const sql = await db();
    const rows = await sql`select 1 from google_photos_links where user_id = ${context.userId}`;
    return { ready: true, connected: rows.length > 0 };
  });

/** Google's page to allow the app to open your Google Photos picker. */
export const connectGooglePhotos = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ native: Boolean((input as { native?: unknown } | null)?.native) }))
  .handler(async ({ context, data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { connectUrl } = await import("@/lib/google-photos.server");
    const origin = new URL(getRequest().url).origin;
    return { url: await connectUrl(await db(), context.userId, origin, data.native) };
  });

export const disconnectGooglePhotos = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const rows = await sql<{ access_token: string; refresh_token: string | null }>`
      delete from google_photos_links where user_id = ${context.userId} returning access_token, refresh_token
    `;
    // Let Google know too (best effort; the stand-in for tests doesn't need to hear it).
    const token = rows[0]?.refresh_token ?? rows[0]?.access_token;
    const { env } = await import("@/lib/env.server");
    if (token && !env("GOOGLE_PHOTOS_TOKEN_URL")) {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST", signal: AbortSignal.timeout(8000) }).catch(() => undefined);
    }
    return { ok: true };
  });

/** A new pick in Google's picker: open `pickerUri`, then check back every `pollMs`. */
export const startGooglePick = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PickSession> => {
    const token = await tokenFor(context.userId);
    const { picker } = await import("@/lib/google-photos.server");
    const got = await picker<{ id: string; pickerUri: string; pollingConfig?: { pollInterval?: string }; expireTime?: string }>(token, "/sessions", {
      method: "POST",
      body: JSON.stringify({ pickingConfig: { maxItemCount: String(MAX_PICKED) } }),
    });
    const every = Number.parseFloat(got.pollingConfig?.pollInterval ?? "") * 1000;
    return {
      id: got.id,
      pickerUri: got.pickerUri,
      pollMs: Math.min(10_000, Math.max(2000, Number.isFinite(every) ? every : 4000)),
      expiresAt: got.expireTime ? Date.parse(got.expireTime) : Date.now() + 30 * 60_000,
    };
  });

/** Whether you've finished picking; once you have, the photos picked (up to 40). */
export const checkGooglePick = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(cleanSession)
  .handler(async ({ context, data }): Promise<PickState> => {
    const token = await tokenFor(context.userId);
    const { picker } = await import("@/lib/google-photos.server");
    const session = await picker<{ mediaItemsSet?: boolean }>(token, `/sessions/${encodeURIComponent(data)}`);
    if (!session.mediaItemsSet) return { done: false, photos: [], videos: 0 };
    type Item = { id: string; createTime?: string; type?: string; mediaFile?: { baseUrl?: string; mimeType?: string; filename?: string } };
    const items: Item[] = [];
    let pageToken = "";
    do {
      const q = new URLSearchParams({ sessionId: data, pageSize: "100" });
      if (pageToken) q.set("pageToken", pageToken);
      const got = await picker<{ mediaItems?: Item[]; nextPageToken?: string }>(token, `/mediaItems?${q}`);
      items.push(...(got.mediaItems ?? []));
      pageToken = got.nextPageToken ?? "";
    } while (pageToken && items.length < MAX_PICKED * 3);
    const photos = items.filter((item) => item.type !== "VIDEO" && item.mediaFile?.baseUrl).slice(0, MAX_PICKED);
    const videos = items.filter((item) => item.type === "VIDEO").length;
    const sql = await db();
    const spots = await trackSpots(
      sql,
      context.userId,
      photos.map((item) => (item.createTime ? Date.parse(item.createTime) : NaN)),
    );
    return {
      done: true,
      videos,
      photos: photos.map((item, i) => {
        const t = item.createTime ? Date.parse(item.createTime) : NaN;
        return {
          id: item.id,
          name: item.mediaFile?.filename || `${item.id}.jpg`,
          takenAt: Number.isFinite(t) ? t : null,
          baseUrl: item.mediaFile!.baseUrl!,
          mime: item.mediaFile?.mimeType || "image/jpeg",
          spot: spots[i],
        };
      }),
    };
  });

/** Where your recorded trips had you at each time (within 20 minutes), from the routes kept with them. */
async function trackSpots(sql: Awaited<ReturnType<typeof db>>, userId: string, times: number[]) {
  const { fromTrack, spotAt } = await import("@/lib/photo-trail");
  const known = times.filter(Number.isFinite);
  if (!known.length) return times.map(() => null);
  // Only the routes of trips that were recording around then.
  const from = new Date(Math.min(...known) - 3_600_000).toISOString();
  const to = new Date(Math.max(...known) + 3_600_000).toISOString();
  const rows = await sql<{ points: unknown }>`
    select tt.points from trip_tracks tt
    join trips t on t.user_id = tt.user_id and t.id = tt.trip_id
    where tt.user_id = ${userId} and t.started_at is not null
      and t.started_at <= ${to} and coalesce(t.ended_at, now()) >= ${from}
    order by tt.seq limit 4000
  `;
  const trails = rows.map((row) => fromTrack(typeof row.points === "string" ? JSON.parse(row.points) : row.points));
  return times.map((t) => {
    if (!Number.isFinite(t)) return null;
    const hit = spotAt(trails, t);
    return hit ? { lat: hit.lat, lon: hit.lon } : null;
  });
}

/** One picked photo, sized for the app (a JPEG, base64). */
export const googlePhotoData = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { baseUrl: String(row.baseUrl ?? "").slice(0, 2000) };
  })
  .handler(async ({ context, data }) => {
    const { mediaAllowed } = await import("@/lib/google-photos.server");
    if (!mediaAllowed(data.baseUrl)) throw new Error("That isn't a Google Photos photo.");
    const token = await tokenFor(context.userId);
    // "=w…-h…" fits it inside that size (the app keeps 720 px at most).
    const res = await fetch(`${data.baseUrl}=w1440-h1440`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(res.status === 403 || res.status === 404 ? "That photo's link ran out: pick it again." : "Couldn't fetch that photo.");
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > 3_000_000) throw new Error("That photo is too large to add.");
    return { mime: res.headers.get("content-type") || "image/jpeg", data: Buffer.from(bytes).toString("base64") };
  });

/** Done with a pick: Google can let go of it. */
export const endGooglePick = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(cleanSession)
  .handler(async ({ context, data }) => {
    const token = await tokenFor(context.userId).catch(() => null);
    if (!token) return { ok: true };
    const { picker } = await import("@/lib/google-photos.server");
    await picker(token, `/sessions/${encodeURIComponent(data)}`, { method: "DELETE" }).catch(() => undefined);
    return { ok: true };
  });
