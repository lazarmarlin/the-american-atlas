# Sightings card art

Two kinds of drawings are still to make. Cards show a stand-in until each one lands, so they can
arrive one at a time.

**House style (all of them):** an old naturalist engraving. Fine black ink line work and
cross-hatching on cream paper, mostly black and gray, with **one** small hint of color. Light comes
from the upper left. No text, no lettering, no signature, no border, no frame.

**Adding one**

```
python3 scripts/prep-card-art.py <drawing> <card-id>            # spot drawing (Gear, Weather, Hoax, Bait)
python3 scripts/prep-card-art.py <drawing> <card-id> --scene    # full-art scene (Legendaries)
```

Commit and merge. The app's cards and the printable PDF pick it up.

---

## 1. Spot drawings: Gear, Weather, Hoax and Bait (25)

These replace the Hunt glyphs. Draw one object, centered, on **plain paper**, with nothing touching the
edges and no ground or background (the script cuts the paper away). Square is best. Each one is
shown about 3 cm wide, so keep the shapes bold enough to read small.

Template: *"Naturalist engraving of [subject], fine ink cross-hatching on plain cream paper, mostly
black and gray with a single hint of [color], isolated object, centered, light from upper left, no
background, no text, no border."*

### Gear

| Card id | Subject | Hint of color |
|---|---|---|
| `trail-camera` | A camouflage trail camera strapped to a short section of tree trunk, the lens looking out | the small red recording light |
| `thermal-camera` | A chunky handheld thermal camera, its little screen showing a glowing hand-shaped heat blob | orange-yellow on the screen |
| `night-vision` | A pair of night-vision goggles on a head strap, lenses toward the viewer | faint green glow in the lenses |
| `plaster-cast-kit` | A large plaster footprint cast of a huge bare foot, with a small trowel and a paper bag of plaster beside it | none; white plaster against the ink |
| `binoculars` | Old leather-bound field binoculars with a worn neck strap | brass at the hinges |
| `old-newspaper` | A folded, yellowed small-town newspaper with a grainy photo of a blurry tall figure in the trees (no readable words: suggest headlines with ink lines) | aged yellow of the paper |
| `lantern` | A brass oil lantern with a glass globe, lit | the warm flame |
| `salt-line` | A paper sack of rock salt tipped over, pouring a neat line of salt across a floorboard | none; white salt crystals |

### Weather

Weather cards draw their own sky behind the drawing, so the drawing is a single emblem of the weather
on plain paper, not a landscape.

| Card id | Subject | Hint of color |
|---|---|---|
| `clear-skies` | A small sun with engraved rays over a single wispy cloud | pale gold of the sun |
| `fog-rolls-in` | A rolling bank of fog swallowing the base of a single pine tree | none; soft gray stippling |
| `rain` | A dark rain cloud with slanted rain lines and a few drops splashing in a puddle below | slate blue in the puddle |
| `thunderstorm` | A towering thunderhead with one forked lightning bolt | yellow-white of the bolt |
| `snowfall` | A cluster of large snowflakes falling onto a pine bough heavy with snow | icy blue in the snowflakes |
| `high-wind` | A bare, wind-bent tree with leaves and a torn scrap of paper blowing away | none |
| `full-moon` | A huge full moon with engraved craters, a thin cloud crossing it | pale silver-yellow moonlight |

### Hoaxes

The card adds a red HOAX stamp in the top right corner, so leave that corner of the drawing light.

| Card id | Subject | Hint of color |
|---|---|---|
| `guy-in-a-suit` | A shaggy ape costume hanging empty on a wire hanger, a zipper visible down the back | the metal zipper pull |
| `fake-footprints` | A pair of carved wooden giant-foot stompers with leather straps, as if to strap onto boots | none; wood grain |
| `doctored-photo` | A curling instant photo of a blurry creature, with scissors and a glue pot beside it | a smear of red glue |
| `decoy-call` | A wooden hunting call (a duck call) with a lanyard, a few musical lines coming from it | brass band on the call |
| `weather-balloon` | A deflating weather balloon, half crumpled, with a small boxy instrument package on a string | none; silver foil in hatching |

### Bait (regional foods)

| Card id | Subject | Hint of color |
|---|---|---|
| `pepperoni-roll` | Two pepperoni rolls (golden bread rolls with pepperoni baked inside), one broken open | the red of the pepperoni |
| `smoked-salmon` | A smoked salmon fillet on a cedar plank | salmon orange |
| `cheese-curds` | A paper boat of squeaky cheese curds, a few spilled | pale yellow of the curds |
| `hushpuppies` | A small basket of hushpuppies (round fried cornmeal balls) on wax paper | golden brown |
| `pork-roll` | A stack of round pork roll slices with the edges notched (so they don't curl), one on a bun | pink of the pork roll |

---

## 2. Full-art scenes: the 10 Legendaries

A special version of each Legendary: a whole scene that fills the card's picture window,
background and all, instead of the creature alone on paper. **Landscape, about 16:10** (the script
crops it from the middle to 87:55, so keep the creature centered with some room at the sides and
bottom). The creature must still read clearly at card size: it fills at least half the height of the
picture. Same engraving style, one hint of color.

Template: *"Naturalist engraving, a full landscape scene, fine ink cross-hatching on cream paper,
mostly black and gray with a single hint of [color]. [Scene]. The creature is centered and fills
half the frame. Light from upper left. No text, no border, no frame."*

| Card id | Scene | Hint of color |
|---|---|---|
| `mothman` | Night. A tall, winged gray figure perched on the iron trusses of an old steel bridge over a dark river, wings half spread, a small town's lights far below | its glowing red eyes |
| `jersey-devil` | Pine Barrens at dusk: a winged creature with a horse-like head, bat wings and a forked tail, rising out of scrubby pines and sandy trails | a faint red ember glow in its eyes |
| `loveland-frog` | A wet riverbank under a low road bridge at night: an upright, man-sized frog standing on its hind legs, one webbed hand raised, a car's headlights glancing off the water | yellow headlight glow on the water |
| `flatwoods-monster` | A hilltop farm field at night: the tall hooded figure with a spade-shaped hood and a round glowing face, hovering above the grass, a smoking glow in the trees behind it | the greenish glow of its face |
| `hodag` | North-woods lumber camp clearing: a squat, horned, spiny-backed beast with a toothy grin, in front of a stack of cut logs and a tree stump with an axe in it | a hint of green in its eyes |
| `jackalope` | Open sagebrush prairie at dawn: a jackrabbit with antlers sitting upright on a rock, a lonely fence post and distant mesas behind | soft dawn gold on the horizon |
| `bigfoot-bluff-creek` | A gravel creek bed in tall redwood forest: a big, dark, hair-covered figure standing still at the water's edge among boulders and fallen logs, facing upstream in three-quarter view | none in the creature; a hint of rust-brown in the redwood bark |
| `kelly-hopkinsville-goblins` | A Kentucky farmhouse at night, seen from the yard: three small, big-eared, glowing-eyed goblin figures peeking over the porch rail and from behind a tree | a silver glow on their skin |
| `black-dog-of-the-hanging-hills` | Rocky Connecticut ridge with old basalt cliffs: a small, calm black dog sitting on a ledge, looking at the viewer, an old stone tower in the distance | none in the dog; a faint gray-blue sky |
| `mesa-thunder-lizard` | A high desert mesa under a storm: a huge, long-necked lizard-like creature standing on the mesa edge, lightning splitting the sky behind it | the yellow-white of the lightning |

Leave out anything that copies a known painting, movie still, or famous photograph; each scene
should be its own.

---

## 3. The table: 8 Haunts and the game card's backdrop

These are full pictures (background and all), not cut-outs.

```
python3 scripts/prep-card-art.py <picture> <haunt> --haunt     # woods, high, water, park, graves, ruins, bridge, library
python3 scripts/prep-card-art.py <picture> lobby --lobby
```

### Haunts (8)

Each Haunt picture appears on its printed Haunt card and as a small banner over its name at the table.
**Landscape, about 7:5**, the place itself with **no creature in it** (the cryptids are the cards). Keep the
middle clear and simple: at the table it's shown only about 3 cm wide.

Template: *"Naturalist engraving of [place] at dusk, fine ink cross-hatching on cream paper, mostly black
and gray with a single hint of [color], no people, no animals, no creatures, empty and a little eerie,
landscape composition, light from upper left, no text, no border."*

| Haunt (id) | Place | Hint of color |
|---|---|---|
| Trailhead (`woods`) | A wooden trailhead sign and a dirt path vanishing into dense pines | faint amber of the last light between the trees |
| Overlook (`high`) | A rocky cliff-top lookout with a low stone wall and a coin-operated viewer, ridges fading into mist | pale gold on the far ridgeline |
| Water's Edge (`water`) | A still lake shore with reeds, a half-sunk rowboat and an old wooden dock | cold blue-gray on the water |
| Park (`park`) | An empty small-town park: a bandstand, a lamppost and a bench under big oaks | the warm glow of the single lamppost |
| Cemetery (`graves`) | An old hillside cemetery, leaning headstones, a wrought-iron gate, a bare tree | none; a gray mist low on the ground |
| Ruins (`ruins`) | The roofless stone shell of an old mill or church, windows open to the sky, ivy | faint violet in the sky through the windows |
| Footbridge (`bridge`) | A wooden covered footbridge over a creek, its dark mouth facing the viewer | the amber of a lantern hanging at its entrance |
| Library (`library`) | Inside an old small-town library after hours: tall shelves, a reading table, one green banker's lamp left on | the green lampshade |

### The game card's backdrop (1)

Shown faintly behind the "Sightings" title on the game card in chats and on Boards, under a dark green
wash, so it should read as a dark, quiet scene. **Wide, 2:1.**

*"Naturalist engraving of a forest clearing at night seen from low down: a tree stump in the middle with
an old brass lantern on it, its light making a soft circle on the ground, tall pines all around, a few
eyes glinting in the dark between the trees, fine ink cross-hatching, mostly black and dark gray with a
single hint of warm amber in the lantern light, wide landscape composition, no text, no border."*

---

## 4. Wave 2: weather and season scenes (22)

Field variants: the same cryptid caught in a certain weather or season, with rules to match. Each is a
**full-art scene** like the Legendaries' (landscape, about 16:10, the creature centered and filling
half the height), and the weather or season must be unmistakable at card size. Same engraving
style, one hint of color.

Template: *"Naturalist engraving, a full landscape scene, fine ink cross-hatching on cream paper,
mostly black and gray with a single hint of [color]. [Scene]. The creature is centered and fills
half the frame. Light from upper left. No text, no border, no frame."*

Add each with `python3 scripts/prep-card-art.py <drawing> <card-id> --scene`.

### Weather (2 for each Sky)

| Card id | Scene | Hint of color |
|---|---|---|
| `champ-clear` | Clear: a long neck and humped back rising from a glassy, sunlit Lake Champlain, mountains sharp behind, not a cloud | pale gold glints on the water |
| `bessie-clear` | Clear: a long serpent's back breaking the calm surface of Lake Erie beside a lighthouse on a bright afternoon | blue of the sky reflected in the water |
| `honey-island-fog` | Fog: a hulking gray shape half hidden in thick fog among cypress knees in a Louisiana swamp, Spanish moss hanging | a faint yellow eye-shine |
| `cadborosaurus-fog` | Fog: a horse-headed sea serpent rising beside a fishing boat in heavy coastal fog off a rocky island | the boat's red running light |
| `skunk-ape-rain` | Rain: a shaggy ape-like figure standing in a downpour at the edge of a Florida swamp, rain streaking, water pooling at its feet | green of wet palmetto leaves |
| `loveland-frog-rain` | Rain: the upright frog-man on a riverbank in pouring rain, rings spreading in the puddles | yellow of a distant streetlight |
| `mothman-storm` | Storm: the winged gray figure on a steel bridge with a forked lightning bolt splitting the sky behind it | its red eyes |
| `batsquatch-storm` | Storm: a winged ape-like creature flying over storm-bent pines on a mountainside, lightning in the clouds | violet of the lightning |
| `bigfoot-snowbound` | Snow: a huge figure knee-deep in fresh snow in a silent pine forest, snow on its shoulders, a trail of deep prints behind | icy blue in the snow's shadows |
| `wampus-cat-snow` | Snow: a big, lean cat-like creature crouched on a snowy rock ledge in the Smoky Mountains, snow falling | its pale yellow eyes |
| `jersey-devil-wind` | Wind: the horse-headed winged creature riding a gale over the Pine Barrens, pines bent, sand whipping | ember red in its eyes |
| `hide-behind-wind` | Wind: a thin dark shape pressed behind a tree trunk in a windy forest, leaves streaming past, only an edge of it showing | none; gray leaves |
| `beast-of-bray-road-moon` | Full Moon: an upright wolf-like creature on a country road in Wisconsin under a huge full moon, cornfield behind | silver of the moon |
| `rougarou-moon` | Full Moon: a wolf-headed figure among cypress trees in a bayou, a huge full moon reflected in the black water | silver of the moon |

### Seasons (2 for each)

| Card id | Scene | Hint of color |
|---|---|---|
| `not-deer-spring` | Spring: something deer-shaped but wrong, standing too upright in a meadow of spring wildflowers at the forest's edge | pink of redbud blossoms |
| `squonk-spring` | Spring: a small, sad, warty creature weeping by a Pennsylvania stream among mountain laurel in bloom | pale pink laurel flowers |
| `lizard-man-summer` | Summer: a scaly upright figure in a steaming South Carolina swamp on a hot night, fireflies all around | yellow-green fireflies |
| `ohio-grassman-summer` | Summer: a tall hairy figure standing in head-high summer grass at the edge of an Ohio cornfield, heat shimmer | gold of the ripe grass |
| `goatman-autumn` | Autumn: a goat-headed figure on an old iron truss bridge on Halloween night, fallen leaves blowing across the planks | orange of a carved pumpkin's glow |
| `black-dog-autumn` | Autumn: a huge black dog among leaning headstones in an old cemetery, autumn leaves falling | orange of the leaves |
| `hodag-winter` | Winter: a horned, spiny, fanged creature on a frozen Wisconsin lake at dusk, ice-fishing shacks in the distance | ember glow in its eyes |
| `sheepsquatch-winter` | Winter: the Sheepsquatch standing upright on two legs in a snowy West Virginia hollow, icicles on a creek's rocks. It's a sheep-and-ape creature: thick white sheep's wool, curled ram's horns, a long goat-like face, ape-like arms. Not a bear: no bear face, no round ears, not on all fours | none; white wool against the ink |

---

## 5. Wave 1: spot drawings for the new kit (23)

Same as section 1: one object, centered, on plain paper, square, bold enough to read small. They use
Hunt glyphs until these land. Add each with `python3 scripts/prep-card-art.py <drawing> <card-id>`.

| Card id | Subject | Hint of color |
|---|---|---|
| `audio-recorder` | A handheld cassette recorder with a little microphone on a cord, the reels visible | red record button |
| `camera-drone` | A four-rotor camera drone hovering, its camera pointing down | the green status light |
| `emf-meter` | A handheld EMF meter with a row of five lights on top, the needle swung far right | the red top light |
| `spotlight` | A big handheld spotlight with a pistol grip, a cone of light shining out to the right | pale yellow of the beam |
| `hunting-blind` | A small camouflage hunting blind tent with a dark viewing window | none |
| `field-journal` | An open, worn field journal with sketches of footprints and a pencil lying on it (no readable words) | aged yellow paper |
| `game-feeder` | A barrel game feeder hanging from a branch, corn spilling below | gold of the corn |
| `hail` | Hailstones bouncing off a dented car hood under a dark cloud | icy white-blue of the hail |
| `blizzard` | A buried signpost in a whiteout, snow driving sideways | icy blue |
| `dust-devil` | A tall spinning dust devil over a desert floor, tumbleweeds caught in it | dusty orange |
| `drizzle` | A single small cloud with fine drizzle over an umbrella | none |
| `harvest-moon` | A huge low moon rising over a field of stacked corn shocks | warm orange of the moon |
| `morning-mist` | Low mist lying over a pond at dawn, a cattail stand at the edge | pale gold of first light |
| `rubber-mask` | A rubber monster mask hanging empty on a nail, mouth gaping | none |
| `fishing-line-puppet` | A carved wooden creature puppet dangling from fishing line from a rod tip | red of the bobber |
| `blurry-video` | An old camcorder with a flip-out screen showing a smeared, blurry shape | none |
| `planted-hair-sample` | A tuft of coarse hair in a small labeled evidence bag (no readable words) | none |
| `tall-tale` | A man at a campfire, arms spread wide telling a story, sparks rising | orange of the fire |
| `green-chile-stew` | A cast-iron pot of green chile stew with a wooden spoon | green of the chile |
| `runza` | A baked bread pocket cut open to show its beef and cabbage filling | golden crust |
| `spam-musubi` | A slice of grilled Spam on a block of rice wrapped with a band of nori | pink of the Spam |
| `clam-chowder` | A bowl of clam chowder with oyster crackers and a clam shell beside it | none; creamy white |
| `shoofly-pie` | A shoofly pie with a slice cut out, crumb topping on top | brown of the molasses |

---

## 6. Wave 3: trips, strays and full art (46)

All of these are **full-art scenes**, like the Legendaries' and Wave 2's: landscape, about 16:10, the
creature centered and filling about half the height, the place unmistakable at card size. Same
engraving style, one hint of color.

Template: *"Naturalist engraving, a full landscape scene, fine ink cross-hatching on cream paper,
mostly black and gray with a single hint of [color]. [Scene]. The creature is centered and fills
half the frame. Light from upper left. No text, no border, no frame."*

Add each with `python3 scripts/prep-card-art.py <drawing> <card-id> --scene`. No readable words
anywhere: signs, shop fronts and plates are suggested with ink lines.

### Migration variants (12): real trips from the Hunt

| Card id | Scene | Hint of color |
|---|---|---|
| `bigfoot-florida` | Bigfoot as a winter snowbird on a Florida beach: big footprints across the sand, palm trees, a lifeguard stand, the ocean behind | turquoise of the water |
| `route-66-road-coyote-chicago` | The neon road coyote trotting past the start of Route 66 in Chicago in January: snowbanks, the elevated train, city towers behind | neon green of the coyote |
| `skunk-ape-carolinas` | The Skunk Ape wading through a Carolina tidal marsh at sunset in summer, a shrimp boat far off | orange of the sunset on the water |
| `tahoe-tessie-havasu` | Tahoe Tessie's long back rising in Lake Havasu's blue water, red desert cliffs and a stone bridge behind | warm red of the cliffs |
| `ozark-bigfoot-spring-break` | The Ozark Bigfoot on a South Padre Island beach at spring break: beach umbrellas, a volleyball net, gulls | yellow of a beach umbrella |
| `champ-florida-springs` | Champ is the subject: a long-necked lake serpent with a small plesiosaur head and dark humps, rising out of a clear Florida spring, filling most of the frame. Two small manatees drift low in the water beside it for scale, cypress trees around the spring. The serpent must be clearly visible, bigger than the manatees | aqua of the spring |
| `gloucester-sea-serpent-maine` | The sea serpent's coils off a rocky Maine coast in summer: a lighthouse, lobster buoys bobbing | red of a lobster buoy |
| `smoky-mountain-bigfoot-myrtle-beach` | The Smoky Mountain Bigfoot on its beach week at Myrtle Beach: a pier, a Ferris wheel, a sand bucket at its feet | blue of the sand bucket |
| `maryland-goatman-reunion` | Two goat-headed figures on Old Alton Bridge in Texas at night in October: the family reunion, a lantern between them | orange of the lantern |
| `dogman-deer-season` | The Dogman at a November woods' edge in Wisconsin, a hunter's tree stand in the oaks, frost on the grass | blaze orange of a hunter's cap hung on the stand |
| `bluegrass-fiddle-cricket-convention` | A giant cricket fiddling on a stage at a summer fiddlers' convention in the Virginia hills, lawn chairs and string lights | warm gold of the string lights |
| `paul-bunyans-babe-out-west` | Babe the Blue Ox hauling a sled of giant logs through Pacific Northwest old-growth forest in summer | the ox's blue hide |

### Strays (6): made-up trips, cheap and odd

| Card id | Scene | Hint of color |
|---|---|---|
| `champ-city-fountain` | Champ's head and humps rising out of a big stone fountain in a city square, pigeons scattering, people's legs hurrying past | blue of the fountain water |
| `mothman-vegas-chapel` | Mothman standing at the door of a little Las Vegas wedding chapel at night, a heart-shaped sign of bulbs above (no words) | red of its eyes |
| `jackalope-times-square` | The Jackalope standing on a crosswalk in Times Square at night, giant glowing billboards (no words) and yellow taxis | yellow of a taxi |
| `dover-demon-mardi-gras` | The Dover Demon on a New Orleans balcony during Mardi Gras, strings of beads hanging from the iron railing | purple of the beads |
| `hodag-santa-monica` | The Hodag on the Santa Monica Pier at sunset, the Ferris wheel behind, surfers below | orange of the sunset |
| `lizard-man-alaska` | Lizard Man shivering in an Alaskan snowfield in a knitted scarf, a moose watching from the spruce | red of the scarf |

### Full art for the new Legendaries (13)

| Card id | Scene | Hint of color |
|---|---|---|
| `gumberoo` | A hairless, rubbery, round beast in a Northern California redwood forest, a dented old rifle bullet bouncing off its side | pink of its skin |
| `wood-devils` | Tall, thin gray figures half blended into birch trunks in a New Hampshire forest at dusk; only their outlines give them away | none; gray on gray |
| `colossal-claude` | A long-necked creature rising beside a lightship at the mouth of the Columbia River, a sailing ship's crew pointing | red of the lightship's hull |
| `utah-lake-monster` | A serpent in Utah Lake at dawn with the Wasatch peaks behind and an early settler's wagon on the shore | pale gold of the dawn |
| `pigman-of-vermont` | A pig-faced man at the edge of the Devil's Washbowl gully in the Vermont woods at night | pink of its snout |
| `big-sky-antler-hawk` | A hawk with small antlers diving over a Montana prairie under an enormous sky, a jackalope bolting below | gold of the prairie grass |
| `the-associate` | An uncanny, too-tall store associate with a smooth blank face and no features, in a vest and blank name tag, standing in a long, empty big-box store aisle under fluorescent lights; the same figure tiny at the end of the next aisle. No animals anywhere | blue of the vest |
| `the-registrar` | A many-handed figure with no mouth behind a long office counter, rubber stamp raised, stacks of forms everywhere | red of the wet stamp ink |
| `bozho` | Madison's lake serpent tipping a canoe on Lake Mendota, the Wisconsin capitol dome across the water | green of the canoe |
| `i-80-road-coyote` | The neon-green coyote trotting along I-80 across the Nebraska plains at dusk, a long road to the horizon | neon green of the coyote |
| `cascade-fog-elk` | An elk with fog dripping from its antlers, standing in a Cascades meadow in the moment the fog lifts | silver of the fog |
| `mri-moth` | A huge gray moth in an old abandoned hospital wing, keys, paperclips and bobby pins clinging to its wings | the hint of steel blue on the metal |
| `sanatorium-hill-hound` | A huge gray hound walking the long porch of an old hilltop sanatorium at dusk, guarding it | amber of a single lit window |

### Full art for the Sacred cards (15)

Drawn with respect, as the Hunt draws them: calm, dignified, in their own places, never as monsters
to be fought. No faces in close-up for the Nightmarchers; no gore or menace for any of them.

| Card id | Scene | Hint of color |
|---|---|---|
| `kushtaka` | The land otter people at a misty Southeast Alaska shoreline, otters on the rocks, one figure half otter, half person, at the water's edge | none; soft gray fog |
| `tizheruk` | A huge sea creature's back rising in the dark water off King Island, Alaska, the stilt houses on the cliffs above | pale green of the sea ice |
| `skinwalker` | A lone coyote's silhouette on a red mesa at night under the stars, seen from far off, nothing shown up close | red of the mesa |
| `tahquitz` | Tahquitz Peak in the San Jacinto Mountains at dusk, a faint glow of light high on the granite | gold of the glow |
| `thunderbird` | A great bird with vast wings over a plains storm, lightning running through its feathers | yellow-white of the lightning |
| `menehune` | Small master builders finishing a stone fishpond wall on Kauaʻi by moonlight, the work nearly done | silver of the moon on the water |
| `moo` | A great lizard guardian resting by a waterfall pool in a Hawaiian valley, ferns and ʻōhiʻa trees | red of the ʻōhiʻa blossoms |
| `nightmarchers` | A calm procession seen from far away along an old trail through a valley at night: figures in feathered cloaks and helmets carrying kāhili and torches | the torch flames |
| `piasa-bird` | The Piasa painted on the limestone bluffs above the Mississippi at Alton, and the great bird itself flying past them | red of the painting |
| `pukwudgie` | Small trickster folk among the rocks and pines of Freetown–Fall River State Forest, one peeking from behind a boulder | none |
| `pukwudgie-of-indiana` | One knee-high creature, not a person: gray skin, large pointed ears, a row of porcupine quills down its back, crouched on the grassy earthworks at Mounds State Park, Indiana, at dusk. No people, no robes, no clothing, no crowd | gold of the evening grass |
| `wendigo` | A gaunt figure seen far off across a frozen northern lake in a winter storm, bare trees, deep snow | icy blue |
| `miniwashitu` | A one-eyed, horned water creature in the Missouri River at dusk, the river bluffs behind | red of the sunset on the water |
| `stick-people` | Thin forest beings among the trees of the Plateau, a trail winding off into the dark, a traveler's lantern far down it | warm amber of the lantern |
| `sasquatch` | Sasq'ets standing calmly among old cedars by a river in the Sts'ailes homeland, mist on the water | green of the cedar boughs |

---

## 7. Weather cards: full-art skies (13)

The 13 Weather cards still draw their sky in code (flat cloud shapes, triangle trees, rain lines) with
a small spot drawing on top. A full-art scene replaces all of that. Landscape, about 16:10, **no
creature**: the weather itself is the subject, over an American landscape. Weather cards show a
squarer window than cryptid cards, so keep everything important in the middle three-quarters of the
width. Same engraving style, one hint of color.

Template: *"Naturalist engraving, a full landscape scene, fine ink cross-hatching on cream paper,
mostly black and gray with a single hint of [color]. [Scene]. The weather fills the sky and is the
subject; the important part is in the middle. Light from upper left. No people, no animals, no text,
no border, no frame."*

Add each with `python3 scripts/prep-card-art.py <drawing> <card-id> --scene`.

| Card id | Scene | Hint of color |
|---|---|---|
| `clear-skies` | A wide clear sky over a quiet prairie and a lone windmill at mid-morning, a single wispy cloud | pale gold of the sun |
| `fog-rolls-in` | A thick bank of fog rolling over a lake and swallowing a pine forest on the far shore, a dock fading into it | none; soft gray stippling |
| `rain` | Steady rain over a hollow in the Appalachian hills, a tin-roofed barn and a muddy road with puddles | slate blue in the puddles |
| `thunderstorm` | A towering thunderhead over open farmland at dusk, one forked lightning bolt striking a lone tree | yellow-white of the bolt |
| `snowfall` | Large snowflakes falling over a quiet spruce forest and a snowed-in cabin with smoke from its chimney | icy blue in the snow's shadows |
| `high-wind` | Wind tearing across a ridge: bare trees bent hard, leaves and a scrap of newspaper streaming away | none |
| `full-moon` | A huge full moon rising over a swamp of cypress trees, its reflection on the black water | pale silver-yellow moonlight |
| `hail` | Hailstones hammering a parked pickup and bouncing off a gravel lot under a dark green-gray cloud | icy white-blue of the hail |
| `blizzard` | A whiteout on a mountain pass: snow driving sideways, a half-buried road sign and snow poles | icy blue |
| `dust-devil` | A tall dust devil spinning across a desert flat in the Southwest, tumbleweeds and red buttes behind | dusty orange |
| `drizzle` | A gray drizzly afternoon on a small-town main street, an open umbrella left leaning on a bench | none |
| `harvest-moon` | A huge low orange moon rising over a field of stacked corn shocks and a red barn at dusk | warm orange of the moon |
| `morning-mist` | Low mist lying over a pond at dawn, cattails at the edge and the first light through the trees | pale gold of first light |

---

## 8. Full-art scenes for Rare and Ultra Rare cards (76)

The prompts are in `RARE-SCENES.txt`, Ultra Rares first. Each scene also unlocks the card's Field Photo
print. Add each with `python3 scripts/prep-card-art.py <drawing> <card-id> --scene`.

## 9. Dec 18: spot drawings for Debunk and the Discredit cards (4)

Same as section 1: one object, centered, on plain paper, square, bold enough to read small. They use
Hunt glyphs until these land. Add each with `python3 scripts/prep-card-art.py <drawing> <card-id>`.

| Card id | Subject | Hint of color |
|---|---|---|
| `debunk` | A face-down playing-card-sized photograph torn in half, the two pieces drifting apart, a magnifying glass lying across them | red of a pushpin through one half |
| `unreliable-witness` | An old rocking chair on a porch board, a man's straw hat left on the seat and a half-empty jug of moonshine beside it, rocking slightly (motion lines) | amber of the jug |
| `skeptics-report` | A thick stapled report on a clipboard, a fountain pen across it and a big ink stamp mark on the cover (no readable words: a blank oval stamp) | red of the stamp mark |
| `retraction` | A small-town newspaper folded open to a tiny correction box, with a big ink X drawn over a grainy photo of a tall hairy figure (no readable words) | red of the ink X |

## 10. Dec 18: filling the gaps (20 spot drawings, 9 stray scenes)

### Spot drawings (20)

Same as section 1: one object, centered, on plain paper, square, bold enough to read small. They use
Hunt glyphs until these land. Add each with `python3 scripts/prep-card-art.py <drawing> <card-id>`.
Template: *"Naturalist engraving of [subject], fine ink cross-hatching on plain cream paper, mostly
black and gray with a single hint of [color], isolated object, centered, light from upper left, no
background, no text, no border."*

| Card id | Subject | Hint of color |
|---|---|---|
| `night-shift-trucker` | A trucker's cap and a steaming thermos of coffee on the dashboard ledge of a big rig, a CB radio handset hanging beside them | amber of the dash light |
| `sheriffs-deputy` | A small-town deputy's campaign hat resting on a notepad, a star badge pinned to the hatband and a pencil beside it | gold of the star badge |
| `old-timer` | A corncob pipe and a pair of wire spectacles resting on a worn porch rail, a whittled walking stick leaning beside them | the ember in the pipe bowl |
| `hunting-party` | Three blaze-orange hunting caps hung on the tines of a deer antler coat rack | blaze orange of the caps |
| `local-reporter` | A press card tucked in a fedora's band, with a reporter's notebook and a flash camera with a round bulb reflector | the glint of the flash bulb |
| `flash-flood` | A mailbox on a post standing in rushing floodwater, the water curling around it | muddy brown of the water |
| `unmarked-graves` | Three small weathered fieldstones in a row, half sunk in grass, a few wildflowers between them | pale violet of the wildflowers |
| `bookmobile` | A little old bookmobile van with its side open, shelves of books inside (no readable words) | the red stripe along its side |
| `new-footbridge` | A short new wooden footbridge with rope rails, the fresh-cut planks lighter than the posts | pale yellow of the new wood |
| `ghost-town` | A leaning false-front saloon with a broken swinging door and a tumbleweed caught against the step (no readable words) | dusty ochre of the boards |
| `hoax-hunter` | A big magnifying glass held over a fake rubber Bigfoot foot, the zipper visible through the lens | the red zipper pull |
| `bluebird-day` | A mountain bluebird perched on a fence post, feathers fluffed in the sun | sky blue of the bird |
| `viral-video` | An old smartphone propped on a tripod, its screen showing a blurry tall figure, little heart icons floating up from it | red of the hearts |
| `costume-contest` | A Bigfoot costume on a hanger with a blue-ribbon rosette pinned to its chest | blue of the ribbon |
| `burnt-ends` | A paper boat of Kansas City burnt ends with sauce, a slice of white bread and two pickle chips | deep red-brown of the sauce |
| `sopaipillas` | Three puffy sopaipillas on a plate with a small bottle of honey | gold of the honey |
| `boiled-peanuts` | A paper sack of boiled peanuts, a few shells spilled beside it | pale tan of the shells |
| `pasty` | A half-moon Upper Peninsula pasty with a crimped edge, one end broken open showing beef and rutabaga | golden crust |
| `marionberry-pie` | A slice of marionberry pie on a plate, lattice crust, a fork beside it | deep purple of the berries |
| `malasadas` | Three sugar-dusted malasadas in a small paper box | pale pink of the box |

### Stray scenes (9), optional

The strays already show their cryptid's own drawing. These full-art scenes would replace it, like
section 6's strays. Add each with `python3 scripts/prep-card-art.py <drawing> <card-id> --scene`.

| Card id | Scene | Hint of color |
|---|---|---|
| `bigfoot-big-island` | Bigfoot on a black-sand beach in Hawaii, palms and a volcano slope behind, holding a cup of shave ice | rainbow of the shave ice |
| `mothman-kilauea` | Mothman hovering at night over the glowing lava lake of Kīlauea, wings spread, red eyes | orange glow of the lava |
| `phantom-kangaroo-maui` | A ghostly kangaroo mid-hop along a Maui beach at dawn, surfboards stuck in the sand | pink of the dawn |
| `skunk-ape-san-juan` | The Skunk Ape on a colorful old street in San Juan, Puerto Rico, among balconies with flowers | coral of the house fronts |
| `lizard-man-el-yunque` | Lizard Man under a waterfall in the El Yunque rainforest, giant ferns all around | green of the ferns |
| `jersey-devil-roswell` | The Jersey Devil perched on a desert water tower near Roswell, New Mexico, a flying saucer shape in the night sky | pale green of the saucer's light |
| `dover-demon-sedona` | The Dover Demon standing among the red rocks of Sedona, Arizona, at sunset | red of the rocks |
| `loveland-frog-lake-mead` | The Loveland Frog sunning itself on a houseboat deck on Lake Mead, the dam far off | turquoise of the water |
| `wampus-cat-moab` | The Wampus Cat crouched under Delicate Arch near Moab, Utah, at night | rust of the arch |
