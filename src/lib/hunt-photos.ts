/** Cryptid camera photos: kept on the phone (IndexedDB), by specimen. */
import { useEffect, useState } from "react";
import { kvStore } from "@/lib/idb-kv";

export type HuntPhoto = {
  /** A JPEG data URL. */
  url: string;
  clear: boolean;
  /** The odds of a clear one it had: 1 in this (kept, never shown). */
  odds: number;
  at: number;
  /** What the camera knew at the shutter (for the photo's hidden quality, filed on the server). */
  shot?: { clarity: number; framing: number; lens: boolean; tripod?: boolean };
  /** Sold (photo-market.ts): the picture's gone, this is the receipt. */
  sold?: { to: string; amount: number; at: number };
  /** Back from grading (kept here so the list can show it): the grade and the slab's label. */
  slab?: { grade: number; label: string } | null;
  /** Bought from a friend (not your catch). */
  bought?: { from: string; price: number; at: number; kind: string };
};

/** A photo's record, read once (no hook). */
export async function getHuntPhoto(specimenId: string): Promise<HuntPhoto | null> {
  return (await photos.get<HuntPhoto>(specimenId).catch(() => null)) ?? null;
}

const photos = kvStore("hunt-photos");
const photoListeners = new Set<() => void>();

export async function saveHuntPhoto(specimenId: string, photo: HuntPhoto) {
  await photos.put(specimenId, photo).catch(() => {});
  photoListeners.forEach((fn) => fn());
}

/** Sold: the picture goes (it's theirs now), the receipt stays. */
export async function markPhotoSold(specimenId: string, sold: { to: string; amount: number; at: number }) {
  const photo = await photos.get<HuntPhoto>(specimenId).catch(() => null);
  if (!photo) return;
  await saveHuntPhoto(specimenId, { ...photo, url: "", sold });
}

/** Keep (or clear) the slab's grade on the phone. */
export async function keepSlab(specimenId: string, slab: { grade: number; label: string } | null) {
  const photo = await photos.get<HuntPhoto>(specimenId).catch(() => null);
  if (!photo || (photo.slab?.label ?? null) === (slab?.label ?? null)) return;
  await saveHuntPhoto(specimenId, { ...photo, slab });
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


