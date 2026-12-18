/**
 * The Long Road's map: three legs of branching road out of Hollow Creek. Pick the next stop from the ones
 * ahead; encounters are games of Sightings (SoloMatch, in road mode), everything else settles here.
 * The rules are lib/long-road/road.ts; the run is saved on the phone after every step.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Binoculars, BookImage, Camera, Coffee, Eye, Film, Fuel, Ghost, Landmark, Moon, MoonStar, Skull, Store, Sun, Sunrise, Sunset, Sparkles, X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { cardOf, STARTERS } from "@/lib/sightings/cards";
import { cardPicture } from "@/lib/sightings/card-images";
import { reportFor } from "@/lib/sightings/report";
import { stopDeck } from "@/lib/sightings/campaign";
import { newSolo, type SoloSave } from "@/lib/sightings/solo";
import type { Sightings } from "@/lib/sightings/rules";
import {
  CHAPTERS,
  choices,
  clockOf,
  driveTo,
  encounterSetup,
  finishEncounter,
  isEncounter,
  legOf,
  loadRun,
  MAX,
  newRun,
  PRICES,
  saveRun,
  settle,
  stopOf,
  STOP_INFO,
  STRANGE,
  visible,
  withLead,
  FILM_PER_SHOT,
  type RoadRun,
  type RoadStop,
  type StopKind,
} from "@/lib/long-road/road";

const SoloMatch = lazy(() => import("@/components/sightings/sightings-solo").then((m) => ({ default: m.SoloMatch })));

const PAPER = "#f5eede";
const INK = "#2a2620";
const MUTED = "#6b6455";
const LINE = "#d6ccb6";
const GOLD = "#e2b15a";
const RED = "#8a3b2e";

const ICON: Record<StopKind, typeof Camera> = {
  stakeout: Camera,
  haunt: Ghost,
  witness: Eye,
  darkroom: Film,
  diner: Coffee,
  motel: MoonStar,
  shop: Store,
  strange: Sparkles,
  lookout: Binoculars,
  landmark: Landmark,
  legend: Skull,
};
const CLOCK_ICON = { morning: Sunrise, day: Sun, dusk: Sunset, night: Moon };
const cname = (id?: string) => (id ? cardOf(id).name : "");

/** Rows are this far apart on the map, bottom (row 0) to top (the landmark). */
const ROW_H = 92;

export default function LongRoad({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [run, setRunState] = useState<RoadRun | null>(() => loadRun());
  const setRun = (r: RoadRun | null) => {
    saveRun(r);
    setRunState(r);
  };
  return (
    <div role="dialog" aria-label="The Long Road" className="fixed inset-0 z-[70] flex flex-col" style={{ background: PAPER, color: INK }}>
      {run ? <Road run={run} setRun={setRun} onClose={onClose} /> : <Start onStart={(deck) => setRun(newRun(deck))} onClose={onClose} />}
    </div>
  );
}

function Header({ title, sub, onClose }: { title: string; sub: string; onClose: () => void }) {
  return (
    <header className="flex shrink-0 items-center gap-2.5 px-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] pb-2">
      <button type="button" aria-label="Back to Hollow Creek" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: INK, color: PAPER }}>
        <ArrowLeft className="size-5" aria-hidden />
      </button>
      <div className="min-w-0">
        <h1 className="truncate font-serif text-[24px] leading-tight font-semibold">{title}</h1>
        <p className="truncate text-[13px]" style={{ color: MUTED }}>
          {sub}
        </p>
      </div>
    </header>
  );
}

/** Before the first leg: pick your camera bag (a Sightings deck). */
function Start({ onStart, onClose }: { onStart: (deck: { name: string; cards: string[] }) => void; onClose: () => void }) {
  const [decks, setDecks] = useState(() => STARTERS.map((s) => ({ id: s.id, name: s.name, blurb: s.blurb, cards: s.cards })));
  const [pick, setPick] = useState(STARTERS[0]!.id);
  useEffect(() => {
    void import("@/lib/sightings/collection")
      .then(({ myCollection }) => myCollection())
      .then((col) => setDecks((d) => [...d, ...(col?.decks ?? []).map((x) => ({ id: x.id, name: x.name, blurb: "Built by you.", cards: x.cards }))]))
      .catch(() => {});
  }, []);
  const ch = CHAPTERS.appalachia!;
  const deck = decks.find((d) => d.id === pick) ?? decks[0]!;
  return (
    <>
      <Header title="The Long Road" sub={ch.title} onClose={onClose} />
      <div className="flex-1 overflow-y-auto px-4 pb-6">
        <p className="mt-2 font-serif text-[19px] leading-snug">Three legs of road through Appalachia, ending at the Silver Bridge. Something with red eyes has been seen there.</p>
        <ul className="mt-3 space-y-1 text-[14px]" style={{ color: MUTED }}>
          <li>Pick each stop from the ones ahead. Every stop uses gas and moves the clock.</li>
          <li>Stakeouts are games of Sightings. Win to get the shot; every shot costs {FILM_PER_SHOT} frames of film.</li>
          <li>Losing costs Fear. Run out of Fear and you head home.</li>
        </ul>
        <h2 className="mt-5 text-[15px] font-semibold">Your camera bag</h2>
        <p className="text-[13px]" style={{ color: MUTED }}>
          The deck you’ll play every encounter with.
        </p>
        <div className="mt-2 grid gap-2">
          {decks.map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={pick === d.id}
              onClick={() => setPick(d.id)}
              className="rounded-[14px] border-2 bg-white px-3.5 py-2.5 text-left"
              style={{ borderColor: pick === d.id ? GOLD : LINE }}
            >
              <span className="block text-[15px] font-semibold">{d.name}</span>
              <span className="block text-[12px]" style={{ color: MUTED }}>
                {d.blurb}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="shrink-0 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => onStart({ name: deck.name, cards: deck.cards })} className="h-[52px] w-full rounded-full bg-[#e23d2b] text-base font-semibold text-[#1a0d0a]">
          Hit the road
        </button>
      </div>
    </>
  );
}

function Road({ run, setRun, onClose }: { run: RoadRun; setRun: (r: RoadRun | null) => void; onClose: () => void }) {
  const leg = legOf(run);
  const ch = CHAPTERS[run.region]!;
  const ahead = useMemo(() => choices(run), [run]);
  const [picked, setPicked] = useState<string | null>(null);
  /** What just happened at a stop (shown until you carry on). */
  const [told, setTold] = useState<string | null>(null);
  const [album, setAlbum] = useState(false);
  const [match, setMatch] = useState<SoloSave | null>(null);
  const here = run.at ? stopOf(run, run.at) : null;
  const sky = reportFor().sky;
  // Arrived somewhere that needs settling (not an encounter): the panel asks; a lookout/diner/motel/witness/darkroom settles on arrival.
  const needsChoice = here && !run.pending && !told && (here.kind === "strange" || here.kind === "shop") && run.visited[run.visited.length - 1] === here.id && !settledHere.current.has(here.id);

  const go = (s: RoadStop) => {
    let next = driveTo(run, s.id);
    setPicked(null);
    setTold(null);
    if (!isEncounter(s.kind) && s.kind !== "strange" && s.kind !== "shop") {
      const r = settle(next);
      next = r.run;
      setTold(r.line);
      settledHere.current.add(s.id);
    }
    setRun(next);
  };
  const choose = (i?: number, buy?: "film" | "gas") => {
    const r = settle(run, i, buy);
    if (buy) {
      // The shop: buy as much as you like, then carry on.
      setRun(r.run);
      setTold(r.line);
      return;
    }
    settledHere.current.add(run.at!);
    setRun(r.run);
    setTold(r.line);
  };
  const startEncounter = () => {
    const s = here!;
    const e = encounterSetup(run, s);
    const save = newSolo({
      level: e.level,
      myDeck: run.deck.cards,
      myDeckName: run.deck.name,
      aiDeck: stopDeck(run.region),
      aiDeckName: e.who,
      road: true,
      twist: { line: STOP_INFO[s.kind].name, clock: e.clock, sky, haunts: e.haunts, theirHead: e.theirHead },
    });
    save.game = withLead(save.game, run.lead);
    setMatch(save);
  };
  const onResult = (won: boolean, g: Sightings) => {
    const r = finishEncounter(run, won, g);
    setRun(r.run);
    setTold(r.line);
  };

  // Scroll so the stops ahead are in view.
  const scroller = useRef<HTMLDivElement>(null);
  const rows = Math.max(...leg.stops.map((s) => s.row));
  const height = (rows + 1) * ROW_H + 40;
  const yOf = (row: number) => height - 30 - row * ROW_H;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const row = here ? here.row : -1;
    el.scrollTo({ top: Math.max(0, yOf(row + 1) - el.clientHeight * 0.55), behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.at, run.leg]);

  const Clock = CLOCK_ICON[clockOf(run)];
  const sel = picked ? stopOf(run, picked) : null;

  if (run.over) return <Ending run={run} onAgain={() => setRun(null)} onClose={onClose} />;

  return (
    <>
      <Header title={leg.title} sub={`${ch.title} · Leg ${run.leg + 1} of ${ch.legs.length}, to ${leg.landmark}`} onClose={onClose} />
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3.5 pb-2 text-[12px] font-semibold">
        <Chip icon={<Clock className="size-3.5" />} label={`Day ${run.day}, ${clockOf(run)}`} />
        <Chip icon={<Sparkles className="size-3.5" />} label={sky === "clear" ? "Clear sky" : sky[0]!.toUpperCase() + sky.slice(1)} />
        <Gauge icon={<Fuel className="size-3.5" />} label="Gas" n={run.gas} max={MAX.gas} />
        <Gauge icon={<Film className="size-3.5" />} label="Film" n={run.film} max={MAX.film} />
        <Gauge icon={<Ghost className="size-3.5" />} label="Fear" n={run.fear} max={MAX.fear} warn />
        <Chip label={`$${run.cash}`} />
        <button type="button" onClick={() => setAlbum(true)} className="flex h-7 items-center gap-1 rounded-full px-2.5" style={{ background: INK, color: PAPER }}>
          <BookImage className="size-3.5" aria-hidden /> Album {run.photos.length}
        </button>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto border-y" style={{ borderColor: LINE, background: "#efe7d4" }}>
        <div className="relative mx-auto w-full max-w-[480px]" style={{ height }}>
          <svg aria-hidden className="absolute inset-0 size-full" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
            {leg.stops.flatMap((s) =>
              s.next.map((n) => {
                const t = stopOf(run, n)!;
                const taken = run.visited.includes(s.id) && run.visited.includes(t.id);
                const show = visible(run, t) && visible(run, s);
                return <line key={s.id + n} x1={s.col * 100} y1={yOf(s.row)} x2={t.col * 100} y2={yOf(t.row)} stroke={taken ? INK : "#8a7f68"} strokeWidth={taken ? 3 : 1.6} strokeDasharray={taken ? undefined : "5 6"} opacity={show ? 1 : 0.25} vectorEffect="non-scaling-stroke" />;
              }),
            )}
            {/* From the start of the leg to its first row. */}
            {!run.at ? leg.stops.filter((s) => s.row === 0).map((s) => <line key={"start" + s.id} x1={50} y1={height - 4} x2={s.col * 100} y2={yOf(0)} stroke="#8a7f68" strokeWidth={1.6} strokeDasharray="5 6" vectorEffect="non-scaling-stroke" />) : null}
          </svg>
          {leg.stops.map((s) => {
            const seen = visible(run, s);
            const Icon = ICON[s.kind];
            const can = ahead.some((c) => c.id === s.id) && !run.pending;
            const been = run.visited.includes(s.id);
            const now = run.at === s.id;
            const big = s.kind === "landmark" || s.kind === "legend";
            return (
              <button
                key={s.id}
                type="button"
                disabled={!can}
                aria-label={seen ? `${STOP_INFO[s.kind].name}${s.cryptid && seen ? `: ${cname(s.cryptid)}` : ""}${now ? ", you are here" : can ? ", you can go here" : ""}` : "A stop you can’t see yet"}
                onClick={() => (setPicked(s.id), setTold(null))}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
                style={{ left: `${s.col * 100}%`, top: yOf(s.row) }}
              >
                <span
                  className={"grid place-items-center rounded-full border-2 " + (can ? "animate-pulse" : "")}
                  style={{
                    width: big ? 58 : 44,
                    height: big ? 58 : 44,
                    background: now ? GOLD : been ? INK : seen ? "#fbf7ee" : "#e4dbc6",
                    color: now ? INK : been ? PAPER : seen ? INK : "#8a7f68",
                    borderColor: picked === s.id ? RED : can ? GOLD : now ? INK : seen ? "#8a7f68" : "#cfc4ab",
                    boxShadow: can ? "0 0 0 4px rgba(226,177,90,.35)" : undefined,
                  }}
                >
                  {seen ? <Icon className={big ? "size-7" : "size-5"} aria-hidden /> : <span className="text-base font-bold">?</span>}
                </span>
                {seen && (big || can || now) ? (
                  <span className="max-w-[110px] truncate rounded-full bg-[#fbf7ee]/90 px-1.5 text-[11px] font-semibold">{big ? leg.landmark : STOP_INFO[s.kind].name}</span>
                ) : null}
              </button>
            );
          })}
          {!run.at ? (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-t-lg px-2 text-[11px] font-semibold" style={{ background: INK, color: PAPER }}>
              {run.leg === 0 ? "Hollow Creek" : "You are here"}
            </span>
          ) : null}
        </div>
      </div>

      <Panel>
        {run.pending && here ? (
          <EncounterCard run={run} s={here} onStart={startEncounter} />
        ) : told ? (
          <>
            <p className="text-[14px] leading-snug">{told}</p>
            {needsChoice ? null : here?.kind === "shop" ? <ShopButtons run={run} onBuy={(b) => choose(undefined, b)} /> : null}
            <p className="mt-2 text-[12px]" style={{ color: MUTED }}>
              {ahead.length ? "Pick your next stop on the map." : ""}
            </p>
          </>
        ) : needsChoice && here ? (
          here.kind === "strange" ? (
            <StrangeCard s={here} onChoose={(i) => choose(i)} />
          ) : (
            <>
              <p className="font-serif text-[18px] font-semibold">Roadside shop</p>
              <p className="text-[13px]" style={{ color: MUTED }}>
                Film and gas, for a price. You have ${run.cash}.
              </p>
              <ShopButtons run={run} onBuy={(b) => choose(undefined, b)} />
              <button type="button" onClick={() => (settledHere.current.add(here.id), setTold("You get back in the car."))} className="mt-2 text-[13px] underline">
                Carry on
              </button>
            </>
          )
        ) : sel ? (
          <StopCard run={run} s={sel} onGo={() => go(sel)} />
        ) : (
          <p className="text-[14px]" style={{ color: MUTED }}>
            {ahead.length ? "Tap a glowing stop to see what’s there." : ""}
          </p>
        )}
      </Panel>

      {album ? <Album run={run} onClose={() => setAlbum(false)} /> : null}
      {match ? (
        <Suspense fallback={null}>
          <SoloMatch start={match} onResult={onResult} onClose={() => setMatch(null)} />
        </Suspense>
      ) : null}
    </>
  );
}

/** Stops already settled this session (so a shop or strange event doesn't ask twice). */
const settledHere = { current: new Set<string>() };

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-h-[42%] shrink-0 overflow-y-auto px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" style={{ background: "#fbf7ee" }}>
      {children}
    </div>
  );
}

function Chip({ icon, label }: { icon?: React.ReactNode; label: string }) {
  return (
    <span className="flex h-7 items-center gap-1 rounded-full border bg-white px-2.5" style={{ borderColor: LINE }}>
      {icon}
      {label}
    </span>
  );
}

function Gauge({ icon, label, n, max, warn = false }: { icon: React.ReactNode; label: string; n: number; max: number; warn?: boolean }) {
  const low = n <= Math.ceil(max / 4);
  return (
    <span aria-label={`${label} ${n} of ${max}`} className="flex h-7 items-center gap-1 rounded-full border bg-white px-2.5" style={{ borderColor: low ? RED : LINE, color: low && warn ? RED : undefined }}>
      {icon}
      {n}/{max}
    </span>
  );
}

function StopCard({ run, s, onGo }: { run: RoadRun; s: RoadStop; onGo: () => void }) {
  const info = STOP_INFO[s.kind];
  const seen = visible(run, s);
  const can = choices(run).some((c) => c.id === s.id);
  return (
    <>
      <p className="font-serif text-[19px] leading-tight font-semibold">{seen ? (s.place ?? info.name) : "Somewhere down the road"}</p>
      {seen ? (
        <>
          <p className="mt-0.5 text-[14px] leading-snug">{info.what}</p>
          <p className="text-[12px]" style={{ color: MUTED }}>
            {info.why}
            {s.cryptid ? ` · Seen here: ${cname(s.cryptid)}` : ""}
          </p>
        </>
      ) : (
        <p className="text-[13px]" style={{ color: MUTED }}>
          Too far ahead to see. A lookout would show you.
        </p>
      )}
      {can ? (
        <button type="button" onClick={onGo} className="mt-3 h-12 w-full rounded-full text-[15px] font-semibold" style={{ background: INK, color: PAPER }}>
          Drive there {run.gas > 0 ? "(1 gas)" : "(out of gas: walk, Fear −2)"}
        </button>
      ) : null}
    </>
  );
}

function EncounterCard({ run, s, onStart }: { run: RoadRun; s: RoadStop; onStart: () => void }) {
  const e = encounterSetup(run, s);
  const noFilm = run.film < FILM_PER_SHOT;
  return (
    <>
      <p className="text-[12px] font-semibold uppercase" style={{ color: RED }}>
        {STOP_INFO[s.kind].name}
      </p>
      <p className="font-serif text-[19px] leading-tight font-semibold">{s.place ?? `Seen here: ${cname(s.cryptid)}`}</p>
      <p className="mt-0.5 text-[14px] leading-snug">
        {s.kind === "legend" ? "The red eyes are on the bridge. You get one shot." : `${cname(s.cryptid)} has been seen here. ${e.who} is already set up.`}
      </p>
      <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
        {e.clock === "night" ? "Night: the most to see, the hardest light." : e.clock === "dusk" ? "Dusk: the best light there is." : "Daylight: sharp, but most things hide."}
        {run.lead ? " Your lead puts a Witness on your side." : ""}
        {noFilm ? " You’re out of film: win or lose, there’s no photo." : ` The shot costs ${FILM_PER_SHOT} frames.`}
      </p>
      <button type="button" onClick={onStart} className="mt-3 h-12 w-full rounded-full bg-[#e23d2b] text-[15px] font-semibold text-[#1a0d0a]">
        {s.kind === "legend" ? "Face it" : "Start the stakeout"}
      </button>
    </>
  );
}

function StrangeCard({ s, onChoose }: { s: RoadStop; onChoose: (i: number) => void }) {
  const ev = STRANGE[s.event ?? "flat"]!;
  return (
    <>
      <p className="font-serif text-[19px] leading-tight font-semibold">{ev.title}</p>
      <p className="mt-0.5 text-[14px] leading-snug">{ev.text}</p>
      <div className="mt-3 grid gap-2">
        {ev.choices.map((c, i) => (
          <button key={c.label} type="button" onClick={() => onChoose(i)} className="h-12 rounded-full border-2 bg-white text-[15px] font-semibold" style={{ borderColor: INK }}>
            {c.label}
          </button>
        ))}
      </div>
    </>
  );
}

function ShopButtons({ run, onBuy }: { run: RoadRun; onBuy: (b: "film" | "gas") => void }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-2">
      <button type="button" disabled={run.cash < PRICES.film || run.film >= MAX.film} onClick={() => onBuy("film")} className="h-12 rounded-full border-2 bg-white text-[14px] font-semibold disabled:opacity-40" style={{ borderColor: INK }}>
        Film +6 (${PRICES.film})
      </button>
      <button type="button" disabled={run.cash < PRICES.gas || run.gas >= MAX.gas} onClick={() => onBuy("gas")} className="h-12 rounded-full border-2 bg-white text-[14px] font-semibold disabled:opacity-40" style={{ borderColor: INK }}>
        Gas +4 (${PRICES.gas})
      </button>
    </div>
  );
}

function Album({ run, onClose }: { run: RoadRun; onClose: () => void }) {
  useBackClose(onClose);
  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/45" onClick={onClose}>
      <section role="dialog" aria-label="Your album" onClick={(e) => e.stopPropagation()} className="max-h-[85%] overflow-y-auto rounded-t-[26px] px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]" style={{ background: PAPER }}>
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-[24px] font-semibold">Your album</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full" style={{ background: INK, color: PAPER }}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {run.photos.length ? (
          <div className="mt-3 grid grid-cols-2 gap-3">
            {run.photos.map((p, i) => (
              <Photo key={i} cryptid={p.cryptid} grade={p.grade} where={p.where} />
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[14px]" style={{ color: MUTED }}>
            No photos yet. Win a stakeout to get your first.
          </p>
        )}
      </section>
    </div>
  );
}

function Photo({ cryptid, grade, where }: { cryptid: string; grade: string; where: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    void cardPicture(cryptid, 240)
      .then(setSrc)
      .catch(() => {});
  }, [cryptid]);
  return (
    <figure className="rounded-[6px] bg-white p-2 pb-3 shadow-[0_2px_6px_rgba(42,38,32,.25)]">
      <div className="relative aspect-[5/7] overflow-hidden rounded-[3px] bg-[#e9e1cf]" style={{ filter: grade === "Blurry" ? "blur(2px)" : grade === "Partial" ? "blur(0.6px) sepia(.4)" : undefined }}>
        {src ? <img src={src} alt={cname(cryptid)} className="size-full object-cover" /> : null}
      </div>
      <figcaption className="mt-1.5">
        <span className="block truncate text-[13px] font-semibold">{cname(cryptid)}</span>
        <span className="block text-[11px]" style={{ color: MUTED }}>
          <b style={{ color: grade === "Iconic" ? RED : INK }}>{grade}</b> · {where}
        </span>
      </figcaption>
    </figure>
  );
}

function Ending({ run, onAgain, onClose }: { run: RoadRun; onAgain: () => void; onClose: () => void }) {
  const won = run.over === "won";
  return (
    <>
      <Header title={won ? "Chapter one: done" : "Home early"} sub={`${run.day} days on the road, ${run.photos.length} photos, $${run.cash}`} onClose={onClose} />
      <div className="flex-1 overflow-y-auto px-4 pb-6">
        <p className="mt-2 font-serif text-[18px] leading-snug">{run.log[run.log.length - 1]}</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {run.photos.map((p, i) => (
            <Photo key={i} cryptid={p.cryptid} grade={p.grade} where={p.where} />
          ))}
        </div>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={onAgain} className="h-12 rounded-full border-2 text-[15px] font-semibold" style={{ borderColor: INK }}>
          A new road
        </button>
        <button type="button" onClick={onClose} className="h-12 rounded-full text-[15px] font-semibold" style={{ background: INK, color: PAPER }}>
          Back to town
        </button>
      </div>
    </>
  );
}
