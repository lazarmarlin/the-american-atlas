/**
 * Lines from a song sent to a chat (the Lyrics board): an ordinary text (so any app version, and
 * encryption, just see words), with the song on a last line the chat reads to draw it as a card:
 *
 *   🎵 "Song title" by Artist
 *   first line
 *   second line
 *   lyrics:{"s":"Song title","a":"Artist"}
 *
 * A chat text is at most 500 characters (messages.ts), so long picks are cut to fit; the whole
 * song goes as the board itself.
 */
const TAG = "lyrics:";
const MAX = 500;
type Kept = { s: string; a?: string };
export type LyricShare = { song: string; artist: string; lines: string[] };

export function lyricShareBody(song: string, artist: string, lines: string[]): string {
  const s = song.trim().slice(0, 80);
  const a = artist.trim().slice(0, 60);
  const head = `🎵 "${s}"${a ? ` by ${a}` : ""}`;
  const tail = `${TAG}${JSON.stringify(a ? { s, a } : { s })}`;
  const room = MAX - head.length - tail.length - 2;
  let text = lines.map((l) => l.trimEnd()).join("\n").trim();
  if (text.length > room) text = `${text.slice(0, Math.max(0, room - 1)).trimEnd()}…`;
  return `${head}\n${text}\n${tail}`;
}

export const isLyricShare = (body: string) => body.includes(`\n${TAG}{`);

export function readLyricShare(body: string): LyricShare | null {
  const end = body.lastIndexOf(`\n${TAG}`);
  const first = body.indexOf("\n");
  if (end < 0 || first < 0 || first >= end) return null;
  try {
    const k = JSON.parse(body.slice(end + 1 + TAG.length)) as Kept;
    if (!k || typeof k.s !== "string") return null;
    return { song: k.s, artist: typeof k.a === "string" ? k.a : "", lines: body.slice(first + 1, end).split("\n") };
  } catch {
    return null;
  }
}

/** Where to listen: searches on the big services (no account or key needed). */
export function listenLinks(song: string, artist: string) {
  const q = encodeURIComponent(`${song} ${artist}`.trim());
  return [
    { id: "spotify", label: "Spotify", href: `https://open.spotify.com/search/${q}` },
    { id: "apple", label: "Apple Music", href: `https://music.apple.com/us/search?term=${q}` },
    { id: "youtube", label: "YouTube", href: `https://www.youtube.com/results?search_query=${q}` },
  ];
}

// ---------------------------------------------------------------- a song's words kept on a board item
/** The words, in meta chunks (a board item keeps short strings, under letter-only keys: wa, wb, …): about 2,800 characters a song. */
const chunkKey = (i: number) => `w${String.fromCharCode(97 + i)}`;
export const LYRIC_CHUNKS = 14;
const CHUNK = 200;
export const MAX_LYRICS = LYRIC_CHUNKS * CHUNK;
export function lyricsToMeta(words: string): Record<string, string> {
  const text = words.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_LYRICS);
  const out: Record<string, string> = {};
  for (let i = 0; i * CHUNK < text.length && i < LYRIC_CHUNKS; i++) out[chunkKey(i)] = text.slice(i * CHUNK, (i + 1) * CHUNK);
  return out;
}
export function lyricsFromMeta(meta: Record<string, unknown> | undefined): string {
  let text = "";
  for (let i = 0; i < LYRIC_CHUNKS; i++) {
    const part = meta?.[chunkKey(i)];
    if (typeof part !== "string") break;
    text += part;
  }
  return text;
}
