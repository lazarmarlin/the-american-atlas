/**
 * The cast: the people of Hollow Creek, the little town at the heart of the hunt's world. They're the
 * same people who post on Critter (each has a Critter account, by handle), turn up in the running
 * storylines (storylines.ts), and have histories with each other. Basecamp → Town → People.
 *
 * Portraits are glyphs named cast-<id> (art/glyphs); until one's drawn, their emoji stands in.
 */
import type { SupplyKind } from "@/lib/hunt-supplies";

export type CastId = "luann" | "dale" | "bev" | "halvorsen" | "pam" | "terry" | "nancy" | "otis" | "hal" | "sue" | "pete" | "bernard" | "vance";

export type Person = {
  id: CastId;
  name: string;
  /** Their Critter handle (critter.ts or /critter/accounts). */
  handle: string;
  emoji: string;
  /** What they do, in a few words. */
  role: string;
  /** Where to find them. */
  haunt: string;
  /** A paragraph about them. */
  bio: string;
  /** A few things everyone in town knows. */
  history: string[];
  /** How they get on with the others. */
  ties: { who: CastId; how: string }[];
  /** Something they'd say. */
  quote: string;
  /**
   * Asking them about a story (storylines.ts): where to find them (a kind of real place near you,
   * one of the hunt's supply places) and what they want for it (an item from your bag, used up).
   */
  ask: { at: SupplyKind[]; atWords: string; wants: string; wantsWords: string; line: string };
};

export const TOWN = "Hollow Creek";

export const CAST: Person[] = [
  {
    id: "luann",
    name: "Luann Pruitt",
    handle: "LuannsDiner",
    emoji: "🍳",
    role: "Owns Luann's Diner",
    haunt: "Behind the counter at Luann's, 5 AM to 9 PM",
    bio: "Luann has run the diner on Main Street for twenty-six years, since her dad Walt handed her the spatula. Sightings get you a free refill, a good one gets you pie, and the corkboard by the register has more blurry photos on it than the Bureau's archive. If something happened in Hollow Creek, Luann heard about it before breakfast.",
    history: ["Names the pie specials after whatever was seen that week (\"Mothman Meringue\" is a classic).", "Has never once believed her brother's alibi, and has covered for him every time.", "Keeps a booth (number three) reserved for whoever's chasing the story of the week."],
    ties: [
      { who: "dale", how: "Her little brother. She loves him. She's tired." },
      { who: "otis", how: "Her late dad's best friend; he still gets his coffee for free." },
      { who: "bernard", how: "He keeps trying to get her to \"invest the diner.\" She keeps refilling his cup slower." },
    ],
    quote: "Tell me what you saw and I'll tell you if it's on the menu.",
    ask: { at: ["meat", "flour", "sugar"], atWords: "a diner, café or bakery", wants: "ing:sugar", wantsWords: "a bag of sugar", line: "Her regulars are in every diner in the county. Bring sugar: she's baking for the whole town." },
  },
  {
    id: "dale",
    name: "Dale Pruitt",
    handle: "daleridge",
    emoji: "🧔",
    role: "Out on the ridge, mostly",
    haunt: "The ridge road, or the end of the counter at Luann's",
    bio: "In the spring of 2019 a very convincing Bigfoot was filmed crossing Route 9, and Hollow Creek made the national news for a week. It was Dale, in a rented suit. He has spent every day since insisting that he only did it once, and that the thing he saw the week before was real. Nobody believes him. He still goes out every night.",
    history: ["\"The Dale situation\" (2019): the Route 9 footage. Still the town's most-watched video.", "Rented the suit from Hal, who has never let him forget the late fee.", "Swears he's seen the real thing three times since. Has photos of one of them. It's a stump."],
    ties: [
      { who: "luann", how: "His big sister, who feeds him and doesn't believe a word." },
      { who: "sue", how: "Skeptic Sue has posted \"It was Dale\" under every sighting since 2019. It's personal." },
      { who: "halvorsen", how: "The Bureau's report on Route 9 has his name in it eleven times." },
    ],
    quote: "That was ONE time.",
    ask: { at: ["meat"], atWords: "a restaurant", wants: "ing:meat", wantsWords: "some meat", line: "He's at the end of a counter somewhere, hungry. He talks better fed." },
  },
  {
    id: "bev",
    name: "Bev Calloway",
    handle: "RangerBev_Ret",
    emoji: "🌲",
    role: "Park ranger, retired",
    haunt: "The fire tower trail at dawn",
    bio: "Thirty-one years with the park service, most of them on the ridge above Hollow Creek. Bev has pulled hikers out of ravines, talked a bear off a picnic table and filed more \"unusual wildlife\" reports than anyone in the state. She doesn't believe in much. She also doesn't say what she saw in 1994.",
    history: ["Taught half the town to read tracks, including Terry, who still calls her \"Ranger.\"", "Keeps a logbook of every strange report since 1991. Will not let anyone read 1994.", "Most of the things she's seen were elk. She says so, often."],
    ties: [
      { who: "terry", how: "Her old trainee. She's proud of him and thinks nine trail cams is too many." },
      { who: "nancy", how: "Nancy calls her when something's out by the truck stop at 3 AM. Bev always answers." },
      { who: "sue", how: "They agree it was usually an elk. They disagree loudly about the rest." },
    ],
    quote: "Most of the time it's an elk. I'll tell you when it isn't.",
    ask: { at: ["night-vision", "binoculars"], atWords: "a ranger station, visitor center or lookout", wants: "ing:produce", wantsWords: "some fresh produce", line: "She still checks in with the rangers. Bring something for the trail." },
  },
  {
    id: "halvorsen",
    name: "Dr. Eleanor Halvorsen, BCZ",
    handle: "DrHalvorsenBCZ",
    emoji: "🔬",
    role: "The Bureau's cryptozoologist",
    haunt: "The Bureau field office over the post office",
    bio: "A Bureau-certified cryptozoologist with two doctorates and a field office the size of a closet. Dr. Halvorsen authenticates the photos you sell, writes the reports nobody reads, and runs the Bureau's entire regional budget, which is a bicycle and a filing cabinet. She will not be commenting on the Dale situation.",
    history: ["Wrote the Bureau's 214-page report on the Route 9 footage. The conclusion is one word.", "Has applied for a Bureau drone four years running. Has been told \"next year\" four times.", "Secretly keeps Luann's Mothman Meringue in the evidence fridge."],
    ties: [
      { who: "pam", how: "Every Bureau permit goes through Pam. Every one comes back with a typo circled." },
      { who: "dale", how: "Her most-cited case. She has never once said his name out loud." },
      { who: "pete", how: "Pete brings her plaster casts weekly. She has a whole shelf labelled \"Pete (cracked).\"" },
    ],
    quote: "I'll need it in writing, in triplicate, and in focus.",
    ask: { at: ["newspaper"], atWords: "a post office or newsstand", wants: "gear:newspaper", wantsWords: "an old newspaper", line: "The Bureau's office is over a post office. Bring an old newspaper for the archive." },
  },
  {
    id: "pam",
    name: "Pam Whitlock",
    handle: "CountyClerkPam",
    emoji: "📋",
    role: "County clerk",
    haunt: "Window 2 at the county building",
    bio: "Pam processes every permit in the county: fishing, burning, parades, and, increasingly, \"nocturnal wildlife observation.\" She knows who applied for what, when, and why it was denied, and she can't tell you. Officially. Unofficially, ask her about the time someone applied to hold a séance in the courthouse.",
    history: ["Has a permit on file for a Bigfoot crossing sign. She approved it. It's popular.", "Won't say who applies for what. Will say it with her eyebrows.", "Retiring \"next year,\" every year since 2015."],
    ties: [
      { who: "halvorsen", how: "Their permit wars are the stuff of legend. They have lunch together every Friday." },
      { who: "bernard", how: "He's filed nine permits this year. She has denied seven of them, beautifully." },
    ],
    quote: "I just process the permits. Why is there a permit for this.",
    ask: { at: ["newspaper"], atWords: "a post office or newsstand", wants: "ing:flour", wantsWords: "a bag of flour", line: "County business goes through the post office. She bakes for Friday lunch; flour helps." },
  },
  {
    id: "terry",
    name: "Terry Vasquez",
    handle: "TrailCamTerry",
    emoji: "📷",
    role: "Runs nine trail cams",
    haunt: "Out swapping SD cards before sunrise",
    bio: "Terry has nine trail cams strapped to trees around Hollow Creek and forty thousand photos of deer. And one that isn't. He won't post it until he's sure, and he's been not-sure for three years. If something moves in the woods at night, Terry's got it on a card somewhere.",
    history: ["Bev trained him as a volunteer when he was sixteen.", "Spends more on batteries than on groceries. Hal gives him a frequent-buyer card.", "The photo: frame 31,244. He'll show you. Someday."],
    ties: [
      { who: "bev", how: "His mentor. He still files his notes the way she taught him." },
      { who: "hal", how: "Hal's best customer, by a lot." },
      { who: "nancy", how: "They compare night notes: her truck stop, his cams." },
    ],
    quote: "Forty thousand deer. One that isn't.",
    ask: { at: ["trail-cam"], atWords: "an outdoor, hunting or farm store", wants: "ing:meat", wantsWords: "some meat (jerky for the stakeout)", line: "He's buying batteries, always. Bring jerky for the long nights." },
  },
  {
    id: "nancy",
    name: "Nancy Greer",
    handle: "NightShiftNancy",
    emoji: "🌙",
    role: "Overnights at the truck stop",
    haunt: "The register at the Route 9 truck stop, 10 PM to 6 AM",
    bio: "Nancy has worked nights at the truck stop out on Route 9 for eleven years. The 3 AM crowd is long-haul drivers, insomniacs and whatever's out past the floodlights. She sees the whole town's night: who's driving where, and when. She notices things. She writes them on receipts.",
    history: ["Keeps a shoebox of receipt-paper notes. It's the best sighting log in the county.", "Sold Dale the coffee on the night of the Route 9 footage. Saw the suit in his back seat.", "Calls Bev, not the sheriff. Bev shows up."],
    ties: [
      { who: "bev", how: "Her 3 AM phone call. The only one who answers." },
      { who: "terry", how: "Night-shift friends. She tells him where to point the cams." },
    ],
    quote: "Nothing good comes in after 2. Something interesting does.",
    ask: { at: ["meat", "sugar"], atWords: "a restaurant or café", wants: "ing:sugar", wantsWords: "a bag of sugar", line: "Her night-shift friends are in every coffee shop. Sugar for the coffee." },
  },
  {
    id: "otis",
    name: "Otis Beaumont",
    handle: "OldManRiverOtis",
    emoji: "🛶",
    role: "Has lived on the river seventy years",
    haunt: "His dock on the north bend",
    bio: "Otis was born in a house on the river and has never really left it. He knows every bend, every story and every family in Hollow Creek back four generations. He tells the old stories the way his grandmother told them, and he doesn't care if you believe him. Most of the town's legends started on his dock.",
    history: ["Was Walt Pruitt's best friend, and is Luann's unofficial uncle.", "Remembers when the quarry was dug, and why they stopped.", "Says he saw the lights over the quarry once before, in 1961. Says they weren't the same."],
    ties: [
      { who: "luann", how: "Walt's daughter. He's been watching out for her since she was born." },
      { who: "bev", how: "She's the only one who's read his notes. She took him seriously." },
    ],
    quote: "You don't believe me, that's fine. The river does.",
    ask: { at: ["fish"], atWords: "a pier or seafood place", wants: "ing:produce", wantsWords: "some fresh produce", line: "He's down by the water. He'll trade a story for something from the market." },
  },
  {
    id: "hal",
    name: "Hal Brandt",
    handle: "halshardware",
    emoji: "🔧",
    role: "Owns Brandt Hardware",
    haunt: "Brandt Hardware, aisle 7 (plaster, batteries, bait)",
    bio: "Hal sells the plaster, the batteries, the bait and the rope, and business has never been better. He keeps a running tally of what the town's buying, because a run on plaster means somebody found prints and a run on flashlights means somebody saw lights. He'll tell you what's selling. He won't tell you who bought it. Usually.",
    history: ["Rents out costumes at Halloween. Has rented exactly one gorilla suit outside October. You know to whom.", "Still has Dale's late fee on a sticky note by the register. $41.", "His sales board (\"PLASTER: SOLD OUT\") is how half the town hears about a sighting."],
    ties: [
      { who: "pete", how: "Pete buys plaster by the pallet. Hal named a shelf after him." },
      { who: "terry", how: "His best customer. Terry has a key to the battery cage." },
      { who: "dale", how: "Owed $41 since 2019." },
    ],
    quote: "Tell me what's selling and I'll tell you what's out there.",
    ask: { at: ["plaster-kit"], atWords: "a hardware or craft store", wants: "ing:fish", wantsWords: "some fish (for the bait counter)", line: "Every hardware store is Hal's kind of place. His bait counter is running low." },
  },
  {
    id: "sue",
    name: "Sue Marsh",
    handle: "owlsnotmonsters",
    emoji: "🦉",
    role: "The town skeptic",
    haunt: "Every Critter thread, within minutes",
    bio: "A retired biology teacher who has made it her mission to explain every Hollow Creek sighting with an owl, a bear, a reflection or Dale. She's right more often than anyone wants to admit. She's also out in the woods every weekend, which she says is \"for the birds.\"",
    history: ["Has replied \"It was Dale\" to 1,412 posts. Was right about four of them.", "Taught biology to half the town, including Terry and Pete. Gave Pete a C.", "Keeps a field guide to owls in her glovebox. Annotated."],
    ties: [
      { who: "dale", how: "Her nemesis. Neither of them would know what to do without the other." },
      { who: "pete", how: "Her former student. She grades his casts on Critter. Mostly C-minus." },
      { who: "bev", how: "Allies on elk. Rivals on everything else." },
    ],
    quote: "It was an owl. Or a bear. Or Dale.",
    ask: { at: ["binoculars"], atWords: "a lookout, bird blind or visitor center", wants: "ing:produce", wantsWords: "some fresh produce (for the birds)", line: "She's birdwatching, of course. Bring something for the feeders." },
  },
  {
    id: "pete",
    name: "Plaster Pete Kowalski",
    handle: "plasterpete",
    emoji: "🦶",
    role: "Casts every track he finds",
    haunt: "Kneeling in the mud somewhere",
    bio: "Pete has poured plaster into every suspicious print in the county, and some unsuspicious ones. Most of his casts crack. The ones that don't line his garage, his porch and, increasingly, his living room. He's convinced the perfect cast is out there, waiting.",
    history: ["Owns 340 casts. 296 are cracked. 12 are of his own boots.", "Brings the best ones to Dr. Halvorsen every Monday. She has a shelf for them.", "Got a C in Sue's biology class. Still brings it up."],
    ties: [
      { who: "hal", how: "Hal's plaster aisle exists because of Pete." },
      { who: "halvorsen", how: "His Monday appointment. She's never missed one." },
      { who: "sue", how: "His old teacher and his harshest critic. He wants her approval more than anything." },
    ],
    quote: "It's a perfect print. Give me twenty minutes and a bucket.",
    ask: { at: ["plaster-kit"], atWords: "a hardware or craft store", wants: "gear:plaster-kit", wantsWords: "a plaster cast kit", line: "He's stocking up on plaster. Bring him a kit and he'll talk all day." },
  },
  {
    id: "bernard",
    name: "Bernard Pines",
    handle: "PonziPines",
    emoji: "🌲",
    role: "Runs Ponzi Pines Capital",
    haunt: "Booth one at Luann's, in a pine-green blazer",
    bio: "Bernard arrived in Hollow Creek two years ago with a pine-green blazer, a firm handshake and a hedge fund that goes up every single day. He sponsors the Little League team, tips 30% and wants to talk to you about an opportunity. His fund has collapsed more than once. He says that's normal. He always seems to land on his feet.",
    history: ["His fund, Ponzi Pines Capital, posts steady gains every day. Don't ask how.", "Has filed nine permits this year with Pam, for things like \"a light show of investor confidence.\"", "Buys forty coffees to go most mornings, \"for the team.\" Nobody's met the team."],
    ties: [
      { who: "luann", how: "His favorite booth. She's his least favorite potential investor." },
      { who: "pam", how: "She's denied seven of his permits. He sends her flowers anyway." },
      { who: "halvorsen", how: "Offered to \"donate\" the Bureau a drone. She declined, in writing." },
      { who: "vance", how: "Vance Kettle has bet against him since the day he arrived. Bernard calls him \"the Grinch of Main Street.\" They argue on Critter daily." },
    ],
    quote: "Steady returns. Every single day. Don't ask how.",
    ask: { at: ["sugar"], atWords: "a café", wants: "ing:sugar", wantsWords: "a bag of sugar", line: "He holds meetings in cafés. A gift (sugar) opens the conversation." },
  },
  {
    id: "vance",
    name: "Vance Kettle",
    handle: "KettleCalls",
    emoji: "🫖",
    role: "Runs Kettle & Co., a discount brokerage",
    haunt: "Upstairs from Brandt Hardware, at a desk with three monitors and a kettle",
    bio: "Vance traded on the floor in Chicago for twenty years, retired to Hollow Creek for the quiet, and lasted six weeks before he opened a brokerage over the hardware store. He's a short seller: he bets on things going down, and he's usually right. He's been betting against Ponzi Pines Capital since the day Bernard Pines rolled into town, and he will tell you why, at length, with charts.",
    history: ["Was right about the last Ponzi Pines collapse, and the one before. Has the screenshots framed.", "Charges a dollar a trade and tells you exactly what you're paying. Considers this a personality.", "Drinks tea, not coffee, at Luann's. Brings his own kettle. Luann has asked him to stop."],
    ties: [
      { who: "bernard", how: "His nemesis. He's shorted Ponzi Pines through every era. They argue on Critter every single day." },
      { who: "hal", how: "His landlord. Pays rent on the first, and complains about the bell on the door downstairs." },
      { who: "luann", how: "She won't let him plug the kettle in. He won't stop bringing it." },
      { who: "pam", how: "Files a public records request about Bernard every month. She processes every one, with a straight face." },
    ],
    quote: "Everything goes down eventually. I just like to be there when it does.",
    ask: { at: ["plaster-kit", "trail-cam", "newspaper"], atWords: "a hardware store or a post office", wants: "gear:newspaper", wantsWords: "an old newspaper", line: "He reads the business pages of every paper he can find. Bring him one." },
  },
];

export const castById = new Map(CAST.map((p) => [p.id, p]));
export const castByHandle = new Map(CAST.map((p) => [p.handle.toLowerCase(), p]));
/** Their portrait, when it's been drawn. */
export const castGlyph = (id: CastId) => `cast-${id}`;
