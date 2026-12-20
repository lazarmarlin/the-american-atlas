import { create } from "zustand";
import { cleanFx, SKY_FX_DEFAULT, type SkyFx } from "@/lib/sky-fx";
import { DEFAULT_REACTIONS, cleanReactionRow } from "@/lib/reaction-emoji";
import { DEFAULT_MARKER_COLOR, DEFAULT_MARKER_ICON, isMarkerColor, isMarkerIcon } from "@/lib/you-marker";

export const BORDER_COLORS = [
  { id: "#f3f0e6", label: "Cream" },
  { id: "#e23d2b", label: "Red" },
  { id: "#e2b15a", label: "Gold" },
  { id: "#3d7ab5", label: "Blue" },
  { id: "#9ed68a", label: "Green" },
  { id: "#c4a484", label: "Tan" },
];

/** Mist is the default wisp. The rest match the location marker, drawn faint on the map. */
export const GHOST_COLORS = [
  { id: "#d5e2ea", label: "Mist" },
  { id: "#3d8fd4", label: "Blue" },
  { id: "#e23d2b", label: "Red" },
  { id: "#e2b15a", label: "Gold" },
  { id: "#9ed68a", label: "Green" },
  { id: "#f3f0e6", label: "Cream" },
  { id: "#e58ab0", label: "Pink" },
  { id: "#e07a3d", label: "Orange" },
  { id: "#8b7ad6", label: "Purple" },
  { id: "#3dbebf", label: "Teal" },
];

function isGhostColor(value: unknown): value is string {
  return typeof value === "string" && GHOST_COLORS.some((color) => color.id === value.toLowerCase());
}

type Saved = {
  icons: boolean;
  stateBorder: string;
  countyColor: string;
  trackTravel: boolean;
  /** Share location with picked friends while tracking is off (no places added). This device only. */
  shareOnly: boolean;
  fastAdd: boolean;
  showParks: boolean;
  /** Shade states by how much of their cryptid bestiary you've caught. */
  showBestiary: boolean;
  /** The map's top-left card and filters tuck themselves away while you pan or zoom. */
  tuckOnMove: boolean;
  /** …and while a place's card is open. */
  tuckWithCard: boolean;
  /** Voice notes get a transcript under them, made on this phone (transcribe.ts). */
  voiceTranscripts: boolean;
  /** Chats show the real sky behind them (time of day, weather, moon). */
  livingSky: boolean;
  /** The Living sky's extras you've turned on (sky-share.ts). */
  skyFx: SkyFx[];
  showTowns: boolean;
  showReservations: boolean;
  /** Your own photo pins on the map. */
  showPhotos: boolean;
  /** Photos friends shared with you, as pins on the map. */
  showFriendPhotos: boolean;
  /** Zoomed in, moving the map into another state picks that state. Off until turned on. */
  followState: boolean;
  townColor: string;
  reservationColor: string;
  markerIcon: string;
  markerColor: string;
  ghostHours: number;
  ghostColor: string;
  /** Keep the fading trail on the account for 24 hours. Off until turned on. */
  keepGhost: boolean;
  /** Pictures taken in the app get the good-camera treatment (src/lib/photo-enhance.ts). */
  enhancePhotos: boolean;
  /** Your reaction row in chats (emoji, in order). */
  reactions: string[];
};

type Settings = Saved & {
  setIcons: (icons: boolean) => void;
  setStateBorder: (stateBorder: string) => void;
  setCountyColor: (countyColor: string) => void;
  setTrackTravel: (trackTravel: boolean) => void;
  setShareOnly: (shareOnly: boolean) => void;
  setFastAdd: (fastAdd: boolean) => void;
  setShowParks: (showParks: boolean) => void;
  setShowBestiary: (showBestiary: boolean) => void;
  setTuckOnMove: (tuckOnMove: boolean) => void;
  setTuckWithCard: (tuckWithCard: boolean) => void;
  setVoiceTranscripts: (voiceTranscripts: boolean) => void;
  setLivingSky: (livingSky: boolean) => void;
  setSkyFx: (fx: SkyFx, on: boolean) => void;
  setShowTowns: (showTowns: boolean) => void;
  setShowReservations: (showReservations: boolean) => void;
  setFollowState: (followState: boolean) => void;
  setShowPhotos: (showPhotos: boolean) => void;
  setShowFriendPhotos: (showFriendPhotos: boolean) => void;
  setTownColor: (townColor: string) => void;
  setReservationColor: (reservationColor: string) => void;
  setMarkerIcon: (markerIcon: string) => void;
  setMarkerColor: (markerColor: string) => void;
  setGhostHours: (ghostHours: number) => void;
  setGhostColor: (ghostColor: string) => void;
  setKeepGhost: (keepGhost: boolean) => void;
  setEnhancePhotos: (enhancePhotos: boolean) => void;
  setReactions: (reactions: string[]) => void;
  apply: (saved: Partial<Saved>) => void;
};

const KEY = "trak-settings";

/** Your sky switches go to your account too, so friends' chats can show what you turned on. */
let shareTimer = 0;
function shareSky() {
  if (typeof window === "undefined") return;
  window.clearTimeout(shareTimer);
  shareTimer = window.setTimeout(() => {
    const s = useSettings.getState();
    void import("@/lib/sky-share").then(({ saveSkyFx }) => saveSkyFx({ data: { opts: [...(s.livingSky ? (["sky"] as const) : []), ...s.skyFx] } })).catch(() => {});
  }, 800);
}
const DEFAULTS: Saved = {
  icons: true,
  stateBorder: "#f3f0e6",
  countyColor: "#e23d2b",
  trackTravel: false,
  shareOnly: false,
  fastAdd: false,
  showParks: true,
  showBestiary: false,
  tuckOnMove: false,
  tuckWithCard: false,
  voiceTranscripts: true,
  livingSky: true,
  skyFx: SKY_FX_DEFAULT,
  showTowns: true,
  showReservations: true,
  followState: false,
  showPhotos: true,
  showFriendPhotos: true,
  townColor: "#c4a484",
  reservationColor: "#3d7ab5",
  markerIcon: DEFAULT_MARKER_ICON,
  markerColor: DEFAULT_MARKER_COLOR,
  ghostHours: 6,
  ghostColor: "#d5e2ea",
  keepGhost: false,
  enhancePhotos: true,
  reactions: DEFAULT_REACTIONS,
};

function clampHours(value: unknown) {
  const hours = Math.round(Number(value));
  if (!Number.isFinite(hours)) return DEFAULTS.ghostHours;
  return Math.min(24, Math.max(1, hours));
}

function readSaved(): Saved {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<Saved>;
    return {
      icons: raw.icons !== false,
      stateBorder: typeof raw.stateBorder === "string" ? raw.stateBorder : DEFAULTS.stateBorder,
      countyColor: typeof raw.countyColor === "string" ? raw.countyColor : DEFAULTS.countyColor,
      trackTravel: raw.trackTravel === true,
      shareOnly: raw.shareOnly === true,
      fastAdd: raw.fastAdd === true,
      showParks: raw.showParks !== false,
      showBestiary: raw.showBestiary === true,
      tuckOnMove: raw.tuckOnMove === true,
      tuckWithCard: raw.tuckWithCard === true,
      voiceTranscripts: raw.voiceTranscripts !== false,
      livingSky: raw.livingSky !== false,
      skyFx: cleanFx(raw.skyFx)?.filter((f) => f !== "sky") ?? DEFAULTS.skyFx,
      showTowns: raw.showTowns !== false,
      showReservations: raw.showReservations !== false,
      followState: raw.followState === true,
      showPhotos: raw.showPhotos !== false,
      showFriendPhotos: raw.showFriendPhotos !== false,
      townColor: typeof raw.townColor === "string" ? raw.townColor : DEFAULTS.townColor,
      reservationColor: typeof raw.reservationColor === "string" ? raw.reservationColor : DEFAULTS.reservationColor,
      markerIcon: isMarkerIcon(raw.markerIcon) ? raw.markerIcon : DEFAULTS.markerIcon,
      markerColor: isMarkerColor(raw.markerColor) ? raw.markerColor.toLowerCase() : DEFAULTS.markerColor,
      ghostHours: clampHours(raw.ghostHours),
      ghostColor: isGhostColor(raw.ghostColor) ? raw.ghostColor.toLowerCase() : DEFAULTS.ghostColor,
      keepGhost: raw.keepGhost === true,
      enhancePhotos: raw.enhancePhotos !== false,
      reactions: cleanReactionRow(raw.reactions),
    };
  } catch {
    return DEFAULTS;
  }
}

function write(partial: Partial<Saved>) {
  localStorage.setItem(KEY, JSON.stringify({ ...readSaved(), ...partial }));
}

const OWNER_KEY = "atlas.settings-owner";

/** The account whose choices are in this device's settings (null before accounts kept them). */
export function settingsOwner() {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

export function setSettingsOwner(userId: string) {
  try {
    localStorage.setItem(OWNER_KEY, userId);
  } catch {
    /* storage blocked */
  }
}

/** Account-kept choices back to their defaults. Tracking and the location marker are left alone. */
export function resetAccountChoices() {
  const { trackTravel: _track, shareOnly: _share, markerIcon: _icon, markerColor: _color, ...rest } = DEFAULTS;
  useSettings.getState().apply(rest);
}

export const useSettings = create<Settings>((set, get) => ({
  ...readSaved(),
  setIcons: (icons) => {
    write({ icons });
    set({ icons });
  },
  setStateBorder: (stateBorder) => {
    write({ stateBorder });
    set({ stateBorder });
  },
  setCountyColor: (countyColor) => {
    write({ countyColor });
    set({ countyColor });
  },
  setTrackTravel: (trackTravel) => {
    write({ trackTravel });
    set({ trackTravel });
  },
  setShareOnly: (shareOnly) => {
    write({ shareOnly });
    set({ shareOnly });
  },
  setFastAdd: (fastAdd) => {
    write({ fastAdd });
    set({ fastAdd });
  },
  setShowParks: (showParks) => {
    write({ showParks });
    set({ showParks });
  },
  setTuckOnMove: (tuckOnMove) => {
    write({ tuckOnMove });
    set({ tuckOnMove });
  },
  setLivingSky: (livingSky) => {
    write({ livingSky });
    set({ livingSky });
    shareSky();
  },
  setSkyFx: (fx, on) => {
    const skyFx = on ? [...new Set([...get().skyFx, fx])] : get().skyFx.filter((f) => f !== fx);
    write({ skyFx });
    set({ skyFx });
    shareSky();
  },
  setVoiceTranscripts: (voiceTranscripts) => {
    write({ voiceTranscripts });
    set({ voiceTranscripts });
  },
  setTuckWithCard: (tuckWithCard) => {
    write({ tuckWithCard });
    set({ tuckWithCard });
  },
  setShowBestiary: (showBestiary) => {
    write({ showBestiary });
    set({ showBestiary });
  },
  setShowTowns: (showTowns) => {
    write({ showTowns });
    set({ showTowns });
  },
  setShowReservations: (showReservations) => {
    write({ showReservations });
    set({ showReservations });
  },
  setFollowState: (followState) => {
    write({ followState });
    set({ followState });
  },
  setShowPhotos: (showPhotos) => {
    write({ showPhotos });
    set({ showPhotos });
  },
  setShowFriendPhotos: (showFriendPhotos) => {
    write({ showFriendPhotos });
    set({ showFriendPhotos });
  },
  setTownColor: (townColor) => {
    write({ townColor });
    set({ townColor });
  },
  setReservationColor: (reservationColor) => {
    write({ reservationColor });
    set({ reservationColor });
  },
  setMarkerIcon: (markerIcon) => {
    write({ markerIcon });
    set({ markerIcon });
  },
  setMarkerColor: (markerColor) => {
    write({ markerColor });
    set({ markerColor });
  },
  setGhostHours: (ghostHours) => {
    const hours = clampHours(ghostHours);
    write({ ghostHours: hours });
    set({ ghostHours: hours });
  },
  setGhostColor: (ghostColor) => {
    const color = isGhostColor(ghostColor) ? ghostColor.toLowerCase() : DEFAULTS.ghostColor;
    write({ ghostColor: color });
    set({ ghostColor: color });
  },
  setKeepGhost: (keepGhost) => {
    write({ keepGhost });
    set({ keepGhost });
  },
  setEnhancePhotos: (enhancePhotos) => {
    write({ enhancePhotos });
    set({ enhancePhotos });
  },
  setReactions: (reactions) => {
    const row = cleanReactionRow(reactions);
    write({ reactions: row });
    set({ reactions: row });
  },
  apply: (saved) => {
    const next: Partial<Saved> = {};
    if (typeof saved.icons === "boolean") next.icons = saved.icons;
    if (typeof saved.fastAdd === "boolean") next.fastAdd = saved.fastAdd;
    if (typeof saved.showParks === "boolean") next.showParks = saved.showParks;
    if (typeof saved.showBestiary === "boolean") next.showBestiary = saved.showBestiary;
    if (typeof saved.tuckOnMove === "boolean") next.tuckOnMove = saved.tuckOnMove;
    if (typeof saved.tuckWithCard === "boolean") next.tuckWithCard = saved.tuckWithCard;
    if (typeof saved.voiceTranscripts === "boolean") next.voiceTranscripts = saved.voiceTranscripts;
    if (typeof saved.livingSky === "boolean") next.livingSky = saved.livingSky;
    if (typeof saved.showTowns === "boolean") next.showTowns = saved.showTowns;
    if (typeof saved.showReservations === "boolean") next.showReservations = saved.showReservations;
    if (typeof saved.showPhotos === "boolean") next.showPhotos = saved.showPhotos;
    if (typeof saved.showFriendPhotos === "boolean") next.showFriendPhotos = saved.showFriendPhotos;
    if (typeof saved.followState === "boolean") next.followState = saved.followState;
    if (typeof saved.keepGhost === "boolean") next.keepGhost = saved.keepGhost;
    if (typeof saved.enhancePhotos === "boolean") next.enhancePhotos = saved.enhancePhotos;
    if (typeof saved.stateBorder === "string") next.stateBorder = saved.stateBorder;
    if (typeof saved.countyColor === "string") next.countyColor = saved.countyColor;
    if (typeof saved.townColor === "string") next.townColor = saved.townColor;
    if (typeof saved.reservationColor === "string") next.reservationColor = saved.reservationColor;
    if (typeof saved.ghostColor === "string" && isGhostColor(saved.ghostColor)) next.ghostColor = saved.ghostColor.toLowerCase();
    if (saved.ghostHours != null) next.ghostHours = clampHours(saved.ghostHours);
    if (Array.isArray(saved.reactions)) next.reactions = cleanReactionRow(saved.reactions);
    if (!Object.keys(next).length) return;
    write(next);
    set(next);
  },
}));
