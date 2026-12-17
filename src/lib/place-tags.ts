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
  /** Stricter name match for those (there are a lot of them), instead of `re`. */
  historicRe?: RegExp;
};

// Most specific first (a place's card shows them all; a finder row shows the first two).
export const PLACE_TAGS: PlaceTag[] = [
  // Roadside and offbeat
  { id: "largest", label: "World's Largest", emoji: "🏆", kinds: ["roadside", "museum", "landmark", "park", "amusement", "drivein", "diner"], test: (p) => isWorldsLargest(p) },
  { id: "giants", label: "Roadside giants", emoji: "🗿", kinds: ["roadside"], re: /\b(giant|big|huge|largest|colossal|jumbo|mega|tallest)\b|\bstatue\b/i },
  { id: "cryptids", label: "Cryptids & legends", emoji: "🦶", kinds: ["roadside", "museum", "landmark", "park", "lake", "amusement"], re: /bigfoot|sasquatch|mothman|jackalope|\bmonsters?\b|cryptid|yeti|skunk ape|nessie|loch ness|chupacabra|jersey devil|flatwoods|wendigo|lizard man|goatman/i, historic: true },
  { id: "ufos", label: "UFOs & aliens", emoji: "👽", kinds: ["roadside", "museum", "landmark", "park", "drive", "diner"], re: /\bufos?\b|(?<!enemy )\baliens?\b(?! detention)|flying saucer|area 51|extraterrestrial|spaceship|martian/i, historic: true },
  { id: "dinos", label: "Dinosaurs & fossils", emoji: "🦖", kinds: ["museum", "amusement", "roadside", "park", "landmark", "drive", "geo"], re: /dinosaur|\bdino\b|t-?rex|brontosaur|triceratops|stegosaur|jurassic|fossil|mammoth|mastodon|paleo/i, historic: true },
  { id: "abandoned", label: "Abandoned & lost", emoji: "🏚️", whole: ["ghost", "ruins", "lost", "derelict"], kinds: ["historic", "register", "roadside", "park", "railtrail"], re: /abandoned|\bruins?\b|ghost town|deserted|derelict/i, historic: true },
  { id: "haunted", label: "Haunted & ghostly", emoji: "👻", kinds: ["museum", "amusement", "landmark", "cemetery"], re: /haunt|(?<!holy )\bghosts?\b(?! (bike|ranch|tree|river))|spook|paranormal|witch (house|trial|museum)|witches|witchcraft|lizzie borden/i, test: (p) => /haunt|(?<!holy )\bghosts?\b(?! (bike|ranch|tree|river))|spook|paranormal|witch (house|trial|museum)|witches|witchcraft|lizzie borden/i.test(p.name) && !/ghost bike/i.test(p.name), historic: true },
  { id: "oddities", label: "Roadside oddities", emoji: "🤪", whole: ["roadside"], kinds: ["museum"], re: /\bodd|weird|curios|oddit|mystery spot|wax museum|believe it or not|kitsch|toy museum|doll museum|museum of (bad|failure|jurassic)/i },
  { id: "route66", label: "Route 66", emoji: "🛣️", kinds: ["museum", "drive", "drivein", "diner", "roadside", "park", "landmark"], re: /route 66|\brt\.? ?66\b|mother road/i, historic: true },
  { id: "castles", label: "Castles", emoji: "🏰", kinds: ["museum", "park", "fort", "landmark", "amusement", "garden", "roadside", "winery"], re: /\bcastle\b|\bchateau\b|\bpalace\b/i, historic: true },
  // Nature
  { id: "wonders", label: "Natural wonders", emoji: "🏜️", whole: ["cave", "geo", "hotspring", "landmark"], kinds: ["park", "waterfall", "drive"], re: /\barch(es)?\b|canyon|geyser|natural bridge|gorge|crater|dunes?\b|badlands|hoodoo|glacier|cavern|petrified|sinkhole|\brock\b/i },
  { id: "volcanoes", label: "Volcanoes", emoji: "🌋", kinds: ["landmark", "park", "peak", "geo", "drive"], re: /volcan|\bcone\b|crater|caldera|lava|cinder|obsidian|shastina|mount (st\.? helens|rainier|shasta|hood|baker|adams|lassen|griggs|katmai|redoubt|spurr|cleveland|adagak)/i },
  { id: "views", label: "Big views", emoji: "🏔️", whole: ["highpoint", "peak", "pass", "drive"], kinds: ["park", "landmark", "roadside"], re: /overlook|lookout|vista|summit|scenic|\bmount\b|\bmountain\b|\bpeak\b|bluff|ridge|point\b/i },
  { id: "water", label: "On the water", emoji: "🌊", whole: ["beach", "lake", "seashore", "lighthouse", "ferry", "waterfall"], kinds: ["park", "landmark", "refuge", "hotspring"], re: /\blake\b|river|\bbeach\b|\bbay\b|island|marine|reservoir|\bfalls\b|springs?\b|harbor|shore|lagoon|creek|pond/i },
  { id: "parks", label: "Parks & outdoors", emoji: "🌲", whole: ["park", "forest", "refuge", "seashore"], kinds: ["landmark"], re: /recreation area|preserve|wilderness|natural area/i },
  { id: "wildlife", label: "Wildlife", emoji: "🦌", whole: ["zoo", "refuge"], kinds: ["park", "museum", "landmark"], re: /wildlife|aquarium|nature preserve|\bbirds?\b|raptor|audubon|sanctuary|\bwol(f|ves)\b|\bbison\b|\belk\b|\beagles?\b|marsh|wetland|safari|\bbears?\b|butterfl/i },
  { id: "gardens", label: "Gardens", emoji: "🌷", whole: ["garden"], kinds: ["park", "museum", "historic", "register"], re: /\bgardens?\b(?! (city|grove|state|district))|arboretum|botanic|conservatory|greenhouse|\brose garden|tulip/i },
  { id: "snow", label: "Ski & snow", emoji: "⛷️", whole: ["ski"], kinds: ["park", "peak"], re: /\bski\b|snow|sled|winter/i },
  // History
  { id: "nps", label: "National Park Service", emoji: "🏞️", kinds: ["park", "battlefield", "seashore", "president", "fort", "landmark", "historic", "museum"], test: (p) => npsSite(p.name) || (p.category === "park" && /national park$/i.test(p.name)) },
  { id: "unesco", label: "World Heritage", emoji: "🌐", whole: ["unesco"] },
  { id: "civilwar", label: "Civil War", emoji: "🎖️", kinds: ["battlefield", "fort", "museum", "park", "cemetery", "historic", "register"], re: /civil war|confedera|union (army|soldiers?|troops|occupation|camp|regiment|forces|navy|cemetery)|gettysburg|antietam|shiloh|vicksburg|appomattox|regiment|\binfantry\b|cavalry|artillery|\bbattery\b|\b\d+(st|nd|rd|th|d) (pa|ny|oh|in|va|ma|me|nj|vt|nh|ct|ri|de|md|wi|mi|il|mn|ga|nc|sc|al|ms|la|tx|tn|ky|ar|mo|wv)\b/i },
  { id: "military", label: "Military history", emoji: "⚔️", whole: ["fort", "battlefield", "ship"], kinds: ["museum", "park", "aviation", "historic", "register", "cemetery"], re: /\b(war|military|veterans?|battle|naval|army|navy|air force|marine corps|armory|arsenal|battleship|submarine|regiment|infantry|cavalry|artillery|revolutionary)\b/i },
  { id: "presidents", label: "Presidents", emoji: "🇺🇸", whole: ["president"], kinds: ["museum", "park", "landmark"], re: /president|presidential|lincoln (home|museum|memorial|birthplace|boyhood|library|tomb)|washington'?s (home|birthplace|headquarters)|jefferson memorial|roosevelt|kennedy (library|museum|memorial|birthplace|center)|eisenhower|truman|reagan|monticello|mount vernon/i, historic: true, historicRe: /^(?!.*(unit citation|confederate president|president of the|bank president|college president)).*(\bpresident\b|presidential (library|home|museum))/i },
  { id: "native", label: "Native American heritage", emoji: "🪶", whole: ["reservation"], kinds: ["museum", "park", "landmark", "drive"], re: /\bpueblos?\b|tribal|native american|\bindian (mounds?|museum|village|cultural|heritage|school)|\bmounds?\b|petroglyph|pictograph|cliff dwelling|trail of tears|\bnation\b|\b(cherokee|navajo|hopi|apache|lakota|sioux|ojibwe|chippewa|seminole|choctaw|chickasaw|osage|comanche|cheyenne|shoshone|nez perce|iroquois|seneca|mohawk|ho-chunk|menominee|zuni|anasazi|ancestral puebloan)\b|aztec ruins|\bkivas?\b/i, historic: true },
  { id: "oldwest", label: "Old West & pioneers", emoji: "🤠", kinds: ["museum", "park", "drive", "landmark", "ghost", "historic", "register"], re: /cowboy|\bwestern\b|frontier|pioneer|wagon|rodeo|old west|stagecoach|pony express|outlaw|saloon|homestead|oregon trail|santa fe trail|chisholm|mormon trail|california trail|cattle|\branch(es)?\b|gold rush|wild west/i },
  { id: "homes", label: "Historic homes", emoji: "🏠", kinds: ["museum", "park", "president", "historic", "register"], re: /mansion|\bhouse\b|\bhome\b|homestead|\bcabin\b|birthplace|manor|\bestate\b|plantation|\bvilla\b|cottage/i, test: (p) => /mansion|\bhouse\b|\bhome\b|homestead|\bcabin\b|birthplace|manor|\bestate\b|plantation|\bvilla\b|cottage/i.test(p.name) && !/funeral|nursing|meeting ?house|court ?house|school ?house|state ?house|opera house|light ?house|block ?house|ware ?house|bath ?house|custom ?house|round ?house|power ?house|pump ?house|store ?house|gate ?house|engine house|town house|ice house|mill house|home (guard|front|run)/i.test(p.name) },
  { id: "history", label: "Local history", emoji: "🏘️", kinds: ["museum", "park", "historic", "register"], re: /historical society|history (museum|center)|county museum|regional museum|heritage|historic (district|site|village)|old town|main street|courthouse|\bjail\b|depot|village|pioneer|area museum|public museum|blacksmith|school ?house|one-room|general store|post office|fire (museum|station|house)|firefighter|police museum|cobbler|log cabin/i },
  { id: "churches", label: "Churches & missions", emoji: "⛪", kinds: ["museum", "park", "landmark", "historic", "register"], re: /church|cathedral|\bmission\b|chapel|temple|shrine|abbey|synagogue|basilica|monastery|meeting ?house|convent/i },
  { id: "cultures", label: "Cultures & heritage", emoji: "🌍", kinds: ["museum", "park", "historic", "register"], re: /\b(swedish|norwegian|german|czech|polish|irish|italian|danish|finnish|dutch|mexican|hispanic|latino|chinese|japanese|jewish|ukrainian|basque|cajun|creole|amish|mennonite|shaker|scandinavian|greek|portuguese|armenian|lithuanian|slovak|filipino|hawaiian|korean|vietnamese|cuban|puerto rican|arab|swiss|welsh|scottish|cornish)\b|african american|black history|civil rights|holocaust|immigra|underground railroad/i, test: (p) => !/\b(rifles|regiment|brigade|elm|germantown)\b|korean war|vietnam war|scottish rite|mexican (war|gulf)/i.test(p.name) && /\b(swedish|norwegian|german|czech|polish|irish|italian|danish|finnish|dutch|mexican|hispanic|latino|chinese|japanese|jewish|ukrainian|basque|cajun|creole|amish|mennonite|shaker|scandinavian|greek|portuguese|armenian|lithuanian|slovak|filipino|hawaiian|korean|vietnamese|cuban|puerto rican|arab|swiss|welsh|scottish|cornish)\b|african american|black history|civil rights|holocaust|immigra|underground railroad/i.test(p.name) },
  { id: "farms", label: "Farms & ranches", emoji: "🚜", kinds: ["museum", "park", "historic", "register", "market"], re: /\bfarms?\b|farmstead|\branch(es)?\b|\bbarns?\b|dairy|orchard|agricultur|creamery|grange|vineyard|cider|tractor|homestead/i },
  { id: "mining", label: "Mining & industry", emoji: "⛏️", kinds: ["museum", "park", "ghost", "historic", "register", "landmark"], re: /\bmines?\b|mining|\bminers?\b|gold rush|gold mine|silver mine|copper mine|\bcoal\b|iron ?works|furnace|quarry|factory|smelter|\bkilns?\b|foundry|industr|\bmills?\b|lumber|logging|sawmill|oil (field|well)|gusher|\bsteel\b|brickyard|cannery/i },
  { id: "maritime", label: "Lighthouses & maritime", emoji: "⚓", whole: ["lighthouse", "ship"], kinds: ["museum", "park", "historic", "register"], re: /maritime|nautical|whaling|naval|shipwreck|harbor|life-?saving|lightship|boat|canal|steamboat|seaport|fishing/i },
  { id: "capitols", label: "Capitols & courthouses", emoji: "🏛️", whole: ["capitol"], kinds: ["historic", "register", "museum"], re: /capitol|courthouse|city hall|town hall|statehouse/i },
  { id: "memorials", label: "Cemeteries & memorials", emoji: "🕯️", whole: ["cemetery"], kinds: ["park", "landmark", "historic", "register", "museum"], re: /memorial|monument|cemetery|grave|\btomb\b|burial|mausoleum/i, test: (p) => /memorial|monument|cemetery|grave|\btomb\b|burial|mausoleum/i.test(p.name) && !/memorial (library|armory|hospital|stadium|hall|park|church|school|building|auditorium|bridge|highway|field|gym|coliseum|center|union|baptist|methodist|presbyterian|chapel|arena)|monument (valley|rocks?|hill|street|avenue)/i.test(p.name) },
  { id: "oldest", label: "Oldest & firsts", emoji: "📜", kinds: ["museum", "landmark", "diner", "college", "lighthouse", "bridge", "brewery", "winery"], test: (p) => /\boldest\b/i.test(p.name) || ((/['’]s first\b|\bsite of (the )?first\b|\bfirst\b[^,]*\b(in|of)\b/i.test(p.name)) && !/church|baptist|methodist|presbyterian|congregation|parish|synagogue|lutheran|episcopal(?! mission)|universal|\bbank\b|savings|graveyard|cemetery|regiment|cavalry|infantry|brigade|troop/i.test(p.name)), historic: true },
  { id: "historic", label: "Historic sites", emoji: "🏺", whole: ["historic", "register", "fort", "battlefield", "president", "ghost", "ruins", "lost", "derelict"], kinds: ["park", "museum", "landmark"], re: /historic|history|heritage/i },
  // Engineering and getting around
  { id: "coveredbridges", label: "Covered bridges", emoji: "🌉", kinds: ["bridge", "historic", "register", "park"], re: /covered bridge/i },
  { id: "engineering", label: "Engineering marvels", emoji: "🏗️", whole: ["span", "dam", "tunnel", "bridge"], kinds: ["historic", "register", "landmark", "park"], re: /\bbridge\b|\bdam\b|canal|aqueduct|\blocks?\b|tunnel|viaduct|water tower|windmill|tower\b/i },
  { id: "trains", label: "Trains", emoji: "🚂", whole: ["railroad", "railtrail"], kinds: ["museum", "park", "amusement", "bridge", "historic", "register"], re: /depot|railroad|railway|\btrains?\b|locomotive|trolley|\brail\b|streetcar|caboose|roundhouse|union station/i },
  { id: "aviation", label: "Aviation", emoji: "✈️", whole: ["aviation", "airport"], kinds: ["museum", "historic", "register"], re: /\bair (museum|park|field)|aviation|aircraft|\bflight\b|airplane|airfield|aero|wright brothers|pilot/i },
  { id: "space", label: "Space & sky", emoji: "🚀", whole: ["space", "observatory"], kinds: ["museum", "aviation", "historic", "register"], re: /\bspace\b|planetarium|rocket|nasa|astronaut|missile|astronom|telescope|observatory/i },
  { id: "cars", label: "Cars & racing", emoji: "🏎️", kinds: ["museum", "stadium", "historic", "register", "roadside"], re: /\bauto(mobile|motive)?\b|\bcars?\b|motor|racing|raceway|speedway|drag strip|gas station|service station|filling station|garage/i },
  { id: "borders", label: "State lines & borders", emoji: "🧭", whole: ["crossing", "stateline"], kinds: ["landmark", "park", "roadside"], re: /state line|four corners|tri-?state|border|boundary|meridian|geographic center|center of/i },
  // Things to do
  { id: "kids", label: "Good for kids", emoji: "🧒", whole: ["zoo", "amusement"], kinds: ["museum", "park"], re: /children'?s|aquarium|science (center|museum)|discovery|\bkids?\b|playground|water ?park|\btoy|exploratorium|imagination/i },
  { id: "art", label: "Art", emoji: "🎨", kinds: ["museum", "park", "garden", "roadside", "historic", "register"], re: /\bart\b|\barts\b|gallery|sculpture|\bartists?\b|painting|mural|folk art|\bcrafts?\b|\bglass\b|pottery|\bstudio\b/i, test: (p) => /\bart\b|\barts\b|gallery|sculpture|\bartists?\b|painting|mural|folk art|\bcrafts?\b|\bglass\b|pottery|\bstudio\b/i.test(p.name) && !/light art|regiment|artillery|excelsior|medical arts|art's|carter glass|plate glass|glass (company|works|plant|factory)|martial arts|liberal arts|arts building/i.test(p.name) },
  { id: "science", label: "Science & nature centers", emoji: "🔬", kinds: ["museum", "park", "garden"], re: /science|natural history|nature center|estuar|research|discovery|planetarium|environmental|geolog|interpretive/i },
  { id: "music", label: "Music & entertainment", emoji: "🎸", whole: ["drivein"], kinds: ["museum", "landmark", "park", "stadium"], re: /\bmusic|\bjazz\b|\bblues\b|guitar|rock and roll|rock & roll|country music|\bopera\b|elvis|bluegrass|theat(er|re)|amphithea|film|movie|hollywood|circus|vaudeville/i, historic: true },
  { id: "sports", label: "Sports", emoji: "🏟️", whole: ["stadium"], kinds: ["museum", "park"], re: /\bsports?\b|baseball|football|basketball|hockey|\bgolf\b|boxing|soccer|tennis|olympic|racing|\bballpark/i },
  { id: "halls", label: "Halls of fame", emoji: "🏅", kinds: ["museum", "aviation", "stadium"], re: /hall of fame/i, historic: true },
  { id: "colleges", label: "Colleges", emoji: "🎓", whole: ["college"], kinds: ["museum", "historic", "register"], re: /university|college|campus|seminary|academy/i },
  { id: "food", label: "Food & drink", emoji: "🍽️", whole: ["diner", "brewery", "winery", "distillery"], kinds: ["roadside", "museum", "chain", "market"], re: /cheese|candy|chocolate|pie\b|bakery|donut|creamery|ice cream|bbq|barbecue|coffee|popcorn|peanut|pickle|hot dog|burger|diner|cafe|steak|smokehouse/i },
  { id: "shopping", label: "Shopping & regional chains", emoji: "🛍️", whole: ["mall", "market", "chain"] },
];

export const tagById = new Map(PLACE_TAGS.map((t) => [t.id, t]));
/** The National Register and historic markers: too big to load across the whole country. */
const HISTORIC = new Set(["register", "historic"]);

export function tagFits(tag: PlaceTag, p: { id?: string; name: string; category: string }): boolean {
  if (tag.whole?.includes(p.category)) return true;
  const inKinds = tag.kinds?.includes(p.category) || (tag.historic && HISTORIC.has(p.category));
  if (!inKinds) return false;
  if (tag.historicRe && HISTORIC.has(p.category) && !tag.kinds?.includes(p.category)) return tag.historicRe.test(p.name);
  if (tag.test) return tag.test(p);
  return tag.re ? tag.re.test(p.name) : false;
}

/** A place's tags (World's Largest first). */
export function tagsFor(p: { id?: string; name: string; category: string }): PlaceTag[] {
  return PLACE_TAGS.filter((t) => tagFits(t, p));
}

/** The kinds of place a countrywide search for this tag loads. */
export function kindsForTag(tag: PlaceTag): string[] {
  return [...new Set([...(tag.whole ?? []), ...(tag.kinds ?? [])])].filter((k) => !HISTORIC.has(k));
}
