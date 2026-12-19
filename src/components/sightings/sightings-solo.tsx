// SIGHTINGS on this device: a game against the computer, or Your first game (the guided one). Both
// use the same table as games in a chat; the rules run here instead of on the server.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aiMove } from "@/lib/sightings/ai";
import { wagerRand } from "@/lib/sightings/wagers";
import { applySightings, RuleError, taped, viewSightings, type Move, type Sightings } from "@/lib/sightings/rules";
import { aiName, markTutorialDone, newSolo, recordResult, saveSolo, SOLO_YOU, type SoloSave } from "@/lib/sightings/solo";
import { STEPS, TUTORIAL_DONE_TEXT, TUTORIAL_RIVAL_NAME, TUTORIAL_YOU, matches, moveOf, rivalKeeps, tutorialGame } from "@/lib/sightings/tutorial";
import { SightingsTable } from "@/components/sightings/sightings-table";
import { PUZZLE_YOU, dailyPuzzle } from "@/lib/sightings/puzzle";
import { ReplaySheet } from "@/components/sightings/sightings-replay";
import { GuideSheet } from "@/components/sightings/sightings-guide";

/** How long the computer takes over each move, so you can follow it (each move's animation is about
 * a second and a half), and a breath before the first move of its turn. */
const PACE = 1700;
const FIRST_MOVE = 1300;

export function SoloMatch({ start, onClose, onResult }: { start: SoloSave; onClose: () => void; /** The Long Road: told once when the game ends. */ onResult?: (won: boolean, game: Sightings) => void }) {
  const [save, setSave] = useState(start);
  const [note, setNote] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [replay, setReplay] = useState(false);
  const g = save.game;
  const recorded = useRef(g.phase === "over");
  /** The turn the computer's already started moving in. */
  const turnStart = useRef(-1);

  const update = useCallback((game: Sightings) => {
    setSave((s) => {
      const next = { ...s, game };
      // A road encounter isn't the saved solo game: it mustn't replace one you have going. A game
      // for stakes is kept on its own.
      if (s.wager) {
        try {
          localStorage.setItem(`sightings-wager-${s.wager.id}`, JSON.stringify(game));
        } catch {
          // Storage off: it starts over if you leave.
        }
      } else if (!s.road) saveSolo(next);
      return next;
    });
  }, []);

  // The computer: settles its hand, then plays its turns a move at a time.
  useEffect(() => {
    if (g.phase === "over") return;
    const theirs = g.phase === "opening" ? !g.players[1].ready : g.active === 1;
    if (!theirs) return;
    const t = window.setTimeout(() => {
      try {
        const m = save.wager ? aiMove(g, 1, save.level, wagerRand(save.wager.seed, g.tape?.moves.length ?? 0)) : aiMove(g, 1, save.level);
        update(taped(g, 1, m, applySightings(g, 1, m)));
      } catch (err) {
        // Shouldn't happen (it only picks legal moves); end its turn rather than stall.
        if (err instanceof RuleError && g.phase === "play") update(applySightings(g, 1, { t: "end" }));
        else throw err;
      }
    }, g.phase === "opening" ? 200 : turnStart.current === g.turn ? PACE : ((turnStart.current = g.turn), FIRST_MOVE));
    return () => window.clearTimeout(t);
  }, [g, save.level, update]);

  // The result, once. A first win against this opponent earns a pack.
  const [reward, setReward] = useState<string | null>(null);
  useEffect(() => {
    if (g.phase !== "over" || recorded.current) return;
    recorded.current = true;
    if (save.road || save.wager) {
      // A Long Road encounter or a game for stakes: the road settles it (photos, Fear); no packs, no win record.
      onResult?.(g.winner === 0, g);
      return;
    }
    recordResult(save.level, g.winner === 0);
    saveSolo(null);
    if (g.winner === 0 && save.stop)
      void import("@/lib/sightings/campaign")
        .then((m) => m.claimStop({ data: { stop: save.stop! } }))
        .then(async (r) => {
          if (!r.card) return;
          const { cardOf } = await import("@/lib/sightings/cards");
          setReward(`Stop cleared! ${cardOf(r.card).name} joins your collection, and the next stop is open.`);
        })
        .catch(() => {});
    if (g.winner === 0 && g.report)
      void import("@/lib/sightings/market")
        .then((m) => m.claimReportWin({ data: { week: g.report!.week } }))
        .then((r) => r.pack && setReward((was) => `${was ? was + " " : ""}A win under this week's field report: a pack for you.`))
        .catch(() => {});
    if (g.winner === 0 && save.stop) {
      /* the Road Trip's reward is above */
    } else if (g.winner === 0)
      void import("@/lib/sightings/market")
        .then((m) => m.claimSoloWin({ data: { level: save.level } }))
        .then((r) => r.pack && setReward(`Your first win against ${aiName(save.level)}: a pack for you, on the Packs tab.`))
        .catch(() => {});
  }, [g.phase, g.winner, save.level]);

  const send = (m: Move) => {
    try {
      setNote(null);
      update(taped(g, 0, m, applySightings(g, 0, m)));
    } catch (err) {
      if (err instanceof RuleError) setNote(err.message);
      else throw err;
    }
  };
  const view = useMemo(() => viewSightings(g, SOLO_YOU), [g]);
  const rival = save.wager?.rival ?? (save.road && save.aiDeckName ? save.aiDeckName : aiName(save.level));
  const again = () => {
    recorded.current = false;
    setReward(null);
    const next = newSolo(save);
    saveSolo(next);
    setSave(next);
  };

  return (
    <>
      <SightingsTable
        view={view}
        send={send}
        busy={false}
        name={(id) => (id === SOLO_YOU ? "You" : rival)}
        note={note}
        onClose={onClose}
        onHelp={() => setGuide(true)}
        exitLabel={save.road ? "Back to the road" : save.wager ? "Settle up" : "Done"}
        overActions={
          <>
            {reward ? (
              <p className="mx-auto mt-2 max-w-xs text-sm font-medium" data-testid="sg-reward">
                {reward}
              </p>
            ) : null}
            {save.road || save.wager ? null : (
              <button type="button" onClick={again} className="mt-4 mr-2 h-11 rounded-full border border-[#1d3024] px-6" data-testid="sg-again">
                Play again
              </button>
            )}
            {g.tape ? (
              <button type="button" onClick={() => setReplay(true)} className="mt-4 mr-2 h-11 rounded-full border border-[#1d3024] px-6" data-testid="sg-replay-open">
                Replay
              </button>
            ) : null}
          </>
        }
      />
      {guide ? <GuideSheet onClose={() => setGuide(false)} /> : null}
      {replay && g.tape ? <ReplaySheet tape={g.tape} me={SOLO_YOU} name={(id) => (id === SOLO_YOU ? "You" : rival)} onClose={() => setReplay(false)} /> : null}
    </>
  );
}

/** Your first game: the scripted, guided one. */
export function TutorialMatch({ onClose, onNext }: { onClose: () => void; onNext?: () => void }) {
  const [game, setGame] = useState(() => rivalKeeps(tutorialGame()));
  const [at, setAt] = useState(0);
  const step = STEPS[at] ?? null;
  const advance = () => setAt((i) => i + 1);

  // Ranger Moss's turns, a move at a time.
  const [rivalMove, setRivalMove] = useState(0);
  useEffect(() => {
    if (step?.kind !== "rival") return;
    if (rivalMove >= step.plans.length) {
      setRivalMove(0);
      advance();
      return;
    }
    const t = window.setTimeout(() => {
      setGame((g) => applySightings(g, 1, moveOf(g, 1, step.plans[rivalMove]!)));
      setRivalMove((n) => n + 1);
    }, rivalMove === 0 ? 1300 : 1700);
    return () => window.clearTimeout(t);
  }, [step, rivalMove]);

  useEffect(() => {
    if (game.phase === "over") markTutorialDone();
  }, [game.phase]);

  const allow = (m: Move): string | null => {
    if (!step) return null;
    if (step.kind === "say") return "Tap Continue first.";
    if (step.kind === "rival") return "Wait for Ranger Moss to finish their turn.";
    return matches(game, 0, m, step.plan) ? null : `Not that one, not yet. ${step.text}`;
  };
  const send = (m: Move) => {
    setGame((g) => applySightings(g, 0, m));
    advance();
  };
  const coach =
    game.phase === "over"
      ? null
      : step?.kind === "say"
        ? { text: step.text, title: step.title, onContinue: advance }
        : step?.kind === "do"
          ? { text: step.text, glow: step.glow }
          : step?.kind === "rival"
            ? { text: `${TUTORIAL_RIVAL_NAME} is taking their turn…` }
            : null;
  const view = useMemo(() => viewSightings(game, TUTORIAL_YOU), [game]);

  return (
    <SightingsTable
      view={view}
      send={send}
      busy={false}
      name={(id) => (id === TUTORIAL_YOU ? "You" : TUTORIAL_RIVAL_NAME)}
      note={null}
      onClose={onClose}
      coach={coach}
      allow={allow}
      exitLabel="Done"
      overActions={
        <>
          <p className="mx-auto mt-2 max-w-xs text-sm" data-testid="sg-tutorial-done">
            {TUTORIAL_DONE_TEXT}
          </p>
          {onNext ? (
            <button type="button" onClick={onNext} className="mt-4 mr-2 h-11 rounded-full border border-[#1d3024] px-6">
              Play the computer
            </button>
          ) : null}
        </>
      }
    />
  );
}

/** Today's puzzle: make your case this turn. Ending your turn without it is a miss; try again as often as you like. */
export function PuzzleMatch({ onClose }: { onClose: () => void }) {
  const [puzzle] = useState(() => dailyPuzzle());
  const [game, setGame] = useState<Sightings>(() => structuredClone(puzzle.game));
  const [note, setNote] = useState<string | null>(null);
  const [moves, setMoves] = useState(0);
  const [reward, setReward] = useState<string | null>(null);
  const claimed = useRef(false);
  const send = (m: Move) => {
    try {
      setNote(null);
      if (m.t === "end") {
        // Ending the turn without the case: a miss.
        setGame((g) => ({ ...g, phase: "over", winner: 1 }));
        return;
      }
      setGame((g) => applySightings(g, 0, m));
      setMoves((n) => n + 1);
    } catch (err) {
      if (err instanceof RuleError) setNote(err.message);
      else throw err;
    }
  };
  useEffect(() => {
    if (game.phase !== "over" || game.winner !== 0 || claimed.current) return;
    claimed.current = true;
    void import("@/lib/sightings/market")
      .then((m) => m.claimPuzzle({ data: { id: puzzle.id } }))
      .then((r) => setReward(r.solved ? `Solved ${r.solved} puzzle${r.solved === 1 ? "" : "s"} so far${r.pack ? ": a pack for you!" : `. Every 5th earns a pack (${5 - (r.solved % 5)} to go).`}` : null))
      .catch(() => {});
  }, [game.phase, game.winner, puzzle.id]);
  const view = useMemo(() => viewSightings(game, PUZZLE_YOU), [game]);
  const retry = () => {
    setGame(structuredClone(puzzle.game));
    setMoves(0);
    setNote(null);
  };
  const solved = game.phase === "over" && game.winner === 0;
  const share = async () => {
    const text = `Sightings daily puzzle ${puzzle.id}: solved in ${moves} move${moves === 1 ? "" : "s"} (par ${puzzle.par}).`;
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setNote("Copied. Paste it to a friend.");
    } catch {
      /* closed the share sheet */
    }
  };
  return (
    <SightingsTable
      view={view}
      send={send}
      busy={false}
      name={(id) => (id === PUZZLE_YOU ? "You" : "The rival")}
      note={note ?? (game.phase === "play" && moves === 0 ? `Today's puzzle: make your case this turn (it can be done in ${puzzle.par} move${puzzle.par === 1 ? "" : "s"}). A Sighting is a Photo; you need 5 Proof of two kinds, or one of each kind at 4.` : null)}
      onClose={onClose}
      exitLabel="Done"
      overActions={
        solved ? (
          <>
            <p className="mt-2 text-sm">Solved in {moves} move{moves === 1 ? "" : "s"} (par {puzzle.par}).</p>
            {reward ? <p className="mx-auto mt-1 max-w-xs text-sm font-medium" data-testid="sg-puzzle-reward">{reward}</p> : null}
            <button type="button" onClick={() => void share()} className="mt-4 mr-2 h-11 rounded-full border border-[#1d3024] px-6" data-testid="sg-puzzle-share">
              Share
            </button>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm">Not this time: the turn ended without the case.</p>
            <button type="button" onClick={retry} className="mt-4 mr-2 h-11 rounded-full border border-[#1d3024] px-6" data-testid="sg-puzzle-retry">
              Try again
            </button>
          </>
        )
      }
    />
  );
}
