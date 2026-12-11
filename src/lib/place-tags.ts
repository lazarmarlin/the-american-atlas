/**
 * Tags on places, so they're easy to find by what they are rather than what kind of listing they
 * are: dinosaurs, castles, haunted places, natural wonders, Route 66, World's Largest… Worked out
 * from each place's kind and name (the atlas has no tags of its own). Shown on a place's card and
 * in the Place finder board, which can search by them across a state or the whole country.
 *
 * A tag fits a place when its kind is in `whole` (every one of those), or its kind is in `kinds` and
 * its name matches `re`, or `test` says so. A countrywide search for a tag loads every kind in
 * `whole` and `kinds` (so those leave out the giant lists, the National Register and historic
 * markers, which a state search still covers).
 */
import { isWorldsLargest } from "@/lib/worlds-largest";
import { npsSite } from "@/lib/place-kinds";

export type PlaceTag = {
  id: string;
  label: string;
  emoji: string;
  /** Kinds where every place has the tag. */
  whole?: string[];
  /** Kinds where the name decides (with `re`). */
  kinds?: string[];
  re?: RegExp;
  test?: (p: { id?: string; name: string; category: string }) => boolean;
  /** Also checked in a state's National Register and historic markers (by name). */
  historic?: boolean;
};

export const PLACE_TAGS: PlaceTag[] = [
  { id: "largest", label: "World's Largest", emoji: "🏆", kinds: ["roadside", "museum", "landmark", "park", "amusement", "drivein", "diner"], test: (p) => isWorldsLargest(p) },
  { id: "giants", label: "Roadside giants", emoji: "🗿", kinds: ["roadside"], re: /\b(giant|big|huge|largest|colossal|jumbo|mega)\b/i },
  { id: "dinos", label: "Dinosaurs", emoji: "🦖", kinds: ["museum", "amusement", "roadside", "park", "landmark", "drive", "geo"], re: /dinosaur|\bdino\b|t-?rex|brontosaur|triceratops|stegosaur|jurassic|fossil/i, historic: true },
  { id: "castles", label: "Castles", emoji: "🏰", kinds: ["museum", "park", "fort", "landmark", "amusement", "garden"], re: /\bcastle\b|\bchateau\b|\bpalace\b/i, historic: true },
  { id: "haunted", label: "Haunted & ghostly", emoji: "👻", whole: ["ghost"], kinds: ["museum", "amusement", "landmark", "cemetery"], re: /haunt|ghost|spirit|spook|paranormal/i, historic: true },
  { id: "wonders", label: "Natural wonders", emoji: "🏜️", whole: ["cave", "geo", "hotspring"], kinds: ["landmark", "park", "waterfall", "drive"], re: /\barch(es)?\b|canyon|geyser|natural bridge|gorge|crater|dunes?\b|badlands|hoodoo|glacier/i },
  { id: "views", label: "Big views", emoji: "🏔️", whole: ["highpoint", "peak", "pass", "drive"], kinds: ["park", "landmark"], re: /overlook|lookout|vista|summit|scenic/i },
  { id: "water", label: "On the water", emoji: "🌊", whole: ["beach", "lake", "seashore", "lighthouse", "ferry", "waterfall"] },
  { id: "nps", label: "National Park Service", emoji: "🏞️", kinds: ["park", "battlefield", "seashore", "president", "fort", "landmark", "historic"], test: (p) => npsSite(p.name) || (p.category === "park" && /national park$/i.test(p.name)) },
  { id: "unesco", label: "World Heritage", emoji: "🌐", whole: ["unesco"] },
  { id: "route66", label: "Route 66", emoji: "🛣️", kinds: ["museum", "drive", "drivein", "diner", "roadside", "park", "landmark"], re: /route 66|\brt\.? ?66\b|mother road/i, historic: true },
  { id: "military", label: "Military history", emoji: "⚔️", whole: ["fort", "battlefield", "ship", "aviation"], kinds: ["museum", "park"], re: /\b(war|military|veterans?|battle|naval|army|navy|air force|marine corps)\b/i },
  { id: "presidents", label: "Presidents", emoji: "🇺🇸", whole: ["president"], kinds: ["museum", "park", "landmark"], re: /president|presidential|birthplace of/i, historic: true },
  { id: "native", label: "Native American heritage", emoji: "🪶", whole: ["reservation"], kinds: ["museum", "park", "landmark"], re: /\bpueblo|tribal|native american|\bindian (mounds?|museum|village|cultural)|\bmounds?\b|petroglyph|cliff dwelling/i, historic: true },
  { id: "trains", label: "Trains", emoji: "🚂", whole: ["railroad"], kinds: ["museum", "park", "amusement", "bridge"], re: /depot|railroad|railway|\btrain|locomotive|trolley/i },
  { id: "space", label: "Space & sky", emoji: "🚀", whole: ["space", "observatory"], kinds: ["museum", "aviation"], re: /\bspace\b|planetarium|rocket|nasa|astronaut|missile/i },
  { id: "kids", label: "Good for kids", emoji: "🧒", whole: ["zoo", "amusement"], kinds: ["museum", "park"], re: /children'?s|aquarium|science (center|museum)|discovery|\bkids?\b|playground|water ?park/i },
  { id: "music", label: "Music", emoji: "🎸", kinds: ["museum", "landmark", "park"], re: /\bmusic|\bjazz\b|\bblues\b|guitar|rock and roll|rock & roll|country music|\bopera\b|elvis|bluegrass/i, historic: true },
  { id: "halls", label: "Halls of fame", emoji: "🏅", kinds: ["museum", "aviation", "stadium"], re: /hall of fame/i, historic: true },
  { id: "cars", label: "Cars & racing", emoji: "🏎️", whole: ["drivein"], kinds: ["museum", "stadium"], re: /\bauto(mobile|motive)?\b|\bcars?\b|motor|racing|raceway|speedway|drag strip/i },
  { id: "food", label: "Food & drink", emoji: "🍽️", whole: ["diner", "brewery", "winery", "distillery"] },
  { id: "oldest", label: "Oldest & firsts", emoji: "📜", kinds: ["museum", "landmark", "diner", "college", "lighthouse", "bridge"], re: /\boldest\b|\bfirst\b/i, historic: true },
];

export const tagById = new Map(PLACE_TAGS.map((t) => [t.id, t]));
const HISTORIC = new Set(["register", "historic"]);

export function tagFits(tag: PlaceTag, p: { id?: string; name: string; category: string }): boolean {
  if (tag.whole?.includes(p.category)) return true;
  const inKinds = tag.kinds?.includes(p.category) || (tag.historic && HISTORIC.has(p.category));
  if (!inKinds) return false;
  if (tag.test && tag.test(p)) return true;
  return tag.re ? tag.re.test(p.name) : false;
}

/** A place's tags (World's Largest first). */
export function tagsFor(p: { id?: string; name: string; category: string }): PlaceTag[] {
  return PLACE_TAGS.filter((t) => tagFits(t, p));
}

/** The kinds of place a countrywide search for this tag loads. */
export function kindsForTag(tag: PlaceTag): string[] {
  return [...new Set([...(tag.whole ?? []), ...(tag.kinds ?? [])])];
}
