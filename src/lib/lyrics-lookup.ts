// Looking a song's words up on LRCLIB (lrclib.net, the open lyrics database behind LRCGET), for the
// Lyrics board: search by song and artist, then fill the song in. No key needed; asked from the
// server (one place to be polite to it: a clear user agent, short timeouts).
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type FoundSong = { id: number; song: string; artist: string; album: string; seconds: number; words: string; instrumental: boolean };

const BASE = () => (process.env.LRCLIB_URL || "https://lrclib.net").replace(/\/$/, "");
const UA = "TheAmericanAtlas/1.0 (Lyrics board; https://theamericanatlas.app)";

/** Synced lyrics ("[01:02.34] words") as plain lines, for songs that only have those. */
export function unsync(synced: string): string {
  return synced
    .split("\n")
    .map((l) => l.replace(/^(\s*\[[^\]]*\])+\s*/, ""))
    .join("\n")
    .trim();
}

type Row = { id?: number; trackName?: string; artistName?: string; albumName?: string; duration?: number; instrumental?: boolean; plainLyrics?: string | null; syncedLyrics?: string | null };

export const findLyrics = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { song?: unknown; artist?: unknown };
    const song = String(row.song ?? "").trim().slice(0, 120);
    const artist = String(row.artist ?? "").trim().slice(0, 120);
    if (!song && !artist) throw new Error("Which song?");
    return { song, artist };
  })
  .handler(async ({ data }): Promise<FoundSong[]> => {
    const q = new URLSearchParams();
    if (data.song) q.set("track_name", data.song);
    if (data.artist) q.set("artist_name", data.artist);
    // Just a song or just an artist: a plain search finds more.
    if (!data.song || !data.artist) {
      q.delete("track_name");
      q.delete("artist_name");
      q.set("q", `${data.song} ${data.artist}`.trim());
    }
    const res = await fetch(`${BASE()}/api/search?${q}`, { headers: { "user-agent": UA, "Lrclib-Client": UA }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error("The lyrics lookup isn't answering right now. Try again in a bit.");
    const rows = (await res.json()) as Row[];
    const out: FoundSong[] = [];
    const seen = new Set<string>();
    for (const r of Array.isArray(rows) ? rows : []) {
      const words = (r.plainLyrics?.trim() || (r.syncedLyrics ? unsync(r.syncedLyrics) : "")).replace(/\r\n?/g, "\n");
      if (!r.trackName || (!words && !r.instrumental)) continue;
      // The same song from several albums: once.
      const key = `${r.trackName.toLowerCase()}|${(r.artistName ?? "").toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: Number(r.id) || 0, song: r.trackName.slice(0, 80), artist: (r.artistName ?? "").slice(0, 140), album: (r.albumName ?? "").slice(0, 140), seconds: Math.round(Number(r.duration) || 0), words, instrumental: Boolean(r.instrumental) });
      if (out.length >= 8) break;
    }
    return out;
  });
