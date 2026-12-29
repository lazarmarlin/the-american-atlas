/**
 * GIFs in chats, from GIPHY. The search runs on the server with the GIPHY_API_KEY secret (set in
 * Vercel); with no key, the picker says GIF search isn't set up and nothing else changes.
 *
 * A GIF is sent as an ordinary text (so older apps just show "GIF"), its details on a hidden last line:
 *
 *   GIF · dancing raccoon
 *   gif:{"id":"…","s":"https://media.giphy.com/…/200.webp","w":356,"h":200,"v":"https://…/giphy.mp4","bg":1}
 *
 * "s" is the moving picture shown in the chat, "v" the full-size video, and "bg" means it was sent to
 * play across the chat's background, like a sky reaction; "fit" that it plays whole and as wide as the
 * chat rather than filling it.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type Gif = { id: string; title: string; s: string; w: number; h: number; v: string };
export type GifPage = { ready: boolean; gifs: Gif[]; next: number | null };

/** Only GIPHY's own picture servers: a message can't point the chat at anything else. */
const GIPHY_MEDIA = /^https:\/\/(media\d*|i)\.giphy\.com\/[^\s"'<>]+$/;
export const isGiphyUrl = (u: unknown): u is string => typeof u === "string" && GIPHY_MEDIA.test(u);

const PAGE = 24;

export const searchGifs = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { q: String(row.q ?? "").replace(/\s+/g, " ").trim().slice(0, 60), offset: Math.max(0, Math.min(480, Number(row.offset) || 0)) };
  })
  .handler(async ({ data }): Promise<GifPage> => {
    const { env } = await import("@/lib/env.server");
    const key = env("GIPHY_API_KEY");
    if (!key) return { ready: false, gifs: [], next: null };
    // GIPHY_API_URL: only for the tests' stand-in GIPHY.
    const base = (env("GIPHY_API_URL") || "https://api.giphy.com/v1/gifs").replace(/\/$/, "");
    const url = new URL(`${base}/${data.q ? "search" : "trending"}`);
    url.searchParams.set("api_key", key);
    if (data.q) url.searchParams.set("q", data.q);
    url.searchParams.set("limit", String(PAGE));
    url.searchParams.set("offset", String(data.offset));
    url.searchParams.set("rating", "pg-13");
    url.searchParams.set("bundle", "messaging_non_clips");
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(res.status === 429 ? "GIPHY's busy. Try again in a minute." : "Couldn't reach GIPHY.");
    const body = (await res.json()) as {
      data?: { id: string; title?: string; images?: Record<string, { url?: string; webp?: string; mp4?: string; width?: string; height?: string }> }[];
      pagination?: { offset?: number; count?: number; total_count?: number };
    };
    const gifs: Gif[] = [];
    for (const g of body.data ?? []) {
      const small = g.images?.fixed_height;
      const big = g.images?.original;
      const s = small?.webp || small?.url;
      const v = big?.mp4 || small?.mp4;
      if (!isGiphyUrl(s) || !isGiphyUrl(v)) continue;
      gifs.push({ id: g.id, title: (g.title ?? "").replace(/\s+GIF.*$/i, "").slice(0, 80), s, w: Number(small?.width) || 200, h: Number(small?.height) || 200, v });
    }
    const p = body.pagination ?? {};
    const next = (p.offset ?? data.offset) + (p.count ?? gifs.length);
    return { ready: true, gifs, next: next < Math.min(p.total_count ?? 0, 500) ? next : null };
  });

// ---------------------------------------------------------------- in a message
const TAG = "gif:";
export type GifMessage = Gif & { bg: boolean; fit: boolean };

export function gifBody(g: Gif, bg: boolean, fit = false): string {
  const head = g.title ? `GIF · ${g.title}` : "GIF";
  return `${head.slice(0, 120)}\n${TAG}${JSON.stringify({ id: g.id, s: g.s, w: g.w, h: g.h, v: g.v, ...(bg ? { bg: 1 } : {}), ...(bg && fit ? { fit: 1 } : {}) })}`;
}
export const isGifBody = (body: string) => /\ngif:\{[^\n]*\}$/.test(body);
export function readGif(body: string): GifMessage | null {
  const end = body.lastIndexOf(`\n${TAG}`);
  if (end < 0) return null;
  try {
    const k = JSON.parse(body.slice(end + 1 + TAG.length)) as Record<string, unknown>;
    if (!isGiphyUrl(k.s) || !isGiphyUrl(k.v)) return null;
    const title = body.slice(0, end).replace(/^GIF( · )?/, "");
    return { id: String(k.id ?? ""), title, s: k.s, v: k.v, w: Number(k.w) || 200, h: Number(k.h) || 200, bg: Boolean(k.bg), fit: Boolean(k.fit) };
  } catch {
    return null;
  }
}
