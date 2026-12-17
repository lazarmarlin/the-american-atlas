/**
 * Each whole conversation (and the message list), kept on the
 * phone so chats open with no signal. Kept per signed-in person.
 */
import type { BoardItem, ChatMessage, Thread } from "@/lib/messages";
import { kvStore } from "@/lib/idb-kv";

const store = kvStore("atlas-chat-cache");
const read = <T>(key: string) => store.get<T>(key);
const write = (key: string, value: unknown) => store.put(key, value);

const threadKey = (me: string, thread: Thread) => `${me}:${thread.kind}:${thread.id}`;

export function cachedThread(me: string, thread: Thread) {
  // A friend's saved profile once shared this key: only a list of messages counts.
  return read<unknown>(threadKey(me, thread)).then((rows) => (Array.isArray(rows) ? (rows as ChatMessage[]) : null));
}

/** The whole conversation is kept on the phone (up to this many messages). */
export const THREAD_CACHE_MAX = 10000;

export function cacheThread(me: string, thread: Thread, rows: ChatMessage[]) {
  return write(threadKey(me, thread), rows.slice(-THREAD_CACHE_MAX));
}

export function cachedBoard(me: string) {
  return read<BoardItem[]>(`${me}:board`);
}

export function cacheBoard(me: string, rows: BoardItem[]) {
  return write(`${me}:board`, rows);
}

/** Full-size chat photos already loaded, so they show sharp straight away next time. */
export function cachedPhoto(me: string, id: string) {
  return read<string>(`${me}:photo:${id}`);
}

export function cachePhoto(me: string, id: string, image: string) {
  return write(`${me}:photo:${id}`, image);
}

/** A kept copy that won't draw (half-saved, or a kind of picture this phone can't show): fetch it again next time. */
export function forgetPhoto(me: string, id: string) {
  return store.drop([`${me}:photo:${id}`]);
}

/** Messages waiting to go out (see chat-outbox.ts). */
export function cachedOutbox<T>(me: string) {
  return read<T[]>(`${me}:outbox`);
}

export function cacheOutbox(me: string, rows: unknown[]) {
  return write(`${me}:outbox`, rows);
}

export function cachedFriends<T>(me: string) {
  return read<T[]>(`${me}:friends`);
}

export function cacheFriends(me: string, rows: unknown[]) {
  return write(`${me}:friends`, rows);
}

// Not `${me}:friend:${id}`: that's the saved chat with them (threadKey), and
// sharing it crashed their profile (a list of messages read as a profile).
export function cachedFriendPage<T>(me: string, id: string) {
  return read<unknown>(`${me}:profile:${id}`).then((page) => {
    const row = page as { badges?: unknown; trails?: unknown; recent?: unknown } | null;
    return row && !Array.isArray(row) && Array.isArray(row.badges) && Array.isArray(row.trails) ? (page as T) : null;
  });
}

export function cacheFriendPage(me: string, id: string, page: unknown) {
  return write(`${me}:profile:${id}`, page);
}

export function cachedGroups<T>(me: string) {
  return read<T[]>(`${me}:groups`);
}

export function cacheGroups(me: string, rows: unknown[]) {
  return write(`${me}:groups`, rows);
}

/** `hideShared`: they removed a picture a friend shared (as of then); a newer one shows again. */
export type CachedWall = { image: string; filter: string; sync: boolean; hideShared?: number };

export function cachedWall(me: string, thread: Thread) {
  return read<CachedWall>(`${me}:wall:${thread.kind}:${thread.id}`);
}

export function cacheWall(me: string, thread: Thread, wall: CachedWall | null) {
  return write(`${me}:wall:${thread.kind}:${thread.id}`, wall);
}
