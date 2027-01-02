import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { tagsFor } from "@/lib/place-tags";
import { historyFrom } from "@/lib/trip-ideas";
import { PlaceOpenContext, type OpenablePlace } from "@/lib/place-open";
// First: the phone app goes quiet in the background (repeating timers pause).
import { keepTicking, quietNow } from "@/lib/background-quiet";
import { sendSealed } from "@/lib/chat-outbox";
import { useTheme } from "@/lib/theme";
import { DateField, todayIso } from "@/components/date-field";
import { Picker } from "@/components/picker";
import { ScreenHeader } from "@/components/screen-header";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Sun, Cloud, CloudFog, CloudRain, CloudLightning, CloudSnow, Snowflake } from "lucide-react";
import { Ghost } from "lucide-react";
import { Award, Car, ChartColumn, Check, ChevronDown, SlidersHorizontal, ChevronLeft, ChevronRight, ChevronUp, CircleParking, CirclePlus, Compass, Footprints, GripVertical, Images, Locate, LocateFixed, MapPinned, Navigation, Navigation2, Route as RouteIcon, Search, Settings, Users, Volume2, VolumeX, X } from "lucide-react";
import { useCurrentUser, useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  loadMeta,
  loadPlaces,
  loadRegisterAlso,
  loadRoads,
  placeMatches,
  refRank,
  roadMatches,
  type AtlasMeta,
  type CatalogPlace,
  type RoadRec,
  type System,
} from "@/lib/atlas-model";
import { useAtlas } from "@/lib/atlas-store";
import { badgeViewsFromMarks, listBadgeProgress, type BadgeView } from "@/lib/badges";
import { type Mark } from "@/lib/marks";
import { useAtlasPerks } from "@/lib/atlas-hunt";
import type { Thread } from "@/lib/messages";
import { sendToThread } from "@/lib/messages";
import { type Trip, type TripStop } from "@/lib/trips";
import { fallbackBlurb, lookupPlace, mapsUrl, type PlaceBlurb } from "@/lib/place-info";
import type { WriteUpSource } from "@/lib/write-up";
import { categoryName, kindFor, kindVisible, placeKinds, tierForKind, tierForPlace } from "@/lib/place-kinds";
import { ACCESS, ACCESS_ORDER, EXPLORER_KINDS, isExplorerKind, type Access } from "@/lib/explorer";

/** Zoomed in this far, explorer mode looks up abandoned buildings around you. */
const DERELICT_MIN_ZOOM = 9;
import { ExplorerPeek, ExplorerSection } from "@/components/explorer-section";
import { CheckinBanner } from "@/components/explorer-checkin";
import { placeToMark, placesNear, readDeviceLocation, roadToMark, stateToMark, stopsAlong, milesBetween, type Fix, type NearMark } from "@/lib/nearby";
import { collectPassed, takeNativeFixes } from "@/lib/travel";
import { missedFixes, nativeDelivery, noteHandledFix } from "@/lib/native-tracking";
import { startChatChecks, useChat } from "@/lib/chat-store";
import { onMessagePush, onNotificationOpen } from "@/lib/message-watch";
import { SendPlaceSheet, SendToSheet, SendVideoSheet } from "@/components/chat-send";
import type { HuntMark } from "@/components/cryptid-hunt";
import { DOOR_COVER_MS, HuntDoor, doorMotion, type Door } from "@/components/hunt-door";
const StarRoute = lazy(() => import("@/components/star-route"));
const CryptidHunt = lazy(() => import("@/components/cryptid-hunt").then((m) => ({ default: m.CryptidHunt })));
import { AppTabBar, CameraButton, type AppTab } from "@/components/app-tab-bar";
import { FriendFaces } from "@/components/friend-faces";
import { WikiCard, type WikiPlace } from "@/components/wiki-card";
import { wikiWorthy } from "@/lib/wiki";
import { ChatCamera } from "@/components/chat-camera";
import { chatPhotoData } from "@/lib/chat-photo";
import { MessageBoard, primeChats } from "@/components/friend-chat";
import { BoardsPage } from "@/components/boards-page";
import { ImportLogButton } from "@/components/import-log-button";
import { StopsLog, type GroupSpot } from "@/components/stops-log";
import { comingUp, type Ahead } from "@/lib/coming-up";
import { useDrive } from "@/lib/drive-settings";
import { bearing, heading, noteMotion, speedMph, turnBetween, zoomForSpeed } from "@/lib/motion";
import { announce, pointsText } from "@/lib/voice";
import { STATE_NAMES } from "@/lib/state-names";

import { nameHere, setHereStates } from "@/lib/here";
import { flushStops, forgetPendingStop, keepStop, noteStopFixes, pendingStops } from "@/lib/stop-detect";
import { listStops, removeStop, saveStops, type GpsStop } from "@/lib/stops";
import { TripRecap, type TripCard } from "@/components/trip-recap";
import { flushTripTrack, noteTripFixes, trackLines } from "@/lib/trip-track";
import { AtlasSplash, LoginScreen } from "@/components/login-screen";
import { SettingsPage } from "@/components/settings-page";
import { GhostPanel } from "@/components/ghost-panel";
import { remindOnThisDay } from "@/lib/memories";
import { FriendsPanel } from "@/components/friends-panel";
import { nextCounty, type NextCounty } from "@/lib/next-county";
import { batteryInfo, lowPowerNext, setDriveScreenAwake, startDriveScreen, stopDriveScreen } from "@/lib/power";
import { PhotosPanel, PhotoViewer } from "@/components/photos-panel";
import { updateWidget } from "@/lib/widget";
import { latestLiveFix, noteLiveFix } from "@/lib/live-dot";
import { lastKnownFix, rememberFix } from "@/lib/nearby";
import { matchPlace, tripFor, type RecordingTrip } from "@/lib/photo-file";
import { choosePhotoPlace, loadParkShapes, matchPark } from "@/lib/park-photo";
import { UpdatePrompt } from "@/components/update-prompt";
import { RecapPanel } from "@/components/recap-panel";
import { loadCounties } from "@/lib/atlas-model";
import { nickOf, useLookVersion } from "@/lib/chat-look";
import { countyContaining, countyToMark, type CountyRec } from "@/lib/counties";
import { deviceId, flushDriveLog, localDay, logDrive, switchDriveLog, todayMiles } from "@/lib/drive-log";
import { clearTrackNote, noteTitle, onTrackNote, postNextFix, setTrackNote, stoppedFromNotification } from "@/lib/track-note";
import { saveMapsAhead } from "@/lib/maps-ahead";
import { listFriends } from "@/lib/friends";
import { FriendLinkSheet } from "@/components/friend-links";
import { loadHome, useHome } from "@/lib/home-store";
import { HOME_FEET } from "@/lib/home";
import { useSettingsRoute } from "@/lib/settings-route";
import { Tour } from "@/components/tour";
import { BadgeIcon } from "@/components/badge-icon";
import { resetAccountChoices, setSettingsOwner, settingsOwner, useSettings } from "@/lib/atlas-settings";
import { fitTrail, freshPoints, GHOST_KEEP_HOURS, loadGhost, mergeLiveCache, syncGhost, thinTrail, trailLines, useGhost, type GhostLines, type GhostPoint } from "@/lib/ghost-trail";
import { feedSquares, flushSquares, localSquares, recentFix, refreshSquareGames, withLocalSquares } from "@/lib/squares-tracker";
import { useSquaresOnMap } from "@/lib/squares-map";
import { squaresState, type SquaresState } from "@/lib/city-squares";
import { DealtCard, GameHud, GamePaused } from "@/components/city-squares";
import { squareFeatures } from "@/components/city-squares";
import { latOf, lonOf } from "@/lib/city-grid";
import { BookOpen, Grid3x3, Info, Layers, MapPin, Pause, Play, Send, Sparkles } from "lucide-react";
import { MapKey } from "@/components/map-key";
import { MapLayersPicker } from "@/components/map-layers-picker";
import { NearbyParkAlerts, ParkAlertsSection } from "@/components/park-alerts";

/** Kinds of place the Park Service looks after (its alerts show on their cards). */
const NPS_KINDS = new Set(["park", "seashore", "lakeshore", "monument", "nps", "battlefield", "historic_park"]);
import { radarLabel, useMapBase, useRadarLoop } from "@/lib/map-layers";
import { MyPinSheet } from "@/components/my-pin-sheet";
import { listMyPins, type MyPin } from "@/lib/my-pins";
import { spotLookOf } from "@/lib/spot-icons";
import { cardSeen, setSquaresOnMap, squaresChanged } from "@/lib/squares-map";
import { clearLiveTrail, incomingLive, LIVE_SHARE_HOURS, pingLive, pullLiveTrail, pushLiveTrail, seenAgo, useLiveShare, type LiveFriend } from "@/lib/live-share";
import { loadAccountSettings, saveAccountSettings, type AccountSettings } from "@/lib/account-settings";
import { clearGhostCache, pullGhostCache, pushGhostCache } from "@/lib/ghost-cache";
import { setTripRecording } from "@/lib/trips";
import type { DropPin } from "@/lib/capsules";
import { friendPhotoPinsSince, listPhotos, savePhoto, deletePhoto, type FriendPhotoPin, type PhotoInfo } from "@/lib/photos";
import { deleteLocalPhoto } from "@/lib/photo-local";
import { readPhotoFile } from "@/lib/photo-file";
import { listLocalPhotos, setLocalPhotoOwner } from "@/lib/photo-local";
import { requestTrackingPermission } from "@/lib/background-location";
import { pushBack } from "@/lib/sheet-back";
import { isMarkerColor, isMarkerIcon } from "@/lib/you-marker";
import { useOfflinePack } from "@/lib/offline-pack";
import { nativeApp } from "@/lib/native";
import { sharedLabel } from "@/lib/share-label";
import { COUNTY_COUNTS } from "@/lib/county-counts";
import { askNotifyOnce, notifyFriendLive } from "@/lib/live-notify";
import { notifyNote, notifyPlacesAdded } from "@/lib/place-notifications";
import { weatherAhead, weatherSpeech, type WeatherAhead, type WeatherKind } from "@/lib/weather-ahead";
import { glyphUrl } from "@/lib/map-glyphs";
import { type Profile } from "@/lib/profile";
import { earnedPoints, freshVisit, pointsForVisit, type Visit } from "@/lib/visits";
import {
  flushVault,
  readVault,
  refreshVault,
  vaultCreateTrip,
  vaultDeleteTrip,
  vaultOrderStops,
  vaultRemoveMark,
  vaultRenameTrip,
  vaultSaveMark,
  vaultTripStop,
  vaultVisits,
} from "@/lib/vault";

import { DriveQuiz, WhoGotThese, useDriveGames } from "@/components/drive-games";
import { VoiceAsk } from "@/components/voice-ask";
import { setQuietDriving, tickQuiet, useQuietDrive } from "@/lib/quiet-drive";
import { cardById } from "@/lib/square-cards";
// Keeps the Atlas Test build's server functions on the deployed server (see the file).
import "@/lib/test-build-fns";

const AtlasMap = lazy(() => import("@/components/atlas-map").then((mod) => ({ default: mod.AtlasMap })));

/** Wish-list places you just got to: ticked off on the server; say so. */
async function checkWishes() {
  try {
    const { tickWishes } = await import("@/lib/boards");
    const { ticked } = await tickWishes();
    for (const row of ticked.slice(0, 3)) {
      announce(`Checked off ${row.place} on ${row.board}.`, "highlights", true);
      void notifyNote(`${row.place} ✓`, `Checked off on ${row.board}`);
    }
  } catch {
    // Next time.
  }
}

const WEATHER_ICON: Record<WeatherKind, typeof Sun> = { clear: Sun, cloud: Cloud, fog: CloudFog, rain: CloudRain, storm: CloudLightning, snow: CloudSnow, ice: Snowflake };
function WeatherIcon({ kind, className }: { kind: WeatherKind; className?: string }) {
  const Icon = WEATHER_ICON[kind];
  return <Icon className={className} aria-hidden="true" />;
}

/**
 * The live trail, as last seen on screen. With the app in the background the
 * trail still grows with nearly every fix; redrawing the whole app and
 * re-cutting the map's line for each point was work nobody could see.
 */
function useLiveTrailOnScreen() {
  const [live, setLive] = useState(() => useGhost.getState().live);
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState !== "hidden") setLive(useGhost.getState().live);
    };
    sync();
    const stop = useGhost.subscribe(sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return live;
}

// Your places and friends up front, then your journeys and progress. One row
// that scrolls sideways (the edge fades while there's more), so the labels can be read.
const TABS = [
  ["yours", "Yours"],
  ["near", "Near"],
  ["add", "Add"],
  ["friends", "Friends"],
  ["trips", "Trips"],
  ["photos", "Photos"],
  ["badges", "Badges"],
  ["recap", "Recap"],
] as const;

const TAB_ICONS: Record<(typeof TABS)[number][0], typeof Users> = {
  yours: MapPinned,
  near: Navigation,
  add: CirclePlus,
  trips: RouteIcon,
  photos: Images,
  badges: Award,
  recap: ChartColumn,
  friends: Users,
};

/** A small ring that fills as you add a state's counties (gold when they're all done). */
function CountyRing({ done, total }: { done: number; total: number }) {
  const share = total ? Math.min(1, done / total) : 0;
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0 -rotate-90" aria-hidden>
      <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" strokeWidth="3" className="text-line" />
      {share > 0 ? (
        <circle
          cx="12"
          cy="12"
          r={r}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          stroke={share >= 1 ? "#e2b15a" : "#7dcea0"}
          strokeDasharray={`${Math.max(1.5, share * c)} ${c}`}
        />
      ) : null}
    </svg>
  );
}

function Shield({ sys, label }: { sys: System | "place"; label: string }) {
  const short = label.length > 4 ? label.slice(0, 4) : label;
  if (sys === "I") {
    return (
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-t-md rounded-b-lg bg-interstate text-xs font-semibold text-ink">
        {short}
      </span>
    );
  }
  if (sys === "US") {
    return (
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-ink bg-ink text-xs font-semibold text-bg">
        {short}
      </span>
    );
  }
  if (sys === "place") {
    return <span className="mt-1 size-2.5 shrink-0 rounded-full bg-place" />;
  }
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-state text-xs font-semibold text-state">
      {short}
    </span>
  );
}

function packTrail(points: GhostPoint[]) {
  return points.slice(-800).map((point) =>
    point.brk ? ([point.lat, point.lon, point.t, 1] as const) : ([point.lat, point.lon, point.t] as const),
  );
}

function pickSettings(state: AccountSettings): AccountSettings {
  return {
    icons: state.icons,
    stateBorder: state.stateBorder,
    countyColor: state.countyColor,
    fastAdd: state.fastAdd,
    showParks: state.showParks,
    showTowns: state.showTowns,
    showReservations: state.showReservations,
    showPhotos: state.showPhotos,
    showFriendPhotos: state.showFriendPhotos,
    followState: state.followState,
    townColor: state.townColor,
    reservationColor: state.reservationColor,
    ghostHours: state.ghostHours,
    ghostColor: state.ghostColor,
    keepGhost: state.keepGhost,
    reactions: state.reactions,
  };
}

function sameSettings(a: AccountSettings, b: AccountSettings) {
  const left = pickSettings(a);
  const right = pickSettings(b);
  // A list (the reaction row) compares by what's in it.
  return (Object.keys(left) as (keyof AccountSettings)[]).every((key) => JSON.stringify(left[key]) === JSON.stringify(right[key]));
}

/** Places that are areas or lines, not spots; a trip's line skips them. */
const AREA_KINDS = new Set(["county", "route", "state", "reservation", "drive", "forest", "seashore"]);

/** Say what tracking just added: a new state first, then new counties, then (Everything) the rest. */
function speakAdded(added: Mark[], statesBefore: Set<string>) {
  const newStates = [...new Set(added.map((mark) => mark.state).filter((st) => st && !statesBefore.has(st)))];
  for (const st of newStates) announce(`Welcome to ${STATE_NAMES[st] ?? st}. A new state!`, "highlights", true);
  const counties = added.filter((mark) => mark.category === "county");
  for (const county of counties) {
    const pts = pointsText(county.points);
    announce(`Entering ${county.name}${STATE_NAMES[county.state] ? `, ${STATE_NAMES[county.state]}` : ""}. New county${pts ? `, ${pts}` : ""}.`, "highlights", true);
  }
  const rest = added.filter((mark) => mark.category !== "county");
  if (!rest.length) return;
  const total = rest.reduce((sum, mark) => sum + (mark.points || 0), 0);
  const names = rest.slice(0, 3).map((mark) => mark.name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  announce(`Added ${rest.length > 3 ? `${rest.length} places, including ${list}` : list}${total ? `. ${pointsText(total)}` : ""}.`, "all");
}

/**
 * Whether a place's point says which county you were in. Not for roads,
 * scenic drives or big areas (parks, forests, reservations, refuges, shores,
 * lakes): their point is just the middle, often a county you never set foot in.
 */
const AREA_CATEGORIES = new Set(["county", "route", "drive", "park", "reservation", "forest", "refuge", "seashore", "lake", "unesco"]);
function countyFromPoint(mark: Mark) {
  return !AREA_CATEGORIES.has(mark.category);
}

export function AtlasApp() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <AtlasSplash label="Opening the atlas…" />;
  if (!user) return <LoginScreen />;
  return <AtlasShell />;
}

function AtlasShell() {
  const user = useCurrentUser();
  const [meta, setMeta] = useState<AtlasMeta | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  // How much map is showing between the card at the top and the buttons along the bottom: too
  // little for the filter chips (two rows, about 76px) and they fold into one button.
  const tallyCard = useRef<HTMLDivElement>(null);
  const bottomStack = useRef<HTMLDivElement>(null);
  const [mapTight, setMapTight] = useState(false);
  /** Hardly any map at all: not even room for the Filters button. */
  const [mapTiny, setMapTiny] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The map's top-left card and filters tucked into one small button, for more map (kept on the phone).
  const [controlsTucked, setControlsTucked] = useState(() => {
    try {
      return localStorage.getItem("atlas.controls-tucked") === "1";
    } catch {
      return false;
    }
  });
  // Settings: tuck them away while you move the map, or while a place card is open.
  const tuckOnMove = useSettings((s) => s.tuckOnMove);
  const tuckWithCard = useSettings((s) => s.tuckWithCard);
  const [handMoving, setHandMoving] = useState(false);
  const handTimer = useRef(0);
  const onHandMove = (moving: boolean) => {
    window.clearTimeout(handTimer.current);
    // Back a moment after you stop, so a quick nudge doesn't flicker them.
    if (moving) setHandMoving(true);
    else handTimer.current = window.setTimeout(() => setHandMoving(false), 1200);
  };
  /** Tucked for a card, then shown again by tapping the button: until that card closes. */
  const [peekForCard, setPeekForCard] = useState(false);
  const tuckControls = (on: boolean) => {
    setControlsTucked(on);
    try {
      localStorage.setItem("atlas.controls-tucked", on ? "1" : "0");
    } catch {
      /* not kept */
    }
  };
  useEffect(() => {
    const check = () => {
      const card = tallyCard.current?.getBoundingClientRect();
      const bottom = bottomStack.current?.getBoundingClientRect();
      if (!card || !bottom || !card.height) return;
      // The bottom stack's top edge: its first visible child (it's pinned to the bottom).
      const kids = [...(bottomStack.current?.children ?? [])].map((k) => k.getBoundingClientRect()).filter((r) => r.height > 0);
      const top = kids.length ? Math.min(...kids.map((r) => r.top)) : bottom.bottom;
      const tight = top - card.bottom < 96;
      setMapTight(tight);
      setMapTiny(top - card.bottom < 48);
      if (!tight) setFiltersOpen(false);
    };
    check();
    const ro = new ResizeObserver(check);
    if (tallyCard.current) ro.observe(tallyCard.current);
    if (bottomStack.current) ro.observe(bottomStack.current);
    window.addEventListener("resize", check);
    const t = window.setInterval(check, 800);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", check);
      window.clearInterval(t);
    };
  }, []);
  // The hunt's Atlas perks (road-trip corridors, home turf) follow your saved places.
  useEffect(() => {
    useAtlasPerks.getState().set(marks);
  }, [marks]);
  const [badges, setBadges] = useState<BadgeView[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [activeTrip, setActiveTrip] = useState<string | null>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [livePins, setLivePins] = useState<LiveFriend[]>([]);
  // City squares: the games tracking fills in, and the one drawn on the map (if any).
  const squaresOnMap = useSquaresOnMap((state) => state.id);
  const squaresPlaying = useSquaresOnMap((state) => state.playing);
  const squaresRev = useSquaresOnMap((state) => state.rev);
  const dealtCard = useSquaresOnMap((state) => state.dealt);
  const finishedCard = useSquaresOnMap((state) => state.finished);
  const [squaresView, setSquaresView] = useState<SquaresState | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    void refreshSquareGames(true);
    // Squares found but not sent yet go before the app's put away.
    const onHide = () => document.visibilityState === "hidden" && void flushSquares();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [user?.id]);
  useEffect(() => {
    if (!user?.id || !squaresOnMap) {
      setSquaresView(null);
      return;
    }
    let live = true;
    const load = () =>
      document.visibilityState === "visible" &&
      void squaresState({ data: { id: squaresOnMap, ...recentFix() } })
        .then((state) => live && setSquaresView(state))
        .catch((err: unknown) => {
          if (!live) return;
          setSquaresView(null);
          // The board was deleted, or you're no longer on it: nothing to put on the map.
          const why = err instanceof Error ? err.message : "";
          if (/board is gone|can't open that board|isn't a city squares/i.test(why)) setSquaresOnMap(null);
        });
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [user?.id, squaresOnMap, squaresRev]);
  // Squares tracking just found show at once (they're sent a few seconds later).
  const squaresLocal = useSquaresOnMap((state) => state.local);
  const squaresShapes = useMemo(
    () => (squaresView ? squareFeatures(squaresOnMap ? withLocalSquares(squaresView, localSquares(squaresOnMap)) : squaresView) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [squaresView, squaresLocal],
  );
  // The game map (only while a game's on the map): its own look, the everyday places, a card at the top.
  const [gameMap, setGameMap] = useState(false);
  // Cryptid Hunt: open (watching your location closely) and its tracks on the map.
  const [hunting, setHunting] = useState(false);
  const [starRoute, setStarRoute] = useState(false);
  // The door between the Atlas and the Hunt, opening from the Hunt badge (or the middle of the screen).
  const [door, setDoor] = useState<Door | null>(null);
  const huntBadge = useRef<HTMLButtonElement>(null);
  const doorAt = (): { x: number; y: number } => {
    const r = huntBadge.current?.getBoundingClientRect();
    return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  const huntDoor = (dir: Door["dir"]) => {
    if (!doorMotion()) return;
    setDoor({ dir, ...doorAt(), n: Date.now() });
  };
  const leaving = useRef(false);
  // Leaving the Hunt: the Atlas closes over it first, then the Hunt goes.
  const leaveHunt = (then: () => void) => {
    if (leaving.current) return;
    if (!doorMotion()) return then();
    leaving.current = true;
    huntDoor("out");
    window.setTimeout(() => {
      leaving.current = false;
      then();
    }, DOOR_COVER_MS);
  };
  /** While hunting: where the hunt last put you (the dot itself moves with every fix, live-dot.ts). */
  const [huntDot, setHuntDot] = useState<Fix | null>(null);
  const huntDotAt = useRef(0);
  const onHuntFix = useCallback((fix: Fix) => {
    // The app redraws with it now and then; the map's dot doesn't wait for that.
    if (Date.now() - huntDotAt.current < 10_000) return;
    huntDotAt.current = Date.now();
    setHuntDot(fix);
  }, []);
  // Your home: its pin on your map (only yours), and dropping it where the crosshair is.
  const homeAt = useHome((st) => st.home?.at ?? null);
  const homeShown = useHome((st) => st.show);
  const [pickingHome, setPickingHome] = useState(false);
  const [homeSaving, setHomeSaving] = useState<string | null>(null);
  const mapCenter = useRef<(() => { lat: number; lon: number }) | null>(null);
  const homePin = useMemo(() => (homeAt && (homeShown || hunting) ? { lat: homeAt.lat, lon: homeAt.lon, range: hunting ? HOME_FEET : undefined } : null), [homeAt, homeShown, hunting]);
  useEffect(() => {
    if (user?.id) void loadHome(true);
  }, [user?.id]);
  const pickHomeOnMap = () => {
    settingsRoute.close();
    setPickingHome(true);
    setSheet(8);
  };
  // Chats opened by name (a notification) draw straight away from the saved list.
  useEffect(() => {
    if (user?.id) primeChats(user.id);
  }, [user?.id]);
  // Typing on a phone: the tab bar steps aside the moment a text box gets focus, before the keyboard
  // moves (styles.css .typing). Waiting for the page to shrink left a frame or two where the bar sat
  // above the keyboard, over the chat.
  useEffect(() => {
    const root = document.documentElement;
    const isText = (node: Element | null) => {
      if (!node) return false;
      if (node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) return true;
      if (node instanceof HTMLInputElement) return !/^(checkbox|radio|range|button|submit|reset|file|color|image|hidden)$/i.test(node.type);
      return (node as HTMLElement).isContentEditable === true;
    };
    const sync = () => root.classList.toggle("typing", isText(document.activeElement));
    const onIn = () => sync();
    // Focus moving between two text boxes passes through the page: look once it's landed.
    const onOut = () => window.setTimeout(sync, 0);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      root.classList.remove("typing");
    };
  }, []);
  // Shared from Android's share menu (a link, text, photos): which chat should it go to?
  const [shared, setShared] = useState<import("@/lib/share-in").Shared | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    let stop = () => {};
    void import("@/lib/share-in").then(({ watchShares }) => {
      stop = watchShares(setShared);
    });
    return () => stop();
  }, [user?.id]);
  // A trail cam or newspaper notification tapped: open the hunt on it.
  useEffect(() => {
    void import("@/lib/hunt-notify").then(({ watchHuntNotes }) =>
      watchHuntNotes((open) => {
        if (open.open === "chat") {
          // A streak about to run out: that chat.
          const [kind, id] = open.thread.split(":");
          if ((kind === "friend" || kind === "group") && id) {
            setMailThread({ kind, id });
            setMailOpen(true);
          }
          return;
        }
        if (open.open === "atlas") {
          // Places added: Yours; a friend sharing: Friends.
          setMailOpen(false);
          setTab(TABS.find(([id]) => id === open.tab)?.[0] ?? "yours");
          setSheet((cur) => (cur < 40 ? 50 : cur));
          return;
        }
        setGameMap(false);
        setHunting((on) => {
          if (!on) huntDoor("in");
          return true;
        });
      }),
    );
  }, []);
  const [huntMarks, setHuntMarks] = useState<HuntMark[]>([]);
  const huntCenter = useCallback((lat: number, lon: number) => {
    setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points: [[lon - 0.004, lat - 0.004], [lon + 0.004, lat + 0.004]], maxZoom: 16 }));
  }, []);
  /** The hunt shows a few places at once (you and the spot the paper's on about). */
  const [huntTarget, setHuntTarget] = useState<{ lat: number; lon: number; name: string } | null>(null);
  const huntShow = useCallback((points: [number, number][]) => {
    // The hunt card covers the bottom half: fit into the map above it.
    setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points, maxZoom: 16, bottom: 0.55 }));
  }, []);
  const gameOn = gameMap && Boolean(squaresView?.game);
  const [spotFeatures, setSpotFeatures] = useState<{ board: string; features: GeoJSON.Feature[] } | null>(null);
  useEffect(() => {
    if (!squaresOnMap) setGameMap(false);
  }, [squaresOnMap]);
  useEffect(() => {
    if (!gameOn || !squaresOnMap || spotFeatures?.board === squaresOnMap) return;
    let live = true;
    let tries = 0;
    const ask = () =>
      void import("@/lib/city-squares")
        .then((mod) => mod.loadSpots({ data: { id: squaresOnMap } }))
        .then((res) => {
          if (!live) return;
          if (res.spots) {
            setSpotFeatures({
              board: squaresOnMap,
              features: res.spots.map(([id, kind, name, lat, lon, look]) => ({ type: "Feature", properties: { id, kind, name, look: spotLookOf(kind, look) }, geometry: { type: "Point", coordinates: [lon, lat] } })),
            });
          } else if (++tries < 4) window.setTimeout(ask, 20_000);
        })
        .catch(() => undefined);
    ask();
    return () => {
      live = false;
    };
  }, [gameOn, squaresOnMap, spotFeatures?.board]);
  /** Check friends' locations again now (after a friend's phone was woken for a fresh one). */
  const livePull = useRef<(() => void) | null>(null);
  /** The friend the map is zoomed in on, if any (AtlasMap onLook). */
  const [lookAt, setLookAt] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoInfo[]>([]);
  const [viewing, setViewing] = useState<{ list: PhotoInfo[]; id: string } | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);
  // Back from a zoomed-in map or a picked state goes to the whole country first.
  const [homeTick, setHomeTick] = useState(0);
  const [focusTick, setFocusTick] = useState(0);
  const [mapAway, setMapAway] = useState(false);
  const keepGhost = useSettings((s) => s.keepGhost);
  const keptGhostBefore = useRef(keepGhost);
  // Turning "keep the trail on my account" off removes the copy already there.
  useEffect(() => {
    const was = keptGhostBefore.current;
    keptGhostBefore.current = keepGhost;
    if (was && !keepGhost && user?.id) void clearGhostCache().catch(() => {});
  }, [keepGhost, user?.id]);
  const recordingTrip = useMemo<RecordingTrip>(() => {
    const trip = trips.find((item) => item.id === recordingId);
    return trip ? { id: trip.id, places: trip.stops.map((stop) => stop.poiId) } : null;
  }, [trips, recordingId]);
  const [sharedShots, setSharedShots] = useState<FriendPhotoPin[]>([]);
  const [drops, setDrops] = useState<DropPin[]>([]);
  const [roads, setRoads] = useState<RoadRec[]>([]);
  const [catalog, setCatalog] = useState<CatalogPlace[]>([]);
  const [stateRoads, setStateRoads] = useState<RoadRec[]>([]);
  const [loadedPlaces, setLoadedPlaces] = useState<(CatalogPlace & { cat: string })[]>([]);
  const searchInput = useRef<HTMLInputElement>(null);
  const [focus, setFocus] = useState<Mark | null>(null);
  const [you, setYou] = useState<Fix | null>(null);
  const [tracker, setTracker] = useState<Fix | null>(null);
  /** While tracking: the closest county you haven't been to. */
  const [nextUp, setNextUp] = useState<NextCounty | null>(null);
  /** The friend's live-trail chip: name for a few seconds, then just a dot and first name. */
  const nextAt = useRef<{ lat: number; lon: number; t: number } | null>(null);
  const nextAsk = useRef(0);
  const [near, setNear] = useState<NearMark[]>([]);
  const [nearNote, setNearNote] = useState<string | null>(null);
  const [nearBusy, setNearBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [badgeQuery, setBadgeQuery] = useState("");
  // All badge groups start closed (the closest few to earning show above them).
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [sheet, setSheet] = useState(50);
  const [sheetInstant, setSheetInstant] = useState(false);
  const [mapCard, setMapCard] = useState(false);
  /** The map's place card tucked down to just its name. */
  const [cardSmall, setCardSmall] = useState(false);
  // A place opened from the menu's lists: where to go back to (tab, menu height, scroll).
  const [listBack, setListBack] = useState<{ tab: (typeof TABS)[number][0]; sheet: number; scroll: number } | null>(null);
  const listScroller = useRef<HTMLDivElement>(null);
  const openSmall = useRef(false);
  /** A place opened from a chat: shown alone on the map; closing it goes back to the chat. */
  /** `label`: an "I'm here" spot (no place card), shown in a card at the top with a close button. */
  const [spot, setSpot] = useState<{ id: string; lon: number; lat: number; from: Thread | null; sheet: number; viaMail?: boolean; label?: string } | null>(null);
  /** The chat the mail page reopens (coming back from a place shown on the map). */
  const [mailThread, setMailThread] = useState<Thread | null>(null);
  const [resumeChat, setResumeChat] = useState<Thread | null>(null);
  const [viewZoom, setViewZoom] = useState(3);
  const [viewBase, setViewBase] = useState<number | null>(null);
  const [hiddenKinds, setHiddenKinds] = useState<string[]>([]);
  // Explorer mode: ghost towns, ruins, lost landmarks and old rail lines across the country, ringed in
  // the color of whether you can go; everything else steps back. Private places only when asked.
  const [explorerOn, setExplorerOnRaw] = useState(() => {
    try {
      return localStorage.getItem("atlas.explorer") === "1";
    } catch {
      return false;
    }
  });
  const setExplorerOn = (on: boolean) => {
    setExplorerOnRaw(on);
    try {
      localStorage.setItem("atlas.explorer", on ? "1" : "0");
    } catch {
      /* fine */
    }
  };
  const [explorerPool, setExplorerPool] = useState<{ id: string; name: string; category: string; state: string; lat: number; lon: number; pts: number; acc: Access }[] | null>(null);
  const [explorerPrivate, setExplorerPrivate] = useState(false);
  useEffect(() => {
    if (!explorerOn || explorerPool) return;
    let live = true;
    void Promise.all([import("@/lib/board-places").then(({ loadKinds }) => loadKinds([...EXPLORER_KINDS])), import("@/lib/explorer").then(({ accessIndex }) => accessIndex())])
      .then(([places, access]) => live && setExplorerPool(places.map((p) => ({ ...p, acc: access[p.id] ?? "check" }))))
      .catch(() => live && setExplorerPool([]));
    return () => {
      live = false;
    };
  }, [explorerOn, explorerPool]);
  // Abandoned buildings (OpenStreetMap, explorer-osm.ts): looked up for the areas you look at, zoomed in.
  type PoolPlace = NonNullable<typeof explorerPool>[number];
  const [derelict, setDerelict] = useState<Record<string, PoolPlace>>({});
  const [explorerBox, setExplorerBox] = useState<{ box: [number, number, number, number]; zoom: number } | null>(null);
  const derelictDone = useRef(new Set<string>());
  const lastBox = useRef<{ box: [number, number, number, number]; zoom: number } | null>(null);
  // Turned on where you already are: look there.
  useEffect(() => {
    if (explorerOn && lastBox.current) setExplorerBox(lastBox.current);
  }, [explorerOn]);
  const [derelictTry, setDerelictTry] = useState(0);
  useEffect(() => {
    if (!explorerOn || !explorerBox || explorerBox.zoom < DERELICT_MIN_ZOOM) return;
    let live = true;
    let timer = 0;
    void (async () => {
      const m = await import("@/lib/explorer-osm");
      const want = m.derelictTilesIn(explorerBox.box).filter((t) => !derelictDone.current.has(t));
      if (!want.length) return;
      try {
        const { tiles } = await m.derelictTiles({ data: { tiles: want } });
        if (!live) return;
        const { rememberDerelict } = await import("@/lib/explorer");
        const add: Record<string, PoolPlace> = {};
        let waiting = false;
        for (const t of want) {
          const list = tiles[t];
          if (!list) {
            waiting = true;
            continue;
          }
          derelictDone.current.add(t);
          for (const [id, name, lat, lon, what, acc] of list) {
            rememberDerelict(id, what, acc, m.derelictWhy(acc));
            add[id] = { id, name, category: "derelict", state: id.split(":")[2] ?? "", lat, lon, pts: m.DERELICT_POINTS, acc };
          }
        }
        if (Object.keys(add).length) setDerelict((cur) => ({ ...cur, ...add }));
        // Areas still being looked up: ask again in a bit (a few times).
        if (waiting && derelictTry < 12) timer = window.setTimeout(() => setDerelictTry((n) => n + 1), 1500);
      } catch {
        /* the map just won't have them this time */
      }
    })();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [explorerOn, explorerBox, derelictTry]);
  // The shipped list, plus abandoned buildings found live that it doesn't have yet.
  const explorerAll = useMemo(() => {
    if (!explorerPool) return null;
    const have = new Set(explorerPool.map((p) => p.id));
    return [...explorerPool, ...Object.values(derelict).filter((p) => !have.has(p.id))];
  }, [explorerPool, derelict]);
  const [visitedOnly, setVisitedOnly] = useState(false);
  /** How far down the map the card and chips at the top reach, so the whole-country view fits below them. */
  const topOverlay = useRef<HTMLDivElement>(null);
  const [topInset, setTopInset] = useState(0);
  useEffect(() => {
    const node = topOverlay.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => setTopInset(Math.round(node.offsetTop + node.offsetHeight));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  // Closed when the atlas opens: the list covers the map.
  const [typesOpen, setTypesOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const mapBase = useMapBase((s) => s.base);
  const radarOn = useMapBase((s) => s.radar);
  // Your own pins (my-pins.ts), and the pin sheet: a new one where you held the map, or one you tapped.
  const [myPins, setMyPins] = useState<MyPin[]>([]);
  const [pinSheet, setPinSheet] = useState<{ pin: MyPin | null; at: { lat: number; lon: number } | null } | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const pinsFor = user?.id;
  useEffect(() => {
    if (!pinsFor) return;
    let live = true;
    void listMyPins()
      .then((rows) => live && setMyPins(rows))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [pinsFor]);
  const [headerOpen, setHeaderOpen] = useState(true);

  const settingsRoute = useSettingsRoute();
  const settingsOpen = settingsRoute.page !== null;
  const [roadBack, setRoadBack] = useState<Mark | null>(null);
  const [profile, setProfile] = useState<Profile>({ name: "", photo: "", markerIcon: "", markerColor: "" });
  const [offline, setOffline] = useState(false);
  const [pendingSync, setPendingSync] = useState(0);
  // Changes saved on the phone but not uploaded yet: keep trying every 30 s.
  // On weak signal the phone often still says it's online, so waiting for
  // the "back online" event alone could leave them stuck until the next add.
  useEffect(() => {
    if (!pendingSync) return;
    const retry = () => {
      if (document.visibilityState !== "visible" && !nativeApp) return;
      void flushVault()
        .then(() => readVault())
        .then((snap) => setPendingSync(snap.pending))
        .catch(() => {});
    };
    const timer = keepTicking(retry, 30_000);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [pendingSync]);
  const [passedNote, setPassedNote] = useState<string | null>(null);
  const [addedFlash, setAddedFlash] = useState<Mark | null>(null);
  /** A spot's Wikipedia card, floating in the middle: when you get somewhere new (quiet: closes itself if there's no article), or from its page. */
  const [wikiCard, setWikiCard] = useState<{ place: WikiPlace; quiet: boolean } | null>(null);
  const [pops, setPops] = useState<BadgeView[]>([]);
  const [packStamp, setPackStamp] = useState(0);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const earnedRef = useRef<Set<string> | null>(null);
  const quietBadgesUntil = useRef(0);
  const tourChecked = useRef(false);
  const useIcons = useSettings((s) => s.icons);
  const stateBorder = useSettings((s) => s.stateBorder);
  const countyColor = useSettings((s) => s.countyColor);
  const trackTravel = useSettings((s) => s.trackTravel);
  const shareOnly = useSettings((s) => s.shareOnly);
  const setShareOnly = useSettings((s) => s.setShareOnly);
  const liveViewers = useLiveShare((s) => s.viewers);
  // Location runs for tracking, or just to share it with picked friends.
  const sharingOnly = !trackTravel && shareOnly && liveViewers.length > 0;
  const locating = trackTravel || sharingOnly;
  /** Battery at 20% or less: tracking takes fewer fixes until it's charging or above 30%. */
  const [lowPower, setLowPower] = useState(false);
  /** Plugged in (checked every few minutes while tracking). */
  const [charging, setCharging] = useState(false);
  /** Drive mode turned itself on (rather than by hand). */
  const [driveAuto, setDriveAuto] = useState(false);
  const setTrackTravel = useSettings((s) => s.setTrackTravel);
  const fastAdd = useSettings((s) => s.fastAdd);
  const showParks = useSettings((s) => s.showParks);
  const showBestiary = useSettings((s) => s.showBestiary);
  const [bestiary, setBestiary] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!showBestiary) {
      setBestiary(null);
      return;
    }
    let live = true;
    void import("@/lib/atlas-bestiary")
      .then(({ myBestiary }) => myBestiary())
      .then((rows) => live && setBestiary(Object.fromEntries(rows.map((r) => [r.state, r.have / r.total]))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [showBestiary]);
  const showTowns = useSettings((s) => s.showTowns);
  const showReservations = useSettings((s) => s.showReservations);
  const followState = useSettings((s) => s.followState);
  const showPhotos = useSettings((s) => s.showPhotos);
  const showFriendPhotos = useSettings((s) => s.showFriendPhotos);
  const townColor = useSettings((s) => s.townColor);
  const reservationColor = useSettings((s) => s.reservationColor);
  const markerIcon = useSettings((s) => s.markerIcon);
  const markerColor = useSettings((s) => s.markerColor);
  const setMarkerIcon = useSettings((s) => s.setMarkerIcon);
  const setMarkerColor = useSettings((s) => s.setMarkerColor);
  const ghostHours = useSettings((s) => s.ghostHours);
  const setGhostHours = useSettings((s) => s.setGhostHours);
  const ghostColor = useSettings((s) => s.ghostColor);
  // Light or dark (Settings › Look): the map follows.
  const theme = useTheme((t) => t.theme);
  const themePref = useTheme((t) => t.pref);
  const setGhostColor = useSettings((s) => s.setGhostColor);
  const ghostLive = useLiveTrailOnScreen();
  const ghostSaved = useGhost((s) => s.saved);
  const ghostHidden = useGhost((s) => s.hidden);
  const ghostFocus = useGhost((s) => s.focusId);
  const ghostLook = useGhost((s) => s.look);
  const [ghostOpen, setGhostOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState(false);
  // Car care due soon (a dot on the Boards button; a phone note once a day).
  const [carDue, setCarDue] = useState(0);
  // The tab bar's camera: take a picture, then pick who gets it.
  const [snapOpen, setSnapOpen] = useState(false);
  const openSnap = () => {
    setGhostOpen(false);
    setSnapOpen(true);
  };
  const [snap, setSnap] = useState<{ image: string; thumb: string; lat: number | null; lon: number | null; takenAt: number } | null>(null);
  /** A video from the tab bar's camera, waiting for who gets it. */
  const [snapVideo, setSnapVideo] = useState<File | null>(null);
  /** Friends' faces showing along the bottom of the map (the zoom buttons sit above them). */
  const [facesCount, setFacesCount] = useState(0);
  /** Boards was opened from the tab bar (so it stops above it), not from a chat. */
  const [boardsTabbed, setBoardsTabbed] = useState(false);
  useEffect(() => {
    if (!user?.id || boardsOpen) return;
    let live = true;
    void import("@/lib/boards")
      .then(({ listBoards }) => listBoards())
      .then((rows) => {
        if (!live) return;
        const due = rows.filter((row) => row.kind === "car" && row.role !== "check" && row.due && !row.archived);
        setCarDue(due.reduce((sum, row) => sum + (row.due ?? 0), 0));
        const day = localDay(Date.now());
        const key = `atlas.car-reminded.${user.id}`;
        if (!due.length || localStorage.getItem(key) === day) return;
        localStorage.setItem(key, day);
        const total = due.reduce((sum, row) => sum + (row.due ?? 0), 0);
        void notifyNote("Car care", `${total} ${total === 1 ? "job is" : "jobs are"} due soon on ${due.map((row) => row.title).join(", ")}.`);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [user?.id, boardsOpen]);
  const [boardFocus, setBoardFocus] = useState<string | null>(null);
  const [driving, setDriving] = useState(false);
  const [hereOpen, setHereOpen] = useState(false);
  const [shareDay, setShareDay] = useState<string | null>(null);
  const [mph, setMph] = useState<number | null>(null);
  const speedSample = useRef<{ lat: number; lon: number; t: number } | null>(null);
  /** A trip's recap on screen (right after it ends, or opened from the trips list). */
  const [recapTrip, setRecapTrip] = useState<{ id: string; justEnded: boolean } | null>(null);
  /** Trip routes on the map: one from a recap, or everyone's on a shared trip. */
  const [tripRoutes, setTripRoutes] = useState<{
    label: string;
    routes: { color: string; lines: [number, number][][]; dots?: [number, number][] }[];
    legend?: { name: string; color: string }[];
  } | null>(null);
  const [friendId, setFriendId] = useState<string | null>(null);
  const [friendLines, setFriendLines] = useState<GhostLines>([]);
  const [friendFix, setFriendFix] = useState<{ id: string; lat: number; lon: number } | null>(null);
  const [friendLook, setFriendLook] = useState(0);
  const [friendLive, setFriendLive] = useState<{ id: string; name: string } | null>(null);
  /** Live trails you've hidden: they stay hidden until that friend stops and starts sharing again. */
  const liveHidden = useRef(new Set<string>());
  /** A friend's saved trail is on the map: don't swap it for a live one. */
  const trailShown = useRef(false);
  const [friendNote, setFriendNote] = useState<string | null>(null);
  const pack = useOfflinePack();
  const packPct = pack.total ? Math.min(100, Math.round((pack.done / pack.total) * 100)) : 0;

  const stateAbbr = useAtlas((s) => s.stateAbbr);
  const category = useAtlas((s) => s.category);
  const query = useAtlas((s) => s.query);
  const selected = useAtlas((s) => s.selected);
  const tab = useAtlas((s) => s.tab);
  const showRoads = useAtlas((s) => s.showRoads);
  const showCounties = useAtlas((s) => s.showCounties);
  const setStateAbbr = useAtlas((s) => s.setStateAbbr);
  const setCategory = useAtlas((s) => s.setCategory);
  const setQuery = useAtlas((s) => s.setQuery);
  const setSelected = useAtlas((s) => s.setSelected);
  const setTab = useAtlas((s) => s.setTab);
  // The tab row scrolls sideways: whether there's more to the right (its edge fades), and the picked tab kept in view.
  const tabRow = useRef<HTMLDivElement | null>(null);
  const [tabsMore, setTabsMore] = useState(true);
  /** Scrolled along: the left edge fades too (there's more back that way). */
  const [tabsBack, setTabsBack] = useState(false);
  useEffect(() => {
    const row = tabRow.current;
    if (!row) return;
    const on = row.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (on && (on.offsetLeft < row.scrollLeft || on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = Math.max(0, on.offsetLeft - 8);
    setTabsMore(row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
    setTabsBack(row.scrollLeft > 4);
  }, [tab]);
  const toggleRoads = useAtlas((s) => s.toggleRoads);
  const toggleCounties = useAtlas((s) => s.toggleCounties);
  const friendCode = (useSearch({ strict: false }) as { friend?: string }).friend;
  const navigate = useNavigate();

  /** When the account copy last came down (see onOnline). */
  const lastRefresh = useRef(Date.now());
  /** Saved places and trips have loaded (from the account, or the device when offline). */
  const loadedRef = useRef(false);
  useEffect(() => {
    let dead = false;
    loadedRef.current = false;
    const apply = (snap: { marks: Mark[]; trips: Trip[]; profile: Profile; pending: number }, badges = true) => {
      setMarks(snap.marks);
      setTrips(snap.trips);
      setProfile(snap.profile);
      setPendingSync(snap.pending);
      if (badges) noteBadges(badgeViewsFromMarks(snap.marks));
    };
    readVault()
      .then(async (snap) => {
        if (dead) return;
        if (snap.marks.length || snap.trips.length || snap.profile.name || snap.pending) apply(snap);
        setOffline(typeof navigator !== "undefined" && !navigator.onLine);
        maybeTour(snap);
        const remote = await refreshVault();
        if (dead) return;
        if (remote) {
          apply(remote, false);
          loadedRef.current = true;
          setOffline(false);
          maybeTour(remote);
          const rows = await listBadgeProgress().catch(() => badgeViewsFromMarks(remote.marks));
          if (!dead) noteBadges(rows);
          return;
        }
        const local = await readVault();
        if (!dead) apply(local);
        loadedRef.current = true;
      })
      .catch(async () => {
        if (dead) return;
        setOffline(true);
        const local = await readVault().catch(() => null);
        if (!dead && local) apply(local);
        else if (!dead) setError("Your saved places didn't load.");
        // Don't hold up tracking forever; a place that's already saved is still never re-added (add()).
        loadedRef.current = !!local;
      });
    const onOnline = () => {
      setOffline(false);
      // Back in signal: your changes go up straight away. The whole account copy comes down again
      // at most every ten minutes (on the road the signal comes and goes all the time, and each
      // download is every place and road you have).
      if (Date.now() - lastRefresh.current < 10 * 60_000) {
        void flushVault();
        return;
      }
      lastRefresh.current = Date.now();
      void flushVault().then(() => refreshVault()).then((snap) => {
        if (!dead && snap) apply(snap, false);
      });
    };
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    loadMeta()
      .then((next) => {
        if (!dead) {
          setMeta(next);
          setHereStates(next.states);
        }
      })
      .catch((err: unknown) => {
        if (!dead) setError(err instanceof Error ? err.message : "The atlas didn't load.");
      });
    return () => {
      dead = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const onPack = () => setPackStamp((n) => n + 1);
    window.addEventListener("atlas-pack", onPack);
    return () => window.removeEventListener("atlas-pack", onPack);
  }, []);

  useEffect(() => {
    if (!stateAbbr || category !== "route") return;
    let dead = false;
    loadRoads(stateAbbr).then((rows) => {
      if (!dead) setRoads(rows);
    });
    return () => {
      dead = true;
    };
  }, [category, packStamp, stateAbbr]);

  useEffect(() => {
    if (!stateAbbr || !category || category === "route") return;
    let dead = false;
    loadPlaces(category, stateAbbr).then((rows) => {
      if (!dead) setCatalog(rows);
    });
    return () => {
      dead = true;
    };
  }, [category, packStamp, stateAbbr]);

  useEffect(() => {
    if (!stateAbbr) {
      setStateRoads([]);
      setLoadedPlaces([]);
      return;
    }
    let dead = false;
    const cats = [
      "town",
      "park",
      "reservation",
      "forest",
      "refuge",
      "capitol",
      "beach",
      "stadium",
      "chain",
      "market",
      "museum",
      "historic",
      "register",
      "zoo",
      "brewery",
      "lighthouse",
      "bridge",
      "span",
      "airport",
      "garden",
      "amusement",
      "food",
      "mall",
      "roadside",
      "highpoint",
      "seashore",
      "battlefield",
      "drive",
      "waterfall",
      "cave",
      "president",
      "fort",
      "winery",
      "distillery",
      "drivein",
      "diner",
      "cemetery",
      "crossing",
      "stateline",
      "landmark",
      "hotspring",
      "peak",
      "pass",
      "dam",
      "lake",
      "ship",
      "railroad",
      "aviation",
      "space",
      "observatory",
      "geo",
      "ghost",
      "unesco",
      "ski",
      "college",
      "ferry",
      "tunnel",
      "ruins",
      "lost",
      "railtrail",
    ];
    loadRoads(stateAbbr).then((rows) => {
      if (!dead) setStateRoads(rows);
    });
    Promise.all(
      cats.map(async (cat) => {
        const rows = await loadPlaces(cat, stateAbbr);
        return rows.map((place) => ({ ...place, cat }));
      }),
    ).then((groups) => {
      if (!dead) setLoadedPlaces(groups.flat());
    });
    return () => {
      dead = true;
    };
  }, [packStamp, stateAbbr]);

  useEffect(() => {
    if (!stateAbbr || stateRoads.length === 0) return;
    const byId = new Map(stateRoads.map((road) => [road.id, road]));
    const healed: Mark[] = [];
    const next = marks.map((mark) => {
      if (mark.state !== stateAbbr || mark.category !== "route") return mark;
      const road = byId.get(mark.id);
      if (!road?.paths?.length) return mark;
      // A saved road keeps a copy of its line; take the atlas's when it changed
      // (lines were rebuilt from OpenStreetMap, and many were missing or wrong).
      const count = (paths: number[][][]) => paths.reduce((n, line) => n + line.length, 0);
      const first = (paths: number[][][]) => paths[0]?.[0]?.join(",") ?? "";
      if (mark.paths.length === road.paths.length && count(mark.paths) === count(road.paths) && first(mark.paths) === first(road.paths)) return mark;
      const updated = { ...mark, paths: road.paths };
      healed.push(updated);
      return updated;
    });
    if (!healed.length) return;
    setMarks(next);
    for (const mark of healed) void vaultSaveMark(mark);
  }, [marks, stateRoads, stateAbbr]);

  const savedIds = useMemo(() => new Set(marks.map((mark) => mark.id)), [marks]);
  const stats = useMemo(() => {
    const states = new Set(marks.map((mark) => mark.state).filter(Boolean));
    const points = marks.reduce((sum, mark) => sum + earnedPoints(mark), 0);
    const earned = badges.filter((badge) => badge.earned).length;
    return { places: marks.length, points, states: states.size, earned };
  }, [badges, marks]);

  const stateName = meta?.states.find((state) => state.abbr === stateAbbr)?.name ?? stateAbbr;
  const preview = focus && focus.id === selected ? focus : null;
  // A different place opens with its whole card showing (from a list: the short card, the map above it).
  useEffect(() => {
    setCardSmall(openSmall.current);
    openSmall.current = false;
  }, [focus?.id]);

  function noteBadges(next: BadgeView[]) {
    const ids = new Set(next.filter((badge) => badge.earned).map((badge) => badge.id));
    // Badges already celebrated on this phone. Some lists leave groups out (the phone's own copy has
    // no Cryptids badges; the server's does), so a badge isn't new just because the last list
    // didn't have it: only if it's never been shown here.
    const shown = shownBadges();
    // The first time (or after an update brings this in): just note what's earned, while the
    // lists load, so nothing old pops up.
    if (!shown) quietBadgesUntil.current = Date.now() + 20_000;
    if (earnedRef.current && shown && Date.now() > quietBadgesUntil.current) {
      const fresh = next.filter((badge) => badge.earned && !earnedRef.current?.has(badge.id) && !shown.has(badge.id));
      if (fresh.length) setPops((queue) => [...queue, ...fresh]);
    }
    earnedRef.current = new Set([...(earnedRef.current ?? []), ...ids]);
    keepShownBadges(new Set([...(shown ?? []), ...ids]));
    setBadges(next);
  }

  function stepSheet(direction: 1 | -1) {
    const current = sheet >= 80 ? 100 : sheet <= 20 ? 8 : 50;
    const stops = [8, 50, 100];
    const index = stops.indexOf(current);
    setSheet(stops[Math.min(stops.length - 1, Math.max(0, index + direction))] ?? current);
  }

  function chooseState(abbr: string | null) {
    setMapCard(false);
    setFocus(null);
    setStateAbbr(abbr);
  }

  function choose(mark: Mark) {
    if (!mapCard) {
      // From the menu's lists: the menu steps aside for a short card, the map goes to
      // the place, and "Back to list" returns to the same tab, spot and height.
      if (sheet > 12 && !driving) {
        setListBack({ tab, sheet, scroll: listScroller.current?.scrollTop ?? 0 });
        openSmall.current = true;
      }
      setMapCard(true);
    }
    setFocus(mark);
    setSelected(mark.id);
  }

  function closeCard() {
    if (roadBack) {
      const prev = roadBack;
      setRoadBack(null);
      choose(prev);
      return;
    }
    const back = listBack;
    setListBack(null);
    if (back) {
      setMapCard(false);
      setFocus(null);
      setSelected(null);
      setTab(back.tab);
      setSheetInstant(true);
      setSheet(back.sheet);
      window.setTimeout(() => setSheetInstant(false), 80);
      // The list was kept while the card was up: same spot in it.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (listScroller.current) listScroller.current.scrollTop = back.scroll;
        }),
      );
      return;
    }
    const fromMap = mapCard;
    setMapCard(false);
    setFocus(null);
    setSelected(null);
    if (!fromMap) return;
    setSheetInstant(true);
    setSheet(8);
    window.setTimeout(() => setSheetInstant(false), 80);
  }

  function openFromMap(mark: Mark) {
    setListBack(null);
    setMapCard(true);
    setFocus(mark);
    setSelected(mark.id);
  }

  function quickAdd(mark: Mark) {
    const already = marks.find((item) => item.id === mark.id);
    if (already) {
      openFromMap(already);
      return;
    }
    void add(mark, true);
    setAddedFlash(mark);
  }

  /** Save a new place. Returns false if it was already saved or the save failed. */
  async function add(mark: Mark, quiet = false, visitedOn: string | null = null) {
    // Already saved: saving it again would replace its visits with one new one.
    if (marksRef.current.some((item) => item.id === mark.id)) {
      if (!quiet) choose(marksRef.current.find((item) => item.id === mark.id) as Mark);
      return false;
    }
    const clean: Mark = {
      id: mark.id,
      name: mark.name,
      category: mark.category,
      state: mark.state,
      lat: mark.lat,
      lon: mark.lon,
      points: mark.points,
      sys: mark.sys,
      paths: mark.paths,
      visitedOn: null,
      note: "",
      photo: "",
      visits: [{ ...freshVisit(), visitedOn }],
    };
    addedToday.current.add(clean.id);
    setMarks((prev) => (prev.some((item) => item.id === clean.id) ? prev : [clean, ...prev]));
    marksRef.current = [clean, ...marksRef.current];
    if (!quiet) choose(clean);
    try {
      await vaultSaveMark(clean);
      noteBadges(badgeViewsFromMarks([clean, ...marks.filter((item) => item.id !== clean.id)]));
      setPendingSync((await readVault()).pending);
      await noteTrip(clean.id);
      if (clean.category !== "county") void addCountyFor(clean, visitedOn);
      // Got somewhere new (not a road, county, town or store): its Wikipedia card, unless you're driving.
      if (wikiWorthy(clean.category) && clean.lat != null && !driving && document.visibilityState === "visible")
        setWikiCard((cur) => cur ?? { place: { id: clean.id, name: clean.name, lat: clean.lat, lon: clean.lon, state: clean.state, category: clean.category, pts: clean.points }, quiet: true });
      return true;
    } catch {
      setMarks((prev) => prev.filter((item) => item.id !== clean.id));
      marksRef.current = marksRef.current.filter((item) => item.id !== clean.id);
      setError("Couldn't save that place.");
      return false;
    }
  }

  /**
   * For a camera-roll photo taken somewhere not on the atlas yet: the atlas
   * place it was taken at (a spot within a short walk, a park within 2 miles,
   * a town within 5), or null.
   */
  const suggestPhotoPlace = useCallback(
    async (lat: number, lon: number) => {
      if (!meta) return null;
      const rows = await placesNear({ lat, lon }, meta.states, 25);
      const spots = rows.filter((row) => !AREA_KINDS.has(row.category));
      // Inside a park's outline beats a nearer pin (a park's sub-area, a beach inside it).
      const shapes = await loadParkShapes().catch(() => null);
      const park = shapes ? matchPark(lat, lon, spots, shapes) : null;
      return choosePhotoPlace(lat, lon, matchPlace(lat, lon, spots), park);
    },
    [meta],
  );

  async function addPhotoPlace(place: { id: string }, takenAt: number | null) {
    const mark = place as Mark;
    if (marksRef.current.some((item) => item.id === mark.id)) return;
    const day = takenAt ? localDay(takenAt) : null;
    await add(mark, true, day);
  }

  const addRef = useRef(add);
  addRef.current = add;

  async function addCountyFor(mark: Mark, day: string | null = null) {
    if (mark.lat == null || mark.lon == null || !mark.state || !countyFromPoint(mark)) return;
    const rows = (await loadCounties(mark.state)) as CountyRec[];
    const hit = countyContaining(mark.lat, mark.lon, rows);
    if (!hit || marksRef.current.some((item) => item.id === hit.id)) return;
    await addRef.current(countyToMark(hit, mark.state), true, day);
  }

  const countyFilled = useRef(false);
  useEffect(() => {
    if (!user?.id || countyFilled.current || !marks.length) return;
    countyFilled.current = true;
    const saved = marksRef.current;
    void (async () => {
      const byState = new Map<string, Mark[]>();
      for (const mark of saved) {
        if (mark.lat == null || mark.lon == null || !mark.state || !countyFromPoint(mark)) continue;
        const list = byState.get(mark.state) ?? [];
        list.push(mark);
        byState.set(mark.state, list);
      }
      for (const [state, list] of byState) {
        const rows = (await loadCounties(state)) as CountyRec[];
        const have = new Set(marksRef.current.filter((item) => item.category === "county").map((item) => item.id));
        for (const mark of list) {
          const hit = countyContaining(mark.lat as number, mark.lon as number, rows);
          if (!hit || have.has(hit.id)) continue;
          have.add(hit.id);
          const day = mark.visits.map((visit) => visit.visitedOn).filter(Boolean).sort()[0] ?? mark.visitedOn;
          await addRef.current(countyToMark(hit, state), true, day);
        }
      }
    })();
  }, [user?.id, marks.length]);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const tripsRef = useRef(trips);
  tripsRef.current = trips;
  const recordingRef = useRef(recordingId);
  recordingRef.current = recordingId;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  // Stops found from GPS while tracking (the Stops view shows them with your places).
  const [gpsStops, setGpsStops] = useState<GpsStop[]>([]);
  /** What the last travel-log import did, shown at the top of your places until dismissed. */
  const [importSaid, setImportSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    let dead = false;
    const load = () =>
      listStops()
        .then((rows) => {
          if (dead) return;
          const waiting = pendingStops().filter((p) => !rows.some((r) => r.id === p.id));
          setGpsStops([...waiting, ...rows]);
        })
        .catch(() => {
          if (!dead) setGpsStops((cur) => (cur.length ? cur : pendingStops()));
        });
    void flushStops().finally(load);
    const retry = () => void flushStops();
    const timer = keepTicking(retry, 60_000);
    window.addEventListener("online", retry);
    return () => {
      dead = true;
      window.clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [user?.id]);
  const userIdRef = useRef("");
  userIdRef.current = user?.id ?? "";
  // Once a day: a memory from this day in an earlier year, if there is one.
  const remindedRef = useRef(false);
  useEffect(() => {
    if (remindedRef.current || !marks.length) return;
    remindedRef.current = true;
    void remindOnThisDay(marks);
  }, [marks]);
  // Unread messages and thumbs-up, checked while signed in.
  useEffect(() => {
    if (!user?.id) return;
    return startChatChecks(user.id);
  }, [user?.id]);
  // Chat streak reminders: redone when the app opens, every so often, and when it goes to the background
  // (just after you've sent something, so a reminder you've answered is taken back).
  useEffect(() => {
    if (!user?.id || !nativeApp) return;
    const redo = () => void import("@/lib/streak-alerts").then(({ refreshStreakAlerts }) => refreshStreakAlerts()).catch(() => {});
    redo();
    const t = window.setInterval(redo, 15 * 60_000);
    document.addEventListener("visibilitychange", redo);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", redo);
    };
  }, [user?.id]);
  // A message notification tapped: straight into that chat (a thumbs-up one: the Friends tab).
  useEffect(() => {
    if (!user?.id) return;
    return onNotificationOpen((key) => {
      if (key === "likes") {
        setMailOpen(false);
        setTab("friends");
        if (sheet < 40) setSheet(50);
        return;
      }
      const [kind, id] = key.split(":");
      if ((kind !== "friend" && kind !== "group") || !id) return;
      setMailThread({ kind, id });
      setMailOpen(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  // A message push with the app open: the unread counts (and any notification) right away.
  useEffect(() => {
    if (!user?.id) return;
    return onMessagePush(() => void useChat.getState().refresh());
  }, [user?.id]);
  // The home-screen widget (Android): today's new places, this month's points, tracking.
  useEffect(() => {
    if (!user?.id) return;
    updateWidget(marks, trackTravel);
  }, [marks, trackTravel, user?.id]);
  // The tracking notification: today's tally and the next county, kept current
  // (only sent on when the words change, about once a mile at most).
  useEffect(() => {
    if (!nativeApp) return;
    if (!locating) {
      clearTrackNote();
      return;
    }
    if (!trackTravel) {
      setTrackNote("Sharing your location", "With the friends you picked.");
      return;
    }
    const today = localDay(Date.now());
    const added = marks.filter((mark) => mark.visits.some((visit) => visit.visitedOn === today));
    const title = noteTitle(
      added.length,
      added.reduce((sum, mark) => sum + (mark.points || 0), 0),
      todayMiles(),
    );
    const text = nextUp
      ? `Next new county: ${nextUp.name}, ${nextUp.state} · ${nextUp.miles < 1 ? "under a mile" : `${Math.round(nextUp.miles)} mi ${nextUp.toward}`}`
      : "Adding towns, counties, roads, and places as you go.";
    setTrackNote(title, text);
  }, [locating, trackTravel, marks, nextUp, tracker]);
  // Its buttons: "Stop tracking" (the location service already stopped) and "I'm here".
  useEffect(
    () =>
      onTrackNote({
        stopped: () => {
          setTrackTravel(false);
          setShareOnly(false);
        },
        here: () => setHereOpen(true),
      }),
    [setTrackTravel, setShareOnly],
  );
  // Tracking tells you what it added: make sure the phone lets it.
  useEffect(() => {
    if (user?.id && trackTravel) void askNotifyOnce();
  }, [trackTravel, user?.id]);
  const unreadTotal = useChat(
    (state) =>
      Object.values(state.summary.friends).reduce((a, b) => a + b, 0) +
      Object.values(state.summary.groups).reduce((a, b) => a + b, 0) +
      state.summary.likes,
  );
  // The nearest county still to get, rechecked every half mile or minute of travel.
  useEffect(() => {
    if (!trackTravel || !tracker) {
      if (!trackTravel) {
        nextAsk.current++;
        setNextUp(null);
      }
      return;
    }
    const meta = metaRef.current;
    if (!meta) return;
    const last = nextAt.current;
    const moved = last ? Math.hypot((tracker.lon - last.lon) * 53, (tracker.lat - last.lat) * 69) : Infinity;
    if (last && moved < 0.5 && Date.now() - last.t < 60000) return;
    nextAt.current = { lat: tracker.lat, lon: tracker.lon, t: Date.now() };
    const ask = ++nextAsk.current;
    const saved = new Set(marksRef.current.map((mark) => mark.id));
    void nextCounty(tracker.lat, tracker.lon, meta.states, saved).then((hit) => {
      // Newest look wins; a rerun before it lands (the next fix) doesn't drop it.
      if (ask === nextAsk.current) setNextUp(hit);
    });
  }, [tracker, trackTravel, marks.length]);

  // The screen stays on in Drive mode, except when it turned itself on and the
  // phone isn't plugged in (then it goes off as usual: the biggest battery use there is).
  const driveAwake = !driveAuto || charging;
  const driveAwakeRef = useRef(driveAwake);
  driveAwakeRef.current = driveAwake;
  useEffect(() => {
    if (!driving) return;
    startDriveScreen(driveAwakeRef.current);
    return () => {
      void stopDriveScreen();
    };
  }, [driving]);
  useEffect(() => {
    if (driving) setDriveScreenAwake(driveAwake);
    else setDriveAuto(false);
  }, [driving, driveAwake]);

  useEffect(() => {
    if (!driving) return;
    return pushBack(() => {
      endDrive();
      return true;
    });
  }, [driving]);

  useEffect(() => {
    if (driving) return;
    setMph(null);
    speedSample.current = null;
  }, [driving]);

  // Speed, heading and map zoom from the last minute of fixes (src/lib/motion.ts).
  const { autoDrive, headingUp, voice, mapsAhead } = useDrive();
  // Maps saved ahead (Settings › Offline maps): the state you're in, and the
  // ones close by or the way you're going. Looks every 10 minutes at most.
  const mapsAheadWas = useRef(mapsAhead);
  useEffect(() => {
    const changed = mapsAheadWas.current !== mapsAhead;
    mapsAheadWas.current = mapsAhead;
    const fix = tracker ?? you;
    const atlas = metaRef.current;
    if (!fix || !atlas || mapsAhead === "off" || document.visibilityState !== "visible") return;
    void saveMapsAhead(fix, (speedMph() ?? 0) >= 10 ? heading() : null, atlas.states, mapsAhead, changed);
  }, [tracker, you, mapsAhead]);
  // Name that county, state trivia, the state line guess (src/components/drive-games.tsx).
  const quiz = useDriveGames({ driving, fix: tracker, states: meta?.states ?? null });
  // Nothing covers the map or asks for a tap on the move (src/lib/quiet-drive.ts).
  const onTheMove = useQuietDrive((s) => s.driving && s.moving);
  const parked = useQuietDrive((s) => s.parked);
  const holdCards = driving && !parked;
  useEffect(() => {
    setQuietDriving(driving);
    if (!driving) return;
    const timer = window.setInterval(() => tickQuiet(), 2000);
    return () => window.clearInterval(timer);
  }, [driving]);
  const [driveBearing, setDriveBearing] = useState<number | null>(null);
  const [driveZoom, setDriveZoom] = useState<number>(15);
  /** Bumped as fixes come in, so speed-based things update between tracker repaints. */
  const [motionTick, setMotionTick] = useState(0);
  useEffect(() => {
    if (!tracker) return;
    const speed = speedMph();
    if (driving) {
      if (speed != null && speed < 130) setMph(Math.round(speed));
      setDriveZoom((cur) => zoomForSpeed(speed, cur));
      const going = heading();
      // Only turn the map for a clear change in direction, and not while (nearly) stopped.
      if (going != null && (speed ?? 0) >= 5) setDriveBearing((cur) => (cur == null || turnBetween(cur, going) >= 8 ? Math.round(going) : cur));
    }
  }, [driving, tracker, motionTick]);
  useEffect(() => {
    if (driving) tickQuiet();
  }, [driving, tracker, motionTick]);

  // Drive mode on by itself: tracking, the app on screen, and 15 mph or more
  // for a minute. Off again after 5 minutes parked (only if it turned itself
  // on). Done while moving keeps it off until you've stopped for a while.
  const autoEntered = useRef(false);
  const autoSnoozed = useRef(false);
  useEffect(() => {
    if (!autoDrive || !trackTravel || !tracker) return;
    const moving = speedMph(60_000, true);
    const parked = speedMph(5 * 60_000, true);
    if (autoSnoozed.current && parked != null && parked < 3) autoSnoozed.current = false;
    if (!driving && !autoSnoozed.current && document.visibilityState === "visible" && moving != null && moving >= 15) {
      autoEntered.current = true;
      setDriveAuto(true);
      setDriving(true);
    } else if (driving && autoEntered.current && parked != null && parked < 3) {
      autoEntered.current = false;
      setDriveAuto(false);
      setDriving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracker, motionTick, autoDrive, trackTravel]);
  // The dashboard covers part of the map: you and the road go in the bigger
  // free piece (beside it with the phone sideways, under it upright). Facing
  // the way you're going, you sit lower in it, so more of the road ahead shows.
  const driveCard = useRef<HTMLDivElement>(null);
  const [drivePad, setDrivePad] = useState<{ top: number; left: number; right: number; bottom: number } | null>(null);
  useEffect(() => {
    const card = driveCard.current;
    const host = card?.parentElement?.parentElement;
    if (!driving || !card || !host) {
      setDrivePad(null);
      return;
    }
    const measure = () => {
      const box = host.getBoundingClientRect();
      const at = card.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const beside = Math.max(0, box.right - at.right);
      const under = Math.max(0, box.bottom - at.bottom);
      const sideBySide = beside * box.height > under * box.width;
      const freeHeight = sideBySide ? box.height : under;
      const ahead = headingUp ? Math.round(freeHeight * 0.3) : 0;
      const next = sideBySide
        ? { top: ahead, left: Math.round(at.right - box.left), right: 0, bottom: 0 }
        : { top: Math.round(at.bottom - box.top) + ahead, left: 0, right: 0, bottom: 0 };
      setDrivePad((cur) => (cur && cur.top === next.top && cur.left === next.left ? cur : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(card);
    watch.observe(host);
    return () => watch.disconnect();
  }, [driving, headingUp]);

  function endDrive() {
    // Turned off by hand while still moving: don't turn straight back on.
    if ((speedMph() ?? 0) >= 5) autoSnoozed.current = true;
    autoEntered.current = false;
    setDriveAuto(false);
    setDriving(false);
  }

  // Coming up ahead: unvisited places in the direction you're going (Drive
  // mode, or the voice set to Everything). At most every half mile or minute.
  const [ahead, setAhead] = useState<Ahead[]>([]);
  // Which car you're in (Drive mode): a small line, tap to switch. From the car-care boards.
  const [cars, setCars] = useState<import("@/lib/boards").MyCar[]>([]);
  const [carMenu, setCarMenu] = useState(false);
  useEffect(() => {
    if (!driving || !user?.id) {
      setCarMenu(false);
      return;
    }
    let live = true;
    void import("@/lib/boards")
      .then(({ myCars }) => myCars())
      .then((rows) => live && setCars(rows))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [driving, user?.id]);
  async function pickCar(row: import("@/lib/boards").MyCar) {
    setCarMenu(false);
    setCars((cur) => cur.map((car) => ({ ...car, driving: car.boardId === row.boardId && car.carId === row.carId })));
    try {
      const { driveCar } = await import("@/lib/boards");
      await driveCar({ data: { boardId: row.boardId, carId: row.carId, today: localDay(Date.now()) } });
    } catch {
      // Shown as picked; the next look puts it right.
    }
  }
  // Weather ahead (Drive mode): the next hour along the way you're going.
  const [weather, setWeather] = useState<WeatherAhead | null>(null);
  const weatherSaid = useRef("");
  useEffect(() => {
    if (!driving || !tracker || document.visibilityState !== "visible") return;
    const speed = speedMph() ?? 0;
    const going = speed >= 10 ? heading() : null;
    let live = true;
    void weatherAhead(tracker, going, speed).then((result) => {
      if (!live || !result) return;
      setWeather(result);
      // Said once per change (and not again for the same patch every 15 minutes).
      const key = result.heads ? `${result.kind}` : "";
      if (key && key !== weatherSaid.current) {
        const line = weatherSpeech(result);
        if (line) announce(line, "highlights", true);
      }
      weatherSaid.current = key;
    });
    return () => {
      live = false;
    };
  }, [driving, tracker]);
  const aheadAt = useRef<{ lat: number; lon: number; t: number } | null>(null);
  const aheadSaid = useRef(new Set<string>());
  const aheadAsk = useRef(0);
  useEffect(() => {
    const fix = tracker;
    const atlas = metaRef.current;
    if (!fix || !atlas || !trackTravel || !(driving || voice === "all")) {
      if (!driving) setAhead([]);
      return;
    }
    const going = heading();
    if (going == null || (speedMph() ?? 0) < 10) return;
    const prev = aheadAt.current;
    if (prev && Date.now() - prev.t < 60_000 && milesBetween(prev.lat, prev.lon, fix.lat, fix.lon) < 0.5) {
      // Between refreshes: count the miles down, and give a heads-up close by.
      setAhead((cur) => cur.map((place) => ({ ...place, miles: Math.round(milesBetween(fix.lat, fix.lon, place.lat ?? fix.lat, place.lon ?? fix.lon) * 10) / 10 })));
      return;
    }
    aheadAt.current = { lat: fix.lat, lon: fix.lon, t: Date.now() };
    // Newest look wins (a slow first look can't land over a later one).
    const ask = ++aheadAsk.current;
    void comingUp(fix, going, atlas.states, new Set(marksRef.current.map((mark) => mark.id))).then((rows) => {
      if (ask === aheadAsk.current) setAhead(rows);
    });
  }, [tracker, motionTick, driving, voice, trackTravel]);
  useEffect(() => {
    const next = ahead[0];
    if (!next || next.miles > 2 || aheadSaid.current.has(next.id)) return;
    aheadSaid.current.add(next.id);
    announce(`Coming up: ${next.name}, in ${next.miles < 1 ? "less than a mile" : `${Math.round(next.miles)} miles`}.`, "all");
  }, [ahead]);

  const [sendPlace, setSendPlace] = useState<Mark | null>(null);
  const [fitTo, setFitTo] = useState<{ tick: number; points: [number, number][]; maxZoom: number; bottom?: number } | null>(null);

  /** "I'm here" from Drive: the name of the spot, worked out when it opens. */
  const [hereLabel, setHereLabel] = useState<string | null>(null);
  useEffect(() => {
    if (!hereOpen) {
      setHereLabel(null);
      return;
    }
    const fix = tracker ?? you;
    if (!fix) return;
    let live = true;
    void nameHere(fix, marks).then((spot) => live && setHereLabel(spot.label + (spot.state ? `, ${spot.state}` : "")));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hereOpen]);

  /** A group from the Stops view on the map (its name and count replace the card at the top). */
  const [group, setGroup] = useState<{ label: string; spots: GroupSpot[] } | null>(null);
  /** The GPS stop tapped on the map, shown in that card. */
  const [groupPick, setGroupPick] = useState<GroupSpot | null>(null);
  const groupDots = useMemo(() => group?.spots ?? [], [group]);
  function showGroup(label: string, spots: GroupSpot[]) {
    setTripRoutes(null);
    setGroup({ label, spots });
    setGroupPick(spots.length === 1 && spots[0]?.kind === "stop" ? spots[0] : null);
    setSheetInstant(true);
    setSheet(8);
    window.setTimeout(() => setSheetInstant(false), 80);
    const points = spots.map((s) => [s.lon, s.lat] as [number, number]);
    if (points.length) window.setTimeout(() => setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points, maxZoom: points.length > 1 ? 11 : 15 })), 350);
  }
  useEffect(() => {
    if (!group) return;
    return pushBack(() => {
      setGroup(null);
      setGroupPick(null);
      return true;
    });
  }, [group]);

  /** Draw trip routes on the map and fit them in view. */
  function showRoutes(
    label: string,
    routes: { color: string; lines: [number, number][][]; dots?: [number, number][] }[],
    legend?: { name: string; color: string }[],
    maxZoom = 11,
  ) {
    setGroup(null);
    setGroupPick(null);
    setTripRoutes({ label, routes, legend });
    // Fit the routes driven; stops only when there's no route yet.
    const driven = routes.flatMap((route) => route.lines.flat());
    const points = driven.length ? driven : routes.flatMap((route) => route.dots ?? []);
    setSheetInstant(true);
    setSheet(8);
    window.setTimeout(() => setSheetInstant(false), 80);
    // Once the map has taken the space the menu gave up.
    if (points.length) window.setTimeout(() => setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points, maxZoom })), 350);
  }

  async function noteTrip(poiId: string) {
    const tripId = recordingRef.current;
    if (!tripId) return;
    const trip = tripsRef.current.find((item) => item.id === tripId);
    if (!trip || trip.stops.some((stop) => stop.poiId === poiId)) return;
    const stop = { id: `stop:${crypto.randomUUID()}`, poiId };
    tripsRef.current = tripsRef.current.map((item) => (item.id === tripId ? { ...item, stops: [...item.stops, stop] } : item));
    setTrips(tripsRef.current);
    await vaultTripStop(tripId, poiId, true).catch(() => setError("Couldn't add that place to the trip."));
  }

  // Friend distances (only if you've switched them on): your rough spot, from the last
  // location the app saw, when the app opens or comes back. It never asks for a location.
  useEffect(() => {
    const send = () => {
      if (document.visibilityState !== "visible") return;
      void import("@/lib/friend-distance-spot").then(({ keepDistanceSpot }) => keepDistanceSpot());
    };
    send();
    document.addEventListener("visibilitychange", send);
    return () => document.removeEventListener("visibilitychange", send);
  }, []);

  useEffect(() => {
    if (!locating) return;
    // Sharing only: the position goes to friends, but no places are added and no miles logged.
    const adding = trackTravel;
    if (!nativeApp && (typeof navigator === "undefined" || !navigator.geolocation)) {
      setTrackTravel(false);
      setShareOnly(false);
      setError("This device can't share a location.");
      return;
    }
    let dead = false;
    let last: Fix | null = null;
    let busy = false;
    let lastDotAt = 0;
    const pending: Fix[] = [];
    let passSeeded = false;
    const passInside = new Set<string>();
    function noteAgain(marksHere: Mark[], justAdded: Mark[] = []) {
      for (const mark of justAdded) passInside.add(mark.id);
      if (!passSeeded) {
        for (const mark of marksHere) passInside.add(mark.id);
        passSeeded = true;
        return [] as Mark[];
      }
      const now = new Set([...marksHere, ...justAdded].map((mark) => mark.id));
      const entered = marksHere.filter((mark) => !passInside.has(mark.id));
      for (const mark of entered) passInside.add(mark.id);
      for (const id of passInside) if (!now.has(id)) passInside.delete(id);
      return entered;
    }

    let trackerT = 0;
    function paintTracker(fix: Fix, force = false) {
      const now = Date.now();
      // Never back to an older spot (fixes read back from the phone's log can be).
      const t = fix.t ?? now;
      if (t < trackerT) return;
      // In the background nothing is drawn: a look every 20 s keeps the next county
      // and the notification current without redrawing the app every 8.
      const every = document.visibilityState === "hidden" ? 20_000 : 8000;
      if (!force && now - lastDotAt < every) return;
      lastDotAt = now;
      trackerT = t;
      setTracker(fix);
    }

    async function run(fix: Fix) {
      const atlas = metaRef.current;
      if (!atlas || dead) return;
      if (last && milesBetween(last.lat, last.lon, fix.lat, fix.lon) < 0.08) return;
      last = fix;
      const saved = new Set(marksRef.current.map((mark) => mark.id));
      const statesBefore = new Set(marksRef.current.map((mark) => mark.state).filter(Boolean));
      const visited: Mark[] = [];
      const again: Mark[] = [];
      const found = await collectPassed(fix, atlas.states, saved, recordingRef.current ? visited : undefined, again);
      if (dead) return;
      if (!found.length && !visited.length && !again.length) return;
      // A fix read back from the phone's log keeps the day it was taken.
      const day = fix.t && localDay(fix.t) !== localDay(Date.now()) ? localDay(fix.t) : null;
      const added: Mark[] = [];
      for (const mark of found) {
        saved.add(mark.id);
        // Dated (today, or the day the fix was taken) so it's clear when this visit was.
        if (await addRef.current(mark, true, day ?? localDay(fix.t ?? Date.now()))) added.push(mark);
      }
      for (const mark of visited) await noteTrip(mark.id);
      const reentered: Mark[] = [];
      // Places just added count as where you are, so the next fix inside them isn't "entering again".
      for (const mark of noteAgain(again, found)) if (await revisitRef.current(mark, day)) reentered.push(mark);
      if (!added.length && !reentered.length) return;
      const label = added.length
        ? added.length === 1
          ? `Added ${added[0]?.name}`
          : `Added ${added.length} places from the drive`
        : reentered.length === 1
          ? `Visited ${reentered[0]?.name} again`
          : `Visited ${reentered.length} places again`;
      setPassedNote(label);
      if (added.length) void notifyPlacesAdded(added);
      if (added.length) speakAdded(added, statesBefore);
      if (added.length) void checkWishes();
    }

    let waited = 0;
    async function pump() {
      if (busy || dead) return;
      // Not before saved places and trips have loaded, and a trip that was
      // recording is recording again: otherwise places already saved look new
      // and the trip misses its stops.
      const resuming = tripsRef.current.some((trip) => trip.recording) && !recordingRef.current && waited < 50;
      if (!loadedRef.current || resuming) {
        waited += 1;
        window.setTimeout(() => void pump(), 400);
        return;
      }
      const next = pending.shift();
      if (!next) return;
      busy = true;
      try {
        await run(next);
      } finally {
        busy = false;
        if (pending.length) void pump();
      }
    }

    // Low battery: tracking eases off (the effect restarts with gentler settings).
    // Only while the app is on screen: Android won't let the location service
    // start again from the background, so a restart there could end tracking.
    let lastBattery = 0;
    function checkBattery(force = false) {
      if (!nativeApp || (!force && Date.now() - lastBattery < 3 * 60_000)) return;
      lastBattery = Date.now();
      void batteryInfo().then((info) => {
        if (dead) return;
        setCharging(!!info?.charging);
        if (document.visibilityState !== "visible") return;
        setLowPower((cur) => lowPowerNext(cur, info));
      });
    }
    checkBattery(true);
    const batteryOnShow = () => {
      if (document.visibilityState === "visible") checkBattery(true);
    };
    document.addEventListener("visibilitychange", batteryOnShow);

    let lastShare = 0;
    let lastSharedT = 0;
    // Whether a friend is looking right now (the server says, each time): every
    // 12 s then, and every 2 minutes otherwise (enough to stay "live" for them).
    let watched = true;
    /** The newest point friends already have, and whether the next send must be the whole trail. */
    let sentUpTo = 0;
    let needFull = true;
    function shareLive(force = false) {
      if (!useLiveShare.getState().viewers.length) {
        if (lastShare) {
          lastShare = 0;
          lastSharedT = 0;
          sentUpTo = 0;
          needFull = true;
          void clearLiveTrail({ data: { deviceId: deviceId() } }).catch(() => {});
        }
        return;
      }
      const now = Date.now();
      if (!force && now - lastShare < (watched ? 12_000 : 120_000)) return;
      // One fix is enough for the marker. The line appears once there's a second point.
      const here = useGhost.getState().live.at(-1);
      // Nothing new (parked): just keep the trail from timing out for friends
      // (3 minutes), instead of re-sending the same points every 12 seconds.
      if (!force && here?.t != null && here.t === lastSharedT && now - lastShare < 60_000) return;
      // Friends see the last 12 hours (whatever your own map keeps), fitted into what the server takes.
      // After the first send, only the points since the last one go (the server adds them on): the whole
      // trail every 12 seconds was most of the app's mobile data while someone watched.
      const all = freshPoints(useGhost.getState().live, LIVE_SHARE_HOURS);
      const delta = !force && !needFull && sentUpTo > 0;
      const fresh = delta ? all.filter((p) => (p.t ?? 0) > sentUpTo) : [];
      const trail = delta ? (fresh.length ? fresh : here ? [here] : []) : fitTrail(all, 600);
      const points = trail.length >= 1 ? trail : here ? [here] : [];
      if (!points.length) return;
      lastShare = now;
      lastSharedT = here?.t ?? 0;
      const packed = points.slice(-600).map((point) =>
        point.brk ? ([point.lat, point.lon, point.t, 1] as const) : ([point.lat, point.lon, point.t] as const),
      );
      const upTo = points[points.length - 1]?.t ?? 0;
      void pushLiveTrail({ data: { points: packed, deviceId: deviceId(), append: delta } })
        .then((res) => {
          const r = res as { watching?: boolean; full?: boolean; ok?: boolean };
          watched = r.watching !== false;
          needFull = r.full === true || r.ok === false;
          sentUpTo = needFull ? 0 : Math.max(sentUpTo, upTo);
        })
        .catch(() => {
          lastShare = 0;
          needFull = true;
        });
    }

    // "Keep the live trail on your account": the whole trail goes up each time, so
    // every 3 minutes (it was every 20 seconds) and when you leave the app.
    let lastCache = 0;
    function shareCache(force = false) {
      if (!useSettings.getState().keepGhost) return;
      const now = Date.now();
      if (now - lastCache < (force ? 20_000 : 180_000)) return;
      const points = thinTrail(freshPoints(useGhost.getState().live, 24), 80);
      if (points.length < 2) return;
      lastCache = now;
      void pushGhostCache({ data: packTrail(points) }).catch(() => {
        lastCache = 0;
      });
    }

    // While the app reads back what the phone logged while it was closed,
    // new fixes wait, so the trail and the places stay in order.
    let catchingUp = false;
    let lastMotionTick = 0;
    const held: Fix[] = [];
    // Fixes from the phone's location service come in time order. One older than
    // the newest already handled is a repeat: coming back to the app, the phone can
    // hand over fixes it had queued after the same stretch was read back from its
    // log. Going over them again doubled that stretch in the day's miles and put a
    // there-and-back in the trail and the trip.
    const serviceFixes = new WeakSet<Fix>();
    let serviceT = 0;
    function push(all: Fix[], forceDot = false) {
      if (catchingUp) {
        held.push(...all);
        return;
      }
      const fixes = all.filter((fix) => {
        if (!serviceFixes.has(fix)) return true;
        const t = fix.t ?? 0;
        if (t < serviceT) return false;
        serviceT = t;
        return true;
      });
      if (!fixes.length) return;
      const latest = fixes.reduce<Fix | null>((best, fix) => (!best || (fix.t ?? 0) >= (best.t ?? 0) ? fix : best), null);
      if (latest) paintTracker(latest, forceDot);
      if (latest) rememberFix(latest);
      // The map's dot follows every fix (the app itself only updates every few seconds):
      // the newest of them, whatever order they came in.
      if (latest) noteLiveFix(latest);
      checkBattery();
      noteMotion(fixes);
      // Speed and heading changed: driving bits look again (at most every 3 s,
      // and in the background only for spoken "coming up"s: no redraws for nothing).
      const motionWanted = document.visibilityState === "visible" || useDrive.getState().voice === "all";
      if (motionWanted && Date.now() - lastMotionTick > 3000) {
        lastMotionTick = Date.now();
        setMotionTick((n) => n + 1);
      }
      useGhost.getState().record(fixes);
      // City squares you're playing fill in along the way.
      feedSquares(fixes);
      shareLive();
      if (!adding) return;
      logDrive(fixes);
      noteTripFixes(recordingRef.current, fixes);
      // Somewhere you stayed 10+ minutes: a stop, named and kept with your account.
      for (const found of noteStopFixes(fixes)) {
        void keepStop(found, metaRef.current?.states ?? []).then((row) =>
          setGpsStops((cur) => [row, ...cur.filter((s) => s.id !== row.id)]),
        );
      }
      shareCache();
      pending.push(...fixes);
      void pump();
    }

    /** The cryptid radar (if you've switched one on) hears every live fix. */
    const radar = (fix: { lat: number; lon: number; t: number; speed?: number | null }) => {
      void import("@/lib/hunt-gadgets").then(({ radarFix }) => radarFix(fix)).catch(() => {});
    };
    const watch = nativeApp
      ? 0
      : navigator.geolocation.watchPosition(
          (pos) => {
            push([{ lat: pos.coords.latitude, lon: pos.coords.longitude }]);
            radar({ lat: pos.coords.latitude, lon: pos.coords.longitude, t: pos.timestamp || Date.now(), speed: pos.coords.speed });
          },
          (err) => {
            if (dead || err.code !== 1) return;
            setTrackTravel(false);
            setShareOnly(false);
            setError("Location is blocked. Allow it for The American Atlas, then turn tracking back on.");
          },
          { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
        );
    async function catchUp() {
      if (!nativeApp || catchingUp || dead) return;
      catchingUp = true;
      let missed: Fix[] = [];
      try {
        missed = await missedFixes();
      } catch {
        missed = [];
      }
      catchingUp = false;
      if (dead) return;
      for (const fix of missed) serviceFixes.add(fix);
      if (missed.length) push(missed, true);
      if (held.length) push(held.splice(0), true);
    }
    if (nativeApp) {
      void Promise.all([import("@capgo/background-geolocation"), nativeDelivery(userIdRef.current, deviceId()), stoppedFromNotification()]).then(([{ BackgroundGeolocation }, delivery, stopped]) => {
        if (dead) return;
        if (stopped) {
          // "Stop tracking" on the notification while the app was closed.
          setTrackTravel(false);
          setShareOnly(false);
          return;
        }
        void BackgroundGeolocation.start(
          {
            // Posting natively (delivery.url) is what keeps the location service
            // running after Android closes the app; every fix also goes into the
            // phone's log, which catchUp() reads when the app opens again.
            ...delivery,
            locationLog: true,
            locationLogMaxEntries: 60000,
            backgroundTitle: "The American Atlas",
            backgroundMessage: adding
              ? "Adding towns, reservations, counties, roads, and places as you go."
              : "Sharing your location with the friends you picked.",
            requestPermissions: true,
            stale: false,
            // Low battery: a fix at most once a minute, and only after moving 250 m.
            // In a City squares game: every 20 m, so a square lights up as you step into it.
            ...(lowPower ? { distanceFilter: 250, minIntervalMs: 60_000 } : { distanceFilter: squaresPlaying ? 20 : 80 }),
          },
          (location, error) => {
            if (dead) return;
            if (error) {
              if (error.code === "NOT_AUTHORIZED" || error.code === "PERMISSION_DENIED") {
                setTrackTravel(false);
                setShareOnly(false);
                setError("Location is blocked. Allow it all the time for The American Atlas, then turn tracking back on.");
              }
              return;
            }
            if (!location) return;
            const t = Number(location.time) || Date.now();
            // A while in the background with nothing to say out loud: the location service has
            // already posted this fix (live sharing) and logged it, and the app catches up on the
            // towns, counties, miles and stops from that log when it's opened. Only the cryptid
            // radar (if it's on) still hears it now.
            if (quietNow() && useDrive.getState().voice === "off") {
              radar({ lat: location.latitude, lon: location.longitude, t, speed: location.speed });
              return;
            }
            if (!catchingUp) noteHandledFix(t);
            const fix: Fix = { lat: location.latitude, lon: location.longitude, t };
            serviceFixes.add(fix);
            push([fix]);
            if (!catchingUp) radar({ lat: fix.lat, lon: fix.lon, t, speed: location.speed });
          },
        );
      });
    }
    const host = window as Window & { atlasPushFixes?: (fixes: Fix[], fromService?: boolean) => void };
    host.atlasPushFixes = (fixes, fromService = false) => {
      if (fromService) for (const fix of fixes) serviceFixes.add(fix);
      push(fixes);
    };
    const refreshDot = () => {
      if (document.visibilityState === "hidden") return;
      void catchUp();
      const queued = takeNativeFixes();
      if (queued.length) push(queued, true);
      void readDeviceLocation()
        .then((fix) => {
          if (dead) return;
          // Tracking already has something newer (the phone answered with a spot it had
          // from before): going back to it would put a jag in the trail and count road twice.
          const newest = latestLiveFix();
          if (newest?.t && (fix.t ?? Date.now()) <= newest.t) return;
          // A rough network position: fine for showing where you are, never for the
          // trail, the miles, or adding places (it can be a town over).
          if (fix.rough) {
            if (!catchingUp) paintTracker(fix, true);
            return;
          }
          if (catchingUp) {
            // (On the phone the log being read back already ends where you are.)
            if (!nativeApp) held.push(fix);
            return;
          }
          paintTracker(fix, true);
          useGhost.getState().record([fix]);
          shareLive();
          if (!adding) return;
          // On the phone the location service's own fixes count the miles; this one
          // is timed by a different clock, so it stays out of that sum.
          if (!nativeApp) logDrive([fix]);
          shareCache();
        })
        .catch(() => {});
    };
    // Straight away, before any new location comes in: where you were last (it's
    // usually where you still are). Parked, the location service sends nothing new.
    const known = lastKnownFix();
    if (known) paintTracker(known, true);
    push(takeNativeFixes());
    refreshDot();
    const beat = keepTicking(() => {
      shareLive();
      // Friend distances (only if you've switched them on), every 10 minutes at most.
      void import("@/lib/friend-distance-spot").then(({ keepDistanceSpot }) => keepDistanceSpot());
    }, 12000);
    const unsubLive = useLiveShare.subscribe((state, prev) => {
      if (state.viewers.join() === prev.viewers.join()) return;
      shareLive(true);
      postNextFix();
    });
    const cacheOnLeave = () => {
      if (adding && document.visibilityState === "hidden") shareCache(true);
    };
    document.addEventListener("visibilitychange", cacheOnLeave);
    window.addEventListener("focus", refreshDot);
    document.addEventListener("visibilitychange", refreshDot);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", cacheOnLeave);
      setTracker(null);
      if (nativeApp) void import("@capgo/background-geolocation").then(({ BackgroundGeolocation }) => BackgroundGeolocation.stop());
      else navigator.geolocation.clearWatch(watch);
      delete host.atlasPushFixes;
      document.removeEventListener("visibilitychange", batteryOnShow);
      window.removeEventListener("focus", refreshDot);
      document.removeEventListener("visibilitychange", refreshDot);
      window.clearInterval(beat);
      unsubLive();
      void clearLiveTrail({ data: { deviceId: deviceId() } }).catch(() => {});
    };
  }, [setTrackTravel, setShareOnly, trackTravel, locating, lowPower, squaresPlaying]);

  async function remove(id: string) {
    const previous = marks;
    setMarks((prev) => prev.filter((item) => item.id !== id));
    setTrips((prev) => prev.map((trip) => ({ ...trip, stops: trip.stops.filter((stop) => stop.poiId !== id) })));
    try {
      await vaultRemoveMark(id);
      noteBadges(badgeViewsFromMarks(previous.filter((item) => item.id !== id)));
      setPendingSync((await readVault()).pending);
    } catch {
      setMarks(previous);
      setError("Couldn't remove that place.");
    }
  }

  async function saveVisits(id: string, visits: Visit[]) {
    const latest = visits[visits.length - 1];
    const apply = (item: Mark) =>
      item.id === id
        ? { ...item, visits, visitedOn: latest?.visitedOn ?? null, note: latest?.note ?? "", photo: latest?.photo ?? "" }
        : item;
    setMarks((prev) => prev.map(apply));
    setFocus((prev) => (prev && prev.id === id ? apply(prev) : prev));
    try {
      await vaultVisits(id, visits);
      noteBadges(badgeViewsFromMarks(marksRef.current.map(apply)));
      setPendingSync((await readVault()).pending);
    } catch {
      setError("Couldn't save those visits.");
    }
  }

  /**
   * Bring back a travel log exported from the Stops view (another phone, or the app's old server):
   * its places with their visits, dates and notes, and its GPS stops. A place already saved gets the
   * visits it doesn't have yet. Returns what happened, in words.
   */
  async function importTravelLog(file: File): Promise<string> {
    const { readTravelLog, findLoggedPlace } = await import("@/lib/import-log");
    const log = readTravelLog(await file.text());
    let added = 0;
    let merged = 0;
    let visits = 0;
    const missed: string[] = [];
    for (const row of log.places) {
      const mark = await findLoggedPlace(row, meta?.states ?? []);
      if (!mark) {
        missed.push(row.name);
        continue;
      }
      const incoming: Visit[] = row.visits.map((v) => ({ ...freshVisit(), visitedOn: v.visitedOn, note: v.note }));
      const have = marksRef.current.find((item) => item.id === mark.id);
      if (have) {
        // Only visits it doesn't have yet (same day and note = the same visit).
        const known = new Set(have.visits.map((v) => `${v.visitedOn ?? ""}|${v.note}`));
        const fresh = incoming.filter((v) => !known.has(`${v.visitedOn ?? ""}|${v.note}`));
        if (!fresh.length) continue;
        const all = [...have.visits, ...fresh]
          .sort((a, b) => (a.visitedOn ?? "").localeCompare(b.visitedOn ?? ""))
          .slice(-12);
        await saveVisits(mark.id, all);
        merged++;
        visits += fresh.length;
        continue;
      }
      const sorted = incoming.sort((a, b) => (a.visitedOn ?? "").localeCompare(b.visitedOn ?? "")).slice(-12);
      const latest = sorted[sorted.length - 1];
      const clean: Mark = { ...mark, visits: sorted, visitedOn: latest?.visitedOn ?? null, note: latest?.note ?? "", photo: "" };
      setMarks((prev) => (prev.some((item) => item.id === clean.id) ? prev : [clean, ...prev]));
      marksRef.current = [clean, ...marksRef.current];
      try {
        await vaultSaveMark(clean);
        added++;
        visits += sorted.length;
      } catch {
        missed.push(row.name);
      }
    }
    noteBadges(badgeViewsFromMarks(marksRef.current));
    setPendingSync((await readVault()).pending);
    // Stops, a hundred at a time (the same file twice doesn't double them: their ids come from time and place).
    // Only stops this account doesn't have yet (an import's stop ids come from their time and place).
    const knownStops = new Set(gpsStops.map((stop) => stop.id));
    const newStops = log.stops.filter((stop) => !knownStops.has(stop.id));
    let stopsSaved = 0;
    for (let i = 0; i < newStops.length; i += 100) {
      const { saved } = await saveStops({ data: { stops: newStops.slice(i, i + 100) } });
      stopsSaved += saved;
    }
    if (newStops.length) setGpsStops((cur) => [...newStops.filter((s) => !cur.some((c) => c.id === s.id)), ...cur].sort((a, b) => b.start - a.start));
    const parts = [
      added ? `${added} ${added === 1 ? "place" : "places"} added` : "",
      merged ? `${merged} already here got more visits` : "",
      visits ? `${visits} ${visits === 1 ? "visit" : "visits"}` : "",
      stopsSaved ? `${stopsSaved} ${stopsSaved === 1 ? "stop" : "stops"}` : "",
    ].filter(Boolean);
    let text = parts.length ? `Imported: ${parts.join(", ")}.` : "Nothing new in that file: it's all here already.";
    if (missed.length) text += ` Couldn't find ${missed.length} on the atlas: ${missed.slice(0, 5).join(", ")}${missed.length > 5 ? "…" : ""}.`;
    return text;
  }

  /** One more visit when tracking enters a place already on the atlas. Twelve is the most kept. */
  async function revisit(mark: Mark, day: string | null) {
    const current = marksRef.current.find((item) => item.id === mark.id);
    if (!current) return false;
    // No visits recorded yet means it was only just added: that was the visit.
    if (!current.visits.length) return false;
    const visits = current.visits;
    if (visits.length >= 12) return false;
    // One visit a day: wobbling GPS at a town or county line, or crossing it back and forth, isn't a new visit.
    const on = day ?? localDay(Date.now());
    if (visits.some((visit) => visit.visitedOn === on)) return false;
    // An undated visit is the first one, from before visits had dates (or a moment
    // ago): counting a second one on top of it the same day isn't a new visit.
    if (visits.length === 1 && !visits[0]?.visitedOn && addedToday.current.has(current.id)) return false;
    await saveVisits(current.id, [...visits, { ...freshVisit(), visitedOn: on }]);
    return true;
  }

  /** Places added during this session today, so their undated first visit counts as today's. */
  const addedToday = useRef(new Set<string>());
  const revisitRef = useRef(revisit);
  revisitRef.current = revisit;

  function maybeTour(snap: { marks: Mark[]; trips: Trip[] }) {
    if (tourChecked.current) {
      if (snap.marks.length || snap.trips.length) {
        localStorage.setItem("atlas-tour", "done");
        setTourOpen(false);
      }
      return;
    }
    tourChecked.current = true;
    if (localStorage.getItem("atlas-tour") === "done") return;
    if (snap.marks.length || snap.trips.length) {
      localStorage.setItem("atlas-tour", "done");
      return;
    }
    setTourStep(0);
    setTourOpen(true);
  }

  function finishTour() {
    localStorage.setItem("atlas-tour", "done");
    setTourOpen(false);
  }

  async function syncAccount() {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new Error("Offline. Places will sync when you have signal.");
    }
    const snap = await refreshVault();
    if (!snap) throw new Error("Couldn't sync the account. Your places are still on this device.");
    setMarks(snap.marks);
    setTrips(snap.trips);
    setProfile(snap.profile);
    setPendingSync(0);
    const rows = await listBadgeProgress().catch(() => badgeViewsFromMarks(snap.marks));
    noteBadges(rows);
  }

  async function makeTrip(name: string) {
    const trip = await vaultCreateTrip(name);
    setTrips((prev) => [{ id: trip.id, name: trip.name, stops: [] }, ...prev.filter((item) => item.id !== trip.id)]);
    setActiveTrip(trip.id);
    return trip.id;
  }

  async function ensureTracking() {
    if (useSettings.getState().trackTravel) return true;
    if (nativeApp) {
      const result = await requestTrackingPermission();
      if (result === "denied") {
        setError("Allow location all the time, then start the trip again.");
        return false;
      }
    }
    setTrackTravel(true);
    return true;
  }

  async function beginRecording(id: string, groupId: string | null = null) {
    setRecordingId(id);
    setActiveTrip(id);
    const now = Date.now();
    setTrips((prev) =>
      prev.map((trip) =>
        trip.id === id
          ? { ...trip, recording: true, startedAt: trip.startedAt ?? now, endedAt: null, groupId: groupId ?? trip.groupId ?? null }
          : trip.recording
            ? { ...trip, recording: false, endedAt: now }
            : trip,
      ),
    );
    if (!groupId) setTab("trips");
    try {
      await setTripRecording({ data: { id, on: true, groupId } });
    } catch {
      setError("Couldn't start that trip.");
    }
  }

  async function startTrip(name: string, groupId: string | null = null) {
    if (!(await ensureTracking())) return;
    const id = await makeTrip(name);
    await beginRecording(id, groupId);
  }

  async function restartTrip(id: string) {
    if (!(await ensureTracking())) return;
    await beginRecording(id);
  }

  async function endTrip() {
    const id = recordingId;
    setRecordingId(null);
    if (!id) return;
    setTrips((prev) => prev.map((trip) => (trip.id === id ? { ...trip, recording: false, endedAt: Date.now() } : trip)));
    // The rest of the route goes up first, so the recap has all of it.
    void flushTripTrack().finally(() => setRecapTrip({ id, justEnded: true }));
    try {
      await setTripRecording({ data: { id, on: false } });
    } catch {
      setError("Couldn't end that trip.");
    }
  }

  async function renameTrip(id: string, name: string) {
    const next = name.trim().slice(0, 80);
    if (!next) return;
    setTrips((prev) => prev.map((trip) => (trip.id === id ? { ...trip, name: next } : trip)));
    try {
      await vaultRenameTrip(id, next);
    } catch {
      setError("Couldn't rename that trip.");
    }
  }

  async function orderStops(tripId: string, stops: TripStop[]) {
    setTrips((prev) => prev.map((trip) => (trip.id === tripId ? { ...trip, stops } : trip)));
    try {
      await vaultOrderStops(tripId, stops);
    } catch {
      setError("Couldn't update that trip.");
    }
  }

  async function dropTrip(id: string) {
    setTrips((prev) => prev.filter((item) => item.id !== id));
    if (activeTrip === id) setActiveTrip(null);
    if (recordingId === id) setRecordingId(null);
    try {
      await vaultDeleteTrip(id);
    } catch {
      setError("Couldn't remove that trip.");
    }
  }

  async function toggleStop(tripId: string, poiId: string, on: boolean) {
    setTrips((prev) =>
      prev.map((trip) => {
        if (trip.id !== tripId) return trip;
        const without = trip.stops.filter((stop) => stop.poiId !== poiId);
        if (!on) return { ...trip, stops: without };
        if (trip.stops.some((stop) => stop.poiId === poiId)) return trip;
        return { ...trip, stops: [...trip.stops, { id: `stop:${crypto.randomUUID()}`, poiId }] };
      }),
    );
    try {
      await vaultTripStop(tripId, poiId, on);
    } catch {
      setError("Couldn't update that trip.");
    }
  }

  const tripLine = useMemo(() => {
    const trip = trips.find((item) => item.id === (recordingId ?? activeTrip));
    if (!trip) return [] as [number, number][];
    const byId = new Map(marks.map((mark) => [mark.id, mark]));
    const line: [number, number][] = [];
    for (const stop of trip.stops) {
      const mark = byId.get(stop.poiId);
      // Counties, roads, states and other large areas only have a middle
      // point, often miles from where you went; joining those drew lines out
      // into nowhere. The line connects the places you actually stop at.
      if (!mark || AREA_KINDS.has(mark.category)) continue;
      if (mark.lon != null && mark.lat != null) line.push([mark.lon, mark.lat]);
    }
    return line;
  }, [activeTrip, marks, recordingId, trips]);

  const photoPins = useMemo(() => {
    const pins: { id: string; poiId: string; lat: number; lon: number; thumb: string; friendId?: string }[] = [];
    if (showPhotos) {
      const byPlace = new Map<string, PhotoInfo>();
      for (const photo of photos) {
        const prev = byPlace.get(photo.poiId);
        if (!prev || (photo.takenAt ?? 0) > (prev.takenAt ?? 0)) byPlace.set(photo.poiId, photo);
      }
      for (const photo of byPlace.values()) {
        const mark = marks.find((item) => item.id === photo.poiId);
        const lat = photo.lat ?? mark?.lat ?? null;
        const lon = photo.lon ?? mark?.lon ?? null;
        if (lat == null || lon == null) continue;
        pins.push({ id: photo.id, poiId: photo.poiId, lat, lon, thumb: photo.thumb });
      }
    }
    if (showFriendPhotos) {
      const seen = new Set<string>();
      for (const photo of sharedShots) {
        const key = `${photo.friendId}:${photo.poiId}`;
        if (seen.has(key) || photo.lat == null || photo.lon == null) continue;
        seen.add(key);
        pins.push({ id: photo.id, poiId: photo.poiId, lat: photo.lat, lon: photo.lon, thumb: photo.thumb, friendId: photo.friendId });
      }
    }
    return pins;
  }, [marks, photos, sharedShots, showPhotos, showFriendPhotos]);

  async function addPlacePhoto(mark: Mark, file: File) {
    const read = await readPhotoFile(file);
    const id = `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const row: PhotoInfo = {
      id,
      poiId: mark.id,
      tripId: tripFor(recordingTrip, mark.id),
      caption: "",
      takenAt: read.gps?.takenAt ?? (file.lastModified || Date.now()),
      lat: mark.lat,
      lon: mark.lon,
      shared: false,
      thumb: read.thumb,
    };
    await savePhoto({
      data: { ...row, image: read.image },
    });
    setPhotos((prev) => [row, ...prev]);
  }

  async function removePlacePhoto(id: string) {
    const previous = photos;
    setPhotos((prev) => prev.filter((photo) => photo.id !== id));
    setViewing((cur) => {
      if (!cur) return cur;
      const list = cur.list.filter((photo) => photo.id !== id);
      if (!list.length) return null;
      const still = list.some((photo) => photo.id === cur.id);
      return { list, id: still ? cur.id : list[0]!.id };
    });
    try {
      if (nativeApp) await deleteLocalPhoto(id).catch(() => {});
      await deletePhoto({ data: id });
    } catch (err) {
      setPhotos(previous);
      setError(err instanceof Error ? err.message : "Couldn't remove that photo.");
    }
  }

  async function locate() {
    if (!meta) return;
    setNearBusy(true);
    setNearNote(null);
    try {
      const fix = await readDeviceLocation();
      setYou(fix);
      if (locating) setTracker(fix);
      const rows = await placesNear(fix, meta.states);
      setNear(rows);
      setNearNote(rows.length ? null : "Nothing in the atlas within 80 miles.");
      setTab("near");
    } catch (err) {
      setNearNote(err instanceof Error ? err.message : "Couldn't read a location.");
    } finally {
      setNearBusy(false);
    }
  }

  const yours = marks.filter((mark) => {
    if (stateAbbr && mark.state !== stateAbbr) return false;
    if (!query.trim()) return true;
    return mark.name.toLowerCase().includes(query.trim().toLowerCase());
  });

  const addRows = useMemo(() => {
    if (category === "route") {
      return roads
        .filter((road) => roadMatches(road, query))
        .sort((a, b) => a.sys.localeCompare(b.sys) || refRank(a.ref) - refRank(b.ref) || a.ref.localeCompare(b.ref));
    }
    return catalog.filter((place) => placeMatches(place, query));
  }, [catalog, category, query, roads]);

  const offers = useMemo(() => {
    if (!stateAbbr) return [];
    const places = loadedPlaces
      .filter((place) => !savedIds.has(place.id))
      .map((place) => {
        const kind = kindFor(place.cat, place.name, place.pts);
        return { ...placeToMark(place, place.cat, stateAbbr), tier: tierForPlace(kind, place.name) };
      });
    const routes = stateRoads
      .filter((road) => !savedIds.has(road.id))
      .map((road) => {
        const kind = kindFor("route", road.name, road.pts, road.sys);
        return { ...roadToMark(road, stateAbbr), tier: tierForKind(kind) };
      });
    return [...routes, ...places];
  }, [loadedPlaces, savedIds, stateAbbr, stateRoads]);

  // Explorer mode's places on the map (not ones you've been to: those are your own pins), and the kinds it hides.
  const explorerOffers = useMemo(() => {
    if (!explorerOn || !explorerAll) return [];
    return explorerAll
      .filter((p) => !savedIds.has(p.id) && (explorerPrivate || p.acc !== "private"))
      .map((p) => ({ ...placeToMark(p, p.category, p.state), tier: p.acc === "public" ? 0 : 1, acc: p.acc }));
  }, [explorerOn, explorerAll, explorerPrivate, savedIds]);
  const explorerHidden = useMemo(() => placeKinds.map((k) => k.id).filter((id) => !isExplorerKind(id)), []);
  const explorerCounts = useMemo(() => {
    const out: Partial<Record<Access, number>> = {};
    for (const p of explorerAll ?? []) out[p.acc] = (out[p.acc] ?? 0) + 1;
    return out;
  }, [explorerAll]);

  const badgeGroups = useMemo(() => {
    const q = badgeQuery.trim().toLowerCase();
    const filtered = q
      ? badges.filter((badge) => badge.name.toLowerCase().includes(q) || badge.detail.toLowerCase().includes(q))
      : badges;
    const groups = new Map<string, BadgeView[]>();
    for (const badge of filtered) {
      const list = groups.get(badge.group) ?? [];
      list.push(badge);
      groups.set(badge.group, list);
    }
    return [...groups.entries()];
  }, [badgeQuery, badges]);

  const legend = useMemo(() => {
    const ids = new Set<string>();
    for (const mark of marks) {
      if (mark.category === "state" || mark.category === "route") continue;
      const id = kindFor(mark.category, mark.name, mark.points, mark.sys);
      if (!id.startsWith("route")) ids.add(id);
    }
    if (stateAbbr && viewBase != null) {
      for (const offer of offers) {
        if (offer.category === "route") continue;
        const id = kindFor(offer.category, offer.name, offer.points, offer.sys);
        if (kindVisible(offer.tier ?? 2, viewZoom, viewBase)) ids.add(id);
      }
    }
    return placeKinds.filter((kind) => kind.legend && ids.has(kind.id));
  }, [marks, offers, stateAbbr, viewBase, viewZoom]);

  const cardOnly = mapCard && focus != null;
  // The map's controls tucked away: by the arrow, while moving the map, or for a place card (settings).
  const tucked = controlsTucked || (tuckOnMove && handMoving) || (tuckWithCard && cardOnly && !peekForCard);
  useEffect(() => {
    if (!cardOnly) setPeekForCard(false);
  }, [cardOnly]);

  // The tab bar: Map (the menu tucked away), Chats, Boards, and You (the menu up).
  // The hunt has its own map: no tab bar, no atlas buttons (its card has the way out).
  const tabsOn = Boolean(user?.id) && !driving && !hunting;
  const lastSheetUp = useRef(50);
  useEffect(() => {
    if (sheet > 12) lastSheetUp.current = sheet;
  }, [sheet]);
  const activeTab: AppTab = mailOpen ? "chats" : boardsOpen && boardsTabbed ? "boards" : sheet > 12 && !cardOnly ? "you" : "map";
  // You is open: the map's controls (top and bottom) step aside.
  const youOpen = activeTab === "you";
  function pickTab(next: AppTab) {
    setGhostOpen(false);
    if (next !== "chats") {
      setMailOpen(false);
      setMailThread(null);
    }
    if (next !== "boards") {
      setBoardsOpen(false);
      setBoardsTabbed(false);
      setBoardFocus(null);
    }
    if (next === "map") {
      if (cardOnly) closeCard();
      setSheet(8);
    } else if (next === "you") {
      // A place card up: back to the list it came from (or the menu as it was).
      if (cardOnly) {
        const toList = Boolean(listBack);
        closeCard();
        if (!toList) setSheet(lastSheetUp.current);
        return;
      }
      // Already up: tapping again makes it taller (or back to half).
      if (activeTab === "you") setSheet(sheet >= 80 ? 50 : 100);
      else setSheet(sheet > 12 ? sheet : lastSheetUp.current);
    } else if (next === "chats") {
      setMailOpen(true);
    } else {
      setBoardFocus(null);
      setBoardsTabbed(true);
      setBoardsOpen(true);
    }
  }
  /** Hold a friend's face: where they are (if they share it), otherwise their page. */
  function holdFace(id: string, name: string) {
    const pin = livePins.find((item) => item.id === id);
    if (pin) {
      setSpot({ id: `friend:${id}`, lat: pin.lat, lon: pin.lon, from: null, sheet, label: `${name} · ${pin.live ? "live now" : `seen ${seenAgo(pin.seenAt)}`}` });
      setSheetInstant(true);
      setSheet(8);
      window.setTimeout(() => setSheetInstant(false), 80);
    } else {
      setFriendId(id);
      setTab("friends");
      setSheet(58);
    }
  }

  // Driving: a tapped place's card fills the screen and closes on its own after
  // 12 seconds untouched (any touch on it starts the count again).
  const [cardTouch, setCardTouch] = useState(0);
  useEffect(() => {
    if (!driving || !cardOnly) return;
    const timer = window.setTimeout(() => closeCard(), 12000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driving, cardOnly, focus?.id, cardTouch]);

  // Trails belong to the signed-in account: load its copy, keep 24 hours of
  // live trail (the slider only changes what's drawn), and sync saved trails
  // when the app comes back online or into view.
  const ghostUserId = user?.id ?? null;
  useEffect(() => {
    loadGhost(ghostUserId);
    switchDriveLog(ghostUserId);
  }, [ghostUserId]);
  useEffect(() => {
    const prune = window.setInterval(() => useGhost.getState().prune(GHOST_KEEP_HOURS), 30_000);
    const sync = () => {
      if (document.visibilityState === "visible") void syncGhost();
      // Going to the background: send today's miles so other devices see them.
      else void flushDriveLog();
    };
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(prune);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  // Joined across gaps up to a few hundred miles (lost signal, screen off); a longer jump, like a flight, stays split.
  const ghostLiveLines = useMemo(() => trailLines(freshPoints(ghostLive, ghostHours), 300), [ghostHours, ghostLive]);
  const ghostSavedLines = useMemo(
    () =>
      ghostSaved
        .filter((trail) => !ghostHidden.includes(trail.id))
        .map((trail) => ({
          id: trail.id,
          focus: ghostFocus === trail.id,
          lines: trailLines(trail.points, 300),
        })),
    [ghostFocus, ghostHidden, ghostSaved],
  );

  useEffect(() => {
    if (isMarkerIcon(profile.markerIcon)) setMarkerIcon(profile.markerIcon);
    if (isMarkerColor(profile.markerColor)) setMarkerColor(profile.markerColor);
  }, [profile.markerColor, profile.markerIcon, setMarkerColor, setMarkerIcon]);

  useEffect(() => {
    if (!addedFlash) return;
    const timer = window.setTimeout(() => setAddedFlash(null), 4500);
    return () => window.clearTimeout(timer);
  }, [addedFlash]);

  useEffect(() => {
    // On the move they wait, and get their time on screen once you've stopped.
    if (!pops.length || onTheMove) return;
    const timer = window.setTimeout(() => setPops((queue) => queue.slice(1)), 3400);
    return () => window.clearTimeout(timer);
  }, [pops, onTheMove]);

  // The spotlit place's card closed: back into the chat it came from. Another place picked: just drop it.
  useEffect(() => {
    // An "I'm here" spot has no place card: it stays until it's closed (or another place is picked).
    if (!spot || selected === spot.id || (spot.label && selected === null)) return;
    setSpot(null);
    if (selected === null && spot.from && spot.viaMail) {
      setMailThread(spot.from);
      setMailOpen(true);
    } else if (selected === null && spot.from) {
      setTab("friends");
      setResumeChat(spot.from);
      setSheetInstant(true);
      setSheet(spot.sheet);
      window.setTimeout(() => setSheetInstant(false), 80);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, spot]);

  /** Close an "I'm here" spot: back into the chat it came from, if it came from one. */
  function closeSpot() {
    const was = spot;
    setSpot(null);
    if (!was?.from) return;
    if (was.viaMail) {
      setMailThread(was.from);
      setMailOpen(true);
    } else {
      setTab("friends");
      setResumeChat(was.from);
      setSheetInstant(true);
      setSheet(was.sheet);
      window.setTimeout(() => setSheetInstant(false), 80);
    }
  }

  const sheetBack = useRef<() => boolean>(() => false);
  sheetBack.current = () => {
    if (spot?.label) {
      closeSpot();
      return true;
    }
    // A place card (from the list or the map) closes first, at any sheet height.
    if (focus || mapCard || roadBack) {
      closeCard();
      return true;
    }
    if (sheet > 20) {
      if (tab === "friends" && friendId) {
        setFriendId(null);
        setFriendLines([]);
        setFriendLive(null);
        return true;
      }
      setSheetInstant(true);
      setSheet(8);
      window.setTimeout(() => setSheetInstant(false), 80);
      return true;
    }
    if (ghostOpen) {
      setGhostOpen(false);
      return true;
    }
    // Zoomed in past a state's view: back to the whole state first, then the country.
    if (stateAbbr && viewBase != null && viewZoom > viewBase + 0.3) {
      setFocusTick((n) => n + 1);
      return true;
    }
    if (stateAbbr || mapAway) {
      chooseState(null);
      setHomeTick((n) => n + 1);
      return true;
    }
    return false;
  };
  useEffect(() => pushBack(() => sheetBack.current()), []);

  useEffect(() => {
    if (!user?.id) return;
    void useLiveShare.getState().load().catch(() => {});
  }, [user?.id]);

  const settingsReady = useRef(false);
  useEffect(() => {
    let dead = false;
    settingsReady.current = false;
    const userId = user?.id;
    if (!userId) return;
    loadAccountSettings()
      .then(async (saved) => {
        if (dead) return;
        // This device last held another account's choices: start from the defaults, never copy them over.
        const owner = settingsOwner();
        const fromOther = owner !== null && owner !== userId;
        if (fromOther) resetAccountChoices();
        if (Object.keys(saved).length) useSettings.getState().apply(saved);
        else if (!fromOther) await saveAccountSettings({ data: pickSettings(useSettings.getState()) }).catch(() => {});
        if (dead) return;
        setSettingsOwner(userId);
        settingsReady.current = true;
        if (!useSettings.getState().keepGhost) return;
        const packed = await pullGhostCache().catch(() => []);
        if (dead || !packed.length) return;
        mergeLiveCache(
          packed.map((point) =>
            point[3] === 1 ? { lat: point[0], lon: point[1], t: point[2], brk: true } : { lat: point[0], lon: point[1], t: point[2] },
          ),
        );
      })
      .catch(() => {
        // Offline: changes still upload later if these are already this account's choices.
        if (!dead && settingsOwner() === userId) settingsReady.current = true;
      });
    return () => {
      dead = true;
    };
  }, [user?.id]);

  useEffect(() => {
    let timer = 0;
    const unsub = useSettings.subscribe((state, prev) => {
      if (!settingsReady.current || sameSettings(state, prev)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void saveAccountSettings({ data: pickSettings(useSettings.getState()) }).catch(() => {});
      }, 700);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [user?.id]);

  const resumedTrip = useRef(false);
  useEffect(() => {
    if (resumedTrip.current) return;
    const live = trips.find((trip) => trip.recording);
    if (!live) return;
    resumedTrip.current = true;
    setRecordingId(live.id);
    setActiveTrip(live.id);
  }, [trips]);

  // Friends sharing with me. Checked every 12 seconds while someone is live
  // and the app is on screen, every 45 seconds otherwise, every 90 in the
  // background. A friend who starts sharing gets a phone notification.
  useEffect(() => {
    if (!user?.id) return;
    let dead = false;
    let timer = 0;
    let first = true;
    let seen = new Set<string>();
    let anyone = false;
    livePull.current = () => {
      window.clearTimeout(timer);
      pull();
    };
    const schedule = () => {
      window.clearTimeout(timer);
      if (dead) return;
      const hidden = document.visibilityState === "hidden";
      timer = window.setTimeout(pull, hidden ? 90_000 : anyone ? 12_000 : 45_000);
    };
    const pull = () => {
      incomingLive()
        .then((rows) => {
          if (dead) return;
          setLivePins(rows);
          // Friends show for a day after their location stops updating ("last seen"),
          // but only ones updating now count as live (quicker checks, auto-watch, the alert).
          const liveRows = rows.filter((row) => row.live);
          anyone = liveRows.length > 0;
          const now = new Set(rows.map((row) => row.id));
          // Live trails show by default: watch a friend who's sharing, unless you hid them
          // (that lasts until they stop sharing). The map doesn't move for it.
          for (const id of [...liveHidden.current]) if (!now.has(id)) liveHidden.current.delete(id);
          setFriendLive((cur) => {
            if (cur && !now.has(cur.id)) return null;
            if (cur || trailShown.current) return cur;
            const next = liveRows.find((row) => !liveHidden.current.has(row.id));
            return next ? { id: next.id, name: next.name } : null;
          });
          // Not on the first check: friends already live when the app opens show on the map.
          if (!first) for (const row of liveRows) if (!seen.has(row.id)) void notifyFriendLive(row.name);
          seen = new Set(liveRows.map((row) => row.id));
          first = false;
        })
        .catch(() => {
          if (!dead) setLivePins([]);
        })
        .finally(schedule);
    };
    const onShow = () => {
      if (document.visibilityState === "visible") pull();
    };
    pull();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      dead = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [user?.id]);

  // Anyone with friends is asked once for notifications, so "X is sharing their location" can reach them.
  useEffect(() => {
    if (!user?.id || !nativeApp) return;
    void listFriends()
      .then((rows) => {
        if (rows.length) void askNotifyOnce();
      })
      .catch(() => {});
  }, [user?.id]);

  // Picking nobody turns "share without tracking" off, so picking someone later doesn't start it silently.
  const liveLoaded = useLiveShare((s) => s.loaded);
  useEffect(() => {
    if (liveLoaded && shareOnly && !liveViewers.length) setShareOnly(false);
  }, [liveLoaded, shareOnly, liveViewers.length, setShareOnly]);

  useEffect(() => {
    let dead = false;
    setLocalPhotoOwner(user?.id ?? null);
    // Photos on the account, plus ones kept only on this phone, so both show on the map.
    Promise.all([listPhotos().catch(() => [] as PhotoInfo[]), nativeApp ? listLocalPhotos().catch(() => []) : []])
      .then(([rows, local]) => {
        if (dead) return;
        const seen = new Set(rows.map((row) => row.id));
        const phoneOnly = local
          .filter((row) => !seen.has(row.id))
          .map(({ image: _image, uploaded: _uploaded, uri: _uri, ...info }) => info);
        setPhotos([...rows, ...phoneOnly]);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [user?.id]);

  // Geo-drops left for you: when the app opens, when you come back to it, and every 10 minutes.
  useEffect(() => {
    if (!user?.id) return;
    let dead = false;
    const pull = () => {
      if (document.visibilityState === "hidden") return;
      void import("@/lib/capsules")
        .then(({ myDrops }) => myDrops())
        .then((rows) => {
          if (!dead) setDrops((cur) => (JSON.stringify(cur) === JSON.stringify(rows) ? cur : rows));
        })
        .catch(() => {});
    };
    pull();
    const timer = window.setInterval(pull, 600_000);
    const onShow = () => {
      if (document.visibilityState === "visible") pull();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("atlas-capsule-opened", pull);
    return () => {
      dead = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("atlas-capsule-opened", pull);
    };
  }, [user?.id]);

  // Friends' shared photos on the map: fetched when the app opens, every two
  // minutes while it's on screen, and whenever you come back to it, so a photo
  // a friend shares (or stops sharing) shows up without restarting.
  useEffect(() => {
    if (!user?.id) return;
    let dead = false;
    // Previews already here aren't sent again: they come back empty and keep the one we have.
    const thumbs = new Map<string, string>();
    const pull = () => {
      if (document.visibilityState === "hidden") return;
      friendPhotoPinsSince({ data: { have: [...thumbs.keys()] } })
        .then((rows) => {
          if (dead) return;
          const next = rows.map((row) => (row.thumb ? row : { ...row, thumb: thumbs.get(row.id) ?? "" }));
          thumbs.clear();
          for (const row of next) if (row.thumb) thumbs.set(row.id, row.thumb);
          setSharedShots(next);
        })
        .catch(() => {});
    };
    pull();
    const timer = window.setInterval(pull, 120_000);
    const onShow = () => {
      if (document.visibilityState === "visible") pull();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      dead = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [user?.id]);

  // Looking at a friend who shares their location (their page, or the map zoomed in on them):
  // their phone is asked for where they are now, and again each minute while you keep looking
  // (for up to 10 minutes; looking again starts over). Not while the app is off screen.
  const liveNowOf = (id: string) => livePins.find((pin) => pin.id === id)?.live !== false;
  const focusId = [friendId, lookAt].find((id) => id && livePins.some((pin) => pin.id === id)) ?? null;
  useEffect(() => {
    if (!focusId) return;
    let dead = false;
    let timer = 0;
    let asked = 0;
    const later: number[] = [];
    const ask = () => {
      if (dead || asked >= 10) return;
      if (document.visibilityState === "visible") {
        asked += 1;
        void pingLive({ data: { id: focusId } })
          .then((res) => {
            if (dead || !res.woke) return;
            // Their phone was woken: look for the fresh location in a few seconds.
            later.push(window.setTimeout(() => livePull.current?.(), 8000), window.setTimeout(() => livePull.current?.(), 20000));
          })
          .catch(() => undefined);
      }
      timer = window.setTimeout(ask, 60_000);
    };
    ask();
    return () => {
      dead = true;
      window.clearTimeout(timer);
      for (const id of later) window.clearTimeout(id);
    };
  }, [focusId]);

  useEffect(() => {
    if (!friendLive) {
      setFriendFix(null);
      return;
    }
    let dead = false;
    let timer = 0;
    // Every 10 s while their trail is changing; slowing to once a minute while
    // it isn't (they're parked); none while the app is off screen.
    let every = 10_000;
    let lastTip = "";
    const next = () => {
      window.clearTimeout(timer);
      if (!dead && document.visibilityState === "visible") timer = window.setTimeout(pull, every);
    };
    const pull = () => {
      if (document.visibilityState !== "visible") return;
      pullLiveTrail({ data: friendLive.id })
        .then((points) => {
          if (dead) return;
          const tipNow = points.length ? String(points.at(-1)) : "";
          every = tipNow && tipNow === lastTip ? Math.min(every * 2, 60_000) : 10_000;
          lastTip = tipNow;
          const ghosts = points.map((point) =>
            point[3] === 1
              ? { lat: point[0], lon: point[1], t: point[2], brk: true }
              : { lat: point[0], lon: point[1], t: point[2] },
          );
          const last = ghosts.at(-1);
          let lines = trailLines(ghosts, 300);
          if (last) {
            const tip: [number, number] = [last.lon, last.lat];
            const end = lines.at(-1);
            const prev = end?.at(-1);
            if (end && (!prev || prev[0] !== tip[0] || prev[1] !== tip[1])) {
              lines = [...lines.slice(0, -1), [...end, tip]];
            }
            setFriendFix({ id: friendLive.id, lat: last.lat, lon: last.lon });
          } else {
            setFriendFix(null);
          }
          setFriendLines(lines);
        })
        .catch(() => {
          if (!dead) setFriendLines([]);
        })
        .finally(next);
    };
    // Back on screen: straight away, at the quick pace.
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      every = 10_000;
      pull();
    };
    pull();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      dead = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [friendLive]);

  // A friend link opened: who it's from first (friend-links.tsx), then yes or no.
  const [linkCode, setLinkCode] = useState<string | null>(null);
  useEffect(() => {
    if (!friendCode) return;
    setLinkCode(friendCode);
    void navigate({ to: "/", search: {}, replace: true });
  }, [friendCode, navigate]);

  const lookVersion = useLookVersion();
  const shownPins = useMemo(() => {
    const pins = !friendFix ? livePins : livePins.map((pin) => (pin.id === friendFix.id ? { ...pin, lat: friendFix.lat, lon: friendFix.lon } : pin));
    const me = user?.id;
    if (!me) return pins;
    return pins.map((pin) => ({ ...pin, name: nickOf(me, "friend", pin.id, pin.name) }));
    // lookVersion: nicknames live outside React; a change there has to redo the names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livePins, friendFix, user?.id, lookVersion]);

  useEffect(() => {
    void import("@/lib/friend-spots").then(({ setFriendSpots }) => setFriendSpots(shownPins));
  }, [shownPins]);

  // A board (the Place finder) showing a place on the map, and which places you've been to.
  const boardPlaces = useMemo(
    () => ({
      visited: new Set(marks.filter((m) => m.visitedOn || m.visits?.length).map((m) => m.id)),
      history: historyFrom(marks.map((m) => ({ category: m.category, state: m.state, visited: !!(m.visitedOn || m.visits?.length) }))),
      open: (place: OpenablePlace) => {
        setBoardsOpen(false);
        setBoardsTabbed(false);
        setBoardFocus(null);
        const mark: Mark = marks.find((item) => item.id === place.id) ?? {
          id: place.id,
          name: place.name,
          category: place.category,
          state: place.state,
          lat: place.lat,
          lon: place.lon,
          points: place.points,
          sys: "",
          paths: [],
          visitedOn: null,
          note: "",
          photo: "",
          visits: [],
        };
        const lat = place.lat ?? mark.lat;
        const lon = place.lon ?? mark.lon;
        setSpot(lat != null && lon != null ? { id: mark.id, lat, lon, from: null, sheet, viaMail: false } : null);
        chooseState(place.state);
        openFromMap(mark);
        setSheetInstant(true);
        setSheet(8);
        window.setTimeout(() => setSheetInstant(false), 80);
      },
    }),
    // settingsOpen: made again after Settings closes, so it never keeps a version from that early return.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [marks, sheet, settingsOpen],
  );

  if (settingsOpen) {
    return (
      <SettingsPage
        profile={{
          name: profile.name || user?.displayName || "",
          photo: profile.photo || user?.profileImageUrl || "",
          markerIcon: profile.markerIcon,
          markerColor: profile.markerColor,
        }}
        email={user?.primaryEmail ?? null}
        page={settingsRoute.page ?? "menu"}
        onPage={settingsRoute.open}
        onBack={settingsRoute.back}
        onSaved={setProfile}
        onSync={syncAccount}
        onTour={() => {
          setTourStep(0);
          setTourOpen(true);
          settingsRoute.close();
        }}
        marks={marks}
        trip={recordingTrip}
        onPhotosSaved={(rows) => setPhotos((prev) => [...rows, ...prev])}
        onPhotoRemoved={(id) => setPhotos((prev) => prev.filter((photo) => photo.id !== id))}
        meId={user?.id ?? ""}
        onPickHome={pickHomeOnMap}
      />
    );
  }

  const popped = onTheMove ? undefined : pops[0];

  return (
    <main
      className={"app-shell bg-bg text-ink" + (sheetInstant ? " sheet-drag" : "") + (cardOnly ? " sheet-card" : "") + (driving ? " drive-mode" : "") + (tabsOn ? " has-tabs" : "") + (hunting ? " hunting" : "")}
      // The hunt's own map: no list sheet under it.
      style={cardOnly ? undefined : { ["--sheet" as string]: hunting ? "0px" : sheet <= 12 ? "var(--sheet-peek)" : `${sheet}dvh` }}
    >
      {popped ? null : <UpdatePrompt hold={driving} />}
      {/* Checked in somewhere (explorer mode's safety check-in): time left, I'm out, more time. */}
      <div className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] mx-auto max-w-md">
        <CheckinBanner />
      </div>
      {viewing ? (
        <PhotoViewer
          photos={viewing.list}
          startId={viewing.id}
          title={marks.find((mark) => mark.id === viewing.list[0]?.poiId)?.name ?? "Photos"}
          onClose={closeViewer}
        />
      ) : null}
      {popped ? (
        <div
          className={
            "px-safe pointer-events-none absolute inset-x-0 z-30 flex justify-center " +
            // While driving, the top is the driving card: badges show along the bottom.
            (driving ? "bottom-safe" : "top-safe pt-3")
          }
        >
          <button
            type="button"
            onClick={() => setPops((queue) => queue.slice(1))}
            className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-card border border-line bg-surface px-3 py-3 text-left shadow-lg"
          >
            <BadgeIcon group={popped.group} earned />
            <span>
              <span className="block text-xs tracking-widest text-faint uppercase">Badge unlocked</span>
              <span className="block font-serif text-xl leading-tight">{popped.name}</span>
              <span className="block text-xs text-muted">{popped.detail}</span>
            </span>
          </button>
        </div>
      ) : null}
      <section className={"app-map relative min-h-0" + (driving ? "" : " with-tools") + (tabsOn ? " with-tabs" : "") + (hunting ? " hunting" : "")}>
        {meta ? (
          <Suspense fallback={<div className="grid h-full place-items-center text-muted">Opening the map…</div>}>
            <AtlasMap
              // A new theme (Settings › Look): a fresh map in the matching light or dark base.
              key={themePref}
              states={meta.states}
              marks={marks}
              preview={preview}
              stateAbbr={stateAbbr}
              selected={selected}
              showRoads={showRoads}
              showCounties={showCounties}
              hiddenKinds={explorerOn ? explorerHidden : hiddenKinds}
              useIcons={useIcons}
              visitedOnly={visitedOnly}
              stateBorder={theme === "light" && stateBorder.toLowerCase() === "#f3f0e6" ? "#2b2e26" : stateBorder}
              countyColor={countyColor}
              showParks={showParks}
              bestiary={bestiary}
              showTowns={showTowns}
              showReservations={showReservations}
              followState={followState}
              townColor={townColor}
              reservationColor={reservationColor}
              markerIcon={markerIcon}
              markerColor={markerColor}
              offers={explorerOn ? explorerOffers : offers}
              tripLine={tripLine}
              ghostLive={ghostLiveLines}
              ghostSaved={ghostSavedLines}
              ghostFocus={ghostFocus}
              ghostLook={ghostLook}
              ghostColor={theme === "light" && ghostColor === "#d5e2ea" ? "#3f6b8a" : ghostColor}
              friendLines={friendLines}
              friendLook={friendLook}
              friendLive={friendLive != null}
              friendPins={shownPins}
              drops={drops}
              onDrop={(thread) => {
                setMailThread(thread);
                setMailOpen(true);
              }}
              onLook={setLookAt}
              squares={squaresShapes}
              gameMode={gameOn}
              huntMode={hunting}
              spots={gameOn && spotFeatures?.board === squaresOnMap ? spotFeatures.features : null}
              photoPins={photoPins}
              myPins={myPins}
              onMyPin={(id) => {
                const pin = myPins.find((p) => p.id === id);
                if (pin) setPinSheet({ pin, at: null });
              }}
              onHold={
                user?.id && !gameOn && !hunting && !driving
                  ? (lat, lon) => {
                      // The menu goes down, so the map (and where the pin goes) shows.
                      setSheet(8);
                      setGhostOpen(false);
                      setPinSheet({ pin: null, at: { lat, lon } });
                    }
                  : undefined
              }
              you={you}
              dot={hunting && huntDot && (huntDot.t ?? 0) >= ((tracker ?? you)?.t ?? 0) ? huntDot : locating ? (tracker ?? you) : (you ?? (hunting ? huntDot : null))}
              followZoom={driving && !cardOnly ? driveZoom : undefined}
              followBearing={driving && !cardOnly && headingUp ? driveBearing : null}
              followPadding={driving && !cardOnly ? drivePad : null}
              bigIcons={driving}
              onPress={() => {
                if (driving) return;
                if (mapCard) closeCard();
                else setSheet(50);
              }}
              onFriend={(id) => {
                const pin = livePins.find((item) => item.id === id);
                setFriendId(id);
                setTab("friends");
                setSheet(58);
                if (pin) setFriendNote(null);
              }}
              onOffer={(id) => {
                // Explorer mode's places are their own list.
                const mark = (explorerOn ? explorerOffers : offers).find((item) => item.id === id);
                if (!mark) return;
                if (fastAdd) quickAdd(mark);
                else openFromMap(mark);
              }}
              onState={(abbr) => {
                chooseState(abbr);
                setTab("add");
              }}
              onCounty={(county) => {
                const saved = marks.find((item) => item.id === county.id);
                const mark =
                  saved ??
                  countyToMark(
                    { id: county.id, name: county.name, lat: county.lat, lon: county.lon },
                    county.st,
                  );
                if (saved || !fastAdd) openFromMap(mark);
                else quickAdd(mark);
              }}
              onPark={(park) => {
                const saved = marks.find((item) => item.id === park.id);
                const offered = offers.find((item) => item.id === park.id);
                const mark =
                  saved ??
                  offered ??
                  placeToMark(
                    { id: park.id, name: park.name, lat: park.lat, lon: park.lon, pts: park.pts },
                    park.cat,
                    park.st,
                  );
                if (saved || !fastAdd) openFromMap(mark);
                else quickAdd(mark);
              }}
              onSelect={(id) => {
                const mark = marks.find((item) => item.id === id) ?? (focus?.id === id ? focus : null);
                if (mark) openFromMap(mark);
                else setSelected(id);
              }}
              homeTick={homeTick}
              focusTick={focusTick}
              fitTo={fitTo}
              spotlight={spot}
              tripRoutes={tripRoutes?.routes ?? EMPTY_ROUTES}
              topInset={topInset}
              groupSpots={groupDots}
              huntMarks={hunting ? huntMarks : undefined}
              huntTarget={hunting ? huntTarget : null}
              home={homePin}
              centerOut={mapCenter}
              onGroupStop={(id) => setGroupPick(group?.spots.find((s) => s.id === id) ?? null)}
              onAway={setMapAway}
              onHandMove={onHandMove}
              onBox={(box, zoom) => {
                lastBox.current = { box, zoom };
                if (explorerOn) {
                  setExplorerBox({ box, zoom });
                  setDerelictTry(0);
                }
              }}
              onView={(zoom, base) => {
                setViewZoom(zoom);
                setViewBase(base);
              }}
            />
          </Suspense>
        ) : (
          <div className="grid h-full place-items-center px-6 text-center text-muted">{error ?? "Unfolding the atlas…"}</div>
        )}
        {pickingHome ? (
          <>
            <div className="pointer-events-none absolute inset-0 z-[30]" aria-hidden>
              {/* The dot at the bottom of the pin sits on the map's center: that's where home goes. */}
              <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 translate-y-[calc(-100%+4px)] flex-col items-center">
                <span className="grid size-11 place-items-center rounded-full border-[3px] border-[#2f5d3a] bg-[#fffaf0] text-xl shadow-md">🏠</span>
                <span className="h-4 w-[3px] bg-[#2f5d3a]" />
                <span data-home-dot className="size-2 rounded-full bg-[#2f5d3a]" />
              </div>
            </div>
            <div className="absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[31] mx-auto max-w-md rounded-card border border-line bg-surface/95 p-3 shadow-md backdrop-blur-sm" role="dialog" aria-label="Pick your home">
              <p className="text-[15px] font-medium">Move the map until the pin is on your home</p>
              <p className="text-xs text-muted">Zoom in close. Only you will see it.</p>
              {homeSaving ? <p className="mt-1 text-xs text-accent">{homeSaving}</p> : null}
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => { setPickingHome(false); setHomeSaving(null); }} className="h-11 shrink-0 rounded-full border border-line px-4 text-sm">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={homeSaving === "Saving…"}
                  onClick={async () => {
                    const c = mapCenter.current?.();
                    if (!c) return;
                    if (viewZoom < 14) {
                      setHomeSaving("Zoom in closer first, so the pin lands on your house.");
                      return;
                    }
                    setHomeSaving("Saving…");
                    try {
                      const { setHome } = await import("@/lib/home");
                      useHome.getState().set(await setHome({ data: { lat: c.lat, lon: c.lon, how: "map" } }));
                      setHomeSaving(null);
                      setPickingHome(false);
                      setSheet(50);
                      setTab("yours");
                    } catch (err) {
                      setHomeSaving(err instanceof Error ? err.message : "Couldn't save your home.");
                    }
                  }}
                  className="h-11 min-w-0 flex-1 rounded-full bg-accent text-sm font-medium text-accent-ink disabled:opacity-50"
                >
                  Set home here
                </button>
              </div>
            </div>
          </>
        ) : null}
        {/* Going between the Atlas and the Hunt: a door of the other world opens from the badge. */}
        {door ? <HuntDoor door={door} onDone={() => setDoor(null)} /> : null}
        {starRoute ? (
          <Suspense fallback={null}>
            <StarRoute marks={marks} states={meta?.states ?? []} meId={user?.id ?? null} onClose={() => setStarRoute(false)} />
          </Suspense>
        ) : null}
        {hunting ? (
          <Suspense fallback={null}>
            <CryptidHunt
              onMarks={setHuntMarks}
              onFirstFix={huntCenter}
              onFix={onHuntFix}
              onShow={huntShow}
              onTarget={(t) => {
                setHuntTarget(t);
                if (t) huntShow([[t.lon, t.lat]]);
              }}
              onClose={() =>
                leaveHunt(() => {
                  setHuntTarget(null);
                  setHunting(false);
                  setHuntDot(null);
                  huntDotAt.current = 0;
                })
              }
            />
          </Suspense>
        ) : null}
        {gameOn && squaresView?.paused && squaresOnMap ? (
          <GamePaused
            state={squaresView}
            onAtlas={() => setGameMap(false)}
            onCarryOn={async () => {
              const { pauseSquares } = await import("@/lib/city-squares");
              await pauseSquares({ data: { id: squaresOnMap, on: false } });
              void refreshSquareGames(true);
              squaresChanged();
            }}
          />
        ) : null}
        {driving ? (
          <div className="px-safe pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <div
              ref={driveCard}
              className="pointer-events-auto flex w-[min(78%,24rem)] flex-col overflow-hidden rounded-card border border-line bg-surface/95 shadow-sm backdrop-blur-sm short:w-[min(48%,22rem)]"
              // Never taller than the screen: the middle scrolls if it has to; speed and buttons stay.
              style={{ maxHeight: "calc(100dvh - max(0.75rem, env(safe-area-inset-top)) - max(0.75rem, env(safe-area-inset-bottom)))" }}
            >
              {/* Glance strip: speed, then today's tally. */}
              <div className="flex shrink-0 items-end gap-4 px-4 pt-3 pb-2 short:pt-2 short:pb-1.5">
                <p className="font-serif text-5xl leading-none tabular-nums short:text-4xl">
                  {mph == null ? "—" : mph}
                  <span className="ml-1 font-sans text-base text-muted">mph</span>
                </p>
                <div className="ml-auto grid grid-cols-3 gap-3 text-right">
                  {(() => {
                    const today = localDay(Date.now());
                    const added = marks.filter((mark) => mark.visits.some((visit) => visit.visitedOn === today));
                    return (
                      [
                        [added.length, "places"],
                        [added.reduce((sum, mark) => sum + (mark.points || 0), 0), "pts"],
                        [Math.round(todayMiles()), "mi"],
                      ] as const
                    ).map(([n, label]) => (
                      <span key={label} className="leading-none">
                        <span className="block font-serif text-2xl tabular-nums short:text-xl">{n.toLocaleString()}</span>
                        <span className="text-[10px] tracking-widest text-faint uppercase">{label}</span>
                      </span>
                    ));
                  })()}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {nextUp && !quiz.questions.some((q) => q.kind === "county") ? (
                <div className="flex items-center gap-3 border-t border-line px-4 py-2.5 short:py-1.5">
                  <Navigation2
                    className="size-6 shrink-0 text-accent transition-transform duration-500"
                    style={{
                      transform: `rotate(${(tracker ? bearing(tracker, { lat: nextUp.lat, lon: nextUp.lon }) : 0) - (headingUp && driveBearing != null ? driveBearing : 0)}deg)`,
                    }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10px] tracking-widest text-faint uppercase">Next county</span>
                    <span className="block truncate text-lg leading-tight short:text-base">{nextUp.name}</span>
                  </span>
                  <span className="shrink-0 font-serif text-2xl tabular-nums short:text-xl">
                    {nextUp.miles < 1 ? "<1" : Math.round(nextUp.miles)}
                    <span className="ml-0.5 font-sans text-xs text-muted">mi</span>
                  </span>
                </div>
              ) : null}
              <DriveQuiz {...quiz} />
              {finishedCard || dealtCard ? (
                // A City squares card waits as one line (it was read aloud); the card itself comes once you've parked.
                <div className="border-t border-line px-4 py-2" data-testid="drive-card-line">
                  <p className="text-[10px] tracking-widest text-faint uppercase">{finishedCard ? "Card done" : "City squares card"}</p>
                  <p className="truncate text-[15px]">
                    {finishedCard
                      ? cardById(finishedCard.card)?.name
                      : `${cardById(dealtCard?.card ?? "")?.name ?? "New card"}: ${dealtCard?.near ? dealtCard.near : (cardById(dealtCard?.card ?? "")?.task ?? "")}`}
                  </p>
                </div>
              ) : null}
              {cars.length && !(onTheMove && !cars.some((car) => car.driving)) ? (
                <div className="border-t border-line">
                  <button type="button" onClick={() => setCarMenu((v) => !v)} aria-expanded={carMenu} className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-xs text-muted">
                    <Car className="size-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{cars.find((car) => car.driving) ? `Driving ${cars.find((car) => car.driving)?.name}` : cars.length === 1 ? `Driving ${cars[0].name}?` : "Which car are you in?"}</span>
                    {cars.length > 1 || !cars.some((car) => car.driving) ? <span className="shrink-0 text-faint">{carMenu ? "Close" : "Change"}</span> : null}
                  </button>
                  {carMenu ? (
                    <div className="flex flex-wrap gap-1.5 px-4 pb-2">
                      {cars.map((car) => (
                        <button
                          key={`${car.boardId}:${car.carId}`}
                          type="button"
                          onClick={() => void pickCar(car)}
                          className={"h-9 rounded-full px-3 text-sm " + (car.driving ? "bg-ink text-bg" : "border border-line text-muted")}
                        >
                          {car.name}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {weather ? (
                <div className="flex items-center gap-3 border-t border-line px-4 py-2 short:py-1.5">
                  <WeatherIcon kind={weather.kind} className={"size-5 shrink-0 " + (weather.heads ? "text-ink" : "text-muted")} />
                  <span className={"min-w-0 flex-1 truncate text-[15px] " + (weather.heads ? "" : "text-muted")}>{weather.line}</span>
                </div>
              ) : null}
              {ahead.length ? (
                <div className="border-t border-line px-4 py-2 short:py-1.5">
                  <p className="text-[10px] tracking-widest text-faint uppercase">Coming up</p>
                  <ul className="mt-1 grid gap-1 short:gap-0.5">
                    {ahead.map((place, index) => (
                      <li key={place.id} className={"flex items-baseline gap-2 " + (index >= 2 ? "short:hidden" : "")}>
                        <span className="min-w-0 flex-1 truncate text-[15px]">{place.name}</span>
                        <span className="shrink-0 text-sm text-muted tabular-nums">{place.miles < 1 ? "<1" : Math.round(place.miles)} mi</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {passedNote ? <p className="truncate border-t border-line px-4 py-2 text-sm text-muted short:py-1.5">{passedNote}</p> : null}
              </div>
              <div className="flex shrink-0 gap-2 border-t border-line p-2 short:p-1.5">
                <button type="button" onClick={() => setHereOpen(true)} className="h-12 flex-1 rounded-lg border border-ink bg-elevated text-[15px] short:h-10">
                  I'm here
                </button>
                <button
                  type="button"
                  onClick={() => useDrive.getState().set({ voice: voice === "off" ? "highlights" : "off" })}
                  aria-label={voice === "off" ? "Turn on spoken announcements" : "Turn off spoken announcements"}
                  aria-pressed={voice !== "off"}
                  className={"grid size-12 shrink-0 place-items-center rounded-lg border short:size-10 " + (voice !== "off" ? "border-ink bg-elevated text-ink" : "border-line text-muted")}
                >
                  {voice !== "off" ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => useDrive.getState().set({ headingUp: !headingUp })}
                  aria-label={headingUp ? "North up" : "Face the way you're going"}
                  aria-pressed={headingUp}
                  className={"grid size-12 shrink-0 place-items-center rounded-lg border short:size-10 " + (headingUp ? "border-ink bg-elevated text-ink" : "border-line text-muted")}
                >
                  <Compass className="size-5" style={{ transform: `rotate(${headingUp && driveBearing != null ? -driveBearing : 0}deg)` }} />
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={endDrive}
              className="pointer-events-auto h-14 shrink-0 rounded-full border border-line bg-surface/95 px-5 text-base shadow-sm backdrop-blur-sm"
            >
              Done
            </button>
          </div>
        ) : null}
        {/* Bottom left: chips stacked above the buttons (they never overlap), and the
            buttons in one row that tucks away behind the arrow. */}
        {/* The button row along the bottom gets the full width (the zoom buttons sit above it);
            the chips above it stay clear of the zoom buttons. */}
        <div ref={bottomStack} className="pointer-events-none absolute right-safe bottom-safe left-safe z-10 flex flex-col items-start gap-2">
          <div className="pointer-events-auto flex max-w-[calc(100%-2.5rem)] flex-col items-start gap-2">
        {tripRoutes && !(friendLive || friendLines.length) ? (
          <button
            type="button"
            onClick={() => setTripRoutes(null)}
            className="h-11 max-w-[min(75vw,20rem)] truncate rounded-full border border-line bg-surface/95 px-3 text-sm shadow-sm backdrop-blur-sm"
          >
            {tripRoutes.legend?.length ? (
              <span className="mr-1 inline-flex items-center gap-2">
                {tripRoutes.legend.map((who) => (
                  <span key={who.name + who.color} className="inline-flex items-center gap-1">
                    <span className="size-2.5 rounded-full" style={{ background: who.color }} />
                    {who.name}
                  </span>
                ))}
              </span>
            ) : (
              tripRoutes.label
            )}{" "}
            · Hide
          </button>
        ) : null}
        {/* A friend's live trail has no chip on the map any more: stop showing it from their page in Friends. */}
          </div>
          {tabsOn && user?.id ? (
            // One row along the bottom: Ghost trail and Drive, then friends' faces (the zoom buttons sit beside it).
            // Tucked away with the top controls, and out of the way while You is open.
            <div className={"pointer-events-auto max-w-[calc(100%-3.25rem)]" + (tucked || youOpen ? " hidden" : "")} data-testid="map-bottom-row">
            <FriendFaces
              meId={user.id}
              onCount={setFacesCount}
              lead={
                <>
                  <button
                    type="button"
                    aria-expanded={ghostOpen}
                    onClick={() => {
                      if (!ghostOpen && sheet > 8) setSheet(8);
                      setGhostOpen(!ghostOpen);
                    }}
                    aria-label={locating && liveViewers.length ? `Ghost trail. Sharing your location with ${liveViewers.length} ${liveViewers.length === 1 ? "friend" : "friends"}.` : "Ghost trail"}
                    className="relative flex w-14 shrink-0 flex-col items-center select-none"
                  >
                    <span className={"grid size-11 place-items-center rounded-full border bg-surface/95 shadow-sm backdrop-blur-sm " + (locating && liveViewers.length ? "border-accent" : "border-line")}>
                      {locating && liveViewers.length ? (
                        <span className="size-3 animate-pulse rounded-full bg-accent" />
                      ) : (
                        <span className={"ghost-dot size-3 rounded-full " + (locating ? "is-live" : "opacity-60")} style={{ background: ghostColor }} />
                      )}
                    </span>
                    <span className="mt-0.5 max-w-full truncate rounded-full bg-surface/90 px-1.5 text-[10px] leading-4 text-ink">{locating && liveViewers.length ? `Live ${liveViewers.length}` : "Ghost"}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Drive"
                    onClick={() => {
                      setGhostOpen(false);
                      setMailOpen(false);
                      setSheet(8);
                      setDriving(true);
                      void ensureTracking();
                    }}
                    className="relative flex w-14 shrink-0 flex-col items-center select-none"
                  >
                    <span className="grid size-11 place-items-center rounded-full border border-line bg-surface/95 shadow-sm backdrop-blur-sm">
                      <Car className="size-5" />
                    </span>
                    <span className="mt-0.5 max-w-full truncate rounded-full bg-surface/90 px-1.5 text-[10px] leading-4 text-ink">Drive</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={hunting}
                    aria-label={hunting ? "Stop the cryptid hunt" : "Cryptid Hunt"}
                    onClick={() => {
                      setGhostOpen(false);
                      setMailOpen(false);
                      setSheet(8);
                      // One game on the map at a time: the hunt takes over from City squares.
                      if (!hunting) {
                        setGameMap(false);
                        huntDoor("in");
                        setHunting(true);
                      } else leaveHunt(() => setHunting(false));
                    }}
                    ref={huntBadge}
                    className="relative flex w-14 shrink-0 flex-col items-center select-none"
                  >
                    {/* The way into the field journal: a little leather-bound badge, whatever the app's theme. */}
                    <span className="grid size-11 place-items-center rounded-full shadow-sm" style={{ background: hunting ? "#8a3b2e" : "#f8f2e3", color: hunting ? "#fff8f2" : "#2a2620", boxShadow: "0 0 0 2px #6b4a2a, 0 0 0 3px #4a3018, 0 2px 5px rgba(74,48,24,.3)" }}>
                      <Footprints className="size-5" />
                    </span>
                    <span className="mt-0.5 max-w-full truncate rounded-full bg-surface/90 px-1.5 text-[10px] leading-4 text-ink">{hunting ? "Atlas" : "Hunt"}</span>
                  </button>
                  {squaresView?.game ? (
                    <button
                      type="button"
                      aria-pressed={gameOn}
                      aria-label={gameOn ? "Back to the atlas map" : squaresView.paused ? "Game map (the game is paused)" : "Game map"}
                      onClick={() => {
                        const next = !gameOn;
                        setGameMap(next);
                        // One game on the map at a time: City squares takes over from the hunt.
                        if (next) setHunting(false);
                        const game = squaresView.game;
                        if (next && game) {
                          // Over to the game's area.
                          const points: [number, number][] = [
                            [lonOf(game.x0, game.zoom), latOf(game.y0, game.zoom)],
                            [lonOf(game.x0 + game.w, game.zoom), latOf(game.y0 + game.h, game.zoom)],
                          ];
                          setSheet(8);
                          setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points, maxZoom: 15 }));
                        }
                      }}
                      className="relative flex w-14 shrink-0 flex-col items-center select-none"
                    >
                      <span className={"grid size-11 place-items-center rounded-full border shadow-sm backdrop-blur-sm " + (gameOn ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface/95")}>
                        <Grid3x3 className="size-5" />
                      </span>
                      {squaresView.paused ? (
                        <span className="absolute -top-1 right-1 grid size-5 place-items-center rounded-full border-2 border-surface bg-elevated text-ink" aria-hidden="true">
                          <Pause className="size-2.5" fill="currentColor" strokeWidth={0} />
                        </span>
                      ) : null}
                      <span className="mt-0.5 max-w-full truncate rounded-full bg-surface/90 px-1.5 text-[10px] leading-4 text-ink">{gameOn ? "Atlas" : squaresView.paused ? "Paused" : "Game"}</span>
                    </button>
                  ) : null}
                  {facesCount ? <span className="mx-0.5 mt-3 h-7 w-px shrink-0 self-start bg-line" aria-hidden="true" /> : null}
                </>
              }
              onOpen={(id) => {
                setGhostOpen(false);
                setMailThread({ kind: "friend", id });
                setMailOpen(true);
              }}
              onHold={holdFace}
            />
            </div>
          ) : null}
        </div>
        {recapTrip && trips.some((trip) => trip.id === recapTrip.id) ? (
          <TripRecap
            trip={trips.find((trip) => trip.id === recapTrip.id) as Trip}
            marks={marks}
            justEnded={recapTrip.justEnded}
            onClose={() => setRecapTrip(null)}
            onShowMap={(card: TripCard) => {
              setRecapTrip(null);
              showRoutes(card.name, [{ color: ghostColor, lines: card.lines, dots: card.dots.map((d) => [d[0], d[1]] as [number, number]) }]);
            }}
          />
        ) : null}
        <GhostPanel
          open={ghostOpen}
          hours={ghostHours}
          color={ghostColor}
          tracking={trackTravel}
          onHours={setGhostHours}
          onColor={setGhostColor}
          onClose={() => setGhostOpen(false)}
        />
        {!driving && quiz.tally.length && user?.id ? <WhoGotThese tally={quiz.tally} games={quiz.games} me={user.id} onDone={quiz.forget} /> : null}
        <VoiceAsk />
        {holdCards ? null : finishedCard ? <DealtCard card={finishedCard.card} done={finishedCard.place} onClose={cardSeen} /> : dealtCard ? <DealtCard card={dealtCard.card} onClose={cardSeen} /> : null}
        {linkCode && user?.id ? (
          <FriendLinkSheet
            code={linkCode}
            onClose={() => setLinkCode(null)}
            onAdded={(friend) => {
              setLinkCode(null);
              setFriendNote(`${friend.name} is a friend now.`);
              void askNotifyOnce();
              setFriendId(friend.id);
              setTab("friends");
            }}
          />
        ) : null}
        {mailOpen && user?.id ? (
          <MessageBoard
            key={mailThread ? `${mailThread.kind}:${mailThread.id}` : "board"}
            meId={user.id}
            places={marks.map((mark) => ({
              id: mark.id,
              name: mark.name,
              state: mark.state,
              category: mark.category,
              lat: mark.lat,
              lon: mark.lon,
              visitedOn: [...mark.visits].map((visit) => visit.visitedOn).filter(Boolean).sort().at(-1) ?? null,
            }))}
            initial={mailThread}
            tabbed={tabsOn}
            bump={<CameraButton floating onCamera={openSnap} />}
            onClose={() => {
              setMailOpen(false);
              setMailThread(null);
            }}
            onOpenTrail={(lines) => {
              setMailOpen(false);
              setMailThread(null);
              trailShown.current = true;
              setFriendLive(null);
              setFriendLines(lines);
              setFriendLook((n) => n + 1);
              setSheetInstant(true);
              setSheet(8);
              window.setTimeout(() => setSheetInstant(false), 80);
            }}
            onOpenHere={(lat, lon, label, from) => {
              setMailOpen(false);
              setMailThread(null);
              setSpot({ id: `here:${lat.toFixed(3)},${lon.toFixed(3)}`, lat, lon, from: from ?? null, sheet, viaMail: true, label: label ?? "Here" });
              setSheetInstant(true);
              setSheet(8);
              window.setTimeout(() => setSheetInstant(false), 80);
            }}
            you={tracker ?? you}
            onOpenBoard={(id) => {
              setBoardFocus(id);
              setBoardsOpen(true);
            }}
            onOpenPlace={(place, from) => {
              setMailOpen(false);
              setMailThread(null);
              const mark: Mark = marks.find((item) => item.id === place.id) ?? {
                id: place.id,
                name: place.name,
                category: place.category,
                state: place.state,
                lat: place.lat,
                lon: place.lon,
                points: place.points,
                sys: "",
                paths: [],
                visitedOn: null,
                note: "",
                photo: "",
                visits: [],
              };
              const lat = place.lat ?? mark.lat;
              const lon = place.lon ?? mark.lon;
              setSpot(lat != null && lon != null ? { id: mark.id, lat, lon, from: from ?? null, sheet, viaMail: true } : null);
              chooseState(place.state);
              openFromMap(mark);
              setSheetInstant(true);
              setSheet(8);
              window.setTimeout(() => setSheetInstant(false), 80);
            }}
            onAddToMap={async (photo, place) => {
              const id = `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
              const row: PhotoInfo = {
                id,
                poiId: place.id,
                tripId: "",
                caption: "",
                takenAt: photo.takenAt ?? Date.now(),
                lat: photo.lat ?? place.lat,
                lon: photo.lon ?? place.lon,
                shared: false,
                thumb: photo.thumb,
              };
              await savePhoto({ data: { ...row, image: photo.image } });
              setPhotos((prev) => [row, ...prev]);
            }}
          />
        ) : null}
        {boardsOpen && user?.id ? (
          <PlaceOpenContext.Provider value={boardPlaces}>
          <BoardsPage
            focusId={boardFocus}
            tabbed={boardsTabbed && tabsOn}
            bump={<CameraButton floating onCamera={openSnap} />}
            onClose={() => {
              setBoardsOpen(false);
              setBoardsTabbed(false);
              setBoardFocus(null);
            }}
          />
          </PlaceOpenContext.Provider>
        ) : null}
        <div ref={topOverlay} className={"pointer-events-none absolute top-safe left-safe z-10 flex flex-col items-start gap-2 " + (driving ? "hidden" : "")}>
          {sendPlace ? <SendPlaceSheet mark={sendPlace} onClose={() => setSendPlace(null)} /> : null}
          {hereOpen ? (
            <SendToSheet
              label="I'm here"
              hint={hereLabel ?? (tracker ?? you ? "Finding where you are…" : "Location isn't on.")}
              onClose={() => setHereOpen(false)}
              onSend={async (thread) => {
                const fix = tracker ?? you;
                if (!fix) throw new Error("Location isn't on.");
                const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
                await sendSealed({ data: { thread, id, kind: "here", here: await nameHere(fix, marks) } });
              }}
            />
          ) : null}
          {shareDay ? (
            <SendToSheet
              label="Send this day"
              hint={shareDay}
              onClose={() => setShareDay(null)}
              onSend={async (thread) => {
                const day = shareDay;
                const seen = new Set<string>();
                const places = [];
                for (const mark of marks) {
                  const days = mark.visits.length ? mark.visits.map((visit) => visit.visitedOn) : [mark.visitedOn];
                  const onDay = days.includes(day) || (!mark.visitedOn && mark.addedAt && localDay(mark.addedAt) === day);
                  if (!onDay || seen.has(mark.id)) continue;
                  seen.add(mark.id);
                  places.push({ id: mark.id, name: mark.name, state: mark.state, lat: mark.lat, lon: mark.lon });
                }
                const stops = gpsStops.filter((item) => localDay(item.start) === day).map((item) => ({ label: item.label, lat: item.lat, lon: item.lon }));
                const points = ghostLive.filter((point) => localDay(point.t) === day).slice(0, 800);
                await sendSealed({
                  data: {
                    thread,
                    id: `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
                    kind: "day",
                    day: {
                      day,
                      places,
                      stops,
                      trail: points.length >= 2 ? { name: "This day", points: points.map((point) => [point.lat, point.lon, point.brk ? 1 : 0]), day } : null,
                    },
                  },
                });
              }}
            />
          ) : null}
          {addedFlash ? (
            <button
              type="button"
              onClick={() => {
                const mark = marks.find((item) => item.id === addedFlash.id) ?? addedFlash;
                setAddedFlash(null);
                openFromMap(mark);
              }}
              className="pointer-events-auto rounded-full border border-line bg-surface/95 px-3 py-2 text-sm shadow-sm backdrop-blur-sm"
            >
              Added {addedFlash.name}
            </button>
          ) : null}
          {spot?.label ? (
            <div className="pointer-events-auto flex w-[min(20rem,calc(100vw-5.5rem))] items-center gap-2 rounded-card border border-line bg-surface/95 py-2 pr-1 pl-3 shadow-sm backdrop-blur-sm">
              <LocateFixed className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1 text-sm leading-snug">{spot.label}</span>
              <button type="button" onClick={closeSpot} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full text-muted active:bg-elevated">
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          {group ? (
            <div className="pointer-events-auto w-[min(20rem,calc(100vw-5.5rem))] rounded-card border border-line bg-surface/95 shadow-sm backdrop-blur-sm">
              <div className="flex items-start gap-2 py-2 pr-1 pl-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-serif text-lg leading-tight">{group.label}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    {(() => {
                      const places = group.spots.filter((s) => s.kind === "place").length;
                      const stops = group.spots.length - places;
                      return (
                        <>
                          {places ? (
                            <span className="flex items-center gap-1">
                              <span className="inline-block size-2.5 rounded-full border-2 border-ink/70" aria-hidden />
                              {places} {places === 1 ? "place" : "places"}
                            </span>
                          ) : null}
                          {stops ? (
                            <span className="flex items-center gap-1">
                              <span className="inline-block size-2 rounded-full bg-[#9aa7ff]" aria-hidden />
                              {stops} {stops === 1 ? "stop" : "stops"}
                            </span>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGroup(null);
                    setGroupPick(null);
                  }}
                  aria-label={`Close ${group.label}`}
                  className="grid size-9 shrink-0 place-items-center rounded-full text-muted active:bg-elevated"
                >
                  <X className="size-4" />
                </button>
              </div>
              {groupPick ? (
                <div className="border-t border-line px-3 py-2">
                  <div className="flex items-center gap-1.5 text-sm">
                    <CircleParking className="size-4 shrink-0 text-[#9aa7ff]" aria-hidden />
                    <span className="truncate">{groupPick.name}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">{groupPick.sub}</div>
                </div>
              ) : null}
            </div>
          ) : null}
          {gameOn && squaresView && !group && !spot?.label ? (
            <GameHud
              state={squaresView}
              spots={spotFeatures?.board === squaresOnMap ? spotFeatures.features.length : 0}
              onOpen={() => {
                setBoardFocus(squaresOnMap);
                setBoardsTabbed(true);
                setBoardsOpen(true);
              }}
            />
          ) : null}
          {tucked && !youOpen && !group && !spot?.label && !gameOn && !hunting ? (
            <button
              type="button"
              onClick={() => {
                if (controlsTucked) tuckControls(false);
                if (tuckWithCard && cardOnly) setPeekForCard(true);
              }}
              aria-label="Show the map controls"
              className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 text-xs shadow-sm backdrop-blur-sm"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden />
              {stats.places.toLocaleString()}
              <ChevronDown className="size-3.5 text-muted" aria-hidden />
            </button>
          ) : null}
          <div ref={tallyCard} className={"pointer-events-auto relative rounded-card border border-line bg-surface/95 py-2 pr-9 pl-3 backdrop-blur-sm " + (group || spot?.label || gameOn || hunting || tucked || youOpen ? "hidden" : "")}>
            <button
              type="button"
              onClick={() => tuckControls(true)}
              aria-label="Tuck the map controls away"
              className="absolute top-1 right-1 grid size-8 place-items-center rounded-full text-muted active:bg-elevated"
            >
              <ChevronUp className="size-4" />
            </button>
            <div className="font-serif text-lg leading-none">{stats.places.toLocaleString()} on the map</div>
            <div className="mt-1 text-xs text-muted">
              {stateAbbr
                ? visitedOnly
                  ? "Only places you've added. Switch to All to see the rest."
                  : "Zoom in for smaller places."
                : stats.places === 0
                  ? "Clear until you add a place"
                  : `${stats.points.toLocaleString()} pts · ${stats.states} states`}
              {offline ? " · Offline, kept on this device" : pendingSync ? " · Waiting to sync" : ""}
              {lowPower && locating ? " · Low battery, tracking less often" : ""}
              {trackTravel ? " · Tracking" : ""}
              {passedNote ? ` · ${passedNote}` : ""}
            </div>
          </div>
          {pack.running ? (
            <div className="pointer-events-auto w-full max-w-[14.5rem] rounded-card border border-line bg-surface/95 px-3 py-2 backdrop-blur-sm">
              <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
                <span>Saving atlas</span>
                <span>{packPct}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
                <div className="h-full bg-accent" style={{ width: `${packPct}%` }} />
              </div>
            </div>
          ) : null}
          {/* Not much map showing (a short phone, the sheet pulled up): the filters fold into one button. */}
          {mapTight && !mapTiny && !gameOn && !hunting && !tucked && !youOpen ? (
            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((o) => !o)}
              className="pointer-events-auto flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[11px] text-ink"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden />
              {filtersOpen ? "Hide filters" : "Filters"}
            </button>
          ) : null}
          <div className={"pointer-events-auto flex max-w-[14.5rem] flex-wrap gap-1" + (gameOn || hunting || (mapTight && !filtersOpen) || mapTiny || tucked || youOpen ? " hidden" : "")}>
            <div className="flex h-8 overflow-hidden rounded-full border border-line bg-surface text-[11px]">
              <button
                type="button"
                aria-pressed={!visitedOnly}
                onClick={() => setVisitedOnly(false)}
                className={"px-2.5 " + (!visitedOnly ? "bg-elevated text-ink" : "text-faint")}
              >
                All
              </button>
              <button
                type="button"
                aria-pressed={visitedOnly}
                onClick={() => setVisitedOnly(true)}
                className={"px-2.5 " + (visitedOnly ? "bg-elevated text-ink" : "text-faint")}
              >
                Visited
              </button>
            </div>
            <button
              type="button"
              aria-pressed={showRoads}
              onClick={toggleRoads}
              className={"flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] " + (showRoads ? "border-line bg-surface text-ink" : "border-line/40 bg-surface/70 text-faint")}
            >
              <span className="size-2 rounded-full bg-[#3d7ab5]" />
              Roads
            </button>
            <button
              type="button"
              aria-pressed={showCounties}
              onClick={toggleCounties}
              className={"flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] " + (showCounties ? "border-line bg-surface text-ink" : "border-line/40 bg-surface/70 text-faint")}
            >
              <span className="size-2 rounded-full" style={{ background: countyColor }} />
              Counties
            </button>
            <button
              type="button"
              aria-expanded={keyOpen}
              onClick={() => setKeyOpen((open) => !open)}
              className="flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[11px] text-ink"
            >
              <Info className="size-3.5" aria-hidden />
              Key
            </button>
            <button
              type="button"
              aria-expanded={layersOpen}
              onClick={() => {
                setLayersOpen((open) => !open);
                setKeyOpen(false);
              }}
              className={"flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] " + (mapBase !== "map" ? "border-accent/60 bg-surface text-ink" : "border-line bg-surface text-ink")}
            >
              <Layers className="size-3.5" aria-hidden />
              {mapBase === "satellite" ? "Satellite" : mapBase === "terrain" ? "Terrain" : "Layers"}
            </button>
            <button
              type="button"
              aria-pressed={explorerOn}
              onClick={() => setExplorerOn(!explorerOn)}
              className={"flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] " + (explorerOn ? "border-[#9b8fb0] bg-[#9b8fb0]/15 text-ink" : "border-line bg-surface text-ink")}
            >
              <Ghost className="size-3.5" aria-hidden />
              Explorer
            </button>
            {explorerOn ? (
              <details className="group basis-full rounded-2xl border border-line bg-surface/95 px-2.5 py-1.5 text-[11px] shadow-sm" role="group" aria-label="Explorer key">
                <summary className="flex cursor-pointer list-none items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-muted">{explorerAll ? `${explorerAll.length.toLocaleString()} places to explore` : "Finding places to explore…"}</span>
                  {ACCESS_ORDER.filter((a) => a !== "private").map((a) => (
                    <span key={a} className="size-2.5 shrink-0 rounded-full border-2" style={{ borderColor: ACCESS[a].color }} title={ACCESS[a].label} />
                  ))}
                  <ChevronDown className="size-3.5 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-1 leading-snug text-muted">
                  {explorerPool ? `${explorerPool.filter((p) => p.category !== "derelict").length.toLocaleString()} ghost towns, ruins, lost landmarks and old rail lines, and ${explorerPool.filter((p) => p.category === "derelict").length.toLocaleString()} abandoned buildings.` : ""}{" "}
                  {explorerAll && explorerPool && explorerAll.length > explorerPool.length ? `Plus ${(explorerAll.length - explorerPool.length).toLocaleString()} more found around here.` : ""} The ring says whether you can go.
                </p>
                <ul className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1">
                  {ACCESS_ORDER.filter((a) => a !== "private").map((a) => (
                    <li key={a} className="flex items-center gap-1.5">
                      <span className="size-3 shrink-0 rounded-full border-2" style={{ borderColor: ACCESS[a].color }} />
                      {ACCESS[a].label}
                      {explorerCounts[a] ? <span className="text-faint tabular-nums">{explorerCounts[a]!.toLocaleString()}</span> : null}
                    </li>
                  ))}
                </ul>
                <label className="mt-1.5 flex items-center gap-1.5">
                  <input type="checkbox" checked={explorerPrivate} onChange={(e) => setExplorerPrivate(e.target.checked)} className="size-3.5 accent-[#e8705f]" />
                  <span className="size-3 shrink-0 rounded-full border-2" style={{ borderColor: ACCESS.private.color }} />
                  Show private places{explorerCounts.private ? ` (${explorerCounts.private})` : ""}: look from the road only
                </label>
              </details>
            ) : null}
            {radarOn ? <RadarChip /> : null}
            <NearbyParkAlerts you={you} />
            <button
              type="button"
              onClick={() => {
                // What's around you: the Near list, half up, with the map still showing.
                setTab("near");
                setSheet(50);
                void locate();
              }}
              className="flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-[11px] text-ink"
            >
              <Navigation className="size-3.5" aria-hidden />
              Near me
            </button>
            {keyOpen ? <MapKey countyColor={countyColor} ghostColor={ghostColor} onClose={() => setKeyOpen(false)} /> : null}
            {layersOpen ? <MapLayersPicker onClose={() => setLayersOpen(false)} /> : null}
            {legend.length ? (
              <div className="flex basis-full items-center gap-1">
                <button
                  type="button"
                  aria-expanded={typesOpen}
                  onClick={() => setTypesOpen((open) => !open)}
                  className="flex h-8 min-w-0 flex-1 items-center justify-between gap-1 rounded-full border border-ink/40 bg-elevated px-2.5 text-[11px] font-medium tracking-wide text-ink"
                >
                  {typesOpen ? "Hide types" : "Show place types"}
                  <ChevronDown className={"size-3.5 shrink-0 transition-transform " + (typesOpen ? "rotate-180" : "")} />
                </button>
                {typesOpen ? (
                  <>
                    <button
                      type="button"
                      aria-label="Select all place types"
                      onClick={() => {
                        const ids = new Set(legend.map((kind) => kind.id));
                        setHiddenKinds((current) => current.filter((id) => !ids.has(id)));
                      }}
                      className="h-8 shrink-0 rounded-full border border-line bg-surface px-2 text-[11px] text-ink"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      aria-label="Deselect all place types"
                      onClick={() => {
                        const ids = legend.map((kind) => kind.id);
                        setHiddenKinds((current) => [...new Set([...current, ...ids])]);
                      }}
                      className="h-8 shrink-0 rounded-full border border-line bg-surface px-2 text-[11px] text-ink"
                    >
                      None
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
            {typesOpen && legend.length ? (
              <div className="place-scroll flex basis-full flex-wrap content-start gap-1 pr-1">
                {legend.map((kind) => {
                  const on = !hiddenKinds.includes(kind.id);
                  return (
                    <button
                      key={kind.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setHiddenKinds((current) =>
                          current.includes(kind.id) ? current.filter((id) => id !== kind.id) : [...current, kind.id],
                        )
                      }
                      className={"flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] " + (on ? "border-line bg-surface text-ink" : "border-transparent text-faint")}
                    >
                      {useIcons ? (
                        <img src={glyphUrl(kind.id, kind.color)} alt="" className="size-4 shrink-0" />
                      ) : (
                        <span className="size-2 rounded-full" style={{ background: kind.color }} />
                      )}
                      {kind.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <aside
        className={"app-sheet flex min-h-0 flex-col bg-surface" + (sheet >= 92 ? " sheet-full" : "") + (hunting ? " hidden" : "")}
        onPointerDown={driving ? () => setCardTouch((n) => n + 1) : undefined}
        onScrollCapture={driving ? () => setCardTouch((n) => n + 1) : undefined}
      >
        {cardOnly && focus ? (
          <Detail
            solo
            small={cardSmall}
            onShrink={setCardSmall}
            onBack={listBack ? closeCard : undefined}
            backLabel={listBack ? `Back to ${TABS.find(([id]) => id === listBack.tab)?.[1] ?? "the list"}` : undefined}
            onSend={user?.id ? () => setSendPlace(focus) : undefined}
            mark={focus}
            saved={savedIds.has(focus.id)}
            stateName={meta?.states.find((state) => state.abbr === focus.state)?.name ?? focus.state}
            onAdd={() => void add(focus)}
            onRemove={() => void remove(focus.id)}
            onSave={(visits) => void saveVisits(focus.id, visits)}
            trips={trips}
            onTrip={(tripId, on) => void toggleStop(tripId, focus.id, on)}
            savedIds={savedIds}
            onAddAlong={(mark) => {
              if (focus) setRoadBack(focus);
              void add(mark);
            }}
            onClose={closeCard}
            placePhotos={photos.filter((photo) => photo.poiId === focus.id).sort((a, b) => (b.takenAt ?? -Infinity) - (a.takenAt ?? -Infinity) || 0)}
            onOpenPhoto={(id) => setViewing({ list: photos.filter((photo) => photo.poiId === focus.id), id })}
            onDeletePhoto={(id) => void removePlacePhoto(id)}
            onAddPhoto={(file) => addPlacePhoto(focus, file)}
            onWiki={() => setWikiCard({ place: { id: focus.id, name: focus.name, lat: focus.lat, lon: focus.lon, state: focus.state, category: focus.category, pts: focus.points }, quiet: false })}
          />
        ) : null}
        {wikiCard ? <WikiCard place={wikiCard.place} quiet={wikiCard.quiet} onClose={() => setWikiCard(null)} /> : null}
        {/* The menu stays put under a card (hidden), so going back finds it as it was. */}
        <div className={cardOnly && focus ? "hidden" : "contents"}>
        <div className="sheet-handle">
          <button
            type="button"
            aria-label="Move the menu up"
            disabled={sheet >= 80}
            onClick={() => stepSheet(1)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink disabled:text-faint"
          >
            <ChevronUp className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Move the menu down"
            disabled={sheet <= 20}
            onClick={() => stepSheet(-1)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink disabled:text-faint"
          >
            <ChevronDown className="size-5" />
          </button>
        </div>
        <header className="safe-top shrink-0 px-4 pb-3">
          {headerOpen ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs tracking-widest text-faint uppercase">Field atlas</p>
                  <h1 className="font-serif text-2xl leading-tight">The American Atlas</h1>
                </div>
                <div className="flex max-w-[58%] items-center gap-1 text-ink">
                  <button
                    type="button"
                    aria-label="Settings"
                    onClick={() => settingsRoute.open("menu")}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line text-ink"
                  >
                    <Settings className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => settingsRoute.open("menu")}
                    className="flex min-w-0 items-center gap-2 rounded-full py-1 pr-2 text-left"
                  >
                    {profile.photo || user?.profileImageUrl ? (
                      <img src={profile.photo || user?.profileImageUrl || ""} alt="" className="size-8 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-elevated text-sm">
                        {(profile.name || user?.displayName || user?.primaryEmail || "A").charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate text-sm">
                      {profile.name || user?.displayName || user?.primaryEmail || "Account"}
                    </span>
                  </button>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <Stat value={stats.places.toLocaleString()} label="Places" />
                <Stat value={stats.points.toLocaleString()} label="Points" />
                <Stat value={String(stats.earned)} label="Badges" />
              </div>
            </>
          ) : null}
          <div className={"grid grid-cols-[1fr_auto] items-center gap-1.5 " + (headerOpen ? "mt-4" : "")}>
            <div
              ref={tabRow}
              onScroll={(event) => {
                const row = event.currentTarget;
                setTabsMore(row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
                setTabsBack(row.scrollLeft > 4);
              }}
              className="-mx-1 flex min-w-0 snap-x gap-0.5 overflow-x-auto rounded-xl bg-bg/60 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              style={(() => {
                // Fade whichever edge has more past it.
                if (!tabsMore && !tabsBack) return undefined;
                const mask = `linear-gradient(to right, ${tabsBack ? "transparent, #000 18%" : "#000"}, ${tabsMore ? "#000 82%, transparent" : "#000"})`;
                return { maskImage: mask, WebkitMaskImage: mask };
              })()}
            >
              {TABS.map(([id, label]) => {
                const Icon = TAB_ICONS[id];
                const on = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    data-tab={id}
                    onClick={(event) => {
                      event.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
                      setTab(id);
                      // With the menu lowered only the tabs show; a tab opens it so you see what you picked.
                      if (sheet < 40) setSheet(50);
                    }}
                    className={
                      "relative flex h-12 w-[4.1rem] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[10px] transition-colors " +
                      (on ? "bg-elevated text-ink shadow-sm" : "text-faint active:bg-elevated/50")
                    }
                  >
                    <Icon className={"size-[18px] " + (on ? "text-accent" : "")} strokeWidth={on ? 2.2 : 1.8} aria-hidden />
                    <span className="max-w-full truncate text-[11px] leading-none">{label}</span>
                    {id === "friends" && unreadTotal ? (
                      <span
                        aria-label={`${unreadTotal} new`}
                        className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] font-semibold text-accent-ink ring-2 ring-surface"
                      >
                        {unreadTotal > 99 ? "99+" : unreadTotal}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              aria-expanded={headerOpen}
              aria-label={headerOpen ? "Hide the header" : "Show the header"}
              onClick={() => setHeaderOpen((open) => !open)}
              className="flex h-12 w-7 items-center justify-center rounded-lg border border-line text-ink"
            >
              <ChevronDown className={"size-4 " + (headerOpen ? "rotate-180" : "")} />
            </button>
          </div>
        </header>

        {tab !== "badges" && tab !== "trips" && tab !== "recap" && tab !== "friends" && tab !== "photos" ? (
          <div className="shrink-0 px-4 pb-3">
            <label className="flex items-center gap-2 rounded-card border border-line bg-bg px-3">
              <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
              <input
                ref={searchInput}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tab === "near" ? "Filter nearby" : stateAbbr ? "Search this state" : "Search your places"}
                className="h-11 w-full bg-transparent text-base text-ink outline-none placeholder:text-faint"
              />
            </label>
          </div>
        ) : null}

        <div ref={listScroller} data-scroller className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {error ? <p className="px-2 pb-2 text-sm text-accent">{error}</p> : null}
          {pinSheet ? (
            <MyPinSheet
              pin={pinSheet.pin}
              at={pinSheet.at}
              onClose={() => setPinSheet(null)}
              onSaved={(saved) => {
                setMyPins((cur) => [saved, ...cur.filter((p) => p.id !== saved.id)]);
                setPinSheet(null);
              }}
              onRemoved={(id) => {
                setMyPins((cur) => cur.filter((p) => p.id !== id));
                setPinSheet(null);
              }}
            />
          ) : null}
          {tab === "yours" && myPins.length ? (
            <div className="mx-2 mb-2 rounded-xl border border-line">
              <button type="button" aria-expanded={pinsOpen} onClick={() => setPinsOpen((o) => !o)} className="flex h-11 w-full items-center gap-2 px-3 text-sm">
                <MapPin className="size-4 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 text-left">
                  Your pins <span className="text-faint">· {myPins.length}</span>
                </span>
                <ChevronDown className={"size-4 text-muted transition-transform " + (pinsOpen ? "rotate-180" : "")} aria-hidden />
              </button>
              {pinsOpen ? (
                <ul className="border-t border-line">
                  {myPins.map((pin) => (
                    <li key={pin.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSheet(30);
                          setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points: [[pin.lon, pin.lat]], maxZoom: 14 }));
                          setPinSheet({ pin, at: null });
                        }}
                        className="flex h-11 w-full items-center gap-2.5 px-3 text-left text-sm"
                      >
                        <span className="size-3 shrink-0 rounded-full ring-2 ring-surface" style={{ background: pin.color }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{pin.name}</span>
                        {pin.note ? <span className="max-w-[40%] truncate text-xs text-faint">{pin.note}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {tab === "yours" ? (
            <button
              type="button"
              onClick={() => setStarRoute(true)}
              className="mb-3 flex w-full items-center gap-3 rounded-card border border-line bg-elevated px-4 py-3 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-xl leading-tight">Star Route</span>
                <span className="block text-sm text-muted">Run a freight company on the counties you&apos;ve collected</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
            </button>
          ) : null}
          {tab === "yours" ? (
            <Yours
              onPickHome={pickHomeOnMap}
              marks={yours}
              gpsStops={gpsStops}
              onShowOnMap={showGroup}
              onRemoveStop={(id) => {
                setGpsStops((cur) => cur.filter((s) => s.id !== id));
                forgetPendingStop(id);
                void removeStop({ data: { id } }).catch(() => {});
              }}
              onShareDay={setShareDay}
              onImport={async (file) => {
                setImportSaid(null);
                const said = await importTravelLog(file).catch((err: unknown) => (err instanceof Error ? err.message : "Couldn't import that file."));
                setImportSaid(said);
                return said;
              }}
              importSaid={importSaid}
              onDismissImport={() => setImportSaid(null)}
              stateAbbr={stateAbbr}
              stateName={stateName}
              selected={selected}
              onBack={() => chooseState(null)}
              onOpen={choose}
            />
          ) : null}
          {tab === "add" && meta ? (
            <AddList
              meta={meta}
              stateAbbr={stateAbbr}
              stateName={stateName}
              category={category}
              query={query}
              rows={addRows}
              everything={loadedPlaces}
              stateRoads={stateRoads}
              onSearch={() => {
                searchInput.current?.focus();
                searchInput.current?.select();
              }}
              savedIds={savedIds}
              covered={new Set(marks.map((mark) => mark.state).filter(Boolean))}
              countyDone={marks.reduce<Record<string, number>>((acc, mark) => {
                if (mark.category === "county" && mark.state) acc[mark.state] = (acc[mark.state] ?? 0) + 1;
                return acc;
              }, {})}
              selected={selected}
              onState={chooseState}
              onCategory={setCategory}
              onOpen={(mark) => choose(mark)}
              onAdd={(mark) => void add(mark, true)}
            />
          ) : null}
          {tab === "near" ? (
            <NearList
              rows={near.filter((item) => !query.trim() || item.name.toLowerCase().includes(query.trim().toLowerCase()))}
              note={nearNote}
              busy={nearBusy}
              savedIds={savedIds}
              selected={selected}
              onLocate={() => void locate()}
              onOpen={choose}
              onAdd={(mark) => void add(mark, true)}
            />
          ) : null}
          {tab === "trips" ? (
            <TripsPanel
              trips={trips}
              marks={marks}
              active={activeTrip}
              recordingId={recordingId}
              onOpen={(id) => setActiveTrip(id)}
              onCreate={() => makeTrip("New trip")}
              onStart={(name) => void startTrip(name)}
              onEnd={() => void endTrip()}
              onRestart={(id) => void restartTrip(id)}
              onDelete={(id) => void dropTrip(id)}
              onRename={(id, name) => void renameTrip(id, name)}
              onOrder={(id, stops) => void orderStops(id, stops)}
              onRecap={(id) => setRecapTrip({ id, justEnded: false })}
            />
          ) : null}
          {tab === "badges" ? (
            <BadgeList
              name={profile.name || user?.displayName || user?.primaryEmail || "Your atlas"}
              photo={profile.photo || user?.profileImageUrl || ""}
              earned={stats.earned}
              total={badges.length}
              marks={marks}
              meta={meta}
              query={badgeQuery}
              onQuery={setBadgeQuery}
              groups={badgeGroups}
              openGroup={openGroup}
              onToggle={(group) => setOpenGroup(openGroup === group ? null : group)}
            />
          ) : null}
          {tab === "recap" ? (
            <RecapPanel
              name={profile.name || user?.displayName || ""}
              marks={marks}
              onOpenPlace={(mark) => {
                chooseState(mark.state);
                openFromMap(mark);
                setSheetInstant(true);
                setSheet(8);
                window.setTimeout(() => setSheetInstant(false), 80);
              }}
            />
          ) : null}
          {tab === "friends" ? (
            <FriendsPanel
              openId={friendId}
              note={friendNote}
              liveNow={livePins}
              watchingLive={friendLive?.id ?? null}
              onUnwatch={(id) => {
                liveHidden.current.add(id);
                trailShown.current = false;
                setFriendLines([]);
                setFriendLive(null);
                setFriendFix(null);
              }}
              onOpen={(id) => {
                setFriendId(id);
                setFriendLines([]);
                trailShown.current = false;
                // Their live trail shows straight away if they're sharing.
                const live = livePins.find((row) => row.id === id);
                setFriendLive(live ? { id: live.id, name: live.name } : null);
              }}
              onClose={() => {
                setFriendId(null);
                setFriendLines([]);
              }}
              onShow={(lines) => {
                trailShown.current = true;
                setFriendLive(null);
                setFriendLines(lines);
                setFriendLook((n) => n + 1);
                setSheetInstant(true);
                setSheet(8);
                window.setTimeout(() => setSheetInstant(false), 80);
              }}
              onWatch={(friend) => {
                trailShown.current = false;
                liveHidden.current.delete(friend.id);
                setFriendLive(friend);
                setFriendLook((n) => n + 1);
                setSheetInstant(true);
                setSheet(8);
                window.setTimeout(() => setSheetInstant(false), 80);
              }}
              meId={user?.id ?? ""}
              places={marks.map((mark) => ({
                id: mark.id,
                name: mark.name,
                state: mark.state,
                category: mark.category,
                lat: mark.lat,
                lon: mark.lon,
                visitedOn: [...mark.visits].map((visit) => visit.visitedOn).filter(Boolean).sort().at(-1) ?? null,
              }))}
              you={tracker ?? you}
              onOpenBoard={(id) => {
                setBoardFocus(id);
                setBoardsOpen(true);
              }}
              onOpenHere={(lat, lon, label, from) => {
                setFriendId(null);
                setSpot({ id: `here:${lat.toFixed(3)},${lon.toFixed(3)}`, lat, lon, from: from ?? null, sheet, label: label ?? "Here" });
                setSheetInstant(true);
                setSheet(8);
                window.setTimeout(() => setSheetInstant(false), 80);
              }}
              resume={resumeChat}
              onResumed={() => setResumeChat(null)}
              onOpenPlace={(place, from) => {
                const mark: Mark = marks.find((item) => item.id === place.id) ?? {
                  id: place.id,
                  name: place.name,
                  category: place.category,
                  state: place.state,
                  lat: place.lat,
                  lon: place.lon,
                  points: place.points,
                  sys: "",
                  paths: [],
                  visitedOn: null,
                  note: "",
                  photo: "",
                  visits: [],
                };
                const lat = place.lat ?? mark.lat;
                const lon = place.lon ?? mark.lon;
                setSpot(lat != null && lon != null ? { id: mark.id, lat, lon, from: from ?? null, sheet } : null);
                chooseState(place.state);
                openFromMap(mark);
                setSheetInstant(true);
                setSheet(8);
                window.setTimeout(() => setSheetInstant(false), 80);
              }}
              onShowGroup={(ids) => {
                const pins = livePins.filter((pin) => ids.includes(pin.id));
                if (!pins.length) return 0;
                setFitTo((cur) => ({ tick: (cur?.tick ?? 0) + 1, points: pins.map((pin) => [pin.lon, pin.lat]), maxZoom: 10 }));
                setSheetInstant(true);
                setSheet(8);
                window.setTimeout(() => setSheetInstant(false), 80);
                return pins.length;
              }}
              sharedRecording={trips.find((trip) => trip.recording)?.groupId ?? null}
              onStartShared={async (groupId, name) => {
                const mine = trips.find((trip) => trip.groupId === groupId && !trip.recording);
                if (mine) {
                  if (await ensureTracking()) await beginRecording(mine.id, groupId);
                } else await startTrip(name, groupId);
              }}
              onEndShared={() => void endTrip()}
              onShowShared={(groupId, name, travelers) => {
                const routes = travelers
                  .map((traveler, index) => ({
                    who: traveler.userId === user?.id ? "You" : traveler.name.split(" ")[0] ?? "Friend",
                    color: TRAVELER_COLORS[index % TRAVELER_COLORS.length] as string,
                    lines: trackLines(traveler.track),
                    dots: traveler.spots.map((spot) => [spot[0], spot[1]] as [number, number]),
                  }))
                  .filter((route) => route.lines.length || route.dots.length);
                if (!routes.length) return 0;
                showRoutes(
                  `${name} · everyone's routes`,
                  routes,
                  routes.map((route) => ({ name: route.who, color: route.color })),
                );
                return routes.length;
              }}
              onShareLive={async (ids) => {
                try {
                  // The group first; anyone you were already sharing with keeps a spot if there's room.
                  const shared = await useLiveShare.getState().setAll([...ids, ...useLiveShare.getState().viewers]);
                  if (!trackTravel && !shareOnly) setShareOnly(true);
                  const inGroup = shared.filter((id) => ids.includes(id)).length;
                  return inGroup < ids.length
                    ? `Sharing your location with ${inGroup} of them (3 friends at a time is the most).`
                    : `Sharing your location with ${inGroup === 1 ? "them" : `all ${inGroup}`}. Turn it off in the Ghost trail panel.`;
                } catch (err) {
                  return err instanceof Error ? err.message : "Couldn't share your location.";
                }
              }}
              onAddToMap={async (photo, place) => {
                const id = `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
                const row: PhotoInfo = {
                  id,
                  poiId: place.id,
                  tripId: "",
                  caption: "",
                  // Where and when the photo was taken, when the chat kept that; else the place and now.
                  takenAt: photo.takenAt ?? Date.now(),
                  lat: photo.lat ?? place.lat,
                  lon: photo.lon ?? place.lon,
                  shared: false,
                  thumb: photo.thumb,
                };
                await savePhoto({ data: { ...row, image: photo.image } });
                setPhotos((prev) => [row, ...prev]);
              }}
            />
          ) : null}
          {tab === "photos" ? (
            <PhotosPanel
              photos={photos}
              marks={marks}
              trips={trips}
              trip={recordingTrip}
              onChange={setPhotos}
              suggest={suggestPhotoPlace}
              addPlace={addPhotoPlace}
            />
          ) : null}
        </div>

        </div>
      </aside>
      {tabsOn ? (
        <AppTabBar
          active={activeTab}
          unread={unreadTotal}
          boardsDot={Boolean(carDue)}
          icon={markerIcon}
          color={markerColor}
          onTab={pickTab}
          onCamera={openSnap}
          journal={hunting}
        />
      ) : null}
      {snapOpen ? (
        <ChatCamera
          icon={markerIcon}
          color={markerColor}
          canPlace={Boolean(tracker ?? you)}
          sendLabel="Send to…"
          onClose={() => setSnapOpen(false)}
          onSend={async (file, withPlace) => {
            const fix = tracker ?? you;
            const picture = await chatPhotoData(file);
            setSnap({ ...picture, lat: withPlace && fix ? fix.lat : null, lon: withPlace && fix ? fix.lon : null, takenAt: Date.now() });
          }}
          onSendVideo={(file) => setSnapVideo(file)}
          onSendMany={(files) => {
            // Several photos from the phone: the same send sheet as photos shared into the app.
            setSnapOpen(false);
            setShared({ images: files.map((f) => URL.createObjectURL(f)) });
          }}
        />
      ) : null}
      {snapVideo ? <SendVideoSheet file={snapVideo} onClose={() => setSnapVideo(null)} /> : null}
      {shared ? (
        <SendToSheet
          label={sharedLabel(shared)}
          hint={shared.files?.length && !shared.images?.length ? shared.files.map((f) => f.name).join(", ").slice(0, 90) : shared.images?.length ? undefined : (() => {
            const text = shared.text ?? "";
            return text.length > 90 ? `${text.slice(0, 90)}…` : text;
          })()}
          preview={shared.images?.[0]}
          onClose={() => setShared(null)}
          onSend={async (thread) => {
            const newId = () => `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
            const { sharedText } = await import("@/lib/share-in");
            const text = sharedText(shared).slice(0, 4000);
            if (shared.images?.length) {
              // Photos, as chat photos; the words go with the first one.
              const album = shared.images.length > 1 ? `al-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` : undefined;
              for (const [i, url] of shared.images.entries()) {
                const picture = await chatPhotoData(await (await fetch(url)).blob());
                await sendSealed({ data: { thread, id: newId(), kind: "photo", body: i === 0 ? text.slice(0, 500) : "", ...picture, lat: null, lon: null, takenAt: Date.now(), ...(album ? { album } : {}) } });
              }
            } else if (text && !shared.files?.length) await sendSealed({ data: { thread, id: newId(), kind: "text", body: text } });
            // Videos and files: through the chat's own uploads (shrunk or packed, with progress in the chat).
            if (shared.files?.length) {
              const { sharedFile } = await import("@/lib/share-in");
              const { sendMedia } = await import("@/lib/chat-media");
              // Words with no photo to carry them (a caption from the app that shared): a message of their own.
              if (text && !shared.images?.length && !/^\S+\.\w{2,5}$/.test(text)) await sendSealed({ data: { thread, id: newId(), kind: "text", body: text } });
              for (const item of shared.files) {
                const file = await sharedFile(item);
                const result = await sendMedia(thread, file, item.type.startsWith("video/") ? "video" : "file", newId());
                if (typeof result === "object" && result.error !== "Cancelled.") throw new Error(result.error);
              }
            }
          }}
        />
      ) : null}
      {snap ? (
        <SendToSheet
          label="Send the picture"
          hint={snap.lat != null ? "With where you took it." : undefined}
          preview={snap.thumb}
          onClose={() => setSnap(null)}
          onSend={async (thread) => {
            const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
            await sendSealed({ data: { thread, id, kind: "photo", body: "", ...snap } });
          }}
        />
      ) : null}
      {tourOpen ? <Tour step={tourStep} onStep={setTourStep} onDone={finishTour} /> : null}
    </main>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate font-serif text-2xl leading-none">{value}</div>
      <div className="mt-1 text-xs tracking-wide text-muted uppercase">{label}</div>
    </div>
  );
}

function Yours({
  onPickHome,
  marks,
  gpsStops,
  stateAbbr,
  stateName,
  selected,
  onBack,
  onOpen,
  onShowOnMap,
  onRemoveStop,
  onShareDay,
  onImport,
  importSaid,
  onDismissImport,
}: {
  /** Drop your home pin where the map's crosshair is. */
  onPickHome: () => void;
  marks: Mark[];
  gpsStops: GpsStop[];
  /** Bring back an exported travel log; resolves to what happened, in words. */
  onImport: (file: File) => Promise<string>;
  importSaid: string | null;
  onDismissImport: () => void;
  stateAbbr: string | null;
  stateName: string | null;
  selected: string | null;
  onBack: () => void;
  onOpen: (mark: Mark) => void;
  onShowOnMap: (label: string, spots: GroupSpot[]) => void;
  onRemoveStop: (id: string) => void;
  onShareDay: (day: string) => void;
}) {
  const [view, setView] = useState<"places" | "stops">(() => {
    try {
      return localStorage.getItem("atlas.yours-view") === "stops" ? "stops" : "places";
    } catch {
      return "places";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("atlas.yours-view", view);
    } catch {
      /* fine */
    }
  }, [view]);
  const importNote = importSaid ? (
    <div role="status" className="mx-1 mb-2 flex items-start gap-2 rounded-card border border-line bg-surface px-3 py-2 text-sm">
      <p className="min-w-0 flex-1">{importSaid}</p>
      <button type="button" onClick={onDismissImport} aria-label="Dismiss" className="-my-1 -mr-1 grid size-8 shrink-0 place-items-center text-muted">
        <X className="size-4" />
      </button>
    </div>
  ) : null;
  if (marks.length === 0) {
    return (
      <div className="px-2 py-6">
        {importNote}
        {stateAbbr ? (
          <button type="button" onClick={onBack} className="mb-3 flex h-11 items-center gap-1 text-sm text-muted">
            <ChevronLeft className="size-4" aria-hidden="true" />
            All states
          </button>
        ) : null}
        <p className="font-serif text-xl">The map is clear.</p>
        <p className="mt-2 text-sm text-muted">
          Add places from the Add tab.
        </p>
        <div className="mt-5 rounded-card border border-line p-3">
          <p className="text-sm font-medium">Have a travel log?</p>
          <p className="mt-0.5 text-xs text-muted">Bring back the places, visits and stops you exported from the Stops view.</p>
          <ImportLogButton onImport={onImport} className="mt-2" />
        </div>
      </div>
    );
  }
  return (
    <div>
      {importNote}
      {stateAbbr ? (
        <div className="mb-2 flex items-center gap-2 pr-2">
          <button type="button" onClick={onBack} className="flex h-11 min-w-0 flex-1 items-center gap-1 px-2 text-sm text-muted">
            <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{stateName}</span>
          </button>
          <CountyRing done={marks.filter((m) => m.category === "county").length} total={COUNTY_COUNTS[stateAbbr] ?? 0} />
          <span className="shrink-0 text-xs text-muted">
            {marks.filter((m) => m.category === "county").length}/{COUNTY_COUNTS[stateAbbr] ?? "?"} counties
          </span>
        </div>
      ) : null}
      {/* Places: one row per place. Stops: every visit, by day, week, month or state. */}
      <div className="mb-2 flex items-center gap-1 px-1" role="tablist" aria-label="Show">
        {(["places", "stops"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={
              "h-9 rounded-full px-4 text-sm transition-colors " +
              (view === id ? "bg-ink font-medium text-bg" : "border border-line text-muted")
            }
          >
            {id === "places" ? `Places · ${marks.length}` : "Stops"}
          </button>
        ))}
      </div>
      {view === "stops" ? (
        <StopsLog
          marks={marks}
          gpsStops={stateAbbr ? gpsStops.filter((s) => s.state === stateAbbr) : gpsStops}
          onOpen={onOpen}
          onShowOnMap={onShowOnMap}
          onRemoveStop={onRemoveStop}
          onShareDay={onShareDay}
          onImport={onImport}
        />
      ) : (
        <ul>
          {marks.map((mark) => (
            <Row
              key={mark.id}
              mark={mark}
              active={mark.id === selected}
              saved
              onOpen={() => onOpen(mark)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function AddList({
  meta,
  stateAbbr,
  stateName,
  category,
  query,
  everything,
  stateRoads,
  onSearch,
  rows,
  savedIds,
  covered,
  countyDone,
  selected,
  onState,
  onCategory,
  onOpen,
  onAdd,
}: {
  meta: AtlasMeta;
  stateAbbr: string | null;
  stateName: string | null;
  category: string | null;
  query: string;
  /** Every place in the state (all categories), for searching the whole state. */
  everything: (CatalogPlace & { cat: string })[];
  stateRoads: RoadRec[];
  onSearch: () => void;
  rows: RoadRec[] | CatalogPlace[];
  savedIds: Set<string>;
  covered: Set<string>;
  /** Counties added, per state. */
  countyDone: Record<string, number>;
  selected: string | null;
  onState: (abbr: string | null) => void;
  onCategory: (category: string | null) => void;
  onOpen: (mark: Mark) => void;
  onAdd: (mark: Mark) => void;
}) {
  const [shown, setShown] = useState(60);
  const sentinel = useRef<HTMLLIElement>(null);

  useEffect(() => {
    setShown(60);
  }, [category, query, stateAbbr]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || shown >= rows.length) return;
    const root = node.closest("[data-scroller]");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown((count) => count + 80);
      },
      { root: root instanceof Element ? root : null, rootMargin: "280px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [category, query, rows.length, shown, stateAbbr]);

  if (!stateAbbr) {
    const q = query.trim().toLowerCase();
    const states = meta.states.filter((state) => !q || state.name.toLowerCase().includes(q) || state.abbr.toLowerCase().includes(q));
    return (
      <ul>
        {states.map((state) => {
          const added = covered.has(state.abbr);
          return (
            <li key={state.abbr} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onState(state.abbr)}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-elevated"
              >
                <CountyRing done={countyDone[state.abbr] ?? 0} total={COUNTY_COUNTS[state.abbr] ?? 0} />
                <span className="w-8 font-serif text-lg">{state.abbr}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{state.name}</span>
                {countyDone[state.abbr] ? (
                  <span className="shrink-0 text-[11px] text-faint">
                    {countyDone[state.abbr]}/{COUNTY_COUNTS[state.abbr] ?? "?"} counties
                  </span>
                ) : null}
              </button>
              {added ? (
                <span className="mr-2 flex items-center gap-1 text-xs text-muted">
                  <Check className="size-4 text-accent" aria-hidden="true" />
                  Added
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onAdd(stateToMark(state))}
                  className="mr-1 h-10 shrink-0 rounded-lg border border-line px-3 text-xs"
                >
                  Add
                </button>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  if (!category) {
    const q = query.trim();
    return (
      <div>
        <button type="button" onClick={() => onState(null)} className="mb-2 flex h-11 items-center gap-1 px-2 text-sm text-muted">
          <ChevronLeft className="size-4" aria-hidden="true" />
          All states
        </button>
        <div className="flex items-center justify-between gap-3 px-2">
          <div className="flex min-w-0 items-center gap-1">
            <h2 className="truncate font-serif text-2xl">{stateName}</h2>
            <button
              type="button"
              onClick={onSearch}
              aria-label={`Search all of ${stateName}`}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:bg-elevated"
            >
              <Search className="size-5" aria-hidden="true" />
            </button>
          </div>
          {covered.has(stateAbbr) ? (
            <span className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-line px-3 text-xs">
              <Check className="size-4 text-accent" aria-hidden="true" />
              Added
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                const state = meta.states.find((item) => item.abbr === stateAbbr);
                if (state) onAdd(stateToMark(state));
              }}
              className="h-10 shrink-0 rounded-lg border border-line bg-bg px-3 text-xs"
            >
              Add state
            </button>
          )}
        </div>
        {q ? (
          <StateSearch
            query={q}
            stateAbbr={stateAbbr}
            stateName={stateName ?? stateAbbr}
            meta={meta}
            everything={everything}
            stateRoads={stateRoads}
            savedIds={savedIds}
            selected={selected}
            onOpen={onOpen}
            onAdd={onAdd}
          />
        ) : null}
        <p className={"px-2 pt-1 pb-3 text-xs text-muted " + (q ? "hidden" : "")}>
          Pick a category, search everything with the magnifying glass, or tap a city or highway on the map. The card is where you add it.
        </p>
        <div className={"grid grid-cols-2 content-start gap-1.5 px-1 pb-2 " + (q ? "hidden" : "")}>
          {meta.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategory(cat.id)}
              className="min-h-11 rounded-lg border border-line bg-bg px-3 py-2 text-left text-sm hover:bg-elevated"
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const label = meta.categories.find((cat) => cat.id === category)?.label ?? category;
  const capped = rows.slice(0, shown);
  return (
    <div>
      <button type="button" onClick={() => onCategory(null)} className="mb-2 flex h-11 items-center gap-1 px-2 text-sm text-muted">
        <ChevronLeft className="size-4" aria-hidden="true" />
        {stateName}
      </button>
      <h2 className="px-2 pb-2 font-serif text-2xl">{label}</h2>
      {capped.length === 0 ? <p className="px-2 py-4 text-sm text-muted">Nothing in this list.</p> : null}
      <ul>
        {category === "route"
          ? (capped as RoadRec[]).map((road) => {
              const mark = roadToMark(road, stateAbbr);
              return (
                <Row
                  key={road.id}
                  mark={mark}
                  active={road.id === selected}
                  saved={savedIds.has(road.id)}
                  onOpen={() => onOpen(mark)}
                  onAdd={() => onAdd(mark)}
                />
              );
            })
          : (capped as CatalogPlace[]).map((place) => {
              const mark = placeToMark(place, category, stateAbbr);
              return (
                <Row
                  key={place.id}
                  mark={mark}
                  active={place.id === selected}
                  saved={savedIds.has(place.id)}
                  onOpen={() => onOpen(mark)}
                  onAdd={() => onAdd(mark)}
                />
              );
            })}
        {shown < rows.length ? (
          <li ref={sentinel} className="px-2 py-3 text-xs text-muted">
            Loading more…
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Everything in a state matching a search: places of every kind, roads, and counties. */
function StateSearch({
  query,
  stateAbbr,
  stateName,
  meta,
  everything,
  stateRoads,
  savedIds,
  selected,
  onOpen,
  onAdd,
}: {
  query: string;
  stateAbbr: string;
  stateName: string;
  meta: AtlasMeta;
  everything: (CatalogPlace & { cat: string })[];
  stateRoads: RoadRec[];
  savedIds: Set<string>;
  selected: string | null;
  onOpen: (mark: Mark) => void;
  onAdd: (mark: Mark) => void;
}) {
  const [counties, setCounties] = useState<CatalogPlace[]>([]);
  const [limit, setLimit] = useState(60);
  useEffect(() => {
    let dead = false;
    void loadPlaces("county", stateAbbr)
      .then((rows) => {
        if (!dead) setCounties(rows);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [stateAbbr]);
  useEffect(() => setLimit(60), [query]);
  const label = (cat: string) => meta.categories.find((item) => item.id === cat)?.label ?? cat;
  const q = query.toLowerCase();
  const results = useMemo(() => {
    const out: { mark: Mark; kind: string; rank: number }[] = [];
    // Names that start with the search come before ones that only contain it.
    const rank = (name: string) => (name.toLowerCase().startsWith(q) ? 0 : 1);
    for (const road of stateRoads) if (roadMatches(road, query)) out.push({ mark: roadToMark(road, stateAbbr), kind: "Road", rank: rank(road.name) });
    for (const county of counties) if (placeMatches(county, query)) out.push({ mark: placeToMark(county, "county", stateAbbr), kind: "County", rank: rank(county.name) });
    for (const place of everything) if (placeMatches(place, query)) out.push({ mark: placeToMark(place, place.cat, stateAbbr), kind: label(place.cat), rank: rank(place.name) });
    const seen = new Set<string>();
    return out
      .filter((row) => (seen.has(row.mark.id) ? false : (seen.add(row.mark.id), true)))
      .sort((a, b) => a.rank - b.rank || (b.mark.points ?? 0) - (a.mark.points ?? 0) || a.mark.name.localeCompare(b.mark.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, everything, stateRoads, counties, stateAbbr]);
  return (
    <div className="pt-2">
      <p className="px-2 pb-1 text-xs text-faint">
        {results.length ? `${results.length.toLocaleString()} in ${stateName}` : everything.length ? `Nothing in ${stateName} matches "${query}".` : "Loading the state…"}
      </p>
      <ul>
        {results.slice(0, limit).map((row) => (
          <Row
            key={row.mark.id}
            mark={row.mark}
            active={row.mark.id === selected}
            saved={savedIds.has(row.mark.id)}
            extra={row.kind}
            onOpen={() => onOpen(row.mark)}
            onAdd={() => onAdd(row.mark)}
          />
        ))}
      </ul>
      {results.length > limit ? (
        <button type="button" onClick={() => setLimit(limit + 100)} className="h-11 w-full text-sm text-muted">
          Show more
        </button>
      ) : null}
    </div>
  );
}

function NearList({
  rows,
  note,
  busy,
  savedIds,
  selected,
  onLocate,
  onOpen,
  onAdd,
}: {
  rows: NearMark[];
  note: string | null;
  busy: boolean;
  savedIds: Set<string>;
  selected: string | null;
  onLocate: () => void;
  onOpen: (mark: Mark) => void;
  onAdd: (mark: Mark) => void;
}) {
  return (
    <div>
      <div className="px-2 pb-3">
        <button
          type="button"
          onClick={onLocate}
          disabled={busy}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-ink bg-elevated text-sm disabled:opacity-60"
        >
          <Locate className="size-4" aria-hidden="true" />
          {busy ? "Finding you…" : "Places near me"}
        </button>
        <p className="mt-2 text-xs text-muted">Needs location access.</p>
        {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
      </div>
      <ul>
        {rows.map((item) => (
          <Row
            key={item.id}
            mark={item}
            active={item.id === selected}
            saved={savedIds.has(item.id)}
            extra={`${item.miles} mi`}
            onOpen={() => onOpen(item)}
            onAdd={() => onAdd(item)}
          />
        ))}
      </ul>
    </div>
  );
}

function BadgeList({
  name,
  photo,
  earned,
  total,
  marks,
  meta,
  query,
  onQuery,
  groups,
  openGroup,
  onToggle,
}: {
  name: string;
  photo: string;
  earned: number;
  total: number;
  marks: Mark[];
  meta: AtlasMeta | null;
  query: string;
  onQuery: (value: string) => void;
  groups: [string, BadgeView[]][];
  openGroup: string | null;
  onToggle: (group: string) => void;
}) {
  const progress = collectProgress(marks, meta);
  return (
    <div className="px-2">
      <div className="flex items-center gap-3">
        {photo ? (
          <img src={photo} alt="" className="size-14 rounded-full object-cover" />
        ) : (
          <span className="grid size-14 place-items-center rounded-full bg-elevated font-serif text-2xl">{name.charAt(0).toUpperCase()}</span>
        )}
        <div className="min-w-0">
          <p className="text-xs tracking-widest text-faint uppercase">Profile</p>
          <h2 className="truncate font-serif text-2xl leading-tight">{name}</h2>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">
        {earned} of {total} badges
      </p>
      <div className="mt-3 space-y-2">
        {progress.map((row) => (
          <div key={row.label}>
            <div className="flex items-baseline justify-between text-xs text-muted">
              <span>{row.label}</span>
              <span>
                {row.have} of {row.total}
              </span>
            </div>
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line">
              <span className="block h-1.5 rounded-full bg-accent" style={{ width: `${row.total ? Math.min(100, (row.have / row.total) * 100) : 0}%` }} />
            </span>
          </div>
        ))}
      </div>
      <label className="mt-3 flex items-center gap-2 rounded-card border border-line bg-bg px-3">
        <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Search badges"
          className="h-11 w-full bg-transparent text-base outline-none placeholder:text-faint"
        />
      </label>
      {!query.trim() ? <ClosestBadges groups={groups} /> : null}
      <div className="mt-3 space-y-2">
        {groups.map(([group, items]) => {
          const got = items.filter((item) => item.earned).length;
          const open = openGroup === group || query.trim().length > 0;
          const shown = open ? items.slice(0, query.trim() ? 40 : 80) : [];
          return (
            <section key={group} className="rounded-card border border-line bg-bg">
              <button type="button" onClick={() => onToggle(group)} className="flex min-h-11 w-full items-center justify-between px-3 text-left">
                <span className="text-sm">{group}</span>
                <span className="text-xs text-muted">
                  {got}/{items.length}
                </span>
              </button>
              {open ? (
                <ul className="border-t border-line">
                  {shown.map((badge) => (
                    <li key={badge.id} className="flex items-center gap-2 px-3 py-2">
                      <BadgeIcon group={group} earned={badge.earned} />
                      <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={"text-sm " + (badge.earned ? "text-ink" : "text-muted")}>{badge.name}</span>
                        <span className="shrink-0 text-xs text-faint">
                          {badge.earned ? "Earned" : `${badge.have}/${badge.total}`}
                        </span>
                      </div>
                      <p className="text-xs text-faint">{badge.detail}</p>
                      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-line">
                        <span
                          className={"block h-1 rounded-full " + (badge.earned ? "bg-accent" : "bg-state")}
                          style={{ width: `${Math.min(100, (badge.have / badge.total) * 100)}%` }}
                        />
                      </span>
                      </div>
                    </li>
                  ))}
                  {items.length > shown.length ? (
                    <li className="px-3 py-2 text-xs text-muted">Search to see the rest of this set.</li>
                  ) : null}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** The three unearned badges you're furthest along on (or the first few to go for). */
function ClosestBadges({ groups }: { groups: [string, BadgeView[]][] }) {
  const all = groups.flatMap(([group, items]) => items.filter((b) => !b.earned).map((b) => ({ b, group })));
  const near = [...all].sort((x, y) => y.b.have / y.b.total - x.b.have / x.b.total || x.b.total - y.b.total).slice(0, 3);
  if (!near.length) return null;
  return (
    <section aria-label="Closest to earning" className="mt-3 rounded-card border border-line bg-bg p-3">
      <p className="text-xs tracking-widest text-faint uppercase">Closest to earning</p>
      <ul className="mt-1">
        {near.map(({ b, group }) => (
          <li key={b.id} className="flex items-center gap-2 py-1.5">
            <BadgeIcon group={group} earned={false} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm">{b.name}</span>
                <span className="shrink-0 text-xs text-faint">
                  {b.have}/{b.total}
                </span>
              </div>
              <p className="text-xs text-faint">{b.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({
  mark,
  active,
  saved,
  extra,
  onOpen,
  onAdd,
}: {
  mark: Mark;
  active: boolean;
  saved: boolean;
  extra?: string;
  onOpen: () => void;
  onAdd?: () => void;
}) {
  const sys = mark.category === "route" ? (mark.sys as System) || "SR" : "place";
  const label = mark.category === "route" ? mark.id.split(":")[3] || mark.sys : "P";
  return (
    <li className={"flex items-center gap-1 rounded-lg pr-1 " + (active ? "bg-elevated" : "")}>
      <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left">
        <Shield sys={sys} label={label} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{mark.name}</span>
          <span className="text-xs text-muted">
            {mark.state}
            {extra ? ` · ${extra}` : ""} · {saved && mark.visits.length > 1 ? `${earnedPoints(mark)} pts · ${mark.visits.length} visits` : `${mark.points} pts`}
          </span>
        </span>
      </button>
      {saved ? (
        <Check className="mr-2 size-4 shrink-0 text-accent" aria-label="Added" />
      ) : onAdd ? (
        <button type="button" onClick={onAdd} className="h-10 shrink-0 rounded-lg border border-line px-3 text-xs">
          Add
        </button>
      ) : null}
    </li>
  );
}

function collectProgress(marks: Mark[], meta: AtlasMeta | null) {
  const have = (cat: string) => marks.filter((mark) => mark.category === cat).length;
  const total = (cat: string, fallback: number) => meta?.categories.find((item) => item.id === cat)?.count || fallback;
  const states = new Set(marks.map((mark) => mark.state).filter(Boolean)).size;
  const parks = marks.filter((mark) => mark.category === "park" && /national park$/i.test(mark.name) && !/tribal/i.test(mark.name)).length;
  return [
    { label: "States", have: states, total: meta?.states.length ?? 51 },
    { label: "National parks", have: Math.min(parks, 62), total: 62 },
    { label: "High points", have: have("highpoint"), total: total("highpoint", 50) },
    { label: "Scenic drives", have: have("drive"), total: total("drive", 20) },
  ];
}

function moveStop<T>(list: T[], from: number, to: number) {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Each traveler on a shared trip gets one of these, in order. */
const TRAVELER_COLORS = ["#e8553a", "#3dbebf", "#e2b15a", "#9b7be0", "#6cc56b", "#e07bb4"];

const EMPTY_ROUTES: { color: string; lines: [number, number][][] }[] = [];

function TripsPanel({
  trips,
  marks,
  active,
  recordingId,
  onOpen,
  onCreate,
  onStart,
  onEnd,
  onRestart,
  onDelete,
  onRename,
  onOrder,
  onRecap,
}: {
  trips: Trip[];
  marks: Mark[];
  active: string | null;
  recordingId: string | null;
  onOpen: (id: string) => void;
  onCreate: () => Promise<string>;
  onStart: (name: string) => void;
  onEnd: () => void;
  onRestart: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onOrder: (id: string, stops: TripStop[]) => void;
  onRecap: (id: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<TripStop[] | null>(null);
  const [name, setName] = useState("");
  const [naming, setNaming] = useState(false);
  const [draft, setDraft] = useState("");
  const trip = trips.find((item) => item.id === editing) ?? null;
  const byId = useMemo(() => new Map(marks.map((mark) => [mark.id, mark])), [marks]);

  useEffect(() => {
    setName(trip?.name ?? "");
  }, [trip?.id, trip?.name]);

  if (!trip) {
    return (
      <div className="px-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-2xl">Trips</h2>
          {recordingId ? (
            <button type="button" onClick={onEnd} className="h-11 shrink-0 rounded-lg bg-accent px-3 text-sm text-accent-ink">
              End trip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft("");
                setNaming(true);
              }}
              className="h-11 shrink-0 rounded-lg border border-ink bg-elevated px-3 text-sm"
            >
              Start a trip
            </button>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          Start a trip to record its route and every place you pass.
        </p>
        {naming ? (
          <form
            className="mt-3 rounded-lg border border-line px-3 py-3"
            onSubmit={(event) => {
              event.preventDefault();
              const next = draft.trim();
              if (!next) return;
              setNaming(false);
              onStart(next);
            }}
          >
            <label className="block text-xs text-muted">
              Name
              <input
                autoFocus
                value={draft}
                placeholder="Lake Superior loop"
                enterKeyHint="go"
                onChange={(event) => setDraft(event.target.value.slice(0, 80))}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-faint"
              />
            </label>
            <div className="mt-2 flex gap-2">
              <button
                type="submit"
                disabled={!draft.trim()}
                className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint"
              >
                Start
              </button>
              <button type="button" onClick={() => setNaming(false)} className="h-11 flex-1 rounded-lg border border-line text-sm">
                Not now
              </button>
            </div>
          </form>
        ) : null}
        <button
          type="button"
          onClick={() => {
            void onCreate().then((id) => {
              setSearch("");
              setEditing(id);
              onOpen(id);
            });
          }}
          className="mt-3 h-11 w-full rounded-lg border border-line text-sm text-muted"
        >
          Or plan one by hand
        </button>
        {trips.length === 0 ? <p className="mt-4 text-sm text-muted">No trips yet.</p> : null}
        <ul className="mt-3 space-y-1">
          {trips.map((item) => (
            <li key={item.id} className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={active === item.id}
                onClick={() => {
                  setSearch("");
                  setEditing(item.id);
                  onOpen(item.id);
                }}
                className={"h-11 min-w-0 flex-1 truncate rounded-lg px-2 text-left text-sm " + (active === item.id ? "bg-elevated text-ink" : "text-muted")}
              >
                {item.name}
                <span className="text-xs text-faint">
                  {" "}
                  · {item.stops.length}
                  {recordingId === item.id ? " · recording" : ""}
                </span>
              </button>
              {item.stops.length || item.startedAt ? (
                <button type="button" onClick={() => onRecap(item.id)} className="h-11 px-2 text-xs text-muted">
                  Recap
                </button>
              ) : null}
              <button type="button" onClick={() => onDelete(item.id)} className="h-11 px-2 text-xs text-faint">
                Delete
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const stops = preview ?? trip.stops;
  const q = search.trim().toLowerCase();
  const results = marks.filter((mark) => !q || mark.name.toLowerCase().includes(q)).slice(0, 40);

  const startDrag = (index: number, event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const base = trip.stops.slice();
    const startY = event.clientY;
    let to = index;
    setPreview(base);
    const move = (ev: PointerEvent) => {
      const shift = Math.round((ev.clientY - startY) / 48);
      const next = Math.max(0, Math.min(base.length - 1, index + shift));
      if (next === to) return;
      to = next;
      setPreview(moveStop(base, index, next));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPreview(null);
      if (to !== index) onOrder(trip.id, moveStop(base, index, to));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="px-2">
      <button
        type="button"
        onClick={() => setEditing(null)}
        className="mb-2 flex h-11 items-center gap-1 text-sm text-muted"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        All trips
      </button>
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (name.trim() && name.trim() !== trip.name) onRename(trip.id, name);
          else setName(trip.name);
        }}
        aria-label="Trip name"
        className="h-11 w-full rounded-lg border border-line bg-bg px-3 font-serif text-xl outline-none"
      />
      {recordingId === trip.id ? (
        <button type="button" onClick={onEnd} className="mt-3 h-11 w-full rounded-lg bg-accent text-sm text-accent-ink">
          End trip
        </button>
      ) : (
        <button type="button" onClick={() => onRestart(trip.id)} className="mt-3 h-11 w-full rounded-lg border border-ink bg-elevated text-sm">
          Restart trip
        </button>
      )}
      {trip.stops.length || trip.startedAt ? (
        <button type="button" onClick={() => onRecap(trip.id)} className="mt-2 h-11 w-full rounded-lg border border-line text-sm">
          Trip recap
        </button>
      ) : null}
      <label className="mt-3 flex items-center gap-2 rounded-card border border-line bg-bg px-3">
        <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search your places"
          className="h-11 w-full bg-transparent text-base outline-none placeholder:text-faint"
        />
      </label>
      <p className="mt-3 text-xs tracking-widest text-faint uppercase">Order</p>
      {stops.length === 0 ? <p className="mt-1 text-sm text-muted">No stops yet. Search below to add one.</p> : null}
      <ul className="mt-1">
        {stops.map((stop, index) => {
          const mark = byId.get(stop.poiId);
          return (
            <li key={stop.id} className="flex h-12 items-center gap-2">
              <button
                type="button"
                aria-label={`Drag ${mark?.name ?? "stop"} to reorder`}
                onPointerDown={(event) => startDrag(index, event)}
                className="grid h-11 w-8 shrink-0 cursor-grab place-items-center text-faint touch-none"
              >
                <GripVertical className="size-4" />
              </button>
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-medium text-accent-ink">{index + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{mark?.name ?? "Removed place"}</span>
              <button
                type="button"
                onClick={() => onOrder(trip.id, stops.filter((item) => item.id !== stop.id))}
                className="h-11 px-2 text-xs text-faint"
              >
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs tracking-widest text-faint uppercase">Your places</p>
      {marks.length === 0 ? <p className="mt-1 text-sm text-muted">Add a place to the atlas first.</p> : null}
      <ul>
        {results.map((mark) => {
          const count = stops.filter((stop) => stop.poiId === mark.id).length;
          return (
            <li key={mark.id}>
              <button
                type="button"
                onClick={() => onOrder(trip.id, [...stops, { id: `stop:${crypto.randomUUID()}`, poiId: mark.id }])}
                className="flex h-12 w-full items-center gap-2 text-left"
              >
                <span
                  className={
                    "grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium " +
                    (count ? "bg-accent text-accent-ink" : "border border-line text-faint")
                  }
                >
                  {count || "+"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{mark.name}</span>
                  <span className="text-xs text-muted">{count ? `On this trip ×${count} · tap to add again` : mark.state}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function shrinkPhoto(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that photo"));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 640 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const g = canvas.getContext("2d");
        if (!g) {
          reject(new Error("Couldn't read that photo"));
          return;
        }
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", 0.7);
        if (url.length > 140000) reject(new Error("Use a smaller photo"));
        else resolve(url);
      };
      img.onerror = () => reject(new Error("Couldn't read that photo"));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function Detail({
  mark,
  saved,
  stateName,
  onAdd,
  onRemove,
  onSave,
  trips,
  onTrip,
  savedIds,
  onAddAlong,
  onClose,
  placePhotos = [],
  onOpenPhoto,
  onDeletePhoto,
  onAddPhoto,
  onSend,
  onWiki,
  solo = false,
  small = false,
  onShrink,
  onBack,
  backLabel = "Back to the list",
}: {
  mark: Mark;
  saved: boolean;
  stateName: string;
  onAdd: () => void;
  onRemove: () => void;
  onSave: (visits: Visit[]) => void;
  trips: Trip[];
  onTrip: (tripId: string, on: boolean) => void;
  savedIds: Set<string>;
  onAddAlong: (mark: Mark) => void;
  onClose: () => void;
  placePhotos?: PhotoInfo[];
  onOpenPhoto?: (id: string) => void;
  onDeletePhoto?: (id: string) => void;
  onAddPhoto?: (file: File) => Promise<void>;
  /** Send this place to a friend or a trip chat. */
  onSend?: () => void;
  /** Its Wikipedia article, in a card in the middle of the screen. */
  onWiki?: () => void;
  solo?: boolean;
  /** Tucked down to the short card: its name, points and Add (with the chevrons, like the main menu). */
  small?: boolean;
  onShrink?: (small: boolean) => void;
  /** Opened from a list: back to it (takes the Close button's place). */
  onBack?: () => void;
  backLabel?: string;
}) {
  // Swipe the card up for the details, down for the short card.
  const swipe = useRef<{ y: number; at: number } | null>(null);
  // A tall card scrolls: fades at the top (once scrolled) and the bottom (while there's more).
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const measureEdges = () => {
    const el = scroller.current;
    if (!el) return;
    const top = el.scrollTop > 4;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setEdges((cur) => (cur.top === top && cur.bottom === bottom ? cur : { top, bottom }));
  };
  useEffect(() => {
    if (!solo) return;
    measureEdges();
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureEdges);
    ro.observe(el);
    for (const child of [...el.children]) ro.observe(child);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solo, small, mark.id]);
  const road = mark.category === "route" || mark.category === "drive";
  const line = road ? (mark.paths.length ? "Drawn as a thin line along the road." : "This road's line isn't in the atlas yet.") : null;
  const [blurb, setBlurb] = useState<(PlaceBlurb & { source?: WriteUpSource }) | null | undefined>(undefined);
  const [along, setAlong] = useState<Mark[]>([]);
  const [draft, setDraft] = useState<Visit[]>(mark.visits.length ? mark.visits : [freshVisit()]);
  const [which, setWhich] = useState(0);
  const [detailNote, setDetailNote] = useState<string | null>(null);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dropPhoto, setDropPhoto] = useState<string | null>(null);
  const [onRegister, setOnRegister] = useState(mark.category === "register");
  const visitKey = mark.visits.map((visit) => visit.id).join(",");

  useEffect(() => {
    setDraft(mark.visits.length ? mark.visits : [freshVisit()]);
    setWhich((mark.visits.length ? mark.visits : [freshVisit()]).length - 1);
    setDetailNote(null);
    setEditing(false);
    setDropPhoto(null);
    // Start over only for another place or a different set of visits, not on every new `mark` object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mark.id, visitKey]);

  useEffect(() => {
    let dead = false;
    setOnRegister(mark.category === "register");
    if (mark.category !== "register") {
      void loadRegisterAlso().then((also) => {
        if (!dead && (also[mark.id] || Object.values(also).includes(mark.id))) setOnRegister(true);
      });
    }
    return () => {
      dead = true;
    };
  }, [mark.id, mark.category]);

  useEffect(() => {
    let dead = false;
    setBlurb(undefined);
    lookupPlace(mark, stateName).then(async (next) => {
      if (dead) return;
      if (next || !wikiWorthy(mark.category) || mark.lat == null) return setBlurb(next);
      // No Wikipedia article by its name: the other write-ups (Wikidata, the Park Service, an AI search).
      const { writeUpFor } = await import("@/lib/write-up");
      const w = await writeUpFor({ id: mark.id, name: mark.name, lat: mark.lat, lon: mark.lon, state: mark.state, category: mark.category, pts: mark.points }).catch(() => null);
      if (!dead) setBlurb(w && w.source !== "facts" ? { extract: w.text, url: w.url ?? "", source: w.source } : null);
    });
    return () => {
      dead = true;
    };
  }, [mark, stateName]);

  useEffect(() => {
    let dead = false;
    setAlong([]);
    if (!mark.paths.length) return;
    stopsAlong(mark).then((rows) => {
      if (!dead) setAlong(rows.filter((row) => !savedIds.has(row.id)).slice(0, 8));
    });
    return () => {
      dead = true;
    };
  }, [mark, savedIds]);

  const about = blurb?.extract ?? (blurb === null ? fallbackBlurb(mark, stateName) : "Looking up a description…");
  const current = draft[Math.min(which, Math.max(0, draft.length - 1))] ?? draft[0];
  const nextPoints = pointsForVisit(mark.points, draft.length);
  const score = saved
    ? `${earnedPoints({ points: mark.points, visits: draft })} pts from ${draft.length} visit${draft.length === 1 ? "" : "s"}`
    : `${mark.points} pts`;
  function patchVisit(patch: Partial<Visit>) {
    setDraft((prev) => prev.map((visit, index) => (index === which ? { ...visit, ...patch } : visit)));
  }
  useEffect(() => {
    if (!editing) return;
    return pushBack(() => {
      setEditing(false);
      return true;
    });
  }, [editing]);
  if (editing && saved && current) {
    // Its own full screen: inside the card it was squeezed into the lower half
    // and scrolled out of view, especially with the keyboard up.
    return (
      <div role="dialog" aria-label="Visit details" className="fixed inset-0 z-50 overflow-y-auto bg-surface px-4 pb-6 screen-top safe-bottom">
        <ScreenHeader className="-mx-4 bg-surface" title="Visit details" subtitle={mark.name} onBack={() => setEditing(false)} backLabel="Back to the place" />
        <p className="mt-3 text-xs text-faint">First visit 100%, then 85%, 50%, 25%, 10%, then none.</p>
        {draft.length > 1 ? (
          <div className="mt-3 block text-xs text-muted">
            Visit
            <Picker
              label="Visit"
              value={String(which)}
              onChange={(v) => setWhich(Number(v))}
              options={draft.map((visit, index) => ({ value: String(index), label: `Visit ${index + 1} · ${pointsForVisit(mark.points, index)} pts`, sub: visit.visitedOn ?? undefined }))}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink"
            />
          </div>
        ) : null}
        <div className="mt-3 block text-xs text-muted">
          Date
          <DateField label="Visit date" value={current.visitedOn ?? null} max={todayIso()} onChange={(d) => patchVisit({ visitedOn: d })} placeholder="When was it?" className="mt-1 flex h-11 w-full items-center rounded-lg border border-line bg-surface px-3 text-sm text-ink" />
        </div>
        <label className="mt-3 block text-xs text-muted">
          Note
          <textarea
            value={current.note}
            onChange={(event) => patchVisit({ note: event.target.value.slice(0, 500) })}
            rows={3}
            placeholder="What you remember"
            className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-2 text-sm text-ink outline-none"
          />
        </label>
        <p className="mt-3 text-xs text-muted">Photo for this visit</p>
        <label className="mt-1 flex h-11 cursor-pointer items-center justify-center rounded-lg border border-line text-sm text-muted">
          {current.photo ? "Change the visit photo" : "Choose a visit photo"}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              shrinkPhoto(file).then((url) => patchVisit({ photo: url })).catch((err: unknown) => {
                setDetailNote(err instanceof Error ? err.message : "Couldn't use that photo");
              });
            }}
          />
        </label>
        {current.photo ? <img src={current.photo} alt="" className="mt-2 h-28 w-full rounded-lg object-cover" /> : null}
        {current.photo ? (
          <button type="button" onClick={() => patchVisit({ photo: "" })} className="mt-1 text-xs text-faint">
            Remove photo
          </button>
        ) : null}
        {trips.length ? (
          <div className="mt-3 block text-xs text-muted">
            Trip
            <Picker
              label="Trip"
              value={trips.find((trip) => trip.stops.some((stop) => stop.poiId === mark.id))?.id ?? ""}
              onChange={(next) => {
                for (const trip of trips) {
                  if (trip.stops.some((stop) => stop.poiId === mark.id) && trip.id !== next) onTrip(trip.id, false);
                }
                if (next) onTrip(next, true);
              }}
              options={[{ value: "", label: "Not on a trip" }, ...trips.map((trip) => ({ value: trip.id, label: trip.name }))]}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink"
            />
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => {
            onSave(draft.map((visit, index) => (index === which ? { ...current, note: current.note.trim() } : visit)));
            setEditing(false);
          }}
          className="mt-4 flex h-11 w-full items-center justify-center rounded-lg border border-ink bg-elevated text-sm"
        >
          Save details
        </button>
        {detailNote ? <p className="mt-2 text-xs text-muted">{detailNote}</p> : null}
      </div>
    );
  }
  const addButton = (
    <button
      type="button"
      onClick={saved ? onRemove : onAdd}
      className={
        "flex h-11 items-center justify-center gap-2 rounded-card text-sm font-medium " +
        (small ? "shrink-0 px-4 " : "mt-2 w-full ") +
        (saved ? "bg-accent text-accent-ink" : "border border-line bg-bg text-ink")
      }
    >
      {saved ? (small ? <Check className="size-4" aria-hidden /> : null) : null}
      {saved ? (small ? "On your map" : "Remove from map") : "Add to map"}
    </button>
  );
  return (
    <div
      ref={scroller}
      onScroll={solo ? measureEdges : undefined}
      data-testid={solo ? "place-card" : undefined}
      className={(solo ? "safe-bottom min-h-0 overflow-y-auto overscroll-contain bg-surface px-4 pb-3" + (onShrink ? "" : " pt-3") : "safe-bottom max-h-[58%] shrink-0 overflow-y-auto border-t border-line bg-elevated px-4 py-3")}
      onPointerDown={
        onShrink
          ? (event) => {
              // Down only from the top of the card (further down, a drag scrolls the details).
              const top = event.clientY - event.currentTarget.getBoundingClientRect().top;
              swipe.current = small || top < 120 ? { y: event.clientY, at: event.timeStamp } : null;
            }
          : undefined
      }
      onPointerUp={
        onShrink
          ? (event) => {
              const start = swipe.current;
              swipe.current = null;
              if (!start || event.timeStamp - start.at > 600) return;
              const dy = event.clientY - start.y;
              if (dy < -40 && small) onShrink(false);
              else if (dy > 40 && !small) onShrink(true);
            }
          : undefined
      }
    >
      {onShrink ? (
        // Like the main menu: down tucks the card away to the short card, up brings back the details.
        // The arrows stay put at the top while the card scrolls under them.
        <div className={"sticky top-0 z-[2] -mx-4 bg-surface px-4 " + (onBack ? "min-h-11" : "")} data-testid="card-arrows">
        {edges.top ? <div aria-hidden="true" data-testid="card-fade-top" className="card-fade card-fade-top" /> : null}
        {onBack ? (
          <button type="button" onClick={onBack} className="absolute top-0 left-0 z-[1] flex h-11 items-center gap-0.5 pr-2 text-sm text-muted">
            <ChevronLeft className="size-4" aria-hidden />
            {backLabel}
          </button>
        ) : null}
        <div className="sheet-handle -mb-1">
          <button
            type="button"
            aria-label="Show the whole card"
            disabled={!small}
            onClick={() => onShrink(false)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink disabled:text-faint"
          >
            <ChevronUp className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Shrink the card"
            disabled={small}
            onClick={() => onShrink(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink disabled:text-faint"
          >
            <ChevronDown className="size-5" />
          </button>
        </div>
        </div>
      ) : null}
      <div className="flex items-start gap-3">
        <Shield sys={mark.category === "route" ? ((mark.sys as System) || "SR") : "place"} label={mark.category === "route" ? mark.id.split(":")[3] || mark.sys : "P"} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">
            {categoryName(mark.category, mark.name)} · {stateName}
          </p>
          <h2 className="truncate font-serif text-xl leading-tight">{mark.name}</h2>
          {tagsFor(mark).length ? (
            <p className="mt-1 flex flex-wrap gap-1" aria-label="Tags">
              {tagsFor(mark).map((t) => (
                <span key={t.id} className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] " + (t.id === "largest" ? "bg-[#e2a04a]/20 font-semibold text-[#b9782a]" : "border border-line text-muted")}>
                  <span aria-hidden="true">{t.emoji}</span> {t.label}
                </span>
              ))}
            </p>
          ) : null}
          {onRegister && mark.category !== "register" ? (
            <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
              <span aria-hidden="true">🏛</span> Also on the National Register of Historic Places
            </p>
          ) : null}
        </div>
        {onBack ? null : (
          <button type="button" onClick={onClose} className="h-11 shrink-0 rounded-lg border border-line bg-bg px-4 text-base font-medium">
            Close
          </button>
        )}
      </div>
      {small && isExplorerKind(mark.category) ? <ExplorerPeek mark={mark} /> : null}
      {small ? (
        // The short card: points and Add; swipe up (or the up arrow) for the details.
        <div className="mt-2 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm text-muted">
            {score}
            <button type="button" onClick={() => onShrink?.(false)} className="block text-xs text-faint underline-offset-2 hover:underline">
              Swipe up for details
            </button>
          </p>
          {addButton}
        </div>
      ) : null}
      <div className={small ? "hidden" : ""}>
      {/* A national park (or monument, seashore…): the Park Service's alerts, if it has any. */}
      {NPS_KINDS.has(mark.category) || /\bNational\b/.test(mark.name) ? <ParkAlertsSection name={mark.name} lat={mark.lat} lon={mark.lon} /> : null}
      {/* Wikipedia, Google Maps and Send: one row of buttons. */}
      <div className={"mt-3 grid gap-2 " + ([blurb?.url || (blurb?.source && onWiki), true, onSend].filter(Boolean).length === 3 ? "grid-cols-3" : [blurb?.url || (blurb?.source && onWiki), true, onSend].filter(Boolean).length === 2 ? "grid-cols-2" : "grid-cols-1")}>
        {(blurb?.url || blurb?.source) && onWiki ? (
          <button type="button" onClick={onWiki} aria-label={!blurb.source || blurb.source === "wikipedia" ? "Wikipedia" : "Read more"} className="flex h-11 items-center justify-center gap-1.5 rounded-card border border-line bg-bg px-2 text-sm">
            {blurb.source === "ai" ? <Sparkles className="size-4 shrink-0" aria-hidden /> : <BookOpen className="size-4 shrink-0" aria-hidden />}
            {!blurb.source || blurb.source === "wikipedia" ? "Wikipedia" : "Read more"}
          </button>
        ) : blurb?.url ? (
          <a
            href={blurb.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Wikipedia"
            className="flex h-11 items-center justify-center gap-1.5 rounded-card border border-line bg-bg px-2 text-sm"
          >
            <BookOpen className="size-4 shrink-0" aria-hidden />
            Wikipedia
          </a>
        ) : null}
        <a
          href={mapsUrl(mark, stateName)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Find in Google Maps"
          className="flex h-11 items-center justify-center gap-1.5 rounded-card border border-line bg-bg px-2 text-center text-sm"
        >
          <MapPin className="size-4 shrink-0" aria-hidden />
          Maps
        </a>
        {onSend ? (
          <button type="button" onClick={onSend} aria-label="Send to a friend" className="flex h-11 items-center justify-center gap-1.5 rounded-card border border-line bg-bg px-2 text-sm">
            <Send className="size-4 shrink-0" aria-hidden />
            Send
          </button>
        ) : null}
      </div>
      <p className="mt-2 line-clamp-3 text-sm leading-snug text-muted">{about}</p>
      {blurb?.source === "ai" ? (
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-ink" data-testid="ai-badge">
          <Sparkles className="size-3.5" aria-hidden /> This is being generated by AI
        </p>
      ) : null}
      <p className="mt-1 text-xs text-faint">
        {score}
        {saved ? (nextPoints > 0 ? ` · next visit ${nextPoints} pts` : " · later visits are tracked, worth 0 pts") : ""}
        {line ? ` · ${line}` : !saved && mark.lat == null ? " · Counted on your list, not pinned." : ""}
      </p>
      {small ? null : addButton}
      {!small && isExplorerKind(mark.category) ? <ExplorerSection mark={mark} /> : null}
      {saved ? (
        <button
          type="button"
          onClick={() => {
            if (draft.length >= 12) {
              setDetailNote("That's enough visits to track for one place.");
              return;
            }
            const next = [...draft, freshVisit()];
            setDraft(next);
            setWhich(next.length - 1);
            onSave(next);
          }}
          className="mt-2 flex h-11 w-full items-center justify-center rounded-card border border-line bg-bg text-sm"
        >
          {nextPoints > 0 ? `Visit again · ${nextPoints} pts` : "Visit again · 0 pts"}
        </button>
      ) : null}
      <div className="mt-3">
        <p className="text-xs text-muted">
          {placePhotos.length
            ? `${placePhotos.length} ${placePhotos.length === 1 ? "photo" : "photos"} in your gallery`
            : "No photos of this place yet"}
        </p>
        {placePhotos.length ? (
          <div className="mt-1 flex gap-2 overflow-x-auto pb-1">
            {placePhotos.map((photo) => (
              <div key={photo.id} className="relative shrink-0">
                <button
                  type="button"
                  aria-label="Open photo"
                  onClick={() => onOpenPhoto?.(photo.id)}
                  className="block overflow-hidden rounded-md"
                >
                  <img src={photo.thumb} alt="" className="size-20 object-cover" />
                </button>
                <button
                  type="button"
                  aria-label="Remove photo"
                  onClick={() => setDropPhoto(photo.id)}
                  className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-bg/90 text-sm leading-none"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        ) : null}
        {dropPhoto ? (
          <div className="mt-2 rounded-lg border border-line px-3 py-2">
            <p className="text-sm">Remove this photo? It leaves your gallery too.</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onDeletePhoto?.(dropPhoto);
                  setDropPhoto(null);
                }}
                className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm"
              >
                Remove
              </button>
              <button type="button" onClick={() => setDropPhoto(null)} className="h-11 flex-1 rounded-lg border border-line text-sm">
                Keep
              </button>
            </div>
          </div>
        ) : null}
        {onAddPhoto ? (
          <label
            className={
              "mt-2 flex h-11 cursor-pointer items-center justify-center rounded-lg border border-line text-sm " +
              (addingPhoto ? "text-faint" : "text-muted")
            }
          >
            {addingPhoto ? "Adding photos…" : "Add photos of this place"}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={addingPhoto}
              className="sr-only"
              data-testid="place-photo-input"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []).slice(0, 20);
                event.target.value = "";
                if (!files.length) return;
                setAddingPhoto(true);
                setDetailNote(null);
                void (async () => {
                  // One at a time (each is shrunk and uploaded); keep going past one that fails.
                  let ok = 0;
                  let problem: string | null = null;
                  for (const file of files) {
                    try {
                      await onAddPhoto(file);
                      ok++;
                    } catch (err) {
                      problem = err instanceof Error ? err.message : "Couldn't add that photo";
                    }
                  }
                  setDetailNote(
                    ok
                      ? `Added ${ok === 1 ? "the photo" : `${ok} photos`} to your photos${problem ? ` (${files.length - ok} didn't go: ${problem})` : ""}. ${ok === 1 ? "It stays" : "They stay"} private until you share ${ok === 1 ? "it" : "them"}.`
                      : (problem ?? "Couldn't add those photos"),
                  );
                  setAddingPhoto(false);
                })();
              }}
            />
          </label>
        ) : null}
        {detailNote && !editing ? <p className="mt-1 text-xs text-muted">{detailNote}</p> : null}
      </div>
      {saved ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 flex h-11 w-full items-center justify-center rounded-card border border-line bg-bg text-sm"
        >
          Visit details
        </button>
      ) : null}
      {along.length ? (
        <div className="mt-3">
          <p className="text-xs tracking-widest text-faint uppercase">
            Along this road{along.length > 4 ? ` · ${along.length}` : ""}
          </p>
          {/* About four rows show; the rest scroll inside the box so the card stays short. */}
          <ul
            className={"mt-1 " + (along.length > 4 ? "max-h-[11.5rem] overflow-y-auto overscroll-contain rounded-lg border border-line px-2" : "")}
            style={along.length > 4 ? { maskImage: "linear-gradient(to bottom, black 80%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, black 80%, transparent)" } : undefined}
          >
            {along.map((stop) => (
              <li key={stop.id} className="flex items-center gap-2 py-1">
                <span className="min-w-0 flex-1 truncate text-sm">{stop.name}</span>
                <button type="button" onClick={() => onAddAlong(stop)} className="h-9 shrink-0 rounded-lg border border-line px-2 text-xs">
                  Add
                </button>
              </li>
            ))}
            {along.length > 4 ? <li aria-hidden="true" className="h-6" /> : null}
          </ul>
        </div>
      ) : null}
      </div>
      {solo && edges.bottom ? <div aria-hidden="true" data-testid="card-fade-bottom" className="card-fade card-fade-bottom" /> : null}
    </div>
  );
}

/** Badge ids already celebrated on this phone (null the first time: nothing to compare with yet). */
function shownBadges(): Set<string> | null {
  try {
    const raw = localStorage.getItem("badges-shown");
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}
function keepShownBadges(ids: Set<string>) {
  try {
    localStorage.setItem("badges-shown", JSON.stringify([...ids]));
  } catch {
    // Not kept.
  }
}

/** The radar's on: when it's from, and play (or stop) the last 50 minutes. */
function RadarChip() {
  const playing = useRadarLoop((s) => s.playing);
  const frame = useRadarLoop((s) => s.frame);
  const set = useRadarLoop((s) => s.set);
  return (
    <button
      type="button"
      aria-label={playing ? "Stop the radar loop" : "Play the last hour of radar"}
      onClick={() => set(playing ? { playing: false, frame: 5 } : { playing: true, frame: 0 })}
      className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[11px] text-ink tabular-nums"
    >
      {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
      Radar · {radarLabel(frame)}
    </button>
  );
}
