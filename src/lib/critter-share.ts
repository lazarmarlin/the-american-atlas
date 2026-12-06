/**
 * A Critter post sent to a chat: an ordinary text (so any app version, and encryption, just see
 * words), with its details on a last line the chat reads to draw it as a post card:
 *
 *   📣 Chip Hollister (@BucksWildChip) on Critter:
 *   $JACK to the moon. BOOYAH.
 *   critter:{"id":"chip-123","at":…,"h":"BucksWildChip",…}
 *
 * A chat text is at most 500 characters (messages.ts), so a long post's words are shortened to fit.
 */
import { accountByHandle, type Post } from "@/lib/critter";

const TAG = "critter:";
const MAX = 500;
type Kept = { id: string; at: number; h: string; k?: Post["kind"]; s?: string; c?: Post["call"]; st?: string };

/** The message to send for a post. */
export function critterShareBody(p: Post): string {
  const kept: Kept = { id: p.id.slice(0, 60), at: p.at, h: p.who.handle, k: p.kind, ...(p.sym ? { s: p.sym } : {}), ...(p.call ? { c: p.call } : {}), ...(p.story ? { st: p.story.slice(0, 40) } : {}) };
  const head = `${p.who.emoji} ${p.who.name} (@${p.who.handle}) on Critter:`;
  const tail = `${TAG}${JSON.stringify(kept)}`;
  const room = MAX - head.length - tail.length - 2;
  const text = p.text.length > room ? `${p.text.slice(0, Math.max(0, room - 1)).trimEnd()}…` : p.text;
  return `${head}\n${text}\n${tail}`;
}

/** A shared post back from a message, or null if it isn't one. */
export function readCritterShare(body: string): Post | null {
  const end = body.lastIndexOf(`\n${TAG}`);
  const first = body.indexOf("\n");
  if (end < 0 || first < 0 || first >= end) return null;
  try {
    const k = JSON.parse(body.slice(end + 1 + TAG.length)) as Kept;
    if (!k || typeof k.id !== "string" || typeof k.h !== "string") return null;
    const text = body.slice(first + 1, end);
    // The account as Critter knows it (its picture and badge), else as the first line says.
    const head = /^(\S+) (.+) \(@[^)]+\) on Critter:$/u.exec(body.slice(0, first));
    const who = accountByHandle(k.h) ?? { handle: k.h, name: head?.[2] ?? k.h, emoji: head?.[1] ?? "🦗", bio: "", kinds: [] };
    return { id: k.id, at: Number(k.at) || 0, who, text, kind: k.k ?? "sighting", replies: 0, reposts: 0, likes: 0, ...(k.s ? { sym: k.s } : {}), ...(k.c ? { call: k.c } : {}), ...(k.st ? { story: k.st } : {}) };
  } catch {
    return null;
  }
}
