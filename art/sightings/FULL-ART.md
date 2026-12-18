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
| `sheepsquatch-winter` | Winter: a huge white woolly creature in a snowy West Virginia hollow, icicles on a creek's rocks | none; white wool against the ink |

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
