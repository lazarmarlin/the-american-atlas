# Hospital cryptids: art prompts

The creatures are in `hospital_cryptids.csv` (all original, made up for the game). They live in old
and abandoned hospitals, never working ones, so nobody plays the hunt inside a real hospital.

**The same style as every other drawing** (see `../cryptids/README.md`): an old naturalist engraving.
Fine ink line work on cream paper, mostly black and gray, with **one** small hint of color. Full body,
centered, about the same scale as the rest, light from the upper left, roughly a three-quarter view, with
a clear outline (it becomes the "???" silhouette). Plain paper with nothing touching the edges, square.

Keep them eerie or funny, never gory: no blood, needles, wounds or patients. Props stay small and few,
so the outline still reads as the creature.

Each prompt starts with the shared style line:

> Antique naturalist engraving, fine black ink cross-hatching on plain cream paper, mostly black and
> gray, one small accent of color, full body centered with empty margins, three-quarter view, light from
> the upper left, clean outline, no background scenery, no text.

## Prompts

1. **gurney-crawler** (Gurney Crawler). A long, low, six-legged creature like a cross between a
   centipede and a greyhound, clinging on top of an old wheeled hospital gurney, head turned back over
   its shoulder. Accent: one small rust-orange wheel.

2. **code-blue-heron** (Code Blue Heron). A tall wading heron standing on one leg on a tiled floor, neck
   in an S-curve, beak open mid-call, long plumes like a stethoscope draped over its back. Accent:
   slate-blue feathers on the head and neck.

3. **ventilator-wyrm** (Ventilator Wyrm). A thick serpent coiled loosely, its body ribbed in deep
   accordion pleats like ventilator tubing, one section of the coil swelled with a breath. A calm,
   heavy-lidded head. Accent: pale aqua along the pleats.

4. **the-night-shift** (The Night Shift). A tall, gaunt, gray humanoid, too long in the arms, slumped
   with tired shoulders, in faded scrubs and worn clogs, holding a paper coffee cup. Hollow, sleepy eyes,
   no other features. Accent: a dull amber badge clip on the chest.

5. **pager-imp** (Pager Imp). A tiny round imp with big ears and a wide grin, perched on an old
   rectangular pager as big as itself, one finger pressing the button, mid-hop. Accent: a small green
   glow on the pager's screen.

6. **defib-eel** (Defib Eel). A long eel arched in an S-shape over a shallow puddle, small crackling arcs
   of static along its spine, two round paddle-shaped fins near the head. Accent: electric yellow sparks.

7. **linen-ghoul** (Linen Ghoul). A walking heap of white hospital sheets and folded blankets, roughly
   man-height, two dark gaps where eyes would be, the hem dragging on the floor like a train. No limbs
   showing except two stubby feet. Accent: a faded pale-blue stripe on one blanket.

8. **mri-moth** (MRI Moth). A huge moth seen from above at an angle, wings spread, with small metal
   things stuck flat to its wings: a key, a paperclip, a bobby pin, a coin. Feathery antennae. Accent:
   the coin and key in copper.

9. **waiting-room-sloth** (Waiting Room Sloth). A three-toed sloth sitting upright in an old molded
   plastic waiting-room chair, holding a clipboard and a small paper ticket, looking patient and
   resigned. Accent: the red number on the ticket.

10. **autoclave-salamander** (Autoclave Salamander). A plump salamander curled on the edge of a steaming
    metal tray, wisps of steam rising off its back, a content half-smile. Accent: a pink-hot glow on the
    belly and toes.

11. **elevator-owl** (Elevator Owl). A tall long-eared owl perched on an old brass elevator floor
    indicator (the half-circle dial with an arrow), feathers fluffed, beak open mid-hoot. Accent: the
    arrow on the dial in brass gold.

12. **biohazard-blob** (Biohazard Blob). A round, wobbly, jelly-like blob with two small eyes and a
    shy expression, half-tucked into an open lidded bin. Smooth, shiny, with ink-line highlights.
    Accent: a red-orange tint on the bin lid only (no symbol, no text).

13. **sanatorium-hill-hound** (Sanatorium Hill Hound, legendary). A huge, rangy gray hound standing
    alert and proud, head up, one forepaw raised, with a thick ruff and long legs, as large as a pony.
    Dignified, a guardian. Accent: pale silver-blue eyes.

## Before they go in the catalog

- **Where they spawn.** The hunt has no hospital spot type. The simplest fit is the existing `ruins` kind
  (abandoned places), and the Sanatorium Hill Hound needs one real spot picked, viewed from outside only.
- **Ids.** The ids above are suggestions; `scripts/gen-cryptid-catalog.py` makes them from the names.
- **Drawings.** Save each one here as `<id>.jpg`, then run `python3 scripts/prep-cryptid-art.py`.
