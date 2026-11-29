/** Cryptid camera photos: kept on the phone (IndexedDB), by specimen. */
import { useEffect, useState } from "react";
import { kvStore } from "@/lib/idb-kv";

export type HuntPhoto = {
  /** A JPEG data URL. */
  url: string;
  clear: boolean;
  /** The odds of a clear one you had: 1 in this. */
  odds: number;
  at: number;
};

const photos = kvStore("hunt-photos");
const photoListeners = new Set<() => void>();

export async function saveHuntPhoto(specimenId: string, photo: HuntPhoto) {
  await photos.put(specimenId, photo).catch(() => {});
  photoListeners.forEach((fn) => fn());
}

/** The photo taken for a specimen (null: none, e.g. caught before the camera). */
export function useHuntPhoto(specimenId: string | null): HuntPhoto | null {
  const [photo, setPhoto] = useState<HuntPhoto | null>(null);
  useEffect(() => {
    if (!specimenId) return;
    let live = true;
    const load = () =>
      void photos
        .get<HuntPhoto>(specimenId)
        .then((p) => {
          if (live) setPhoto(p ?? null);
        })
        .catch(() => {});
    load();
    photoListeners.add(load);
    return () => {
      live = false;
      photoListeners.delete(load);
    };
  }, [specimenId]);
  return photo;
}

/** "1 in 23". */
export function oddsText(odds: number) {
  return `1 in ${odds}`;
}

