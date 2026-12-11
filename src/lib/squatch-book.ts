/**
 * The townsfolk's Squatchslist posts, from the book: what goes up every day (squatch-desk.ts
 * ensureDay), with the AI's batch on top where it's set up. Enough of them that a section doesn't
 * repeat itself for a couple of weeks.
 *
 * `item`: what's for sale or wanted (bag gear "gear:<kind>", ingredients "ing:<kind>", or used camera
 * kit "spare:<kind>:plain"). `pic`: a picture for a post with nothing to sell (a glyph name, or a
 * track print "print-<name>"). Prices are in dollars.
 */
import type { Section } from "@/lib/squatch";

export type BookPost = { who: string; section: Section; title: string; body: string; item?: string; qty?: number; price?: number; pic?: string };

const sale: BookPost[] = [
  { who: "halshardware", section: "sale", title: "Binoculars, display model", body: "Fingerprints on the left lens are Dale's. Otherwise mint.", item: "gear:binoculars", price: 14 },
  { who: "daleridge", section: "sale", title: "Night vision, slightly fogged", body: "Works great if you hit it. Selling because I don't want to talk about why.", item: "gear:night-vision", price: 11 },
  { who: "TrailCamTerry", section: "sale", title: "Trail cam #4 (retired with honors)", body: "Caught 312 deer, 40 raccoons and one thing I've stopped describing at dinner. Fresh batteries.", item: "gear:trail-cam", price: 9 },
  { who: "plasterpete", section: "sale", title: "Plaster kits, bought too many", body: "I said I'd stop at forty. I did not stop at forty. Fresh bags, never wet.", item: "gear:plaster-kit", qty: 2, price: 5 },
  { who: "NightShiftNancy", section: "sale", title: "Thermal camera, works, mostly", body: "Shows warm things. Shows the coffee pot as a monster. Shows the actual monster as a smudge. Your call.", item: "gear:thermal", price: 17 },
  { who: "OldManRiverOtis", section: "sale", title: "Newspapers, 1970s, river edition", body: "Every flood, every fish, every sighting the paper pretended it didn't print. Read the classifieds.", item: "gear:newspaper", qty: 3, price: 2 },
  { who: "LuannsDiner", section: "sale", title: "Flour, extra, from the pie order", body: "Ordered for 60 pies, made 50. The other 10 pies are a long story involving Dale.", item: "ing:flour", qty: 2, price: 4 },
  { who: "LuannsDiner", section: "sale", title: "Catfish, today's, cleaned", body: "Otis brought too many again. Fried is $9 at the counter. Raw is cheaper and comes with no judgment.", item: "ing:fish", qty: 2, price: 6 },
  { who: "daleridge", section: "sale", title: "Venison, freezer's full", body: "Got a deer. Then a second deer got me, sort of. Long story. Need the room.", item: "ing:meat", qty: 2, price: 7 },
  { who: "OldManRiverOtis", section: "sale", title: "Garden tomatoes, too many", body: "The vines went crazy this year. Something waters them at night. Not me.", item: "ing:produce", qty: 3, price: 3 },
  { who: "NightShiftNancy", section: "sale", title: "Sugar packets, about a thousand", body: "Truck stop's switching brands. These are the old ones. They are still sugar.", item: "ing:sugar", qty: 3, price: 3 },
  { who: "halshardware", section: "sale", title: "Tripod, scratched, sturdy", body: "Fell off the truck twice. Tripod's fine. Truck has a dent shaped like a tripod.", item: "spare:tripod:plain", price: 18 },
  { who: "TrailCamTerry", section: "sale", title: "Telephoto lens, a little dusty", body: "Got it for the big one. The big one did not cooperate. Glass is clean, mostly.", item: "spare:telephoto:plain", price: 29 },
  { who: "RangerBev_Ret", section: "sale", title: "Rain cover, never used", body: "Bought it in 2019 and it has not rained on anything I cared about since. Your turn.", item: "spare:rain-cover:plain", price: 11 },
  { who: "TrailCamTerry", section: "sale", title: "Trail cam housings (2 of 9)", body: "Downsizing from nine trail cams to seven. My wife says that's still nine too many.", item: "spare:cam-housing:plain", price: 13 },
  { who: "NightShiftNancy", section: "sale", title: "Parabolic mic, heard things", body: "Picked up a trucker's love song from a quarter mile. Also a howl. I liked the song better.", item: "spare:mic:plain", price: 20 },
  { who: "daleridge", section: "sale", title: "Spotlight, very bright, too bright", body: "Lit up the whole ridge. Lit up something on the ridge. We both stood there. I'm selling it.", item: "spare:spotlight:plain", price: 22 },
  { who: "plasterpete", section: "sale", title: "Ghillie suit, smells like moss", body: "Wore it for three days by the creek. A heron tried to nest on me. Five stars.", item: "spare:ghillie-suit:plain", price: 24 },
  { who: "DrHalvorsenBCZ", section: "sale", title: "EMF meter, Bureau surplus", body: "Decommissioned for beeping near the vending machine. Calibrated. The vending machine is fine.", item: "spare:emf-meter:plain", price: 27 },
  { who: "LuannsDiner", section: "sale", title: "Bait cooler, retired from the diner", body: "Kept the pie cold for twelve years. Has a faint lemon smell nothing can remove.", item: "spare:bait-cooler:plain", price: 15 },
  { who: "halshardware", section: "sale", title: "Binoculars, rental return", body: "Someone rented them for 'birds' and brought them back covered in fur. Cleaned. Sanitized. Prayed over.", item: "gear:binoculars", price: 12 },
  { who: "KettleCalls", section: "sale", title: "Night vision, priced to move", body: "Kettle & Co. has liquidated a client's position in night vision. Discount brokerage, discount goggles.", item: "gear:night-vision", price: 10 },
  { who: "PonziPines", section: "sale", title: "Thermal camera (investment grade)", body: "Thermal cameras only go up, friend. Well, warm things do. Same principle. Get in early.", item: "gear:thermal", price: 19 },
  { who: "owlsnotmonsters", section: "sale", title: "Trail cam, caught only owls", body: "As predicted. Six months, 900 photos, all owls. Selling to fund my next project: more owls.", item: "gear:trail-cam", price: 8 },
  { who: "CountyClerkPam", section: "sale", title: "Surplus plaster, county office", body: "Left over from the courthouse repair. Do not cast footprints in the courthouse. I'm looking at you, Pete.", item: "gear:plaster-kit", price: 4 },
  { who: "RangerBev_Ret", section: "sale", title: "Old ranger station papers", body: "Logbooks and the station paper, 1981 to 1995. Lots of 'elk.' Some 'elk' in quotation marks.", item: "gear:newspaper", qty: 2, price: 3 },
  { who: "DrHalvorsenBCZ", section: "sale", title: "Field rations (fish), sealed", body: "Bureau expedition leftovers. Lake trout, smoked. The expedition found nothing. The trout was excellent.", item: "ing:fish", price: 6 },
  { who: "OldManRiverOtis", section: "sale", title: "Smoked meat, Otis's recipe", body: "Hickory, eighteen hours, and a story about 1962 you'll get whether you want it or not.", item: "ing:meat", price: 8 },
  { who: "LuannsDiner", section: "sale", title: "Apples, slightly bruised", body: "Fell off the truck at the creek crossing. Something carried half of them off. The rest are yours.", item: "ing:produce", qty: 2, price: 3 },
  { who: "halshardware", section: "sale", title: "Flour, 2 bags, torn label", body: "Label's torn, flour's fine. Ten percent off for the trouble. Twenty if you stop asking about the label.", item: "ing:flour", price: 3 },
  { who: "PonziPines", section: "sale", title: "Sugar (limited supply!)", body: "Sugar is the new gold, and I'm only telling you because you're family. You're not family. Buy sugar.", item: "ing:sugar", price: 5 },
  { who: "TrailCamTerry", section: "sale", title: "Spare tripod, short legs", body: "Built for low shots. Very low shots. Raccoon's-eye view. Gets everything from the knees down.", item: "spare:tripod:plain", price: 15 },
  { who: "plasterpete", section: "sale", title: "Spotlight, slightly melted", body: "Left it on a cast overnight to dry it faster. Do not do this. Still works.", item: "spare:spotlight:plain", price: 17 },
  { who: "NightShiftNancy", section: "sale", title: "EMF meter, beeps at the ice machine", body: "Beeps at the ice machine, beeps at the parking lot, beeps at Lot 7 every night at 3:10. Lot 7 is empty.", item: "spare:emf-meter:plain", price: 25 },
  { who: "daleridge", section: "sale", title: "Telephoto, focus ring sticks", body: "Got one perfect photo with it. Then it stuck. The photo's of my thumb, but in focus.", item: "spare:telephoto:plain", price: 24 },
  { who: "owlsnotmonsters", section: "sale", title: "Parabolic mic (it's owls)", body: "Every sound you'll hear is an owl. I've labeled them. Mic comes with the labels.", item: "spare:mic:plain", price: 19 },
  { who: "RangerBev_Ret", section: "sale", title: "Binoculars, ranger issue, 1988", body: "Seen a lot. Kept quiet about most of it. Strap's been replaced twice.", item: "gear:binoculars", price: 13 },
  { who: "halshardware", section: "sale", title: "Rain cover, two-pack, one left", body: "The two-pack is now a one-pack. Dale knows where the other one went.", item: "spare:rain-cover:plain", price: 10 },
  { who: "LuannsDiner", section: "sale", title: "Ground beef, the good kind", body: "Overstock from Burger Night. Burger Night is canceled until further notice, and so is Dale.", item: "ing:meat", qty: 2, price: 6 },
  { who: "OldManRiverOtis", section: "sale", title: "River fish, caught this morning", body: "Bass and a couple of things I couldn't name. You get the bass.", item: "ing:fish", qty: 3, price: 5 },
];

const wanted: BookPost[] = [
  { who: "plasterpete", section: "wanted", title: "WTB plaster. Any plaster.", body: "Cast kits, loose plaster, a bag that fell off a truck. Paying fair. Paying unfair, if I have to.", item: "gear:plaster-kit", price: 7 },
  { who: "TrailCamTerry", section: "wanted", title: "Trail camera, any condition", body: "Lost one to a bear. Or a not-bear. Will mount it myself.", item: "gear:trail-cam", price: 9 },
  { who: "LuannsDiner", section: "wanted", title: "Sugar for the pie case", body: "Lake Monster Lemon doesn't make itself. Bring a bag, get paid, get pie.", item: "ing:sugar", qty: 2, price: 5 },
  { who: "LuannsDiner", section: "wanted", title: "Flour, lots, by Friday", body: "Pie social is Saturday. I have one bag. I need eleven. Help.", item: "ing:flour", qty: 3, price: 4 },
  { who: "LuannsDiner", section: "wanted", title: "Fresh fish for Friday fry", body: "Otis is 'resting his arm.' I need catfish. Or anything with fins that tastes like catfish.", item: "ing:fish", qty: 2, price: 6 },
  { who: "OldManRiverOtis", section: "wanted", title: "Old newspapers, the older the better", body: "Looking for the October 1958 edition in particular. You'll know it when you see the headline.", item: "gear:newspaper", price: 5 },
  { who: "daleridge", section: "wanted", title: "Night vision, mine broke (don't ask)", body: "It didn't break, exactly. It saw something and I dropped it. Off a cliff.", item: "gear:night-vision", price: 12 },
  { who: "DrHalvorsenBCZ", section: "wanted", title: "Thermal camera, for a study", body: "The Bureau's thermal unit is on loan to the fire department indefinitely. Paying from my own pocket.", item: "gear:thermal", price: 16 },
  { who: "owlsnotmonsters", section: "wanted", title: "Binoculars, for owl counting", body: "Annual owl census. Need a second pair for a volunteer. The volunteer is also me, from a second tree.", item: "gear:binoculars", price: 10 },
  { who: "NightShiftNancy", section: "wanted", title: "Meat for the Lot 7 problem", body: "Something has been eating out of the dumpster at 3 AM. I'd like it to eat somewhere else. Hence: bait.", item: "ing:meat", qty: 2, price: 7 },
  { who: "RangerBev_Ret", section: "wanted", title: "Produce for the deer feeder", body: "It's for the deer. Only the deer. If anything taller than a deer eats it, I don't want to know.", item: "ing:produce", qty: 2, price: 3 },
  { who: "plasterpete", section: "wanted", title: "Plaster, urgent, giant print", body: "Found a print the size of a snow shovel by the quarry. Need more plaster than God intended.", item: "gear:plaster-kit", qty: 3, price: 8 },
  { who: "TrailCamTerry", section: "wanted", title: "Trail cam for site #10", body: "I said nine was enough. I was wrong. Site ten is calling.", item: "gear:trail-cam", price: 10 },
  { who: "halshardware", section: "wanted", title: "Binoculars for the rental shelf", body: "Rental binoculars keep coming back 'haunted.' Need clean ones. Not haunted. Please confirm not haunted.", item: "gear:binoculars", price: 9 },
  { who: "CountyClerkPam", section: "wanted", title: "Old papers for the county archive", body: "Filling gaps in the archive. Strictly historical. The archive does not take a position on the sightings.", item: "gear:newspaper", qty: 2, price: 3 },
  { who: "KettleCalls", section: "wanted", title: "WTB thermal, below market", body: "Kettle & Co. buys low. That's the whole strategy. Don't tell Bernard.", item: "gear:thermal", price: 13 },
  { who: "PonziPines", section: "wanted", title: "Sugar, any amount, top dollar", body: "Building a sugar position. Very exciting. Ask about our sugar fund. Do not ask Vance.", item: "ing:sugar", price: 6 },
  { who: "LuannsDiner", section: "wanted", title: "Apples, tart ones", body: "The apple pie lost to the lemon pie three years running. This year the apples need to bring it.", item: "ing:produce", qty: 3, price: 4 },
  { who: "daleridge", section: "wanted", title: "Venison for a peace offering", body: "Owe something on the ridge an apology. It liked the last batch. Don't ask how I know.", item: "ing:meat", price: 8 },
  { who: "DrHalvorsenBCZ", section: "wanted", title: "Fish (for a lake experiment)", body: "Strictly scientific. If the lake takes the fish, that's data. If it takes the boat, that's also data.", item: "ing:fish", price: 6 },
  { who: "NightShiftNancy", section: "wanted", title: "Night vision for the overnight", body: "The parking lot lights went out and corporate says 'next quarter.' I need to see Lot 7.", item: "gear:night-vision", price: 11 },
  { who: "owlsnotmonsters", section: "wanted", title: "Flour (for a debunking demo)", body: "Dusting a porch to show you it's raccoons. It's always raccoons. Bring flour, see raccoons.", item: "ing:flour", price: 3 },
  { who: "RangerBev_Ret", section: "wanted", title: "Plaster kit, for teaching", body: "Teaching the scouts to cast tracks. Mostly deer. I'll supervise the ones that aren't deer.", item: "gear:plaster-kit", price: 6 },
  { who: "OldManRiverOtis", section: "wanted", title: "Trail cam, for the dock", body: "Something unties my boat every full moon. I'd like a picture before I'd like an apology.", item: "gear:trail-cam", price: 9 },
];

const free: BookPost[] = [
  { who: "OldManRiverOtis", section: "free", title: "Old newspapers, 1961–1974", body: "Good reading. Better for fires. Take a stack.", item: "gear:newspaper" },
  { who: "LuannsDiner", section: "free", title: "Day-old flour, still good", body: "Opened Tuesday, it's fine, the health inspector agrees, mostly.", item: "ing:flour" },
  { who: "halshardware", section: "free", title: "Plaster kit, dented box", body: "Box got stepped on. By what, I don't know. The plaster's fine. The box is a lot flatter.", item: "gear:plaster-kit" },
  { who: "OldManRiverOtis", section: "free", title: "Zucchini. Please.", body: "I planted three. I have three hundred. Take one. Take ten. I'm begging.", item: "ing:produce", qty: 2 },
  { who: "NightShiftNancy", section: "free", title: "Sugar packets by the handful", body: "The truck stop's sugar caddies runneth over. Fill your pockets on your way out.", item: "ing:sugar" },
  { who: "TrailCamTerry", section: "free", title: "Old trail cam, works sometimes", body: "Takes a photo every time a leaf moves. 40,000 leaf photos. Maybe it'll like you better.", item: "gear:trail-cam" },
  { who: "RangerBev_Ret", section: "free", title: "Ranger station newspapers", body: "Cleaning out the garage. The papers go back to the big flood. Some of the margins have notes. Ignore the notes.", item: "gear:newspaper", qty: 2 },
  { who: "CountyClerkPam", section: "free", title: "Surplus binoculars, county", body: "From the old fire lookout. One lens has a tiny crack shaped like a footprint. Free to a good home.", item: "gear:binoculars" },
  { who: "LuannsDiner", section: "free", title: "Fish heads (for bait only)", body: "Not for eating. For bait. Otis says they work on things. Otis won't say what things.", item: "ing:fish" },
  { who: "daleridge", section: "free", title: "Venison scraps", body: "Freezer died. Ate what I could. Rest is yours if you've got a cooler and a strong stomach.", item: "ing:meat" },
  { who: "owlsnotmonsters", section: "free", title: "Debunking pamphlets (and a paper)", body: "Comes with a newspaper I've annotated. Every 'sighting' circled and explained. You're welcome.", item: "gear:newspaper" },
  { who: "OldManRiverOtis", section: "free", title: "Corn, by the bushel", body: "Something keeps leaving corn on my porch. In neat rows. I can't eat it all. Neither can it, apparently.", item: "ing:produce" },
  { who: "halshardware", section: "free", title: "Flour, mouse got the corner", body: "The mouse took a corner and left. Rest of the bag is fine. The mouse is also fine, thanks for asking.", item: "ing:flour" },
  { who: "plasterpete", section: "free", title: "Plaster dust, swept up", body: "Swept the shop. That's a bag of perfectly good plaster dust. Add water. Make memories.", item: "gear:plaster-kit" },
  { who: "NightShiftNancy", section: "free", title: "Lost & found: night vision", body: "Left at the truck stop by a man who ran out without paying for his coffee. It's been a month. It's yours.", item: "gear:night-vision" },
  { who: "LuannsDiner", section: "free", title: "Lemon pie sugar, extra", body: "Bought a sugar sack too big for the shelf. Shelf collapsed. Take some before it collapses again.", item: "ing:sugar", qty: 2 },
  { who: "DrHalvorsenBCZ", section: "free", title: "Bureau reading copies", body: "Spare copies of the old county paper, from the Bureau library. Please return the ones with my notes in them.", item: "gear:newspaper" },
  { who: "RangerBev_Ret", section: "free", title: "Apples from the old orchard", body: "The orchard behind the station. Pick what you want before the other pickers do. The other pickers are tall.", item: "ing:produce", qty: 2 },
];

const missed: BookPost[] = [
  { who: "daleridge", section: "missed", title: "You: tall, hairy, footbridge, 2 AM", body: "Me: dropped my thermos and screamed. You: also screamed? Didn't get your name. Want my thermos back.", pic: "print-foot" },
  { who: "NightShiftNancy", section: "missed", title: "Lot 7, 3:10 AM, you looked in my window", body: "You: seven feet, maybe eight, stood very still. Me: behind the counter, also very still. Coffee's on me if you come in.", pic: "print-foot-3toe" },
  { who: "OldManRiverOtis", section: "missed", title: "You: a long neck in the fog, me: in my boat", body: "We've been doing this for sixty years. You surface, I drop my pole. I'd like to finally say hello.", pic: "strange-serpent" },
  { who: "TrailCamTerry", section: "missed", title: "You walked past cam #6 and waved", body: "Did you wave? It looked like a wave. I've watched it 400 times. My wife says it's a branch. It's not a branch.", pic: "mishap-raccoon" },
  { who: "RangerBev_Ret", section: "missed", title: "You: glowing, by the old lookout", body: "Me: retired, sitting on the porch, minding my business. You: very pretty light, hovering. Come back on a Tuesday.", pic: "glowing-residue" },
  { who: "plasterpete", section: "missed", title: "You left a perfect print by the quarry", body: "Me: cast it. Beautiful work, really. Heel strike, toe push, flawless. If you're the artist, I'd like another.", pic: "print-foot" },
  { who: "LuannsDiner", section: "missed", title: "You ordered pie through the back window", body: "Paid in pinecones. Left a tip of more pinecones. Very polite. The lemon's on the house next time.", pic: "decor-pie-tin" },
  { who: "owlsnotmonsters", section: "missed", title: "You: an owl. Me: right.", body: "I said it was an owl and it was an owl. I'm posting this so everyone can see that it was, in fact, an owl.", pic: "print-feather" },
  { who: "halshardware", section: "missed", title: "You bought 40 lbs of rope at closing", body: "Paid cash, wore a very big coat, had very big hands. You forgot your receipt. And a tuft of something.", pic: "hair-tuft" },
  { who: "CountyClerkPam", section: "missed", title: "You filed nothing, but left prints", body: "Someone came in after hours. Nothing taken. Muddy prints across the counter and up the wall. Please use the door.", pic: "print-claw" },
  { who: "daleridge", section: "missed", title: "You: wings, me: on the water tower", body: "Don't ask why I was on the water tower. You flew right past. Big red eyes. We nodded. It was nice.", pic: "print-feather-2" },
  { who: "DrHalvorsenBCZ", section: "missed", title: "You: hopped, me: in the field truck", body: "Antlers, rabbit ears, very fast. You were gone before I found the camera. Professionally, I'm devastated.", pic: "print-hop" },
  { who: "NightShiftNancy", section: "missed", title: "Pump 4, you took the squeegee", body: "Small, green, too many teeth. You washed one window very carefully and took the squeegee. Keep it. You earned it.", pic: "print-small" },
  { who: "OldManRiverOtis", section: "missed", title: "You: webbed feet on my dock", body: "Left wet prints up the dock and back down. I've left a towel out. And a fish, in case.", pic: "print-webbed" },
  { who: "TrailCamTerry", section: "missed", title: "Snow cam, you, a snow angel", body: "Six-foot snow angel by cam #2. The arms are too long. Whoever you are: lovely form.", pic: "mishap-snow-cam" },
  { who: "RangerBev_Ret", section: "missed", title: "You hooted the wrong way", body: "That was no owl. Owls don't hoot backwards. I was the one hooting back. Hello again.", pic: "decor-lookout-bell" },
  { who: "plasterpete", section: "missed", title: "You: dragging something, me: casting", body: "Long drag marks by the creek and something heavy. I cast the drag. Was that your tail? It photographs well.", pic: "print-drag" },
  { who: "LuannsDiner", section: "missed", title: "Booth 3, you ate the whole display pie", body: "The whole lemon meringue. Through the window. Plate licked clean. Come back during business hours. Bring a hat.", pic: "decor-pie-tin" },
  { who: "daleridge", section: "missed", title: "You: hooves, me: halfway up a tree", body: "Big hooves, walked like a person. I stayed in the tree a while. You stayed under it. We had a moment.", pic: "print-hoof" },
  { who: "NightShiftNancy", section: "missed", title: "Lights over the truck stop, 4:40 AM", body: "Three lights in a triangle. You hovered. I waved a breakfast sandwich. You left. Story of my life.", pic: "strange-meteors" },
  { who: "owlsnotmonsters", section: "missed", title: "You: a raccoon in a hat", body: "Behind Brandt's, in a little hat. I'm not saying it's a cryptid. I'm saying I'd like the hat back. It's my hat.", pic: "print-paw" },
  { who: "halshardware", section: "missed", title: "You left a scorch on the parking lot", body: "Perfect circle. Still warm in the morning. If you're coming back, please park in the back row.", pic: "print-scorch" },
  { who: "TrailCamTerry", section: "missed", title: "Lightning cam, you, mid-strike", body: "Lightning hit cam #8. In the last frame: you, standing in the field, holding an umbrella. Who are you?", pic: "mishap-lightning-cam" },
  { who: "OldManRiverOtis", section: "missed", title: "You: a big turtle, me: a small boat", body: "You surfaced next to me like an island. I said good morning. You said nothing. Classic you.", pic: "strange-turtle" },
];

const community: BookPost[] = [
  { who: "RangerBev_Ret", section: "community", title: "PSA: it's an elk", body: "Whatever you saw on the ridge road last night: elk. Probably. Most of the time it's an elk." },
  { who: "owlsnotmonsters", section: "community", title: "Library hour: debunking 101", body: "Thursday, 4pm. Bring your blurry photos. I'll bring the raccoon diagrams.", pic: "decor-evidence-board" },
  { who: "KettleCalls", section: "community", title: "Re: ornament futures", body: "Ornaments are not a security. Bernard is not a broker. I am a broker. Upstairs from Brandt's." },
  { who: "CountyClerkPam", section: "community", title: "Reminder: no camping at the quarry", body: "This is the fourth reminder. The quarry is not a campground. Please take your tents. Yes, Pete, that includes you.", pic: "place-quarry" },
  { who: "LuannsDiner", section: "community", title: "Pie social, Saturday, 2pm", body: "Lemon, apple, huckleberry and one mystery pie. The mystery is who keeps entering it. Bring a fork.", pic: "place-diner" },
  { who: "halshardware", section: "community", title: "Hardware hours change for winter", body: "Closing at 6 now. Not because of anything outside. Because it's dark. Normal dark.", pic: "place-hardware" },
  { who: "DrHalvorsenBCZ", section: "community", title: "Bureau office hours (walk-ins ok)", body: "Bring photos, casts and theories. Leave the raccoon in the car. Last week's raccoon was not a specimen.", pic: "bureau-seal" },
  { who: "CountyClerkPam", section: "community", title: "Lost: one county survey marker", body: "Brass, very heavy, set in concrete since 1951. Gone overnight. Concrete left behind, very neatly.", pic: "decor-mile-marker" },
  { who: "OldManRiverOtis", section: "community", title: "River's high, mind the low bridge", body: "Water's over the old bridge. Don't drive it. Don't swim it. Whatever's swimming it doesn't need company." },
  { who: "NightShiftNancy", section: "community", title: "Truck stop: free coffee for hunters", body: "Overnight only. Show me a blurry photo and the coffee's free. A clear one, I'll throw in a donut.", pic: "decor-thermos" },
  { who: "PonziPines", section: "community", title: "Free seminar: wealth in the woods", body: "Learn how pinecones, ornaments and sightings can build generational wealth. Light refreshments. Very light." },
  { who: "KettleCalls", section: "community", title: "Re: free seminar", body: "The refreshments are tap water. I went last year. Bernard sold me a pinecone for $40." },
  { who: "RangerBev_Ret", section: "community", title: "Found: a single very large glove", body: "Left on the trailhead sign. Could fit two of my hands. Three of Pam's. Owner may claim at the station.", pic: "claw" },
  { who: "plasterpete", section: "community", title: "Casting workshop, Sunday", body: "Learn to cast a track like a pro. Bring a bucket. Leave your shoes on: we're casting tracks, not you.", pic: "print-foot" },
  { who: "owlsnotmonsters", section: "community", title: "Owl walk, Friday at dusk", body: "Come meet the real 'monsters' of Hollow Creek. They're owls. Wear warm socks.", pic: "print-feather" },
  { who: "LuannsDiner", section: "community", title: "Diner closed Monday (repairs)", body: "The back door needs a new hinge. And a new frame. And a new door. We're fine. Nothing happened." },
  { who: "TrailCamTerry", section: "community", title: "Trail cam owners meetup", body: "Third Thursday, back room at Luann's. Bring your best frame. Last month's winner was a moth. Big moth.", pic: "trail-cam" },
  { who: "CountyClerkPam", section: "community", title: "Notice: dogs on leashes at the lake", body: "Leashes required. Last week a beagle chased something into the water and the water chased the beagle out.", pic: "strange-fish" },
  { who: "halshardware", section: "community", title: "Recall: Model 3 lantern", body: "If your lantern flickers in a pattern, please return it. The pattern is not a message. We checked.", pic: "recall-notice" },
  { who: "DrHalvorsenBCZ", section: "community", title: "Talk: the sky over Hollow Creek", body: "Tuesday, library. Lights, airships and why most of it is Venus. I'll take questions about the rest.", pic: "strange-airship" },
  { who: "OldManRiverOtis", section: "community", title: "Fish fry fundraiser for the dock", body: "Something took the end of the town dock. We're rebuilding it. Fish fry Saturday, $5 a plate.", pic: "fish" },
  { who: "RangerBev_Ret", section: "community", title: "Trails closed past the lookout", body: "Rockslide. Or something moving rocks. Either way, closed till the county looks at it.", pic: "decor-topo-map" },
  { who: "NightShiftNancy", section: "community", title: "Lost: one truck stop mascot costume", body: "The big foam bigfoot. Someone took it off the hook. If you're wearing it, please stop scaring the truckers.", pic: "costume" },
  { who: "owlsnotmonsters", section: "community", title: "Skeptics' book club: this month", body: "We're reading the Bureau's 1977 report. Bring snacks and a red pen. You'll need the red pen.", pic: "bureau-envelope" },
  { who: "LuannsDiner", section: "community", title: "New on the menu: Ridge Runner burger", body: "Double venison, extra onions, named after Dale. Dale did not consent. Dale is not allowed in on Tuesdays.", pic: "meat" },
  { who: "CountyClerkPam", section: "community", title: "Reminder: report sightings in writing", body: "Form 7-B, in triplicate. Not on a napkin, Dale. Not on a pie box, Luann. Form 7-B.", pic: "decor-typewriter" },
  { who: "PonziPines", section: "community", title: "Ponzi Pines Capital: we're hiring", body: "Seeking motivated self-starters to recruit other motivated self-starters. Unlimited earning potential. Unlimited." },
  { who: "TrailCamTerry", section: "community", title: "Star party at the old lookout", body: "Clear skies Saturday. Bring a blanket and a telescope. Whatever's up there, we'll see it first.", pic: "decor-telescope" },
];

/** Townsfolk asking about their own photos: words and a picture, nothing to buy. Photos for sale are players'. */
const photos: BookPost[] = [
  { who: "TrailCamTerry", section: "photos", title: "Cam #3: is this a footprint?", body: "Not selling, just asking. Found it next to cam #3 this morning. Toes are wrong for a bear. Thoughts?", pic: "print-foot-3toe" },
  { who: "plasterpete", section: "photos", title: "My best cast, photographed", body: "Not for sale. Never for sale. Just look at that arch. Look at it.", pic: "print-foot" },
  { who: "daleridge", section: "photos", title: "Ridge, last night, something big", body: "Showing, not selling. It's either a very large man in a very large coat or I need to stop going up there.", pic: "strange-giant" },
  { who: "OldManRiverOtis", section: "photos", title: "1971, the lake, my brother's photo", body: "Found it in a shoebox. My brother swore on it till the day he died. Thought you'd want to see.", pic: "strange-serpent" },
  { who: "NightShiftNancy", section: "photos", title: "Security cam still, Lot 7", body: "Not selling. Just want someone to tell me that's a trash bag. Tell me it's a trash bag.", pic: "mishap-raccoon" },
  { who: "owlsnotmonsters", section: "photos", title: "Here's your 'cryptid' (it's an owl)", body: "Someone posted this as proof. I enhanced it. Owl. You can see the ear tufts.", pic: "print-feather-2" },
  { who: "RangerBev_Ret", section: "photos", title: "Lights over the lookout, 1993", body: "From my ranger days. Never filed it. Somebody should have it. I'll show it at the station.", pic: "strange-meteors" },
  { who: "DrHalvorsenBCZ", section: "photos", title: "Seeking: anyone with this sample", body: "This tuft came in last week without a name on it. If it's your photo or your hair, please call the Bureau.", pic: "hair-tuft" },
  { who: "halshardware", section: "photos", title: "Found on the shop floor", body: "Not selling. Swept it up after closing. It's a tooth. It's a big tooth. Whose tooth.", pic: "tooth" },
  { who: "LuannsDiner", section: "photos", title: "The pie window, 6 AM", body: "Not for sale, just for the record. That's a hand. On my pie. Through my window. Again.", pic: "claw" },
  { who: "CountyClerkPam", section: "photos", title: "Pits by the county road (survey photo)", body: "Not for sale, official record. Three pits, perfectly round, overnight. The county is 'monitoring.'", pic: "strange-pits" },
  { who: "TrailCamTerry", section: "photos", title: "Cam #9, the glow", body: "Just sharing. It's a glow. It moved. My cam didn't. I've checked the cam.", pic: "print-glow" },
  { who: "OldManRiverOtis", section: "photos", title: "The big turtle, 1966", body: "Not for sale. Took this from the dock. The turtle was the dock, for about a minute.", pic: "strange-turtle" },
  { who: "NightShiftNancy", section: "photos", title: "The moon over the truck stop (wrong color)", body: "Not selling. Look at the color. That's not a moon color. Is that a moon color?", pic: "strange-moon" },
  { who: "daleridge", section: "photos", title: "Whisker, very long, on my porch", body: "Showing, not selling. Fourteen inches. My cat's are not fourteen inches.", pic: "whisker" },
  { who: "plasterpete", section: "photos", title: "Hoof print, walks on two legs", body: "Photographed before casting. Notice the spacing. Two legs. Hooves. I'm thrilled and a little scared.", pic: "print-hoof" },
  { who: "owlsnotmonsters", section: "photos", title: "The 'mermaid' photo, explained", body: "It's a sturgeon and a reflection. I've drawn arrows. Please stop sending me this photo.", pic: "strange-mermaid" },
  { who: "DrHalvorsenBCZ", section: "photos", title: "Residue sample, glowing", body: "Photographed at the Bureau lab. It glows faintly green. It's not radioactive. We checked twice.", pic: "glowing-residue" },
  { who: "RangerBev_Ret", section: "photos", title: "The cylinder in the woods", body: "Found it on a hike. Metal, warm, humming. Left it there. Not my business. Not my woods anymore.", pic: "strange-cylinder" },
  { who: "TrailCamTerry", section: "photos", title: "Snow cam, the long arms", body: "Not selling yet. Snow cam, 2 AM. Whatever that is, its arms reach its knees.", pic: "mishap-snow-cam" },
];

export const BOOK: Record<"sale" | "wanted" | "free" | "missed" | "community" | "photos", BookPost[]> = { sale, wanted, free, missed, community, photos };

/** How many from the book go up a day in each section (they stay up three days). */
export const BOOK_A_DAY: Record<keyof typeof BOOK, number> = { sale: 4, wanted: 2, free: 2, missed: 2, community: 2, photos: 2 };

/** A stable shuffle (the same for every server), so a section's posts come round in a mixed order. */
function shuffled<T>(list: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * The book's posts for a day: each section's posts in a fixed mixed order, taken a few at a time, so
 * a post comes back only once the rest of its section has had a turn (two to three weeks for most),
 * and never while it's still up from before.
 */
export function bookPostsOn(day: number): BookPost[] {
  const out: BookPost[] = [];
  for (const key of Object.keys(BOOK) as (keyof typeof BOOK)[]) {
    const list = shuffled(BOOK[key], key);
    const n = BOOK_A_DAY[key];
    for (let i = 0; i < n; i++) out.push(list[(((day * n + i) % list.length) + list.length) % list.length]!);
  }
  return out;
}
