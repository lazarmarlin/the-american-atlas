/** Your Shelf (specimens and charms), from the server, kept for the session and on the phone (for no signal). */
import { useEffect, useState } from "react";
import { noteWorn } from "@/lib/hunt-charms";
import type { Shelf } from "@/lib/hunt";

const KEY = "hunt-shelf-kept";
let cache: Shelf | null = (() => {
  try {
    return typeof localStorage === "undefined" ? null : (JSON.parse(localStorage.getItem(KEY) ?? "null") as Shelf | null);
  } catch {
    return null;
  }
})();
const listeners = new Set<(s: Shelf) => void>();
export function keepShelf(next: Shelf) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* not kept */
  }
  // What you're wearing, for the camera, trail cams, radar and builds.
  noteWorn(next.charms.filter((c) => c.worn && c.readyAt <= Date.now()).map((c) => c.kind));
  listeners.forEach((fn) => fn(next));
  return next;
}
/** The test app's lab shows its own jars too. */
let lab = false;
export function setShelfLab(on: boolean) {
  lab = on;
}
export const shelfLab = () => lab;
export async function refreshShelf() {
  const { huntShelf } = await import("@/lib/hunt");
  return keepShelf(await huntShelf({ data: { lab } }));
}
export function useShelf(): Shelf | null {
  const [shelf, setShelf] = useState<Shelf | null>(cache);
  useEffect(() => {
    listeners.add(setShelf);
    void refreshShelf().catch(() => {});
    return () => void listeners.delete(setShelf);
  }, []);
  return shelf;
}

