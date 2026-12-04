# Hollow Creek stories

The running mysteries in Basecamp → Town → Story. Each story is one JSON file in this folder. To add
one, drop in a new file. No code changes needed.

```
stories/
  2026-12-02-quarry-lights.json   one file per story, named by start date
  rules.mjs                       what a story must look like (the app and the check share it)
```

## Adding a story

1. Generate a story with the **story prompt** below. Fill in the bracketed parts first.
2. Save it as `stories/<start date>-<id>.json`, for example `stories/2027-01-04-ice-shanty.json`.
3. Run `npm run stories:check`. It lists anything the app would reject (a townsperson who doesn't
   exist, a clue id used twice, a story that overlaps the one before) and the art still to draw.
4. Optional: draw the art with the **art prompt** below (the trophy, and any portraits still
   missing). Until then the emoji stands in.
5. Commit and ship. Like Critter and the market, a story is the same for everyone. Each chapter comes
   out at 8 AM Eastern on its day.

One story at a time: a story has to start after the last one's final chapter. Leave a few days between
them.

## How a story works

- **Chapters** come out on set days (day 0 is the start date), with a phone notification for each. Each has a clipping from the *Hollow
  Creek Courier* and a few Critter posts by the townsfolk.
- **Clues** turn up as you play. The `how` field says how you get each one:
  - `free`: it comes with the chapter.
  - `ask` + `who`: ask that person. The player has to find them at their kind of place near them (`ask.at` in `src/lib/cast.ts`: Luann at a diner, café or bakery, Hal at a hardware store…) and bring what they want from the bag (`ask.wants`), which they keep. Two days after the clue's chapter, word gets around and they can be asked from anywhere, still with the item.
  - `night`: catch anything after dark while the story's on.
  - `cam`: put out a trail cam while the story's on.
- **Theories** open with the chapter marked `"theories": true` and close when the last chapter comes
  out. The last chapter is the ending: it reveals what happened, and it has no clues.
- Getting it right pays `reward` dollars plus `allClues` more for every clue, and the `trophy` goes in
  your station.

## The story prompt

> You're writing a **two-week mystery** for Cryptid Hunt, a phone game about hunting cryptids
> (Bigfoot, Mothman, lake monsters and so on) around real places in the US. The mystery takes place in
> **Hollow Creek**, a small fictional town where everyone knows everyone. It's told in chapters: a
> clipping from the local paper, the *Hollow Creek Courier*, plus short posts by the townsfolk on
> **Critter**, the game's parody social network. Players collect clues as they play, pick a theory near
> the end, and the last chapter reveals the truth.
>
> **Tone:** funny, warm, small-town, a little unhinged, never mean. Think a cozy mystery crossed with a
> local Facebook group. No real people or brands, no profanity, no politics, nothing about kids,
> nothing violent, gross or frightening. Nobody gets hurt. The answer can be a cryptid, a person or a
> mix, but it must be **fair**: the clues should point to it once you put them together, with one or two
> red herrings that also make sense. Best is an answer that's a little surprising but obvious looking
> back. A wink at the end that leaves a new mystery open is nice.
>
> **The townsfolk** (use only these, by id):
> - `luann`: Luann Pruitt, owns Luann's Diner. Knows everything by breakfast. Names pie specials after sightings. Dale's big sister.
> - `dale`: Dale Pruitt. Faked a Bigfoot video on Route 9 in 2019 ("the Dale situation"). Nobody believes him now. Swears he's seen the real thing.
> - `bev`: Bev Calloway, retired park ranger, 31 years on the ridge. Practical; "most of the time it's an elk." Won't talk about 1994.
> - `halvorsen`: Dr. Eleanor Halvorsen, BCZ, the Bureau's cryptozoologist. Precise, dry, underfunded (the Bureau's regional budget is a bicycle with a flat). Never says Dale's name.
> - `pam`: Pam Whitlock, county clerk. Processes every permit; can't tell you who applied, but her eyebrows can.
> - `terry`: Terry Vasquez, runs nine trail cams. Forty thousand deer photos and one that isn't. Bev trained him.
> - `nancy`: Nancy Greer, overnights at the Route 9 truck stop. Sees the town's whole night. Writes notes on receipt paper.
> - `otis`: Otis Beaumont, seventy years on the river. Tells the old stories. Remembers 1961.
> - `hal`: Hal Brandt, owns Brandt Hardware. Knows what the town's buying (plaster, batteries, flashlights). Dale still owes him $41.
> - `sue`: Sue Marsh, retired biology teacher, the town skeptic. "It was an owl. Or a bear. Or Dale."
> - `pete`: Plaster Pete Kowalski. Casts every print. Most crack. Brings the best ones to Dr. Halvorsen on Mondays.
> - `bernard`: Bernard Pines, runs Ponzi Pines Capital, a hedge fund that goes up every day (don't ask how), and Pines Brokerage ("zero commission!"). Pine-green blazer, always has an opportunity.
> - `vance`: Vance Kettle, ex-Chicago short seller, runs Kettle & Co. upstairs from Brandt Hardware. Dry, sarcastic, drinks tea. Thinks Ponzi Pines is a fraud. He and Bernard can't stand each other.
> - `chip` (posts only): Chip Hollister, loud host of the TV show *Bucks Wild!*, always wrong about stocks.
>
> **Stories so far** (don't repeat these answers): [list each story's title and what the answer was,
> e.g. "The Lights Over the Quarry: Bernard Pines faking lights with drones to sell a fund"].
>
> **This story:** [optional: a theme, a season or holiday, a creature, who's at the center of it].
> It starts on **[start date, yyyy-mm-dd]**.
>
> **Shape:**
> - 6 to 8 chapters over about 14 days (`day` 0 for the first, rising after that; the last on about day 14).
> - Each chapter: a `title` (under 60 characters), a newspaper `headline` in capitals (under 80), a
>   `clipping` (60 to 120 words, in the voice of a small-town paper), and 3 or 4 `posts` (each under 240
>   characters, by a townsperson id or `chip`, with `min`, the minutes after the chapter comes out:
>   spread them from about 3 to 90). The last chapter can have one post a day or two later
>   (`min` up to 5760) that teases what's next.
> - 9 to 12 **clues** in all, spread across the chapters before the ending. Each has a short `id` (lowercase
>   words joined by dashes), a `title` (under 40 characters), a `text` (under 360) and a `how`. Mix them:
>   2 `free`, 1 `night`, 1 `cam`, and the rest `ask` with the person who'd plausibly know (each `ask` clue
>   should be from someone different where possible). Clue text is what the player learns, in that
>   person's voice where it's an `ask`.
> - 4 **theories** (`id`, a `label` under 40 characters, a `line` under 160 making the case for it). Mark
>   the chapter about two-thirds of the way through with `"theories": true`; that's where picking opens.
>   One theory is the `answer`.
> - The **last chapter** is the reveal: the clipping says what really happened. It has no clues.
> - A **trophy** for getting it right: something from the story the player keeps on a shelf (`id`,
>   `name` under 40 characters, one `emoji`, `slot`: `wall`, `floor` or `desk`). Its id must be new.
> - `reward`: 25. `allClues`: 15. `ending.right` and `ending.wrong`: one or two sentences each (under 240),
>   shown after the reveal.
>
> Return **only** the JSON object, no commentary, exactly in this shape:
>
> ```json
> {
>   "id": "short-id",
>   "title": "The Story Title",
>   "blurb": "One or two sentences that set up the mystery (under 200 characters).",
>   "start": "2027-01-04",
>   "theories": [{ "id": "a", "label": "…", "line": "…" }],
>   "answer": "a",
>   "trophy": { "id": "short-trophy-id", "name": "…", "emoji": "🏆", "slot": "desk" },
>   "reward": 25,
>   "allClues": 15,
>   "ending": { "right": "…", "wrong": "…" },
>   "chapters": [
>     {
>       "day": 0,
>       "title": "…",
>       "headline": "…",
>       "clipping": "…",
>       "posts": [{ "who": "luann", "min": 5, "text": "…" }],
>       "clues": [{ "id": "…", "title": "…", "text": "…", "how": { "by": "ask", "who": "terry" } }]
>     }
>   ]
> }
> ```

## The art prompt

Art goes in `art/glyphs/` as a PNG named exactly as below, then `python3 scripts/make-glyphs.py`
(or put it on the `feat/glyph-art` branch and ask Claude to bring it in). Square, 1024 × 1024.

**Style (for everything):** an old naturalist engraving. Fine black ink line work and cross-hatching
on cream paper, mostly black and warm gray, with one small touch of muted color. The subject alone,
centered, with plenty of empty paper around it and nothing touching the edges. Plain paper background:
no border, no frame, no ground shadow, no text other than what's asked for.

**A story's trophy** (`decor-<trophy id>.png`):

> An old naturalist engraving of [the trophy, described: what it is, what it's made of, one detail from
> the story], as an object on its own. Fine black ink line work and cross-hatching on cream paper,
> mostly black and warm gray with one small touch of muted [color]. Centered, three-quarter view, light
> from the upper left, plenty of empty paper around it, nothing touching the edges. No border, no
> shadow on the ground, no text.

For the first story: `decor-quarry-drone.png`: *a small four-armed drone with propellers, a bundle of
dark craft feathers duct-taped underneath, an LED light on each arm, and a little pine-tree sticker on
its side; one touch of muted red on the lights.*

For the second story: `decor-pinecone-ornament.png`: *a large pinecone hanging from a twist of dry
grass tied in a careful knot, a few strands of silver tinsel wound through its scales and one small
glass bead caught in it; one touch of muted blue on the bead (like Luann's bluebird).*

**A townsperson's portrait** (`cast-<id>.png`):

> An old naturalist engraving, a head-and-shoulders portrait of [the person, described], looking
> slightly off to one side with [expression]. Fine black ink line work and cross-hatching on cream
> paper, mostly black and warm gray with one small touch of muted [color] on [one detail]. Centered in
> a circle-friendly composition (the head in the middle, shoulders cut off by the bottom third), plenty
> of empty paper around it, nothing touching the edges. No border, no frame, no text.

The thirteen:

- `cast-luann`: a woman in her fifties, diner owner, hair pinned up with a pencil through it, apron, a coffee pot in hand; warm, knowing half-smile. Color: the red of a checked apron.
- `cast-dale`: a scruffy bearded man in his forties in a flannel shirt and a trucker cap, holding a blurry photo; indignant. Color: the faded red flannel.
- `cast-bev`: a weathered woman in her sixties in a retired park ranger's flat hat and a fleece, binoculars round her neck; skeptical squint. Color: the hat's olive green.
- `cast-halvorsen`: a precise woman in her fifties with round wire spectacles, a neat bun and a lab coat over a cardigan, holding a magnifying loupe; dry, unimpressed. Color: a small gold Bureau pin.
- `cast-pam`: a county clerk in her sixties with reading glasses on a beaded chain and a cardigan, a rubber stamp in hand; one eyebrow raised. Color: the red of the stamp's ink.
- `cast-terry`: a young man in his twenties in a camo cap and a vest full of SD cards and batteries, a trail cam under his arm; eager. Color: a green power light on the cam.
- `cast-nancy`: a woman in her forties in a truck stop polo and a name tag, a pencil behind her ear and a strip of receipt paper; tired but sharp. Color: the warm yellow of a neon "OPEN" glow on her face.
- `cast-otis`: an old man in his eighties with a white beard and a battered fishing hat full of lures, a pipe; calm, faraway look. Color: one blue fishing lure.
- `cast-hal`: a broad, cheerful man in his fifties in a hardware store apron with a tape measure, a pencil behind his ear; amused. Color: the orange of the apron.
- `cast-sue`: a sharp woman in her sixties with short gray hair and half-moon glasses, a field guide to owls under her arm; arms crossed, smug. Color: the guide's green cover.
- `cast-pete`: a lanky man in his thirties, kneeling posture, holding up a cracked plaster cast of a footprint, plaster on his hands; hopeful. Color: none on him, a touch of blue on the bucket handle.
- `sq-mascot`: Squatchslist's logo. A tired, gentle Bigfoot in a knitted cardigan and reading glasses, hunched over an old beige CRT computer monitor and a chunky keyboard, one big finger hovering over a key, a mug beside the monitor; seen from the front, head and shoulders above the monitor. Color: a touch of muted purple on the cardigan.
- `cast-vance`: a lean, sharp-featured man in his sixties with close-cropped gray hair and reading glasses pushed up on his forehead, shirtsleeves rolled up, holding a steaming tea mug, a stock ticker tape curling over his shoulder; one eyebrow up, unimpressed. Color: a touch of muted copper on the kettle-shaped mug.
- `cast-bernard`: a smooth man in his fifties with slicked hair and a big smile in a pine-green blazer with a pine-tree lapel pin, holding out a business card. Color: the pine-green blazer.
