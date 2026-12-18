// The Play tab of the Cards screen: Your first game, a game against the computer (or carrying on
// one), the table helper for printed cards, and the hints setting.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "@/lib/sheet-back";
import { Check, ChevronDown, Feather, Lightbulb, Printer, Users, X } from "lucide-react";
import { STARTERS, cardOf, isSacred } from "@/lib/sightings/cards";
import { turnSacred, useSacredOn } from "@/lib/sightings/prefs";
import { RIVAL_DECKS } from "@/lib/sightings/rival-decks";
import { AI_LEVELS, type AiLevel } from "@/lib/sightings/ai";
import type { Collection } from "@/lib/sightings/collection";
import { setHintsOn, useHintsOn } from "@/lib/sightings/hints";
import { DraftSheet } from "@/components/sightings/sightings-draft";
import { reportFor } from "@/lib/sightings/report";
import { localHaunt, type LocalHaunt } from "@/lib/sightings/local-haunt";
import { RoadTrip } from "@/components/sightings/sightings-roadtrip";
import { aiName, loadFastDraw, saveFastDraw, loadSolo, newSolo, pickAiDeck, saveSolo, soloRecord, tutorialDone, type SoloSave } from "@/lib/sightings/solo";
import { SoloMatch, PuzzleMatch, TutorialMatch } from "@/components/sightings/sightings-solo";
import { CompanionTable } from "@/components/sightings/sightings-companion";
import { Fan, SG, TableLight } from "@/components/sightings/sightings-theme";

function Panel({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <section className="relative overflow-hidden rounded-2xl text-white shadow-[0_10px_30px_rgba(0,0,0,0.25)]" data-testid={testId}>
      <TableLight hour="dusk" />
      <div className="relative p-4">{children}</div>
    </section>
  );
}

const pill = "h-11 rounded-full px-5 text-[15px] font-semibold";

export function PlayTab({ col, onPrint }: { col: Collection | null; onPrint: () => void }) {
  const [playing, setPlaying] = useState<null | { kind: "tutorial" } | { kind: "solo"; save: SoloSave } | { kind: "companion" } | { kind: "puzzle" }>(null);
  const [, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const done = tutorialDone();
  const saved = loadSolo();
  const record = soloRecord();
  const hintsOn = useHintsOn();
  const sacredOn = useSacredOn();
  const [note, setNote] = useState<string | null>(null);

  const decks = [
    ...STARTERS.map((s) => ({ id: s.id, name: s.name, blurb: s.blurb, cards: s.cards })),
    ...(col?.decks ?? []).map((d) => ({ id: d.id, name: d.name, blurb: "Built by you.", cards: d.cards })),
  ];
  const [level, setLevel] = useState<AiLevel>(done ? "ranger" : "rookie");
  const [mine, setMine] = useState(decks[0]!.id);
  const [theirs, setTheirs] = useState("any");
  const [drafting, setDrafting] = useState(false);
  // Where you are, if you're near a Hunt spot: it becomes a Haunt in games against the computer.
  const [place, setPlace] = useState<LocalHaunt | null>(null);
  useEffect(() => {
    void localHaunt().then(setPlace).catch(() => {});
  }, []);
  const [fastDraw, setFastDraw] = useState(() => loadFastDraw());
  const myDeck = decks.find((d) => d.id === mine) ?? decks[0]!;
  const top = (cards: string[]) =>
    [...new Set(cards)]
      .map(cardOf)
      .filter((c) => c.type === "cryptid")
      .sort((a, b) => b.cost - a.cost)
      .slice(0, 3)
      .map((c) => c.id);

  const start = () => {
    if (!sacredOn && myDeck.cards.some(isSacred)) {
      setNote("This deck has sacred figures, and you play without them. Pick another deck, or turn them on below.");
      return;
    }
    setNote(null);
    const ai = pickAiDeck(myDeck.name, theirs);
    const save = newSolo({ level, myDeck: myDeck.cards, myDeckName: myDeck.name, aiDeck: ai.cards, aiDeckName: ai.name, fastDraw, caught: Object.keys(col?.from.caught ?? {}), place });
    saveSolo(save);
    setPlaying({ kind: "solo", save });
  };
  const close = () => {
    setPlaying(null);
    refresh();
  };

  return (
    <div className="mx-auto max-w-prose space-y-4 px-4 pt-1" data-testid="sg-play">
      {/* This week's field report */}
      {(() => {
        const r = reportFor();
        return (
          <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-report">
            <p className="text-xs text-muted">Field report, week of {new Date(r.week + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}</p>
            <p className="font-serif text-2xl leading-tight">{r.title}</p>
            <p className="mt-1 text-sm text-muted">{r.line}</p>
          </section>
        );
      })()}
      {/* Your first game */}
      <Panel testId="sg-first-game">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-serif text-2xl leading-tight" style={{ color: SG.bone }}>
              Your first game
            </p>
            <p className="mt-1 text-sm leading-snug" style={{ color: SG.mist }}>
              A guided game against Ranger Moss. You learn each rule as you use it, and you win at the end. About ten minutes.
            </p>
          </div>
          {done ? (
            <span className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs" style={{ background: "rgba(216,184,106,0.18)", color: SG.brass }}>
              <Check className="size-3.5" /> Done
            </span>
          ) : null}
        </div>
        <button type="button" onClick={() => setPlaying({ kind: "tutorial" })} className={pill + " mt-3 w-full"} style={done ? { border: "1px solid rgba(239,228,200,0.35)", color: SG.bone } : { background: SG.brass, color: "#1d2a1f" }} data-testid="sg-start-tutorial">
          {done ? "Play it again" : "Start here"}
        </button>
      </Panel>

      {/* A game in progress */}
      {saved && saved.game.phase !== "over" ? (
        <Panel testId="sg-resume">
          <p className="font-serif text-xl" style={{ color: SG.bone }}>
            Your game against {aiName(saved.level)}
          </p>
          <p className="mt-0.5 text-sm" style={{ color: SG.mist }}>
            Turn {saved.game.turn}. Proof: you {saved.game.players[0].proof}, them {saved.game.players[1].proof}.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setPlaying({ kind: "solo", save: saved })} className={pill + " flex-1"} style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-resume-go">
              Carry on
            </button>
            <button
              type="button"
              onClick={() => {
                saveSolo(null);
                refresh();
              }}
              className={pill}
              style={{ border: "1px solid rgba(239,228,200,0.35)", color: SG.bone }}
            >
              Give up
            </button>
          </div>
        </Panel>
      ) : null}

      {/* Against the computer */}
      <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-vs-computer">
        <p className="font-serif text-2xl leading-tight">Play the computer</p>
        <p className="mt-1 text-sm text-muted">On your own, any time, even offline.</p>
        <p className="mt-4 text-sm font-medium">Your opponent</p>
        <div className="mt-2 space-y-2" role="radiogroup" aria-label="Your opponent">
          {AI_LEVELS.map((l) => {
            const r = record[l.id];
            return (
              <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)} className={"flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left " + (level === l.id ? "border-ink bg-elevated" : "border-line")}>
                <span className={"grid size-5 shrink-0 place-items-center rounded-full border " + (level === l.id ? "border-ink" : "border-line")}>{level === l.id ? <span className="size-2.5 rounded-full bg-ink" /> : null}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-lg leading-tight">{l.name}</span>
                  <span className="block text-xs text-muted">{l.line}</span>
                </span>
                {r && r.won + r.lost ? (
                  <span className="shrink-0 text-xs text-muted">
                    Won {r.won} of {r.won + r.lost}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
          <span className="min-w-0">
            <span className="block text-sm font-medium">Fast draw</span>
            <span className="block text-xs text-muted">Both of you draw 2 cards a turn instead of 1.</span>
          </span>
          <input type="checkbox" checked={fastDraw} onChange={(e) => (setFastDraw(e.target.checked), saveFastDraw(e.target.checked))} className="size-5 accent-[#2d4b37]" data-testid="sg-solo-fast-draw" />
        </label>
        <div className="mt-4 grid gap-2">
          <DeckTile
            label="Your deck"
            testId="sg-my-deck"
            value={mine}
            onPick={setMine}
            top={top}
            groups={[
              { title: "Starters", decks: decks.filter((d) => STARTERS.some((x) => x.id === d.id)) },
              { title: "Yours", decks: decks.filter((d) => !STARTERS.some((x) => x.id === d.id)) },
            ]}
          />
          <DeckTile
            label="Their deck"
            testId="sg-their-deck"
            value={theirs}
            onPick={setTheirs}
            top={top}
            groups={[
              { title: "", decks: [{ id: "any", name: "The other starter", blurb: "Whichever starter you're not playing.", cards: [] }] },
              { title: "Starters", decks: STARTERS },
              { title: "The computer's own decks", decks: RIVAL_DECKS },
            ]}
          />
        </div>
        {note ? (
          <p className="mt-3 text-sm text-[#8a3a2c]" role="alert" data-testid="sg-solo-note">
            {note}
          </p>
        ) : null}
        <button type="button" onClick={start} className={pill + " mt-3 w-full bg-ink text-bg"} data-testid="sg-start-solo">
          {saved && saved.game.phase !== "over" ? "Start a new game instead" : `Play ${AI_LEVELS.find((l) => l.id === level)!.name}`}
        </button>
        {place ? (
          <p className="mt-2 text-center text-xs text-muted" data-testid="sg-local-haunt">
            You're near {place.name}: it'll be one of the Haunts.
          </p>
        ) : null}
        <button type="button" onClick={() => setDrafting(true)} className={pill + " mt-2 w-full border border-line"} data-testid="sg-start-draft">
          Draft a deck instead
        </button>
        <p className="mt-1 text-center text-xs text-muted">Open 5 practice packs, keep 20 cards, play with those.</p>
      </section>

      {/* Today's puzzle */}
      <section className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="sg-puzzle-card">
        <div className="min-w-0 flex-1">
          <p className="font-serif text-2xl leading-tight">Today's puzzle</p>
          <p className="mt-1 text-sm text-muted">A table set up mid-game: make your case this turn. A new one every day; every 5th solved earns a pack.</p>
        </div>
        <button type="button" onClick={() => setPlaying({ kind: "puzzle" })} className={pill + " shrink-0 bg-ink text-bg"} data-testid="sg-open-puzzle">
          Solve
        </button>
      </section>

      <Ladder />

      <RoadTrip deck={myDeck} fastDraw={fastDraw} caught={Object.keys(col?.from.caught ?? {})} onPlay={(save) => setPlaying({ kind: "solo", save })} />

      {/* Printed cards */}
      <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-companion-card">
        <p className="font-serif text-2xl leading-tight">Playing with printed cards?</p>
        <p className="mt-1 text-sm text-muted">The table helper keeps score, the Clock, the Sky, Lure and Wounds, and adds up each cryptid's Power for you. One phone on the table is enough.</p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setPlaying({ kind: "companion" })} className={pill + " flex flex-1 items-center justify-center gap-2 bg-ink text-bg"} data-testid="sg-open-companion">
            <Users className="size-4" /> Table helper
          </button>
          <button type="button" onClick={onPrint} className={pill + " flex items-center gap-2 border border-line"}>
            <Printer className="size-4" /> Print
          </button>
        </div>
      </section>

      {/* Hints */}
      <label className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="sg-hints-setting">
        <Lightbulb className="mt-0.5 size-5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Hints at the table</span>
          <span className="block text-sm text-muted">A tip on what to try next, in every game: against the computer and with friends. Turn them off once you know the ropes.</span>
        </span>
        <input type="checkbox" checked={hintsOn} onChange={(e) => setHintsOn(e.target.checked)} className="mt-1 size-5 accent-[#1d3024]" aria-label="Hints at the table" data-testid="sg-hints-toggle" />
      </label>

      {/* Sacred figures */}
      <label className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4" data-testid="sg-sacred-setting">
        <Feather className="mt-0.5 size-5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Sacred figures</span>
          <span className="block text-sm text-muted">
            Cards of figures from the living traditions of Native nations and Native Hawaiians. People feel differently about playing with them, so it's your choice. Off, you won't see or pull their cards, and if you or your rival has them off, neither of you can use them in that game.
          </span>
        </span>
        <input type="checkbox" checked={sacredOn} onChange={(e) => void turnSacred(e.target.checked).catch(() => {})} className="mt-1 size-5 accent-[#1d3024]" aria-label="Play with sacred figures" data-testid="sg-sacred-toggle" />
      </label>

      {playing?.kind === "tutorial" ? (
        <TutorialMatch
          onClose={close}
          onNext={() => {
            setLevel("rookie");
            close();
          }}
        />
      ) : null}
      {drafting ? <DraftSheet level={level} sacred={sacredOn} fastDraw={fastDraw} onClose={() => setDrafting(false)} onPlay={(save) => (setDrafting(false), setPlaying({ kind: "solo", save }))} /> : null}
      {playing?.kind === "solo" ? <SoloMatch start={playing.save} onClose={close} /> : null}
      {playing?.kind === "companion" ? <CompanionTable onClose={close} /> : null}
      {playing?.kind === "puzzle" ? <PuzzleMatch onClose={close} /> : null}
    </div>
  );
}

/** This month's ladder: wins against friends. */
function Ladder() {
  const [data, setData] = useState<{ rows: { id: string; name: string; wins: number; me: boolean }[]; minWins: number } | null>(null);
  useEffect(() => {
    void import("@/lib/sightings/ladder")
      .then((m) => m.monthLadder())
      .then(setData)
      .catch(() => setData({ rows: [], minWins: 3 }));
  }, []);
  const month = new Date().toLocaleString("en-US", { month: "long" });
  return (
    <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-ladder">
      <p className="font-serif text-2xl leading-tight">{month}'s ladder</p>
      <p className="mt-1 text-sm text-muted">Wins against friends this month. Top it at the month's end (with {data?.minWins ?? 3}+ wins) for the Champion card back.</p>
      {data === null ? <p className="mt-2 text-sm text-muted">Loading…</p> : data.rows.length <= 1 ? <p className="mt-2 text-sm text-muted">Add friends in Chats, then send them a game.</p> : null}
      {data && data.rows.length > 1 ? (
        <ol className="mt-2 divide-y divide-line">
          {data.rows.slice(0, 10).map((r, i) => (
            <li key={r.id} className={"flex items-center gap-3 py-1.5 text-sm " + (r.me ? "font-semibold" : "")}>
              <span className="w-5 text-right text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span>
                {r.wins} win{r.wins === 1 ? "" : "s"}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

type PickDeck = { id: string; name: string; blurb: string; cards: string[] };

/**
 * A deck to play: a tile with its cards fanned out, and a sheet of the choices in groups, each with
 * its cards, its name and what it's like (the phone's own dropdown didn't look like the game).
 */
function DeckTile({ label, testId, value, onPick, groups, top }: { label: string; testId: string; value: string; onPick: (id: string) => void; groups: { title: string; decks: PickDeck[] }[]; top: (cards: string[]) => string[] }) {
  const [open, setOpen] = useState(false);
  const all = groups.flatMap((g) => g.decks);
  const now = all.find((d) => d.id === value) ?? all[0]!;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-xl border border-line px-3 py-2 text-left" aria-haspopup="dialog" data-testid={testId}>
        <span className="w-[70px] shrink-0"><Fan ids={now.cards.length ? top(now.cards) : ["back", "back"]} width={30} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted">{label}</span>
          <span className="block truncate font-serif text-lg leading-tight">{now.name}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      {open ? <DeckSheet title={label} value={value} groups={groups} top={top} onClose={() => setOpen(false)} onPick={(id) => (onPick(id), setOpen(false))} /> : null}
    </>
  );
}

function DeckSheet({ title, value, groups, top, onClose, onPick }: { title: string; value: string; groups: { title: string; decks: PickDeck[] }[]; top: (cards: string[]) => string[]; onClose: () => void; onPick: (id: string) => void }) {
  useBackClose(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[95] flex flex-col justify-end bg-black/60" onClick={onClose} role="presentation">
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} className="sg-sheet-up max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)] text-ink" data-testid="sg-deck-sheet">
        <span className="mx-auto mb-3 block h-1 w-10 rounded-full bg-line" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2">
          <p className="font-serif text-2xl leading-tight">{title}</p>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full text-muted">
            <X className="size-5" />
          </button>
        </div>
        {groups
          .filter((g) => g.decks.length)
          .map((g) => (
            <section key={g.title || "top"} className="mt-3">
              {g.title ? <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{g.title}</p> : null}
              <div className="grid gap-1.5" role="radiogroup" aria-label={g.title || title}>
                {g.decks.map((d) => {
                  const on = d.id === value;
                  return (
                    <button key={d.id} type="button" role="radio" aria-checked={on} onClick={() => onPick(d.id)} className={"flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left " + (on ? "border-ink bg-elevated" : "border-line")}>
                      <span className="w-[78px] shrink-0"><Fan ids={d.cards.length ? top(d.cards) : ["back", "back"]} width={34} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-serif text-lg leading-tight">{d.name}</span>
                        <span className="block text-xs text-muted">{d.blurb}</span>
                      </span>
                      <span className={"grid size-5 shrink-0 place-items-center rounded-full border " + (on ? "border-ink" : "border-line")}>{on ? <span className="size-2.5 rounded-full bg-ink" /> : null}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
      </div>
    </div>,
    document.body,
  );
}
