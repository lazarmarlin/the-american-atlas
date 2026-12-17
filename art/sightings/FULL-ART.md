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
| `bigfoot-bluff-creek` | A creek bed in tall redwood forest: a big, dark, hair-covered figure mid-stride across a gravel bar, glancing back over its shoulder, logs and rocks around it | none in the creature; a hint of rust-brown in the redwood bark |
| `kelly-hopkinsville-goblins` | A Kentucky farmhouse at night, seen from the yard: three small, big-eared, glowing-eyed goblin figures peeking over the porch rail and from behind a tree | a silver glow on their skin |
| `black-dog-of-the-hanging-hills` | Rocky Connecticut ridge with old basalt cliffs: a small, calm black dog sitting on a ledge, looking at the viewer, an old stone tower in the distance | none in the dog; a faint gray-blue sky |
| `mesa-thunder-lizard` | A high desert mesa under a storm: a huge, long-necked lizard-like creature standing on the mesa edge, lightning splitting the sky behind it | the yellow-white of the lightning |

Leave out anything that copies a known painting, movie still, or famous photograph; each scene
should be its own.
