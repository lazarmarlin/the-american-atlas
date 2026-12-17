/**
 * The classic chat games' boards (rules in src/lib/classic-games.ts). Each one plays on its board's
 * own screen or right in the chat it was sent to, through chat-games.tsx's GameBoard.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Anchor, Bird, Camera, Caravan, Coffee, Compass, Delete, Dices, Fish, Flag, Fuel, Mountain, RotateCcw, Shuffle, Signpost, Snowflake, Tent, Tractor, TrainFront, TreePine, Car, type LucideIcon } from "lucide-react";
import type { GameCtx as Ctx } from "@/components/chat-games";
import {
  CATEGORY_COUNT,
  CODE_LENGTH,
  CODE_SIGNS,
  DICE_BOXES,
  DOTS_STATES,
  HANGMAN_PARTS,
  MEMORY_CARDS,
  MEMORY_PICTURES,
  UPPER_BONUS,
  boxLines,
  categoryScores,
  chainLetter,
  checkersMoves,
  diceScore,
  diceTotal,
  dotsLineOn,
  gridPoints,
  gridScores,
  lettersOf,
  reversiFlips,
  reversiMoves,
  type CategoriesGame,
  type CheckersGame,
  type ClassicState,
  type CodesGame,
  type DiceGame,
  type DotsGame,
  type HangmanGame,
  type MancalaGame,
  type MemoryGame,
  type ReversiGame,
  type WordChainGame,
  type WordGridGame,
} from "@/lib/classic-games";
import { STATE_NAMES } from "@/lib/state-names";

/** The two sides' colours (the same as the other games). */
const SIDE = ["#e8705f", "#3d8fd4"] as const;

export function ClassicGame({ ctx, game }: { ctx: Ctx; game: ClassicState }) {
  switch (game.k) {
    case "hangman":
      return <Hangman ctx={ctx} game={game} />;
    case "dots":
      return <Dots ctx={ctx} game={game} />;
    case "checkers":
      return <Checkers ctx={ctx} game={game} />;
    case "reversi":
      return <Reversi ctx={ctx} game={game} />;
    case "mancala":
      return <Mancala ctx={ctx} game={game} />;
    case "memory":
      return <Memory ctx={ctx} game={game} />;
    case "codes":
      return <Codes ctx={ctx} game={game} />;
    case "wordchain":
      return <WordChain ctx={ctx} game={game} />;
    case "categories":
      return <Categories ctx={ctx} game={game} />;
    case "wordgrid":
      return <WordGrid ctx={ctx} game={game} />;
    case "dice":
      return <RoadDice ctx={ctx} game={game} />;
  }
}

// ---------------------------------------------------------------- shared bits

function Status({ children, tone }: { children: ReactNode; tone?: string }) {
  return (
    <p className="mb-2 text-center font-serif text-lg leading-tight" style={tone ? { color: tone } : undefined}>
      {children}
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

function Tally({ ctx, ids, wins, draws }: { ctx: Ctx; ids: string[]; wins: Record<string, number>; draws?: number }) {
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
      {draws ? <span>Draws {draws}</span> : null}
    </p>
  );
}

function others(ctx: Ctx) {
  const rest = ctx.play.people.filter((p) => p.id !== ctx.me);
  return rest.length === 1 ? rest[0]!.id : undefined;
}

/** A two-seat turn game's words: "Your turn", "Sam's turn", who won. */
function turnStatus(ctx: Ctx, game: { seats: string[]; turn: 0 | 1; end: { seat: 0 | 1 | -1 } | null }) {
  const seat = game.seats.indexOf(ctx.me);
  const mine = !game.end && (seat === game.turn || (seat < 0 && game.turn === 1 && game.seats.length < 2));
  if (game.end) return { mine: false, text: game.end.seat === -1 ? "A draw!" : game.seats[game.end.seat] === ctx.me ? "You win!" : `${ctx.name(game.seats[game.end.seat])} wins`, tone: game.end.seat === 0 || game.end.seat === 1 ? SIDE[game.end.seat] : undefined };
  const who = game.seats[game.turn] ?? others(ctx);
  return { mine, text: mine ? "Your turn" : who ? `${ctx.name(who)}'s turn` : "Waiting for someone to play", tone: undefined };
}

/** Which seat I'd be (my seat, or the second one if it's free). */
function mySeat(ctx: Ctx, seats: string[]): 0 | 1 {
  const at = seats.indexOf(ctx.me);
  return at === 1 || (at < 0 && seats.length < 2) ? 1 : 0;
}

function Players({ ctx, seats, marks }: { ctx: Ctx; seats: string[]; marks?: ReactNode[] }) {
  return (
    <p className="mt-2 flex justify-center gap-4 text-xs text-muted">
      {[0, 1].map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          {marks?.[s] ?? <span className="size-3 rounded-full" style={{ background: SIDE[s] }} />}
          {seats[s] ? ctx.name(seats[s]) : "Whoever's next"}
        </span>
      ))}
    </p>
  );
}

const field = "h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-faint";
const primary = "flex h-10 items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm text-bg disabled:opacity-50";
const secondary = "flex h-10 items-center justify-center gap-2 rounded-full border border-line px-4 text-sm disabled:opacity-50";

// ---------------------------------------------------------------- Hangman

const HANGMAN_CATS = ["A place", "A state", "A word", "A food", "An animal", "A movie", "A thing in the car"];

/** The car, a part going wrong with each miss. */
function HangmanCar({ misses }: { misses: number }) {
  const m = (n: number) => misses >= n;
  return (
    <svg viewBox="0 0 220 120" className="mx-auto h-28 w-full max-w-[16rem]" role="img" aria-label={`${misses} things wrong with the car`}>
      <line x1="4" y1="104" x2="216" y2="104" stroke="var(--color-line)" strokeWidth="2" />
      {/* Steam */}
      {m(6) ? (
        <g stroke="var(--color-faint)" strokeWidth="2.5" fill="none" strokeLinecap="round">
          <path d="M180 40 q -6 -8 0 -16 q 6 -8 0 -16" />
          <path d="M192 44 q -6 -8 0 -16 q 6 -8 0 -16" />
        </g>
      ) : null}
      {/* Body */}
      <g transform={m(7) ? "rotate(-6 110 90)" : undefined}>
        <path d="M24 82 L24 66 Q24 60 32 58 L62 52 L84 30 Q88 26 96 26 L146 26 Q154 26 158 32 L174 52 L196 58 Q204 60 204 68 L204 82 Z" fill="#e8705f" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={m(4) ? "M90 34 L110 34 L110 52 L74 52 Z" : "M90 34 L110 34 L110 52 L74 52 Z"} fill="#cfe6f5" stroke="var(--color-ink)" strokeWidth="2" />
        <path d="M118 34 L146 34 L162 52 L118 52 Z" fill="#cfe6f5" stroke="var(--color-ink)" strokeWidth="2" />
        {m(4) ? <path d="M80 50 L88 44 L84 40 L94 36 L98 40 L104 35" stroke="var(--color-ink)" strokeWidth="1.5" fill="none" /> : null}
        {/* Hood up */}
        {m(5) ? <path d="M174 52 L204 30" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" /> : null}
        {/* Bumper */}
        {m(7) ? <rect x="196" y="92" width="18" height="6" rx="2" fill="var(--color-faint)" transform="rotate(20 205 95)" /> : <rect x="198" y="76" width="12" height="7" rx="2" fill="var(--color-faint)" />}
        {/* Muffler */}
        {m(3) ? <path d="M22 84 L8 100" stroke="var(--color-faint)" strokeWidth="5" strokeLinecap="round" /> : <path d="M24 80 L12 80" stroke="var(--color-faint)" strokeWidth="5" strokeLinecap="round" />}
      </g>
      {/* Wheels: flat ones squashed */}
      {[62, 166].map((x, i) =>
        m(i + 1) ? (
          <ellipse key={x} cx={x} cy={96} rx={17} ry={9} fill="var(--color-ink)" />
        ) : (
          <g key={x}>
            <circle cx={x} cy={88} r={16} fill="var(--color-ink)" />
            <circle cx={x} cy={88} r={6} fill="var(--color-faint)" />
          </g>
        ),
      )}
    </svg>
  );
}

function Hangman({ ctx, game }: { ctx: Ctx; game: HangmanGame }) {
  const setter = game.setter === ctx.me;
  const [text, setText] = useState("");
  const [cat, setCat] = useState(HANGMAN_CATS[0]!);
  const [solve, setSolve] = useState("");
  if (!game.secret) {
    if (!setter) return <Status>{ctx.name(game.setter)} is picking a word…</Status>;
    return (
      <div>
        <Status>Pick a word or place</Status>
        <p className="mb-2 text-center text-xs text-muted">They guess it a letter at a time. Seven wrong and the car's towed.</p>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={30} placeholder="Kalamazoo" className={field} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {HANGMAN_CATS.map((c) => (
            <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={"h-8 rounded-full px-3 text-xs " + (cat === c ? "bg-ink text-bg" : "border border-line text-muted")}>
              {c}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={ctx.busy || lettersOf(text).length < 3} onClick={() => ctx.send({ t: "secret", text, cat })} className={primary}>
            Use it
          </button>
          <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "random" })} className={secondary}>
            <Shuffle className="size-4" /> A random place
          </button>
        </div>
      </div>
    );
  }
  const hits = new Set(lettersOf(game.secret));
  const status = game.end
    ? game.end.won
      ? game.end.by === ctx.me
        ? "You got it!"
        : `${ctx.name(game.end.by)} got it!`
      : "Towed! Nobody got it"
    : setter
      ? "They're guessing your word"
      : "Guess a letter";
  return (
    <div>
      <Status tone={game.end ? (game.end.won ? SIDE[1] : SIDE[0]) : undefined}>{status}</Status>
      {game.cat ? <p className="-mt-1 mb-1 text-center text-xs text-muted">{game.cat}</p> : null}
      <HangmanCar misses={game.misses} />
      <p className="mt-1 text-center text-xs text-muted">{game.misses ? HANGMAN_PARTS[game.misses - 1] : "Running fine."} {game.misses}/{game.max}</p>
      <p className="mt-3 text-center font-mono text-2xl tracking-[0.35em] break-words" data-testid="hangman-word">
        {[...game.secret].map((ch, i) => (
          <span key={i} className={setter && /[A-Z]/.test(ch) && game.letters.includes(ch) ? "text-accent" : ""}>
            {ch === " " ? " " : ch}
          </span>
        ))}
      </p>
      {!game.end && !setter ? (
        <>
          <div className="mt-3 grid grid-cols-9 gap-1">
            {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) => {
              const tried = game.letters.includes(ch);
              // A guesser's view only has the letters they've found: a tried letter that's shown is a hit.
              const hit = tried && game.secret!.includes(ch);
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={tried || ctx.busy}
                  onClick={() => ctx.send({ t: "letter", ch })}
                  className={"h-9 rounded-md text-sm font-medium " + (tried ? (hit ? "bg-[#4fae7a]/25 text-ink" : "bg-elevated text-faint line-through") : "border border-line active:bg-elevated")}
                >
                  {ch}
                </button>
              );
            })}
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (lettersOf(solve)) ctx.send({ t: "guess", text: solve });
              setSolve("");
            }}
          >
            <input value={solve} onChange={(e) => setSolve(e.target.value)} placeholder="Solve it (a wrong guess is a miss)" className={field + " h-10 text-sm"} />
            <button type="submit" disabled={ctx.busy || !lettersOf(solve)} className={secondary}>
              Solve
            </button>
          </form>
        </>
      ) : null}
      {setter && !game.end ? (
        <p className="mt-3 text-center text-xs text-muted">
          {game.letters ? (
            <>
              Right: {[...game.letters].filter((ch) => hits.has(ch)).join(" ") || "none yet"} · Wrong: {[...game.letters].filter((ch) => !hits.has(ch)).join(" ") || "none yet"}
            </>
          ) : (
            "No guesses yet."
          )}
        </p>
      ) : null}
      {game.end ? <Again ctx={ctx} label={game.setter === ctx.me ? "Next round" : "Next round"} /> : null}
      <Tally ctx={ctx} ids={[...new Set([game.setter, ...ctx.play.people.map((p) => p.id)])]} wins={game.wins} />
    </div>
  );
}

// ---------------------------------------------------------------- Dots and boxes

function Dots({ ctx, game }: { ctx: Ctx; game: DotsGame }) {
  const st = turnStatus(ctx, game);
  const started = game.lines.includes("1");
  const canShape = (!started || game.end) && (game.seats.length < 2 || game.seats.includes(ctx.me));
  const gap = 34;
  const pad = 14;
  const W = game.w * gap + pad * 2;
  const H = game.h * gap + pad * 2;
  const Hn = (game.h + 1) * game.w;
  const lineXY = (i: number) => {
    if (i < Hn) {
      const r = Math.floor(i / game.w);
      const c = i % game.w;
      return [pad + c * gap, pad + r * gap, pad + (c + 1) * gap, pad + r * gap];
    }
    const j = i - Hn;
    const r = Math.floor(j / (game.w + 1));
    const c = j % (game.w + 1);
    return [pad + c * gap, pad + r * gap, pad + c * gap, pad + (r + 1) * gap];
  };
  const on = useMemo(() => Array.from(game.lines, (_, i) => dotsLineOn(game, i)), [game]);
  const dots = useMemo(() => {
    const set = new Set<string>();
    on.forEach((yes, i) => {
      if (!yes) return;
      const [x1, y1, x2, y2] = lineXY(i);
      set.add(`${x1},${y1}`);
      set.add(`${x2},${y2}`);
    });
    return [...set].map((k) => k.split(",").map(Number) as [number, number]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  const count = (s: string) => game.boxes.split(s).length - 1;
  return (
    <div>
      <Status tone={st.tone}>{st.text}</Status>
      {canShape ? (
        <div className="mb-2 flex flex-wrap items-center justify-center gap-1.5" data-testid="dots-shapes">
          <button type="button" aria-pressed={game.shape === "sq"} onClick={() => ctx.send({ t: "shape", st: "sq" })} className={"h-8 rounded-full px-3 text-xs " + (game.shape === "sq" ? "bg-ink text-bg" : "border border-line text-muted")}>
            Square
          </button>
          <button type="button" onClick={() => ctx.send({ t: "shape", st: "random" })} className="flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs text-muted">
            <Shuffle className="size-3.5" /> A random state
          </button>
          <select
            aria-label="Play on a state"
            value={game.shape === "sq" ? "" : game.shape}
            onChange={(e) => e.target.value && ctx.send({ t: "shape", st: e.target.value })}
            className="h-8 rounded-full border border-line bg-bg px-2 text-xs"
          >
            <option value="">A state…</option>
            {DOTS_STATES.map((s) => (
              <option key={s} value={s}>
                {STATE_NAMES[s] ?? s}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {game.shape !== "sq" ? <p className="mb-1 text-center text-xs text-muted">{STATE_NAMES[game.shape] ?? game.shape}</p> : null}
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[22rem]" role="img" aria-label="Dots and boxes board">
        {[...game.boxes].map((b, i) => {
          if (b !== "0" && b !== "1") return null;
          const r = Math.floor(i / game.w);
          const c = i % game.w;
          return <rect key={`b${i}`} x={pad + c * gap + 3} y={pad + r * gap + 3} width={gap - 6} height={gap - 6} rx={4} fill={SIDE[Number(b)]} opacity={0.35} />;
        })}
        {on.map((yes, i) => {
          if (!yes) return null;
          const [x1, y1, x2, y2] = lineXY(i);
          const drawn = game.lines[i] === "1";
          return (
            <g key={`l${i}`}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={drawn ? (game.last === i ? "var(--color-accent)" : "var(--color-ink)") : "var(--color-line)"} strokeWidth={drawn ? 4 : 1.5} strokeDasharray={drawn ? undefined : "2 4"} strokeLinecap="round" />
              {!drawn && st.mine ? (
                // A finger-sized band around the line to tap.
                <rect
                  x={Math.min(x1, x2) - (x1 === x2 ? 9 : -4)}
                  y={Math.min(y1, y2) - (y1 === y2 ? 9 : -4)}
                  width={x1 === x2 ? 18 : Math.abs(x2 - x1) - 8}
                  height={y1 === y2 ? 18 : Math.abs(y2 - y1) - 8}
                  fill="transparent"
                  className="cursor-pointer"
                  role="button"
                  aria-label={`Line ${i + 1}`}
                  onClick={() => !ctx.busy && ctx.send({ t: "line", i })}
                />
              ) : null}
            </g>
          );
        })}
        {dots.map(([x, y]) => (
          <circle key={`d${x},${y}`} cx={x} cy={y} r={3.5} fill="var(--color-ink)" />
        ))}
      </svg>
      <Players ctx={ctx} seats={game.seats} marks={[0, 1].map((s) => <span key={s} className="rounded px-1.5 text-[11px] font-semibold text-white" style={{ background: SIDE[s] }}>{count(String(s))}</span>)} />
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} draws={game.draws} />
    </div>
  );
}

// ---------------------------------------------------------------- Checkers

function Checkers({ ctx, game }: { ctx: Ctx; game: CheckersGame }) {
  const st = turnStatus(ctx, game);
  const seat = mySeat(ctx, game.seats);
  const [pick, setPick] = useState<number | null>(null);
  const moves = st.mine ? checkersMoves(game.cells, seat, game.chain) : [];
  const from = game.chain ?? pick;
  const targets = new Set(moves.filter(([f]) => f === from).map(([, t]) => t));
  const movable = new Set(moves.map(([f]) => f));
  // Your pieces at the bottom.
  const flip = seat === 1;
  const at = (view: number) => (flip ? 63 - view : view);
  useEffect(() => setPick(null), [game.cells]);
  return (
    <div>
      <Status tone={st.tone}>{st.text}</Status>
      {game.chain !== null && st.mine ? <p className="-mt-1 mb-1 text-center text-xs text-accent">Keep jumping!</p> : null}
      <div className="mx-auto grid w-full max-w-[20rem] grid-cols-8 overflow-hidden rounded-lg border-2 border-ink">
        {Array.from({ length: 64 }, (_, v) => {
          const i = at(v);
          const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
          const ch = game.cells[i]!;
          const target = targets.has(i);
          const can = movable.has(i);
          const last = game.last && (game.last[0] === i || game.last[1] === i);
          return (
            <button
              key={i}
              type="button"
              aria-label={ch === "." ? (target ? "Move here" : "Square") : `${ch.toLowerCase() === "a" ? "Red" : "Blue"} ${ch === ch.toUpperCase() ? "king" : "piece"}`}
              disabled={ctx.busy || !(target || can)}
              onClick={() => {
                if (target && from !== null) ctx.send({ t: "move", from, to: i });
                else if (can) setPick(i === pick ? null : i);
              }}
              className="relative grid aspect-square place-items-center"
              style={{ background: dark ? (last ? "#6b5a3a" : "#5a4636") : "#e8dcc4" }}
            >
              {ch !== "." ? (
                <span
                  className="grid size-[78%] place-items-center rounded-full text-white shadow"
                  style={{ background: ch.toLowerCase() === "a" ? SIDE[0] : SIDE[1], outline: from === i ? "3px solid #fff" : can ? "2px solid rgba(255,255,255,.55)" : undefined }}
                >
                  {ch === "A" || ch === "B" ? "♛" : null}
                </span>
              ) : target ? (
                <span className="size-3 rounded-full bg-white/80" />
              ) : null}
            </button>
          );
        })}
      </div>
      <Players ctx={ctx} seats={game.seats} />
      {!game.end && game.seats.includes(ctx.me) && game.seats.length === 2 ? (
        <button type="button" onClick={() => ctx.send({ t: "giveup" })} className="mx-auto mt-2 flex h-8 items-center gap-1 text-xs text-muted">
          <Flag className="size-3.5" /> Give up
        </button>
      ) : null}
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}

// ---------------------------------------------------------------- Reversi

function Reversi({ ctx, game }: { ctx: Ctx; game: ReversiGame }) {
  const st = turnStatus(ctx, game);
  const seat = mySeat(ctx, game.seats);
  const legal = new Set(st.mine ? reversiMoves(game.cells, seat) : []);
  const count = (s: string) => game.cells.split(s).length - 1;
  return (
    <div>
      <Status tone={st.tone}>{st.text}</Status>
      {game.passed !== null && !game.end ? <p className="-mt-1 mb-1 text-center text-xs text-muted">{ctx.name(game.seats[game.passed])} had no move, so it's {ctx.name(game.seats[game.turn])} again.</p> : null}
      <div className="mx-auto grid w-full max-w-[20rem] grid-cols-8 gap-px rounded-lg bg-[#1f5a3a] p-1">
        {Array.from({ length: 64 }, (_, i) => {
          const v = game.cells[i];
          return (
            <button
              key={i}
              type="button"
              aria-label={v === "." ? (legal.has(i) ? `Play square ${i + 1}` : "Square") : v === "0" ? "Dark piece" : "Light piece"}
              disabled={ctx.busy || !legal.has(i)}
              onClick={() => ctx.send({ t: "cell", i })}
              className="grid aspect-square place-items-center bg-[#2e7a50]"
            >
              {v !== "." ? (
                <span className="size-[80%] rounded-full shadow" style={{ background: v === "0" ? "#1e2019" : "#f4efe4", outline: game.last === i ? `2px solid ${SIDE[0]}` : undefined }} />
              ) : legal.has(i) ? (
                <span className="size-2 rounded-full bg-white/40" title={`${reversiFlips(game.cells, seat, i).length} to turn`} />
              ) : null}
            </button>
          );
        })}
      </div>
      <Players
        ctx={ctx}
        seats={game.seats}
        marks={["#1e2019", "#f4efe4"].map((c, s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className="size-3 rounded-full border border-line" style={{ background: c }} />
            <b className="text-ink tabular-nums">{count(String(s))}</b>
          </span>
        ))}
      />
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} draws={game.draws} />
    </div>
  );
}

// ---------------------------------------------------------------- Mancala

function Stones({ n }: { n: number }) {
  return (
    <span className="flex flex-col items-center">
      <span className="flex max-w-[2.6rem] flex-wrap justify-center gap-0.5">
        {Array.from({ length: Math.min(n, 12) }, (_, i) => (
          <span key={i} className="size-1.5 rounded-full" style={{ background: ["#e8705f", "#3d8fd4", "#e0a640", "#4fae7a"][i % 4] }} />
        ))}
      </span>
      <span className="mt-0.5 text-xs font-semibold tabular-nums">{n}</span>
    </span>
  );
}

function Mancala({ ctx, game }: { ctx: Ctx; game: MancalaGame }) {
  const st = turnStatus(ctx, game);
  const seat = mySeat(ctx, game.seats);
  // Your cups along the bottom, left to right; theirs along the top, right to left.
  const mine = seat === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
  const theirs = seat === 0 ? [12, 11, 10, 9, 8, 7] : [5, 4, 3, 2, 1, 0];
  const myStore = seat === 0 ? 6 : 13;
  const theirStore = seat === 0 ? 13 : 6;
  return (
    <div>
      <Status tone={st.tone}>{st.text}</Status>
      {game.note && !game.end ? <p className="-mt-1 mb-1 text-center text-xs text-accent">{game.note === "again" ? "Last stone in the store: another turn." : "A capture!"}</p> : null}
      <div className="mx-auto flex w-full max-w-[22rem] items-stretch gap-1.5 rounded-2xl bg-[#8a5a3c] p-2">
        <div className="grid w-10 place-items-center rounded-full bg-[#6b4430] text-white" aria-label="Their store">
          <Stones n={game.pits[theirStore]!} />
        </div>
        <div className="grid flex-1 grid-rows-2 gap-1.5">
          <div className="grid grid-cols-6 gap-1.5">
            {theirs.map((p) => (
              <div key={p} className="grid aspect-square place-items-center rounded-full bg-[#6b4430] text-white">
                <Stones n={game.pits[p]!} />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {mine.map((p, n) => (
              <button
                key={p}
                type="button"
                aria-label={`Your cup ${n + 1}: ${game.pits[p]} stones`}
                disabled={!st.mine || ctx.busy || !game.pits[p]}
                onClick={() => ctx.send({ t: "cell", i: n })}
                className={"grid aspect-square place-items-center rounded-full text-white " + (st.mine && game.pits[p] ? "bg-[#4a2e20] ring-2 ring-white/50" : "bg-[#6b4430]")}
              >
                <Stones n={game.pits[p]!} />
              </button>
            ))}
          </div>
        </div>
        <div className="grid w-10 place-items-center rounded-full bg-[#4a2e20] text-white" aria-label="Your store">
          <Stones n={game.pits[myStore]!} />
        </div>
      </div>
      <p className="mt-1 text-center text-[11px] text-muted">Your cups along the bottom; your store on the right. Stones go round to the right.</p>
      <Players ctx={ctx} seats={game.seats} />
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} draws={game.draws} />
    </div>
  );
}

// ---------------------------------------------------------------- Memory match

const PICTURE_ICONS: Record<string, LucideIcon> = { Mountain, Tent, Car, Fuel, Compass, Camera, Coffee, TreePine, Fish, Bird, Signpost, Caravan, Anchor, Snowflake, Tractor, TrainFront };
const PICTURE_COLORS = ["#4fae7a", "#e0a640", "#e8705f", "#3d8fd4", "#8b7ad6", "#c98a3e", "#6b4430", "#2e7a50", "#3d8fd4", "#e36a9a", "#c4473a", "#74aee0", "#2f5fb3", "#6fc3ad", "#a8c47c", "#5a4636"];

function Memory({ ctx, game }: { ctx: Ctx; game: MemoryGame }) {
  const st = turnStatus(ctx, game);
  const count = (s: string) => game.found.split(s).length - 1;
  const fresh = game.up.length >= 2;
  return (
    <div>
      <Status tone={st.tone}>{st.text}</Status>
      {fresh && !game.end ? <p className="-mt-1 mb-1 text-center text-xs text-muted">Not a pair. They go back over on the next turn.</p> : null}
      <div className="mx-auto grid w-full max-w-[20rem] grid-cols-5 gap-1.5">
        {Array.from({ length: MEMORY_CARDS }, (_, i) => {
          const pic = game.deck[i]!;
          const shown = pic >= 0;
          const by = game.found[i];
          const Icon = shown ? PICTURE_ICONS[MEMORY_PICTURES[pic]!] : null;
          return (
            <button
              key={i}
              type="button"
              aria-label={shown ? MEMORY_PICTURES[pic] : "Face-down card"}
              disabled={!st.mine || ctx.busy || by !== "." || (game.up.includes(i) && !fresh)}
              onClick={() => ctx.send({ t: "cell", i })}
              className="grid aspect-[3/4] place-items-center rounded-lg border-2 transition-transform"
              style={{
                background: shown ? "var(--color-surface)" : "repeating-linear-gradient(45deg,#2f5fb3,#2f5fb3 6px,#3d6fc3 6px,#3d6fc3 12px)",
                borderColor: by === "0" || by === "1" ? SIDE[Number(by)] : shown ? "var(--color-ink)" : "transparent",
              }}
            >
              {Icon ? <Icon className="size-7" style={{ color: PICTURE_COLORS[pic % PICTURE_COLORS.length] }} /> : null}
            </button>
          );
        })}
      </div>
      <Players ctx={ctx} seats={game.seats} marks={[0, 1].map((s) => <span key={s} className="rounded px-1.5 text-[11px] font-semibold text-white" style={{ background: SIDE[s] }}>{count(String(s)) / 2}</span>)} />
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} draws={game.draws} />
    </div>
  );
}

// ---------------------------------------------------------------- Code breaker

/** The six road signs, drawn small. */
function Sign({ n, size = 30 }: { n: number; size?: number }) {
  if (n < 0) return <span className="grid place-items-center rounded-md border-2 border-dashed border-line text-faint" style={{ width: size, height: size }}>?</span>;
  const common = { width: size, height: size, viewBox: "0 0 40 40" };
  switch (n) {
    case 0:
      return (
        <svg {...common} aria-label={CODE_SIGNS[0]}>
          <polygon points="12,2 28,2 38,12 38,28 28,38 12,38 2,28 2,12" fill="#c4473a" stroke="#fff" strokeWidth="2" />
          <text x="20" y="24" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">STOP</text>
        </svg>
      );
    case 1:
      return (
        <svg {...common} aria-label={CODE_SIGNS[1]}>
          <polygon points="2,4 38,4 20,36" fill="#fff" stroke="#c4473a" strokeWidth="5" strokeLinejoin="round" />
        </svg>
      );
    case 2:
      return (
        <svg {...common} aria-label={CODE_SIGNS[2]}>
          <polygon points="20,1 39,20 20,39 1,20" fill="#f2c14e" stroke="#1e2019" strokeWidth="2" />
          <path d="M13 26 L17 18 L24 17 L28 12 M24 17 L26 25 M17 18 L15 26" stroke="#1e2019" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 3:
      return (
        <svg {...common} aria-label={CODE_SIGNS[3]}>
          <polygon points="20,1 39,20 20,39 1,20" fill="#f2c14e" stroke="#1e2019" strokeWidth="2" />
          <path d="M16 29 L16 20 Q16 14 22 14 L25 14 M22 10 L26 14 L22 18" stroke="#1e2019" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 4:
      return (
        <svg {...common} aria-label={CODE_SIGNS[4]}>
          <rect x="2" y="2" width="36" height="36" rx="4" fill="#2f5fb3" />
          <rect x="12" y="10" width="11" height="20" rx="1.5" fill="#fff" />
          <path d="M23 14 L28 17 L28 27" stroke="#fff" strokeWidth="2.5" fill="none" />
        </svg>
      );
    default:
      return (
        <svg {...common} aria-label={CODE_SIGNS[5]}>
          <rect x="2" y="2" width="36" height="36" rx="4" fill="#6b4430" />
          <polygon points="8,30 20,10 32,30" fill="#fff" />
          <polygon points="17,30 20,22 23,30" fill="#6b4430" />
        </svg>
      );
  }
}

function CodePicker({ value, onChange }: { value: number[]; onChange: (next: number[]) => void }) {
  return (
    <div>
      <div className="flex justify-center gap-2">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <button key={i} type="button" aria-label={`Slot ${i + 1}`} onClick={() => onChange(value.map((v, j) => (j === i ? -1 : v)))}>
            <Sign n={value[i] ?? -1} size={40} />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-center gap-1.5">
        {CODE_SIGNS.map((label, n) => (
          <button
            key={label}
            type="button"
            aria-label={`Add ${label}`}
            onClick={() => {
              const at = value.findIndex((v) => v < 0);
              if (at >= 0) onChange(value.map((v, j) => (j === at ? n : v)));
            }}
            className="rounded-md p-0.5 active:bg-elevated"
          >
            <Sign n={n} size={32} />
          </button>
        ))}
        <button type="button" aria-label="Clear the last one" onClick={() => {
          const last = value.map((v, i) => (v >= 0 ? i : -1)).filter((i) => i >= 0).pop();
          if (last !== undefined) onChange(value.map((v, j) => (j === last ? -1 : v)));
        }} className="grid w-8 place-items-center text-muted">
          <Delete className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Codes({ ctx, game }: { ctx: Ctx; game: CodesGame }) {
  const setter = game.setter === ctx.me;
  const blank = () => Array(CODE_LENGTH).fill(-1) as number[];
  const [pick, setPick] = useState<number[]>(blank);
  const ready = pick.every((v) => v >= 0);
  useEffect(() => setPick(blank()), [game.tries.length, game.code === null]);
  if (!game.code) {
    if (!setter) return <Status>{ctx.name(game.setter)} is setting a code…</Status>;
    return (
      <div>
        <Status>Set a code of four signs</Status>
        <p className="mb-3 text-center text-xs text-muted">Repeats allowed. They get {game.max} tries; each tells them how many are right, and how many are right but in the wrong spot.</p>
        <CodePicker value={pick} onChange={setPick} />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={!ready || ctx.busy} onClick={() => ctx.send({ t: "code", code: pick })} className={primary}>
            Set it
          </button>
          <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "random" })} className={secondary}>
            <Shuffle className="size-4" /> Random code
          </button>
        </div>
      </div>
    );
  }
  const status = game.end
    ? game.end.cracked
      ? game.end.by === ctx.me
        ? "You cracked it!"
        : `${ctx.name(game.end.by)} cracked it!`
      : "Nobody cracked it"
    : setter
      ? "They're cracking your code"
      : `Crack the code: ${game.max - game.tries.length} tries left`;
  return (
    <div>
      <Status tone={game.end ? (game.end.cracked ? SIDE[1] : SIDE[0]) : undefined}>{status}</Status>
      <div className="mb-2 flex justify-center gap-2" aria-label="The code">
        {game.code.map((n, i) => (
          <Sign key={i} n={n} size={34} />
        ))}
      </div>
      <ul className="mx-auto grid max-w-[18rem] gap-1">
        {game.tries.map((t, i) => (
          <li key={i} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1">
            <span className="w-4 text-xs text-faint tabular-nums">{i + 1}</span>
            <span className="flex gap-1">
              {t.code.map((n, j) => (
                <Sign key={j} n={n} size={24} />
              ))}
            </span>
            <span className="ml-auto flex items-center gap-1" aria-label={`${t.right} right, ${t.close} in the wrong spot`}>
              {Array.from({ length: t.right }, (_, j) => (
                <span key={`r${j}`} className="size-3 rounded-full bg-ink" />
              ))}
              {Array.from({ length: t.close }, (_, j) => (
                <span key={`c${j}`} className="size-3 rounded-full border-2 border-ink" />
              ))}
            </span>
          </li>
        ))}
      </ul>
      {!game.end && !setter ? (
        <div className="mt-3">
          <CodePicker value={pick} onChange={setPick} />
          <button type="button" disabled={!ready || ctx.busy} onClick={() => ctx.send({ t: "try", code: pick })} className={primary + " mt-2 w-full"}>
            Try it
          </button>
          <p className="mt-1 text-center text-[11px] text-muted">● right sign, right spot · ○ right sign, wrong spot</p>
        </div>
      ) : null}
      {game.end ? <Again ctx={ctx} label="Next round" /> : null}
      <Tally ctx={ctx} ids={[...new Set([game.setter, ...ctx.play.people.map((p) => p.id)])]} wins={game.wins} />
    </div>
  );
}

// ---------------------------------------------------------------- Word chain

function WordChain({ ctx, game }: { ctx: Ctx; game: WordChainGame }) {
  const st = turnStatus(ctx, { ...game, end: game.end ? { seat: game.end.seat === 0 ? 1 : 0 } : null });
  const [text, setText] = useState("");
  const need = chainLetter(game);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [game.words.length]);
  return (
    <div>
      <Status tone={st.tone}>{game.end ? `${ctx.name(game.seats[game.end.seat])} gave up. ${st.text}` : st.text}</Status>
      <p className="mb-2 text-center text-xs text-muted">Name a state, county, city or town that starts with the last letter of the one before. No repeats.</p>
      <ul ref={list} className="mx-auto mb-2 grid max-h-48 max-w-[18rem] gap-1 overflow-y-auto">
        {game.words.map((w, i) => {
          const s = game.seats.indexOf(w.by);
          return (
            <li key={i} className={"flex " + (w.by === ctx.me ? "justify-end" : "justify-start")}>
              <span className="rounded-2xl px-3 py-1 text-sm text-white" style={{ background: SIDE[s === 1 ? 1 : 0] }}>
                {w.name}
              </span>
            </li>
          );
        })}
      </ul>
      {!game.end ? (
        <>
          <p className="text-center font-serif text-3xl" aria-label="The letter to start with">
            {need || "Any letter"}
          </p>
          {st.mine ? (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) ctx.send({ t: "say", text });
                setText("");
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={need ? `A place starting with ${need}` : "Any place to start"} className={field + " h-10 text-sm"} />
              <button type="submit" disabled={ctx.busy || !text.trim()} className={primary}>
                Say it
              </button>
            </form>
          ) : null}
          {game.seats.includes(ctx.me) && game.seats.length === 2 ? (
            <button type="button" onClick={() => ctx.send({ t: "giveup" })} className="mx-auto mt-2 flex h-8 items-center gap-1 text-xs text-muted">
              <Flag className="size-3.5" /> I'm stuck: give up
            </button>
          ) : null}
        </>
      ) : (
        <Again ctx={ctx} />
      )}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}

// ---------------------------------------------------------------- Categories

function Categories({ ctx, game }: { ctx: Ctx; game: CategoriesGame }) {
  const seat = mySeat(ctx, game.seats);
  const seated = game.seats.includes(ctx.me) || game.seats.length < 2;
  const both = Boolean(game.answers[0] && game.answers[1]);
  const [list, setList] = useState<string[]>(() => Array(CATEGORY_COUNT).fill(""));
  useEffect(() => setList(Array(CATEGORY_COUNT).fill("")), [game.round]);
  const scores = both ? categoryScores(game) : null;
  const mineIn = Boolean(game.answers[seat]) && game.seats[seat] === ctx.me;
  return (
    <div>
      <Status>
        Letter <span className="font-semibold text-accent">{game.letter}</span>
      </Status>
      {!both ? (
        mineIn || !seated ? (
          <p className="text-center text-sm text-muted">{mineIn ? `Your answers are in. Waiting for ${ctx.name(game.seats[seat === 0 ? 1 : 0] ?? others(ctx))}.` : "Two are playing this round."}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ctx.send({ t: "answers", list });
            }}
          >
            <p className="mb-2 text-center text-xs text-muted">Something for each, starting with {game.letter}. Matching answers don't count.</p>
            <div className="grid gap-2">
              {game.cats.map((c, i) => (
                <label key={c} className="block">
                  <span className="text-xs text-muted">{c}</span>
                  <input value={list[i]} onChange={(e) => setList((cur) => cur.map((v, j) => (j === i ? e.target.value : v)))} maxLength={40} className={field + " h-10 text-sm"} />
                </label>
              ))}
            </div>
            <button type="submit" disabled={ctx.busy} className={primary + " mt-3 w-full"}>
              Done
            </button>
          </form>
        )
      ) : (
        <div>
          <div className="grid grid-cols-[1fr_1fr] gap-x-2 text-xs text-muted">
            {[0, 1].map((s) => (
              <p key={s} className="text-center font-medium" style={{ color: SIDE[s] }}>
                {ctx.name(game.seats[s])} · {scores![s]}
              </p>
            ))}
          </div>
          {game.cats.map((c, i) => (
            <div key={c} className="mt-2">
              <p className="text-[11px] tracking-wide text-faint uppercase">{c}</p>
              <div className="grid grid-cols-2 gap-2">
                {[0, 1].map((s) => {
                  const ans = game.answers[s]![i] ?? "";
                  const key = lettersOf(ans);
                  const struck = game.struck.includes(`${s}:${i}`);
                  const same = key && key === lettersOf(game.answers[s === 0 ? 1 : 0]![i] ?? "");
                  const counts = key.startsWith(game.letter) && !struck && !same;
                  const canStrike = game.seats[s] !== ctx.me && game.seats.includes(ctx.me) && Boolean(ans);
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={!canStrike || ctx.busy}
                      onClick={() => ctx.send({ t: "strike", seat: s, i })}
                      title={canStrike ? (struck ? "Put it back" : "Strike it: not a real one") : undefined}
                      className={"min-h-9 rounded-lg border px-2 py-1 text-left text-sm " + (counts ? "border-line" : "border-transparent bg-elevated text-faint") + (struck ? " line-through" : "")}
                    >
                      {ans || "—"}
                      {same ? <span className="ml-1 text-[10px]">same</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="mt-2 text-center text-[11px] text-muted">Tap one of their answers to strike it if it's not real.</p>
          <Again ctx={ctx} label="Next letter" />
        </div>
      )}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}

// ---------------------------------------------------------------- Word grid

function WordGrid({ ctx, game }: { ctx: Ctx; game: WordGridGame }) {
  const seat = mySeat(ctx, game.seats);
  const seated = game.seats.includes(ctx.me) || game.seats.length < 2;
  const both = Boolean(game.words[0] && game.words[1]);
  const mineIn = Boolean(game.words[seat]) && game.seats[seat] === ctx.me;
  const key = `atlas-grid-${ctx.play.id}-${game.round}`;
  const [startedAt, setStartedAt] = useState<number | null>(() => {
    try {
      const v = sessionStorage.getItem(key);
      return v ? Number(v) : null;
    } catch {
      return null;
    }
  });
  const [found, setFound] = useState<string[]>([]);
  const [path, setPath] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setFound([]);
    setPath([]);
  }, [game.round]);
  useEffect(() => {
    if (!startedAt || mineIn) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [startedAt, mineIn]);
  const left = startedAt ? Math.max(0, game.seconds - Math.floor((now - startedAt) / 1000)) : game.seconds;
  const submit = () => ctx.send({ t: "words", words: found });
  useEffect(() => {
    if (startedAt && left === 0 && !mineIn && !ctx.busy) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left === 0]);
  const word = path.map((i) => (game.grid[i] === "Q" ? "QU" : game.grid[i])).join("");
  const touches = (a: number, b: number) => Math.abs(Math.floor(a / 4) - Math.floor(b / 4)) <= 1 && Math.abs((a % 4) - (b % 4)) <= 1;
  const add = (w: string) => {
    const clean = lettersOf(w);
    if (clean.length >= 3 && !found.includes(clean)) setFound((cur) => [...cur, clean]);
  };
  const scores = both ? gridScores(game) : null;
  const playing = seated && !mineIn && startedAt !== null && !both;

  return (
    <div>
      <Status>{both ? "Round's done" : playing ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left` : "Word grid"}</Status>
      {!both && seated && !mineIn && startedAt === null ? (
        <div className="text-center">
          <p className="mb-3 text-xs text-muted">Two minutes to find words of three letters or more by tracing touching letters (each once). Place names count double; words you both find don't count.</p>
          <button
            type="button"
            onClick={() => {
              const t = Date.now();
              setStartedAt(t);
              try {
                sessionStorage.setItem(key, String(t));
              } catch {
                /* not kept */
              }
            }}
            className={primary + " mx-auto"}
          >
            Start the clock
          </button>
        </div>
      ) : null}
      {(playing || both) ? (
        <div className="mx-auto grid w-full max-w-[15rem] grid-cols-4 gap-1.5">
          {[...game.grid].map((ch, i) => (
            <button
              key={i}
              type="button"
              disabled={!playing}
              onClick={() => {
                if (path.includes(i)) setPath(path.slice(0, path.indexOf(i)));
                else if (!path.length || touches(path.at(-1)!, i)) setPath([...path, i]);
              }}
              className={"grid aspect-square place-items-center rounded-lg border-2 font-serif text-2xl " + (path.includes(i) ? "border-accent bg-accent/15" : "border-line bg-surface")}
            >
              {ch === "Q" ? "Qu" : ch}
            </button>
          ))}
        </div>
      ) : null}
      {playing ? (
        <div className="mt-2">
          <div className="flex gap-2">
            <button type="button" disabled={word.length < 3} onClick={() => { add(word); setPath([]); }} className={primary + " flex-1"}>
              {word ? `Add ${word}` : "Tap letters"}
            </button>
            <button type="button" disabled={!path.length} onClick={() => setPath([])} className={secondary}>
              Clear
            </button>
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add(typed);
              setTyped("");
            }}
          >
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type a word" className={field + " h-10 text-sm"} />
            <button type="submit" className={secondary}>
              Add
            </button>
          </form>
          <p className="mt-2 text-sm">{found.length ? found.join(" · ") : <span className="text-faint">No words yet.</span>}</p>
          <button type="button" disabled={ctx.busy} onClick={submit} className={secondary + " mt-2 w-full"}>
            I'm done ({found.length} {found.length === 1 ? "word" : "words"})
          </button>
        </div>
      ) : null}
      {!both && mineIn ? <p className="mt-2 text-center text-sm text-muted">Your {game.words[seat]!.length} words are in. Waiting for {ctx.name(game.seats[seat === 0 ? 1 : 0] ?? others(ctx))}.</p> : null}
      {!both && !seated ? <p className="text-center text-sm text-muted">Two are playing this round.</p> : null}
      {both ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[0, 1].map((s) => {
            const theirs = new Set((game.words[s === 0 ? 1 : 0] ?? []).map((x) => x.w));
            const canStrike = game.seats[s] !== ctx.me && game.seats.includes(ctx.me);
            return (
              <div key={s}>
                <p className="mb-1 text-center text-xs font-medium" style={{ color: SIDE[s] }}>
                  {ctx.name(game.seats[s])} · {scores![s]}
                </p>
                <ul className="grid gap-0.5">
                  {(game.words[s] ?? []).map((x, i) => {
                    const struck = game.struck.includes(`${s}:${i}`);
                    const shared = theirs.has(x.w);
                    return (
                      <li key={x.w}>
                        <button
                          type="button"
                          disabled={!canStrike || ctx.busy}
                          onClick={() => ctx.send({ t: "strike", seat: s, i })}
                          className={"flex w-full justify-between rounded px-1.5 text-left text-sm " + (struck || shared ? "text-faint line-through" : "")}
                        >
                          <span>{x.w.toLowerCase()}{x.place ? " ★" : ""}</span>
                          <span className="tabular-nums text-xs">{struck || shared ? 0 : gridPoints(x.w, x.place)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          <p className="col-span-2 text-center text-[11px] text-muted">★ a place: double points. Tap one of their words to strike it if it isn't real.</p>
          <div className="col-span-2">
            <Again ctx={ctx} label="New letters" />
          </div>
        </div>
      ) : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} />
    </div>
  );
}

// ---------------------------------------------------------------- Road dice

function Die({ n, held, onClick, disabled }: { n: number; held: boolean; onClick: () => void; disabled: boolean }) {
  const pips: Record<number, [number, number][]> = {
    1: [[2, 2]],
    2: [[1, 1], [3, 3]],
    3: [[1, 1], [2, 2], [3, 3]],
    4: [[1, 1], [1, 3], [3, 1], [3, 3]],
    5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
    6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]],
  };
  return (
    <button type="button" aria-label={`${n}${held ? ", kept" : ""}`} aria-pressed={held} disabled={disabled} onClick={onClick} className={"relative size-12 rounded-xl border-2 bg-surface shadow-sm " + (held ? "-translate-y-1 border-accent" : "border-ink")}>
      <svg viewBox="0 0 4 4" className="absolute inset-1">
        {(pips[n] ?? []).map(([y, x], i) => (
          <circle key={i} cx={x} cy={y} r={0.38} fill="var(--color-ink)" />
        ))}
      </svg>
    </button>
  );
}

function RoadDice({ ctx, game }: { ctx: Ctx; game: DiceGame }) {
  const st = turnStatus(ctx, game);
  const seat = mySeat(ctx, game.seats);
  const [keep, setKeep] = useState<boolean[]>([false, false, false, false, false]);
  useEffect(() => setKeep(game.rolls ? game.held : [false, false, false, false, false]), [game.rolls, game.turn]);
  const canScore = st.mine && game.rolls > 0;
  const totals = game.cards.map((c) => diceTotal(c));
  return (
    <div>
      <Status tone={st.tone}>{st.text}</Status>
      <div className="flex justify-center gap-2">
        {game.dice.map((d, i) => (
          <Die key={i} n={d} held={keep[i]!} disabled={!st.mine || !game.rolls || game.rolls >= 3} onClick={() => setKeep((k) => k.map((v, j) => (j === i ? !v : v)))} />
        ))}
      </div>
      {st.mine ? (
        <button type="button" disabled={ctx.busy || game.rolls >= 3} onClick={() => ctx.send({ t: "roll", keep })} className={primary + " mx-auto mt-3"}>
          <Dices className="size-4" /> {game.rolls ? `Roll again (${3 - game.rolls} left)` : "Roll"}
        </button>
      ) : null}
      {st.mine && game.rolls ? <p className="mt-1 text-center text-[11px] text-muted">Tap dice to keep them, or pick a box below to score.</p> : null}
      <table className="mx-auto mt-3 w-full max-w-[20rem] text-sm">
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-normal">Box</th>
            {[0, 1].map((s) => (
              <th key={s} className="w-16 font-medium" style={{ color: SIDE[s] }}>
                {game.seats[s] ? ctx.name(game.seats[s]) : "—"}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DICE_BOXES.map((label, box) => (
            <tr key={label} className={"border-t border-line " + (box === 6 ? "border-t-2 border-t-ink/30" : "")}>
              <td className="py-1 text-xs">{label}</td>
              {[0, 1].map((s) => {
                const v = game.cards[s]![box];
                const mine = s === seat && canScore && v === null;
                return (
                  <td key={s} className="text-center tabular-nums">
                    {mine ? (
                      <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "score", cat: box })} className="h-7 w-12 rounded-md border border-dashed border-accent text-accent">
                        {diceScore(game.dice, box)}
                      </button>
                    ) : v === null ? (
                      <span className="text-faint">·</span>
                    ) : (
                      v
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t-2 border-ink/30 font-semibold">
            <td className="py-1 text-xs">Total <span className="font-normal text-muted">(+{UPPER_BONUS} for 63 up top)</span></td>
            {totals.map((t, s) => (
              <td key={s} className="text-center tabular-nums">
                {t}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {game.end ? <Again ctx={ctx} /> : null}
      <Tally ctx={ctx} ids={game.seats} wins={game.wins} draws={game.draws} />
    </div>
  );
}
