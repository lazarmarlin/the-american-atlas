/** Your pets and station room on the phone (from the server), and the pet's boost for the camera and bad luck. */
import { create } from "zustand";
import type { Den } from "@/lib/pets";
import { setKnown, setPetAlong } from "@/lib/hunt-kit";
import { researchBoosts } from "@/lib/research";
import { pairExtras, petStrength } from "@/lib/station";

type DenState = { den: Den | null; set: (den: Den) => void };

export const useDen = create<DenState>((set, get) => ({
  den: null,
  set: (den) => {
    const pet = den.pets.find((p) => p.active) ?? null;
    // Pairs at home count too, with or without a pet along.
    setPetAlong({
      species: pet?.species ?? null,
      breed: pet?.breed,
      strength: pet ? petStrength(pet, den.comfort) : 0,
      extra: pairExtras(den.pets),
      // Research: the stronger of it and your pet, kind by kind.
      research: researchBoosts(den.research ?? [], den.researchKit ?? { tripod: false, nightWatch: false }),
    });
    setKnown(den.research ?? []);
    // Most changes send back the den without the room's goings-on (gifts, feathers): keep what we had.
    const was = get().den;
    set({ den: { ...den, gifts: den.gifts ?? was?.gifts, feathers: den.feathers ?? was?.feathers, peeked: den.peeked ?? was?.peeked } });
  },
}));

export async function loadDen() {
  try {
    const { myDen } = await import("@/lib/pets");
    useDen.getState().set(await myDen());
  } catch {
    /* an older server, or offline: no pet boost */
  }
  return useDen.getState().den;
}
