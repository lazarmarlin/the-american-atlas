/** Your pets and station room on the phone (from the server), and the pet's boost for the camera and bad luck. */
import { create } from "zustand";
import type { Den } from "@/lib/pets";
import { setPetAlong } from "@/lib/hunt-kit";
import { petStrength } from "@/lib/station";

type DenState = { den: Den | null; set: (den: Den) => void };

export const useDen = create<DenState>((set) => ({
  den: null,
  set: (den) => {
    const pet = den.pets.find((p) => p.active) ?? null;
    setPetAlong(pet ? { species: pet.species, strength: petStrength(pet, den.comfort) } : null);
    set({ den });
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
