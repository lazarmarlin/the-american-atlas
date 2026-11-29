/** Your Shelf (specimens and charms), from the server, kept for the session. */
import { useEffect, useState } from "react";
import { noteWorn } from "@/lib/hunt-charms";
import type { Shelf } from "@/lib/hunt";

let cache: Shelf | null = null;
const listeners = new Set<(s: Shelf) => void>();
export function keepShelf(next: Shelf) {
  cache = next;
  // What you're wearing, for the camera, trail cams, radar and builds.
  noteWorn(next.charms.filter((c) => c.worn && c.readyAt <= Date.now()).map((c) => c.kind));
  listeners.forEach((fn) => fn(next));
  return next;
}
export async function refreshShelf() {
  const { huntShelf } = await import("@/lib/hunt");
  return keepShelf(await huntShelf());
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

