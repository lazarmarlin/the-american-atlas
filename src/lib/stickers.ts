/** Chat stickers: what they're called and how they move. The art is in components/chat-stickers.tsx. */

export type StickerMotion = "bounce" | "wobble" | "shake" | "float" | "spin" | "pop";

export type StickerInfo = {
  id: string;
  /** What it says, for previews, notifications and screen readers. */
  label: string;
  /** Shown instead, by a server that doesn't know stickers yet. */
  emoji: string;
  motion: StickerMotion;
  /** Drawn with the sender's own map avatar in it. */
  you?: boolean;
  /** Which tab of the drawer: the "you" ones, the road, things to say, out in nature. */
  set?: "road" | "talk" | "wild" | "event" | "sky";
};

export const STICKERS: StickerInfo[] = [
  // You: your map avatar, doing things.
  { id: "me-hi", label: "Hi!", emoji: "👋", motion: "wobble", you: true },
  { id: "me-omw", label: "On my way", emoji: "🚗", motion: "bounce", you: true },
  { id: "me-love", label: "Love you", emoji: "💕", motion: "float", you: true },
  { id: "me-what", label: "What?!", emoji: "😳", motion: "shake", you: true },
  { id: "me-party", label: "Party", emoji: "🥳", motion: "pop", you: true },
  { id: "me-sleepy", label: "Sleepy", emoji: "😴", motion: "float", you: true },
  { id: "me-brb", label: "BRB", emoji: "🏃", motion: "wobble", you: true },
  { id: "me-here", label: "Made it!", emoji: "📍", motion: "bounce", you: true },
  // The road.
  { id: "road-trip", label: "Road trip!", emoji: "🚙", motion: "bounce" },
  { id: "hangry", label: "Hangry", emoji: "🌮", motion: "shake" },
  { id: "snack-stop", label: "Snack stop", emoji: "🌭", motion: "wobble" },
  { id: "lost", label: "Lost", emoji: "🗺️", motion: "spin" },
  { id: "yeehaw", label: "Yeehaw", emoji: "🤠", motion: "wobble" },
  { id: "lol", label: "LOL", emoji: "😂", motion: "shake" },
  { id: "nope", label: "Nope", emoji: "🦝", motion: "shake" },
  { id: "gas-money", label: "Gas money?", emoji: "⛽", motion: "wobble" },
  { id: "wish-here", label: "Wish you were here", emoji: "💌", motion: "float" },
  { id: "big-mood", label: "Big mood", emoji: "🦬", motion: "bounce" },
  { id: "coffee", label: "Coffee pls", emoji: "☕", motion: "float" },
  { id: "traffic", label: "Ugh, traffic", emoji: "🚦", motion: "shake" },
  { id: "squirrel", label: "Squirrel!", emoji: "🐿️", motion: "pop" },
  { id: "bucket-list", label: "Bucket list ✓", emoji: "✅", motion: "pop" },
  { id: "good-morning", label: "Good morning", emoji: "🌄", motion: "float" },
  { id: "on-fire", label: "On fire", emoji: "🔥", motion: "wobble" },
  // You, more.
  { id: "me-thanks", label: "Thank you", emoji: "🙏", motion: "float", you: true },
  { id: "me-sorry", label: "Sorry!", emoji: "🥺", motion: "wobble", you: true },
  { id: "me-yay", label: "Yay!", emoji: "🙌", motion: "pop", you: true },
  { id: "me-hungry", label: "Hungry", emoji: "🍽️", motion: "wobble", you: true },
  { id: "me-cool", label: "Too cool", emoji: "😎", motion: "bounce", you: true },
  { id: "me-cry", label: "So sad", emoji: "😭", motion: "shake", you: true },
  { id: "me-miss", label: "Miss you", emoji: "🥹", motion: "float", you: true },
  { id: "me-gn", label: "Good night", emoji: "🌙", motion: "float", you: true },
  { id: "me-ok", label: "OK!", emoji: "👌", motion: "pop", you: true },
  { id: "me-shrug", label: "IDK", emoji: "🤷", motion: "wobble", you: true },
  { id: "me-wow", label: "Wow", emoji: "🤩", motion: "pop", you: true },
  { id: "me-hug", label: "Hugs", emoji: "🤗", motion: "bounce", you: true },
  // The road, more.
  { id: "are-we-there", label: "Are we there yet?", emoji: "🚗", motion: "wobble" },
  { id: "pit-stop", label: "Pit stop", emoji: "⛽", motion: "bounce" },
  { id: "flat-tire", label: "Flat tire", emoji: "🛞", motion: "shake" },
  { id: "motel", label: "Crashing here", emoji: "🏨", motion: "float" },
  { id: "scenic", label: "Scenic route", emoji: "🏞️", motion: "float" },
  { id: "photo-op", label: "Photo op!", emoji: "📸", motion: "pop" },
  { id: "detour", label: "Detour", emoji: "🚧", motion: "wobble" },
  { id: "souvenir", label: "Got you a thing", emoji: "🎁", motion: "bounce" },
  // Things to say.
  { id: "yes", label: "Yes!", emoji: "✅", motion: "pop", set: "talk" },
  { id: "no", label: "Absolutely not", emoji: "🚫", motion: "shake", set: "talk" },
  { id: "omg", label: "OMG", emoji: "😱", motion: "pop", set: "talk" },
  { id: "same", label: "Same", emoji: "👯", motion: "bounce", set: "talk" },
  { id: "hbd", label: "Happy birthday", emoji: "🎂", motion: "bounce", set: "talk" },
  { id: "congrats", label: "Congrats!", emoji: "🎉", motion: "pop", set: "talk" },
  { id: "nice", label: "Nice", emoji: "👍", motion: "bounce", set: "talk" },
  { id: "hmm", label: "Hmm…", emoji: "🤔", motion: "wobble", set: "talk" },
  // Out there.
  { id: "bigfoot-seen", label: "I saw him", emoji: "🦶", motion: "shake", set: "wild" },
  { id: "ufo-seen", label: "Did you see that?", emoji: "🛸", motion: "float", set: "wild" },
  { id: "campfire", label: "Campfire", emoji: "🔥", motion: "wobble", set: "wild" },
  { id: "smores", label: "S'mores?", emoji: "🍫", motion: "bounce", set: "wild" },
  { id: "storm", label: "Storm's coming", emoji: "⛈️", motion: "shake", set: "wild" },
  { id: "sunset", label: "Sunset", emoji: "🌅", motion: "float", set: "wild" },
  { id: "beach", label: "Beach day", emoji: "🏖️", motion: "bounce", set: "wild" },
  { id: "fishing", label: "Gone fishin'", emoji: "🎣", motion: "wobble", set: "wild" },
  { id: "bear-alert", label: "Bear!", emoji: "🐻", motion: "shake", set: "wild" },
  { id: "stars", label: "Stargazing", emoji: "✨", motion: "float", set: "wild" },
  // Earned in Cryptid Hunt's seasonal events (hunt-events.ts): only yours once you have them.
  { id: "ev-deep-freeze", label: "Deep Freeze", emoji: "🥶", motion: "shake", set: "event" },
  { id: "ev-ice-out", label: "Ice Out", emoji: "🧊", motion: "bounce", set: "event" },
  { id: "ev-peepers", label: "Peep peep", emoji: "🐸", motion: "bounce", set: "event" },
  { id: "ev-fireflies", label: "Fireflies", emoji: "✨", motion: "float", set: "event" },
  { id: "ev-dog-days", label: "Dog Days", emoji: "🌵", motion: "wobble", set: "event" },
  { id: "ev-harvest-moon", label: "Harvest Moon", emoji: "🌕", motion: "float", set: "event" },
  { id: "ev-leaf-peeping", label: "Leaf Peeping", emoji: "🍁", motion: "wobble", set: "event" },
  { id: "ev-long-nights", label: "Long Nights", emoji: "☄️", motion: "float", set: "event" },
  { id: "ev-latkes", label: "Latkes", emoji: "🥔", motion: "bounce", set: "event" },
  { id: "ev-menorah", label: "Happy Hanukkah", emoji: "🕎", motion: "float", set: "event" },
  // Sky reactions: sent like a sticker, they play across the chat's background for everyone (sky-reaction.tsx).
  { id: "sky-storm", label: "Storm", emoji: "⚡", motion: "shake", set: "sky" },
  { id: "sky-morning", label: "Good morning", emoji: "🌅", motion: "float", set: "sky" },
  { id: "sky-night", label: "Good night", emoji: "🌙", motion: "float", set: "sky" },
  { id: "sky-meteors", label: "Meteor shower", emoji: "☄️", motion: "pop", set: "sky" },
  { id: "sky-zoom", label: "To the Milky Way", emoji: "🌌", motion: "spin", set: "sky" },
  { id: "sky-fireworks", label: "Fireworks", emoji: "🎆", motion: "pop", set: "sky" },
  { id: "sky-aurora", label: "Northern lights", emoji: "✨", motion: "float", set: "sky" },
  { id: "sky-rainbow", label: "Rainbow", emoji: "🌈", motion: "float", set: "sky" },
  { id: "sky-snow", label: "Snow day", emoji: "❄️", motion: "float", set: "sky" },
  { id: "sky-whirlwind", label: "Whirlwind", emoji: "🌪️", motion: "spin", set: "sky" },
  { id: "sky-saturn", label: "Saturn", emoji: "🪐", motion: "float", set: "sky" },
  { id: "sky-eclipse", label: "Eclipse", emoji: "🌑", motion: "pop", set: "sky" },
  { id: "sky-ufo", label: "UFO", emoji: "🛸", motion: "wobble", set: "sky" },
  { id: "sky-love", label: "Love", emoji: "💖", motion: "bounce", set: "sky" },
  { id: "sky-confetti", label: "Confetti", emoji: "🎉", motion: "pop", set: "sky" },
  { id: "sky-fuming", label: "Fuming", emoji: "🌋", motion: "shake", set: "sky" },
  { id: "sky-drizzle", label: "Rain on me", emoji: "🌧️", motion: "float", set: "sky" },
  { id: "sky-heat", label: "Heat wave", emoji: "🥵", motion: "wobble", set: "sky" },
  { id: "sky-bigfoot", label: "Bigfoot", emoji: "👣", motion: "bounce", set: "sky" },
  { id: "sky-bats", label: "Bats", emoji: "🦇", motion: "wobble", set: "sky" },
  { id: "sky-tumbleweed", label: "Tumbleweed", emoji: "🌵", motion: "wobble", set: "sky" },
  { id: "sky-mindblown", label: "Mind blown", emoji: "🤯", motion: "pop", set: "sky" },
  { id: "sky-wish", label: "Make a wish", emoji: "🌠", motion: "float", set: "sky" },
  { id: "sky-thinking", label: "Thinking of you", emoji: "💫", motion: "float", set: "sky" },
  { id: "sky-highfive", label: "High five", emoji: "✋", motion: "pop", set: "sky" },
  { id: "sky-laugh", label: "Laughing", emoji: "😂", motion: "shake", set: "sky" },
  { id: "sky-sigh", label: "Sigh", emoji: "🌫️", motion: "float", set: "sky" },
  { id: "sky-birthday", label: "Birthday", emoji: "🎂", motion: "bounce", set: "sky" },
  { id: "sky-blossoms", label: "Cherry blossoms", emoji: "🌸", motion: "float", set: "sky" },
  { id: "sky-lanterns", label: "Lanterns", emoji: "🏮", motion: "float", set: "sky" },
  { id: "sky-onmyway", label: "On my way", emoji: "🚗", motion: "bounce", set: "sky" },
  { id: "sky-balloons", label: "Hot air balloons", emoji: "🎈", motion: "float", set: "sky" },
  { id: "sky-mothman", label: "Mothman", emoji: "👀", motion: "wobble", set: "sky" },
  { id: "sky-jackalope", label: "Jackalope", emoji: "🐇", motion: "bounce", set: "sky" },
  { id: "sky-thunderbird", label: "Thunderbird", emoji: "🦅", motion: "shake", set: "sky" },
  { id: "sky-autumn", label: "Fall leaves", emoji: "🍁", motion: "float", set: "sky" },
  { id: "sky-rocket", label: "To the moon", emoji: "🚀", motion: "bounce", set: "sky" },
  { id: "sky-newyear", label: "Happy New Year", emoji: "🥂", motion: "pop", set: "sky" },
  { id: "sky-trophy", label: "You did it", emoji: "🏆", motion: "bounce", set: "sky" },
  { id: "sky-disco", label: "Dance party", emoji: "🪩", motion: "spin", set: "sky" },
  { id: "sky-payday", label: "Payday", emoji: "💸", motion: "pop", set: "sky" },
  { id: "sky-roses", label: "Thank you", emoji: "🌹", motion: "float", set: "sky" },
  { id: "sky-shook", label: "Shook", emoji: "😱", motion: "shake", set: "sky" },
  { id: "sky-bubbles", label: "Feeling bubbly", emoji: "🫧", motion: "float", set: "sky" },
  { id: "sky-coffee", label: "Need coffee", emoji: "☕", motion: "wobble", set: "sky" },
  { id: "sky-lakemonster", label: "Lake monster", emoji: "🦕", motion: "wobble", set: "sky" },
  { id: "sky-ghosts", label: "Boo", emoji: "👻", motion: "wobble", set: "sky" },
  { id: "sky-campfire", label: "Cozy", emoji: "🔥", motion: "wobble", set: "sky" },
  { id: "sky-beach", label: "Beach day", emoji: "🏖️", motion: "float", set: "sky" },
  { id: "sky-fishing", label: "Gone fishing", emoji: "🎣", motion: "wobble", set: "sky" },
  { id: "sky-hug", label: "Big hug", emoji: "🤗", motion: "bounce", set: "sky" },
];

/** Taken out of the pickers, but messages that already have them still show their sticker. */
const RETIRED: StickerInfo[] = [
  { id: "sky-holidays", label: "Holiday lights", emoji: "🎄", motion: "float", set: "sky" },
  { id: "sky-luck", label: "Good luck", emoji: "🍀", motion: "spin", set: "sky" },
];

/** A sky reaction (plays across the chat's background), not an ordinary sticker. */
export const isSkyReaction = (id: string | null | undefined) => Boolean(id && id.startsWith("sky-") && BY_ID_SKY.has(id));
const BY_ID_SKY = new Set(STICKERS.filter((s) => s.set === "sky").map((s) => s.id));

const BY_ID = new Map([...STICKERS, ...RETIRED].map((sticker) => [sticker.id, sticker]));

export function stickerInfo(id: string): StickerInfo | undefined {
  return BY_ID.get(id);
}

export function isStickerId(value: unknown): value is string {
  return typeof value === "string" && BY_ID.has(value);
}

/** What a sticker message says in text: "🌮 Hangry". */
export function stickerText(id: string) {
  const info = BY_ID.get(id);
  return info ? `${info.emoji} ${info.label}` : "Sticker";
}
