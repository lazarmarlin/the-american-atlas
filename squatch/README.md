# Squatchslist goods

New sellers, furniture, pets and secret recipes for Squatchslist (Basecamp › Town › Squatchslist),
live on every phone without an app update.

## Every week, on its own

Every Monday at 8 AM Eastern (`vercel.json` cron → `/api/squatch-weekly`) the server makes the week's
batch (`src/lib/squatch-gen.server.ts`):

1. **The AI writes it** (Anthropic, `ANTHROPIC_API_KEY`): one new seller, 3 pieces of furniture,
   2 pets and 3 secret recipes, as one JSON object (the prompt is `packPrompt` in that file).
2. **The rules check it** (`squatch/rules.mjs`): prices by comfort, real species/breeds/quirks/looks,
   2-3 ingredients a recipe, at least a fail line for recipes that don't always work, family
   friendly, no links or numbers. Anything that breaks a rule is dropped; ids get a `w<week>-` prefix.
3. **Grok draws it** (xAI, `XAI_API_KEY`, `grok-imagine-image-2.0`): each piece of furniture (cut out
   of its paper like the other plates) and the new seller's portrait, in the house engraving style.
   No key: no pictures, and the emoji stand in.
4. **It goes live**: the pack (`auto/squatch/week-<n>`) and the pictures go to R2 and into the live
   content manifest. Phones have it within half an hour. No review.

It runs once a week whoever starts it: the cron, or (if the cron didn't) the first Squatchslist
visit of the week, or an admin (Money › Wallet › Live content › *Make this week's batch now*,
which also shows how the last few weeks went). This week's new things are listed every day of
their week; after that they join the rotation.

Settings (Vercel → Settings → Environment Variables): `XAI_API_KEY` for the pictures. Optional:
`CRON_SECRET`, so only the cron can call `/api/squatch-weekly` (it's harmless either way: once a week).

## By hand

Put a pack in `squatch/packs/<name>.json` (it goes live with the next deploy), or publish it in
Money › Wallet › Live content as **Squatchslist goods**. Pictures: `decor-<id>` for furniture and
`sq-seller-<handle in lowercase, _ as ->` for a seller, published in the same place (or drawn from
the prompts below and put in `art/glyphs/`).

To have an AI write one, paste this (fill in the sellers that exist, from `src/lib/squatch-shops.ts`):

> You stock Squatchslist, a Craigslist parody inside a family-friendly cryptid-hunting game set around
> the small town of Hollow Creek. Classified-ad voice: deadpan, specific, a little desperate, funny.
> No swearing, nothing sexual, no real people, no real brands, no links or contact details.
> Write one JSON object: `{ "sellers": [...], "decor": [...], "pets": [...], "recipes": [...] }` with
> - **sellers** (optional, new ones): `handle` (letters, numbers, _), `name`, `emoji`, `bio`, `sells`
>   ("decor", "pets" or "recipes"), `art` (what they look like, for a portrait).
> - **decor**: `id` (lowercase-with-dashes), `name`, `emoji`, `slot` (wall/floor/desk), `comfort`
>   (1-3), `price` (comfort 1: $15-45, 2: $40-100, 3: $90-160), `seller`, `blurb`, `art` (the object,
>   one sentence), `accent` (one muted color).
> - **pets**: `id`, `name`, `species` (hound, cat, raven, owl, ferret, bat, tortoise, possum,
>   raccoon, skunk, goat, pig, jackalope, parrot), `breed` (null, or a dog/cat breed), `variant` (null
>   or albino, melanistic, moonlit, aurora, ember), `quirk` (dog-at-heart, haggler, pack-rat, lucky,
>   kitchen-help, knows-the-way, moon-howler, tall-tales, storm-chaser, night-vision), `price`
>   ($90-180; $200-320 with a variant), `seller`, `blurb`.
> - **recipes**: `id`, `food`, `needs` (2-3 of flour, meat, fish, produce, sugar, like
>   `{"meat": 1, "flour": 1}`), `effect` (any, rare, sometimes, dud), `blurb` (never says whether it
>   works), `fail` (for sometimes/dud: what happens when nothing comes), `price` ($10-70), `seller`.

Check it before it goes live: Live content › Check.

### Art prompt (Grok, or any image AI)

Furniture: *An old naturalist engraving, as an object on its own. Fine black ink line work and
cross-hatching on cream paper, mostly black and warm gray with one small touch of muted {accent}.
Centered, three-quarter view, light from the upper left, plenty of empty paper around it, nothing
touching the edges. No border, no ground shadow, no text, no letters. The object: {art}.*

Seller: *An old naturalist engraving portrait, head and shoulders, of {art}. Fine black ink line work
and cross-hatching on cream paper, mostly black and warm gray with one small touch of muted ochre.
Centered, plenty of empty paper around them. No border, no text, no letters.*
