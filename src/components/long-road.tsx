/**
 * The Long Road's map: three legs of branching road out of Hollow Creek. Pick the next stop from the ones
 * ahead; encounters are games of Sightings (SoloMatch, in road mode), everything else settles here.
 * The rules are lib/long-road/road.ts; the run is saved on the phone after every step.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Binoculars, BookImage, Camera, Coffee, Eye, Film, Footprints, Fuel, Ghost, Landmark, Lock, Moon, MoonStar, Skull, Store, Sun, Sunrise, Sunset, Sparkles, X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { Talk } from "@/components/talk";
import { SoundToggle } from "@/components/sound-toggle";
import * as sfx from "@/lib/sfx";
import { cardOf, STARTERS } from "@/lib/sightings/cards";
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
  legendOutside,
  homeWait,
  STRANGE,
  visible,
  withLead,
  readGround,
  FILM_PER_SHOT,
  SNACK_PRICE,
  STYLES,
  TRUST_WORDS,
  loadTrust,
  type StyleId,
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
  trailhead: Footprints,
  landmark: Landmark,
  legend: Skull,
};
/** The stops' drawn badges (the trailhead has none yet: its line icon stands in). */
const ICON_ART: Partial<Record<StopKind, string>> = {
  stakeout: "stakeout", haunt: "haunt", witness: "witness", darkroom: "darkroom", diner: "diner", motel: "motel",
  shop: "roadside-shop", strange: "strange-event", lookout: "lookout", landmark: "landmark", legend: "legend",
};
const MAP_ART = ["/long-road/map-into-the-hollows.webp", "/long-road/map-tnt-area.webp", "/long-road/map-silver-bridge.webp"];
const SCENE_ART = ["/long-road/scene-flatwoods.webp", "/long-road/scene-tnt-area.webp", "/long-road/scene-silver-bridge.webp"];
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
    <div
      role="dialog"
      aria-label="The Long Road"
      className="fixed inset-0 z-[70] flex flex-col"
      style={{ background: PAPER, color: INK }}
      onClickCapture={(e) => ((e.target as Element).closest?.("button") ? sfx.tap() : undefined)}
    >
      {run ? <Road run={run} setRun={setRun} onClose={onClose} /> : <Start onStart={(deck, style) => setRun(newRun(deck, style))} onClose={onClose} />}
    </div>
  );
}

function Header({ title, sub, onClose }: { title: string; sub: string; onClose: () => void }) {
  return (
    <header className="flex shrink-0 items-center gap-2.5 px-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] pb-2">
      <button type="button" aria-label="Back to Hollow Creek" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: INK, color: PAPER }}>
        <ArrowLeft className="size-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-serif text-[24px] leading-tight font-semibold">{title}</h1>
        <p className="truncate text-[13px]" style={{ color: MUTED }}>
          {sub}
        </p>
      </div>
      <SoundToggle className="grid size-11 shrink-0 place-items-center rounded-full border" style={{ borderColor: LINE }} />
    </header>
  );
}

/** Before the first leg: pick your camera bag (a Sightings deck). */
function Start({ onStart, onClose }: { onStart: (deck: { name: string; cards: string[] }, style: StyleId) => void; onClose: () => void }) {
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
  const [style, setStyle] = useState<StyleId>("tracker");
  const trust = loadTrust();
  return (
    <>
      <Header title="The Long Road" sub={ch.title} onClose={onClose} />
      <div className="flex-1 overflow-y-auto pb-6">
        <img src="/long-road/nancy-counter.webp" alt="The view from Nancy's counter at dawn: a coffee poured, a road map, and the highway heading off over the ridges" className="aspect-[3/2] w-full object-cover" />
        <div className="px-4">
        <p className="mt-3 font-serif text-[19px] leading-snug">Three legs of road through Appalachia, ending at the Silver Bridge. Something with red eyes has been seen there.</p>
        <ul className="mt-3 space-y-1 text-[14px]" style={{ color: MUTED }}>
          <li>Pick each stop from the ones ahead. Every stop uses gas and moves the clock.</li>
          <li>Stakeouts are games of Sightings. Win to get the shot; every shot costs {FILM_PER_SHOT} frames of film.</li>
          <li>Losing costs Fear. Run out of Fear and you head home.</li>
        </ul>
        <h2 className="mt-5 text-[15px] font-semibold">Your style</h2>
        <p className="text-[13px]" style={{ color: MUTED }}>
          Who taught you the trade. More styles open in the next update.
        </p>
        <div className="mt-2 grid gap-2">
          {STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              disabled={!st.open}
              aria-pressed={style === st.id}
              onClick={() => setStyle(st.id)}
              className="rounded-[14px] border-2 bg-white px-3.5 py-2.5 text-left disabled:opacity-55"
              style={{ borderColor: style === st.id ? GOLD : LINE }}
            >
              <span className="flex items-center gap-1.5 text-[15px] font-semibold">
                {st.name} {st.open ? null : <Lock className="size-3.5" aria-label="Coming soon" />}
              </span>
              <span className="block text-[12px]" style={{ color: MUTED }}>
                Taught by {st.taught}. {st.kit}.
              </span>
              {style === st.id && st.open ? (
                <ul className="mt-1.5 list-disc pl-4 text-[13px]">
                  {st.perks.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : null}
            </button>
          ))}
        </div>
        <p className="mt-3 rounded-[14px] border bg-white px-3.5 py-2.5 text-[13px]" style={{ borderColor: LINE }}>
          <b>Bigfoot:</b> {TRUST_WORDS[trust]}. Leave a snack at the trailhead on each leg; once he trusts you, he wanders into your shots and makes them better.
        </p>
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
      </div>
      <div className="shrink-0 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => onStart({ name: deck.name, cards: deck.cards }, style)} className="h-[52px] w-full rounded-full bg-[#e23d2b] text-base font-semibold text-[#1a0d0a]">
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
  const needsChoice = here && !run.pending && !told && (here.kind === "strange" || here.kind === "shop" || here.kind === "trailhead") && run.visited[run.visited.length - 1] === here.id && !settledHere.current.has(here.id);

  const go = (s: RoadStop) => {
    if (legendOutside(s)) {
      setTold("The legend only shows itself to someone who’s really out there. Plan a leg at the truck stop: the chapter waits for you.");
      return;
    }
    // From home: one stop every 8 hours. Pick the next one now and it's queued.
    const wait = homeWait(run);
    if (wait) {
      setRun({ ...run, queued: s.id });
      setTold(`Queued: ${s.place ?? STOP_INFO[s.kind].name}. From home, the next stop opens at ${new Date(wait).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}. Outside, it's as fast as you go.`);
      return;
    }
    sfx.drive();
    // What you hear as you pull in.
    const arrive: Partial<Record<StopKind, () => void>> = { diner: sfx.doorBell, motel: sfx.doorBell, shop: sfx.doorBell, strange: sfx.eerie, trailhead: sfx.bigfoot, lookout: sfx.swoosh, darkroom: sfx.shutter, legend: sfx.legend };
    window.setTimeout(() => arrive[s.kind]?.(), 900);
    let next = driveTo(run, s.id);
    setPicked(null);
    setTold(null);
    if (!isEncounter(s.kind) && s.kind !== "strange" && s.kind !== "shop" && s.kind !== "trailhead") {
      const r = settle(next);
      next = r.run;
      setTold(r.line);
      settledHere.current.add(s.id);
    }
    setRun(next);
  };
  // A queued stop, once its 8 hours are up.
  useEffect(() => {
    if (!run.queued || homeWait(run) || run.pending) return;
    const s = stopOf(run, run.queued);
    if (s && choices(run).some((c) => c.id === s.id)) go(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.queued, run.nextAt]);
  const choose = (i?: number, buy?: "film" | "gas") => {
    const r = settle(run, i, buy);
    if (buy && r.run.cash < run.cash) sfx.cash();
    if (here?.kind === "trailhead" && r.run.trust > run.trust) {
      sfx.bigfoot();
      if (r.run.photos.length > run.photos.length) window.setTimeout(sfx.shutter, 900);
    }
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
    save.game = withLead(save.game, run.lead, run.style);
    setMatch(save);
  };
  const onResult = (won: boolean, g: Sightings) => {
    const r = finishEncounter(run, won, g);
    const got = r.run.photos.length > run.photos.length;
    if (got) {
      sfx.shutter();
      if (r.run.photos[r.run.photos.length - 1]?.bomb) window.setTimeout(sfx.bigfoot, 500);
      window.setTimeout(sfx.cash, 1100);
    } else if (!won) sfx.lost();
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
        {run.style === "tracker" && !run.readUsed && !run.scouted ? (
          <button type="button" onClick={() => (sfx.swoosh(), setRun(readGround(run)))} className="flex h-7 items-center gap-1 rounded-full border-2 px-2.5" style={{ borderColor: GOLD, background: "#fff8e8" }}>
            <Footprints className="size-3.5" aria-hidden /> Read the ground
          </button>
        ) : null}
        <button type="button" onClick={() => (sfx.swoosh(), setAlbum(true))} className="flex h-7 items-center gap-1 rounded-full px-2.5" style={{ background: INK, color: PAPER }}>
          <BookImage className="size-3.5" aria-hidden /> Album {run.photos.length}
        </button>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto border-y" style={{ borderColor: LINE, background: "#efe7d4" }}>
        <div className="relative mx-auto w-full max-w-[480px]" style={{ height }}>
          <img src={MAP_ART[run.leg]} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full object-cover opacity-80 select-none" draggable={false} />
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, rgba(245,238,222,.55), rgba(245,238,222,.15) 70%)" }} />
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
                    background: seen && ICON_ART[s.kind] ? "#f5eede" : now ? GOLD : been ? INK : seen ? "#fbf7ee" : "#e4dbc6",
                    color: now ? INK : been ? PAPER : seen ? INK : "#8a7f68",
                    borderColor: picked === s.id ? RED : can ? GOLD : now ? GOLD : been ? INK : seen ? "#8a7f68" : "#cfc4ab",
                    borderWidth: now ? 4 : 2,
                    overflow: "hidden",
                    boxShadow: can ? "0 0 0 4px rgba(226,177,90,.35)" : undefined,
                  }}
                >
                  {seen && ICON_ART[s.kind] ? (
                    <img src={`/long-road/icon-${ICON_ART[s.kind]}.webp`} alt="" className="size-full scale-[1.32] rounded-full" style={{ opacity: been && !now ? 0.55 : 1 }} />
                  ) : seen ? (
                    <Icon className={big ? "size-7" : "size-5"} aria-hidden />
                  ) : (
                    <span className="text-base font-bold">?</span>
                  )}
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
            <Talk
              key={told}
              who={here ? (here.place ?? STOP_INFO[here.kind].name) : "The road"}
              text={told}
              face={here && ICON_ART[here.kind] ? { src: `/long-road/icon-${ICON_ART[here.kind]}.webp` } : null}
              mark={here ? STOP_INFO[here.kind].name[0] : "R"}
              tint={INK}
              pitch={0.9}
              quiet={!here || !["witness", "diner", "strange"].includes(here.kind)}
            />
            {needsChoice ? null : here?.kind === "shop" ? <ShopButtons run={run} onBuy={(b) => choose(undefined, b)} /> : null}
            <p className="mt-2 text-[12px]" style={{ color: MUTED }}>
              {ahead.length ? "Pick your next stop on the map." : ""}
            </p>
          </>
        ) : needsChoice && here ? (
          here.kind === "strange" ? (
            <StrangeCard s={here} onChoose={(i) => choose(i)} />
          ) : here.kind === "trailhead" ? (
            <TrailheadCard run={run} onChoose={(i) => choose(i)} />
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
          {legendOutside(s)
            ? "Only outside: plan a leg"
            : run.queued === s.id
              ? "Queued"
              : homeWait(run)
                ? `Queue it (opens ${new Date(homeWait(run)!).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })})`
                : `Drive there ${run.gas > 0 ? "(1 gas)" : "(out of gas: walk, Fear −2)"}`}
        </button>
      ) : null}
    </>
  );
}

function EncounterCard({ run, s, onStart }: { run: RoadRun; s: RoadStop; onStart: () => void }) {
  const e = encounterSetup(run, s);
  const noFilm = run.film < FILM_PER_SHOT;
  const big = s.kind === "landmark" || s.kind === "legend";
  return (
    <>
      {big ? <img src={SCENE_ART[run.leg]} alt={s.place ?? ""} className="-mx-4 -mt-3 mb-2 aspect-[16/7] w-[calc(100%+2rem)] max-w-none object-cover" /> : null}
      <p className="text-[12px] font-semibold uppercase" style={{ color: RED }}>
        {STOP_INFO[s.kind].name}
      </p>
      <p className="font-serif text-[19px] leading-tight font-semibold">{s.place ?? `Seen here: ${cname(s.cryptid)}`}</p>
      <p className="mt-0.5 text-[14px] leading-snug">
        {s.kind === "legend" ? "The red eyes are on the bridge. You get one shot." : `${cname(s.cryptid)} has been seen here. ${e.who} is already set up.`}
      </p>
      <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
        {e.clock === "night" ? "Night: the most to see, the hardest light." : e.clock === "dusk" ? "Dusk: the best light there is." : "Daylight: sharp, but most things hide."}
        {run.style === "tracker" ? " Your plaster cast kit puts a Footprint on your side." : ""}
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

function TrailheadCard({ run, onChoose }: { run: RoadRun; onChoose: (i: number) => void }) {
  return (
    <>
      <p className="font-serif text-[19px] leading-tight font-semibold">The trailhead</p>
      <p className="mt-0.5 text-[14px] leading-snug">A gravel pull-off and a trail into the trees. Something big has been leaving prints here. Bigfoot: {TRUST_WORDS[run.trust]?.toLowerCase()}.</p>
      <div className="mt-3 grid gap-2">
        <button type="button" disabled={run.snacked || run.cash < SNACK_PRICE} onClick={() => onChoose(0)} className="h-12 rounded-full border-2 bg-white text-[15px] font-semibold disabled:opacity-40" style={{ borderColor: INK }}>
          Leave him a snack (${SNACK_PRICE} of jerky)
        </button>
        <button type="button" onClick={() => onChoose(1)} className="h-12 rounded-full border-2 bg-white text-[15px] font-semibold" style={{ borderColor: INK }}>
          Just look
        </button>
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
              <Photo key={i} cryptid={p.cryptid} grade={p.grade} where={p.where} bomb={p.bomb} looked={p.looked} />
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

function Photo({ cryptid, grade, where, bomb, looked }: { cryptid: string; grade: string; where: string; bomb?: boolean; looked?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    // The creature's own picture (not the whole card), like a photo of it.
    const card = cardOf(cryptid);
    const art = card.type === "cryptid" ? card.art : null;
    if (!art) return;
    void import("@/lib/cryptid-art")
      .then(({ creatureArt }) => creatureArt(art, "full"))
      .then((url) => url && setSrc(url))
      .catch(() => {});
  }, [cryptid]);
  return (
    <figure className="relative">
      {/* The instant-photo frame, with the shot set into its window. */}
      <div className="relative aspect-square bg-contain bg-center bg-no-repeat" style={{ backgroundImage: "url(/long-road/album-frame.webp)" }}>
        <div className="absolute overflow-hidden bg-[#e9e1cf]" style={{ left: "26%", top: "21%", width: "48%", height: "47.5%" }}>
          {src ? <img src={src} alt={cname(cryptid)} className="size-full object-cover" style={{ filter: grade === "Blurry" ? "blur(3px)" : grade === "Partial" ? "blur(0.8px) sepia(.45)" : grade === "Clear" ? "sepia(.15)" : undefined }} /> : null}
          {grade === "Blurry" ? <img src="/long-road/album-blurry.webp" alt="" className="absolute inset-0 size-full object-cover opacity-60" /> : null}
          {bomb ? (
            <span className="absolute right-1 bottom-1 rounded bg-black/55 px-1 text-[9px] text-white" title="Bigfoot photobombed this one">
              + Bigfoot
            </span>
          ) : null}
        </div>
      </div>
      <figcaption className="relative mt-0.5 text-center">
        <span className="block truncate text-[13px] font-semibold">{cname(cryptid)}</span>
        <span className="block text-[11px]" style={{ color: MUTED }}>
          <b style={{ color: grade === "Iconic" ? RED : INK }}>{grade}</b> · {looked ? "he looked at the camera" : where}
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
        <p className="mt-2 text-[13px]" style={{ color: MUTED }}>
          Bigfoot: {TRUST_WORDS[run.trust]}. He’ll remember you next trip.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {run.photos.map((p, i) => (
            <Photo key={i} cryptid={p.cryptid} grade={p.grade} where={p.where} bomb={p.bomb} looked={p.looked} />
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
