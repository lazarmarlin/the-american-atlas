/**
 * Unread messages and thumbs-up, checked every so often while the app runs.
 * New ones get a phone notification unless you're looking at that
 * conversation. (In the background the phone app checks natively instead.)
 */
import { create } from "zustand";
import { nativeApp } from "@/lib/native";
import { useSettings } from "@/lib/atlas-settings";
import { isQuiet } from "@/lib/chat-look";
import { notifyMessage } from "@/lib/live-notify";
import { startOutbox } from "@/lib/chat-outbox";
import { ensurePush, setWatchOpen, showThroughWatch, startMessageWatch } from "@/lib/message-watch";
import { unreadSummary, type Thread, type UnreadSummary } from "@/lib/messages";

const SEEN_KEY = "atlas-notified-messages";
const EMPTY: UnreadSummary = { friends: {}, groups: {}, likes: 0, latest: [] };

type ChatState = {
  summary: UnreadSummary;
  /** The conversation on screen, if any ("friend:<id>" / "group:<id>"). */
  open: string | null;
  setOpen: (thread: Thread | null) => void;
  refresh: () => Promise<void>;
  /** The same, at most every 30 s: for an open chat's checks every few seconds (unread counts elsewhere don't need that pace). */
  refreshSome: () => Promise<void>;
  total: () => number;
};

const keyOf = (thread: Thread) => `${thread.kind}:${thread.id}`;

function seenIds(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function saveSeen(ids: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...ids].slice(-100)));
  } catch {
    /* fine */
  }
}

let lastLikes = -1;
let lastRefresh = 0;
let accountId = "";

export const useChat = create<ChatState>((set, get) => ({
  summary: EMPTY,
  open: null,
  setOpen: (thread) => {
    const key = thread ? keyOf(thread) : "";
    set({ open: key || null });
    setWatchOpen(key);
  },
  total: () => {
    const s = get().summary;
    return Object.values(s.friends).reduce((a, b) => a + b, 0) + Object.values(s.groups).reduce((a, b) => a + b, 0) + s.likes;
  },
  refreshSome: async () => {
    if (Date.now() - lastRefresh < 30_000) return;
    await get().refresh();
  },
  refresh: async () => {
    lastRefresh = Date.now();
    let summary: UnreadSummary;
    try {
      summary = await unreadSummary();
    } catch {
      return;
    }
    const { open } = get();
    // Whatever is on screen right now counts as read.
    if (open) {
      const [kind, id] = open.split(":") as ["friend" | "group", string];
      const bucket = kind === "group" ? summary.groups : summary.friends;
      if (bucket[id]) summary = { ...summary, [kind === "group" ? "groups" : "friends"]: { ...bucket, [id]: 0 } };
    }
    set({ summary });
    const seen = seenIds();
    const fresh = summary.latest.filter((m) => !seen.has(m.id) && keyOf(m.thread) !== open && !isQuiet(accountId, m.thread));
    for (const m of summary.latest) seen.add(m.id);
    saveSeen(seen);
    // The Android app notifies natively, sharing one "already notified" list
    // with its own background check (so a message never shows twice).
    // Encrypted ones: opened here (this phone has the key), so the notification says what it says.
    if (accountId && fresh.some((m) => m.sealed)) {
      const { openPreview } = await import("@/lib/e2e-client");
      for (const m of fresh) {
        if (!m.sealed) continue;
        const text = await openPreview(accountId, m.thread.id, m.sealed, m.kind ?? "text");
        if (text != null) m.preview = text;
      }
    }
    // Chat games: your turn, a result (each once; not for the chat you're looking at).
    const games = await import("@/lib/board-play")
      .then(({ myGameNotices }) => myGameNotices())
      .catch(() => [] as { id: string; title: string; body: string; thread: string }[]);
    const freshGames = games.filter((g) => !seen.has(g.id) && g.thread !== open);
    for (const g of games) seen.add(g.id);
    saveSeen(seen);
    const items = [
      // A telegram carries its speed, for playing it out loud (an encrypted one: the usual speed).
      ...fresh.map((m) => ({ id: m.id, title: m.from, body: m.preview, thread: `${m.thread.kind}:${m.thread.id}`, ...(m.wpm ? { wpm: m.wpm } : m.sealed && /^[.\-]+( +(\/ +)?[.\-]+)*$/.test(m.preview.trim()) ? { wpm: 12 } : {}) })),
      ...freshGames,
    ];
    if (await showThroughWatch(items, [...summary.latest.map((m) => m.id), ...games.map((g) => g.id)], summary.likes)) {
      lastLikes = summary.likes;
      return;
    }
    for (const m of fresh.slice(0, 3).reverse()) void notifyMessage(m.from, m.preview);
    for (const g of freshGames.slice(0, 2)) void notifyMessage(g.title, g.body);
    if (lastLikes >= 0 && summary.likes > lastLikes) void notifyMessage("New thumbs-up", "A friend liked one of your badges or check-ins.");
    lastLikes = summary.likes;
  },
}));

let timer = 0;
/** Start checking (once, after sign-in). Returns a stop function. */
export function startChatChecks(userId?: string) {
  accountId = userId ?? "";
  window.clearInterval(timer);
  // Messages written with no signal go out from here, even with the chat closed.
  const stopOutbox = userId ? startOutbox(userId) : () => {};
  // Native check first, so the first refresh can already notify through it.
  void (userId ? startMessageWatch(userId, [...seenIds()]) : Promise.resolve()).finally(() => void useChat.getState().refresh());
  const tick = () => {
    // The phone app in the background while tracking: its own native check
    // notifies every minute (MessageWatch), so asking from here as well was a
    // second request every 45 s for nothing.
    const settings = useSettings.getState();
    if (nativeApp && document.visibilityState !== "visible" && (settings.trackTravel || settings.shareOnly)) return;
    void ensurePush();
    void useChat.getState().refresh();
  };
  timer = window.setInterval(tick, 45_000);
  const onShow = () => {
    if (document.visibilityState === "visible") tick();
  };
  document.addEventListener("visibilitychange", onShow);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onShow);
    stopOutbox();
  };
}
