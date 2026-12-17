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

/** The lab's store visits: every plate, what it's called and what it hands out. */
export const LAB_STORES: { plate: string; name: string; kind: string }[] = [
  { plate: "visitors", name: "Visitor center", kind: "binoculars" },
  { plate: "tourist-information", name: "Tourist information", kind: "binoculars" },
  { plate: "observation-tower", name: "Observation tower", kind: "binoculars" },
  { plate: "bird-blind", name: "Bird blind", kind: "binoculars" },
  { plate: "rangers", name: "Ranger station", kind: "night-vision" },
  { plate: "airport", name: "Airport", kind: "night-vision" },
  { plate: "station", name: "Fire station", kind: "thermal" },
  { plate: "power-plant", name: "Power plant", kind: "thermal" },
  { plate: "substation", name: "Substation", kind: "thermal" },
  { plate: "outfitters", name: "Outfitters", kind: "trail-cam" },
  { plate: "hunting", name: "Hunting store", kind: "trail-cam" },
  { plate: "tackle", name: "Tackle shop", kind: "trail-cam" },
  { plate: "farm-feed", name: "Farm & feed", kind: "trail-cam" },
  { plate: "hardware", name: "Hardware store", kind: "plaster-kit" },
  { plate: "home-improvement", name: "Home improvement", kind: "plaster-kit" },
  { plate: "craft", name: "Craft store", kind: "plaster-kit" },
  { plate: "post-office", name: "Post office", kind: "newspaper" },
  { plate: "newsstand", name: "Newsstand", kind: "newspaper" },
  { plate: "antique", name: "Antique shop", kind: "newspaper" },
  { plate: "bakery", name: "Bakery", kind: "flour" },
  { plate: "seafood", name: "Seafood shop", kind: "fish" },
  { plate: "pier", name: "Pier", kind: "fish" },
  { plate: "fishing-spot", name: "Fishing spot", kind: "fish" },
  { plate: "grocery", name: "Grocery store", kind: "produce" },
  { plate: "produce-stand", name: "Produce stand", kind: "produce" },
  { plate: "farmers-market", name: "Farmers market", kind: "produce" },
  { plate: "market", name: "Market", kind: "produce" },
  { plate: "cafe", name: "Café", kind: "sugar" },
  { plate: "coffee", name: "Coffee shop", kind: "sugar" },
  { plate: "ice-cream", name: "Ice cream shop", kind: "sugar" },
  { plate: "candy", name: "Candy shop", kind: "sugar" },
  { plate: "chocolate", name: "Chocolate shop", kind: "sugar" },
  { plate: "donut", name: "Donut shop", kind: "sugar" },
  { plate: "dessert", name: "Dessert place", kind: "sugar" },
  { plate: "diner", name: "Diner", kind: "meat" },
  { plate: "fast-food", name: "Fast food", kind: "meat" },
  { plate: "deli", name: "Deli", kind: "meat" },
  { plate: "butcher", name: "Butcher", kind: "meat" },
];
/** A lab store visit takes this long (the real thing: 20 seconds). */
export const LAB_VISIT_SECONDS = 6;
