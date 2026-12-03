/**
 * Places in Hollow Creek (Basecamp → Town → Places): Luann's Diner, Brandt Hardware and the old quarry.
 * Each has its regulars (cast.ts), what's being said there today, and a job a day: bring something from
 * your bag, at that kind of real place near you (like asking someone about a story), for a few dollars.
 * The same for everyone on a given day. town-jobs.ts pays out.
 */
import type { CastId } from "@/lib/cast";
import type { SupplyKind } from "@/lib/hunt-supplies";

export type PlaceId = "diner" | "hardware" | "quarry";

export type Job = {
  id: string;
  who: CastId;
  /** What they need, in their voice. */
  text: string;
  /** The bag item it takes (used up): ing:<kind> or gear:<kind> (a branded one does too). */
  wants: string;
  wantsWords: string;
  pay: number;
  /** What they say when you've done it. */
  thanks: string;
};

export type TownPlace = {
  id: PlaceId;
  name: string;
  emoji: string;
  /** A paragraph about it. */
  blurb: string;
  hours: string;
  /** The real places near you that count as being there (supply kinds), or null for anywhere outdoors. */
  at: SupplyKind[] | null;
  atWords: string;
  regulars: { who: CastId; where: string }[];
  /** What's being said there; one a day, in turn. */
  rumors: { who: CastId; text: string }[];
  /** One a day, in turn. */
  jobs: Job[];
};

export const TOWN_PLACES: TownPlace[] = [
  {
    id: "diner",
    name: "Luann's Diner",
    emoji: "🍳",
    blurb: "Main Street, under the neon cup. Twelve stools, six booths, a corkboard of blurry photos by the register, and a pie case that's named after whatever was seen this week. Every rumor in Hollow Creek passes through here before breakfast.",
    hours: "5 AM to 9 PM, every day but Thanksgiving",
    at: ["meat", "flour", "sugar"],
    atWords: "a diner, café or bakery",
    regulars: [
      { who: "luann", where: "Behind the counter, pencil in her hair" },
      { who: "dale", where: "The end stool, explaining" },
      { who: "bernard", where: "Booth one, with an opportunity" },
      { who: "otis", where: "The window booth, free coffee" },
      { who: "sue", where: "Counter, reading Critter out loud" },
    ],
    rumors: [
      { who: "luann", text: "Somebody ordered six plain pancakes to go at 4 AM and paid in quarters. Wouldn't say who for." },
      { who: "dale", text: "I'm not saying what I saw on the ridge road. I'm saying I'll be at the end stool if anybody wants to hear it." },
      { who: "bernard", text: "Pines Brokerage: zero commission, friend! Unlike certain kettle-based competitors upstairs from a hardware store." },
      { who: "bernard", text: "Ponzi Pines is opening a fund for diner regulars only. Very exclusive. Minimum investment: one slice of pie." },
      { who: "otis", text: "Fog's coming off the river early this year. Last time it did that was 1961. Pass the creamer." },
      { who: "sue", text: "Reading the new Critter posts aloud. Somebody's \"Bigfoot\" is a stump with a hat on. Again." },
      { who: "luann", text: "Pie of the week is Lake Monster Lemon. Lemon, obviously. No monster. Probably." },
      { who: "nancy", text: "Came in at the end of my shift: three trucks with out-of-state plates parked by the quarry road all night." },
    ],
    jobs: [
      { id: "diner-sugar", who: "luann", text: "Pie case is empty and the sugar's out. Bring me a bag and the next slice is on me. So's a few dollars.", wants: "ing:sugar", wantsWords: "a bag of sugar", pay: 5, thanks: "You're a lifesaver. Mothman Meringue's back on the board." },
      { id: "diner-flour", who: "luann", text: "Biscuit morning and I'm a bag of flour short. Find me one before the church crowd comes in.", wants: "ing:flour", wantsWords: "a bag of flour", pay: 4, thanks: "Biscuits are saved. Booth three's yours if you want it." },
      { id: "diner-meat", who: "dale", text: "Luann says I can have the burger special if I bring the meat myself. I don't have meat. You have meat?", wants: "ing:meat", wantsWords: "some meat", pay: 3, thanks: "Thanks, pal. Didn't even ask about 2019. You're good people." },
      { id: "diner-paper", who: "otis", text: "Luann threw out the old papers again. I was reading those. Bring me an old newspaper and I'll tell you about 1961.", wants: "gear:newspaper", wantsWords: "an old newspaper", pay: 4, thanks: "Hm. Spring of '58. Good year for the river. Sit, I'll tell you anyway." },
      { id: "diner-fish", who: "luann", text: "Fish fry Friday, and the delivery truck went in the ditch again. Bring me some fish, honey.", wants: "ing:fish", wantsWords: "some fish", pay: 5, thanks: "Fish fry's on. Tell everybody, not that you'll need to." },
    ],
  },
  {
    id: "hardware",
    name: "Brandt Hardware",
    emoji: "🔨",
    blurb: "Two doors down from the diner, with a bell on the door and a wooden floor that creaks in aisle 7. Hal knows exactly what the town is buying, and lately it's plaster, batteries and flashlights. A tab book behind the register has Dale's name in it several times.",
    hours: "7 AM to 6 PM, closed Sundays (Hal goes fishing)",
    at: ["plaster-kit", "trail-cam"],
    atWords: "a hardware, craft or outdoors store",
    regulars: [
      { who: "hal", where: "Behind the register, tape measure out" },
      { who: "pete", where: "Aisle 7, reading plaster bags" },
      { who: "terry", where: "By the batteries, again" },
      { who: "dale", where: "Near the door, avoiding the tab book" },
      { who: "vance", where: "Coming down from his office upstairs, complaining about the bell" },
    ],
    rumors: [
      { who: "hal", text: "Sold out of 9-volt batteries for the third week running. Terry swears it's not all him." },
      { who: "pete", text: "Hal's got a new plaster in. Sets in eight minutes. I've cast my own boot four times to test it. It's beautiful." },
      { who: "terry", text: "One of my cams up past the fire tower keeps getting turned to face the tree. Nobody's going up there but me. I think." },
      { who: "hal", text: "Somebody bought every flashlight in the store and paid in crisp new bills. Pine-green wallet. I'm just saying." },
      { who: "dale", text: "I'll pay the $41 Friday. Which Friday is between me and Hal." },
      { who: "vance", text: "Bernard's \"zero commission\" desk filled a kid at a dollar worse than the market. Zero commission. Write that down." },
      { who: "hal", text: "Bev came in for rope and bird seed. A lot of bird seed. Said it was for birds. Okay, Bev." },
    ],
    jobs: [
      { id: "hw-plaster", who: "pete", text: "Hal's out of plaster and there's a fresh print by the creek going soft. Bring me a cast kit, quick!", wants: "gear:plaster-kit", wantsWords: "a plaster cast kit", pay: 6, thanks: "Poured it. It only cracked a little. This might be the one." },
      { id: "hw-cam", who: "terry", text: "Cam 4 got knocked off its tree. Bring me a trail camera and I'll put you on the SD-card rota.", wants: "gear:trail-cam", wantsWords: "a trail camera", pay: 7, thanks: "Mounted it. Forty thousand deer photos, here we come. Plus one, maybe." },
      { id: "hw-bino", who: "hal", text: "Somebody's going to want binoculars this weekend and the case is empty. Find me a pair, I'll pay a fair price.", wants: "gear:binoculars", wantsWords: "a pair of binoculars", pay: 6, thanks: "Back in the case. I'll tell folks you're the one to thank." },
      { id: "hw-produce", who: "hal", text: "Lunch break and I forgot mine again. Some produce, anything green? I'll knock it off nobody's tab.", wants: "ing:produce", wantsWords: "some produce", pay: 3, thanks: "An apple a day keeps Dale's tab away. That's not how it works. Thanks, though." },
    ],
  },
  {
    id: "quarry",
    name: "The old quarry",
    emoji: "🪨",
    blurb: "A granite pit at the end of the quarry road, closed since 1974 and full of green water. Teenagers aren't allowed and go anyway; everybody else goes to look at lights, prints and whatever's been seen this week. The sheriff's office says there's no ongoing situation. There usually is.",
    hours: "Always open. Nobody's supposed to be there after dark",
    at: null,
    atWords: "anywhere (it's a long walk out)",
    regulars: [
      { who: "pete", where: "On the rim, on his knees" },
      { who: "terry", where: "Swapping cards on the north side" },
      { who: "bev", where: "The overlook, binoculars up" },
      { who: "otis", where: "Telling it how it was in 1961" },
    ],
    rumors: [
      { who: "bev", text: "Elk tracks along the east rim. Probably elk. Most of the time it's an elk." },
      { who: "pete", text: "Three-toed print by the water, half under ice. Couldn't cast it. It'll be back. They always come back." },
      { who: "otis", text: "The water's lower than I've seen it since '74. Something's down there that used to be farther down." },
      { who: "terry", text: "Picked up a thermal blob at 2 AM on the north side. Warm, big, still. Then it wasn't there." },
      { who: "bev", text: "Somebody left a bucket of fish heads on the overlook. Don't. Whatever you're feeding, don't." },
      { who: "pete", text: "Halvorsen says my last cast was \"a raccoon wearing boots.\" I'm going back tonight." },
    ],
    jobs: [
      { id: "q-cam", who: "terry", text: "The north side's got nothing on it. Bring a trail cam out and I'll show you where to strap it.", wants: "gear:trail-cam", wantsWords: "a trail camera", pay: 7, thanks: "Strapped. Pointed at the water. If it blinks, you'll hear from me." },
      { id: "q-night", who: "bev", text: "My night-vision fogged up for good. Lend me a pair for the overlook and I'll tell you what I see.", wants: "gear:night-vision", wantsWords: "night vision", pay: 8, thanks: "Clear as day. Mostly elk. Mostly." },
      { id: "q-plaster", who: "pete", text: "Fresh print on the rim, the whole heel. I'm out of plaster. Please. PLEASE.", wants: "gear:plaster-kit", wantsWords: "a plaster cast kit", pay: 6, thanks: "Got the heel AND the toes. Taking it to the Doc on Monday." },
      { id: "q-thermal", who: "terry", text: "Something warm keeps sitting by the water at 2 AM. A thermal camera would settle it. Got one?", wants: "gear:thermal", wantsWords: "a thermal camera", pay: 8, thanks: "It's a warm rock. Or it was. I'm watching it all night anyway." },
    ],
  },
];

export const placeById = new Map(TOWN_PLACES.map((p) => [p.id, p]));

/** The day number in Eastern time (days roll over at 5 AM ET, when the diner opens). */
export const townDay = (now = Date.now()) => Math.floor((now - 10 * 3_600_000) / 86_400_000);

/** Today's rumor at a place (each place steps through its own, offset so they don't line up). */
export const rumorOf = (p: TownPlace, now = Date.now()) => p.rumors[(townDay(now) + p.id.length) % p.rumors.length]!;

/** Today's job at a place. */
export const jobOf = (p: TownPlace, now = Date.now()) => p.jobs[(townDay(now) * 3 + p.id.length) % p.jobs.length]!;

/** How far from a place's kind of real place counts as being there (as with asking about a story). */
export const JOB_FEET = 150;
