/**
 * Boards: make a to-do, a packing list, or a trip plan, and send it to a
 * friend. They check things off, or change the list, if you let them.
 *
 * Each kind has its own look: a to-do keeps what's left on top and folds
 * away what's done, a packing list has quick-add suggestions and an "unpack
 * all" for the next trip, and a trip plan is a numbered route with dates.
 * Changes are merged on the server (src/lib/boards.ts mergeDoc), so two
 * people can work on one board without undoing each other.
 */
import { useKeyboardArea } from "@/lib/keyboard-area";
import { FinderBoard } from "@/components/board-finder";
import { ExploreBoard } from "@/components/board-explore";
import { LyricsBoard } from "@/components/board-lyrics";
import { CollectBoard } from "@/components/board-collect";
import { EveryBoard } from "@/components/board-every";
import { AlongBoard } from "@/components/board-along";
import { TripIdeas } from "@/components/trip-ideas";
import { ReachBoard } from "@/components/board-reach";
import { TodayBoard } from "@/components/board-today";
import { DateField } from "@/components/date-field";
import { GAME_KINDS, isGameKind } from "@/lib/game-rules";
import { GameBoard } from "@/components/chat-games";
import { Picker } from "@/components/picker";
import { ScreenHeader } from "@/components/screen-header";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, Gauge, Pin, PinOff, Plus, Search, Send, Trash2, Users, X } from "lucide-react";
import {
  BOARD_CATEGORIES,
  BOARD_KINDS,
  PLAYER_KINDS,
  createBoard,
  deleteBoard, removeFromBoard,
  setBoardArchived,
  setBoardPinned,
  dropIfUntouched,
  listBoards,
  openBoard,
  saveBoard,
  sendBoardTo,
  carOdometer,
  drivingCar,
  jobCar,
  withDriver,
  type BoardCar,
  type BoardDoc,
  type BoardInfo,
  type BoardItem,
  type BoardKind,
  type BoardMeta,
  type BoardOpen,
} from "@/lib/boards";
import { BestOfBoard, BudgetBoard, FuelBoard, JournalBoard, type BoardApi } from "@/components/board-kinds";
import { AlphaGame, BingoGame, ChainsGame, CowsGame, GuessGame, PlatesGame, QuizBoard } from "@/components/board-games";
import { SquaresBoard } from "@/components/city-squares";
import { setSquaresOnMap, useSquaresOnMap } from "@/lib/squares-map";
import { refreshSquareGames } from "@/lib/squares-tracker";
import { loadMeta } from "@/lib/atlas-model";
import { readDeviceLocation } from "@/lib/nearby";
import { stateAtPoint } from "@/lib/next-county";
import { listFriends, type FriendRow } from "@/lib/friends";
import { Bar, BoardKindIcon, Label } from "@/components/board-ui";
import { agoText, dayCount, dayLabel, itemId, KIND_LOOK, money, parseMoney, progressWords, todayDay } from "@/lib/board-look";
import type { Thread } from "@/lib/messages";
import { useBackClose } from "@/lib/sheet-back";

/** Quick-add ideas for the plain lists. */
const IDEAS: Partial<Record<BoardKind, string[]>> = {
  pack: ["Phone charger", "Car charger", "Toothbrush", "Jacket", "Snacks", "Water bottle", "Sunglasses", "Wallet & ID", "Meds", "Pillow", "Socks", "Swimsuit", "Headphones", "Rain gear", "First aid kit"],
  meals: ["Coffee", "Eggs", "Bacon", "Hot dogs & buns", "Burgers", "S'mores", "Foil-packet dinners", "Chili", "Pancake mix", "Tortillas", "Cooler ice", "Paper towels", "Lighter", "Trash bags", "Dish soap"],
  check: ["Tire pressure", "Spare tire", "Oil level", "Coolant", "Wiper fluid", "Headlights & signals", "Brake lights", "Wipers", "Registration & insurance", "Jumper cables", "Phone mount & cable", "Emergency kit", "Fill the tank", "Offline maps"],
  postcards: ["Mom", "Dad", "Grandma", "Grandpa", "Best friend", "Work"],
};

/** Boards with their own screen (no plain list, no progress bar). */
const OWN_SCREEN = new Set<BoardKind>(["finder", "explore", "lyrics", "collect", "every", "along", "reach", "today", "budget", "fuel", "journal", "bestof", "plates", "bingo", "alpha", "cows", "chains", "guess", "county", "trivia", "squares", ...GAME_KINDS]);

/** Which state you're in now, for the state line guess. */
async function stateHere() {
  const [fix, meta] = await Promise.all([readDeviceLocation(), loadMeta()]);
  return stateAtPoint(fix.lat, fix.lon, meta.states);
}

export function BoardsPage({
  focusId = null,
  thread = null,
  tabbed = false,
  bump,
  onClose,
  onSent,
  category: startCategory = "all",
}: {
  /** Open on this category ("games" from a chat's Game button). */
  category?: string;
  /** Open this board straight away (from a chat card). */
  focusId?: string | null;
  /** When set, Send puts the board in this chat instead of picking a friend. */
  thread?: Thread | null;
  /** Opened from the tab bar: stop above it, so it stays in view. */
  tabbed?: boolean;
  /** Drawn over the bottom edge when tabbed: the tab bar's camera button (the screen would cover its top). */
  bump?: React.ReactNode;
  onClose: () => void;
  onSent?: () => void;
}) {
  const [rows, setRows] = useState<BoardInfo[] | null>(null);
  const keys = useKeyboardArea();
  const [open, setOpen] = useState<BoardOpen | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function refresh() {
    return listBoards()
      .then(setRows)
      .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't open boards."));
  }

  // From a chat, back returns to that chat. From the boards list, back returns
  // to the list. The swipe and the chevron use the same step.
  // A board made here this time: leaving it with nothing done drops it again (looking at a kind
  // of board shouldn't keep one).
  const madeHere = useRef<string | null>(null);
  function leaveMade() {
    const id = madeHere.current;
    madeHere.current = null;
    if (!id) return Promise.resolve(false);
    return dropIfUntouched({ data: { id } })
      .then((res) => res.dropped)
      .catch(() => false);
  }
  useEffect(
    () => () => {
      void leaveMade();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function back() {
    // Picking boards: back stops picking first.
    if (picked && !open) {
      setPicked(null);
      setConfirmDelete(false);
      return;
    }
    if (open && !focusId) {
      setOpen(null);
      setNote(null);
      void leaveMade().then(() => refresh());
    } else {
      void leaveMade();
      onClose();
    }
  }
  useBackClose(back);

  function show(id: string) {
    setNote(null);
    if (madeHere.current && madeHere.current !== id) void leaveMade();
    return openBoard({ data: { id } })
      .then(setOpen)
      .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't open that board."));
  }

  useEffect(() => {
    void refresh();
    if (focusId) void show(focusId);
  }, [focusId]);

  async function make(kind: BoardKind) {
    setBusy(true);
    setNote(null);
    try {
      const made = await createBoard({ data: { kind } });
      if (made.kind === kind && thread && isGameKind(kind)) {
        // A game from a chat goes straight into it, to be played there.
        await sendBoardTo({ data: { id: made.id, thread, role: "check" } });
        onSent?.();
        onClose();
        return;
      }
      if (made.kind !== kind) {
        // An older server that doesn't know this kind yet (the app updated first) made something else: undo it.
        await deleteBoard({ data: { id: made.id } }).catch(() => undefined);
        setNote(`${BOARD_KINDS.find((k) => k.id === kind)?.name ?? "That board"} needs the latest version of the app's server. Publish the update, then try again.`);
        return;
      }
      madeHere.current = made.id;
      setOpen(made);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't make that.");
    } finally {
      setBusy(false);
    }
  }

  const [category, setCategory] = useState<string>(startCategory);
  const inCategory = (row: BoardInfo) => category === "all" || !!BOARD_KINDS.find((kind) => kind.id === row.kind)?.cats.includes(category as never);
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSortState] = useState<BoardSort>(() => {
    try {
      const saved = localStorage.getItem("atlas-board-sort");
      return saved === "name" || saved === "kind" ? saved : "recent";
    } catch {
      return "recent";
    }
  });
  const setSort = (next: BoardSort) => {
    setSortState(next);
    try {
      localStorage.setItem("atlas-board-sort", next);
    } catch {
      /* not kept */
    }
  };
  // Starting a board: open when there are none yet, a button otherwise.
  const [starting, setStarting] = useState(false);
  const matches = (row: BoardInfo) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return row.title.toLowerCase().includes(q) || (KIND_LOOK[row.kind]?.label ?? "").toLowerCase().includes(q) || (row.summary ?? "").toLowerCase().includes(q);
  };
  const sorted = (list: BoardInfo[]) =>
    [...list].sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title)
        : sort === "kind"
          ? (KIND_LOOK[a.kind]?.label ?? "").localeCompare(KIND_LOOK[b.kind]?.label ?? "") || b.updatedAt - a.updatedAt
          : b.updatedAt - a.updatedAt,
    );
  const live = sorted((rows ?? []).filter((row) => !row.archived && matches(row)));
  const pinned = live.filter((row) => row.pinned);
  const mine = live.filter((row) => row.role === "owner" && !row.pinned);
  const shared = live.filter((row) => row.role !== "owner" && !row.pinned);
  const archived = sorted((rows ?? []).filter((row) => row.archived && matches(row)));
  const openArchived = open ? Boolean(rows?.find((row) => row.id === open.id)?.archived) : false;
  const openPinned = open ? Boolean(rows?.find((row) => row.id === open.id)?.pinned) : false;

  // Picking boards (a long press on one): archive or delete several at once.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const togglePick = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next.size ? next : null;
    });
  const pickedRows = (rows ?? []).filter((row) => picked?.has(row.id));
  const pickedAllArchived = pickedRows.length > 0 && pickedRows.every((row) => row.archived);
  const pickedMine = pickedRows.filter((row) => row.role === "owner");
  async function archivePicked() {
    const on = !pickedAllArchived;
    const ids = pickedRows.map((row) => row.id);
    setPicked(null);
    setRows((now) => now?.map((row) => (ids.includes(row.id) ? { ...row, archived: on } : row)) ?? now);
    const res = await Promise.allSettled(ids.map((id) => setBoardArchived({ data: { id, on } })));
    const failed = res.filter((r) => r.status === "rejected").length;
    if (failed) void refresh();
    const n = ids.length - failed;
    setNote(failed ? `${n} of ${ids.length} ${on ? "archived" : "brought back"}; try the rest again.` : on ? `Archived ${n} ${n === 1 ? "board" : "boards"}. Find ${n === 1 ? "it" : "them"} under Archived at the bottom.` : `${n} ${n === 1 ? "board" : "boards"} back in your boards.`);
  }
  async function deletePicked() {
    const ids = pickedMine.map((row) => row.id);
    const skipped = pickedRows.length - ids.length;
    setConfirmDelete(false);
    setPicked(null);
    setRows((now) => now?.filter((row) => !ids.includes(row.id)) ?? now);
    const res = await Promise.allSettled(ids.map((id) => deleteBoard({ data: { id } })));
    const failed = res.filter((r) => r.status === "rejected").length;
    if (failed) void refresh();
    const n = ids.length - failed;
    setNote(
      `Deleted ${n} ${n === 1 ? "board" : "boards"}.` +
        (failed ? ` ${failed} didn't go: try again.` : "") +
        (skipped ? ` ${skipped} shared with you ${skipped === 1 ? "wasn't" : "weren't"} deleted (only whoever made a board can); archive ${skipped === 1 ? "it" : "them"} instead.` : ""),
    );
  }

  /** Put a board away (just for you) or bring it back; the list updates straight away. */
  async function archive(id: string, on: boolean) {
    setRows((now) => now?.map((row) => (row.id === id ? { ...row, archived: on } : row)) ?? now);
    try {
      await setBoardArchived({ data: { id, on } });
      setNote(on ? "Archived. Find it under Archived at the bottom of Boards." : "Back in your boards.");
    } catch (err) {
      setRows((now) => now?.map((row) => (row.id === id ? { ...row, archived: !on } : row)) ?? now);
      setNote(err instanceof Error ? err.message : "Couldn't do that.");
    }
  }

  /** Pin a board to the top of your list (just for you), or unpin it. */
  async function pin(ids: string[], on: boolean) {
    setRows((now) => now?.map((row) => (ids.includes(row.id) ? { ...row, pinned: on } : row)) ?? now);
    const res = await Promise.allSettled(ids.map((id) => setBoardPinned({ data: { id, on } })));
    if (res.some((r) => r.status === "rejected")) {
      setNote("Couldn't pin that. Try again.");
      void refresh();
    } else setNote(on ? (ids.length === 1 ? "Pinned to the top." : `Pinned ${ids.length} boards to the top.`) : "Unpinned.");
  }
  const pickedAllPinned = pickedRows.length > 0 && pickedRows.every((row) => row.pinned);

  return createPortal(
    <div
      role="dialog"
      aria-label="Boards"
      className={(tabbed && !keys.up ? "tab-screen " : "") + "screen-top fixed inset-0 z-50 flex flex-col bg-bg"}
      // The keyboard's up: just the space above it, over the tab bar.
      style={keys.up ? { top: keys.top, height: keys.height, bottom: "auto" } : undefined}
    >
      {tabbed && !keys.up ? bump : null}
      <ScreenHeader
        title="Boards"
        onBack={back}
        right={
          open ? (
            <span className="flex items-center">
            {rows?.some((row) => row.id === open.id) ? (
              <button
                type="button"
                aria-label={openPinned ? "Unpin this board" : "Pin this board"}
                onClick={() => void pin([open.id], !openPinned)}
                className="grid size-10 place-items-center rounded-full text-muted active:bg-elevated"
              >
                {openPinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              </button>
            ) : null}
            <button
              type="button"
              aria-label={openArchived ? "Unarchive this board" : "Archive this board"}
              onClick={() => {
                const id = open.id;
                void archive(id, !openArchived).then(() => {
                  // Archived: back to the list (unless it was opened from a chat).
                  if (!openArchived && !focusId) {
                    setOpen(null);
                  }
                });
              }}
              className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm text-muted active:bg-elevated"
            >
              {openArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              {openArchived ? "Unarchive" : "Archive"}
            </button>
            </span>
          ) : null
        }
      />
      {note ? <p className="shrink-0 border-b border-line px-4 py-2 text-sm text-muted">{note}</p> : null}
      {picked && !open ? (
        <div role="toolbar" aria-label="Picked boards" className="shrink-0 border-b border-line bg-surface px-3 py-2">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm">
                Delete {pickedMine.length} {pickedMine.length === 1 ? "board" : "boards"} for everyone? This can't be undone.
              </p>
              <button type="button" onClick={() => setConfirmDelete(false)} className="h-9 rounded-full border border-line px-3 text-sm">
                Keep
              </button>
              <button type="button" onClick={() => void deletePicked()} className="h-9 rounded-full bg-[#c4473a] px-3 text-sm font-medium text-white">
                Delete
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Stop picking" onClick={() => setPicked(null)} className="grid size-9 place-items-center rounded-full active:bg-elevated">
                <X className="size-5" />
              </button>
              <p className="min-w-0 flex-1 text-sm font-medium">{picked.size} picked</p>
              <button
                type="button"
                aria-label={pickedAllPinned ? "Unpin" : "Pin"}
                onClick={() => {
                  const ids = pickedRows.map((row) => row.id);
                  setPicked(null);
                  void pin(ids, !pickedAllPinned);
                }}
                className="grid size-9 place-items-center rounded-full border border-line"
              >
                {pickedAllPinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              </button>
              <button type="button" onClick={() => void archivePicked()} className="flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-sm">
                {pickedAllArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                {pickedAllArchived ? "Unarchive" : "Archive"}
              </button>
              <button
                type="button"
                disabled={!pickedMine.length}
                onClick={() => setConfirmDelete(true)}
                className="flex h-9 items-center gap-1.5 rounded-full border border-[#c4473a] px-3 text-sm text-[#c4473a] disabled:opacity-40"
              >
                <Trash2 className="size-4" /> Delete
              </button>
            </div>
          )}
        </div>
      ) : null}
      {open ? (
        <BoardEditor
          key={open.id}
          board={open}
          thread={thread}
          onChange={setOpen}
          onNote={setNote}
          onGone={() => {
            // A City squares game on the map goes with its board (the Game button too), and tracking stops filling it.
            if (useSquaresOnMap.getState().id === open.id) setSquaresOnMap(null);
            if (open.kind === "squares") void refreshSquareGames(true);
            setOpen(null);
            void refresh();
            if (focusId) onClose();
          }}
          onSent={() => {
            setNote("Sent.");
            onSent?.();
          }}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-10">
          {(rows?.length ?? 0) > 0 ? (
            <div className="flex items-center gap-2">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-surface px-3">
                <Search className="size-4 shrink-0 text-faint" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search your boards"
                  aria-label="Search your boards"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
                />
                {query ? (
                  <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="-mr-1 grid size-7 place-items-center rounded-full text-faint">
                    <X className="size-4" />
                  </button>
                ) : null}
              </label>
              <button
                type="button"
                aria-expanded={starting}
                onClick={() => setStarting((v) => !v)}
                className={"flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm " + (starting ? "border border-line text-muted" : "bg-ink text-bg")}
              >
                {starting ? <X className="size-4" /> : <Plus className="size-4" />}
                {starting ? "Close" : "New board"}
              </button>
            </div>
          ) : null}
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
            {[{ id: "all", name: "All" }, ...BOARD_CATEGORIES].map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={category === cat.id}
                onClick={() => setCategory(cat.id)}
                className={"h-9 shrink-0 rounded-full px-4 text-sm " + (category === cat.id ? "bg-ink text-bg" : "border border-line text-muted")}
              >
                {cat.name}
              </button>
            ))}
          </div>
          {starting || (rows !== null && !rows.length) ? (
            <div className="mt-2 rounded-2xl border border-line bg-bg px-3 pt-1 pb-3" data-testid="board-starters">
              <p className="mt-2 font-serif text-xl">Start a new board</p>
              <p className="text-xs text-muted">Tap one to try it. If you don't put anything in it, it isn't kept.</p>
          {(category === "all" ? BOARD_CATEGORIES : BOARD_CATEGORIES.filter((cat) => cat.id === category)).map((cat) => (
          <section key={cat.id} className="mt-5">
          <Label>{cat.name}</Label>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {BOARD_KINDS.filter((kind) => kind.cats.includes(cat.id) && (category !== "all" || kind.cats[0] === cat.id)).map((kind) => (
              <button
                key={kind.id}
                type="button"
                disabled={busy}
                onClick={() => void make(kind.id)}
                className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-3 text-left active:bg-elevated disabled:opacity-60"
              >
                <BoardKindIcon kind={kind.id} />
                <span className="flex w-full items-center justify-between gap-1">
                  <span className="text-[14px] leading-tight">{kind.name}</span>
                  <Plus className="size-4 shrink-0 text-faint" />
                </span>
              </button>
            ))}
          </div>
          </section>
          ))}
            </div>
          ) : null}

          {rows === null ? <p className="mt-6 text-sm text-faint">Loading…</p> : null}
          {rows && !rows.length ? <p className="mt-4 text-center text-sm text-muted">No boards yet. Start one above, then send it to whoever's coming.</p> : null}
          {rows?.length ? (
            <div className="mt-4 flex items-center gap-1 text-xs text-muted" role="group" aria-label="Sort boards">
              <span className="mr-1">Sort</span>
              {(
                [
                  ["recent", "Recent"],
                  ["name", "Name"],
                  ["kind", "Kind"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)} className={"h-8 rounded-full px-3 " + (sort === id ? "bg-elevated text-ink" : "")}>
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {rows?.length && query && !live.filter(inCategory).length && !archived.length ? <p className="mt-4 text-sm text-muted">No boards match “{query}”.</p> : null}
          {pinned.filter(inCategory).length ? <BoardList title="Pinned" rows={pinned.filter(inCategory)} onOpen={(id) => void show(id)} picked={picked} onPick={togglePick} /> : null}
          {mine.filter(inCategory).length ? <BoardList title={pinned.length ? "Yours" : "Your boards"} rows={mine.filter(inCategory)} onOpen={(id) => void show(id)} picked={picked} onPick={togglePick} /> : null}
          {shared.filter(inCategory).length ? <BoardList title="Shared with you" rows={shared.filter(inCategory)} onOpen={(id) => void show(id)} picked={picked} onPick={togglePick} /> : null}
          {rows?.length && !picked ? <p className="mt-3 text-center text-xs text-faint">Hold a board to pin, archive or delete several at once.</p> : null}
          {archived.length ? (
            <section className="mt-6">
              <button
                type="button"
                aria-expanded={showArchived}
                onClick={() => setShowArchived((v) => !v)}
                className="flex h-10 w-full items-center gap-2 text-left text-sm text-muted"
              >
                <Archive className="size-4" />
                <span className="flex-1">Archived ({archived.length})</span>
                <ChevronDown className={"size-4 transition-transform " + (showArchived ? "rotate-180" : "")} />
              </button>
              {showArchived ? (
                <BoardList title="" rows={archived} onOpen={(id) => void show(id)} onRestore={(id) => void archive(id, false)} picked={picked} onPick={togglePick} />
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </div>,
    document.body,
  );
}

type BoardSort = "recent" | "name" | "kind";

function BoardList({
  title,
  rows,
  onOpen,
  onRestore,
  picked,
  onPick,
}: {
  title: string;
  rows: BoardInfo[];
  onOpen: (id: string) => void;
  onRestore?: (id: string) => void;
  /** Boards picked (a long press starts picking); a tap then picks or unpicks instead of opening. */
  picked?: Set<string> | null;
  onPick?: (id: string) => void;
}) {
  const press = useRef<{ id: string; timer: number; x: number; y: number; fired: boolean } | null>(null);
  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };
  return (
    <section className={title ? "mt-6" : "mt-1"}>
      {title ? <Label>{title}</Label> : null}
      <ul className="mt-2 grid gap-2">
        {rows.map((row) => {
          const days = row.kind === "trip" ? dayCount(row.start, row.end) : null;
          return (
            <li key={row.id}>
              <button
                type="button"
                aria-pressed={picked ? picked.has(row.id) : undefined}
                onPointerDown={(event) => {
                  if (!onPick) return;
                  cancelPress();
                  const id = row.id;
                  press.current = {
                    id,
                    x: event.clientX,
                    y: event.clientY,
                    fired: false,
                    timer: window.setTimeout(() => {
                      if (press.current?.id !== id) return;
                      press.current.fired = true;
                      try {
                        navigator.vibrate?.(15);
                      } catch {
                        /* no buzz */
                      }
                      onPick(id);
                    }, 450),
                  };
                }}
                onPointerMove={(event) => {
                  const p = press.current;
                  if (p && !p.fired && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10) cancelPress();
                }}
                onPointerUp={cancelPress}
                onPointerCancel={cancelPress}
                onContextMenu={(event) => {
                  if (onPick) event.preventDefault();
                }}
                onClick={() => {
                  // The long press already picked it.
                  if (press.current?.id === row.id && press.current.fired) {
                    press.current = null;
                    return;
                  }
                  if (picked && onPick) onPick(row.id);
                  else onOpen(row.id);
                }}
                className={"flex w-full select-none items-center gap-3 rounded-2xl border px-3 py-3 text-left [-webkit-touch-callout:none] active:bg-elevated " + (picked?.has(row.id) ? "border-accent bg-accent/10" : "border-line bg-surface")}
              >
                {picked ? picked.has(row.id) ? <CheckCircle2 className="size-6 shrink-0 text-accent" aria-hidden /> : <Circle className="size-6 shrink-0 text-faint" aria-hidden /> : null}
                <BoardKindIcon kind={row.kind} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-serif text-[17px] leading-tight">{row.title}</span>
                    <span className="shrink-0 text-xs text-faint">{agoText(row.updatedAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted">
                    {row.kind === "trip" && row.start ? `${dayLabel(row.start)}${days ? ` · ${days} ${days === 1 ? "day" : "days"}` : ""} · ` : ""}
                    {row.summary
                      ? row.summary
                      : row.kind === "car"
                      ? `${(row.cars ?? 0) > 1 ? `${row.cars} cars · ` : ""}${row.total ? (row.due ? `${row.due} due soon` : "nothing due") : "nothing tracked yet"}`
                      : row.kind === "split"
                        ? `${money(row.spent ?? 0)} spent`
                        : progressWords(row.kind, row.done, row.total)}
                    {row.role === "edit" ? " · you can change it" : row.role === "check" ? " · you can check off" : ""}
                  </span>
                  {row.total && !row.summary && row.kind !== "car" && row.kind !== "split" ? (
                    <span className="mt-2 block">
                      <Bar kind={row.kind} done={row.done} total={row.total} />
                    </span>
                  ) : null}
                </span>
                {onRestore || picked ? null : <ChevronRight className="size-4 shrink-0 text-faint" />}
              </button>
              {onRestore && !picked ? (
                <button type="button" onClick={() => onRestore(row.id)} className="mt-1 flex h-9 items-center gap-1.5 px-2 text-xs text-muted">
                  <ArchiveRestore className="size-3.5" />
                  Unarchive {row.title}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BoardEditor({
  board,
  thread,
  onChange,
  onNote,
  onGone,
  onSent,
}: {
  board: BoardOpen;
  thread: Thread | null;
  onChange: (board: BoardOpen) => void;
  onNote: (note: string | null) => void;
  onGone: () => void;
  onSent: () => void;
}) {
  const canEdit = board.role === "owner" || board.role === "edit";
  const look = KIND_LOOK[board.kind];
  const [text, setText] = useState("");
  const [title, setTitle] = useState(board.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  // Car care: the car being looked at (default: the one I'm driving, else the first).
  const [carPick, setCarPick] = useState<string | null>(null);
  const cars = board.doc.cars ?? [];
  const car = cars.find((row) => row.id === carPick) ?? (board.me ? drivingCar(board.doc, board.me) : null) ?? cars[0] ?? null;

  // What the server last said: changes are sent as "from this, to this", so
  // the server can merge them with anyone else's.
  const base = useRef<BoardDoc>(board.doc);
  const pending = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(board);
  latest.current = board;

  useEffect(() => {
    if (!editingTitle) setTitle(board.title);
  }, [board.title, editingTitle]);

  // Someone else's changes, every few seconds while it's on screen (not while
  // a change of ours is on its way, and not in the background).
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || pending.current) return;
      void openBoard({ data: { id: board.id } })
        .then((next) => {
          if (pending.current || next.id !== latest.current.id) return;
          base.current = next.doc;
          if (next.updatedAt !== latest.current.updatedAt || next.title !== latest.current.title) onChange(next);
        })
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [board.id, onChange]);

  function write(next: BoardOpen) {
    latest.current = next;
    onChange(next);
    pending.current += 1;
    setSaving(true);
    queue.current = queue.current
      .then(async () => {
        // Everything changed here so far, against what the server last said.
        const now = latest.current;
        const saved = await saveBoard({ data: { id: now.id, title: now.title, doc: now.doc, base: base.current } });
        base.current = saved.doc;
        // Only show the server's version once nothing else of ours is on the way.
        if (pending.current === 1) onChange(saved);
      })
      .catch((err) => onNote(err instanceof Error ? err.message : "Couldn't save that."))
      .finally(() => {
        pending.current -= 1;
        if (!pending.current) setSaving(false);
      });
  }

  function setItems(items: BoardItem[]) {
    write({ ...latest.current, doc: { ...latest.current.doc, items } });
  }
  const items = board.doc.items;
  const now = () => latest.current.doc.items;
  const update = (id: string, patch: Partial<BoardItem>) => setItems(now().map((row) => (row.id === id ? { ...row, ...patch } : row)));
  const remove = (id: string) => setItems(now().filter((row) => row.id !== id));
  const move = (id: string, by: -1 | 1) => {
    const list = now().slice();
    const at = list.findIndex((row) => row.id === id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to], list[at]];
    setItems(list);
  };
  const player = PLAYER_KINDS.has(board.kind);
  function add(line: string, extra: Partial<BoardItem> = {}) {
    const clean = line.trim().slice(0, 80);
    if (!clean || !(canEdit || player)) return;
    const row = { id: itemId(), text: clean, note: "", done: false, ...extra };
    // Game rows with a fixed id (one per player or per plate) replace, never repeat.
    setItems([...now().filter((item) => item.id !== row.id), row]);
  }
  const own = useMemo(() => {
    const me = board.me ?? "";
    const people = board.people ?? [];
    return { me, people, name: (id: string | null | undefined) => (id && id === me ? "You" : people.find((p) => p.id === id)?.name ?? "Someone") };
  }, [board.me, board.people]);
  const api: BoardApi = {
    board,
    canEdit,
    me: own.me,
    people: own.people,
    name: own.name,
    items: now,
    setItems,
    update,
    add,
    remove: (id) => {
      const item = now().find((row) => row.id === id);
      if (canEdit || (player && item?.by === own.me)) remove(id);
    },
    setExtra: (patch: BoardMeta) => write({ ...latest.current, doc: { ...latest.current.doc, extra: { ...(latest.current.doc.extra ?? {}), ...patch } } }),
    setDates: (patch) => write({ ...latest.current, doc: { ...latest.current.doc, ...patch } }),
  };
  const ownScreen = OWN_SCREEN.has(board.kind);

  const done = items.filter((row) => row.done).length;
  const left = items.filter((row) => !row.done);
  const finished = items.filter((row) => row.done);
  const days = dayCount(board.doc.start, board.doc.end);
  const ideas = useMemo(() => {
    const list = IDEAS[board.kind];
    if (!list) return [];
    const have = new Set(items.map((row) => row.text.toLowerCase()));
    return list.filter((idea) => !have.has(idea.toLowerCase())).slice(0, 10);
  }, [board.kind, items]);

  const rowProps = (item: BoardItem, index: number) => ({
    item,
    kind: board.kind,
    index,
    count: items.length,
    canEdit,
    open: expanded === item.id,
    onOpen: () => setExpanded((cur) => (cur === item.id ? null : item.id)),
    onToggle: () => update(item.id, { done: !item.done }),
    onSave: (patch: Partial<BoardItem>) => update(item.id, patch),
    onRemove: () => {
      setExpanded(null);
      remove(item.id);
    },
    onMove: (by: -1 | 1) => move(item.id, by),
  });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-12">
      {/* The board's card: what it is, its name, how far along. */}
      <section className="mx-4 mt-4 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start gap-3">
          <BoardKindIcon kind={board.kind} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Label>{look.label}</Label>
              {saving ? <span className="text-[11px] text-faint">Saving…</span> : null}
            </div>
            {canEdit ? (
              <input
                value={title}
                aria-label="Name"
                onFocus={() => setEditingTitle(true)}
                onChange={(event) => setTitle(event.target.value.slice(0, 60))}
                onBlur={() => {
                  setEditingTitle(false);
                  const next = title.trim() || board.title;
                  setTitle(next);
                  if (next !== board.title) write({ ...latest.current, title: next });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="mt-0.5 w-full border-b border-transparent bg-transparent pb-0.5 font-serif text-2xl leading-tight text-ink outline-none focus:border-line"
              />
            ) : (
              <p className="mt-0.5 font-serif text-2xl leading-tight">{board.title}</p>
            )}
          </div>
        </div>
        {board.kind === "trip" ? (
          <TripDates board={board} canEdit={canEdit} days={days} onDates={(doc) => write({ ...latest.current, doc: { ...latest.current.doc, ...doc } })} />
        ) : null}
        {board.kind === "car" ? (
          <CarPanel
            board={board}
            car={car}
            canEdit={canEdit}
            onPick={setCarPick}
            onCars={(next) => write({ ...latest.current, doc: { ...latest.current.doc, cars: next } })}
            onDoc={(doc) => write({ ...latest.current, doc })}
          />
        ) : board.kind === "split" ? (
          <SplitSummary board={board} canEdit={canEdit} onSettle={(from, to, cents) => add("Paid back", { amount: cents, paidBy: from, among: [to], payment: true })} />
        ) : ownScreen ? (
          <p className="mt-3 text-sm text-muted">{BOARD_KINDS.find((kind) => kind.id === board.kind)?.line}</p>
        ) : (
          <>
            <div className="mt-4 flex items-baseline justify-between gap-2 text-sm">
              <span>{progressWords(board.kind, done, items.length)}</span>
              {items.length ? <span className="text-xs text-faint">{Math.round((done / items.length) * 100)}%</span> : null}
            </div>
            <div className="mt-2">
              <Bar kind={board.kind} done={done} total={items.length} />
            </div>
          </>
        )}
        {!canEdit ? <p className="mt-3 text-xs text-faint">{player ? "You're playing. Your moves are your own; the rest is theirs to change." : "You can check things off. The list itself is theirs to change."}</p> : null}
      </section>

      {/* The list. */}
      {!items.length && !ownScreen ? <p className="mx-4 mt-5 text-sm text-muted">{look.empty}</p> : null}
      {board.kind === "finder" ? (
        <FinderBoard api={api} />
      ) : board.kind === "explore" ? (
        <ExploreBoard api={api} />
      ) : board.kind === "lyrics" ? (
        <LyricsBoard api={api} />
      ) : board.kind === "collect" ? (
        <CollectBoard api={api} />
      ) : board.kind === "every" ? (
        <EveryBoard api={api} />
      ) : board.kind === "along" ? (
        <AlongBoard api={api} />
      ) : board.kind === "reach" ? (
        <ReachBoard api={api} />
      ) : board.kind === "today" ? (
        <TodayBoard api={api} />
      ) : board.kind === "budget" ? (
        <BudgetBoard api={api} />
      ) : board.kind === "fuel" ? (
        <FuelBoard api={api} />
      ) : board.kind === "journal" ? (
        <JournalBoard api={api} />
      ) : board.kind === "bestof" ? (
        <BestOfBoard api={api} />
      ) : board.kind === "plates" ? (
        <PlatesGame api={api} />
      ) : board.kind === "bingo" ? (
        <BingoGame api={api} />
      ) : board.kind === "alpha" ? (
        <AlphaGame api={api} />
      ) : board.kind === "cows" ? (
        <CowsGame api={api} />
      ) : board.kind === "chains" ? (
        <ChainsGame api={api} />
      ) : board.kind === "guess" ? (
        <GuessGame api={api} here={stateHere} />
      ) : board.kind === "squares" ? (
        <SquaresBoard api={api} />
      ) : board.kind === "county" || board.kind === "trivia" ? (
        <QuizBoard api={api} />
      ) : isGameKind(board.kind) ? (
        <GameBoard id={board.id} />
      ) : board.kind === "car" ? (
        <CarJobs board={board} car={car} canEdit={canEdit} onSave={update} onRemove={remove} />
      ) : board.kind === "split" ? (
        <SplitList board={board} canEdit={canEdit} onSave={update} onRemove={remove} />
      ) : board.kind === "trip" ? (
        <>
        <TripIdeas api={api} days={days} />
        <ol className="mx-4 mt-4">
          {items.map((item, index) => (
            <TripStop key={item.id} {...rowProps(item, index)} last={index === items.length - 1} />
          ))}
        </ol>
        </>
      ) : (
        <>
          {left.length ? (
            <ul className="mx-4 mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
              {left.map((item) => (
                <ListRow key={item.id} {...rowProps(item, items.indexOf(item))} />
              ))}
            </ul>
          ) : items.length ? (
            <p className="mx-4 mt-5 text-center font-serif text-lg">
              {board.kind === "pack" ? "Everything's in the bag." : board.kind === "wish" ? "Been everywhere on the list." : board.kind === "check" ? "Ready to roll." : board.kind === "postcards" ? "Everyone's had theirs." : board.kind === "meals" ? "Fed and watered." : "All done. Nice."}
            </p>
          ) : null}
          {finished.length ? (
            <div className="mx-4 mt-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="flex h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm text-muted">
                  <ChevronDown className={"size-4 transition-transform " + (showDone ? "" : "-rotate-90")} />
                  {look.doneSection} · {finished.length}
                </button>
                {(board.kind === "pack" || board.kind === "check") && canEdit ? (
                  <button type="button" onClick={() => setItems(now().map((row) => ({ ...row, done: false })))} className="h-9 shrink-0 rounded-full border border-line px-3 text-xs text-muted">
                    {board.kind === "pack" ? "Unpack all" : "Reset all"}
                  </button>
                ) : null}
              </div>
              {showDone ? (
                <ul className="overflow-hidden rounded-2xl border border-line bg-surface/60">
                  {finished.map((item) => (
                    <ListRow key={item.id} {...rowProps(item, items.indexOf(item))} />
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {/* Adding. */}
      {canEdit && board.kind === "wish" ? <WishPicker board={board} onAdd={add} /> : null}
      {canEdit && board.kind === "car" && car ? <CarAdd board={board} car={car} onAdd={add} /> : null}
      {canEdit && board.kind === "split" ? <SplitAdd board={board} onAdd={add} /> : null}
      {canEdit && !ownScreen && board.kind !== "wish" && board.kind !== "car" && board.kind !== "split" ? (
        <div className="mx-4 mt-4">
          <form
            className="flex items-center gap-1 rounded-full border border-line bg-surface py-1 pr-1 pl-4 focus-within:border-muted/60"
            onSubmit={(event) => {
              event.preventDefault();
              add(text);
              setText("");
            }}
          >
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={look.add}
              enterKeyHint="done"
              className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
            />
            <button type="submit" aria-label="Add" disabled={!text.trim()} className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-bg disabled:bg-elevated disabled:text-faint">
              <Plus className="size-5" />
            </button>
          </form>
          {ideas.length ? (
            <div className="mt-3">
              <Label>Quick add</Label>
              <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">
                {ideas.map((idea) => (
                  <button key={idea} type="button" onClick={() => add(idea)} className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 text-sm text-muted active:bg-elevated">
                    <Plus className="size-3.5" />
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {board.role === "owner" ? <ShareCard board={board} thread={thread} onNote={onNote} onSent={onSent} /> : null}
      <PeopleCard key={`people-${board.id}`} board={board} onLeft={onGone} />

      {board.role === "owner" ? (
        <div className="mx-4 mt-6">
          {confirmDelete ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className="h-11 flex-1 rounded-lg border border-line text-sm">
                Keep it
              </button>
              <button
                type="button"
                onClick={() => {
                  void deleteBoard({ data: { id: board.id } })
                    .then(onGone)
                    .catch((err) => onNote(err instanceof Error ? err.message : "Couldn't delete that."));
                }}
                className="h-11 flex-1 rounded-lg border border-accent text-sm text-accent"
              >
                Delete for everyone
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm text-faint">
              <Trash2 className="size-4" />
              Delete this board
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function TripDates({ board, canEdit, days, onDates }: { board: BoardOpen; canEdit: boolean; days: number | null; onDates: (doc: Partial<BoardDoc>) => void }) {
  const { start, end } = board.doc;
  if (!canEdit) {
    if (!start && !end) return null;
    return (
      <p className="mt-3 flex items-center gap-2 text-sm text-muted">
        <CalendarDays className="size-4" />
        {[start, end].filter(Boolean).map((day) => dayLabel(day as string)).join(" → ")}
        {days ? ` · ${days} ${days === 1 ? "day" : "days"}` : ""}
      </p>
    );
  }
  const field = (label: string, value: string | null, set: (day: string | null) => void, min?: string | null) => (
    <DateField label={label} value={value} min={min} onChange={set} className="flex min-w-0 flex-1 flex-col rounded-xl border border-line bg-bg/60 px-3 py-2">
      <span className="text-[11px] tracking-[0.14em] text-faint uppercase">{label}</span>
      <span className={"truncate text-sm " + (value ? "" : "text-faint")}>{value ? dayLabel(value) : "Pick a day"}</span>
    </DateField>
  );
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        {field("Leave", start, (day) => onDates({ start: day, ...(day && end && end < day ? { end: day } : {}) }))}
        <ChevronRight className="size-4 shrink-0 text-faint" />
        {field("Return", end, (day) => onDates({ end: day }), start)}
      </div>
      {days ? <p className="mt-2 text-xs text-faint">{days} {days === 1 ? "day" : "days"}</p> : null}
    </div>
  );
}

type RowProps = {
  item: BoardItem;
  kind: BoardKind;
  index: number;
  count: number;
  canEdit: boolean;
  open: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onSave: (patch: Partial<BoardItem>) => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
};

function CheckButton({ item, kind, onToggle, children }: { item: BoardItem; kind: BoardKind; onToggle: () => void; children?: ReactNode }) {
  const look = KIND_LOOK[kind];
  return (
    <button
      type="button"
      aria-pressed={item.done}
      aria-label={item.done ? `Not ${look.done}` : `Mark ${look.done}`}
      onClick={onToggle}
      className="grid size-11 shrink-0 place-items-center"
    >
      <span
        className={"grid size-7 place-items-center rounded-full border-2 transition-colors " + (item.done ? "" : "border-line")}
        style={item.done ? { background: look.tint, borderColor: look.tint, color: "#121410" } : undefined}
      >
        {children ?? (item.done ? <Check className="size-4" strokeWidth={3} /> : null)}
      </span>
    </button>
  );
}

/** Opened row: change the words, add a note, move it, or remove it. */
function RowEditor({ item, kind, index, count, onSave, onRemove, onMove }: RowProps) {
  const [text, setText] = useState(item.text);
  const [note, setNote] = useState(item.note);
  const save = () => {
    const clean = text.trim();
    if (clean && (clean !== item.text || note.trim() !== item.note)) onSave({ text: clean.slice(0, 80), note: note.trim().slice(0, 140) });
  };
  return (
    <div className="grid gap-2 px-3 pb-3">
      <input value={text} onChange={(event) => setText(event.target.value)} onBlur={save} aria-label="Name" className="h-11 rounded-lg border border-line bg-bg px-3 text-base outline-none focus:border-muted/60" />
      <input
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onBlur={save}
        placeholder={kind === "trip" ? "A note: time, address, who's driving" : kind === "pack" ? "A note: how many, whose bag" : "A note"}
        aria-label="Note"
        className="h-11 rounded-lg border border-line bg-bg px-3 text-sm outline-none placeholder:text-faint focus:border-muted/60"
      />
      <div className="flex gap-2">
        <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)} className="grid h-10 w-12 place-items-center rounded-lg border border-line text-muted disabled:text-line">
          <ArrowUp className="size-4" />
        </button>
        <button type="button" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)} className="grid h-10 w-12 place-items-center rounded-lg border border-line text-muted disabled:text-line">
          <ArrowDown className="size-4" />
        </button>
        <button type="button" onClick={onRemove} className="ml-auto flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted">
          <Trash2 className="size-4" />
          Remove
        </button>
      </div>
    </div>
  );
}

function ListRow(props: RowProps) {
  const { item, kind, canEdit, open, onOpen, onToggle } = props;
  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex items-center pr-2">
        <CheckButton item={item} kind={kind} onToggle={onToggle} />
        <button type="button" disabled={!canEdit} onClick={onOpen} className="min-w-0 flex-1 py-2.5 text-left">
          <span className={"block text-[15px] leading-snug " + (item.done && kind !== "wish" ? "text-faint line-through" : item.done ? "text-muted" : "")}>{item.text}</span>
          {item.place ? (
            <span className="mt-0.5 block text-xs text-faint">
              {[item.place.state, categoryWord(item.place.category)].filter(Boolean).join(" · ")}
              {item.done && item.doneOn ? ` · been there ${dayLabel(item.doneOn)}` : ""}
            </span>
          ) : null}
          {item.note ? <span className="mt-0.5 block text-xs text-muted">{item.note}</span> : null}
        </button>
        {canEdit ? <ChevronDown className={"size-4 shrink-0 text-faint transition-transform " + (open ? "rotate-180" : "")} aria-hidden="true" /> : null}
      </div>
      {open && canEdit ? <RowEditor {...props} /> : null}
    </li>
  );
}

/** A trip stop: a numbered point on the route, joined to the next one. */
function TripStop(props: RowProps & { last: boolean }) {
  const { item, kind, index, canEdit, open, onOpen, onToggle, last } = props;
  const tint = KIND_LOOK[kind].tint;
  return (
    <li className="relative flex gap-1">
      {!last ? <span className="absolute top-11 bottom-0 left-[21px] w-0.5 rounded-full" style={{ background: item.done ? tint : "var(--color-line)" }} aria-hidden="true" /> : null}
      <CheckButton item={item} kind={kind} onToggle={onToggle}>
        {item.done ? <Check className="size-4" strokeWidth={3} /> : <span className="text-xs text-muted tabular-nums">{index + 1}</span>}
      </CheckButton>
      <div className="mb-3 min-w-0 flex-1 rounded-2xl border border-line bg-surface">
        <button type="button" disabled={!canEdit} onClick={onOpen} className="flex w-full items-center gap-2 px-3 py-3 text-left">
          <span className="min-w-0 flex-1">
            <span className={"block text-[15px] leading-snug " + (item.done ? "text-muted" : "")}>{item.text}</span>
            {item.note ? <span className="mt-0.5 block text-xs text-muted">{item.note}</span> : null}
          </span>
          {canEdit ? <ChevronDown className={"size-4 shrink-0 text-faint transition-transform " + (open ? "rotate-180" : "")} aria-hidden="true" /> : null}
        </button>
        {open && canEdit ? <RowEditor {...props} /> : null}
      </div>
    </li>
  );
}

/** Who's on the board. Whoever made it can take people off; everyone else can leave. */
function PeopleCard({ board, onLeft }: { board: BoardOpen; onLeft: () => void }) {
  const [gone, setGone] = useState<string[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const people = (board.people ?? []).filter((p) => !gone.includes(p.id));
  if (people.length < 2) return null;
  const owner = board.role === "owner";
  const game = isGameKind(board.kind);

  async function take(id: string) {
    setBusy(true);
    setNote(null);
    try {
      await removeFromBoard({ data: { id: board.id, ...(id === board.me ? {} : { person: id }) } });
      if (id === board.me) onLeft();
      else setGone((cur) => [...cur, id]);
      setAsking(null);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't do that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-4 mt-6 rounded-2xl border border-line bg-surface p-4" data-testid="board-people">
      <p className="text-sm">People</p>
      <ul className="mt-1 divide-y divide-line">
        {people.map((p, i) => {
          const me = p.id === board.me;
          const can = i > 0 && (owner || me);
          const first = p.name.split(" ")[0] || p.name;
          return (
            <li key={p.id} className="py-1">
              <div className="flex min-h-11 items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-elevated text-sm">{p.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate text-[15px]">
                  {me ? "You" : p.name}
                  {i === 0 ? <span className="text-xs text-faint"> · made it</span> : null}
                </span>
                {can && asking !== p.id ? (
                  <button type="button" onClick={() => setAsking(p.id)} className="h-11 px-2 text-sm text-muted">
                    {me ? "Leave" : "Remove"}
                  </button>
                ) : null}
              </div>
              {asking === p.id ? (
                <div className="pb-2">
                  <p className="text-xs text-muted">
                    {me ? "You won't be able to open this board any more." : `${first} won't be able to open this board any more.`}
                    {game ? " A game you're both playing ends with no result." : ""}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" disabled={busy} onClick={() => void take(p.id)} className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm disabled:opacity-50">
                      {me ? "Leave" : `Remove ${first}`}
                    </button>
                    <button type="button" onClick={() => setAsking(null)} className="h-11 flex-1 rounded-lg border border-line text-sm">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {note ? <p className="mt-1 text-sm text-accent">{note}</p> : null}
    </section>
  );
}

function ShareCard({ board, thread, onNote, onSent }: { board: BoardOpen; thread: Thread | null; onNote: (note: string | null) => void; onSent: () => void }) {
  const [role, setRole] = useState<"check" | "edit">(board.kind === "split" || board.kind === "wish" ? "edit" : "check");
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());

  async function send(to: Thread, key: string) {
    setSending(key);
    onNote(null);
    try {
      await sendBoardTo({ data: { id: board.id, thread: to, role } });
      setSentTo((cur) => new Set(cur).add(key));
      onSent();
    } catch (err) {
      onNote(err instanceof Error ? err.message : "Couldn't send that.");
    } finally {
      setSending(null);
    }
  }

  return (
    <section className="mx-4 mt-6 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2">
        <Users className="size-4 text-muted" />
        <p className="text-sm">{isGameKind(board.kind) ? "Invite someone to play" : "Share this board"}</p>
      </div>
      {isGameKind(board.kind) ? (
        <p className="mt-2 text-xs text-faint">They play their own side; the game is the same for both of you.</p>
      ) : (
      <>
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-bg/60 p-1" role="radiogroup" aria-label="What they can do">
        {(
          [
            ["check", PLAYER_KINDS.has(board.kind) ? "Play along" : "Check off"],
            ["edit", "Change it too"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={role === id}
            onClick={() => setRole(id)}
            className={"h-10 rounded-lg text-sm transition-colors " + (role === id ? "bg-elevated text-ink shadow-sm" : "text-faint")}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-faint">{role === "check"
          ? PLAYER_KINDS.has(board.kind)
            ? "They play with their own moves; only you change the board itself."
            : "They can tick things off; only you change the list."
          : "They can add, rename, move and remove things."}</p>
      </>
      )}
      {thread ? (
        <button
          type="button"
          disabled={!!sending}
          onClick={() => void send(thread, "here")}
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink text-sm text-bg disabled:opacity-60"
        >
          <Send className="size-4" />
          {sentTo.has("here") ? "Sent. Send again" : "Send in this chat"}
        </button>
      ) : picking ? (
        <ul className="mt-3 grid gap-1">
          {friends === null ? <li className="text-sm text-faint">Loading friends…</li> : null}
          {(friends ?? []).map((friend) => {
            const sent = sentTo.has(friend.id);
            return (
              <li key={friend.id}>
                <button
                  type="button"
                  disabled={!!sending || sent}
                  onClick={() => void send({ kind: "friend", id: friend.id }, friend.id)}
                  className="flex h-12 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-elevated disabled:opacity-80"
                >
                  {friend.photo ? (
                    <img src={friend.photo} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-elevated text-sm">{friend.name.slice(0, 1).toUpperCase()}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-[15px]">{friend.name}</span>
                  <span className={"rounded-full px-3 py-1 text-xs " + (sent ? "text-muted" : "border border-line")}>{sending === friend.id ? "Sending…" : sent ? "Sent" : "Send"}</span>
                </button>
              </li>
            );
          })}
          {friends && !friends.length ? <li className="text-sm text-muted">No friends yet.</li> : null}
        </ul>
      ) : (
        <button
          type="button"
          onClick={() => {
            setPicking(true);
            void listFriends()
              .then(setFriends)
              .catch((err) => onNote(err instanceof Error ? err.message : "Couldn't load friends."));
          }}
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink text-sm text-bg"
        >
          <Send className="size-4" />
          Send to a friend
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------- wish list */

function categoryWord(category: string) {
  return category;
}

/** Find a place in the atlas (state by state) and put it on the list. */
function WishPicker({ board, onAdd }: { board: BoardOpen; onAdd: (line: string, extra: Partial<BoardItem>) => void }) {
  const [states, setStates] = useState<{ abbr: string; name: string }[]>([]);
  const [labels, setLabels] = useState<Map<string, string>>(new Map());
  const [state, setState] = useState<string>("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ place: { id: string; name: string; lat: number | null; lon: number | null; pts: number }; category: string }[]>([]);
  const [looking, setLooking] = useState(false);
  const have = useMemo(() => new Set(board.doc.items.map((item) => item.place?.id).filter(Boolean)), [board.doc.items]);

  useEffect(() => {
    void (async () => {
      const [{ loadMeta }, { lastKnownFix }] = await Promise.all([import("@/lib/atlas-model"), import("@/lib/nearby")]);
      const meta = await loadMeta();
      const sorted = meta.states.map((row) => ({ abbr: row.abbr, name: row.name })).sort((a, b) => a.name.localeCompare(b.name));
      setStates(sorted);
      setLabels(new Map(meta.categories.map((cat) => [cat.id, cat.label])));
      // Start in the state you're in (or the last one on the list).
      const fix = lastKnownFix();
      const here = fix ? meta.states.find((row) => fix.lat >= row.s && fix.lat <= row.n && fix.lon >= row.w && fix.lon <= row.e) : null;
      const lastOnList = [...board.doc.items].reverse().find((item) => item.place?.state)?.place?.state;
      setState((cur) => cur || here?.abbr || lastOnList || sorted[0]?.abbr || "");
    })().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!state || query.trim().length < 2) {
      setHits([]);
      return;
    }
    let live = true;
    setLooking(true);
    const timer = window.setTimeout(() => {
      void import("@/lib/atlas-model")
        .then(({ searchStatePlaces }) => searchStatePlaces(state, query, 25))
        .then((rows) => live && setHits(rows))
        .finally(() => live && setLooking(false));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [state, query]);

  return (
    <section className="mx-4 mt-4 rounded-2xl border border-line bg-surface p-3">
      <div className="flex items-center gap-2">
        <Picker label="State" value={state} onChange={setState} options={states.map((row) => ({ value: row.abbr, label: row.abbr, sub: row.name }))} className="h-11 w-[5.2rem] shrink-0 rounded-full border border-line bg-bg pr-2 pl-3 text-sm text-ink" />
        <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-bg px-3 focus-within:border-muted/60">
          <Search className="size-4 shrink-0 text-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search for a place"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
          />
        </div>
      </div>
      {query.trim().length >= 2 ? (
        <ul className="mt-2 max-h-80 overflow-y-auto">
          {hits.map(({ place, category }) => {
            const on = have.has(place.id);
            return (
              <li key={place.id}>
                <button
                  type="button"
                  disabled={on}
                  onClick={() => {
                    onAdd(place.name, { place: { id: place.id, name: place.name, state, lat: place.lat, lon: place.lon, category: labels.get(category) ?? category } });
                    setQuery("");
                  }}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left active:bg-elevated disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{place.name}</span>
                    <span className="block truncate text-xs text-faint">
                      {labels.get(category) ?? category}
                      {place.pts ? ` · ${place.pts} pts` : ""}
                    </span>
                  </span>
                  <span className={"shrink-0 rounded-full px-3 py-1 text-xs " + (on ? "text-muted" : "border border-line")}>{on ? "On the list" : "Add"}</span>
                </button>
              </li>
            );
          })}
          {!looking && !hits.length ? <li className="px-2 py-3 text-sm text-muted">Nothing by that name in {state}. Try another state.</li> : null}
        </ul>
      ) : (
        <p className="mt-2 px-1 text-xs text-faint">It ticks itself off when you, or anyone on this list, gets there.</p>
      )}
    </section>
  );
}

/* -------------------------------------------------------------- car care */

const CAR_JOBS: { text: string; everyMiles: number | null; everyMonths: number | null }[] = [
  { text: "Oil change", everyMiles: 5000, everyMonths: 6 },
  { text: "Tire rotation", everyMiles: 6000, everyMonths: null },
  { text: "Engine air filter", everyMiles: 15000, everyMonths: 12 },
  { text: "Cabin air filter", everyMiles: 15000, everyMonths: 12 },
  { text: "Wiper blades", everyMiles: null, everyMonths: 12 },
  { text: "Brake check", everyMiles: 12000, everyMonths: 12 },
  { text: "Registration", everyMiles: null, everyMonths: 12 },
  { text: "Inspection", everyMiles: null, everyMonths: 12 },
];



function carId() {
  return `car-${Math.random().toString(36).slice(2, 10)}`;
}

/** The jobs for one car (jobs from before there were several cars belong to the first). */
function jobsFor(board: BoardOpen, car: BoardCar | null) {
  return board.doc.items.filter((item) => jobCar(board.doc, item)?.id === car?.id);
}

type JobState = { tone: "ok" | "soon" | "over" | "unknown"; line: string; used: number };

/** Where a job stands: by miles (from the odometer) or by time, whichever comes first. */
function jobState(item: BoardItem, odometer: number | null, now = Date.now()): JobState {
  const milesLeft = item.everyMiles && item.lastMiles != null && odometer != null ? item.lastMiles + item.everyMiles - odometer : null;
  const due = item.everyMonths && item.lastDate ? Date.parse(`${item.lastDate}T12:00:00`) + item.everyMonths * 30.44 * 86_400_000 : null;
  const daysLeft = due != null ? Math.round((due - now) / 86_400_000) : null;
  if (milesLeft == null && daysLeft == null) {
    return { tone: "unknown", line: item.everyMiles || item.everyMonths ? "When was it last done?" : "Set how often", used: 0 };
  }
  const usedMiles = milesLeft != null && item.everyMiles ? 1 - milesLeft / item.everyMiles : 0;
  const usedTime = daysLeft != null && item.everyMonths ? 1 - daysLeft / (item.everyMonths * 30.44) : 0;
  const used = Math.max(0, Math.min(1, Math.max(usedMiles, usedTime)));
  const over = (milesLeft != null && milesLeft <= 0) || (daysLeft != null && daysLeft <= 0);
  if (over) {
    const parts = [milesLeft != null && milesLeft <= 0 ? `${Math.abs(milesLeft).toLocaleString()} mi` : null, daysLeft != null && daysLeft <= 0 ? `${Math.abs(daysLeft)} days` : null].filter(Boolean);
    return { tone: "over", line: `Overdue by ${parts[0]}`, used: 1 };
  }
  const soon = (milesLeft != null && milesLeft <= 300) || (daysLeft != null && daysLeft <= 21);
  const byMiles = milesLeft != null ? `${milesLeft.toLocaleString()} mi` : null;
  const byTime = daysLeft != null ? (daysLeft > 60 ? `${Math.round(daysLeft / 30.44)} months` : `${daysLeft} days`) : null;
  return { tone: soon ? "soon" : "ok", line: `Due in ${[byMiles, byTime].filter(Boolean).join(" or ")}`, used };
}

function everyWords(item: BoardItem) {
  const parts = [item.everyMiles ? `${item.everyMiles.toLocaleString()} mi` : null, item.everyMonths ? `${item.everyMonths} mo` : null].filter(Boolean);
  return parts.length ? `Every ${parts.join(" or ")}` : "";
}

/** The cars as tabs, the chosen one's odometer, and who's driving it. */
function CarPanel({
  board,
  car,
  canEdit,
  onPick,
  onCars,
  onDoc,
}: {
  board: BoardOpen;
  car: BoardCar | null;
  canEdit: boolean;
  onPick: (id: string) => void;
  onCars: (cars: BoardCar[]) => void;
  onDoc: (doc: BoardDoc) => void;
}) {
  const cars = board.doc.cars ?? [];
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [removing, setRemoving] = useState(false);
  const names = new Map((board.people ?? []).map((person) => [person.id, person.name]));
  const est = carOdometer(car, board.carMiles);
  const jobs = jobsFor(board, car);
  const due = jobs.filter((item) => {
    const tone = jobState(item, est).tone;
    return tone === "over" || tone === "soon";
  }).length;
  const meDriving = !!car && !!board.me && car.drivers.some((spell) => spell.user === board.me && !spell.to);
  const others = car ? [...new Set(car.drivers.filter((spell) => !spell.to && spell.user !== board.me).map((spell) => names.get(spell.user) ?? "Someone"))] : [];

  const patchCar = (patch: Partial<BoardCar>) => car && onCars(cars.map((row) => (row.id === car.id ? { ...row, ...patch } : row)));

  function addCar() {
    const label = newName.trim().slice(0, 40);
    if (!label) return;
    const id = carId();
    let list = cars;
    // Until now one car got all the miles; keep counting them for it.
    if (list.length && !list.some((row) => row.drivers.length) && list[0].at) {
      const owner = board.people?.[0]?.id ?? board.me;
      if (owner) list = list.map((row, i) => (i === 0 ? { ...row, drivers: [{ user: owner, from: nextDayOf(row.at as string), to: null }] } : row));
    }
    onCars([...list, { id, name: label, odometer: null, at: null, drivers: [] }]);
    onPick(id);
    setAdding(false);
    setNewName("");
  }

  function saveReading() {
    const n = Math.round(Number(value.replace(/[^\d.]/g, "")));
    if (!car || !Number.isFinite(n) || n <= 0 || n > 3_000_000) return;
    patchCar({ odometer: n, at: todayDay(), ...(name.trim() ? { name: name.trim().slice(0, 40) } : {}) });
    setEditing(false);
  }

  return (
    <div className="mt-4">
      {/* The cars. */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {cars.map((row, index) => {
          const on = row.id === car?.id;
          const mine = !!board.me && row.drivers.some((spell) => spell.user === board.me && !spell.to);
          return (
            <button
              key={row.id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(row.id)}
              className={"flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm " + (on ? "bg-ink text-bg" : "border border-line text-muted")}
            >
              {mine ? <span className={"size-1.5 rounded-full " + (on ? "bg-bg" : "bg-ink")} aria-label="You're driving it" /> : null}
              {row.name || (index === 0 ? board.title : `Car ${index + 1}`)}
            </button>
          );
        })}
        {canEdit && cars.length < 8 ? (
          <button type="button" onClick={() => setAdding(true)} className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-dashed border-line px-3 text-sm text-muted">
            <Plus className="size-3.5" />
            {cars.length ? "Car" : "Add a car"}
          </button>
        ) : null}
      </div>
      {adding ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            addCar();
          }}
        >
          <input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Its name: Subaru, the truck…" className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base outline-none placeholder:text-faint" />
          <button type="submit" disabled={!newName.trim()} className="h-11 shrink-0 rounded-lg bg-ink px-4 text-sm text-bg disabled:bg-elevated disabled:text-faint">
            Add
          </button>
        </form>
      ) : null}

      {car ? (
        <div className="mt-3">
          {editing || (car.odometer == null && canEdit) ? (
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                saveReading();
              }}
            >
              {editing ? (
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" aria-label="Car name" className="h-11 rounded-xl border border-line bg-bg/60 px-3 text-base outline-none" />
              ) : null}
              <div className="flex items-center gap-2">
                <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-bg/60 px-3">
                  <Gauge className="size-4 shrink-0 text-faint" />
                  <input inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} placeholder="What's the odometer now?" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint" />
                  <span className="text-xs text-faint">mi</span>
                </div>
                <button type="submit" className="h-11 shrink-0 rounded-lg bg-ink px-4 text-sm text-bg">
                  Save
                </button>
              </div>
            </form>
          ) : car.odometer != null && car.at && est != null ? (
            <div className="flex items-center gap-3">
              <Gauge className="size-5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-lg leading-tight tabular-nums">~{est.toLocaleString()} mi</p>
                <p className="text-xs text-faint">
                  {car.odometer.toLocaleString()} on {dayLabel(car.at)}
                  {board.carMiles?.[car.id] ? ` + ${board.carMiles[car.id].toLocaleString()} tracked` : ""}
                </p>
              </div>
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    setValue(String(est));
                    setName(car.name);
                    setEditing(true);
                  }}
                  className="h-9 shrink-0 rounded-full border border-line px-3 text-xs text-muted"
                >
                  Update
                </button>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted">No odometer reading yet.</p>
          )}

          {/* Whose miles count for it. */}
          {canEdit && board.me && cars.length > 1 ? (
            meDriving ? (
              <p className="mt-3 flex items-center gap-2 text-sm">
                <span className="size-2 rounded-full bg-ink" aria-hidden="true" />
                You're driving this one; your tracked miles count for it.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => board.me && onDoc(withDriver(board.doc, car.id, board.me, todayDay(), board.people?.[0]?.id))}
                className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm"
              >
                I'm driving this one
              </button>
            )
          ) : null}
          {others.length ? <p className="mt-1.5 text-xs text-faint">{others.join(", ")} {others.length === 1 ? "drives" : "drive"} it too.</p> : null}

          <p className="mt-3 text-sm">{jobs.length ? (due ? `${due} ${due === 1 ? "job" : "jobs"} due soon` : "Nothing due soon") : "Nothing to track yet"}</p>

          {canEdit && cars.length > 1 ? (
            removing ? (
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => setRemoving(false)} className="h-10 flex-1 rounded-lg border border-line text-sm">
                  Keep it
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const first = cars[0]?.id === car.id;
                    const items = board.doc.items.filter((item) => (item.carId ? item.carId !== car.id : !first));
                    onDoc({ ...board.doc, cars: cars.filter((row) => row.id !== car.id), items });
                    setRemoving(false);
                  }}
                  className="h-10 flex-1 rounded-lg border border-accent text-sm text-accent"
                >
                  Remove it and its jobs
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setRemoving(true)} className="mt-1 h-9 text-xs text-faint">
                Remove this car
              </button>
            )
          ) : null}
        </div>
      ) : !cars.length && !adding ? (
        <p className="mt-2 text-sm text-muted">Add your car to start.</p>
      ) : null}
    </div>
  );
}

function nextDayOf(value: string) {
  const d = new Date(`${value}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function CarJobs({ board, car, canEdit, onSave, onRemove }: { board: BoardOpen; car: BoardCar | null; canEdit: boolean; onSave: (id: string, patch: Partial<BoardItem>) => void; onRemove: (id: string) => void }) {
  const est = carOdometer(car, board.carMiles);
  const [open, setOpen] = useState<string | null>(null);
  const order = { over: 0, soon: 1, unknown: 2, ok: 3 } as const;
  const rows = jobsFor(board, car)
    .map((item) => ({ item, state: jobState(item, est) }))
    .sort((a, b) => order[a.state.tone] - order[b.state.tone]);
  if (!rows.length) return null;
  return (
    <ul className="mx-4 mt-4 grid gap-2">
      {rows.map(({ item, state }) => (
        <li key={item.id} className="rounded-2xl border border-line bg-surface">
          <button type="button" disabled={!canEdit} onClick={() => setOpen((cur) => (cur === item.id ? null : item.id))} className="block w-full px-3 pt-3 text-left">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[15px]">{item.text}</span>
              <span className={"flex shrink-0 items-center gap-1.5 text-xs " + (state.tone === "over" || state.tone === "soon" ? "text-ink" : "text-faint")}>
                {state.tone === "over" ? <span className="size-2 rounded-full bg-accent" aria-hidden="true" /> : null}
                {state.line}
              </span>
            </span>
            <span className="mt-0.5 block text-xs text-faint">
              {everyWords(item)}
              {item.lastDate ? ` · last ${dayLabel(item.lastDate)}${item.lastMiles != null ? ` at ${item.lastMiles.toLocaleString()} mi` : ""}` : ""}
            </span>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.round(state.used * 100)}%`, background: state.tone === "over" ? "var(--color-accent)" : KIND_LOOK.car.tint }}
              />
            </span>
          </button>
          <div className="flex items-center gap-2 px-3 pt-2 pb-3">
            {canEdit ? (
              <button
                type="button"
                onClick={() => onSave(item.id, { lastDate: todayDay(), lastMiles: est })}
                className={"h-9 rounded-full px-3 text-xs " + (state.tone === "over" || state.tone === "soon" || state.tone === "unknown" ? "bg-ink text-bg" : "border border-line text-muted")}
              >
                <Check className="mr-1 inline size-3.5" />
                Done today
              </button>
            ) : null}
            {canEdit ? <ChevronDown className={"ml-auto size-4 text-faint transition-transform " + (open === item.id ? "rotate-180" : "")} aria-hidden="true" /> : null}
          </div>
          {open === item.id && canEdit ? <JobEditor item={item} onSave={(patch) => onSave(item.id, patch)} onRemove={() => onRemove(item.id)} /> : null}
        </li>
      ))}
    </ul>
  );
}

function NumberField({ label, value, onCommit, unit }: { label: string; value: number | null | undefined; onCommit: (n: number | null) => void; unit: string }) {
  const [text, setText] = useState(value != null ? String(value) : "");
  return (
    <label className="flex min-w-0 flex-col rounded-xl border border-line bg-bg/60 px-3 py-1.5">
      <span className="text-[11px] tracking-[0.14em] text-faint uppercase">{label}</span>
      <span className="flex items-center gap-1">
        <input
          inputMode="numeric"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            const n = Math.round(Number(text.replace(/[^\d]/g, "")));
            onCommit(text.trim() && Number.isFinite(n) ? n : null);
          }}
          className="h-7 min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        <span className="text-xs text-faint">{unit}</span>
      </span>
    </label>
  );
}

function JobEditor({ item, onSave, onRemove }: { item: BoardItem; onSave: (patch: Partial<BoardItem>) => void; onRemove: () => void }) {
  return (
    <div className="grid gap-2 border-t border-line px-3 pt-3 pb-3">
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Every" value={item.everyMiles} unit="mi" onCommit={(n) => onSave({ everyMiles: n })} />
        <NumberField label="Or every" value={item.everyMonths} unit="months" onCommit={(n) => onSave({ everyMonths: n })} />
        <NumberField label="Last done at" value={item.lastMiles} unit="mi" onCommit={(n) => onSave({ lastMiles: n })} />
        <DateField label="Last done on" value={item.lastDate ?? null} max={todayDay()} onChange={(d) => onSave({ lastDate: d })} className="flex min-w-0 flex-col rounded-xl border border-line bg-bg/60 px-3 py-1.5">
          <span className="text-[11px] tracking-[0.14em] text-faint uppercase">Last done on</span>
          <span className={"h-7 truncate text-sm leading-7 " + (item.lastDate ? "" : "text-faint")}>{item.lastDate ? dayLabel(item.lastDate) : "Pick a day"}</span>
        </DateField>
      </div>
      <button type="button" onClick={onRemove} className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line text-sm text-muted">
        <Trash2 className="size-4" />
        Remove
      </button>
    </div>
  );
}

function CarAdd({ board, car, onAdd }: { board: BoardOpen; car: BoardCar; onAdd: (line: string, extra: Partial<BoardItem>) => void }) {
  const [text, setText] = useState("");
  const have = new Set(jobsFor(board, car).map((item) => item.text.toLowerCase()));
  const ideas = CAR_JOBS.filter((job) => !have.has(job.text.toLowerCase()));
  return (
    <div className="mx-4 mt-4">
      <form
        className="flex items-center gap-1 rounded-full border border-line bg-surface py-1 pr-1 pl-4 focus-within:border-muted/60"
        onSubmit={(event) => {
          event.preventDefault();
          onAdd(text, { carId: car.id });
          setText("");
        }}
      >
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Add a job" className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint" />
        <button type="submit" aria-label="Add" disabled={!text.trim()} className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-bg disabled:bg-elevated disabled:text-faint">
          <Plus className="size-5" />
        </button>
      </form>
      {ideas.length ? (
        <div className="mt-3">
          <Label>Quick add</Label>
          <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">
            {ideas.map((job) => (
              <button
                key={job.text}
                type="button"
                onClick={() => onAdd(job.text, { everyMiles: job.everyMiles, everyMonths: job.everyMonths, carId: car.id })}
                className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 text-sm text-muted active:bg-elevated"
              >
                <Plus className="size-3.5" />
                {job.text}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <p className="mt-3 px-1 text-xs text-faint">Miles count from what tracking logs on your phone, so update the odometer now and then.</p>
    </div>
  );
}

/* ----------------------------------------------------------- split costs */

/** Each person's balance in cents: + they're owed, − they owe. */
function balances(items: BoardItem[], people: string[]) {
  const out = new Map(people.map((id) => [id, 0]));
  for (const item of items) {
    if (!item.amount || !item.paidBy) continue;
    const among = item.among?.length ? item.among : people;
    if (!among.length) continue;
    out.set(item.paidBy, (out.get(item.paidBy) ?? 0) + item.amount);
    const share = Math.floor(item.amount / among.length);
    let extra = item.amount - share * among.length;
    for (const who of among) {
      const part = share + (extra > 0 ? 1 : 0);
      if (extra > 0) extra -= 1;
      out.set(who, (out.get(who) ?? 0) - part);
    }
  }
  return out;
}

/** The fewest payments that settle everyone up. */
function settleUp(balance: Map<string, number>) {
  const owe = [...balance].filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const owed = [...balance].filter(([, v]) => v > 0).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const out: { from: string; to: string; cents: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < owe.length && j < owed.length) {
    const cents = Math.min(owe[i].v, owed[j].v);
    if (cents > 0) out.push({ from: owe[i].id, to: owed[j].id, cents });
    owe[i].v -= cents;
    owed[j].v -= cents;
    if (owe[i].v <= 0) i += 1;
    if (owed[j].v <= 0) j += 1;
  }
  return out;
}

function namer(board: BoardOpen) {
  const names = new Map((board.people ?? []).map((person) => [person.id, person.name]));
  return (id: string | null | undefined) => (!id ? "Someone" : id === board.me ? "You" : names.get(id) ?? "Friend");
}

function SplitSummary({ board, canEdit, onSettle }: { board: BoardOpen; canEdit: boolean; onSettle: (from: string, to: string, cents: number) => void }) {
  const people = (board.people ?? []).map((person) => person.id);
  const name = namer(board);
  const spent = board.doc.items.reduce((sum, item) => sum + (item.payment ? 0 : item.amount ?? 0), 0);
  const balance = balances(board.doc.items, people);
  const moves = settleUp(balance);
  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-2xl leading-tight tabular-nums">{money(spent)}</p>
        <p className="text-xs text-faint">
          spent{people.length > 1 ? ` · ${money(Math.round(spent / people.length))} each` : ""}
        </p>
      </div>
      {people.length < 2 ? <p className="mt-2 text-xs text-faint">Send it to whoever's splitting with you, then add costs as they come.</p> : null}
      {people.length > 1 ? (
        <ul className="mt-3 grid gap-1">
          {people.map((id) => {
            const v = balance.get(id) ?? 0;
            return (
              <li key={id} className="flex items-center justify-between text-sm">
                <span>{name(id)}</span>
                <span className={"tabular-nums " + (v > 0 ? "text-ink" : v < 0 ? "text-muted" : "text-faint")}>
                  {v > 0 ? `gets back ${money(v)}` : v < 0 ? `owes ${money(-v)}` : "even"}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {moves.length ? (
        <div className="mt-3 rounded-xl bg-bg/60 p-2">
          <Label>To settle up</Label>
          <ul className="mt-1 grid gap-1">
            {moves.map((move) => (
              <li key={`${move.from}-${move.to}`} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1">
                  {name(move.from)} → {name(move.to)} <span className="tabular-nums">{money(move.cents)}</span>
                </span>
                {canEdit ? (
                  <button type="button" onClick={() => onSettle(move.from, move.to, move.cents)} className="h-9 shrink-0 rounded-full border border-line px-3 text-xs text-muted">
                    Mark paid
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : spent && people.length > 1 ? (
        <p className="mt-3 text-sm text-muted">All square.</p>
      ) : null}
    </div>
  );
}

function SplitList({ board, canEdit, onSave, onRemove }: { board: BoardOpen; canEdit: boolean; onSave: (id: string, patch: Partial<BoardItem>) => void; onRemove: (id: string) => void }) {
  const name = namer(board);
  const people = board.people ?? [];
  const [open, setOpen] = useState<string | null>(null);
  const rows = [...board.doc.items].reverse();
  if (!rows.length) return null;
  return (
    <ul className="mx-4 mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
      {rows.map((item) => {
        const among = item.among?.length ? item.among : people.map((person) => person.id);
        return (
          <li key={item.id} className="border-b border-line last:border-b-0">
            <button type="button" disabled={!canEdit} onClick={() => setOpen((cur) => (cur === item.id ? null : item.id))} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
              <span className="min-w-0 flex-1">
                <span className={"block truncate text-[15px] " + (item.payment ? "text-muted" : "")}>{item.payment ? `${name(item.paidBy)} paid ${name(among[0])} back` : item.text}</span>
                {!item.payment ? (
                  <span className="block truncate text-xs text-faint">
                    {name(item.paidBy)} paid · {among.length === people.length || !item.among?.length ? "split by everyone" : `for ${among.map(name).join(", ")}`}
                  </span>
                ) : null}
                {item.note ? <span className="block truncate text-xs text-muted">{item.note}</span> : null}
              </span>
              <span className={"shrink-0 tabular-nums " + (item.payment ? "text-sm text-muted" : "text-[15px]")}>{money(item.amount ?? 0)}</span>
            </button>
            {open === item.id && canEdit ? (
              <div className="flex gap-2 px-3 pb-3">
                <input
                  defaultValue={item.note}
                  placeholder="A note"
                  onBlur={(event) => event.target.value.trim() !== item.note && onSave(item.id, { note: event.target.value.trim().slice(0, 140) })}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-sm outline-none placeholder:text-faint"
                />
                <button
                  type="button"
                  onClick={() => {
                    setOpen(null);
                    onRemove(item.id);
                  }}
                  className="flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted"
                >
                  <Trash2 className="size-4" />
                  Remove
                </button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function SplitAdd({ board, onAdd }: { board: BoardOpen; onAdd: (line: string, extra: Partial<BoardItem>) => void }) {
  const people = board.people ?? [];
  const name = namer(board);
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(board.me ?? people[0]?.id ?? "");
  const [among, setAmong] = useState<string[]>([]);
  const cents = parseMoney(amount);
  const everyone = !among.length || among.length === people.length;
  return (
    <form
      className="mx-4 mt-4 rounded-2xl border border-line bg-surface p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() || !cents) return;
        onAdd(text, { amount: cents, paidBy, among: everyone ? [] : among });
        setText("");
        setAmount("");
        setAmong([]);
      }}
    >
      <div className="flex gap-2">
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="What was it for?" className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base outline-none placeholder:text-faint" />
        <div className="flex h-11 w-28 items-center rounded-lg border border-line bg-bg px-2">
          <span className="text-muted">$</span>
          <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" aria-label="Amount" className="min-w-0 flex-1 bg-transparent pl-1 text-base tabular-nums outline-none placeholder:text-faint" />
        </div>
      </div>
      {people.length > 1 ? (
        <>
          <p className="mt-3 text-[11px] tracking-[0.14em] text-faint uppercase">Paid by</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {people.map((person) => (
              <button
                key={person.id}
                type="button"
                aria-pressed={paidBy === person.id}
                onClick={() => setPaidBy(person.id)}
                className={"h-9 rounded-full px-3 text-sm " + (paidBy === person.id ? "bg-ink text-bg" : "border border-line text-muted")}
              >
                {name(person.id)}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[11px] tracking-[0.14em] text-faint uppercase">Split between</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={everyone} onClick={() => setAmong([])} className={"h-9 rounded-full px-3 text-sm " + (everyone ? "bg-ink text-bg" : "border border-line text-muted")}>
              Everyone
            </button>
            {people.map((person) => {
              const on = !everyone && among.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setAmong((cur) => (everyone ? [person.id] : cur.includes(person.id) ? cur.filter((id) => id !== person.id) : [...cur, person.id]))}
                  className={"h-9 rounded-full px-3 text-sm " + (on ? "bg-ink text-bg" : "border border-line text-muted")}
                >
                  {name(person.id)}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
      <button type="submit" disabled={!text.trim() || !cents} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint">
        <Plus className="size-4" />
        Add {cents ? money(cents) : "cost"}
      </button>
    </form>
  );
}
