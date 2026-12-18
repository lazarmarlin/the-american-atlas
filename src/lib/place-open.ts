import { createContext, useContext } from "react";

/** A place from the atlas to show on the map (from a board: the Place finder). */
export type OpenablePlace = { id: string; name: string; category: string; state: string; lat: number | null; lon: number | null; points: number };

/**
 * What a board can do with the map (given by atlas-app around Boards): open a place on it, and which
 * places you've been to.
 */
export const PlaceOpenContext = createContext<{
  open: (place: OpenablePlace) => void;
  visited: ReadonlySet<string>;
  /** What you've been to, by kind and state (for "Not sure where to go?"). */
  history?: { states: ReadonlySet<string>; kinds: ReadonlyMap<string, number> };
} | null>(null);
export const usePlaceOpen = () => useContext(PlaceOpenContext);
