/**
 * Hollow Creek: the Hunt's town. Main Street is the drawing; each building opens a room, and each spot
 * in a room opens a screen the Hunt already has (Basecamp's tabs, the papers, the trail cams, the cards).
 * The phone and the backpack are always at the bottom, and Head out goes back to the map.
 * The places, rooms and what each action opens live in lib/hollow-creek.ts.
 */
import { SheetGrab, useSwipeDown } from "@/components/sheet-grab";
import { createPortal } from "react-dom";
import { lazy, Suspense, useEffect, useMemo, useState, useRef } from "react";
import { ArrowLeft, Armchair, Inbox as InboxIcon, Lock, ShoppingBag, Search, Signpost, Backpack, BookOpen, Camera, Cctv, ChefHat, FlaskConical, GraduationCap, IdCard, Map as MapIcon, Monitor, Newspaper, PawPrint, Smartphone, TrendingUp, Trophy, Wallet as WalletIcon, X } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { StationTab } from "@/components/hunt-station";
import { goToScreen } from "@/components/screen-tabs";
import { Talk } from "@/components/talk";
import { SoundToggle } from "@/components/sound-toggle";
import * as sfx from "@/lib/sfx";
import { TEST_APP, WINDOW_MS } from "@/lib/cryptids";
import { useWalkthrough, Walkthrough } from "@/components/hollow-walkthrough";
import { InkIcon } from "@/components/hunt-journal";
import { RoadPlanner } from "@/components/road-planner";
import { TipCard } from "@/components/tip-card";
import { useBackClose } from "@/lib/sheet-back";
import { ADDED_BUILDINGS, homeOf, MAIN_STREET, PLACES, placeBadge, placeOpen, portraitOf, townFirst, voiceOf, type GameId, type HollowCounts, type HollowGo, type HollowPlace, type HollowRoom, type HollowSpot } from "@/lib/hollow-creek";
import type { HuntBag } from "@/lib/hunt";

const LongRoad = lazy(() => import("@/components/long-road"));
const HollowGame = lazy(() => import("@/components/hollow-games"));

const PAPER = "#f5eede";
const INK = "#2a2620";
const MUTED = "#6b6455";
const LINE = "#d6ccb6";
const GOLD = "#e2b15a";

/** "Thursday evening": the town's clock is your clock. */
/** A spot near you with something out this window. */
export type OutThere = { name: string; kind: string; miles: number; until: number; lat: number; lon: number };
/** The forecast: what's at a spot near you in a window, now or up to 8 hours on. */
export type Forecast = { window: number; from: number; until: number; spot: string; tile: string; held: boolean; name: string; kind: string; miles: number; creature: string; tier: string; gear: string[]; sure: boolean };

function whenNow(d = new Date()) {
  const h = d.getHours();
  const part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 20 ? "evening" : "night";
  return { words: `${d.toLocaleDateString(undefined, { weekday: "long" })} ${part}`, dark: h >= 20 || h < 6, dusk: h >= 17 && h < 20 };
}

function Badge({ n, small = false }: { n: number; small?: boolean }) {
  if (!n) return null;
  return (
    <span className={"inline-flex items-center justify-center rounded-full bg-[#e23d2b] px-1.5 font-semibold text-[#fff8f2] " + (small ? "h-[18px] min-w-[18px] text-[12px]" : "h-5 min-w-5 text-[12px]")}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** The wooden bar along the bottom (in town, and under the hunt card outside). */
const WOOD = { background: "linear-gradient(#6b4a2a, #543820)", boxShadow: "inset 0 2px 0 #8a6a44, inset 0 4px 0 rgba(0,0,0,.18), 0 -3px 10px rgba(74,48,24,.25)" };

/** What the phone's badge counts: the kinds of thing waiting for you (its Inbox's lines), not every card pack. */
const waiting = (c: HollowCounts) => [c.papers, c.cams, c.cards, c.dish, c.repairs].filter((n) => (n ?? 0) > 0).length;

/** The backpack or the phone, on the bar. */
function PocketButton({ which, counts, onClick }: { which: "pack" | "phone"; counts: HollowCounts; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-16 flex-col items-center gap-0.5 text-xs">
      <span className="relative grid size-12 place-items-center rounded-full bg-[#f8f2e3] text-[#2a2620]" style={{ boxShadow: "0 0 0 2px #c08a2c, 0 2px 0 #3a2616" }}>
        {which === "pack" ? <InkIcon name="bag" size={28} /> : <Smartphone className="size-6" aria-hidden />}
        {which === "phone" ? (
          <span className="absolute -top-1 -right-1">
            <Badge n={waiting(counts)} small />
          </span>
        ) : null}
      </span>
      {which === "pack" ? "Backpack" : "Phone"}
    </button>
  );
}

/**
 * Outside, the same bar as in town: your backpack and your phone go everywhere, and the middle
 * button takes you back to town. Their sheets open over the map.
 */
export function OutsideBar({ counts, cash, level, onTown, onGo }: { counts: HollowCounts; cash: number | null; level: { level: number; rank: string }; onTown: () => void; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  const [sheet, setSheet] = useState<"phone" | "pack" | null>(null);
  useBackClose(() => setSheet(null), Boolean(sheet));
  return (
    <>
      <nav aria-label="Backpack, town and phone" className="pointer-events-auto mt-2 flex w-full max-w-md items-center justify-between gap-3 rounded-[22px] px-3 py-2 text-[#f5eede]" style={WOOD}>
        <PocketButton which="pack" counts={counts} onClick={() => (sfx.swoosh(), setSheet("pack"))} />
        <button type="button" onClick={onTown} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-[#8a3b2e] text-base font-semibold text-[#fff8f2]" style={{ boxShadow: "0 0 0 2px #c08a2c, 0 3px 0 #3a2616" }}>
          <Signpost className="size-5" aria-hidden /> Into town
        </button>
        <PocketButton which="phone" counts={counts} onClick={() => (sfx.swoosh(), setSheet("phone"))} />
      </nav>
      {sheet ? (
        <div className="journal hollow-paper pointer-events-auto fixed inset-0 z-[64]">
          <Sheet title={sheet === "phone" ? "Your phone" : "Your backpack"} onClose={() => setSheet(null)}>
            {sheet === "phone" ? <PhoneApps cash={cash} counts={counts} onGo={onGo} /> : <PackItems level={level} counts={counts} onGo={onGo} />}
          </Sheet>
        </div>
      ) : null}
    </>
  );
}

/**
 * Walking over to another building (a screen in a different place from where you are): Main Street,
 * then the street closes in on the building, then its inside with its name on a sign. A second and a
 * half; a tap skips it. Drawn over everything (the screen opens under it).
 */
function Arrival({ place, back = false, onDone }: { place: HollowPlace; back?: boolean; onDone: () => void }) {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (place.id !== "station") sfx.doorBell();
    const out = window.setTimeout(() => setLeaving(true), reduced ? 650 : 1500);
    const done = window.setTimeout(onDone, reduced ? 900 : 1850);
    return () => {
      window.clearTimeout(out);
      window.clearTimeout(done);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Where the building stands on the drawing (its tap area, or its tag for a place drawn on top).
  const added = ADDED_BUILDINGS.find((b) => b.id === place.id);
  const cx = place.w ? place.x + place.w / 2 : (added?.x ?? place.x);
  const cy = place.w ? place.y + place.h / 2 : (added?.y ?? place.y);
  const home = place.id === "station";
  return createPortal(
    <div
      role="status"
      aria-label={home ? "Back at your station" : `${back ? "Walking back to" : "Walking over to"} ${place.name}`}
      onClick={onDone}
      className={"fixed inset-0 z-[90] overflow-hidden transition-opacity duration-300 " + (leaving ? "opacity-0" : "opacity-100")}
      style={{ background: PAPER }}
    >
      {reduced ? null : (
        <div
          aria-hidden
          className="arrive-zoom absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ width: "max(100vw, 56.25vh)", aspectRatio: `${MAIN_STREET.aspect}`, transformOrigin: `${cx}% ${cy}%`, ["--tx" as string]: `${50 - cx}%`, ["--ty" as string]: `${50 - cy}%` }}
        >
          <img src={MAIN_STREET.art} alt="" className="absolute inset-0 size-full" draggable={false} />
          {ADDED_BUILDINGS.map((b) => (
            <img key={b.id} src={b.art} alt="" draggable={false} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%` }} />
          ))}
        </div>
      )}
      {place.room ? <img aria-hidden src={place.room.art} alt="" className={"absolute inset-0 size-full object-cover " + (reduced ? "" : "arrive-room")} draggable={false} /> : null}
      <div className="absolute inset-x-6 top-[38%] flex justify-center">
        <div className={"journal-page journal-framed px-6 py-4 text-center " + (reduced ? "" : "arrive-sign")} style={{ borderWidth: 15, borderImageWidth: "15px", color: INK }}>
          <p className="text-[12.5px]" style={{ color: MUTED }}>
            {home ? "Back home" : back ? "You walk back to" : "You walk over to"}
          </p>
          <p className="font-serif text-[30px] leading-tight font-semibold">{place.name}</p>
          <p className="mt-0.5 text-[13px]" style={{ color: MUTED }}>
            {place.who}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function HollowCreek({
  counts,
  cash,
  level,
  onGo,
  onBag,
  onClassic,
  onClose,
  outThere = [],
  onGoTo,
  forecast = [],
  holdsLeft = 0,
  onHold,
  catches = null,
  onGift,
}: {
  /** Your catches so far (null until known): the first-day walkthrough runs for a new player. */
  catches?: number | null;
  /** The walkthrough's gift after the first catch (true when it was given just now). */
  onGift?: () => Promise<boolean>;
  /** Holds left today, and holding what's at a spot now (an error message, or null when it worked). */
  holdsLeft?: number;
  onHold?: (f: Forecast) => Promise<string | null>;
  /** What's out near you over the next 8 hours (the forecast). */
  forecast?: Forecast[];
  /** Spots near you with something out right now (nearest first): the strip that sends you out. */
  outThere?: OutThere[];
  /** Go on "Out there now": head out and mark that spot on the map. */
  onGoTo?: (spot: OutThere) => void;
  counts: HollowCounts;
  cash: number | null;
  level: { level: number; rank: string };
  /** Open a Hunt screen (everything but a reveal, which shows in the room). */
  onGo: (go: Exclude<HollowGo, { to: "reveal" } | { to: "road" } | { to: "game" }>) => void;
  onBag?: (bag: HuntBag) => void;
  /** The old Basecamp sheet, for anything the town doesn't reach yet. */
  onClassic: () => void;
  onClose: () => void;
}) {
  const walk = useWalkthrough(catches, townFirst());
  const [placeId, setPlaceId] = useState<string | null>(null);
  // The walkthrough happens at Luann's counter.
  useEffect(() => {
    if (walk.step === "start" || walk.step === "caught" || walk.step === "next") setPlaceId("diner");
  }, [walk.step]);
  const [sheet, setSheet] = useState<"phone" | "pack" | "forecast" | "directory" | null>(null);
  const [road, setRoad] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [game, setGame] = useState<GameId | null>(null);
  const place = PLACES.find((p) => p.id === placeId) ?? null;
  // Point Basecamp at the right screen first, so it opens there.
  /** Walking over to another building: the street, the building coming closer, its sign (Arrival). */
  const [arriving, setArriving] = useState<HollowPlace | null>(null);
  const [arrivingBack, setArrivingBack] = useState(false);
  // Done with a screen in another building (the photo desk at the Bureau, say): you walk back to where
  // you were, and see it (cryptid-hunt.tsx sends "hollow-back" with the building you're leaving).
  const backTo = useRef<HollowPlace | null>(null);
  backTo.current = (game ? (homeOf({ to: "game", game }) ?? null) : null) ?? PLACES.find((p) => p.id === placeId) ?? null;
  useEffect(() => {
    const walkBack = (e: Event) => {
      const left = (e as CustomEvent<string>).detail;
      const here = backTo.current;
      if (!here || !left || here.name === left) return;
      setArrivingBack(true);
      setArriving(here);
    };
    window.addEventListener("hollow-back", walkBack);
    return () => window.removeEventListener("hollow-back", walkBack);
  }, []);
  /**
   * Open a screen. From a room or a screen (`here`) or the directory, a screen in another building
   * shows you walking over there first; your phone's and backpack's apps open where you stand.
   */
  const open = (go: Exclude<HollowGo, { to: "reveal" }>, from: "here" | "directory" | "phone" = "here") => {
    if (go.to === "road") {
      sfx.swoosh();
      return setPlanning(true);
    }
    const dest = from === "phone" ? null : homeOf(go);
    if (dest && dest.id !== placeId) {
      setArrivingBack(false);
      setArriving(dest);
    }
    if (go.to === "game") return setGame(go.game);
    if (go.to === "basecamp" && go.key && go.view) goToScreen(go.key, go.view, go.sub);
    onGo(go);
  };
  // Back closes the top thing: a sheet, then a room, then the town.
  useBackClose(onClose);
  useBackClose(() => setPlaceId(null), Boolean(place));
  useBackClose(() => setSheet(null), Boolean(sheet));

  // While you're in town, everything you open from it is drawn on the town's paper (the Hollow Creek
  // theme for the whole page, whatever yours is), and your own theme comes back when you head out.
  useEffect(() => {
    const el = document.documentElement;
    const was = { theme: el.dataset.theme, palette: el.dataset.palette, scheme: el.style.colorScheme };
    el.dataset.theme = "light";
    el.dataset.palette = "hollow";
    el.style.colorScheme = "light";
    return () => {
      if (was.theme) el.dataset.theme = was.theme;
      else delete el.dataset.theme;
      if (was.palette) el.dataset.palette = was.palette;
      else delete el.dataset.palette;
      el.style.colorScheme = was.scheme;
    };
  }, []);

  // The town's sounds: birds by day, crickets at night, while it's open.
  useEffect(() => {
    sfx.preloadSounds(["ambience-", "door-bell", "drive", "cash", "voice"]);
    const h = new Date().getHours();
    sfx.startAmbience(h >= 20 || h < 6);
    return () => sfx.stopAmbience();
  }, []);
  const [closedNote, setClosedNote] = useState<string | null>(null);
  useEffect(() => {
    if (!closedNote) return;
    const t = window.setTimeout(() => setClosedNote(null), 3200);
    return () => window.clearTimeout(t);
  }, [closedNote]);
  // A building that's just opened to you: said once, on the street.
  useEffect(() => {
    try {
      const seen = new Set(JSON.parse(localStorage.getItem("hunt-town-opened") ?? "[]") as string[]);
      const fresh = PLACES.filter((p) => p.opensAt && level.level >= p.opensAt && !seen.has(p.id));
      for (const p of PLACES) if (p.opensAt && level.level >= p.opensAt) seen.add(p.id);
      localStorage.setItem("hunt-town-opened", JSON.stringify([...seen]));
      // A player who was already past the level when this came in has nothing new to hear about.
      if (fresh.length && localStorage.getItem("hunt-town-opened-v")) setClosedNote(`Now open: ${fresh.map((p) => p.name).join(" and ")}.`);
      localStorage.setItem("hunt-town-opened-v", "1");
    } catch {
      // Fine: no note.
    }
  }, [level.level]);
  const enter = (p: HollowPlace) => {
    if (!placeOpen(p, level.level)) {
      sfx.tap();
      return setClosedNote(`${p.name} opens at level ${p.opensAt}. You’re level ${level.level}: catch more to get there.`);
    }
    if (p.room || p.id === "station") {
      if (p.id !== "station") sfx.doorBell();
      setPlaceId(p.id);
    }
    else if (p.go && p.go.to !== "reveal") open(p.go);
  };

  const walkCard =
    walk.step !== "done" && !sheet ? (
      <Walkthrough
        inline={Boolean(place?.room)}
            step={walk.step}
            go={walk.go}
            forecast={forecast}
            canHold={Boolean(onHold) && holdsLeft > 0 && !forecast.some((f) => f.held)}
            onHold={onHold}
            onHeadOut={onClose}
            onCards={() => open({ to: "cards" })}
            onForecast={() => setSheet("forecast")}
            onGift={onGift ?? (async () => false)}
          />
    ) : null;

  return (
    <div
      role="dialog"
      aria-label="Hollow Creek"
      className="journal hollow-paper fixed inset-0 z-[64] flex flex-col"
      style={{ background: PAPER, color: INK }}
      // Every tap in town clicks; going in a door, the sheets and the road have their own sounds.
      onClickCapture={(e) => {
        const t = e.target as Element;
        // Pieces in your station make their own sound when tapped: no click on top of it.
        if (t.closest?.("[data-own-sound]")) return;
        if (t.closest?.("button")) sfx.tap();
      }}
    >
      <div className="relative min-h-0 flex-1">
        {place?.id === "station" ? (
          <StationScreen onBag={onBag} onBack={() => setPlaceId(null)} onGame={(g) => open({ to: "game", game: g })} onGo={open} />
        ) : place?.room ? (
          <RoomScreen key={place.id} place={place} room={place.room} counts={counts} onGo={open} onBack={() => setPlaceId(null)} panel={walk.step !== "out" ? walkCard : null} />
        ) : (
          <TownScreen counts={counts} cash={cash} level={level} onEnter={enter} onDirectory={() => (sfx.swoosh(), setSheet("directory"))} onLevel={() => open({ to: "level" })} outThere={outThere} onHeadOut={onClose} onGoTo={onGoTo} onForecast={forecast.length ? () => (sfx.swoosh(), setSheet("forecast")) : undefined} />
        )}
        {!place ? walkCard : null}
        {closedNote ? (
          <p role="status" className="pointer-events-none absolute inset-x-4 bottom-14 z-20 rounded-xl px-4 py-3 text-center text-sm font-medium shadow-lg" style={{ background: INK, color: PAPER }}>
            {closedNote}
          </p>
        ) : null}
        {walk.step === "done" && !sheet ? <TipCard className="absolute inset-x-3 top-28 z-20" /> : null}
      </div>

      <nav className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-[#f5eede]" style={WOOD}>
        <PocketButton which="pack" counts={counts} onClick={() => (sfx.swoosh(), setSheet("pack"))} />
        {outThere.length && onGoTo ? (
          <button
            type="button"
            onClick={() => onGoTo(outThere[0]!)}
            aria-label={`Head out: something at ${outThere[0]!.name}, ${outThere[0]!.miles < 0.1 ? "right here" : `${outThere[0]!.miles.toFixed(1)} miles`}${outThere.length > 1 ? `, ${outThere.length - 1} more nearby` : ""}`}
            className="relative flex h-[52px] min-w-0 flex-1 items-center gap-2 rounded-full bg-[#8a3b2e] pr-4 pl-3 text-left text-[#fff8f2]"
            style={{ boxShadow: "0 0 0 2px #c08a2c, 0 3px 0 #3a2616" }}>
            <span className="relative grid size-3 shrink-0 place-items-center" aria-hidden>
              <span className="absolute inline-flex size-3 rounded-full bg-[#ffd9c9] opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[#ffd9c9]" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[15px] font-semibold">Head out{outThere.length > 1 ? ` · ${outThere.length} nearby` : ""}</span>
              <span className="block truncate text-[12px] opacity-85">
                {outThere[0]!.name} · {outThere[0]!.miles < 0.1 ? "right here" : `${outThere[0]!.miles.toFixed(1)} mi`}
              </span>
            </span>
          </button>
        ) : (
                  <button type="button" onClick={onClose} className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-[#8a3b2e] text-base font-semibold text-[#fff8f2]" style={{ boxShadow: "0 0 0 2px #c08a2c, 0 3px 0 #3a2616" }}>
            <MapIcon className="size-5" aria-hidden /> Head out hunting
          </button>
        )}
        <PocketButton which="phone" counts={counts} onClick={() => (sfx.swoosh(), setSheet("phone"))} />
      </nav>

      {game ? (
        <Suspense fallback={null}>
          <HollowGame
            id={game}
            onClose={() => {
              // A game in another building than the room you're in: walk back to the room.
              const from = homeOf({ to: "game", game });
              if (from && place && from.id !== place.id) {
                setArrivingBack(true);
                setArriving(place);
              }
              setGame(null);
            }}
            onGo={open}
          />
        </Suspense>
      ) : null}
      {arriving ? <Arrival key={`${arriving.id}${arrivingBack ? "-back" : ""}`} place={arriving} back={arrivingBack} onDone={() => setArriving(null)} /> : null}
      {planning ? (
        <RoadPlanner
          onClose={() => setPlanning(false)}
          onStart={() => (setPlanning(false), onClose())}
          onHome={() => (setPlanning(false), sfx.drive(), setRoad(true))}
        />
      ) : null}
      {road ? (
        <Suspense fallback={null}>
          <LongRoad onClose={() => setRoad(false)} />
        </Suspense>
      ) : null}
      {sheet ? (
        <Sheet title={sheet === "phone" ? "Your phone" : sheet === "forecast" ? "The forecast" : sheet === "directory" ? "Town directory" : "Your backpack"} onClose={() => setSheet(null)}>
          {sheet === "directory" ? (
            <Directory level={level.level} onPlace={(p) => (setSheet(null), enter(p))} onGo={(g) => open(g, "directory")} onClassic={TEST_APP ? () => (setSheet(null), onClassic()) : undefined} />
          ) : sheet === "forecast" ? (
            <ForecastList forecast={forecast} holdsLeft={holdsLeft} onHold={onHold} onGo={() => (setSheet(null), onClose())} />
          ) : sheet === "phone" ? (
            <PhoneApps cash={cash} counts={counts} onGo={(g) => open(g, "phone")} onTravel={(g) => open(g, "directory")} />
          ) : (
            <PackItems level={level} counts={counts} onGo={(g) => open(g, "phone")} />
          )}
        </Sheet>
      ) : null}
    </div>
  );
}

function TownScreen({
  counts,
  cash,
  level,
  onEnter,
  onDirectory,
  onLevel,
  outThere,
  onHeadOut,
  onGoTo,
  onForecast,
}: {
  outThere: OutThere[];
  onHeadOut: () => void;
  onGoTo?: (spot: OutThere) => void;
  onForecast?: () => void;
  counts: HollowCounts;
  cash: number | null;
  level: { level: number; rank: string };
  onEnter: (p: HollowPlace) => void;
  onDirectory: () => void;
  onLevel: () => void;
}) {
  const [now, setNow] = useState(() => whenNow());
  useEffect(() => {
    const t = setInterval(() => setNow(whenNow()), 60_000);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <div className="absolute inset-0 overflow-y-auto overscroll-contain">
        {/* The drawing sits a little down the page, so the hill's tags (Terry's shack) clear the header:
            above it, its own top edge mirrored, so the paper runs on without a seam. */}
        <div aria-hidden className="relative mx-auto h-14 w-full max-w-[520px]">
          <div className="absolute inset-0 -scale-y-100" style={{ backgroundImage: `url(${now.dark ? MAIN_STREET.night : MAIN_STREET.art})`, backgroundSize: "100% auto", backgroundPosition: "top" }} />
          {now.dusk ? <div className="absolute inset-0" style={{ background: "#c77b3a", opacity: 0.16, mixBlendMode: "multiply" }} /> : null}
        </div>
        <div className="relative mx-auto w-full max-w-[520px]" style={{ aspectRatio: `${MAIN_STREET.aspect}` }}>
          <img src={now.dark ? MAIN_STREET.night : MAIN_STREET.art} alt={`Hollow Creek${now.dark ? " at night" : ""}, drawn in ink: a main street of shops and houses with trees and lampposts`} className="absolute inset-0 size-full select-none" draggable={false} />
          {ADDED_BUILDINGS.map((b) => (
            <img
              key={b.id}
              src={b.art}
              alt={b.alt}
              draggable={false}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 select-none"
              style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, filter: now.dark ? "brightness(0.5) saturate(0.6) hue-rotate(185deg)" : undefined }}
            />
          ))}
          {/* Dusk warms the town a little (night has its own drawing). */}
          {now.dusk ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "#c77b3a", opacity: 0.16, mixBlendMode: "multiply" }} /> : null}

          <header className="pointer-events-none absolute inset-x-0 -top-14 z-10 flex items-start justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] [&_button]:pointer-events-auto">
            {/* On a paper label, so it reads over the painted sky (and the moon) at any hour. */}
            <div className="min-w-0 rounded-[12px] px-3 pt-1 pb-1.5" style={{ background: "rgba(251,247,238,.9)", boxShadow: "0 0 0 1px rgba(42,38,32,.18), 0 2px 6px rgba(42,38,32,.18)", color: INK }}>
              <h1 className="font-serif text-[24px] leading-tight font-semibold">Hollow Creek</h1>
              <p className="text-[13px]" style={{ color: MUTED }}>
                {now.words}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              {cash !== null ? (
                <span aria-label={`${cash.toLocaleString()} Bounty Bucks`} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold" style={{ background: INK, color: PAPER }}>
                  <Glyph name="bounty-bucks" emoji="💵" size={18} /> {cash.toLocaleString()}
                </span>
              ) : null}
              <div className="flex items-center gap-1.5">
                <SoundToggle className="grid size-9 place-items-center rounded-full border" style={{ borderColor: INK, background: "rgba(251,247,238,.9)", color: INK }} />
                <button type="button" onClick={onLevel} className="flex h-9 items-center rounded-full border px-3 text-[13px] font-semibold" style={{ borderColor: INK, background: "rgba(251,247,238,.9)", color: INK }}>
                  Lv {level.level}, {level.rank}
                </button>
              </div>
            </div>
          </header>

          {PLACES.map((p) => {
            const n = placeBadge(p, counts);
            const chipOnly = p.w === 0;
            const chip = (
              <span
                className={"inline-flex h-[24px] items-center gap-1 rounded-[6px] border px-2 font-serif text-[13px] leading-none font-semibold whitespace-nowrap " + (chipOnly ? "border-dashed" : "")}
                style={{ background: "rgba(251,247,238,.94)", color: INK, borderColor: "rgba(42,38,32,.45)", boxShadow: "0 1px 0 rgba(42,38,32,.25), 0 2px 5px rgba(42,38,32,.18)" }}
              >
                {p.name}
                {placeOpen(p, level.level) ? <Badge n={n} small /> : <Lock className="size-3 opacity-60" aria-label={`opens at level ${p.opensAt}`} />}
              </span>
            );
            return chipOnly ? (
              <button
                key={p.id}
                type="button"
                aria-label={`${p.name}. ${p.who}`}
                onClick={() => onEnter(p)}
                className="absolute flex h-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center px-2"
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
              >
                {chip}
              </button>
            ) : (
              <button
                key={p.id}
                type="button"
                aria-label={`${p.name}. ${p.who}`}
                onClick={() => onEnter(p)}
                className={"absolute flex justify-center rounded-xl border-2 " + (p.tagBelow ? "items-end" : "items-start")}
                style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`, borderColor: "transparent" }}
              >
                {/* The tag sits just above the roof, so the building shows. */}
                <span className={p.tagBelow ? "-mb-[18px]" : "-mt-[22px]"}>{chip}</span>
              </button>
            );
          })}
        </div>
        {/* Room to scroll the bottom of the town above the card. */}
        <div className="h-24" />
      </div>

      <button type="button" onClick={onDirectory} className="absolute left-3 bottom-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold shadow-[0_2px_6px_rgba(42,38,32,.3)]" style={{ background: PAPER, color: INK, border: `1.5px solid ${INK}` }}>
        <Signpost className="size-4" aria-hidden /> Town directory
      </button>
      {onForecast ? (
        <button type="button" onClick={onForecast} className="absolute right-3 bottom-3 rounded-full px-3 py-1.5 text-[12.5px] font-semibold shadow-[0_2px_6px_rgba(42,38,32,.3)]" style={{ background: PAPER, color: INK, border: `1.5px solid ${INK}` }}>
          Tonight's forecast
        </button>
      ) : null}
    </>
  );
}

function RoomHeader({ name, sub, onBack }: { name: string; sub: string; onBack: () => void }) {
  return (
    <header className="flex items-center gap-2.5 px-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] pb-2.5">
      <button type="button" aria-label="Back to Main Street" onClick={onBack} className="screen-back">
        <ArrowLeft className="size-5" aria-hidden />
      </button>
      <div className="min-w-0">
        <h1 className="font-serif text-[26px] leading-tight font-semibold">{name}</h1>
        <p className="truncate text-[13px]" style={{ color: MUTED }}>
          {sub}
        </p>
      </div>
    </header>
  );
}

/** The room's frame: 340px on a 390px phone, the same shape on narrower ones, so the drawing trims the same everywhere. */
const FRAME_H = "min(340px, 87.2vw)";

function RoomScreen({
  place,
  room,
  counts,
  onGo,
  onBack,
  panel,
}: {
  place: HollowPlace;
  room: HollowRoom;
  counts: HollowCounts;
  onGo: (go: Exclude<HollowGo, { to: "reveal" }>) => void;
  onBack: () => void;
  /** Something in place of the speaker (the walkthrough at Luann's counter). */
  panel?: React.ReactNode;
}) {
  const [at, setAt] = useState(room.spots[0]!.id);
  const [reveal, setReveal] = useState<string | null>(null);
  const spot: HollowSpot = room.spots.find((s) => s.id === at) ?? room.spots[0]!;
  const go = (g: HollowGo) => (g.to === "reveal" ? (sfx.eerie(), setReveal(g.text)) : onGo(g));
  // The drawing covers the frame: its own shape, at least the frame's width and height, trimmed around `focus`.
  const inner = useMemo(
    () => ({ aspectRatio: `${room.aspect}`, width: `max(100%, calc(${FRAME_H} * ${room.aspect}))`, left: `${room.focus * 100}%`, top: "50%", transform: `translate(-${room.focus * 100}%, -50%)` }),
    [room.aspect, room.focus],
  );
  return (
    <div className="absolute inset-0 flex flex-col overflow-y-auto overscroll-contain">
      <RoomHeader name={place.name} sub={place.tier ? `${place.tier} · ${room.sub}` : room.sub} onBack={onBack} />
      <div className="relative shrink-0 overflow-hidden" style={{ height: FRAME_H }}>
        <div className="absolute" style={inner}>
          {room.art ? (
            <img src={room.art} alt={room.alt} className="absolute inset-0 size-full select-none" draggable={false} />
          ) : (
            <div role="img" aria-label={room.alt} className="absolute inset-0 flex items-end justify-center bg-[#e9e1cf] pb-3 text-[12px]" style={{ color: MUTED }}>
              Drawing coming soon
            </div>
          )}
          {room.spots.map((s) => {
            const on = s.id === at;
            const n = s.badge ? (counts[s.badge] ?? 0) : 0;
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => (setAt(s.id), setReveal(null))}
                className="absolute inline-flex h-8 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap shadow-[0_2px_6px_rgba(42,38,32,.3)]"
                style={{ left: `${s.x}%`, top: `${s.y}%`, ...(on ? { background: GOLD, color: INK } : { background: "rgba(42,38,32,.88)", color: PAPER }) }}
              >
                {s.name}
                <Badge n={n} small />
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 border-t px-3.5 pt-3.5 pb-5" style={{ background: "#fbf7ee", borderColor: LINE }}>
        {panel ?? (
        <>
        <Talk
          key={spot.id + (reveal ?? "")}
          who={spot.who}
          text={reveal ?? spot.says}
          face={portraitOf(spot.who) ? { src: portraitOf(spot.who)!, zoom: true } : null}
          mark={spot.mark}
          tint={spot.tint}
          pitch={voiceOf(spot.who).pitch}
          voiceId={voiceOf(spot.who).id}
          quiet={!voiceOf(spot.who).id}
        />
        <div className="flex flex-col gap-2">
          {spot.actions.map((a) => (
            <button key={a.label} type="button" onClick={() => go(a.go)} className="flex min-h-14 items-center gap-3 rounded-[14px] border bg-white px-3.5 py-2 text-left" style={{ borderColor: LINE }}>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{a.label}</span>
                <span className="block text-[12px]" style={{ color: MUTED }}>
                  {a.note}
                </span>
              </span>
              <span aria-hidden style={{ color: MUTED }}>
                ›
              </span>
            </button>
          ))}
        </div>
        </>
        )}
      </div>
    </div>
  );
}

/** Your station: the Hunt's own room and screens, drawn portrait with tall walls. */
function StationScreen({ onBag, onBack, onGame, onGo }: { onBag?: (bag: HuntBag) => void; onBack: () => void; onGame: (g: GameId) => void; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  // The mail: anything that's come is on the porch, and goes in when you're home.
  const [porch, setPorch] = useState<string | null>(null);
  const [onWay, setOnWay] = useState(0);
  useEffect(() => {
    let unsub = () => {};
    let dead = false;
    void import("@/components/hollow-games/mail").then(({ collectMail, useMail }) => {
      if (dead) return;
      const show = (s: ReturnType<typeof useMail.getState>) => {
        setOnWay(s.mail?.length ?? 0);
        if (!s.porch) return;
        const { came, waiting } = s.porch;
        setPorch([came.length ? `The mail came: ${came.join(", ")}. It's in your bag and your kit.` : "", waiting.length ? `No room in your bag for ${waiting.join(", ")}: it's waiting on the porch.` : ""].filter(Boolean).join(" "));
        s.clearPorch();
      };
      unsub = useMail.subscribe(show);
      show(useMail.getState());
      void collectMail();
    });
    return () => {
      dead = true;
      unsub();
    };
  }, []);
  const station = (view: "pets" | "shop" | "research" | "trophies") => () => onGo({ to: "basecamp", tab: "station", key: "station", view });
  const craft = () => onGo({ to: "basecamp", tab: "craft" });
  // Pieces in the room that open something, and what.
  const USE_GO: Record<string, () => void> = {
    "computer-desk": () => onGame("computer"),
    "coffee-table": () => onGame("catalog"),
    "specimen-shelf": () => onGo({ to: "shelf" }),
    "trophy-shelf": station("trophies"),
    "pack-hook": () => onGo({ to: "basecamp", tab: "bag" }),
    bookshelf: station("research"),
    "camp-stove": craft,
    fireplace: craft,
    dinette: craft,
  };
  const uses: Record<string, string> = {
    "computer-desk": `Squatchslist and the shops${onWay ? ` · ${onWay} in the mail` : ""}`,
    "coffee-table": "The Big Book",
    "specimen-shelf": "Specimen jars and charms",
    "trophy-shelf": "Your trophies",
    "pack-hook": "Your bag",
    bookshelf: "Your research",
    "camp-stove": "Cook bait, build trail cams and lenses",
    fireplace: "Cook bait, build trail cams and lenses",
    dinette: "Cook bait, build trail cams and lenses",
  };
  const MENU: [string, typeof Camera, () => void][] = [
    ["Pets", PawPrint, station("pets")],
    ["Furniture", Armchair, station("shop")],
    ["Research", GraduationCap, station("research")],
    ["Trophies", Trophy, station("trophies")],
    ["Shelf", FlaskConical, () => onGo({ to: "shelf" })],
    [onWay ? `Computer · ${onWay}` : "Computer", Monitor, () => onGame("computer")],
    ["Big Book", BookOpen, () => onGame("catalog")],
    ["Stove", ChefHat, craft],
    ["Bag", Backpack, () => onGo({ to: "basecamp", tab: "bag" })],
  ];
  return (
    <div className="hollow-paper absolute inset-0 overflow-y-auto overscroll-contain bg-bg text-ink">
      <div style={{ background: PAPER, color: INK }}>
        <RoomHeader name="Your station" sub="Your room, your pets, your things" onBack={onBack} />
        {porch ? (
          <p role="status" className="mx-4 mb-2 rounded-xl px-3 py-2 text-[13px]" style={{ background: "#fff8c4", border: "1px solid #e3d48a" }}>
            📦 {porch}
          </p>
        ) : null}
      </div>
      {/* The darkroom first: the thing you come home to do. */}
      <div className="px-4 pb-2">
        <button type="button" onClick={() => onGame("darkroom")} className="flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left" style={{ borderColor: "#4a1f1a", background: "#2a1412", color: "#f1d9c9" }}>
          <Camera className="size-5 shrink-0 opacity-80" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-serif text-[16px] font-semibold leading-tight">The darkroom</span>
            <span className="block text-[12px] opacity-80">Develop your photos</span>
          </span>
          <span aria-hidden className="opacity-70">›</span>
        </button>
      </div>
      {/* Your room, drawn as it is: your furniture, your pets, and how comfortable it is. Tap a piece to use it. */}
      <div className="px-4 pb-1">
        <StationTab onBag={onBag} tall only="home" uses={uses} onUse={(id) => USE_GO[id]?.()} />
      </div>
      <p className="px-4 pt-2 text-[12px]" style={{ color: MUTED }}>
        Tap the computer, the stove, the Shelf, your pack and the rest of your things to use them.
      </p>
      {/* Everything, also as a short list. */}
      <div className="grid grid-cols-3 gap-1.5 px-4 pt-2 pb-8" role="group" aria-label="In your station">
        {MENU.map(([name, Icon, go]) => (
          <button key={name} type="button" onClick={go} className="flex h-11 items-center gap-1.5 rounded-lg border px-2 text-left text-[13px] font-semibold" style={{ borderColor: LINE, background: "#fbf7ee" }}>
            <Icon className="size-4 shrink-0" style={{ color: MUTED }} aria-hidden />
            <span className="min-w-0 truncate">{name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
/** Your station's screens, for the directory (the room itself opens them from its pieces). */
const STATION_LINKS: { label: string; note: string; go: Exclude<HollowGo, { to: "reveal" }> }[] = [
  { label: "The darkroom", note: "Develop your photos", go: { to: "game", game: "darkroom" } },
  { label: "Computer", note: "Squatchslist, the shops, your mail", go: { to: "game", game: "computer" } },
  { label: "Big Book", note: "Abominable’s mail-order catalog", go: { to: "game", game: "catalog" } },
  { label: "Stove", note: "Cook bait, build trail cams and lenses", go: { to: "basecamp", tab: "craft" } },
  { label: "Shelf", note: "Specimen jars and charms", go: { to: "shelf" } },
  { label: "Trophies", note: "What you’ve earned", go: { to: "basecamp", tab: "station", key: "station", view: "trophies" } },
  { label: "Research", note: "What the Bureau’s taught you", go: { to: "basecamp", tab: "station", key: "station", view: "research" } },
  { label: "Your pets", note: "How they’re doing", go: { to: "basecamp", tab: "station", key: "station", view: "pets" } },
  { label: "Furniture", note: "For your room", go: { to: "basecamp", tab: "station", key: "station", view: "shop" } },
  { label: "Bag", note: "What you’re carrying", go: { to: "basecamp", tab: "bag" } },
];

/**
 * Every place in town and every screen inside it, in one list (the signpost on Main Street): find a
 * screen by name and go straight there, or walk into the place.
 */
function Directory({ level, onPlace, onGo, onClassic }: { level: number; onPlace: (p: HollowPlace) => void; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void; /** The old Basecamp menus (the test app only). */ onClassic?: () => void }) {
  const [q, setQ] = useState("");
  const places = PLACES.map((p) => {
    const links = !placeOpen(p, level)
      ? []
      : p.id === "station"
        ? STATION_LINKS
        : (p.room?.spots ?? []).flatMap((s) => s.actions.flatMap((a) => (a.go.to === "reveal" ? [] : [{ label: a.label, note: a.note, go: a.go }])));
    return { p, links };
  });
  const needle = q.trim().toLowerCase();
  const hits = needle
    ? places
        .map(({ p, links }) => ({ p, links: p.name.toLowerCase().includes(needle) ? links : links.filter((l) => `${l.label} ${l.note}`.toLowerCase().includes(needle)) }))
        .filter(({ p, links }) => links.length || p.name.toLowerCase().includes(needle))
    : places;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <label className="flex h-11 items-center gap-2 rounded-full border px-3.5" style={{ borderColor: LINE, background: "#fff" }}>
        <Search className="size-4 shrink-0" style={{ color: MUTED }} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a place or a screen" aria-label="Find a place or a screen" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
      </label>
      {hits.length ? null : <p className="text-center text-[14px]" style={{ color: MUTED }}>Nothing in town by that name.</p>}
      {hits.map(({ p, links }) => (
        <section key={p.id} aria-label={p.name} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
          <button type="button" onClick={() => onPlace(p)} className="flex items-baseline justify-between gap-2 text-left">
            <span className="min-w-0">
              <span className="block font-serif text-[19px] leading-tight font-semibold">{p.name}</span>
              {p.tier ? <span className="block text-[12.5px]" style={{ color: MUTED }}>{p.tier}</span> : null}
            </span>
            <span className="shrink-0 text-[12.5px] font-semibold underline underline-offset-2" style={{ color: MUTED }}>
              {placeOpen(p, level) ? "Go inside" : `Opens at level ${p.opensAt}`}
            </span>
          </button>
          <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
            {links.map((l) => (
              <li key={l.label}>
                <button type="button" onClick={() => onGo(l.go)} className="flex min-h-12 w-full items-center gap-3 rounded-[12px] border bg-white px-3 py-1.5 text-left" style={{ borderColor: LINE }}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-tight">{l.label}</span>
                    <span className="block truncate text-[12.5px]" style={{ color: MUTED }}>
                      {l.note}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {onClassic ? (
        <button type="button" onClick={onClassic} className="mt-2 text-center text-[13px] underline underline-offset-2" style={{ color: MUTED }}>
          The old Basecamp menus
        </button>
      ) : null}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const swipe = useSwipeDown(onClose);
  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/45" onClick={onClose}>
      <section role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} data-sheet-scroll {...swipe} className="journal hollow-paper journal-screen max-h-[85%] w-full min-w-0 overflow-x-hidden overflow-y-auto rounded-t-[26px] px-[18px] pt-2.5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-ink" style={{ boxShadow: "0 -3px 0 #6b4a2a, 0 -5px 0 #4a3018, 0 -10px 24px rgba(74,48,24,.3)" }}>
        <SheetGrab onClose={onClose} />
        <div className="mt-1 flex items-center justify-between">
          <h2 className="font-serif text-[26px] font-semibold">{title}</h2>
        </div>
        <div className="mt-4">{children}</div>
      </section>
    </div>
  );
}

/** The next 8 hours near you, window by window: where, what, the gear it takes. Later windows can change with the weather. */
function ForecastList({ forecast, holdsLeft, onHold, onGo }: { forecast: Forecast[]; holdsLeft: number; onHold?: (f: Forecast) => Promise<string | null>; onGo: () => void }) {
  const t = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const holding = forecast.some((f) => f.held);
  const hold = async (f: Forecast) => {
    if (!onHold) return;
    setBusy(f.spot);
    const err = await onHold(f);
    setBusy(null);
    if (err) setSaid(err);
    else {
      sfx.cash();
      setSaid(`Held. The ${f.creature} waits at ${f.name} until ${t(f.until + WINDOW_MS)}.`);
    }
  };
  const windows = [...new Set(forecast.map((f) => f.window))];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-label="The forecast near you">
      <p className="text-[13px] text-muted">
        Within 2 miles of you. Later hours can change with the weather.
        {onHold ? ` Hold one that's out now and it waits for you through the next window (${holdsLeft} ${holdsLeft === 1 ? "hold" : "holds"} left today, one at a time).` : ""}
      </p>
      {said ? (
        <p role="status" className="journal-note px-3 py-2 text-[13.5px]">
          {said}
        </p>
      ) : null}
      {windows.map((w, i) => {
        const rows = forecast.filter((f) => f.window === w).slice(0, 6);
        const now = i === 0 && w * WINDOW_MS <= Date.now();
        return (
          <section key={w}>
            <h3 className="mb-1.5 font-serif text-[16px] font-semibold">
              {now ? `Now, until ${t(rows[0]!.until)}` : `${t(rows[0]!.from)} to ${t(rows[0]!.until)}`}
            </h3>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              {rows.map((f, i) => (
                <li key={i} className="journal-note flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">
                      {f.creature}
                      {f.tier !== "common" ? <span className="ml-1.5 text-[12px] font-semibold text-[#8f6414] uppercase">{f.tier}</span> : null}
                    </span>
                    <span className="block truncate text-[12.5px] text-muted">
                      {f.name} · {f.miles < 0.1 ? "right here" : `${f.miles.toFixed(1)} mi`}
                      {f.gear.length ? ` · needs ${f.gear.join(", ").toLowerCase()}` : ""}
                    </span>
                  </span>
                  {f.held ? (
                    <span className="font-hand shrink-0 -rotate-6 rounded-sm border border-[#8a3b2e] px-1.5 text-[14px] text-[#8a3b2e]">Held for you</span>
                  ) : now && onHold && !holding && holdsLeft > 0 ? (
                    <button type="button" disabled={busy !== null} onClick={() => void hold(f)} aria-label={`Hold the ${f.creature} at ${f.name}`} className="journal-tab h-11 shrink-0 px-3.5 text-[13px] font-semibold disabled:opacity-50">
                      {busy === f.spot ? "Holding…" : "Hold"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <button type="button" onClick={onGo} className="journal-button h-12 font-semibold">
        Head out hunting
      </button>
    </div>
  );
}

type Tile = { label: string; note: string; icon: React.ReactNode; tint: string; badge?: number; go: Exclude<HollowGo, { to: "reveal" }> | (() => void) };

function Tiles({ tiles, onGo }: { tiles: Tile[]; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {tiles.map((t) => (
        <button key={t.label} type="button" onClick={() => (typeof t.go === "function" ? t.go() : onGo(t.go))} className="journal-slot relative flex flex-col items-center gap-1.5 px-1 pt-3 pb-2.5">
          <span className="grid size-11 place-items-center rounded-[13px] text-[#2a2620]" style={{ background: t.tint + "55", boxShadow: "inset 0 0 0 1.5px rgba(42,38,32,.55)" }}>
            {t.icon}
          </span>
          <span className="font-serif text-[14px] font-semibold">{t.label}</span>
          <span className="text-[12px] text-muted">{t.note}</span>
          {t.badge ? (
            <span className="absolute top-1.5 right-2">
              <Badge n={t.badge} small />
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function PhoneApps({ cash, counts, onGo, onTravel }: { cash: number | null; counts: HollowCounts; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void; /** An inbox line: go to the building it's in. */ onTravel?: (g: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  const [inbox, setInbox] = useState(false);
  const m = (view: string, sub?: string) => ({ to: "basecamp" as const, tab: "money" as const, key: "money" as const, view, sub });
  if (inbox) return <Inbox counts={counts} onGo={onTravel ?? onGo} onBack={() => setInbox(false)} />;
  const tiles: Tile[] = [
    { label: "Inbox", note: waiting(counts) ? `${waiting(counts)} waiting` : "All caught up", icon: <InboxIcon className="size-6" />, tint: "#e8a08a", badge: waiting(counts), go: () => setInbox(true) },
    { label: "Wallet", note: cash === null ? "Bounty Bucks" : `${cash.toLocaleString()} Bounty Bucks`, icon: <WalletIcon className="size-6" />, tint: GOLD, go: m("wallet") },
    { label: "Lurkari", note: "What the woods left behind", icon: <ShoppingBag className="size-6" />, tint: "#9fd0a8", go: { to: "game", game: "murkari" } },
    { label: "Robbin’ Hood", note: "Stocks, commission-free*", icon: <TrendingUp className="size-6" />, tint: "#9cc7b0", go: { to: "game", game: "stocks" } },
    { label: "Critter", note: "The feed", icon: <Glyph name="critter-logo" emoji="🦗" size={26} />, tint: "#7fb26a", go: m("critter") },
    { label: "Trail cams", note: "What they saw", icon: <Cctv className="size-6" />, tint: "#b9a3c9", badge: counts.cams, go: { to: "cams" } },
    { label: "Papers", note: "The latest", icon: <Newspaper className="size-6" />, tint: "#cfc8b8", badge: counts.papers, go: { to: "papers" } },
  ];
  return <Tiles tiles={tiles} onGo={onGo} />;
}

/**
 * The phone's Inbox: everything waiting for you, wherever it is in town (the red badges on the
 * buildings, in one list), and the mail on its way. Each line opens its screen.
 */
function Inbox({ counts, onGo, onBack }: { counts: HollowCounts; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void; onBack: () => void }) {
  const [mail, setMail] = useState<{ here: number; coming: number; next: number | null }>({ here: 0, coming: 0, next: null });
  useEffect(() => {
    let unsub = () => {};
    void import("@/components/hollow-games/mail").then(({ useMail }) => {
      const read = (lines: { arrives: number }[] | null) => {
        const now = Date.now();
        const all = lines ?? [];
        const coming = all.filter((l) => l.arrives > now);
        setMail({ here: all.length - coming.length, coming: coming.length, next: coming.length ? Math.min(...coming.map((l) => l.arrives)) : null });
      };
      read(useMail.getState().mail);
      unsub = useMail.subscribe((st) => read(st.mail));
    });
    return () => unsub();
  }, []);
  const n = (k: keyof HollowCounts) => counts[k] ?? 0;
  const plural = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  const rows: { key: string; title: string; where: string; go: Exclude<HollowGo, { to: "reveal" }> }[] = [];
  if (n("papers")) rows.push({ key: "papers", title: plural(n("papers"), "new paper", "new papers"), where: "Creek Courier", go: { to: "papers" } });
  if (n("cams")) rows.push({ key: "cams", title: plural(n("cams"), "trail cam shot to look at", "trail cam shots to look at"), where: "Terry’s shack", go: { to: "cams" } });
  if (n("cards")) rows.push({ key: "cards", title: plural(n("cards"), "card pack to open", "card packs to open"), where: "Luann’s Diner", go: { to: "cards" } });
  if (n("dish")) rows.push({ key: "dish", title: "Your dish is ready", where: "The stove, at your station", go: { to: "basecamp", tab: "craft" } });
  if (n("repairs")) rows.push({ key: "repairs", title: plural(n("repairs"), "piece of gear nearly worn out", "pieces of gear nearly worn out"), where: "Repair bench, Brandt Hardware", go: { to: "basecamp", tab: "money", key: "money", view: "shops", sub: "bench" } });
  if (mail.here) rows.push({ key: "mail-here", title: `${plural(mail.here, "parcel", "parcels")} on your porch`, where: "Your station: it comes in when you’re home", go: { to: "game", game: "computer" } });
  if (mail.coming) rows.push({ key: "mail-coming", title: `${plural(mail.coming, "order", "orders")} in the mail`, where: `First one ${mail.next ? `arrives ${new Date(mail.next).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "soon"}`, go: { to: "game", game: "computer" } });
  return (
    <div className="grid gap-2" aria-label="Inbox">
      <button type="button" onClick={onBack} className="flex items-center gap-1.5 self-start text-[13px] font-semibold" style={{ color: MUTED }}>
        <ArrowLeft className="size-4" aria-hidden /> Apps
      </button>
      <h3 className="font-serif text-[20px] font-semibold">Inbox</h3>
      {rows.length ? (
        <ul className="grid gap-1.5">
          {rows.map((r) => (
            <li key={r.key}>
              <button type="button" onClick={() => onGo(r.go)} className="flex min-h-14 w-full items-center gap-3 rounded-[12px] border bg-white px-3 py-2 text-left" style={{ borderColor: LINE }}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold leading-tight">{r.title}</span>
                  <span className="block truncate text-[12.5px]" style={{ color: MUTED }}>
                    {r.where}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-center text-[14px]" style={{ color: MUTED }}>
          All caught up. Nothing’s waiting for you.
        </p>
      )}
    </div>
  );
}

function PackItems({ level, counts, onGo }: { level: { level: number; rank: string }; counts: HollowCounts; onGo: (g: Exclude<HollowGo, { to: "reveal" }>) => void }) {
  const tiles: Tile[] = [
    { label: "Field guide", note: "Everything you’ve seen", icon: <BookOpen className="size-6" />, tint: "#d9a07a", go: { to: "guide" } },
    { label: "Your level", note: `Level ${level.level}`, icon: <IdCard className="size-6" />, tint: "#8fb3d1", go: { to: "level" } },
    { label: "Bag", note: "What you’re carrying", icon: <Backpack className="size-6" />, tint: "#c9b98f", go: { to: "basecamp", tab: "bag" } },
    { label: "Cards", note: "Sightings decks", icon: <span className="text-lg font-bold">♠</span>, tint: "#7fb26a", badge: counts.cards, go: { to: "cards" } },
  ];
  return <Tiles tiles={tiles} onGo={onGo} />;
}
