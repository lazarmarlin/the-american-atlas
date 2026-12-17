/**
 * Everything a chat has passed around: photos, links, places, trails, trips,
 * pins, and day cards. Both people see the same list.
 */
import { ScreenHeader } from "@/components/screen-header";
import { useEffect, useRef, useState } from "react";
import { Download, MessageSquare, Search, X } from "lucide-react";
import { getFile } from "@/lib/file-get";
import { savePhoto } from "@/lib/save-photo";
import { createPortal } from "react-dom";
import { cachedThread } from "@/lib/chat-cache";
import { PAGE_SIZE, listThread, loadThreadPhoto, type ChatMessage, type ChatPlace, type Thread } from "@/lib/messages";
import { sizeText } from "@/lib/chat-media";
import { openSentFile } from "@/lib/share-file";
import { VideoViewer } from "@/components/chat-media";
import { useBackClose } from "@/lib/sheet-back";
import { TripSketch } from "@/components/trip-recap";

const TABS = ["All", "Messages", "Photos", "Files", "Links", "Places", "Trails", "Trips", "Pins"] as const;
export type SharedTab = (typeof TABS)[number];
type Tab = SharedTab;

function isLink(row: ChatMessage) {
  return row.kind === "link" || (row.kind === "text" && /https?:\/\//.test(row.body));
}

function matches(row: ChatMessage, tab: Tab) {
  if (tab === "All") return row.kind !== "text" || isLink(row) || row.pinned || (row.reactions?.pin ?? 0) > 0;
  if (tab === "Messages") return row.kind !== "where";
  if (tab === "Photos") return row.kind === "photo" || row.kind === "video";
  if (tab === "Files") return row.kind === "file";
  if (tab === "Links") return isLink(row);
  if (tab === "Places") return row.kind === "place" || row.kind === "here";
  if (tab === "Trails") return row.kind === "trail" || row.kind === "day";
  if (tab === "Trips") return row.kind === "trip";
  return Boolean(row.pinned) || (row.reactions?.pin ?? 0) > 0;
}

/** The words in a shared thing, for searching on the phone (encrypted chats, and what's saved here). */
function wordsOf(row: ChatMessage) {
  return [row.body, row.place?.name, row.trip?.name, row.trail?.name, row.here?.label, row.media?.name, row.board?.title, row.poll?.q]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** Each tab's kind of thing, looked for on the server through the whole chat (Pins: the latest messages). */
const ONLY: Partial<Record<Tab, string>> = { All: "all", Messages: "messages", Photos: "photos", Files: "files", Links: "links", Places: "places", Trails: "trails", Trips: "trips" };
type Found = { rows: ChatMessage[]; done: boolean; busy: boolean; error?: string };

export function SharedInChat({
  meId,
  thread,
  onClose,
  onOpenPlace,
  onOpenTrail,
  onOpenHere,
  onOpenBoard,
  onShowInChat,
  startTab = "All",
}: {
  meId: string;
  thread: Thread;
  /** Search this chat opens on Messages, with the keyboard up. */
  startTab?: Tab;
  onClose: () => void;
  /** Go to this message in the chat (and close this). */
  onShowInChat?: (id: string) => void;
  onOpenPlace?: (place: ChatPlace) => void;
  onOpenTrail?: (lines: [number, number][][]) => void;
  onOpenHere?: (lat: number, lon: number, label?: string, from?: Thread) => void;
  onOpenBoard?: (id: string) => void;
}) {
  const [found, setFound] = useState<Record<string, Found>>({});
  const [saved, setSaved] = useState<ChatMessage[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(startTab);
  // Searching: what's typed, and (a moment later) what's asked for.
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setQ(typed.trim().toLowerCase()), 300);
    return () => window.clearTimeout(t);
  }, [typed]);
  // An encrypted chat: the server can't look inside, so the phone searches what it opens.
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (thread.kind !== "friend") return;
    void import("@/lib/e2e-client")
      .then((e) => e.sealWith(thread.id))
      .then((seal) => setLocked(Boolean(seal.on)))
      .catch(() => undefined);
  }, [thread]);
  const keyOf = (which: Tab) => `${which}|${q}`;
  const [playing, setPlaying] = useState<ChatMessage | null>(null);
  const [viewing, setViewing] = useState<ChatMessage | null>(null);
  const busy = useRef(new Set<string>());
  useBackClose(() => {
    if (viewing) setViewing(null);
    else onClose();
  });

  // Encrypted ones opened on this device (e2e-client.ts); previews kept on R2 that come as links, fetched.
  const opened = async (rows: ChatMessage[]) => {
    const open = thread.kind === "friend" && rows.some((r) => r.sealed) ? await (await import("@/lib/e2e-client")).openRows(meId, thread.id, rows) : rows;
    return open.some((r) => /^https?:\/\//.test(r.thumb ?? "")) ? (await import("@/lib/thumb-inline")).inlineThumbs(open) : open;
  };

  /** The next page of this tab (older than what's shown), newest first; for a search, its matches. */
  function more(which: Tab) {
    const only = ONLY[which];
    const key = keyOf(which);
    const cur = found[key];
    if (!only || busy.current.has(key) || cur?.done) return;
    busy.current.add(key);
    setFound((all) => ({ ...all, [key]: { rows: cur?.rows ?? [], done: false, busy: true } }));
    const before = cur?.rows[cur.rows.length - 1]?.id;
    // An encrypted chat is searched here, page by page; otherwise the server finds the matches.
    const ask = q && !locked ? { q } : {};
    listThread({ data: { thread, media: true, only, ...ask, ...(before ? { before } : {}) } })
      .then(opened)
      .then((page) =>
        setFound((all) => {
          const have = all[key]?.rows ?? [];
          const ids = new Set(have.map((r) => r.id));
          const rows = [...have, ...page.slice().reverse().filter((r) => !ids.has(r.id))];
          return { ...all, [key]: { rows, done: page.length < PAGE_SIZE, busy: false } };
        }),
      )
      .catch(() => setFound((all) => ({ ...all, [key]: { rows: all[key]?.rows ?? [], done: true, busy: false, error: "No connection. Showing what's saved on this phone." } })))
      .finally(() => busy.current.delete(key));
  }

  useEffect(() => {
    let dead = false;
    void cachedThread(meId, thread).then((rows) => {
      if (!dead && rows?.length) setSaved(rows);
    });
    return () => {
      dead = true;
    };
  }, [meId, thread]);
  // Messages: nothing to show until there's something to look for.
  const waiting = tab === "Messages" && !q;
  useEffect(() => {
    if (!found[keyOf(tab)] && !waiting) more(tab);
    // Pins: the latest messages are enough (pins are few).
    if (tab === "Pins" && !found[keyOf("Pins")]) {
      const key = keyOf("Pins");
      listThread({ data: { thread, media: true } })
        .then(opened)
        .then((rows) => setFound((all) => ({ ...all, [key]: { rows: rows.slice().reverse(), done: true, busy: false } })))
        .catch(() => setNote("No connection. Showing what's saved on this phone."));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q, locked]);

  const here = found[keyOf(tab)];
  const hit = (row: ChatMessage) => !q || wordsOf(row).includes(q);
  // No connection: what this phone has saved, newest first.
  const shown = waiting ? [] : (here && !here.error ? here.rows.filter((row) => matches(row, tab)) : (saved ?? []).filter((row) => matches(row, tab)).reverse()).filter(hit);
  // Searching an encrypted chat on the phone: keep opening older pages until there's a screenful (or the start).
  useEffect(() => {
    if (q && locked && here && !here.busy && !here.done && shown.length < 24) more(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, locked, here?.busy, here?.done, shown.length]);
  const loading = !waiting && (!here || (here.busy && !here.rows.length));
  const grid = tab === "Photos";
  return createPortal(
    <div role="dialog" aria-label={tab === "Messages" ? "Search this chat" : "Shared in this chat"} className="screen-top fixed inset-0 z-[70] flex flex-col bg-bg">
      <ScreenHeader
        title={tab === "Messages" ? "Search this chat" : "Shared"}
        subtitle={tab === "Messages" ? "Every message, back to the first one" : "Photos, videos, files, links, places, and trails"}
        onBack={onClose}
        backLabel="Back to the chat"
      />
      <div className="flex shrink-0 gap-1 overflow-x-auto px-3 py-2">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={"h-9 shrink-0 rounded-full px-3 text-sm " + (tab === item ? "bg-elevated text-ink" : "text-faint")}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="shrink-0 px-3 pb-2">
        <label className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-3">
          <Search className="size-4 shrink-0 text-faint" />
          <input
            type="search"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={`Search ${tab === "All" ? "everything shared" : tab === "Messages" ? "every message" : tab.toLowerCase()}`}
            aria-label={tab === "Messages" ? "Search this chat" : "Search what's shared"}
            autoFocus={startTab === "Messages"}
            className="min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          {typed ? (
            <button type="button" aria-label="Clear the search" onClick={() => setTyped("")} className="text-faint">
              <X className="size-4" />
            </button>
          ) : null}
        </label>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-3 pb-6"
        onScroll={(event) => {
          const el = event.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) more(tab);
        }}
      >
        {note || here?.error ? <p className="mb-2 text-sm text-muted">{here?.error ?? note}</p> : null}
        {loading && !shown.length ? <p className="text-sm text-muted">Loading…</p> : null}
        {!loading && !shown.length ? <p className="text-sm text-muted">{waiting ? "Search every message in this chat, back to the first one." : q ? (here?.busy ? "Looking…" : `Nothing matching "${typed.trim()}".`) : "Nothing here yet."}</p> : null}
        {grid ? (
          <ul className="grid grid-cols-3 gap-1">
            {shown.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  aria-label={row.kind === "video" ? "Play the video" : "See the photo"}
                  onClick={() => (row.kind === "video" ? setPlaying(row) : setViewing(row))}
                  className="relative block aspect-square w-full overflow-hidden rounded-md bg-elevated"
                >
                  {row.thumb ? <img src={row.thumb} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-2xl">🖼️</span>}
                  {row.kind === "video" ? <span className="absolute inset-0 grid place-items-center bg-black/25 text-lg text-white">▶</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid gap-2">
            {shown.map((row) => (
              <SharedRow key={row.id} row={row} q={q} thread={thread} meId={meId} onPlay={setPlaying} onView={setViewing} onShowInChat={onShowInChat} onNote={setNote} onOpenPlace={onOpenPlace} onOpenTrail={onOpenTrail} onOpenHere={onOpenHere} onOpenBoard={onOpenBoard} onClose={onClose} />
            ))}
          </ul>
        )}
        {here?.busy && here.rows.length ? <p className="py-3 text-center text-xs text-faint">Loading more…</p> : null}
      </div>
      {playing ? <VideoViewer thread={thread} id={playing.id} thumb={playing.thumb} meId={meId} onClose={() => setPlaying(null)} /> : null}
      {viewing ? (
        <PhotoViewer
          thread={thread}
          meId={meId}
          row={viewing}
          rows={shown.filter((r) => r.kind === "photo")}
          onStep={setViewing}
          onShowInChat={onShowInChat ? (id) => onShowInChat(id) : undefined}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </div>,
    document.body,
  );
}

/** A photo, full size: the preview first, then the whole picture; save it to the phone. */
export function PhotoViewer({
  thread,
  meId,
  row,
  rows = [],
  onStep,
  onShowInChat,
  onClose,
}: {
  thread: Thread;
  meId: string;
  row: ChatMessage;
  /** The photos to swipe through (this one among them). */
  rows?: ChatMessage[];
  onStep?: (row: ChatMessage) => void;
  onShowInChat?: (id: string) => void;
  onClose: () => void;
}) {
  const [image, setImage] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const at = rows.findIndex((r) => r.id === row.id);
  const step = (by: number) => {
    const next = at >= 0 ? rows[at + by] : undefined;
    if (next && onStep) onStep(next);
  };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    let dead = false;
    setImage(null);
    getFile((link) => loadThreadPhoto({ data: { thread, id: row.id, link } }))
      .then(async (got) => (await import("@/lib/e2e-client")).chatFile(meId, thread, row.id, got))
      .then((got) => {
        if (!dead) setImage(got);
      })
      .catch(() => {
        if (!dead) setSaid("Couldn't open that photo.");
      });
    return () => {
      dead = true;
    };
  }, [row.id, thread, meId]);
  return createPortal(
    <div className="screen-top fixed inset-0 z-[80] flex flex-col bg-black" role="dialog" aria-label="Photo">
      <div className="flex items-center justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pb-2">
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur">
          <X className="size-5" />
        </button>
        <div className="flex items-center gap-2">
          {said ? <span className="max-w-48 text-right text-xs text-white/80">{said}</span> : null}
          <button
            type="button"
            disabled={!image}
            onClick={() => {
              if (!image) return;
              setSaid(null);
              savePhoto(image)
                .then(setSaid)
                .catch((err) => setSaid(err instanceof Error ? err.message : "Couldn't save it."));
            }}
            aria-label="Save the photo"
            className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur disabled:opacity-40"
          >
            <Download className="size-5" />
          </button>
        </div>
      </div>
      <div
        className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center p-2"
        onClick={onClose}
        onTouchStart={(e) => (swipe.current = { x: e.touches[0]?.clientX ?? 0, y: e.touches[0]?.clientY ?? 0 })}
        onTouchEnd={(e) => {
          const from = swipe.current;
          swipe.current = null;
          const t = e.changedTouches[0];
          if (!from || !t) return;
          const dx = t.clientX - from.x;
          // Sideways, and more sideways than up or down: the next or the one before.
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - from.y) * 1.5) step(dx < 0 ? 1 : -1);
        }}
      >
        {image || row.thumb ? (
          <img src={image ?? row.thumb} alt="" onClick={(e) => e.stopPropagation()} className={"max-h-full max-w-full object-contain " + (image ? "" : "opacity-60 blur-sm")} />
        ) : (
          <p className="text-sm text-white/70">Opening…</p>
        )}
        {rows.length > 1 && at >= 0 ? (
          <>
            {at > 0 ? (
              <button type="button" aria-label="The photo before" onClick={(e) => (e.stopPropagation(), step(-1))} className="absolute top-1/2 left-1 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl text-white">
                ‹
              </button>
            ) : null}
            {at < rows.length - 1 ? (
              <button type="button" aria-label="The next photo" onClick={(e) => (e.stopPropagation(), step(1))} className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl text-white">
                ›
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <p className="min-w-0 flex-1 text-sm text-white/90">
          {row.body ? <span className="block">{row.body}</span> : null}
          <span className="block text-xs text-white/60">
            {row.fromName}
            {rows.length > 1 && at >= 0 ? ` · ${at + 1} of ${rows.length}` : ""}
          </span>
        </p>
        {onShowInChat ? (
          <button type="button" onClick={() => onShowInChat(row.id)} className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">
            Show in chat
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/** A long message: the part around what was searched for (from its start when that's near it). */
export function snippet(body: string, q: string, room = 140) {
  const text = body.replace(/\s+/g, " ").trim();
  const at = q ? text.toLowerCase().indexOf(q) : -1;
  if (at < 0 || text.length <= room || at + q.length <= room - 20) return text.slice(0, room);
  // About 40 characters before the words (less near the end, so the end shows), from a word's start.
  const from = Math.max(0, Math.min(at - 40, text.length - room));
  const space = text.indexOf(" ", from);
  const start = from > 0 && space >= 0 && space < at ? space + 1 : from;
  const end = Math.min(text.length, start + room);
  return `…${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

function SharedRow({
  row,
  q,
  thread,
  meId,
  onPlay,
  onView,
  onShowInChat,
  onNote,
  onOpenPlace,
  onOpenTrail,
  onOpenHere,
  onOpenBoard,
  onClose,
}: {
  row: ChatMessage;
  /** What's being searched for: a text shows the part around it. */
  q: string;
  thread: Thread;
  meId: string;
  onPlay: (row: ChatMessage) => void;
  onView: (row: ChatMessage) => void;
  onShowInChat?: (id: string) => void;
  onNote: (note: string | null) => void;
  onOpenPlace?: (place: ChatPlace) => void;
  onOpenTrail?: (lines: [number, number][][]) => void;
  onOpenHere?: (lat: number, lon: number, label?: string, from?: Thread) => void;
  onOpenBoard?: (id: string) => void;
  onClose: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const title =
    row.kind === "photo"
      ? row.body || "Photo"
      : row.kind === "video"
        ? `Video${row.media?.seconds ? ` · ${Math.floor(row.media.seconds / 60)}:${String(row.media.seconds % 60).padStart(2, "0")}` : ""}`
        : row.kind === "file"
          ? row.media?.name || "File"
          : row.kind === "place"
        ? row.place?.name || "A place"
        : row.kind === "here"
          ? row.here?.label || "I'm here"
          : row.kind === "trail"
            ? row.trail?.name || "A trail"
            : row.kind === "trip"
              ? row.trip?.name || "A trip"
              : row.kind === "day"
                ? row.day?.day || "A day"
                : row.kind === "voice"
                  ? "Voice note"
                  : row.kind === "board"
                    ? row.board?.title || "A board"
                    : row.kind === "poll"
                      ? row.poll ? `Poll: ${row.poll.q}` : "A poll"
                      : row.kind === "where"
                        ? "Where am I?"
                        : snippet(row.body, q);
  const open = () => {
    if (row.kind === "place" && row.place && onOpenPlace) {
      onClose();
      onOpenPlace(row.place);
    } else if (row.kind === "trail" && row.trail && onOpenTrail) {
      onClose();
      onOpenTrail(row.trail.lines);
    } else if (row.kind === "day" && row.day?.trail && onOpenTrail) {
      onClose();
      onOpenTrail(row.day.trail.lines);
    } else if (row.kind === "here" && row.here) {
      onClose();
      if (row.here.placeId && onOpenPlace) {
        onOpenPlace({
          id: row.here.placeId,
          name: row.here.label,
          category: "",
          state: row.here.state,
          lat: row.here.lat,
          lon: row.here.lon,
          points: 0,
          visitedOn: null,
          visited: false,
        });
      } else onOpenHere?.(row.here.lat, row.here.lon, `${row.fromName} was here · ${row.here.label}`);
    } else if (row.kind === "board" && row.board && onOpenBoard) {
      onClose();
      onOpenBoard(row.board.id);
    } else if (row.kind === "link") {
      window.open(row.body, "_blank", "noopener");
    } else if (row.kind === "video") {
      onPlay(row);
    } else if (row.kind === "photo") {
      onView(row);
    } else if (row.kind === "text" && isLink(row)) {
      const url = row.body.match(/https?:\/\/[^\s]+/)?.[0];
      if (url) window.open(url, "_blank", "noopener");
    } else if (row.kind === "text") {
      // A message found by searching: go to it.
      onShowInChat?.(row.id);
    } else if (row.kind === "file" && !opening) {
      setOpening(true);
      onNote(null);
      loadThreadPhoto({ data: { thread, id: row.id, link: true } })
        .then(async ({ image }) => (await import("@/lib/e2e-client")).chatFile(meId, thread, row.id, image, true))
        .then((image) => openSentFile(image, row.media?.name ?? "file", row.media?.type ?? "", row.media?.gz === true))
        .catch((err) => onNote(err instanceof Error ? err.message : "Couldn't open that file."))
        .finally(() => setOpening(false));
    }
  };
  return (
    <li className="flex items-stretch gap-1.5">
      <button type="button" onClick={open} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-line px-2 py-2 text-left">
        {(row.kind === "photo" || row.kind === "video") && row.thumb ? (
          <span className="relative size-14 shrink-0 overflow-hidden rounded-lg">
            <img src={row.thumb} alt="" className="size-full object-cover" />
            {row.kind === "video" ? <span className="absolute inset-0 grid place-items-center bg-black/25 text-lg text-white">▶</span> : null}
          </span>
        ) : null}
        {row.kind === "file" ? <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-elevated text-2xl">{opening ? "…" : "📎"}</span> : null}
        {row.kind === "trail" && row.trail ? (
          <span className="w-20 shrink-0">
            <TripSketch lines={row.trail.lines} dots={[]} height={52} />
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] tracking-widest text-faint uppercase">{row.kind === "text" ? (isLink(row) ? "Link" : "Message") : row.kind}</span>
          <span className={"text-sm " + (row.kind === "text" && !isLink(row) ? "line-clamp-3" : "block truncate")}>{title}</span>
          <span className="block truncate text-xs text-faint">
            {row.fromName}
            {q && row.at ? ` · ${new Date(row.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: new Date(row.at).getFullYear() === new Date().getFullYear() ? undefined : "numeric" })}` : ""}
            {row.kind === "file" && row.media ? ` · ${sizeText(row.media.size)}` : ""}
          </span>
        </span>
      </button>
      {onShowInChat ? (
        <button type="button" onClick={() => onShowInChat(row.id)} aria-label="Show in chat" className="flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-line text-[10px] leading-tight text-muted">
          <MessageSquare className="size-4" />
          In chat
        </button>
      ) : null}
    </li>
  );
}
