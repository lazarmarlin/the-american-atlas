/**
 * Critter: the hunt's social network (Basecamp → Money → Critter). Like the Exchange, the feed is
 * worked out from the clock, so everyone sees the same posts at the same time:
 *
 * - A post every few minutes (POST_MS), from accounts across the country: sightings of real
 *   creatures in their home states, skeptics, small-town gossip, gear talk, hoaxes.
 * - The analysts' desk: market commentary built from the Exchange's real moves (what happened).
 * - Chip Hollister, host of "Bucks Wild!": a call every CHIP_MS during the session. He looks at a
 *   ticker, and the call is always the opposite of what it really does over the next few hours
 *   (exchange.ts knows). Do the opposite of Chip and you'll do fine.
 *
 * More post templates can be added to POSTS; they use {creature} {place} {town} {state} {time} {weather}.
 */
import { CREATURES, type Creature } from "@/lib/cryptids";
import { STATE_NAMES } from "@/lib/state-names";
import { MORE_POSTS } from "@/lib/critter-posts";
import { marketDay } from "@/lib/photo-market";
import { CLOSE_MIN, demandOn, headlines, marketMinute, OPEN_MIN, priceAt, quote, SECTOR_NAMES, TICKERS, fieldIndexAt, fieldIndexPrev, type Ticker } from "@/lib/exchange";

export const POST_MS = 7 * 60_000;
export const CHIP_MS = 75 * 60_000;
/** How far ahead Chip's calls are (wrong) about. */
export const CHIP_HORIZON_MS = 3 * 3_600_000;
const FEED_HOURS = 6;

export type Account = { handle: string; name: string; emoji: string; glyph?: string; bio: string; badge?: "analyst" | "bureau" | "tv"; kinds: Kind[] };
export type Kind = "sighting" | "skeptic" | "local" | "hoax" | "gear" | "bait" | "meta";

export const CHIP: Account = { handle: "BucksWildChip", name: "Chip Hollister", emoji: "📣", glyph: "critter-chip", bio: "Host of BUCKS WILD! weeknights. I've never been wrong about anything. BOOYAH-ish.", badge: "tv", kinds: [] };
export const ANALYSTS: Account[] = [
  { handle: "DougPemberton", name: "Doug Pemberton, CFA", emoji: "🧐", glyph: "analyst-doug", bio: "Cryptid Financial Analyst. Yes, that Doug. The profit-taking was one time.", badge: "analyst", kinds: [] },
  { handle: "MFenwickBureau", name: "Marjorie Fenwick", emoji: "📊", bio: "Chief economist, Cryptozoological Authentication Bureau. Views my own, and the Bureau's.", badge: "bureau", kinds: [] },
  { handle: "QuantSquatch", name: "QuantSquatch 🤖", emoji: "🤖", bio: "An algorithm. Watches every ticker every minute. Does not sleep. Does not believe in Bigfoot.", badge: "analyst", kinds: [] },
  { handle: "TinaOnFood", name: "Tina Okafor", emoji: "🥧", bio: "Food desk. Flour, fish, bait and the occasional pie futures scandal.", badge: "analyst", kinds: [] },
];

export const ACCOUNTS: Account[] = [
  { handle: "RangerBev_Ret", name: "Bev (Ranger, ret.)", emoji: "🌲", bio: "31 years with the park service. I've seen things. Most of them were elk.", kinds: ["sighting", "skeptic", "local"] },
  { handle: "PineHollowGhostClub", name: "Pine Hollow Paranormal Society", emoji: "👻", bio: "Six of us, one van, a lot of flashlights. Meetings Thursdays at the library.", kinds: ["sighting", "meta", "gear"] },
  { handle: "DrHalvorsenBCZ", name: "Dr. E. Halvorsen, BCZ", emoji: "🔬", bio: "Bureau-certified cryptozoologist. I will not be commenting on the Dale situation.", kinds: ["skeptic", "hoax", "meta"] },
  { handle: "LuannsDiner", name: "Luann's Diner", emoji: "🍳", bio: "Pie, coffee, and the best view of the ridge. Sightings get you a free refill.", kinds: ["local", "bait"] },
  { handle: "BassBoatBobby", name: "Bobby", emoji: "🎣", bio: "Out on the water by 4. Back by noon. Saw something in between.", kinds: ["sighting", "bait"] },
  { handle: "NightShiftNancy", name: "Nancy on nights", emoji: "🌙", bio: "Overnight at the truck stop. The 3 AM crowd is something else.", kinds: ["sighting", "local"] },
  { handle: "TrailCamTerry", name: "Terry", emoji: "📷", bio: "Nine trail cams. 40,000 photos of deer. One that isn't.", kinds: ["gear", "sighting"] },
  { handle: "CountyClerkPam", name: "Pam at the County", emoji: "📋", bio: "I just process the permits. Why is there a permit for this.", kinds: ["local", "meta"] },
  { handle: "SquatchMom", name: "SquatchMom", emoji: "🧺", bio: "Hunting with the whole family on weekends. Packed lunches, plaster kit, patience.", kinds: ["bait", "meta", "sighting"] },
  { handle: "OldManRiverOtis", name: "Otis", emoji: "🛶", bio: "Lived on this river 70 years. You don't believe me, that's fine.", kinds: ["sighting", "local"] },
  // From the posts prompt (Lazar's batch).
  { handle: "hanktrails", name: "Hank the Ranger", emoji: "🥾", bio: "Retired park ranger. Still walks the ridges. Sees what he sees.", kinds: ["sighting", "local", "meta"] },
  { handle: "daleridge", name: "Dale from the Ridge", emoji: "🧔", bio: "Always out. Sometimes in a suit. Sometimes not.", kinds: ["sighting", "hoax", "meta"] },
  { handle: "bureauclip", name: "Bureau Field Notes", emoji: "📋", bio: "Bureau-certified. Clipboard. Serious. The woods are not.", kinds: ["sighting", "skeptic", "meta"] },
  { handle: "dinerspecial", name: "Diner Dawn", emoji: "☕", bio: "Owns the diner. Coffee is free if you have a photo. Pie is not.", kinds: ["local", "bait", "meta"] },
  { handle: "earlonthewater", name: "Fishin' Earl", emoji: "🎣", bio: "Always at the water. The fish know. So does whatever else is there.", kinds: ["sighting", "bait", "local"] },
  { handle: "nightclubadults", name: "Night Club Adults", emoji: "👻", bio: "Ghost-hunting club. We are adults. We have jobs. We still go out.", kinds: ["sighting", "meta", "gear"] },
  { handle: "plasterpete", name: "Plaster Pete", emoji: "🦶", bio: "Casts everything. Cracks most of it. Still trying.", kinds: ["gear", "sighting", "meta"] },
  { handle: "owlsnotmonsters", name: "Skeptic Sue", emoji: "🦉", bio: "It was an owl. Or a bear. Or Dale.", kinds: ["skeptic", "hoax", "local"] },
  { handle: "camtammy", name: "Trail Cam Tammy", emoji: "📷", bio: "Batteries hate me. The woods do not.", kinds: ["gear", "sighting", "meta"] },
  { handle: "baitbob", name: "Bait Shop Bob", emoji: "🍎", bio: "Sells the night vision. Also the apples.", kinds: ["bait", "local", "gear"] },
  { handle: "quarryquiet", name: "Quarry Quiet", emoji: "🪨", bio: "Lives near the old pit. Hears things.", kinds: ["sighting", "local"] },
  { handle: "fogwalker", name: "Fog Walker", emoji: "🌫️", bio: "Goes out when the weather is bad. That is when it shows.", kinds: ["sighting", "meta"] },
  { handle: "bulletinboard", name: "Church Bulletin", emoji: "📌", bio: "Posts the notices. Some are about the woods.", kinds: ["local", "skeptic"] },
  { handle: "stayonthetrail", name: "Sheriff's Notes", emoji: "🚓", bio: "Official language for unofficial things.", kinds: ["local", "skeptic"] },
  { handle: "shelfofmonsters", name: "Library Legends", emoji: "📚", bio: "Keeps the old stories. Adds the new ones.", kinds: ["local", "meta"] },
  { handle: "halshardware", name: "Hardware Hal", emoji: "🔧", bio: "Sells the plaster and the batteries. Business is good.", kinds: ["gear", "local"] },
  { handle: "porchlighton", name: "Porch Light", emoji: "💡", bio: "Leaves the light on. Sees what walks past.", kinds: ["sighting", "local"] },
  { handle: "creekside", name: "Creek Side", emoji: "🌊", bio: "Watches the water. The wake has no boat.", kinds: ["sighting", "bait"] },
  { handle: "ridgerunner", name: "Ridge Runner", emoji: "⛰️", bio: "Walks the high ground. Counts the eyes.", kinds: ["sighting", "meta"] },
  { handle: "nednight", name: "Night Vision Ned", emoji: "🥽", bio: "Green blur specialist. Sometimes it is something.", kinds: ["gear", "sighting"] },
  { handle: "pieandprints", name: "Pie and Prints", emoji: "🥧", bio: "Brings dessert to the woods. Takes measurements.", kinds: ["bait", "local"] },
  { handle: "fakefoot", name: "Hoax Patrol", emoji: "🚫", bio: "Calls out the suits and the speakers.", kinds: ["hoax", "skeptic"] },
  { handle: "grouphunt", name: "Group Hunt", emoji: "🔦", bio: "Organizes the weekends. Brings the lights.", kinds: ["meta", "sighting"] },
  { handle: "carlchecks", name: "Credibility Carl", emoji: "🔍", bio: "Looks for the thumb in the frame.", kinds: ["skeptic", "hoax", "meta"] },
  { handle: "booththree", name: "Diner Regular", emoji: "🪑", bio: "Sits in the same booth. Hears every story.", kinds: ["local", "meta"] },
  { handle: "deadbatteries", name: "Battery Graveyard", emoji: "🔋", bio: "My cams die. The woods do not.", kinds: ["gear", "sighting"] },
  { handle: "blankstickers", name: "Stamp Collector", emoji: "📬", bio: "Collects the blank stickers. And the stories.", kinds: ["local", "meta"] },
  { handle: "watersedge", name: "Water's Edge", emoji: "🌅", bio: "Fishes at dusk. Sometimes something fishes back.", kinds: ["sighting", "bait"] },
  { handle: "treeknocker", name: "Tree Knocker", emoji: "🪵", bio: "Answers the knocks. Sometimes.", kinds: ["sighting", "meta"] },
  { handle: "oldquarry", name: "Old Quarry", emoji: "🕳️", bio: "The walls echo. So does whatever is in there.", kinds: ["sighting", "local"] },
  { handle: "filmisdead", name: "Film is Dead", emoji: "🎞️", bio: "Still shoots film. Still runs out.", kinds: ["gear", "sighting"] },
  { handle: "clipboardkid", name: "Clipboard Kid", emoji: "📝", bio: "Adult. Has a clipboard. Takes notes.", kinds: ["meta", "sighting"] },
  { handle: "suitdale", name: "Suit Dale", emoji: "🧥", bio: "Sometimes the suit is for the photo. Sometimes not.", kinds: ["hoax", "sighting"] },
  { handle: "applethief", name: "Apple Thief", emoji: "🍏", bio: "Leaves fruit. Something takes it.", kinds: ["bait", "sighting"] },
  { handle: "quietroad", name: "Quiet Road", emoji: "🚗", bio: "Drives slow after dark. Sees what crosses.", kinds: ["sighting", "local"] },
  { handle: "townboard", name: "Bulletin Board", emoji: "🖼️", bio: "Pins the photos. No one claims them.", kinds: ["local", "hoax"] },
  { handle: "nightshift", name: "Night Shift", emoji: "🌙", bio: "Works late. Walks the edge of town.", kinds: ["sighting", "meta"] },
  { handle: "castcracker", name: "Cast Cracker", emoji: "💥", bio: "The plaster cracks. The story does not.", kinds: ["gear", "meta"] },
  { handle: "dinerpie", name: "Diner Pie", emoji: "🍰", bio: "Names the specials after whatever was seen.", kinds: ["local", "bait"] },
  { handle: "ridgeradio", name: "Ridge Radio", emoji: "📻", bio: "Listens for the call. Sometimes hears the highway.", kinds: ["gear", "sighting"] },
];

type Template = { kind: Kind; text: string };
export const POSTS: Template[] = [
  { kind: "sighting", text: "Okay I know how this sounds but I just saw {creature} at {place} {time}. It looked right at me. I'm still in the truck." },
  { kind: "sighting", text: "{time} near {place}, {town}, out in the {weather}. Something big crossed the road. My dog won't get out of the back seat. {creature}?" },
  { kind: "sighting", text: "Not saying it was {creature}. Saying it was tall, it was fast, and {place} is closed until further notice for 'unrelated reasons.'" },
  { kind: "sighting", text: "Third night in a row at {place}. Tonight: footprints. Big ones. {state} folks, is {creature} back?" },
  { kind: "sighting", text: "Whoever left the pie on the porch at {place}: it's gone, the plate's licked clean, and there are prints out there in the {weather}. Thanks I guess." },
  { kind: "sighting", text: "Pulled over outside {town} for what I thought was a deer. It was not a deer. Pretty sure it was {creature}. Photo is blurry because I was screaming." },
  { kind: "sighting", text: "Heard it before I saw it. That low hum everyone talks about. {place}, {time}. {creature} season is ON in {state}." },
  { kind: "sighting", text: "Fishing off the dock at {place} {time} and the whole lake went quiet. Then the ripple. {creature}, I'm told. I'm told by me." },
  { kind: "skeptic", text: "Everyone posting about {creature} at {place}: that was a black bear. I've seen the photo. It's a bear. It's wearing a bear's face." },
  { kind: "skeptic", text: "Friendly reminder that an owl in the {weather} at {time} looks like literally anything. Including {creature}. Especially {creature}." },
  { kind: "skeptic", text: "Went to {place} to debunk the {creature} thing. Will report back. (If I don't report back, it was real.)" },
  { kind: "skeptic", text: "The {town} {creature} 'footage' is a guy named Dale in a rented costume. I know because I rented it to him." },
  { kind: "local", text: "Diner's out of cherry pie AGAIN. Line out the door since the {creature} thing at {place}. Not complaining. Order the peach." },
  { kind: "local", text: "{town} church bulletin this week: 'Please do not leave bait for {creature} in the fellowship hall.' Who did this." },
  { kind: "local", text: "Sheriff's office says there is 'no ongoing situation' at {place}. Every deputy in {town} is parked out there with binoculars." },
  { kind: "local", text: "Somebody painted '{creature} XING' on the sign outside {town}. County's not taking it down. It's kind of growing on us." },
  { kind: "local", text: "New mural going up on Main Street in {town}: {creature} holding a fishing pole. Tourism's up 40%." },
  { kind: "hoax", text: "Okay, confession. The {creature} photo from {place} last spring was my cousin and a garbage bag. We're sorry. Mostly sorry." },
  { kind: "hoax", text: "That viral {creature} pic from {state}? Zoom in on the left. You can see the price tag on the costume." },
  { kind: "gear", text: "Night vision fogged up at {place} {time}, right as something walked past. The {weather} wins again. Buying the good kind tomorrow." },
  { kind: "gear", text: "Trail cam at {place} got 912 photos last night. 911 raccoons. One I'm sending to the Bureau." },
  { kind: "gear", text: "Out of film at {place} with {creature} RIGHT THERE. If you're reading this, buy film before you go. Learn from me." },
  { kind: "gear", text: "Cast a print at {place} the size of a cookie sheet. Plaster's setting now. Garage is going to need a bigger shelf." },
  { kind: "bait", text: "Left a pasty out at {place} {time}. Gone by sunup. Paper plate folded neatly. {creature} has manners." },
  { kind: "bait", text: "Pro tip for {state}: {creature} does not want your granola bar. Cook something. Something with butter." },
  { kind: "bait", text: "Bait report, {town}: hushpuppies got two raccoons and a confused neighbor. Pie got something much bigger." },
  { kind: "meta", text: "Who else is out at {place} tonight? I see three headlamps and none of them are mine." },
  { kind: "meta", text: "Group hunt at {place} {time}. Bring a thermos, a flashlight and your credibility. {creature} turns up for groups." },
  { kind: "meta", text: "Got my first photo graded and it came back a 4. A FOUR. The {creature} was RIGHT THERE. Sending it back." },
  { kind: "meta", text: "Unpopular opinion: {creature} is the most underrated cryptid in {state}. Fight me at {place}. Not at night, though." },
];

const ALL_POSTS: Template[] = [...POSTS, ...MORE_POSTS];

const PLACES = ["the old quarry", "the county fairgrounds", "the boat ramp", "Riverside Park", "the cemetery on Hill Road", "the fire tower trail", "the train trestle overlook", "the reservoir", "the picnic shelter", "the covered bridge", "the state park campground", "the rest stop on 41", "the marina", "the abandoned drive-in", "the cranberry bogs", "the ridge trail"];
const TOWNS = ["Millbrook", "Cedar Falls", "Point Pleasant", "Harlan", "Fouke", "Willow Bend", "Bluff City", "Lake Ellis", "Granite Gap", "Two Rivers", "Hollow Creek", "Pine Ridge", "Shady Grove", "Fox Lake", "Clearwater", "Bear Run"];
const TIMES = ["around 2 AM", "at dusk", "just before sunrise", "around midnight", "right after supper", "at 4:15 this morning", "in broad daylight", "around 11 last night"];
/** Plain words: used mid-sentence ("in the {weather}") as well as to start one. */
const WEATHERS = ["fog", "rain", "drizzle", "snow", "mist", "dark", "moonlight", "wind", "sleet", "low clouds"];

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const pick = <T,>(list: T[], seed: string) => list[Math.floor(hash01(seed) * list.length)]!;

const POSTABLE = () => CREATURES.filter((c) => !c.sacred && !c.preview);
function stateOf(c: Creature, seed: string): string {
  const abbr = c.state ?? (c.states?.length ? pick(c.states, `${seed}|st`) : pick(Object.keys(STATE_NAMES), `${seed}|any`));
  return STATE_NAMES[abbr] ?? abbr;
}

/** A legendary's home as a place name, if it reads like one (some are notes, like "… (pick later)"). */
function homeName(c: Creature): string | null {
  const h = c.home?.trim();
  return h && h.length <= 40 && !/[()/;:]/.test(h) && !/pick|later|tbd|todo/i.test(h) ? h : null;
}

export type Post = {
  id: string;
  at: number;
  who: Account;
  text: string;
  /** Ticker it's about ($SYM in the text). */
  sym?: string;
  /** Chip's call: which way he says it goes. */
  call?: "up" | "down";
  replies: number;
  reposts: number;
  likes: number;
  kind: "sighting" | "market" | "chip";
};

function engagement(id: string, base: number) {
  const r = (k: string) => hash01(`${id}|${k}`);
  const likes = Math.round(base * (0.3 + r("l") * 3) ** 2);
  return { replies: Math.round(likes * (0.05 + r("r") * 0.2)), reposts: Math.round(likes * (0.1 + r("p") * 0.4)), likes };
}

function sightingPost(slot: number): Post {
  const seed = `post|${slot}`;
  const t = pick(ALL_POSTS, `${seed}|t`);
  const who = pick(ACCOUNTS.filter((a) => a.kinds.includes(t.kind)), `${seed}|a`);
  const c = pick(POSTABLE(), `${seed}|c`);
  const text = t.text
    .replaceAll("{creature}", c.name)
    .replaceAll("{place}", c.tier === "legendary" && homeName(c) && hash01(`${seed}|home`) < 0.4 ? homeName(c)! : pick(PLACES, `${seed}|p`))
    .replaceAll("{town}", pick(TOWNS, `${seed}|tn`))
    .replaceAll("{state}", stateOf(c, seed))
    .replaceAll("{time}", pick(TIMES, `${seed}|tm`))
    .replaceAll("{weather}", pick(WEATHERS, `${seed}|w`))
    // A filled-in place can start a sentence ("the county fairgrounds, …").
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  return { id: `p${slot}`, at: slot * POST_MS + Math.floor(hash01(`${seed}|m`) * POST_MS * 0.8), who, text, kind: "sighting", ...engagement(`p${slot}`, 9) };
}

const money = (n: number) => `$${n.toFixed(2)}`;
const pct = (p: number) => `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(1)}%`;

/** The analysts: what the market actually did (as of the post). */
function marketPost(slot: number, at: number): Post | null {
  const seed = `mkt|${slot}`;
  const m = marketMinute(at);
  if (m < OPEN_MIN || m >= CLOSE_MIN + 30) return null;
  const qs = TICKERS.map((t) => quote(t, at)).sort((a, b) => b.pct - a.pct);
  const top = qs[0]!;
  const bottom = qs.at(-1)!;
  const fld = fieldIndexAt(at);
  const fldPct = (fld / fieldIndexPrev(at) - 1) * 100;
  const who = pick(ANALYSTS, `${seed}|a`);
  const food = qs.filter((q) => q.t.sector === "food");
  const options: { text: string; sym?: string }[] = [];
  if (who.handle === "MFenwickBureau") options.push({ text: `Field Index ${fld.toFixed(1)} (${pct(fldPct)}). Leading: $${top.t.sym} ${pct(top.pct)}. Lagging: $${bottom.t.sym} ${pct(bottom.pct)}. Nobody panic. Except $${bottom.t.sym} holders.`, sym: top.t.sym });
  options.push(
    { text: `$${top.t.sym} up ${pct(top.pct)} today on volume of ${Math.round(top.volume / 1000)}K. ${top.t.name} hasn't commented. They rarely do.`, sym: top.t.sym },
    { text: `Rough one for $${bottom.t.sym}: ${pct(bottom.pct)} to ${money(bottom.price)}. I'd want to know more before I touched it. I'd also want a sandwich.`, sym: bottom.t.sym },
    { text: `${SECTOR_NAMES[top.t.sector]} names are carrying the board today. $${top.t.sym} ${pct(top.pct)}. Selling your ${top.t.sector === "food" ? "pantry" : "spare kit"} into strength is a strategy.`, sym: top.t.sym },
  );
  if (who.handle === "TinaOnFood") {
    const f = food.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0]!;
    options.push({ text: `Food desk: $${f.t.sym} ${pct(f.pct)} at ${money(f.price)}. Reminder that cooked bait trades well above its ingredients. Cook before you sell.`, sym: f.t.sym });
  }
  const news = headlines(at)[0];
  if (news && who.handle !== "QuantSquatch") options.push({ text: `Re: "${news.text}". Priced in? Partly. $${news.sym} is ${pct(quote(TICKERS.find((t) => t.sym === news.sym)!, at).pct)} on the day.`, sym: news.sym });
  if (who.handle === "QuantSquatch") options.push({ text: `SIGNAL REPORT ${new Date(at).toISOString().slice(11, 16)}Z. Advancers ${qs.filter((q) => q.pct > 0).length}, decliners ${qs.filter((q) => q.pct < 0).length}. Volatility: ${Math.abs(fldPct) > 1.5 ? "elevated" : "nominal"}. Bigfoot probability: unchanged.` });
  // What players did yesterday, pushing today's prices.
  const day = marketDay(at);
  const flows = TICKERS.map((t) => ({ t, push: demandOn(t.sym, day) })).filter((f) => f.push).sort((a, b) => Math.abs(b.push) - Math.abs(a.push));
  if (flows[0]) {
    const f = flows[0];
    options.push({
      text:
        who.handle === "QuantSquatch"
          ? `PLAYER FLOWS: net ${f.push > 0 ? "buying" : "selling"} in $${f.t.sym} yesterday. Impact at today's open: ${pct(f.push * 100)}. Humans remain predictable.`
          : f.push > 0
            ? `Hunters piled into $${f.t.sym} yesterday and it shows: ${pct(f.push * 100)} of today's move is them. Don't chase it.`
            : `Everyone dumped their ${f.t.sector === "food" ? "pantry" : "kit"} into $${f.t.sym} yesterday. That's ${pct(f.push * 100)} off today's price. Bargain hunters, take note.`,
      sym: f.t.sym,
    });
  }
  const o = pick(options, `${seed}|o`);
  return { id: `m${slot}`, at, who, text: o.text, sym: o.sym, kind: "market", ...engagement(`m${slot}`, 6) };
}

const CHIP_UP = [
  "BUY BUY BUY $SYM!!! {name} is going to the MOON. I'm telling you, this is the one. Back up the truck!",
  "$SYM is a SCREAMING buy right now. Screaming! I'm screaming! The bell is ringing! BUY!",
  "I've done the research (I looked at it) and $SYM only goes up from here. Mark my words.",
  "If you don't own $SYM by tonight, don't call me crying tomorrow. GOING UP. Book it.",
];
const CHIP_DOWN = [
  "SELL $SYM! SELL IT ALL! {name} is DONE. Get out while you can! Run, don't walk!",
  "$SYM is headed straight down. I've never been more sure of anything. Dump it!",
  "Do NOT buy $SYM. Do not even LOOK at $SYM. It's falling and it's not getting up.",
  "Everyone loves $SYM and that's exactly why it's about to tank. SELL. Trust me.",
];
const CHIP_FILM_DOWN = [
  "Film prices? Going DOWN, my friends. Way down. Don't buy a roll today, wait. Wait!",
  "Holding film? SELL your rolls back today. Tomorrow they'll be worth nothing. NOTHING!",
  "The film counter is about to have a fire sale. Do not pay today's price. Patience, people!",
];
const CHIP_FILM_UP = [
  "Film is about to EXPLODE higher. Buy every roll at the counter today. Every roll!",
  "Load up on $FILM today. Tomorrow's price is going to make you cry. Happy tears if you listened!",
  "I'm buying film by the CRATE today. You should too. It's never going to be this cheap again!",
];

/** When a Chip call is judged: film (the counter changes once a day) at noon tomorrow; anything else, a few hours on. */
function judgedAt(sym: string, at: number) {
  if (sym !== "FILM") return at + CHIP_HORIZON_MS;
  return (marketDay(at) + 1) * 86_400_000 + 5 * 3_600_000 + 12 * 3_600_000;
}

/** Chip's call at a moment: a ticker, and the opposite of what it really does next. */
export function chipCall(slot: number): Post {
  const at = slot * CHIP_MS + 5 * 60_000;
  const seed = `chip|${slot}`;
  // Of a few tickers, the one that'll move most (so he's clearly wrong).
  const pool = [0, 1, 2, 3].map((i) => pick(TICKERS, `${seed}|t${i}`));
  const move = (t: Ticker) => priceAt(t, judgedAt(t.sym, at)) / priceAt(t, at) - 1;
  const t = pool.sort((a, b) => Math.abs(move(b)) - Math.abs(move(a)))[0]!;
  const call = move(t) >= 0 ? "down" : "up";
  const text =
    t.sym === "FILM"
      ? pick(call === "down" ? CHIP_FILM_DOWN : CHIP_FILM_UP, `${seed}|f`)
      : pick(call === "up" ? CHIP_UP : CHIP_DOWN, `${seed}|x`).replaceAll("$SYM", `$${t.sym}`).replaceAll("{name}", t.name);
  return { id: `c${slot}`, at, who: CHIP, text, sym: t.sym, call, kind: "chip", ...engagement(`c${slot}`, 30) };
}

/** Whether a Chip call is during the session (he's only on air then). */
function onAir(at: number) {
  const m = marketMinute(at);
  return m >= OPEN_MIN && m < CLOSE_MIN;
}

/** The feed up to now, newest first. */
export function feed(now = Date.now(), hours = FEED_HOURS): Post[] {
  const from = now - hours * 3_600_000;
  const out: Post[] = [];
  for (let s = Math.floor(from / POST_MS); s <= Math.floor(now / POST_MS); s++) {
    const p = sightingPost(s);
    if (p.at >= from && p.at <= now) out.push(p);
    // About every third slot, an analyst too.
    if (hash01(`mslot|${s}`) < 0.33) {
      const at = s * POST_MS + Math.floor(POST_MS * 0.9);
      if (at >= from && at <= now) {
        const m = marketPost(s, at);
        // Analysts don't repeat each other word for word (ignoring the numbers).
        const gist = (t: string) => t.replace(/[\d.,%+−-]+/g, "#");
        if (m && !out.some((o) => o.kind === "market" && gist(o.text) === gist(m.text))) out.push(m);
      }
    }
  }
  for (let s = Math.floor(from / CHIP_MS); s <= Math.floor(now / CHIP_MS); s++) {
    const at = s * CHIP_MS + 5 * 60_000;
    if (at >= from && at <= now && onAir(at)) out.push(chipCall(s));
  }
  return out.sort((a, b) => b.at - a.at);
}

/** How Chip's call turned out, once its time is up (null before then). */
export function chipResult(p: Post, now = Date.now()): "right" | "wrong" | null {
  if (p.kind !== "chip" || !p.sym || !p.call) return null;
  const until = judgedAt(p.sym, p.at);
  if (now < until) return null;
  const t = TICKERS.find((k) => k.sym === p.sym)!;
  const went = priceAt(t, until) >= priceAt(t, p.at) ? "up" : "down";
  return went === p.call ? "right" : "wrong";
}

export function ago(at: number, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h`;
}
