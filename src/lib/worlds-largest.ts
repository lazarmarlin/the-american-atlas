/**
 * "World's Largest": the roadside giants that claim it (a tag on the place, and a filter in the
 * Place finder board). Most say so in their name; a few famous ones don't, so they're listed here.
 */
const SAYS_SO = /\bworld['’]?s\s+(largest|biggest)\b/i;

/** Roadside giants known as the world's largest of their kind whose names don't say it (ids in the atlas). */
const KNOWN = new Set([
  // The fiberglass muskie at the Fresh Water Fishing Hall of Fame, Hayward.
  "p:roadside:WI:w984155141",
  // The Uniroyal Giant Tire, Allen Park.
  "p:roadside:MI:wiki:uniroyalgianttire",
]);

export function isWorldsLargest(place: { id?: string; name: string; category?: string }): boolean {
  if (SAYS_SO.test(place.name)) return true;
  if (place.category && place.category !== "roadside") return false;
  return place.id ? KNOWN.has(place.id) : false;
}

/** A place's tags, for showing beside its name. */
export function placeTags(place: { id?: string; name: string; category?: string }): string[] {
  return isWorldsLargest(place) ? ["World's Largest"] : [];
}
