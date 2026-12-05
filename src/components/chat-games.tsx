/**
 * Chat games, played on the board's own screen or right in the chat it was
 * sent to (the same game, kept up to date while it's in view). The rules are
 * src/lib/game-rules.ts; moves go through src/lib/board-play.ts.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Flag, RotateCcw, Shuffle } from "lucide-react";
import { openGame, playGame, type GamePlay } from "@/lib/board-play";
import {
  COLS,
  DUEL_PICKS,
  ROWS,
  dropRow,
  triviaReady,
  type TriviaGame,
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
} from "@/lib/game-rules";
import { TWENTY } from "@/lib/game-decks";
import { paintYouMarker } from "@/lib/you-marker";
import { BoardKindIcon } from "@/components/board-ui";
import { KIND_LOOK } from "@/lib/board-look";

/** The two sides' colours: the first seat and the second. */
const SIDE = ["#e8705f", "#3d8fd4"] as const;

type Ctx = {
  play: GamePlay;
  me: string;
  name: (id: string | null | undefined) => string;
  busy: boolean;
  send: (move: GameMove) => void;
  compact: boolean;
};

/**
 * One game. `compact`: inside a chat bubble (narrower, and a header with
 * what it is, since there's no board screen around it).
 */
export function GameBoard({ id, compact = false }: { id: string; compact?: boolean }) {
  const [play, setPlay] = useState<GamePlay | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(true);
  const version = useRef(-2);

  const take = (next: GamePlay) => {
    // A slow answer from before a newer one shouldn't undo it.
    if (next.version < version.current) return;
    version.current = next.version;
    setPlay(next);
  };

  useEffect(() => {
    let stop = false;
    let timer = 0;
    const pull = async () => {
      if (stop) return;
      if (seen.current && document.visibilityState === "visible") {
        try {
          take(await openGame({ data: { id } }));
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
      if (!was && seen.current) void openGame({ data: { id } }).then(take).catch(() => undefined);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [id]);

  // Quick while it's someone else's move, slower otherwise.
  const pace = useRef(4000);
  useEffect(() => {
    if (!play) return;
    const waiting = waitingOn(play.state);
    const over = "end" in play.state && play.state.end;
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
      })
      .catch((err) => setNote(err instanceof Error ? err.message : "Couldn't play that."))
      .finally(() => setBusy(false));
  }

  const ctx: Ctx | null = play ? { play, me: play.me, name, busy, send, compact } : null;
  return (
    <div ref={box} className={"text-ink " + (compact ? "w-[min(19rem,72vw)] rounded-2xl border border-line bg-surface p-3" : "mx-4 mt-4")}>
      {compact && play ? (
        <div className="mb-2 flex items-center gap-2">
          <BoardKindIcon kind={play.kind} size="sm" />
          <p className="min-w-0 flex-1 truncate text-[11px] tracking-[0.14em] text-faint uppercase">{KIND_LOOK[play.kind].label}</p>
        </div>
      ) : null}
      {gone && !play ? <p className="py-6 text-center text-sm text-muted">{gone}</p> : null}
      {!play && !gone ? <p className="py-10 text-center text-sm text-faint">Setting up the board…</p> : null}
      {ctx ? <Game ctx={ctx} /> : null}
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
      return <Trivia ctx={ctx} game={s} />;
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

function HotCold({ ctx, game }: { ctx: Ctx; game: HotColdGame }) {
  const map = useUsMap();
  const svg = useRef<SVGSVGElement>(null);
  const [spot, setSpot] = useState<MapSpot | null>(null);
  const [zoom, setZoom] = useState(false);
  const hiderId = game.seats[game.hider];
  const seekerSeat = game.hider === 0 ? 1 : 0;
  const seat = game.seats.indexOf(ctx.me);
  const hiding = !game.pin && (seat === game.hider || (seat < 0 && game.hider === 1 && game.seats.length < 2));
  const seeking = Boolean(game.pin) && !game.end && (seat === seekerSeat || (seat < 0 && seekerSeat === 1 && game.seats.length < 2));
  const last = game.guesses[game.guesses.length - 1];
  const showPin = game.pin && game.pin.x >= 0;

  // Close: zoom in around the last guess (a finger is ~10 miles on the whole map).
  useEffect(() => {
    if (last && (last.heat === "fire" || last.heat === "hot") && !game.end) setZoom(true);
    if (game.end) setZoom(false);
  }, [game.guesses.length, game.end]);
  useEffect(() => setSpot(null), [game.guesses.length, Boolean(game.pin)]);

  const centre = spot ?? last ?? null;
  const view = zoom && centre ? { x: Math.max(FULL.x, Math.min(FULL.x + FULL.w - 260, centre.x - 130)), y: Math.max(FULL.y, Math.min(FULL.y + FULL.h - 164, centre.y - 82)), w: 260, h: 164 } : FULL;
  const r = view.w / 160;

  function tap(event: React.PointerEvent<SVGSVGElement>) {
    if (!(hiding || seeking) || ctx.busy) return;
    const el = svg.current;
    const st = (event.target as Element).getAttribute?.("data-st");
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
            className={"block h-auto w-full touch-manipulation " + (hiding || seeking ? "cursor-crosshair" : "")}
            onPointerUp={tap}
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
        {map && centre && !game.end ? (
          <button type="button" onClick={() => setZoom((z) => !z)} className="absolute top-2 right-2 h-8 rounded-full bg-surface/90 px-3 text-xs shadow">
            {zoom ? "Whole map" : "Zoom in"}
          </button>
        ) : null}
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
          : others.length
            ? others.every(([, v]) => v === mine)
              ? "Same pick!"
              : "Different picks!"
            : "Waiting on the others…"}
      </p>
      <button type="button" disabled={!picked || ctx.busy} onClick={() => ctx.send({ t: "next" })} className="mt-2 h-10 w-full rounded-full bg-ink text-sm text-bg disabled:bg-elevated disabled:text-faint">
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

function Trivia({ ctx, game }: { ctx: Ctx; game: TriviaGame }) {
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
        <Status>{top.length ? (top.includes(ctx.me) ? (top.length > 1 ? "A tie at the top!" : "You know your trips best!") : `${top.map((id) => ctx.name(id)).join(" and ")} won`) : "Nobody scored!"}</Status>
        <p className="text-center text-sm text-muted">
          {best} of {game.qs.length} right
        </p>
        {tally}
        <Again ctx={ctx} label="Another round" />
        <Tally ctx={ctx} ids={people} wins={game.wins} />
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
