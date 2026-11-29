/**
 * The Atlas Test build's Cryptid Hunt lab (this branch only, never main):
 * every creature unlocked in the field guide, and a practice trail always
 * by you, with whichever creature you pick (or each in turn). Lab catches
 * are saved as tests: the real app never shows or counts them.
 */
export const HUNT_LAB = true;

/** The practice spots, placed from where the lab first finds you: one to catch right away, one to walk to. */
export const LAB_SPOTS = [
  { id: "lab:trail", kind: "woods" as const, name: "Lab Trail", feet: 60, bearing: 45 },
  { id: "lab:lookout", kind: "high" as const, name: "Lab Lookout", feet: 1300, bearing: 200 },
];

/** Move the lab spots along once you're this far from where they were placed. */
export const LAB_REANCHOR_FEET = 0.4 * 5280;
