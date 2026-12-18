// Your card back, kept on the phone: it's only ever shown to you (packs, your Rumors, the market).
import { useSyncExternalStore } from "react";
import { backOf, type CardBack } from "@/lib/sightings/cards";

const KEY = "sightings-back";
const listeners = new Set<() => void>();
function read(): CardBack {
  try {
    return backOf(localStorage.getItem(KEY) ?? "classic").id;
  } catch {
    return "classic";
  }
}
export function chooseCardBack(id: CardBack) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private mode: just this visit */
  }
  for (const l of listeners) l();
}
export function useCardBack(): CardBack {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "classic",
  );
}
