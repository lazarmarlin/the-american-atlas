import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { haptic } from "@/lib/haptic";
import { useKeyboardArea } from "@/lib/keyboard-area";
import { ScreenHeader } from "@/components/screen-header";
import { getFile } from "@/lib/file-get";
import { createPortal } from "react-dom";
import { useChat } from "@/lib/chat-store";
import { PUSH_EVENT, pushWorking } from "@/lib/message-watch";
import { songLink } from "@/lib/song-link";
import { cachedGame, freshGame } from "@/lib/game-cache";
import { allowTranscriptDownload, dropTranscript, retryTranscript, useTranscripts, wantTranscript } from "@/lib/transcribe";
import { PAGE_SIZE, clearThread, deleteMessage, markAllRead, markThreadRead, editMessage, emptyReactions, guessWhere, listThread, votePoll, loadThreadPhoto, messageBoard, searchChats, setThreadPin, threadStanding, toggleReaction, type BoardItem, type ChatHere, type ChatHit, type ChatMessage, type ChatPlace, type ChatPoll, type ChatTrail, type ChatWhere, type Thread } from "@/lib/messages";
import { FIXED_MARKS, isFixedMark, markOf } from "@/lib/reaction-emoji";
import { StateTiles } from "@/components/state-tiles";
import { TILE_NAMES } from "@/lib/state-tiles";
import { loadMeta } from "@/lib/atlas-model";
import { milesBetween, readDeviceLocation, type Fix } from "@/lib/nearby";
import { readGps } from "@/lib/photo-file";
import { categoryName } from "@/lib/place-kinds";
import { pushBack, useBackClose } from "@/lib/sheet-back";
import { nameHere } from "@/lib/here";
import { FxPicker, FxText } from "@/components/chat-fx";
import { ChatWeatherChip } from "@/components/chat-weather";
import { ChatSky, logRidgeSighting, ridgeHit, type SkyStarShot } from "@/components/chat-sky";
import { SkyReaction } from "@/components/sky-reaction";
import { GlossBubble, GlossEditor, GlossList, GlossWord, wordAtPoint } from "@/components/chat-glossary";
import { glossSplit, useGlossary, type GlossItem } from "@/lib/glossary";
import { SkyWheel, isSkyCat, noteSkyRecent, pickAt, wheelCentre } from "@/components/sky-wheel";
import { isSkyReaction, stickerInfo } from "@/lib/stickers";

/** Sky reactions that came in while you were away play when you open the chat: up to 3 days back, the last 12. */
const SKY_UNREAD_MS = 3 * 24 * 60 * 60 * 1000;
const SKY_QUEUE_MAX = 12;

/** Sky reactions sent one after another by the same person: shown side by side, in a row. */
function skyRun<T extends { id: string; kind: string; fromId: string; at: number; sticker?: { id: string } | null }>(list: T[], index: number) {
  const isSky = (r: T | undefined) => Boolean(r && r.kind === "sticker" && isSkyReaction(r.sticker?.id));
  const row = list[index];
  if (!isSky(row)) return null;
  const linked = (a: T, b: T) => isSky(a) && isSky(b) && a.fromId === b.fromId && Math.abs(b.at - a.at) < 30 * 60 * 1000;
  let start = index;
  while (start > 0 && linked(list[start - 1]!, list[start]!)) start--;
  let end = index;
  while (end + 1 < list.length && linked(list[end]!, list[end + 1]!)) end++;
  return { first: start === index, rows: list.slice(start, end + 1) };
}
import { chatWeather } from "@/lib/chat-weather";
import type { SkyFx } from "@/lib/sky-fx";
import { ChatInk, InkToolbar, inkBody, markUp, useInk, type InkTag } from "@/components/chat-ink";
import { isRevealed, revealLine, ScratchCover, useReveals } from "@/components/chat-reveal";
import { guessSpot } from "@/lib/sky";
import { friendSpot } from "@/lib/friend-spots";
import { fxOf, isOverlayBody, isInkBody, isRevealBody, shownText, splitTag } from "@/lib/chat-tags";
import { dropFromOutbox, isConnectionError, onOutboxSent, retryFromOutbox, sendOrQueue, useOutbox } from "@/lib/chat-outbox";
import { THREAD_CACHE_MAX, cacheBoard, cachePhoto, cacheThread, cachedBoard, cachedPhoto, cachedThread, forgetPhoto } from "@/lib/chat-cache";
import { savePhoto } from "@/lib/save-photo";
import { freshPoints, thinTrail, useGhost, type GhostPoint } from "@/lib/ghost-trail";
import { useSettings } from "@/lib/atlas-settings";
import { trailCard } from "@/lib/trail-card";
import { BookOpen, Clock, Copy, Download, Lock, Pencil, LogOut, Map as MapIcon, MapPinPlus, Maximize2, MoreHorizontal, Pin, Reply, Trash2, Undo2, Users, X } from "lucide-react";
import { TripSketch } from "@/components/trip-recap";
import { tripDates } from "@/lib/trips";
import { Images, ImageIcon, Search, Settings } from "lucide-react";
import { WallpaperScreen } from "@/components/chat-wallpaper";
import { EncryptionLine, EncryptionSheet, useChatSeal } from "@/components/chat-encryption";
import { ExportSheet, IntoChatSheet } from "@/components/chat-backup";
import { wallpaperFor } from "@/lib/wallpaper";
import { Gamepad2, Music, ArrowDown, ArrowUp, Camera, Check, HelpCircle, Hourglass, ImagePlay, Mail, PenLine, ListTodo, LocateFixed, MapPinned, Mic, Paperclip, Plus, RadioTower, Route, Send, Video, Vote } from "lucide-react";
import { isTelegramBody } from "@/lib/morse";
import { gifBody, isGifBody, readGif } from "@/lib/gifs";
import { FileBubble, UploadBubble, VideoBubble, VideoViewer } from "@/components/chat-media";
import { sendMedia, useUploads } from "@/lib/chat-media";
import { openSentFile } from "@/lib/share-file";
import { allowMic } from "@/lib/mic";
import { BoardsPage } from "@/components/boards-page";
import { BoardKindIcon } from "@/components/board-ui";
import { GameBoard } from "@/components/chat-games";
import { isGameKind, myTurnIn } from "@/lib/game-rules";
import { KIND_LOOK } from "@/lib/board-look";
import { tickerIn } from "@/lib/exchange-tickers";
import { OPEN_TICKER, openTicker } from "@/components/chat-ticker-event";
import { ChatLookScreen } from "@/components/chat-look";
import { applyShared } from "@/lib/chat-look";
import { LOOK_DEFAULT, nickOf, readLook, useLookVersion, wallVeil, withAlpha, type ChatLook } from "@/lib/chat-look";
import { loadTheme } from "@/lib/chat-theme";
import { SharedInChat, type SharedTab } from "@/components/chat-shared";
import { ChatStickerView, StickerTray } from "@/components/chat-stickers";
import { ChatCamera } from "@/components/chat-camera";
import { YouMarkerFace } from "@/components/you-marker-face";
import { stickerText, type StickerInfo } from "@/lib/stickers";
import { THREAD_REFUSED, loadStreaks, sendSkyStar, useChatPulse, usePulseFor, streakMayHaveChanged } from "@/lib/chat-pulse-live";
import { STREAK_HURRY_MS, STREAK_SHOWS, myZone, type Listening, type Streak } from "@/lib/chat-pulse";
import { History, Sparkles, Sticker, UserPlus } from "lucide-react";
import { AddPeopleSheet } from "@/components/chat-add-people";
import { MyStickersSheet } from "@/components/my-stickers";
import { AiCard, AskAiSheet } from "@/components/chat-ai";
import type { AiAnswer } from "@/lib/chat-ai";

/** My stickers in the chat's menu, sending into the open chat (heard by its thread). */
const SEND_STICKER_EVENT = "atlas:send-sticker";
import { chatPhotoData } from "@/lib/chat-photo";
import { nativeApp } from "@/lib/native";
import { arrangeChats, useChatPins } from "@/lib/chat-pins";
import { PinOff } from "lucide-react";

const PHOTO_LINK = /^https?:\/\/(?:photos\.app\.goo\.gl|photos\.google\.com|goo\.gl\/photos)\/\S+$/i;

export type ChatPlaceOption = {
  id: string;
  name: string;
  state?: string;
  category?: string;
  lat: number | null;
  lon: number | null;
  visitedOn?: string | null;
};
export type ChatPhoto = { thumb: string; image: string; lat: number | null; lon: number | null; takenAt: number | null };

function newId() {
  return `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function blurb(row: ChatMessage) {
  if (row.kind === "photo") return "Photo";
  if (row.kind === "voice") return "Voice note";
  if (row.kind === "video") return "Video";
  if (row.kind === "file") return row.media?.name || "A file";
  if (row.kind === "link") return "Google Photos";
  if (row.kind === "place") return row.place?.name || "A place";
  if (row.kind === "trip") return row.trip?.name || "A trip";
  if (row.kind === "trail") return row.trail?.name || "A trail";
  if (row.kind === "here") return row.here?.label || "I'm here";
  if (row.kind === "day") return row.day ? `A day · ${row.day.day}` : "A day";
  if (row.kind === "board") return row.board?.title || "A board";
  if (row.kind === "poll") return row.poll ? `Poll: ${row.poll.q}` : "A poll";
  if (row.kind === "where") return "Where am I?";
  if (row.kind === "ai") return row.ai ? `AI: ${row.ai.q}` : "An AI answer";
  if (row.kind === "sticker") return stickerText(row.sticker?.id ?? "");
  return shownText(row.body);
}

/** The reactions on a message, built-ins first: [stored mark, emoji, count]. */
function reactionList(reactions: ChatMessage["reactions"]): [string, string, number][] {
  if (!reactions) return [];
  const out: [string, string, number][] = [];
  for (const [mark, glyph] of FIXED_MARKS) if (reactions[mark]) out.push([mark, glyph, reactions[mark]]);
  for (const [emoji, n] of Object.entries(reactions.more ?? {})) if (n > 0) out.push([emoji, emoji, n]);
  return out;
}

/** The first web address in a message (the one that gets a preview card). */
function firstLink(text: string) {
  const url = /https?:\/\/[^\s<>"]+/i.exec(text ?? "")?.[0]?.replace(/[).,!?;:'"]+$/, "");
  return url && !PHOTO_LINK.test(url) ? url : null;
}

const previews = new Map<string, Promise<import("@/lib/link-preview").LinkPreview | null>>();
/**
 * A link's preview under the message: its picture, title and site (link-preview.ts), fetched once it
 * scrolls into view. `keep`: false in an encrypted chat (the server doesn't keep it).
 */
function LinkCard({ url, keep }: { url: string; keep: boolean }) {
  const [got, setGot] = useState<import("@/lib/link-preview").LinkPreview | null | undefined>(undefined);
  const box = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let dead = false;
    const load = () => {
      let job = previews.get(url);
      if (!job) {
        job = import("@/lib/link-preview").then(({ linkPreview }) => linkPreview({ data: { url, keep } })).catch(() => null);
        previews.set(url, job);
      }
      void job.then((p) => !dead && setGot(p));
    };
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        seen.disconnect();
        load();
      }
    }, { rootMargin: "400px" });
    seen.observe(el);
    return () => {
      dead = true;
      seen.disconnect();
    };
  }, [url, keep]);
  if (got === null) return null;
  return (
    <a ref={box} href={url} target="_blank" rel="noopener noreferrer" className={"mt-1.5 block w-64 max-w-full overflow-hidden rounded-xl bg-black/10 " + (got ? "" : "h-0")} aria-label={got?.title ? `Open ${got.title}` : "Open the link"}>
      {got?.image ? <img src={got.image} alt="" className="block max-h-44 w-full object-cover" /> : null}
      {got && (got.title || got.site) ? (
        <span className="block px-2.5 py-2">
          {got.title ? <span className="line-clamp-2 block text-sm leading-snug font-semibold">{got.title}</span> : null}
          {got.site ? <span className="mt-0.5 block truncate text-xs opacity-70">{got.site}</span> : null}
        </span>
      ) : null}
    </a>
  );
}

/** A message's words: links you can open, and $TICKERS ($jack, $JACK) that open the stock. */
function linkParts(text: string) {
  return text.split(/(https?:\/\/\S+)/g).map((part, index) =>
    /^https?:\/\//.test(part) ? (
      <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="underline">
        {part.replace(/^https?:\/\//, "")}
      </a>
    ) : (
      <span key={index}>
        {part.split(/(\$[A-Za-z]{3,4}\b)/g).map((bit, j) => {
          const sym = tickerIn(bit);
          return sym ? (
            <button
              key={j}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openTicker(sym);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="font-semibold underline decoration-dotted underline-offset-2"
            >
              {bit}
            </button>
          ) : (
            // Your glossary's terms: marked, and tap for your note.
            glossSplit(bit, useGlossary.getState().items).map((g, k) => (typeof g === "string" ? g : <GlossWord key={`${j}-${k}`} text={g.text} item={g.item} />))
          )
        })}
      </span>
    ),
  );
}

/** Asking for the glossary's sheets (GlossSheets, in the open chat): add or edit an entry, or the whole list. */
const GLOSS_SHEET = "atlas-gloss-sheet";
type GlossAsk = { edit: { item?: GlossItem | null; from?: string; start?: string | null } } | { list: true };
const askGloss = (detail: GlossAsk) => window.dispatchEvent(new CustomEvent(GLOSS_SHEET, { detail }));

/** The glossary's sheets and the note bubble, for the open chat. */
function GlossSheets({ onNote }: { onNote: (text: string) => void }) {
  const [edit, setEdit] = useState<{ item?: GlossItem | null; from?: string; start?: string | null; key: number } | null>(null);
  const [list, setList] = useState(false);
  useEffect(() => {
    if (!useGlossary.getState().loaded) void useGlossary.getState().load();
    const on = (e: Event) => {
      const d = (e as CustomEvent<GlossAsk>).detail;
      if ("list" in d) setList(true);
      else setEdit({ ...d.edit, key: Date.now() });
    };
    window.addEventListener(GLOSS_SHEET, on);
    return () => window.removeEventListener(GLOSS_SHEET, on);
  }, []);
  useEffect(() => {
    if (!edit && !list) return;
    return pushBack(() => {
      if (edit) setEdit(null);
      else setList(false);
      return true;
    });
  }, [edit, list]);
  return (
    <>
      <GlossBubble onEdit={(item) => setEdit({ item, key: Date.now() })} />
      {list && !edit ? (
        <Sheet label="Your glossary" onClose={() => setList(false)}>
          <GlossList onEdit={(item) => setEdit({ item, key: Date.now() })} onAdd={() => setEdit({ key: Date.now() })} />
        </Sheet>
      ) : null}
      {edit ? (
        <Sheet label={edit.item ? "Edit glossary entry" : "Add to glossary"} onClose={() => setEdit(null)}>
          <GlossEditor
            key={edit.key}
            item={edit.item}
            from={edit.from}
            start={edit.start}
            onDone={(text) => {
              setEdit(null);
              if (text) onNote(text);
            }}
          />
        </Sheet>
      ) : null}
    </>
  );
}

const ChatTicker = lazy(() => import("@/components/chat-ticker"));
const ChatCritterCard = lazy(() => import("@/components/chat-critter-card"));
const ChatLyricCard = lazy(() => import("@/components/chat-lyric-card"));
const ChatCapsuleCard = lazy(() => import("@/components/chat-capsule"));
const GifPicker = lazy(() => import("@/components/chat-gifs").then((m) => ({ default: m.GifPicker })));
const ChatGifCard = lazy(() => import("@/components/chat-gifs").then((m) => ({ default: m.ChatGifCard })));
const GifBackdrop = lazy(() => import("@/components/chat-gifs").then((m) => ({ default: m.GifBackdrop })));
const TelegraphKey = lazy(() => import("@/components/chat-telegraph").then((m) => ({ default: m.TelegraphKey })));
const ChatTelegramCard = lazy(() => import("@/components/chat-telegraph").then((m) => ({ default: m.ChatTelegramCard })));
/** Stickers, AI answers, games and telegrams stand on their own, without a bubble round them. */
const bubbleFree = (row: ChatMessage) => row.kind === "sticker" || row.kind === "ai" || (row.kind === "board" && Boolean(row.board) && isGameKind(row.board!.kind)) || (row.kind === "text" && (isTelegramBody(row.body) || isGifBody(row.body)));
const LetterMaker = lazy(() => import("@/components/chat-letter").then((m) => ({ default: m.LetterMaker })));
const CapsuleMaker = lazy(() => import("@/components/chat-capsule").then((m) => ({ default: m.CapsuleMaker })));
/** A Critter post sent to the chat (critter-share.ts): drawn as a card. */
const isCritterShare = (body: string) => body.includes("\ncritter:{");
const isLyricShare = (body: string) => body.includes("\nlyrics:{");
const isCapsuleBody = (body: string) => body.includes("\ncapsule:{");

const shortDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Messages drawn at once; more as you scroll back (the rest wait on the phone, not on screen). */
const SHOW_STEP = 120;

/** Message a comes before message b (the server's order: time, then id). */
const earlier = (a: ChatMessage, b: ChatMessage) => a.at < b.at || (a.at === b.at && a.id < b.id);

/**
 * The newest page from the server, with the older messages already on the phone in front of it.
 * `whole`: the page is the whole conversation, so anything else on the phone was deleted.
 */
function withOlder(prev: ChatMessage[], recent: ChatMessage[], whole: boolean): ChatMessage[] {
  if (whole || !recent.length) return recent;
  const first = recent[0];
  const have = new Set(recent.map((row) => row.id));
  const older = prev.filter((row) => !have.has(row.id) && earlier(row, first));
  // One pin per chat: a pin in the newest page wins over an older one remembered.
  const pinnedNow = recent.some((row) => row.pinned);
  return [...(pinnedNow ? older.map((row) => (row.pinned ? { ...row, pinned: false } : row)) : older), ...recent];
}

/**
 * An older page from the server put in place: messages from `page[0]` up to `upTo` (exclusive) are
 * now exactly the page (fresh reactions/edits, deleted ones gone); everything else stays. Thumbs the
 * phone already had are kept when the server left them out.
 */
function withPage(cur: ChatMessage[], page: ChatMessage[], upTo: ChatMessage | null, toStart: boolean): ChatMessage[] {
  const thumbs = new Map(cur.filter((row) => row.thumb).map((row) => [row.id, row.thumb]));
  const fresh = page.map((row) => (row.thumb ? row : { ...row, thumb: thumbs.get(row.id) ?? "" }));
  const from = page[0];
  const inRange = (row: ChatMessage) => (upTo ? earlier(row, upTo) : true) && (toStart || !from || !earlier(row, from));
  const ids = new Set(page.map((row) => row.id));
  const rest = cur.filter((row) => !ids.has(row.id) && !inRange(row));
  return [...fresh, ...rest].sort((a, b) => (earlier(a, b) ? -1 : earlier(b, a) ? 1 : 0));
}

/** The same message as before (nothing about it changed)? Compared field by field. */
function sameRow(a: ChatMessage, b: ChatMessage) {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof ChatMessage>;
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    if (x && y && typeof x === "object" && typeof y === "object" && JSON.stringify(x) === JSON.stringify(y)) continue;
    return false;
  }
  return true;
}

/**
 * The new list with every unchanged message kept as the very object already on screen (and the old
 * list itself if nothing changed at all), so a check that found nothing new redraws nothing.
 */
function keepSame(cur: ChatMessage[] | null, next: ChatMessage[]): ChatMessage[] {
  if (!cur) return next;
  const had = new Map(cur.map((row) => [row.id, row]));
  let changed = cur.length !== next.length;
  const out = next.map((row, i) => {
    const old = had.get(row.id);
    const keep = old && sameRow(old, row) ? old : row;
    if (keep !== cur[i]) changed = true;
    return keep;
  });
  return changed ? out : cur;
}

/** What's worth saving again: count, ends, and the newest messages' state. */
function cacheSig(rows: ChatMessage[]) {
  const tail = rows.slice(-PAGE_SIZE).map((row) => [row.id, row.body, row.edited, row.pinned, row.read, row.reactions, row.poll?.votes, row.thumb ? 1 : 0]);
  return `${rows.length}|${rows[0]?.id}|${JSON.stringify(tail)}`;
}

/** Search your places by name ("adams wi" narrows by state). */
function searchPlaces(places: ChatPlaceOption[], query: string) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const parts = q.split(/\s+/).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  return places
    .filter((place) => {
      const name = place.name.toLowerCase();
      if (name.includes(q)) return true;
      return parts.length >= 2 && (place.state ?? "").toLowerCase() === last && name.includes(parts.slice(0, -1).join(" "));
    })
    .slice(0, 30);
}

/**
 * A conversation with a friend or a trip group. Long-press a message (or tap
 * its ··· button) for what you can do with it; tap a photo to see it full size.
 */
/** A conversation deleted (your copy): its thread key. */
const CHAT_CLEARED = "atlas-chat-cleared";

/** The most photos sent together (one album). */
const MAX_ALBUM = 10;

export function ChatThread({
  thread,
  meId,
  places,
  onAddToMap,
  onOpenPlace,
  onOpenTrail,
  onOpenHere,
  onOpenBoard,
  you = null,
  wallpaper = null,
  look = LOOK_DEFAULT,
  focusId,
  fill = false,
  past = null,
}: {
  thread: Thread;
  meId: string;
  places: ChatPlaceOption[];
  onAddToMap: (photo: ChatPhoto, place: ChatPlaceOption) => Promise<void>;
  onOpenPlace?: (place: ChatPlace) => void;
  onOpenTrail?: (lines: [number, number][][]) => void;
  onOpenHere?: (lat: number, lon: number, label?: string, from?: Thread) => void;
  onOpenBoard?: (id: string) => void;
  /** Where you are, so "I'm here" can send the place you're in. */
  you?: Fix | null;
  /** A picture behind the messages. */
  wallpaper?: string | null;
  /** Colors, text size, and wallpaper strength for this phone. */
  look?: ChatLook;
  /** Scroll this message into view once, from a search. */
  focusId?: string | null;
  /** Fill a full-screen chat: messages take the space, the box sits at the bottom. */
  fill?: boolean;
  /** An old chat with someone who isn't a friend now: for reading only, with this where the message box was. */
  past?: ReactNode;
}) {
  const readOnly = Boolean(past);
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  // Messages from someone you've blocked, in a group: folded until tapped.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
  const [rows, setRows] = useState<ChatMessage[] | null>(null);
  // Gone to a message further back than the phone keeps (Show in chat, a search hit): the stretch around
  // it, fetched for the purpose, drawn instead of the newest until "Back to the newest".
  const [history, setHistory] = useState<ChatMessage[] | null>(null);
  const historyRef = useRef<ChatMessage[] | null>(null);
  historyRef.current = history;
  const historyBusy = useRef(false);
  const historyStart = useRef(false);
  // The message box keeps its own text (typing mustn't redraw every message): the words here, and
  // just whether there are any (the send button or the mic) as state.
  const draftText = useRef("");
  const [hasText, setHasText] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<ChatMessage | null>(null);
  const [picking, setPicking] = useState<ChatMessage | null>(null);
  const [viewing, setViewing] = useState<{ id: string; thumb: string; image: string | null } | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  useEffect(() => setSavedNote(null), [viewing?.id]);
  const [attach, setAttach] = useState(false);
  // The telegraph key in place of the keyboard (chat-telegraph.tsx).
  const [telegraph, setTelegraph] = useState(false);
  // The GIF picker (chat-gifs.tsx).
  const [gifPicker, setGifPicker] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** Photos picked to send (several go as one album), waiting for a caption. */
  const [captionFor, setCaptionFor] = useState<File[] | null>(null);
  // Photos sent covered (scratch to reveal): chosen in the caption sheet, cleared after sending.
  const [scratchNext, setScratchNext] = useState(false);
  const scratchRef = useRef(false);
  scratchRef.current = scratchNext;
  const [uncovered, setUncovered] = useState(0);
  const [caption, setCaption] = useState("");
  const [trailsOpen, setTrailsOpen] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState<boolean | "games">(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [capsuleOpen, setCapsuleOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const [letterOpen, setLetterOpen] = useState<{ miles: number | null; from: string | null } | null>(null);
  const fxTimer = useRef<number | undefined>(undefined);
  const fxHeld = useRef(false);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const markerIcon = useSettings((state) => state.markerIcon);
  const markerColor = useSettings((state) => state.markerColor);
  const reactionRow = useSettings((state) => state.reactions);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [query, setQuery] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // A video playing full screen, and a file being opened.
  const [playing, setPlaying] = useState<{ id: string; thumb: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  // Videos and files on their way (shrinking, uploading) in this chat.
  const allUploads = useUploads((state) => state.list);
  const uploadsHere = allUploads.filter((u) => u.thread.kind === thread.kind && u.thread.id === thread.id);
  const draftBox = useRef<HTMLTextAreaElement>(null);
  // The keyboard's word in progress (the underlined one it suggests for). Android keyboards put it
  // back after the box is emptied on send, so sending ends it first, and a word put back just after a
  // send is cleared again (sentWord).
  const composing = useRef(false);
  const sentWord = useRef<{ word: string; until: number } | null>(null);
  // Who else has this chat open (their avatar peeks in the corner), and the streak.
  const noteDraft = useChatPulse(thread, !readOnly);
  /** What's in the message box, set (typed, cleared after sending, an edit's words put in). */
  /** Empties the box after sending, without the keyboard putting its last word back. */
  function clearAfterSend(body: string) {
    const box = draftBox.current;
    sentWord.current = { word: body.split(/\s+/).pop() ?? "", until: Date.now() + 1500 };
    // Moving focus off and back makes the keyboard finish its word now, before the box is emptied.
    if (box && composing.current && document.activeElement === box) {
      box.blur();
      composing.current = false;
    }
    setDraft("");
    box?.focus();
  }

  /** The keyboard put the sent message's last word back into the emptied box: take it out again. */
  function leftover(value: string) {
    const sent = sentWord.current;
    // Only a word that appears all at once in the emptied box (typing it letter by letter is yours).
    if (!sent || Date.now() > sent.until || !sent.word || draftText.current) return value;
    const trimmed = value.trimStart();
    if (trimmed === sent.word || trimmed === `${sent.word} `) return "";
    if (trimmed.startsWith(sent.word) && trimmed.length > sent.word.length) {
      // The next word typed straight onto it: keep only what's new.
      return trimmed.slice(sent.word.length).trimStart();
    }
    return value;
  }

  function setDraft(text: string) {
    draftText.current = text;
    const box = draftBox.current;
    if (box) {
      if (box.value !== text) box.value = text;
      box.style.height = "auto";
      box.style.height = `${Math.min(box.scrollHeight, 144)}px`;
    }
    setHasText(Boolean(text.trim()));
    noteDraft(text);
  }
  const pulse = usePulseFor(thread);
  const here = pulse?.here ?? [];
  const othersHere = useRef(false);
  othersHere.current = here.length > 0;
  // Their typing dots just went: they've most likely sent it. Look now (and once more just after,
  // in case it's still on its way), so the message follows the dots instead of seconds later.
  const theyreTyping = here.some((who) => who.typing);
  const typingRef = useRef(false);
  typingRef.current = theyreTyping;
  const wasTyping = useRef(false);
  useEffect(() => {
    if (wasTyping.current && !theyreTyping) {
      pullNow.current();
      const again = window.setTimeout(() => pullNow.current(), 900);
      wasTyping.current = false;
      return () => window.clearTimeout(again);
    }
    wasTyping.current = theyreTyping;
  }, [theyreTyping]);
  const streakDays = pulse?.streak?.days ?? null;
  const lastStreak = useRef<number | null>(null);
  const [cheer, setCheer] = useState<number | null>(null);
  useEffect(() => {
    if (streakDays == null) return;
    const before = lastStreak.current;
    lastStreak.current = streakDays;
    // The streak just went up while you're looking: make a fuss.
    if (before != null && streakDays > before && streakDays >= STREAK_SHOWS) {
      setCheer(streakDays);
      const id = window.setTimeout(() => setCheer(null), 2800);
      return () => window.clearTimeout(id);
    }
  }, [streakDays]);
  useEffect(() => {
    // Someone came in: keep the newest message clear of their avatar.
    const node = scroller.current;
    if (!node || !here.length) return;
    if (node.scrollHeight - node.scrollTop - node.clientHeight < 140) node.scrollTop = node.scrollHeight;
  }, [here.length]);
  const clips = useRef(new Map<string, string>());
  const recorder = useRef<MediaRecorder | null>(null);
  const recordToken = useRef(0);
  const recordStarted = useRef(0);
  const [recording, setRecording] = useState(false);
  // While recording: the mic's stream (for the live level), and how far you've slid left to cancel.
  const [recStream, setRecStream] = useState<MediaStream | null>(null);
  const recFrom = useRef(0);
  const [recSlide, setRecSlide] = useState(0);
  const composerForm = useRef<HTMLFormElement>(null);
  // How tall the chat bar is: a sky reaction stands on top of it, not behind it.
  const [barH, setBarH] = useState(0);
  useEffect(() => {
    const form = composerForm.current;
    if (!form || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBarH(form.offsetHeight));
    ro.observe(form);
    setBarH(form.offsetHeight);
    return () => ro.disconnect();
  }, [fill]);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  /** The word the message was held on (for "Add to glossary"). */
  const pressWord = useRef<string | null>(null);
  // Your glossary changed: the chat draws its words again.
  const glossItems = useGlossary((st) => st.items);
  /** Whether you're at (or near) the newest message, and a new one came in while you weren't. */
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(false);
  /** Your text message being edited in the message box (and what the box held before). */
  const [editing, setEditing] = useState<{ row: ChatMessage; before: string } | null>(null);
  /** Swipe right on a message and hold a moment to reply to it. */
  const swipeRef = useRef<{ row: ChatMessage; x: number; y: number; on: boolean; armed: boolean; timer: number } | null>(null);
  const [swipe, setSwipe] = useState<{ id: string; dx: number; armed: boolean } | null>(null);
  /** The menu was opened by holding (not right-click): it waits for the finger to lift. */
  const menuHeld = useRef(false);
  const group = thread.kind === "group";
  const threadKey = `${thread.kind}:${thread.id}`;
  const threadKeyRef = useRef(threadKey);
  threadKeyRef.current = threadKey;

  /** Messages being sent right now: kept on screen even if a check comes back without them yet. */
  const sending = useRef(new Set<string>());
  const rowsRef = useRef<ChatMessage[] | null>(null);
  rowsRef.current = rows;
  /** How many of the newest messages are drawn. */
  const [shownCount, setShownCount] = useState(SHOW_STEP);
  /** Older history: the oldest message checked against the server so far, and whether that's the start. */
  const checkedFrom = useRef<ChatMessage | null>(null);
  const atStart = useRef(false);
  const olderBusy = useRef<Promise<void> | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  /** Keeps the screen still while older messages are drawn above. */
  const keepPlace = useRef<{ height: number; top: number } | null>(null);
  const savedSig = useRef("");
  const saveTimer = useRef(0);
  /** Save the conversation on the phone (at most every few seconds, and only if it changed). */
  function saveSoon() {
    if (saveTimer.current) return;
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = 0;
      const list = rowsRef.current;
      if (!list) return;
      const sig = cacheSig(list);
      if (sig === savedSig.current) return;
      savedSig.current = sig;
      void cacheThread(meId, thread, list.filter((row) => !sending.current.has(row.id)));
    }, 2500);
  }
  // "Delete conversation": nothing of it stays on this phone either.
  useEffect(() => {
    const onCleared = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== threadKeyRef.current) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = 0;
      savedSig.current = "";
      rowsRef.current = [];
      setRows([]);
      setHistory(null);
      void cacheThread(meId, thread, []);
    };
    window.addEventListener(CHAT_CLEARED, onCleared);
    return () => window.removeEventListener(CHAT_CLEARED, onCleared);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId, thread.kind, thread.id]);
  /** The page before the oldest message checked so far: new history, or a fresh look at what's saved. */
  function loadOlder(): Promise<void> {
    if (olderBusy.current) return olderBusy.current;
    const upTo = checkedFrom.current;
    if (atStart.current || !upTo) return Promise.resolve();
    const key = threadKey;
    setLoadingOlder(true);
    const list = rowsRef.current ?? [];
    // Pictures for saved messages from here back: already on the phone.
    // Only previews kept here as pictures (a link would go stale).
    const have = list.filter((row) => row.thumb?.startsWith("data:") && earlier(row, upTo)).slice(-500).map((row) => row.id);
    const job = listThread({ data: { thread, before: upTo.id, have, media: true } })
      .then((rows) => openSealed(rows))
      .then((page) => {
        if (key !== threadKeyRef.current) return;
        const toStart = page.length < PAGE_SIZE;
        const cur = rowsRef.current ?? [];
        // Everything here was already saved, unchanged: the rest of what's saved is good too.
        const before = cur.filter((row) => earlier(row, upTo) && (!page[0] || !earlier(row, page[0])));
        // Saved ones this device couldn't read at the time (encryption not open yet): not "the same", so
        // they're fetched again and opened, however far back they go.
        const same =
          !toStart &&
          !cur.some((row) => row.locked && earlier(row, upTo)) &&
          before.length === page.length &&
          page.every((row) => {
            const old = cur.find((item) => item.id === row.id);
            return old && old.body === row.body && JSON.stringify(old.reactions) === JSON.stringify(row.reactions);
          });
        setRows((now) => {
          const merged = keepSame(now, withPage(now ?? [], page, upTo, toStart));
          rowsRef.current = merged;
          if (merged.length >= threadMax()) atStart.current = true;
          return merged;
        });
        checkedFrom.current = page[0] ?? upTo;
        if (toStart) atStart.current = true;
        else if (same && cur.some((row) => earlier(row, page[0]))) {
          // Jump to the oldest saved message and keep going from there (anything older than it is new).
          checkedFrom.current = cur.find((row) => !sending.current.has(row.id)) ?? page[0];
        }
        saveSoon();
      })
      .catch(() => {})
      .finally(() => {
        olderBusy.current = null;
        setLoadingOlder(false);
      });
    olderBusy.current = job;
    return job;
  }
  /** Draw more of the older messages (fetching them first if they aren't on the phone yet). */
  async function showOlder() {
    const list = rowsRef.current;
    if (!list) return;
    if (list.length <= shownCount) {
      if (atStart.current) return;
      await loadOlder();
    }
    const node = scroller.current;
    if (node) keepPlace.current = { height: node.scrollHeight, top: node.scrollTop };
    setShownCount((n) => n + SHOW_STEP);
  }
  /** Make sure a message is drawn (to jump to it). */
  function reveal(id: string | undefined) {
    const list = rowsRef.current;
    if (!id || !list) return;
    const index = list.findIndex((row) => row.id === id);
    if (index < 0) return;
    const need = list.length - index + 20;
    if (need > shownCount) setShownCount(need);
    // Up there now, not at the newest: pictures loading shouldn't pull back down.
    atBottom.current = false;
    const center = () => document.getElementById(`chat-${id}`)?.scrollIntoView({ block: "center" });
    window.requestAnimationFrame(center);
    // Once the pictures around it have their size.
    window.setTimeout(center, 450);
  }
  const pullNow = useRef<() => void>(() => {});
  const unwatchE2e = useRef<() => void>(() => {});
  /** A chat's full photo, voice note, video or file, opened when it's locked (as an object URL with `blob`). */
  const plainOf = (id: string, got: string, blob = false) => import("@/lib/e2e-client").then(({ chatFile }) => chatFile(meId, thread, id, got, blob));
  /** Encrypted messages (e2e-client.ts), opened on this device before they're shown. */
  const openSealed = (rows: ChatMessage[]) =>
    (thread.kind === "friend" && rows.some((r) => r.sealed) ? import("@/lib/e2e-client").then(({ openRows }) => openRows(meId, thread.id, rows)) : Promise.resolve(rows)).then((open) =>
      // Previews kept on R2 come as links: fetched once into the picture, so the chat works offline.
      open.some((r) => /^https?:\/\//.test(r.thumb ?? "")) ? import("@/lib/thumb-inline").then(({ inlineThumbs }) => inlineThumbs(open)) : open,
    );

  useEffect(() => {
    let dead = false;
    useChat.getState().setOpen(thread);
    let offline = false;
    let shown = false;
    let inFlight = false;
    let again = false;
    const pull = () => {
      // One check at a time, so an older answer can't land after a newer one.
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      const known = new Map((rowsRef.current ?? []).filter((row) => row.thumb).map((row) => [row.id, row.thumb]));
      // Only the newest messages come back, so only their pictures need mentioning.
      const recentHave = (rowsRef.current ?? []).slice(-PAGE_SIZE * 2).filter((row) => row.thumb?.startsWith("data:")).map((row) => row.id);
      listThread({ data: { thread, have: recentHave, media: true } })
        .then((rows) => openSealed(rows))
        .then((fresh) => {
          if (dead) return;
          shown = true;
          setRows((cur) => {
            const keep = new Map((cur ?? []).filter((row) => row.thumb).map((row) => [row.id, row.thumb]));
            const next = fresh.map((row) => (row.thumb ? row : { ...row, thumb: keep.get(row.id) ?? known.get(row.id) ?? "" }));
            const have = new Set(next.map((row) => row.id));
            // On the server now: no longer needs keeping by hand.
            for (const id of have) sending.current.delete(id);
            const pending = (cur ?? []).filter((row) => sending.current.has(row.id) && !have.has(row.id));
            const whole = fresh.length < PAGE_SIZE;
            if (whole) atStart.current = true;
            // Older history checks start from the oldest message in this page.
            if (!checkedFrom.current) checkedFrom.current = next[0] ?? null;
            const base = withOlder((cur ?? []).filter((row) => !sending.current.has(row.id)), next, whole);
            const merged = keepSame(cur, pending.length ? [...base, ...pending].sort((a, b) => a.at - b.at) : base);
            rowsRef.current = merged;
            return merged;
          });
          saveSoon();
          if (!filling) void fillHistory();
          if (offline) setNote(null);
          offline = false;
          // The other chats' unread counts: at most every 30 s from here (this chat checks every few seconds).
          void useChat.getState().refreshSome();
        })
        .catch((err) => {
          if (dead) return;
          // No signal: keep showing the saved messages, and say so.
          offline = true;
          if (isConnectionError(err)) {
            // Nothing saved for this chat yet: open it empty, so messages waiting to go out still show.
            setRows((cur) => cur ?? []);
            setNote(shown ? "No connection. Showing saved messages." : "No connection.");
          } else setNote(err instanceof Error ? err.message : "Couldn't load the chat.");
        })
        .finally(() => {
          inFlight = false;
          if (again && !dead) {
            again = false;
            pull();
          }
        });
    };
    // Save the whole conversation on the phone: older pages, a few at a time, while the chat is open.
    let filling = false;
    const fillHistory = async () => {
      filling = true;
      for (let pages = 0; pages < threadMax() / PAGE_SIZE && !dead && !atStart.current; pages++) {
        if (document.visibilityState !== "visible") break;
        const at = checkedFrom.current?.id;
        await loadOlder();
        if (dead || checkedFrom.current?.id === at) break;
        await new Promise((r) => window.setTimeout(r, 250));
      }
      filling = false;
    };
    pullNow.current = pull;
    // Encryption opened on this device (the passphrase) while the chat's open: go back through the
    // history again, so the messages that couldn't be read before are fetched and opened.
    let unwatch: (() => void) | null = null;
    void import("@/lib/e2e-client").then(({ useE2e }) => {
      if (dead) return;
      unwatch = useE2e.subscribe((now, before) => {
        if (now.status !== "ready" || (before.status === "ready" && now.held === before.held)) return;
        if (!(rowsRef.current ?? []).some((row) => row.locked)) return;
        checkedFrom.current = null;
        atStart.current = false;
        pull();
      });
    });
    unwatchE2e.current = () => {
      unwatch?.();
    };
    setRows(null);
    rowsRef.current = null;
    checkedFrom.current = null;
    atStart.current = false;
    savedSig.current = "";
    setShownCount(SHOW_STEP);
    // Saved messages first, so the chat opens straight away (and with no signal).
    void cachedThread(meId, thread).then((saved) => {
      if (dead || !saved?.length) return;
      savedSig.current = cacheSig(saved);
      // The server answered first: put the saved older messages in front of what it sent.
      setRows((cur) => {
        const next = cur ? (atStart.current ? cur : withOlder(saved, cur, false)) : saved;
        rowsRef.current = next;
        return next;
      });
      if (!shown) {
        shown = true;
        if (offline) setNote("No connection. Showing saved messages.");
      }
    });
    pull();
    const tick = () => {
      if (document.visibilityState === "visible") pull();
    };
    // Every few seconds; quicker while someone else has the chat open (a reply's likely soon).
    // Once pushes are reaching this phone they say the moment a message lands, so the checks
    // only need to catch who's here and typing: a slower pace saves battery and data.
    let loopTimer = 0;
    const loop = () => {
      tick();
      const pushed = pushWorking();
      // Their dots showing: it's coming any second, so look often until it does.
      loopTimer = window.setTimeout(loop, typingRef.current ? 700 : othersHere.current ? (pushed ? 3000 : 1500) : pushed ? 12000 : 4000);
    };
    loopTimer = window.setTimeout(loop, 4000);
    // A push for this chat: pull it now.
    const threadKey = `${thread.kind}:${thread.id}`;
    const onPush = (event: Event) => {
      if ((event as CustomEvent<string>).detail === threadKey) pull();
    };
    window.addEventListener(PUSH_EVENT, onPush);
    // Back in the app (a notification tapped, the screen turned on): check right away.
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      dead = true;
      window.clearTimeout(loopTimer);
      window.removeEventListener(PUSH_EVENT, onPush);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
      useChat.getState().setOpen(null);
      // Leaving: anything that came in since the last check was on screen too, so it's read.
      void markThreadRead({ data: { thread } })
        .catch(() => undefined)
        .finally(() => void useChat.getState().refresh());
      unwatchE2e.current();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadKey]);

  // A new message at the bottom (yours, or theirs while you're at the bottom): scroll to it.
  // Theirs while you're reading further up: a "New message" button instead.
  // The newest thing in the chat: a message, or a board just brought down (a move in a game).
  const bottomRow = useMemo(() => withLettersMoved(withBoardsBumped(rows ? rows.slice(-30) : null, rows ?? []), rows ?? [], meId)?.at(-1) ?? null, [rows, meId]);
  const lastId = bottomRow ? `${bottomRow.id}|${bottomRow.at}` : null;
  // A board brought down by a change isn't "yours just sent": it only scrolls you if you're near the bottom.
  const lastFrom = bottomRow && !(bottomRow.kind === "board" && bottomRow.board?.updatedAt === bottomRow.at) ? bottomRow.fromId : null;
  const shownLast = useRef<string | null>(null);
  const nearBottom = useRef(true);
  // A move you just made in a game in this chat: when its card comes down to the bottom, the chat
  // goes with it, so you don't have to scroll to find it again.
  const followBoard = useRef<{ id: string; until: number } | null>(null);
  useEffect(() => {
    const onMoved = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) followBoard.current = { id, until: Date.now() + 10_000 };
    };
    window.addEventListener("atlas-board-moved", onMoved);
    return () => window.removeEventListener("atlas-board-moved", onMoved);
  }, []);
  // A $TICKER tapped in this chat: the stock's sheet, over the chat.
  const [ticker, setTicker] = useState<string | null>(null);
  useEffect(() => {
    const open = (e: Event) => setTicker(String((e as CustomEvent).detail ?? ""));
    window.addEventListener(OPEN_TICKER, open);
    return () => window.removeEventListener(OPEN_TICKER, open);
  }, []);

  // A game in this chat waiting on you, scrolled out of sight: a chip that takes you to it.
  const [turn, setTurn] = useState<{ rowId: string; label: string; game: string } | null>(null);
  const [turnInView, setTurnInView] = useState(false);
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const gameRows = (rows ?? []).filter((row) => row.kind === "board" && row.board && isGameKind(row.board.kind));
  // The newest few games (the last time each was sent): the ones still being played.
  const recentGames: { rowId: string; boardId: string }[] = [];
  for (let i = gameRows.length - 1; i >= 0 && recentGames.length < 3; i--) {
    const row = gameRows[i]!;
    if (!recentGames.some((g) => g.boardId === row.board!.id)) recentGames.push({ rowId: row.id, boardId: row.board!.id });
  }
  const gamesKey = recentGames.map((g) => `${g.rowId}:${g.boardId}`).join("|");
  /** Is the game the chip is for on screen right now? */
  function checkTurnInView() {
    const t = turnRef.current;
    const node = scroller.current;
    const el = t ? document.getElementById(`chat-${t.rowId}`) : null;
    if (!t || !node || !el) {
      setTurnInView(false);
      return;
    }
    const box = node.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // Enough of it showing to play (a sliver at the edge doesn't count).
    setTurnInView(r.bottom > box.top + 60 && r.top < box.bottom - 60);
  }
  useEffect(() => {
    if (!recentGames.length) {
      setTurn(null);
      return;
    }
    let dead = false;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      for (const g of recentGames) {
        // The card on screen keeps its game fresh: use that copy; otherwise ask whether it changed.
        const kept = cachedGame(g.boardId);
        const play = kept && Date.now() - kept.at < 6000 ? kept.play : await freshGame(g.boardId).catch(() => null);
        if (dead) return;
        const label = play ? myTurnIn(play.state, play.me) : null;
        if (label) {
          setTurn((cur) => (cur && cur.rowId === g.rowId && cur.label === label ? cur : { rowId: g.rowId, label, game: KIND_LOOK[play!.kind]?.label ?? "the game" }));
          window.requestAnimationFrame(checkTurnInView);
          return;
        }
      }
      setTurn(null);
    };
    void look();
    const id = window.setInterval(look, 6000);
    return () => {
      dead = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gamesKey]);
  useEffect(() => {
    const node = scroller.current;
    if (!node || focusId || !lastId) return;
    const first = shownLast.current == null;
    if (shownLast.current === lastId) return;
    shownLast.current = lastId;
    // A new message: it may have kept the streak going, so it's worked out again on the next check.
    if (!first) streakMayHaveChanged();
    const follow = followBoard.current;
    const mineMoved = Boolean(follow && follow.until > Date.now() && bottomRow?.kind === "board" && bottomRow.board?.id === follow.id);
    if (mineMoved) followBoard.current = null;
    if (first || mineMoved || lastFrom === meId || atBottom.current || (nearBottom.current && !history)) {
      node.scrollTo({ top: node.scrollHeight, behavior: first ? "auto" : "smooth" });
      setUnseen(false);
    } else setUnseen(true);
  }, [lastId, lastFrom, focusId, meId]);
  // A message to go to (a search hit, Show in chat): once, loading older pages first if it's further
  // back than what's here, then a moment's highlight so you can see which one.
  const wentTo = useRef<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!focusId) {
      wentTo.current = null;
      return;
    }
    if (!rows || wentTo.current === focusId) return;
    wentTo.current = focusId;
    return goTo(focusId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, rows]);
  /**
   * Goes to a message and lights it up for a moment: in what's showing, in the chat on the phone, or
   * (further back than that) the stretch around it fetched for it.
   */
  function goTo(id: string): (() => void) | undefined {
    atBottom.current = false;
    nearBottom.current = false;
    // Already in the stretch from further back that's showing: just go to it.
    if (historyRef.current?.some((row) => row.id === id)) {
      const center = () => document.getElementById(`chat-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      window.requestAnimationFrame(center);
      setFlash(id);
      const t = window.setTimeout(() => setFlash(null), 1800);
      return () => window.clearTimeout(t);
    }
    if ((rowsRef.current ?? []).some((row) => row.id === id)) {
      // On the phone: leave the far-back stretch for the chat as it is.
      if (historyRef.current) setHistory(null);
      reveal(id);
      setFlash(id);
      const t = window.setTimeout(() => setFlash(null), 1800);
      return () => window.clearTimeout(t);
    }
    // Not on the phone: fetch the stretch around it.
    void goAround(id);
    return undefined;
  }
  /** Fetches the messages around one (it, before and after), shows them, and goes to it. */
  async function goAround(id: string) {
    try {
      const page = await openSealed(await listThread({ data: { thread, around: id, media: true } }));
      if (!page.some((row) => row.id === id)) {
        setNote("Couldn't find that message.");
        return;
      }
      historyStart.current = false;
      atBottom.current = false;
      setHistory(page);
      const center = () => document.getElementById(`chat-${id}`)?.scrollIntoView({ block: "center" });
      window.requestAnimationFrame(() => window.requestAnimationFrame(center));
      window.setTimeout(center, 450);
      setFlash(id);
      window.setTimeout(() => setFlash(null), 1800);
    } catch {
      setNote("No connection: couldn't go back that far.");
    }
  }
  /** In a stretch from further back: more of what came before it, at the top. */
  async function historyOlder() {
    const list = historyRef.current;
    if (!list?.length || historyBusy.current || historyStart.current) return;
    historyBusy.current = true;
    try {
      const page = await openSealed(await listThread({ data: { thread, before: list[0]!.id, media: true } }));
      if (page.length < PAGE_SIZE) historyStart.current = true;
      const node = scroller.current;
      if (node) keepPlace.current = { height: node.scrollHeight, top: node.scrollTop };
      const have = new Set(list.map((row) => row.id));
      setHistory([...page.filter((row) => !have.has(row.id)), ...list]);
    } catch {
      /* try again on the next scroll */
    } finally {
      historyBusy.current = false;
    }
  }
  function backToNewest() {
    setHistory(null);
    atBottom.current = true;
    window.requestAnimationFrame(() => {
      const node = scroller.current;
      if (node) node.scrollTop = node.scrollHeight;
    });
  }
  // Older messages drawn above: keep what you were looking at in the same spot.
  useLayoutEffect(() => {
    const node = scroller.current;
    const keep = keepPlace.current;
    if (!node || !keep) return;
    keepPlace.current = null;
    node.scrollTop = node.scrollHeight - keep.height + keep.top;
  }, [shownCount, history]);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
  // The keyboard opening shrinks the screen: keep the newest message in view.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const keep = () => {
      const node = scroller.current;
      if (node) node.scrollTop = node.scrollHeight;
    };
    vv.addEventListener("resize", keep);
    return () => vv.removeEventListener("resize", keep);
  }, []);
  // The list itself changing size (coming back to the app: Android gives the screen back at full
  // size, then the keyboard takes its share): at the newest message, stay there before it's drawn.
  // Without this, for a moment it showed older messages higher up, then jumped down.
  useEffect(() => {
    const node = scroller.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (atBottom.current) node.scrollTop = node.scrollHeight;
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [rows === null]);

  // Back closes whatever is on top: the photo, a picker, the menu.
  useEffect(() => {
    if (!viewing && !picking && !menu && !attach && !sharing && !trailsOpen && !captionFor && !boardsOpen && !pollOpen && !capsuleOpen && !letterOpen && !stickersOpen) return;
    return pushBack(() => {
      if (viewing) setViewing(null);
      else if (stickersOpen) setStickersOpen(false);
      else if (picking) setPicking(null);
      else if (sharing) setSharing(false);
      else if (trailsOpen) setTrailsOpen(false);
      else if (boardsOpen) setBoardsOpen(false);
      else if (pollOpen) setPollOpen(false);
      else if (capsuleOpen) setCapsuleOpen(false);
      else if (letterOpen) setLetterOpen(null);
      else if (captionFor) setCaptionFor(null);
      else if (attach) setAttach(false);
      else setMenu(null);
      return true;
    });
  }, [viewing, picking, menu, attach, sharing, trailsOpen, captionFor, boardsOpen, pollOpen, capsuleOpen, letterOpen, stickersOpen]);

  const sendChain = useRef<Promise<unknown>>(Promise.resolve());
  function optimistic(row: Omit<ChatMessage, "fromId" | "fromName" | "at">) {
    const full: ChatMessage = { ...row, fromId: meId, fromName: "You", at: Date.now() };
    sending.current.add(full.id);
    setRows((prev) => [...(prev ?? []), full]);
    return full;
  }
  /**
   * Send it, or keep it in the outbox until there's signal (it stays on
   * screen marked "Sending…"). Only a message the server refuses is taken
   * back; then `refused` gets the reason.
   */
  async function deliver(message: ChatMessage, data: Parameters<typeof sendOrQueue>[1], refused: (reason: string) => void) {
    // One after another (texts sent quickly in a row arrive in the order you sent them), each on
    // screen straight away meanwhile.
    const run = sendChain.current.then(() => sendOrQueue(thread, data, message));
    sendChain.current = run.catch(() => undefined);
    const result = await run;
    if (result === "sent") sent(message.id);
    else if (result !== "queued") {
      drop(message.id);
      refused(result.error);
    }
  }
  // Messages still waiting to go out: shown in the chat (also after the app was closed).
  const waiting = useOutbox((state) => state.entries);
  const loaded = rows !== null;
  // Boards that changed since they were sent come down to where that change was (usually the bottom).
  // Margin doodles are messages too, but drawn in the margin, never as messages.
  const shownRows = useMemo(
    () => withLettersMoved(withBoardsBumped(history ?? (rows ? rows.slice(-shownCount) : null), viewAll(history, rows)), viewAll(history, rows), meId)?.filter((row) => !isOverlayBody(row.body)) ?? null,
    [history, rows, shownCount, meId],
  );
  // Drawing on the chat: messages too, drawn over the others instead of as messages.
  const inkRows = useMemo(() => (history ?? rows ?? []).filter((row) => row.kind === "text" && isInkBody(row.body)), [history, rows]);
  const inkDrawing = useInk((s) => s.drawing);
  // Leaving this chat: stop drawing.
  useEffect(() => () => useInk.setState({ drawing: false }), [thread.kind, thread.id]);
  // Someone else drawing right now (their live pointer, opened in a friend chat).
  const [pointers, setPointers] = useState<{ id: string; name: string; text: string }[]>([]);
  const pointerKey = (pulse?.here ?? []).map((p) => p.pointer ?? "").join("|");
  useEffect(() => {
    let dead = false;
    const drawing = (pulse?.here ?? []).filter((p) => p.pointer);
    if (!drawing.length) {
      setPointers((cur) => (cur.length ? [] : cur));
      return;
    }
    void Promise.all(
      drawing.map(async (p) => {
        // Sealed (an encrypted chat): opened here; plain otherwise.
        const sealed = p.pointer!.startsWith('{"e":1');
        const text = sealed ? await import("@/lib/e2e-client").then(({ openPreview }) => openPreview(meId, thread.id, p.pointer!, "text")).catch(() => null) : p.pointer!;
        return text ? { id: p.id, name: p.name, text } : null;
      }),
    ).then((got) => {
      if (!dead) setPointers(got.filter((x): x is { id: string; name: string; text: string } => x !== null));
    });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointerKey]);
  // Where the chat's tools go in the header (the full-screen chat has one).
  const [toolSlot, setToolSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (fill) setToolSlot(document.querySelector<HTMLElement>("[data-chat-tools]"));
  }, [fill]);
  const viewRows = history ?? rows;
  const lastMineId = useMemo(() => (rows ? [...rows].reverse().find((item) => item.fromId === meId)?.id : undefined), [rows, meId]);
  const waitingHere = useMemo(() => new Map(waiting.filter((e) => e.thread.kind === thread.kind && e.thread.id === thread.id).map((e) => [e.id, e])), [waiting, thread.kind, thread.id]);
  useEffect(() => {
    if (!waitingHere.size) return;
    setRows((cur) => {
      if (cur === null) return cur;
      const have = new Set(cur.map((row) => row.id));
      const add = [...waitingHere.values()].filter((e) => !have.has(e.id)).map((e) => e.message);
      for (const e of waitingHere.values()) sending.current.add(e.id);
      return add.length ? [...cur, ...add].sort((a, b) => a.at - b.at) : cur;
    });
  }, [waitingHere, loaded]);
  // One went out from the outbox: show it from the server.
  useEffect(() => onOutboxSent(() => pullNow.current()), []);
  const drop = (id: string) => {
    sending.current.delete(id);
    setRows((prev) => (prev ?? []).filter((row) => row.id !== id));
  };
  /** The send went through: the next check shows it from the server, so look now. */
  const sent = (id: string) => {
    void id;
    pullNow.current();
  };

  function startEdit(row: ChatMessage) {
    setMenu(null);
    setReplyTo(null);
    setEditing({ row, before: draftText.current });
    setDraft(shownText(row.body));
    window.setTimeout(() => {
      const box = draftBox.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }, 50);
  }
  function cancelEdit() {
    setDraft(editing?.before ?? "");
    setEditing(null);
  }
  async function saveEdit() {
    const target = editing;
    const words = draftText.current.trim();
    if (!target || !words || busy) return;
    // An effect stays with the message (it already played).
    const keptFx = fxOf(target.row.body);
    const body = keptFx ? `${words}\nfx:${keptFx}` : words;
    setEditing(null);
    setDraft(target.before);
    if (body === target.row.body) return;
    const patch = (text: string, edited: boolean) => setRows((cur) => cur?.map((row) => (row.id === target.row.id ? { ...row, body: text, edited } : row)) ?? cur);
    patch(body, true);
    try {
      // A locked message is changed locked.
      if (target.row.sealed && thread.kind === "friend") {
        const { sealText } = await import("@/lib/e2e-client");
        await editMessage({ data: { thread, id: target.row.id, body: await sealText(meId, thread.id, body), enc: true } });
      } else await editMessage({ data: { thread, id: target.row.id, body } });
    } catch (err) {
      patch(target.row.body, Boolean(target.row.edited));
      setNote(err instanceof Error ? err.message : "Couldn't edit that.");
    }
  }

  async function sendText(fx: import("@/lib/chat-tags").Fx | null = null) {
    if (historyRef.current) backToNewest();
    if (editing) return saveEdit();
    const words = draftText.current.trim();
    // Not waiting for the last one to go: you can send the next straight away.
    if (!words) return;
    const kind = PHOTO_LINK.test(words) ? "link" : "text";
    const body = fx && kind === "text" ? `${words.slice(0, 490)}\nfx:${fx}` : words;
    const id = newId();
    const quoting = replyTo;
    setNote(null);
    clearAfterSend(words);
    setReplyTo(null);
    const message = optimistic({
      id,
      kind,
      body,
      thumb: "",
      lat: null,
      lon: null,
      takenAt: null,
      place: null,
      reply: quoting ? { id: quoting.id, name: quoting.fromId === meId ? "You" : quoting.fromName, text: blurb(quoting) } : null,
    });
    try {
      await deliver(message, { thread, id, kind, body, replyTo: quoting?.id }, (reason) => {
        setDraft(words);
        setNote(reason);
      });
    } finally {
      const box = draftBox.current;
      if (document.activeElement !== box) box?.focus();
    }
  }

  /** A ready-made text (a telegram): sent as it is, quoting what you're replying to. */
  async function sendBody(body: string) {
    if (historyRef.current) backToNewest();
    const id = newId();
    const quoting = replyTo;
    setNote(null);
    setReplyTo(null);
    const message = optimistic({
      id,
      kind: "text",
      body,
      thumb: "",
      lat: null,
      lon: null,
      takenAt: null,
      place: null,
      reply: quoting ? { id: quoting.id, name: quoting.fromId === meId ? "You" : quoting.fromName, text: blurb(quoting) } : null,
    });
    await deliver(message, { thread, id, kind: "text", body, replyTo: quoting?.id }, setNote);
  }

  /** Several photos at once: one album (one bubble), the caption on the first. */
  async function sendPhotos(files: File[], text = caption.trim()) {
    if (files.length === 1) return sendPhoto(files[0]!, null, text);
    const album = `al-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    for (const [i, file] of files.entries()) await sendPhoto(file, null, i === 0 ? text : "", album);
  }

  async function sendPhoto(file: File, at: { lat: number; lon: number } | null = null, text = caption.trim(), album = "") {
    setBusy(true);
    setNote(null);
    try {
      // Where and when it was taken, so whoever adds it to the map gets the place suggested.
      // (A picture taken in the app has no GPS in it: then where you are, if you chose to send it.)
      const gps = at ? { ...at, takenAt: Date.now() } : readGps(await file.arrayBuffer());
      const { image, thumb } = await chatPhotoData(file);
      const id = newId();
      const extra = { lat: gps?.lat ?? null, lon: gps?.lon ?? null, takenAt: gps?.takenAt ?? file.lastModified ?? null };
      const words = text.slice(0, 140) + (scratchRef.current ? "\nreveal:scratch" : "");
      const message = optimistic({ id, kind: "photo", body: words, thumb, place: null, album: album || null, ...extra });
      await deliver(message, { thread, id, kind: "photo", body: words, thumb, image, ...(album ? { album } : {}), ...extra }, setNote);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't send that photo.");
    } finally {
      setBusy(false);
    }
  }

  async function sendVoice(audio: string, seconds: number) {
    const id = newId();
    clips.current.set(id, audio);
    const message = optimistic({ id, kind: "voice", body: String(seconds), thumb: "", lat: null, lon: null, takenAt: null, place: null });
    await deliver(message, { thread, id, kind: "voice", body: String(seconds), image: audio }, setNote);
  }

  /** A video (shrunk on the phone first) or a file (packed when it helps), uploaded straight to storage. */
  async function sendMediaFile(file: File, kind: "video" | "file") {
    setNote(null);
    const result = await sendMedia(thread, file, kind, newId());
    if (result === "sent") pullNow.current();
  }

  async function openFile(row: ChatMessage) {
    if (opening) return;
    setOpening(row.id);
    setNote(null);
    try {
      const { image } = await loadThreadPhoto({ data: { thread, id: row.id, link: true } });
      await openSentFile(await plainOf(row.id, image, true), row.media?.name ?? "file", row.media?.type ?? "", row.media?.gz === true);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't open that file.");
    } finally {
      setOpening(null);
    }
  }

  async function sendSticker(sticker: StickerInfo) {
    setStickersOpen(false);
    const id = newId();
    const quoting = replyTo;
    setReplyTo(null);
    const card = { id: sticker.id, icon: markerIcon, color: markerColor };
    const message = optimistic({
      id,
      kind: "sticker",
      body: "",
      thumb: "",
      lat: null,
      lon: null,
      takenAt: null,
      place: null,
      sticker: card,
      reply: quoting ? { id: quoting.id, name: quoting.fromId === meId ? "You" : quoting.fromName, text: blurb(quoting) } : null,
    });
    // The body is what a server from before stickers keeps instead: "🌮 Hangry".
    await deliver(message, { thread, id, kind: "sticker", body: stickerText(sticker.id), sticker: card, replyTo: quoting?.id }, setNote);
  }

  /** One of your own stickers (its picture), sent as a sticker: locked like a photo in an encrypted chat. */
  /**
   * A picture pasted into the message box: a cut-out (a sticker copied from Google Photos) goes as a
   * sticker and is kept in My stickers; anything else goes the way a picked photo does (with a caption).
   */
  /**
   * Pictures pasted into the message box or dropped on the chat (a screenshot, say): one goes the
   * usual way (a sticker if it looks like one, else a photo with a caption first); several, an album.
   */
  function takePictures(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/")).slice(0, MAX_ALBUM);
    if (!pics.length) return false;
    if (pics.length === 1) void pastePicture(pics[0]!);
    else {
      setCaption("");
      setCaptionFor(pics);
    }
    return true;
  }
  /** The pictures in a paste or a drop: as files, or as file items (some browsers give only those). */
  function picturesIn(data: DataTransfer | null): File[] {
    if (!data) return [];
    const files = [...data.files];
    if (files.length) return files;
    return [...data.items].filter((item) => item.kind === "file").map((item) => item.getAsFile()).filter((f): f is File => Boolean(f));
  }
  const [dropping, setDropping] = useState(false);
  const dropDepth = useRef(0);
  const carriesFiles = (event: React.DragEvent) => [...event.dataTransfer.types].includes("Files");

  async function pastePicture(file: File) {
    const { looksLikeSticker, makeSticker, haveSticker, addMySticker } = await import("@/lib/sticker-store");
    if (!(await looksLikeSticker(file))) {
      setCaption("");
      setCaptionFor([file]);
      return;
    }
    try {
      const image = await makeSticker(file);
      void sendCustomSticker(image);
      if (!haveSticker(image)) {
        await addMySticker(image)
          .then(() => setNote("Sent, and saved to My stickers."))
          .catch(() => setNote("Sent. (Couldn't save it to My stickers.)"));
      }
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That picture couldn't be pasted.");
    }
  }

  async function sendCustomSticker(image: string) {
    setStickersOpen(false);
    const id = newId();
    const quoting = replyTo;
    setReplyTo(null);
    const card = { id: "custom", icon: "", color: "" };
    const message = optimistic({
      id,
      kind: "sticker",
      body: "",
      thumb: image,
      lat: null,
      lon: null,
      takenAt: null,
      place: null,
      sticker: card,
      reply: quoting ? { id: quoting.id, name: quoting.fromId === meId ? "You" : quoting.fromName, text: blurb(quoting) } : null,
    });
    await deliver(message, { thread, id, kind: "sticker", body: "Sticker", thumb: image, sticker: card, replyTo: quoting?.id }, setNote);
  }
  // My stickers from the chat's menu (ChatScreen): sent from here, where the composer is.
  const sendMine = useRef(sendCustomSticker);
  sendMine.current = sendCustomSticker;
  useEffect(() => {
    const key = `${thread.kind}:${thread.id}`;
    const on = (event: Event) => {
      const d = (event as CustomEvent<{ thread: string; image: string }>).detail;
      if (d?.thread === key) void sendMine.current(d.image);
    };
    window.addEventListener(SEND_STICKER_EVENT, on);
    return () => window.removeEventListener(SEND_STICKER_EVENT, on);
  }, [thread.kind, thread.id]);

  async function beginVoice(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (busy || recording) return;
    const token = ++recordToken.current;
    event.currentTarget.setPointerCapture(event.pointerId);
    recFrom.current = event.clientX;
    setRecSlide(0);
    try {
      await allowMic();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (first) {
        if (first instanceof DOMException && (first.name === "NotAllowedError" || first.name === "SecurityError") && !nativeApp) throw first;
        // Right after the phone allows the mic, the first try can still fail: once more.
        await new Promise((resolve) => window.setTimeout(resolve, 400));
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (recordToken.current !== token) {
        stream.getTracks().forEach((track) => track.stop());
        setNote("Hold the mic and keep holding while it starts.");
        return;
      }
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      let rec: MediaRecorder;
      try {
        rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24000 }) : new MediaRecorder(stream);
      } catch {
        stream.getTracks().forEach((track) => track.stop());
        setNote("This phone can't record a voice note.");
        return;
      }
      const chunks: Blob[] = [];
      rec.ondataavailable = (item) => {
        if (item.data.size) chunks.push(item.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const send = recordToken.current === token;
        recorder.current = null;
        setRecording(false);
        setRecStream(null);
        setRecSlide(0);
        if (!send) return;
        const seconds = Math.min(30, Math.max(1, Math.round((Date.now() - recordStarted.current) / 1000)));
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 800) {
          setNote("Hold a little longer.");
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const audio = String(reader.result ?? "");
          if (audio.length > 400000) {
            setNote("That voice note is too long.");
            return;
          }
          void sendVoice(audio, seconds);
        };
        reader.readAsDataURL(blob);
      };
      recorder.current = rec;
      recordStarted.current = Date.now();
      rec.start();
      setRecording(true);
      setRecStream(stream);
      haptic("press");
      window.setTimeout(() => {
        if (recorder.current === rec && rec.state === "recording") rec.stop();
      }, 30_000);
    } catch (err) {
      const denied = err instanceof DOMException ? err.name === "NotAllowedError" || err.name === "SecurityError" : err instanceof Error && /denied|permission/i.test(err.message);
      const name = err instanceof DOMException || err instanceof Error ? err.name : "";
      setNote(denied ? "The mic needs permission. Allow the microphone for this app, then hold the button again." : `Couldn't start the microphone${name && name !== "Error" ? ` (${name})` : ""}.`);
    }
  }

  function endVoice(send: boolean) {
    const rec = recorder.current;
    if (!rec || rec.state !== "recording") {
      recordToken.current += 1;
      setRecording(false);
      return;
    }
    if (!send || Date.now() - recordStarted.current < 400) recordToken.current += 1;
    rec.stop();
  }

  async function sendPlace(place: ChatPlaceOption) {
    setSharing(false);
    setAttach(false);
    if (!place.state) return;
    const id = newId();
    const card: ChatPlace = {
      id: place.id,
      name: place.name,
      category: place.category ?? "",
      state: place.state,
      lat: place.lat,
      lon: place.lon,
      points: 0,
      visitedOn: place.visitedOn ?? null,
      // Picked from your own places; the server checks it's on your map.
      visited: true,
    };
    const message = optimistic({ id, kind: "place", body: "", thumb: "", lat: place.lat, lon: place.lon, takenAt: null, place: card });
    await deliver(message, { thread, id, kind: "place", place: card }, setNote);
  }

  /** The name of the spot you're in, worked out when the + menu opens. */
  const [hereName, setHereName] = useState<ChatHere | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  useEffect(() => {
    if (!attach || !you) {
      if (!attach) setHereName(null);
      return;
    }
    let live = true;
    void nameHere(you, places).then((spot) => live && setHereName(spot));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attach]);

  async function sendHere() {
    setAttach(false);
    if (!you) {
      setNote("Location isn't on.");
      return;
    }
    const id = newId();
    const card: ChatHere = hereName ?? (await nameHere(you, places));
    const message = optimistic({ id, kind: "here", body: "", thumb: "", lat: you.lat, lon: you.lon, takenAt: null, place: null, here: card });
    await deliver(message, { thread, id, kind: "here", here: card }, setNote);
  }

  async function sendTrail(name: string, points: GhostPoint[], day: string | null) {
    setTrailsOpen(false);
    setAttach(false);
    const packed = points.map((point) => [point.lat, point.lon, point.brk ? 1 : 0]);
    let card: ChatTrail;
    try {
      card = trailCard(name, packed, day);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That trail is too short to share.");
      return;
    }
    const id = newId();
    const quoting = replyTo;
    setReplyTo(null);
    const message = optimistic({
      id,
      kind: "trail",
      body: "",
      thumb: "",
      lat: null,
      lon: null,
      takenAt: null,
      place: null,
      trail: card,
      reply: quoting ? { id: quoting.id, name: quoting.fromId === meId ? "You" : quoting.fromName, text: blurb(quoting) } : null,
    });
    await deliver(message, { thread, id, kind: "trail", trail: { name, points: packed, day }, replyTo: quoting?.id }, setNote);
  }

  /** "Where am I?": the spot you're in, hidden until each friend has guessed the state. */
  async function sendWhere() {
    setAttach(false);
    let fix = you;
    if (!fix) {
      try {
        fix = await readDeviceLocation();
      } catch (err) {
        setNote(err instanceof Error ? err.message : "Location isn't on.");
        return;
      }
    }
    const spot = (you && hereName) || (await nameHere(fix, places));
    if (!spot.state) {
      setNote("Can't tell which state you're in yet.");
      return;
    }
    const id = newId();
    const where: ChatWhere = { spot: { label: spot.label, state: spot.state, lat: spot.lat, lon: spot.lon }, mine: null, guesses: [] };
    const message = optimistic({ id, kind: "where", body: "", thumb: "", lat: null, lon: null, takenAt: null, place: null, where });
    await deliver(message, { thread, id, kind: "where", where: { label: spot.label, state: spot.state, lat: spot.lat, lon: spot.lon } }, setNote);
  }

  async function guess(message: ChatMessage, state: string) {
    try {
      const meta = await loadMeta();
      const info = meta.states.find((row) => row.abbr === state);
      if (!info) throw new Error("Pick a state");
      const result = await guessWhere({ data: { thread, id: message.id, state, lat: (info.s + info.n) / 2, lon: (info.w + info.e) / 2 } });
      setRows((prev) =>
        (prev ?? []).map((row) =>
          row.id === message.id
            ? { ...row, where: { spot: result.spot, mine: { state: result.state, miles: result.miles }, guesses: [...(row.where?.guesses ?? []), { name: "You", state: result.state, miles: result.miles }].sort((a, b) => a.miles - b.miles) } }
            : row,
        ),
      );
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't send that guess.");
    }
  }

  /** An AI answer (chat-ai.ts) into the chat: the server fills the card from the kept answer. */
  async function sendAi(answer: AiAnswer) {
    setAiOpen(false);
    const id = newId();
    const message = optimistic({ id, kind: "ai", body: "", thumb: "", lat: null, lon: null, takenAt: null, place: null, ai: { q: answer.q, a: answer.a, s: answer.sources } });
    await deliver(message, { thread, id, kind: "ai", ask: answer.id }, setNote);
  }

  /** Where a letter's coming from (the postmark) and how far it goes. */
  const letterFrom = useRef<{ at: [number, number] | null; to: [number, number] | null; pm: string; st: string }>({ at: null, to: null, pm: "", st: "" });
  async function openLetter() {
    const at: [number, number] | null = you ? [Math.round(you.lat * 10) / 10, Math.round(you.lon * 10) / 10] : null;
    const spot = thread.kind === "friend" ? friendSpot(thread.id) : null;
    const to: [number, number] | null = spot ? [Math.round(spot.lat * 10) / 10, Math.round(spot.lon * 10) / 10] : null;
    letterFrom.current = { at, to, pm: "", st: "" };
    const { milesBetween } = await import("@/lib/capsules");
    setLetterOpen({ miles: at && to ? milesBetween(at, to) : null, from: null });
    if (!you) return;
    // The postmark (the town) and the stamp (the county), looked up while you write.
    const { countyHere } = await import("@/lib/here");
    const [named, county] = await Promise.all([hereName ? Promise.resolve(hereName) : nameHere(you, places).catch(() => null), countyHere(you.lat, you.lon).catch(() => null)]);
    const town = named?.label && !named.label.startsWith("Near ") ? named.label.split(",").at(-1)!.trim() : named?.label?.replace(/^Near /, "") ?? "";
    const pm = town ? `${town}${named?.state ? `, ${named.state}` : ""}` : "";
    letterFrom.current = { ...letterFrom.current, pm, st: county ? `${county.name}|${county.state}` : "" };
    setLetterOpen((cur) => (cur ? { ...cur, from: pm || null } : cur));
  }

  async function sendLetter(draft: import("@/components/chat-letter").LetterDraft) {
    setLetterOpen(null);
    setNote(null);
    try {
      const [{ capsuleBody, lockWords, sealCapsule }, { keepCapsuleWords }] = await Promise.all([import("@/lib/capsules"), import("@/components/chat-capsule")]);
      const capId = `cap_${newId().replace(/[^A-Za-z0-9_-]/g, "").slice(-24)}`;
      const { cipher, key } = await lockWords(draft.words);
      const from = letterFrom.current;
      const sealed = await sealCapsule({ data: { id: capId, key, kind: "letter", thread, speed: draft.speed, from: from.at, to: from.to } });
      keepCapsuleWords(capId, draft.words);
      const body = capsuleBody({
        id: capId,
        k: "letter",
        u: sealed.unlockAt ?? Date.now(),
        t: Date.now(),
        sp: draft.speed,
        ...(from.at ? { f: from.at } : {}),
        ...(from.to ? { to: from.to } : {}),
        ...(from.pm ? { pm: from.pm } : {}),
        ...(from.st ? { st: from.st } : {}),
        c: cipher,
      });
      const id = newId();
      const message = optimistic({ id, kind: "text", body, thumb: "", lat: null, lon: null, takenAt: null, place: null });
      await deliver(message, { thread, id, kind: "text", body }, setNote);
    } catch (err) {
      setNote(err instanceof Error && err.message.length < 80 ? err.message : "Couldn't post that letter. Try again.");
    }
  }

  async function sendInk(tag: InkTag) {
    const body = inkBody(tag);
    const id = newId();
    const message = optimistic({ id, kind: "text", body, thumb: "", lat: null, lon: null, takenAt: null, place: null });
    // Quiet: no notification for a drawing (it shows when they look).
    await deliver(message, { thread, id, kind: "text", body, quiet: true }, setNote);
  }

  async function sendCapsule(draft: import("@/components/chat-capsule").CapsuleDraft) {
    setCapsuleOpen(false);
    setNote(null);
    try {
      const [{ capsuleBody, lockWords, sealCapsule }, { keepCapsuleWords }] = await Promise.all([import("@/lib/capsules"), import("@/components/chat-capsule")]);
      const capId = `cap_${newId().replace(/[^A-Za-z0-9_-]/g, "").slice(-24)}`;
      const { cipher, key } = await lockWords(draft.words);
      // The key goes to the server first: the message never goes out without a way to open it.
      await sealCapsule({
        data:
          draft.kind === "time"
            ? { id: capId, key, kind: "time", thread, unlockAt: draft.unlockAt }
            : { id: capId, key, kind: "place", thread, lat: draft.lat, lon: draft.lon, radius: draft.radius, place: draft.place },
      });
      keepCapsuleWords(capId, draft.words);
      const body =
        draft.kind === "time"
          ? capsuleBody({ id: capId, k: "time", u: draft.unlockAt, c: cipher })
          : capsuleBody({ id: capId, k: "place", lat: Math.round(draft.lat * 1000) / 1000, lon: Math.round(draft.lon * 1000) / 1000, r: draft.radius, n: draft.place, c: cipher });
      const id = newId();
      const message = optimistic({ id, kind: "text", body, thumb: "", lat: null, lon: null, takenAt: null, place: null });
      await deliver(message, { thread, id, kind: "text", body }, setNote);
    } catch (err) {
      setNote(err instanceof Error && err.message.length < 80 ? err.message : "Couldn't seal that one. Try again.");
    }
  }

  async function sendPoll(q: string, options: string[]) {
    setPollOpen(false);
    const id = newId();
    const poll: ChatPoll = { q, options, votes: options.map(() => 0), voters: options.map(() => []), mine: -1 };
    const message = optimistic({ id, kind: "poll", body: "", thumb: "", lat: null, lon: null, takenAt: null, place: null, poll });
    await deliver(message, { thread, id, kind: "poll", poll: { q, options } }, setNote);
  }

  /** Tap a choice to vote; tap it again to take the vote back. */
  async function vote(message: ChatMessage, choice: number) {
    const poll = message.poll;
    if (!poll || sending.current.has(message.id)) return;
    const next = poll.mine === choice ? -1 : choice;
    setRows((prev) =>
      (prev ?? []).map((row) => {
        if (row.id !== message.id || !row.poll) return row;
        const votes = row.poll.votes.slice();
        const voters = row.poll.voters.map((names) => names.filter((who) => who !== "You"));
        if (row.poll.mine >= 0) votes[row.poll.mine] = Math.max(0, votes[row.poll.mine] - 1);
        if (next >= 0) {
          votes[next] += 1;
          voters[next] = [...voters[next], "You"];
        }
        return { ...row, poll: { ...row.poll, votes, voters, mine: next } };
      }),
    );
    try {
      await votePoll({ data: { thread, id: message.id, choice: next } });
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't vote.");
    }
  }

  /** React with an emoji (or a stored mark), or take your reaction back. */
  async function react(message: ChatMessage, emoji: string) {
    setMenu(null);
    const mark = markOf(emoji);
    if (!mark) return;
    const flip = (row: ChatMessage): ChatMessage => {
      const current = row.reactions ?? emptyReactions();
      const on = current.mine.includes(mark);
      const step = on ? -1 : 1;
      const mine = on ? current.mine.filter((item) => item !== mark) : [...current.mine, mark];
      if (isFixedMark(mark)) return { ...row, reactions: { ...current, [mark]: Math.max(0, current[mark] + step), mine } };
      const more = { ...(current.more ?? {}) };
      more[mark] = Math.max(0, (more[mark] ?? 0) + step);
      if (!more[mark]) delete more[mark];
      return { ...row, reactions: { ...current, more, mine } };
    };
    setHistory((prev) => (prev ? prev.map((row) => (row.id === message.id ? flip(row) : row)) : prev));
    setRows((prev) =>
      (prev ?? []).map((row) => {
        if (row.id !== message.id) return row;
        const current = row.reactions ?? emptyReactions();
        const on = current.mine.includes(mark);
        const step = on ? -1 : 1;
        const mine = on ? current.mine.filter((item) => item !== mark) : [...current.mine, mark];
        if (isFixedMark(mark)) return { ...row, reactions: { ...current, [mark]: Math.max(0, current[mark] + step), mine } };
        const more = { ...(current.more ?? {}) };
        more[mark] = Math.max(0, (more[mark] ?? 0) + step);
        if (!more[mark]) delete more[mark];
        return { ...row, reactions: { ...current, more, mine } };
      }),
    );
    try {
      await toggleReaction({ data: { thread, id: message.id, mark } });
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't react.");
    }
  }

  async function pinMessage(message: ChatMessage) {
    const on = !message.pinned;
    setMenu(null);
    setRows((prev) => (prev ?? []).map((row) => ({ ...row, pinned: on && row.id === message.id })));
    try {
      await setThreadPin({ data: { thread, id: on ? message.id : "" } });
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't pin that.");
    }
  }

  async function remove(message: ChatMessage) {
    setMenu(null);
    const mine = message.fromId === meId;
    drop(message.id);
    try {
      await deleteMessage({ data: { thread, id: message.id } });
      setNote(mine ? "Unsent." : "Deleted for you.");
    } catch (err) {
      setRows((prev) => [...(prev ?? []), message].sort((a, b) => a.at - b.at));
      setNote(err instanceof Error ? err.message : "Couldn't delete that.");
    }
  }

  // The chat's photos, to swipe through in the viewer (oldest first, as in the chat).
  const covered = (row: ChatMessage) => row.kind === "photo" && row.fromId !== meId && isRevealBody(row.body) && !isRevealed(row.id);
  const chatPhotos = useMemo(() => (viewRows ?? []).filter((row) => row.kind === "photo" && !covered(row)), [viewRows, uncovered]);
  const myCovered = useMemo(() => (shownRows ?? []).filter((row) => row.kind === "photo" && row.fromId === meId && isRevealBody(row.body)).map((row) => row.id).slice(-60), [shownRows, meId]);
  const reveals = useReveals(thread, myCovered);
  const photoAt = viewing ? chatPhotos.findIndex((row) => row.id === viewing.id) : -1;
  const photoSwipe = useRef<{ x: number; y: number } | null>(null);
  function stepPhoto(by: number) {
    const next = photoAt >= 0 ? chatPhotos[photoAt + by] : undefined;
    if (next) view(next);
  }
  function view(message: ChatMessage) {
    // Still covered: scratch it first.
    if (covered(message)) return;
    setMenu(null);
    setViewing({ id: message.id, thumb: message.thumb, image: null });
    getFile((link) => loadThreadPhoto({ data: { thread, id: message.id, link } }))
      .then((image) => plainOf(message.id, image))
      .then((image) => setViewing((cur) => (cur?.id === message.id ? { ...cur, image } : cur)))
      .catch(() => setNote("Couldn't open that photo."));
  }

  async function addPicked(place: ChatPlaceOption) {
    const message = picking;
    if (!message) return;
    setPicking(null);
    setMenu(null);
    setNote(null);
    try {
      const image = await plainOf(message.id, await getFile((link) => loadThreadPhoto({ data: { thread, id: message.id, link } })));
      await onAddToMap({ thumb: message.thumb, image, lat: message.lat, lon: message.lon, takenAt: message.takenAt }, place);
      setNote(`Added to ${place.name}. It stays private until you share it.`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't add that photo.");
    }
  }

  const hits = useMemo(() => searchPlaces(places, query), [places, query]);
  // A photo with a location: your places nearest to where it was taken.
  const nearby = useMemo(() => {
    if (!picking || picking.lat == null || picking.lon == null) return [];
    const { lat, lon } = picking as { lat: number; lon: number };
    return places
      .filter((place) => place.lat != null && place.lon != null)
      .map((place) => ({ place, miles: milesBetween(lat, lon, place.lat as number, place.lon as number) }))
      .filter((row) => row.miles <= 25)
      .sort((a, b) => a.miles - b.miles)
      .slice(0, 5);
  }, [picking, places]);

  /** Past this far right (and held there a moment), letting go replies. */
  // How far to slide (and then a moment's hold) to reply: kept short so a quick flick does it.
  const SWIPE_REPLY_PX = 44;
  const SWIPE_HOLD_MS = 110;
  function holdStart(message: ChatMessage, event: React.PointerEvent) {
    menuHeld.current = false;
    if (event.button !== 0) return;
    // Inside a game (the drawing pad, a guess box…): no swipe to reply, no hold for the menu.
    if (event.target instanceof Element && event.target.closest("[data-no-swipe], canvas, input, textarea, select, [role='slider']")) return;
    const timer = window.setTimeout(() => {
      press.current = null;
      menuHeld.current = true;
      haptic("press");
      setMenu(message);
    }, 480);
    press.current = { timer, x: event.clientX, y: event.clientY };
    pressWord.current = wordAtPoint(event.clientX, event.clientY);
    // Nothing to reply to in an old chat.
    if (readOnlyRef.current) return;
    swipeRef.current = { row: message, x: event.clientX, y: event.clientY, on: false, armed: false, timer: 0 };
    // A mouse (on the web): the pointer runs ahead of the message, or is let go off it. Its moves and
    // its letting go are followed on the whole window, so the swipe still slides and finishes (a
    // finger's touch already stays with the message it started on).
    if (event.pointerType !== "touch") {
      const bubble = event.currentTarget;
      const move = (e: PointerEvent) => {
        // Off the message (over it, the message's own handler has it).
        if (swipeRef.current?.row.id === message.id && !(e.target instanceof Node && bubble.contains(e.target))) holdMove(e);
      };
      const done = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", done);
        window.removeEventListener("blur", cancel);
        if (swipeRef.current?.row.id === message.id) {
          holdEnd();
          swipeEnd(true);
        }
      };
      const cancel = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", done);
        window.removeEventListener("blur", cancel);
        if (swipeRef.current?.row.id === message.id) {
          holdEnd();
          swipeEnd(false);
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", done);
      window.addEventListener("blur", cancel);
    }
  }
  function holdMove(event: { clientX: number; clientY: number }) {
    const p = press.current;
    if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10) holdEnd();
    const sw = swipeRef.current;
    if (!sw) return;
    const dx = event.clientX - sw.x;
    const dy = event.clientY - sw.y;
    // A swipe is mostly sideways, to the right; anything else is a scroll.
    if (!sw.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        swipeRef.current = null;
        return;
      }
      if (dx < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      sw.on = true;
    }
    const pull = Math.max(0, Math.min(90, dx));
    if (pull >= SWIPE_REPLY_PX) {
      // Held past the line for a moment: ready to reply.
      if (!sw.armed && !sw.timer)
        sw.timer = window.setTimeout(() => {
          const cur = swipeRef.current;
          if (!cur) return;
          cur.armed = true;
          haptic("tick");
          setSwipe((s) => (s ? { ...s, armed: true } : s));
        }, SWIPE_HOLD_MS);
    } else {
      window.clearTimeout(sw.timer);
      sw.timer = 0;
      sw.armed = false;
    }
    setSwipe({ id: sw.row.id, dx: pull, armed: sw.armed });
  }
  function holdEnd() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }
  /** The finger lifted: reply if the swipe was held past the line, and let the message slide back. */
  /**
   * Into the message box with the keyboard up, for a reply. A moment later, not straight away: the
   * same touch's late mouse events land on the message after the swipe ends and would take the focus
   * (and the keyboard) right back off.
   */
  function raiseKeyboard() {
    for (const wait of [80, 320]) window.setTimeout(() => draftBox.current?.focus({ preventScroll: true }), wait);
  }

  function swipeEnd(reply: boolean) {
    const sw = swipeRef.current;
    swipeRef.current = null;
    if (sw) window.clearTimeout(sw.timer);
    if (reply && sw?.on && sw.armed) {
      setReplyTo(sw.row);
      raiseKeyboard();
    }
    setSwipe(null);
  }

  // When messages came and how long: the conversation's weather (never the words).
  const beats = useMemo(() => (rows ?? []).filter((r) => !isOverlayBody(r.body)).map((r) => ({ at: r.at, from: r.fromId, len: r.kind === "text" ? shownText(r.body).length : 20 })), [rows]);
  // The living sky: only behind a plain chat (no wallpaper or color of its own). It and each of its
  // extras show if anyone in the chat has them on (sky-fx.ts).
  const livingSky = useSettings((s) => s.livingSky);
  const myFx = useSettings((s) => s.skyFx);
  const theirFx = (pulse?.sky ?? []).join(" ");
  const skyFx = useMemo(() => new Set<SkyFx>([...(livingSky ? (["sky"] as const) : []), ...myFx, ...(theirFx ? (theirFx.split(" ") as SkyFx[]) : [])]), [livingSky, myFx, theirFx]);
  const skyOn = fill && skyFx.has("sky") && !look.plain && !wallpaper;
  // The conversation's weather (for the sky's mood), checked each minute like the chip.
  const [moodTick, setMoodTick] = useState(() => Date.now());
  useEffect(() => {
    if (!skyOn || !skyFx.has("mood")) return;
    const t = window.setInterval(() => setMoodTick(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, [skyOn, skyFx]);
  const skyMood = useMemo(() => (skyOn && skyFx.has("mood") && beats.length ? chatWeather(beats, moodTick) : null), [skyOn, skyFx, beats, moodTick]);
  // Shooting stars: yours straight away, others' as the heartbeat brings them.
  const [skyShots, setSkyShots] = useState<SkyStarShot[]>([]);
  const shotSeen = useRef(new Set<string>());
  const shoot = (shot: SkyStarShot) => {
    if (shotSeen.current.has(shot.key)) return;
    shotSeen.current.add(shot.key);
    setSkyShots((cur) => [...cur.slice(-4), shot]);
    window.setTimeout(() => setSkyShots((cur) => cur.filter((s) => s.key !== shot.key)), 1700);
  };
  const starKey = (pulse?.stars ?? []).map((st) => `${st.id}|${st.at}|${st.x}`).join(" ");
  useEffect(() => {
    if (!skyOn) return;
    for (const st of pulse?.stars ?? []) if (Date.now() - st.at < 15_000) shoot({ key: `${st.id}|${st.at}`, x: st.x });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starKey, skyOn]);
  // Sky reactions (stickers.ts, set "sky"): a new one sent in the chat plays across the background
  // for everyone here; tapping one in the chat plays it again.
  // A GIF sent to the background (chat-gifs.tsx) goes through the same queue, as id "gif".
  type Backdrop = { v: string; s: string; fit?: boolean };
  const [skyReact, setSkyReact] = useState<{ id: string; play: number; side?: "mine" | "theirs"; double?: boolean; gif?: Backdrop } | null>(null);
  const skyPlayed = useRef<Set<string> | null>(null);
  // Which to play: sky reactions that came in since you last had the chat open (in the order they were
  // sent, so a string of them plays as a string), and any sent in the last 45 seconds (yours included).
  const skyDue = useMemo(() => {
    const now = Date.now();
    const list = rows ?? [];
    const due: { msg: string; id: string; side: "mine" | "theirs"; double: boolean; gif?: Backdrop }[] = [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      const recent = now - m.at < 45_000 || (m.fresh && now - m.at < SKY_UNREAD_MS);
      if (m.kind === "text" && recent && isGifBody(m.body)) {
        const g = readGif(m.body);
        if (g?.bg) due.push({ msg: m.id, id: "gif", side: m.fromId === meId ? "mine" : "theirs", double: false, gif: { v: g.v, s: g.s, fit: g.fit } });
        continue;
      }
      if (m.kind !== "sticker" || !isSkyReaction(m.sticker?.id)) continue;
      if (!recent) continue;
      // Someone else sent the same one within 10 seconds before it: it plays bigger, for both of you.
      const double = list.slice(Math.max(0, i - 8), i).some((o) => o.kind === "sticker" && o.sticker?.id === m.sticker!.id && o.fromId !== m.fromId && m.at - o.at <= 10_000);
      due.push({ msg: m.id, id: m.sticker!.id, side: m.fromId === meId ? "mine" : "theirs", double });
    }
    return due.slice(-SKY_QUEUE_MAX);
  }, [rows, meId]);
  /** Waiting their turn, oldest first: the next one starts when the one playing is done. */
  const skyQueue = useRef<{ id: string; side: "mine" | "theirs"; double: boolean; gif?: Backdrop }[]>([]);
  // (Whether one's on screen, outside React's state, so the queue is only ever taken from once.)
  const skyPlaying = useRef(false);
  const skyNext = () => {
    const next = skyQueue.current.shift();
    skyPlaying.current = Boolean(next);
    if (next) setSkyReact((cur) => ({ ...next, play: (cur?.play ?? 0) + 1 }));
    else setSkyReact(null);
  };
  useEffect(() => {
    if (!skyDue.length || !fill) return;
    if (!skyPlayed.current) {
      try {
        skyPlayed.current = new Set(JSON.parse(sessionStorage.getItem("sky-played") ?? "[]") as string[]);
      } catch {
        skyPlayed.current = new Set();
      }
    }
    const fresh = skyDue.filter((d) => !skyPlayed.current!.has(d.msg));
    if (!fresh.length) return;
    for (const d of fresh) skyPlayed.current.add(d.msg);
    try {
      sessionStorage.setItem("sky-played", JSON.stringify([...skyPlayed.current].slice(-80)));
    } catch {
      /* fine */
    }
    // A double (the same one back within 10 seconds) plays now, over the single it answers.
    const twin = [...fresh].reverse().find((d) => d.double);
    const rest = fresh.filter((d) => d !== twin && !(twin && d.id === twin.id));
    skyQueue.current = skyQueue.current.filter((q) => !(twin && q.id === twin.id));
    skyQueue.current.push(...rest.map(({ id, side, double, gif }) => ({ id, side, double, gif })));
    if (twin) {
      skyPlaying.current = true;
      setSkyReact((cur) => ({ id: twin.id, side: twin.side, double: true, play: (cur?.play ?? 0) + 1 }));
      return;
    }
    // Nothing playing: start now. (Playing: they follow it.)
    if (!skyPlaying.current) skyNext();
  }, [skyDue, fill]);
  useEffect(() => {
    skyPlaying.current = Boolean(skyReact);
  }, [skyReact]);
  useEffect(() => {
    const again = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      // Tapped to play again: now, ahead of any still waiting.
      if (isSkyReaction(id)) setSkyReact((cur) => ({ id, play: (cur?.play ?? 0) + 1 }));
    };
    // A background GIF's play button: the same, with the GIF.
    const gifAgain = (e: Event) => {
      const gif = (e as CustomEvent<Backdrop>).detail;
      if (gif?.v) setSkyReact((cur) => ({ id: "gif", gif, play: (cur?.play ?? 0) + 1 }));
    };
    window.addEventListener("sky-reaction", again);
    window.addEventListener("gif-backdrop", gifAgain);
    return () => {
      window.removeEventListener("sky-reaction", again);
      window.removeEventListener("gif-backdrop", gifAgain);
    };
  }, []);
  // The same for everyone in the chat, so the thing on the ridge shows on all their skies at once.
  const skySeed = thread.kind === "group" ? `g:${thread.id}` : [meId, thread.id].sort().join("|");
  const skyTapAt = useRef<{ t: number; x: number; y: number } | null>(null);
  /** A double-tap on the empty sky (not a message or a button): the thing on the ridge, or a shooting star. */
  const skyTap = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!skyOn || (!skyFx.has("stars") && !skyFx.has("cameo"))) return;
    if ((event.target as HTMLElement).closest("[data-bubble], button, a, input, textarea, img, video, audio, [role='button'], [contenteditable]")) return;
    const last = skyTapAt.current;
    const now = Date.now();
    skyTapAt.current = { t: now, x: event.clientX, y: event.clientY };
    if (!last || now - last.t > 330 || Math.hypot(event.clientX - last.x, event.clientY - last.y) > 36) return;
    skyTapAt.current = null;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (skyFx.has("cameo") && ridgeHit(x, y)) {
      const n = logRidgeSighting();
      setNote(`Something on the ridge, logged. ${n === 1 ? "Your first sighting" : `${n} sightings`} from the chat's sky.`);
      return;
    }
    if (skyFx.has("stars")) {
      shoot({ key: `me|${now}`, x });
      sendSkyStar(thread, x);
    }
  };
  // Holding the empty background (not a message or a button) opens the wheel of sky reactions.
  const [wheel, setWheel] = useState<{ x: number; y: number } | null>(null);
  const [wheelHover, setWheelHover] = useState<string | null>(null);
  const skyHold = useRef<{ x: number; y: number; timer: number; open: boolean } | null>(null);
  const skyHoldDrop = () => {
    if (skyHold.current) window.clearTimeout(skyHold.current.timer);
    skyHold.current = null;
  };
  const skyPick = (id: string) => {
    setWheel(null);
    setWheelHover(null);
    const sticker = stickerInfo(id);
    if (!sticker) return;
    noteSkyRecent(id);
    void sendSticker(sticker);
  };
  const skyHoldDown = (event: React.PointerEvent<HTMLDivElement>) => {
    skyHoldDrop();
    if (!fill || (event.pointerType === "mouse" && event.button !== 0)) return;
    if ((event.target as HTMLElement).closest("[data-bubble], button, a, input, textarea, img, video, audio, [role='button'], [contenteditable]")) return;
    const { clientX: x, clientY: y } = event;
    const timer = window.setTimeout(() => {
      if (!skyHold.current) return;
      skyHold.current.open = true;
      navigator.vibrate?.(12);
      setWheelHover(null);
      setWheel(wheelCentre(x, y));
    }, 450);
    skyHold.current = { x, y, timer, open: false };
  };
  const skyHoldMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const h = skyHold.current;
    if (h && !h.open && Math.hypot(event.clientX - h.x, event.clientY - h.y) > 10) skyHoldDrop();
  };
  const skyHoldUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const h = skyHold.current;
    if (h?.open) return; // the wheel's own finger-tracking (below) has it
    skyHoldDrop();
    skyTap(event);
  };
  // Once the wheel is up under a held finger, follow that finger wherever it goes: slid onto a reaction and
  // let go sends it (sliding over a kind on the inner ring switches the outer ring to it); let go anywhere
  // else and the wheel stays up to tap.
  const wheelOpen = Boolean(wheel);
  useEffect(() => {
    if (!wheelOpen || !skyHold.current?.open) return;
    // Only a finger that slid counts: the wheel may open with a reaction already under it (near an edge).
    const from = { x: skyHold.current.x, y: skyHold.current.y };
    let slid = false;
    const move = (e: PointerEvent) => {
      if (!slid && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 12) return;
      slid = true;
      setWheelHover(pickAt(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      skyHoldDrop();
      // Let go on a kind (the inner ring) and the wheel stays up, open at that kind, to tap.
      const id = slid ? pickAt(e.clientX, e.clientY) : null;
      if (id && !isSkyCat(id)) {
        // The click that follows this let-go mustn't land on what's under the wheel.
        e.preventDefault();
        skyPick(id);
      }
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", skyHoldDrop, true);
    return () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", skyHoldDrop, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheelOpen]);
  const skyMe = useMemo(() => (you ? { lat: Math.round(you.lat * 10) / 10, lon: Math.round(you.lon * 10) / 10 } : guessSpot()), [you ? Math.round(you.lat * 10) : null, you ? Math.round(you.lon * 10) : null]);
  const friendName = useMemo(() => rows?.find((r) => r.fromId === thread.id)?.fromName ?? "Their", [rows, thread.id]);
  const skyThem = useMemo(() => {
    if (!skyOn || thread.kind !== "friend") return null;
    const spot = friendSpot(thread.id);
    if (!spot || !you) return null;
    // Far enough apart for the skies to differ.
    if (Math.hypot((spot.lat - you.lat) * 69, (spot.lon - you.lon) * 53) < 150) return null;
    return { lat: Math.round(spot.lat * 10) / 10, lon: Math.round(spot.lon * 10) / 10, name: friendName };
  }, [skyOn, thread.kind, thread.id, you, friendName]);
  const veil = wallVeil(look.dim);
  const textClass = look.text === "lg" ? "text-lg" : look.text === "sm" ? "text-[13px]" : "text-[15px]";
  const ground = look.plain
    ? { backgroundColor: look.plain }
    : wallpaper
      ? {
          backgroundImage: `linear-gradient(rgba(10,10,10,${veil.top}), rgba(10,10,10,${veil.bottom})), url(${wallpaper})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : undefined;

  return (
    <div
      className={fill ? "relative isolate flex min-h-0 flex-1 flex-col" : "relative mt-4"}
      style={ground}
      data-sky-on={skyOn ? "" : undefined}
      // A picture dragged in from the computer (a screenshot, a photo): drop it anywhere on the chat.
      onDragEnter={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        dropDepth.current += 1;
        setDropping(true);
      }}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        if (!carriesFiles(event)) return;
        dropDepth.current = Math.max(0, dropDepth.current - 1);
        if (!dropDepth.current) setDropping(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        dropDepth.current = 0;
        setDropping(false);
        if (!takePictures(picturesIn(event.dataTransfer))) setNote("Only pictures can be dropped here.");
      }}
    >
      {skyOn ? <ChatSky me={skyMe} them={skyThem} fx={skyFx} mood={skyMood} beats={beats} meId={meId} shots={skyShots} seed={skySeed} /> : null}
      {wheel ? (
        <SkyWheel
          at={wheel}
          hover={wheelHover}
          onPick={skyPick}
          onClose={() => {
            setWheel(null);
            setWheelHover(null);
          }}
        />
      ) : null}
      {fill ? <GlossSheets onNote={setNote} /> : null}
      {skyReact && fill && skyReact.gif ? (
        <Suspense fallback={null}>
          <GifBackdrop v={skyReact.gif.v} s={skyReact.gif.s} fit={skyReact.gif.fit} play={skyReact.play} floor={barH} onDone={skyNext} />
        </Suspense>
      ) : skyReact && fill ? (
        <SkyReaction id={skyReact.id} play={skyReact.play} side={skyReact.side} double={skyReact.double} floor={barH} onDone={skyNext} />
      ) : null}
      {fill && beats.length && toolSlot ? createPortal(<ChatWeatherChip beats={beats} />, toolSlot) : null}
      {fill ? (
        <ChatInk
          thread={thread}
          meId={meId}
          rows={inkRows}
          scroller={scroller}
          toolSlot={readOnly ? null : toolSlot}
          pointers={pointers}
          nameOf={(row) => nickOf(meId, "friend", row.fromId, row.fromName)}
          onErase={(id) => {
            const row = inkRows.find((r) => r.id === id);
            if (row) void remove(row);
          }}
          onSend={(tag) => void sendInk(tag)}
        />
      ) : null}
      {dropping ? (
        <div className="pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-bg/80 text-sm font-medium" data-testid="chat-drop">
          Drop to send the picture
        </div>
      ) : null}
      {fill ? null : (
        <p className="px-2 text-sm text-muted">
          {group ? "Everyone in this chat sees what you send." : "Text, a photo, a place, or a Google Photos link."} Hold a message for options.
        </p>
      )}
      {rows?.find((row) => row.pinned) ? (
        <button
          type="button"
          onClick={() => reveal(rows.find((row) => row.pinned)?.id)}
          // Solid, so it reads over any wallpaper.
          className="mx-3 mt-2 flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-left text-sm text-ink shadow-sm"
        >
          <Pin className="size-4 shrink-0 text-faint" />
          <span className="min-w-0 flex-1 truncate">{blurb(rows.find((row) => row.pinned) as ChatMessage)}</span>
          <span
            role="button"
            tabIndex={0}
            onClick={(event) => {
              event.stopPropagation();
              const pinned = rows.find((row) => row.pinned);
              if (pinned) void pinMessage(pinned);
            }}
            className={"shrink-0 text-xs text-faint" + (readOnly ? " hidden" : "")}
          >
            Unpin
          </span>
        </button>
      ) : null}
      {turn && !turnInView ? (
        // A game waiting on you, out of sight: at the top of the chat, where the game went.
        <div className="relative z-10 h-0">
          <button
            type="button"
            onClick={() => goTo(turn.rowId)}
            aria-label={`${turn.label} in ${turn.game}`}
            className="chat-turn-chip absolute top-2 left-1/2 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full bg-accent px-3.5 text-sm font-medium whitespace-nowrap text-accent-ink shadow-lg"
          >
            <Gamepad2 className="size-4" />
            {turn.label} · {turn.game}
          </button>
        </div>
      ) : null}
      <div
        ref={scroller}
        onPointerDown={skyHoldDown}
        onPointerMove={skyHoldMove}
        onPointerUp={skyHoldUp}
        onPointerCancel={skyHoldDrop}
        onScroll={(event) => {
          if (skyHold.current && !skyHold.current.open) skyHoldDrop();
          const node = event.currentTarget;
          // Put away (the screen shrinks to a thumbnail): that isn't you scrolling.
          if (document.visibilityState === "hidden") return;
          atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 120;
          // Just a few texts up (glancing back): a new one still brings you down to it.
          nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < NEAR_BOTTOM;
          if (turnRef.current) checkTurnInView();
          if (atBottom.current) setUnseen(false);
          if (history) {
            if (node.scrollTop < 400 && !keepPlace.current) void historyOlder();
          } else if (node.scrollTop < 400 && !keepPlace.current && !olderBusy.current && rows && (rows.length > shownCount || !atStart.current)) void showOlder();
        }}
        // A picture that finishes loading makes the list taller: stay at the newest message.
        onLoadCapture={() => {
          const node = scroller.current;
          if (node && atBottom.current) node.scrollTop = node.scrollHeight;
        }}
        // Long-pressing a message opens our menu, never the system's copy / select / save-image menu.
        onContextMenu={(event) => event.preventDefault()}
        className={"chat-messages relative flex flex-col overflow-y-auto px-3 " + (fill ? "min-h-0 flex-1 py-3" : "mt-2 max-h-[46dvh]") + (here.length ? " pb-16" : "")}
      >
        {rows === null ? <p className="text-sm text-muted">Loading…</p> : null}
        {rows && rows.length === 0 ? (
          <p className="m-auto max-w-xs text-center text-sm text-muted">
            No messages yet. Say hi 👋
          </p>
        ) : null}
        {rows && rows.length > 0 && (rows.length > shownCount || !atStart.current) ? (
          <p className="py-2 text-center text-xs text-faint">{loadingOlder ? "Loading earlier messages…" : "Scroll up for earlier messages"}</p>
        ) : null}
        {shownRows?.map((row, index) => {
          // Each message drawn again only when something it shows changed (not on every keystroke,
          // check for new messages or heartbeat): see MemoRow.
          const albumOf = row.kind === "photo" && row.album ? shownRows.filter((r) => r.album === row.album && r.fromId === row.fromId && r.kind === "photo") : null;
          if (albumOf && albumOf.length > 1 && albumOf[0]!.id !== row.id) return null;
          const skyOf = skyRun(shownRows, index);
          if (skyOf && !skyOf.first) return null;
          return (
            <MemoRow
              key={row.id}
              gloss={glossItems}
              row={row}
              prev={index ? shownRows[index - 1] : rows?.[rows.length - shownRows.length - 1]}
              next={shownRows[index + 1]}
              album={albumOf ?? (skyOf && skyOf.rows.length > 1 ? skyOf.rows : null)}
              lastMine={row.id === lastMineId}
              waiting={waitingHere.get(row.id)}
              pending={sending.current.has(row.id)}
              swipe={swipe?.id === row.id ? swipe : null}
              flash={flash === row.id}
              opening={opening === row.id}
              look={look}
              textClass={textClass}
              group={group}
              extra={row.blocked ? unfolded.has(row.id) : row.kind === "photo" && row.fromId === meId ? reveals[row.id] : undefined}
              render={() => {
          // An album (photos sent together): one bubble, drawn at its first photo.
          const album = row.kind === "photo" && row.album ? shownRows.filter((r) => r.album === row.album && r.fromId === row.fromId && r.kind === "photo") : null;
          if (album && album.length > 1 && album[0]!.id !== row.id) return null;
          if (row.blocked && !unfolded.has(row.id))
            return (
              <button
                type="button"
                id={`chat-${row.id}`}
                onClick={() => setUnfolded((cur) => new Set(cur).add(row.id))}
                className="mt-1 flex min-h-11 items-center gap-2 px-1 text-sm text-faint"
              >
                Blocked message <span className="text-xs underline">Show</span>
              </button>
            );
          const albumCaption = album && album.length > 1 ? (album.find((r) => r.body)?.body ?? "") : null;
          const mine = row.fromId === meId;
          const lastMine = row.id === lastMineId;
          const prev = index ? shownRows[index - 1] : rows?.[rows.length - shownRows.length - 1];
          // A date and time line when the day changes or after a 30-minute gap.
          const stamp = !prev || dayOf(prev.at) !== dayOf(row.at) || row.at - prev.at > 30 * 60 * 1000;
          // Messages in a row from the same person clump together: close up, with the corners between them squarer.
          const next = shownRows[index + 1];
          const joinedAbove = Boolean(prev && !stamp && prev.fromId === row.fromId && !reactionList(prev.reactions).length);
          const joinedBelow = Boolean(next && next.fromId === row.fromId && dayOf(next.at) === dayOf(row.at) && next.at - row.at <= 30 * 60 * 1000 && !reactionList(row.reactions).length);
          const corners = mine
            ? " rounded-br-md" + (joinedAbove ? " rounded-tr-md" : "")
            : " rounded-bl-md" + (joinedAbove ? " rounded-tl-md" : "");
          return (
            <div key={row.id} id={`chat-${row.id}`} data-from={row.fromId} className={"relative flex flex-col rounded-2xl transition-colors duration-700 " + (flash === row.id ? "bg-accent/20 " : "") + (mine ? "items-end" : "items-start") + (!index ? "" : joinedAbove ? " mt-0.5" : " mt-3")} data-joined={joinedAbove ? (joinedBelow ? "both" : "above") : joinedBelow ? "below" : undefined}>
              {stamp ? (
                <p className="my-1 w-full text-center text-[12px] text-faint">
                  <span data-sky-stamp>{stampText(row.at)}</span>
                </p>
              ) : null}
              {group && !mine && !joinedAbove ? <span className="mb-0.5 px-1 text-xs text-faint">{nickOf(meId, "friend", row.fromId, row.fromName)}</span> : null}
              {swipe?.id === row.id ? (
                <span
                  aria-hidden="true"
                  className={"pointer-events-none absolute left-1 grid size-8 place-items-center rounded-full transition-colors " + (swipe.armed ? "bg-accent text-accent-ink" : "bg-elevated text-muted")}
                  style={{ opacity: Math.min(1, swipe.dx / 44), top: "50%", marginTop: -16 }}
                >
                  <Reply className="size-4" />
                </span>
              ) : null}
              <div
                onPointerDown={(event) => holdStart(row, event)}
                onPointerMove={holdMove}
                onPointerUp={() => {
                  holdEnd();
                  swipeEnd(true);
                }}
                onPointerCancel={() => {
                  holdEnd();
                  swipeEnd(false);
                }}
                data-bubble={row.id}
                data-plain={!(mine ? look.mine : look.their) && !bubbleFree(row) ? (mine ? "mine" : "theirs") : undefined}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (press.current == null) pressWord.current = wordAtPoint(event.clientX, event.clientY);
                  // Android sends this for a long press too: then a finger is still down.
                  if (press.current != null && !menuHeld.current) haptic("press");
                  menuHeld.current = press.current != null || menuHeld.current;
                  holdEnd();
                  setMenu(row);
                }}
                className={
                  // Stickers, games and telegrams stand on their own, without a bubble.
                  bubbleFree(row)
                    ? "max-w-[78%] select-none " + textClass
                    : "max-w-[78%] rounded-2xl px-3 py-1.5 leading-snug select-none " + textClass + (row.kind === "text" ? "" : row.kind === "photo" || row.kind === "video" ? " w-fit max-w-64" : " w-64") + corners + (mine ? " bg-elevated" : " border border-line")
                }
                style={{
                  ...(row.kind === "sticker" || bubbleFree(row) && row.kind !== "ai" ? {} : bubblePaint(mine, look)),
                  // Sliding right to reply (back with a little spring when let go).
                  transform: swipe?.id === row.id ? `translateX(${swipe.dx}px)` : undefined,
                  transition: swipe?.id === row.id ? "none" : "transform 180ms ease-out",
                  touchAction: "pan-y",
                }}
              >
                {row.reply ? (
                  // Tap the quote: up to the message it answers.
                  <button
                    type="button"
                    aria-label={`Go to the message: ${row.reply.text}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (row.reply?.id) goTo(row.reply.id);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="mb-1 block w-full truncate border-l-2 border-line pl-2 text-left text-xs text-faint active:opacity-60"
                  >
                    {row.reply.name ? `${row.reply.name}: ` : ""}
                    {row.reply.text}
                  </button>
                ) : null}
                {album && album.length > 1 ? (
                  <div className={"grid gap-1 " + (album.length === 2 ? "grid-cols-2" : "grid-cols-3")} aria-label={`${album.length} photos`}>
                    {album.map((r) => (
                      <button key={r.id} type="button" onClick={() => view(r)} className="relative block aspect-square w-20 overflow-hidden rounded-lg" aria-label="See the photo">
                        <ChatImage thread={thread} meId={meId} id={r.id} thumb={r.thumb} tile />
                        {covered(r) ? <ScratchCover id={r.id} thread={thread} onDone={() => setUncovered((n) => n + 1)} /> : null}
                      </button>
                    ))}
                  </div>
                ) : row.kind === "photo" ? (
                  <div className="relative overflow-hidden rounded-lg">
                    <button type="button" onClick={() => view(row)} className="block w-full" aria-label="See the photo">
                      <ChatImage thread={thread} meId={meId} id={row.id} thumb={row.thumb} />
                    </button>
                    {covered(row) ? <ScratchCover id={row.id} thread={thread} onDone={() => setUncovered((n) => n + 1)} /> : null}
                  </div>
                ) : null}
                {row.kind === "photo" && mine && isRevealBody(row.body) ? (
                  <span className="mt-1 block text-xs text-faint" data-testid="reveal-line">
                    {revealLine(reveals[row.id])}
                  </span>
                ) : null}
                {row.kind === "video" ? <VideoBubble thumb={row.thumb} media={row.media} onPlay={() => setPlaying({ id: row.id, thumb: row.thumb })} /> : null}
                {row.kind === "file" ? <FileBubble media={row.media} busy={opening === row.id} onOpen={() => void openFile(row)} /> : null}
                {albumCaption != null ? (shownText(albumCaption) ? <span className="mt-1 block text-sm">{shownText(albumCaption)}</span> : null) : row.kind === "photo" && shownText(row.body) ? <span className="mt-1 block text-sm">{shownText(row.body)}</span> : null}
                {row.kind === "photo" && row.lat != null ? <span className="mt-1 block text-xs text-faint">Has a location</span> : null}
                {row.kind === "link" ? (
                  <a href={row.body} target="_blank" rel="noopener noreferrer" className="block">
                    <span className="block text-xs tracking-widest text-faint uppercase">Google Photos</span>
                    <span className="mt-1 block break-all underline">{row.body.replace(/^https?:\/\//, "")}</span>
                  </a>
                ) : null}
                {row.kind === "place" && row.place ? (
                  <div>
                    <span className="block text-xs tracking-widest text-faint uppercase">{row.place.visited ? (mine ? "I was here" : `${row.fromName} was here`) : mine ? "I shared a place" : `${row.fromName} shared a place`}</span>
                    <span className="mt-1 block font-serif text-lg leading-tight">{row.place.name}</span>
                    <span className="block text-xs text-muted">
                      {categoryName(row.place.category, row.place.name)} · {row.place.state}
                      {row.place.points ? ` · ${row.place.points} pts` : ""}
                      {row.place.visitedOn ? ` · ${shortDate(row.place.visitedOn)}` : ""}
                    </span>
                    {onOpenPlace ? (
                      <button type="button" onClick={() => onOpenPlace(row.place as ChatPlace)} className="my-1.5 h-10 w-full rounded-lg border border-line text-sm">
                        Show on map
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {row.kind === "trip" && row.trip ? (
                  <div className="py-1">
                    <span className="block text-xs tracking-widest text-faint uppercase">{mine ? "My trip" : `${row.fromName}'s trip`}</span>
                    <span className="mt-0.5 block font-serif text-lg leading-tight">{row.trip.name}</span>
                    {row.trip.from ? <span className="block text-xs text-muted">{tripDates(row.trip)}</span> : null}
                    <div className="mt-1.5">
                      <TripSketch lines={row.trip.lines} dots={row.trip.dots} height={130} />
                    </div>
                    <span className="mt-1.5 block text-xs text-muted">
                      {Math.round(row.trip.miles).toLocaleString()} mi · {row.trip.fresh} new {row.trip.fresh === 1 ? "place" : "places"} ·{" "}
                      {row.trip.points.toLocaleString()} pts
                      {row.trip.states.length ? ` · ${row.trip.states.join(", ")}` : ""}
                    </span>
                  </div>
                ) : null}
                {row.kind === "trail" && row.trail ? (
                  <div className="py-1">
                    <span className="block text-xs tracking-widest text-faint uppercase">{mine ? "My trail" : `${row.fromName}'s trail`}</span>
                    <span className="mt-0.5 block font-serif text-lg leading-tight">{row.trail.name}</span>
                    <div className="mt-1.5">
                      <TripSketch lines={row.trail.lines} dots={[]} height={110} />
                    </div>
                    <span className="mt-1.5 block text-xs text-muted">
                      {row.trail.miles.toLocaleString()} mi{row.trail.day ? ` · ${shortDate(row.trail.day)}` : ""}
                    </span>
                    {onOpenTrail ? (
                      <button type="button" onClick={() => onOpenTrail(row.trail?.lines ?? [])} className="my-1.5 h-10 w-full rounded-lg border border-line text-sm">
                        On the map
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {row.kind === "here" && row.here ? (
                  <div className="py-1">
                    <span className="flex items-center gap-1.5 text-xs tracking-widest text-faint uppercase">
                      <LocateFixed className="size-3.5 text-accent" aria-hidden="true" />
                      {mine ? "I'm here" : `${row.fromName} is here`}
                    </span>
                    <span className="mt-1 block font-serif text-lg leading-tight">{row.here.label}</span>
                    <span className="block text-xs text-muted">
                      {[row.here.state, timeText(row.at)].filter(Boolean).join(" · ")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const here = row.here as ChatHere;
                        if (here.placeId && onOpenPlace) {
                          onOpenPlace({
                            id: here.placeId,
                            name: here.label,
                            category: "",
                            state: here.state,
                            lat: here.lat,
                            lon: here.lon,
                            points: 0,
                            visitedOn: null,
                            visited: false,
                          });
                        } else onOpenHere?.(here.lat, here.lon, `${mine ? "You were" : `${row.fromName} was`} here · ${here.label} · ${timeText(row.at)}`, thread);
                      }}
                      className="my-1.5 h-10 w-full rounded-lg border border-line text-sm"
                    >
                      Show on map
                    </button>
                  </div>
                ) : null}
                {row.kind === "day" && row.day ? (
                  <div className="py-1">
                    <span className="block text-xs tracking-widest text-faint uppercase">{mine ? "My day" : `${row.fromName}'s day`}</span>
                    <span className="mt-0.5 block font-serif text-lg leading-tight">{shortDate(row.day.day)}</span>
                    {row.day.trail ? (
                      <div className="mt-1.5">
                        <TripSketch lines={row.day.trail.lines} dots={[]} height={100} />
                      </div>
                    ) : null}
                    <span className="mt-1.5 block text-xs text-muted">
                      {row.day.places.length ? `${row.day.places.length} ${row.day.places.length === 1 ? "place" : "places"}` : ""}
                      {row.day.places.length && row.day.stops.length ? " · " : ""}
                      {row.day.stops.length ? `${row.day.stops.length} ${row.day.stops.length === 1 ? "stop" : "stops"}` : ""}
                      {row.day.trail ? ` · ${row.day.trail.miles.toLocaleString()} mi` : ""}
                    </span>
                    {row.day.places.slice(0, 4).map((place) => (
                      <span key={place.id} className="block truncate text-sm">
                        {place.name}
                      </span>
                    ))}
                    {row.day.trail && onOpenTrail ? (
                      <button type="button" onClick={() => onOpenTrail(row.day?.trail?.lines ?? [])} className="my-1.5 h-10 w-full rounded-lg border border-line text-sm">
                        On the map
                      </button>
                    ) : onOpenHere && (row.day.places.find((p) => p.lat != null) || row.day.stops[0]) ? (
                      <button
                        type="button"
                        onClick={() => {
                          const place = row.day?.places.find((p) => p.lat != null && p.lon != null);
                          const stop = row.day?.stops[0];
                          const lat = place?.lat ?? stop?.lat;
                          const lon = place?.lon ?? stop?.lon;
                          if (lat != null && lon != null) onOpenHere(lat, lon, undefined, thread);
                        }}
                        className="my-1.5 h-10 w-full rounded-lg border border-line text-sm"
                      >
                        On the map
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {row.kind === "voice" ? <VoiceNote thread={thread} id={row.id} seconds={Number(row.body) || 1} local={clips.current.get(row.id) ?? ""} meId={meId} /> : null}
                {row.kind === "board" && row.board && isGameKind(row.board.kind) ? (
                  <GameBoard id={row.board.id} compact onFull={onOpenBoard ? () => onOpenBoard(row.board!.id) : undefined} />
                ) : row.kind === "board" && row.board ? (
                  <button type="button" onClick={() => onOpenBoard?.(row.board?.id ?? "")} className="flex w-full min-w-48 items-center gap-3 py-1 text-left">
                    <BoardKindIcon kind={row.board.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] tracking-[0.14em] text-faint uppercase">{KIND_LOOK[row.board.kind].label}</span>
                      <span className="block truncate font-serif text-lg leading-tight">{row.board.title}</span>
                      <span className="mt-0.5 block text-xs text-muted">Tap to open</span>
                    </span>
                  </button>
                ) : null}
                {row.kind === "ai" && row.ai ? <AiCard ai={row.ai} from={row.fromName} mine={mine} /> : null}
                {row.kind === "where" && row.where ? <WhereCard where={row.where} mine={mine} from={row.fromName} onGuess={(state) => guess(row, state)} onOpen={(lat, lon, label) => onOpenHere?.(lat, lon, label, thread)} /> : null}
                {row.kind === "poll" && row.poll ? <PollCard poll={row.poll} mine={mine} pending={sending.current.has(row.id)} onVote={(choice) => void vote(row, choice)} /> : null}
                {row.kind === "text" ? (
                  isCapsuleBody(row.body) ? (
                    <Suspense fallback={<p className="break-words">{row.body.split("\n")[0]}</p>}>
                      <ChatCapsuleCard body={row.body} mine={mine} />
                    </Suspense>
                  ) : isLyricShare(row.body) ? (
                    <Suspense fallback={<p className="break-words whitespace-pre-line">{blurb(row)}</p>}>
                      <ChatLyricCard body={row.body} />
                    </Suspense>
                  ) : isCritterShare(row.body) ? (
                    <Suspense fallback={<p className="break-words">{blurb(row)}</p>}>
                      <ChatCritterCard body={row.body} />
                    </Suspense>
                  ) : isGifBody(row.body) ? (
                    <Suspense fallback={<p className="break-words">GIF</p>}>
                      <ChatGifCard body={row.body} mine={mine} />
                    </Suspense>
                  ) : isTelegramBody(row.body) ? (
                    <Suspense fallback={<p className="break-words">{shownText(row.body)}</p>}>
                      <ChatTelegramCard id={row.id} body={row.body} mine={mine} />
                    </Suspense>
                  ) : fxOf(row.body) ? (
                    <p className="break-words">
                      <FxText id={row.id} effect={fxOf(row.body)!} text={shownText(row.body)}>
                        {linkParts(shownText(row.body))}
                      </FxText>
                    </p>
                  ) : (
                    <p className="break-words">{linkParts(row.body)}</p>
                  )
                ) : null}
                {row.kind === "text" && !isGifBody(row.body) && !isTelegramBody(row.body) && firstLink(row.body) ? <LinkCard url={firstLink(row.body)!} keep={!row.sealed} /> : null}
                {row.kind === "sticker" && (row.sticker?.id === "custom" || (!row.sticker && row.thumb)) ? (
                  row.thumb ? (
                    // One of someone's own stickers: the picture, no frame.
                    <img src={row.thumb} alt="Sticker" className="sticker-play sticker-pop block max-h-36 max-w-36 object-contain drop-shadow-md select-none" draggable={false} />
                  ) : (
                    <span className="block text-sm text-muted">{row.locked ? "Sticker (locked)" : "Sticker"}</span>
                  )
                ) : row.kind === "sticker" && row.sticker && isSkyReaction(row.sticker.id) ? (
                  // Sky reactions: small, and the ones sent together side by side.
                  <div className={"flex max-w-[78vw] flex-wrap gap-1 " + (mine ? "justify-end" : "")}>
                    {(skyRun(shownRows, index)?.rows ?? [row]).map((r) => (r.sticker ? <ChatStickerView key={r.id} id={r.sticker.id} icon={r.sticker.icon} color={r.sticker.color} size={84} /> : null))}
                  </div>
                ) : row.kind === "sticker" && row.sticker ? (
                  <ChatStickerView id={row.sticker.id} icon={row.sticker.icon} color={row.sticker.color} />
                ) : null}
              </div>
              {reactionList(row.reactions).length ? (
                <div className={"mt-0.5 flex max-w-[85%] flex-wrap gap-1 px-1 " + (mine ? "justify-end" : "")}>
                  {reactionList(row.reactions).map(([mark, glyph, n]) => (
                    <button
                      key={mark}
                      type="button"
                      aria-label={`${glyph} ${n}`}
                      onClick={() => void react(row, mark)}
                      // Solid, not see-through over the wallpaper: your own in your bubbles' color, others' in theirs.
                      className={"h-7 rounded-full border px-2 text-xs " + (row.reactions?.mine.includes(mark) ? "border-ink bg-elevated" : "border-line bg-surface")}
                      style={quotePaint(Boolean(row.reactions?.mine.includes(mark)), look)}
                    >
                      {glyph} {n}
                    </button>
                  ))}
                </div>
              ) : null}
              {waitingHere.get(row.id)?.state === "failed" ? (
                <span className="mt-0.5 flex items-center gap-2 px-1 text-[11px]">
                  <span className="text-accent">Not sent{waitingHere.get(row.id)?.error ? `: ${waitingHere.get(row.id)?.error}` : ""}</span>
                  <button type="button" onClick={() => retryFromOutbox(row.id)} className="text-ink underline">
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dropFromOutbox(row.id);
                      drop(row.id);
                    }}
                    className="text-muted underline"
                  >
                    Delete
                  </button>
                </span>
              ) : waitingHere.has(row.id) ? (
                <span className="mt-0.5 flex items-center gap-1 px-1 text-[11px] text-faint">
                  <Clock className="size-3" aria-hidden />
                  Sending…
                </span>
              ) : row.imported ? (
                <span className="mt-0.5 px-1 text-[11px] text-faint" data-testid="from-signal">
                  From Signal{row.imported.byId === meId ? "" : ` · added by ${row.imported.by}`}
                </span>
            ) : lastMine ? (
                <span className="mt-0.5 px-1 text-[11px] text-faint">
                  {row.edited ? "Edited · " : ""}
                  {row.read ? `Read${row.readAt ? ` ${timeText(row.readAt)}` : ""}` : `Sent ${timeText(row.at)}`}
                </span>
              ) : row.edited ? (
                <span className="mt-0.5 px-1 text-[11px] text-faint">Edited</span>
              ) : null}
            </div>
          );
              }}
            />
          );
        })}
        {/* Videos and files on their way (shrinking, uploading): mine, at the bottom. */}
        {uploadsHere.map((upload) => (
          <UploadBubble key={upload.id} upload={upload} />
        ))}
      </div>
      {here.length ? (
        <div className="pointer-events-none relative h-0">
          <div className="absolute bottom-2 left-3 flex items-end gap-1.5">
            {here.map((who, index) => (
              <div key={who.id} className="chat-peek relative" style={{ animationDelay: `${index * 120}ms` }}>
                <div className="chat-bob" style={{ animationDelay: `${index * 400}ms` }}>
                  <YouMarkerFace icon={who.icon} color={who.color} size={here.length > 2 ? 38 : 48} />
                </div>
                {who.typing ? (
                  <span className="chat-typing absolute -top-2 left-[70%] flex h-5 items-center gap-[3px] rounded-full border border-line bg-surface px-1.5 shadow-sm">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <span className="chat-hello absolute -top-2.5 left-[70%] rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] whitespace-nowrap text-ink shadow-sm">
                    👀 {(nickOf(meId, "friend", who.id, who.name) || who.name).split(" ")[0]}
                  </span>
                )}
                <span className="sr-only">
                  {who.name} is in the chat{who.typing ? " and typing" : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {cheer ? (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 z-10 flex flex-col items-center" role="status">
          <span className="streak-pop text-7xl leading-none">🔥</span>
          <span className="streak-pop mt-2 rounded-full bg-surface/95 px-4 py-1.5 font-serif text-xl shadow-sm" style={{ animationDelay: "120ms" }}>
            {cheer}-day streak!
          </span>
        </div>
      ) : null}
      {note ? <p className="mt-2 px-3 text-sm text-muted">{note}</p> : null}
      {history ? (
        <div className="relative">
          <button
            type="button"
            onClick={backToNewest}
            className="absolute -top-12 left-1/2 z-10 flex h-9 -translate-x-1/2 items-center gap-1 rounded-full bg-ink px-3.5 text-sm font-medium whitespace-nowrap text-bg shadow-lg"
          >
            Back to the newest <ArrowDown className="size-4" />
          </button>
        </div>
      ) : null}
      {unseen && !history ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
              setUnseen(false);
            }}
            className="absolute -top-12 left-1/2 z-10 flex h-9 -translate-x-1/2 items-center gap-1 rounded-full bg-ink px-3.5 text-sm font-medium text-bg shadow-lg"
          >
            New message <ArrowDown className="size-4" />
          </button>
        </div>
      ) : null}
      {editing ? (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg border border-line bg-elevated px-3 py-2" style={quotePaint(true, look)} data-testid="edit-box">
          <Pencil className="size-4 shrink-0 text-muted" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-faint">Editing your message</p>
            <p className="truncate text-sm">{editing.row.body}</p>
          </div>
          <button type="button" onClick={cancelEdit} aria-label="Cancel editing" className="grid h-11 w-11 place-items-center text-muted">
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      {replyTo ? (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg border border-line bg-elevated px-3 py-2" style={quotePaint(replyTo.fromId === meId, look)} data-testid="reply-box">
          <div className="min-w-0 flex-1">
            <p className="text-xs opacity-70">Reply to {replyTo.fromId === meId ? "yourself" : replyTo.fromName}</p>
            <p className="truncate text-sm">{blurb(replyTo)}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="grid h-11 w-11 place-items-center text-muted">
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      {/* One rounded box: + on the left, the text in the middle, and the mic (or
          Send once there's text) on the right, so the text gets nearly the full width. */}
      {fill && inkDrawing ? <InkToolbar /> : null}
      {gifPicker ? (
        <Suspense fallback={null}>
          <GifPicker onSend={(g, bg, fit) => void sendBody(gifBody(g, bg, fit))} onClose={() => setGifPicker(false)} />
        </Suspense>
      ) : null}
      {fill && telegraph && !inkDrawing ? (
        <Suspense fallback={null}>
          <TelegraphKey onSend={(body) => void sendBody(body)} onClose={() => setTelegraph(false)} />
        </Suspense>
      ) : null}
      {past}
      <form
        ref={composerForm}
        className={"relative flex items-end gap-0.5 px-1.5 " + (fill ? "border-t border-line bg-surface pt-1.5 safe-bottom" : "mt-2") + (readOnly || (fill && (inkDrawing || telegraph)) ? " hidden" : "")}
        onSubmit={(event) => {
          event.preventDefault();
          // Let go after holding Send: the effects are open, nothing goes yet.
          if (fxHeld.current) {
            fxHeld.current = false;
            return;
          }
          void sendText();
          draftBox.current?.focus();
        }}
      >
        <button
          type="button"
          aria-label="Send a photo or a place"
          disabled={busy}
          onClick={() => setAttach(true)}
          className="grid h-10 w-9 shrink-0 place-items-center rounded-full text-muted active:bg-elevated"
        >
          <Plus className="size-5" strokeWidth={1.9} />
        </button>
        <input
          ref={videoInput}
          type="file"
          accept="video/*"
          className="sr-only"
          aria-label="Pick a video"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void sendMediaFile(file, "video");
          }}
        />
        <input
          ref={fileInput}
          type="file"
          className="sr-only"
          aria-label="Pick a file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void sendMediaFile(file, file.type.startsWith("video/") ? "video" : "file");
          }}
        />
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => {
            // Up to ten at a time; several go as one album.
            const files = [...(event.target.files ?? [])].filter((f) => f.type.startsWith("image/") || !f.type).slice(0, MAX_ALBUM);
            event.target.value = "";
            if (files.length) {
              setCaption("");
              setCaptionFor(files);
            }
          }}
        />
        <div className="relative min-w-0 flex-1">
        <textarea
          ref={draftBox}
          rows={1}
          defaultValue=""
          maxLength={500}
          onChange={(event) => {
            const value = leftover(event.target.value);
            if (value !== event.target.value) {
              sentWord.current = null;
              event.target.value = value;
            }
            setDraft(value);
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onPaste={(event) => {
            // Pictures on the clipboard (not text): a sticker, a photo, or several as an album.
            if (takePictures(picturesIn(event.clipboardData))) event.preventDefault();
          }}
          onFocus={() => window.setTimeout(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight }), 300)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) return;
            event.preventDefault();
            if (!draftText.current.trim()) return;
            void sendText();
            draftBox.current?.focus();
          }}
          placeholder="Message"
          enterKeyHint="send"
          className={"block max-h-36 min-h-10 w-full resize-none overflow-y-auto rounded-[20px] border border-line bg-bg py-2 pl-3.5 pr-10 leading-snug text-ink outline-none placeholder:text-faint focus:border-muted/60 " + textClass}
        />
          {/* Stickers, inside the box on the right. */}
          <button
            type="button"
            aria-label="Stickers"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => setStickersOpen(true)}
            className="absolute right-0 bottom-0 grid size-10 place-items-center rounded-full text-muted active:text-ink"
          >
            <Sticker className="size-[18px]" strokeWidth={1.9} />
          </button>
        </div>
        {hasText ? (
          <div className="relative ml-1.5 shrink-0">
          {fxOpen ? (
            <FxPicker
              onClose={() => {
                fxHeld.current = false;
                setFxOpen(false);
              }}
              onPick={(fx) => {
                fxHeld.current = false;
                setFxOpen(false);
                void sendText(fx);
                draftBox.current?.focus();
              }}
            />
          ) : null}
          <button
            type="submit"
            aria-label={editing ? "Save the edit" : "Send"}
            onPointerDown={(event) => {
              event.preventDefault();
              // Hold Send for effects (not when saving an edit).
              if (editing) return;
              window.clearTimeout(fxTimer.current);
              fxTimer.current = window.setTimeout(() => {
                fxHeld.current = true;
                haptic("press");
                setFxOpen(true);
              }, 420);
            }}
            onPointerUp={() => window.clearTimeout(fxTimer.current)}
            onPointerLeave={() => window.clearTimeout(fxTimer.current)}
            onContextMenu={(event) => event.preventDefault()}
            className="relative z-10 grid size-10 shrink-0 place-items-center rounded-full bg-ink text-bg disabled:opacity-50"
          >
            {/* A bigger place to tap than the button: up into the chat a little, out to the edge and down to
                the bottom of the bar (not over the sticker button, nor a reply or edit bar's X above). */}
            <span
              aria-hidden
              data-testid="send-reach"
              className={"absolute -right-1.5 -left-1.5 rounded-tl-2xl " + (replyTo || editing ? "-top-1.5" : "-top-11") + (fill ? " -bottom-3" : " -bottom-1.5")}
            />
            {editing ? <Check className="size-[18px]" strokeWidth={2.5} /> : <ArrowUp className="size-[18px]" strokeWidth={2.25} />}
          </button>
          </div>
        ) : (
          <>
          <button
            type="button"
            aria-label="Take a picture"
            disabled={busy || recording}
            onClick={() => setCameraOpen(true)}
            className="grid h-10 w-9 shrink-0 place-items-center rounded-full text-muted active:bg-elevated"
          >
            <Camera className="size-[18px]" />
          </button>
          {recording ? <RecordingBar stream={recStream} startedAt={recordStarted.current} slide={recSlide} levelOn={composerForm} /> : null}
          <button
            type="button"
            aria-label={recording ? "Release to send the voice note" : "Hold to record a voice note"}
            disabled={busy}
            onPointerDown={(event) => void beginVoice(event)}
            onPointerMove={(event) => {
              if (!recording) return;
              // Slide left to cancel, like any messaging app.
              const dx = Math.min(0, event.clientX - recFrom.current);
              setRecSlide(dx);
              if (dx < -110) {
                endVoice(false);
                haptic("press");
                setNote("Voice note cancelled.");
              }
            }}
            onPointerUp={() => endVoice(true)}
            onPointerCancel={() => endVoice(false)}
            className={"relative z-20 grid h-10 w-9 shrink-0 touch-none place-items-center rounded-full " + (recording ? "text-white" : "text-muted active:bg-elevated")}
          >
            {recording ? (
              <>
                {/* The held mic grows into a red button, rings pulsing with your voice. */}
                <span aria-hidden className="voice-ring absolute top-1/2 left-[38%] size-16 rounded-full bg-[#e0453a]/25" />
                <span aria-hidden className="voice-held absolute top-1/2 left-[38%] size-[52px] rounded-full bg-[#e0453a] shadow-lg" />
              </>
            ) : null}
            <Mic className={recording ? "relative -ml-1.5 size-6" : "relative size-[18px]"} />
          </button>
          </>
        )}
      </form>
      {stickersOpen ? (
        <Sheet label="Stickers" onClose={() => setStickersOpen(false)} bare>
          <StickerTray icon={markerIcon} color={markerColor} onPick={(sticker) => void sendSticker(sticker)} onPickMine={(image) => void sendCustomSticker(image)} />
        </Sheet>
      ) : null}
      {cameraOpen ? (
        <ChatCamera
          icon={markerIcon}
          color={markerColor}
          canPlace={Boolean(you)}
          onClose={() => setCameraOpen(false)}
          onSend={(file, withPlace) => sendPhoto(file, withPlace && you ? { lat: you.lat, lon: you.lon } : null, "")}
          onSendVideo={(file) => sendMediaFile(file, "video")}
          onSendMany={(files) => {
            // Several from the phone: one album, with a caption first (as from the photo button).
            setCameraOpen(false);
            setCaption("");
            setCaptionFor(files.slice(0, MAX_ALBUM));
          }}
        />
      ) : null}
      {ticker ? (
        <Suspense fallback={null}>
          <ChatTicker sym={ticker} onClose={() => setTicker(null)} />
        </Suspense>
      ) : null}
      {playing ? <VideoViewer thread={thread} id={playing.id} thumb={playing.thumb} meId={meId} onClose={() => setPlaying(null)} /> : null}

      {letterOpen ? (
        <Sheet label="Write a letter" onClose={() => setLetterOpen(null)}>
          <Suspense fallback={null}>
            <LetterMaker miles={letterOpen.miles} from={letterOpen.from} onSend={(draft) => void sendLetter(draft)} />
          </Suspense>
        </Sheet>
      ) : null}
      {capsuleOpen ? (
        <Sheet label="Time capsule" onClose={() => setCapsuleOpen(false)}>
          <Suspense fallback={null}>
            <CapsuleMaker onSend={(draft) => void sendCapsule(draft)} />
          </Suspense>
        </Sheet>
      ) : null}
      {pollOpen ? (
        <Sheet label="Quick poll" onClose={() => setPollOpen(false)}>
          <PollMaker onSend={(q, options) => void sendPoll(q, options)} />
        </Sheet>
      ) : null}
      {boardsOpen ? (
        <BoardsPage
          thread={thread}
          category={boardsOpen === "games" ? "games" : undefined}
          onClose={() => setBoardsOpen(false)}
          onSent={() => {
            setBoardsOpen(false);
            pullNow.current();
          }}
        />
      ) : null}

      {attach ? (
        <Sheet label="Send" onClose={() => setAttach(false)} bare>
          {/* Where you are, sent in one tap. */}
          <button
            type="button"
            disabled={!you}
            onClick={() => void sendHere()}
            className="flex w-full items-center gap-3 rounded-xl border border-line bg-elevated/70 p-3 text-left disabled:opacity-60 active:bg-elevated"
          >
            <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
              {you ? <span className="absolute inset-0 animate-ping rounded-full bg-accent/20" aria-hidden="true" /> : null}
              <LocateFixed className="relative size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">I'm here</span>
              <span className="block truncate text-xs text-muted">
                {!you ? "Turn on location to send where you are" : hereName ? hereName.label + (hereName.state ? `, ${hereName.state}` : "") : "Finding where you are…"}
              </span>
            </span>
            <Send className="size-4 shrink-0 text-muted" aria-hidden="true" />
          </button>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {(
              [
                [
                  "Ask AI",
                  <Sparkles key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setAiOpen(true);
                  },
                ],
                [
                  "Camera",
                  <Camera key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setCameraOpen(true);
                  },
                ],
                [
                  "Gallery",
                  <Images key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    photoInput.current?.click();
                  },
                ],
                [
                  "Video",
                  <Video key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    videoInput.current?.click();
                  },
                ],
                [
                  "File",
                  <Paperclip key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    fileInput.current?.click();
                  },
                ],
                [
                  "Stickers",
                  <Sticker key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setStickersOpen(true);
                  },
                ],
                [
                  "Place",
                  <MapPinned key="i" className="size-5" />,
                  () => {
                    setQuery("");
                    setSharing(true);
                    setAttach(false);
                  },
                ],
                [
                  "Trail",
                  <Route key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setTrailsOpen(true);
                  },
                ],
                [
                  "Board",
                  <ListTodo key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setBoardsOpen(true);
                  },
                ],
                [
                  "Game",
                  <Gamepad2 key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setBoardsOpen("games");
                  },
                ],
                [
                  "Poll",
                  <Vote key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setPollOpen(true);
                  },
                ],
                ["Where am I?", <HelpCircle key="i" className="size-5" />, () => void sendWhere()],
                [
                  "GIF",
                  <ImagePlay key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setGifPicker(true);
                  },
                ],
                [
                  "Telegraph",
                  <RadioTower key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setTelegraph(true);
                  },
                ],
                [
                  "Letter",
                  <Mail key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    void openLetter();
                  },
                ],
                [
                  "Time capsule",
                  <Hourglass key="i" className="size-5" />,
                  () => {
                    setAttach(false);
                    setCapsuleOpen(true);
                  },
                ],
              ] as const
            ).map(([label, icon, onClick]) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-line px-1 text-center text-xs leading-tight active:bg-elevated"
              >
                <span className="grid size-10 place-items-center rounded-full bg-elevated text-ink">{icon}</span>
                {label}
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}

      {aiOpen ? <AskAiSheet near={hereName ? { label: hereName.label, state: hereName.state ?? "" } : null} onSend={(answer) => void sendAi(answer)} onClose={() => setAiOpen(false)} /> : null}
      {captionFor ? (
        <Sheet
          label="Add a caption"
          onClose={() => setCaptionFor(null)}
        >
          {captionFor.length > 1 ? <AlbumPicks files={captionFor} onDrop={(i) => setCaptionFor((cur) => (cur && cur.length > 1 ? cur.filter((_, j) => j !== i) : cur))} /> : null}
          <input
            autoFocus
            value={caption}
            onChange={(event) => setCaption(event.target.value.slice(0, 140))}
            placeholder={captionFor.length > 1 ? "A line about these photos" : "A line about this photo"}
            className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-faint"
          />
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={scratchNext} onChange={(e) => setScratchNext(e.target.checked)} className="size-4 accent-current" />
            Scratch to reveal
            <span className="text-xs text-faint">they rub it off to see it</span>
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const files = captionFor;
              setCaptionFor(null);
              void sendPhotos(files).finally(() => setScratchNext(false));
            }}
            className="mt-2 h-11 w-full rounded-lg border border-ink bg-elevated text-sm"
          >
            {captionFor.length > 1 ? `Send ${captionFor.length} photos` : caption.trim() ? "Send" : "Send without a caption"}
          </button>
        </Sheet>
      ) : null}

      {sharing ? (
        <Sheet label="Share a place" onClose={() => setSharing(false)}>
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search places you've added"
            className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-ink outline-none"
          />
          <PlaceList
            places={query.trim().length >= 2 ? hits : places.filter((p) => p.visitedOn).sort((a, b) => ((a.visitedOn ?? "") < (b.visitedOn ?? "") ? 1 : -1)).slice(0, 8)}
            empty={query.trim().length >= 2 ? "No place named that." : "Type at least two letters."}
            onPick={(place) => void sendPlace(place)}
          />
        </Sheet>
      ) : null}

      {trailsOpen ? (
        <TrailSheet
          onClose={() => setTrailsOpen(false)}
          onPick={(name, points, day) => void sendTrail(name, points, day)}
        />
      ) : null}

      {menu ? (
        <Sheet label="Message" heldOpen={menuHeld.current} onClose={() => setMenu(null)} bare>
          {/* Nothing in it selects: the long press that opened it is often still going. */}
          <div className="select-none [-webkit-touch-callout:none]" onContextMenu={(e) => e.preventDefault()}>
          {/* The message itself, so it's clear which one this is about. */}
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-elevated/60 p-2.5">
            {menu.kind === "photo" && menu.thumb ? <img src={menu.thumb} alt="" className="size-12 shrink-0 rounded-lg object-cover" /> : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-faint">
                {menu.fromId === meId ? "You" : menu.fromName} · {stampText(menu.at)}
              </p>
              <p className="truncate text-sm">
                {menu.kind === "photo" ? (menu.body ? menu.body : "Photo") : menu.kind === "voice" ? "Voice note" : menu.kind === "place" ? menu.place?.name : menu.kind === "trip" ? menu.trip?.name : menu.kind === "trail" ? menu.trail?.name : menu.kind === "here" ? menu.here?.label : menu.kind === "day" ? "A day" : menu.kind === "board" ? menu.board?.title || "A board" : menu.kind === "poll" ? menu.poll?.q || "A poll" : menu.kind === "where" ? "Where am I?" : menu.kind === "sticker" ? stickerText(menu.sticker?.id ?? "") : menu.body}
              </p>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-line">
            {/* Your reaction row (Settings → Chats), up to 7 a line. */}
            {readOnly ? null : (
            <>
            <div className="grid border-b border-line" style={{ gridTemplateColumns: `repeat(${Math.min(7, reactionRow.length)}, minmax(0, 1fr))` }}>
              {reactionRow.map((glyph) => {
                const mark = markOf(glyph);
                const on = Boolean(mark && menu.reactions?.mine.includes(mark));
                return (
                  <button
                    key={glyph}
                    type="button"
                    aria-label={`React ${glyph}`}
                    aria-pressed={on}
                    onClick={() => void react(menu, glyph)}
                    className={"h-12 text-lg " + (on ? "bg-elevated" : "")}
                  >
                    {glyph}
                  </button>
                );
              })}
            </div>
            <MenuRow
              icon={<Reply className="size-[18px]" />}
              label="Reply"
              onClick={() => {
                setReplyTo(menu);
                setMenu(null);
                raiseKeyboard();
              }}
            />
            {fill ? (
              <MenuRow
                icon={<PenLine className="size-[18px]" />}
                label="Mark up"
                onClick={() => {
                  const id = menu.id;
                  setMenu(null);
                  markUp(id);
                }}
              />
            ) : null}
            <MenuRow
              icon={<Pin className="size-[18px]" />}
              label={menu.pinned ? "Unpin" : "Pin to the top"}
              onClick={() => void pinMessage(menu)}
            />
            </>
            )}
            {menu.kind === "photo" ? (
              <>
                <MenuRow icon={<Maximize2 className="size-[18px]" />} label="See full size" onClick={() => view(menu)} />
                <MenuRow
                  icon={<Download className="size-[18px]" />}
                  label="Save to my phone"
                  onClick={() => {
                    const target = menu;
                    setMenu(null);
                    getFile((link) => loadThreadPhoto({ data: { thread, id: target.id, link } }))
                      .then((image) => plainOf(target.id, image))
                      .then((image) => savePhoto(image || target.thumb))
                      .then(setNote)
                      .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't save it."));
                  }}
                />
                <MenuRow
                  icon={<MapPinPlus className="size-[18px]" />}
                  label="Add to a place on my map"
                  onClick={() => {
                    setQuery("");
                    setPicking(menu);
                    setMenu(null);
                  }}
                />
              </>
            ) : null}
            {menu.kind === "video" ? (
              <>
                <MenuRow
                  icon={<Video className="size-[18px]" />}
                  label="Play"
                  onClick={() => {
                    setPlaying(menu);
                    setMenu(null);
                  }}
                />
                <MenuRow
                  icon={<Download className="size-[18px]" />}
                  label="Save or share"
                  onClick={() => {
                    const target = menu;
                    setMenu(null);
                    const type = target.media?.type ?? "video/mp4";
                    const name = `${(target.media?.name ?? "video").replace(/\.[a-z0-9]+$/i, "")}.${type.includes("webm") ? "webm" : "mp4"}`;
                    loadThreadPhoto({ data: { thread, id: target.id, link: true } })
                      .then(({ image }) => plainOf(target.id, image, true))
                      .then((image) => openSentFile(image, name, type, false))
                      .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't save it."));
                  }}
                />
              </>
            ) : null}
            {menu.kind === "file" ? (
              <MenuRow
                icon={<Paperclip className="size-[18px]" />}
                label="Open or share"
                onClick={() => {
                  const target = menu;
                  setMenu(null);
                  void openFile(target);
                }}
              />
            ) : null}
            {menu.kind === "place" && menu.place && onOpenPlace ? (
              <MenuRow
                icon={<MapIcon className="size-[18px]" />}
                label="Show on map"
                onClick={() => {
                  setMenu(null);
                  onOpenPlace(menu.place as ChatPlace);
                }}
              />
            ) : null}
            {!readOnly && menu.kind === "text" && menu.fromId === meId && !waitingHere.has(menu.id) && !isCapsuleBody(menu.body) && !isTelegramBody(menu.body) && !isGifBody(menu.body) ? (
              <MenuRow icon={<Pencil className="size-[18px]" />} label="Edit" onClick={() => startEdit(menu)} />
            ) : null}
            {menu.kind === "sticker" && menu.thumb && (menu.sticker?.id === "custom" || !menu.sticker) ? (
              <MenuRow
                icon={<Sticker className="size-[18px]" />}
                label="Save to My stickers"
                onClick={() => {
                  const image = menu.thumb!;
                  setMenu(null);
                  void (async () => {
                    const store = await import("@/lib/sticker-store");
                    await store.loadMyStickers();
                    if (store.haveSticker(image)) return setNote("That one's in your stickers already.");
                    // A picture from the server can come as a link: made a sticker again from its bytes.
                    const data = image.startsWith("data:") ? image : await store.makeSticker(await (await fetch(image)).blob());
                    await store.addMySticker(data);
                    setNote("Saved to My stickers.");
                  })().catch((err) => setNote(err instanceof Error ? err.message : "Couldn't save it."));
                }}
              />
            ) : null}
            {(menu.kind === "text" && !isCapsuleBody(menu.body) && !isInkBody(menu.body) && !isTelegramBody(menu.body) && !isGifBody(menu.body)) || menu.kind === "link" ? (
              <MenuRow
                icon={<BookOpen className="size-[18px]" />}
                label="Add to glossary"
                onClick={() => {
                  const target = menu;
                  setMenu(null);
                  askGloss({ edit: { from: shownText(target.body), start: pressWord.current } });
                }}
              />
            ) : null}
            {(menu.kind === "text" && !isCapsuleBody(menu.body)) || menu.kind === "link" ? (
              <MenuRow
                icon={<Copy className="size-[18px]" />}
                label="Copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(shownText(menu.body)).catch(() => {});
                  setMenu(null);
                  setNote("Copied.");
                }}
              />
            ) : null}
            <MenuRow
              danger
              icon={menu.fromId === meId && !readOnly ? <Undo2 className="size-[18px]" /> : <Trash2 className="size-[18px]" />}
              label={menu.fromId === meId && !readOnly ? "Unsend for everyone" : "Delete for me"}
              onClick={() => void remove(menu)}
            />
          </div>
          </div>
        </Sheet>
      ) : null}

      {picking ? (
        <Sheet label="Add this photo to a place" onClose={() => setPicking(null)}>
          {nearby.length ? (
            <>
              <p className="text-xs text-faint">Near where it was taken</p>
              <ul className="mt-1">
                {nearby.map(({ place, miles }) => (
                  <li key={place.id}>
                    <button type="button" onClick={() => void addPicked(place)} className="flex h-11 w-full items-center gap-2 text-left text-sm">
                      <span className="min-w-0 flex-1 truncate">{place.state ? `${place.name}, ${place.state}` : place.name}</span>
                      <span className="text-xs text-faint">{miles < 0.1 ? "here" : `${miles.toFixed(1)} mi`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <input
            autoFocus={!nearby.length}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search places you've added"
            className="mt-2 h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm text-ink outline-none"
          />
          {query.trim().length >= 2 ? <PlaceList places={hits} empty="No place named that." onPick={(place) => void addPicked(place)} /> : null}
        </Sheet>
      ) : null}

      {viewing ? createPortal(
        <div className="screen-top fixed inset-0 z-[60] flex flex-col bg-black" role="dialog" aria-label="Photo">
          <div className="flex items-center justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pb-2">
            <button
              type="button"
              onClick={() => setViewing(null)}
              aria-label="Close"
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur"
            >
              <X className="size-5" />
            </button>
            <div className="flex items-center gap-2">
              {savedNote ? <span className="max-w-48 text-right text-xs text-white/80">{savedNote}</span> : null}
              <button
                type="button"
                disabled={!viewing.image}
                onClick={() => {
                  if (!viewing.image) return;
                  setSavedNote(null);
                  savePhoto(viewing.image)
                    .then(setSavedNote)
                    .catch((err) => setSavedNote(err instanceof Error ? err.message : "Couldn't save it."));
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
            onTouchStart={(e) => (photoSwipe.current = { x: e.touches[0]?.clientX ?? 0, y: e.touches[0]?.clientY ?? 0 })}
            onTouchEnd={(e) => {
              const from = photoSwipe.current;
              photoSwipe.current = null;
              const t = e.changedTouches[0];
              if (!from || !t) return;
              const dx = t.clientX - from.x;
              // Sideways (more than up or down): the next photo in the chat, or the one before.
              if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - from.y) * 1.5) stepPhoto(dx < 0 ? 1 : -1);
            }}
          >
            {/* The whole picture won't draw on this phone: the preview, sharp, rather than a blank. */}
            <img
              key={viewing.id + (viewing.image ? ":full" : ":thumb")}
              src={viewing.image || viewing.thumb}
              alt=""
              onError={() => setViewing((cur) => (cur?.id === viewing.id && cur.image ? { ...cur, image: "" } : cur))}
              className={"max-h-full max-w-full object-contain " + (viewing.image === null ? "opacity-60 blur-sm" : "")}
            />
            {photoAt > 0 ? (
              <button type="button" aria-label="The photo before" onClick={() => stepPhoto(-1)} className="absolute top-1/2 left-1 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl text-white">
                ‹
              </button>
            ) : null}
            {photoAt >= 0 && photoAt < chatPhotos.length - 1 ? (
              <button type="button" aria-label="The next photo" onClick={() => stepPhoto(1)} className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl text-white">
                ›
              </button>
            ) : null}
          </div>
          {(() => {
            // React or reply right here, without going back to the chat.
            const live = (viewRows ?? []).find((row) => row.id === viewing.id);
            return (
              <div className="px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {chatPhotos.length > 1 && photoAt >= 0 ? <p className="mb-2 text-center text-xs text-white/60">{photoAt + 1} of {chatPhotos.length}</p> : null}
                {live ? (
                  <div className="mx-auto flex max-w-md items-center gap-1 rounded-full bg-white/10 p-1 backdrop-blur">
                    {reactionRow.slice(0, 6).map((glyph) => {
                      const mark = markOf(glyph);
                      const on = Boolean(mark && live.reactions?.mine.includes(mark));
                      return (
                        <button
                          key={glyph}
                          type="button"
                          aria-label={`React ${glyph}`}
                          aria-pressed={on}
                          onClick={() => void react(live, glyph)}
                          className={"grid h-10 flex-1 place-items-center rounded-full text-xl " + (on ? "bg-white/30" : "")}
                        >
                          {glyph}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(live);
                        setViewing(null);
                        window.setTimeout(() => draftBox.current?.focus(), 50);
                      }}
                      className="h-10 shrink-0 rounded-full bg-white px-4 text-sm font-semibold text-black"
                    >
                      Reply
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })()}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

function VoiceNote({ thread, id, seconds, local, meId }: { thread: Thread; id: string; seconds: number; local: string; meId: string }) {
  const [src, setSrc] = useState(local);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const srcRef = useRef(src);
  srcRef.current = src;
  /** The note's audio (downloaded and unlocked the first time). */
  async function loadAudio() {
    if (srcRef.current) return srcRef.current;
    let url = await getFile((link) => loadThreadPhoto({ data: { thread, id, link } }));
    url = await (await import("@/lib/e2e-client")).chatFile(meId, thread, id, url);
    setSrc(url);
    return url;
  }
  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    let url: string;
    try {
      url = await loadAudio();
    } catch {
      return;
    }
    el.src = url;
    void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }

  // The transcript: worked out on this phone when the note's on screen (Settings › Chats).
  const transcriptsOn = useSettings((s) => s.voiceTranscripts);
  const text = useTranscripts((s) => s.texts[id]);
  const busy = useTranscripts((s) => s.busy === id);
  const queued = useTranscripts((s) => s.waiting.includes(id));
  const failed = useTranscripts((s) => Boolean(s.failed[id]));
  const download = useTranscripts((s) => (s.busy === id ? s.download : null));
  const held = useTranscripts((s) => s.heldForWifi && s.waiting.includes(id));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!transcriptsOn || text !== undefined || !el) return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) wantTranscript(id, loadAudio);
      else dropTranscript(id);
    });
    seen.observe(el);
    return () => seen.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcriptsOn, text === undefined, id]);

  return (
    <span ref={box} className="block py-1">
      <span className="flex items-center gap-2">
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            void toggle();
          }}
          aria-label={playing ? "Pause the voice note" : "Play the voice note"}
          className="grid size-9 place-items-center rounded-full border border-line text-sm text-accent"
        >
          {playing ? "❚❚" : "▶"}
        </button>
        <span className="text-sm">{label}</span>
        <audio ref={audio} onEnded={() => setPlaying(false)} className="hidden" />
      </span>
      {transcriptsOn ? (
        text !== undefined ? (
          text ? (
            <button
              type="button"
              data-testid="voice-transcript"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                setOpen((v) => !v);
              }}
              className={"mt-1 block max-w-[16rem] text-left text-sm leading-snug opacity-90 " + (open ? "" : "line-clamp-4")}
            >
              {text}
            </button>
          ) : (
            <span className="mt-1 block text-xs italic opacity-70">No words heard</span>
          )
        ) : held ? (
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              allowTranscriptDownload();
            }}
            className="mt-1 block text-left text-xs underline opacity-80"
          >
            Transcripts need a one-time download (about 100 MB). Waiting for Wi-Fi · Download now
          </button>
        ) : failed ? (
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              retryTranscript(id, loadAudio);
            }}
            className="mt-1 block text-xs underline opacity-70"
          >
            Couldn't transcribe · Try again
          </button>
        ) : busy || queued ? (
          <span className="mt-1 block text-xs italic opacity-70" data-testid="voice-transcribing">
            {download !== null && download < 1 ? `Getting the transcriber ready… ${Math.round(download * 100)}%` : busy ? "Transcribing…" : "Transcript coming…"}
          </span>
        ) : null
      ) : null}
    </span>
  );
}

function PlaceList({ places, empty, onPick }: { places: ChatPlaceOption[]; empty: string; onPick: (place: ChatPlaceOption) => void }) {
  if (!places.length) return <p className="mt-3 text-sm text-muted">{empty}</p>;
  return (
    <ul className="mt-2 max-h-64 overflow-y-auto">
      {places.map((place) => (
        <li key={place.id}>
          <button type="button" onClick={() => onPick(place)} className="flex h-11 w-full items-center text-left text-sm">
            <span className="min-w-0 flex-1 truncate">{place.state ? `${place.name}, ${place.state}` : place.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * A small bottom sheet over everything, with a dimmed backdrop. Drawn at the
 * top of the page so the map's menu (or anything else) can't cover it.
 */
export function Sheet({
  label,
  onClose,
  children,
  heldOpen = false,
  bare = false,
  top = false,
}: {
  label: string;
  /** No heading: the content brings its own (the message menu). */
  bare?: boolean;
  /** Over full-screen viewers (a cryptid's photo) rather than under them. */
  top?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /**
   * Opened by holding a finger down: taps are ignored until that finger lifts,
   * so letting go over a button (Delete, Copy…) doesn't press it.
   */
  heldOpen?: boolean;
}) {
  const armed = useRef(!heldOpen);
  useEffect(() => {
    if (armed.current) return;
    let timer = 0;
    const lift = () => {
      // The tap that follows the lift lands a moment later; let it pass first.
      timer = window.setTimeout(() => {
        armed.current = true;
      }, 120);
    };
    // Capture phase: the sheet itself swallows this lift, so a normal
    // listener on window would never hear it (and the menu would stay locked).
    const opts = { once: true, capture: true } as const;
    window.addEventListener("pointerup", lift, opts);
    window.addEventListener("pointercancel", lift, opts);
    window.addEventListener("touchend", lift, opts);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("pointercancel", lift, true);
      window.removeEventListener("touchend", lift, true);
    };
  }, []);
  const swallow = (event: React.SyntheticEvent) => {
    if (armed.current) return;
    event.stopPropagation();
    event.preventDefault();
  };
  return createPortal(
    <div
      className={(top ? "z-[95] " : "z-50 ") + "fixed inset-0 flex items-end justify-center bg-black/60 px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]"}
      onClick={onClose}
      onClickCapture={swallow}
      onPointerUpCapture={swallow}
    >
      <div
        role="dialog"
        aria-label={label}
        className={"max-h-full w-full max-w-sm overflow-y-auto border border-line bg-surface p-3 " + (bare ? "rounded-2xl shadow-2xl" : "rounded-card")}
        onClick={(event) => event.stopPropagation()}
      >
        {bare ? null : <p className="mb-2 text-xs tracking-widest text-faint uppercase">{label}</p>}
        {children}
        <button type="button" onClick={onClose} className={"mt-2 h-11 w-full text-sm " + (bare ? "rounded-xl text-muted" : "rounded-lg border border-line")}>
          {bare ? "Cancel" : "Close"}
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** The part of the screen not covered by the keyboard (top and height, in px). */
function useVisibleArea() {
  const read = () => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    return vv ? { top: vv.offsetTop, height: vv.height } : { top: 0, height: typeof window !== "undefined" ? window.innerHeight : 0 };
  };
  const [area, setArea] = useState(read);
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => setArea(read());
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return area;
}

function bubblePaint(mine: boolean, look: ChatLook): CSSProperties | undefined {
  const color = mine ? look.mine : look.their;
  const fade = mine ? look.mineFade : look.theirFade;
  const text = mine ? look.mineText : look.theirText;
  const ink = text ? { color: text } : {};
  if (!color && fade >= 100) return text ? ink : undefined;
  const base = color || (mine ? "#262a22" : "#1c1f18");
  const painted = withAlpha(base, fade);
  return { backgroundColor: painted, borderColor: painted, ...ink };
}

/**
 * The reply (or edit) box above the message box: the color of the message it's about, so it
 * isn't see-through over the wallpaper. Your bubbles' color for yours, theirs for theirs; solid.
 */
function quotePaint(mine: boolean, look: ChatLook): CSSProperties {
  const color = mine ? look.mine : look.their;
  const text = mine ? look.mineText : look.theirText;
  return {
    ...(color ? { backgroundColor: color, borderColor: color } : {}),
    ...(text ? { color: text } : {}),
  };
}

type ChatAction = { label: string; onClick: () => void; danger?: boolean };

/**
 * A conversation on its own screen: a header with the name, the messages, and
 * the message box at the bottom, which stays just above the keyboard. Back (or
 * the arrow) returns to where you were.
 */
export function ChatScreen({
  title,
  subtitle,
  note,
  actions = [],
  onPeopleChanged,
  past = false,
  onClose,
  ...chat
}: {
  title: string;
  subtitle?: string;
  note?: string | null;
  actions?: ChatAction[];
  /** A group chat: someone was added (Add people), so its list of who's in it can be loaded again. */
  onPeopleChanged?: () => void;
  /** Already known to be an old chat (not friends any more). */
  past?: boolean;
  onClose: () => void;
} & Omit<React.ComponentProps<typeof ChatThread>, "past">) {
  const standing = useStanding(chat.thread, past);
  const [clearing, setClearing] = useState(false);
  const [clearNote, setClearNote] = useState<string | null>(null);
  const area = useVisibleArea();
  const [more, setMore] = useState(false);
  const [wallOpen, setWallOpen] = useState(false);
  /** Shared in this chat (All), or Search this chat (Messages). */
  const [sharedOpen, setSharedOpen] = useState<SharedTab | null>(null);
  /** A message to go to (Shared in this chat › Show in chat). */
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wallpaper, setWallpaper] = useState<string | null>(null);
  const [look, setLook] = useState<ChatLook>(LOOK_DEFAULT);
  const [streakOpen, setStreakOpen] = useState(false);
  const pulseHere = usePulseFor(chat.thread);
  const streak = pulseHere?.streak ?? null;
  // What they're listening to, if they share it (Settings › Share what I'm listening to).
  const listening = pulseHere?.listening ?? null;
  // Encrypted chats (between two people only).
  const sealed = useChatSeal(chat.meId, chat.thread);
  // Encryption on (and this phone holds the key): what was said before it gets encrypted too, once.
  const [earlier, setEarlier] = useState<{ done: number; total: number } | null>(null);
  const sealOn = !standing.past && Boolean(sealed.seal?.on) && sealed.status === "ready";
  useEffect(() => {
    if (!sealOn || chat.thread.kind !== "friend") return;
    let dead = false;
    void import("@/lib/e2e-client")
      .then((e) =>
        e.sealEarlier(chat.meId, chat.thread.id, (done, total) => {
          if (!dead) setEarlier(done < total ? { done, total } : null);
        }),
      )
      .catch(() => undefined)
      .finally(() => {
        if (!dead) setEarlier(null);
      });
    return () => {
      dead = true;
    };
  }, [sealOn, chat.meId, chat.thread.kind, chat.thread.id]);
  const [sealOpen, setSealOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [signalOpen, setSignalOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [myStickersOpen, setMyStickersOpen] = useState(false);
  useBackClose(onClose);
  const threadKey = `${chat.thread.kind}:${chat.thread.id}`;
  useEffect(() => {
    let dead = false;
    void wallpaperFor(chat.meId, chat.thread).then((image) => {
      if (!dead) setWallpaper(image);
    });
    return () => {
      dead = true;
    };
  }, [chat.meId, chat.thread, threadKey]);
  useEffect(() => {
    let dead = false;
    const local = readLook(chat.meId, chat.thread);
    setLook(local);
    const own = Boolean(local.mine || local.their || local.mineFade < 100 || local.theirFade < 100);
    if (own && !local.shared) return;
    void loadTheme({ data: { thread: chat.thread } })
      .then((theme) => {
        if (!dead && theme) setLook(applyShared(local, theme, chat.meId));
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [chat.meId, chat.thread, threadKey]);
  useEffect(() => {
    if (!more) return;
    return pushBack(() => {
      setMore(false);
      return true;
    });
  }, [more]);
  // Back closes the encryption sheet (not the chat under it).
  useEffect(() => {
    if (!sealOpen) return;
    return pushBack(() => {
      setSealOpen(false);
      return true;
    });
  }, [sealOpen]);
  return createPortal(
    <>
    {/* Behind the chat, past every edge: while the keyboard opens the chat follows it a frame late,
        and this keeps what's under it (the menu) from showing in the gap. */}
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 z-40 bg-bg" style={{ top: "-50vh", bottom: "-50vh" }} />
    <div
      role="dialog"
      aria-label={`Chat with ${title}`}
      className="fixed inset-x-0 z-40 flex flex-col bg-bg"
      style={{ top: area.top, height: area.height || "100dvh" }}
    >
      <ScreenHeader
        className="screen-top"
        title={
          (streak && streak.days >= STREAK_SHOWS) || listening ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={"min-w-0 truncate" + (listening ? " max-w-[55%] shrink-0" : "")}>{nickOf(chat.meId, chat.thread.kind, chat.thread.id, title)}</span>
              {streak && streak.days >= STREAK_SHOWS ? <StreakChip streak={streak} onClick={() => setStreakOpen(true)} /> : null}
              {listening ? <NowPlayingLine listening={listening} /> : null}
            </span>
          ) : (
            nickOf(chat.meId, chat.thread.kind, chat.thread.id, title)
          )
        }
        subtitle={subtitle || undefined}
        onBack={onClose}
        right={
          <span className="flex items-center">
            {/* The chat's own tools (its weather, the doodle pen) are put here by ChatThread. */}
            <span data-chat-tools className="flex items-center gap-1" />
            <button type="button" onClick={() => setMore(true)} aria-label="More" className="grid h-11 w-11 place-items-center rounded-full text-[1.7rem] leading-none tracking-widest text-ink active:bg-elevated">
              ···
            </button>
          </span>
        }
      />
      {note ? <p className="shrink-0 border-b border-line px-3 py-2 text-sm text-muted">{note}</p> : null}
      {chat.thread.kind === "friend" && !standing.past ? <EncryptionLine name={title} seal={sealed.seal} status={sealed.status} earlier={earlier} onOpen={() => setSealOpen(true)} /> : null}
      <ChatThread
        {...chat}
        focusId={jumpTo ?? chat.focusId}
        wallpaper={wallpaper}
        look={look}
        fill
        past={standing.past ? <PastNote name={title} id={chat.thread.id} standing={standing} /> : null}
      />
      {more ? (
        <Sheet label={title} onClose={() => setMore(false)}>
          <div className="overflow-hidden rounded-xl border border-line">
            <MenuRow
              icon={<Search className="size-[18px]" />}
              label="Search this chat"
              onClick={() => {
                setMore(false);
                setSharedOpen("Messages");
              }}
            />
            <MenuRow
              icon={<Images className="size-[18px]" />}
              label="Shared in this chat"
              onClick={() => {
                setMore(false);
                setSharedOpen("All");
              }}
            />
            <MenuRow
              icon={<BookOpen className="size-[18px]" />}
              label="Your glossary"
              onClick={() => {
                setMore(false);
                askGloss({ list: true });
              }}
            />
            <MenuRow
              icon={<ImageIcon className="size-[18px]" />}
              label="Wallpaper"
              onClick={() => {
                setMore(false);
                setWallOpen(true);
              }}
            />
            {standing.past ? null : (
            <MenuRow
              icon={<Settings className="size-[18px]" />}
              label="Chat settings"
              onClick={() => {
                setMore(false);
                setSettingsOpen(true);
              }}
            />
            )}
            {chat.thread.kind === "friend" && !standing.past ? (
              <MenuRow
                icon={<Lock className="size-[18px]" />}
                label={sealed.seal?.on ? "Encryption: on" : sealed.seal?.waiting ? "Encryption: waiting" : "Encryption"}
                onClick={() => {
                  setMore(false);
                  setSealOpen(true);
                }}
              />
            ) : null}
            {standing.past ? null : (
            <MenuRow
              icon={<Sticker className="size-[18px]" />}
              label="My stickers"
              onClick={() => {
                setMore(false);
                setMyStickersOpen(true);
              }}
            />
            )}
            {chat.thread.kind === "group" ? (
              <MenuRow
                icon={<UserPlus className="size-[18px]" />}
                label="Add people"
                onClick={() => {
                  setMore(false);
                  setAddOpen(true);
                }}
              />
            ) : null}
            <MenuRow
              icon={<Download className="size-[18px]" />}
              label="Export this chat"
              onClick={() => {
                setMore(false);
                setExportOpen(true);
              }}
            />
            {standing.past ? null : (
            <MenuRow
              icon={<History className="size-[18px]" />}
              label="Add Signal history"
              onClick={() => {
                setMore(false);
                setSignalOpen(true);
              }}
            />
            )}
          </div>
            <div className="mt-2 overflow-hidden rounded-xl border border-line">
              <MenuRow
                danger
                icon={<Trash2 className="size-[18px]" />}
                label="Delete conversation"
                onClick={() => {
                  setMore(false);
                  setClearNote(null);
                  setClearing(true);
                }}
              />
              {(standing.past ? [] : actions).map((action) => (
                <MenuRow
                  key={action.label}
                  danger={action.danger}
                  icon={action.danger ? <LogOut className="size-[18px]" /> : <MoreHorizontal className="size-[18px]" />}
                  label={action.label}
                  onClick={() => {
                    setMore(false);
                    action.onClick();
                  }}
                />
              ))}
            </div>
        </Sheet>
      ) : null}
      {clearing ? (
        <Sheet label="Delete this conversation?" onClose={() => setClearing(false)}>
          <p className="text-sm text-muted">
            Everything in it so far goes from your account. {chat.thread.kind === "group" ? "Everyone else keeps" : `${title.split(" ")[0]} keeps`} their copy. You can't undo it.
          </p>
          {clearNote ? <p className="mt-2 text-sm text-accent">{clearNote}</p> : null}
                      <button
              type="button"
              onClick={() =>
                void clearThread({ data: { thread: chat.thread } })
                  .then(() => {
                    window.dispatchEvent(new CustomEvent(CHAT_CLEARED, { detail: threadKey }));
                    setClearing(false);
                    onClose();
                  })
                  .catch(() => setClearNote("Couldn't delete it. Try again with a signal."))
              }
              className="mt-3 h-11 w-full rounded-lg border border-ink bg-elevated text-sm text-accent"
            >
              Delete
            </button>
        </Sheet>
      ) : null}
      {sealOpen && chat.thread.kind === "friend" ? (
        <EncryptionSheet meId={chat.meId} friendId={chat.thread.id} name={title} seal={sealed.seal} status={sealed.status} onChanged={() => void sealed.refresh()} onClose={() => setSealOpen(false)} />
      ) : null}
      {myStickersOpen ? (
        <MyStickersSheet
          onClose={() => setMyStickersOpen(false)}
          onSend={(image) => {
            setMyStickersOpen(false);
            window.dispatchEvent(new CustomEvent(SEND_STICKER_EVENT, { detail: { thread: `${chat.thread.kind}:${chat.thread.id}`, image } }));
          }}
        />
      ) : null}
      {addOpen && chat.thread.kind === "group" ? <AddPeopleSheet groupId={chat.thread.id} title={title} onAdded={onPeopleChanged} onClose={() => setAddOpen(false)} /> : null}
      {signalOpen ? <IntoChatSheet meId={chat.meId} target={{ thread: chat.thread, title }} onClose={() => setSignalOpen(false)} /> : null}
      {exportOpen ? <ExportSheet meId={chat.meId} meName="" chats={[{ thread: chat.thread, title }]} onClose={() => setExportOpen(false)} /> : null}
      {streakOpen && streak ? <StreakSheet streak={streak} name={nickOf(chat.meId, chat.thread.kind, chat.thread.id, title)} onClose={() => setStreakOpen(false)} /> : null}
      {settingsOpen ? (
        <ChatLookScreen
          meId={chat.meId}
          thread={chat.thread}
          name={title}
          look={look}
          onClose={() => setSettingsOpen(false)}
          onChange={setLook}
        />
      ) : null}
      {sharedOpen ? (
        <SharedInChat
          meId={chat.meId}
          thread={chat.thread}
          startTab={sharedOpen}
          onClose={() => setSharedOpen(null)}
          onShowInChat={(id) => {
            setSharedOpen(null);
            // The same one twice: let go first, so it goes there again.
            setJumpTo(null);
            window.setTimeout(() => setJumpTo(id), 0);
          }}
          onOpenPlace={chat.onOpenPlace}
          onOpenTrail={chat.onOpenTrail}
          onOpenHere={chat.onOpenHere}
          onOpenBoard={chat.onOpenBoard}
        />
      ) : null}
      {wallOpen ? (
        <WallpaperScreen
          meId={chat.meId}
          thread={chat.thread}
          onClose={() => setWallOpen(false)}
          onSaved={(image) => {
            setWallpaper(image);
            setWallOpen(false);
          }}
        />
      ) : null}
    </div>
    </>,
    document.body,
  );
}

type Standing = { /** They deleted their account. */ gone?: boolean; past: boolean; asked: boolean; blocked: boolean; refresh: () => void };

/** Whether this chat can be written in. Checked on opening it, on coming back to it, and when the server turns something down. */
function useStanding(thread: Thread, past: boolean): Standing {
  const [standing, setStanding] = useState<Omit<Standing, "refresh">>({ past, asked: false, blocked: false });
  const { kind, id } = thread;
  const refresh = useCallback(() => {
    if (kind !== "friend") return;
    threadStanding({ data: { thread: { kind, id } } })
      .then(setStanding)
      // No signal, or a server from before this: as it was.
      .catch(() => undefined);
  }, [kind, id]);
  useEffect(() => {
    setStanding({ past, asked: false, blocked: false });
    refresh();
    const seen = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", seen);
    window.addEventListener(THREAD_REFUSED, refresh);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener(THREAD_REFUSED, refresh);
    };
  }, [refresh, past]);
  return { ...standing, refresh };
}

/** Where the message box was, in an old chat with someone who isn't a friend now. */
function PastNote({ name, id, standing }: { name: string; id: string; standing: Standing }) {
  const first = name.split(" ")[0] || name;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const act = async () => {
    setBusy(true);
    setNote(null);
    try {
      const requests = await import("@/lib/friend-requests");
      if (standing.blocked) await requests.unblockPerson({ data: { id } });
      else await requests.askAgain({ data: { id } });
      standing.refresh();
    } catch (err) {
      setNote(isConnectionError(err) ? "No connection. Try again with a signal." : err instanceof Error ? err.message : "Couldn't do that.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="safe-bottom shrink-0 border-t border-line bg-surface px-3 pt-3" data-testid="past-chat">
      <div className="flex items-center gap-3 pb-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{standing.gone ? "This account was deleted" : standing.blocked ? `You blocked ${first}` : "You're not friends any more"}</p>
          <p className="mt-0.5 text-xs text-muted">{note ?? (standing.asked ? `Request sent. You can write again once ${first} accepts.` : standing.gone ? "What you wrote is still here." : "You can still read this chat.")}</p>
        </div>
        {standing.gone || (standing.asked && !standing.blocked) ? null : (
          <button type="button" disabled={busy} onClick={() => void act()} className="h-11 shrink-0 rounded-lg border border-ink bg-elevated px-4 text-sm disabled:opacity-50">
            {standing.blocked ? "Unblock" : "Add again"}
          </button>
        )}
      </div>
    </div>
  );
}

/** The mail button's page: every chat, newest first. Tap one to open it. */
/** The chat you were last in, and when you left it: the Chats tab goes back into it within 5 minutes. */
let lastChat: { row: BoardItem; at: number } | null = null;
const LAST_CHAT_MS = 5 * 60 * 1000;
/** Every chat row seen this session, so opening one by name (a notification, back from a place) draws it at once. */
const knownChats = new Map<string, BoardItem>();
const knowChats = (rows: BoardItem[]) => {
  for (const row of rows) knownChats.set(`${row.thread.kind}:${row.thread.id}`, row);
};
/** Fill that from the saved chat list as soon as you're signed in (a notification tapped on a cold start). */
export function primeChats(meId: string) {
  void cachedBoard(meId).then((saved) => {
    if (saved?.length) knowChats(saved);
  });
}

export function MessageBoard({
  meId,
  places,
  onAddToMap,
  onOpenPlace,
  onOpenTrail,
  onOpenHere,
  onOpenBoard,
  you = null,
  onClose,
  initial = null,
  tabbed = false,
  bump,
}: {
  meId: string;
  places: ChatPlaceOption[];
  onAddToMap: (photo: ChatPhoto, place: ChatPlaceOption) => Promise<void>;
  onOpenPlace?: (place: ChatPlace, from?: Thread) => void;
  onOpenTrail?: (lines: [number, number][][]) => void;
  onOpenHere?: (lat: number, lon: number, label?: string, from?: Thread) => void;
  onOpenBoard?: (id: string) => void;
  you?: Fix | null;
  onClose: () => void;
  /** Open straight into this chat (back from a place it sent). */
  initial?: Thread | null;
  /** Opened from the tab bar: stop above it, so it stays in view. */
  tabbed?: boolean;
  /** Drawn over the bottom edge when tabbed: the tab bar's camera button (the screen would cover its top). */
  bump?: React.ReactNode;
}) {
  const [rows, setRows] = useState<BoardItem[] | null>(null);
  const keys = useKeyboardArea();
  const [note, setNote] = useState<string | null>(null);
  // Back to Chats soon after leaving a chat (another tab, the map): straight back into that chat,
  // drawn at once from what's remembered (not the list first, then the chat once it loads).
  const [start] = useState<Thread | null>(() => initial ?? (tabbed && lastChat && Date.now() - lastChat.at < LAST_CHAT_MS ? lastChat.row.thread : null));
  const [open, setOpen] = useState<BoardItem | null>(() => {
    if (!start) return null;
    if (lastChat && lastChat.row.thread.kind === start.kind && lastChat.row.thread.id === start.id) return lastChat.row;
    return knownChats.get(`${start.kind}:${start.id}`) ?? null;
  });
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (open) lastChat = { row: open, at: Date.now() };
  }, [open]);
  useEffect(
    () => () => {
      // Leaving with a chat open: remember when.
      if (openRef.current) lastChat = { row: openRef.current, at: Date.now() };
    },
    [],
  );
  const [focusId, setFocusId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ChatHit[] | null>(null);
  const unread = useChat((state) => state.summary);
  const [streaks, setStreaks] = useState<Record<string, Streak>>({});
  const pins = useChatPins();
  useEffect(() => pins.load(meId), [meId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [rowMenu, setRowMenu] = useState<BoardItem | null>(null);
  const press = useRef<{ timer: number; fired: boolean } | null>(null);
  const rowKey = (row: BoardItem) => `${row.thread.kind}:${row.thread.id}`;
  const [marking, setMarking] = useState(false);
  // A new message in: the list reloads too, so its previews and order are current.
  const newestUnread = unread.latest[0]?.id ?? "";
  const anyUnread = Object.values(unread.friends).some((n) => n > 0) || Object.values(unread.groups).some((n) => n > 0) || unread.likes > 0;
  const unreadOf = (row: BoardItem) => (row.thread.kind === "friend" ? unread.friends[row.thread.id] : unread.groups[row.thread.id]) ?? 0;
  const listed = rows ? arrangeChats(rows, rowKey, (row) => row.at, unreadOf, pins) : null;
  // Old chats with people who aren't friends now: under the rest.
  const arranged = listed ? [...listed.filter((row) => !row.past), ...listed.filter((row) => row.past)] : null;
  useLookVersion();
  // Only while no chat is open on top: a chat opened straight away mounts with this list, so its own
  // back (to the list) has to be the one that answers.
  useBackClose(onClose, !open);
  useEffect(() => {
    if (open) return;
    let dead = false;
    loadStreaks()
      .then((next) => {
        if (!dead) setStreaks(next);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
  }, [open]);
  // Reload on the way back from a chat, so its preview and new-message count are current.
  // (Already in the remembered chat: nothing left to reopen.)
  const reopened = useRef(open !== null);
  useEffect(() => {
    if (open) return;
    let dead = false;
    void cachedBoard(meId).then((saved) => {
      if (saved?.length) knowChats(saved);
      if (!dead && saved?.length) setRows((cur) => cur ?? saved);
    });
    messageBoard()
      .then(async (next) => {
        // Encrypted chats: their newest message opened on this phone, for the preview.
        if (next.some((item) => item.sealed)) {
          const { openPreview } = await import("@/lib/e2e-client");
          next = await Promise.all(
            next.map(async (item) => {
              if (!item.sealed) return item;
              const text = await openPreview(meId, item.thread.id, item.sealed, item.kind ?? "text");
              return text == null ? item : { ...item, preview: text, sealed: undefined };
            }),
          );
        }
        if (dead) return;
        setRows(next);
        knowChats(next);
        setNote(null);
        void cacheBoard(meId, next);
        if (start && !reopened.current) {
          reopened.current = true;
          const row = next.find((item) => item.thread.kind === start.kind && item.thread.id === start.id);
          if (row) setOpen(row);
        }
      })
      .catch((err) => {
        if (dead) return;
        void cachedBoard(meId).then((saved) => {
          if (dead) return;
          if (saved?.length) {
            setRows((cur) => cur ?? saved);
            setNote("No connection. Showing saved messages.");
            if (start && !reopened.current) {
              reopened.current = true;
              const row = saved.find((item) => item.thread.kind === start.kind && item.thread.id === start.id);
              if (row) setOpen(row);
            }
          } else setNote(navigator.onLine === false || /fetch|network/i.test(String(err)) ? "No connection. Messages show here once they've loaded with a signal." : err instanceof Error ? err.message : "Couldn't open messages.");
        });
      });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, newestUnread]);
  if (open) {
    return (
      <ChatScreen
        title={nickOf(meId, open.thread.kind, open.thread.id, open.title)}
        onClose={() => {
          if (open) lastChat = { row: open, at: Date.now() };
          setOpen(null);
        }}
        thread={open.thread}
        past={open.past}
        meId={meId}
        places={places}
        focusId={focusId}
        onAddToMap={onAddToMap}
        onOpenTrail={onOpenTrail}
        onOpenHere={onOpenHere}
        onOpenBoard={onOpenBoard}
        you={you}
        onOpenPlace={
          onOpenPlace
            ? (place) => {
                setOpen(null);
                onClose();
                onOpenPlace(place, open.thread);
              }
            : undefined
        }
      />
    );
  }
  return createPortal(
    <div
      role="dialog"
      aria-label="Messages"
      className={(tabbed && !keys.up ? "tab-screen " : "") + "screen-top fixed inset-0 z-40 flex flex-col bg-bg"}
      // The keyboard's up: just the space above it, over the tab bar.
      style={keys.up ? { top: keys.top, height: keys.height, bottom: "auto" } : undefined}
    >
      {tabbed && !keys.up ? bump : null}
      <ScreenHeader
        title="Messages"
        onBack={onClose}
        right={
          anyUnread ? (
            <button
              type="button"
              data-testid="mark-all-read"
              disabled={marking}
              onClick={() => {
                setMarking(true);
                // Cleared straight away; the server catches up.
                useChat.setState((state) => ({ summary: { ...state.summary, friends: {}, groups: {}, likes: 0 } }));
                markAllRead()
                  .catch(() => setNote("Couldn't mark them read. Try again with a signal."))
                  .finally(() => {
                    setMarking(false);
                    void useChat.getState().refresh();
                  });
              }}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-accent disabled:opacity-50"
            >
              Mark all as read
            </button>
          ) : undefined
        }
      />
      <form
        className="px-3 pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          const text = q.trim();
          if (text.length < 2) {
            setHits(null);
            return;
          }
          searchChats({ data: { q: text } })
            .then(setHits)
            .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't search."));
        }}
      >
        <input
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            if (event.target.value.trim().length < 2) setHits(null);
          }}
          placeholder="Search messages and places"
          className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-faint"
        />
      </form>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-3">
        {note ? <p className="mb-2 text-sm text-muted">{note}</p> : null}
        {hits ? (
          hits.length ? (
            <ul className="mb-3 grid grid-cols-[minmax(0,1fr)] gap-1">
              {hits.map((hit) => (
                <li key={hit.messageId}>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusId(hit.messageId);
                      setOpen({ thread: hit.thread, title: hit.title, preview: hit.preview, at: hit.at, mine: false });
                    }}
                    className="w-full rounded-lg border border-line px-3 py-2 text-left"
                  >
                    <span className="block truncate text-sm">{nickOf(meId, hit.thread.kind, hit.thread.id, hit.title)}</span>
                    <span className="block truncate text-xs text-faint">{hit.preview}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-sm text-muted">Nothing in your chats matches that.</p>
          )
        ) : null}
        {rows === null && !note ? <p className="text-sm text-muted">Loading…</p> : null}
        {rows && rows.length === 0 ? <p className="text-sm text-muted">No friends yet. A chat shows up here once you add one.</p> : null}
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {arranged?.flatMap((row, index) => {
            const n = row.thread.kind === "friend" ? unread.friends[row.thread.id] : unread.groups[row.thread.id];
            const pinned = pins.pinned.includes(rowKey(row));
            return [
              row.past && !arranged[index - 1]?.past ? (
                <li key="past" className="mt-4 px-2.5 pb-1">
                  <h2 className="text-xs tracking-widest text-faint uppercase">Past chats</h2>
                </li>
              ) : null,
              <li key={`${row.thread.kind}:${row.thread.id}`}>
                <button
                  type="button"
                  // Hold for pin / remove.
                  onPointerDown={() => {
                    const timer = window.setTimeout(() => {
                      if (press.current) press.current.fired = true;
                      haptic("press");
                      setRowMenu(row);
                    }, 480);
                    press.current = { timer, fired: false };
                  }}
                  onPointerMove={(event) => {
                    if (press.current && (Math.abs(event.movementX) > 4 || Math.abs(event.movementY) > 4)) window.clearTimeout(press.current.timer);
                  }}
                  onPointerUp={() => press.current && window.clearTimeout(press.current.timer)}
                  onPointerCancel={() => press.current && window.clearTimeout(press.current.timer)}
                  onContextMenu={(event) => event.preventDefault()}
                  onClick={() => {
                    const held = press.current?.fired;
                    press.current = null;
                    if (!held) setOpen(row);
                  }}
                  className={
                    "flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors active:bg-elevated " +
                    (n ? "bg-surface shadow-sm" : "")
                  }
                >
                  <BoardAvatar row={row} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={"min-w-0 truncate text-[15px] " + (n ? "font-semibold" : "font-medium")}>{nickOf(meId, row.thread.kind, row.thread.id, row.title)}</span>
                      {row.thread.kind === "friend" && streaks[row.thread.id] ? <StreakChip streak={streaks[row.thread.id]} small /> : null}
                      <span className="flex-1" />
                      {pinned ? <Pin className="size-3.5 shrink-0 text-faint" aria-label="Pinned" /> : null}
                      {row.at ? <span className={"shrink-0 text-[11px] " + (n ? "text-accent" : "text-faint")}>{agoText(row.at)}</span> : null}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className={"min-w-0 flex-1 truncate text-[13px] " + (n ? "text-ink" : "text-muted")}>
                        {row.mine && row.preview ? <span className="text-faint">You: </span> : null}
                        {row.preview || (row.thread.kind === "group" ? "Trip chat" : "Say hi 👋")}
                      </span>
                      {n ? (
                        <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-ink">
                          {n > 99 ? "99+" : n}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>,
            ];
          })}
        </ul>
        {rows?.length ? <p className="mt-4 text-center text-xs text-faint">Hold a chat to pin it to the top or remove it.</p> : null}
      </div>
      {rowMenu ? (
        <Sheet label={nickOf(meId, rowMenu.thread.kind, rowMenu.thread.id, rowMenu.title)} onClose={() => setRowMenu(null)}>
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => {
                pins.togglePin(rowKey(rowMenu));
                setRowMenu(null);
              }}
              className="flex h-12 items-center gap-3 rounded-xl border border-line px-3 text-left active:bg-elevated"
            >
              {pins.pinned.includes(rowKey(rowMenu)) ? <PinOff className="size-5" /> : <Pin className="size-5" />}
              {pins.pinned.includes(rowKey(rowMenu)) ? "Unpin" : "Pin to the top"}
            </button>
            <button
              type="button"
              onClick={() => {
                pins.hide(rowKey(rowMenu));
                setRowMenu(null);
              }}
              className="flex h-12 items-center gap-3 rounded-xl border border-line px-3 text-left active:bg-elevated"
            >
              <Trash2 className="size-5" />
              Remove from your chats
            </button>
            <p className="px-1 text-xs text-faint">Removing only takes it off this list. It comes back when there's a new message, and nothing is deleted for them.</p>
          </div>
        </Sheet>
      ) : null}
    </div>,
    document.body,
  );
}

function dayOf(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function timeText(ms: number) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "Today 7:52 AM", "Yesterday 9:10 PM", "Mon, Nov 23 · 4:05 PM", or with the year if it's not this year. */
function stampText(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  const today = dayOf(now.getTime());
  const yesterday = dayOf(now.getTime() - 86400000);
  const time = timeText(ms);
  if (dayOf(ms) === today) return `Today ${time}`;
  if (dayOf(ms) === yesterday) return `Yesterday ${time}`;
  const date = d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
  return `${date} · ${time}`;
}

/** One action in the message menu: an icon, a label, a divider between rows. */
function TrailSheet({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (name: string, points: GhostPoint[], day: string | null) => void;
}) {
  const saved = useGhost((state) => state.saved);
  const live = useGhost((state) => state.live);
  const hours = useSettings((state) => state.ghostHours);
  const today = thinTrail(freshPoints(live, hours), 40);
  const day = (t: number) => new Date(t).toLocaleDateString("en-CA");
  return (
    <Sheet label="Share a trail" onClose={onClose}>
      <p className="text-xs text-muted">Start and end are hidden.</p>
      <ul className="mt-2">
        {today.length >= 2 ? (
          <li>
            <button type="button" onClick={() => onPick("Today's drive", today, day(today[0]?.t ?? Date.now()))} className="flex h-11 w-full items-center text-left text-sm">
              Today's drive
            </button>
          </li>
        ) : null}
        {saved.map((trail) => (
          <li key={trail.id}>
            <button type="button" onClick={() => onPick(trail.name, trail.points, day(trail.startedAt))} className="flex h-11 w-full items-center text-left text-sm">
              <span className="min-w-0 flex-1 truncate">{trail.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {!saved.length && today.length < 2 ? <p className="mt-2 text-sm text-muted">No saved trail, and today's drive is too short.</p> : null}
    </Sheet>
  );
}

function MenuRow({ icon, label, onClick, danger = false }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={"flex h-12 w-full items-center gap-3 border-b border-line px-3.5 text-left text-[15px] last:border-b-0 active:bg-elevated " + (danger ? "text-accent" : "")}
    >
      <span className={danger ? "text-accent" : "text-muted"}>{icon}</span>
      {label}
    </button>
  );
}

// How many messages the phone keeps of a chat (tests in development set a smaller number to reach past it).
function threadMax() {
  const test = import.meta.env.DEV && typeof window !== "undefined" ? Number((window as { __atlasThreadMax?: number }).__atlasThreadMax) : 0;
  return test > 0 ? test : THREAD_CACHE_MAX;
}
type MemoRowProps = {
  row: ChatMessage;
  prev: ChatMessage | undefined;
  next: ChatMessage | undefined;
  album: ChatMessage[] | null;
  lastMine: boolean;
  waiting: unknown;
  pending: boolean;
  swipe: unknown;
  flash: boolean;
  opening: boolean;
  look: unknown;
  textClass: string;
  group: boolean;
  /** Anything else the row shows that can change on its own (how much of a covered photo is scratched off). */
  extra?: unknown;
  /** Your glossary (its terms are marked in the words). */
  gloss?: unknown;
  render: () => ReactNode;
};
/**
 * One message in the chat, drawn again only when what it shows changes: itself, the messages either
 * side (they decide grouping and the day stamp), its album, sending state, a swipe or highlight on
 * it, or the chat's look. Its handlers read refs and setters, so an older drawing still acts right.
 */
const MemoRow = memo(
  function MemoRow({ render }: MemoRowProps) {
    return <>{render()}</>;
  },
  (a, b) =>
    a.row === b.row &&
    a.prev === b.prev &&
    a.next === b.next &&
    a.lastMine === b.lastMine &&
    a.waiting === b.waiting &&
    a.pending === b.pending &&
    a.swipe === b.swipe &&
    a.flash === b.flash &&
    a.opening === b.opening &&
    a.look === b.look &&
    a.textClass === b.textClass &&
    a.group === b.group &&
    a.extra === b.extra &&
    a.gloss === b.gloss &&
    (a.album === b.album || (!!a.album && !!b.album && a.album.length === b.album.length && a.album.every((r, i) => r === b.album![i]))),
);

/**
 * "Listening to Shake It Off by Taylor Swift on Spotify", small, beside a friend's name. Too long
 * to fit: it slides sideways to the end and back instead of being cut off.
 */
function NowPlayingLine({ listening }: { listening: Listening }) {
  const text = `Listening to ${listening.title}${listening.artist ? ` by ${listening.artist}` : ""}${listening.app ? ` on ${listening.app}` : ""}`;
  // Tap: the song in the app it's playing in (or a web search for one with no link).
  return (
    <a
      href={songLink(listening)}
      target="_blank"
      rel="noopener noreferrer"
      className="ml-2 flex min-w-0 flex-1 items-center gap-1 font-sans text-xs font-normal text-muted active:opacity-60"
      aria-label={`${text}. Open it${listening.app ? ` in ${listening.app}` : ""}`}
    >
      <Music className="size-3 shrink-0" aria-hidden />
      <Slide text={text} />
    </a>
  );
}

/** One line of text that slides to show the rest when it's wider than its room. */
function Slide({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const b = box.current;
      const i = inner.current;
      if (!b || !i) return;
      const d = i.scrollWidth - b.clientWidth;
      setOver(d > 2 ? d : 0);
    };
    measure();
    if (typeof ResizeObserver === "undefined" || !box.current) return;
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span ref={box} className="block min-w-0 flex-1 overflow-hidden whitespace-nowrap" aria-hidden>
      <span
        ref={inner}
        className={"inline-block" + (over ? " slide-text" : "")}
        // About 30 px a second, with a pause at each end.
        style={over ? ({ ["--slide" as string]: `-${over}px`, animationDuration: `${Math.max(5, over / 30 + 3)}s` } as CSSProperties) : undefined}
      >
        {text}
      </span>
    </span>
  );
}

/** Scrolled up less than this (a few texts' worth, in px): a new text brings you back down. Further: a "New message" button. */
const NEAR_BOTTOM = 420;
const sharpCache = new Map<string, string>();
// Whole pictures that came through but won't draw here: shown as the preview, not fetched again this visit.
const sharpFailed = new Set<string>();

/**
 * A photo in a chat bubble: the small preview straight away, then the full
 * photo (saved on the phone after the first time) once it's on screen, so
 * it isn't blurry.
 */
function ChatImage({ thread, meId, id, thumb, tile = false }: { thread: Thread; meId: string; id: string; thumb: string; tile?: boolean }) {
  const [sharp, setSharp] = useState<string | null>(() => sharpCache.get(id) ?? null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (sharp || !box.current || sharpFailed.has(id)) return;
    let dead = false;
    const load = async () => {
      const saved = await cachedPhoto(meId, id);
      const image = saved ?? (await getFile((link) => loadThreadPhoto({ data: { thread, id, link } }))
        .then(async (got) => (await import("@/lib/e2e-client")).chatFile(meId, thread, id, got))
        .catch(() => null));
      if (!image || dead) return;
      sharpCache.set(id, image);
      if (!saved) void cachePhoto(meId, id, image);
      setSharp(image);
    };
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        seen.disconnect();
        void load();
      }
    }, { rootMargin: "300px" });
    seen.observe(box.current);
    return () => {
      dead = true;
      seen.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // The whole picture won't draw (a kind this phone can't show, or a copy that got cut short): go back to
  // the preview rather than an empty sliver, and don't keep the bad copy. Neither draws: the placeholder.
  const [broken, setBroken] = useState(false);
  const bad = () => {
    if (sharp) {
      sharpCache.delete(id);
      void forgetPhoto(meId, id);
      setSharp(null);
      sharpFailed.add(id);
    } else setBroken(true);
  };
  const src = sharp ?? (broken ? "" : thumb);
  // At the picture's own shape: as wide as the bubble allows (232 px) unless that would make it taller
  // than 320 px, then narrower, and the bubble narrows with it (no bars either side of a tall photo).
  // The shape is known from the preview (the whole picture's the same) and remembered, so nothing
  // moves when it's drawn again. No preview: a placeholder the size of a photo.
  const [shape, setShape] = useState<number | null>(() => photoShape.get(id) ?? null);
  const width = shape ? `min(14.5rem, ${(20 * shape).toFixed(3)}rem)` : "14.5rem";
  return (
    <span ref={box} className={tile ? "block size-full" : "mx-auto block max-w-full"} style={tile ? undefined : { width }}>
      {src ? (
        <img
          src={src}
          alt=""
          onError={bad}
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (!w || !h) return;
            photoShape.set(id, w / h);
            setShape(w / h);
          }}
          className={tile ? "size-full object-cover" : "block h-auto max-h-80 w-full rounded-md object-contain"}
        />
      ) : (
        <span className={(tile ? "size-full" : "aspect-[4/3] w-full rounded-md") + " block animate-pulse bg-elevated"} />
      )}
    </span>
  );
}

/** How long after it was sent a board has to change to come down to the bottom (moves right after sending: it is there already). */
const BUMP_AFTER_MS = 5_000;
const bumpedCopies = new Map<string, ChatMessage>();
const viewAll = (history: ChatMessage[] | null, rows: ChatMessage[] | null) => history ?? rows ?? [];

/**
 * The chat as shown, with each board that's changed since it was last sent (a move, a tick, an edit)
 * moved to when it changed, as if sent again then: its newest message only, the older ones stay.
 * The moved one is a copy dated by the change (the same copy each time, so it isn't redrawn).
 */
/**
 * A letter to you that has arrived (capsules.ts, k "letter") moves to the bottom of the chat the first
 * time you have the chat open after it's ready, and stays there. Where it went is kept on this phone
 * ("letter-placed"). Letters you'd already opened before this, or that arrived over a month ago, stay put.
 */
const LETTER_PLACED = "letter-placed";
const LETTER_BACK_MS = 30 * 24 * 60 * 60 * 1000;
const letterCopies = new Map<string, ChatMessage>();
function letterTag(body: string): { id: string; u: number } | null {
  const at = body.lastIndexOf("\ncapsule:{");
  if (at < 0) return null;
  try {
    const tag = JSON.parse(body.slice(at + "\ncapsule:".length)) as { id?: unknown; k?: unknown; u?: unknown };
    return tag.k === "letter" && typeof tag.id === "string" && typeof tag.u === "number" ? { id: tag.id, u: tag.u } : null;
  } catch {
    return null;
  }
}
function withLettersMoved(shown: ChatMessage[] | null, all: ChatMessage[], meId: string): ChatMessage[] | null {
  if (!shown?.length || typeof localStorage === "undefined") return shown;
  const now = Date.now();
  let placed: Record<string, number> = {};
  let opened: Record<string, unknown> = {};
  try {
    placed = JSON.parse(localStorage.getItem(LETTER_PLACED) || "{}") as Record<string, number>;
    opened = JSON.parse(localStorage.getItem("atlas-capsules") || "{}") as Record<string, unknown>;
  } catch {
    return shown;
  }
  let changed = false;
  const moved: ChatMessage[] = [];
  for (const r of all) {
    if (r.fromId === meId || r.kind !== "text") continue;
    const tag = letterTag(r.body);
    if (!tag || tag.u > now) continue;
    let at = placed[tag.id];
    if (at == null) {
      if (opened[tag.id] || now - tag.u > LETTER_BACK_MS) continue;
      at = Math.max(now, r.at);
      placed[tag.id] = at;
      changed = true;
    }
    if (at <= r.at) continue;
    const key = `${r.id}|${at}`;
    let copy = letterCopies.get(key);
    if (!copy || copy.body !== r.body) {
      copy = { ...r, at };
      letterCopies.set(key, copy);
      if (letterCopies.size > 200) letterCopies.delete(letterCopies.keys().next().value!);
    }
    moved.push(copy);
  }
  if (changed) {
    try {
      const ids = Object.keys(placed);
      if (ids.length > 300) for (const old of ids.sort((a, b) => placed[a]! - placed[b]!).slice(0, ids.length - 300)) delete placed[old];
      localStorage.setItem(LETTER_PLACED, JSON.stringify(placed));
    } catch {
      /* storage full: it moves again next time */
    }
  }
  if (!moved.length) return shown;
  const ids = new Set(moved.map((r) => r.id));
  const out = shown.filter((r) => !ids.has(r.id));
  const from = shown[0]!.at;
  for (const m of moved.sort((a, b) => a.at - b.at)) {
    if (m.at < from) continue;
    let i = out.length;
    while (i > 0 && out[i - 1]!.at > m.at) i--;
    out.splice(i, 0, m);
  }
  return out;
}

function withBoardsBumped(shown: ChatMessage[] | null, all: ChatMessage[]): ChatMessage[] | null {
  if (!shown?.length) return shown;
  const latest = new Map<string, ChatMessage>();
  for (const r of all) if (r.kind === "board" && r.board) latest.set(r.board.id, r);
  const from = shown[0]!.at;
  const moved: ChatMessage[] = [];
  for (const r of latest.values()) {
    const changed = r.board?.updatedAt ?? 0;
    if (changed > r.at + BUMP_AFTER_MS && changed >= from) {
      const key = `${r.id}|${changed}`;
      let copy = bumpedCopies.get(key);
      if (!copy || copy.board !== r.board) {
        copy = { ...r, at: changed };
        bumpedCopies.set(key, copy);
        if (bumpedCopies.size > 200) bumpedCopies.delete(bumpedCopies.keys().next().value!);
      }
      moved.push(copy);
    }
  }
  if (!moved.length) return shown;
  const ids = new Set(moved.map((r) => r.id));
  const out = shown.filter((r) => !ids.has(r.id));
  for (const m of moved.sort((a, b) => a.at - b.at)) {
    let i = out.length;
    while (i > 0 && out[i - 1]!.at > m.at) i--;
    out.splice(i, 0, m);
  }
  return out;
}

/** Each photo's shape (width ÷ height), once seen: drawn at it straight away the next time. */
const photoShape = new Map<string, number>();

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** A steady color per person, so the same friend always looks the same. */
function tint(key: string) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 42%)`;
}

function Face({ photo, name, className }: { photo?: string; name: string; className: string }) {
  if (photo) return <img src={photo} alt="" className={"rounded-full object-cover " + className} />;
  return (
    <span className={"grid place-items-center rounded-full font-semibold text-white " + className} style={{ background: tint(name) }}>
      {initials(name)}
    </span>
  );
}

/** The friend's picture, or a little stack of faces for a trip chat. */
function BoardAvatar({ row }: { row: BoardItem }) {
  const photos = row.photos ?? [];
  if (row.thread.kind !== "group") return <Face photo={photos[0]} name={row.title} className="size-12 shrink-0 text-base" />;
  if (photos.length < 2) {
    return (
      <span className="relative size-12 shrink-0" aria-hidden>
        <span className="grid size-12 place-items-center rounded-full text-white" style={{ background: tint(row.title) }}>
          <Users className="size-5" />
        </span>
        {row.members ? (
          <span className="absolute -right-1 -bottom-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-elevated px-1 text-[9px] text-muted ring-2 ring-bg">
            {row.members}
          </span>
        ) : null}
      </span>
    );
  }
  return (
    <span className="relative size-12 shrink-0" aria-hidden>
      <Face photo={photos[0]} name={row.title} className="absolute top-0 left-0 size-8 text-xs ring-2 ring-bg" />
      <Face photo={photos[1]} name={`${row.title} 2`} className="absolute right-0 bottom-0 size-8 text-xs ring-2 ring-bg" />
      {row.members && row.members > 2 ? (
        <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-elevated px-1 text-[9px] text-muted ring-2 ring-bg">
          {row.members}
        </span>
      ) : null}
    </span>
  );
}

/** "now", "5m", "3h", "Tue", "Nov 2" — the short times a chat list uses. */
function agoText(ms: number) {
  const gap = Date.now() - ms;
  if (gap < 60000) return "now";
  if (gap < 3600000) return `${Math.floor(gap / 60000)}m`;
  if (dayOf(ms) === dayOf(Date.now())) return timeText(ms);
  if (dayOf(ms) === dayOf(Date.now() - 86400000)) return "Yesterday";
  if (gap < 6 * 86400000) return new Date(ms).toLocaleDateString(undefined, { weekday: "short" });
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(ms).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}

/** "Where am I?": pick a state to guess; then the spot, and everyone's guesses. */
function WhereCard({ where, mine, from, onGuess, onOpen }: { where: ChatWhere; mine: boolean; from: string; onGuess: (state: string) => Promise<void>; onOpen?: (lat: number, lon: number, label?: string) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const spot = where.spot;
  return (
    <div className="w-60 max-w-full py-1">
      <span className="flex items-center gap-1.5 text-xs tracking-widest text-faint uppercase">
        <HelpCircle className="size-3.5" aria-hidden="true" />
        {mine ? "Your spot · they guess" : `Where's ${from}?`}
      </span>
      {!spot ? (
        <>
          <p className="mt-1 text-sm text-muted">Pick the state you think they're in.</p>
          <div className="mt-2">
            <StateTiles onTap={setPick} look={(abbr) => ({ on: abbr === pick })} />
          </div>
          <button
            type="button"
            disabled={!pick || busy}
            onClick={() => {
              if (!pick) return;
              setBusy(true);
              void onGuess(pick).finally(() => setBusy(false));
            }}
            className="mt-2 h-10 w-full rounded-lg bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint"
          >
            {busy ? "Guessing…" : pick ? `Guess ${TILE_NAMES[pick] ?? pick}` : "Pick a state"}
          </button>
        </>
      ) : (
        <>
          {where.mine ? <p className="mt-1 font-serif text-2xl leading-tight">{where.mine.miles === 0 ? "Right state!" : `${where.mine.miles.toLocaleString()} miles off`}</p> : null}
          <button type="button" onClick={() => onOpen?.(spot.lat, spot.lon, spot.label)} className="mt-1 block text-left">
            <span className="block font-serif text-lg leading-tight">{spot.label}</span>
            <span className="block text-xs text-muted">{TILE_NAMES[spot.state] ?? spot.state}{onOpen ? " · on the map" : ""}</span>
          </button>
          {where.guesses.length ? (
            <ul className="mt-2 grid gap-0.5 text-sm">
              {where.guesses.map((g, i) => (
                <li key={`${g.name}${i}`} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{g.name}</span>
                  <span className="text-xs text-faint">{g.state}</span>
                  <span className="tabular-nums">{g.miles === 0 ? "Right" : `${g.miles.toLocaleString()} mi`}</span>
                </li>
              ))}
            </ul>
          ) : mine ? (
            <p className="mt-2 text-xs text-faint">No guesses yet.</p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** A poll in a chat: each choice is a bar that fills with the votes; tap to vote, tap again to take it back. */
function PollCard({ poll, mine, pending, onVote }: { poll: ChatPoll; mine: boolean; pending: boolean; onVote: (choice: number) => void }) {
  const total = poll.votes.reduce((sum, n) => sum + n, 0);
  const top = Math.max(0, ...poll.votes);
  return (
    <div className="min-w-56 py-1">
      <span className="flex items-center gap-1.5 text-[11px] tracking-[0.14em] text-faint uppercase">
        <Vote className="size-3.5" />
        {mine ? "Your poll" : "Poll"}
      </span>
      <p className="mt-0.5 font-serif text-lg leading-tight">{poll.q}</p>
      <div className="mt-2 grid gap-1.5">
        {poll.options.map((option, index) => {
          const n = poll.votes[index] ?? 0;
          const share = total ? n / total : 0;
          const picked = poll.mine === index;
          const leading = total > 0 && n === top;
          return (
            <button
              key={option}
              type="button"
              disabled={pending}
              aria-pressed={picked}
              onClick={() => onVote(index)}
              className={"relative overflow-hidden rounded-lg border text-left " + (picked ? "border-ink" : "border-line")}
            >
              <span className="absolute inset-y-0 left-0 rounded-r-md bg-ink/10 transition-[width] duration-300" style={{ width: `${Math.round(share * 100)}%` }} aria-hidden="true" />
              <span className="relative flex min-h-10 items-center gap-2 px-3 py-1.5">
                <span className={"grid size-5 shrink-0 place-items-center rounded-full border " + (picked ? "border-ink bg-ink text-bg" : "border-line")}>
                  {picked ? <Check className="size-3" strokeWidth={3} /> : null}
                </span>
                <span className={"min-w-0 flex-1 text-sm " + (leading ? "font-medium" : "")}>{option}</span>
                {total ? <span className="shrink-0 text-xs text-muted tabular-nums">{n}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-faint">
        {total ? `${total} ${total === 1 ? "vote" : "votes"}` : "No votes yet. Tap one."}
        {total && poll.voters.some((names) => names.length) ? ` · ${poll.options.map((option, i) => (poll.voters[i]?.length ? `${option}: ${poll.voters[i].join(", ")}` : "")).filter(Boolean).join(" · ")}` : ""}
      </p>
    </div>
  );
}

/** Ask a question with 2–6 choices. */
function PollMaker({ onSend }: { onSend: (q: string, options: string[]) => void }) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const ideas = [
    ["Where are we eating?", ["Diner", "Tacos", "BBQ"]],
    ["Stop for the night?", ["Keep driving", "Next town", "Here"]],
    ["Scenic route or fast?", ["Scenic", "Fast"]],
  ] as const;
  const filled = options.map((option) => option.trim()).filter(Boolean);
  return (
    <div>
      <input autoFocus value={q} onChange={(event) => setQ(event.target.value.slice(0, 140))} placeholder="Ask something" className="h-12 w-full rounded-lg border border-line bg-bg px-3 font-serif text-lg outline-none placeholder:text-faint" />
      {!q && filled.length === 0 ? (
        <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
          {ideas.map(([question, choices]) => (
            <button
              key={question}
              type="button"
              onClick={() => {
                setQ(question);
                setOptions([...choices]);
              }}
              className="h-9 shrink-0 rounded-full border border-line px-3 text-sm text-muted active:bg-elevated"
            >
              {question}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-3 grid gap-2">
        {options.map((option, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              value={option}
              onChange={(event) => setOptions((cur) => cur.map((row, i) => (i === index ? event.target.value.slice(0, 60) : row)))}
              placeholder={`Choice ${index + 1}`}
              className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base outline-none placeholder:text-faint"
            />
            {options.length > 2 ? (
              <button type="button" aria-label={`Remove choice ${index + 1}`} onClick={() => setOptions((cur) => cur.filter((_, i) => i !== index))} className="grid size-11 shrink-0 place-items-center text-faint">
                <X className="size-4" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {options.length < 6 ? (
        <button type="button" onClick={() => setOptions((cur) => [...cur, ""])} className="mt-2 flex h-10 items-center gap-1 px-1 text-sm text-muted">
          <Plus className="size-4" />
          Add a choice
        </button>
      ) : null}
      <button
        type="button"
        disabled={!q.trim() || filled.length < 2}
        onClick={() => onSend(q.trim(), filled)}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint"
      >
        <Send className="size-4" />
        Send poll
      </button>
    </div>
  );
}

/** "🔥 12": days in a row you've both sent something. An hourglass when it's about to run out. */
function StreakChip({ streak, small = false, onClick }: { streak: Streak; small?: boolean; onClick?: () => void }) {
  const hurry = streak.endsAt != null && streak.endsAt - Date.now() < STREAK_HURRY_MS;
  const inner = (
    <>
      <span aria-hidden="true">{streak.days === 100 ? "💯" : "🔥"}</span>
      <span className="tabular-nums">{streak.days}</span>
      {hurry ? <span aria-hidden="true">⏳</span> : null}
    </>
  );
  const label = `${streak.days}-day streak${hurry ? ", ends soon" : ""}`;
  const look = "inline-flex shrink-0 items-center gap-0.5 rounded-full font-sans font-semibold text-ink " + (small ? "text-xs" : "bg-elevated px-2 py-0.5 text-sm");
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={label} className={look + " active:scale-95"}>
      {inner}
    </button>
  ) : (
    <span aria-label={label} className={look}>
      {inner}
    </span>
  );
}

const STREAK_GOALS = [3, 7, 14, 30, 50, 100, 150, 200, 365, 500, 1000];

function StreakSheet({ streak, name, onClose }: { streak: Streak; name: string; onClose: () => void }) {
  const first = name.split(" ")[0] || name;
  const left = streak.endsAt != null ? Math.max(0, streak.endsAt - Date.now()) : null;
  const hours = left != null ? Math.floor(left / 3_600_000) : 0;
  const minutes = left != null ? Math.floor((left % 3_600_000) / 60_000) : 0;
  const next = STREAK_GOALS.find((goal) => goal > streak.days);
  const waiting = !streak.today.me && !streak.today.them ? "you both" : !streak.today.me ? "you" : !streak.today.them ? first : null;
  return (
    <Sheet label="Streak" onClose={onClose}>
      <div className="flex flex-col items-center pt-1 pb-2 text-center">
        <span className="streak-flame text-6xl leading-none">{streak.days === 100 ? "💯" : "🔥"}</span>
        <p className="mt-2 font-serif text-3xl leading-tight">{streak.days} days</p>
        <p className="mt-1 text-sm text-muted">
          You and {first} have both sent something {streak.days} days in a row.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["You", streak.today.me],
            [first, streak.today.them],
          ] as const
        ).map(([who, done]) => (
          <div key={who} className={"rounded-xl border p-3 text-center " + (done ? "border-ink bg-elevated" : "border-line")}>
            <p className="truncate text-xs tracking-widest text-faint uppercase">{who} today</p>
            <p className="mt-1 text-lg">{done ? "✓ Sent" : "Not yet"}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-sm text-muted">
        {waiting && left != null
          ? `Waiting on ${waiting}. Send something in the next ${hours ? `${hours} h ` : ""}${minutes} min to keep it going${left < STREAK_HURRY_MS ? " ⏳" : ""}.`
          : "Today counts. Come back tomorrow to keep it going."}
        {next ? ` Next up: 🔥 ${next}.` : ""}
      </p>
    </Sheet>
  );
}

/** Photos picked to send together (an album): small previews, each can be taken out. */
function AlbumPicks({ files, onDrop }: { files: File[]; onDrop: (index: number) => void }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const made = files.map((f) => URL.createObjectURL(f));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  return (
    <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Photos to send">
      {urls.map((u, i) => (
        <span key={u} className="relative shrink-0">
          <img src={u} alt="" className="size-16 rounded-lg object-cover" />
          <button type="button" aria-label="Take this one out" onClick={() => onDrop(i)} className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-ink text-xs text-bg">
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

/**
 * What shows while you hold the mic: a pulsing red dot and the time (up to 0:30), your voice as a
 * moving waveform, and "slide to cancel" (which fades as you slide). It also sets --voice-level on the
 * composer so the mic's rings pulse with how loud you are.
 */
function RecordingBar({ stream, startedAt, slide, levelOn }: { stream: MediaStream | null; startedAt: number; slide: number; levelOn: { current: HTMLElement | null } }) {
  const [now, setNow] = useState(() => Date.now());
  const [levels, setLevels] = useState<number[]>(() => Array(36).fill(0.08));
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!stream) return;
    let ctx: AudioContext | null = null;
    let raf = 0;
    try {
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      let last = 0;
      const tick = (ms: number) => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const level = Math.min(1, Math.sqrt(sum / buf.length) * 4.5);
        levelOn.current?.style.setProperty("--voice-level", level.toFixed(3));
        if (ms - last > 70) {
          last = ms;
          setLevels((l) => [...l.slice(1), Math.max(0.08, level)]);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } catch {
      /* no live level on this phone: the bar still shows the time */
    }
    return () => {
      cancelAnimationFrame(raf);
      void ctx?.close().catch(() => {});
      levelOn.current?.style.removeProperty("--voice-level");
    };
  }, [stream, levelOn]);
  const secs = Math.min(30, Math.max(0, Math.floor((now - startedAt) / 1000)));
  const fade = Math.max(0, 1 + slide / 110);
  return (
    <div role="status" aria-label={`Recording a voice note, ${secs} seconds`} className="voice-bar absolute inset-y-1.5 right-14 left-1.5 z-10 flex items-center gap-2.5 rounded-[20px] bg-surface pr-3 pl-3.5" style={{ boxShadow: "inset 0 0 0 1px rgba(224,69,58,.35)" }}>
      <span aria-hidden className="voice-dot size-2.5 shrink-0 rounded-full bg-[#e0453a]" />
      <span className="w-9 shrink-0 text-[14px] font-semibold tabular-nums text-ink">
        {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
      </span>
      <span aria-hidden className="flex h-7 min-w-0 flex-1 items-center gap-[2px] overflow-hidden" style={{ opacity: 0.35 + fade * 0.65 }}>
        {levels.map((l, i) => (
          <span key={i} className="w-[3px] shrink-0 rounded-full bg-[#e0453a]" style={{ height: `${Math.round(10 + l * 90)}%`, opacity: 0.45 + (i / levels.length) * 0.55 }} />
        ))}
      </span>
      <span className="shrink-0 text-[12.5px] text-muted" style={{ opacity: fade }}>
        ‹ Slide to cancel
      </span>
      {/* How much of the 30 seconds is used, along the bottom. */}
      <span aria-hidden className="absolute right-4 bottom-0.5 left-4 h-[2px] overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-[#e0453a]" style={{ width: `${Math.min(100, ((now - startedAt) / 30_000) * 100)}%` }} />
      </span>
    </div>
  );
}
