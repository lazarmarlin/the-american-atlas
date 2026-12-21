/**
 * The Cryptid Hunt field manual: how the game works, in detail, without spoilers (no creature
 * names or where they live) and without any of the chances behind it.
 */
import { restartWalkthrough } from "@/components/hollow-walkthrough";
import { setTipsOff, TIPS, tipsOff, tipsSeen } from "@/lib/tips";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Search } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { HUNT_MAX_MPH, SIGHT_FEET, WINDOW_MS } from "@/lib/cryptids";
import { BAIT_ARRIVES_MS, BAIT_CAP, GEAR_CAP, PICKUP_SECONDS } from "@/lib/hunt-supplies";
import { COOK_MS } from "@/lib/hunt-recipes";
import { CHARM_MS, charmSlots } from "@/lib/hunt-charms";
import { FIRST_KIND_XP, FRAMES, FILTERS, LEGEND_LEVEL, PASSING_LEVEL, RANKS, XP_FOR, XP_FOR_TIER, BYLINE_LEVEL, maxCamsOut, lensCap, radarHours, gearCap } from "@/lib/hunt-level";
import { BATTERY_MS, BUILD_MS, CAM_FEET } from "@/lib/trail-cams";
import { LENS_BUILD_MS, RADAR_BUILD_MS, RADAR_MAX_MPH } from "@/lib/hunt-gadgets";
import { useBackClose } from "@/lib/sheet-back";
import { ROLL, START_ROLLS } from "@/lib/photo-market";
import { BREED_PERK, BREEDS, PETS, SPECIES } from "@/lib/station";

const PAPER = "#f3ead6";
const INK = "#2a241c";
const min = (ms: number) => Math.round(ms / 60_000);
const hours = (ms: number) => Math.round(ms / 3_600_000);

type Section = { id: string; glyph: string; emoji: string; title: string; body: React.ReactNode };

const SECTIONS: Section[] = [
  {
    id: "start",
    glyph: "binoculars",
    emoji: "🔭",
    title: "Getting started",
    body: (
      <>
        <p>
          Tap <b>Hunt</b> on the map. The hunt takes over the whole map: the atlas steps back and only the hunt is shown. The card at the bottom is your field kit. Its <b>✕</b> ends the hunt and brings the atlas back.
        </p>
        <p>The hunt needs your location while it's open. It's a walking game: above {HUNT_MAX_MPH} mph it pauses and asks you to slow down. Phones that report a made-up location can't hunt.</p>
        <p>
          Under the hunt card is the same bar as in town: your <b>Backpack</b> (the field guide, your level, your bag and your cards), <b>Back to town</b>, and your <b>Phone</b> (your inbox, wallet, stocks, Critter, trail cams and the papers). In <b>Hollow Creek</b>, tap a building to walk in; the <b>Town directory</b> lists every place and what's inside.
        </p>
        <p>The line under the title tells you what's going on: how close you are to tracks, what's nearby, or what to try next.</p>
      </>
    ),
  },
  {
    id: "tracks",
    glyph: "foot",
    emoji: "🐾",
    title: "Hunt spots and tracks",
    body: (
      <>
        <p>
          Creatures turn up at real <b>hunt spots</b>: trailheads and picnic areas, parks, overlooks, piers and boat ramps, cemeteries, ruins, footbridges and libraries. Nothing turns up near a school.
        </p>
        <p>
          When something's out, a trail of <b>footprints</b> appears on the map around the spot. The tracks mark an area to search, not the exact place. Follow the hint on the card:
        </p>
        <ul>
          <li>
            <b style={{ color: "#c2410c" }}>Hot</b>, <b style={{ color: "#b45309" }}>Warm</b> or <b style={{ color: "#1d6fa5" }}>Cold</b>, how far, and which way.
          </li>
          <li>
            Get within about <b>{SIGHT_FEET} feet</b> of the spot and the card says <i>Something's here…</i>
          </li>
        </ul>
        <p>
          What's out changes every <b>{hours(WINDOW_MS)} hours</b>. You can catch one creature per spot in each of those windows, and each kind has a daily limit, so keep moving.
        </p>
      </>
    ),
  },
  {
    id: "when",
    glyph: "star",
    emoji: "🌙",
    title: "Time, seasons and regions",
    body: (
      <>
        <p>Every creature keeps its own habits. The field guide tells you what's known about each one:</p>
        <ul>
          <li>
            <b>Habitat:</b> the kinds of spots it likes (the woods, the water's edge, high places…).
          </li>
          <li>
            <b>When:</b> some are out any time, others only by day, at dusk and dawn, or in the evening.
          </li>
          <li>
            <b>Season:</b> some only show up in certain months.
          </li>
          <li>
            <b>Where:</b> commons live everywhere. Regional legends keep to their own states. Legendaries keep to one real place, except <b>the Wanderer</b>: each month one legendary leaves home and roams the country, three days near each of ten cities, holed up a few miles outside town. It keeps its hours but not its seasons, and shows itself less often than at home. Critter tracks it: a Bureau advisory when it arrives, sightings while it's there (which side of town, how far out), and on its way out, which state it's heading for.
          </li>
        </ul>
        <p>
          Regional legends <b>migrate</b>. Each creature page has a map of where it goes and when, so you can be ready. Now and then one passes through the states along its route, or wanders over the line from a neighboring state.
        </p>
      </>
    ),
  },
  {
    id: "gear",
    glyph: "trail-cam",
    emoji: "📷",
    title: "Gear",
    body: (
      <>
        <p>
          Most creatures can only be caught with the right <b>gear</b>. A creature's page says which. When you're at a creature that needs gear you don't have, the card tells you what's missing. A catch uses the gear up.
        </p>
        <ul>
          <li>
            <Glyph name="binoculars" emoji="🔭" size={18} /> <b>Binoculars:</b> visitor centers, tourist information, observation towers, bird blinds
          </li>
          <li>
            <Glyph name="night-vision" emoji="🥽" size={18} /> <b>Night vision:</b> ranger stations, airports
          </li>
          <li>
            <Glyph name="thermal" emoji="🌡️" size={18} /> <b>Thermal camera:</b> fire stations, power plants, substations
          </li>
          <li>
            <Glyph name="trail-cam" emoji="📷" size={18} /> <b>Trail camera:</b> outdoor, hunting, tackle, farm and feed stores
          </li>
          <li>
            <Glyph name="plaster-kit" emoji="🧱" size={18} /> <b>Plaster cast kit:</b> hardware, home improvement and craft stores
          </li>
          <li>
            <Glyph name="newspaper" emoji="📰" size={18} /> <b>Old newspaper:</b> post offices, newsstands, antique shops
          </li>
        </ul>
        <p>
          To pick something up, stand at the place (within about 100 feet) and tap <b>Pick up</b>, then stay put for {PICKUP_SECONDS} seconds. Each place gives you something once a day. Places you shouldn't walk into, like airports, power plants, substations and fire stations, hand their gear out at a public spot nearby. The card says which place it's for.
        </p>
        <p>
          You can carry {GEAR_CAP} of each piece of gear to start, and more as you level up. Supply places show on the map as round badges. Gear from a place comes in the brand that place stocks (the pickup tells you which): one visitor center hands out Squatchmaster binoculars, another plain ones, and now and then a place has knockoffs in. Better brands make a clear photo likelier, and sometimes aren't used up by a catch. Cheap gear (anything below plain) makes clear photos rarer and now and then lets you down: it's used up, and the creature gets away. Fine for everyday catches; for a rare one, bring the good stuff.
        </p>
      </>
    ),
  },
  {
    id: "camera",
    glyph: "lens",
    emoji: "📸",
    title: "The catch: the camera",
    body: (
      <>
        <p>
          <b>Can't get there?</b> If the spot is somewhere you can't walk (the end of a fenced-off dock, across the water, private land), get within 800 feet (close enough to see fresh tracks) and tap <b>Use binoculars</b>: the camera becomes a pair of binoculars (turn your phone sideways), and you catch it from where you stand. It uses a pair of binoculars, on top of any gear it takes.{" "}
          A catch is a photo. Tap <b>Catch it</b> and the camera opens with a grainy trail-cam look. The creature is out there <b>somewhere around you</b>: turn with your phone to find it. The arrow at the edge shows which way something moved. On a phone without motion sensors, drag to look around.
        </p>
        <ul>
          <li>It stands on the ground a little way off, or hovers if it flies, and it doesn't hold still. Some drift, some dash off, some keep ducking out of sight.</li>
          <li>
            You get <b>three shots</b>, more with the right charm. A shot only counts with the creature <b>in the frame</b> and showing. A shot of empty trees is a shot gone.
          </li>
          <li>
            Out of shots, it <b>bolts</b>. You keep your gear, but that one's spooked until the next window. Sometimes it leaves something behind.
          </li>
        </ul>
        <p>
          Most cryptid evidence is blurry, and so are most of your photos. Once in a while, one comes out <b>clear</b>. Every time the creature moves, the moment gets a little better or a little worse. Watch how it looks through the viewfinder. A <b>clear lens</b>, your level and certain charms all help.
        </p>
        <p>
          Your photos stay on your phone. They show on the catch card and in each creature's list of catches. As you level up you unlock camera looks ({FILTERS.slice(1)
            .map((f) => f.name)
            .join(", ")}) and photo frames ({FRAMES.slice(1)
            .map((f) => f.name.toLowerCase())
            .join(", ")}). Change them with the buttons under the viewfinder.
        </p>
      </>
    ),
  },
  {
    id: "bait",
    glyph: "bait",
    emoji: "🍽️",
    title: "Bait and cooking",
    body: (
      <>
        <p>Bait calls a creature to you instead of you going to it.</p>
        <ol>
          <li>
            <b>Ingredients:</b> places to eat hand out one ingredient each, once a day.{" "}
            <Glyph name="flour" emoji="🌾" size={18} /> Bakeries give flour; <Glyph name="fish" emoji="🐟" size={18} /> seafood places, piers and fishing spots give fish;{" "}
            <Glyph name="produce" emoji="🥕" size={18} /> grocers and markets give produce; <Glyph name="sugar" emoji="🍬" size={18} /> cafés and sweet shops give sugar; <Glyph name="meat" emoji="🥩" size={18} /> other
            restaurants, delis and butchers give meat.
          </li>
          <li>
            <b>Local specialties:</b> each place to eat also hands out something only its region has. Regional bait needs one.
          </li>
          <li>
            <b>Cook it:</b> use the <b>stove</b> at your station (in town, or <b>Stove</b> in the town directory). Every recipe shows what you have and what's missing. Cooking takes {min(COOK_MS)} minutes (less as you level up), one dish at a time.
          </li>
          <li>
            <b>Set it out</b> at a hunt spot. Something that eats it and belongs there (right habitat, region, time and season) comes in about {min(BAIT_ARRIVES_MS)} minutes and waits a couple of hours, just for you. One bait out at a time, and you can carry {BAIT_CAP} of each.
          </li>
        </ol>
        <p>Each creature's page names the bait to craft for it, what goes in it and where its specialty comes from, even before you've caught one.</p>
      </>
    ),
  },
  {
    id: "workshop",
    glyph: "hammer",
    emoji: "🔨",
    title: "The workshop",
    body: (
      <>
        <p>Things you build take time. Start them, keep hunting, and they'll be ready when you get back. Builds get quicker as you level up.</p>
        <ul>
          <li>
            <Glyph name="trail-cam-rig" emoji="📹" size={18} /> <b>Trail cam:</b> built at a hardware, home improvement or craft store ({min(BUILD_MS)} minutes). One start per store a day, but as many as you like at once. It's the only thing that stacks.
          </li>
          <li>
            <Glyph name="lens" emoji="🔍" size={18} /> <b>Clear lens:</b> built at the same stores ({min(LENS_BUILD_MS)} minutes). Your next catch photo uses one for a much better shot at a clear picture.
          </li>
          <li>
            <Glyph name="radar" emoji="📡" size={18} /> <b>Cryptid radar:</b> built anywhere, no materials ({min(RADAR_BUILD_MS)} minutes). Switch one on and it lasts {radarHours(1)} hours, longer at higher levels. While you're driving under {RADAR_MAX_MPH} mph with location tracking on, your phone tells you to slow down when something's out near the road.{" "}
            <b>Always pull over somewhere safe before you look.</b>
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "cams",
    glyph: "trail-cam-rig",
    emoji: "📹",
    title: "Trail cams",
    body: (
      <>
        <p>
          Leave trail cams around town to see what comes by. Tap <b>Place a trail cam here</b>, take a photo of the spot, and it's out. A cam watches the hunt spots within about {CAM_FEET} feet. Its battery lasts {hours(BATTERY_MS) / 24} days. You can have {maxCamsOut(1)} out at once to start, more at higher levels.
        </p>
        <p>
          When something walks past, you get a notification. Open <b>Cams</b> to see your photo of the spot with the creature in it: grey by day, night vision after dark, stamped with the time. The time is a real clue: it's when that creature comes around there.
        </p>
      </>
    ),
  },
  {
    id: "paper",
    glyph: "newspaper",
    emoji: "📰",
    title: "The local paper",
    body: (
      <>
        <p>
          Every other day your town's paper comes out (open <b>Papers</b>), with a notification in the morning. Each issue reports a creature seen near a real spot around you. What's passing through or wandering in from next door makes the front page first.
        </p>
        <p>
          The paper is never wrong. The <b>Hunter's tip</b> says when it'll be back, what to bring, and suggests a trail cam if you can't make it. Catch the creature the paper tipped you about and you get bonus XP. From level {BYLINE_LEVEL}, the paper starts writing about <i>your</i> catches too.
        </p>
      </>
    ),
  },
  {
    id: "guide",
    glyph: "jar",
    emoji: "📖",
    title: "The field guide",
    body: (
      <>
        <p>
          Every creature has a place in the field guide, shown as a silhouette until you catch one. Search by name (for the ones you've seen) or by state, filter by region or state, or show only what you haven't caught yet.
        </p>
        <p>A creature's page has its habitat, hours, the gear it takes, its bait, its migration map, and, once you've caught one, its legend and every one you've caught, with where and when.</p>
      </>
    ),
  },
  {
    id: "shelf",
    glyph: "glowing-residue",
    emoji: "🫙",
    title: "Specimens, the Shelf and charms",
    body: (
      <>
        <p>
          Every now and then a creature leaves something behind: a tuft of hair, a feather, a scale. It can turn up with a catch, when one bolts from your camera, or when you search a spot where something you're not ready for yet has been. The card says so and gives you a <b>Search</b> button. Each find goes in a jar on your <b>Shelf</b>.
        </p>
        <p>
          Tap a jar to <b>make a charm</b> from a specimen ({min(CHARM_MS)} minutes). Every charm boosts the XP from your catches while you wear it, and each has its own power depending on the kind of creature it came from:
        </p>
        <ul>
          <li>
            <b>Patience:</b> extra camera shots
          </li>
          <li>
            <b>Steady:</b> creatures dash away less
          </li>
          <li>
            <b>Keen eyes:</b> better odds of a clear photo
          </li>
          <li>
            <b>Deep water:</b> your trail cams catch more
          </li>
          <li>
            <b>Night light:</b> your radar reaches farther
          </li>
          <li>
            <b>Good nose:</b> building and cooking go quicker
          </li>
          <li>
            <b>Lucky:</b> specimens turn up more often
          </li>
          <li>
            <b>Quick feet:</b> pickups go quicker
          </li>
        </ul>
        <p>
          Charms from rarer creatures are stronger. You can wear {charmSlots(1)} to start, {charmSlots(8)} from level 8 and {charmSlots(16)} from level 16. Friends can see the charms you're wearing.
        </p>
      </>
    ),
  },
  {
    id: "levels",
    glyph: "star",
    emoji: "⭐",
    title: "Levels, ranks and XP",
    body: (
      <>
        <p>Tap the <b>Lv</b> button to see your level, what it gives you, and what's coming next. XP comes from:</p>
        <ul>
          <li>
            Catches: {XP_FOR_TIER.common} for a common, {XP_FOR_TIER.regional} for a regional legend, {XP_FOR_TIER.legendary} for a legendary, plus {FIRST_KIND_XP} for the first of each kind
          </li>
          <li>Catching something every day: a bonus that grows each day in a row</li>
          <li>
            A clear photo (+{XP_FOR.clear}), a trail cam sighting (+{XP_FOR.sighting}), the paper's tip caught (+{XP_FOR.tip}), a Strange Days clipping (+{XP_FOR.clipping})
          </li>
          <li>Charms you're wearing (a boost on every catch)</li>
        </ul>
        <p>Every level makes clear photos a little more likely and building and cooking a little quicker. (Luck runs out, though: each clear photo you take makes the next one less likely for the rest of the day.) Levels also open things up:</p>
        <ul>
          <li>
            Creatures passing through or wandering over turn up from level {PASSING_LEVEL}. <b>Road trips:</b> every Interstate or US route in your Atlas is a corridor. Once you've added the same route in two or more states, regional legends from any of them can turn up now and then in the others, like ones passing through (also from level {PASSING_LEVEL}). <b>Home turf:</b> put every county in a state in your Atlas and that state is yours: tracks reach half again as far there, and you can catch half again as many of each kind a day. The hunt card says when you're on home turf. <b>The bestiary:</b> in Settings, Map, switch on <b>Cryptid bestiary</b> to shade each state on the Atlas map by how many of its own creatures (its regional legends and its legendary) you've caught. Legendaries turn up from level {LEGEND_LEVEL}.
          </li>
          <li>
            More of everything: more trail cams out (up to {maxCamsOut(20)}), more lenses ({lensCap(1)} → {lensCap(20)}), more gear ({gearCap(1)} → {gearCap(20)} of each), and a longer radar battery.
          </li>
          <li>Camera looks, photo frames, charm slots, and the local paper writing about you.</li>
        </ul>
        <p>Ranks: {RANKS.map(([lvl, name]) => `${name} (level ${lvl})`).join(" → ")}. The friends leaderboard on the level screen shows how you stack up.</p>
      </>
    ),
  },
  {
    id: "strange",
    glyph: "strange-meteors",
    emoji: "☄️",
    title: "Strange Days",
    body: (
      <>
        <p>
          Every so often, something strange happens wherever you are, and more often on its anniversary. You'll know it when you see it. Tap <b>Take a look</b> on the card to keep the newspaper clipping. Clippings are collected in the field guide and earn XP.
        </p>
      </>
    ),
  },
  {
    id: "events",
    glyph: "strange-meteors",
    emoji: "🗓️",
    title: "Seasonal events",
    body: (
      <>
        <p>
          A few times a year the season brings something on: <b>Deep Freeze</b> in January, <b>Ice Out</b> when the lakes thaw in March, <b>Spring Peepers</b> in April, <b>Firefly Nights</b> into July,
          <b> Dog Days</b> in late summer, <b>Harvest Moon</b> and <b>Leaf Peeping</b> in the fall, and <b>Long Nights</b> in meteor season. Each one asks for certain catches (at water, after
          dark, in the woods…) and gives a sticker you can only earn then. It shows on the hunt card with how far along you are; tap it for the details.
        </p>
        <p>
          <b>Hanukkah</b> is eight nights: catch anything after dark on a night to light that night's candle. Four candles earn the latkes sticker; all eight, the Happy Hanukkah sticker and a dreidel
          for your map character.
        </p>
        <p>Practice catches in the lab and gifts don't count. Stickers you earn are yours for good, in the sticker tray under Events.</p>
      </>
    ),
  },
  {
    id: "money",
    glyph: "bounty-bucks",
    emoji: "💵",
    title: "Money, film and photos",
    body: (
      <>
        <p>
          The hunt has its own money, <b>Bounty Bucks</b>. It's game money only: you can't buy it. Your <b>Wallet</b> (cash, film, your money history) is on your phone. In town: <b>First Bank</b> buys what you make or find (cooked bait, local specialties, lenses, radars, trail cam rigs) at today's price, at the <b>teller's window</b>, and has the Exchange, the Cryptid Index, hedge funds and brokers, as tabs on one screen; the gear shops go from cheapest to dearest: <b>Cheapskate</b> at the truck stop, <b>Brandt Hardware</b>, then the <b>Pro Shop</b>, with rare things in the <b>Big Book</b> by mail; jobs are at <b>The Bureau</b> (contracts, wanted posters, hoaxes) and <b>Terry's shack</b> (recordings); and every photo is sold, graded or listed at the Bureau's <b>photo desk</b>, after you develop it in your station's darkroom. Some buildings open as you level up: the rescue and Sasquatch Mutual at level 2, the Pro Shop at 3.
        </p>
        <p>
          <b>Film.</b> You start with {START_ROLLS} free rolls of {ROLL} shots, and every press of the shutter uses a shot. After that you buy film. A roll's price changes every day (the same for everyone), and you can sell whole rolls back for a bit under the day's price, so buy on cheap days. Out of film and broke? The drugstore has a coupon now and then.
        </p>
        <p>
          <b>Selling photos.</b> You sell the photo, never the creature: it stays in your guide. Open a catch's photo and tap <b>Sell</b>. The Bureau buys anything; its prices swing daily, drop when lots of people sold that creature this week, and rise far from where it lives. Your local paper buys one clear photo a day and pays more. Wanted posters (below) pay most of all.
        </p>
        <p>
          <b>Hidden quality and grading.</b> Every photo has a hidden quality nobody sees: how good the moment was, how well you framed it, the light, your gear, a little luck. Tap <b>Grade</b> to send it to the Cryptozoological Authentication Bureau: it comes back in about a day (an hour, express) in a slab with a grade from 1 to 10. Graded photos sell by grade. Don't like the grade? Crack the slab and send it again (careful getting it out).
        </p>
        <p>
          <b>Photo counters.</b> At a drugstore, big-box store or camera shop with a photo counter, the Grade panel offers a touch-up for a few bucks. Once per counter a day, and only so much per photo. Graded, it says <i>Enhanced</i>, which buyers like a little less, and it can never be a perfect 10.
        </p>
        <p>
          <b>Selling to other hunters.</b> It's all on Squatchslist (the corkboard at Luann’s Diner): tap <b>List</b> on a photo and it goes up under <b>photos</b>; film, pet goods and used kit go under <b>for sale</b>, and pets you rehome under <b>pets</b>. Anyone can buy, and Squatchslist keeps 5%. Townsfolk take an interest too: now and then someone makes an offer (it lasts a day: take it or say no thanks), and something priced at about what it's worth sometimes just gets bought. A photo you buy goes in <b>the photo desk at the Bureau</b>, where you can grade it, sell it or list it again.
        </p>
        <p>
          <b>Hoaxes and credibility.</b> A cheap costume lets you stage a hoax photo of anything. It passes for real… until someone notices: buyers sometimes do, graders usually do, and a friend who buys it and has it graded exposes you too. Caught, the photo's worthless and your <b>credibility</b> drops. Honest sales build it back, and credibility sets what buyers pay you. Sell a hoax that nobody catches and <b>Critter argues about it</b> for an hour and a half: believers and skeptics going back and forth over your photo, marked in the feed. A <b>parrot</b> (at the pet shop) helps your reputation: fed and along, it makes honest sales build credibility twice as fast, and a hoax that gets past the buyer earns credibility too. It flies around your room repeating your latest hoax to anyone who'll listen, and it'll chime in on Critter as well.
        </p>
        <p>
          <b>Display case and the Cryptid Index.</b> Put graded photos in your display case for friends to see, with the slab label you've chosen, plus plaques for closed cases. The Cryptid Index follows the whole market day to day, with an analyst who always has a theory.
        </p>
      </>
    ),
  },
  {
    id: "jobs",
    glyph: "decor-case-plaque",
    emoji: "📋",
    title: "Jobs: posters and contracts",
    body: (
      <>
        <p>
          <b>Wanted posters.</b> Every Monday the Bureau puts up three posters and your paper two: a clear photo of this, that one photographed in its home state, something graded 7 or better. A photo that fits shows the poster in <b>Sell</b>. Each poster pays you once.
        </p>
        <p>
          <b>Bureau contracts.</b> Bigger jobs, on the job board at the Bureau, next to the wanted posters: three a week, new every Monday, the same for everyone. Each has two or three steps (a night recording, then two catches after dark, then a clear photo graded 5 or better, say), done in order: a step only counts what you do after the step before it. Take one at a time; taking another drops the one you had, and taking it again starts it over. Finish by Sunday night and tap <b>Turn it in</b> for a big payout ($180 to $600) and that contract's own trophy, set out in your room. Every contract has a different trophy, and they're the only way to get them. The richest ones are for hunters at level 5 and up.
        </p>
      </>
    ),
  },
  {
    id: "shops",
    glyph: "brand-squatchmaster",
    emoji: "🛒",
    title: "Shops, brands and bad luck",
    body: (
      <>
        <p>
          <b>The shops.</b> Three of them in town: Brandt Hardware on Main Street, Cheapskate Outdoors at the truck stop, and the Pro Shop. <b>Ridgeway Outfitters</b> has plain kit, field stations, slab label looks and bag gear, plus a few dependable brands. <b>Cheapskate Outdoors</b> sells the cheap brands, and <b>Squatchmaster Pro Shop</b> the expensive ones. Kit: a tripod (steadier shots), a telephoto lens (a better chance at a clear one), a <b>spotlight</b> (better photos at night), a <b>ghillie suit</b> (an extra shot before it bolts; two in a really good one), an <b>EMF meter</b> (more tracks show up), a <b>bait cooler</b> (bait cooks faster) and the rest. Prices change daily.
        </p>
        <p>
          <b>Brands.</b> The same kind of gear comes from different companies, and they aren't the same. A brand can work better or worse than plain (a stronger kit effect; bag gear that sometimes isn't used up), be tougher or flimsier when bad luck strikes, and cost more or less. Each shop row says which. You own one of each kit: buying another brand swaps out the one you have. Real places on the map hand out gear from the brands they stock. Every brand has its own stock in the <b>Brands</b> sector of the Exchange, and its prices move with it. Own 10, 25 or 50 shares and its gear costs you 5%, 10% or 15% less. A better costume brand gets caught less. The brands advertise on Critter, marked <b>Promoted</b>. Watch out for <b>Squatchmastr</b>: cheap at Cheapskate Outdoors and handed out at a few places, it's a knockoff, and it gives itself away when it breaks.
        </p>
        <p>
          <b>Wear and model years.</b> Kit gets old. Every catch you file puts a use on each piece you own, and past its life (about 90 catches; a flimsy brand fewer, a tough one more) it works at three quarters of its best. A new model of everything comes out each season, too, and last season's works a bit worse than this one's (older still, worse still). The shops show each piece's model and how much it has left. When yours is out of date you can buy this season's of the same brand; the old one goes in your spares, to sell on Squatchslist (used kit, under for sale) or back to the shop.
        </p>
        <p>
          <b>The brand desk</b> (at Brandt Hardware: <b>Brand deals</b>, <b>Repairs</b> and <b>Reviews</b>):
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Sponsors.</b> Catch 12 with a brand's kit along and it offers you a weekly stipend (collect it once a week). The deal holds as long as every branded kit you own is theirs; buy a rival's and they call it off. One sponsor at a time.</li>
          <li><b>Recalls.</b> Some weeks a flimsy brand is recalled on Tuesday: its stock drops at 10 AM and Critter has a field day. That week, send your gear from that brand back for a full refund.</li>
          <li><b>Earnings and dividends.</b> Each brand reports once a quarter, one a week on Wednesday at 10 AM. If players bought more of its gear than last quarter, it beats and the stock jumps; less, and it drops. Hold its shares that day and you're paid a dividend: 3% of the price a share on a beat, 1% on a miss.</li>
          <li><b>Weekend drops.</b> Friday to Sunday, one collab item (like the Hoaxmart × Weekly Rumor costume), the best of its kind. One each, gone Monday.</li>
          <li><b>Repair bench.</b> Broken kit isn't gone: fix it for part of its price (tough brands cost less), or scrap it.</li>
          <li><b>Spares.</b> Kit you swap out for another brand becomes a spare. Switch back any time, sell it to the shop, or list it for friends.</li>
          <li><b>Reviews.</b> Review gear you own (three a day). It goes on Critter, the accounts argue about it, and it nudges the brand's stock up or down a little.</li>
        </ul>
        <p>
          <b>Bad luck.</b> Gear breaks and gets lost now and then, much more in bad weather (the real weather where you are). A rain cover keeps rain, snow and ice off; nothing stops lightning, which can also take out a trail cam left in a storm. Broken kit goes to the <b>repair bench</b> at the brand desk: fix it there for part of its price, or replace it at the shops. Bag gear that's lost is gone. Sasquatch Mutual keeps a log of it, and your phone’s Wallet your money history. <b>Gear insurance</b> from Sasquatch Mutual (Sasquatch Mutual) covers a week: gear the weather wrecks (rain, snow, ice, storms) is replaced on the spot, up to three times a policy. A dog running off with it isn't the weather. The premium goes by the next few days' forecast where you are, so it's cheapest before the storm shows up in it.
        </p>
      </>
    ),
  },
  {
    id: "exchange",
    glyph: "hedge-funds",
    emoji: "📈",
    title: "The Exchange and hedge funds",
    body: (
      <>
        <p>
          <b>The Exchange.</b> The hunt's stock market, at First Bank: tickers for gear (BINO, THRM, TCAM…), food (FLOR, FISH, BAIT…), film, pets and the gear <b>brands</b> (SQCH, BLUR, HOAX…), and the Field Index. Brand stocks also move on recalls and earnings days (see the brand desk, below). Prices move all day while the market's open (6 AM to 10 PM Eastern) and are the same for everyone. Tap a ticker for its charts, its day and its news, and to <b>buy or sell shares</b> while the market's open (to the penny: buys pay a hair over the price, sells get a hair under, so a quick buy-and-sell always costs a few cents). Your stocks show under <b>Yours</b>, with how much you're up or down. Players move the market a little: what everyone buys and sells in a day (goods and shares) nudges the next day's prices, up to 3% either way. <b>Shareholder perks:</b> own 10, 25 or 50 shares of a ticker and it helps in the field: gear stocks (BINO, NITE, THRM, TCAM, PLST) take 5–15% off at the outfitters, BAIT cooks faster, food stocks sometimes give a second helping of that food at pickups, and pet stocks (DOGS, CATS, BIRD, CRTR, FARM, JACK) give that kind of pet more XP. A brand's stock takes 5–15% off that brand's gear, and pays a dividend on its earnings day. <b>Careful with quick fortunes:</b> make $300 or more on stocks in a day and a newly elected Treasurer may slap you with a 50% wealth tax. Pay it, or wait out her three-day term with your trading frozen.
        </p>
        <p>
          <b>Hedge funds.</b> In Hedge funds, at First Bank. Put Bounty Bucks in a fund and it trades the Exchange for you: <b>Sasquatch Capital Partners</b> buys whatever's been going up, the <b>Inverse Chip Fund</b> does the opposite of Chip, <b>Brand Arbitrage Bros.</b> trade the gear brands around earnings and recalls, the <b>Lazy River Index Fund</b> buys a little of everything and naps, and <b>The Hedgefund Hedgefund</b> buys the other funds: every day, the two that did best over the past week (yes, that one too), with its fees on top of theirs. A fund's unit price follows what it holds, all day, the same for everyone. Fees: a yearly management fee (taken out of the price a little each day) and a share of your profit when you cash out. Your money's locked in for {3} days after you put it in. Each fund has its own Critter account. And then there's <b>Ponzi Pines Capital</b>: up every single day, like clockwork. Every month or two it collapses and investors get back about 8 cents on the dollar. There are signs, if you're paying attention on Critter: the auditor quits, a yacht, the Bureau asks questions. The day before, redemptions are "paused." A week later it's back, with a new numeral.
        </p>
        <p>
          <b>Brokers: betting against things.</b> Brokers, at First Bank. Two brokers in town, who can't stand each other (watch them go at it on Critter). <b>Kettle & Co.</b> is Vance Kettle, a short seller upstairs from Brandt Hardware: $1 a trade, fills at the market price, and he'll let you bet against anything, Ponzi Pines most of all. <b>Pines Brokerage</b> is Bernard Pines: zero commission, but every fill is 1% worse, the borrow costs double, and nobody bets against Ponzi Pines at his desk. <b>Shorting</b> sells something you don't own (a ticker or a hedge fund) and buys it back later: if it fell, you keep the difference. You pay a little a day to borrow it, and you pick your risk: <b>1. Margin call</b> (half the value up; if it climbs far enough the broker closes you out with a fifth of that left), <b>2. Capped</b> (the full value up; the most you can lose), or <b>3. Full risk</b> (a quarter up and nothing stops it: lose more than your cash and you owe the broker, and nobody will take a trade from you until it's paid). <b>A put</b> costs a premium up front: pick a strike (today's price or 10% under) and 3, 7 or 14 days. At that day's close, if the price is under the strike you get the difference on each one; if not, the premium's gone, and that's all you can lose.
        </p>
        <p>
          <b>Your own fund.</b> From hunter level 8, start a fund (one at a time). You and your friends put money in for units ($10 each to start); you buy and sell Exchange shares with the pool; a unit's worth the fund's cash plus its shares. When a friend cashes out you keep 20% of their profit. If the fund's cash is short, cashing out sells a slice of every holding (during market hours). Close the fund and everything's sold and everyone's paid out. Your friends' funds are ranked by how they've done.
        </p>
        <p>
          <b>Selling goods.</b> Gear you pick up, ingredients, local specialties and bait you've cooked all sell on the Exchange at the live price (a little under it: the bid), under <b>Yours</b>. Cooked bait is worth more than what went into it, so cook before you sell. Lenses, radars and trail cam rigs you've built sell too. Every item has a <b>daily limit</b>, set by the Federal Bureau of Resale Oversight: about $40 worth at today's price (more of cheap things, fewer of dear ones), fewer when its stock is down, and half as many if you sold your whole limit yesterday. Things you build at home count triple toward tomorrow's price, so flooding the market with radars sinks RDAR.
        </p>
      </>
    ),
  },
  {
    id: "critter",
    glyph: "critter-logo",
    emoji: "🦗",
    title: "Critter",
    body: (
      <>
        <p>
          <b>Critter.</b> Money's last screen, <b>Critter</b>, is the feed: sightings from all over the country, the analysts' desk, and Chip Hollister of <i>Bucks Wild!</i>, who's very sure about where prices are going. He's wrong about two times in three. Doing the opposite of Chip mostly works. Mostly. <b>Comments.</b> Tap the speech bubble on any post to see what the other accounts think, and reply yourself: comment on the post, or tap <b>Reply</b> under a comment, and whoever you answered writes back, in character (Chip gets defensive), when they get around to it: anywhere from a minute to an hour later. The app lets you know when they do. Your threads are private: nobody else sees them. You get 50 replies a day. Fresh posts also come in every day (about 70, morning, afternoon and evening), about that day's real market moves and the wandering legendary. <b>Near you:</b> once you've opened the hunt map, locals post tips about spots within 2 miles of you, a few each two-hour window, marked 📍 with how far away they are. About two in three are real (something's there now and you haven't caught it); the rest are bears, owls and people who want the spot to themselves. Even a legendary tip can be a dud. Check the Near you tab before you head out. <b>Report days.</b> On the first Thursday of each month the Bureau's Monthly Cryptid Economy Report comes out at 10 AM Eastern, and gear, food and pet stocks each jump or drop hard (about 6 to 15%) the moment it lands. Film doesn't move. The desk posts a reminder the evening before and the report's verdict as it drops, and Chip hosts a two-hour <i>Bucks Wild!</i> special with a call every 20 minutes. He's no more right than usual. <b>Brand news.</b> Gear brands post too: ads marked <b>Promoted</b>, the weekend drop every Friday, recalls (with plenty of opinions), and earnings calls on Wednesdays. Gear reviews you write at the brand desk show up in the feed as your own posts; open one to see what the accounts make of it.
        </p>
      </>
    ),
  },
  {
    id: "town",
    glyph: "cast-luann",
    emoji: "🏘️",
    title: "Hollow Creek: stories and people",
    body: (
      <>
        <p>
          <b>Hollow Creek</b> is the little town at the heart of the hunt's world: the same people who post on Critter, with histories and feuds of their own. <b>Who's around</b> (at Luann's Diner) has all thirteen: Luann at the diner, her brother Dale (yes, that Dale), Ranger Bev, Dr. Halvorsen of the Bureau, Pam at the county, Trail Cam Terry, Nancy on nights, Otis on the river, Hal at the hardware store, Skeptic Sue, Plaster Pete, Bernard Pines of Ponzi Pines, and Vance Kettle, the short seller who can't stand him. Tap anyone for who they are, what everyone knows about them, how they get on with the rest, and what they've posted lately.
        </p>
        <p>
          <b>Stories.</b> Every so often something happens in Hollow Creek, and it plays out over about two weeks, the same for everyone. Each chapter comes out at 8 AM Eastern with a clipping from the <i>Hollow Creek Courier</i>, and the townsfolk argue about it on Critter (the <b>Hollow Creek</b> tab there has the whole story so far). <b>Clues</b> turn up as you play: some are in the paper, some you get by asking the right person, and some by going out: a catch after dark, or a trail cam put out while the story's on. <b>Asking someone</b> means finding them: each has a kind of place (Luann at a diner, café or bakery, Hal at a hardware store, Pam at a post office, Otis at a pier…), and you go to one near you. They also want something from your bag (sugar for Luann's pies, an old newspaper for Dr. Halvorsen, fish for Hal's bait counter), which they keep. Their page in People says where and what. Nothing like that near you? After two days, word gets around and you can ask from anywhere (still bringing what they want). A notification tells you when each chapter comes out (switch it off in Alerts). Near the end, <b>pick your theory</b> (you can change it until the last chapter). Get it right for a trophy for your station and some cash, and a bonus for finding every clue. Once the last chapter is out, asking around is over, so don't wait too long.
        </p>
        <p>
          <b>Squatchslist.</b> Squatchslist, on the corkboard at Luann’s: local listings, mostly legitimate. <b>For sale</b> and <b>free</b>: list gear or ingredients from your bag at your price (it leaves your bag when you post, and comes back if you take it down or it expires in a week). <b>Wanted</b>: say what you'll pay for something; the money's held until someone fills it. <b>Missed connections</b> and <b>community</b> are just for words. The townsfolk post every day (Pete always wants plaster), and every few days SQ_admin lists something of his own. And some folks <b>only</b> sell there: <b>furniture & decor</b> (Estate Sale Ethel, Grandpa's Garage) you can't get in the shop; <b>pets</b> (Pawpaw's Critter Rescue, Exotics by Dwayne), each with a <b>quirk</b> for life that adds a bit of another kind's knack (a cat that thinks it's a dog sniffs out jars), some with a rare look; and <b>secret recipes</b> (Midnight Marge, Chef No Really): learn one and cook it in Crafting. The good ones call whatever's around, whatever it eats, or only the rare ones; some work half the time; some never do, and you only find out by setting them out. One of each per hunter. Squatchslist keeps 5% of a sale. Nobody meets anybody: what you get waits at any post office near you, or it's mailed to you after a day. No links, phone numbers, addresses or meetups; posts are checked before they go up, and you can report one.
        </p>
        <p>
          <b>Places.</b> Around town (Luann’s) has the spots everybody ends up at: <b>Luann's Diner</b>, <b>Brandt Hardware</b> and <b>the old quarry</b>. See who's a regular, what's being said there today (the latest chapter, when a story's on), and pick up <b>a job a day</b> at each: somebody needs something from your bag, and you bring it to that kind of real place near you (a diner, café or bakery for Luann's; a hardware or outdoors store for Brandt's; anywhere for the quarry) for a few dollars. New jobs every morning.
        </p>
      </>
    ),
  },
  {
    id: "sky",
    glyph: "strange-meteors",
    emoji: "🌕",
    title: "Weather and the sky",
    body: (
      <>
        <p>
          The real weather where you are changes what turns up. Creatures that like fog, rain, storms, snow, wind or clear skies come out far more in it, and less without it. The guide says what each one likes. The hunt card mentions it when the weather's doing something.
        </p>
        <p>
          <b>Winter.</b> It comes with the real forecast, not the calendar. With an inch or more of <b>snow on the ground</b> (or snow falling), tracks show half again as far, and they last: for 40 minutes after a two-hour window turns over, you can still follow last window's tracks and catch what made them. After three days in a row below freezing, <b>the lakes freeze</b>: water's-edge spots have something more often, and lake monsters (the serpents that live in the water) are about four times likelier there. The hunt card says when either is happening where you are.
        </p>
        <p>The sky matters too: a full moon brings out the hounds and beasts after dark, the big meteor showers bring glowing and winged things, and Friday the 13th brings more of everything.</p>
        <p>
          <b>Share alerts</b>: a phone notification when a stock you own moves 2, 3 or 5% on the day (your pick; again at twice that), and at the close after a big day, so you don't have to keep the app open to day trade. The <b>daily heads-up</b> is one notification in the early evening when there's something worth knowing: the sky, the forecast and who likes it, cheap film, new posters. Every alert the game (and the atlas) can send has its own switch on one screen: <b>Alerts</b>, at the bottom of your phone’s Wallet, or in Settings › Alerts.
        </p>
      </>
    ),
  },
  {
    id: "group",
    glyph: "binoculars",
    emoji: "👥",
    title: "Group hunts and case files",
    body: (
      <>
        <p>
          At any hunt spot, tap <b>Gather</b>. When a friend gathers there too within a little while, a legendary might turn up for the group (not at every spot, and not every two hours: if nothing comes, try another spot or come back later). It's a <b>team photo</b>: the first shot starts a minute, and everyone gathered has to get theirs in before it's up. Make it and the best shot of the lot is everyone's; miss it and it slips away until the next window (that doesn't use up the day's). Three of you give it a better chance, and draw out one of the rarest. One group legendary a day each. Group catches earn the Expedition badge.
        </p>
        <p>
          Every cryptid's guide page has a <b>case file</b>: a sighting, its tracks (follow them in the camera), trail cam footage, a clear photo and a specimen jar. With all five, close the case for its full file and a plaque in your display case.
        </p>
        <p>
          <b>Night recordings.</b> With a parabolic mic from the outfitters, record the night at a hunt spot: whatever's about after dark may be on the tape. Sell recordings like photos (the Bureau and the paper like a good howl).
        </p>
      </>
    ),
  },
  {
    id: "station",
    glyph: "station-cabin",
    emoji: "🏕️",
    title: "Your field station",
    body: (
      <>
        <p>
          <b>Your field station.</b> Your home base, <b>Your station</b> in town: tap the pieces in your room (the computer, the stove, the shelves) or use its menu for <b>Pets</b>, <b>Furniture</b> (furniture, sets, things for pets, luxury, chests), <b>Research</b> and <b>Trophies</b>; the darkroom is at the top. In it: your pets, your room, your display case, plaques, trophies and the look you've chosen (a tent to start; buy a bigger one out back at Brandt Hardware). The room is yours to arrange: tap <b>Arrange the room</b>, then drag furniture around the floor, turn it, hang things on the walls, or put them away in storage. Small things (a lamp, a typewriter, a radio, a skillet) can sit on top of tables: the writing desk, the dinette, the icebox, the bookshelf and the fireplace mantel, one to a spot. Move a table and what's on it comes along. A bigger station has a bigger room (a tent is 4 by 4; a lighthouse, 7 by 7), and the bigger looks need a hunter level as well as cash: cabin 3, Airstream 6, fire lookout 10, lighthouse 15. While arranging, <b>Floor</b> and <b>Walls</b> let you pick any station's floor or walls (pine boards in a tent, stone flags in a cabin) and tint them a color; your own station looks' finishes are free, the rest cost a little once. Furniture and decorations (a woodstove, a writing desk, a pet bed, mounted antlers…) are bought with cash; each one that's out adds comfort, and comfort makes your pet's boost stronger. Your pets live there too: they wander, nap on the rug or the pet bed, and head for their own furniture (a cat's scratching post, a dog house, a bird perch), which also makes their boost a little stronger. <b>Sets</b> give a bonus with every piece out: the Night Watch (telescope, star chart, thermos) hears more on night recordings, and the Kitchen (icebox, spice rack, skillet) cooks bait 15% faster. <b>Trophies</b> can't be bought: a plaster cast for catching a legendary, a frame for a photo graded 8 or better, a plaque for closing a case, and a bobblehead for earning $1,000, and one of its own for each kind of Bureau contract you finish. Each station look comes with its own piece, too. <b>Luxury:</b> for the well-off at higher levels, the furniture shop has a Luxury section (an oil portrait of you and a grand piano at level 10, up to an antler throne at level 20, $1,800 to $12,000), plus marble and gilded parquet floors, velvet and gold-leaf walls, and a diamond collar, gold monocle and little gold crown for your pets. They're mostly for show: comfort tops out at 10, so they can't make your pets stronger than ordinary furniture can. <b>Room for it all:</b> a home holds only so much furniture (a tent 8 pieces, a cabin 14, an Airstream 12, a fire lookout 16, a lighthouse 22; trophies and keepsakes don't count). Buy more than that and it goes to <b>Ridgeway Self-Storage</b>, which bills a few Bounty Bucks a piece every two weeks (rates set by market conditions). Miss a bill and the unit's locked until you pay. Bring pieces home when there's room, or sell any piece back for half what it cost. <b>Your chest.</b> Buy a footlocker, strongbox or steamer trunk, put it in your room, and keep what you can't carry: gear, ingredients, local specialties, cooked bait and rolls of film. Tap it in your room to open it. It opens only at your real home (mark it in Settings › Atlas), and only for you, so stock up there before a big hunt. More chests out in the room hold more. <b>Gifts.</b> Pets left at home overnight, fed the evening before, sometimes leave you something by morning (6 AM Eastern): an ingredient they fancy (fish from a cat, meat from a dog), a feather (owls and ravens bring the most) for the jar on your desk, or now and then a keepsake you can't buy: an antique compass, an arrowhead shadow box, a driftwood sculpture, an old brass lantern. Pick them up at your station within three days. <b>The window.</b> Your room has a window on the far wall showing the real time of day and the weather where you are: stars at night, rain, snow, fog. Every so often something peeks in. Tap it while it's there to photograph it: the Bureau pays a little, more for a kind you haven't seen at the window before. Hang something where the window is and it moves along the wall. Friends can visit your station from your page.
        </p>
        <p>
          <b>Bureau research.</b> In Your research, at your station. Hunting earns research points: 3 for each new kind you catch, 5 for each case you close, 2 for each specimen jar, 1 for every two clear photos and 1 for each night recording that hears something. Spend them on three branches of four (Tracking, Photography, Field work), in order; the last of each needs level 8. Research doesn't just pile on top of what you have. A node that does what a pet does (tracks from farther, more jars, clearer night photos, faster bait, better prices) doesn't stack with your pets: you get whichever is stronger, so it's there for the hunts when you've brought the wrong pet. Two change with your kit: <i>Steady hands</i> gives you an extra shot instead if you own a tripod, and <i>Night watch</i> helps your night photos instead of your recordings when the Night Watch set is out in your room. <i>Haggling</i> (8% off at the outfitters) doesn't stack with other outfitter discounts: the best one applies. The three level-8 capstones (tracks 10% farther, 10% better clear-photo odds, posters paying 15% more) stack with everything.
        </p>
      </>
    ),
  },
  {
    id: "pets",
    glyph: "pet-beagle",
    emoji: "🐾",
    title: "Pets",
    body: (
      <>
        <p>
          <b>Getting a pet.</b> Three ways. <b>The Pet shop</b> (Bev’s animal rescue) sells every kind, dogs and cats in breeds (corgis, huskies, beagles, Siamese, Maine coons, tuxedos and more); prices change every day, like everything else on the market. <b>Strays:</b> now and then a stray hangs around a diner, deli or market in town for a couple of hours (it shows on the map, the same for everyone). Stand by it and give it a $2 treat and it follows you home; each stray goes home with each player once. <b>The Delivery System:</b> once in a very long while, a pet simply arrives ("You've been given a corgi by The Corgi Delivery System!"). Nobody knows who runs it. A station holds six pets; if it's full, the Delivery System takes it back.
        </p>
        <p>
          <b>What each pet does.</b> One pet comes along on hunts (pick it in Your pets, at your station), and its boost is on while it's been fed in the last day ($2 treats).
        </p>
        <ul className="grid gap-1 pl-4">
          {SPECIES.map((k) => (
            <li key={k} className="list-disc">
              <b>{PETS[k].name}:</b> {PETS[k].boost}
            </li>
          ))}
        </ul>
        <p>
          <b>Breeds.</b> Every dog and cat breed has a talent of its own on top of its kind's boost:
        </p>
        <ul className="grid gap-1 pl-4">
          {(["hound", "cat"] as const).flatMap((k) => (BREEDS[k] ?? []).map((b) => (BREED_PERK[b.id] ? (
            <li key={b.id} className="list-disc">
              <b>{b.name}:</b> {BREED_PERK[b.id]!.perk}
            </li>
          ) : null)))}
        </ul>
        <p>
          <b>Moods.</b> Every pet has a bond with you (it starts at 50 of 100). Play with it in Your pets, at your station (once every 12 hours), feed it and take it hunting and the bond grows; leave a pet alone for more than two days and it slips a little each day. <b>Devoted</b> pets (75+) are 15% stronger and wear a heart in your room; <b>happy</b> ones are just themselves; <b>lonely</b> ones (under 40) are 15% weaker; and a <b>sulking</b> pet (under 15) is 40% weaker, brings no overnight gifts and breaks up its pair until you make it up to them. A pet you buy from a friend starts over with you at 50.
        </p>
        <p>
          <b>Pairs.</b> Two pets kept at home together, both fed and neither sulking, pick up a knack between them, whichever pet you take hunting: a cat and an owl make a <i>Night shift</i> (clearer photos after dark), a dog and a cat find more specimen jars, a raven and a bat pick up tracks from farther, a raccoon and a possum save film, a ferret and a parrot charm buyers, and more. The Station tab shows the pairs you have and the ones you're one pet away from.
        </p>
        <p>
          <b>Rare looks.</b> About one stray or Delivery System pet in twelve is born rare: albino, melanistic, moonlit, aurora or ember. A rare pet keeps its look for life, even sold on, and is 10% stronger. The pet shop never has them, so they're worth a lot on Squatchslist.
        </p>
        <p>
          <b>Levels.</b> The pet that's along earns XP when you hunt (catches, legendaries, group hunts, clear photos, specimen jars, night recordings) and levels up to 10, each level a little stronger. A hungry pet's boost is off, and so is one that's listed for sale.
        </p>
        <p>
          <b>Coats and accessories</b> (a gold coat, a top hat, goggles, a bandana…) are market goods like gear: buy them in Bev’s animal rescue, sell them back, or list them on Squatchslist. Dress your pet in what you own from its card in the Station tab. You can rehome a pet on Squatchslist too; its level goes with it, its clothes stay with you. Tap <b>See in AR</b> to put your pet in the room with you.
        </p>
      </>
    ),
  },
  {
    id: "fair",
    glyph: "plaster-kit",
    emoji: "🧭",
    title: "Playing safe and fair",
    body: (
      <>
        <ul>
          <li>Watch where you're walking, not just the screen. The camera works best when you stop.</li>
          <li>Never play while driving. The hunt pauses above {HUNT_MAX_MPH} mph, and the radar only tells you to slow down. Pull over somewhere safe.</li>
          <li>Stay on public ground. Places you shouldn't walk into hand their gear out somewhere public, and nothing turns up near schools.</li>
          <li>The game checks where you are and how fast you've been moving. Faked locations and impossibly quick trips don't count.</li>
        </ul>
      </>
    ),
  },
];

/** Each chapter in a line or two: what it's about, before the details. */
const SUMMARIES: Record<string, string> = {
  start: "Open the hunt from the map, keep moving, and use the bar under the hunt card: your backpack, back to town, and your phone.",
  tracks: "Hunt spots are real places; walk to one to find tracks, follow them, and the creature shows up.",
  when: "What turns up depends on the time of day, the season and where in the country you are.",
  gear: "Some creatures need gear to catch. Pick it up at real places or buy it, and kit makes your photos better.",
  camera: "The catch is a photo: get it in frame and steady. Film costs shots; better shots sell for more.",
  bait: "Cook bait in the kitchen and set it out; something comes to it while you wait nearby.",
  workshop: "Build trail cams, lenses and the radar from what you collect.",
  cams: "Leave a trail cam at a spot and it catches what passes while you're away.",
  paper: "Your local paper prints sightings near you: leads worth following.",
  guide: "Every creature you've caught, and hints at what's left, by region and state.",
  shelf: "Your specimens, and charms you can wear for a boost.",
  levels: "Catches earn XP; levels unlock more cams, better lenses, more gear space and more.",
  strange: "Now and then the whole country gets a Strange Day: something unusual is out.",
  money: "Bounty Bucks are game money. Earn them by selling photos; spend them on film, gear and more.",
  jobs: "Wanted posters and Bureau contracts: catch what's asked for, get paid (and maybe a trophy).",
  shops: "Three shops sell gear from gag-named brands that really differ, plus the brand desk: sponsors, recalls, repairs, reviews.",
  exchange: "A stock market that moves all day, the same for everyone, plus hedge funds (and one that's a scam), and two brokers for betting against them.",
  town: "Hollow Creek's thirteen townsfolk, its places and their daily jobs, and the running stories: chapters, clues to find and a theory to pick.",
  critter: "The hunt's social feed: sightings, the market, brand news, Chip's terrible calls, and the funds bragging.",
  sky: "The real weather and the night sky change what's out and how your gear holds up.",
  group: "Hunt with friends for creatures you can't catch alone, and close case files together.",
  station: "Your home base: your tent, your room, your trophies, and Bureau research.",
  pets: "One pet comes along on hunts with a boost. Feed it, play with it, dress it up, see it in AR.",
  fair: "Watch where you walk, never hunt while driving, and stay on public ground.",
};

/** The latest additions, newest first: each points at its chapter. */
const WHATS_NEW: { text: string; chapter: string }[] = [
  { text: "Seasonal events: certain catches earn a sticker you can only get then. Hanukkah is on now: light a candle each night by catching something after dark.", chapter: "events" },
  { text: "Send a catch's photo to a chat (open it, then Send to a chat). Just to look at: it's still yours.", chapter: "guide" },
  { text: "Everything I own: one screen (your backpack) with your money, gear, kit, food, pets, furniture, photos and the rest, with what it's worth.", chapter: "money" },
  { text: "Kit wears with every catch, and a new model comes out each season. Trade up, and sell the old one on Squatchslist.", chapter: "shops" },
  { text: "The market moved to Squatchslist: photos, film, pet goods, used kit and pets, open to everyone. Townsfolk make offers, and sometimes just buy.", chapter: "money" },
  { text: "Luck runs out: each clear photo makes the next one less likely for the rest of the day.", chapter: "levels" },
  { text: "Tapping a notification takes you to it: a Critter reply opens its thread, a story chapter opens Town.", chapter: "sky" },
  { text: "Squatchslist shops: furniture you can't get anywhere else, pets with quirks, and secret bait recipes. Some of the recipes even work.", chapter: "town" },
  { text: "Squatchslist is up in Town: buy, sell, give away and ask for gear and ingredients, with pickup at the post office. The townsfolk post daily. SQ_admin is definitely not Bigfoot.", chapter: "town" },
  { text: "Tap tracks on the map to follow those ones: the dashed line goes to them (tap again for the nearest). The line and the hunt card now agree: both say how far to the edge of the tracks.", chapter: "start" },
  { text: "The camera points up or down too when it's above or below you, and only says \"Hold steady\" when it's really in the shot.", chapter: "start" },
  { text: "Brokers: short a ticker or a hedge fund (three levels of risk), or buy a put. Vance Kettle and Bernard Pines will each tell you the other's a crook.", chapter: "exchange" },
  { text: "Hollow Creek has places now: the diner, the hardware store and the quarry, with regulars, today's talk and a job a day at each.", chapter: "town" },
  { text: "When you're hunting, a dashed line on the map points to the nearest tracks, with how far.", chapter: "start" },
  { text: "Hollow Creek: asking someone now means finding them at their kind of place and bringing what they want. And a notification for each new chapter.", chapter: "town" },
  { text: "Can't reach a spot (a fenced dock, across water)? Spot it from up to 800 feet with binoculars.", chapter: "camera" },
  { text: "The hunt map keeps up with you now, with a compass (top left) and a beam showing which way you're facing.", chapter: "start" },
  { text: "Hollow Creek: meet the townsfolk, and solve the first story, The Lights Over the Quarry.", chapter: "town" },
  { text: "Every alert on one screen, each with its own switch: Alerts, in your phone’s Wallet or Settings.", chapter: "sky" },
  { text: "Hedge funds: put money in a fund (or start your own), and watch out for Ponzi Pines.", chapter: "exchange" },
  { text: "Gear brands, three shops, sponsors, recalls, weekend drops, repairs and reviews.", chapter: "shops" },
  { text: "Money and Station are in screens now, and the funds and brands post on Critter.", chapter: "critter" },
  { text: "Pets have moods, pairs, rare looks and breeds with talents of their own.", chapter: "pets" },
];

const plain = (s: string) => s.replace(/\s+/g, " ").trim();

const READ_KEY = "atlas.whats-new-read";
function readItems(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
/** What's new you haven't read yet (this device), for the manual and anything that wants a count. */
export const unreadWhatsNew = () => {
  const read = new Set(readItems());
  return WHATS_NEW.filter((w) => !read.has(w.text));
};

export function HuntManual({ onClose }: { onClose: () => void }) {
  const [at, setAt] = useState<string | null>(null);
  const [unread, setUnread] = useState(unreadWhatsNew);
  const markRead = (texts: string[]) => {
    try {
      // Only what's still listed is kept, so the list doesn't grow forever.
      const keep = new Set(WHATS_NEW.map((w) => w.text));
      localStorage.setItem(READ_KEY, JSON.stringify([...new Set([...readItems(), ...texts])].filter((t) => keep.has(t))));
    } catch {
      // Storage blocked: it goes for now.
    }
    setUnread((cur) => cur.filter((w) => !texts.includes(w.text)));
  };
  const [q, setQ] = useState("");
  const [again, setAgain] = useState(false);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const hidden = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  // Back: from a chapter to the contents, from the contents out.
  const atRef = useRef(at);
  atRef.current = at;
  useBackClose(() => (atRef.current ? setAt(null) : onClose()));
  // Every chapter's words, for search (read once from a hidden copy).
  useEffect(() => {
    const out: Record<string, string> = {};
    hidden.current?.querySelectorAll<HTMLElement>("[data-chapter]").forEach((el) => (out[el.dataset.chapter!] = plain(el.textContent ?? "")));
    setTexts(out);
  }, []);
  useEffect(() => {
    page.current?.scrollTo({ top: 0 });
  }, [at]);
  const term = q.trim().toLowerCase();
  const hits = term
    ? SECTIONS.filter((s) => `${s.title} ${SUMMARIES[s.id] ?? ""} ${texts[s.id] ?? ""}`.toLowerCase().includes(term)).map((s) => {
        const t = texts[s.id] ?? "";
        const i = t.toLowerCase().indexOf(term);
        return { s, snip: i >= 0 ? `${i > 40 ? "…" : ""}${t.slice(Math.max(0, i - 40), i + term.length + 60)}…` : SUMMARIES[s.id] ?? "" };
      })
    : [];
  const idx = at ? SECTIONS.findIndex((s) => s.id === at) : -1;
  const ch = idx >= 0 ? SECTIONS[idx]! : null;
  const border = { borderColor: `${INK}26` };
  const chapterRow = (s: Section, sub: string, i: number) => (
    <button key={s.id} type="button" onClick={() => setAt(s.id)} className="flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left" style={border}>
      <Glyph name={s.glyph} emoji={s.emoji} size={34} paper />
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] tracking-widest uppercase opacity-55">Chapter {i + 1}</span>
        <span className="block font-serif text-lg leading-tight font-bold">{s.title}</span>
        <span className="mt-0.5 block text-[13px] leading-snug opacity-70">{sub}</span>
      </span>
    </button>
  );
  return createPortal(
    <div ref={page} role="dialog" aria-label="Field manual" className="fixed inset-0 z-[68] overflow-y-auto" style={{ background: PAPER, color: INK }}>
      <div className="safe-top mx-auto max-w-md px-5 pb-14 sm:max-w-2xl sm:px-8 lg:max-w-4xl">
        <div className="flex items-center gap-3 pt-3">
          <button type="button" aria-label={ch ? "Back to the contents" : "Back"} onClick={() => (ch ? setAt(null) : onClose())} className="grid size-10 place-items-center rounded-full border" style={{ borderColor: `${INK}33` }}>
            <ArrowLeft className="size-5" />
          </button>
          <span className="text-[12px] tracking-[0.25em] uppercase opacity-60">{ch ? `Field manual · ${idx + 1} of ${SECTIONS.length}` : "Cryptid Hunt"}</span>
        </div>
        {ch ? (
          <article aria-label={ch.title}>
            <div className="mt-4 flex items-center gap-3">
              <Glyph name={ch.glyph} emoji={ch.emoji} size={48} paper />
              <h1 className="font-serif text-3xl leading-none font-bold">{ch.title}</h1>
            </div>
            <p className="mt-3 rounded-xl border-l-4 px-3 py-2 font-serif text-[15px] italic" style={{ borderColor: INK, background: `${INK}0d` }}>
              {SUMMARIES[ch.id]}
            </p>
            <div className="manual-body mt-4 grid gap-2.5 font-serif text-[16px] leading-relaxed">{ch.body}</div>
            <div className="mt-8 grid grid-cols-2 gap-2">
              {idx > 0 ? (
                <button type="button" onClick={() => setAt(SECTIONS[idx - 1]!.id)} className="rounded-xl border px-3 py-2 text-left text-sm" style={border}>
                  <span className="block text-[12px] uppercase opacity-55">Back</span>
                  {SECTIONS[idx - 1]!.title}
                </button>
              ) : (
                <span />
              )}
              {idx < SECTIONS.length - 1 ? (
                <button type="button" onClick={() => setAt(SECTIONS[idx + 1]!.id)} className="rounded-xl border px-3 py-2 text-right text-sm" style={border}>
                  <span className="block text-[12px] uppercase opacity-55">Next</span>
                  {SECTIONS[idx + 1]!.title}
                </button>
              ) : null}
            </div>
          </article>
        ) : (
          <>
            <h1 className="mt-4 border-y-2 py-2 text-center font-serif text-3xl leading-none font-bold" style={{ borderColor: INK }}>
              Field Manual
            </h1>
            <p className="mt-2 text-center text-sm italic opacity-70">How the hunt works. No spoilers. The creatures you'll have to find for yourself.</p>
            <button type="button" onClick={() => (restartWalkthrough(), setAgain(true))} className="mx-auto mt-2 block text-sm underline underline-offset-2 opacity-80">
              {again ? "Luann will walk you through it next time you’re in town." : "Walk me through it again, Luann"}
            </button>
            <TipsFromTown />
            <label className="mt-4 flex h-11 items-center gap-2 rounded-full border px-4" style={{ borderColor: `${INK}33`, background: "#fffaf0" }}>
              <Search aria-hidden className="size-4 opacity-50" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the manual" aria-label="Search the manual" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:opacity-50" />
            </label>
            {term ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Search results">
                {hits.length ? hits.map(({ s, snip }) => chapterRow(s, snip, SECTIONS.indexOf(s))) : <p className="py-6 text-center text-sm italic opacity-60">Nothing in the manual about that. Maybe it's a creature: those you find for yourself.</p>}
              </div>
            ) : (
              <>
                {unread.length ? (
                  <section aria-label="What's new" className="mt-4 rounded-xl border p-3" style={{ ...border, background: "#fffaf0" }}>
                    <div className="flex items-center gap-2">
                      <p className="flex-1 text-[12px] font-semibold tracking-widest uppercase opacity-60">What's new</p>
                      <button type="button" onClick={() => markRead(unread.map((w) => w.text))} className="text-xs underline underline-offset-2 opacity-70">
                        Mark all read
                      </button>
                    </div>
                    <ul className="mt-1 grid gap-1.5">
                      {unread.map((w) => (
                        <li key={w.text}>
                          <button
                            type="button"
                            onClick={() => {
                              // Read it: it opens its chapter, and won't show here again.
                              markRead([w.text]);
                              setAt(w.chapter);
                            }}
                            className="text-left font-serif text-[15px] leading-snug underline decoration-1 underline-offset-2"
                            style={{ textDecorationColor: `${INK}55` }}
                          >
                            {w.text}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                <nav aria-label="Contents" className="mt-4 grid gap-2 sm:grid-cols-2">
                  {SECTIONS.map((s, i) => chapterRow(s, SUMMARIES[s.id] ?? "", i))}
                </nav>
              </>
            )}
            <p className="mt-8 text-center text-xs italic opacity-55">Drawn from field notes. Good hunting.</p>
          </>
        )}
      </div>
      <div ref={hidden} hidden aria-hidden>
        {SECTIONS.map((s) => (
          <div key={s.id} data-chapter={s.id}>
            {s.body}
          </div>
        ))}
      </div>
      <style>{`.manual-body ul { list-style: disc; padding-left: 1.2rem; display: grid; gap: .35rem } .manual-body ol { list-style: decimal; padding-left: 1.2rem; display: grid; gap: .45rem } .manual-body img { margin-right: 2px }`}</style>
    </div>,
    document.body,
  );
}

/** The townsfolk's tips you've had (lib/tips.ts), and the switch for them. */
function TipsFromTown() {
  const [off, setOff] = useState(tipsOff);
  const seen = tipsSeen();
  return (
    <details className="mt-3 rounded-xl border px-3 py-2" style={{ borderColor: `${INK}26` }}>
      <summary className="cursor-pointer font-serif text-[16px] font-semibold">Tips from town ({seen.length})</summary>
      <ul className="mt-2 grid gap-1.5">
        {seen.length ? (
          seen.map((id) => (
            <li key={id} className="font-serif text-[15px] leading-snug">
              <b>{TIPS[id].who.split(" ")[0]}:</b> {TIPS[id].text}
            </li>
          ))
        ) : (
          <li className="text-sm italic opacity-70">None yet. The townsfolk speak up when something comes up.</li>
        )}
      </ul>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!off} onChange={(e) => (setTipsOff(!e.target.checked), setOff(!e.target.checked))} className="size-4" />
        Show tips
      </label>
    </details>
  );
}
