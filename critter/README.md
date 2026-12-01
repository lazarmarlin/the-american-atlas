# Critter content

Critter's feed (Basecamp → Money → Critter) draws its posts and accounts from the JSON files in
this folder. To keep it fresh, add a new file. No code changes needed.

```
critter/
  posts/      one JSON file per batch of posts
  accounts/   one JSON file per batch of accounts
```

## Adding a batch

1. Generate posts and/or accounts with the prompt below.
2. Save each array as its own file, named by date, e.g. `posts/2026-12-14-winter.json` and
   `accounts/2026-12-14-winter.json`. Files load in name order, so dates keep them tidy.
3. Run `npm run critter:check`. It lists any row that will be left out and why
   (an unknown placeholder, a duplicate, a handle that's taken), so you can fix it.
4. Commit and ship. Every phone gets the new posts with the update; like the market, the
   feed is the same for everyone.

A bad row never breaks the feed: the app skips anything the check would flag.

## Posts

```json
[
  { "kind": "sighting", "text": "Just saw {creature} at {place} {time}. I am not okay." }
]
```

- `kind`: `sighting`, `skeptic`, `local`, `hoax`, `gear`, `bait` or `meta`.
- `text`: up to 240 characters, using `{creature}` or `{place}` (or both). Other placeholders:
  `{town}`, `{state}`, `{time}` ("around 2 AM", "at dusk") and `{weather}` (a plain word:
  fog, rain, snow, mist… so "in the {weather}" reads right).
- The game fills `{creature}` with a real creature and `{state}` with a state it lives in.

## Accounts

```json
[
  { "name": "Hank the Ranger", "handle": "@hanktrails", "bio": "Retired park ranger.", "emoji": "🥾", "kinds": ["sighting", "local"] }
]
```

- `handle`: 2–20 letters, numbers or `_` (a leading `@` is fine). It must be new: not used by
  another batch or a built-in account.
- `kinds`: the kinds of posts they write. Each post is posted by an account whose kinds
  include it.
- `name` up to 40 characters, `bio` up to 160, `emoji` is their avatar.

The analysts and Chip Hollister live in `src/lib/critter.ts`, because their posts come from
the market. Everyone else can live here.

## The prompt

> You're writing posts for **Critter**, a parody social network inside a cryptid-hunting game.
> People across the US post about sightings of cryptids (Bigfoot, Mothman, the Jersey Devil,
> lake monsters and so on), plus local gossip, hoaxes, gear complaints and running jokes. The
> tone is funny, small-town, a little unhinged, but never mean. No real people's names, no
> brands, no profanity, no politics, nothing about kids, nothing violent or gross. Under 240
> characters each.
>
> Use these placeholders, exactly as written, where they fit. The game fills them in:
> `{creature}` (a cryptid's name), `{place}` (a local spot), `{town}`, `{state}` (a state's
> full name), `{time}` ("around 2 AM", "at dusk"), `{weather}` (one plain word like fog,
> rain, snow or mist). Every post must use `{creature}` or `{place}`. Most should use two or
> three.
>
> Write **150 posts** as a JSON array of `{"kind": "...", "text": "..."}`, roughly: 60
> `sighting`, 15 `skeptic`, 20 `local`, 10 `hoax`, 15 `gear`, 10 `bait`, 20 `meta`.
> [Optional: a theme for this batch, like winter, a holiday, a big event in one state.]
>
> Also write **40 accounts** as a second JSON array of `{"name", "handle", "bio", "emoji",
> "kinds"}`, with funny-plausible names and @handles, a short bio, one emoji, and the kinds of
> posts they'd write. Don't reuse these handles: [paste the handles already in critter/accounts].
>
> Return only the two JSON arrays, labeled `posts` and `accounts`, with no commentary.
