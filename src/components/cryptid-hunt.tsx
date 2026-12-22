/**
 * Cryptid Hunt: tracks on the map, a sighting when you're within 100 feet,
 * the specimen card, and the field guide.
 */
import { useTip } from "@/lib/tips";
import { SheetGrab, useSwipeDown } from "@/components/sheet-grab";
import { brandById, gearClearX } from "@/lib/brands";
import { nativeApp } from "@/lib/native";
import { TownTab } from "@/components/hunt-town";
import { sendSealed } from "@/lib/chat-outbox";
import { Picker } from "@/components/picker";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, CloudDownload, CloudOff, Backpack, MapPin, Cctv, GalleryHorizontalEnd, Coins, FlaskRound, Hammer, House, Landmark, Loader2, Newspaper, Tent, X } from "lucide-react";
import {
  HUNT_KIND_NAMES,
  HUNT_MAX_MPH,
  SHOWN_CREATURES,
  SIGHT_FEET,
  FAR_FEET,
  TEST_APP,
  TRACKS_MILES,
  WHEN_NAMES,
  creatureById,
  feetBetween,
  huntTile,
  WINDOW_MS,
  huntTilesNear,
  specimenRank,
  spawnsFor,
  sunHour,
  tracksArea,
  windowOf,
  catchSeed,
  type Body,
  type Creature,
  type HuntSpot,
  type Spawn,
  type Specimen,
} from "@/lib/cryptids";
import { useCreatureArt } from "@/lib/cryptid-art";
import { OUTLINES } from "@/lib/cryptid-outlines";
import { CryptidCamera } from "@/components/cryptid-camera";
import { HuntManual } from "@/components/hunt-manual";
import { SendToSheet } from "@/components/chat-send";
import { EventChip, EventSheet, refreshHuntEvent, useHuntEvent } from "@/components/hunt-event";
import { chatPhotoData } from "@/lib/chat-photo";
import { sendToThread } from "@/lib/messages";
import { Glyph } from "@/components/glyph";
import { PART_GLYPH_NAME, strangeGlyph, supplyGlyphName } from "@/lib/glyph-map";
import { ShelfScreen } from "@/components/hunt-shelf";
import { PickupScene } from "@/components/hunt-pickup-scene";
import { refreshShelf, useShelf } from "@/lib/hunt-shelf";
import { PART_GLYPH, partName, wornEffects } from "@/lib/hunt-charms";
import { NewspapersScreen, PlaceCam, TrailCamsScreen } from "@/components/hunt-papers-cams";
import { onHuntOpen, setCritterOpen, takeHuntOpen, type HuntOpen } from "@/lib/hunt-notify";
import { EverythingOwned } from "@/components/hunt-owned";
import { pushBack } from "@/lib/sheet-back";
import { loadIssues, refreshPapers, settledAt, SETTLE_MS, unreadIssues, useIssues } from "@/lib/newspapers";
import { buildTime, FIRST_KIND_XP, gearCap, LEGEND_LEVEL, lensCap, levelInfo, maxCamsOut, noteLevel, PASSING_LEVEL, perksFor, radarHours, unlocksAt, XP_FOR, XP_FOR_TIER, xpOf, type LevelInfo } from "@/lib/hunt-level";
import { BUILD_MS, camRoomLeft, isHardware, placeCam, returnReadyCam, startBuild, unseenShots, useTrailCams } from "@/lib/trail-cams";
import { buildLens, buildRadar, LENS_BUILD_MS, RADAR_BUILD_MS, RADAR_CAP, RADAR_MAX_MPH, radarOn, useGadgets } from "@/lib/hunt-gadgets";
import { getHuntPhoto, saveHuntPhoto, useHuntPhoto, type HuntPhoto } from "@/lib/hunt-photos";
import { addNote, isPending, keepBag, keepSpecimens, keptBag, keptSpecimens, loadFieldLog, newBaitId, noSignal, pendingId, standIns, startFieldLog, whenSynced, whenTurned, type FieldNote } from "@/lib/field-log";
import { baitHere as baitOnPhone, cookHere, pickupHere, settleBag, unpackHere } from "@/lib/field-bag";
import { FieldLogBar } from "@/components/field-log-bar";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { setTileWeather, skyEvents, SNOW_GRACE_MIN, SNOW_TRACKS_X, snowOnGround, tileWeatherFor, WEATHER_WORDS, type SkyNow } from "@/lib/hunt-sky";
import { CaseFile, MoneyPanel } from "@/components/hunt-money";
import { GroupHunt } from "@/components/hunt-group";
import { NightRecorder } from "@/components/hunt-night";
import { PetPortrait, StationTab } from "@/components/hunt-station";
import { HollowCreek, OutsideBar, type Forecast, type OutThere } from "@/components/hollow-creek";
import { townScreen } from "@/lib/hollow-creek";
import type { MoneyView } from "@/components/hunt-money";
import type { TownView } from "@/components/hunt-town";
import type { StationView_ } from "@/components/hunt-station";

/** A Hunt screen opened from town: which one (Basecamp's tab, view and sub-screen), and its name and line on the paper. */
type TownScreen = { tab: "bag" | "craft" | "money" | "station" | "town"; view?: string; panelSub?: string; title: string; sub: string; /** The building it's in ("The Bureau"), said over the title. */ where?: string };
import { hollowCreekOn, homeOf, townFirst, type GameId, type HollowCounts, type HollowGo } from "@/lib/hollow-creek";
import { conditionOf } from "@/lib/kit-life";
import { kitQ, knows, petAlong } from "@/lib/hunt-kit";
import { EMF_X } from "@/lib/photo-market";
import { MASTERY_TRACKS_X } from "@/lib/research";
import { TURF_TRACKS_X, useAtlasPerks } from "@/lib/atlas-hunt";
import { CLUE_MILES, setLocal, setNearby, type LocalSpot } from "@/lib/hunt-local";
import { addMiles, arrive, ARRIVE_FEET, ARRIVE_MPH, countyGas, finishStop, loadLeg, nextStop, onLeg, saveLeg, stakeoutResult, type NearSpot, type OutLeg, type OutStop } from "@/lib/long-road/outdoor";
import type { SoloSave } from "@/lib/sightings/solo";
import { RoadStrip, StrangeCard } from "@/components/road-strip";
import { markStrange, strangeFor, type RealStrange } from "@/lib/long-road/strange-real";
import { TipCard } from "@/components/tip-card";
import { CompassRose, GearPlate, InkIcon, WarmthBadge } from "@/components/hunt-journal";
import { tip } from "@/lib/tips";
import { walkStep } from "@/components/hollow-walkthrough";
import { isFullMoon, skyEvents as skyEventsAt } from "@/lib/hunt-sky";
import { spotMemory, visitSpot } from "@/lib/spot-memory";
import { setHuntFix } from "@/lib/hunt-fix";
import { noteLiveFix } from "@/lib/live-dot";
import { batX, breedOf, petGlyph, petKindWords, PETS, strayAt, TREAT_PRICE, type Species } from "@/lib/station";
import type { Arrival } from "@/lib/pets";
import { money, slabStyle } from "@/lib/photo-market";
import { forgetTile, keptTile, readTileFile, saveHuntArea, spotCache, tileStore, useHuntSave, type KeptTile as KeptArea } from "@/lib/hunt-tiles";
import type { Hold, HuntBag, HuntBoardRow, HuntTile } from "@/lib/hunt";
import {
  BAIT_ARRIVES_MS,
  BAIT_STAYS_MS,
  BAIT_STATES,
  GEAR_GLYPHS,
  GEAR_KINDS,
  GEAR_NAMES,
  GEAR_WHERE,
  PICKUP_FEET,
  PICKUP_SECONDS,
  SPECIAL_FOR,
  gearFor,
  gearWords,
  isIngredient,
  pickupDay,
  specialAt,
  type GearKind,
  type Supply,
} from "@/lib/hunt-supplies";
import { MIGRATION, type MigrationLeg } from "@/lib/cryptid-migration";
import { COOK_MS, INGREDIENTS, INGREDIENT_GLYPHS, INGREDIENT_NAMES, INGREDIENT_WHERE, RECIPES, SECRET_RECIPES, type Ingredient, type Recipe } from "@/lib/hunt-recipes";
import { useBackClose } from "@/lib/sheet-back";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { STRANGE_DAYS, type StrangeDay } from "@/lib/strange-days";
import type { Clipping, StrangeToday } from "@/lib/strange";
import { STATE_NAMES } from "@/lib/state-names";
import { isHaunt, hauntedHour, withHaunts } from "@/lib/haunted";
import { HAUNT_RANGE_FEET, HauntedMeter } from "@/components/haunted-meter";

export type HuntMark = {
  id: string; kind: "tracks" | "fresh" | "gear" | "food" | "bait" | "paper" | "road"; lat: number; lon: number; feet: number; glyph?: string; emoji?: string; name?: string;
  /** Tracks: where the spot itself is (somewhere in the area), for the line and its distance. Not drawn. */
  to?: { lat: number; lon: number };
};

type Fix = { lat: number; lon: number; accuracy: number | null; mph: number | null; at: number };

/** Areas: kept on the phone a week (so reopening the hunt needs nothing from the server). */
type KeptTile = { at: number; tile: HuntTile };

/** Supplies within this far show on the map and in the status. */
const SUPPLY_MILES = 0.5;

/** The hunt: watches your location closely (only while it's open), and works out what's near. */
const SightingsScreen = lazy(() => import("@/components/sightings/sightings-screen"));
const HollowGame = lazy(() => import("@/components/hollow-games"));
const SoloMatch = lazy(() => import("@/components/sightings/sightings-solo").then((m) => ({ default: m.SoloMatch })));

export function CryptidHunt({
  onMarks,
  onFirstFix,
  onFix,
  onShow,
  onTarget,
  onClose,
}: {
  onMarks: (marks: HuntMark[]) => void;
  onFirstFix?: (lat: number, lon: number) => void;
  /** Every fix while hunting (the map's dot moves with each one; see live-dot.ts). */
  onFix?: (fix: { lat: number; lon: number; t: number }) => void;
  /** Fit the map to these places ([lon, lat]). */
  onShow?: (points: [number, number][]) => void;
  /** Mark a spot on the map to head for (null: take the mark away), and fly there. */
  onTarget?: (target: { lat: number; lon: number; name: string } | null) => void;
  onClose: () => void;
}) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tiles, setTiles] = useState<Record<string, HuntTile | null>>({});
  const [tick, setTick] = useState(0);
  const [guide, setGuide] = useState(false);
  const [caught, setCaught] = useState<Specimen | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Cryptids held at their spots for you (holdCryptid), and how many holds are left today.
  const [holds, setHolds] = useState<Hold[]>([]);
  const [holdsLeft, setHoldsLeft] = useState(3); // HOLDS_A_DAY in lib/hunt.ts, until the server says

  useEffect(() => {
    let dead = false;
    import("@/lib/hunt")
      .then(({ myHolds }) => myHolds())
      .then((r) => !dead && (setHolds(r.holds), setHoldsLeft(r.left)))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);
  const giftHere = useCallback(async (): Promise<boolean> => {
    const { walkthroughGift } = await import("@/lib/hunt");
    return (await walkthroughGift()).given;
  }, []);
  const holdHere = async (f: Forecast): Promise<string | null> => {
    try {
      const { holdCryptid } = await import("@/lib/hunt");
      const r = await holdCryptid({ data: { tile: f.tile, spot: f.spot, preview: TEST_APP } });
      setHolds(r.holds);
      setHoldsLeft(r.left);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Couldn't hold it.";
    }
  };
  /** Strange Days: today's oddity (if any), and the clippings you've kept. */
  const [strange, setStrange] = useState<StrangeToday | null>(null);
  const [clipping, setClipping] = useState<StrangeDay | null>(null);
  const [drift, setDrift] = useState<string | null>(null);
  const [strangeBusy, setStrangeBusy] = useState(false);
  // Live content (content.ts): posts, stories, ads and pictures added since this build.
  useEffect(() => {
    void import("@/lib/content-sync").then(({ startLiveContent }) => startLiveContent());
    // Hollow Creek: a notification for each chapter still to come.
    void import("@/lib/story-alerts").then(({ scheduleStoryAlerts, scheduleSquatchAlerts }) => Promise.all([scheduleStoryAlerts(), scheduleSquatchAlerts()])).catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    void import("@/lib/strange")
      .then(({ strangeToday }) => strangeToday({ data: { day: localDay() } }))
      .then((state) => {
        if (live) setStrange(state);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const strangeNow = strange?.today && !strange.done && (!strange.today.night || isNight()) ? STRANGE_DAYS.find((e) => e.id === strange.today?.id) ?? null : null;
  // When it first shows: its glyph drifts across the screen for a few seconds.
  const drifted = useRef(false);
  useEffect(() => {
    if (!strangeNow || drifted.current) return;
    drifted.current = true;
    setDrift(strangeNow.glyph);
    const t = window.setTimeout(() => setDrift(null), 5200);
    return () => window.clearTimeout(t);
  }, [strangeNow]);
  async function lookStrange(event: StrangeDay) {
    setStrangeBusy(true);
    try {
      const { collectStrange } = await import("@/lib/strange");
      setStrange(await collectStrange({ data: { day: localDay(), id: event.id } }));
      setClipping(event);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't keep that clipping.");
    } finally {
      setStrangeBusy(false);
    }
  }
  const [mine, setMine] = useState<Specimen[] | null>(null);
  const me = useCurrentUser();
  // Your level, from your catches (and a note when it goes up).
  // From the server (catches, streaks, clippings, photos, sightings, tips); from catches alone until it answers.
  const [serverLevel, setServerLevel] = useState<LevelInfo | null>(null);
  const level = useMemo(() => serverLevel ?? levelInfo(xpOf(mine ?? [])), [serverLevel, mine]);
  const [levelOpen, setLevelOpen] = useState(false);
  // The hunt card starts folded to one line, so the map gets the screen; it opens by itself when
  // there's something to do. `cardOpen` null: follow that; true/false: you chose.
  // Left open last time: open again (kept on this phone).
  const [cardOpen, setCardOpenRaw] = useState<boolean | null>(() => {
    try {
      return localStorage.getItem("hunt-card-open") === "1" ? true : null;
    } catch {
      return null;
    }
  });
  const setCardOpen = (v: boolean | null) => {
    setCardOpenRaw(v);
    try {
      if (v === true) localStorage.setItem("hunt-card-open", "1");
      else if (v === false) localStorage.removeItem("hunt-card-open");
    } catch {
      // Not kept.
    }
  };
  const [moreOpen, setMoreOpen] = useState(false);
  const swipeFrom = useRef<number | null>(null);
  const busyWas = useRef(false);
  // A townsfolk tip waiting to be read opens the card too.
  const tipShowing = useTip((t) => t.tip) !== null;
  const [levelUp, setLevelUp] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    import("@/lib/hunt")
      .then(({ huntLevel }) => huntLevel())
      .then((info) => live && setServerLevel(info))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [mine]);
  useEffect(() => {
    if (!serverLevel) return;
    if (noteLevel(serverLevel.level) != null) setLevelUp(serverLevel.level);
  }, [serverLevel]);
  /** XP for something besides a catch (the server checks it and says your new level). */
  function earn(data: { source: "clear" | "sighting" | "tip"; ref: string; specimen?: string; kind?: string }) {
    void import("@/lib/hunt")
      .then(({ awardXp }) => awardXp({ data }))
      .then(setServerLevel)
      .catch(() => {});
  }
  useEffect(() => {
    if (!levelUp) return;
    const t = window.setTimeout(() => setLevelUp(null), 9000);
    return () => window.clearTimeout(t);
  }, [levelUp]);
  const [mapping, setMapping] = useState(false);
  // Registered once, at the bottom: the field guide and a new catch have their own handlers above it.
  // (Turning it off while they were open put it back on top when they closed, above the town and
  // its sheets, so the next back left the whole hunt.)
  useBackClose(onClose);
  // The hunt card's height, so the map's buttons can sit just above it.
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = cardRef.current;
    if (!node) return;
    const root = document.documentElement;
    const watch = new ResizeObserver(() => root.style.setProperty("--hunt-card-h", `${node.offsetHeight}px`));
    watch.observe(node);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--hunt-card-h");
    };
  }, []);
  // Trail cams and the paper: all kept on the phone.
  const cams = useTrailCams();
  const issues = useIssues();
  const [papersOpen, setPapersOpen] = useState<{ id: string | null } | null>(null);
  /** The spot a newspaper story's about, pinned on the map. */
  const [paperPin, setPaperPin] = useState<{ lat: number; lon: number; name: string } | null>(null);
  const [camsOpen, setCamsOpen] = useState<{ id: string | null } | null>(null);
  // The seasonal event (hunt-events.ts): how far along, and its sheet.
  const huntEvent = useHuntEvent();
  const [eventOpen, setEventOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  // Sightings packs waiting to be opened: a number on the Cards button (earned by travel, wins, or bought).
  const [cardPacks, setCardPacks] = useState(0);
  useEffect(() => {
    if (cardsOpen) return;
    let live = true;
    import("@/lib/sightings/collection")
      .then((m) => m.myCollection())
      .then((c) => live && setCardPacks(c.packs.left))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [cardsOpen]);
  // The field manual, and a one-time nudge to read it.
  const [manualOpen, setManualOpen] = useState(false);
  const [manualHint, setManualHint] = useState(() => {
    try {
      return !localStorage.getItem("hunt-manual-seen");
    } catch {
      return false;
    }
  });
  const manualSeen = () => {
    setManualHint(false);
    try {
      localStorage.setItem("hunt-manual-seen", "1");
    } catch {
      // Not kept: it asks again next time.
    }
  };
  // Your worn charms (kept on the phone for the camera, trail cams, radar and builds).
  useShelf();
  /** Whether the town is on, and how it opens a screen: for a tapped notification (set up once, below). */
  const hollowOnRef = useRef(false);
  const townGoRef = useRef<(go: Exclude<HollowGo, { to: "reveal" }>) => void>(() => {});
  // A tapped notification: open what it was about.
  useEffect(() => {
    const show = (open: HuntOpen) => {
      if (open.open === "trailcam") setCamsOpen({ id: open.cam });
      else if (open.open === "newspaper") setPapersOpen({ id: open.issue });
      else if (open.open === "town") {
        // A new chapter: the story (or the screen it names), as the town shows it.
        if (hollowOnRef.current) return townGoRef.current({ to: "basecamp", tab: "town", key: "town", view: open.screen ?? "story" });
        void import("@/components/hunt-town").then(({ openTown }) => openTown((open.screen ?? "story") as never));
        setBagTab("town");
        setBagOpen(true);
      } else if ((open.open === "critter" || open.open === "money") && hollowOnRef.current) {
        // In town: that one Money screen, on the town's paper.
        if (open.open === "critter" && open.post) setCritterOpen(open.post);
        townGoRef.current(open.open === "critter" ? { to: "basecamp", tab: "money", key: "money", view: "critter" } : { to: "basecamp", tab: "money", key: "money", view: open.view, sub: open.sub });
      } else if (open.open === "critter" || open.open === "money") {
        // A reply on Critter: Money › Critter, with the thread open. A fund or share alert: its Money screen.
        void import("@/components/screen-tabs").then(({ goToScreen }) => goToScreen("money", open.open === "critter" ? "critter" : open.view, open.open === "money" ? open.sub : undefined));
        if (open.open === "critter" && open.post) setCritterOpen(open.post);
        setBagTab("money");
        setBagOpen(true);
      }
    };
    const first = takeHuntOpen();
    if (first) show(first);
    return onHuntOpen(() => {
      const next = takeHuntOpen();
      if (next) show(next);
    });
  }, []);

  // High-accuracy location only while the hunt is open: every fresh fix, straight to the map's dot.
  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("This device can't share a location.");
      return;
    }
    let id: number | null = null;
    let rough = false;
    const onComputer = () => !nativeApp && typeof window.matchMedia === "function" && !window.matchMedia("(pointer: coarse)").matches;
    const found = (pos: GeolocationPosition) => {
      setError(null);
      const next = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
        mph: pos.coords.speed != null && Number.isFinite(pos.coords.speed) ? pos.coords.speed * 2.237 : null,
        at: pos.timestamp || Date.now(),
      };
      setFix(next);
      setHuntFix(next);
      noteLiveFix({ lat: next.lat, lon: next.lon, t: next.at, accuracy: next.accuracy });
      onFixRef.current?.({ lat: next.lat, lon: next.lon, t: next.at });
    };
    const start = () => {
      if (id != null) return;
      id = navigator.geolocation.watchPosition(
      (pos) => found(pos),
      (err) => {
        if (err.code === 1) {
          setError("Location is blocked. Allow it for The American Atlas to hunt.");
          return;
        }
        // No GPS fix (a computer has none, or indoors): a rougher one from Wi-Fi will do to start.
        if (!rough) {
          rough = true;
          navigator.geolocation.getCurrentPosition(
            (pos) => found(pos),
            () => setError(onComputer() ? "Couldn't find this computer's location. Check that location is turned on for your browser in the computer's settings, then try again." : "Couldn't read your location. Step outside or try again."),
            { enableHighAccuracy: false, maximumAge: 10 * 60_000, timeout: 20_000 },
          );
          return;
        }
        setError(onComputer() ? "Couldn't find this computer's location. Check that location is turned on for your browser in the computer's settings, then try again." : "Couldn't read your location. Step outside or try again.");
      },
      // No cached positions: a fresh one each time, as often as the phone has one.
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
      );
    };
    const stop = () => {
      if (id != null) navigator.geolocation.clearWatch(id);
      id = null;
    };
    // The hunt's GPS only while it's on screen: in the background travel tracking (if it's on) carries on.
    const onVis = () => (document.visibilityState === "hidden" ? stop() : start());
    if (document.visibilityState !== "hidden") start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Over to you on the map, once.
  const centered = useRef(false);
  useEffect(() => {
    if (!fix || centered.current) return;
    centered.current = true;
    onFirstFix?.(fix.lat, fix.lon);
  }, [fix, onFirstFix]);

  // A new window every two hours: check every half minute.
  useEffect(() => {
    const timer = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Your catches: from the server (kept on the phone), or with no signal the kept copy; either way
  // with the ones still waiting to sync (field-log.ts) on top.
  useEffect(() => {
    startFieldLog();
    void (async () => {
      await loadFieldLog();
      try {
        const { mySpecimens } = await import("@/lib/hunt");
        const list = await mySpecimens();
        keepSpecimens(list);
        setMine([...standIns(), ...list]);
      } catch {
        setMine([...standIns(), ...((await keptSpecimens()) ?? [])]);
      }
    })();
  }, []);
  useEffect(() => {
    if (mine) keepSpecimens(mine.filter((m) => !isPending(m.id)));
  }, [mine]);
  // Field notes going through once there's signal: a catch's stand-in becomes the real one (its
  // photo with it); one the server turns down comes back out, with why.
  useEffect(() => {
    const offDone = whenSynced(({ note, result }) => {
      if (note.kind !== "catch" || !note.stand) return;
      const real = result as Specimen;
      const standId = note.stand.id;
      setMine((cur) => (cur ?? []).map((m) => (m.id === standId ? real : m)));
      setCaught((cur) => (cur?.id === standId ? real : cur));
      void getHuntPhoto(standId).then(async (photo) => {
        if (!photo) return;
        await saveHuntPhoto(real.id, photo);
        void import("@/lib/bounty").then(({ filePhoto }) => filePhoto({ data: { id: real.id, clear: photo.clear, ...(photo.shot ?? {}) } })).catch(() => {});
        if (photo.clear) earn({ source: "clear", ref: real.id });
      });
    });
    const offTurned = whenTurned((note: FieldNote, why) => {
      if (note.kind === "catch" && note.stand) {
        const standId = note.stand.id;
        setMine((cur) => (cur ?? []).filter((m) => m.id !== standId));
      }
      setNote(`${note.label} didn't count: ${why}`);
    });
    // Once they've all gone, the server's bag and wallet again.
    const offSync = (async () => (await import("@/lib/field-log")).useFieldLog.subscribe((st, prev) => {
      if (prev.syncing && !st.syncing) {
        refreshBagRef.current?.();
        void loadWallet();
      }
    }))();
    return () => {
      offDone();
      offTurned();
      void offSync.then((off) => off());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hunt spots for the tiles within a mile (looked up the first time, then kept).
  const wanted = fix ? huntTilesNear(fix.lat, fix.lon).join(",") : "";
  useEffect(() => {
    if (!wanted) return;
    const need = wanted.split(",").filter((t) => !spotCache.has(t));
    const known = Object.fromEntries(wanted.split(",").filter((t) => spotCache.has(t)).map((t) => [t, spotCache.get(t)!]));
    setTiles((cur) => ({ ...cur, ...known }));
    if (!need.length) {
      setMapping(false);
      return;
    }
    let live = true;
    let tries = 0;
    let timer = 0;
    const missing = new Set<string>();
    const got = (tile: string, raw: HuntTile, keep: boolean) => {
      const data = withHaunts(tile, raw);
      spotCache.set(tile, data);
      if (keep) void tileStore.put(tile, { at: Date.now(), tile: data } satisfies KeptTile).catch(() => undefined);
      setTiles((cur) => ({ ...cur, [tile]: data }));
    };
    const ask = async () => {
      // Areas kept on the phone first: no server and no download.
      for (const t of wanted.split(",").filter((t) => !spotCache.has(t))) {
        const kept = await keptTile(t);
        if (kept && live) got(t, kept, false);
      }
      const left = wanted.split(",").filter((t) => !spotCache.has(t));
      if (!left.length || !live) {
        if (live) setMapping(false);
        return;
      }
      try {
        const { huntSpots } = await import("@/lib/hunt");
        const { links, why } = await huntSpots({ data: { tiles: left, missing: [...missing].filter((t) => left.includes(t)) } });
        for (const t of left) missing.delete(t);
        if (!live) return;
        let problem: string | null = null;
        // Each area's spots straight from its file on R2.
        await Promise.all(
          Object.entries(links).map(async ([tile, url]) => {
            if (!url) return;
            try {
              const res = await fetch(url);
              // The file's gone from R2: ask for the area to be looked up again.
              if (res.status === 404) {
                missing.add(tile);
                return;
              }
              if (!res.ok) throw new Error(`Couldn't download the area (${res.status})`);
              const raw = (await res.json()) as unknown;
              // An area from before gear and bait (a fallback link) isn't kept: it'll be looked up again.
              got(tile, readTileFile(raw), !Array.isArray(raw));
            } catch (err) {
              problem = err instanceof Error ? err.message : "Couldn't download an area.";
            }
          }),
        );
        if (!live) return;
        const reasons = [...new Set(Object.values(why))].filter((r) => !r.startsWith("Looking up") && !r.startsWith("Next area"));
        problem ??= reasons.length ? reasons.join(" · ") : null;
        setNote(problem);
        setMapping(Object.values(why).some((r) => r.startsWith("Looking up")));
        if (wanted.split(",").some((t) => !spotCache.has(t)) && tries++ < 40) timer = window.setTimeout(() => void ask(), problem ? 8_000 : 3_000);
      } catch (err) {
        if (!live) return;
        const msg = err instanceof Error ? err.message : String(err);
        setNote(`Couldn't get hunt spots: ${msg.slice(0, 160)}`);
        if (tries++ < 40) timer = window.setTimeout(() => void ask(), 8_000);
      }
    };
    void ask();
    return () => {
      live = false;
      window.clearTimeout(timer);
      setMapping(false);
    };
  }, [wanted]);

  const { huntStateOf } = useStates();
  // The local paper: brought up to date once the spots around you are in, and only once you've been
  // in one place a while (an hour), so it doesn't change along a drive; the very first one, right away.
  // Money: your wallet, and where you'd sell a photo from (your state, your local paper).
  useEffect(() => {
    void loadWallet();
    void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
  }, []);
  // The Delivery System: once a day the server rolls a very small chance that a pet just shows up.
  const [arrival, setArrival] = useState<Arrival>(null);
  useEffect(() => {
    const today = new Date().toDateString();
    try {
      if (import.meta.env.DEV && location.search.includes("delivery")) localStorage.removeItem("hunt-delivery-day");
      if (localStorage.getItem("hunt-delivery-day") === today) return;
      localStorage.setItem("hunt-delivery-day", today);
    } catch {
      /* private mode: the server only rolls once a day anyway */
    }
    void import("@/lib/pets")
      .then(({ petDelivery, devDelivery }) => (import.meta.env.DEV && location.search.includes("delivery") ? devDelivery() : petDelivery()))
      .then((got) => {
        if (!got) return;
        setArrival(got);
        void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
      })
      .catch(() => {});
  }, []);
  // The daily heads-up (hunt-daily.ts): the next evenings, rescheduled at most every 6 hours.
  useEffect(() => {
    if (!fix || !huntStateOf) return;
    try {
      if (Date.now() - Number(localStorage.getItem("hunt-daily-at") ?? 0) < 6 * 3_600_000) return;
      localStorage.setItem("hunt-daily-at", String(Date.now()));
    } catch {
      /* no storage: schedule anyway */
    }
    // The nearest cemetery, ruins or old bridge already mapped: tonight's road, in the heads-up.
    let haunt: string | null = null;
    let best = 3 * 5280;
    for (const t of huntTilesNear(fix.lat, fix.lon))
      for (const spot of spotCache.get(t)?.spots ?? []) {
        if ((spot[1] === "graves" || spot[1] === "ruins" || spot[1] === "bridge") && spot[2]) {
          const f = feetBetween(fix.lat, fix.lon, spot[3], spot[4]);
          if (f < best) [best, haunt] = [f, spot[2]];
        }
      }
    void import("@/lib/hunt-daily").then(({ scheduleDaily }) => scheduleDaily(fix, huntStateOf(fix.lat, fix.lon) ?? "", haunt)).catch(() => {});
    // Today's share alerts, with your holdings as they are now.
    void import("@/lib/exchange-store").then(({ loadPortfolio }) => loadPortfolio()).catch(() => {});
    // Fund alerts (opt-in): today's, for the funds you're in.
    void import("@/lib/fund-alerts")
      .then(async ({ fundAlertsOn, scheduleFundAlerts }) => {
        if (!fundAlertsOn()) return;
        const { myFundStakes } = await import("@/lib/funds");
        await scheduleFundAlerts(await myFundStakes());
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(fix), huntStateOf]);
  useEffect(() => {
    if (!fix || !huntStateOf) return;
    const latest = [...(issues ?? [])].filter((i) => i.at <= Date.now()).sort((a, b) => b.at - a.at)[0];
    useWallet.getState().setWhere({ state: huntStateOf(fix.lat, fix.lon) ?? "", paper: latest?.paper ?? "" });
  }, [fix, huntStateOf, issues]);
  // Bad luck (hunt-mishaps.ts): what broke, shown until you close it. Trail cams go through the weather.
  const [mishaps, setMishaps] = useState<string[]>([]);
  useEffect(() => {
    const check = () =>
      void import("@/lib/hunt-mishaps")
        .then(({ checkCamsWeather }) => checkCamsWeather())
        .then((lines) => lines.length && setMishaps((cur) => [...lines, ...cur].slice(0, 3)))
        .catch(() => {});
    check();
    const t = window.setInterval(check, 30 * 60_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    // The weather here, looked up ahead of time (so raising the camera doesn't wait on it).
    if (fix) void import("@/lib/hunt-mishaps").then(({ weatherNow }) => weatherNow(fix.lat, fix.lon)).catch(() => {});
  }, [fix]);
  const papered = useRef(0);
  const [paperTick, setPaperTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setPaperTick((n) => n + 1), 5 * 60_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!fix || !huntStateOf || !mine || !issues) return;
    const now = Date.now();
    const since = settledAt(fix.lat, fix.lon, now);
    if (now - papered.current < 10 * 60_000) return;
    const spots = Object.values(tiles).flatMap((t) => t?.spots ?? []);
    if (!spots.length) return;
    const firstEver = !issues.length;
    if (!firstEver && now - since < SETTLE_MS) return;
    papered.current = now;
    const center = { lat: fix.lat, lon: fix.lon };
    void refreshPapers({
      center,
      spots,
      stateOf: huntStateOf,
      preview: TEST_APP,
      fallbackTown: async () => {
        const county = await countyName(center.lat, center.lon).catch(() => "");
        if (county) return /county|parish|borough/i.test(county) ? county : `${county} County`;
        const st = huntStateOf(center.lat, center.lon);
        return (st && STATE_NAMES[st]) || "Hometown";
      },
      // From level 5 the paper writes about your own catches too.
      hunter: {
        name: me?.displayName ?? "",
        level: level.level,
        recent: (() => {
          const firstAt = new Map<string, number>();
          for (const sp of mine) if (!sp.test) firstAt.set(sp.kind, Math.min(firstAt.get(sp.kind) ?? Infinity, sp.caughtAt));
          return mine.filter((sp) => !sp.test).slice(0, 40).map((sp) => ({ kind: sp.kind, spot: sp.spotName, at: sp.caughtAt, first: firstAt.get(sp.kind) === sp.caughtAt }));
        })(),
      },
    });
  }, [fix, tiles, huntStateOf, mine, me, level.level, issues, paperTick]);
  async function buildCam(sup: Supply) {
    const err = await startBuild(sup);
    setNote(err ?? `Building a trail cam: ready in ${Math.round(buildTime(BUILD_MS) / 60_000)} minutes. Build as many as you like, one per store a day.`);
  }
  async function putCam(photo: string): Promise<string | null> {
    if (!fix) return "Waiting for your location.";
    // None built: unpack a trail camera from the bag first (only once there's room for it to go out).
    if ((cams?.ready ?? 0) <= 0 && bagCams > 0) {
      const full = await camRoomLeft();
      if (full) return full;
      try {
        const { unpackTrailCam } = await import("@/lib/hunt");
        setBag(await unpackTrailCam());
      } catch (err) {
        if (!noSignal(err) || !bag) return err instanceof Error ? err.message : "Couldn't unpack the trail camera.";
        // No signal: out of the bag on the phone; the server hears later.
        const next = unpackHere(bag);
        if (typeof next === "string") return next;
        await addNote({ kind: "cam", at: Date.now(), label: "Unpacked a trail camera", data: {} });
        setBag(next);
      }
      await returnReadyCam();
    }
    const spots = Object.values(tiles).flatMap((t) => t?.spots ?? []);
    const cam = await placeCam({ lat: fix.lat, lon: fix.lon, photo, spots, preview: TEST_APP });
    if (typeof cam === "string") return cam;
    setPlacing(false);
    setNote(`Trail cam ${cam.n} is out${cam.near ? ` by ${cam.near}` : ""}. You'll get a notification when it catches something.`);
    return null;
  }
  const win = windowOf(Date.now());
  // The weather over the tiles around you this window (from the server, so spawns match it): fog
  // brings fog-lovers, and so on (hunt-sky.ts).
  const [skyTick, setSkyTick] = useState(0);
  const [skyHere, setSkyHere] = useState<SkyNow | null>(null);
  const tileKeys = Object.keys(tiles).sort().join(",");
  useEffect(() => {
    if (!tileKeys) return;
    let live = true;
    void import("@/lib/hunt-weather")
      .then(({ huntWeather }) => huntWeather({ data: { tiles: tileKeys.split(",") } }))
      .then((r) => {
        if (!live) return;
        for (const [t, w] of Object.entries(r.weather)) if (w) setTileWeather(t, r.win, w);
        setSkyTick((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [tileKeys, win]);
  useEffect(() => {
    setSkyHere(fix ? tileWeatherFor(huntTile(fix.lat, fix.lon), win) : null);
  }, [fix, win, skyTick]);
  const sky = skyEvents();
  // Your Atlas: road-trip corridors, and home-turf states where tracks reach farther (atlas-hunt.ts).
  const corridors = useAtlasPerks((s) => s.corridors);
  const turf = useAtlasPerks((s) => s.turf);
  const onTurf = Boolean(fix && huntStateOf && turf.includes(huntStateOf(fix.lat, fix.lon) ?? ""));
  const spawns = useMemo(() => {
    if (!huntStateOf) return [] as (Spawn & { tile: string })[];
    const out: (Spawn & { tile: string })[] = [];
    for (const [tile, data] of Object.entries(tiles)) {
      if (!data) continue;
      // Day and night go by the window's middle, as on the server: what's at a spot holds all window.
      for (const s of spawnsFor(data.spots, win, huntStateOf, undefined, TEST_APP, level.level, undefined, corridors)) out.push({ ...s, tile });
    }
    // Snow on the ground: last window's tracks are still there for a while (the server agrees).
    if (snowOnGround(skyHere) && Date.now() - win * WINDOW_MS < SNOW_GRACE_MIN * 60_000) {
      for (const [tile, data] of Object.entries(tiles)) {
        if (!data) continue;
        for (const s of spawnsFor(data.spots, win - 1, huntStateOf, undefined, TEST_APP, level.level, (spot) => tileWeatherFor(huntTile(spot[3], spot[4]), win - 1) ?? tileWeatherFor(huntTile(spot[3], spot[4]), win), corridors)) out.push({ ...s, tile });
      }
    }
    // Held for you: it stays at its spot past its window.
    for (const h of holds) {
      if (h.until <= Date.now() || out.some((s) => s.spot[0] === h.spot)) continue;
      const spot = tiles[h.tile]?.spots.find((p) => p[0] === h.spot);
      const creature = creatureById.get(h.creature);
      if (spot && creature) out.push({ creature, spot, window: h.win, tile: h.tile });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles, win, tick, huntStateOf, level.level, skyTick, skyHere, corridors, holds]);

  const caughtHere = useMemo(() => new Set((mine ?? []).map((s) => `${s.spotId}|${s.win}`)), [mine]);
  const near = useMemo(() => {
    if (!fix) return [];
    return spawns
      .filter((s) => !caughtHere.has(`${s.spot[0]}|${s.window}`))
      .map((s) => ({ ...s, feet: feetBetween(fix.lat, fix.lon, s.spot[3], s.spot[4]) }))
      // A little brown bat along (fed): tracks from farther.
      // Snow on the ground: tracks show farther.
      .filter((s) => s.feet <= TRACKS_MILES * 5280 * (petAlong("bat") ? batX(petAlong("bat")) : 1) * (snowOnGround(skyHere) ? SNOW_TRACKS_X : 1) * (onTurf ? TURF_TRACKS_X : 1) * (knows("mastery") ? MASTERY_TRACKS_X : 1) * (kitQ("emf-meter") ? EMF_X(kitQ("emf-meter")) : 1))
      .sort((a, b) => a.feet - b.feet);
  }, [spawns, fix, caughtHere, skyHere, onTurf]);

  // The forecast: what the same formula puts at the spots near you this window and the next three
  // (8 hours). Later windows use this window's weather, so they're a forecast, not a promise.
  const forecast = useMemo((): Forecast[] => {
    if (!fix || !huntStateOf) return [];
    const out: Forecast[] = [];
    const miles = (spot: HuntSpot) => feetBetween(fix.lat, fix.lon, spot[3], spot[4]) / 5280;
    const row = (w: number, k: number, tile: string, spot: HuntSpot, creature: Creature, held: boolean): Forecast => ({
      window: w, from: w * WINDOW_MS, until: (w + 1) * WINDOW_MS, spot: spot[0], tile,
      name: spot[2] || HUNT_KIND_NAMES[spot[1]], kind: HUNT_KIND_NAMES[spot[1]], miles: miles(spot),
      creature: creature.name, tier: creature.tier, gear: gearFor(creature).map((g) => GEAR_NAMES[g]), sure: k === 0 || held, held,
    });
    for (let k = 0; k < 4; k++) {
      const w = win + k;
      for (const [tile, data] of Object.entries(tiles)) {
        if (!data) continue;
        const near = data.spots.filter((spot) => miles(spot) <= CLUE_MILES);
        if (!near.length) continue;
        const heldHere = holds.filter((h) => h.tile === tile && h.until > w * WINDOW_MS);
        for (const h of heldHere) {
          const spot = near.find((p) => p[0] === h.spot);
          const creature = creatureById.get(h.creature);
          if (spot && creature && !caughtHere.has(`${h.spot}|${h.win}`)) out.push(row(w, k, tile, spot, creature, true));
        }
        for (const s of spawnsFor(near, w, huntStateOf, undefined, TEST_APP, level.level, (spot) => tileWeatherFor(huntTile(spot[3], spot[4]), w) ?? tileWeatherFor(huntTile(spot[3], spot[4]), win), corridors)) {
          if (s.creature.sacred || heldHere.some((h) => h.spot === s.spot[0]) || (k === 0 && caughtHere.has(`${s.spot[0]}|${w}`))) continue;
          out.push(row(w, k, tile, s.spot, s.creature, false));
        }
      }
    }
    return out.sort((a, b) => a.window - b.window || Number(b.held) - Number(a.held) || a.miles - b.miles);
  }, [fix, tiles, win, level.level, corridors, caughtHere, holds]);

  // Critter's "near you" clues: the spots around you and what's at them (hunt-local.ts).
  useEffect(() => {
    if (!fix) return;
    const at = new Map(spawns.map((s) => [s.spot[0], s]));
    const spots: LocalSpot[] = [];
    for (const data of Object.values(tiles)) {
      for (const spot of data?.spots ?? []) {
        const miles = feetBetween(fix.lat, fix.lon, spot[3], spot[4]) / 5280;
        if (miles > CLUE_MILES) continue;
        const spawn = at.get(spot[0]) ?? null;
        spots.push({ spot, miles, spawn, caught: !!spawn && caughtHere.has(`${spot[0]}|${spawn.window}`) });
      }
    }
    setLocal({ window: win, spots, at: Date.now(), level: level.level });
    setOutThere(
      spots
        .filter((s) => s.spawn && !s.caught)
        .sort((a, b) => a.miles - b.miles)
        .slice(0, 5)
        .map((s) => ({ name: s.spot[2] || HUNT_KIND_NAMES[s.spot[1]], kind: HUNT_KIND_NAMES[s.spot[1]], miles: s.miles, until: (win + 1) * WINDOW_MS, lat: s.spot[3], lon: s.spot[4] })),
    );
  }, [spawns, tiles, fix, caughtHere, win, level.level]);

  // --- Gear and bait: your bag, the places nearby that hand them out, and bait you've set out.
  const [bag, setBag] = useState<HuntBag | null>(null);
  const refreshBagRef = useRef<(() => void) | null>(null);
  /** Trail cameras in your bag (bought, or picked up at an outdoor store): each can go out as a trail cam too. */
  const bagCams = bag?.gear["trail-cam"] ?? 0;
  const [bagOpen, setBagOpen] = useState(false);
  /** Hollow Creek, the town (test app, or ?hollowcreek=1): Basecamp opens it instead of the sheet. */
  const [hollowOn] = useState(() => hollowCreekOn(TEST_APP));
  hollowOnRef.current = hollowOn;
  // The town is the Hunt's main screen: it opens first, and Head out hunting goes to the map.
  const [townOpen, setTownOpen] = useState(() => hollowOn && townFirst());
  /** What's out near you right now, for the town's "Out there now" strip. */
  const [outThere, setOutThere] = useState<OutThere[]>([]);
  // A spot you tapped Go on: marked on the map until its window ends or you get there.
  const [target, setTarget] = useState<{ lat: number; lon: number; name: string; until: number } | null>(null);
  useEffect(() => {
    onTarget?.(target ? { lat: target.lat, lon: target.lon, name: target.name } : null);
    if (!target) return;
    const t = window.setTimeout(() => setTarget(null), Math.max(0, target.until - Date.now()));
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  const townCash = useWallet((st) => st.wallet?.cash ?? null);
  /** Gear nearly worn out (under a fifth left): Hal's repair bench shows how many. */
  const townRepairs = useWallet((st) => Object.values(st.wallet?.kitLife ?? {}).filter((l) => conditionOf(l) < 0.2).length);
  const townCounts: HollowCounts = { papers: unreadIssues(issues), cams: unseenShots(cams), cards: cardPacks, dish: bag?.cooking && bag.cooking.readyAt <= Date.now() ? 1 : 0, repairs: townRepairs };
  const townGo = (go: Exclude<HollowGo, { to: "reveal" }>) => {
    if (go.to === "basecamp") {
      // From town: that one screen, on the town's paper, back to town (not Basecamp's tabs).
      setBagTown({ tab: go.tab, view: go.view, panelSub: go.sub, ...townScreen(go), where: homeOf(go)?.name });
      setBagTab(go.tab);
      setBagOpen(true);
    } else if (go.to === "cards") setCardsOpen(true);
    else if (go.to === "papers") setPapersOpen({ id: null });
    else if (go.to === "cams") setCamsOpen({ id: null });
    else if (go.to === "level") setLevelOpen(true);
    else if (go.to === "shelf") setShelfOpen(true);
    else if (go.to === "guide") setGuide(true);
    // A town screen from the phone outside (Murkari, Robbin' Hood, the computer…): over the map.
    else if (go.to === "game") setOutsideGame(go.game);
    else if (go.to === "road") setTownOpen(true);
  };
  const [outsideGame, setOutsideGame] = useState<GameId | null>(null);
  townGoRef.current = townGo;
  /** A Hunt screen opened from town: one screen, drawn as the town (BagSheet's town mode). */
  const [bagTown, setBagTown] = useState<TownScreen | null>(null);
  /** Basecamp opened on a tab (a new chapter's notification opens Town). */
  const [bagTab, setBagTab] = useState<"bag" | "craft" | "money" | "station" | "town" | null>(null);
  const refreshBag = useCallback(() => {
    void (async () => {
      await loadFieldLog();
      try {
        // With notes still waiting, the phone's bag is the one that knows about them.
        const { useFieldLog } = await import("@/lib/field-log");
        if (useFieldLog.getState().notes.length && noSignal()) throw new Error("offline");
        const { huntBag } = await import("@/lib/hunt");
        const fresh = await huntBag();
        if (useFieldLog.getState().notes.length) throw new Error("waiting");
        setBag(fresh);
      } catch {
        const kept = await keptBag();
        if (kept) setBag((cur) => settleBag(cur ?? kept));
      }
    })();
  }, []);
  refreshBagRef.current = refreshBag;
  // Bought something (gear at a shop, a station, film): the bag has it now, with no need to close
  // the hunt and open it again. (Any change to the wallet: a purchase hands back a new one.)
  useEffect(() => {
    let t = 0;
    const off = useWallet.subscribe((st, before) => {
      if (st.wallet === before.wallet || !before.wallet) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => refreshBagRef.current?.(), 300);
    });
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, []);
  // Every bag the hunt shows is kept, so it opens with no signal.
  useEffect(() => {
    if (bag) keepBag(bag);
  }, [bag]);
  useEffect(() => refreshBag(), [refreshBag]);
  const slack = Math.min(50, Math.max(0, (fix?.accuracy ?? 0) * 3.28 - 30));
  const nowMs = Date.now();
  const out = bag?.out && nowMs < bag.out.setAt + BAIT_ARRIVES_MS + BAIT_STAYS_MS ? bag.out : null;
  // When its creature arrives: ask once who came (a surprise until then).
  const outId = out?.id;
  const outSetAt = out?.setAt;
  const outKnown = Boolean(out?.kind);
  useEffect(() => {
    if (!outId || outKnown || outSetAt == null) return;
    const t = window.setTimeout(() => {
      setBag((cur) => (cur ? settleBag(cur) : cur));
      refreshBag();
    }, Math.max(outSetAt + BAIT_ARRIVES_MS - Date.now() + 1500, 1000));
    return () => window.clearTimeout(t);
  }, [outId, outSetAt, outKnown, refreshBag]);

  const day = pickupDay(nowMs);
  const picked = useMemo(() => new Set(bag && bag.day === day ? bag.picked : []), [bag, day]);
  const supplies = useMemo(() => {
    if (!fix) return [] as { sup: Supply; tile: string; feet: number }[];
    const list: { sup: Supply; tile: string; feet: number }[] = [];
    for (const [tile, data] of Object.entries(tiles)) {
      for (const sup of data?.supplies ?? []) {
        if (picked.has(sup[0])) continue;
        const feet = feetBetween(fix.lat, fix.lon, sup[3], sup[4]);
        if (feet <= SUPPLY_MILES * 5280) list.push({ sup, tile, feet });
      }
    }
    return list.sort((a, b) => a.feet - b.feet);
  }, [tiles, fix, picked]);
  // The places around you, for planning a Long Road leg outside (long-road/outdoor.ts).
  useEffect(() => {
    if (!fix) return;
    const at = new Map(spawns.map((s) => [s.spot[0], s]));
    const near: NearSpot[] = [];
    for (const [tile, data] of Object.entries(tiles)) {
      for (const spot of data?.spots ?? []) {
        const miles = feetBetween(fix.lat, fix.lon, spot[3], spot[4]) / 5280;
        if (miles > 2) continue;
        const s = at.get(spot[0]);
        const live = s && !caughtHere.has(`${spot[0]}|${s.window}`) && !s.creature.sacred;
        near.push({ spot, tile, miles, creature: live ? { name: s.creature.name, tier: s.creature.tier, gear: gearFor(s.creature).length } : null });
      }
    }
    setNearby({ at: { lat: fix.lat, lon: fix.lon }, spots: near, supplies: supplies.map((s) => ({ sup: s.sup, tile: s.tile, miles: s.feet / 5280 })), when: Date.now() });
  }, [fix, tiles, spawns, caughtHere, supplies]);
  // A Long Road leg outside (long-road/outdoor.ts): real miles fill the tank, getting to the next stop
  // spends a gallon, and a stakeout's done when you catch something there.
  const [leg, setLeg] = useState<OutLeg | null>(() => loadLeg());
  useEffect(() => onLeg(setLeg), []);
  const lastFix = useRef<Fix | null>(null);
  const legWarned = useRef("");
  const legSpending = useRef("");
  // A strange event on the road (long-road/strange-real.ts), set off where you've just arrived.
  const [roadStrange, setRoadStrange] = useState<RealStrange | null>(null);
  const strangeAt = (stop: OutStop, from: OutLeg) => {
    const spot = stop.spot ? Object.values(tiles).flatMap((t) => t?.spots ?? []).find((p) => p[0] === stop.spot) : null;
    const e = strangeFor({ hour: new Date().getHours(), kind: spot?.[1] ?? null, fog: skyHere?.kind === "fog", storm: skyHere?.kind === "storm", snow: Boolean(skyHere?.snowCover), windy: Boolean(skyHere?.windy), fullMoon: isFullMoon(Date.now()), mode: from.mode, miles: from.miles });
    if (e) {
      markStrange(e.id);
      setRoadStrange(e);
    }
  };
  useEffect(() => {
    const prev = lastFix.current;
    if (!fix || !leg || leg.done) {
      lastFix.current = fix;
      return;
    }
    let next = leg;
    // Only steady fixes count as miles (a jittery one standing still isn't walking).
    const moved = prev ? feetBetween(prev.lat, prev.lon, fix.lat, fix.lon) : 0;
    if (!prev || moved >= 60 || (fix.accuracy ?? 0) > 40) lastFix.current = fix;
    if (prev && moved >= 60 && (fix.accuracy ?? 0) <= 40) next = addMiles(next, moved / 5280);
    // A shared leg: what the miles earned goes in the shared tank.
    const earned = next.gas - leg.gas;
    if (leg.shared && earned > 0) {
      const id = leg.shared.id;
      void import("@/lib/long-road/shared")
        .then((m) => m.legGas({ data: { id, add: earned } }))
        .then((r) => {
          const cur = loadLeg();
          if (cur?.shared?.id === id) saveLeg({ ...cur, gas: r.gas });
        })
        .catch(() => {});
    }
    const stop = nextStop(next);
    if (stop && !stop.here && feetBetween(fix.lat, fix.lon, stop.lat, stop.lon) <= ARRIVE_FEET && (fix.mph == null || fix.mph <= ARRIVE_MPH)) {
      const later = forecast.find((f) => f.from > Date.now());
      const rumor = later ? `a ${later.creature} is due at ${later.name} around ${new Date(later.from).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.` : null;
      const settle = (from0: OutLeg) => {
        // The landmark on a night that lines up (a full moon, a sky event, real fog): the legend version.
        const legend = stop.kind === "landmark" && (isFullMoon(Date.now()) || skyEventsAt(Date.now()).length > 0 || skyHere?.kind === "fog");
        const from = legend ? { ...from0, stops: from0.stops.map((s) => (s.id === stop.id ? { ...s, legend: true } : s)) } : from0;
        const r = arrive(from, legend ? { ...stop, legend: true } : stop, Date.now(), rumor);
        if ("why" in r) {
          if (legWarned.current !== stop.id + r.why) {
            legWarned.current = stop.id + r.why;
            setNote(r.why);
          }
          return from;
        }
        setNote(`${stop.name}: ${r.line}`);
        strangeAt(stop, r.leg);
        return r.leg;
      };
      if (leg.shared) {
        // The shared tank pays for the stop (on the server, so two phones can't both spend the last gallon).
        if (next !== leg) saveLeg(next);
        if (legSpending.current === stop.id) return;
        legSpending.current = stop.id;
        const id = leg.shared.id;
        void import("@/lib/long-road/shared")
          .then((m) => m.legGas({ data: { id, spend: true } }))
          .then((r) => {
            const cur = loadLeg() ?? next;
            saveLeg(r.spent ? { ...settle({ ...cur, gas: r.gas + 1 }) } : settle({ ...cur, gas: 0 }));
          })
          .catch(() => setNote("No signal for the shared tank. Try again in a minute."))
          // Ask the tank again in a minute (miles may have filled it), not on every fix.
          .finally(() => window.setTimeout(() => (legSpending.current = ""), 60_000));
        return;
      }
      next = settle(next);
    }
    if (next !== leg) saveLeg(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix]);
  useEffect(() => {
    const stop = leg && nextStop(leg);
    if (!leg || !stop?.here || stop.done || !stop.spot) return;
    const got = (mine ?? []).find((m) => m.spotId === stop.spot && m.caughtAt >= stop.here! - 60_000);
    if (got) saveLeg(finishStop(leg, stop.id, `Got it at ${stop.name}.`, Date.now()));
  }, [mine, leg]);
  // The spot you're standing at (within 150 feet), and what it remembers about you.
  const atSpot = useMemo(() => {
    if (!fix) return null;
    let best: HuntSpot | null = null;
    let bestFeet = 150;
    for (const data of Object.values(tiles))
      for (const spot of data?.spots ?? []) {
        const f = feetBetween(fix.lat, fix.lon, spot[3], spot[4]);
        if (f < bestFeet) [best, bestFeet] = [spot, f];
      }
    return best;
  }, [fix, tiles]);
  const [prevVisit, setPrevVisit] = useState<{ id: string; at: number | null } | null>(null);
  useEffect(() => {
    if (!atSpot || prevVisit?.id === atSpot[0]) return;
    setPrevVisit({ id: atSpot[0], at: visitSpot(atSpot[0]) });
  }, [atSpot, prevVisit]);
  const memory = atSpot ? spotMemory(atSpot, mine, cams?.cams, prevVisit?.id === atSpot[0] ? prevVisit.at : null) : null;

  // Out without a leg running, the road still notices: "You're passing Old Stone Cemetery. It's a Haunt tonight."
  useEffect(() => {
    if (!fix || leg) return;
    const h = new Date().getHours();
    if (h >= 6 && h < 18) return;
    for (const data of Object.values(tiles))
      for (const spot of data?.spots ?? []) {
        if (spot[1] !== "graves" && spot[1] !== "ruins" && spot[1] !== "bridge") continue;
        if (feetBetween(fix.lat, fix.lon, spot[3], spot[4]) > 400) continue;
        const key = `road-passed-${spot[0]}-${new Date().toDateString()}`;
        try {
          if (localStorage.getItem(key)) continue;
          localStorage.setItem(key, "1");
        } catch {
          continue;
        }
        setNote(`You’re passing ${spot[2] || HUNT_KIND_NAMES[spot[1]]}. It’s a Haunt tonight: plan a Long Road leg at the truck stop and it can be a stop.`);
        return;
      }
  }, [fix, tiles, leg]);

  // Townsfolk tips (lib/tips.ts), set off by what's going on.
  useEffect(() => {
    if (skyHere && (skyHere.kind === "rain" || skyHere.kind === "storm")) tip("rain");
    else if (isFullMoon(Date.now()) && new Date().getHours() >= 16) tip("full-moon");
  }, [skyHere]);
  useEffect(() => {
    const n = mine?.length ?? 0;
    if (n >= 5 && !bag?.out && !Object.keys(bag?.bait ?? {}).length && mine!.every((s) => s.form !== "bait")) tip("no-bait");
    else if (n >= 3) {
      let roaded = false;
      try {
        roaded = Boolean(localStorage.getItem("long-road-run") || localStorage.getItem("road-outdoor-leg") || localStorage.getItem("road-ever"));
      } catch {
        roaded = true;
      }
      if (!roaded) tip("no-road");
    }
    if (bag && Object.values(bag.gear).some((n) => (n ?? 0) >= gearCap(level.level))) tip("bag-full");
  }, [mine, bag, level.level]);
  // A stakeout's game of Sightings, before the camera.
  const [roadMatch, setRoadMatch] = useState<{ save: SoloSave; stop: string } | null>(null);
  const startStakeout = async () => {
    const stop = leg && nextStop(leg);
    if (!leg || !stop) return;
    const [{ newSolo }, { STARTERS }, { RIVAL_DECKS }] = await Promise.all([import("@/lib/sightings/solo"), import("@/lib/sightings/cards"), import("@/lib/sightings/rival-decks")]);
    const theirs = RIVAL_DECKS[Math.abs([...stop.id].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % RIVAL_DECKS.length]!;
    const level = stop.legend || stop.kind === "landmark" ? "hermit" : stop.kind === "haunt" ? "ranger" : "rookie";
    setRoadMatch({ stop: stop.id, save: newSolo({ level, myDeck: STARTERS[0]!.cards, myDeckName: STARTERS[0]!.name, aiDeck: theirs.cards, aiDeckName: stop.creature ?? theirs.name, road: true }) });
  };
  const stakeFor = (spotId: string | undefined): "won" | "lost" | "legend" | undefined => {
    const stop = leg?.stops.find((s) => s.spot === spotId && s.here && !s.done);
    return stop?.game === "won" && stop.legend ? "legend" : stop?.game;
  };
  // The leg's done: it counts toward your Hunt level (once).
  useEffect(() => {
    if (!leg?.done || leg.log.some((l) => l.startsWith("Hunt XP"))) return;
    const id = leg.id;
    const stops = leg.stops.filter((s) => s.here).length;
    const landmark = Boolean(leg.stops[leg.stops.length - 1]?.here);
    void import("@/lib/hunt")
      .then((m) => m.roadLegXp({ data: { id, stops, landmark } }))
      .then((r) => `Hunt XP: +${r.xp} for the leg.`)
      .catch((e) => `Hunt XP: ${e instanceof Error ? e.message : "not this time."}`)
      .then((line) => {
        const cur = loadLeg();
        if (cur?.id === id) saveLeg({ ...cur, log: [line, ...cur.log].slice(0, 20) });
        setNote(line.replace(/^Hunt XP: /, ""));
      });
  }, [leg]);
  // A new county on the road: a gallon, once a day (checked every few minutes while the leg's on).
  const countyAt = useRef(0);
  useEffect(() => {
    if (!fix || !leg || leg.done || Date.now() - countyAt.current < 5 * 60_000) return;
    countyAt.current = Date.now();
    void countyName(fix.lat, fix.lon)
      .then((c) => {
        const cur = loadLeg();
        const next = cur && countyGas(cur, c);
        if (next) {
          saveLeg(next);
          setNote(`A new county, ${c}: a gallon of gas.`);
        }
      })
      .catch(() => {});
  }, [fix, leg]);
  const moveOn = () => {
    const stop = leg && nextStop(leg);
    if (leg && stop) saveLeg(finishStop(leg, stop.id, `Moved on from ${stop.name}.`, Date.now()));
  };

  // How far each place's pickup reaches (hunt-reach.ts): a big store's whole building. Kept on the phone.
  const [reach, setReach] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem("hunt-reach") ?? "{}") as Record<string, number>;
    } catch {
      return {};
    }
  });
  const reachAsked = useRef(new Set<string>());
  const reachOf = useCallback((sup: Supply) => reach[sup[0]] ?? PICKUP_FEET, [reach]);
  useEffect(() => {
    // The places within a quarter mile whose reach isn't known yet, by area (a few at a time).
    const byTile = new Map<string, string[]>();
    for (const s of supplies) {
      if (s.feet > 1320 || reach[s.sup[0]] != null || reachAsked.current.has(s.sup[0])) continue;
      const list = byTile.get(s.tile) ?? [];
      if (list.length < 8) list.push(s.sup[0]);
      byTile.set(s.tile, list);
    }
    if (!byTile.size) return;
    for (const ids of byTile.values()) for (const id of ids) reachAsked.current.add(id);
    void (async () => {
      const { supplyReach } = await import("@/lib/hunt");
      for (const [tile, ids] of byTile) {
        try {
          const got = await supplyReach({ data: { tile, ids } });
          // Not looked up yet (Overpass was busy): ask again a bit later.
          for (const id of ids) if (got[id] == null) window.setTimeout(() => reachAsked.current.delete(id), 60_000);
          if (!Object.keys(got).length) continue;
          setReach((cur) => {
            const next = { ...cur, ...got };
            try {
              localStorage.setItem("hunt-reach", JSON.stringify(next));
            } catch {
              /* kept for now only */
            }
            return next;
          });
        } catch {
          for (const id of ids) reachAsked.current.delete(id);
        }
      }
    })();
  }, [supplies, reach]);
  const supplyHere = supplies.find((s) => s.feet <= reachOf(s.sup) + slack) ?? null;
  // Strays: now and then a dog or cat (or a possum) hangs around a diner or market for a while.
  const strayWin = windowOf(nowMs);
  const strays = useMemo(() => {
    const list: { place: string; tile: string; name: string; lat: number; lon: number; feet: number; species: Species; breed: string | null }[] = [];
    for (const s of supplies) {
      if (!isIngredient(s.sup[1])) continue;
      const stray = strayAt(s.sup[0], strayWin) ?? strayAt(s.sup[0], strayWin - 1);
      if (stray) list.push({ place: s.sup[0], tile: s.tile, name: s.sup[2] || "a shop nearby", lat: s.sup[3], lon: s.sup[4], feet: s.feet, ...stray });
    }
    return list;
  }, [supplies, strayWin]);
  const [strayGone, setStrayGone] = useState<Set<string>>(() => new Set());
  const strayHere = strays.find((s) => s.feet <= 150 + slack && !strayGone.has(`${s.place}|${strayWin}`)) ?? null;
  const befriend = async (stray: NonNullable<typeof strayHere>) => {
    if (!fix || busy) return;
    setBusy(true);
    try {
      const { befriendStray } = await import("@/lib/pets");
      const den = await befriendStray({ data: { place: stray.place, tile: stray.tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy } });
      setStrayGone((g) => new Set(g).add(`${stray.place}|${strayWin}`));
      setNote(`${den.pet.name} followed you home. They're at your field station now: name them in Your pets, at your station.`);
      void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
      void loadWallet();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "It ran off.";
      if (/already|wandered/.test(msg)) setStrayGone((g) => new Set(g).add(`${stray.place}|${strayWin}`));
      setNote(msg);
    } finally {
      setBusy(false);
    }
  };
  /** The hunt spot you're standing at (for setting bait). */
  // Quick feet (a charm): quicker pickups (the server checks the same).
  const pickupSecs = PICKUP_SECONDS * (1 - wornEffects().quick);
  const spotHere = useMemo(() => {
    if (!fix) return null;
    let best: { spot: HuntSpot; tile: string; feet: number } | null = null;
    for (const [tile, data] of Object.entries(tiles)) {
      for (const spot of data?.spots ?? []) {
        if (Math.abs(spot[3] - fix.lat) > 0.002) continue;
        const feet = feetBetween(fix.lat, fix.lon, spot[3], spot[4]);
        if (feet <= SIGHT_FEET + slack && (!best || feet < best.feet)) best = { spot, tile, feet };
      }
    }
    return best;
  }, [tiles, fix, slack]);

  // Picking up: 20 seconds within reach (walk off and it stops).
  const [picking, setPicking] = useState<{ sup: Supply; tile: string; startedAt: number; /** Started with no signal: where. */ offline?: { lat: number; lon: number } } | null>(null);
  /** The pickup pop-up (the little shop), and what you got for its last moment. */
  const [scene, setScene] = useState<{ sup: Supply; got: string | null } | null>(null);
  const [clock, setClock] = useState(0);
  const finishing = useRef(false);
  useEffect(() => {
    if (!picking) return;
    const t = window.setInterval(() => setClock(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [picking]);
  useEffect(() => {
    if (!picking || !fix) return;
    if (feetBetween(fix.lat, fix.lon, picking.sup[3], picking.sup[4]) > reachOf(picking.sup) + slack + 30) {
      setPicking(null);
      setScene(null);
      setNote("You walked off before you'd picked it up.");
    } else if (fix.mph != null && fix.mph > HUNT_MAX_MPH) {
      setPicking(null);
      setScene(null);
      setNote(`You sped up before you'd picked it up: ${HUNT_MAX_MPH} mph or less.`);
    }
  }, [fix, picking, slack, reachOf]);
  useEffect(() => {
    if (!picking || !fix || finishing.current || clock - picking.startedAt < pickupSecs * 1000) return;
    finishing.current = true;
    const job = picking;
    void (async () => {
      try {
        const { pickUp } = await import("@/lib/hunt");
        const res = await pickUp({ data: { phase: "finish", supply: job.sup[0], tile: job.tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy, mph: fix.mph } });
        if (res.bag) setBag(res.bag);
        // Gear comes in the brand this place stocks (brands.ts placeBrand): say which.
        const { placeBrand, brandById } = await import("@/lib/brands");
        const got = listWords(
          (res.items ?? []).map((it) => {
            const brand = it.startsWith("gear:") ? placeBrand(job.sup[0], it.slice(5) as never) : null;
            return brand ? `${brandById.get(brand)!.name} ${itemName(it).replace(/^an? /, "")}` : itemName(it);
          }),
        );
        setNote(`Got ${got}.`);
        setScene((cur) => (cur ? { ...cur, got } : cur));
        window.setTimeout(() => setScene(null), 2200);
      } catch (err) {
        // No signal: picked up on the phone; the start and finish go to the server later, with their times.
        if (noSignal(err) && bag) {
          const done = pickupHere(bag, job.sup, huntStateOf?.(job.sup[3], job.sup[4]) ?? null);
          if (typeof done === "string") {
            setNote(done);
            setScene(null);
          } else {
            const base = { supply: job.sup[0], tile: job.tile, accuracy: fix.accuracy, mph: fix.mph };
            if (job.offline) await addNote({ kind: "pickup", at: job.startedAt, label: `Started a pickup at ${job.sup[2] || "a supply stop"}`, data: { ...base, ...job.offline, phase: "start" } });
            await addNote({ kind: "pickup", at: Date.now(), label: `Picked up at ${job.sup[2] || "a supply stop"}`, data: { ...base, lat: fix.lat, lon: fix.lon, phase: "finish" } });
            setBag(done.bag);
            const got = listWords(done.items.map(itemName));
            setNote(`Got ${got}. No signal: it syncs once you're back in service.`);
            setScene((cur) => (cur ? { ...cur, got } : cur));
            window.setTimeout(() => setScene(null), 2200);
          }
        } else {
          const msg = err instanceof Error ? err.message : "Couldn't pick it up.";
          if (/isn't on the map/.test(msg)) forgetTile(job.tile);
          setNote(msg);
          setScene(null);
        }
      } finally {
        finishing.current = false;
        setPicking(null);
      }
    })();
  }, [clock, picking, fix, pickupSecs]);
  async function startPick(target: { sup: Supply; tile: string }) {
    if (!fix || picking) return;
    setNote(null);
    try {
      const { pickUp } = await import("@/lib/hunt");
      await pickUp({ data: { phase: "start", supply: target.sup[0], tile: target.tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy, mph: fix.mph } });
      const at = Date.now();
      setClock(at);
      setPicking({ ...target, startedAt: at });
      setScene({ sup: target.sup, got: null });
    } catch (err) {
      // No signal: start it on the phone (the start goes to the server with the finish).
      if (noSignal(err) && bag) {
        if (bag.picked.includes(target.sup[0])) return setNote("You've picked up here today. Come back tomorrow.");
        const at = Date.now();
        setClock(at);
        setPicking({ ...target, startedAt: at, offline: { lat: fix.lat, lon: fix.lon } });
        setScene({ sup: target.sup, got: null });
        return;
      }
      const msg = err instanceof Error ? err.message : "Couldn't pick it up.";
      if (/isn't on the map/.test(msg)) forgetTile(target.tile);
      setNote(msg);
    }
  }
  async function setOut(food: string) {
    if (!fix || !spotHere) return;
    setNote(null);
    try {
      const { setBait } = await import("@/lib/hunt");
      setBag(await setBait({ data: { food, spot: spotHere.spot[0], tile: spotHere.tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy } }));
      setBagOpen(false);
      setNote(`${food} is out. Something should come for it in about ${Math.round(BAIT_ARRIVES_MS / 60_000)} minutes.`);
    } catch (err) {
      setBagOpen(false);
      // No signal: named on the phone, so it knows what will come; sent later with when it went out.
      if (noSignal(err) && bag && spotHere) {
        const id = newBaitId();
        const spots = tiles[spotHere.tile]?.spots ?? [];
        const { isLegendSpot } = await import("@/lib/hunt-supplies");
        const done = baitOnPhone(bag, food, spotHere.spot, spotHere.tile, huntStateOf?.(spotHere.spot[3], spotHere.spot[4]) ?? null, id, (c) => isLegendSpot(c, spotHere.spot, spots));
        if (typeof done === "string") return setNote(done);
        await addNote({ kind: "bait", at: Date.now(), label: `Set out ${food.toLowerCase()}`, data: { id, food, spot: spotHere.spot[0], tile: spotHere.tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy } });
        setBag(done.bag);
        return setNote(`${food} is out (no signal: it syncs later). Something should come for it in about ${Math.round(BAIT_ARRIVES_MS / 60_000)} minutes.`);
      }
      setNote(err instanceof Error ? err.message : "Couldn't set it out.");
    }
  }

  async function cook(food: string) {
    setNote(null);
    try {
      const { cookBait } = await import("@/lib/hunt");
      setBag(await cookBait({ data: { food } }));
    } catch (err) {
      // No signal: it goes on the stove anyway; the server hears when you're back in service.
      if (noSignal(err) && bag) {
        const next = cookHere(bag, food);
        if (typeof next === "string") return setNote(next);
        await addNote({ kind: "cook", at: Date.now(), label: `Cooked ${food.toLowerCase()}`, data: { food } });
        setBag(next);
        return setNote(`${food} is cooking (no signal: it syncs later).`);
      }
      setNote(err instanceof Error ? err.message : "Couldn't cook that.");
    }
  }
  // When the cooking's done: the bag again (the bait goes into it).
  const readyAt = bag?.cooking?.readyAt;
  useEffect(() => {
    if (readyAt == null) return;
    const t = window.setTimeout(() => {
      setBag((cur) => (cur ? settleBag(cur) : cur));
      refreshBag();
    }, Math.max(readyAt - Date.now() + 1500, 1000));
    return () => window.clearTimeout(t);
  }, [readyAt, refreshBag]);

  // Tracks on the map: a wide area a little off the spot, and a tighter one once you're close.
  // Gear and bait places nearby, and your bait out, as dots.
  useEffect(() => {
    // The first-day walkthrough's trip out: only Luann's spot (held for you), and one pickup on the way.
    const firstTrip = walkStep() === "out" && holds.length > 0 ? holds[0]!.spot : null;
    // The nearest eight (a city park cluster could otherwise cover the map in circles).
    const tracks: HuntMark[] = (firstTrip ? near.filter((n) => n.spot[0] === firstTrip) : near.slice(0, 8)).map(trackMark);
    // Each place with an icon for what it hands out (a hardware store's a hammer: trail cams and lenses are built there).
    const dots: HuntMark[] = (firstTrip ? supplies.filter((s) => !isIngredient(s.sup[1])).slice(0, 1) : supplies.slice(0, 30)).map((s) => ({
      id: `sup:${s.sup[0]}`,
      kind: isIngredient(s.sup[1]) ? ("food" as const) : ("gear" as const),
      lat: s.sup[3],
      lon: s.sup[4],
      // Its pickup ring (the whole building for a big store), drawn for the nearer ones.
      feet: s.feet <= 1320 ? reachOf(s.sup) : 0,
      glyph: supplyGlyphName(s.sup[1]),
      emoji: supplyGlyph(s.sup[1]),
      name: s.sup[2],
    }));
    for (const st of strays.slice(0, 6)) {
      if (strayGone.has(`${st.place}|${strayWin}`)) continue;
      dots.push({ id: `stray:${st.place}`, kind: "bait", lat: st.lat + 0.00012, lon: st.lon + 0.00012, feet: 0, glyph: petGlyph(st.species, st.breed), emoji: breedOf(st.species, st.breed)?.emoji ?? PETS[st.species].emoji });
    }
    if (out) dots.push({ id: `bait:${out.id}`, kind: "bait", lat: out.lat, lon: out.lon, feet: 0, glyph: "bait", emoji: "🍽️" });
    if (paperPin) dots.push({ id: "paper-pin", kind: "paper", lat: paperPin.lat, lon: paperPin.lon, feet: 0, glyph: "newspaper", emoji: "📰" });
    // The Long Road leg outside: its stops, numbered, still to go (the map draws the road between them).
    const road: HuntMark[] = (leg && !leg.done ? leg.stops : []).flatMap((s, i) => (s.done ? [] : [{ id: `road:${s.id}`, kind: "road" as const, lat: s.lat, lon: s.lon, feet: 0, name: String(i + 1) }]));
    onMarks([...tracks, ...dots, ...road]);
  }, [near, supplies, out, onMarks, paperPin, strays, strayGone, strayWin, reachOf, leg, holds]);
  useEffect(() => () => onMarks([]), [onMarks]);

  const here = near.find((s) => s.feet <= SIGHT_FEET + slack);
  // Something you're not ready for (a legendary, or one passing through) at the spot you're at.
  const gated = useMemo(() => {
    if (!spotHere || !huntStateOf || here || level.level >= 99) return null;
    const data = tiles[spotHere.tile];
    if (!data) return null;
    const pick = spawnsFor(data.spots, win, huntStateOf, undefined, TEST_APP, 99, undefined, useAtlasPerks.getState().corridors).find((x) => x.spot[0] === spotHere.spot[0]);
    if (!pick || pick.creature.sacred) return null;
    return { creature: pick.creature, need: pick.creature.tier === "legendary" ? LEGEND_LEVEL : PASSING_LEVEL };
  }, [spotHere, huntStateOf, here, tiles, win, level.level]);
  const [searched, setSearched] = useState<Set<string>>(() => new Set());
  async function searchHere() {
    if (!spotHere || !fix) return;
    const key = `${spotHere.spot[0]}|${win}`;
    setSearched((cur) => new Set(cur).add(key));
    try {
      const { searchTraces } = await import("@/lib/hunt");
      const res = await searchTraces({ data: { spot: spotHere.spot[0], tile: spotHere.tile, lat: fix.lat, lon: fix.lon, reason: "gated", preview: TEST_APP } });
      const c = res.found ? creatureById.get(res.found) : null;
      setNote(c ? `You found a ${partName(c)}! It's on your Shelf.` : "Nothing but a strange smell. Try another time.");
      if (c) void refreshShelf().catch(() => {});
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't search here.");
    }
  }
  const needGear = here ? gearFor(here.creature) : [];
  // Not known yet (bag still loading): let the server say.
  const missingGear = bag ? needGear.filter((k) => !(bag.gear[k] ?? 0)) : [];
  // What came to your bait.
  const baitCreature = out?.kind ? creatureById.get(out.kind) : undefined;
  const baitFeet = out && fix ? feetBetween(fix.lat, fix.lon, out.lat, out.lon) : Infinity;
  const baitHere = Boolean(baitCreature) && baitFeet <= SIGHT_FEET + slack;
  const baitNeed = baitCreature ? gearFor(baitCreature) : [];
  const baitMissing = bag && baitCreature ? baitNeed.filter((k) => !(bag.gear[k] ?? 0)) : [];
  const closest = near[0];
  // A ghost town after dark nearby: the EMF meter, toward whatever haunts it tonight.
  const hauntRange = HAUNT_RANGE_FEET * (kitQ("emf-meter") ? 2 : 1);
  const haunt = useMemo(() => {
    if (!fix) return null;
    let best: { town: HuntSpot; feet: number } | null = null;
    for (const data of Object.values(tiles)) {
      for (const spot of data?.spots ?? []) {
        if (!isHaunt(spot) || !hauntedHour(sunHour(Date.now(), spot[4]))) continue;
        const feet = feetBetween(fix.lat, fix.lon, spot[3], spot[4]);
        if (feet <= hauntRange && (!best || feet < best.feet)) best = { town: spot, feet };
      }
    }
    if (!best) return null;
    const ghost = near.find((s) => s.spot[0] === best.town[0]) ?? null;
    return { town: best.town, ghostFeet: ghost?.feet ?? null, ghost: ghost?.creature ?? null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, tiles, near, hauntRange, tick]);
  // Can't get to it (the end of a fenced dock, across the water)? Within FAR_FEET, binoculars reach it.
  const farOne = !here && closest && closest.feet <= FAR_FEET + slack ? closest : null;
  const farNeed: GearKind[] = farOne ? [...new Set<GearKind>([...gearFor(farOne.creature), "binoculars"])] : [];
  const farMissing = bag && farOne ? farNeed.filter((k) => !(bag.gear[k] ?? 0)) : [];
  const tooFast = fix?.mph != null && fix.mph > HUNT_MAX_MPH;
  const loading = Boolean(fix) && Object.keys(tiles).length === 0;

  type CatchTarget = { spawn: Spawn & { tile: string }; far?: boolean } | { bait: string; lat: number; lon: number };
  /** The catch is a photo (the camera opens first). */
  const [camera, setCamera] = useState<{ target: CatchTarget; creature: Creature } | null>(null);
  /** Spots (and bait) where it bolted from the camera: gone until the next window. */
  const [fled, setFled] = useState<Set<string>>(() => new Set());
  const fledKey = (target: CatchTarget) => ("spawn" in target ? `${target.spawn.spot[0]}:${windowOf(Date.now())}` : `bait:${target.bait}`);
  function startCatch(target: CatchTarget, creature: Creature | undefined) {
    if (!creature) return void catchIt(target);
    if (fled.has(fledKey(target))) return setNote("It's spooked. Another may turn up later.");
    const w = useWallet.getState().wallet;
    if (w && w.film <= 0) return setNote(w.coupon ? "Out of film. The drugstore has a free roll for you: open your phone’s Wallet." : "Out of film. Buy a roll in your phone’s Wallet.");
    // Bad luck, worse in bad weather: something breaks as you get the camera out.
    const [lat, lon] = "spawn" in target ? [target.spawn.spot[3], target.spawn.spot[4]] : [target.lat, target.lon];
    void import("@/lib/hunt-mishaps")
      .then(({ fieldMishap }) => fieldMishap({ lat, lon, spotKind: "spawn" in target ? target.spawn.spot[1] : null }))
      .then((text) => {
        if (text) setMishaps((cur) => [text, ...cur].slice(0, 3));
      })
      .catch(() => {});
    setCamera({ target, creature });
  }

  async function catchIt(target: CatchTarget, photo?: HuntPhoto): Promise<boolean> {
    if (!fix || busy) return false;
    setBusy(true);
    setNote(null);
    try {
      const [lat, lon] = "spawn" in target ? [target.spawn.spot[3], target.spawn.spot[4]] : [target.lat, target.lon];
      const county = await countyName(lat, lon).catch(() => "");
      const { catchCryptid } = await import("@/lib/hunt");
      const where = { lat: fix.lat, lon: fix.lon, mph: fix.mph, accuracy: fix.accuracy, county, preview: TEST_APP };
      const specimen = await catchCryptid({
        data: "spawn" in target ? { ...where, spot: target.spawn.spot[0], tile: target.spawn.tile, saw: target.spawn.creature.id, far: target.far === true } : { ...where, bait: target.bait },
      });
      if (photo) {
        await saveHuntPhoto(specimen.id, photo);
        // Its hidden quality, kept on the server (photo-market.ts).
        void import("@/lib/bounty")
          .then(({ filePhoto }) => filePhoto({ data: { id: specimen.id, clear: photo.clear, ...(photo.shot ?? {}) } }))
          .catch(() => {});
      }
      // XP: a clear photo, and catching the creature the paper tipped you about.
      if (photo?.clear) earn({ source: "clear", ref: specimen.id });
      void loadIssues().then((issues) => {
        const tip = issues.find((i) => i.at <= Date.now() && i.kind === specimen.kind && Math.abs(specimen.caughtAt - i.back) < 3 * 3_600_000);
        if (tip) {
          earn({ source: "tip", ref: tip.id, specimen: specimen.id, kind: specimen.kind });
          setNote(`Just like ${tip.paper} said: +${XP_FOR.tip} XP.`);
        }
      }).catch(() => undefined);
      setMine((cur) => [specimen, ...(cur ?? [])]);
      setCaught(specimen);
      // An event catch: progress, and anything it just earned.
      void refreshHuntEvent().then((st) => {
        if (!st?.fresh.length) return;
        void import("@/lib/stickers").then(({ stickerInfo }) => {
          const words = st.fresh.map((k) => (k.startsWith("icon:") ? "a new map character" : `the ${stickerInfo(k)?.label ?? "new"} sticker`));
          setNote(`${st.now?.emoji ?? "🎉"} You earned ${words.join(" and ")}!`);
        });
      });
      if (specimen.petUp) {
        setNote(`${specimen.petUp.name} reached level ${specimen.petUp.level}! Their boost is a little stronger.`);
        void import("@/lib/hunt-den").then(({ loadDen }) => loadDen());
      }
      return true;
    } catch (err) {
      // No signal: caught on the phone, sent when there's a connection (field-log.ts).
      if (noSignal(err)) {
        const left = await catchOffline(target, photo);
        if (left) setNote(left);
        return !left;
      }
      const msg = err instanceof Error ? err.message : "It got away.";
      setNote(msg);
      // Cheap gear let you down: it's gone from here for this window, like one that bolts.
      if (/let you down/.test(msg)) setFled((cur) => new Set(cur).add(fledKey(target)));
      return false;
    } finally {
      setBusy(false);
      // Gear used (or bait caught): what's left.
      refreshBag();
    }
  }

  /**
   * A catch with no signal: worked out on the phone the same way the server will (the spawn it
   * already shows, the traits from the same seed), kept as a field note, and shown straight away
   * as waiting for signal. Why not, if it can't be (a string).
   */
  async function catchOffline(target: CatchTarget, photo?: HuntPhoto): Promise<string | null> {
    if (!fix) return "Waiting for your location.";
    const now = Date.now();
    const { rollTraits, seededRandom, catchSeed } = await import("@/lib/cryptids");
    let creature: Creature | undefined;
    let place: { spotId: string; win: number; name: string; kind: HuntSpot[1]; lat: number; lon: number; seed: string };
    if ("spawn" in target) {
      creature = target.spawn.creature;
      const sp = target.spawn.spot;
      place = { spotId: sp[0], win: target.spawn.window, name: sp[2], kind: sp[1], lat: sp[3], lon: sp[4], seed: catchSeed(sp[0], target.spawn.window, creature.id) };
    } else {
      const b = bag?.out;
      creature = b?.kind ? creatureById.get(b.kind) : undefined;
      if (!b || !creature) return "No signal, and nothing's at the bait yet.";
      place = { spotId: `bait:${b.id}`, win: windowOf(now), name: b.spotName, kind: b.spotKind, lat: b.lat, lon: b.lon, seed: `bait:${b.id}` };
    }
    if (!creature) return "No signal: try again when you have service.";
    if ((mine ?? []).some((m) => m.spotId === place.spotId && m.win === place.win)) return "You already caught the one here. Another may turn up later.";
    // The gear it takes, from the bag the phone knows (the server takes it for real later).
    const need = [...new Set([...gearFor(creature), ...("far" in target && target.far ? (["binoculars"] as GearKind[]) : [])])];
    const missing = bag ? need.filter((k) => !(bag.gear[k] ?? 0)) : [];
    if (missing.length) return `You need ${listWords(missing.map((k) => GEAR_NAMES[k].toLowerCase()))} for this one.`;
    const county = await countyName(place.lat, place.lon).catch(() => "");
    const { traits, notable } = creature.sacred ? { traits: { size: "", markings: "", temperament: "" }, notable: null } : rollTraits(seededRandom(place.seed));
    const stand: Specimen = {
      id: pendingId(),
      kind: creature.id,
      form: "normal",
      spotId: place.spotId,
      win: place.win,
      spotName: place.name,
      spotKind: place.kind,
      state: huntStateOf?.(place.lat, place.lon) ?? "",
      county,
      lat: place.lat,
      lon: place.lon,
      traits,
      notable,
      caughtAt: now,
    };
    const where = { lat: fix.lat, lon: fix.lon, mph: fix.mph, accuracy: fix.accuracy, county, preview: TEST_APP };
    await addNote({
      kind: "catch",
      at: now,
      label: `Caught ${/^[aeiou]/i.test(creature.name) ? "an" : "a"} ${creature.name}`,
      data: "spawn" in target ? { ...where, spot: target.spawn.spot[0], tile: target.spawn.tile, saw: creature.id, far: target.far === true } : { ...where, bait: target.bait },
      stand,
    });
    if (photo) await saveHuntPhoto(stand.id, photo);
    if (bag) setBag({ ...bag, gear: Object.fromEntries(Object.entries(bag.gear).map(([k, n]) => [k, need.includes(k as GearKind) ? Math.max(0, (n ?? 0) - 1) : n])) as HuntBag["gear"], ...("bait" in target ? { out: null } : {}) });
    setMine((cur) => [stand, ...(cur ?? [])]);
    setCaught(stand);
    setNote("No signal: it's in your bag, waiting to sync. It counts once you're back in service.");
    return null;
  }

  // Browser tests (dev only): catch what's here without aiming the camera.
  if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __huntCatchHere?: () => Promise<boolean> }).__huntCatchHere = async () => (here ? catchIt({ spawn: here }) : false);

  let status: string;
  if (error) status = error;
  else if (!fix) status = "Finding you…";
  else if (tooFast) status = "Slow down: no hunting above 15 mph.";
  else if (picking) status = `Picking up… ${Math.max(0, Math.ceil(pickupSecs - (clock - picking.startedAt) / 1000))}s`;
  else if (here || baitHere) status = "Something's here…";
  else if (mapping) status = "Mapping this area for the first time…";
  else if (loading && !closest) status = "Looking for hunt spots around you…";
  else if (closest) status = `${warmth(closest.feet)} · ${/^in /.test(tracksAway(fix, closest)) ? "" : "tracks "}${tracksAway(fix, closest)}`;
  else status = "No tracks within half a mile. Try a trail, an overlook, a park or the water.";
  // Hot, warm or cold, big and colored, with how far and which way.
  // The card opens by itself when there's something to do right here.
  const busyHere = Boolean(here || farOne || supplyHere || leg || roadStrange || mishaps.length || tipShowing);
  // Something new to do opens it again, even if you folded it.
  if (busyHere !== busyWas.current) {
    busyWas.current = busyHere;
    if (busyHere && cardOpen === false) setCardOpen(null);
  }
  const open = cardOpen ?? busyHere;
  const closestWarmth =
    closest && fix && status.startsWith(warmth(closest.feet))
      ? { word: warmth(closest.feet), rest: upFirst(/^in /.test(tracksAway(fix, closest)) ? tracksAway(fix, closest) : `Tracks ${tracksAway(fix, closest)}`) }
      : null;

  return (
    <>
      {arrival ? <DeliveryPopup arrival={arrival} onClose={() => setArrival(null)} /> : null}
      {roadMatch ? (
        <Suspense fallback={null}>
          <SoloMatch
            start={roadMatch.save}
            onResult={(won) => {
              const cur = loadLeg();
              if (cur) saveLeg(stakeoutResult(cur, roadMatch.stop, won));
              setNote(won ? "You won the stakeout: it holds still for you. Get the shot." : "You lost the stakeout: it's skittish now. Get the shot anyway.");
            }}
            onClose={() => setRoadMatch(null)}
          />
        </Suspense>
      ) : null}
      <div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[6] flex flex-col items-center">
        {/* Hunting with no signal: what's waiting to sync, and anything that didn't count. */}
        <div className="mb-2 w-full">
          <FieldLogBar />
        </div>
        {/* The hunt card: a page of the field journal, leather-bound, laid on the map. */}
        <div
          ref={cardRef}
          role="status"
          className="journal hollow-paper journal-page journal-card pointer-events-auto w-full max-w-md"
          onPointerDown={(e) => (swipeFrom.current = e.clientY)}
          onPointerUp={(e) => {
            const from = swipeFrom.current;
            swipeFrom.current = null;
            if (from === null) return;
            if (e.clientY - from > 40 && open) setCardOpen(false);
            else if (from - e.clientY > 40 && !open) setCardOpen(true);
          }}
        >
          <button type="button" aria-label={open ? "Fold the hunt card" : "Open the hunt card"} aria-expanded={open} onClick={() => setCardOpen(!open)} className="absolute top-0 left-1/2 z-[1] grid h-5 w-16 -translate-x-1/2 place-items-center">
            <span aria-hidden className="block h-1.5 w-10 rounded-full bg-[#6b4a2a]/40" />
          </button>
          {!open ? (
            <div className="flex items-center gap-2.5 py-2.5 pr-3 pl-[26px]">
              <button type="button" onClick={() => setCardOpen(true)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left" aria-label={`How close: ${closestWarmth ? `${closestWarmth.word}, ${closestWarmth.rest}` : status}. Tap for more`}>
                {closestWarmth ? <WarmthBadge word={closestWarmth.word} size={36} /> : <CompassRose size={34} />}
                <span className="min-w-0 flex-1 leading-tight">
                  {closestWarmth ? (
                    <>
                      <span className="block font-serif text-[18px] font-semibold" style={{ color: WARMTH_INK[closestWarmth.word] }}>
                        {closestWarmth.word}
                      </span>
                      <span className="block truncate text-[13.5px] text-ink">{closestWarmth.rest}</span>
                    </>
                  ) : (
                    <span className="line-clamp-2 block text-[13.5px] text-muted">{status}</span>
                  )}
                </span>
              </button>
              {/* With the town on, the bar under the card has these (the backpack holds the field guide). */}
              {!hollowOn ? (
                <>
                  <button type="button" aria-label="Basecamp" onClick={() => setBagOpen(true)} className="journal-tab grid size-11 shrink-0 place-items-center">
                    <Tent className="size-5" />
                  </button>
                  <button type="button" aria-label="Field guide" onClick={() => setGuide(true)} className="journal-tab grid size-11 shrink-0 place-items-center">
                    <InkIcon name="journal" size={24} />
                  </button>
                </>
              ) : null}
              <button type="button" aria-label="Stop hunting" onClick={onClose} className="journal-tab grid size-11 shrink-0 place-items-center">
                <X className="size-5" />
              </button>
            </div>
          ) : (
          <div className="max-h-[52dvh] overflow-y-auto overscroll-contain pt-4 pr-3.5 pb-3.5 pl-[26px] [scrollbar-width:none]">
          <div className="flex items-center gap-2.5">
            <CompassRose size={40} />
            <div className="min-w-0 flex-1">
              <p className="font-serif text-[19px] leading-none font-semibold">Cryptid Hunt</p>
              <p className="font-hand mt-0.5 truncate text-[15px] leading-none text-muted">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</p>
            </div>
            {!hollowOn ? (
              <>
                <button type="button" aria-label="Basecamp" onClick={() => setBagOpen(true)} className="journal-tab grid size-11 place-items-center">
                  <Tent className="size-5" />
                </button>
                <button type="button" aria-label="Field guide" onClick={() => setGuide(true)} className="journal-tab grid size-11 place-items-center">
                  <InkIcon name="journal" size={24} />
                </button>
              </>
            ) : null}
            <button type="button" aria-label="Stop hunting" onClick={onClose} className="journal-tab grid size-11 place-items-center">
              <X className="size-5" />
            </button>
          </div>
          {closestWarmth ? (
            <div role="note" aria-label="How close" className="journal-note mt-3 flex items-center gap-3 px-3 py-2">
              <WarmthBadge word={closestWarmth.word} size={46} />
              <p className="min-w-0 flex-1 leading-tight">
                <span className="block font-serif text-[22px] font-semibold" style={{ color: WARMTH_INK[closestWarmth.word] }}>
                  {closestWarmth.word}
                </span>
                <span className="block text-[15px] text-ink">{closestWarmth.rest}</span>
              </p>
            </div>
          ) : (
            <p role="note" aria-label="How close" className="journal-note mt-3 px-3 py-2.5 text-[15px] leading-snug text-muted">
              {status}
            </p>
          )}
          {fix ? <SaveAreaLine lat={fix.lat} lon={fix.lon} /> : null}
          {atSpot && memory && atSpot[0] !== here?.spot[0] ? (
            <p aria-label="This spot remembers you" className="mt-2 rounded-lg bg-elevated px-3 py-2 text-[13px]">
              <b>{atSpot[2] || HUNT_KIND_NAMES[atSpot[1]]}.</b> {memory}
            </p>
          ) : null}
          <TipCard className="mt-2" />
          {leg ? <RoadStrip leg={leg} at={fix} onMoveOn={moveOn} onEnd={() => saveLeg(null)} onStakeout={() => void startStakeout()} /> : null}
          {roadStrange && leg ? <StrangeCard event={roadStrange} leg={leg} onDone={() => setRoadStrange(null)} /> : null}
          {haunt && !tooFast ? <HauntedMeter town={haunt.town} ghostFeet={haunt.ghostFeet} ghost={haunt.ghost} range={hauntRange} /> : null}
          {/* With the town on, cards, cams and the journal are in the backpack and on the phone (the bar under the card). */}
          {hollowOn ? (
            huntEvent ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <EventChip status={huntEvent} onOpen={() => setEventOpen(true)} />
              </div>
            ) : null
          ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <BadgeButton label="Sightings cards" count={cardPacks} onClick={() => setCardsOpen(true)}>
              <GalleryHorizontalEnd className="size-4" /> Cards
            </BadgeButton>
            <BadgeButton label="Trail cams" count={unseenShots(cams)} onClick={() => setCamsOpen({ id: null })}>
              <Cctv className="size-4" /> Cams{cams && cams.ready + cams.builds.length ? ` · ${cams.ready} ready${cams.builds.length ? `, ${cams.builds.length} building` : ""}` : ""}
            </BadgeButton>
            <EventChip status={huntEvent} onOpen={() => setEventOpen(true)} />
            {/* The rest of the journal: level, the Shelf, the papers. */}
            <BadgeButton label={moreOpen ? "Close the journal" : "Journal: level, Shelf, papers"} count={moreOpen ? 0 : unreadIssues(issues)} onClick={() => setMoreOpen(!moreOpen)}>
              <InkIcon name="journal" size={18} /> {moreOpen ? "Less" : "Journal"}
            </BadgeButton>
          </div>
          )}
          {moreOpen && !hollowOn ? (
            <div className="mt-2 flex flex-wrap gap-2" aria-label="Journal">
              <button type="button" onClick={() => setLevelOpen(true)} aria-label={`Level ${level.level}, ${level.rank}`} className="journal-tab flex h-10 items-center px-3 text-sm font-bold whitespace-nowrap text-accent" style={{ borderColor: "#8a3b2e" }}>
              Lv {level.level}
            </button>
              <BadgeButton label="Shelf" count={0} onClick={() => setShelfOpen(true)}>
              <FlaskRound className="size-4" /> Shelf
            </BadgeButton>
              <BadgeButton label="Newspapers" count={unreadIssues(issues)} onClick={() => setPapersOpen({ id: null })}>
              <Newspaper className="size-4" /> Papers
            </BadgeButton>
            </div>
          ) : null}
          {here && !tooFast ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-elevated p-2">
              <CreatureArt creature={here.creature} size={56} hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">Something {sizeWord(here.creature)} near the {(HUNT_KIND_NAMES[here.spot[1]] ?? "spot").toLowerCase()}</p>
                <p className="text-xs text-muted">{here.spot[2] || "Right here"}</p>
                {memory && atSpot?.[0] === here.spot[0] ? <p className="mt-0.5 text-xs text-muted">{memory}</p> : null}
              </div>
              <CatchButton busy={busy} need={needGear} missing={missingGear} onCatch={() => startCatch({ spawn: here }, here.creature)} />
            </div>
          ) : null}
          {farOne && !tooFast ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-elevated p-2.5" aria-label="Spot it from here">
              <span className="grid size-12 shrink-0 place-items-center">
                <Glyph name="binoculars" emoji="🔭" size={40} />
              </span>
              <div className="min-w-0 flex-1 basis-[60%]">
                <p className="font-serif text-[16px] leading-tight font-semibold">Can't get there?</p>
                <p className="text-xs text-muted">Fenced off, over water or private: look at it through binoculars from here ({distanceText(farOne.feet)} away).</p>
              </div>
              <CatchButton busy={busy} need={farNeed} missing={farMissing} label="Use binoculars" onCatch={() => startCatch({ spawn: farOne, far: true }, farOne.creature)} />
            </div>
          ) : null}
          {gated && !tooFast && level.level < gated.need ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-elevated p-2">
              <CreatureArt creature={gated.creature} size={56} hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">Something {sizeWord(gated.creature)} passed through here</p>
                <p className="text-xs text-muted">You'll need level {gated.need} to catch it. It may have left traces.</p>
              </div>
              <button
                type="button"
                disabled={spotHere ? searched.has(`${spotHere.spot[0]}|${win}`) : true}
                onClick={() => void searchHere()}
                className="h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-50"
              >
                Search
              </button>
            </div>
          ) : null}
          {spotHere && fix && !tooFast ? <NightRecorder spot={spotHere.spot} tile={spotHere.tile} fix={fix} preview={TEST_APP} /> : null}
          {spotHere && fix && !tooFast ? (
            <GroupHunt
              spot={spotHere.spot}
              tile={spotHere.tile}
              fix={fix}
              preview={TEST_APP}
              county={() => countyName(spotHere.spot[3], spotHere.spot[4])}
              onCaught={(sp, line) => {
                setMine((cur) => [sp, ...(cur ?? [])]);
                setCaught(sp);
                setNote(line);
              }}
            />
          ) : null}
          {out && !tooFast ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-elevated p-2">
              {baitCreature && baitHere ? (
                <CreatureArt creature={baitCreature} size={56} hidden />
              ) : (
                <span className="grid size-14 shrink-0 place-items-center" aria-hidden>
                  <Glyph name="bait" emoji="🍽️" size={44} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">
                  {baitCreature ? `Something came for the ${out.food.toLowerCase()}` : `${out.food} set out`}
                </p>
                <p className="text-xs text-muted">
                  {baitCreature
                    ? baitHere
                      ? out.spotName || "Right here"
                      : `${out.spotName || HUNT_KIND_NAMES[out.spotKind]} · ${distanceText(baitFeet)} ${fix ? bearing(fix, [out.spotId, out.spotKind, out.spotName, out.lat, out.lon]) : ""}`
                    : `${out.spotName || HUNT_KIND_NAMES[out.spotKind]} · something comes in ${Math.max(1, Math.ceil((out.setAt + BAIT_ARRIVES_MS - nowMs) / 60_000))} min`}
                </p>
              </div>
              {baitCreature && baitHere ? (
                <CatchButton busy={busy} need={baitNeed} missing={baitMissing} onCatch={() => startCatch({ bait: out.id, lat: out.lat, lon: out.lon }, baitCreature)} />
              ) : null}
            </div>
          ) : null}
          {supplyHere && !tooFast ? (
            <SupplyRow
              target={supplyHere}
              special={isIngredient(supplyHere.sup[1]) && huntStateOf ? (specialAt(supplyHere.sup[0], huntStateOf(supplyHere.sup[3], supplyHere.sup[4]), day)?.special ?? null) : null}
              left={picking?.sup[0] === supplyHere.sup[0] ? Math.max(0, pickupSecs - (clock - picking.startedAt) / 1000) : null}
              busy={Boolean(picking)}
              onPick={() => void startPick(supplyHere)}
            />
          ) : null}
          {strayHere && !tooFast ? (
            <div className="mt-2 flex items-center gap-3 rounded-2xl border border-line p-3">
              <PetPortrait pet={{ species: strayHere.species, breed: strayHere.breed, coat: "natural", accessory: "none" }} size={48} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">A stray {petKindWords(strayHere.species, strayHere.breed)}</p>
                <p className="text-[13px] text-muted">Hanging around {strayHere.name}. Give it a treat and it might follow you home.</p>
              </div>
              <button type="button" disabled={busy} onClick={() => void befriend(strayHere)} className="h-10 shrink-0 rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink disabled:opacity-50">
                Treat ${TREAT_PRICE}
              </button>
            </div>
          ) : null}
          {supplyHere && isHardware(supplyHere.sup) && !tooFast ? (
            <button type="button" onClick={() => void buildCam(supplyHere.sup)} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line text-[15px] font-medium">
              <Hammer className="size-4" /> Build a trail cam here
            </button>
          ) : null}
          {fix && !tooFast && ((cams?.ready ?? 0) > 0 || bagCams > 0) ? (
            <button type="button" onClick={() => setPlacing(true)} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line text-[15px] font-medium">
              <Cctv className="size-4" /> Place a trail cam here ({(cams?.ready ?? 0) > 0 ? `${cams?.ready} ready` : `${bagCams} in your bag`})
            </button>
          ) : null}
          {paperPin && fix ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl p-2.5" style={{ background: PAPER, color: INK }}>
              <Glyph name="newspaper" emoji="📰" size={40} paper />
              <div className="min-w-0 flex-1">
                <p className="truncate font-serif text-[15px] font-semibold leading-tight">{paperPin.name}</p>
                <p className="text-xs opacity-75">
                  From the paper · {distanceText(feetBetween(fix.lat, fix.lon, paperPin.lat, paperPin.lon))} {bearing(fix, ["paper", "park", "", paperPin.lat, paperPin.lon])}
                </p>
              </div>
              <button type="button" aria-label="Clear the paper's spot" onClick={() => setPaperPin(null)} className="grid size-9 shrink-0 place-items-center rounded-full" style={{ border: `1px solid ${INK}33` }}>
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          {strangeNow ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl p-2.5" style={{ background: PAPER, color: INK }}>
              <span className="grid size-11 shrink-0 place-items-center" aria-hidden>
                <Glyph name={strangeGlyph(strangeNow.id)} emoji={strangeNow.glyph} size={40} paper />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[15px] font-semibold leading-tight">Something strange…</p>
                <p className="text-xs leading-snug opacity-80">{strangeNow.see}</p>
              </div>
              <button
                type="button"
                disabled={strangeBusy}
                onClick={() => void lookStrange(strangeNow)}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold disabled:opacity-60"
                style={{ background: INK, color: PAPER }}
              >
                {strangeBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                Take a look
              </button>
            </div>
          ) : null}
          {levelUp ? (
            <button type="button" onClick={() => (setLevelOpen(true), setLevelUp(null))} className="mt-2 w-full rounded-xl bg-accent px-3 py-2 text-left text-sm text-accent-ink">
              <Glyph name="star" emoji="⭐" size={20} /> <span className="font-bold">Level {levelUp}!</span> Clear photos a little likelier, builds a little quicker.
            </button>
          ) : null}
          {manualHint ? (
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-elevated px-3 py-2 text-sm">
              <Glyph name="newspaper" emoji="📖" size={26} />
              <span className="min-w-0 flex-1">New to the hunt? The field manual explains how it all works.</span>
              <button type="button" onClick={() => (manualSeen(), setManualOpen(true))} className="h-8 shrink-0 rounded-full bg-accent px-3 text-xs font-semibold text-accent-ink">
                Read
              </button>
              <button type="button" aria-label="Not now" onClick={manualSeen} className="grid size-8 shrink-0 place-items-center rounded-full text-muted">
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
          {sky.length || (skyHere && skyHere.kind !== "clear" && skyHere.kind !== "cloud") || skyHere?.windy || skyHere?.snowCover || skyHere?.frozen || onTurf ? (
            <p className="mt-2 text-xs text-muted">
              {[
                ...sky.map((e) => e.line),
                ...(skyHere && !["clear", "cloud"].includes(skyHere.kind) ? [`${WEATHER_WORDS[skyHere.kind]} here: the ones that like it are about.`] : []),
                ...(skyHere?.windy ? ["Windy: the wind-lovers are out."] : []),
                ...(onTurf ? ["Home turf: every county here is in your Atlas, so tracks reach farther and you can catch more of each kind today."] : []),
                ...(snowOnGround(skyHere) ? ["Snow on the ground: tracks show farther, and last a while into the next window."] : []),
                ...(skyHere?.frozen ? ["The lakes are frozen: lake monsters are coming up at the water's edge."] : []),
              ].join(" ")}
            </p>
          ) : null}
          {mishaps.length ? (
            <div role="alert" className="mt-2 flex items-start gap-2 rounded-xl border border-line bg-elevated px-3 py-2 text-sm">
              <MishapArt text={mishaps[0]!} />
              <span className="min-w-0 flex-1">
                {mishaps.map((m) => (
                  <span key={m} className="block">
                    {m}
                  </span>
                ))}
                <span className="block text-xs text-muted">Replace it at the outfitters: Brandt Hardware in town.</span>
              </span>
              <button type="button" aria-label="Dismiss" onClick={() => setMishaps([])} className="-mr-1 grid size-8 place-items-center rounded-full text-muted">
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          </div>
          )}
        </div>
        {hollowOn ? <OutsideBar counts={townCounts} cash={townCash} level={{ level: level.level, rank: level.rank }} onTown={() => setTownOpen(true)} onGo={townGo} /> : null}
      </div>
      {drift ? <StrangeDrift glyph={drift} /> : null}
      {clipping ? <ClippingCard event={clipping} count={strange?.clippings.find((c) => c.id === clipping.id)?.count ?? 1} onClose={() => setClipping(null)} /> : null}
      {camera ? (
        <CryptidCamera
          creature={camera.creature}
          seed={"spawn" in camera.target ? catchSeed(camera.target.spawn.spot[0], windowOf(Date.now()), camera.creature.id) : `bait:${camera.target.bait}`}
          binoculars={"spawn" in camera.target && camera.target.far === true}
          forgiving={(mine?.length ?? 0) === 0}
          stakeout={"spawn" in camera.target ? stakeFor(camera.target.spawn.spot[0]) : undefined}
          gearClear={gearClearFor(bag, [...gearFor(camera.creature), ...("spawn" in camera.target && camera.target.far ? (["binoculars"] as GearKind[]) : [])])}
          onClose={() => setCamera(null)}
          onFled={() => {
            tip("bolted");
            const target = camera.target;
            setFled((cur) => new Set(cur).add(fledKey(target)));
            setCamera(null);
            // It bolted: maybe it left something behind.
            if ("spawn" in target && fix) {
              void import("@/lib/hunt")
                .then(({ searchTraces }) => searchTraces({ data: { spot: target.spawn.spot[0], tile: target.spawn.tile, lat: fix.lat, lon: fix.lon, reason: "bolt", preview: TEST_APP } }))
                .then((res) => {
                  const c = res.found ? creatureById.get(res.found) : null;
                  setNote(c ? `It bolted, but it left something behind: a ${partName(c)}! It's on your Shelf.` : "It bolted. Nothing left behind this time.");
                  if (c) void refreshShelf().catch(() => {});
                })
                .catch(() => setNote("It bolted."));
            }
          }}
          onSnap={async (photo) => {
            const ok = await catchIt(camera.target, photo);
            // Caught, or the server said no (that note shows on the hunt card).
            setCamera(null);
            return ok;
          }}
        />
      ) : null}
      {papersOpen ? (
        <NewspapersScreen
          openId={papersOpen.id}
          onShowPlace={(issue) => {
            setPapersOpen(null);
            setPaperPin({ lat: issue.lat, lon: issue.lon, name: issue.spot || "The spot in the paper" });
            // You and the spot, both on the map.
            const pts: [number, number][] = [[issue.lon, issue.lat]];
            if (fix) pts.push([fix.lon, fix.lat]);
            if (pts.length > 1 && onShow) onShow(pts);
            else onFirstFix?.(issue.lat, issue.lon);
          }}
          onClose={() => setPapersOpen(null)}
        />
      ) : null}
      {eventOpen && huntEvent?.now ? <EventSheet status={huntEvent} onClose={() => setEventOpen(false)} /> : null}
      {camsOpen ? <TrailCamsScreen openCam={camsOpen.id} onClose={() => setCamsOpen(null)} /> : null}
      {placing ? <PlaceCam onPlace={putCam} onClose={() => setPlacing(false)} /> : null}
      {scene ? (
        <PickupScene
          sup={scene.sup}
          total={pickupSecs}
          left={picking ? Math.max(0, pickupSecs - (clock - picking.startedAt) / 1000) : 0}
          got={scene.got}
          onHide={() => setScene(null)}
        />
      ) : null}
      {manualOpen ? <HuntManual onClose={() => setManualOpen(false)} /> : null}
      {shelfOpen ? <ShelfScreen onClose={() => setShelfOpen(false)} /> : null}
      {cardsOpen ? (
        <Suspense fallback={null}>
          <SightingsScreen onClose={() => setCardsOpen(false)} />
        </Suspense>
      ) : null}
      {levelOpen ? <LevelSheet info={level} onManual={() => setManualOpen(true)} onClose={() => setLevelOpen(false)} /> : null}
      {caught ? <SpecimenReveal specimen={caught} onClose={() => setCaught(null)} /> : null}
      {townOpen ? (
        <HollowCreek
          counts={townCounts}
          cash={townCash}
          level={{ level: level.level, rank: level.rank }}
          onGo={townGo}
          onBag={setBag}
          onClassic={() => {
            setBagTab(null);
            setBagOpen(true);
          }}
          onClose={() => setTownOpen(false)}
          outThere={outThere}
          onGoTo={(o) => {
            setTownOpen(false);
            setTarget({ lat: o.lat, lon: o.lon, name: o.name, until: o.until });
          }}
          forecast={forecast}
          holdsLeft={holdsLeft}
          onHold={holdHere}
          catches={mine ? mine.length : null}
          onGift={giftHere}
        />
      ) : null}
      {bagOpen ? (
        <BagSheet
          bag={bag}
          spotName={spotHere ? spotHere.spot[2] || HUNT_KIND_NAMES[spotHere.spot[1]] : null}
          out={out}
          nearest={supplies.find((s) => !isIngredient(s.sup[1])) ?? null}
          onSet={(food) => void setOut(food)}
          onCook={(food) => void cook(food)}
          hardware={supplyHere && isHardware(supplyHere.sup) ? supplyHere.sup : null}
          level={level.level}
          onBuildCam={(sup) => void buildCam(sup)}
          onBag={setBag}
          startTab={bagTab ?? undefined}
          town={bagTown}
          onClose={() => {
            // Leaving a screen in another building: town shows you walking back.
            if (bagTown?.where) window.dispatchEvent(new CustomEvent("hollow-back", { detail: bagTown.where }));
            setBagOpen(false);
            setBagTab(null);
            setBagTown(null);
          }}
        />
      ) : null}
      {outsideGame && !townOpen ? (
        <Suspense fallback={null}>
          <HollowGame id={outsideGame} onClose={() => setOutsideGame(null)} onGo={townGo} />
        </Suspense>
      ) : null}
      {guide ? <FieldGuide specimens={mine ?? []} clippings={strange?.clippings ?? []} onManual={() => setManualOpen(true)} onClose={() => setGuide(false)} /> : null}
    </>
  );
}

/** A bag item ("gear:binoculars", "ing:flour", "spec:Blue crab") in words. */
function itemName(item: string) {
  const [kind, ...rest] = item.split(":");
  const name = rest.join(":");
  if (kind === "gear") return GEAR_NAMES[name as GearKind]?.toLowerCase() ?? name;
  if (kind === "ing") return INGREDIENT_NAMES[name as Ingredient]?.toLowerCase() ?? name;
  return name.toLowerCase();
}

/** "a, b and c" */
function listWords(items: string[]) {
  return items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "nothing");
}

/** Something you can build: what it does, where and how long, how many you have, and a button. */
function CraftRow({ glyph, emoji, name, what, where, have, building, action, extra }: { glyph: string; emoji: string; name: string; what: string; where: string; have: number; building: number[]; action: { label: string; run: () => void } | null; extra?: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 px-3 py-3">
      <span className="mt-0.5" aria-hidden>
        <Glyph name={glyph} emoji={emoji} size={40} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">
          {name} <span className="text-muted">×{have}</span>
        </p>
        <p className="text-xs text-muted">{what}</p>
        <p className="mt-0.5 text-xs text-faint">{where}</p>
        {building.length ? <p className="mt-1 flex items-center gap-1 text-xs"><Glyph name="hammer" emoji="🔨" size={16} /> Building {building.length > 1 ? `${building.length}: ` : ""}ready in {Math.min(...building)} min</p> : null}
        {extra}
      </div>
      {action ? (
        <button type="button" onClick={action.run} className="h-10 shrink-0 rounded-full bg-accent px-3.5 text-sm font-semibold text-accent-ink">
          {action.label}
        </button>
      ) : null}
    </li>
  );
}

/** Your level: rank, progress to the next, what it gives, what's coming, how to earn more, and your friends. */
function LevelSheet({ info, onManual, onClose }: { info: LevelInfo; onManual: () => void; onClose: () => void }) {
  const swipe = useSwipeDown(onClose);
  useBackClose(onClose);
  const [board, setBoard] = useState(false);
  const into = info.xp - info.floor;
  const span = Math.max(1, info.next - info.floor);
  const next = perksFor(info.level + 1);
  // What the next few levels open up.
  const coming: [number, string[]][] = [];
  for (let l = info.level + 1; l <= info.level + 12 && coming.length < 4; l++) {
    const list = unlocksAt(l);
    if (list.length) coming.push([l, list]);
  }
  const p = info.parts;
  return createPortal(
    <div role="dialog" aria-label="Your level" className="journal hollow-paper fixed inset-0 z-[66] grid place-items-end bg-black/50" onClick={onClose}>
      <div data-sheet-scroll {...swipe} className="max-h-[88dvh] w-full overflow-x-hidden overflow-y-auto rounded-t-[22px] border-t border-line bg-bg px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+24px)]" onClick={(e) => e.stopPropagation()}>
        <SheetGrab onClose={onClose} />
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-2xl leading-tight">Level {info.level}</h2>
            <p className="text-sm font-semibold text-accent">{info.rank}</p>
          </div>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-elevated" role="progressbar" aria-valuemin={0} aria-valuemax={span} aria-valuenow={into}>
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (into / span) * 100)}%` }} />
        </div>
        <p className="mt-1.5 text-sm text-muted">
          {info.xp.toLocaleString()} XP · {(info.next - info.xp).toLocaleString()} to level {info.level + 1}
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setBoard(true)} className="h-10 flex-1 rounded-full border border-line text-sm font-semibold">
            🏆 Leaderboard
          </button>
          <button type="button" onClick={onManual} className="h-10 flex-1 rounded-full border border-line text-sm font-semibold">
            📖 Field manual
          </button>
        </div>
        <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">What your level gives</h3>
        <ul className="mt-2 grid gap-1.5 text-sm">
          <li>📸 Clear photos {info.clearBoost ? `${Math.round(info.clearBoost * 100)}% likelier` : "at their usual chance"}{next.clearBoost > info.clearBoost ? ` (${Math.round(next.clearBoost * 100)}% at level ${info.level + 1})` : " (the most there is)"}</li>
          <li><Glyph name="hammer" emoji="🔨" size={18} /> Building and cooking {info.craftCut ? `${Math.round(info.craftCut * 100)}% quicker` : "at the usual speed"}{next.craftCut > info.craftCut ? ` (${Math.round(next.craftCut * 100)}% at level ${info.level + 1})` : " (the most there is)"}</li>
          <li><Glyph name="trail-cam-rig" emoji="📹" size={18} /> {maxCamsOut(info.level)} trail cams out · <Glyph name="lens" emoji="🔍" size={18} /> carry {lensCap(info.level)} lenses · <Glyph name="radar" emoji="📡" size={18} /> radar lasts {radarHours(info.level)} h</li>
          <li>{info.level >= LEGEND_LEVEL ? "🐉 Legendaries can turn up" : `🐉 Legendaries turn up from level ${LEGEND_LEVEL}`}</li>
          <li>{info.level >= PASSING_LEVEL ? "🧭 Creatures passing through and straying over can turn up" : `🧭 Creatures passing through turn up from level ${PASSING_LEVEL}`}</li>
        </ul>
        {coming.length ? (
          <>
            <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Coming up</h3>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {coming.map(([l, list]) => (
                <li key={l}>
                  <span className="font-semibold">Level {l}:</span> <span className="text-muted">{list.join(" · ")}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Earning XP</h3>
        <ul className="mt-2 grid gap-1 text-sm text-muted">
          <li>Catches: {XP_FOR_TIER.common} common · {XP_FOR_TIER.regional} regional · {XP_FOR_TIER.legendary} legendary{p ? ` (${p.catches.toLocaleString()} so far)` : ""}</li>
          <li>First of a kind: +{FIRST_KIND_XP}{p ? ` (${p.firsts.toLocaleString()})` : ""}</li>
          <li>Catching something every day: +5 a day in a row, up to +50{p ? ` (${p.streak.toLocaleString()})` : ""}</li>
          <li>Strange Days clippings: +{XP_FOR.clipping} each{p ? ` (${p.clippings.toLocaleString()})` : ""}</li>
          <li>A clear photo +{XP_FOR.clear} · a trail cam sighting +{XP_FOR.sighting} · the paper's tip, caught +{XP_FOR.tip}{p ? ` (${p.extra.toLocaleString()})` : ""}</li>
        </ul>
      </div>
      {board ? <HuntBoard onClose={() => setBoard(false)} /> : null}
    </div>,
    document.body,
  );
}

/** You and your friends: level, rank, catches. */
function HuntBoard({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [rows, setRows] = useState<HuntBoardRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    import("@/lib/hunt")
      .then(({ huntBoard }) => huntBoard())
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the leaderboard."));
  }, []);
  return createPortal(
    <div role="dialog" aria-label="Friends leaderboard" className="journal hollow-paper fixed inset-0 z-[67] flex flex-col journal-screen bg-bg text-ink" onClick={(e) => e.stopPropagation()}>
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 font-serif text-2xl leading-tight">Leaderboard</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </div>
      <div className="flex-1 overflow-x-hidden overflow-y-auto px-4 pb-10">
        {error ? <p className="mt-6 text-sm text-muted">{error}</p> : null}
        {!rows && !error ? <p className="mt-6 text-sm text-muted">Counting catches…</p> : null}
        {rows && rows.length <= 1 ? <p className="mt-4 text-sm text-muted">Add friends to see how you stack up.</p> : null}
        <ol className="mt-3 grid gap-1.5">
          {(rows ?? []).map((r, i) => (
            <li key={r.id} className={"flex items-center gap-3 rounded-xl border p-2.5 " + (r.me ? "border-accent bg-accent/5" : "border-line")}>
              <span className="w-6 text-center font-semibold tabular-nums text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {r.me ? `${r.name} (you)` : r.name}
                  {r.charms.length ? (
                    <span className="ml-1.5 inline-flex gap-0.5 align-middle" title="Charms worn">
                      {r.charms.map((k, i) => {
                        const c = creatureById.get(k);
                        return c ? <Glyph key={i} name={PART_GLYPH_NAME[c.body]} emoji={PART_GLYPH[c.body]} size={18} /> : null;
                      })}
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-muted">
                  {r.rank} · {r.catches} {r.catches === 1 ? "catch" : "catches"} · {r.kinds} kinds
                </span>
              </span>
              <span className="rounded-full border border-accent px-2 py-0.5 text-xs font-bold text-accent">Lv {r.level}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.body,
  );
}

/** A pill button with a count on it. */
function BadgeButton({ label, count, onClick, children }: { label: string; count: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={count ? `${label} (${count} new)` : label} onClick={onClick} className="journal-tab relative flex h-10 min-w-0 items-center gap-1.5 px-3 text-sm font-medium">
      {children}
      {count ? <span className="absolute -top-1 -right-1 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">{count}</span> : null}
    </button>
  );
}

/** "Catch it", or the gear you're missing (it can't be caught without it). */
function CatchButton({ busy, need, missing, onCatch, label = "Catch it" }: { busy: boolean; need: GearKind[]; missing: GearKind[]; onCatch: () => void; label?: string }) {
  if (missing.length) {
    return (
      <span className="ml-auto max-w-[8.5rem] shrink-0 text-right text-xs leading-snug text-muted">
        Needs {gearWords(missing)}{" "}
        {missing.map((k) => (
          <Glyph key={k} name={k} emoji={GEAR_GLYPHS[k]} size={18} />
        ))}
      </span>
    );
  }
  return (
    <span className="ml-auto flex shrink-0 flex-col items-end gap-0.5">
      <button type="button" disabled={busy} onClick={onCatch} className="flex h-11 items-center gap-2 rounded-full bg-accent px-4 text-[15px] font-semibold text-accent-ink disabled:opacity-60">
        {busy ? <Loader2 className="size-4 animate-spin" /> : null}
        {label}
      </button>
      {need.length ? <span className="text-[12px] text-muted">Uses {need.map((k) => `1 ${GEAR_NAMES[k].toLowerCase()}`).join(", ")}</span> : null}
    </span>
  );
}

/** Gear or an ingredient to pick up where you're standing: 20 seconds, staying put. */
function SupplyRow({ target, special, left, busy, onPick }: { target: { sup: Supply }; special: string | null; left: number | null; busy: boolean; onPick: () => void }) {
  const sup = target.sup;
  const kind = sup[1];
  const isFood = isIngredient(kind);
  const title = isIngredient(kind) ? [INGREDIENT_NAMES[kind], special].filter(Boolean).join(" + ") : GEAR_NAMES[kind];
  const where = sup[5] ? `${sup[2] ? `${sup[2]} · ` : ""}from ${sup[5]}` : sup[2] || (isFood ? "A place to eat" : "Right here");
  return (
    <div className="journal-note tilt mt-3 flex items-center gap-3 p-2.5" aria-label={`Here: ${title}`}>
      {isFood ? (
        <span className="journal-slot grid size-14 shrink-0 place-items-center" style={{ background: "#c08a2c1f" }} aria-hidden>
          <Glyph name={kind} emoji={INGREDIENT_GLYPHS[kind]} size={42} />
        </span>
      ) : (
        <GearPlate kind={kind} size={56} />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-hand text-[14px] leading-none text-muted">Found here</p>
        <p className="truncate font-serif text-[17px] leading-tight font-semibold">{title}</p>
        <p className="truncate text-xs text-muted">{where}</p>
      </div>
      {left != null ? (
        <span className="relative grid size-11 shrink-0 place-items-center" role="progressbar" aria-label="Picking up" aria-valuemin={0} aria-valuemax={PICKUP_SECONDS} aria-valuenow={Math.round(PICKUP_SECONDS - left)}>
          <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="22" cy="22" r="19" fill="none" stroke="var(--color-line, #ccc)" strokeWidth="4" />
            <circle cx="22" cy="22" r="19" fill="none" stroke="var(--color-accent, #c2410c)" strokeWidth="4" strokeDasharray={119.4} strokeDashoffset={119.4 * (left / PICKUP_SECONDS)} strokeLinecap="round" />
          </svg>
          <span className="text-xs font-semibold tabular-nums">{Math.ceil(left)}</span>
        </span>
      ) : (
        <button type="button" disabled={busy} onClick={onPick} className="journal-button h-11 shrink-0 px-4 text-[15px] font-semibold disabled:opacity-60">
          Pick up
        </button>
      )}
    </div>
  );
}

/** Basecamp: your bag (gear and bait), crafting, money and your field station. */
function BagSheet({
  bag,
  spotName,
  out,
  nearest,
  onSet,
  onCook,
  hardware,
  level,
  onBuildCam,
  onBag,
  onClose,
  startTab,
  town = null,
}: {
  bag: HuntBag | null;
  spotName: string | null;
  out: HuntBag["out"];
  nearest: { sup: Supply; feet: number } | null;
  onSet: (food: string) => void;
  onCook: (food: string) => void;
  /** Standing at a hardware store: trail cams and lenses can be built. */
  hardware: Supply | null;
  /** Your level: what you can carry and how long things last. */
  level: number;
  onBuildCam: (sup: Supply) => void;
  /** After selling on the Exchange: the bag as it is now. */
  onBag: (bag: HuntBag) => void;
  onClose: () => void;
  /** Open on this tab (a tapped notification: a new chapter opens Town). */
  startTab?: "bag" | "craft" | "money" | "station" | "town";
  /** Opened from Hollow Creek: just this screen, on the town's paper, with a way back to town. */
  town?: TownScreen | null;
}) {
  useBackClose(onClose);
  const [tab, setTab] = useState<"bag" | "craft" | "money" | "station" | "town">(startTab ?? "bag");
  const [ownedOpen, setOwnedOpen] = useState(false);
  /** Took you somewhere from Everything I own: back returns there (this undoes that). */
  const ownedBack = useRef<(() => void) | null>(null);
  useEffect(() => () => ownedBack.current?.(), []);
  useEffect(() => {
    // Opened again some other way: the way back isn't needed.
    if (ownedOpen && ownedBack.current) {
      ownedBack.current();
      ownedBack.current = null;
    }
  }, [ownedOpen]);
  // Already open on another tab when a notification asks for one: go there.
  useEffect(() => {
    if (startTab) setTab(startTab);
  }, [startTab]);
  const cams = useTrailCams();
  const gadgets = useGadgets();
  const [craftNote, setCraftNote] = useState<string | null>(null);
  const nowMs = Date.now();
  const minsLeft = (at: number, ms: number) => Math.max(1, Math.ceil((at + buildTime(ms) - nowMs) / 60_000));
  // A clock for the cooking countdown.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!bag?.cooking) return;
    const t = window.setInterval(() => setTick((n) => n + 1), 15_000);
    return () => window.clearInterval(t);
  }, [bag?.cooking]);
  const have = (k: Ingredient) => bag?.ingredients[k] ?? 0;
  const hasSpecial = (name: string) => (bag?.specials[name] ?? 0) > 0;
  const specials = Object.entries(bag?.specials ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  // Recipes worth showing: ones you have the specialty for, and the foods from anywhere.
  // Every recipe: what you can cook now first, then what's closest.
  const [allRecipes, setAllRecipes] = useState(false);
  // Secret recipes you've learned on Squatchslist, first.
  const secrets = SECRET_RECIPES.filter((x) => bag?.recipes?.includes(x.id)).map((x) => {
    const r: Recipe = { special: null, needs: x.needs };
    const short = Object.entries(r.needs).reduce((n, [k, need]) => n + Math.max(0, need! - have(k as Ingredient)), 0);
    return { food: x.food, r, hasSpecial: true, short, ready: short === 0, secret: true };
  });
  const recipes = [...secrets, ...Object.entries(RECIPES)
    .map(([food, r]) => {
      const hasSpecial = r.special ? (bag?.specials[r.special] ?? 0) > 0 : true;
      const short = Object.entries(r.needs).reduce((n, [k, need]) => n + Math.max(0, need! - have(k as Ingredient)), 0) + (hasSpecial ? 0 : 1);
      return { food, r, hasSpecial, short, ready: short === 0, secret: false };
    })
    .filter((x) => allRecipes || x.hasSpecial)
    .sort((a, b) => a.short - b.short || Number(Boolean(b.r.special)) - Number(Boolean(a.r.special)) || a.food.localeCompare(b.food))];
  const baits = Object.entries(bag?.bait ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
  return createPortal(
    <div role="dialog" aria-label={town ? town.title : "Basecamp"} className={"journal hollow-paper journal-screen fixed inset-0 flex flex-col overflow-x-hidden bg-bg text-ink " + (town ? "z-[67]" : "z-[65]")}>
      {town ? (
        <div className="safe-top flex items-center gap-3 px-4 pt-3 pb-2">
          <button type="button" aria-label="Back to town" onClick={onClose} className="screen-back">
            <ArrowLeft className="size-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            {town.where ? (
              <p className="flex items-center gap-1 truncate text-[12.5px] font-semibold" style={{ color: "#8a3b2e" }}>
                <MapPin className="size-3.5 shrink-0" aria-hidden /> {town.where === "Your station" ? "At your station" : `At ${town.where}`}
              </p>
            ) : null}
            <h2 className="truncate font-serif text-[26px] leading-tight font-semibold">{town.title}</h2>
            {town.sub ? <p className="truncate text-[13px] text-muted">{town.sub}</p> : null}
          </div>
        </div>
      ) : (
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 font-serif text-2xl leading-tight">Basecamp</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </div>
      )}
      {town ? null : (
      <div className="flex gap-1 border-b border-line px-4 py-2" role="tablist">
        {(["bag", "craft", "money", "station", "town"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} aria-label={t === "craft" ? "Crafting" : undefined} onClick={() => setTab(t)} className={"journal-tab flex h-10 min-w-0 flex-1 items-center justify-center gap-1 text-sm font-semibold " + (tab === t ? "" : "text-muted")}>
            {t === "bag" ? <Backpack className="size-3.5 shrink-0 max-[359px]:hidden" aria-hidden /> : t === "craft" ? <Hammer className="size-3.5 shrink-0 max-[359px]:hidden" aria-hidden /> : t === "money" ? <Coins className="size-3.5 shrink-0 max-[359px]:hidden" aria-hidden /> : t === "station" ? <House className="size-3.5 shrink-0 max-[359px]:hidden" aria-hidden /> : <Landmark className="size-3.5 shrink-0 max-[359px]:hidden" aria-hidden />}
            <span className="truncate">{t === "bag" ? "Bag" : t === "craft" ? "Craft" : t === "money" ? "Money" : t === "station" ? "Station" : "Town"}</span>
          </button>
        ))}
      </div>
      )}
      <div className="flex-1 overflow-x-hidden overflow-y-auto px-4 pb-10">
        {!bag && tab !== "money" && tab !== "station" && tab !== "town" ? <p className="mt-6 text-center text-sm text-muted">Opening your bag…</p> : null}
        {tab === "town" ? (
          <TownTab bag={bag} nearest={nearest} onBag={onBag} only={town?.view as TownView | undefined} />
        ) : tab === "station" ? (
          <StationTab onBag={onBag} only={town?.view as StationView_ | undefined} onlySub={town?.panelSub} />
        ) : tab === "money" ? (
          <MoneyPanel bag={bag} onBag={onBag} only={town?.view as MoneyView | undefined} onlySub={town?.panelSub} />
        ) : tab === "craft" ? (
          <section className="mt-4">
            <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Workshop</h3>
            <p className="mt-1 text-sm text-muted">Things you build take time. Start them, keep hunting, and they're ready when you come back.</p>
            {craftNote ? <p className="mt-2 rounded-xl bg-elevated px-3 py-2 text-sm">{craftNote}</p> : null}
            <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
              <CraftRow
                glyph="trail-cam-rig"
                emoji="📹"
                name="Trail cam"
                what="Leave it out around town: it lets you know when something walks past."
                where={`At a hardware store · ${Math.round(buildTime(BUILD_MS) / 60_000)} min · as many as you like`}
                have={cams?.ready ?? 0}
                building={(cams?.builds ?? []).map((b) => minsLeft(b.at, BUILD_MS))}
                action={hardware ? { label: "Build", run: () => onBuildCam(hardware) } : null}
              />
              <CraftRow
                glyph="lens"
                emoji="🔍"
                name="Clear lens"
                what="Fitted on your next catch photo: a much better shot at a clear picture."
                where={`At a hardware store · ${Math.round(buildTime(LENS_BUILD_MS) / 60_000)} min · carry ${lensCap(level)}`}
                have={gadgets?.lens.ready ?? 0}
                building={(gadgets?.lens.builds ?? []).map((at) => minsLeft(at, LENS_BUILD_MS))}
                action={hardware ? { label: "Build", run: () => void buildLens(hardware).then((err) => setCraftNote(err ?? `Grinding a clear lens: ready in ${Math.round(buildTime(LENS_BUILD_MS) / 60_000)} minutes.`)) } : null}
              />
              <CraftRow
                glyph="radar"
                emoji="📡"
                name="Cryptid radar"
                what={`Switched on, it lasts ${radarHours(level)} hours: driving under ${RADAR_MAX_MPH} mph, your phone tells you to slow down when something's out near the road. Needs location tracking on.`}
                where={`Anywhere · ${Math.round(buildTime(RADAR_BUILD_MS) / 60_000)} min · no materials · carry ${RADAR_CAP}`}
                have={gadgets?.radar.ready ?? 0}
                building={(gadgets?.radar.builds ?? []).map((at) => minsLeft(at, RADAR_BUILD_MS))}
                action={{ label: "Build", run: () => void buildRadar().then((err) => setCraftNote(err ?? `Wiring up a radar: ready in ${Math.round(buildTime(RADAR_BUILD_MS) / 60_000)} minutes.`)) }}
                extra={
                  (gadgets?.radar.onUntil ?? 0) > nowMs ? (
                    <p className="mt-1 text-xs font-semibold text-accent">On · {Math.ceil(((gadgets?.radar.onUntil ?? 0) - nowMs) / 3_600_000)} h left</p>
                  ) : (gadgets?.radar.ready ?? 0) > 0 ? (
                    <button type="button" onClick={() => void radarOn().then((err) => setCraftNote(err ?? `Radar on for ${radarHours(level)} hours. Drive safe: it'll tell you when to slow down.`))} className="mt-1.5 h-8 rounded-full border border-accent px-3 text-xs font-semibold text-accent">
                      Switch one on
                    </button>
                  ) : null
                }
              />
            </ul>
            {!hardware ? <p className="mt-2 text-xs text-muted">Trail cams and lenses are built at hardware and craft stores: stand at one to start.</p> : null}
          </section>
        ) : null}
        {tab === "bag" ? (
          <>
        <button type="button" onClick={() => setOwnedOpen(true)} className="mt-4 flex w-full items-center gap-3 rounded-card border border-line bg-surface px-3 py-3 text-left">
          <Glyph name="drop-box" emoji="" size={32} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">Everything I own</span>
            <span className="block text-xs text-muted">Money, gear, kit, food, pets, furniture, photos and more, in one place</span>
          </span>
          <span className="text-muted" aria-hidden>›</span>
        </button>
        <section className="mt-4">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Gear</h3>
          <p className="mt-1 text-sm text-muted">Most creatures can only be caught with the right gear, and a catch uses a piece up.</p>
          <ul className="mt-2 grid grid-cols-3 gap-2" aria-label="Your gear">
            {GEAR_KINDS.map((k) => {
              const n = bag?.gear[k] ?? 0;
              return (
                <li key={k} data-empty={!n} className="journal-slot relative flex flex-col items-center px-1.5 pt-2.5 pb-2 text-center" title={GEAR_WHERE[k]}>
                  <GearPlate kind={k} size={58} dim={!n} />
                  <span className="mt-1 line-clamp-1 font-serif text-[13px] leading-tight font-semibold">{GEAR_NAMES[k]}</span>
                  <span className="line-clamp-2 min-h-[26px] text-[12px] leading-[13px] text-muted">{GEAR_WHERE[k]}</span>
                  <span aria-label={`${n} in your bag`} className={"absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full border text-[13px] font-semibold tabular-nums " + (n ? "border-[#5f271e] bg-accent text-accent-ink" : "border-line bg-bg text-faint")}>
                    {n}
                  </span>
                </li>
              );
            })}
          </ul>
          {nearest ? (
            <p className="mt-2 text-sm text-muted">
              Nearest gear: {GEAR_NAMES[nearest.sup[1] as GearKind].toLowerCase()} at {nearest.sup[2] || "a spot"} ({distanceText(nearest.feet)}).
            </p>
          ) : null}
        </section>
        <section className="mt-6">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Pantry</h3>
          <p className="mt-1 text-sm text-muted">Places to eat hand out an ingredient and a local specialty, once a day each. Cook them into bait.</p>
          <ul className="mt-2 grid grid-cols-5 gap-1.5">
            {INGREDIENTS.map((k) => (
              <li key={k} data-empty={!have(k)} className="journal-slot flex flex-col items-center px-1 py-2 text-center" title={INGREDIENT_WHERE[k]}>
                <Glyph name={k} emoji={INGREDIENT_GLYPHS[k]} size={30} />
                <span className="mt-0.5 text-[12px] text-muted">{INGREDIENT_NAMES[k]}</span>
                <span className={"text-base font-semibold tabular-nums " + (have(k) ? "" : "text-faint")}>{have(k)}</span>
              </li>
            ))}
          </ul>
          {specials.length ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {specials.map(([name, n]) => (
                <li key={name} className="rounded-full bg-elevated px-2.5 py-1 text-xs">
                  {name} <span className="text-muted">×{n}</span>
                  {SPECIAL_FOR.get(name) ? <span className="text-muted"> · for {SPECIAL_FOR.get(name)!.toLowerCase()}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <section className="mt-6">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Bait</h3>
          <p className="mt-1 text-sm text-muted">
            Set it out at a hunt spot and something that eats it comes in about {Math.round(BAIT_ARRIVES_MS / 60_000)} minutes, then waits
            {` ${Math.round(BAIT_STAYS_MS / 3_600_000)}`} hours.
          </p>
          {out ? <p className="mt-2 rounded-xl bg-elevated px-3 py-2 text-sm">{out.food} is out at {out.spotName || HUNT_KIND_NAMES[out.spotKind]}. One bait out at a time.</p> : null}
          {!out && !spotName && baits.length ? <p className="mt-2 text-sm text-muted">Stand at a hunt spot (a trail, park, overlook, the water…) to set bait out.</p> : null}
          {baits.length ? (
            <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
              {baits.map(([food, n]) => {
                const states = BAIT_STATES.get(food);
                return (
                  <li key={food} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium">
                        {food} <span className="text-muted">×{n}</span>
                      </p>
                      <p className="truncate text-xs text-muted">{states ? `Draws something in ${states.join(", ")}` : "Draws something anywhere"}</p>
                    </div>
                    {!out && spotName ? (
                      <button type="button" onClick={() => onSet(food)} className="h-10 shrink-0 rounded-full bg-accent px-3.5 text-sm font-semibold text-accent-ink">
                        Set out here
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">No bait yet. Cook some from your pantry.</p>
          )}
        </section>
        <section className="mt-6">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Built</h3>
          <ul className="mt-2 grid grid-cols-3 gap-1.5 text-center">
            {(
              [
                ["trail-cam-rig", "📹", "Trail cams", cams?.ready ?? 0],
                ["lens", "🔍", "Clear lenses", gadgets?.lens.ready ?? 0],
                ["radar", "📡", (gadgets?.radar.onUntil ?? 0) > nowMs ? "Radar: on" : "Radars", gadgets?.radar.ready ?? 0],
              ] as const
            ).map(([g, e, label, n]) => (
              <li key={label} className="rounded-xl border border-line bg-surface px-1 py-2">
                <Glyph name={g} emoji={e} size={30} />
                <span className="block text-[12px] text-muted">{label}</span>
                <span className={"text-base font-semibold tabular-nums " + (n ? "" : "text-faint")}>{n}</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setTab("craft")} className="mt-2 text-sm font-medium text-accent">
            Open crafting
          </button>
        </section>
          </>
        ) : null}
        {tab === "craft" ? (
        <section className="mt-6">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Kitchen</h3>
          <p className="mt-1 text-sm text-muted">Cooking takes {Math.round(COOK_MS / 60_000)} minutes, one dish at a time. Plan ahead.</p>
          {bag?.cooking ? (
            <p className="mt-2 rounded-xl bg-elevated px-3 py-2 text-sm">
              <Glyph name="pot" emoji="🍳" size={20} /> {bag.cooking.food} is cooking · ready in {Math.max(1, Math.ceil((bag.cooking.readyAt - Date.now()) / 60_000))} min
            </p>
          ) : null}
          <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
            {recipes.map(({ food, r, ready, secret }) => (
              <li key={food} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium">
                    {food}
                    {secret ? <span className="ml-1.5 rounded-full bg-elevated px-1.5 py-0.5 align-middle text-[12px] font-semibold text-muted">🦶 secret recipe</span> : null}
                  </p>
                  <p className="text-xs text-muted">
                    {[
                      ...(r.special ? [`${r.special}${hasSpecial(r.special) ? "" : ` (from ${(BAIT_STATES.get(food) ?? []).join(", ") || "anywhere"})`}`] : []),
                      ...Object.entries(r.needs).map(([k, n]) => {
                        const short = have(k as Ingredient) < n!;
                        return `${n! > 1 ? `${n} ` : ""}${INGREDIENT_NAMES[k as Ingredient].toLowerCase()}${short ? ` (have ${have(k as Ingredient)})` : ""}`;
                      }),
                    ].join(" + ")}
                  </p>
                </div>
                {ready && !bag?.cooking ? (
                  <button type="button" onClick={() => onCook(food)} className="h-10 shrink-0 rounded-full bg-accent px-3.5 text-sm font-semibold text-accent-ink">
                    Cook
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setAllRecipes((v) => !v)} className="mt-2 text-sm font-medium text-accent">
            {allRecipes ? "Only what I have the specialty for" : `Show every recipe (${Object.keys(RECIPES).length})`}
          </button>
          <p className="mt-1 text-xs text-muted">Regional bait needs its local specialty: pick one up at a place to eat in that region.</p>
        </section>
        ) : null}
      </div>
      {ownedOpen ? (
        <EverythingOwned
          bag={bag}
          onGo={(to) => {
            setTab(to.tab);
            // Back (or the back swipe) from where it went: Everything I own again.
            ownedBack.current?.();
            const off = pushBack(() => {
              off();
              ownedBack.current = null;
              setOwnedOpen(true);
              return true;
            });
            ownedBack.current = off;
          }}
          onClose={() => setOwnedOpen(false)}
        />
      ) : null}
    </div>,
    document.body,
  );
}

function useStates() {
  const [mod, setMod] = useState<{ huntStateOf: ((lat: number, lon: number) => string | null) | null }>({ huntStateOf: null });
  useEffect(() => {
    import("@/lib/hunt-states").then((m) => setMod({ huntStateOf: m.huntStateOf })).catch(() => undefined);
  }, []);
  return mod;
}

async function countyName(lat: number, lon: number) {
  const [{ huntStateOf }, { loadCounties }, { countyContaining }] = await Promise.all([import("@/lib/hunt-states"), import("@/lib/atlas-model"), import("@/lib/counties")]);
  const state = huntStateOf(lat, lon);
  if (!state) return "";
  const rows = await loadCounties(state);
  return countyContaining(lat, lon, rows as never)?.name ?? "";
}

/** Hot, warm, cold in the journal's inks: dusty red, amber, a cold slate blue (all readable on cream). */
const WARMTH_INK: Record<string, string> = { Hot: "#8a3b2e", Warm: "#8f6414", Cold: "#3f6577" };

/** The icon for a supply place: what it hands out. */
function supplyGlyph(kind: Supply[1]) {
  if (kind === "plaster-kit") return "🔨";
  return isIngredient(kind) ? INGREDIENT_GLYPHS[kind] : GEAR_GLYPHS[kind as GearKind];
}

function warmth(feet: number) {
  if (feet < 400) return "Hot";
  if (feet < 1200) return "Warm";
  return "Cold";
}

function distanceText(feet: number) {
  return feet < 1000 ? `${Math.round(feet / 50) * 50} ft` : `${(feet / 5280).toFixed(1)} mi`;
}

/** The tracks drawn on the map for a spot: a wide area a little off it, and a tighter one once you're close. */
function trackMark(s: Parameters<typeof tracksArea>[0] & { feet: number }): HuntMark {
  const area = tracksArea(s);
  // Close enough for binoculars (FAR_FEET): fresh tracks, a tighter area.
  if (s.feet < FAR_FEET) {
    const lat = s.spot[3] + (area.lat - s.spot[3]) * 0.3;
    const lon = s.spot[4] + (area.lon - s.spot[4]) * 0.3;
    return { id: s.spot[0], kind: "fresh", lat, lon, feet: 260, to: { lat: s.spot[3], lon: s.spot[4] } };
  }
  return { id: s.spot[0], kind: "tracks", lat: area.lat, lon: area.lon, feet: area.feet, to: { lat: s.spot[3], lon: s.spot[4] } };
}

/**
 * How far to the tracks, with which way: always to the spot itself (somewhere in the area the map
 * draws), so walking toward it the count only goes down. It used to measure to the area's edge,
 * which read "0 ft" there and then jumped back up (stepping in, or when the wide area turned into the
 * tighter fresh one 800 ft out), and pointed at the area's middle, which could be past the spot.
 */
function tracksAway(fix: { lat: number; lon: number }, s: Parameters<typeof tracksArea>[0] & { feet: number }) {
  const m = trackMark(s);
  const inside = feetBetween(fix.lat, fix.lon, m.lat, m.lon) <= m.feet;
  return `${inside ? "in the tracks: " : ""}${spotDistanceText(s.feet)} ${bearing(fix, s.spot)}`;
}

const upFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function spotDistanceText(feet: number) {
  if (feet < 1000) return `${Math.max(SIGHT_FEET + 50, Math.ceil(feet / 50) * 50)} ft`;
  return distanceText(feet);
}

/** How the gear a catch uses (its brands; plain: 1) changes the chance of a clear photo. */
function gearClearFor(bag: HuntBag | null, kinds: GearKind[]) {
  if (!kinds.length) return 1;
  const q = kinds.map((k) => (bag?.using?.[k] ? (brandById.get(bag.using[k]!)?.quality ?? 1) : 1));
  return gearClearX(q.reduce((a, b) => a + b, 0) / q.length);
}

function bearing(from: { lat: number; lon: number }, spot: HuntSpot) {
  const dy = spot[3] - from.lat;
  const dx = (spot[4] - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(((deg + 360) % 360) / 45) % 8];
}

function sizeWord(c: Creature) {
  if (c.tier === "legendary") return "enormous";
  return c.body === "small" || c.body === "glow" ? "small" : "big";
}

function shortDate(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const TIER_NAMES = { common: "Common", regional: "Regional legend", legendary: "Legendary" } as const;

/** The card that comes up when you catch one. */
function SpecimenReveal({ specimen, onClose }: { specimen: Specimen; onClose: () => void }) {
  useBackClose(onClose);
  const photo = useHuntPhoto(specimen.id);
  const creature = creatureById.get(specimen.kind);
  if (!creature) return null;
  return createPortal(
    <div role="dialog" aria-label={creature.sacred ? `You encountered ${creature.name}` : `You caught a ${creature.name}`} className="journal hollow-paper fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-black/55" onClick={onClose}>
      {/* Scrolls when it's taller than the screen (a phone still on its side after the binoculars). */}
      <div className="flex min-h-full items-center justify-center p-6 short:py-3">
      <div className="w-full max-w-xs animate-[pop_0.35s_ease-out] rounded-[22px] border-4 bg-surface p-4 shadow-2xl" style={{ borderColor: creature.color }} onClick={(e) => e.stopPropagation()}>
        <p className="text-center text-xs font-semibold tracking-wide text-muted uppercase">{TIER_NAMES[creature.tier]}</p>
        {photo ? (
          <figure className="mt-2">
            <img src={photo.url} alt={`Your photo of the ${creature.name}`} className="mx-auto max-h-56 w-full rounded-xl object-cover short:max-h-36" />
            <figcaption className="mt-1.5 text-center text-xs text-muted">
              {photo.clear ? (
                <span className="font-semibold" style={{ color: creature.color }}>
                  A clear photo! Nobody will believe you anyway.
                </span>
              ) : (
                <>Blurry, like all the best evidence.</>
              )}
            </figcaption>
          </figure>
        ) : (
          <div className="mx-auto mt-2 grid size-40 place-items-center rounded-2xl" style={{ background: `${creature.color}22` }}>
            <CreatureArt creature={creature} size={140} albino={specimen.notable?.kind === "Albino"} />
          </div>
        )}
        <h2 className="mt-3 text-center font-serif text-2xl leading-tight">{specimen.notable ? `“${specimen.notable.nickname}”` : creature.name}</h2>
        {specimen.notable ? <p className="text-center text-sm font-medium" style={{ color: creature.color }}>{`${specimen.notable.kind} ${creature.name}`}</p> : null}
        {creature.sacred ? (
          // A traditional figure: met, not caught, and its story credited to its people.
          <p className="mt-2 text-center text-sm leading-snug text-muted">An encounter from {creature.tradition} tradition.</p>
        ) : (
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {[specimen.traits.size, specimen.traits.markings, specimen.traits.temperament].filter(Boolean).map((t) => (
              <span key={t} className="rounded-full bg-elevated px-2.5 py-1 text-xs font-medium">{t}</span>
            ))}
          </div>
        )}
        {specimen.found && creatureById.get(specimen.found) ? (
          <p className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-accent/15 px-3 py-2 text-center text-sm font-medium"><Glyph name={PART_GLYPH_NAME[creatureById.get(specimen.found)!.body]} emoji="🫙" size={26} /> You also found a {partName(creatureById.get(specimen.found)!)}! It's on your Shelf.</p>
        ) : null}
        <p className="mt-3 text-center text-sm text-muted">
          {specimen.spotName || HUNT_KIND_NAMES[specimen.spotKind]}
          {specimen.county ? ` · ${specimen.county}` : ""}
          {specimen.state ? `, ${specimen.state}` : ""}
          <br />
          {shortDate(specimen.caughtAt)}
        </p>
        {isPending(specimen.id) ? (
          <p className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-elevated px-3 py-2 text-center text-[13px] leading-snug">
            <CloudOff className="size-4 shrink-0" aria-hidden />
            No signal: it counts once it syncs, when you&rsquo;re back in service.
          </p>
        ) : null}
        <button type="button" onClick={onClose} className="mt-4 h-11 w-full rounded-full bg-accent text-[15px] font-semibold text-accent-ink">
          Into the field guide
        </button>
      </div>
      </div>
    </div>,
    document.body,
  );
}

/** Every creature, silhouettes until seen; tap one for its stack, range and legend. */
function FieldGuide({ specimens, clippings = [], onManual, onClose }: { specimens: Specimen[]; clippings?: Clipping[]; onManual?: () => void; onClose: () => void }) {
  const [open, setOpen] = useState<Creature | null>(null);
  const [reading, setReading] = useState<StrangeDay | null>(null);
  const kept = new Map(clippings.map((c) => [c.id, c]));
  const byKind = useMemo(() => {
    const map = new Map<string, Specimen[]>();
    for (const s of specimens) map.set(s.kind, [...(map.get(s.kind) ?? []), s]);
    for (const list of map.values()) list.sort((a, b) => specimenRank(b) - specimenRank(a));
    return map;
  }, [specimens]);
  // Search (names of ones you've seen, and states) and a region or state.
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [notYet, setNotYet] = useState(false);
  const [onlyCaught, setOnlyCaught] = useState(false);
  // Two ways in: every creature, or every photo you've taken of them.
  const [tab, setTab] = useState<"creatures" | "photos">("creatures");
  // Your catches, newest first (the recent strip, and the album).
  const newest = useMemo(() => [...specimens].filter((sp) => creatureById.has(sp.kind)).sort((a, b) => b.caughtAt - a.caughtAt), [specimens]);
  const [albumKind, setAlbumKind] = useState("");
  const album = albumKind ? newest.filter((sp) => sp.kind === albumKind) : newest;
  /** A photo open big, and the list you step through from it. */
  const [photoAt, setPhotoAt] = useState<{ list: Specimen[]; i: number } | null>(null);
  useBackClose(onClose, !open && !reading && !photoAt);
  const areaStates = area.startsWith("region:") ? new Set(REGIONS[area.slice(7)] ?? []) : area ? new Set([area]) : null;
  const q = query.trim().toLowerCase();
  const shows = (c: Creature) => {
    const where = c.states ?? (c.state ? [c.state] : null);
    if (areaStates && where && !where.some((st) => areaStates.has(st))) return false;
    if (notYet && byKind.has(c.id)) return false;
    if (onlyCaught && !byKind.has(c.id)) return false;
    if (!q) return true;
    if (byKind.has(c.id) && c.name.toLowerCase().includes(q)) return true;
    return (where ?? []).some((st) => st.toLowerCase() === q || (STATE_NAMES[st] ?? "").toLowerCase().includes(q));
  };
  const groups: [string, Creature[]][] = (
    [
      ["Legendary", SHOWN_CREATURES.filter((c) => c.tier === "legendary")],
      ["Regional legends", SHOWN_CREATURES.filter((c) => c.tier === "regional").sort((a, b) => (a.states?.[0] ?? "").localeCompare(b.states?.[0] ?? ""))],
      ["Everywhere", SHOWN_CREATURES.filter((c) => c.tier === "common")],
    ] as [string, Creature[]][]
  )
    .map(([title, list]) => [title, list.filter(shows)] as [string, Creature[]])
    .filter(([, list]) => list.length);
  const filtering = Boolean(q || area || notYet || onlyCaught);
  const seen = SHOWN_CREATURES.filter((c) => byKind.has(c.id)).length;
  return createPortal(
    <div role="dialog" aria-label="Field guide" className="journal hollow-paper journal-screen fixed inset-0 z-[65] flex flex-col bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl leading-tight">Field guide</h2>
          <p className="text-sm text-muted">{seen} of {SHOWN_CREATURES.length} seen · {specimens.length} {specimens.length === 1 ? "catch" : "catches"}</p>
        </div>
        {onManual ? (
          <button type="button" onClick={onManual} className="flex h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium">
            📖 Manual
          </button>
        ) : null}
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </div>
      <div className="flex gap-1 border-b border-line px-4 pt-2 pb-2" role="tablist" aria-label="Field guide">
        {(
          [
            ["creatures", "Creatures", `${seen} seen`],
            ["photos", "Your photos", `${newest.length}`],
          ] as const
        ).map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={"guide-tab flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-[14px] font-semibold" + (tab === id ? " guide-tab-on" : "")}>
            {label}
            <span className="rounded-full px-1.5 text-[11.5px] leading-[18px] font-semibold tabular-nums" style={{ background: tab === id ? "rgba(255,255,255,.22)" : "rgba(42,38,32,.08)" }}>
              {n}
            </span>
          </button>
        ))}
      </div>
      {tab === "photos" ? (
        <GuideAlbum newest={newest} album={album} kind={albumKind} onKind={setAlbumKind} onOpen={(i) => setPhotoAt({ list: album, i })} onMap={onClose} />
      ) : (
      <>
      <div className="flex flex-wrap gap-2 border-b border-line px-4 py-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names or states"
          aria-label="Search the field guide"
          className="h-10 w-full rounded-full border border-line bg-surface px-4 text-sm"
        />
        <Picker
          label="Region or state"
          placeholder="All of the US"
          value={area}
          onChange={setArea}
          options={[
            { value: "", label: "All of the US" },
            ...Object.keys(REGIONS).map((r) => ({ value: `region:${r}`, label: r, group: "Regions" })),
            ...Object.entries(STATE_NAMES)
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([abbr, name]) => ({ value: abbr, label: name, group: "States" })),
          ]}
          className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-3 text-sm"
        />
        <button type="button" aria-pressed={onlyCaught} onClick={() => (setOnlyCaught((v) => !v), setNotYet(false))} className="journal-tab h-9 shrink-0 px-3 text-xs font-medium">
          Caught
        </button>
        <button type="button" aria-pressed={notYet} onClick={() => (setNotYet((v) => !v), setOnlyCaught(false))} className="journal-tab h-9 shrink-0 px-3 text-xs font-medium">
          Not caught yet
        </button>
        {filtering ? (
          <button type="button" onClick={() => (setQuery(""), setArea(""), setNotYet(false), setOnlyCaught(false))} className="h-8 px-2 text-xs font-medium text-accent">
            Clear
          </button>
        ) : null}
      </div>
      <div className="flex-1 overflow-x-hidden overflow-y-auto px-4 pb-10">
        {filtering && !groups.length ? <p className="mt-6 text-center text-sm text-muted">Nothing matches. Unknown creatures only show their name once you've caught one.</p> : null}
        {!specimens.length && !filtering ? (
          <div className="journal-note mt-3 flex items-center gap-3 p-3" aria-label="Nothing caught yet">
            <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
              <b className="font-serif text-[16px]">Nothing caught yet.</b> Follow the tracks on the map until you&rsquo;re close, then catch it with your trail cam. Each one gets its page here.
            </p>
            <button type="button" onClick={onClose} className="journal-button h-11 shrink-0 px-4 text-[13.5px] font-semibold">
              To the map
            </button>
          </div>
        ) : null}
        {newest.length && !filtering ? (
          <section className="mt-3" aria-label="Recent catches">
            <div className="flex items-baseline gap-2">
              <h3 className="font-serif text-[17px] font-semibold">Recent catches</h3>
              <button type="button" onClick={() => setTab("photos")} className="ml-auto h-8 text-[13px] font-semibold text-accent">
                All your photos
              </button>
            </div>
            <ul className="-mx-4 mt-1.5 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
              {newest.slice(0, 12).map((sp, i) => (
                <li key={sp.id} className="snap-start">
                  <RecentCatch specimen={sp} creature={creatureById.get(sp.kind)!} onOpen={() => setPhotoAt({ list: newest.slice(0, 12), i })} onPage={() => setOpen(creatureById.get(sp.kind)!)} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {areaStates ? <p className="mt-3 text-xs text-muted">Creatures from &ldquo;Everywhere&rdquo; turn up in every state.</p> : null}
        {groups.map(([title, list]) => (
          <section key={title} className="mt-4">
            <h3 className="flex items-center gap-2 font-serif text-[17px] font-semibold">
              {title}
              <span aria-hidden className="h-px flex-1 bg-line" />
            </h3>
            <ul className="mt-2 grid grid-cols-3 gap-2">
              {list.map((c) => {
                const have = byKind.get(c.id);
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => setOpen(c)} aria-label={have ? c.name : `Unknown creature${c.states ? ` (${c.states.join(", ")})` : ""}`} data-empty={!have} className={"relative flex w-full flex-col items-center p-2 " + (have ? "journal-note" : "journal-slot")}>
                      {have ? (
                        <span aria-hidden className="font-hand absolute top-1 right-1 -rotate-12 rounded-sm border border-[#8a3b2e] px-1 text-[12px] leading-4 text-[#8a3b2e]">
                          caught{have.length > 1 ? ` ×${have.length}` : ""}
                        </span>
                      ) : null}
                      <CreatureArt creature={c} size={64} hidden={!have} />
                      <span className={"mt-1 line-clamp-2 min-h-8 text-center leading-4 " + (have ? "font-serif text-[13px] font-semibold" : "text-xs text-faint")}>{have ? c.name : "???"}</span>
                      <span className="text-[12px] text-faint">{have ? (c.states ? c.states.join(", ") : c.tier === "legendary" ? "One spot" : "Anywhere") : c.states ? c.states.join(", ") : c.tier === "legendary" ? "One spot" : "Anywhere"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {filtering ? null : (
        <section className="mt-6">
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
            Clippings · {kept.size} of {STRANGE_DAYS.length}
          </h3>
          <p className="mt-0.5 text-xs text-faint">Strange things happen anywhere, now and then, and more often on their anniversaries.</p>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {STRANGE_DAYS.map((e) => {
              const have = kept.get(e.id);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    disabled={!have}
                    onClick={() => setReading(e)}
                    aria-label={have ? e.title : "Unknown clipping"}
                    className="flex h-full min-h-20 w-full flex-col items-start gap-1 rounded-lg p-2.5 text-left disabled:opacity-100"
                    style={have ? { background: PAPER, color: INK } : { border: "1px dashed var(--color-line, #8a857a)" }}
                  >
                    <span className="text-lg leading-none" aria-hidden>
                      {have ? <Glyph name={strangeGlyph(e.id)} emoji={e.glyph} size={30} paper /> : <Glyph name="newspaper" emoji="📰" size={26} className="opacity-40" />}
                    </span>
                    <span className={"font-serif text-sm leading-tight " + (have ? "font-semibold" : "text-faint")}>{have ? e.title : "???"}</span>
                    <span className={"text-[12px] " + (have ? "opacity-70" : "text-faint")}>{have ? `${e.place}${have.count > 1 ? ` · ×${have.count}` : ""}` : e.month ? "Has a day of its own" : "Any day"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        )}
      </div>
      </>
      )}
      {reading ? <ClippingCard event={reading} count={kept.get(reading.id)?.count ?? 1} onClose={() => setReading(null)} /> : null}
      {open ? <CreaturePage creature={open} specimens={byKind.get(open.id) ?? []} onClose={() => setOpen(null)} /> : null}
      {photoAt && photoAt.list[photoAt.i] ? (
        <CatchPhotoViewer
          specimen={photoAt.list[photoAt.i]!}
          creature={creatureById.get(photoAt.list[photoAt.i]!.kind)!}
          at={photoAt.i}
          count={photoAt.list.length}
          onStep={(d) => setPhotoAt((v) => (v ? { ...v, i: (v.i + d + v.list.length) % v.list.length } : v))}
          onClose={() => setPhotoAt(null)}
        />
      ) : null}
    </div>,
    document.body,
  );
}

/** "Just now", "3h ago", "Yesterday", then the date. */
function whenAgo(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (m < 2) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  if (h < 48) return "Yesterday";
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A catch's picture for a card: its photo, or its drawing on its colour if there's no photo (or it sold). */
function CatchPicture({ specimen, creature, className = "" }: { specimen: Specimen; creature: Creature; className?: string }) {
  const photo = useHuntPhoto(specimen.id);
  const albino = specimen.notable?.kind === "Albino";
  return (
    <span className={"relative block overflow-hidden " + className} style={{ background: `${creature.color}2a` }}>
      {photo && !photo.sold ? (
        <img src={photo.url} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          <CreatureArt creature={creature} size={72} albino={albino} />
        </span>
      )}
      {photo?.slab ? (
        <span className="absolute top-1.5 right-1.5 rounded-full bg-[#b3261e] px-1.5 text-[10px] leading-4 font-bold text-white">{photo.slab.grade}</span>
      ) : photo?.clear && !photo.sold ? (
        <span className="absolute top-1.5 right-1.5 rounded-full bg-accent px-1.5 text-[10px] leading-4 font-bold text-accent-ink">CLEAR</span>
      ) : photo?.sold ? (
        <span className="absolute top-1.5 right-1.5 rounded-full bg-ink px-1.5 text-[10px] leading-4 font-bold text-bg">SOLD</span>
      ) : !photo ? (
        <span className="absolute top-1.5 right-1.5 rounded-full bg-black/45 px-1.5 text-[10px] leading-4 font-semibold text-white">No photo</span>
      ) : null}
    </span>
  );
}

/** One of your latest catches, as a little print: the picture, what it was, when and where. */
function RecentCatch({ specimen, creature, onOpen, onPage }: { specimen: Specimen; creature: Creature; onOpen: () => void; onPage: () => void }) {
  return (
    <div className="guide-print w-[132px] p-1.5">
      <button type="button" onClick={onOpen} aria-label={`${creature.name}, ${whenAgo(specimen.caughtAt)}: see the photo`} className="block w-full">
        <CatchPicture specimen={specimen} creature={creature} className="aspect-[4/5] w-full rounded-[10px]" />
      </button>
      <button type="button" onClick={onPage} aria-label={`${creature.name}: its page`} className="block w-full px-0.5 pt-1.5 pb-0.5 text-left">
        <span className="block truncate font-serif text-[14px] leading-tight font-semibold">{creature.name}</span>
        <span className="block truncate text-[11.5px] text-muted">
          {whenAgo(specimen.caughtAt)}
          {specimen.state ? ` · ${specimen.county ? `${specimen.county}, ` : ""}${specimen.state}` : ""}
        </span>
      </button>
    </div>
  );
}

/** Every photo you've taken, newest first, by creature if you like; tap one to see it big. */
function GuideAlbum({ newest, album, kind, onKind, onOpen, onMap }: { newest: Specimen[]; album: Specimen[]; kind: string; onKind: (k: string) => void; onOpen: (i: number) => void; onMap: () => void }) {
  const kinds = [...new Set(newest.map((sp) => sp.kind))].map((k) => creatureById.get(k)!).filter(Boolean);
  // By month, so a long album reads like a journal.
  const months: { label: string; items: { sp: Specimen; i: number }[] }[] = [];
  album.forEach((sp, i) => {
    const label = new Date(sp.caughtAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const last = months[months.length - 1];
    if (last?.label === label) last.items.push({ sp, i });
    else months.push({ label, items: [{ sp, i }] });
  });
  if (!newest.length)
    return (
      <div className="flex-1 overflow-y-auto px-4">
        <div className="journal-note mt-4 flex items-center gap-3 p-3">
          <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
            <b className="font-serif text-[16px]">No photos yet.</b> Every catch you make lands here, newest first.
          </p>
          <button type="button" onClick={onMap} className="journal-button h-11 shrink-0 px-4 text-[13.5px] font-semibold">
            To the map
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex-1 overflow-x-hidden overflow-y-auto pb-10">
      {kinds.length > 1 ? (
        <div className="flex gap-1.5 overflow-x-auto px-4 py-2.5 [scrollbar-width:none]" role="group" aria-label="Which creature">
          {[{ id: "", name: "All" }, ...kinds].map((c) => (
            <button key={c.id} type="button" aria-pressed={kind === c.id} onClick={() => onKind(c.id)} className={"guide-chip flex h-9 shrink-0 items-center gap-1.5 rounded-full pr-3 text-[13px] font-medium " + (c.id ? "pl-1" : "pl-3") + (kind === c.id ? " guide-chip-on" : "")}>
              {"color" in c ? (
                <span className="grid size-7 place-items-center overflow-hidden rounded-full" style={{ background: `${c.color}30` }}>
                  <CreatureArt creature={c as Creature} size={26} />
                </span>
              ) : null}
              {c.name}
            </button>
          ))}
        </div>
      ) : null}
      {months.map((m) => (
        <section key={m.label} className="px-4 pt-2">
          <h3 className="flex items-baseline gap-2 font-serif text-[16px] font-semibold">
            {m.label}
            <span className="text-[12px] font-normal text-muted">
              {m.items.length} {m.items.length === 1 ? "catch" : "catches"}
            </span>
          </h3>
          <ul className="mt-1.5 grid grid-cols-3 gap-1.5">
            {m.items.map(({ sp, i }) => {
              const c = creatureById.get(sp.kind)!;
              return (
                <li key={sp.id}>
                  <button type="button" onClick={() => onOpen(i)} aria-label={`${c.name}, ${whenAgo(sp.caughtAt)}`} className="relative block w-full">
                    <CatchPicture specimen={sp} creature={c} className="aspect-square w-full rounded-[10px]" />
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate rounded-b-[10px] bg-gradient-to-t from-black/65 to-transparent px-1.5 pt-4 pb-1 text-left text-[11px] font-semibold text-white">
                      {c.name}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Regions of the country, for the field guide's filter. */
const REGIONS: Record<string, string[]> = {
  Northeast: ["CT", "ME", "MA", "NH", "RI", "VT", "NJ", "NY", "PA"],
  Southeast: ["DE", "MD", "DC", "VA", "WV", "NC", "SC", "GA", "FL", "KY", "TN", "AL", "MS", "AR", "LA"],
  Midwest: ["OH", "IN", "IL", "MI", "WI", "MN", "IA", "MO", "ND", "SD", "NE", "KS"],
  Southwest: ["TX", "OK", "NM", "AZ"],
  West: ["CO", "WY", "MT", "ID", "UT", "NV", "CA", "OR", "WA", "AK", "HI"],
};

type UsMap = { w: number; h: number; paths: Record<string, string>; centers: Record<string, [number, number]> };
let usMapJob: Promise<UsMap | null> | null = null;
/** The small US map, built into the app (scripts/gen-us-map.py): no download, works offline. */
function useUsMap() {
  const [map, setMap] = useState<UsMap | null>(null);
  useEffect(() => {
    usMapJob ??= import("@/lib/hunt-usmap.json")
      .then((m) => (m.default ?? m) as unknown as UsMap)
      .catch(() => null);
    let live = true;
    void usMapJob.then((m) => {
      if (live) setMap(m);
    });
    return () => {
      live = false;
    };
  }, []);
  return map;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** [12, 1, 2] → "Dec–Feb"; [10] → "Oct". */
function monthSpan(months: number[]) {
  if (!months.length) return "";
  // Start where the run begins (after a gap), so Dec–Feb reads across the new year.
  const set = new Set(months);
  const start = months.find((m) => !set.has(m === 1 ? 12 : m - 1)) ?? months[0]!;
  let end = start;
  while (set.has(end === 12 ? 1 : end + 1) && (end === 12 ? 1 : end + 1) !== start) end = end === 12 ? 1 : end + 1;
  return start === end ? MONTHS[start - 1]! : `${MONTHS[start - 1]}–${MONTHS[end - 1]}`;
}

/** Where a regional creature lives and where it travels, by month: home shaded, arrows out to each stop. */
function MigrationMap({ creature }: { creature: Creature }) {
  const map = useUsMap();
  const home = creature.states ?? [];
  const legs: MigrationLeg[] = (MIGRATION[creature.id] ?? []).filter((l) => l.months.length && l.states.length);
  const note = MIGRATION[creature.id]?.find((l) => !l.months.length)?.note;
  if (!home.length) return null;
  const month = new Date().getUTCMonth() + 1;
  const nowLeg = legs.find((l) => l.months.includes(month));
  const mid = (states: string[]) => {
    const pts = states.map((s) => map?.centers[s]).filter((p): p is [number, number] => Boolean(p));
    if (!pts.length) return null;
    return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] as [number, number];
  };
  const from = map ? mid(home) : null;
  // A route that goes stop to stop (Route 66): arrows chain from one stop to the next.
  const chain = legs.length > 2;
  const arrows = map
    ? legs
        .map((leg, i) => {
          const start = chain && i > 0 ? mid(legs[i - 1]!.states) : from;
          const end = mid(leg.states);
          return start && end ? { leg, start, end } : null;
        })
        .filter(Boolean)
    : [];
  const color = creature.color;
  return (
    <section className="mt-5" aria-label="Where it travels">
      <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Where it travels</h3>
      <div className="mt-2 overflow-hidden rounded-card border border-line" style={{ background: PAPER }}>
        {map ? (
          <svg viewBox={`80 20 ${map.w - 100} ${map.h - 20}`} className="block h-auto w-full" role="img" aria-label={`Map: home in ${home.join(", ")}${legs.length ? `; travels to ${legs.map((l) => l.states.join(", ")).join("; ")}` : ""}`}>
            <defs>
              <marker id={`arrow-${creature.id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M0,0L10,5L0,10z" fill={INK} />
              </marker>
            </defs>
            {Object.entries(map.paths).map(([st, d]) => {
              const isHome = home.includes(st);
              const away = legs.some((l) => l.states.includes(st));
              const via = !away && legs.some((l) => l.via?.includes(st));
              const here = (nowLeg ? nowLeg.states : home).includes(st);
              return (
                <path
                  key={st}
                  d={d}
                  fill={isHome ? color : away ? `${color}55` : via ? `${color}22` : "#e9dfc8"}
                  fillOpacity={isHome ? 0.85 : 1}
                  stroke={here ? INK : "#b5a685"}
                  strokeWidth={here ? 2.2 : 0.8}
                />
              );
            })}
            {arrows.map((a, i) => {
              const { start, end, leg } = a!;
              const dx = end[0] - start[0];
              const dy = end[1] - start[1];
              const len = Math.hypot(dx, dy) || 1;
              // A gentle curve, bending to one side.
              const cx = (start[0] + end[0]) / 2 - (dy / len) * Math.min(60, len * 0.25);
              const cy = (start[1] + end[1]) / 2 + (dx / len) * Math.min(60, len * 0.25);
              return (
                <g key={i}>
                  <path d={`M${start[0]},${start[1]}Q${cx},${cy} ${end[0]},${end[1]}`} fill="none" stroke={INK} strokeWidth={3} strokeDasharray="7 5" markerEnd={`url(#arrow-${creature.id})`} />
                  <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" fontSize={32} fontWeight={700} fill={INK} stroke={PAPER} strokeWidth={8} paintOrder="stroke">
                    {monthSpan(leg.months)}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : (
          <div className="grid h-40 place-items-center text-sm" style={{ color: INK }}>
            Unfolding the map…
          </div>
        )}
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        <li>
          <span className="inline-block size-3 rounded-sm align-middle" style={{ background: color }} aria-hidden /> <span className="font-medium">Home</span>
          {legs.length ? ` · the rest of the year` : " · all year"}: {home.map((st) => STATE_NAMES[st] ?? st).join(", ")}
        </li>
        {legs.map((leg, i) => (
          <li key={i}>
            <span className="inline-block size-3 rounded-sm align-middle" style={{ background: `${color}55` }} aria-hidden /> <span className="font-medium">{monthSpan(leg.months)}</span>:{" "}
            {leg.states.map((st) => STATE_NAMES[st] ?? st).join(", ")}
            {leg.note ? <span className="text-muted"> · {leg.note}</span> : null}
            {leg.via?.length ? (
              <span className="block text-xs text-muted">
                <span className="inline-block size-2.5 rounded-sm align-middle" style={{ background: `${color}22`, outline: `1px solid ${color}55` }} aria-hidden /> Passing through
                (now and then): {leg.via.map((st) => STATE_NAMES[st] ?? st).join(", ")}
              </span>
            ) : null}
          </li>
        ))}
        {note ? <li className="text-muted">{note}</li> : null}
        <li className="text-muted">Now and then it strays over into a state next door, wherever it is.</li>
        <li className="text-muted">Right now: {(nowLeg ? nowLeg.states : home).map((st) => STATE_NAMES[st] ?? st).join(", ")}.</li>
      </ul>
    </section>
  );
}

function CreaturePage({ creature, specimens, onClose }: { creature: Creature; specimens: Specimen[]; onClose: () => void }) {
  const [viewing, setViewing] = useState<number | null>(null);
  useBackClose(onClose, viewing === null);
  const seen = specimens.length > 0;
  const states = [...new Set(specimens.map((s) => s.state).filter(Boolean))];
  const counties = [...new Set(specimens.filter((s) => s.county).map((s) => `${s.county}, ${s.state}`))];
  return (
    <div role="dialog" aria-label={seen ? creature.name : "Unknown creature"} className="journal hollow-paper fixed inset-0 z-[66] flex flex-col journal-screen bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate font-serif text-2xl leading-tight">{seen ? creature.name : "???"}</h2>
        <button type="button" aria-label="Back" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </div>
      <div className="flex-1 overflow-x-hidden overflow-y-auto px-4 pb-10">
        <div className="mx-auto mt-4 grid size-44 place-items-center rounded-2xl" style={{ background: seen ? `${creature.color}22` : undefined }}>
          <CreatureArt creature={creature} size={150} hidden={!seen} />
        </div>
        <p className="mt-2 text-center text-sm font-medium text-muted">{TIER_NAMES[creature.tier]}</p>
        {seen ? (
          <section className="mt-4" aria-label={creature.sacred ? "Your encounters" : "Your photos"}>
            <h3 className="flex items-baseline gap-2 font-serif text-[16px] font-semibold">
              {creature.sacred ? "Your encounters" : "Your photos"}
              <span className="text-[12px] font-normal text-muted">{specimens.length}</span>
            </h3>
            <ul className="-mx-4 mt-1.5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {[...specimens.map((sp, i) => ({ sp, i }))]
                .sort((a, b) => b.sp.caughtAt - a.sp.caughtAt)
                .map(({ sp, i }) => (
                  <li key={sp.id} className="shrink-0">
                    <button type="button" onClick={() => setViewing(i)} aria-label={`Your ${creature.name}, ${shortDate(sp.caughtAt)}`} className="guide-print block w-[112px] p-1 text-left">
                      <CatchPicture specimen={sp} creature={creature} className="aspect-square w-full rounded-[9px]" />
                      <span className="block truncate px-0.5 pt-1 text-[11.5px] text-muted">{whenAgo(sp.caughtAt)}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted">Where</dt>
          <dd>
            {creature.tier === "legendary"
              ? [creature.home, creature.state ? STATE_NAMES[creature.state] ?? creature.state : ""].filter(Boolean).join(", ") || "One real spot"
              : creature.states
                ? creature.states.map((s) => STATE_NAMES[s] ?? s).join(", ")
                : "Anywhere"}
          </dd>
          <dt className="text-muted">Habitat</dt>
          <dd>{creature.tier === "legendary" ? "Its home turf" : creature.habitats.map((h) => HUNT_KIND_NAMES[h]).join(", ")}</dd>
          <dt className="text-muted">When</dt>
          <dd>{[WHEN_NAMES[creature.when], ...(creature.weather ?? []).map((w) => w[0]!.toUpperCase() + w.slice(1))].join(" · ")}</dd>
          <dt className="text-muted">Gear</dt>
          <dd className="flex flex-wrap items-center gap-x-2">
            {gearFor(creature).length
              ? gearFor(creature).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1">
                    <Glyph name={k} emoji={GEAR_GLYPHS[k]} size={22} /> {GEAR_NAMES[k]}
                  </span>
                ))
              : "None needed"}
          </dd>
          {seen && creature.first ? (
            <>
              <dt className="text-muted">First told</dt>
              <dd>{creature.first}</dd>
            </>
          ) : null}
        </dl>
        {creature.bait && !creature.sacred ? <BaitTip food={creature.bait} /> : null}
        {creature.tier === "regional" && !creature.sacred ? <MigrationMap creature={creature} /> : null}
        {creature.sacred ? <p className="mt-3 text-xs text-muted">From {creature.tradition} tradition. Told here with respect; it can't be traded or released.</p> : null}
        {seen && !creature.sacred ? <CaseFile creature={creature} specimens={specimens} /> : null}
        {seen ? (
          <p className="mt-4 text-[15px] leading-relaxed">{creature.legend}</p>
        ) : (
          <p className="mt-4 text-sm text-muted">{creature.sacred ? "Encounter it to read its story." : "Catch one to read its legend."}</p>
        )}
        {seen ? (
          <>
            <h3 className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">Range · {states.length} {states.length === 1 ? "state" : "states"}, {counties.length} {counties.length === 1 ? "county" : "counties"}</h3>
            <p className="mt-1 text-sm">{counties.join(" · ") || states.join(", ")}</p>
            <h3 className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">{creature.sacred ? "Your encounters" : "Your catches"} · {specimens.length}</h3>
            <ul className="mt-2 grid gap-1.5">
              {specimens.map((s, i) => (
                <li key={s.id} className={"flex items-center gap-3 rounded-xl border p-2 " + (i === 0 ? "border-accent bg-accent/5" : "border-line")}>
                  <SpecimenThumb specimen={s} creature={creature} onOpen={() => setViewing(i)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {creature.sacred ? "Encounter" : s.notable ? `“${s.notable.nickname}” · ${s.notable.kind}` : [s.traits.size, s.traits.markings, s.traits.temperament].filter(Boolean).join(" · ")}
                    </p>
                    <p className="truncate text-xs text-faint">{(s.spotName || HUNT_KIND_NAMES[s.spotKind]) + (s.county ? ` · ${s.county}` : "") + (s.state ? `, ${s.state}` : "")} · {shortDate(s.caughtAt)}</p>
                  </div>
                  {i === 0 ? <span className="text-[12px] font-semibold text-accent">Best</span> : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      {viewing !== null && specimens[viewing] ? (
        <CatchPhotoViewer
          specimen={specimens[viewing]}
          creature={creature}
          at={viewing}
          count={specimens.length}
          onStep={(d) => setViewing((v) => (v === null ? v : (v + d + specimens.length) % specimens.length))}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </div>
  );
}

/** A specimen's photo (with a mark for a clear one; tap to see it big), or its drawing if it was caught before the camera. */
function SpecimenThumb({ specimen, creature, onOpen }: { specimen: Specimen; creature: Creature; onOpen?: () => void }) {
  const photo = useHuntPhoto(specimen.id);
  if (photo?.sold)
    return (
      <button type="button" aria-label="Photo sold" onClick={onOpen} className="relative shrink-0">
        <CreatureArt creature={creature} size={36} albino={specimen.notable?.kind === "Albino"} />
        <span className="absolute -right-1 -bottom-1 rounded-full bg-ink px-1 text-[9px] font-bold text-bg">SOLD</span>
      </button>
    );
  if (!photo) return <CreatureArt creature={creature} size={36} albino={specimen.notable?.kind === "Albino"} />;
  return (
    <button type="button" aria-label="See the photo" onClick={onOpen} className="relative shrink-0">
      <img src={photo.url} alt={photo.clear ? "Clear photo" : "Blurry photo"} className="size-12 rounded-lg object-cover" />
      {photo.slab ? (
        <span className="absolute -right-1 -bottom-1 rounded-full bg-[#b3261e] px-1 text-[9px] font-bold text-white">{photo.slab.grade}</span>
      ) : photo.clear ? (
        <span className="absolute -right-1 -bottom-1 rounded-full bg-accent px-1 text-[9px] font-bold text-accent-ink">
          CLEAR
        </span>
      ) : null}
    </button>
  );
}

/** A catch's photo, big: what it was, where and when; step through your catches; share or save it. */
function CatchPhotoViewer({ specimen, creature, at, count, onStep, onClose }: { specimen: Specimen; creature: Creature; at: number; count: number; onStep: (d: number) => void; onClose: () => void }) {
  useBackClose(onClose);
  const photo = useHuntPhoto(specimen.id);
  const [note, setNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const slabLook = useWallet((s) => s.wallet?.slabLook ?? "red");
  const swipe = useRef<number | null>(null);
  const what = creature.sacred ? "Encounter" : specimen.notable ? `“${specimen.notable.nickname}” · ${specimen.notable.kind}` : [specimen.traits.size, specimen.traits.markings, specimen.traits.temperament].filter(Boolean).join(" · ");
  const where = (specimen.spotName || HUNT_KIND_NAMES[specimen.spotKind]) + (specimen.county ? ` · ${specimen.county}` : "") + (specimen.state ? `, ${specimen.state}` : "");
  return createPortal(
    <div
      role="dialog"
      aria-label={`${creature.name} photo`}
      className="fixed inset-0 z-[80] flex flex-col bg-black text-white"
      onTouchStart={(e) => (swipe.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const x0 = swipe.current;
        const x1 = e.changedTouches[0]?.clientX;
        swipe.current = null;
        if (x0 == null || x1 == null || count < 2 || Math.abs(x1 - x0) < 60) return;
        onStep(x1 < x0 ? 1 : -1);
      }}
    >
      <div className="safe-top flex items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 truncate text-sm text-white/70">{count > 1 ? `${at + 1} of ${count}` : ""}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back on-dark">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-3">
        {photo?.sold ? (
          <div className="grid place-items-center gap-3 text-center text-white/70">
            <CreatureArt creature={creature} size={120} albino={specimen.notable?.kind === "Albino"} />
            <div className="relative">
              <Glyph name="sold-stamp" size={88} />
              <p className="absolute -right-10 bottom-0 rounded-md border-2 border-white/70 px-3 py-1 font-mono text-lg font-bold tracking-widest text-white/90 -rotate-6">SOLD</p>
            </div>
            <p className="text-sm">
              Photo sold to {photo.sold.to} for {money(photo.sold.amount)} · {shortDate(photo.sold.at)}
            </p>
          </div>
        ) : photo?.slab ? (
          <div className="flex max-h-full max-w-full flex-col rounded-xl border-4 border-white/80 bg-white/10 p-2 shadow-2xl">
            <div className="mb-2 flex items-center justify-between gap-3 rounded-md px-3 py-1.5 font-mono" style={slabStyle(slabLook)}>
              <span className="truncate text-xs">{creature.name.toUpperCase()} · {new Date(specimen.caughtAt).getFullYear()}</span>
              <span className="shrink-0 text-sm font-bold">{photo.slab.label.replace(/^CAB /, "")}</span>
            </div>
            <img src={photo.url} alt={`Graded photo of ${creature.name}: ${photo.slab.label}`} className="min-h-0 max-w-full flex-1 rounded object-contain" />
          </div>
        ) : photo ? (
          <img src={photo.url} alt={photo.clear ? `Clear photo of ${creature.name}` : `Blurry photo of ${creature.name}`} className="max-h-full max-w-full rounded-lg object-contain" />
        ) : (
          <div className="grid place-items-center gap-3 text-center text-white/70">
            <CreatureArt creature={creature} size={120} albino={specimen.notable?.kind === "Albino"} />
            <p className="text-sm">No photo: caught before the camera.</p>
          </div>
        )}
        {count > 1 ? (
          <>
            <button type="button" aria-label="Previous catch" onClick={() => onStep(-1)} className="absolute top-1/2 left-1 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl">
              ‹
            </button>
            <button type="button" aria-label="Next catch" onClick={() => onStep(1)} className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl">
              ›
            </button>
          </>
        ) : null}
      </div>
      <div className="px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+20px)] text-center">
        <p className="font-serif text-2xl">
          {creature.name}
          {photo?.clear ? <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-[12px] font-bold text-accent-ink">CLEAR</span> : null}
        </p>
        {what ? <p className="mt-1 text-sm text-white/80">{what}</p> : null}
        <p className="mt-1 text-xs text-white/60">
          {where} · {shortDate(specimen.caughtAt)}
        </p>
        {photo && !photo.sold ? (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNote(null);
              void import("@/lib/share-file")
                .then(({ sharePhoto }) => sharePhoto(`${creature.name} ${shortDate(specimen.caughtAt)}.jpg`, photo.url, creature.name))
                .then((how) => how === "saved" && setNote("Saved."))
                .catch(() => setNote("Couldn't share it."));
            }}
            className="rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black"
          >
            Share
          </button>
          <button type="button" onClick={() => setSending(true)} className="rounded-full border border-white/60 px-4 py-2.5 text-sm font-semibold">
            Send to a chat
          </button>
          </div>
        ) : null}
        {photo && !photo.sold && !creature.sacred ? (
          // One road for a photo: the darkroom at your station, then the photo desk at the Bureau.
          <p className="mt-3 text-xs text-white/70">Develop it in the darkroom at your station, then sell, grade or list it at the photo desk in the Bureau.</p>
        ) : null}
        {note ? <p className="mt-2 text-xs text-white/70">{note}</p> : null}
      </div>
      {sending && photo && !photo.sold ? (
        <SendToSheet
          label={`Send ${creature.name}`}
          hint="Just to look at: it's still yours."
          preview={photo.url}
          top
          onClose={() => setSending(false)}
          onSend={async (thread) => {
            // A photo in the chat like any other, with what it is and where it was caught.
            const blob = await (await fetch(photo.url)).blob();
            const picture = await chatPhotoData(blob);
            const caption = `📸 ${creature.name}${photo.clear ? " (clear!)" : ""} · ${where}`;
            const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
            await sendSealed({ data: { thread, id, kind: "photo", body: caption.slice(0, 200), ...picture, lat: null, lon: null, takenAt: specimen.caughtAt } });
          }}
        />
      ) : null}
    </div>,
    document.body,
  );
}

/** The bait to craft for a creature: the dish, what goes in it, and where its specialty comes from. */
function BaitTip({ food }: { food: string }) {
  const r = RECIPES[food];
  const states = BAIT_STATES.get(food);
  const parts = r
    ? [...(r.special ? [r.special] : []), ...Object.entries(r.needs).map(([k, n]) => `${n! > 1 ? `${n} ` : ""}${INGREDIENT_NAMES[k as Ingredient].toLowerCase()}`)]
    : [];
  return (
    <div className="mt-4 rounded-xl border border-line bg-surface p-3">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Bait to craft</p>
      <p className="mt-1 flex items-center gap-1.5 text-[15px] font-medium">
        <Glyph name="bait" emoji="🍽️" size={28} /> {food}
      </p>
      {parts.length ? <p className="mt-0.5 text-sm text-muted">Cook it from {parts.join(" + ")} ({Math.round(COOK_MS / 60_000)} min, on the camp stove at your station).</p> : null}
      {r?.special ? (
        <p className="mt-1 text-xs text-muted">
          {r.special} comes from places to eat in {states?.length ? states.map((st) => STATE_NAMES[st] ?? st).join(", ") : "its region"}.
        </p>
      ) : null}
      <p className="mt-1 text-xs text-muted">Set it out at a hunt spot it likes, and it comes to you in about {Math.round(BAIT_ARRIVES_MS / 60_000)} minutes.</p>
    </div>
  );
}

/** The paper the drawings sit on. */
const PAPER = "#f3e9d2";

/**
 * A creature's drawing (engraving, from R2, kept on the phone) on a paper card; the placeholder
 * shape by body type until it has one. Hidden: a silhouette of either.
 */

const INK = "#2a241c";

/** The phone's date, as the server's Strange Days pick takes it. */
function localDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function isNight(now = new Date()) {
  const h = now.getHours();
  return h >= 19 || h < 5;
}

/** A Strange Day's glyph drifting across the screen for a few seconds. */
function StrangeDrift({ glyph }: { glyph: string }) {
  const bits = useMemo(
    () => Array.from({ length: 14 }, (_, i) => ({ left: (i * 37 + 11) % 100, delay: (i * 0.29) % 2.4, size: 22 + ((i * 13) % 18), turn: ((i * 47) % 60) - 30 })),
    [],
  );
  return createPortal(
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {bits.map((b, i) => (
        <span
          key={i}
          className="absolute -top-16"
          style={{ left: `${b.left}%`, fontSize: b.size, animation: `strange-fall 2.8s ease-in ${b.delay}s forwards`, ["--turn" as string]: `${b.turn}deg` }}
        >
          <Glyph name={strangeGlyph(glyph)} emoji={glyph} size={b.size * 1.6} />
        </span>
      ))}
    </div>,
    document.body,
  );
}

/** A newspaper clipping: what happened, where and when. */
function ClippingCard({ event, count, onClose }: { event: StrangeDay; count: number; onClose: () => void }) {
  useBackClose(onClose);
  const about = event.creature ? creatureById.get(event.creature) : undefined;
  return createPortal(
    <div role="dialog" aria-label={`Clipping: ${event.title}`} className="journal hollow-paper fixed inset-0 z-[72] grid place-items-center bg-black/55 p-5" onClick={onClose}>
      <article
        className="w-full max-w-sm animate-[pop_0.35s_ease-out] rounded-sm p-5 shadow-2xl"
        style={{ background: PAPER, color: INK, transform: "rotate(-0.6deg)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="border-b-2 border-double pb-1 text-center font-serif text-[12px] font-semibold tracking-[0.25em] uppercase" style={{ borderColor: INK }}>
          The Field Gazette
        </p>
        <div className="mt-3 flex justify-center" aria-hidden>
          <Glyph name={strangeGlyph(event.id)} emoji={event.glyph} size={72} paper />
        </div>
        <h2 className="mt-2 text-center font-serif text-2xl leading-tight font-bold">{event.title}</h2>
        <p className="mt-1 text-center text-xs tracking-wide uppercase opacity-70">
          {event.place} · {event.when}
        </p>
        <p className="mt-3 font-serif text-[15px] leading-relaxed">{event.card}</p>
        {about ? <p className="mt-3 text-sm italic opacity-80">Look for it in the field guide: {about.name}.</p> : null}
        {count > 1 ? <p className="mt-2 text-xs opacity-60">You've seen this {count} times.</p> : null}
        <button type="button" onClick={onClose} className="mt-4 h-11 w-full rounded-full text-[15px] font-semibold" style={{ background: INK, color: PAPER }}>
          Into the scrapbook
        </button>
      </article>
    </div>,
    document.body,
  );
}

/** An outline (shipped with the app) as a solid shape in one color. */
function OutlineShape({ src, color, size }: { src: string; color: string; size: number }) {
  const mask = { WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskPosition: "center", maskPosition: "center" } as CSSProperties;
  return <span className="absolute" style={{ ...mask, background: color, inset: `${Math.round(size * 0.06)}px` }} />;
}

/**
 * A creature's picture. Unseen: its outline, shipped with the app, so the field guide needs no
 * download. Seen: the drawing from R2 (kept on the phone), with the outline standing in until it
 * arrives. The body-type shapes below are only for a creature with no drawing yet.
 */
function CreatureArt({ creature, size, hidden = false, albino = false }: { creature: Creature; size: number; hidden?: boolean; albino?: boolean }) {
  const outline = OUTLINES.has(creature.id) ? `/hunt-outlines/${creature.id}.webp` : null;
  // An unseen creature never downloads its drawing: the outline is all it shows.
  const art = useCreatureArt(hidden && outline ? null : creature.id, size > 72 ? "full" : "thumb");
  if (hidden && outline) {
    return (
      <span aria-hidden="true" className="relative grid place-items-center" style={{ width: size, height: size }}>
        <OutlineShape src={outline} color="var(--color-line, #8a857a)" size={size} />
        <span className="relative font-bold text-faint" style={{ fontSize: Math.max(12, size * 0.3) }}>?</span>
      </span>
    );
  }
  if (art && !hidden) {
    return (
      <span aria-hidden="true" className="grid place-items-center overflow-hidden" style={{ width: size, height: size, background: PAPER, borderRadius: Math.round(size * 0.14) }}>
        <img
          src={art}
          alt=""
          draggable={false}
          className="size-[92%] object-contain select-none"
          // An albino: the same engraving, pale.
          style={albino ? { filter: "grayscale(1) brightness(1.45) contrast(0.75)" } : undefined}
        />
      </span>
    );
  }
  if (outline && !hidden) {
    // Seen, drawing still downloading (or no signal yet): its shape on the paper card.
    return (
      <span aria-hidden="true" className="relative grid place-items-center overflow-hidden" style={{ width: size, height: size, background: PAPER, borderRadius: Math.round(size * 0.14) }}>
        <OutlineShape src={outline} color="rgba(42, 36, 28, 0.28)" size={size} />
      </span>
    );
  }
  const fill = hidden ? "var(--color-line, #8a857a)" : albino ? "#f1ede4" : creature.color;
  const eye = hidden ? "transparent" : creature.body === "winged" ? "#ff3b2f" : "#ffe58a";
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <g fill={fill} stroke={albino && !hidden ? "#c9c1b0" : "none"} strokeWidth={albino ? 1 : 0}>{BODIES[creature.body](eye)}</g>
      {hidden ? (
        <text x="32" y="40" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--color-faint, #aaa)">
          ?
        </text>
      ) : null}
    </svg>
  );
}

const BODIES: Record<Body, (eye: string) => ReactElement> = {
  biped: (eye) => (
    <>
      <ellipse cx="32" cy="16" rx="8" ry="9" />
      <path d="M20 26c3-3 21-3 24 0l3 16c0 2-2 3-4 2l-2-8-1 22h-6l-2-14-2 14h-6l-1-22-2 8c-2 1-4 0-4-2z" />
      <circle cx="29" cy="15" r="1.4" fill={eye} />
      <circle cx="35" cy="15" r="1.4" fill={eye} />
    </>
  ),
  beast: (eye) => (
    <>
      <path d="M8 38c0-8 8-14 20-14h14c6 0 10 2 12 6l4-4 2 2-3 6c1 3 1 6 0 8l-4 2v10h-5l-1-8H22l-2 8h-5l-1-10c-4-1-6-3-6-6z" />
      <path d="M14 26l-4-8 6 5zm8-3l-1-9 4 8zm8-1l2-9 1 9z" />
      <circle cx="50" cy="31" r="1.4" fill={eye} />
    </>
  ),
  serpent: (eye) => (
    <>
      <path d="M6 46c4-10 10-10 12 0 2-10 8-10 10 0 2-10 8-10 10 0" fill="none" stroke="currentColor" strokeWidth="0" />
      <path d="M4 48c3-12 11-12 14 0h-4c-1-6-5-6-6 0zm14 0c3-12 11-12 14 0h-4c-1-6-5-6-6 0zm14 0c2-20 8-30 18-30 6 0 9 4 9 7-4 0-7 1-9 4-3 5-5 12-6 19z" />
      <circle cx="54" cy="22" r="1.4" fill={eye} />
      <rect x="2" y="48" width="60" height="3" rx="1.5" opacity="0.35" />
    </>
  ),
  winged: (eye) => (
    <>
      <path d="M32 18c-4 0-6 3-6 7v12l-4 18h5l3-12h4l3 12h5l-4-18V25c0-4-2-7-6-7z" />
      <path d="M26 24C18 16 8 18 2 26c6-1 10 1 12 4 2-3 6-2 8 0zm12 0c8-8 18-6 24 2-6-1-10 1-12 4-2-3-6-2-8 0z" />
      <circle cx="29.5" cy="23" r="1.8" fill={eye} />
      <circle cx="34.5" cy="23" r="1.8" fill={eye} />
    </>
  ),
  small: (eye) => (
    <>
      <path d="M14 22l6 6m30-6l-6 6" stroke="currentColor" strokeWidth="0" />
      <path d="M12 18l10 10M52 18L42 28" />
      <path d="M12 16l12 10-4 2zm40 0L40 26l4 2z" />
      <ellipse cx="32" cy="40" rx="15" ry="14" />
      <path d="M22 52l-2 6h5l2-5zm20 0l2 6h-5l-2-5z" />
      <circle cx="26" cy="37" r="3" fill={eye} />
      <circle cx="38" cy="37" r="3" fill={eye} />
    </>
  ),
  glow: () => (
    <>
      <circle cx="32" cy="32" r="22" opacity="0.18" />
      <circle cx="32" cy="32" r="14" opacity="0.35" />
      <circle cx="32" cy="32" r="8" />
      <circle cx="30" cy="30" r="2.5" fill="#fff" opacity="0.8" />
    </>
  ),
  hound: (eye) => (
    <>
      <path d="M10 34c0-6 6-10 14-10h16l6-8 4 2 2 6 6 4-2 4h-6l-2 4v18h-5l-2-12H24l-2 12h-5l-1-14c-4-1-6-3-6-6z" />
      <path d="M6 30l4 4-2 2z" />
      <circle cx="50" cy="24" r="1.4" fill={eye} />
    </>
  ),
  hopper: (eye) => (
    <>
      <path d="M22 8l2 8m-6-6l4 6m14-8l-2 8m6-6l-4 6" stroke="currentColor" strokeWidth="0" />
      <path d="M20 4l2 3 1-3 1 4 1 7-2 1zm20 0l-2 3-1-3-1 4-1 7 2 1z" />
      <ellipse cx="24" cy="20" rx="3" ry="8" transform="rotate(-12 24 20)" />
      <ellipse cx="36" cy="20" rx="3" ry="8" transform="rotate(12 36 20)" />
      <ellipse cx="30" cy="32" rx="8" ry="7" />
      <path d="M22 38c4-4 16-4 20 2 4 6 2 14-4 16H20c-4 0-6-3-4-6l6-4z" />
      <circle cx="27" cy="31" r="1.4" fill={eye} />
      <circle cx="33" cy="31" r="1.4" fill={eye} />
    </>
  ),
};

/** A picture for a piece of bad luck: lightning, snow, or a critter (else a warning sign). */
function MishapArt({ text }: { text: string }) {
  const name = /lightning/i.test(text) ? "mishap-lightning-cam" : /snow|drift|iced/i.test(text) ? "mishap-snow-cam" : /raccoon|bear|deer|squirrel|took it home/i.test(text) ? "mishap-raccoon" : null;
  if (!name) return <span aria-hidden>⚠️</span>;
  return <Glyph name={name} size={56} paper className="rounded-md" />;
}

/** "You've been given a corgi by the Corgi Delivery System!" Nobody knows who runs it. */
function DeliveryPopup({ arrival, onClose }: { arrival: NonNullable<Arrival>; onClose: () => void }) {
  const got = "pet" in arrival ? arrival.pet : null;
  const kind = got ? petKindWords(got.species, got.breed) : null;
  return createPortal(
    <div role="dialog" aria-label={arrival.system} className="journal hollow-paper fixed inset-0 z-[70] grid place-items-center bg-black/50 p-6" onClick={onClose}>
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-5 text-center shadow-lg" onClick={(e) => e.stopPropagation()}>
        <p className="text-[12px] font-semibold tracking-[0.18em] text-muted uppercase">{arrival.system}</p>
        {got ? (
          <>
            <div className="mt-3 flex items-end justify-center gap-1">
              <Glyph name="delivery-crate" emoji="📦" size={64} paper />
              <PetPortrait pet={got} size={120} />
            </div>
            <h2 className="mt-3 font-serif text-2xl leading-tight">
              You've been given {/^[aeiou]/.test(kind ?? "") ? "an" : "a"} {kind} by {arrival.system}!
            </h2>
            {"how" in arrival ? <p className="mt-2 text-[14px] text-muted">{arrival.how}</p> : null}
            <p className="mt-3 text-[14px]">
              The tag on its collar says <b>{got.name}</b>. It's at your field station now; rename it in Your pets, at your station.
            </p>
          </>
        ) : (
          <>
            <div className="mt-3 flex justify-center">
              <Glyph name="delivery-crate" emoji="📦" size={120} paper />
            </div>
            <h2 className="mt-3 font-serif text-2xl leading-tight">{arrival.system} tried to drop something off.</h2>
            <p className="mt-2 text-[14px] text-muted">Your field station is full (six pets), so they took it back. Make some room and maybe they'll come again.</p>
          </>
        )}
        <button type="button" onClick={onClose} className="mt-5 h-11 w-full rounded-full bg-accent text-[15px] font-medium text-accent-ink">
          {got ? "Welcome home" : "Oh well"}
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Save the hunt spots around you for no signal (hunt-tiles.ts saveHuntArea): shown while there's a
 * connection and this area isn't saved yet, and while it saves.
 */
function SaveAreaLine({ lat, lon }: { lat: number; lon: number }) {
  const save = useHuntSave();
  const tile = huntTile(lat, lon);
  const [saved, setSaved] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  useEffect(() => {
    let live = true;
    void tileStore.get<KeptArea>(tile).then((k) => live && setSaved(Boolean(k?.saved)), () => live && setSaved(false));
    return () => {
      live = false;
    };
  }, [tile, save.running]);
  if (save.running)
    return (
      <p role="status" className="mt-2 flex items-center gap-2 rounded-lg bg-elevated px-3 py-2 text-[13px]">
        <CloudDownload className="size-4 shrink-0 animate-pulse" aria-hidden />
        Saving hunt spots for offline… {save.done} of {save.total} areas
      </p>
    );
  if (save.note) return <p className="mt-2 rounded-lg bg-elevated px-3 py-2 text-[13px]">{save.note}</p>;
  if (saved !== false || !online) return null;
  return (
    <button type="button" onClick={() => void saveHuntArea(lat, lon, 25)} className="mt-2 flex w-full items-center gap-2 rounded-lg bg-elevated px-3 py-2 text-left text-[13px]">
      <CloudDownload className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <b>Heading somewhere without service?</b> Save the hunt spots within 25 miles to your phone.
      </span>
    </button>
  );
}
