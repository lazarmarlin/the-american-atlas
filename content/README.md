# Live content

New Critter posts and accounts, Hollow Creek stories, gear ads and pictures reach every phone
**without an app update**. They live on Cloudflare R2 (under `hunt/content/`). The server reads them
there, and phones check with it when the hunt opens, every half hour, and whenever the app comes back
to the front. Each phone keeps a copy, so the content is there offline too.

## Two ways to add content

**1. Publish from the app (live in minutes, no deploy).** Sign in as an admin (an email in the server
setting `ADMIN_EMAILS`) and open Basecamp › Money › Wallet › **Live content · admin**. Then:

- **To add a pack:** choose the kind, give it a name, paste the JSON, tap **Check**, then **Publish**.
  The app checks it with the same rules as the repo and turns down anything broken. A story with the
  same id as a live one replaces it.
- **To add a picture:** choose a file and type its name. The app shrinks it to 512 px and publishes it.
- **To remove something:** it's under *Published here*, with a **Take down** button.

**2. Commit it to the repo (live with the next deploy).** Files in these folders are pushed to R2 at
the end of every build (`scripts/sync-content.mjs`), and only new or changed ones are sent:

| What | Where | Format and prompt |
| --- | --- | --- |
| Critter posts and accounts | `critter/posts/`, `critter/accounts/` | `critter/README.md` |
| Hollow Creek stories | `stories/` | `stories/README.md` |
| Gear ads | `content/ads/` | below |
| Pictures | `art/glyphs/` → `public/hunt-glyphs/` | `stories/README.md` (art prompt) |

Every picture in `public/hunt-glyphs` goes up too, so new art (a portrait, a trophy, an ad's picture)
reaches phones with older apps. Pictures published from the app take the place of the app's own copy
of the same name.

Each kind has its own check you can run first: `npm run critter:check`, `npm run stories:check`.

## Picture names

A picture shows wherever the game asks for its name:

- `cast-<id>`: a townsperson's portrait (`cast-luann`). The ids are in `stories/README.md`.
- `decor-<trophy id>`: a station trophy, including a story's (`decor-quarry-drone`).
- `ad-<ad id>`: an ad's own picture, named in its `image` field (`ad-probably-snow`).
- `brand-<brand id>`, `fund-<fund id>`, `critter-<…>`: any existing picture, to replace it.

## Gear ads

Promoted posts on Critter. They run alongside the built-in ads: about one ad in three is a live one.

```json
[
  { "id": "probably-snow", "brand": "probably", "text": "Probably Waterproof, now Probably Snowproof.", "image": "ad-probably-snow" }
]
```

- `id`: lowercase words joined by dashes, new.
- `brand`: a brand id. Stock brands: `squatchmaster`, `blurrytech`, `wobbleton`, `probably`,
  `nightowl`, `pete`, `grainy`, `abominable`, `hoaxmart`, `spooky`, `cheapskate`, `rumor`. Collabs:
  `frontpage`, `nightwatch`, `dryspell`, `steadyfoot`. A stock brand's ticker is added to the end.
- `text`: under 200 characters.
- `image`: optional, the name of a picture (publish it too). Without one, the brand's usual ad
  picture shows, if it has one.

### The ads prompt

> You're writing ads for fake outdoor-gear brands in **Cryptid Hunt**, a funny phone game about hunting
> cryptids (Bigfoot, Mothman, lake monsters). The ads run as promoted posts on Critter, the game's
> parody social network. Tone: deadpan, self-aware, a little absurd, never mean. No real brands or
> people, no profanity, nothing violent or gross. Under 200 characters each.
>
> The brands (id: name, what they're known for):
> squatchmaster: Squatchmaster, premium binoculars and tripods, takes itself very seriously ·
> blurrytech: Blurrytech, cheap trail cams, every photo is "evidence of something" ·
> wobbleton: Wobbleton Tripod Co., "steady-ish since 1974" ·
> probably: Probably Waterproof Co., rain covers "tested in light drizzle" ·
> nightowl: Night Owl & Associates, night vision, smug about being up late ·
> pete: Plastercast Pete's, plaster for casting footprints ·
> grainy: Grainy Images Inc., film, "clarity is overrated" ·
> abominable: Abominable Supply Co., snow and cold-weather gear ·
> hoaxmart: Hoaxmart, costumes "so good even we're not sure" ·
> spooky: Spooky Signals Ltd., audio recorders, "probably static" ·
> cheapskate: Cheapskate Outdoors, rock-bottom prices and quality to match ·
> rumor: The Weekly Rumor, a tabloid.
>
> [Optional: a theme, like winter, a holiday, or one brand's big launch.]
>
> Write **[12] ads** as a JSON array of `{"id", "brand", "text", "image"}`. Make `id` short, lowercase
> words joined by dashes. Set `image` to `"ad-" + id` for the [4] ads that most deserve a picture, and
> leave it out for the rest. Return only the JSON array.
>
> Then, for each ad with an image, write one art prompt: *an old naturalist engraving of [the product,
> described with the joke of the ad], as an object on its own; fine black ink line work and
> cross-hatching on cream paper, mostly black and warm gray with one small touch of muted [color];
> centered, plenty of empty paper around it, nothing touching the edges; no border, no shadow, no
> text.* Label each with its picture name.

## How it works

- `hunt/content/manifest.json` lists what's live: each pack's id, kind and hash, and each picture's
  name and hash. Bodies are stored under their hash, so a phone never gets a stale copy.
- The server (`src/lib/content.server.ts`) re-reads the manifest every couple of minutes and applies it
  before anything that depends on it, such as checking a story clue, giving a trophy, or a Critter
  account replying.
- Phones (`src/lib/content-sync.ts`) ask only when the version has changed, and download each picture
  once (`src/lib/live-glyphs.ts`).
- Everything is checked by the same rules wherever it comes from (`src/lib/content.ts`,
  `critter/rules.mjs`, `stories/rules.mjs`). Anything broken is left out, so nothing breaks the game.
