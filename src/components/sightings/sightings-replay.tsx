// A finished game, played back turn by turn from its tape. Your best turn is marked, and can be shared
// as a few lines of what happened.
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Share2, Star, X } from "lucide-react";
import { applySightings, viewSightings, type Move, type Side, type Sightings } from "@/lib/sightings/rules";
import { useBackClose } from "@/lib/sheet-back";
import { SightingsTable } from "@/components/sightings/sightings-table";

type Frame = { turn: number; side: Side; game: Sightings; proof: [number, number]; lines: string[] };

/** The game after each turn, from the tape. */
function framesOf(tape: { start: Sightings; moves: [Side, Move][] }): Frame[] {
  const frames: Frame[] = [];
  let g = tape.start;
  let lines: string[] = [];
  const push = () => frames.push({ turn: g.turn, side: g.active, game: g, proof: [g.players[0].proof, g.players[1].proof], lines });
  push();
  for (const [side, m] of tape.moves) {
    const seen = g.log.length ? g.log[g.log.length - 1] : null;
    try {
      g = applySightings(g, side, m);
    } catch {
      break;
    }
    // New log lines since the last one we'd seen (the log keeps its newest 80).
    let from = 0;
    if (seen) for (let k = g.log.length - 1; k >= 0; k--) if (g.log[k]!.text === seen.text && g.log[k]!.turn === seen.turn) {
      from = k + 1;
      break;
    }
    lines = [...lines, ...g.log.slice(from).map((l) => l.text)];
    if (m.t === "end" || g.phase === "over") {
      push();
      lines = [];
    }
  }
  return frames;
}

export function ReplaySheet({ tape, me, name, onClose }: { tape: { start: Sightings; moves: [Side, Move][] }; me: string; name: (id: string | undefined) => string; onClose: () => void }) {
  useBackClose(onClose);
  const frames = useMemo(() => framesOf(tape), [tape]);
  const mySide = (tape.start.players[0].id === me ? 0 : 1) as Side;
  // Your best turn: the most Proof you gained in one of your turns.
  const best = useMemo(() => {
    let at = -1, gain = 0;
    for (let i = 1; i < frames.length; i++) {
      const d = frames[i]!.proof[mySide] - frames[i - 1]!.proof[mySide];
      if (frames[i - 1]!.side === mySide && d > gain) (gain = d), (at = i);
    }
    return at >= 0 ? { at, gain } : null;
  }, [frames, mySide]);
  const [i, setI] = useState(frames.length - 1);
  const f = frames[i]!;
  const view = useMemo(() => viewSightings({ ...f.game, phase: f.game.phase === "over" ? "over" : "play" }, me), [f, me]);
  const share = async () => {
    if (!best) return;
    const b = frames[best.at]!;
    const text = `My best turn in Sightings (turn ${frames[best.at - 1]!.turn}, +${best.gain} Proof):\n${b.lines.slice(0, 6).join("\n")}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
    } catch {
      /* closed the share sheet */
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[80]" data-testid="sg-replay">
      <SightingsTable view={view} send={() => {}} busy name={name} note={null} onClose={onClose} exitLabel="Close" />
      <div className="pointer-events-auto fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-[85] rounded-2xl bg-black/85 p-3 text-white shadow-2xl">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0} aria-label="Turn before" className="grid size-10 place-items-center rounded-full bg-white/10 disabled:opacity-30" data-testid="sg-replay-prev">
            <ChevronLeft className="size-5" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-sm font-medium">{i === 0 ? "The start" : i === frames.length - 1 ? "The end" : `After turn ${frames[i - 1]!.turn}`}</p>
            <p className="text-xs text-white/70">
              Proof {f.proof[mySide]}–{f.proof[mySide === 0 ? 1 : 0]}
              {best?.at === i ? " · your best turn" : ""}
            </p>
          </div>
          <button type="button" onClick={() => setI((n) => Math.min(frames.length - 1, n + 1))} disabled={i === frames.length - 1} aria-label="Turn after" className="grid size-10 place-items-center rounded-full bg-white/10 disabled:opacity-30" data-testid="sg-replay-next">
            <ChevronRight className="size-5" />
          </button>
        </div>
        {f.lines.length ? <p className="mt-2 line-clamp-3 text-xs text-white/80">{f.lines.slice(-4).join(" ")}</p> : null}
        <div className="mt-2 flex gap-2">
          {best ? (
            <button type="button" onClick={() => setI(best.at)} className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 text-sm" data-testid="sg-replay-best">
              <Star className="size-4" /> Best turn
            </button>
          ) : null}
          {best ? (
            <button type="button" onClick={() => void share()} className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 text-sm" data-testid="sg-replay-share">
              <Share2 className="size-4" /> Share it
            </button>
          ) : null}
          <button type="button" onClick={onClose} aria-label="Close the replay" className="grid size-9 place-items-center rounded-full bg-white/10">
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
