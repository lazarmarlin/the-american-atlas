/**
 * Mad Libs, on its board or in a chat: pick a story (three to choose from, or browse them all by
 * category), fill it in alone or trade words with whoever's in the chat (nobody sees the others'
 * words till the end), then read it out, keep it, and send it on to other chats.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, Send, Shuffle, User, Users } from "lucide-react";
import { madCanFill, type MadStory, type MadlibsGame } from "@/lib/game-rules";
import { TALES, TALE_CATS, askFor, askHint, taleBlanks, taleSegments, talesIn, type TaleCat } from "@/lib/madlibs";
import { shareStory } from "@/lib/board-play";
import { sendBoardTo } from "@/lib/boards";
import { SendToSheet } from "@/components/chat-send";
import type { GameCtx } from "@/components/chat-games";

/** Each person's colour for their words, in order of who joined in. */
const WORD_INK = ["#c2410c", "#2563eb", "#15803d", "#9333ea", "#be123c"];
const catName = (id: string) => TALE_CATS.find((c) => c.id === id)?.name ?? "";

export function MadLibs({ ctx, game }: { ctx: GameCtx; game: MadlibsGame }) {
  if (game.tale === null) return <PickTale ctx={ctx} game={game} />;
  if (!game.done) return <FillIn ctx={ctx} game={game} />;
  return (
    <div>
      <Story ctx={ctx} story={{ tale: game.tale, words: game.words, by: game.by }} />
      <StoryButtons ctx={ctx} which={-1} again />
      <Past ctx={ctx} game={game} />
    </div>
  );
}

// ---- Picking a story

function PickTale({ ctx, game }: { ctx: GameCtx; game: MadlibsGame }) {
  const others = ctx.play.people.filter((p) => p.id !== ctx.me);
  const [mode, setMode] = useState<"solo" | "turns">(others.length ? "turns" : "solo");
  const [browse, setBrowse] = useState(false);
  const [cat, setCat] = useState<TaleCat | "all">("all");
  const pick = (i: number) => ctx.send({ t: "tale", i, mode });
  const list = useMemo(() => talesIn(cat), [cat]);
  return (
    <div>
      <p className="mb-2 text-center font-serif text-lg leading-tight">Pick a story</p>
      <div role="radiogroup" aria-label="Who fills it in" className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-elevated p-1">
        {(
          [
            ["solo", "Just me", User],
            ["turns", "Take turns", Users],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={mode === id}
            onClick={() => setMode(id)}
            className={"flex h-9 items-center justify-center gap-1.5 rounded-full text-sm " + (mode === id ? "bg-surface font-medium text-ink shadow-sm" : "text-muted")}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>
      <p className="-mt-1 mb-3 text-center text-xs text-muted">
        {mode === "solo"
          ? "You fill in every blank, then read it."
          : others.length
            ? `You and ${others.map((p) => p.name).join(", ")} trade words, without seeing each other's. Read it at the end.`
            : "Send this to a chat first: then you can trade words with a friend."}
      </p>
      <div className="space-y-2">
        {game.choices.map((i) => (
          <TaleRow key={i} i={i} disabled={ctx.busy} onPick={() => pick(i)} />
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "shuffle" })} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm disabled:opacity-50">
          <Shuffle className="size-4" />
          Different ones
        </button>
        <button type="button" aria-expanded={browse} onClick={() => setBrowse((v) => !v)} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm">
          <BookOpen className="size-4" />
          All {TALES.length}
          <ChevronDown className={"size-4 transition-transform " + (browse ? "rotate-180" : "")} />
        </button>
      </div>
      {browse ? (
        <div className="mt-3">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Kinds of story">
            {[{ id: "all" as const, name: "All" }, ...TALE_CATS].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={cat === c.id}
                onClick={() => setCat(c.id)}
                className={"h-8 shrink-0 rounded-full px-3 text-xs " + (cat === c.id ? "bg-ink text-bg" : "bg-elevated text-muted")}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className={"space-y-1.5 overflow-y-auto pr-1 " + (ctx.compact ? "max-h-64" : "max-h-[50vh]")}>
            {list.map(({ i }) => (
              <TaleRow key={i} i={i} small disabled={ctx.busy} onPick={() => pick(i)} />
            ))}
          </div>
        </div>
      ) : null}
      <Past ctx={ctx} game={game} />
    </div>
  );
}

function TaleRow({ i, onPick, disabled, small }: { i: number; onPick: () => void; disabled?: boolean; small?: boolean }) {
  const tale = TALES[i]!;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className={"flex w-full items-center gap-3 rounded-xl border border-line bg-bg text-left disabled:opacity-50 " + (small ? "px-3 py-2" : "px-3 py-2.5")}
    >
      <span className="min-w-0 flex-1">
        <span className={"block truncate font-serif " + (small ? "text-sm" : "text-base")}>{tale.t}</span>
        <span className="block text-[11px] text-faint">
          {catName(tale.c)} · {taleBlanks(tale.s).length} words
        </span>
      </span>
    </button>
  );
}

// ---- Filling it in

function FillIn({ ctx, game }: { ctx: GameCtx; game: MadlibsGame }) {
  const tale = TALES[game.tale!]!;
  const blanks = taleBlanks(tale.s);
  const n = game.words.length;
  const ask = blanks[n] ?? "word";
  const people = ctx.play.people.map((p) => p.id);
  const mine = madCanFill(game, ctx.me, people.includes(ctx.me) ? people : [...people, ctx.me]);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // A new blank: an empty box (kept focused, so words come one after another).
  useEffect(() => setText(""), [n]);
  const next = game.mode === "turns" ? [...new Set([game.teller, ...game.by, ...people])].find((w) => w !== (game.by.at(-1) ?? game.teller)) : game.teller;
  const submit = () => {
    if (!text.trim() || ctx.busy) return;
    ctx.send({ t: "fill", text: text.trim() });
    input.current?.focus();
  };
  const yours = game.words.filter((w, i) => w && game.by[i] === ctx.me).length;
  return (
    <div>
      <p className="text-center font-serif text-lg leading-tight">{tale.t}</p>
      <p className="mb-2 text-center text-xs text-muted">
        {n} of {blanks.length} words{game.mode === "turns" ? " · taking turns" : ""}
      </p>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-elevated" aria-hidden="true">
        <div className="h-full rounded-full bg-[#c98a3e] transition-[width] duration-300" style={{ width: `${(n / blanks.length) * 100}%` }} />
      </div>
      {mine ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label htmlFor={`mad-${ctx.play.id}`} className="block text-center font-serif text-2xl leading-tight">
            {askFor(ask)}
          </label>
          {askHint(ask) ? <p className="mt-1 text-center text-xs text-muted">{askHint(ask)}</p> : null}
          <div className="mt-3 flex gap-2">
            <input
              id={`mad-${ctx.play.id}`}
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 40))}
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="next"
              placeholder="Type a word"
              className="h-11 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-base"
            />
            <button type="submit" disabled={!text.trim() || ctx.busy} className="h-11 shrink-0 rounded-full bg-ink px-5 text-sm text-bg disabled:opacity-40">
              {n + 1 === blanks.length ? "Finish" : "Next"}
            </button>
          </div>
          {game.mode === "turns" ? <p className="mt-2 text-center text-[11px] text-faint">Nobody sees your words till the story's read.</p> : null}
        </form>
      ) : (
        <p className="py-3 text-center text-sm text-muted">
          {game.mode === "solo"
            ? `${ctx.name(game.teller)} ${ctx.name(game.teller) === "You" ? "are" : "is"} filling in a story. You'll get to read it.`
            : `Waiting for ${next ? ctx.name(next) : "a friend"} to put in ${askFor(ask).replace(/^[A-Z]/, (c) => c.toLowerCase())}…`}
        </p>
      )}
      {game.mode === "turns" && yours ? <p className="mt-1 text-center text-[11px] text-faint">You've put in {yours}.</p> : null}
      <Past ctx={ctx} game={game} />
    </div>
  );
}

// ---- The story, read out

function Story({ ctx, story }: { ctx: GameCtx; story: MadStory }) {
  const tale = TALES[story.tale];
  if (!tale) return <p className="py-4 text-center text-sm text-muted">That story's gone.</p>;
  const segs = taleSegments(tale.s, story.words);
  // Whose word is whose: by blank, then repeats take the colour of the word they repeat.
  const people = [...new Set(story.by)];
  const several = people.length > 1;
  const inks: string[] = [];
  {
    let n = 0;
    const named = new Map<string, string>();
    for (const m of tale.s.matchAll(/\{([^}#]*)(?:#(\w+))?\}/g)) {
      const ask = m[1]!.trim();
      if (ask) {
        const ink = WORD_INK[people.indexOf(story.by[n] ?? "") % WORD_INK.length] ?? WORD_INK[0]!;
        if (m[2]) named.set(m[2], ink);
        inks.push(ink);
        n++;
      } else inks.push(named.get(m[2] ?? "") ?? WORD_INK[0]!);
    }
  }
  return (
    <article aria-label={`The story: ${tale.t}`}>
      <p className="text-center text-[11px] tracking-[0.14em] text-faint uppercase">{catName(tale.c)}</p>
      <h3 className="mb-2 text-center font-serif text-xl leading-tight">{tale.t}</h3>
      <p className={"rounded-xl bg-[#fffaf0] px-3 py-3 font-serif leading-relaxed text-[#2b2620] dark:bg-elevated dark:text-ink " + (ctx.compact ? "text-[15px]" : "text-base")}>
        {segs.map((seg, i) =>
          i % 2 ? (
            <mark key={i} className="rounded bg-transparent font-semibold underline decoration-2 underline-offset-2" style={{ color: inks[(i - 1) / 2], textDecorationColor: `${inks[(i - 1) / 2]}66` }}>
              {seg}
            </mark>
          ) : (
            <span key={i}>{seg}</span>
          ),
        )}
      </p>
      {several ? (
        <p className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted">
          Words by
          {people.map((who, n) => (
            <span key={who} className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full" style={{ background: WORD_INK[n % WORD_INK.length] }} />
              {ctx.name(who)}
            </span>
          ))}
        </p>
      ) : null}
    </article>
  );
}

function StoryButtons({ ctx, which, again }: { ctx: GameCtx; which: number; again?: boolean }) {
  const [sharing, setSharing] = useState(false);
  // One copy of the story however many chats it's sent to.
  const made = useRef<Promise<{ id: string; title: string }> | null>(null);
  useEffect(() => {
    made.current = null;
  }, [which, ctx.play.version]);
  return (
    <>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setSharing(true)} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm">
          <Send className="size-4" />
          Share
        </button>
        {again ? (
          <button type="button" disabled={ctx.busy} onClick={() => ctx.send({ t: "again" })} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-sm text-bg disabled:opacity-50">
            Another one
          </button>
        ) : null}
      </div>
      {sharing ? (
        <SendToSheet
          label="Send the story"
          hint="They'll get the story in their chat, and can start their own from it."
          onClose={() => setSharing(false)}
          onSend={async (thread) => {
            made.current ??= shareStory({ data: { id: ctx.play.id, which } });
            const copy = await made.current.catch((err: unknown) => {
              made.current = null;
              throw err;
            });
            await sendBoardTo({ data: { id: copy.id, thread, role: "check" } });
          }}
        />
      ) : null}
    </>
  );
}

function Past({ ctx, game }: { ctx: GameCtx; game: MadlibsGame }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!game.past.length) return null;
  return (
    <details className="mt-4 border-t border-line pt-3">
      <summary className="cursor-pointer text-center text-sm text-muted">
        Earlier stories ({game.past.length})
      </summary>
      <div className="mt-2 space-y-1.5">
        {game.past.map((story, n) => (
          <div key={n} className="rounded-xl border border-line bg-bg">
            <button type="button" aria-expanded={open === n} onClick={() => setOpen(open === n ? null : n)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
              <span className="min-w-0 flex-1 truncate font-serif text-sm">{TALES[story.tale]?.t ?? "A story"}</span>
              <ChevronDown className={"size-4 shrink-0 text-faint transition-transform " + (open === n ? "rotate-180" : "")} />
            </button>
            {open === n ? (
              <div className="px-3 pb-3">
                <Story ctx={ctx} story={story} />
                <StoryButtons ctx={ctx} which={n} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </details>
  );
}
