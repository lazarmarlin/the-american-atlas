/** Your pets and station room on the phone (from the server), and the pet's boost for the camera and bad luck. */
import { create } from "zustand";
import type { Den } from "@/lib/pets";
import { setPetAlong } from "@/lib/hunt-kit";
import { petStrength } from "@/lib/station";

type DenState = { den: Den | null; set: (den: Den) => void };

export const useDen = create<DenState>((set, get) => ({
  den: null,
  set: (den) => {
    const pet = den.pets.find((p) => p.active) ?? null;
    setPetAlong(pet ? { species: pet.species, breed: pet.breed, strength: petStrength(pet, den.comfort) } : null);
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
