import { renameWaters } from "@/lib/water-names";
import { huntMapsUrl } from "@/lib/place-info";
import { useCallback, useEffect, useRef, useState } from "react";
import { latestLiveFix, onLiveFix } from "@/lib/live-dot";
import { askForCompass, cardinal, headingNow, onHeading, useHeading } from "@/lib/heading";
import { HeadingFix } from "@/components/heading-fix";
import { loadAtlasResource, offlineReadyStyle, styleFor } from "@/lib/offline-maps";
import { currentTheme, PALETTES, useTheme } from "@/lib/theme";
import { applyHazards, applyMapBase, applyRadar, BASE_CREDITS, OVERLAY_CREDITS, RADAR_FRAMES, radarBucket, useMapBase, useRadarLoop, type HazardData } from "@/lib/map-layers";
import { tintStyle } from "@/lib/map-tint";
import type { ExpressionSpecification, GeoJSONSource, Map as MlMap, MapMouseEvent } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { StateInfo } from "@/lib/atlas-model";
import { tokenColor } from "@/lib/atlas-model";
import type { Mark } from "@/lib/marks";
import { TIER_ZOOM, kindFor, placeKinds } from "@/lib/place-kinds";
import { glyphImage, glyphKinds } from "@/lib/map-glyphs";
import type { Fix } from "@/lib/nearby";
import { displayLine, type GhostLines } from "@/lib/ghost-trail";
import { loadTowns } from "@/lib/towns-overlay";
import { youMarkerImage } from "@/lib/you-marker";
import { heading, speedMph, turnBetween, zoomForSpeed } from "@/lib/motion";
import { drawCardToken, drawSpotIcon, SPOT_LOOKS } from "@/lib/spot-icons";
import { SQUARE_CARDS } from "@/lib/square-cards";

const NO_PINS: { id: string; name: string; color: string; lat: number; lon: number }[] = [];

/** Layers only the game map shows. */
const GAME_LAYERS = ["game-dim", "game-empty", "game-fill", "game-today", "game-grid", "game-next", "game-target-ring", "game-spots", "game-target-icon"];
/** The atlas's layers the game map hides (the squares' own atlas look too: the game draws its own). */
const ATLAS_LAYERS = [
  "town-fill", "town-outline", "reservation-fill", "reservation-line", "park-fill", "park-line", "county-fill", "county-line",
  "offer-halo", "offer-line", "offer-dots", "offer-rings", "offer-icons", "squares-fill", "squares-line", "route-halo", "route-line", "trip-line",
  "ghost-saved-haze", "ghost-saved-line", "place-dots", "place-icons", "photo-pins", "trip-route-casing", "trip-route-line", "trip-route-dots", "group-rings", "group-stops", "my-pins-dot", "my-pins-label", "geo-drop-haze", "geo-drop-icon",
];

import { seenAgo } from "@/lib/live-share";
import { GLYPH_NAMES } from "@/lib/glyph-names";
import type { Feature } from "geojson";

/**
 * Your marker: full size at zoom 5.7 and in, about half by a whole-continent
 * view. Times its "k": below 1 when it's close to another marker on screen,
 * so the two shrink instead of overlapping (spreadAvatars).
 */
const SHRINK = ["coalesce", ["get", "k"], 1];
const AVATAR_SIZE = ["interpolate", ["linear"], ["zoom"], 1.5, ["*", 0.48, SHRINK], 3.5, ["*", 0.68, SHRINK], 5.7, ["*", 1, SHRINK]] as unknown as number;
/** Friends': the same curve, a touch smaller. */
const AVATAR_SIZE_FRIEND = ["interpolate", ["linear"], ["zoom"], 1.5, ["*", 0.44, SHRINK], 3.5, ["*", 0.62, SHRINK], 5.7, ["*", 0.92, SHRINK]] as unknown as number;
/** A marker at icon-size 1 is this wide on screen (MARKER_PIXELS at pixel ratio 2). */
const AVATAR_PX = 42;
/** The zoom part of the curves above. */
function avatarScale(zoom: number) {
  if (zoom >= 5.7) return 1;
  if (zoom >= 3.5) return 0.68 + ((zoom - 3.5) / 2.2) * 0.32;
  if (zoom >= 1.5) return 0.48 + ((zoom - 1.5) / 2) * 0.2;
  return 0.48;
}
/** Markers close together shrink to no less than this. */
const SHRINK_MIN = 0.5;
/** And if they'd still overlap at that size, they're nudged apart ("o", in icon units). */
const NUDGE = ["coalesce", ["get", "o"], ["literal", [0, 0]]] as unknown as [number, number];

const LOCATE_SVG =
  '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle class="atlas-locate-dot" cx="12" cy="12" r="3" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';

/** When moving, you sit a fifth of the way down from the middle, so more of what's ahead shows. */
function aheadOffset(map: MlMap): [number, number] {
  return (speedMph() ?? 0) >= 5 ? [0, Math.round(map.getContainer().clientHeight * 0.2)] : [0, 0];
}

/** Facing the way you're going (only when clearly moving), else as it is. */
function bearingAhead(current: number) {
  const going = (speedMph() ?? 0) >= 5 ? heading() : null;
  if (going == null) return current;
  return turnBetween(current, going) >= 8 ? Math.round(going) : current;
}

function rgba(hex: string, alpha: number) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Same fade stops for every color, so a red trail is as faint as a mist one. */
function ghostFade(hex: string, stops: [number, number][]): ExpressionSpecification {
  const expr: unknown[] = ["interpolate", ["linear"], ["line-progress"]];
  for (const [at, alpha] of stops) expr.push(at, rgba(hex, alpha));
  return expr as ExpressionSpecification;
}

type Props = {
  states: StateInfo[];
  marks: Mark[];
  preview: Mark | null;
  stateAbbr: string | null;
  selected: string | null;
  showRoads: boolean;
  showCounties: boolean;
  hiddenKinds: string[];
  useIcons: boolean;
  visitedOnly: boolean;
  stateBorder: string;
  countyColor: string;
  showParks: boolean;
  showTowns: boolean;
  showReservations: boolean;
  townColor: string;
  reservationColor: string;
  markerIcon: string;
  markerColor: string;
  offers: (Mark & { tier?: number })[];
  tripLine: [number, number][];
  ghostLive: GhostLines;
  ghostSaved: { id: string; focus: boolean; lines: GhostLines }[];
  ghostFocus: string | null;
  ghostLook: number;
  ghostColor: string;
  friendLines: GhostLines;
  friendLook: number;
  friendLive: boolean;
  /** Friends sharing their location with you. `live: false`: where they were last seen (`seenAt`), drawn faded. */
  friendPins: { id: string; name: string; lat: number; lon: number; icon: string; color: string; live?: boolean; seenAt?: number }[];
  photoPins: { id: string; poiId: string; lat: number; lon: number; thumb: string; friendId?: string }[];
  /** Your own pins (my-pins.ts): a dot in its color, the name once you're in close. */
  myPins?: { id: string; name: string; color: string; lat: number; lon: number }[];
  /** A tap on one of your pins. */
  onMyPin?: (id: string) => void;
  /** Geo-drops left for you (unopened): sealed envelopes on the map. */
  drops?: { id: string; lat: number; lon: number; radius: number; from: string; thread: { kind: "friend" | "group"; id: string } }[];
  onDrop?: (thread: { kind: "friend" | "group"; id: string }) => void;
  /** Holding a finger on the map (or a right-click): drop a pin there. */
  onHold?: (lat: number, lon: number) => void;
  you: Fix | null;
  dot: Fix | null;
  /** While driving, keep the camera at this zoom on your location. */
  followZoom?: number;
  /** While following (Drive mode): the way you're going, so the map faces it. Null: north up. */
  followBearing?: number | null;
  /**
   * While following: the part of the map covered by the dashboard (px from each
   * edge), so you and the road sit in the part that's free instead of under it.
   */
  followPadding?: MapPad | null;
  /** Bigger place icons and a bigger tap area, for tapping from the driver's seat. */
  bigIcons?: boolean;
  onState: (abbr: string) => void;
  /** Zoomed in, moving the map into another state picks it (keeping the view). */
  followState?: boolean;
  onCounty: (county: { id: string; name: string; st: string; lat: number; lon: number }) => void;
  onPark: (park: { id: string; name: string; cat: string; st: string; lat: number; lon: number; pts: number }) => void;
  onSelect: (id: string) => void;
  onOffer: (id: string) => void;
  onPress: () => void;
  onFriend: (id: string) => void;
  /** The friend the map is zoomed in on (zoom 11+, their marker on screen, nearest the middle), or null. */
  onLook?: (id: string | null) => void;
  /** A City squares game drawn on the map (src/components/city-squares.tsx squareFeatures), or null. */
  squares?: GeoJSON.Feature[] | null;
  /** The game map: the atlas fades back and the game takes over (squares lit up, today's glowing, the everyday places). */
  gameMode?: boolean;
  /** Cryptid Hunt: the map is the hunt's (the atlas's own layers step back). */
  huntMode?: boolean;
  /** The game's everyday places (libraries, water towers…), points with kind and name. */
  spots?: GeoJSON.Feature[] | null;
  onView: (zoom: number, base: number | null) => void;
  /** Bumped to fly back out to the whole country (Android back). */
  homeTick?: number;
  /** How far down the map the overlays at the top reach: the whole-country view fits below them. */
  topInset?: number;
  /** Bumped to fit the chosen state again (Android back from zoomed in). */
  focusTick?: number;
  /** Fit the view to these points ([lon, lat]) each time the tick changes. */
  /** Fit the map to these places; `bottom` keeps that share of the screen clear (a card over the map). */
  fitTo?: { tick: number; points: [number, number][]; maxZoom: number; bottom?: number } | null;
  /** Whether the map is zoomed in past the whole-country view. */
  onAway?: (away: boolean) => void;
  /** The view after each move: [south, west, north, east] and the zoom. */
  onBox?: (box: [number, number, number, number], zoom: number) => void;
  /** You're moving the map by hand (dragging, pinching, wheeling), and when you stop. */
  onHandMove?: (moving: boolean) => void;
  /** Trip routes drawn on the map (a recap, or everyone on a shared trip), each in its own color. */
  tripRoutes?: { color: string; lines: [number, number][][]; dots?: [number, number][] }[];
  /**
   * A group from the Stops view: places get a ring in their own color around
   * their icon (still tapped to open), GPS stops a small dot of their own.
   */
  groupSpots?: { id: string; lon: number; lat: number; kind: "place" | "stop"; color: string }[];
  /** Cryptid Hunt: where there are tracks (areas a little off the real spot). */
  huntMarks?: { id: string; kind: "tracks" | "fresh" | "gear" | "food" | "bait" | "paper" | "road"; lat: number; lon: number; feet: number; glyph?: string; emoji?: string; name?: string; to?: { lat: number; lon: number } }[];
  /** The Hunt's "go here": a spot you tapped Go on, marked with a pulsing ring and its name. */
  huntTarget?: { lat: number; lon: number; name: string } | null;
  /** Your home (only you see it): a house pin, with its range (feet) drawn faintly when `range` is set. */
  home?: { lat: number; lon: number; range?: number } | null;
  /** The cryptid bestiary: each state's share of its own creatures caught (0–1), or null to hide it. */
  bestiary?: Record<string, number> | null;
  /** Filled with a function that reads the map's center (for dropping a pin where the crosshair is). */
  centerOut?: { current: (() => { lat: number; lon: number }) | null };
  onGroupStop?: (id: string) => void;
  /** One place on its own: everything else hidden, zoomed all the way in on it. */
  spotlight?: { id: string; lon: number; lat: number } | null;
};

const USA: [[number, number], [number, number]] = [
  [-128, 24.2],
  [-66.5, 49.6],
];

function roundPhoto(url: string, ring: string) {
  return new Promise<ImageData>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const g = canvas.getContext("2d");
      if (!g) {
        reject(new Error("No canvas"));
        return;
      }
      g.save();
      g.beginPath();
      g.arc(32, 32, 26, 0, Math.PI * 2);
      g.closePath();
      g.clip();
      g.drawImage(img, 6, 6, 52, 52);
      g.restore();
      g.beginPath();
      g.arc(32, 32, 26, 0, Math.PI * 2);
      g.strokeStyle = ring;
      g.lineWidth = 4;
      g.stroke();
      resolve(g.getImageData(0, 0, 64, 64));
    };
    img.onerror = () => reject(new Error("Bad photo"));
    img.src = url;
  });
}

/** The app's layers that a spotlight hides (everything we draw on top of the base map). */
const SPOT_HIDE = [
  "states-fill", "town-fill", "town-outline", "reservation-fill", "reservation-line", "park-fill", "park-line", "county-fill", "county-line",
  "offer-halo", "offer-line", "route-halo", "route-line", "trip-line", "ghost-saved-haze", "ghost-saved-line", "ghost-haze", "ghost-line",
  "friend-haze", "friend-line", "friend-live-haze", "friend-live-line", "offer-dots", "offer-rings", "offer-icons", "place-dots", "place-icons",
  "photo-pins", "you-dot", "friend-people", "trip-route-casing", "trip-route-line", "trip-route-dots", "my-pins-dot", "my-pins-label", "geo-drop-haze", "geo-drop-icon",
];

/**
 * Lets a feature (the spotlight, the game map) hide some layers for a while. The visibility the map's own
 * effects ask for meanwhile (filters, roads, counties) is kept and put back once nothing hides the layer.
 */
type LayerHider = { hide: (key: string, ids: string[]) => void; show: (key: string) => void };
function layerHider(map: MlMap): LayerHider {
  const original = map.setLayoutProperty.bind(map);
  const wanted = new Map<string, string>();
  const hiders = new Map<string, Set<string>>();
  const hidden = (id: string) => [...hiders.values()].some((ids) => ids.has(id));
  map.setLayoutProperty = ((id: string, name: string, value: unknown, options?: unknown) => {
    if (name === "visibility") {
      wanted.set(id, String(value));
      if (hidden(id)) return map;
    }
    return original(id, name as never, value as never, options as never);
  }) as MlMap["setLayoutProperty"];
  return {
    hide(key, ids) {
      for (const id of ids) {
        if (!map.getLayer(id)) continue;
        if (!wanted.has(id)) wanted.set(id, (map.getLayoutProperty(id, "visibility") as string | undefined) ?? "visible");
        original(id, "visibility", "none");
      }
      hiders.set(key, new Set([...(hiders.get(key) ?? []), ...ids]));
    },
    show(key) {
      const ids = hiders.get(key);
      if (!ids) return;
      hiders.delete(key);
      for (const id of ids) if (!hidden(id) && map.getLayer(id)) original(id, "visibility", (wanted.get(id) ?? "visible") as "visible" | "none");
    },
  };
}

/** How far past the whole-country view a tap still just opens the state (if a state's box is unknown). */
const COUNTRY_TAP_ZOOM = 1.2;

/** The camera that shows a whole state (the same fit as choosing it). */
function stateCamera(map: MlMap, box: { w: number; s: number; e: number; n: number }) {
  return map.cameraForBounds(
    [
      [box.w, box.s],
      [box.e, box.n],
    ],
    { padding: 36, maxZoom: 7.2 },
  );
}

let protocolAdded = false;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function duration() {
  if (typeof window === "undefined") return 0;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700;
}

function frameLine(map: MlMap, lines: GhostLines) {
  const flat = lines.flat();
  if (flat.length < 2) return;
  let minX = 180;
  let minY = 90;
  let maxX = -180;
  let maxY = -90;
  for (const [x, y] of flat) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  map.fitBounds(
    [
      [minX, minY],
      [maxX, maxY],
    ],
    { padding: 56, maxZoom: 12, duration: duration() },
  );
}

function isLine(item: { category: string }) {
  return item.category === "route" || item.category === "drive";
}

function lineFeatures(items: Mark[]) {
  return items
    .filter((item) => isLine(item) && item.paths.length > 0)
    .map((item) => ({
      type: "Feature" as const,
      id: item.id,
      properties: { id: item.id, sys: item.sys || "SR", st: item.state, kind: kindFor(item.category, item.name, item.points, item.sys) },
      geometry: { type: "MultiLineString" as const, coordinates: item.paths },
    }));
}

/** `acc`: an explorer place's access (explorer.ts), drawn as a colored ring. */
type Shown = Mark & { tier?: number; acc?: string };

function offerLineFeatures(items: Shown[]) {
  return items
    .filter((item) => isLine(item) && item.paths.length > 0)
    .map((item) => ({
      type: "Feature" as const,
      id: item.id,
      properties: { id: item.id, sys: item.sys || "SR", tier: item.tier ?? 0, kind: kindFor(item.category, item.name, item.points, item.sys) },
      geometry: { type: "MultiLineString" as const, coordinates: item.paths },
    }));
}

function offerDotFeatures(items: Shown[]) {
  return items
    .filter((item) => !isLine(item) && item.lat != null && item.lon != null)
    .map((item) => ({
      type: "Feature" as const,
      id: item.id,
      properties: { id: item.id, pts: item.points, tier: item.tier ?? 0, kind: kindFor(item.category, item.name, item.points, item.sys), ...(item.acc ? { acc: item.acc } : {}) },
      geometry: { type: "Point" as const, coordinates: [item.lon as number, item.lat as number] },
    }));
}

function dotFeatures(items: Mark[]) {
  return items
    .filter((item) => !isLine(item) && item.category !== "state" && item.category !== "county" && item.lat != null && item.lon != null)
    .map((item) => ({
      type: "Feature" as const,
      id: item.id,
      properties: { id: item.id, st: item.state, kind: kindFor(item.category, item.name, item.points, item.sys) },
      geometry: { type: "Point" as const, coordinates: [item.lon as number, item.lat as number] },
    }));
}

const EMPTY_SPOTS: { id: string; lon: number; lat: number; kind: "place" | "stop"; color: string }[] = [];
const EMPTY_HUNT: { id: string; lat: number; lon: number; kind: "tracks" | "fresh"; feet: number }[] = [];

type MapPad = { top: number; left: number; right: number; bottom: number };
const NO_PAD: MapPad = { top: 0, left: 0, right: 0, bottom: 0 };

/** A place in Google Maps (the Maps app on a phone), opened the same way as the atlas's "Find in Google Maps". */
function openInGoogleMaps(name: string, lat: number, lon: number) {
  const a = document.createElement("a");
  a.href = huntMapsUrl(name, lat, lon);
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.click();
}

export function AtlasMap({
  states,
  marks,
  preview,
  stateAbbr,
  selected,
  showRoads,
  showCounties,
  hiddenKinds,
  useIcons,
  visitedOnly,
  stateBorder,
  countyColor,
  showParks,
  showTowns,
  showReservations,
  townColor,
  reservationColor,
  markerIcon,
  markerColor,
  offers,
  tripLine,
  ghostLive,
  ghostSaved,
  ghostFocus,
  ghostLook,
  ghostColor,
  friendLines,
  friendLook,
  friendLive,
  friendPins,
  drops,
  onDrop,
  photoPins,
  myPins = NO_PINS,
  onMyPin,
  onHold,
  you,
  dot,
  followZoom,
  followBearing = null,
  followPadding = null,
  bigIcons = false,
  onState,
  followState = false,
  onCounty,
  onPark,
  onSelect,
  onOffer,
  onPress,
  onFriend,
  onLook,
  squares,
  gameMode = false,
  huntMode = false,
  spots = null,
  onView,
  homeTick = 0,
  topInset = 0,
  focusTick = 0,
  fitTo = null,
  onAway,
  onBox,
  onHandMove,
  spotlight = null,
  tripRoutes = [],
  groupSpots = EMPTY_SPOTS,
  huntMarks = EMPTY_HUNT,
  huntTarget = null,
  home = null,
  bestiary = null,
  centerOut,
  onGroupStop,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const hiderRef = useRef<LayerHider | null>(null);
  const badgeLoading = useRef(new Set<string>());
  const lastHuntData = useRef<GeoJSON.FeatureCollection | null>(null);
  /** Hunting: the tracks you tapped to follow (the navigation line goes to them), or null for the nearest. */
  const navPick = useRef<string | null>(null);
  const bigRef = useRef(bigIcons);
  bigRef.current = bigIcons;
  const propsRef = useRef({ onState, onCounty, onPark, onSelect, onOffer, onPress, onFriend, onView, onAway, onBox, onHandMove, onGroupStop, onMyPin, onHold, onDrop });
  propsRef.current = { onState, onCounty, onPark, onSelect, onOffer, onPress, onFriend, onView, onAway, onBox, onHandMove, onGroupStop, onMyPin, onHold, onDrop };
  const statesRef = useRef(states);
  statesRef.current = states;
  const viewRef = useRef({ stateAbbr, showCounties, followState });
  viewRef.current = { stateAbbr, showCounties, followState };
  /** Set when the map picks a state itself (following the view), so the camera stays put. */
  const keepView = useRef(false);
  const [ready, setReady] = useState(false);
  const baseCredit = BASE_CREDITS[useMapBase((s) => s.base)];
  const radarOn = useMapBase((s) => s.radar);
  const firesOn = useMapBase((s) => s.fires);
  const smokeOn = useMapBase((s) => s.smoke);
  const overlayCredits = [radarOn && OVERLAY_CREDITS.radar, firesOn && OVERLAY_CREDITS.fires, smokeOn && OVERLAY_CREDITS.smoke].filter(Boolean) as string[];
  const overlaysLoaded = useRef(new Set<string>());
  // Places, roads, a state's catalog, town outlines and squares go to the map whole: MapLibre
  // already skips drawing what's off screen.
  const showSet = (map: MlMap, id: string, features: Feature[]) => {
    (map.getSource(id) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
  };
  /** Download the town outlines once (for the town layer or a selected town's outline). */
  const ensureTowns = (map: MlMap) => {
    if (overlaysLoaded.current.has("towns")) return;
    overlaysLoaded.current.add("towns");
    void loadTowns()
      .then((towns) => showSet(map, "towns", towns.features as Feature[]))
      .catch(() => overlaysLoaded.current.delete("towns"));
  };
  const [countiesReady, setCountiesReady] = useState(false);
  const prevState = useRef<string | null | undefined>(undefined);
  const prevCounties = useRef<Set<string>>(new Set());
  const prevFollow = useRef<number | undefined>(undefined);
  const prevYou = useRef<string>("");
  const baseRef = useRef<number | null>(null);
  const hiddenRef = useRef(hiddenKinds);
  hiddenRef.current = hiddenKinds;
  const markerRef = useRef({ icon: markerIcon, color: markerColor });
  markerRef.current = { icon: markerIcon, color: markerColor };

  function applyFilters(map: MlMap) {
    if (!map.getLayer("offer-line")) return;
    const base = baseRef.current ?? 6;
    const hidden = hiddenRef.current;
    const closer = Math.round((base + TIER_ZOOM[1]) * 10) / 10;
    const closest = Math.round((base + TIER_ZOOM[2]) * 10) / 10;
    const zoomFilter: ExpressionSpecification = [
      "any",
      ["==", ["get", "tier"], 0],
      ["all", ["==", ["get", "tier"], 1], [">=", ["zoom"], closer]],
      ["all", [">=", ["get", "tier"], 2], [">=", ["zoom"], closest]],
    ];
    const offerFilter: ExpressionSpecification = hidden.length
      ? ["all", zoomFilter, ["!", ["in", ["get", "kind"], ["literal", hidden]]]]
      : zoomFilter;
    map.setFilter("offer-line", offerFilter);
    map.setFilter("offer-halo", offerFilter);
    map.setFilter("offer-dots", offerFilter);
    if (map.getLayer("offer-rings")) map.setFilter("offer-rings", ["all", offerFilter, ["has", "acc"]]);
    if (map.getLayer("offer-icons")) map.setFilter("offer-icons", offerFilter);
    const savedFilter = (hidden.length ? ["!", ["in", ["get", "kind"], ["literal", hidden]]] : null) as ExpressionSpecification | null;
    map.setFilter("place-dots", savedFilter);
    if (map.getLayer("place-icons")) map.setFilter("place-icons", savedFilter);
  }

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let map: MlMap | null = null;
    let dead = false;

    (async () => {
      const maplibregl = await import("maplibre-gl");
      if (dead || !host.current) return;
      maplibregl.setWorkerUrl(maplibreWorkerUrl);
      const ink = tokenColor("--color-ink", "#f3f0e6");
      const accent = tokenColor("--color-accent", "#e23d2b");
      const elevated = tokenColor("--color-elevated", "#262a22");
      const interstate = tokenColor("--color-interstate", "#3d7ab5");
      const usroute = tokenColor("--color-usroute", "#f3f0e6");
      const statec = tokenColor("--color-state", "#8aa56a");
      const place = tokenColor("--color-place", "#e2b15a");

      // Tiles, fonts and icons go through "atlas://": saved offline maps first, then the network.
      if (!protocolAdded) {
        protocolAdded = true;
        maplibregl.addProtocol("atlas", loadAtlasResource);
      }
      // Light mode: the light map (the AtlasMap is remade when the theme changes).
      const theme = currentTheme();
      const style = await Promise.race([
        offlineReadyStyle(theme).catch(() => styleFor(theme)),
        new Promise<string>((resolve) => window.setTimeout(() => resolve(styleFor(theme)), 6000)),
      ]);
      if (dead || !host.current) return;
      // A colored theme tints the map to its colors.
      // Roads stand out in every theme.
      const palette = PALETTES.find((p) => p.id === useTheme.getState().pref);
      const look = palette ?? { bg: theme === "light" ? "#f2efe9" : "#0e0e0e", accent: theme === "light" ? "#e0a03a" : "#c98a2e", tint: false };
      const drawn = typeof style === "object" ? tintStyle(style, look) : style;
      map = new maplibregl.Map({
        container: host.current,
        style: drawn as never,
        bounds: USA,
        fitBoundsOptions: { padding: 28 },
        // The (i) button sat where thumbs land and opened OpenStreetMap's site.
        // The credit is a plain line instead (below), with links in Settings.
        attributionControl: false,
        fadeDuration: 0,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      // Above the zoom buttons: tap for you (facing the way you're going), double-tap for friends one by one.
      map.addControl(
        {
          onAdd: () => {
            const wrap = document.createElement("div");
            wrap.className = "maplibregl-ctrl atlas-locate";
            const group = document.createElement("div");
            group.className = "maplibregl-ctrl-group";
            const button = document.createElement("button");
            button.type = "button";
            button.className = "atlas-locate-button";
            button.setAttribute("aria-label", "Follow me. Double-tap for friends");
            button.setAttribute("aria-pressed", "false");
            button.innerHTML = LOCATE_SVG;
            button.addEventListener("click", () => locateTap.current());
            group.appendChild(button);
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "atlas-locate-chip";
            chip.hidden = true;
            chip.addEventListener("click", () => locateChip.current());
            wrap.append(chip, group);
            locateEls.current = { button, chip };
            return wrap;
          },
          onRemove: () => {
            locateEls.current = null;
          },
        },
        "bottom-right",
      );
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
      mapRef.current = map;
      // Dragging the map ends looking at a friend. Following you carries on (still turning the way you're
      // going), but stops pulling the map back to you until the button's tapped again.
      const live = map;
      const byHand = (event: unknown) => Boolean((event as { originalEvent?: unknown }).originalEvent);
      live.on("dragstart", (event) => {
        if (!byHand(event)) return;
        handBusy.current = true;
        if (locateRef.current === "friend") locateDrag.current();
        else if (locateRef.current === "you") followFree.current = true;
      });
      live.on("dragend", () => (handBusy.current = false));
      // Pinching or wheeling to zoom: don't fight it with a follow move.
      live.on("zoomstart", (event) => byHand(event) && (handBusy.current = true));
      // Telling the app you're moving the map yourself (it can tuck its controls away meanwhile).
      live.on("movestart", (event) => byHand(event) && propsRef.current.onHandMove?.(true));
      live.on("moveend", () => propsRef.current.onHandMove?.(false));
      live.on("zoomend", () => (handBusy.current = false));
      // For browser tests in development only.
      if (import.meta.env.DEV) (window as Window & { __atlasMap?: unknown }).__atlasMap = map;

      map.on("load", () => {
        if (!map) return;
        // The Gulf of America and Lake America, not OpenStreetMap's old names.
        renameWaters(map as never);
        const empty = { type: "FeatureCollection" as const, features: [] };
        // Cities and towns draw a bit larger than other pins so they stand out.
        const townBoost = (base: number) =>
          ["match", ["get", "kind"], "city", base * 1.4, "town", base * 1.25, base] as unknown as number;
        map.addSource("states", { type: "geojson", data: "/atlas/states.geojson", promoteId: "abbr" });
        map.addSource("counties", { type: "geojson", data: "/atlas/counties.geojson", promoteId: "id" });
        // Towns and reservations are big files: they start empty and are only
        // downloaded the first time their layer is switched on (see below).
        map.addSource("towns", { type: "geojson", data: empty });
        map.addSource("reservations", { type: "geojson", data: empty });
        map.addSource("parks", { type: "geojson", data: "/atlas/overlays/parks.geojson" });
        map.on("sourcedata", (event) => {
          if (event.sourceId === "counties" && event.isSourceLoaded) setCountiesReady(true);
        });
        map.addSource("routes", { type: "geojson", data: empty });
        map.addSource("trip", { type: "geojson", data: empty });
        // lineMetrics lets the live trail fade along its length with line-gradient.
        map.addSource("ghost-live", { type: "geojson", data: empty, lineMetrics: true });
        map.addSource("ghost-saved", { type: "geojson", data: empty });
        map.addSource("friend-trail", { type: "geojson", data: empty });
        map.addSource("friend-live", { type: "geojson", data: empty, lineMetrics: true });
        map.addSource("places", { type: "geojson", data: empty });
        map.addSource("offers", { type: "geojson", data: empty });
        map.addSource("offer-places", { type: "geojson", data: empty });
        map.addSource("you", { type: "geojson", data: empty });
        map.addSource("photo-pins", { type: "geojson", data: empty });
        map.addSource("friend-people", { type: "geojson", data: empty });
        map.addSource("city-squares", { type: "geojson", data: empty });
        map.addSource("game-spots", { type: "geojson", data: empty });
        for (const id of glyphKinds()) {
          const color = placeKinds.find((kind) => kind.id === id)?.color ?? "#e2b15a";
          map.addImage(`k-${id}`, glyphImage(id, color, false), { pixelRatio: 2 });
          map.addImage(`s-${id}`, glyphImage(id, color, true), { pixelRatio: 2 });
        }

        map.addImage("you-marker", youMarkerImage(markerRef.current.icon, markerRef.current.color), { pixelRatio: 2 });

        const routeColor = [
          "case",
          ["==", ["get", "id"], ""],
          accent,
          ["match", ["get", "sys"], "I", interstate, "US", usroute, "PK", place, statec],
        ] as never;

        map.addLayer({
          id: "states-fill",
          type: "fill",
          source: "states",
          paint: {
            "fill-color": elevated,
            "fill-opacity": [
              "case",
              ["boolean", ["feature-state", "hover"], false],
              0.16,
              ["boolean", ["feature-state", "active"], false],
              0.05,
              ["boolean", ["feature-state", "visited"], false],
              0.1,
              0,
            ],
          },
        });
        map.addLayer({
          id: "states-bestiary",
          type: "fill",
          source: "states",
          layout: { visibility: "none" },
          paint: {
            "fill-color": ["interpolate", ["linear"], ["coalesce", ["feature-state", "beast"], 0], 0, "#9b8f6a", 0.01, "#c9e2a8", 1, "#2f8a4c"],
            "fill-opacity": ["case", [">", ["coalesce", ["feature-state", "beast"], 0], 0], 0.5, 0.12],
          },
        });
        map.addLayer({
          id: "states-line",
          type: "line",
          source: "states",
          paint: {
            "line-color": ink,
            "line-opacity": [
              "case",
              ["boolean", ["feature-state", "active"], false],
              1,
              ["boolean", ["feature-state", "visited"], false],
              0.95,
              0.4,
            ],
            "line-width": [
              "case",
              ["boolean", ["feature-state", "active"], false],
              3,
              ["boolean", ["feature-state", "visited"], false],
              1.5,
              1.15,
            ],
          },
        });
        map.addLayer(
          {
            id: "town-fill",
            type: "fill",
            source: "towns",
            paint: { "fill-color": "#c4a484", "fill-opacity": 0.16 },
          },
          "states-line",
        );
        // Thin outline around the town or city whose pin is selected.
        map.addLayer(
          {
            id: "town-outline",
            type: "line",
            source: "towns",
            filter: ["==", ["get", "geoid"], ""],
            paint: { "line-color": "#e2b15a", "line-width": 1.6, "line-opacity": 0.95 },
            layout: { "line-join": "round" },
          },
          "states-line",
        );
        map.addLayer(
          {
            id: "reservation-fill",
            type: "fill",
            source: "reservations",
            paint: { "fill-color": "#3d7ab5", "fill-opacity": 0.28 },
          },
          "states-line",
        );
        map.addLayer(
          {
            id: "reservation-line",
            type: "line",
            source: "reservations",
            paint: { "line-color": "#d7e6f5", "line-width": 1.15, "line-opacity": 0.9 },
          },
          "states-line",
        );
        map.addLayer(
          {
            id: "park-fill",
            type: "fill",
            source: "parks",
            // Bright enough to read on the dark basemap.
            paint: {
              "fill-color": ["match", ["get", "level"], "state", "#c6efb0", "#3fa45b"],
              "fill-opacity": ["match", ["get", "level"], "state", 0.46, 0.34],
            },
          },
          "states-line",
        );
        map.addLayer(
          {
            id: "park-line",
            type: "line",
            source: "parks",
            paint: {
              "line-color": ["match", ["get", "level"], "state", "#e7f8dc", "#8ee0a4"],
              "line-width": ["match", ["get", "level"], "state", 1.05, 1.3],
              "line-opacity": 0.95,
            },
          },
          "states-line",
        );
        map.addLayer({
          id: "county-fill",
          type: "fill",
          source: "counties",
          layout: { visibility: "none" },
          paint: {
            "fill-color": accent,
            "fill-opacity": ["case", ["boolean", ["feature-state", "visited"], false], 0.46, 0.03],
          },
        });
        map.addLayer({
          id: "county-line",
          type: "line",
          source: "counties",
          layout: { visibility: "none" },
          paint: {
            "line-color": ["case", ["boolean", ["feature-state", "visited"], false], accent, ink],
            "line-width": ["case", ["boolean", ["feature-state", "visited"], false], 1.7, 0.7],
            "line-opacity": ["case", ["boolean", ["feature-state", "visited"], false], 1, 0.55],
          },
        });
        // Parks sit above the county tint (which covers every county) but
        // under county borders, roads and pins.
        map.moveLayer("reservation-fill", "county-line");
        map.moveLayer("reservation-line", "county-line");
        map.moveLayer("park-fill", "county-line");
        map.moveLayer("park-line", "county-line");
        const offerFilter: ExpressionSpecification = ["==", ["get", "tier"], 0];
        map.addLayer({
          id: "offer-halo",
          type: "line",
          source: "offers",
          filter: offerFilter,
          paint: { "line-color": routeColor, "line-width": 12, "line-opacity": 0.01 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "offer-line",
          type: "line",
          source: "offers",
          filter: offerFilter,
          paint: { "line-color": routeColor, "line-width": ["case", ["==", ["get", "sys"], "I"], 1.4, 0.7], "line-opacity": 0.7 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        // The game map: everything below this fades back.
        map.addLayer({ id: "game-dim", type: "background", layout: { visibility: "none" }, paint: { "background-color": "#06080b", "background-opacity": 0.55 } });
        // City squares (under the roads and places): filled ones tinted, the rest outlined faintly.
        map.addLayer({
          id: "squares-fill",
          type: "fill",
          source: "city-squares",
          minzoom: 8,
          filter: ["all", ["!=", ["get", "s"], "empty"], ["!=", ["get", "s"], "target"]],
          paint: {
            "fill-color": ["get", "c"],
            "fill-opacity": ["match", ["get", "s"], "filled", 0.34, "walled", 0.2, 0.14],
          },
        });
        map.addLayer({
          id: "squares-targets",
          type: "circle",
          source: "city-squares",
          filter: ["==", ["get", "s"], "target"],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 3, 14, 7], "circle-color": "#fbf8f0", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 3 },
        });
        map.addLayer({
          id: "squares-line",
          type: "line",
          source: "city-squares",
          filter: ["!=", ["get", "s"], "target"],
          minzoom: 10.5,
          paint: {
            "line-color": ["case", ["==", ["get", "s"], "empty"], "#8a857a", ["get", "c"]],
            "line-width": 0.7,
            "line-opacity": ["interpolate", ["linear"], ["zoom"], 10.5, 0, 12, 0.45],
          },
        });
        // Game map only: squares lit up (and flashing when they fill), today's glowing, the ones you can take next, the places.
        const GAME = { visibility: "none" as const };
        map.addLayer({
          id: "game-empty",
          type: "fill",
          source: "city-squares",
          layout: GAME,
          filter: ["==", ["get", "s"], "empty"],
          paint: { "fill-color": "#ffffff", "fill-opacity": 0.035 },
        });
        map.addLayer({
          id: "game-fill",
          type: "fill",
          source: "city-squares",
          layout: GAME,
          filter: ["all", ["!=", ["get", "s"], "empty"], ["!=", ["get", "s"], "target"]],
          paint: {
            "fill-color": ["case", ["boolean", ["feature-state", "fresh"], false], "#fff4c2", ["get", "c"]],
            "fill-opacity": ["case", ["boolean", ["feature-state", "fresh"], false], 0.95, ["match", ["get", "s"], "filled", 0.62, "walled", 0.4, 0.22]],
            "fill-opacity-transition": { duration: 1600 },
            "fill-color-transition": { duration: 1600 },
          },
        });
        map.addLayer({
          id: "game-today",
          type: "fill",
          source: "city-squares",
          layout: GAME,
          filter: ["==", ["get", "t"], 1],
          paint: { "fill-color": "#f6c343", "fill-opacity": 0.35 },
        });
        map.addLayer({
          id: "game-grid",
          type: "line",
          source: "city-squares",
          layout: GAME,
          filter: ["!=", ["get", "s"], "target"],
          paint: {
            "line-color": ["case", ["==", ["get", "t"], 1], "#f6c343", ["==", ["get", "s"], "empty"], "#c9c3b5", ["get", "c"]],
            "line-width": ["case", ["==", ["get", "t"], 1], 2, ["==", ["get", "s"], "empty"], 0.6, 1.2],
            "line-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.25, 13, 0.7],
          },
        });
        map.addLayer({
          id: "game-next",
          type: "line",
          source: "city-squares",
          layout: GAME,
          filter: ["==", ["get", "x"], 1],
          paint: { "line-color": "#fbf8f0", "line-width": 1.4, "line-dasharray": [2, 2], "line-opacity": 0.8 },
        });
        map.addLayer({
          id: "game-target-ring",
          type: "circle",
          source: "city-squares",
          layout: GAME,
          filter: ["==", ["get", "s"], "target"],
          paint: { "circle-radius": 18, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 3, "circle-stroke-opacity": 0.9 },
        });
        map.addLayer({
          id: "game-spots",
          type: "symbol",
          source: "game-spots",
          layout: {
            ...GAME,
            "icon-image": ["concat", "spot-", ["coalesce", ["get", "look"], ["get", "kind"]]],
            "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.45, 14, 0.75, 17, 1],
            "icon-allow-overlap": true,
            "text-field": ["step", ["zoom"], "", 15, ["get", "name"]],
            "text-size": 11,
            "text-offset": [0, 1.6],
            "text-anchor": "top",
            "text-optional": true,
            "text-font": ["Noto Sans Regular"],
          },
          paint: { "text-color": "#fbf8f0", "text-halo-color": "#06080b", "text-halo-width": 1.4 },
        });
        // Where the card you're holding can send you: the card's own drawing, in its pulsing ring.
        map.addLayer({
          id: "game-target-icon",
          type: "symbol",
          source: "city-squares",
          filter: ["all", ["==", ["get", "s"], "target"], ["has", "card"]],
          layout: {
            ...GAME,
            "icon-image": ["concat", "card-", ["get", "card"]],
            "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 14, 0.9, 17, 1.15],
            "icon-allow-overlap": true,
            "text-field": ["step", ["zoom"], "", 14, ["get", "name"]],
            "text-size": 11,
            "text-offset": [0, 1.9],
            "text-anchor": "top",
            "text-optional": true,
            "text-font": ["Noto Sans Regular"],
          },
          paint: { "text-color": "#fbf8f0", "text-halo-color": "#06080b", "text-halo-width": 1.4 },
        });
        map.addLayer({
          id: "route-halo",
          type: "line",
          source: "routes",
          paint: { "line-color": accent, "line-width": 4, "line-opacity": 0.85 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "route-line",
          type: "line",
          source: "routes",
          paint: { "line-color": routeColor, "line-width": 1.6, "line-opacity": 0.95 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "trip-line",
          type: "line",
          source: "trip",
          paint: { "line-color": ink, "line-width": 2, "line-opacity": 0.9, "line-dasharray": [1.2, 1.2] },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        // Ghost trail: a thin bright line with a soft, narrow glow. The live
        // trail is one line per stretch that fades smoothly from its oldest end
        // (transparent) to where you are now; saved trails draw evenly, dimmer.
        const savedFocus = ["==", ["get", "focus"], 1] as ExpressionSpecification;
        map.addLayer({
          id: "ghost-saved-haze",
          type: "line",
          source: "ghost-saved",
          paint: {
            "line-color": "#d5e2ea",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 4, 10, 7, 14, 10],
            "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 3, 14, 6],
            "line-opacity": ["case", savedFocus, 0.3, 0.14],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "ghost-saved-line",
          type: "line",
          source: "ghost-saved",
          paint: {
            "line-color": "#d5e2ea",
            // The selected trail is wider and stronger, in any color.
            "line-width": [
              "interpolate",
              ["linear"],
              ["zoom"],
              4,
              ["case", savedFocus, 1.8, 1],
              10,
              ["case", savedFocus, 2.6, 1.6],
              14,
              ["case", savedFocus, 3.4, 2.2],
            ],
            "line-blur": 0.5,
            "line-opacity": ["case", savedFocus, 0.95, 0.35],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "ghost-haze",
          type: "line",
          source: "ghost-live",
          paint: {
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 6, 10, 10, 14, 14],
            "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 3, 14, 7],
            "line-gradient": [
              "interpolate",
              ["linear"],
              ["line-progress"],
              0,
              "rgba(213, 226, 234, 0)",
              0.4,
              "rgba(213, 226, 234, 0.16)",
              1,
              "rgba(213, 226, 234, 0.5)",
            ],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "ghost-line",
          type: "line",
          source: "ghost-live",
          paint: {
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.2, 10, 1.8, 14, 2.4],
            "line-blur": 0.6,
            "line-gradient": [
              "interpolate",
              ["linear"],
              ["line-progress"],
              0,
              "rgba(243, 240, 230, 0)",
              0.25,
              "rgba(243, 240, 230, 0.3)",
              1,
              "rgba(243, 240, 230, 0.95)",
            ],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        // A friend's saved trail. Gold, so it doesn't blend into your own ghost.
        map.addLayer({
          id: "friend-haze",
          type: "line",
          source: "friend-trail",
          paint: {
            "line-color": "#e2b15a",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 6, 10, 10, 14, 14],
            "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 3, 14, 7],
            "line-opacity": 0.4,
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "friend-line",
          type: "line",
          source: "friend-trail",
          paint: {
            "line-color": "#e2b15a",
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.4, 10, 2, 14, 2.6],
            "line-blur": 0.4,
            "line-opacity": 0.9,
            // Dashed, so a friend's trail never looks like your own in any color.
            "line-dasharray": [2, 1.5],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "friend-live-haze",
          type: "line",
          source: "friend-live",
          paint: {
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 6, 10, 10, 14, 14],
            "line-blur": ["interpolate", ["linear"], ["zoom"], 4, 3, 14, 7],
            "line-gradient": [
              "interpolate",
              ["linear"],
              ["line-progress"],
              0,
              "rgba(226, 177, 90, 0)",
              0.45,
              "rgba(226, 177, 90, 0.16)",
              1,
              "rgba(226, 177, 90, 0.45)",
            ],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "friend-live-line",
          type: "line",
          source: "friend-live",
          paint: {
            "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.3, 10, 1.9, 14, 2.4],
            "line-blur": 0.5,
            "line-gradient": [
              "interpolate",
              ["linear"],
              ["line-progress"],
              0,
              "rgba(226, 177, 90, 0)",
              0.3,
              "rgba(226, 177, 90, 0.28)",
              1,
              "rgba(243, 240, 230, 0.9)",
            ],
          },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addLayer({
          id: "offer-dots",
          type: "circle",
          source: "offer-places",
          filter: offerFilter,
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, townBoost(3), 8, townBoost(5), 11, townBoost(7)],
            "circle-color": place,
            "circle-stroke-color": ink,
            "circle-stroke-width": 0.6,
            "circle-opacity": 0.8,
          },
        });
        // Explorer mode: a ring around each place in the color of whether you can go (explorer.ts ACCESS).
        map.addLayer({
          id: "offer-rings",
          type: "circle",
          source: "offer-places",
          filter: ["all", offerFilter, ["has", "acc"]],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 6, 8, 9, 12, 13, 16, 16],
            "circle-color": "rgba(0,0,0,0)",
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 1.6, 10, 2.4],
            "circle-stroke-color": ["match", ["get", "acc"], "public", "#4fae7a", "tours", "#3d8fd4", "road", "#e0a640", "private", "#e8705f", "gone", "#9b8fb0", "#a8a29a"],
          },
        });
        map.addLayer({
          id: "offer-icons",
          type: "symbol",
          source: "offer-places",
          filter: offerFilter,
          layout: {
            "icon-image": ["concat", "k-", ["get", "kind"]],
            "icon-size": ["interpolate", ["linear"], ["zoom"], 4, townBoost(0.5), 8, townBoost(0.72), 12, townBoost(1.05), 16, townBoost(1.3)],
            "symbol-sort-key": ["match", ["get", "kind"], "city", 2, "town", 1, 0],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        map.addLayer({
          id: "place-dots",
          type: "circle",
          source: "places",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, townBoost(2.2), 8, townBoost(3.6), 12, townBoost(5)],
            "circle-color": accent,
            "circle-stroke-color": ink,
            "circle-stroke-width": 0.6,
            "circle-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "place-icons",
          type: "symbol",
          source: "places",
          layout: {
            "icon-image": ["concat", "s-", ["get", "kind"]],
            "icon-size": ["interpolate", ["linear"], ["zoom"], 3, townBoost(0.55), 8, townBoost(0.8), 12, townBoost(1.15), 16, townBoost(1.4)],
            "symbol-sort-key": ["match", ["get", "kind"], "city", 2, "town", 1, 0],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        map.addLayer({
          id: "photo-pins",
          type: "symbol",
          source: "photo-pins",
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": 0.85,
            "icon-anchor": "center",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        // Geo-drops left for you: a soft circle the size of where it opens, and a sealed envelope.
        map.addSource("geo-drops", { type: "geojson", data: empty });
        if (!map.hasImage("geo-drop")) map.addImage("geo-drop", envelopeImage(), { pixelRatio: 2 });
        map.addLayer({
          id: "geo-drop-haze",
          type: "circle",
          source: "geo-drops",
          paint: {
            // Meters to pixels at this zoom (about right across the country), never smaller than a tap.
            "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], ...[4, 7, 10, 13, 16, 19, 22].flatMap((z) => [z, ["max", 14, ["*", ["get", "radius"], 2 ** z / 60000]]])] as unknown as ExpressionSpecification,
            "circle-color": "#9b2f2f",
            "circle-opacity": 0.12,
            "circle-stroke-color": "#9b2f2f",
            "circle-stroke-opacity": 0.45,
            "circle-stroke-width": 1.5,
          },
        });
        map.addLayer({
          id: "geo-drop-icon",
          type: "symbol",
          source: "geo-drops",
          layout: { "icon-image": "geo-drop", "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.7, 12, 1], "icon-allow-overlap": true, "icon-ignore-placement": true },
        });
        // Your own pins: a dot in its color with a light ring, and its name from street level in.
        map.addSource("my-pins", { type: "geojson", data: empty });
        map.addLayer({
          id: "my-pins-dot",
          type: "circle",
          source: "my-pins",
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 4, 12, 7], "circle-color": ["get", "color"], "circle-stroke-color": "#fbf8f0", "circle-stroke-width": 2 },
        });
        map.addLayer({
          id: "my-pins-label",
          type: "symbol",
          source: "my-pins",
          minzoom: 9,
          layout: { "text-field": ["get", "name"], "text-size": 12, "text-font": ["Noto Sans Regular"], "text-offset": [0, 1.1], "text-anchor": "top", "text-max-width": 9, "text-optional": true },
          paint: { "text-color": ink, "text-halo-color": elevated, "text-halo-width": 1.4 },
        });
        // The hunt: a soft beam from your marker the way the phone is pointing (heading.ts).
        map.addImage("you-beam", beamImage(), { pixelRatio: 2 });
        map.addLayer({
          id: "you-beam",
          type: "symbol",
          source: "you",
          filter: ["has", "h"],
          layout: {
            "icon-image": "you-beam",
            "icon-size": 1,
            "icon-anchor": "bottom",
            "icon-rotate": ["get", "h"],
            "icon-rotation-alignment": "map",
            "icon-pitch-alignment": "map",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        map.addLayer({
          id: "you-dot",
          type: "symbol",
          source: "you",
          layout: {
            "icon-image": "you-marker",
            // Full size from about the zoom of a few states; smaller as the map zooms out, so it
            // doesn't tower over the whole country.
            "icon-size": AVATAR_SIZE,
            "icon-offset": NUDGE,
            "icon-anchor": "center",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        map.addLayer({
          id: "friend-people",
          type: "symbol",
          source: "friend-people",
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": AVATAR_SIZE_FRIEND,
            "icon-offset": NUDGE,
            "icon-anchor": "center",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
          // Faded: where they were last seen (not updating right now).
          paint: { "icon-opacity": ["case", ["boolean", ["get", "stale"], false], 0.5, 1] },
        });

        let hover: string | null = null;
        map.on("mousemove", "states-fill", (event) => {
          const abbr = event.features?.[0]?.properties?.abbr;
          if (typeof abbr !== "string" || !map) return;
          map.getCanvas().style.cursor = "pointer";
          if (hover === abbr) return;
          if (hover) map.setFeatureState({ source: "states", id: hover }, { hover: false });
          hover = abbr;
          map.setFeatureState({ source: "states", id: abbr }, { hover: true });
        });
        map.on("mouseleave", "states-fill", () => {
          if (!map) return;
          map.getCanvas().style.cursor = "";
          if (hover) map.setFeatureState({ source: "states", id: hover }, { hover: false });
          hover = null;
        });
        for (const layer of ["route-line", "place-dots", "place-icons", "offer-line", "offer-dots", "offer-icons", "park-fill", "reservation-fill", "county-fill", "friend-people", "photo-pins", "hunt-supplies", "hunt-supply-icons", "my-pins-dot"]) {
          map.on("mouseenter", layer, () => map?.getCanvas().style.setProperty("cursor", "pointer"));
          map.on("mouseleave", layer, () => map?.getCanvas().style.setProperty("cursor", ""));
        }
        map.on("click", (event) => {
          if (!map) return;
          // A fire tapped: its own card (MapOverlays), nothing else.
          const fireLayers = ["atlas-fire-dot", "atlas-fire-area"].filter((l) => map?.getLayer(l));
          if (fireLayers.length && map.queryRenderedFeatures(event.point, { layers: fireLayers }).length) return;
          const pad = bigRef.current ? 34 : 18;
          const area: [[number, number], [number, number]] = [
            [event.point.x - pad, event.point.y - pad],
            [event.point.x + pad, event.point.y + pad],
          ];
          // Zoomed out past a state's own view, everything is crowded together: a tap on
          // a state goes to that state (fitting it) instead of picking a place. At or past
          // a state's view, taps pick places, except a tap on a different state nearby,
          // which moves over to it.
          const tapped = map.queryRenderedFeatures(event.point, { layers: ["states-fill"] })[0]?.properties?.abbr;
          if (typeof tapped === "string") {
            const box = statesRef.current.find((state) => state.abbr === tapped);
            const fit = box ? stateCamera(map, box) : null;
            const zoom = map.getZoom();
            const current = viewRef.current.stateAbbr;
            const stateTap = fit
              ? zoom < (fit.zoom ?? 0) - 0.25 || (tapped !== current && zoom < (fit.zoom ?? 0) + 0.6)
              : zoom < (map.cameraForBounds(USA, { padding: 28 })?.zoom ?? 3) + COUNTRY_TAP_ZOOM;
            if (stateTap) {
              if (box) {
                keepView.current = true;
                map.fitBounds(
                  [
                    [box.w, box.s],
                    [box.e, box.n],
                  ],
                  { padding: 36, duration: duration(), maxZoom: 7.2 },
                );
              }
              if (tapped !== current) propsRef.current.onState(tapped);
              else keepView.current = false;
              return;
            }
          }
          // A Cryptid Hunt supply place (a dot or its badge): open it in Google Maps.
          if (map.getLayer("hunt-supplies")) {
            const dot = map.queryRenderedFeatures(area, { layers: ["hunt-supply-icons", "hunt-supplies"] }).find((f) => typeof f.properties?.name === "string" && f.geometry.type === "Point");
            if (dot && dot.geometry.type === "Point") {
              const [lon, lat] = dot.geometry.coordinates as [number, number];
              openInGoogleMaps(String(dot.properties!.name), lat, lon);
              return;
            }
          }
          // Hunting: tap tracks (their area or a print) to follow those ones (tap again to go back to the nearest).
          if (huntRef.current && map.getLayer("hunt-areas")) {
            const hit = map.queryRenderedFeatures(area, { layers: ["hunt-prints", "hunt-areas"] }).find((f) => typeof (f.properties?.of ?? f.properties?.id) === "string");
            if (hit) {
              const id = String(hit.properties!.of ?? hit.properties!.id);
              pickTracks(navPick.current === id ? null : id);
              return;
            }
          }
          // A GPS stop from a group shown from the Stops view: what it was.
          if (map.getLayer("group-stops")) {
            const stop = map.queryRenderedFeatures(area, { layers: ["group-stops"] })[0]?.properties?.id;
            if (typeof stop === "string") {
              propsRef.current.onGroupStop?.(stop);
              return;
            }
          }
          const person = map.queryRenderedFeatures(area, { layers: ["friend-people"] });
          const personId = person[0]?.properties?.id;
          if (typeof personId === "string") {
            propsRef.current.onFriend(personId);
            return;
          }
          const pinned = map.getLayer("my-pins-dot") ? map.queryRenderedFeatures(area, { layers: ["my-pins-dot", "my-pins-label"] })[0]?.properties?.id : null;
          if (typeof pinned === "string" && propsRef.current.onMyPin) {
            propsRef.current.onMyPin(pinned);
            return;
          }
          const drop = map.getLayer("geo-drop-icon") ? map.queryRenderedFeatures(area, { layers: ["geo-drop-icon", "geo-drop-haze"] })[0]?.properties : null;
          if (drop && typeof drop.tk === "string" && typeof drop.ti === "string" && propsRef.current.onDrop) {
            propsRef.current.onDrop({ kind: drop.tk === "group" ? "group" : "friend", id: drop.ti });
            return;
          }
          const shot = map.queryRenderedFeatures(area, { layers: ["photo-pins"] });
          const shotFriend = shot[0]?.properties?.friendId;
          const shotPlace = shot[0]?.properties?.poiId;
          if (typeof shotFriend === "string" && shotFriend) {
            propsRef.current.onFriend(shotFriend);
            return;
          }
          if (typeof shotPlace === "string" && shotPlace) {
            propsRef.current.onSelect(shotPlace);
            return;
          }
          const saved = map.queryRenderedFeatures(area, { layers: ["route-line", "place-icons", "place-dots"] });
          const savedId = saved[0]?.properties?.id;
          if (typeof savedId === "string") {
            propsRef.current.onSelect(savedId);
            return;
          }
          const offer = map.queryRenderedFeatures(area, { layers: ["offer-icons", "offer-dots", "offer-rings", "offer-line", "offer-halo"].filter((l) => map?.getLayer(l)) });
          const offerId = offer[0]?.properties?.id;
          if (typeof offerId === "string") {
            propsRef.current.onOffer(offerId);
            return;
          }
          // Outlines not linked to an atlas place (no id) don't take the tap,
          // so the county or state underneath still opens.
          const park = map
            .queryRenderedFeatures(event.point, { layers: ["park-fill"] })
            .map((feature) => feature.properties)
            .find((props) => typeof props?.id === "string" && props.id);
          if (park) {
            propsRef.current.onPark({
              id: String(park.id),
              name: String(park.name ?? "Park"),
              cat: typeof park.cat === "string" && park.cat ? park.cat : "park",
              st: String(park.st ?? ""),
              lat: Number(park.lat),
              lon: Number(park.lon),
              pts: Number(park.pts ?? 0),
            });
            return;
          }
          const reservation = map
            .queryRenderedFeatures(event.point, { layers: ["reservation-fill"] })
            .map((feature) => feature.properties)
            .find((props) => typeof props?.id === "string" && props.id);
          if (reservation) {
            propsRef.current.onPark({
              id: String(reservation.id),
              name: String(reservation.name ?? "Reservation"),
              cat: "reservation",
              st: String(reservation.st ?? ""),
              lat: Number(reservation.lat),
              lon: Number(reservation.lon),
              pts: Number(reservation.pts ?? 0),
            });
            return;
          }
          const countyHit = map.queryRenderedFeatures(event.point, { layers: ["county-fill"] });
          const county = countyHit[0]?.properties;
          if (county && typeof county.id === "string") {
            const viewing = viewRef.current.stateAbbr;
            if (viewing || !viewRef.current.showCounties) {
              propsRef.current.onCounty({
                id: county.id,
                name: String(county.name ?? "County"),
                st: String(county.st ?? ""),
                lat: Number(county.lat),
                lon: Number(county.lon),
              });
            } else if (typeof county.st === "string") {
              propsRef.current.onState(county.st);
            }
            return;
          }
          const stateHit = map.queryRenderedFeatures(event.point, { layers: ["states-fill"] });
          const abbr = stateHit[0]?.properties?.abbr;
          if (typeof abbr === "string") {
            propsRef.current.onState(abbr);
            return;
          }
          propsRef.current.onPress();
        });
        map.on("zoomend", () => {
          if (!map) return;
          propsRef.current.onView(map.getZoom(), baseRef.current);
        });
        // "Away" once zoomed in past the whole-country view, so back can zoom out first.
        map.on("moveend", () => {
          if (!map) return;
          const home = map.cameraForBounds(USA, { padding: 28 })?.zoom ?? 3;
          propsRef.current.onAway?.(map.getZoom() > home + 0.4);
          const b = map.getBounds();
          propsRef.current.onBox?.([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], map.getZoom());
          // Follow the view into another state, once zoomed in past a state's
          // whole-state view (not while flying between states or out to the country).
          followView(true);
        });
        const followView = (retry: boolean) => {
          if (!map) return;
          const { stateAbbr: current, followState: follow } = viewRef.current;
          const base = baseRef.current;
          if (!follow || !current || base == null || map.getZoom() < base + 0.3) return;
          const center = map.project(map.getCenter());
          const hit = map.queryRenderedFeatures(center, { layers: ["states-fill"] })[0]?.properties?.abbr;
          // Nothing drawn under the center yet (a long jump): look again once the map settles.
          if (hit === undefined && retry) {
            map.once("idle", () => followView(false));
            return;
          }
          if (typeof hit === "string" && hit !== current) {
            keepView.current = true;
            propsRef.current.onState(hit);
          }
        };
        propsRef.current.onView(map.getZoom(), baseRef.current);
        hiderRef.current = layerHider(map);
        setReady(true);
      });
    })();

    const observer = new ResizeObserver(() => map?.resize());
    observer.observe(el);
    return () => {
      dead = true;
      setReady(false);
      observer.disconnect();
      map?.remove();
      mapRef.current = null;
    };
  }, []);


  // The bestiary shading: each state by how much of its own bestiary you've caught.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer("states-bestiary")) return;
    map.setLayoutProperty("states-bestiary", "visibility", bestiary ? "visible" : "none");
    if (!bestiary) return;
    for (const [abbr, share] of Object.entries(bestiary)) map.setFeatureState({ source: "states", id: abbr }, { beast: share });
  }, [bestiary, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const shown = preview && !marks.some((mark) => mark.id === preview.id) ? [...marks, preview] : marks;
    showSet(map, "routes", lineFeatures(shown));
    showSet(map, "places", dotFeatures(shown));

    const accent = tokenColor("--color-accent", "#e23d2b");
    const ink = tokenColor("--color-ink", "#f3f0e6");
    const interstate = tokenColor("--color-interstate", "#3d7ab5");
    const usroute = tokenColor("--color-usroute", "#f3f0e6");
    const statec = tokenColor("--color-state", "#8aa56a");
    const selectedId = selected ?? "";
    const kindColor = [
      "match",
      ["get", "kind"],
      ...placeKinds.flatMap((kind) => [kind.id, kind.color]),
      "#e2b15a",
    ] as unknown as ExpressionSpecification;
    const roadColor: ExpressionSpecification = ["match", ["get", "sys"], "I", interstate, "US", usroute, "PK", "#e2b15a", statec];
    map.setPaintProperty("route-line", "line-color", roadColor);
    map.setPaintProperty("route-halo", "line-color", accent);
    map.setPaintProperty("route-halo", "line-opacity", 0.9);
    // Interstates keep their full width; US and state routes and scenic drives
    // draw about half as wide so they don't crowd the map.
    const isInterstate = ["==", ["get", "sys"], "I"] as ExpressionSpecification;
    const picked = ["==", ["get", "id"], selectedId] as ExpressionSpecification;
    map.setPaintProperty("route-halo", "line-width", [
      "case",
      isInterstate,
      ["case", picked, 5.5, 4],
      ["case", picked, 3.2, 2.2],
    ] as ExpressionSpecification);
    map.setPaintProperty("route-line", "line-width", [
      "case",
      isInterstate,
      ["case", picked, 2.4, 1.6],
      ["case", picked, 1.4, 0.8],
    ] as ExpressionSpecification);
    map.setPaintProperty("place-dots", "circle-color", kindColor);
    map.setPaintProperty("offer-dots", "circle-color", kindColor);
    map.setPaintProperty("place-dots", "circle-stroke-color", accent);
    map.setPaintProperty("place-dots", "circle-stroke-width", [
      "case",
      ["==", ["get", "id"], selectedId],
      2.6,
      1.7,
    ] as ExpressionSpecification);
    map.setLayoutProperty("route-line", "visibility", showRoads ? "visible" : "none");
    map.setLayoutProperty("route-halo", "visibility", showRoads ? "visible" : "none");
    const visitedCounties = new Set(marks.filter((mark) => mark.category === "county").map((mark) => mark.id));
    if (preview?.category === "county" && marks.some((mark) => mark.id === preview.id)) visitedCounties.add(preview.id);
    const countyOn = showCounties ? "visible" : "none";
    map.setLayoutProperty("county-fill", "visibility", countyOn);
    map.setLayoutProperty("county-line", "visibility", countyOn);
    map.setLayoutProperty("town-fill", "visibility", showTowns ? "visible" : "none");
    map.setLayoutProperty("reservation-fill", "visibility", showReservations ? "visible" : "none");
    map.setLayoutProperty("reservation-line", "visibility", showReservations ? "visible" : "none");
    if (showTowns) ensureTowns(map);
    if (showReservations && !overlaysLoaded.current.has("reservations")) {
      overlaysLoaded.current.add("reservations");
      (map.getSource("reservations") as GeoJSONSource).setData("/atlas/overlays/reservations.geojson");
    }
    map.setLayoutProperty("park-fill", "visibility", showParks ? "visible" : "none");
    map.setLayoutProperty("park-line", "visibility", showParks ? "visible" : "none");
    map.setPaintProperty("town-fill", "fill-color", townColor);
    map.setPaintProperty("reservation-fill", "fill-color", reservationColor);
    map.setPaintProperty("reservation-line", "line-color", reservationColor);
    if (showCounties) {
      const countyFilter: ExpressionSpecification = stateAbbr ? ["==", ["get", "st"], stateAbbr] : ["has", "st"];
      map.setFilter("county-fill", countyFilter);
      map.setFilter("county-line", countyFilter);
    }
    map.setPaintProperty("county-fill", "fill-color", countyColor);
    map.setPaintProperty("county-line", "line-color", [
      "case",
      ["boolean", ["feature-state", "visited"], false],
      countyColor,
      ink,
    ] as ExpressionSpecification);
    const selectedCounty = selected?.startsWith("county:") ? selected : "";
    map.setPaintProperty("county-line", "line-width", [
      "case",
      ["==", ["get", "id"], selectedCounty],
      2.6,
      ["boolean", ["feature-state", "visited"], false],
      1.7,
      0.7,
    ] as ExpressionSpecification);
    const showOffers = !visitedOnly;
    map.setLayoutProperty("offer-line", "visibility", showRoads && showOffers ? "visible" : "none");
    map.setLayoutProperty("offer-halo", "visibility", showRoads && showOffers ? "visible" : "none");
    map.setLayoutProperty("place-dots", "visibility", useIcons ? "none" : "visible");
    map.setLayoutProperty("offer-dots", "visibility", showOffers && !useIcons ? "visible" : "none");
    map.setLayoutProperty("place-icons", "visibility", useIcons ? "visible" : "none");
    map.setLayoutProperty("offer-icons", "visibility", showOffers && useIcons ? "visible" : "none");
    map.setPaintProperty("states-line", "line-color", [
      "case",
      ["boolean", ["feature-state", "visited"], false],
      stateBorder,
      ink,
    ]);

    const been = new Set(marks.map((mark) => mark.state).filter(Boolean));
    for (const state of states) {
      map.setFeatureState(
        { source: "states", id: state.abbr },
        { active: state.abbr === stateAbbr, visited: been.has(state.abbr) },
      );
    }
    if (countiesReady) {
      for (const id of visitedCounties) map.setFeatureState({ source: "counties", id }, { visited: true });
      for (const id of prevCounties.current) {
        if (!visitedCounties.has(id)) map.setFeatureState({ source: "counties", id }, { visited: false });
      }
      prevCounties.current = visitedCounties;
    }
    // ensureTowns / usaPadding are helpers remade every render: listing them would rerun this every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countiesReady, countyColor, marks, preview, ready, reservationColor, selected, showCounties, showParks, showReservations, showRoads, showTowns, stateAbbr, stateBorder, states, townColor, useIcons, visitedOnly, you]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const roads = offers.filter((item) => isLine(item));
    const places = offers.filter((item) => !isLine(item));
    showSet(map, "offers", offerLineFeatures(roads));
    showSet(map, "offer-places", offerDotFeatures(places));
  }, [offers, ready]);

  // A City squares game on the map.
  const filledBefore = useRef<Set<number> | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    showSet(map, "city-squares", squares ?? []);
    // Squares that just filled light up for a moment (on the game map).
    const now = new Set<number>();
    for (const f of squares ?? []) if (f.properties?.s === "filled" || f.properties?.s === "walled") now.add(Number(f.id));
    const before = filledBefore.current;
    filledBefore.current = squares ? now : null;
    if (!before) return;
    const fresh = [...now].filter((n) => !before.has(n));
    if (!fresh.length || fresh.length > 400) return;
    for (const id of fresh) map.setFeatureState({ source: "city-squares", id }, { fresh: true });
    const timer = window.setTimeout(() => {
      for (const id of fresh) if (map.getSource("city-squares")) map.setFeatureState({ source: "city-squares", id }, { fresh: false });
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [ready, squares]);

  // The game map's places.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const look of Object.keys(SPOT_LOOKS)) {
      const id = `spot-${look}`;
      if (!map.hasImage(id)) {
        const image = drawSpotIcon(look);
        if (image) map.addImage(id, image, { pixelRatio: 2 });
      }
    }
    for (const card of SQUARE_CARDS) {
      const id = `card-${card.id}`;
      if (!map.hasImage(id)) {
        const image = drawCardToken(card.id);
        if (image) map.addImage(id, image, { pixelRatio: 2 });
      }
    }
    (map.getSource("game-spots") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: spots ?? [] });
  }, [ready, spots]);

  // The game map on or off: the atlas's own layers step back, the game's come forward.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const hider = hiderRef.current;
    for (const id of GAME_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", gameMode ? "visible" : "none");
    // The atlas's layers come back the way the filters have them (counties or dots off stay off).
    if (!gameMode) {
      hider?.show("game");
      return;
    }
    hider?.hide("game", ATLAS_LAYERS);
    // Today's squares and the card's target breathe.
    let t = 0;
    const timer = window.setInterval(() => {
      // Nobody's looking: no need to keep the map redrawing.
      if (document.visibilityState === "hidden") return;
      t += 1;
      const wave = (Math.sin(t / 3) + 1) / 2;
      if (map.getLayer("game-today")) map.setPaintProperty("game-today", "fill-opacity", 0.18 + wave * 0.32);
      if (map.getLayer("game-target-ring")) map.setPaintProperty("game-target-ring", "circle-radius", 12 + wave * 12);
    }, 120);
    return () => window.clearInterval(timer);
  }, [ready, gameMode]);

  // The hunt's map: the atlas's own layers step back while it's on.
  useEffect(() => {
    const hider = hiderRef.current;
    if (!ready || !hider) return;
    if (huntMode) hider.hide("hunt", ATLAS_LAYERS);
    else hider.show("hunt");
  }, [ready, huntMode]);



  // Which friend the map is zoomed in on (atlas-app asks their phone for a fresh location).
  const onLookRef = useRef(onLook);
  onLookRef.current = onLook;
  const lookedAt = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const look = () => {
      let pick: string | null = null;
      if (map.getZoom() >= 11) {
        const b = map.getBounds();
        const c = map.getCenter();
        let best = Infinity;
        for (const pin of pinsRef.current) {
          if (!b.contains([pin.lon, pin.lat])) continue;
          const d = Math.hypot(pin.lon - c.lng, pin.lat - c.lat);
          if (d < best) {
            best = d;
            pick = pin.id;
          }
        }
      }
      if (pick === lookedAt.current) return;
      lookedAt.current = pick;
      onLookRef.current?.(pick);
    };
    map.on("moveend", look);
    look();
    return () => {
      map.off("moveend", look);
    };
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const coords = tripLine.length >= 2 ? tripLine : [];
    (map.getSource("trip") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: coords.length
        ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }]
        : [],
    });
  }, [ready, tripLine]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // displayLine drops GPS jitter spikes and softens corners for drawing only.
    const liveFeatures = ghostLive.map((coordinates) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: displayLine(coordinates) },
    }));
    const savedFeatures = ghostSaved.flatMap((trail) =>
      trail.lines.map((coordinates) => ({
        type: "Feature" as const,
        properties: { focus: trail.focus ? 1 : 0 },
        geometry: { type: "LineString" as const, coordinates: displayLine(coordinates) },
      })),
    );
    (map.getSource("ghost-live") as GeoJSONSource).setData({ type: "FeatureCollection", features: liveFeatures });
    (map.getSource("ghost-saved") as GeoJSONSource).setData({ type: "FeatureCollection", features: savedFeatures });
  }, [ghostLive, ghostSaved, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const features = (friendLive ? [] : friendLines).map((coordinates) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: displayLine(coordinates) },
    }));
    const liveFeatures = (friendLive ? friendLines : []).map((coordinates) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: displayLine(coordinates) },
    }));
    (map.getSource("friend-trail") as GeoJSONSource).setData({ type: "FeatureCollection", features });
    (map.getSource("friend-live") as GeoJSONSource).setData({ type: "FeatureCollection", features: liveFeatures });
    // No dot at the live trail's end: their avatar is there already (and shrinks when it's crowded).
  }, [friendLines, friendLive, ready]);

  // Trip routes: added on first use, on top of the other lines.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!map.getSource("trip-routes")) {
      if (!tripRoutes.length) return;
      map.addSource("trip-routes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "trip-route-casing",
        type: "line",
        source: "trip-routes",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": tokenColor("--color-bg", "#121410"), "line-width": ["interpolate", ["linear"], ["zoom"], 4, 4, 12, 7], "line-opacity": 0.7 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "trip-route-line",
        type: "line",
        source: "trip-routes",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2.2, 12, 4] },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "trip-route-dots",
        type: "circle",
        source: "trip-routes",
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 4.5, "circle-color": ["get", "color"], "circle-stroke-width": 1.5, "circle-stroke-color": tokenColor("--color-bg", "#121410") },
      });
    }
    const features = tripRoutes.flatMap((route) => [
      ...route.lines.map((coordinates) => ({
        type: "Feature" as const,
        properties: { color: route.color },
        geometry: { type: "LineString" as const, coordinates },
      })),
      ...(route.dots ?? []).map((coordinates) => ({
        type: "Feature" as const,
        properties: { color: route.color },
        geometry: { type: "Point" as const, coordinates },
      })),
    ]);
    (map.getSource("trip-routes") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }, [tripRoutes, ready]);

  // A group from the Stops view (see groupSpots): added on first use, on top.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!map.getSource("group-spots")) {
      if (!groupSpots.length) return;
      map.addSource("group-spots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "group-rings",
        type: "circle",
        source: "group-spots",
        filter: ["==", ["get", "kind"], "place"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 7, 9, 10, 14, 14],
          "circle-color": "rgba(0,0,0,0)",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 1.5, 12, 2.5],
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "group-stops",
        type: "circle",
        source: "group-spots",
        filter: ["==", ["get", "kind"], "stop"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 9, 4.5, 14, 7],
          "circle-color": ["get", "color"],
          "circle-stroke-width": 2,
          "circle-stroke-color": tokenColor("--color-bg", "#121410"),
        },
      });
    }
    (map.getSource("group-spots") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: groupSpots.map((spot) => ({
        type: "Feature" as const,
        properties: { id: spot.id, kind: spot.kind, color: spot.color },
        geometry: { type: "Point" as const, coordinates: [spot.lon, spot.lat] },
      })),
    });
  }, [groupSpots, ready]);

  // Cryptid Hunt's tracks: a trail of footprints across the area to search (the area itself a faint wash),
  // sized in feet so they keep their size on the ground as you zoom. Gear, food and bait places: dots.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!map.getSource("hunt-marks")) {
      if (!huntMarks.length) return;
      if (!map.hasImage("hunt-print")) {
        const print = footprintImage();
        if (print) map.addImage("hunt-print", print, { pixelRatio: 2, sdf: true });
      }
      map.addSource("hunt-marks", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "hunt-areas",
        type: "circle",
        source: "hunt-marks",
        paint: {
          // Pixels for its size in feet: feet * 0.3048 * 2^zoom / (78271.5 * cos(lat)), given at zoom 10 and grown ×2 a level.
          "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 10, ["get", "r10"], 20, ["*", ["get", "r10"], 1024]],
          "circle-color": ["match", ["get", "kind"], "fresh", "#c2410c", "#8a5a2b"],
          "circle-opacity": ["match", ["get", "kind"], "fresh", 0.1, 0.06],
          "circle-pitch-alignment": "map",
          // The tracks you picked to follow: ringed.
          "circle-stroke-width": ["case", ["==", ["get", "picked"], true], 2.5, 0],
          "circle-stroke-color": ["match", ["get", "kind"], "fresh", "#c2410c", "#8a5a2b"],
          "circle-stroke-opacity": 0.9,
        },
        filter: ["match", ["get", "kind"], ["tracks", "fresh"], true, false],
      });
      map.addLayer({
        id: "hunt-prints",
        type: "symbol",
        source: "hunt-marks",
        layout: {
          "icon-image": "hunt-print",
          // A print's size on the ground (about a big foot, scaled up so it shows), growing ×2 a zoom level.
          "icon-size": ["interpolate", ["exponential", 2], ["zoom"], 12, ["*", ["get", "s"], 0.09], 15, ["*", ["get", "s"], 0.7], 18, ["*", ["get", "s"], 2.2]],
          "icon-rotate": ["get", "rot"],
          "icon-rotation-alignment": "map",
          "icon-pitch-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
        paint: {
          "icon-color": ["match", ["get", "kind"], "fresh", "#c2410c", "#6b4423"],
          "icon-opacity": ["match", ["get", "kind"], "fresh", 0.95, 0.75],
        },
        filter: ["==", ["get", "print"], true],
      });
      // Up close: each gear or food place's pickup ring (100 feet, or a big store's whole building), like home's.
      map.addLayer({
        id: "hunt-reach",
        type: "circle",
        source: "hunt-marks",
        minzoom: 14,
        paint: {
          "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 10, ["get", "r10"], 20, ["*", ["get", "r10"], 1024]],
          "circle-color": ["match", ["get", "kind"], "food", "#b45309", "#0f766e"],
          "circle-opacity": 0.07,
          "circle-stroke-color": ["match", ["get", "kind"], "food", "#b45309", "#0f766e"],
          "circle-stroke-width": 1.5,
          "circle-stroke-opacity": 0.45,
          "circle-pitch-alignment": "map",
        },
        filter: ["all", ["match", ["get", "kind"], ["gear", "food"], true, false], [">", ["get", "r10"], 0]],
      });
      // A Long Road leg (long-road/outdoor.ts): the road between its stops, then each stop, numbered.
      map.addLayer({
        id: "hunt-road-line",
        type: "line",
        source: "hunt-marks",
        paint: { "line-color": "#2a2620", "line-width": 3, "line-dasharray": [2, 1.5], "line-opacity": 0.75 },
        filter: ["==", ["get", "kind"], "road-line"],
      });
      map.addLayer({
        id: "hunt-road-stops",
        type: "circle",
        source: "hunt-marks",
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 7, 16, 11, 19, 14], "circle-color": "#2a2620", "circle-stroke-width": 3, "circle-stroke-color": "#e2b15a" },
        filter: ["==", ["get", "kind"], "road"],
      });
      map.addLayer({
        id: "hunt-road-nums",
        type: "symbol",
        source: "hunt-marks",
        layout: { "text-field": ["get", "num"], "text-size": 13, "text-allow-overlap": true, "text-ignore-placement": true, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#f5eede" },
        filter: ["==", ["get", "kind"], "road"],
      });
      // Gear (teal) and bait (amber) to pick up, and your bait out (red): dots that keep a size you can see.
      map.addLayer({
        id: "hunt-supplies",
        type: "circle",
        source: "hunt-marks",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 4, 16, 7, 19, 10],
          "circle-color": ["match", ["get", "kind"], "gear", "#0f766e", "food", "#b45309", "paper", "#6b4f2a", "#be123c"],
          "circle-stroke-width": ["match", ["get", "kind"], "bait", 3, 2],
          "circle-stroke-color": ["match", ["get", "kind"], "bait", "#fde68a", "#ffffff"],
        },
        filter: ["match", ["get", "kind"], ["gear", "food", "bait", "paper"], true, false],
      });
      // Up close: a round badge with the icon for what the place hands out.
      map.addLayer({
        id: "hunt-supply-icons",
        type: "symbol",
        source: "hunt-marks",
        minzoom: 13.5,
        layout: {
          "icon-image": ["get", "icon"],
          "icon-size": ["interpolate", ["linear"], ["zoom"], 13.5, 0.7, 16, 0.95, 19, 1.25],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
        filter: ["has", "icon"],
      });
    }
    // The badges, one image per icon: the naturalist glyph (drawn once it's loaded), else the emoji.
    for (const m of huntMarks) {
      if (!m.glyph) continue;
      const name = `hunt-sup-${m.kind}-${m.glyph}`;
      if (map.hasImage(name) || badgeLoading.current.has(name)) continue;
      const ring = m.kind === "food" ? "#b45309" : m.kind === "bait" ? "#be123c" : m.kind === "paper" ? "#6b4f2a" : "#0f766e";
      badgeLoading.current.add(name);
      void huntGlyphPic(m.glyph).then((pic) => {
        const img = supplyBadge(pic, m.emoji ?? "", ring);
        if (img && !map.hasImage(name)) map.addImage(name, img, { pixelRatio: 2 });
        // Draw the marks again now the badge is there.
        const src = map.getSource("hunt-marks") as GeoJSONSource | undefined;
        if (src && lastHuntData.current) src.setData(lastHuntData.current);
      });
    }
    const features: GeoJSON.Feature[] = [];
    for (const m of huntMarks) {
      features.push({
        type: "Feature" as const,
        properties: { id: m.id, kind: m.kind, picked: m.id === navPick.current, ...(m.kind === "road" ? { num: m.name } : m.name ? { name: m.name } : {}), r10: (m.feet * 0.3048 * 1024) / (78271.5 * Math.cos((m.lat * Math.PI) / 180)), ...(m.glyph ? { icon: `hunt-sup-${m.kind}-${m.glyph}` } : {}) },
        geometry: { type: "Point" as const, coordinates: [m.lon, m.lat] },
      });
      if (m.kind !== "tracks" && m.kind !== "fresh") continue;
      // A trail of prints through the area, left and right, heading one way (the same way each time for this spot).
      const n = m.kind === "fresh" ? 6 : 8;
      let h = 0;
      for (let i = 0; i < m.id.length; i++) h = (h * 31 + m.id.charCodeAt(i)) >>> 0;
      const heading = h % 360;
      const rad = (heading * Math.PI) / 180;
      const length = m.feet * (m.kind === "fresh" ? 1.1 : 0.9);
      const stride = length / (n - 1);
      const side = Math.min(40, stride * 0.35);
      const ftLat = 1 / 364_000;
      const ftLon = 1 / (364_000 * Math.cos((m.lat * Math.PI) / 180));
      for (let k = 0; k < n; k++) {
        const along = -length / 2 + k * stride;
        const off = k % 2 ? side : -side;
        const north = along * Math.cos(rad) - off * Math.sin(rad);
        const east = along * Math.sin(rad) + off * Math.cos(rad);
        features.push({
          type: "Feature" as const,
          properties: { kind: m.kind, print: true, of: m.id, rot: heading, s: m.kind === "fresh" ? 0.8 : 1 },
          geometry: { type: "Point" as const, coordinates: [m.lon + east * ftLon, m.lat + north * ftLat] },
        });
      }
    }
    const road = huntMarks.filter((m) => m.kind === "road");
    if (road.length > 1) features.push({ type: "Feature", properties: { kind: "road-line" }, geometry: { type: "LineString", coordinates: road.map((m) => [m.lon, m.lat]) } });
    lastHuntData.current = { type: "FeatureCollection", features };
    (map.getSource("hunt-marks") as GeoJSONSource).setData(lastHuntData.current);
  }, [huntMarks, ready]);

  // Where the crosshair is (the center), for dropping your home pin there.
  useEffect(() => {
    if (!centerOut) return;
    // The spot under the middle of the map on screen (what the crosshair sits on), whatever the padding.
    centerOut.current = () => {
      const map = mapRef.current;
      if (!map) return { lat: 0, lon: 0 };
      const box = map.getCanvas().getBoundingClientRect();
      const c = map.unproject([box.width / 2, box.height / 2]);
      return { lat: c.lat, lon: c.lng };
    };
    return () => {
      centerOut.current = null;
    };
  }, [centerOut, ready]);

  // Your home: a house pin (and, in the hunt, a faint ring for how close counts as home).
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const data: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: home
        ? [{ type: "Feature", properties: { r10: ((home.range ?? 0) * 0.3048 * 1024) / (78271.5 * Math.cos((home.lat * Math.PI) / 180)), ring: Boolean(home.range) }, geometry: { type: "Point", coordinates: [home.lon, home.lat] } }]
        : [],
    };
    const src = map.getSource("home-pin") as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
      return;
    }
    if (!home) return;
    if (!map.hasImage("home-badge")) {
      const img = supplyBadge(null, "🏠", "#2f5d3a");
      if (img) map.addImage("home-badge", img, { pixelRatio: 2 });
    }
    map.addSource("home-pin", { type: "geojson", data });
    map.addLayer({
      id: "home-range",
      type: "circle",
      source: "home-pin",
      paint: {
        "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 10, ["get", "r10"], 20, ["*", ["get", "r10"], 1024]],
        "circle-color": "#2f5d3a",
        "circle-opacity": 0.08,
        "circle-stroke-color": "#2f5d3a",
        "circle-stroke-width": 1.5,
        "circle-stroke-opacity": 0.5,
        "circle-pitch-alignment": "map",
      },
      filter: ["==", ["get", "ring"], true],
    });
    map.addLayer({
      id: "home-icon",
      type: "symbol",
      source: "home-pin",
      layout: {
        "icon-image": "home-badge",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 4, 0.45, 12, 0.75, 17, 1.05],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
    });
  }, [home, ready]);

  // Driving: place icons and dots about twice the size, so they're easy to hit with a finger.
  const sizeBase = useRef(new Map<string, unknown>());
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const props: [string, "layout" | "paint", string][] = [
      ["offer-icons", "layout", "icon-size"],
      ["place-icons", "layout", "icon-size"],
      ["offer-dots", "paint", "circle-radius"],
      ["place-dots", "paint", "circle-radius"],
      ["photo-pins", "layout", "icon-size"],
    ];
    const scale = (value: unknown, k: number): unknown => {
      if (typeof value === "number") return value * k;
      // ["interpolate", how, ["zoom"], z1, v1, z2, v2…]: scale each output.
      if (Array.isArray(value) && value[0] === "interpolate") {
        return value.map((item, i) => (i >= 4 && i % 2 === 0 ? (typeof item === "number" ? item * k : ["*", k, item]) : item));
      }
      return value;
    };
    for (const [layer, kind, name] of props) {
      if (!map.getLayer(layer)) continue;
      const key = `${layer}:${name}`;
      if (!sizeBase.current.has(key)) {
        sizeBase.current.set(key, kind === "layout" ? map.getLayoutProperty(layer, name as never) : map.getPaintProperty(layer, name as never));
      }
      const base = sizeBase.current.get(key);
      if (base === undefined) continue;
      const value = bigIcons ? scale(base, 1.9) : base;
      try {
        if (kind === "layout") map.setLayoutProperty(layer, name as never, value as never);
        else map.setPaintProperty(layer, name as never, value as never);
      } catch {
        /* a style without that layer */
      }
    }
  }, [bigIcons, ready]);

  const framed = useRef(0);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !ghostFocus || ghostLook === framed.current) return;
    framed.current = ghostLook;
    const lines = ghostFocus === "live" ? ghostLive : (ghostSaved.find((trail) => trail.id === ghostFocus)?.lines ?? []);
    frameLine(map, lines);
  }, [ghostFocus, ghostLive, ghostLook, ghostSaved, ready]);

  const friendFramed = useRef(0);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || friendLook === friendFramed.current) return;
    if (friendLines.flat().length < 2) return;
    friendFramed.current = friendLook;
    frameLine(map, friendLines);
  }, [friendLines, friendLook, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // Color only. The fade stops stay put, so every color stays a wisp.
    if (map.getLayer("ghost-haze")) {
      map.setPaintProperty("ghost-haze", "line-gradient", ghostFade(ghostColor, [[0, 0], [0.4, 0.16], [1, 0.5]]));
    }
    if (map.getLayer("ghost-line")) {
      map.setPaintProperty("ghost-line", "line-gradient", ghostFade(ghostColor, [[0, 0], [0.25, 0.3], [1, 0.95]]));
    }
    for (const id of ["ghost-saved-haze", "ghost-saved-line"]) {
      if (map.getLayer(id)) map.setPaintProperty(id, "line-color", ghostColor);
    }
    // A friend's trail is gold, unless your own trail is gold: then teal.
    const friendColor = ghostColor === "#e2b15a" ? "#3dbebf" : "#e2b15a";
    for (const id of ["friend-haze", "friend-line"]) {
      if (map.getLayer(id)) map.setPaintProperty(id, "line-color", friendColor);
    }
  }, [ghostColor, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (prevState.current === stateAbbr) return;
    const was = prevState.current;
    prevState.current = stateAbbr;
    const following = keepView.current;
    keepView.current = false;
    if (selected) return;
    const box = stateAbbr ? states.find((state) => state.abbr === stateAbbr) : null;
    if (box) {
      const view = map.cameraForBounds(
        [
          [box.w, box.s],
          [box.e, box.n],
        ],
        { padding: 36, maxZoom: 7.2 },
      );
      const base = view?.zoom ?? 6;
      baseRef.current = base;
      applyFilters(map);
      propsRef.current.onView(map.getZoom(), base);
      // Switching from one state to the next while zoomed in keeps the view:
      // you tapped (or panned) into the neighbor to look at something there,
      // not to see the whole state.
      if (following || (was && map.getZoom() >= base - 0.2)) return;
      map.fitBounds(
        [
          [box.w, box.s],
          [box.e, box.n],
        ],
        { padding: 36, duration: duration(), maxZoom: 7.2 },
      );
    } else if (!you) {
      baseRef.current = null;
      applyFilters(map);
      propsRef.current.onView(map.getZoom(), null);
      map.fitBounds(USA, { padding: usaPadding(), duration: duration() });
    }
    // ensureTowns / usaPadding are helpers remade every render: listing them would rerun this every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selected, stateAbbr, states, you]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    applyFilters(map);
  }, [hiddenKinds, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !fitTo?.points.length) return;
    // Going somewhere else on the map lets go of following you.
    if (locateRef.current === "you") locateDrag.current();
    const xs = fitTo.points.map((p) => p[0]);
    const ys = fitTo.points.map((p) => p[1]);
    map.fitBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      { padding: fitTo.bottom ? { top: 70, left: 60, right: 60, bottom: Math.round(map.getContainer().clientHeight * fitTo.bottom) + 30 } : 60, maxZoom: fitTo.maxZoom, duration: duration() },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTo?.tick, ready]);

  // Spotlight: hide the app's own layers (the base map stays for streets and names) and mark the one place.
  // While it's on, the other effects' visibility changes are remembered and applied when it ends.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const restore = () => {
      hiderRef.current?.show("spot");
      (map.getSource("spotlight") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [] });
    };
    if (!spotlight) {
      restore();
      return;
    }
    if (!map.getSource("spotlight")) {
      const accentSpot = tokenColor("--color-accent", "#e23d2b");
      map.addSource("spotlight", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "spotlight-halo", type: "circle", source: "spotlight", paint: { "circle-radius": 26, "circle-color": accentSpot, "circle-opacity": 0.22, "circle-stroke-width": 2, "circle-stroke-color": accentSpot, "circle-stroke-opacity": 0.6 } });
      map.addLayer({ id: "spotlight-dot", type: "circle", source: "spotlight", paint: { "circle-radius": 9, "circle-color": accentSpot, "circle-stroke-width": 3, "circle-stroke-color": "#ffffff" } });
    }
    hiderRef.current?.hide("spot", SPOT_HIDE);
    (map.getSource("spotlight") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [spotlight.lon, spotlight.lat] } }],
    });
    // The card takes the bottom of the screen; wait for the map to settle into the space above it.
    const timer = window.setTimeout(() => {
      map.resize();
      map.easeTo({ center: [spotlight.lon, spotlight.lat], zoom: 15, duration: duration() });
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotlight?.id, spotlight?.lon, spotlight?.lat, ready]);

  // The Hunt's "go here": a pulsing ring, a dot and the place's name, on top of everything the Hunt draws.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const source = map.getSource("hunt-target") as GeoJSONSource | undefined;
    if (!huntTarget) {
      source?.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    if (!source) {
      map.addSource("hunt-target", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "hunt-target-pulse", type: "circle", source: "hunt-target", paint: { "circle-radius": 22, "circle-color": "#8a3b2e", "circle-opacity": 0.3, "circle-stroke-width": 2, "circle-stroke-color": "#8a3b2e", "circle-stroke-opacity": 0.5 } });
      map.addLayer({ id: "hunt-target-dot", type: "circle", source: "hunt-target", paint: { "circle-radius": 9, "circle-color": "#8a3b2e", "circle-stroke-width": 3, "circle-stroke-color": "#fffaf0" } });
      map.addLayer({
        id: "hunt-target-name",
        type: "symbol",
        source: "hunt-target",
        layout: { "text-field": ["get", "name"], "text-size": 14, "text-offset": [0, 1.5], "text-anchor": "top", "text-allow-overlap": true, "text-ignore-placement": true, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#2a2620", "text-halo-color": "#fffaf0", "text-halo-width": 2 },
      });
    }
    for (const id of ["hunt-target-pulse", "hunt-target-dot", "hunt-target-name"]) map.moveLayer(id);
    (map.getSource("hunt-target") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: { name: huntTarget.name }, geometry: { type: "Point", coordinates: [huntTarget.lon, huntTarget.lat] } }],
    });
    if (reducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = ((t - t0) % 1600) / 1600;
      if (map.getLayer("hunt-target-pulse")) {
        map.setPaintProperty("hunt-target-pulse", "circle-radius", 10 + p * 36);
        map.setPaintProperty("hunt-target-pulse", "circle-opacity", 0.4 * (1 - p));
        map.setPaintProperty("hunt-target-pulse", "circle-stroke-opacity", 0.7 * (1 - p));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [ready, huntTarget?.lat, huntTarget?.lon, huntTarget?.name]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !focusTick || !stateAbbr) return;
    const box = states.find((state) => state.abbr === stateAbbr);
    if (box)
      map.fitBounds(
        [
          [box.w, box.s],
          [box.e, box.n],
        ],
        { padding: 36, duration: duration(), maxZoom: 7.2 },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick, ready]);

  // The whole country, below the card and chips at the top and above the buttons at the bottom.
  const insetRef = useRef(topInset);
  insetRef.current = topInset;
  const usaPadding = useCallback(() => {
    const map = mapRef.current;
    const height = map?.getContainer().clientHeight ?? 0;
    const bottom = 64;
    // Leave the country at least 110 px, even on a short map.
    const top = Math.max(28, Math.min(insetRef.current + 10, height - bottom - 110));
    return { top, bottom, left: 18, right: 18 };
  }, []);
  // Opening: fit it that way once the overlays are measured, but only while the
  // atlas is opening: not after you've moved the map, and not once anything else
  // has (a place opened from a chat, a spot, a state), or it would snap back out.
  const touched = useRef(false);
  const readyAt = useRef(0);
  useEffect(() => {
    if (ready && !readyAt.current) readyAt.current = Date.now();
  }, [ready]);
  useEffect(() => {
    if (spotlight || fitTo || selected || stateAbbr) touched.current = true;
  }, [spotlight, fitTo, selected, stateAbbr]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const mark = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) touched.current = true;
    };
    map.on("movestart", mark);
    return () => {
      map.off("movestart", mark);
    };
  }, [ready]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !topInset || touched.current || viewRef.current.stateAbbr || selectedRef.current) return;
    if (Date.now() - readyAt.current > 4000) return;
    map.fitBounds(USA, { padding: usaPadding(), duration: 0 });
  }, [topInset, ready, usaPadding]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !homeTick) return;
    baseRef.current = null;
    applyFilters(map);
    map.fitBounds(USA, { padding: usaPadding(), duration: duration() });
    // ensureTowns / usaPadding are helpers remade every render: listing them would rerun this every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeTick, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // Town place ids end in the Census GEOID their outline is keyed by
    // (p:town:IL:1751622), so the selected pin maps straight to its shape.
    const geoid = selected?.startsWith("p:town:") ? (selected.split(":")[3] ?? "") : "";
    if (geoid) {
      ensureTowns(map);
      const mark = (preview && preview.id === selected ? preview : null) ?? marks.find((item) => item.id === selected);
      const kind = mark ? kindFor(mark.category, mark.name, mark.points, mark.sys) : "town";
      // Same color as the pin: gold for cities, pale gold for towns.
      const color = placeKinds.find((item) => item.id === kind)?.color ?? "#e2b15a";
      map.setPaintProperty("town-outline", "line-color", color);
    }
    map.setFilter("town-outline", ["==", ["get", "geoid"], geoid]);
    // ensureTowns / usaPadding are helpers remade every render: listing them would rerun this every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, preview, ready, selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !selected) return;
    const mark = (preview && preview.id === selected ? preview : null) ?? marks.find((item) => item.id === selected);
    if (!mark) return;
    const flat = mark.paths.flat();
    if (flat.length >= 2) {
      let minX = 180;
      let minY = 90;
      let maxX = -180;
      let maxY = -90;
      for (const [x, y] of flat) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      map.fitBounds(
        [
          [minX, minY],
          [maxX, maxY],
        ],
        { padding: 64, maxZoom: 10, duration: duration() },
      );
      return;
    }
    if (mark.lat != null && mark.lon != null) {
      map.easeTo({ center: [mark.lon, mark.lat], zoom: Math.max(map.getZoom(), 8), duration: duration() });
    }
  }, [marks, preview, ready, selected]);


  // The "you" dot glides from fix to fix (every fix while tracking, not just the
  // app's slower updates), so it moves with the ghost trail's head. While driving
  // the camera glides with it instead of jumping every few seconds.
  const dotShown = useRef<[number, number] | null>(null);
  // Markers close together on screen shrink (k below 1) instead of overlapping: yours and each friend's.
  const youK = useRef(1);
  const youO = useRef<[number, number]>([0, 0]);
  const huntRef = useRef(huntMode);
  huntRef.current = huntMode;
  /** The hunt: which way the phone points (degrees), for the beam; null hides it. */
  const youH = useRef<number | null>(null);
  const friendO = useRef(new Map<string, [number, number]>());
  const friendK = useRef(new Map<string, number>());
  const friendFeatures = useRef<GeoJSON.Feature[]>([]);
  const spreadSoon = useRef<() => void>(() => undefined);
  const dotAnim = useRef(0);
  const dotAt = useRef(0);
  const dotOn = useRef(false);
  const followRef = useRef<number | undefined>(followZoom);
  followRef.current = followZoom;
  const bearingRef = useRef<number | null>(followBearing);
  bearingRef.current = followBearing;
  const padRef = useRef<MapPad | null>(followPadding);
  padRef.current = followPadding;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // The locate button. "you": following you, the map turned the way you're going, until it's tapped again
  // (or a double-tap goes to a friend). The map can still be dragged and zoomed freely: dragged away, it
  // keeps turning with you but stops pulling back to you (a tap brings it back). "friend": looking at a friend.
  const locateRef = useRef<"off" | "you" | "friend">("off");
  /** Following you, but you've moved the map off yourself. */
  const followFree = useRef(false);
  /** A finger (or the wheel) is moving the map right now. */
  const handBusy = useRef(false);
  const locateEls = useRef<{ button: HTMLButtonElement; chip: HTMLButtonElement } | null>(null);
  const locateTap = useRef<() => void>(() => undefined);
  const locateChip = useRef<() => void>(() => undefined);
  const tapTimer = useRef(0);
  const chipTimer = useRef(0);
  const friendOrder = useRef<string[]>([]);
  const friendAt = useRef(-1);
  const pinsRef = useRef(friendPins);
  pinsRef.current = friendPins;
  const youRef = useRef(you);
  youRef.current = you;
  const setLocate = (mode: "off" | "you" | "friend", chip: string | null = null) => {
    const was = locateRef.current;
    locateRef.current = mode;
    const map = mapRef.current;
    if (map) {
      // Done following: north back up.
      if (was === "you" && mode === "off" && followRef.current == null) map.easeTo({ bearing: 0, duration: duration() });
    }
    const els = locateEls.current;
    if (!els) return;
    els.button.setAttribute("aria-pressed", mode === "you" ? "true" : "false");
    els.button.dataset.mode = mode;
    window.clearTimeout(chipTimer.current);
    els.chip.hidden = !chip;
    els.chip.textContent = chip ?? "";
    if (chip) chipTimer.current = window.setTimeout(() => locateEls.current && (locateEls.current.chip.hidden = true), 6000);
  };
  /** Single tap: you, a little below the middle, facing the way you're going. */
  const showMe = () => {
    const map = mapRef.current;
    if (!map) return;
    const live = latestLiveFix();
    const at = dotShown.current ?? (live ? [live.lon, live.lat] : youRef.current ? [youRef.current.lon, youRef.current.lat] : null);
    friendAt.current = -1;
    if (!at) {
      setLocate("off", "Location isn't on");
      return;
    }
    followFree.current = false;
    setLocate("you", "Following you · tap again to stop");
    const mph = speedMph();
    map.easeTo({
      center: at as [number, number],
      zoom: (mph ?? 0) >= 5 ? zoomForSpeed(mph, map.getZoom()) : Math.max(map.getZoom(), 15),
      bearing: bearingAhead(map.getBearing()),
      offset: aheadOffset(map),
      duration: duration(),
    });
  };
  /** Double tap: the next friend on the map (nearest first), one by one. */
  const nextFriend = () => {
    const map = mapRef.current;
    if (!map) return;
    const pins = pinsRef.current;
    if (!pins.length) {
      setLocate(locateRef.current, "No friends on the map right now");
      return;
    }
    // A fresh round starts from whoever's closest.
    if (friendAt.current < 0 || friendOrder.current.some((id) => !pins.find((pin) => pin.id === id)) || friendOrder.current.length !== pins.length) {
      const c = map.getCenter();
      friendOrder.current = [...pins].sort((a, b) => Math.hypot(a.lon - c.lng, a.lat - c.lat) - Math.hypot(b.lon - c.lng, b.lat - c.lat)).map((pin) => pin.id);
      friendAt.current = -1;
    }
    friendAt.current = (friendAt.current + 1) % friendOrder.current.length;
    const pin = pins.find((row) => row.id === friendOrder.current[friendAt.current]);
    if (!pin) return;
    const seen = pin.live === false && pin.seenAt ? ` · seen ${seenAgo(pin.seenAt)}` : "";
    setLocate("friend", (pins.length > 1 ? `${pin.name} · ${friendAt.current + 1} of ${pins.length}` : pin.name) + seen);
    const far = Math.abs(map.getCenter().lng - pin.lon) + Math.abs(map.getCenter().lat - pin.lat) > 3;
    const move = { center: [pin.lon, pin.lat] as [number, number], zoom: 14, bearing: 0, offset: [0, 0] as [number, number] };
    if (far && !reducedMotion()) map.flyTo({ ...move, duration: 1800 });
    else map.easeTo({ ...move, duration: duration() });
  };
  locateTap.current = () => {
    if (tapTimer.current) {
      window.clearTimeout(tapTimer.current);
      tapTimer.current = 0;
      nextFriend();
      return;
    }
    tapTimer.current = window.setTimeout(() => {
      tapTimer.current = 0;
      // Following you and moved off yourself: back to you. Following you on you: a tap lets go.
      if (locateRef.current === "you" && !followFree.current) setLocate("off", "Stopped following you");
      else showMe();
    }, 260);
  };
  const locateDrag = useRef<() => void>(() => undefined);
  locateDrag.current = () => setLocate("off");
  locateChip.current = () => {
    const id = friendOrder.current[friendAt.current];
    if (locateRef.current === "friend" && id) propsRef.current.onFriend(id);
  };
  // Hunting: a dashed line from you to the nearest tracks (fresh ones first), with how far, so you know
  // which way to walk. It goes once you're inside the area to search.
  const huntMarksRef = useRef(huntMarks);
  huntMarksRef.current = huntMarks;
  const drawNav = useCallback((coords: [number, number] | null) => {
    const map = mapRef.current;
    if (!map) return;
    const marks = huntRef.current && coords ? huntMarksRef.current.filter((m) => m.kind === "fresh" || m.kind === "tracks") : [];
    const feet = (m: { lat: number; lon: number }) => {
      const dLat = (m.lat - coords![1]) * 364_000;
      const dLon = (m.lon - coords![0]) * 364_000 * Math.cos((m.lat * Math.PI) / 180);
      return Math.hypot(dLat, dLon);
    };
    const pick = (kind: string) => marks.filter((m) => m.kind === kind).map((m) => ({ m, ft: feet(m) })).sort((a, b) => a.ft - b.ft)[0];
    // Fresh tracks win unless plain ones are a lot closer.
    const fresh = pick("fresh");
    const old = pick("tracks");
    // The tracks you tapped, if they're still there; otherwise the nearest (fresh ones first).
    const chosen = marks.find((m) => m.id === navPick.current);
    if (!chosen && navPick.current && marks.length) navPick.current = null;
    const to = chosen ? { m: chosen, ft: feet(chosen) } : fresh && (!old || fresh.ft < old.ft * 3) ? fresh : old;
    // The line points at the spot itself (somewhere in the tracks' area) and ends where it enters the
    // area; its label is how far to the spot, as the hunt card says. Inside the area, it goes.
    let end: [number, number] | null = null;
    let label = 0;
    if (to && coords) {
      const k = 364_000;
      const cos = Math.cos((coords[1] * Math.PI) / 180);
      const xy = (lon: number, lat: number) => [(lon - coords[0]) * k * cos, (lat - coords[1]) * k] as const;
      const [cx, cy] = xy(to.m.lon, to.m.lat);
      const r = to.m.feet;
      if (Math.hypot(cx, cy) > r) {
        const [sx, sy] = to.m.to ? xy(to.m.to.lon, to.m.to.lat) : [cx, cy];
        // Where the way to the spot first meets the area: |t·s − c| = r, the smaller t.
        const a = sx * sx + sy * sy;
        const b = -2 * (sx * cx + sy * cy);
        const c = cx * cx + cy * cy - r * r;
        const disc = b * b - 4 * a * c;
        const t = a > 0 && disc >= 0 ? (-b - Math.sqrt(disc)) / (2 * a) : 0;
        if (t > 0 && t <= 1) {
          end = [coords[0] + (sx * t) / (k * cos), coords[1] + (sy * t) / k];
          label = Math.hypot(sx, sy);
        }
      }
    }
    const edge = label;
    const data: GeoJSON.FeatureCollection =
      to && coords && end && to.ft < 5280 * 30
        ? {
            type: "FeatureCollection",
            features: [
              { type: "Feature", properties: { kind: to.m.kind }, geometry: { type: "LineString", coordinates: [coords, end] } },
              {
                type: "Feature",
                properties: { kind: to.m.kind, label: edge < 1000 ? `${Math.ceil(edge / 50) * 50} ft` : `${(edge / 5280).toFixed(1)} mi` },
                geometry: { type: "Point", coordinates: [(coords[0] + end[0]) / 2, (coords[1] + end[1]) / 2] },
              },
            ],
          }
        : { type: "FeatureCollection", features: [] };
    const src = map.getSource("hunt-nav") as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
      return;
    }
    if (!data.features.length || !map.getLayer("you-beam")) return;
    map.addSource("hunt-nav", { type: "geojson", data });
    map.addLayer(
      {
        id: "hunt-nav-line",
        type: "line",
        source: "hunt-nav",
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ["match", ["get", "kind"], "fresh", "#c2410c", "#8a5a2b"],
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2, 16, 4],
          "line-dasharray": [1.5, 1.5],
          "line-opacity": 0.85,
        },
      },
      "you-beam",
    );
    map.addLayer(
      {
        id: "hunt-nav-label",
        type: "symbol",
        source: "hunt-nav",
        filter: ["==", ["geometry-type"], "Point"],
        layout: { "text-field": ["get", "label"], "text-size": 12, "text-font": ["Noto Sans Regular"], "text-allow-overlap": true, "text-ignore-placement": true },
        paint: { "text-color": "#ffffff", "text-halo-color": ["match", ["get", "kind"], "fresh", "#c2410c", "#6b4423"], "text-halo-width": 2 },
      },
      "you-beam",
    );
  }, []);
  /** Follow these tracks (or null: the nearest again): ring them and point the line at them. */
  const pickTracks = (id: string | null) => {
    navPick.current = id;
    const map = mapRef.current;
    const data = lastHuntData.current;
    if (map && data) {
      for (const f of data.features) if (f.properties && !f.properties.print && typeof f.properties.id === "string") f.properties.picked = f.properties.id === id;
      (map.getSource("hunt-marks") as GeoJSONSource | undefined)?.setData(data);
    }
    drawNav(dotShown.current);
  };
  const placeDot = useCallback((coords: [number, number] | null) => {
    const map = mapRef.current;
    const source = map?.getSource("you") as GeoJSONSource | undefined;
    if (!source) return;
    dotShown.current = coords;
    drawNav(coords);
    source.setData(
      coords
        ? { type: "FeatureCollection", features: [{ type: "Feature", properties: { k: youK.current, o: youO.current, ...(youH.current != null ? { h: youH.current } : {}) }, geometry: { type: "Point", coordinates: coords } }] }
        : { type: "FeatureCollection", features: [] },
    );
    spreadSoon.current();
  }, [drawNav]);
  useEffect(() => {
    if (!huntMode) navPick.current = null;
    if (ready) drawNav(dotShown.current);
  }, [huntMarks, huntMode, ready, drawNav]);
  const glideTo = useCallback(
    (lon: number, lat: number) => {
      const map = mapRef.current;
      if (!map) return;
      cancelAnimationFrame(dotAnim.current);
      const from = dotShown.current;
      const now = performance.now();
      // As long as the gap since the last fix (so it's still moving when the next one comes), within reason.
      // Hunting on foot: catch up quicker (you're looking at the map to see which way to go).
      const span = Math.max(250, Math.min(now - (dotAt.current || now - 1000), huntRef.current ? 600 : 1600));
      dotAt.current = now;
      const far = from ? Math.abs(from[0] - lon) + Math.abs(from[1] - lat) > 0.2 : true;
      if (!from || far || reducedMotion()) placeDot([lon, lat]);
      else {
        const step = (t: number) => {
          const k = Math.min(1, (t - now) / span);
          placeDot([from[0] + (lon - from[0]) * k, from[1] + (lat - from[1]) * k]);
          if (k < 1) dotAnim.current = requestAnimationFrame(step);
        };
        dotAnim.current = requestAnimationFrame(step);
      }
      if (followRef.current != null && !selectedRef.current) {
        map.easeTo({
          center: [lon, lat],
          zoom: followRef.current,
          bearing: bearingRef.current ?? 0,
          padding: padRef.current ?? NO_PAD,
          duration: far || reducedMotion() ? 0 : span,
          easing: (t) => t,
        });
      } else if (locateRef.current === "you" && !selectedRef.current && !handBusy.current) {
        // The locate button's follow: turned the way you're going; kept on you unless you've moved the map off.
        if (followFree.current) map.rotateTo(bearingAhead(map.getBearing()), { duration: reducedMotion() ? 0 : Math.min(span, 800) });
        else
          map.easeTo({
            center: [lon, lat],
            bearing: bearingAhead(map.getBearing()),
            offset: aheadOffset(map),
            duration: far || reducedMotion() ? 0 : span,
            easing: (t) => t,
          });
      }
    },
    [placeDot],
  );
  useEffect(() => {
    if (!ready) return;
    dotOn.current = !!dot;
    if (!dot) {
      cancelAnimationFrame(dotAnim.current);
      placeDot(null);
      return;
    }
    // Whichever is newer: this position, or the last fix that came straight to the map.
    // (Always draw one: after the dot was cleared, e.g. tracking restarting when the app
    // comes back, sitting still sends no new fixes to bring it back.)
    const live = latestLiveFix();
    // (A position without a time was just read, so it's now.)
    const here = live && (live.t ?? 0) > (dot.t ?? Date.now()) ? live : dot;
    if (dotShown.current && dotShown.current[0] === here.lon && dotShown.current[1] === here.lat) return;
    glideTo(here.lon, here.lat);
  }, [dot, ready, glideTo, placeDot]);
  useEffect(() => {
    const stop = onLiveFix((fix) => {
      // In the background there's nothing to glide: the dot goes to the newest spot when you're back.
      if (dotOn.current && document.visibilityState !== "hidden") glideTo(fix.lon, fix.lat);
    });
    const onShow = () => {
      const fix = latestLiveFix();
      if (fix && dotOn.current && document.visibilityState === "visible") glideTo(fix.lon, fix.lat);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [glideTo]);
  useEffect(() => () => cancelAnimationFrame(dotAnim.current), []);

  // The hunt: the beam on your marker follows the phone's compass (a few times a second).
  useEffect(() => {
    if (!ready || !huntMode) return;
    let last = 0;
    let trail = 0;
    const show = (deg: number) => {
      youH.current = Math.round(deg);
      if (dotShown.current) placeDot(dotShown.current);
    };
    const stop = onHeading((deg) => {
      const now = performance.now();
      window.clearTimeout(trail);
      if (now - last < 100) {
        trail = window.setTimeout(() => show(headingNow() ?? deg), 110);
        return;
      }
      last = now;
      show(deg);
    });
    return () => {
      stop();
      window.clearTimeout(trail);
      youH.current = null;
      if (dotShown.current) placeDot(dotShown.current);
    };
  }, [ready, huntMode, placeDot]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !map.getSource("geo-drops")) return;
    (map.getSource("geo-drops") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: (drops ?? []).map((d) => ({
        type: "Feature" as const,
        properties: { id: d.id, radius: d.radius, from: d.from, tk: d.thread.kind, ti: d.thread.id },
        geometry: { type: "Point" as const, coordinates: [d.lon, d.lat] },
      })),
    });
  }, [drops, ready]);

  const friendIcons = useRef(new Map<string, string>());
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const features = [];
    for (const pin of friendPins) {
      const imageId = `fy-${pin.id}`;
      const key = `${pin.icon}|${pin.color}`;
      if (friendIcons.current.get(pin.id) !== key) {
        const image = youMarkerImage(pin.icon, pin.color);
        if (map.hasImage(imageId)) map.updateImage(imageId, image);
        else map.addImage(imageId, image, { pixelRatio: 2 });
        friendIcons.current.set(pin.id, key);
      }
      features.push({
        type: "Feature" as const,
        properties: { id: pin.id, name: pin.name, icon: imageId, stale: pin.live === false, k: friendK.current.get(pin.id) ?? 1, o: friendO.current.get(pin.id) ?? [0, 0] },
        geometry: { type: "Point" as const, coordinates: [pin.lon, pin.lat] },
      });
    }
    (map.getSource("friend-people") as GeoJSONSource).setData({ type: "FeatureCollection", features });
    friendFeatures.current = features as GeoJSON.Feature[];
    spreadSoon.current();
  }, [friendPins, ready]);

  // How much each marker shrinks: as much as it takes for it and its nearest neighbour on screen not
  // to overlap (both shrink), no less than half size. Looked at when the map settles, friends move,
  // or your marker moves (at most twice a second).
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let timer = 0;
    let lastRun = 0;
    const spread = () => {
      timer = 0;
      lastRun = performance.now();
      const scale = avatarScale(map.getZoom());
      const marks: { id: string; x: number; y: number; size: number }[] = [];
      const you = dotShown.current;
      if (you) {
        const p = map.project(you);
        marks.push({ id: "", x: p.x, y: p.y, size: AVATAR_PX * scale });
      }
      for (const f of friendFeatures.current) {
        const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
        const p = map.project([lon, lat]);
        marks.push({ id: String(f.properties?.id), x: p.x, y: p.y, size: AVATAR_PX * 0.92 * scale });
      }
      const k = new Map<string, number>();
      for (const m of marks) k.set(m.id, 1);
      for (let i = 0; i < marks.length; i++)
        for (let j = i + 1; j < marks.length; j++) {
          const a = marks[i];
          const b = marks[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const fit = (2 * Math.max(0, d - 2)) / (a.size + b.size);
          if (fit >= 1) continue;
          const shrink = Math.max(SHRINK_MIN, fit);
          k.set(a.id, Math.min(k.get(a.id) ?? 1, shrink));
          k.set(b.id, Math.min(k.get(b.id) ?? 1, shrink));
        }
      // Still overlapping at the smallest size (nearly on top of each other): nudge apart just enough.
      const shift = marks.map(() => [0, 0]);
      for (let round = 0; round < 6; round++) {
        let moved = false;
        for (let i = 0; i < marks.length; i++)
          for (let j = i + 1; j < marks.length; j++) {
            const a = marks[i];
            const b = marks[j];
            const need = (a.size * (k.get(a.id) ?? 1) + b.size * (k.get(b.id) ?? 1)) / 2 + 2;
            let dx = b.x + shift[j][0] - (a.x + shift[i][0]);
            let dy = b.y + shift[j][1] - (a.y + shift[i][1]);
            let d = Math.hypot(dx, dy);
            if (d >= need) continue;
            if (d < 0.5) {
              // Right on top of each other: spread them round in a circle.
              const angle = ((j * 2.399) % (2 * Math.PI)) + i;
              dx = Math.cos(angle);
              dy = Math.sin(angle);
              d = 1;
            }
            const push = (need - d) / 2;
            shift[i][0] -= (dx / d) * push;
            shift[i][1] -= (dy / d) * push;
            shift[j][0] += (dx / d) * push;
            shift[j][1] += (dy / d) * push;
            moved = true;
          }
        if (!moved) break;
      }
      // icon-offset is in pixels at icon-size 1 (the map multiplies it by icon-size).
      const offsetOf = (i: number, base: number) => {
        const size = base * scale * (k.get(marks[i].id) ?? 1);
        return [Math.round((shift[i][0] / size) * 2) / 2, Math.round((shift[i][1] / size) * 2) / 2] as [number, number];
      };
      const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];
      // Only redraw if something changed by a noticeable amount.
      const round = (v: number) => Math.round(v * 20) / 20;
      const youIndex = marks.findIndex((m) => m.id === "");
      const nextYou = round(k.get("") ?? 1);
      const nextYouO = youIndex >= 0 ? offsetOf(youIndex, 1) : ([0, 0] as [number, number]);
      let friendsChanged = false;
      for (const f of friendFeatures.current) {
        const id = String(f.properties?.id);
        const next = round(k.get(id) ?? 1);
        const index = marks.findIndex((m) => m.id === id);
        const nextO = index >= 0 ? offsetOf(index, 0.92) : ([0, 0] as [number, number]);
        if ((friendK.current.get(id) ?? 1) !== next || !same(friendO.current.get(id) ?? [0, 0], nextO)) {
          friendK.current.set(id, next);
          friendO.current.set(id, nextO);
          if (f.properties) {
            f.properties.k = next;
            f.properties.o = nextO;
          }
          friendsChanged = true;
        }
      }
      if (friendsChanged) (map.getSource("friend-people") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: friendFeatures.current });
      if (nextYou !== youK.current || !same(nextYouO, youO.current)) {
        youK.current = nextYou;
        youO.current = nextYouO;
        const at = dotShown.current;
        if (at) (map.getSource("you") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: { k: nextYou, o: nextYouO, ...(youH.current != null ? { h: youH.current } : {}) }, geometry: { type: "Point", coordinates: at } }] });
      }
    };
    spreadSoon.current = () => {
      if (timer) return;
      timer = window.setTimeout(spread, Math.max(0, 500 - (performance.now() - lastRun)));
    };
    map.on("moveend", spread);
    spread();
    return () => {
      map.off("moveend", spread);
      window.clearTimeout(timer);
      spreadSoon.current = () => undefined;
    };
  }, [ready]);

  const photoKeys = useRef(new Map<string, string>());
  // Your own pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("my-pins") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: myPins.map((pin) => ({ type: "Feature" as const, properties: { id: pin.id, name: pin.name, color: pin.color }, geometry: { type: "Point" as const, coordinates: [pin.lon, pin.lat] } })),
    });
  }, [ready, myPins]);

  // Holding a finger still on the map (or a right-click): onHold, to drop a pin there. The hold
  // buzzes once it's long enough, and the pin's sheet opens when the finger lifts: opened under a
  // finger that's still down, Android would take the press as selecting text in it.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const box = map.getCanvasContainer();
    let timer = 0;
    let start: { x: number; y: number } | null = null;
    let held: { lat: number; lon: number } | null = null;
    let touching = false;
    const cancel = () => {
      window.clearTimeout(timer);
      start = null;
      held = null;
    };
    const at = (touch: Touch) => {
      const r = box.getBoundingClientRect();
      return { x: touch.clientX - r.left, y: touch.clientY - r.top };
    };
    const down = (event: TouchEvent) => {
      cancel();
      touching = true;
      if (event.touches.length !== 1 || !propsRef.current.onHold) return;
      start = at(event.touches[0]!);
      timer = window.setTimeout(() => {
        if (!start) return;
        const spot = map.unproject([start.x, start.y]);
        held = { lat: spot.lat, lon: spot.lng };
        void import("@/lib/haptic").then((h) => h.haptic("press")).catch(() => undefined);
      }, 550);
    };
    const move = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1) return cancel();
      const p = at(event.touches[0]!);
      if (Math.hypot(p.x - start.x, p.y - start.y) > 10) cancel();
    };
    const up = (event: TouchEvent) => {
      touching = event.touches.length > 0;
      const spot = held;
      cancel();
      if (!spot) return;
      // The lift after a hold isn't a tap on the map (or on whatever opens under it).
      if (event.cancelable) event.preventDefault();
      propsRef.current.onHold?.(spot.lat, spot.lon);
    };
    const lift = () => {
      touching = false;
      cancel();
    };
    const menu = (event: MapMouseEvent) => {
      event.preventDefault();
      // Android's own long-press menu while a finger's down: the touch handles it.
      if (touching || !propsRef.current.onHold) return;
      propsRef.current.onHold(event.lngLat.lat, event.lngLat.lng);
    };
    const noMenu = (event: Event) => event.preventDefault();
    box.addEventListener("touchstart", down, { passive: true });
    box.addEventListener("touchmove", move, { passive: true });
    box.addEventListener("touchend", up, { passive: false });
    box.addEventListener("touchcancel", lift);
    box.addEventListener("contextmenu", noMenu);
    map.on("movestart", cancel);
    map.on("contextmenu", menu);
    return () => {
      cancel();
      box.removeEventListener("touchstart", down);
      box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", up);
      box.removeEventListener("touchcancel", lift);
      box.removeEventListener("contextmenu", noMenu);
      map.off("movestart", cancel);
      map.off("contextmenu", menu);
    };
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let dead = false;
    void Promise.all(
      photoPins.map(async (pin) => {
        const imageId = `ph-${pin.id}`;
        const key = `${pin.friendId ?? ""}:${pin.thumb.length}:${pin.thumb.slice(20, 60)}`;
        if (photoKeys.current.get(pin.id) !== key) {
          const image = await roundPhoto(pin.thumb, pin.friendId ? "#e2b15a" : "#1c1915");
          if (dead) return null;
          if (map.hasImage(imageId)) map.updateImage(imageId, image);
          else map.addImage(imageId, image, { pixelRatio: 2 });
          photoKeys.current.set(pin.id, key);
        }
        return {
          type: "Feature" as const,
          properties: { id: pin.id, poiId: pin.poiId, friendId: pin.friendId ?? "", icon: imageId },
          geometry: { type: "Point" as const, coordinates: [pin.lon, pin.lat] as [number, number] },
        };
      }),
    ).then((features) => {
      if (dead) return;
      const readyFeatures = features.filter((feature) => feature !== null);
      (map.getSource("photo-pins") as GeoJSONSource).setData({ type: "FeatureCollection", features: readyFeatures });
    });
    return () => {
      dead = true;
    };
  }, [photoPins, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !map.hasImage("you-marker")) return;
    map.updateImage("you-marker", youMarkerImage(markerIcon, markerColor));
  }, [markerColor, markerIcon, ready]);

  useEffect(() => {
    const map = mapRef.current;
    // Driving follows the tracking dot (it moves with every fix); otherwise your last located spot.
    const here = followZoom != null ? (dot ?? you) : you;
    if (!ready || !map || !here || (selected && followZoom == null)) return;
    const key = `${here.lat.toFixed(3)},${here.lon.toFixed(3)}`;
    if (prevYou.current === key && followZoom == null) return;
    prevYou.current = key;
    const go = () =>
      map.easeTo({
        center: [here.lon, here.lat],
        zoom: followZoom ?? Math.max(map.getZoom(), 8),
        ...(followZoom != null ? { bearing: bearingRef.current ?? 0, padding: padRef.current ?? NO_PAD } : {}),
        duration: duration(),
      });
    if (followZoom == null) {
      prevFollow.current = undefined;
      go();
      return;
    }
    // Driving: after the first move, the dot's glide keeps the camera on you.
    if (prevFollow.current === followZoom) return;
    prevFollow.current = followZoom;
    // Entering the driving view resizes the map (the menu goes away): move once that's done.
    map.resize();
    const timer = window.setTimeout(() => {
      map.resize();
      go();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [followZoom, ready, selected, you, dot]);

  // Out of Drive mode (or heading-up turned off): north back up, and the whole map in use again.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const pad = map.getPadding();
    const padded = followZoom == null && !!(pad.top || pad.left || pad.right || pad.bottom);
    const turned = (followZoom == null || followBearing == null) && Math.abs(map.getBearing()) > 0.5;
    if (padded || turned) map.easeTo({ ...(turned ? { bearing: 0 } : {}), ...(padded ? { padding: NO_PAD } : {}), duration: duration() });
  }, [followZoom, followBearing, ready]);

  // The dashboard changed size (phone turned, a row came or went): keep you in the free part.
  const padKey = followPadding ? `${followPadding.top},${followPadding.left},${followPadding.right},${followPadding.bottom}` : "";
  useEffect(() => {
    const map = mapRef.current;
    const at = dotShown.current;
    if (!ready || !map || followRef.current == null || selectedRef.current || !at) return;
    map.easeTo({ center: at, padding: padRef.current ?? NO_PAD, duration: duration() });
  }, [padKey, ready]);

  return (
    <div className="relative h-full w-full">
      <div ref={host} className="h-full w-full" />
      {ready && mapRef.current ? <MapBaseLayers map={mapRef.current} /> : null}
      {ready && mapRef.current ? <MapOverlays map={mapRef.current} /> : null}
      {huntMode && ready && mapRef.current ? <HuntCompass map={mapRef.current} /> : null}
      <p className="pointer-events-none absolute right-1.5 bottom-0.5 z-[1] text-[8px] leading-none text-faint/70 select-none">
        © OpenStreetMap · OpenFreeMap{baseCredit ? ` · ${baseCredit}` : ""}
        {overlayCredits.map((c) => ` · ${c}`).join("")}
      </p>
    </div>
  );
}

/** Satellite or terrain under the map (map-layers.ts), kept in step with the Layers picker. */
function MapBaseLayers({ map }: { map: MlMap }) {
  const base = useMapBase((s) => s.base);
  const three = useMapBase((s) => s.three);
  useEffect(() => {
    const apply = () => applyMapBase(map, base, three, currentTheme() === "light");
    apply();
    // A style that's still settling (fonts, a theme swap): once it has.
    map.once("idle", apply);
    return () => {
      map.off("idle", apply);
    };
  }, [map, base, three]);
  return null;
}

/**
 * What's on top of the map (map-layers.ts): weather radar (fresh every 5 minutes, and a loop of the
 * last 50 to play), fires and smoke (hazards.ts, every 15 minutes while they're on). A tapped fire
 * opens a little card: its name, size, how contained, when it started.
 */
function MapOverlays({ map }: { map: MlMap }) {
  const radar = useMapBase((s) => s.radar);
  const fires = useMapBase((s) => s.fires);
  const smoke = useMapBase((s) => s.smoke);
  const playing = useRadarLoop((s) => s.playing);
  const frame = useRadarLoop((s) => s.frame);
  const [bucket, setBucket] = useState(() => radarBucket());
  const [hazards, setHazards] = useState<HazardData | null>(null);
  // The radar's 5 minutes moving on.
  useEffect(() => {
    if (!radar) return;
    const t = window.setInterval(() => setBucket(radarBucket()), 60_000);
    return () => window.clearInterval(t);
  }, [radar]);
  // Playing: a frame every 0.7 s, a pause on "now", three times round.
  useEffect(() => {
    if (!radar || !playing) return;
    let laps = 0;
    const t = window.setInterval(() => {
      const { frame: at, set } = useRadarLoop.getState();
      const last = RADAR_FRAMES.length - 1;
      if (at === last) {
        if (++laps >= 3) return set({ playing: false });
        set({ frame: 0 });
      } else set({ frame: at + 1 });
    }, 700);
    return () => window.clearInterval(t);
  }, [radar, playing]);
  useEffect(() => {
    if (!radar) useRadarLoop.getState().set({ playing: false, frame: RADAR_FRAMES.length - 1 });
  }, [radar]);
  // Fires and smoke: fetched while either's on.
  useEffect(() => {
    if (!fires && !smoke) return;
    let live = true;
    const load = () =>
      void import("@/lib/hazards")
        .then(({ hazardMap }) => hazardMap())
        .then((d) => live && setHazards(d))
        .catch(() => undefined);
    load();
    const t = window.setInterval(load, 15 * 60_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [fires, smoke]);
  useEffect(() => {
    const apply = () => {
      applyRadar(map, radar, frame, bucket);
      applyHazards(map, fires, smoke, hazards);
    };
    apply();
    map.once("idle", apply);
    return () => {
      map.off("idle", apply);
    };
  }, [map, radar, frame, bucket, fires, smoke, hazards]);
  // A fire tapped: a card where it is.
  useEffect(() => {
    if (!fires) return;
    let popup: import("maplibre-gl").Popup | null = null;
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const onTap = async (event: MapMouseEvent) => {
      const layers = ["atlas-fire-dot", "atlas-fire-area"].filter((l) => map.getLayer(l));
      const hit = layers.length ? map.queryRenderedFeatures(event.point, { layers })[0] : undefined;
      if (!hit) return;
      const p = hit.properties as Record<string, unknown>;
      const acres = typeof p.acres === "number" ? `${Math.round(p.acres).toLocaleString()} acres` : null;
      const contained = typeof p.contained === "number" ? `${Math.round(p.contained)}% contained` : null;
      const found = typeof p.found === "number" ? `Started ${new Date(p.found).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : null;
      const kind = p.kind === "planned" ? "Planned burn" : hit.layer.id === "atlas-fire-area" ? "Fire area" : "Wildfire";
      popup?.remove();
      const { Popup } = await import("maplibre-gl");
      popup = new Popup({ closeButton: true, maxWidth: "240px", className: "atlas-fire-popup" })
        .setLngLat(event.lngLat)
        .setHTML(
          `<p style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;opacity:.6;margin:0">${esc(kind)}${p.state ? ` · ${esc(String(p.state))}` : ""}</p>` +
            `<p style="font-size:15px;font-weight:600;margin:2px 0 4px">${esc(String(p.name ?? "Fire"))}</p>` +
            `<p style="font-size:12px;margin:0;opacity:.8">${[acres, contained, found].filter(Boolean).map((t) => esc(t!)).join(" · ") || "No details yet"}</p>`,
        )
        .addTo(map);
    };
    const tap = (event: MapMouseEvent) => void onTap(event);
    map.on("click", tap);
    return () => {
      map.off("click", tap);
      popup?.remove();
    };
  }, [map, fires]);
  return null;
}

/** A naturalist glyph (public/hunt-glyphs) as a picture to draw, or null if there isn't one. */
function huntGlyphPic(name: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!GLYPH_NAMES.has(name)) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `/hunt-glyphs/${name}.webp`;
  });
}

/** A round badge with a glyph (or an emoji) on it, for a hunt supply place. */
function supplyBadge(pic: HTMLImageElement | null, glyph: string, ring: string): ImageData | null {
  const size = 72;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  ctx.fillStyle = "#fffaf0";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = ring;
  ctx.stroke();
  if (pic) {
    const inner = size * 0.7;
    ctx.drawImage(pic, (size - inner) / 2, (size - inner) / 2, inner, inner);
  } else {
    ctx.font = `${Math.round(size * 0.48)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(glyph, size / 2, size / 2 + 2);
  }
  return ctx.getImageData(0, 0, size, size);
}

/** A cryptid's footprint (a big bare foot, toes up), white on clear, for the map to tint (an SDF icon). */
function footprintImage(): ImageData | null {
  if (typeof document === "undefined") return null;
  const w = 48;
  const h = 72;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#ffffff";
  // The sole: wide at the ball, narrow at the arch, round at the heel.
  g.beginPath();
  g.moveTo(24, 22);
  g.bezierCurveTo(37, 21, 40, 32, 36, 42);
  g.bezierCurveTo(33, 50, 33, 56, 32, 61);
  g.bezierCurveTo(30, 69, 18, 69, 16, 61);
  g.bezierCurveTo(15, 55, 15, 50, 12, 43);
  g.bezierCurveTo(8, 33, 11, 22, 24, 22);
  g.fill();
  // Five toes, big to small.
  for (const [x, y, r] of [
    [13, 15, 5.2],
    [21.5, 11, 4.4],
    [29, 11.5, 3.9],
    [35, 14.5, 3.4],
    [39.5, 19.5, 2.9],
  ] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return g.getImageData(0, 0, w, h);
}

/** The beam from your marker: a soft wedge pointing up (rotated to the phone's heading on the map). */
function beamImage(): ImageData {
  const w = 120;
  const h = 130;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(w / 2, h, 4, w / 2, h, h);
  g.addColorStop(0, "rgba(226, 177, 90, 0.75)");
  g.addColorStop(1, "rgba(226, 177, 90, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(w / 2, h);
  // About 50° wide.
  ctx.arc(w / 2, h, h, -Math.PI / 2 - 0.44, -Math.PI / 2 + 0.44);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, w, h);
}

/**
 * The hunt's compass: north, east, south and west as the map shows them (it turns when the map does),
 * which way the phone is pointing, and a tap to put north back up.
 */
function HuntCompass({ map }: { map: MlMap }) {
  const [bearing, setBearing] = useState(() => map.getBearing());
  const heading = useHeading(true);
  useEffect(() => {
    const on = () => setBearing(map.getBearing());
    map.on("rotate", on);
    return () => void map.off("rotate", on);
  }, [map]);
  const facing = heading != null ? cardinal(heading) : null;
  const [fixing, setFixing] = useState(false);
  return (
    <div className="absolute top-[calc(env(safe-area-inset-top)+0.75rem)] left-3 z-[2] flex flex-col items-center gap-1">
    <button
      type="button"
      onClick={() => {
        void askForCompass();
        map.easeTo({ bearing: 0, duration: 400 });
      }}
      aria-label={`Compass${facing ? `: facing ${facing}, ${Math.round(heading!)} degrees` : ""}. Tap for north up`}
      className="flex flex-col items-center gap-1"
    >
      <span className="relative block size-16 rounded-full border border-line bg-surface/90 shadow-lg backdrop-blur">
        <span className="absolute inset-0" style={{ transform: `rotate(${-bearing}deg)` }}>
          {(["N", "E", "S", "W"] as const).map((d, i) => (
            <span
              key={d}
              className={"absolute top-1/2 left-1/2 -mt-2 -ml-2 grid size-4 place-items-center text-[11px] font-bold " + (d === "N" ? "text-accent" : "text-muted")}
              style={{ transform: `rotate(${i * 90}deg) translateY(-22px) rotate(${-i * 90 + bearing}deg)` }}
            >
              {d}
            </span>
          ))}
          <span className="absolute top-1/2 left-1/2 -ml-[3px] h-5 w-[6px] -translate-y-full rounded-t-full bg-accent" style={{ clipPath: "polygon(50% 0, 100% 100%, 0 100%)" }} />
          <span className="absolute top-1/2 left-1/2 -ml-[3px] h-5 w-[6px] rounded-b-full bg-muted/60" style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }} />
        </span>
        {heading != null ? (
          // Where the phone points, on the dial.
          <span className="absolute inset-0" style={{ transform: `rotate(${heading - bearing}deg)` }}>
            <span className="absolute top-0.5 left-1/2 -ml-1 size-2 rounded-full bg-[#e2b15a] ring-2 ring-surface" />
          </span>
        ) : null}
      </span>
      {facing ? <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-semibold shadow">Facing {facing} · {Math.round(heading!)}°</span> : null}
    </button>
      {/* The beam pointing the wrong way: wave and walk a few steps to fix it. */}
      {facing ? (
        <button
          type="button"
          onClick={() => {
            void askForCompass();
            setFixing(true);
          }}
          className="rounded-full border border-line bg-surface/90 px-2.5 py-1 text-[11.5px] font-semibold text-accent shadow"
        >
          Wrong way?
        </button>
      ) : null}
      {fixing ? <HeadingFix onClose={() => setFixing(false)} /> : null}
    </div>
  );
}

/** A sealed envelope with a red wax seal, for geo-drops on the map. */
function envelopeImage() {
  const w = 56;
  const h = 44;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 4;
  g.shadowOffsetY = 1;
  g.fillStyle = "#f4e3c8";
  g.beginPath();
  g.roundRect(5, 6, w - 10, h - 12, 4);
  g.fill();
  g.shadowColor = "transparent";
  g.strokeStyle = "#8a6a43";
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.moveTo(6, 8);
  g.lineTo(w / 2, h / 2 + 2);
  g.lineTo(w - 6, 8);
  g.stroke();
  g.fillStyle = "#9b2f2f";
  g.beginPath();
  g.arc(w / 2, h / 2 + 2, 7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.25)";
  g.beginPath();
  g.arc(w / 2 - 2, h / 2, 2.5, 0, Math.PI * 2);
  g.fill();
  return g.getImageData(0, 0, w, h);
}
