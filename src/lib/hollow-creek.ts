/**
 * Hollow Creek: the Hunt as a town you walk around instead of a stack of menus.
 * Every building opens screens the Hunt already has (Basecamp's tabs, the papers, the trail cams,
 * the Sightings table); this file is only the map: where each place and each spot in a room sits
 * on its drawing, who stands there, and which screen each action opens.
 *
 * Positions are percentages of the drawing, so the labels stay on the right things at any phone width.
 */

/** Basecamp's tabs, and the keyed screens inside them (see goToScreen). */
export type BasecampTab = "bag" | "craft" | "money" | "station" | "town";

/** Hollow Creek's own game screens (components/hollow-games). */
export type GameId = "exchange" | "hardware" | "cheapskate" | "proshop" | "jobs" | "corkboard" | "kennels" | "notebook" | "computer" | "catalog" | "reports" | "wagers" | "darkroom" | "stocks" | "murkari";

/** Where an action goes. */
export type HollowGo =
  /** One of the town's game screens, drawn as the place. */
  | { to: "game"; game: GameId }
  | { to: "basecamp"; tab: BasecampTab; key?: "money" | "town" | "station"; view?: string; sub?: string }
  | { to: "cards" | "papers" | "cams" | "level" | "shelf" | "guide" }
  /** The Long Road (the RPG), from the truck stop. */
  | { to: "road" }
  /** No screen: a line of text shows in the room instead (a gag, a hint). */
  | { to: "reveal"; text: string };

/** Counts the Hunt already keeps, shown as red badges on the spots (and summed on the buildings). */
export type HollowBadge = "papers" | "cams" | "cards" | "dish" | "repairs";
export type HollowCounts = Partial<Record<HollowBadge, number>>;

export type HollowAction = { label: string; note: string; go: HollowGo };

export type HollowSpot = {
  id: string;
  name: string;
  /** Centre of the label, in % of the drawing. */
  x: number;
  y: number;
  who: string;
  /** One letter for the speaker's badge, and its colour. */
  mark: string;
  tint: string;
  says: string;
  actions: HollowAction[];
  badge?: HollowBadge;
};

export type HollowRoom = {
  /** The drawing; none yet: a placeholder shows, with the labels where the drawing will put things. */
  art?: string;
  /** The drawing's width / height. */
  aspect: number;
  /** Which part of the drawing stays in view when a phone trims its sides (0 left, 0.5 centre). */
  focus: number;
  alt: string;
  sub: string;
  spots: HollowSpot[];
};

export type HollowPlace = {
  id: string;
  name: string;
  /** The line under the name on the street. */
  who: string;
  /** Its name tag under the building, not over the roof (up the hill, where the town's header sits). */
  tagBelow?: boolean;
  /** Tap area on Main Street, in % of the drawing. A place with no building drawn yet has w = 0: a label alone. */
  x: number;
  y: number;
  w: number;
  h: number;
  room?: HollowRoom;
  /** No room of its own: tapping Go inside opens this. */
  go?: HollowGo;
  /** Not open yet. */
  soon?: string;
  /** A gear shop's place in the market, said on its door: cheapest, everyday, top-end. */
  tier?: string;
  /** Closed to you until this Hunt level (shown on the street: "Opens at level 4"). */
  opensAt?: number;
};

export const MAIN_STREET = { art: "/hollow-creek/main-street.webp", night: "/hollow-creek/main-street-night.webp", aspect: 720 / 1280 };

/** Buildings drawn separately and set on Main Street (centre and width in % of the drawing). */
export const ADDED_BUILDINGS = [
  { id: "terry", art: "/hollow-creek/terry-outside.webp", x: 47, y: 21.5, w: 20, alt: "Terry's shack up the hill, with an antenna and a satellite dish" },
  { id: "proshop", art: "/hollow-creek/proshop-outside.webp", x: 72, y: 84, w: 30, alt: "The Squatchmaster Pro Shop: a brand-new white store with gold-framed windows full of lit glass cases, a spotlight on a blank black sign, and a red carpet up the steps" },
  { id: "truck", art: "/hollow-creek/truck-stop-outside.webp", x: 20, y: 84, w: 30, alt: "The truck stop where the road leaves town: a diner, two gas pumps and a parked semi" },
];

/** The townsfolk's portraits, by the name a spot's speaker starts with. */
const PORTRAITS: [string, string][] = [
  ["Luann", "luann"], ["Dr. Eleanor Halvorsen", "halvorsen"], ["Hal Brandt", "hal"], ["Bev Calloway", "bev"], ["Bernard Pines", "bernard"],
  ["Vance Kettle", "vance"], ["Sue Marsh", "sue"], ["Gordon Pike", "gordon"], ["Walt Embry", "walt"], ["Terry Vasquez", "terry"], ["Nancy", "nancy"], ["Brock", "brock"],
];
export const portraitOf = (who: string) => {
  const hit = PORTRAITS.find(([name]) => who.startsWith(name));
  return hit ? `/hollow-creek/portrait-${hit[1]}.webp` : null;
};

/** How each of them sounds when they talk (1 is middling, lower is deeper). A custom voice file is voice-<id>.mp3. */
const PITCH: Record<string, number> = { luann: 1.15, halvorsen: 1.05, hal: 0.72, bev: 0.95, bernard: 0.85, vance: 1.3, sue: 1.1, gordon: 0.9, walt: 0.78, terry: 0.95, nancy: 1.0 };
export const voiceOf = (who: string): { id: string | null; pitch: number } => {
  const hit = PORTRAITS.find(([name]) => who.startsWith(name));
  return hit ? { id: hit[1], pitch: PITCH[hit[1]] ?? 1 } : { id: null, pitch: 1 };
};

const game = (id: GameId): HollowGo => ({ to: "game", game: id });

/** A Hunt screen opened from town: its name and a line under it, drawn on the town's paper (no Basecamp tabs). */
const TOWN_SCREENS: Record<string, [string, string]> = {
  "money:wallet": ["Your wallet", "Bounty Bucks, film, and what you owe"],
  "money:critter": ["Critter", "What everyone’s posting"],
  "money:friends": ["The photo desk", "Sell, grade and list your photos"],
  "money:markets": ["First Bank", "Shares, the index, funds and brokers"],
  "money:shops": ["The outfitters", "Gear for the field"],
  "money:shops:insurance": ["Sasquatch Mutual", "Policies and claims for your gear"],
  "money:shops:reviews": ["Reviews", "What folks think of the gear"],
  "money:shops:brands": ["Brand deals", "Sponsors who want your photos"],
  "money:shops:bench": ["The repair bench", "Fix broken gear"],
  "money:shops:pets": ["Pet shop", "Food, toys and gear"],
  "money:jobs": ["Contracts", "Jobs from the Bureau"],
  "money:jobs:wanted": ["Wanted", "Bounties on the ones nobody’s caught on film"],
  "money:jobs:hoaxes": ["Hoax files", "Known fakes, and your name in them"],
  "money:jobs:night": ["Recordings", "Night sounds to listen to and sell"],
  "town:story": ["The story so far", "What’s happening in Hollow Creek"],
  "town:places": ["Around town", "Where the story’s happening"],
  "town:list": ["Squatchslist", "Leads, trades and photos for sale"],
  "town:people": ["Who’s around", "The townsfolk"],
  "station:home": ["Your station", "Your room and your things"],
  "station:pets": ["Your pets", "How they’re doing, and who comes along"],
  "station:shop": ["Furniture", "For your room (and your pets’ comfort)"],
  "station:research": ["Your research", "What the Bureau’s taught you"],
  "station:trophies": ["Trophies", "What you’ve earned"],
  bag: ["Your bag", "What you’re carrying"],
  craft: ["Workshop and stove", "Build trail cams and lenses, cook bait"],
};
export function townScreen(go: Extract<HollowGo, { to: "basecamp" }>): { title: string; sub: string } {
  const k = go.key ?? go.tab;
  const hit = TOWN_SCREENS[`${k}:${go.view ?? ""}:${go.sub ?? ""}`] ?? TOWN_SCREENS[`${k}:${go.view ?? ""}`] ?? TOWN_SCREENS[k] ?? ["Hollow Creek", ""];
  return { title: hit[0], sub: hit[1] };
}
const money = (view: string, sub?: string): HollowGo => ({ to: "basecamp", tab: "money", key: "money", view, sub });
const town = (view: string, sub?: string): HollowGo => ({ to: "basecamp", tab: "town", key: "town", view, sub });
const station = (view: string, sub?: string): HollowGo => ({ to: "basecamp", tab: "station", key: "station", view, sub });

const LUANN = { who: "Luann", mark: "L", tint: "#8a3b2e" };
const HALVORSEN = { who: "Dr. Eleanor Halvorsen", mark: "H", tint: "#2f4a5a" };
const HAL = { who: "Hal Brandt", mark: "H", tint: "#7d6c4a" };
const BROCK = { who: "Brock, Senior Gear Consultant", mark: "B", tint: "#1f2328" };
const BEV = { who: "Bev Calloway", mark: "B", tint: "#5a3a22" };
const PINES = { who: "Bernard Pines, Ponzi Pines Capital", mark: "B", tint: "#6e1426" };
const PIKE = { who: "Gordon Pike, claims adjuster", mark: "G", tint: "#6b5a3a" };
const WALT = { who: "Walt Embry, editor", mark: "W", tint: "#4a4740" };

export const PLACES: HollowPlace[] = [
  {
    id: "courier",
    name: "Creek Courier",
    who: "The story so far",
    x: 11.1, y: 21.1, w: 22.9, h: 14.6,
    room: {
      art: "/hollow-creek/courier.webp",
      aspect: 16 / 9,
      focus: 0.3,
      alt: "The Creek Courier inside: a wall of back-issue drawers with one padlocked, the editor's desk with a typewriter and a front-page mockup, and a big iron printing press",
      sub: "Hollow Creek’s paper. Out every morning, mostly.",
      spots: [
        { id: "desk", name: "Front page", x: 33.8, y: 72.4, ...WALT, badge: "papers",
          says: "Tomorrow’s front page is whatever you bring me. Make it something better than a blurry raccoon.",
          actions: [
            { label: "Today’s papers", note: "The latest editions", go: { to: "papers" } },
            { label: "The story so far", note: "Chapters and what’s happening in town", go: town("story") },
          ] },
        { id: "press", name: "Printing press", x: 63.3, y: 49.4, who: "The printing press", mark: "P", tint: "#2e2c27",
          says: "Ka-chunk. Ka-chunk. It prints the morning edition at 4 a.m. and wakes up half of Main Street doing it.",
          actions: [{ label: "Look closer", note: "Today’s plate", go: { to: "reveal", text: "Tomorrow’s headline, backwards in lead: “LOCAL MAN SEES THING.” Walt hasn’t picked the man yet." } }] },
        { id: "morgue", name: "Back issues", x: 20.6, y: 28.2, ...WALT,
          says: "Every edition since 1911. The 1967 drawer is locked. Don’t ask about the 1967 drawer.",
          actions: [
            { label: "The 1967 drawer", note: "It’s locked", go: { to: "reveal", text: "Padlocked. Someone has scratched “ASK BEV” into the brass." } },
          ] },
      ],
    },
  },
  {
    id: "bureau",
    name: "The Bureau",
    who: "Dr. Halvorsen: jobs, research",
    x: 63.9, y: 21.1, w: 27.8, h: 15.6,
    room: {
      art: "/hollow-creek/bureau.webp",
      aspect: 1.5,
      focus: 0.5,
      alt: "The Bureau inside: a job board with red string, wanted posters, a lab bench with footprint casts, filing cabinets, a photo light table and a wall of agent photos",
      sub: "Bureau of Cryptozoology, Hollow Creek office",
      spots: [
        { id: "board", name: "Job board", x: 23.9, y: 23.8, ...HALVORSEN,
          says: "Contracts come in overnight. The ones that pay well usually mean somebody up the chain is nervous.",
          actions: [{ label: "Contracts", note: "Take a job, or turn one in", go: game("jobs") }] },
        { id: "wanted", name: "Wanted posters", x: 73.7, y: 15.3, who: "Wanted posters", mark: "W", tint: "#8a3b2e",
          says: "Faded posters, new ones tacked over the old. One bounty has been up since 1987.",
          actions: [{ label: "Wanted", note: "Bounties on the ones nobody’s caught on film", go: money("jobs", "wanted") }] },
        { id: "lab", name: "The lab", x: 76.1, y: 40, ...HALVORSEN,
          says: "Every sample you bring back teaches us something. Pick what to study next, and I’ll have notes by morning.",
          actions: [{ label: "Halvorsen’s notebook", note: "Dr. Halvorsen’s field notebook", go: game("notebook") }] },
        { id: "hoax", name: "Hoax files", x: 33.3, y: 51.8, who: "Sue Marsh, consulting skeptic", mark: "S", tint: "#5d646b",
          says: "They pay me to say “that’s a dog.” It’s the best job I’ve ever had.",
          actions: [{ label: "Hoax files", note: "Known fakes, and who made them", go: money("jobs", "hoaxes") }] },
        { id: "desk", name: "Photo desk", x: 24.3, y: 68.2, who: "The photo desk", mark: "P", tint: "#77705f",
          says: "Every photo agents have filed, yours and your friends’, in drawers by state.",
          actions: [{ label: "The photo desk", note: "Sell, grade and list your photos", go: money("friends") }] },
        { id: "wall", name: "The wall", x: 77.6, y: 75.9, who: "The wall", mark: "R", tint: "#3f5a3c",
          says: "Agent photos pinned by rank. Yours is on there somewhere.",
          actions: [{ label: "Your level", note: "Your Bureau ID and the friends board", go: { to: "level" } }] },
      ],
    },
  },
  {
    id: "terry",
    name: "Terry’s shack",
    who: "Up the hill: trail cams",
    x: 37, y: 15.8, w: 20, h: 11.4,
    tagBelow: true,
    room: {
      art: "/hollow-creek/terry.webp",
      aspect: 16 / 9,
      focus: 0.3,
      alt: "Terry's shack: a wall of little TV monitors, a desk of tapes and recorders, and trail cams waiting to go out",
      sub: "Terry Vasquez watches the woods for a living",
      spots: [
        { id: "monitors", name: "Monitors", x: 25, y: 24, who: "Terry Vasquez", mark: "T", tint: "#3f3524", badge: "cams",
          says: "Fourteen cameras, fourteen screens, one chair. I see everything. Mostly deer. Deer do not respect privacy.",
          actions: [{ label: "Trail cams", note: "What they caught, and placing new ones", go: { to: "cams" } }] },
        { id: "tapes", name: "Tape desk", x: 57, y: 70, who: "Terry Vasquez", mark: "T", tint: "#3f3524",
          says: "Night recordings. Put headphones on and tell me what that is at the four-minute mark. Go on.",
          actions: [{ label: "Recordings", note: "Night sounds to listen to and sell", go: money("jobs", "night") }] },
      ],
    },
  },
  {
    id: "diner",
    name: "Luann’s Diner",
    who: "Card table and Squatchslist",
    x: 10.4, y: 35.9, w: 24.3, h: 9.4,
    room: {
      art: "/hollow-creek/diner.webp",
      aspect: 1.5,
      focus: 0.5,
      alt: "Luann's Diner inside: the counter and pie case, a corkboard, red booths by the windows, and a round card table",
      sub: "Open till ten. Pie of the day: cherry.",
      spots: [
        { id: "counter", name: "The counter", x: 24.7, y: 45.3, ...LUANN,
          says: "Coffee’s on the house if you tell me what you saw. Dale swears last night’s lights were a drone. Dale is wrong.",
          actions: [
            { label: "Who’s around", note: "The townsfolk", go: town("people") },
            { label: "Around town", note: "Where the story’s happening", go: town("places") },
          ] },
        { id: "board", name: "Corkboard", x: 50.2, y: 17.6, who: "The corkboard", mark: "S", tint: "#77705f",
          says: "Squatchslist, pinned up by hand. Half the cards are in Plaster Pete’s handwriting.",
          actions: [{ label: "Squatchslist", note: "Leads, trades and photos for sale", go: game("corkboard") }] },
        { id: "cards", name: "Card table", x: 51.4, y: 70.6, who: "Nancy, between shifts", mark: "N", tint: "#6a4528", badge: "cards",
          says: "Deal me in. Loser buys the pie. And no Retraction on my Mothman this time.",
          actions: [
            { label: "Play Sightings", note: "Decks, packs and a game", go: { to: "cards" } },
            { label: "Play for stakes", note: "Against the regulars, up to three games a day", go: game("wagers") },
          ] },
        { id: "booths", name: "The booths", x: 76.1, y: 45.3, ...BEV,
          says: "You look like a person who needs a dog. Come by the rescue when you get a minute.",
          actions: [{ label: "Look closer", note: "Bev’s booth", go: { to: "reveal", text: "A coffee gone cold and a flyer: “ADOPT, DON’T SHOP. Animal rescue, end of Main.”" } }] },
      ],
    },
  },
  {
    id: "hardware",
    name: "Brandt Hardware",
    who: "Hal: gear and repairs",
    tier: "Everyday gear",
    x: 56.2, y: 36.7, w: 27.1, h: 10.2,
    room: {
      art: "/hollow-creek/hardware.webp",
      aspect: 1.5,
      focus: 0.5,
      alt: "Brandt Hardware inside: shelves of lanterns, rope and trail cams, a repair bench with a lantern under a lamp, and a counter with a register and binoculars",
      sub: "Hal Brandt, proprietor since 1979",
      spots: [
        { id: "shelves", name: "Gear shelves", x: 25.1, y: 27.6, ...HAL,
          says: "Trail cams on the left, lanterns on the right. The night-vision stuff is behind the counter, because people kept testing it in the bathroom.",
          actions: [{ label: "Hardware shop", note: "Plain gear and the names Hal trusts", go: game("hardware") }] },
        { id: "bench", name: "Repair bench", x: 72.9, y: 35.9, ...HAL, badge: "repairs",
          says: "Bring me what you broke. Whatever you dropped it on, don’t drop it on that again.",
          actions: [{ label: "Repairs", note: "Fix broken gear", go: money("shops", "bench") }] },
        { id: "counter", name: "The counter", x: 49, y: 68.2, ...HAL,
          says: "Ask around before you buy. Folks in this town have opinions about lanterns.",
          actions: [
            { label: "Consumer Squatch Reports", note: "Every brand rated, on the magazine rack", go: game("reports") },
            { label: "Reviews", note: "What folks think of the gear", go: money("shops", "reviews") },
          ] },
      ],
    },
  },
  {
    id: "mutual",
    name: "Sasquatch Mutual",
    who: "Gear insurance",
    opensAt: 2,
    x: 6.9, y: 46.1, w: 22.2, h: 15.6,
    room: {
      art: "/hollow-creek/mutual.webp",
      aspect: 16 / 9,
      focus: 0.35,
      alt: "Sasquatch Mutual inside: a brochure rack, framed photos of strange claims, a claims desk with a typewriter, and a crushed camera in an evidence bag",
      sub: "Insuring the uninsurable since 1962",
      spots: [
        { id: "desk", name: "Claims desk", x: 45.5, y: 55.9, ...PIKE,
          says: "So the camera was crushed by “a large, hairy individual.” Was he a policyholder? Then I’m afraid that’s an act of Squatch.",
          actions: [{ label: "Insurance", note: "Policies and claims for your gear", go: money("shops", "insurance") }] },
        { id: "rack", name: "Policy rack", x: 22.7, y: 35.3, ...PIKE,
          says: "Basic covers drops and drowning. Gold covers “unexplained events.” Nobody has ever successfully claimed Gold.",
          actions: [{ label: "Look closer", note: "The fine print", go: { to: "reveal", text: "Policy 7(c): “Acts of Sasquatch are covered. Acts of Bigfoot are a separate rider.”" } }] },
        { id: "wall", name: "Wall of claims", x: 57.4, y: 18.8, who: "The wall of claims", mark: "W", tint: "#77705f",
          says: "Framed photos of the strangest claims ever paid. A tent folded into a perfect square. A canoe up a tree. A trail cam that photographed itself.",
          actions: [{ label: "Look closer", note: "The canoe one", go: { to: "reveal", text: "The canoe is forty feet up a pine. The claim form says “wind.” Someone has added “(it was not wind)” in pencil." } }] },
      ],
    },
  },
  {
    id: "bank",
    name: "First Bank",
    who: "Ponzi Pines is upstairs",
    x: 69.4, y: 47.3, w: 25.7, h: 12.9,
    room: {
      art: "/hollow-creek/bank.webp",
      aspect: 1,
      focus: 0.5,
      alt: "The bank lobby: a brass ticker board, a curving staircase up to a fancy door, a broker's desk spilling ticker tape, and an open vault",
      sub: "Ponzi Pines Capital, second floor",
      spots: [
        { id: "ticker", name: "Ticker board", x: 44.9, y: 18.7, who: "The ticker board", mark: "T", tint: "#5d646b",
          says: "Brass letters click over all day. The Cryptid Index jumps on every rumor in town.",
          actions: [
            { label: "The Exchange", note: "Stocks on the board; the teller sells what you make, at today’s price", go: game("exchange") },
          ] },
        { id: "kettle", name: "Kettle’s desk", x: 23.6, y: 63.8, who: "Vance Kettle, broker", mark: "V", tint: "#2b3946",
          says: "Sit, sit. I’ve got a feeling about Mothman futures. A strong feeling. Sign here.",
          actions: [{ label: "Brokers", note: "Let someone else trade for you", go: money("markets", "brokers") }] },
        { id: "stairs", name: "Stairs up", x: 59.5, y: 46.9, ...PINES,
          says: "Returns? Guaranteed. How? Proprietary. Can you see the books? Ha! Next question.",
          actions: [{ label: "Hedge funds", note: "Ponzi Pines and the others", go: money("markets", "funds") }] },
        { id: "vault", name: "The vault", x: 85.6, y: 56.7, ...PINES,
          says: "Empty? It’s not empty, it’s liquid. The money is out there, working. Abroad. In several places. Please stop looking in the vault.",
          actions: [{ label: "Look closer", note: "Something’s taped to the back wall", go: { to: "reveal", text: "An index card, taped up crooked: “IOU everything. — B.P.”" } }] },
      ],
    },
  },
  {
    id: "rescue",
    name: "Animal rescue",
    who: "Bev: pets",
    opensAt: 2,
    x: 68.8, y: 60.2, w: 22.9, h: 14.8,
    room: {
      art: "/hollow-creek/rescue.webp",
      aspect: 1,
      focus: 0.5,
      alt: "Bev's animal rescue inside: wooden kennels with a sleepy beagle and a cat, a supply shelf, a wood stove and Bev's desk with her ranger hat",
      sub: "Bev Calloway, retired ranger",
      spots: [
        { id: "kennels", name: "Kennels", x: 25.6, y: 47.4, ...BEV,
          says: "That one came in Tuesday. Nose like a bloodhound, brain like a lemon. You two would get along.",
          actions: [{ label: "Adopt a pet", note: "Who’s looking for a home", go: game("kennels") }] },
        { id: "shelf", name: "Supplies", x: 80, y: 23.3, ...BEV,
          says: "Food, leashes, a sweater for the cat if you’re that kind of person. No judgment. Some judgment.",
          actions: [{ label: "Pet shop", note: "Food, toys and gear", go: money("shops", "pets") }] },
        { id: "desk", name: "Bev’s desk", x: 51.3, y: 70.5, ...BEV,
          says: "Thirty years a ranger. I’ve seen things in those woods. Mostly raccoons. Not only raccoons.",
          actions: [{ label: "Look closer", note: "Bev’s desk", go: { to: "reveal", text: "Adoption forms, a jar of biscuits, and a note: “Pets you take home live at your station. Visit them there.”" } }] },
      ],
    },
  },
  {
    id: "proshop",
    name: "Squatchmaster Pro Shop",
    who: "Brock: the serious gear",
    tier: "Top-end gear",
    opensAt: 3,
    x: 58, y: 76.5, w: 28, h: 15,
    room: {
      art: "/hollow-creek/proshop.webp",
      aspect: 1.5,
      focus: 0.62,
      alt: "The Squatchmaster Pro Shop inside: glass cases of binoculars, thermal and night-vision cameras on wooden plinths under spotlights, a red rug, two big posters of a tall hairy figure in a spotlight, and Brock's counter with a register",
      sub: "Squatchmaster · the new place on Main",
      spots: [
        { id: "cases", name: "Glass cases", x: 36, y: 56, ...BROCK,
          says: "Every case is lit from above, chief. That's not for you. That's for the gear.",
          actions: [{ label: "Pro shop", note: "Squatchmaster, Night Owl, Spooky Signals, Pete's", go: game("proshop") }] },
        { id: "counter", name: "Brock's counter", x: 81, y: 47, ...BROCK,
          says: "Squatchmaster's on the Exchange, you know. Buy the gear, buy the stock. That's called synergy.",
          actions: [
            { label: "Brand deals", note: "Sponsors who want your photos", go: money("shops", "brands") },
          ] },
      ],
    },
  },
  {
    id: "station",
    name: "Your station",
    who: "Your room, kitchen and pets",
    x: 10.4, y: 62.5, w: 20.1, h: 14.1,
    go: station("home"),
  },
  {
    id: "truck",
    name: "Truck stop",
    who: "Nancy: the Long Road starts here",
    tier: "Cheapest gear (Cheapskate)",
    x: 5, y: 76.5, w: 30, h: 15,
    room: {
      art: "/hollow-creek/truck-stop.webp",
      aspect: 16 / 9,
      focus: 0.3,
      alt: "The truck stop diner counter, a big highway map on the wall, and the road out of town through the window",
      sub: "Nancy Greer’s place, where the highway starts",
      spots: [
        { id: "counter", name: "Nancy", x: 32, y: 56, who: "Nancy Greer", mark: "N", tint: "#6a4528",
          says: "Everybody who leaves Hollow Creek stops here first. Fill the tank, take a coffee for the road, and mind the Silver Bridge.",
          actions: [{ label: "The Long Road", note: "Plan a leg: real places near you, on foot, by bike or by car", go: { to: "road" } }] },
        { id: "rack", name: "Cheapskate Outdoors", x: 45, y: 36, who: "Rhonda, register", mark: "R", tint: "#c41e3a",
          says: "Cheapskate's in the back of the truck stop now. Pegboard, bargain bin, and a few things behind the register.",
          actions: [
            { label: "Shop Cheapskate", note: "Cheap gear, a bargain bin, and whatever's behind the glass", go: game("cheapskate") },
          ] },
        { id: "map", name: "Highway map", x: 26, y: 20, who: "The highway map", mark: "M", tint: "#45301c",
          says: "Pins all the way to the coast. Somebody drew a little coyote at Route 66, with sunglasses.",
          actions: [{ label: "Look closer", note: "At the coyote", go: { to: "reveal", text: "Under the coyote, in ballpoint: “He’ll want a ride. Let him drive.”" } }] },
      ],
    },
  },
];

export const placeBadge = (p: HollowPlace, counts: HollowCounts) =>
  p.id === "terry" ? (counts.cams ?? 0) : p.id === "station" ? (counts.dish ?? 0) : (p.room?.spots ?? []).reduce((n, s) => n + (s.badge ? (counts[s.badge] ?? 0) : 0), 0);

/**
 * The town is the Hunt's main screen: opening the Hunt lands in Hollow Creek, and Head out hunting
 * goes to the map. ?townfirst=0 opens on the map instead on this phone (=1 undoes that); the browser
 * tests' server starts with it off (VITE_HUNT_TOWN_FIRST=0), and the town's own tests turn it on.
 */
export function townFirst(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(location.search).get("townfirst");
    if (q === "1" || q === "0") localStorage.setItem("hunt-town-first", q);
    const kept = localStorage.getItem("hunt-town-first");
    if (kept === "1") return true;
    if (kept === "0") return false;
  } catch {
    /* private mode: fall through */
  }
  return import.meta.env.VITE_HUNT_TOWN_FIRST !== "0";
}

/** Basecamp opens Hollow Creek, in every app. ?hollowcreek=0 goes back to the classic sheet on this phone (=1 undoes that). */
export function hollowCreekOn(_testApp: boolean): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(location.search).get("hollowcreek");
    if (q === "1" || q === "0") localStorage.setItem("hunt-hollow-creek", q);
    const kept = localStorage.getItem("hunt-hollow-creek");
    if (kept === "1") return true;
    if (kept === "0") return false;
  } catch {
    /* private mode: fall through */
  }
  // The browser tests' server starts with it off (most of them drive the classic Basecamp); ?hollowcreek=1 turns it on.
  return import.meta.env.VITE_HUNT_HOLLOW_CREEK !== "0";
}

/** Whether a place is open to you yet (the browser tests set hunt-town-all-open to walk in anywhere). */
export function placeOpen(p: HollowPlace, level: number) {
  if (!p.opensAt || level >= p.opensAt) return true;
  try {
    return localStorage.getItem("hunt-town-all-open") === "1";
  } catch {
    return false;
  }
}

/** Screens that live at your station (its room and menu open them). */
const STATION_GAMES: GameId[] = ["darkroom", "computer", "catalog"];
const STATION_TABS = new Set(["craft", "bag", "station"]);

/**
 * Which building a screen is in (the room whose door opens it), or null for one that isn't anywhere
 * in particular (your phone's apps, the field guide). Going there from somewhere else in town shows
 * you walking over (hollow-creek.tsx Arrival).
 */
export function homeOf(go: Exclude<HollowGo, { to: "reveal" }>): HollowPlace | null {
  const station = PLACES.find((p) => p.id === "station") ?? null;
  if (go.to === "game" && STATION_GAMES.includes(go.game)) return station;
  if (go.to === "shelf") return station;
  if (go.to === "basecamp" && STATION_TABS.has(go.tab)) return station;
  if (go.to === "game" && (go.game === "stocks" || go.game === "murkari")) return null;
  for (const p of PLACES)
    for (const sp of p.room?.spots ?? [])
      for (const a of sp.actions) {
        const g = a.go;
        if (g.to !== go.to) continue;
        if (g.to === "game" && go.to === "game" && g.game === go.game) return p;
        if (g.to === "basecamp" && go.to === "basecamp" && g.tab === go.tab && (g.view ?? "") === (go.view ?? "") && (g.sub ?? "") === (go.sub ?? "")) return p;
        if (g.to !== "game" && g.to !== "basecamp") return p;
      }
  // The bank's tabs (index, funds, brokers) all live at First Bank.
  if (go.to === "basecamp" && go.tab === "money" && go.view === "markets") return PLACES.find((p) => p.id === "bank") ?? null;
  return null;
}
