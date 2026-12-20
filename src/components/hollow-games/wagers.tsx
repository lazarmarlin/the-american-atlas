/**
 * Playing for stakes at Luann's card table (lib/sightings/wagers.ts): pick a regular, a stake and your
 * deck; the server deals and takes the stake; the game plays here; when it's over the server replays it
 * and pays out. Today's tally is always on the table: games left, won, lost, how much more you can lose.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { CARD, GameFrame, GOLD, INK, MUTED, Toast } from "@/components/hollow-games/frame";
import { loadWallet } from "@/lib/hunt-wallet";
import { portraitOf } from "@/lib/hollow-creek";
import { STARTERS } from "@/lib/sightings/cards";
import { CASH_FLOOR, LOSS_CAP, REGULARS, STAKES, WAGERS_A_DAY, payoutOf, type OpenWager, type WagerDay } from "@/lib/sightings/wagers";
import type { SoloSave } from "@/lib/sightings/solo";
import type { Sightings } from "@/lib/sightings/rules";
import * as sfx from "@/lib/sfx";

const SoloMatch = lazy(() => import("@/components/sightings/sightings-solo").then((m) => ({ default: m.SoloMatch })));

type Deck = { id: string; name: string };
const LEVEL_WORD = { rookie: "Easy", ranger: "Steady", hermit: "Tough" } as const;

export function Wagers({ onBack }: { onBack: () => void }) {
  const [day, setDay] = useState<WagerDay | null>(null);
  const [open, setOpen] = useState<OpenWager | null>(null);
  const [decks, setDecks] = useState<Deck[]>(STARTERS.map((s) => ({ id: s.id, name: s.name })));
  const [deck, setDeck] = useState(STARTERS[0]!.id);
  const [who, setWho] = useState(REGULARS[0]!.id);
  const [stake, setStake] = useState<number>(STAKES[0]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [playing, setPlaying] = useState<SoloSave | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    import("@/lib/sightings/wagers")
      .then((m) => m.wagerDay())
      .then((r) => !dead && (setDay(r.day), setOpen(r.open)))
      .catch((e) => !dead && setToast(e instanceof Error ? e.message : "No connection."));
    import("@/lib/sightings/collection")
      .then((m) => m.myCollection())
      .then((c) => !dead && setDecks([...STARTERS.map((s) => ({ id: s.id, name: s.name })), ...c.decks.map((d) => ({ id: d.id, name: d.name }))]))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);

  const regular = REGULARS.find((r) => r.id === who)!;
  const flash = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(null), 3200);
  };
  const play = (w: OpenWager) => {
    const r = REGULARS.find((x) => x.id === w.regular)!;
    let game = w.start;
    try {
      const kept = localStorage.getItem(`sightings-wager-${w.id}`);
      if (kept) game = JSON.parse(kept) as Sightings;
    } catch {
      // Starts from the deal.
    }
    setPlaying({
      v: 1,
      level: w.level,
      myDeck: [],
      myDeckName: w.myDeckName,
      aiDeck: [],
      aiDeckName: w.aiDeckName,
      game,
      started: Date.now(),
      wager: { id: w.id, seed: w.seed, rival: r.name },
    });
  };
  const sit = async () => {
    setBusy(true);
    try {
      const { startWager } = await import("@/lib/sightings/wagers");
      const r = await startWager({ data: { regular: who, stake, deck } });
      setDay(r.day);
      setOpen(r.open);
      void loadWallet();
      sfx.cash();
      play(r.open);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Couldn't sit down.");
    } finally {
      setBusy(false);
    }
  };
  const settle = async (game: Sightings) => {
    if (!open) return;
    try {
      const { settleWager } = await import("@/lib/sightings/wagers");
      const r = await settleWager({ data: { id: open.id, moves: game.tape?.moves ?? [] } });
      try {
        localStorage.removeItem(`sightings-wager-${open.id}`);
      } catch {
        // Fine.
      }
      setDay(r.day);
      setOpen(null);
      void loadWallet();
      const name = REGULARS.find((x) => x.id === open.regular)!.name;
      if (r.result === "won") {
        sfx.cash();
        setSaid(`You beat ${name}. $${r.payout} back to you.`);
      } else if (r.result === "draw") setSaid(`A draw with ${name}. Your $${r.payout} back.`);
      else {
        setSaid(`${name} takes your $${open.stake}.`);
        const { tip } = await import("@/lib/tips");
        tip("wager-loss");
      }
    } catch (e) {
      flash(e instanceof Error ? e.message : "Couldn't settle up.");
    }
  };
  const fold = async () => {
    const { foldWager } = await import("@/lib/sightings/wagers");
    setDay(await foldWager());
    setOpen(null);
    setSaid("You fold. The stake stays on the table.");
  };

  // A stake you can afford today: not past the day's losses, and leaving you $CASH_FLOOR.
  const canStake = (s: number) => Boolean(day) && s <= day!.lossRoom && day!.cash - s >= CASH_FLOOR;
  const allowed = STAKES.filter(canStake);
  const best = allowed.at(-1);
  useEffect(() => {
    if (best != null && !allowed.includes(stake as (typeof STAKES)[number])) setStake(best);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [best]);
  const why = !day
    ? "Counting the pot…"
    : day.games >= WAGERS_A_DAY
      ? `That’s ${WAGERS_A_DAY} games for stakes today.`
      : !STAKES.some(canStake)
        ? day.lossRoom < STAKES[0]
          ? `You’ve lost $${LOSS_CAP} today. Luann’s cutting you off till tomorrow.`
          : `You need $${STAKES[0] + CASH_FLOOR} to sit down: Luann won’t let you bet your last $${CASH_FLOOR}.`
        : !canStake(stake)
          ? stake > day.lossRoom
            ? `You can lose $${day.lossRoom} more today: pick a smaller stake.`
            : `That would leave you under $${CASH_FLOOR}: pick a smaller stake.`
          : null;

  return (
    <GameFrame
      title="The card table"
      sub="Sightings for stakes, with the regulars"
      keeper={{ who: "Luann", says: said ?? "House rules: three games a day, and I cut you off at a hundred. Nobody leaves my diner broke.", mark: "L", tint: "#8a3b2e" }}
      onBack={onBack}
    >
      <main className="mx-2.5 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto pb-4 [scrollbar-width:none]">
        {/* Today's tally, chalked on the slate */}
        <section aria-label="Today’s tally" className="grid grid-cols-3 gap-1 rounded-lg px-3 py-2.5 text-center text-[#efe9da]" style={{ background: "#2f3a33", boxShadow: "inset 0 0 0 3px #6b4a2a" }}>
          <Tally label="Games left" value={day ? `${day.left}` : "–"} />
          <Tally label="Today" value={day ? `${day.net >= 0 ? "+" : "−"}$${Math.abs(day.net)}` : "–"} />
          <Tally label="Can still lose" value={day ? `$${day.lossRoom}` : "–"} />
        </section>

        {open ? (
          <section className="grid gap-2 rounded-xl border p-3" style={{ background: CARD, borderColor: `${INK}33` }}>
            <p className="text-[15px] font-semibold">Your game with {REGULARS.find((r) => r.id === open.regular)!.name} is still on the table.</p>
            <p className="text-[13px]" style={{ color: MUTED }}>
              ${open.stake} in, ${open.payout} back if you win. Left for a day, it’s lost.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => play(open)} className="h-11 flex-1 rounded-full text-[14px] font-semibold text-[#1a0d0a]" style={{ background: "#e23d2b" }}>
                Back to the game
              </button>
              <button type="button" onClick={() => void fold()} className="h-11 rounded-full border px-4 text-[14px] font-semibold" style={{ borderColor: INK }}>
                Fold
              </button>
            </div>
          </section>
        ) : (
          <>
            <section aria-label="The regulars" className="grid gap-2">
              {REGULARS.map((r) => {
                const on = r.id === who;
                const face = portraitOf(r.who);
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setWho(r.id)}
                    className="flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left"
                    style={{ background: on ? "#fff8e6" : CARD, borderColor: on ? INK : `${INK}26` }}
                  >
                    {face ? (
                      <img src={face} alt="" className="size-12 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full font-serif text-xl font-bold text-white" style={{ background: "#5d646b" }}>
                        {r.name[0]}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="text-[16px] font-semibold">{r.name}</span>
                        <span className="text-[12px]" style={{ color: MUTED }}>
                          {LEVEL_WORD[r.level]}
                        </span>
                      </span>
                      <span className="block text-[12.5px] leading-snug" style={{ color: MUTED }}>
                        {r.says}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-md px-2 py-1 text-[12px] font-bold" style={{ background: GOLD, color: INK }}>
                      pays {Math.round((payoutOf(100, r.mult) / 100) * 10) / 10}×
                    </span>
                  </button>
                );
              })}
            </section>

            <section aria-label="Your stake" className="grid gap-1.5">
              <p className="text-[13px] font-semibold">Your stake</p>
              <div className="grid grid-cols-3 gap-2">
                {STAKES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === stake}
                    disabled={!canStake(s)}
                    onClick={() => setStake(s)}
                    className="grid h-14 place-items-center rounded-full border-2 font-serif text-[20px] font-bold disabled:opacity-35"
                    style={{ background: s === stake ? INK : CARD, color: s === stake ? "#f5eede" : INK, borderColor: INK }}
                  >
                    ${s}
                  </button>
                ))}
              </div>
              <p className="text-[12.5px]" style={{ color: MUTED }}>
                Win and get ${payoutOf(stake, regular.mult)} back (the house keeps a tenth). Lose and {regular.name} keeps your ${stake}.
              </p>
            </section>

            <label className="grid gap-1.5">
              <span className="text-[13px] font-semibold">Your deck</span>
              <select value={deck} onChange={(e) => setDeck(e.target.value)} className="h-11 rounded-lg border bg-white px-3 text-[15px]" style={{ borderColor: `${INK}44` }}>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>

            <button type="button" disabled={busy || Boolean(why)} onClick={() => void sit()} className="h-[52px] rounded-full text-[16px] font-semibold text-[#1a0d0a] disabled:opacity-45" style={{ background: "#e23d2b" }}>
              {busy ? "Dealing…" : `Sit down with ${regular.name} for $${stake}`}
            </button>
            {why ? (
              <p role="status" className="text-center text-[13px]" style={{ color: MUTED }}>
                {why}
              </p>
            ) : null}
            <p className="text-center text-[12px]" style={{ color: MUTED }}>
              Up to {WAGERS_A_DAY} games a day. You can’t lose more than ${LOSS_CAP} a day or bet your last ${CASH_FLOOR}.
            </p>
          </>
        )}
      </main>
      <Toast text={toast} />
      {playing ? (
        <Suspense fallback={null}>
          <SoloMatch start={playing} onResult={(_, game) => void settle(game)} onClose={() => setPlaying(null)} />
        </Suspense>
      ) : null}
    </GameFrame>
  );
}

function Tally({ label, value }: { label: string; value: string }) {
  return (
    <span className="grid">
      <span className="font-hand text-[26px] leading-none">{value}</span>
      <span className="text-[12px] opacity-75">{label}</span>
    </span>
  );
}
