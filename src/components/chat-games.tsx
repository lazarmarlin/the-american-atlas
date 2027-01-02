/**
 * Chat games, played on the board's own screen or right in the chat it was
 * sent to (the same game, kept up to date while it's in view). The rules are
 * src/lib/game-rules.ts; moves go through src/lib/board-play.ts.
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eraser, Flag, Maximize2, Play, RotateCcw, Send, Shuffle, Undo2 } from "lucide-react";
import { playGame, type GamePlay } from "@/lib/board-play";
import { freshGame, keepGame } from "@/lib/game-cache";
import {
  COLS,
  DUEL_PICKS,
  ROWS,
  dropRow,
  triviaReady,
  wyrReady,
  type TriviaGame,
  type QuizLevel,
  QUIZ_TOPICS,
  waitingOn,
  wyrQuestion,
  type DuelGame,
  type DuelPick,
  type GameMove,
  type GridGame,
  type Heat,
  type HotColdGame,
  type MapSpot,
  type TwentyAnswer,
  type TwentyGame,
  type WyrGame,
  DRAW_COLORS,
  DRAW_SECONDS,
  FLEET,
  SEA,
  randomFleet,
  shipCells,
  strokePoints,
  type DrawGame,
  type DrawStroke,
  type ShipsGame,
} from "@/lib/game-rules";
import { TWENTY } from "@/lib/game-decks";
import { paintYouMarker } from "@/lib/you-marker";
import { BoardKindIcon } from "@/components/board-ui";
import { KIND_LOOK } from "@/lib/board-look";
import { MadLibs } from "@/components/madlibs-game";
import { ClassicGame } from "@/components/classic-games";

/** The two sides' colours: the first seat and the second. */
const SIDE = ["#e8705f", "#3d8fd4"] as const;

export type GameCtx = Ctx;
const SightingsGame = lazy(() => import("@/components/sightings/sightings-game"));

type Ctx = {
  play: GamePlay;
  me: string;
  name: (id: string | null | undefined) => string;
  busy: boolean;
  send: (move: GameMove) => void;
  compact: boolean;
  /** The server's clock (the phone's can be off). */
  clock: () => number;
  /** Why the last move didn't go (for games that cover the screen, like Sightings). */
  note: string | null;
};

/**
 * One game. `compact`: inside a chat bubble (narrower, and a header with
 * what it is, since there's no board screen around it).
 */
/** A game, playing. `onFull` (in a chat): a button to open it full screen on the Boards page. */
export function GameBoard({ id, compact = false, onFull }: { id: string; compact?: boolean; onFull?: () => void }) {
  const [play, setPlay] = useState<GamePlay | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(true);
  const version = useRef(-2);
  const skew = useRef(0);

  const take = (next: GamePlay) => {
    // A slow answer from before a newer one shouldn't undo it.
    if (next.version < version.current) return;
    version.current = next.version;
    keepGame(next);
    if (next.now) skew.current = next.now - Date.now();
    setPlay(next);
  };

  useEffect(() => {
    let stop = false;
    let timer = 0;
    const pull = async () => {
      if (stop) return;
      if (seen.current && document.visibilityState === "visible") {
        try {
          // Only the version is checked unless it's changed (the game itself comes back then).
          take(await freshGame(id));
          setGone(null);
        } catch (err) {
          setGone(err instanceof Error ? err.message : "Couldn't open the game.");
        }
      }
      if (!stop) timer = window.setTimeout(pull, pace.current);
    };
    void pull();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [id]);

  // Only while it's on screen: a long chat full of old games stays quiet.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => {
      const was = seen.current;
      seen.current = Boolean(entry?.isIntersecting);
      if (!was && seen.current) void freshGame(id).then(take).catch(() => undefined);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [id]);

  // Quick while it's someone else's move, slower otherwise.
  const pace = useRef(4000);
  useEffect(() => {
    if (!play) return;
    const waiting = play.closed ? [] : waitingOn(play.state);
    const over = play.closed || ("end" in play.state && play.state.end);
    pace.current = over ? 9000 : waiting.length && !waiting.includes(play.me) ? 2500 : 3500;
  }, [play]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), 3500);
    return () => window.clearTimeout(t);
  }, [note]);

  const name = useMemo(() => {
    const names = new Map((play?.people ?? []).map((p) => [p.id, p.name]));
    return (who: string | null | undefined) => (!who ? "Someone" : who === play?.me ? "You" : names.get(who) ?? "Someone");
  }, [play]);

  function send(move: GameMove) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    playGame({ data: { id, move } })
      .then((next) => {
        take(next);
        if (next.error) setNote(next.error);
        // In a chat, your move brings the card down to the bottom: the chat follows it there.
        else if (compact) window.dispatchEvent(new CustomEvent("atlas-board-moved", { detail: { id } }));
      })
      .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't play that."))
      .finally(() => setBusy(false));
  }

  const ctx: Ctx | null = play ? { play, me: play.me, name, busy, send, compact, clock: () => Date.now() + skew.current, note } : null;
  // A Mad Libs story sent on from another chat is its own card: no game frame around it.
  const card = play?.state.k === "madlibs" && play.state.shared && play.state.done;
  return (
    <div ref={box} className={"text-ink " + (compact ? (card ? "w-[min(19rem,72vw)]" : "w-[min(19rem,72vw)] rounded-2xl border border-line bg-surface p-3") : "mx-4 mt-4")}>
      {compact && play && !card ? (
        <div className="mb-2 flex items-center gap-2">
          <BoardKindIcon kind={play.kind} size="sm" />
          <p className="min-w-0 flex-1 truncate text-[11px] tracking-[0.14em] text-faint uppercase">{KIND_LOOK[play.kind].label}</p>
          {onFull ? (
            <button type="button" onClick={onFull} aria-label="Full screen" title="Full screen" className="-my-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted active:bg-elevated">
              <Maximize2 className="size-4" />
            </button>
          ) : null}
        </div>
      ) : null}
      {gone && !play ? <p className="py-6 text-center text-sm text-muted">{gone}</p> : null}
      {!play && !gone ? <p className="py-10 text-center text-sm text-faint">Setting up the board…</p> : null}
      {ctx && ctx.play.closed ? (
        <>
          <p role="status" className="mb-3 rounded-lg bg-elevated px-3 py-2 text-center text-sm" data-testid="called-off">
            Called off. {ctx.play.closed} left, so there's no result.
          </p>
          <div inert className="opacity-50">
            <Game ctx={ctx} />
          </div>
        </>
      ) : ctx ? (
        <Game ctx={ctx} />
      ) : null}
      {note ? (
        <p role="status" className="mt-2 rounded-lg bg-elevated px-3 py-2 text-center text-sm">
          {note}
        </p>
      ) : null}
    </div>
  );
}

function Game({ ctx }: { ctx: Ctx }) {
  const s = ctx.play.state;
  switch (s.k) {
    case "ttt":
    case "four":
      return <Grid ctx={ctx} game={s} />;
    case "duel":
      return <Duel ctx={ctx} game={s} />;
    case "hotcold":
      return <HotCold ctx={ctx} game={s} />;
    case "twenty":
      return <Twenty ctx={ctx} game={s} />;
    case "wyrroad":
    case "wyr":
      return <Wyr ctx={ctx} game={s} />;
    case "roadtrivia":
    case "quiz":
      return <Trivia ctx={ctx} game={s} />;
    case "draw":
      return <DrawIt ctx={ctx} game={s} />;
    case "ships":
      return <Ships ctx={ctx} game={s} />;
    case "madlibs":
      return <MadLibs ctx={ctx} game={s} />;
    case "sightings":
      return (
        <Suspense fallback={null}>
          <SightingsGame game={s} me={ctx.me} busy={ctx.busy} name={ctx.name} send={ctx.send} note={ctx.note} />
        </Suspense>
      );
    default:
      return <ClassicGame ctx={ctx} game={s} />;
  }
}

/** Who's ahead across games: "You 3 · Sam 2". */
function Tally({ ctx, ids, wins, extra }: { ctx: Ctx; ids: string[]; wins: Record<string, number>; extra?: ReactNode }) {
  const who = [...new Set([...ids, ...Object.keys(wins)])].filter(Boolean);
  if (!who.length) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted">
      {who.map((id, i) => (
        <span key={id} className="inline-flex items-center gap-1">
          {ids.length === 2 && i < 2 ? <span className="size-2 rounded-full" style={{ background: SIDE[i] }} /> : null}
          {ctx.name(id)} <b className="text-ink tabular-nums">{wins[id] ?? 0}</b>
        </span>
      ))}
      {extra}
    </p>
  );
}

function Again({ ctx, label = "Play again" }: { ctx: Ctx; label?: string }) {
  return (
    <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "again" })} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm text-bg disabled:opacity-60">
      <RotateCcw className="size-4" />
      {label}
    </button>
  );
}

function Status({ children, tone }: { children: ReactNode; tone?: string }) {
  return (
    <p className="mb-2 text-center font-serif text-lg leading-tight" style={tone ? { color: tone } : undefined}>
      {children}
    </p>
  );
}

// ---- Tic-tac-toe and four in a row

function Grid({ ctx, game }: { ctx: Ctx; game: GridGame }) {
  const four = game.k === "four";
  const seat = game.seats.indexOf(ctx.me);
  const myTurn = !game.end && (seat === game.turn || (seat < 0 && game.turn === 1 && game.seats.length < 2));
  const turnId = game.seats[game.turn];
  const status = game.end
    ? game.end.seat === -1
      ? "A draw!"
      : game.seats[game.end.seat] === ctx.me
        ? "You win!"
        : `${ctx.name(game.seats[game.end.seat])} wins`
    : myTurn
      ? "Your turn"
      : turnId || opponent(ctx)
        ? `${ctx.name(turnId ?? opponent(ctx))}'s turn`
        : "Waiting for someone to play";
  const winSet = new Set(game.end?.line ?? []);
  const [hover, setHover] = useState<number | null>(null);
  const cell = (i: number) => game.cells[i];

  return (
    <div>
      <Status tone={game.end && game.end.seat >= 0 ? SIDE[game.end.seat === 0 ? 0 : 1] : undefined}>{status}</Status>
      {four ? (
        <div className="mx-auto w-full max-w-[22rem] rounded-xl bg-[#2f5fb3] p-1.5 shadow-inner">
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }} onPointerLeave={() => setHover(null)}>
            {Array.from({ length: COLS * ROWS }, (_, i) => {
              const col = i % COLS;
              const v = cell(i);
              const landing = myTurn && hover === col && dropRow(game.cells, col) === i;
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={`Column ${col + 1}`}
                  disabled={!myTurn || ctx.busy}
                  onPointerEnter={() => setHover(col)}
                  onClick={() => ctx.send({ t: "cell", i: col })}
                  className="relative aspect-square rounded-full bg-[#173a75] disabled:cursor-default"
                >
                  {v !== "." || landing ? (
                    <span
                      className={"absolute inset-[6%] rounded-full " + (game.last === i ? "animate-[drop_.35s_ease-in]" : "")}
                      style={{
                        background: v === "." ? `${SIDE[seat === 0 ? 0 : 1]}66` : v === "0" ? SIDE[0] : "#f2c14e",
                        boxShadow: winSet.has(i) ? "0 0 0 3px #fff, inset 0 -3px 0 rgba(0,0,0,.18)" : "inset 0 -3px 0 rgba(0,0,0,.18)",
                        ["--drop" as string]: `-${(Math.floor(i / COLS) + 1) * 110}%`,
                      }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-[16rem] grid-cols-3 gap-1.5">
          {Array.from({ length: 9 }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={cell(i) === "." ? `Square ${i + 1}` : cell(i) === "0" ? "X" : "O"}
              disabled={!myTurn || cell(i) !== "." || ctx.busy}
              onClick={() => ctx.send({ t: "cell", i })}
              className={"grid aspect-square place-items-center rounded-xl border-2 " + (winSet.has(i) ? "border-ink bg-elevated" : "border-line bg-bg") + (myTurn && cell(i) === "." ? " active:bg-elevated" : "")}
            >
              {cell(i) === "0" ? <XMark /> : cell(i) === "1" ? <OMark /> : null}
            </button>
          ))}
        </div>
      )}
      {four ? (
        <p className="mt-2 flex justify-center gap-4 text-xs text-muted">
          {[0, 1].map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-full" style={{ background: s === 0 ? SIDE[0] : "#f2c14e" }} />
              {game.seats[s] ? ctx.name(game.seats[s]) : "Whoever's next"}
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-2 flex justify-center gap-4 text-xs text-muted">
          <span>✕ {ctx.name(game.seats[0])}</span>
          <span>◯ {game.seats[1] ? ctx.name(game.seats[1]) : "Whoever's next"}</span>
        </p>
      )}
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} extra={game.draws ? <span>Draws {game.draws}</span> : null} />
    </div>
  );
}

function XMark() {
  return (
    <svg viewBox="0 0 40 40" className="size-[62%]" aria-hidden="true">
      <path d="M9 9 L31 31 M31 9 L9 31" stroke={SIDE[0]} strokeWidth={6} strokeLinecap="round" />
    </svg>
  );
}
function OMark() {
  return (
    <svg viewBox="0 0 40 40" className="size-[62%]" aria-hidden="true">
      <circle cx={20} cy={20} r={12} fill="none" stroke={SIDE[1]} strokeWidth={6} />
    </svg>
  );
}

// ---- Cryptid duel

function Critter({ id, size, color }: { id: DuelPick; size: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const scale = window.devicePixelRatio || 1;
    el.width = size * scale;
    el.height = size * scale;
    const g = el.getContext("2d");
    if (!g) return;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    paintYouMarker(g, id, color, size);
  }, [id, size, color]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}
// From the map characters' palette (the painter only takes those).
const CRITTER_COLOR: Record<DuelPick, string> = { bigfoot: "#e07a3d", ufo: "#9ed68a", jackalope: "#e2b15a" };

function Duel({ ctx, game }: { ctx: Ctx; game: DuelGame }) {
  const seat = game.seats.indexOf(ctx.me);
  const mine = seat >= 0 ? game.picks[seat] : null;
  // Not seated yet but about to be (the second seat's free): the other side is the first seat.
  const theirs = seat >= 0 ? game.picks[seat === 0 ? 1 : 0] : game.seats.length < 2 ? game.picks[0] : null;
  const canPick = !game.end && !mine && (seat >= 0 || game.seats.length < 2);
  const score = [0, 1].map((s) => game.rounds.filter((r) => r.w === s).length);
  const last = game.rounds[game.rounds.length - 1];
  const other = game.seats.find((who) => who !== ctx.me) ?? opponent(ctx);
  const lastLine = last
    ? last.w === -1
      ? `Both picked ${DUEL_PICKS.find((p) => p.id === last.a)?.name}. A tie!`
      : DUEL_PICKS.find((p) => p.id === (last.w === 0 ? last.a : last.b))?.how
    : null;
  const status = game.end
    ? game.seats[game.end.seat] === ctx.me
      ? "You win the duel!"
      : `${ctx.name(game.seats[game.end.seat])} wins the duel`
    : mine
      ? `Waiting on ${other ? ctx.name(other) : "a challenger"}…`
      : theirs
        ? `${ctx.name(other)} picked. Your move!`
        : "Pick your fighter";
  return (
    <div>
      <Status>{status}</Status>
      <div className="mb-3 flex items-center justify-center gap-3 font-serif text-2xl tabular-nums">
        <span style={{ color: SIDE[0] }}>{score[0]}</span>
        <span className="text-sm text-faint">first to {game.to}</span>
        <span style={{ color: SIDE[1] }}>{score[1]}</span>
      </div>
      {last ? (
        <div className="mb-3 rounded-xl bg-bg p-2">
          <div className="flex items-center justify-center gap-3">
            <span className={last.w === 1 ? "opacity-40" : ""}>
              <Critter id={last.a} size={compactSize(ctx, 44, 56)} color={CRITTER_COLOR[last.a]} />
            </span>
            <span className="text-xs text-faint">vs</span>
            <span className={last.w === 0 ? "opacity-40" : ""}>
              <Critter id={last.b} size={compactSize(ctx, 44, 56)} color={CRITTER_COLOR[last.b]} />
            </span>
          </div>
          <p className="mt-1 text-center text-xs text-muted">{lastLine}</p>
        </div>
      ) : null}
      {!game.end ? (
        <div className="grid grid-cols-3 gap-2">
          {DUEL_PICKS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={!canPick || ctx.busy}
              onClick={() => ctx.send({ t: "duel", pick: p.id })}
              className={"flex flex-col items-center gap-1 rounded-xl border-2 py-2 text-xs " + (mine === p.id ? "border-ink bg-elevated" : "border-line bg-bg") + (canPick ? " active:bg-elevated" : " opacity-70")}
            >
              <Critter id={p.id} size={compactSize(ctx, 40, 56)} color={CRITTER_COLOR[p.id]} />
              {p.name}
            </button>
          ))}
        </div>
      ) : (
        <Again ctx={ctx} label="Rematch" />
      )}
      {!game.rounds.length && !game.end ? <p className="mt-2 text-center text-[11px] leading-snug text-faint">Bigfoot stomps the jackalope. The jackalope outruns the UFO. The UFO beams up Bigfoot.</p> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}

/** In a chat of two, the other person (before they've joined in). */
function opponent(ctx: Ctx) {
  const rest = ctx.play.people.filter((p) => p.id !== ctx.me);
  return rest.length === 1 ? rest[0].id : undefined;
}

const compactSize = (ctx: Ctx, small: number, big: number) => (ctx.compact ? small : big);

// ---- Hot or cold

type UsMap = { w: number; h: number; paths: Record<string, string> };
let mapJob: Promise<UsMap> | null = null;
function useUsMap() {
  const [map, setMap] = useState<UsMap | null>(null);
  useEffect(() => {
    mapJob ??= import("@/lib/hunt-usmap.json").then((m) => (m.default ?? m) as UsMap);
    void mapJob.then(setMap);
  }, []);
  return map;
}

export const HEAT: Record<Heat, { label: string; color: string; emoji: string }> = {
  found: { label: "Found it!", color: "#3a9d5d", emoji: "🎯" },
  fire: { label: "On fire", color: "#d7263d", emoji: "🔥" },
  hot: { label: "Hot", color: "#f46036", emoji: "🌶️" },
  warm: { label: "Warm", color: "#f2a541", emoji: "☀️" },
  cool: { label: "Cool", color: "#7fb3e6", emoji: "🌤️" },
  cold: { label: "Cold", color: "#3d8fd4", emoji: "🧊" },
  freezing: { label: "Freezing", color: "#8f9fb3", emoji: "🥶" },
};
const FULL = { x: 75, y: 18, w: 795, h: 500 };
type View = { x: number; y: number; w: number; h: number };
/** As close as you can zoom: about a county across. */
const MIN_W = 40;
const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** A view kept to the map's shape and inside the lower 48. */
function fitView(v: { x: number; y: number; w: number }): View {
  const w = clampTo(v.w, MIN_W, FULL.w);
  const h = (w * FULL.h) / FULL.w;
  return { x: clampTo(v.x, FULL.x, FULL.x + FULL.w - w), y: clampTo(v.y, FULL.y, FULL.y + FULL.h - h), w, h };
}
const viewAround = (c: { x: number; y: number }, w: number) => fitView({ x: c.x - w / 2, y: c.y - (w * FULL.h) / FULL.w / 2, w });

function HotCold({ ctx, game }: { ctx: Ctx; game: HotColdGame }) {
  const map = useUsMap();
  const svg = useRef<SVGSVGElement>(null);
  const [spot, setSpot] = useState<MapSpot | null>(null);
  // Where the map's looking: the whole lower 48, or zoomed in (pinch, drag, the zoom button, or by itself when you're close).
  const [view, setView] = useState<View>(FULL);
  const viewRef = useRef(view);
  viewRef.current = view;
  const zoom = view.w < FULL.w - 1;
  const hiderId = game.seats[game.hider];
  const seekerSeat = game.hider === 0 ? 1 : 0;
  const seat = game.seats.indexOf(ctx.me);
  const hiding = !game.pin && (seat === game.hider || (seat < 0 && game.hider === 1 && game.seats.length < 2));
  const seeking = Boolean(game.pin) && !game.end && (seat === seekerSeat || (seat < 0 && seekerSeat === 1 && game.seats.length < 2));
  const last = game.guesses[game.guesses.length - 1];
  const showPin = game.pin && game.pin.x >= 0;

  // Close: zoom in around the last guess (a finger is ~10 miles on the whole map).
  useEffect(() => {
    if (last && (last.heat === "fire" || last.heat === "hot") && !game.end && viewRef.current.w > 260) setView(viewAround(last, 260));
    if (game.end) setView(FULL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.guesses.length, game.end]);
  useEffect(() => setSpot(null), [game.guesses.length, Boolean(game.pin)]);

  const centre = spot ?? last ?? null;
  // Pins and dots stay the same size on screen as you zoom (up to a point).
  const r = Math.max(view.w, 120) / 160;

  // ---- Fingers: one drags the map, two pinch it; a tap that doesn't move places the pin.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; from: { x: number; y: number }; view: View; pinch: { mid: { x: number; y: number }; dist: number; view: View } | null } | null>(null);
  const two = () => {
    const [a, b] = [...fingers.current.values()];
    return { mid: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 }, dist: Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y)) };
  };
  function down(event: React.PointerEvent<SVGSVGElement>) {
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      svg.current?.setPointerCapture(event.pointerId);
    } catch {
      /* fine */
    }
    if (fingers.current.size === 1) gesture.current = { moved: false, from: { x: event.clientX, y: event.clientY }, view: viewRef.current, pinch: null };
    else if (fingers.current.size === 2 && gesture.current) {
      gesture.current.moved = true;
      gesture.current.pinch = { ...two(), view: viewRef.current };
    }
  }
  function move(event: React.PointerEvent<SVGSVGElement>) {
    if (!fingers.current.has(event.pointerId) || !gesture.current || !svg.current) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const box = svg.current.getBoundingClientRect();
    const g = gesture.current;
    if (fingers.current.size >= 2 && g.pinch) {
      // Pinch: the point under your fingers stays under them.
      const now = two();
      const v = g.pinch.view;
      const w = clampTo((v.w * g.pinch.dist) / now.dist, MIN_W, FULL.w);
      const mx = v.x + ((g.pinch.mid.x - box.left) / box.width) * v.w;
      const my = v.y + ((g.pinch.mid.y - box.top) / box.height) * v.h;
      const h = (w * FULL.h) / FULL.w;
      setView(fitView({ x: mx - ((now.mid.x - box.left) / box.width) * w, y: my - ((now.mid.y - box.top) / box.height) * h, w }));
      return;
    }
    const dx = event.clientX - g.from.x;
    const dy = event.clientY - g.from.y;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    g.moved = true;
    const k = g.view.w / box.width;
    setView(fitView({ x: g.view.x - dx * k, y: g.view.y - dy * k, w: g.view.w }));
  }
  function up(event: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    const was = fingers.current.size;
    fingers.current.delete(event.pointerId);
    if (was === 1 && g && !g.moved && event.type === "pointerup") tap(event);
    if (fingers.current.size === 1 && g) {
      // From a pinch back to one finger: carry on dragging from here, no jump.
      const [rest] = [...fingers.current.values()];
      gesture.current = { moved: true, from: rest!, view: viewRef.current, pinch: null };
    }
    if (!fingers.current.size) gesture.current = null;
  }
  // A mouse wheel (or a trackpad pinch) zooms on the full-screen board, and anywhere with Ctrl held.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      if (ctx.compact && !event.ctrlKey) return;
      event.preventDefault();
      const box = el.getBoundingClientRect();
      const v = viewRef.current;
      const w = clampTo(v.w * Math.exp(event.deltaY * 0.0025), MIN_W, FULL.w);
      const mx = v.x + ((event.clientX - box.left) / box.width) * v.w;
      const my = v.y + ((event.clientY - box.top) / box.height) * v.h;
      setView(fitView({ x: mx - ((event.clientX - box.left) / box.width) * w, y: my - ((event.clientY - box.top) / box.height) * ((w * FULL.h) / FULL.w), w }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [Boolean(map), ctx.compact]);

  function tap(event: React.PointerEvent<SVGSVGElement>) {
    if (!(hiding || seeking) || ctx.busy) return;
    const el = svg.current;
    // The state under the finger (the map holds on to the finger, so the event's own target is the map).
    const st = document.elementFromPoint(event.clientX, event.clientY)?.getAttribute?.("data-st");
    if (!el || !st) return;
    const m = el.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(m.inverse());
    setSpot({ x: p.x, y: p.y, st });
  }

  const status = game.end
    ? game.end.found
      ? `${ctx.name(game.seats[seekerSeat])} found it in ${game.guesses.length}!`
      : `${ctx.name(hiderId)}'s pin got away`
    : hiding
      ? "Hide a pin somewhere"
      : !game.pin
        ? `${ctx.name(hiderId)} is hiding a pin…`
        : seeking
          ? last
            ? `${HEAT[last.heat].emoji} ${HEAT[last.heat].label}${last.trend === "warmer" ? ", warmer" : last.trend === "colder" ? ", colder" : ""}`
            : "Where's the pin? Tap a guess"
          : `${ctx.name(game.seats[seekerSeat])} is looking…`;

  return (
    <div>
      <Status tone={!game.end && last && game.pin ? HEAT[last.heat].color : undefined}>{status}</Status>
      <div className="relative overflow-hidden rounded-xl border border-line" style={{ background: "#dcebf3" }}>
        {map ? (
          <svg
            ref={svg}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
            className={"block h-auto w-full select-none " + (hiding || seeking ? "cursor-crosshair" : "")}
            // In a chat at the whole map, a drag still scrolls the chat; zoomed in, or full screen, it moves the map.
            style={{ touchAction: zoom || !ctx.compact ? "none" : "pan-y" }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            // The chat leaves it alone: no hold for the message menu, no swipe to reply, while you pinch and drag.
            data-no-swipe=""
            data-testid="hotcold-map"
            data-view={`${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)}`}
            role="img"
            aria-label="Map of the lower 48"
          >
            {Object.entries(map.paths)
              .filter(([st]) => st !== "AK" && st !== "HI" && st !== "PR")
              .map(([st, d]) => (
                <path key={st} d={d} data-st={st} fill={game.end && game.pin?.st === st ? "#efd9a6" : "#f4ecd8"} stroke="#b5a685" strokeWidth={zoom ? 0.6 : 1} vectorEffect="non-scaling-stroke" />
              ))}
            {game.end && showPin && game.pin ? <circle cx={game.pin.x} cy={game.pin.y} r={60 / (3959 / 1070)} fill="#3a9d5d22" stroke="#3a9d5d" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null}
            {game.guesses.map((g, i) => (
              <g key={i} pointerEvents="none">
                <circle cx={g.x} cy={g.y} r={(i === game.guesses.length - 1 ? 5 : 3.6) * r} fill={HEAT[g.heat].color} stroke="#fff" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                {i === game.guesses.length - 1 || game.end ? (
                  <text x={g.x} y={g.y + 1.6 * r} textAnchor="middle" fontSize={4.6 * r} fontWeight={700} fill="#fff" pointerEvents="none">
                    {i + 1}
                  </text>
                ) : null}
              </g>
            ))}
            {showPin && game.pin ? <Pin x={game.pin.x} y={game.pin.y} r={r} color="#1c1915" /> : null}
            {spot ? <Pin x={spot.x} y={spot.y} r={r} color={hiding ? "#1c1915" : "#f46036"} ghost /> : null}
          </svg>
        ) : (
          <div className="grid aspect-[8/5] place-items-center text-sm text-muted">Unfolding the map…</div>
        )}
        {map && (zoom || (centre && !game.end)) ? (
          <button type="button" onClick={() => setView(zoom ? FULL : viewAround(centre!, 260))} className="absolute top-2 right-2 h-8 rounded-full bg-surface/90 px-3 text-xs shadow">
            {zoom ? "Whole map" : "Zoom in"}
          </button>
        ) : null}
        {map && !zoom && (hiding || seeking) ? <p className="pointer-events-none absolute bottom-1.5 left-2 rounded-full bg-surface/80 px-2 py-0.5 text-[10px] text-muted">Pinch to zoom</p> : null}
      </div>
      {hiding || seeking ? (
        <button
          type="button"
          disabled={!spot || ctx.busy}
          onClick={() => spot && ctx.send({ t: hiding ? "hide" : "seek", spot })}
          className="mt-2 h-10 w-full rounded-full bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint"
        >
          {!spot ? (hiding ? "Tap the map to place it" : "Tap the map to guess") : hiding ? `Hide it here (${spot.st})` : `Guess here (${spot.st})`}
        </button>
      ) : null}
      {game.pin && !game.end ? (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
          <span>
            {game.guesses.length} of {game.max} guesses
            {seat === game.hider && last?.mi != null ? ` · last was ${last.mi.toLocaleString()} mi off` : ""}
          </span>
          {seeking ? (
            <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "giveup" })} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1">
              <Flag className="size-3" /> Give up
            </button>
          ) : null}
        </div>
      ) : null}
      {game.end && last?.mi != null ? <p className="mt-2 text-center text-xs text-muted">Closest guess: {Math.min(...game.guesses.map((g) => g.mi ?? Infinity)).toLocaleString()} miles away</p> : null}
      {!game.end && !game.pin ? <HeatKey /> : null}
      {game.end ? <Again ctx={ctx} label="Swap and play again" /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}

function Pin({ x, y, r, color, ghost }: { x: number; y: number; r: number; color: string; ghost?: boolean }) {
  const s = 1.25 * r;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={ghost ? 0.85 : 1} pointerEvents="none">
      <path d="M0 0 C-2 -4 -6 -6 -6 -10 A6 6 0 1 1 6 -10 C6 -6 2 -4 0 0 Z" fill={color} stroke="#fff" strokeWidth={1} />
      <circle cx={0} cy={-10} r={2.2} fill="#fff" />
    </g>
  );
}

function HeatKey() {
  return (
    <p className="mt-2 flex flex-wrap justify-center gap-x-2 gap-y-1 text-[11px] text-faint">
      {(["fire", "hot", "warm", "cool", "cold", "freezing"] as Heat[]).map((h) => (
        <span key={h} className="inline-flex items-center gap-1">
          <span className="size-2 rounded-full" style={{ background: HEAT[h].color }} />
          {HEAT[h].label}
        </span>
      ))}
    </p>
  );
}

// ---- Twenty questions

const ANSWER_WORDS: Record<TwentyAnswer, string> = { yes: "Yes", no: "No", "sort of": "Sort of", dunno: "Not sure", right: "Got it!", wrong: "Nope" };
const ANSWER_TONE: Record<TwentyAnswer, string> = { yes: "#3a9d5d", no: "#d7263d", "sort of": "#e0a640", dunno: "#8f9fb3", right: "#3a9d5d", wrong: "#d7263d" };

function Twenty({ ctx, game }: { ctx: Ctx; game: TwentyGame }) {
  const picking = game.picker === ctx.me;
  const [text, setText] = useState("");
  const [guess, setGuess] = useState(false);
  const [cat, setCat] = useState(0);
  const [idea, setIdea] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const waiting = game.qs.some((q) => q.a === null && q.by === ctx.me);
  const left = game.max - game.qs.length;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [game.qs.length]);

  function surprise(at = cat) {
    const things = TWENTY[at]?.things ?? [];
    setIdea(things[Math.floor(Math.random() * things.length)] ?? null);
  }

  if (!game.secret) {
    if (!picking) return <Status>{ctx.name(game.picker)} is thinking of something…</Status>;
    return (
      <div>
        <Status>Think of something</Status>
        <p className="mb-2 text-center text-xs text-muted">Pick a kind, then type a thing or let the app pick one. Only you'll see it.</p>
        <div className="-mx-1 flex flex-wrap justify-center gap-1.5">
          {TWENTY.map((c, i) => (
            <button
              key={c.cat}
              type="button"
              onClick={() => {
                setCat(i);
                setIdea(null);
              }}
              className={"h-8 rounded-full px-3 text-xs " + (cat === i ? "bg-ink text-bg" : "border border-line text-muted")}
            >
              {c.cat}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={idea ?? text}
            onChange={(e) => {
              setIdea(null);
              setText(e.target.value.slice(0, 60));
            }}
            placeholder="What is it?"
            className="h-10 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-base outline-none"
          />
          <button type="button" aria-label="Pick one for me" onClick={() => surprise()} className="grid size-10 shrink-0 place-items-center rounded-full border border-line">
            <Shuffle className="size-4" />
          </button>
        </div>
        <button
          type="button"
          disabled={ctx.busy || (idea ?? text).trim().length < 2}
          onClick={() => ctx.send({ t: "secret", text: idea ?? text, cat: TWENTY[cat]?.cat ?? "Anything" })}
          className="mt-2 h-10 w-full rounded-full bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint"
        >
          That's my thing
        </button>
        <p className="mt-2 text-center text-[11px] text-faint">{TWENTY.reduce((n, c) => n + c.things.length, 0).toLocaleString()} ideas in the hat</p>
      </div>
    );
  }

  const status = game.end
    ? game.end.by
      ? `${ctx.name(game.end.by)} got it!`
      : picking
        ? "You stumped them!"
        : `${ctx.name(game.picker)} stumped everyone`
    : picking
      ? game.qs.some((q) => q.a === null)
        ? "Answer them"
        : "Waiting for a question…"
      : `It's ${game.cat?.replace(/^(A|An) /, (m) => m.toLowerCase()) ?? "something"}`;

  return (
    <div>
      <Status>{status}</Status>
      {picking || game.end ? (
        <p className="mb-2 text-center text-sm">
          {game.end ? "It was " : "Yours: "}
          <b>{game.secret}</b>
          {!game.end ? <span className="text-faint"> · {game.cat}</span> : null}
        </p>
      ) : null}
      <div ref={list} className={"space-y-1.5 overflow-y-auto " + (ctx.compact ? "max-h-56" : "max-h-[50vh]")}>
        {game.qs.map((q, i) => (
          <div key={i} className="rounded-xl bg-bg px-3 py-2">
            <p className="text-sm">
              <span className="mr-1 text-xs text-faint tabular-nums">{i + 1}.</span>
              {q.guess ? <b>Is it {q.q.replace(/\?$/, "")}?</b> : q.q}
            </p>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs">
              <span className="text-faint">{ctx.name(q.by)}</span>
              {q.a ? (
                <span className="rounded-full px-2 py-0.5 font-medium text-white" style={{ background: ANSWER_TONE[q.a] }}>
                  {ANSWER_WORDS[q.a]}
                </span>
              ) : picking && !game.end ? (
                <span className="flex gap-1">
                  {(q.guess ? (["right", "wrong"] as TwentyAnswer[]) : (["yes", "no", "sort of", "dunno"] as TwentyAnswer[])).map((a) => (
                    <button key={a} type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "answer", i, a })} className="rounded-full border px-2 py-1" style={{ borderColor: ANSWER_TONE[a], color: ANSWER_TONE[a] }}>
                      {ANSWER_WORDS[a]}
                    </button>
                  ))}
                </span>
              ) : (
                <span className="text-faint">Thinking…</span>
              )}
            </div>
          </div>
        ))}
        {!game.qs.length && !picking ? <p className="py-2 text-center text-sm text-muted">Ask a yes-or-no question.</p> : null}
      </div>
      {!picking && !game.end ? (
        <form
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length < 2) return;
            ctx.send({ t: "ask", q: text, guess });
            setText("");
            setGuess(false);
          }}
        >
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 120))}
              disabled={waiting}
              placeholder={waiting ? "Waiting for an answer…" : guess ? "Your guess (a bear?)" : "Is it bigger than a breadbox?"}
              className="h-10 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-base outline-none disabled:opacity-60"
            />
            <button type="submit" disabled={waiting || ctx.busy || text.trim().length < 2} className="h-10 shrink-0 rounded-full bg-ink px-4 text-sm text-bg disabled:bg-elevated disabled:text-faint">
              {guess ? "Guess" : "Ask"}
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={guess} onChange={(e) => setGuess(e.target.checked)} className="size-4 accent-current" />
              It's a guess
            </label>
            <span className="tabular-nums">{left} left</span>
            <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "giveup" })} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1">
              <Flag className="size-3" /> Give up
            </button>
          </div>
        </form>
      ) : null}
      {picking && !game.end ? <p className="mt-2 text-center text-xs text-muted tabular-nums">{left} questions left</p> : null}
      {game.end ? <Again ctx={ctx} label="Next round" /> : null}
      <Tally ctx={ctx} ids={[game.picker]} wins={game.wins} />
    </div>
  );
}

// ---- Would you rather

function Wyr({ ctx, game }: { ctx: Ctx; game: WyrGame }) {
  const [a, b] = wyrQuestion(game);
  const mine = game.picks[ctx.me];
  const picked = mine === 0 || mine === 1;
  const others = Object.entries(game.picks).filter(([who]) => who !== ctx.me);
  const people = ctx.play.people.map((p) => p.id);
  const ready = wyrReady(game, ctx.me, people.includes(ctx.me) ? people : [...people, ctx.me]);
  const waitingFor = people.filter((who) => who !== ctx.me && !(who in game.picks));
  // How often you and each other person picked the same, over the last few.
  const agree = useMemo(() => {
    const out = new Map<string, { same: number; both: number }>();
    for (const round of game.past) {
      const me = round.picks[ctx.me];
      if (me !== 0 && me !== 1) continue;
      for (const [who, side] of Object.entries(round.picks)) {
        if (who === ctx.me || (side !== 0 && side !== 1)) continue;
        const row = out.get(who) ?? { same: 0, both: 0 };
        row.both += 1;
        if (side === me) row.same += 1;
        out.set(who, row);
      }
    }
    return [...out.entries()];
  }, [game.past, ctx.me]);

  const side = (s: 0 | 1, text: string) => {
    const pickers = picked ? Object.entries(game.picks).filter(([, v]) => v === s).map(([who]) => who) : [];
    const chosen = mine === s;
    return (
      <button
        type="button"
        disabled={ctx.busy}
        onClick={() => ctx.send({ t: "pick", side: s })}
        className={"relative flex min-h-24 w-full flex-col items-center justify-center rounded-2xl border-2 px-3 py-3 text-center " + (chosen ? "text-white" : "bg-bg")}
        style={{ borderColor: s === 0 ? SIDE[0] : SIDE[1], background: chosen ? (s === 0 ? SIDE[0] : SIDE[1]) : undefined }}
      >
        <span className={"font-serif leading-snug " + (ctx.compact ? "text-base" : "text-lg")}>{text}</span>
        {pickers.length ? <span className={"mt-1.5 text-xs " + (chosen ? "text-white/90" : "text-muted")}>{pickers.map((who) => ctx.name(who)).join(", ")}</span> : null}
      </button>
    );
  };

  return (
    <div>
      <p className="mb-2 text-center text-[11px] tracking-[0.14em] text-faint uppercase">Would you rather…</p>
      <div className="space-y-2">
        {side(0, a)}
        <p className="text-center text-xs font-semibold text-faint">or</p>
        {side(1, b)}
      </div>
      <p className="mt-2 text-center text-xs text-muted">
        {!picked
          ? others.length
            ? `${others.map(([who]) => ctx.name(who)).join(", ")} picked. Your turn!`
            : "Pick one"
          : !ready
            ? `Waiting for ${waitingFor.map((who) => ctx.name(who)).join(", ") || "the others"} to pick…`
            : others.length
              ? others.every(([, v]) => v === mine)
                ? "Same pick!"
                : "Different picks!"
              : "Picked!"}
      </p>
      <button type="button" disabled={!ready || ctx.busy} onClick={() => ctx.send({ t: "next" })} className="mt-2 h-10 w-full rounded-full bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint">
        Next question
      </button>
      {agree.length ? (
        <p className="mt-2 text-center text-xs text-muted">
          {agree.map(([who, row]) => `You and ${ctx.name(who)} agree ${row.same} of ${row.both}`).join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

// ---- Road trip trivia

/** General trivia: what it's about, and how hard. */
function QuizTopics({ ctx, game }: { ctx: Ctx; game: TriviaGame }) {
  const [level, setLevel] = useState<QuizLevel>(game.level ?? "any");
  const alone = ctx.play.people.length < 2;
  return (
    <div>
      <Status>Pick a topic</Status>
      <p className="-mt-1 mb-3 text-center text-xs text-muted">{alone ? "Ten questions, just you. Send it to a chat to play against friends." : "Ten questions. Everyone answers each one, then the next."}</p>
      <div role="radiogroup" aria-label="How hard" className="mb-3 grid grid-cols-4 gap-1 rounded-full bg-elevated p-1">
        {(["any", "easy", "medium", "hard"] as const).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setLevel(l)} className={"h-8 rounded-full text-xs capitalize " + (level === l ? "bg-surface font-medium text-ink shadow-sm" : "text-muted")}>
            {l === "any" ? "Any" : l}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {QUIZ_TOPICS.map((t) => (
          <button key={t.id} type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "topic", topic: t.id, level })} className={"min-h-11 rounded-xl border border-line bg-bg px-2 py-2 text-sm leading-tight disabled:opacity-50 " + (t.id === "any" ? "col-span-2 font-medium" : "")}>
            {t.name}
          </button>
        ))}
      </div>
      <QuizCredit />
    </div>
  );
}

/** Open Trivia DB's questions are CC BY-SA: say where they're from. */
function QuizCredit() {
  return (
    <p className="mt-3 text-center text-[10px] text-faint">
      Questions from{" "}
      <a href="https://opentdb.com" target="_blank" rel="noreferrer" className="underline">
        Open Trivia DB
      </a>{" "}
      (CC BY-SA 4.0)
    </p>
  );
}

function Trivia({ ctx, game }: { ctx: Ctx; game: TriviaGame }) {
  const quiz = game.k === "quiz";
  if (quiz && !game.topic && !game.qs.length) return <QuizTopics ctx={ctx} game={game} />;
  return <TriviaRound ctx={ctx} game={game} />;
}

function TriviaRound({ ctx, game }: { ctx: Ctx; game: TriviaGame }) {
  const quiz = game.k === "quiz";
  const people = ctx.play.people.map((p) => p.id);
  const q = game.qs[game.n];
  const mine = game.picks[ctx.me];
  const answered = mine !== undefined && mine >= 0;
  const choiceText = (c: string) => (c === "@all" ? (people.length === 2 ? "Both of you" : "All of you") : c.startsWith("@") ? ctx.name(c.slice(1)) : c);
  const scores = [...new Set([...people, ...Object.keys(game.score)])];
  const tally = (
    <p className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted">
      {scores.map((id) => (
        <span key={id}>
          {ctx.name(id)} <b className="text-ink tabular-nums">{game.score[id] ?? 0}</b>
        </span>
      ))}
    </p>
  );
  if (game.end) {
    const best = Math.max(0, ...Object.values(game.score));
    const top = Object.entries(game.score).filter(([, p]) => p === best && best > 0).map(([id]) => id);
    return (
      <div>
        <Status>
          {quiz && people.length < 2
            ? best >= 8
              ? "Brilliant!"
              : best >= 5
                ? "Not bad at all"
                : "Better luck next round"
            : top.length
              ? top.includes(ctx.me)
                ? top.length > 1
                  ? "A tie at the top!"
                  : quiz
                    ? "You win!"
                    : "You know your trips best!"
                : `${top.map((id) => ctx.name(id)).join(" and ")} won`
              : "Nobody scored!"}
        </Status>
        <p className="text-center text-sm text-muted">
          {best} of {game.qs.length} right{quiz && game.topic ? ` · ${QUIZ_TOPICS.find((t) => t.id === game.topic)?.name ?? ""}` : ""}
        </p>
        {tally}
        <Again ctx={ctx} label={quiz ? "Another round, same topic" : "Another round"} />
        {quiz ? (
          <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "topic", topic: null })} className="mt-2 h-10 w-full rounded-full border border-line text-sm disabled:opacity-50">
            New topic
          </button>
        ) : null}
        {people.length > 1 ? <Tally ctx={ctx} ids={people} wins={game.wins} /> : null}
        {quiz ? <QuizCredit /> : null}
      </div>
    );
  }
  if (!q || !q.choices.length) return <Status>Making up questions…</Status>;
  const others = Object.entries(game.picks).filter(([who]) => who !== ctx.me);
  const ready = triviaReady(game, ctx.me, people);
  return (
    <div>
      <p className="mb-1 text-center text-[11px] tracking-[0.14em] text-faint uppercase">
        Question {game.n + 1} of {game.qs.length}
        {q.about === "you" ? " · about your trips" : ""}
        {quiz && game.topic && game.topic !== "any" ? ` · ${QUIZ_TOPICS.find((t) => t.id === game.topic)?.name ?? ""}` : ""}
      </p>
      <p className={"mb-3 text-center font-serif leading-snug " + (ctx.compact ? "text-lg" : "text-xl")}>{q.q}</p>
      <div className="grid gap-1.5">
        {q.choices.map((c, i) => {
          const right = answered && i === q.a;
          const wrong = answered && i === mine && i !== q.a;
          const who = answered ? Object.entries(game.picks).filter(([, p]) => p === i).map(([id]) => ctx.name(id)) : [];
          return (
            <button
              key={i}
              type="button"
              disabled={answered || ctx.busy}
              onClick={() => ctx.send({ t: "choose", pick: i })}
              className={"flex min-h-11 items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm " + (right ? "border-[#3a9d5d] bg-[#3a9d5d] text-white" : wrong ? "border-[#d7263d] bg-[#d7263d]/10" : "border-line bg-bg") + (!answered ? " active:bg-elevated" : "")}
            >
              <span>{choiceText(c)}</span>
              {who.length ? <span className={"shrink-0 text-xs " + (right ? "text-white/90" : "text-muted")}>{who.join(", ")}</span> : null}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs text-muted">
        {!answered
          ? others.length
            ? `${others.map(([who]) => ctx.name(who)).join(", ")} answered. Your turn!`
            : "Pick one"
          : mine === q.a
            ? "Right!"
            : "Not quite."}
        {answered && !ready ? " Waiting on the others…" : ""}
      </p>
      <button type="button" disabled={!ready || ctx.busy} onClick={() => ctx.send({ t: "next" })} className="mt-2 h-10 w-full rounded-full bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint">
        {game.n + 1 < game.qs.length ? "Next question" : "See who won"}
      </button>
      {tally}
    </div>
  );
}

// ---- Draw it

/** Draws strokes on a canvas (0–999 both ways); `upTo`: how many points to draw so far (a replay). */
function paintStrokes(canvas: HTMLCanvasElement, strokes: DrawStroke[], upTo = Infinity) {
  const g = canvas.getContext("2d");
  if (!g) return;
  const size = canvas.width;
  const k = size / 1000;
  g.fillStyle = "#fffdf7";
  g.fillRect(0, 0, size, size);
  g.lineCap = "round";
  g.lineJoin = "round";
  let left = upTo;
  for (const stroke of strokes) {
    if (left <= 0) break;
    const pts = strokePoints(stroke.d);
    const n = Math.min(pts.length / 2, left);
    left -= n;
    g.strokeStyle = DRAW_COLORS[stroke.c] ?? DRAW_COLORS[0]!;
    g.fillStyle = g.strokeStyle;
    g.lineWidth = [0, 6, 14, 34][stroke.w]! * k;
    if (n === 1) {
      g.beginPath();
      g.arc(pts[0]! * k, pts[1]! * k, g.lineWidth / 2, 0, Math.PI * 2);
      g.fill();
      continue;
    }
    g.beginPath();
    g.moveTo(pts[0]! * k, pts[1]! * k);
    for (let i = 1; i < n; i++) g.lineTo(pts[i * 2]! * k, pts[i * 2 + 1]! * k);
    g.stroke();
  }
}

const enc = (v: number) => Math.max(0, Math.min(999, Math.round(v))).toString(36).padStart(2, "0");

function useCanvasSize() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const px = Math.round(c.getBoundingClientRect().width * Math.min(2, window.devicePixelRatio || 1)) || 600;
    c.width = px;
    c.height = px;
  }, []);
  return ref;
}

/** The pad the drawer draws on. */
function DrawPad({ ctx, onSend }: { ctx: Ctx; onSend: (strokes: DrawStroke[]) => void }) {
  const canvas = useCanvasSize();
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(2);
  const live = useRef<{ pts: number[]; c: number; w: number } | null>(null);
  const points = strokes.reduce((n, s) => n + s.d.length / 4, 0);

  const all = () => [...strokes, ...(live.current ? [{ c: live.current.c, w: live.current.w, d: live.current.pts.map(enc).join("") }] : [])];
  useEffect(() => {
    if (canvas.current) paintStrokes(canvas.current, strokes);
  }, [strokes, canvas]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 1000];
  };
  return (
    <div>
      <canvas
        ref={canvas}
        aria-label="Drawing pad"
        data-no-swipe=""
        className="mx-auto block aspect-square w-full max-w-[22rem] touch-none rounded-xl border border-line bg-[#fffdf7]"
        onPointerDown={(e) => {
          if (points > 3800) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const [x, y] = at(e);
          live.current = { pts: [x!, y!], c: color, w: width };
          if (canvas.current) paintStrokes(canvas.current, all());
        }}
        onPointerMove={(e) => {
          const line = live.current;
          if (!line) return;
          const [x, y] = at(e);
          const lx = line.pts[line.pts.length - 2]!;
          const ly = line.pts[line.pts.length - 1]!;
          // Only points far enough apart: a drawing stays small.
          if (Math.hypot(x! - lx, y! - ly) < 6) return;
          line.pts.push(x!, y!);
          if (canvas.current) paintStrokes(canvas.current, all());
        }}
        onPointerUp={() => {
          const line = live.current;
          live.current = null;
          if (line) setStrokes((now) => [...now, { c: line.c, w: line.w, d: line.pts.map(enc).join("") }]);
        }}
        onPointerCancel={() => {
          live.current = null;
          if (canvas.current) paintStrokes(canvas.current, strokes);
        }}
      />
      <div className="mx-auto mt-2 flex max-w-[22rem] flex-wrap items-center justify-center gap-1.5">
        {DRAW_COLORS.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${i + 1}`}
            aria-pressed={color === i}
            onClick={() => setColor(i)}
            className={"size-7 rounded-full border " + (color === i ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "border-line")}
            style={{ background: c }}
          />
        ))}
      </div>
      <div className="mx-auto mt-2 flex max-w-[22rem] items-center justify-center gap-1.5">
        {[1, 2, 3].map((w) => (
          <button key={w} type="button" aria-label={["Thin", "Medium", "Thick"][w - 1]} aria-pressed={width === w} onClick={() => setWidth(w)} className={"grid size-9 place-items-center rounded-full " + (width === w ? "bg-elevated" : "")}>
            <span className="rounded-full bg-ink" style={{ width: [0, 4, 8, 16][w], height: [0, 4, 8, 16][w] }} />
          </button>
        ))}
        <button type="button" aria-label="Undo" disabled={!strokes.length} onClick={() => setStrokes((now) => now.slice(0, -1))} className="grid size-9 place-items-center rounded-full disabled:opacity-40">
          <Undo2 className="size-4" />
        </button>
        <button type="button" aria-label="Clear" disabled={!strokes.length} onClick={() => setStrokes([])} className="grid size-9 place-items-center rounded-full disabled:opacity-40">
          <Eraser className="size-4" />
        </button>
      </div>
      <button
        type="button"
        disabled={!strokes.length || ctx.busy}
        onClick={() => onSend(strokes)}
        className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm text-bg disabled:opacity-50"
      >
        <Send className="size-4" />
        Send it. The minute starts
      </button>
    </div>
  );
}

/** The drawing, played back line by line the first time you see it. */
function DrawingView({ strokes, replay }: { strokes: DrawStroke[]; replay: boolean }) {
  const canvas = useCanvasSize();
  const key = strokes.map((s) => s.d.length).join(".");
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const total = strokes.reduce((n, s) => n + s.d.length / 4, 0);
    if (!replay || typeof window.requestAnimationFrame !== "function") {
      paintStrokes(c, strokes);
      return;
    }
    const ms = Math.min(4000, 600 + total * 6);
    const start = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const done = Math.min(1, (t - start) / ms);
      paintStrokes(c, strokes, Math.ceil(total * done));
      if (done < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, canvas]);
  return <canvas ref={canvas} aria-label="The drawing" className="mx-auto block aspect-square w-full max-w-[22rem] rounded-xl border border-line bg-[#fffdf7]" />;
}

function DrawIt({ ctx, game }: { ctx: Ctx; game: DrawGame }) {
  const drawing = game.drawer === ctx.me;
  const [text, setText] = useState("");
  const [now, setNow] = useState(() => ctx.clock());
  // The minute runs from a guesser's Start (older rounds: from when it was sent).
  const clockFrom = game.startedAt === undefined ? game.sentAt : game.startedAt;
  const started = clockFrom !== null;
  const deadline = clockFrom !== null ? clockFrom + DRAW_SECONDS * 1000 : null;
  const left = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const sentTimeUp = useRef<number | null>(null);
  // Seen this drawing arrive already (no replay when you scroll back to it).
  const seenKey = `draw:${ctx.play.id}:${game.round}`;
  const [replay] = useState(() => {
    try {
      return !sessionStorage.getItem(seenKey);
    } catch {
      return true;
    }
  });
  useEffect(() => {
    if (!game.strokes?.length) return;
    try {
      sessionStorage.setItem(seenKey, "1");
    } catch {
      /* fine */
    }
  }, [game.strokes, seenKey]);

  useEffect(() => {
    if (deadline === null || game.end) return;
    const t = window.setInterval(() => setNow(ctx.clock()), 250);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline, game.end]);
  // Time's up on this phone: say so (once a round; the server checks it really is).
  useEffect(() => {
    if (left === 0 && !game.end && sentTimeUp.current !== game.round) {
      sentTimeUp.current = game.round;
      ctx.send({ t: "timeup" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, game.end, game.round]);

  const scoreIds = [...new Set([game.drawer, ...ctx.play.people.map((p) => p.id)])];
  const word = game.word ?? "";
  const status = game.end
    ? game.end.by
      ? game.end.by === ctx.me
        ? "You got it!"
        : `${ctx.name(game.end.by)} got it!`
      : "Time's up!"
    : !game.word
      ? drawing
        ? "Pick something to draw"
        : `${ctx.name(game.drawer)} is picking something to draw`
      : !game.strokes
        ? drawing
          ? `Draw: ${word}`
          : `${ctx.name(game.drawer)} is drawing…`
        : drawing
          ? started
            ? "They're guessing…"
            : "Sent! Waiting for them to start"
          : started
            ? "What is it?"
            : "Your drawing to guess";

  return (
    <div>
      <Status>{status}</Status>
      {game.end ? <p className="-mt-1 mb-2 text-center text-sm text-muted">It was <b className="text-ink">{word}</b></p> : null}
      {!game.end && game.word && !drawing ? (
        <p aria-label={`${word.replace(/[^_]/g, "").length} letters`} className="-mt-1 mb-2 text-center font-mono text-base tracking-[0.3em] text-muted">
          {word}
        </p>
      ) : null}

      {!game.end && drawing && !game.word ? (
        <div className="grid gap-2">
          {game.choices.map((w, i) => (
            <button key={w} type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "word", i })} className="h-11 rounded-full border border-line bg-bg text-base capitalize active:bg-elevated">
              {w}
            </button>
          ))}
        </div>
      ) : null}

      {!game.end && drawing && game.word && !game.strokes ? <DrawPad ctx={ctx} onSend={(strokes) => ctx.send({ t: "draw", strokes })} /> : null}
      {game.strokes && (drawing || started || game.end) ? <DrawingView strokes={game.strokes} replay={replay && !drawing} /> : null}
      {/* Sent, not started: a blank canvas and Start. The drawing comes (and the minute starts) on the tap. */}
      {game.strokes && !drawing && !started && !game.end ? (
        <div className="mx-auto grid aspect-square w-full max-w-[22rem] place-items-center rounded-xl border border-line bg-white" data-testid="draw-start">
          <div className="grid justify-items-center gap-2 px-4 text-center">
            <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "start" })} className="flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-base font-semibold text-bg disabled:opacity-60">
              <Play className="size-5" aria-hidden="true" /> Start
            </button>
            <p className="text-xs text-[#6b6b6b]">The drawing shows up when you tap, and you get {DRAW_SECONDS} seconds to guess.</p>
          </div>
        </div>
      ) : null}
      {!game.end && !drawing && game.word && !game.strokes ? <p className="py-8 text-center text-sm text-faint">The drawing shows up here when it's sent.</p> : null}

      {left !== null && !game.end ? (
        <div className="mx-auto mt-2 h-1.5 max-w-[22rem] overflow-hidden rounded-full bg-elevated" aria-label={`${left} seconds left`}>
          <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${(left / DRAW_SECONDS) * 100}%`, background: left <= 10 ? "#e8705f" : "#4fae7a" }} />
        </div>
      ) : null}
      {left !== null && !game.end ? <p className="mt-1 text-center text-xs text-muted tabular-nums">{left}s left</p> : null}

      {game.guesses.length ? (
        <ul className="mx-auto mt-2 flex max-w-[22rem] flex-wrap justify-center gap-1.5 text-xs">
          {game.guesses.slice(-12).map((g, i) => (
            <li key={i} className={"rounded-full px-2.5 py-1 " + (g.right ? "bg-[#4fae7a] text-white" : "bg-elevated text-muted")}>
              {ctx.name(g.by)}: {g.text}
            </li>
          ))}
        </ul>
      ) : null}

      {!game.end && !drawing && game.strokes && started ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || ctx.busy) return;
            ctx.send({ t: "guess", text });
            setText("");
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value.slice(0, 40))} placeholder="Your guess" aria-label="Your guess" className="h-10 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-base outline-none" />
          <button type="submit" disabled={!text.trim() || ctx.busy} className="h-10 shrink-0 rounded-full bg-ink px-4 text-sm text-bg disabled:opacity-50">
            Guess
          </button>
        </form>
      ) : null}

      {game.end ? <Again ctx={ctx} label={ctx.play.people.length > 1 ? "Next round" : "Play again"} /> : null}
      <Tally ctx={ctx} ids={scoreIds} wins={game.wins} />
    </div>
  );
}

// ---- Battleship

const COLS_AZ = "ABCDEFGH";
const cellName = (i: number) => `${COLS_AZ[i % SEA]}${Math.floor(i / SEA) + 1}`;

function Sea({
  label,
  ships,
  shots,
  onFire,
  onShip,
  small,
}: {
  label: string;
  ships: number[][];
  shots: { i: number; hit: boolean; sunk?: number[] }[];
  onFire?: (i: number) => void;
  onShip?: (n: number) => void;
  small?: boolean;
}) {
  const shipAt = new Map<number, number>();
  ships.forEach((cells, n) => cells.forEach((c) => shipAt.set(c, n)));
  const shotAt = new Map(shots.map((s) => [s.i, s]));
  const sunk = new Set(shots.flatMap((s) => s.sunk ?? []));
  const last = shots.at(-1)?.i;
  return (
    <div className={"mx-auto w-full " + (small ? "max-w-[11rem]" : "max-w-[20rem]")}>
      <p className="mb-1 text-center text-[11px] tracking-[0.14em] text-faint uppercase">{label}</p>
      <div className="grid gap-0.5 rounded-lg bg-[#1d4f8a] p-1" style={{ gridTemplateColumns: `repeat(${SEA}, 1fr)` }}>
        {Array.from({ length: SEA * SEA }, (_, i) => {
          const ship = shipAt.get(i);
          const shot = shotAt.get(i);
          const fire = onFire && !shot;
          return (
            <button
              key={i}
              type="button"
              aria-label={`${cellName(i)}${shot ? (shot.hit ? ", hit" : ", miss") : ship !== undefined ? ", ship" : ""}`}
              disabled={!fire && !(onShip && ship !== undefined)}
              onClick={() => (fire ? onFire!(i) : ship !== undefined ? onShip?.(ship) : undefined)}
              className={"relative grid aspect-square place-items-center rounded-[3px] " + (fire ? "bg-[#2a64a8] active:bg-[#3a7cc8]" : "bg-[#2a64a8]")}
              style={ship !== undefined ? { background: sunk.has(i) ? "#6b2a24" : "#8a97a6" } : undefined}
            >
              {shot ? (
                shot.hit ? (
                  <span className={"size-[60%] rounded-full bg-[#e8705f] " + (last === i ? "animate-pulse" : "")} />
                ) : (
                  <span className="size-[30%] rounded-full bg-white/70" />
                )
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Ships({ ctx, game }: { ctx: Ctx; game: ShipsGame }) {
  const seat = game.seats.indexOf(ctx.me);
  const canSit = seat < 0 && game.seats.length < 2;
  const mine = seat >= 0 ? game.fleets[seat] : null;
  const them = seat === 0 ? 1 : 0;
  const ready = Boolean(game.fleets[0] && game.fleets[1]);
  const myTurn = ready && !game.end && seat === game.turn;
  const [plan, setPlan] = useState(() => randomFleet());
  const planCells = plan.map((s, n) => shipCells(s.at, FLEET[n]!, s.down) ?? []);
  // Tap a ship to turn it (if it fits that way and doesn't land on another).
  const turn = (n: number) => {
    const s = plan[n]!;
    const cells = shipCells(s.at, FLEET[n]!, !s.down);
    const others = new Set(planCells.filter((_, k) => k !== n).flat());
    if (!cells || cells.some((c) => others.has(c))) return;
    setPlan(plan.map((p, k) => (k === n ? { ...p, down: !p.down } : p)));
  };
  const placing = !game.end && (seat >= 0 || canSit) && !mine;
  const otherName = ctx.name(game.seats[them] ?? opponent(ctx));

  const status = game.end
    ? game.seats[game.end.seat] === ctx.me
      ? "You sank them all!"
      : `${ctx.name(game.seats[game.end.seat])} wins`
    : placing
      ? "Place your ships"
      : !ready
        ? `Waiting for ${otherName} to place ships`
        : myTurn
          ? "Your shot"
          : seat < 0
            ? `${ctx.name(game.seats[game.turn])}'s shot`
            : `${otherName}'s shot`;
  const lastShot = game.shots[game.turn === 0 ? 1 : 0]?.at(-1);

  return (
    <div>
      <Status tone={game.end ? SIDE[game.end.seat] : undefined}>{status}</Status>
      {placing ? (
        <div>
          <Sea label="Your sea" ships={planCells} shots={[]} onShip={turn} />
          <p className="mt-1.5 text-center text-xs text-muted">Tap a ship to turn it.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setPlan(randomFleet())} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm">
              <Shuffle className="size-4" />
              Shuffle
            </button>
            <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "fleet", ships: plan })} className="h-10 flex-1 rounded-full bg-ink text-sm text-bg disabled:opacity-60">
              Ready
            </button>
          </div>
        </div>
      ) : seat >= 0 ? (
        <div className="grid gap-3">
          {lastShot && ready && !game.end ? (
            <p className="-mt-1 text-center text-xs text-muted">
              {game.seats[game.turn === 0 ? 1 : 0] === ctx.me ? "You" : ctx.name(game.seats[game.turn === 0 ? 1 : 0])} fired at {cellName(lastShot.i)}: {lastShot.sunk ? "sunk!" : lastShot.hit ? "hit!" : "miss"}
            </p>
          ) : null}
          <Sea label={`${otherName}'s sea`} ships={game.fleets[them] ?? []} shots={game.shots[seat] ?? []} onFire={myTurn && !ctx.busy ? (i) => ctx.send({ t: "shot", i }) : undefined} />
          <Sea label="Your sea" ships={mine ?? []} shots={game.shots[them] ?? []} small />
        </div>
      ) : (
        <p className="py-4 text-center text-sm text-muted">Two are already playing this one.</p>
      )}
      {game.end && seat >= 0 ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}
