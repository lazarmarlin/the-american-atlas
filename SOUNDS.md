# Sounds

Every sound in American Atlas is a real recording — field recordings and professional game-audio
packs — under licenses that need no attribution and allow commercial use (CC0 1.0 and public
domain). No CC-BY, CC-BY-NC, or "personal use" assets. Each file below lists its source; licenses
were verified on the source pages when the files were added (2026-12-20).

Files live in `public/sounds/` and are listed in `public/sounds/manifest.json`. The sound engine
(`src/lib/sfx.ts`) plays a file when its name is in the manifest and falls back to the older
synthesized sound if a file is missing or fails to load, so removing a file never breaks the app.
Night recordings (`src/lib/night-sound.ts`) use the `night-*` files the same way.

Processing: recordings were trimmed to the useful moment, converted to mono 44.1 kHz MP3
(96 kbps), peak-normalized, and given short fades; ambience/fire/rain/tick/bubble loops use a
1-second head/tail crossfade so they repeat without a seam. A few one-shots layer or pitch-shift a
source (noted per file); the twelve townsfolk voices are one mouth-pop recording pitch-shifted to
each character's pitch.

| File | Source | License | Notes |
| --- | --- | --- | --- |
| `ambience-day.mp3` | "Outdoor ambience near a forest with birdsong (Midlands, England)" by zoozio ([source](https://freesound.org/people/zoozio/sounds/727609/)) | CC0 1.0 | 20 s crossfade loop |
| `ambience-night.mp3` | "Dusk Ambience // cicadas and crickets chirping heavily at night" by serøutōnin--deprivəd ([source](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/882905/)) | CC0 1.0 | 14 s crossfade loop |
| `night-bed.mp3` | "Crickets and Wind Through Trees at Night" by PKCubed ([source](https://freesound.org/people/PKCubed/sounds/826093/)) | CC0 1.0 | 12 s crossfade loop |
| `night-howl.mp3` | "Wolf Square Howl.aif" by JohnLaVine333 ([source](https://freesound.org/people/JohnLaVine333/sounds/370360/)) | CC0 1.0 | one howl |
| `night-screech.mp3` | "screech_owl.wav" by mael46 ([source](https://freesound.org/people/mael46/sounds/573771/)) | CC0 1.0 |  |
| `night-whoop.mp3` | "G12-23-Gibbons Hooting.wav" by craigsmith ([source](https://freesound.org/people/craigsmith/sounds/437955/)) | CC0 1.0 | one hoot |
| `night-hiss.mp3` | "Snake Hiss" by xoiziox ([source](https://freesound.org/people/xoiziox/sounds/553374/)) | CC0 1.0 |  |
| `night-chitter.mp3` | "squirrel chatter w city.wav" by Littlebrojay ([source](https://freesound.org/people/Littlebrojay/sounds/195440/)) | CC0 1.0 |  |
| `night-thumps.mp3` | "Walking - Dragging feet - heavy footsteps - eerie - boots" by GoatsheadCastle ([source](https://freesound.org/people/GoatsheadCastle/sounds/741627/)) | CC0 1.0 |  |
| `bigfoot.mp3` | "walking on dry branches.wav" by wniebelski ([source](https://freesound.org/people/wniebelski/sounds/695980/)) | CC0 1.0 | footsteps + soft whoop layered (see night-whoop) |
| `sky-storm.mp3` | "230724 Thunder, close crack light rain, mixpreroof, Toronto 5pm" by TRP ([source](https://freesound.org/people/TRP/sounds/717909/)) | CC0 1.0 |  |
| `sky-fireworks.mp3` | "NYE Short Burst.wav" by LOVEBURD ([source](https://freesound.org/people/LOVEBURD/sounds/376661/)) | CC0 1.0 |  |
| `sky-drizzle.mp3` | "LightRainThunder.wav" by shelbyshark ([source](https://freesound.org/people/shelbyshark/sounds/501242/)) | CC0 1.0 |  |
| `sky-whirlwind.mp3` | "Strong Wind Recorded with Soundfield Microphone Manchester 2" by keirofinch ([source](https://freesound.org/people/keirofinch/sounds/376534/)) | CC0 1.0 |  |
| `sky-bats.mp3` | "Bat Sounds, Lod Cave, Thailand (March 10, 2019)" by marc.om ([source](https://freesound.org/people/marc.om/sounds/806574/)) | CC0 1.0 |  |
| `sky-snow.mp3` | "swirling winter wind gusty grains sand.flac" by kyles ([source](https://freesound.org/people/kyles/sounds/454213/)) | CC0 1.0 |  |
| `sky-heat.mp3` | "Last Cicadas of Summer.m4a" by Perry130 ([source](https://freesound.org/people/Perry130/sounds/649158/)) | CC0 1.0 |  |
| `sky-meteors.mp3` | "PB Bar Chimes (long)" by petebuchwald ([source](https://freesound.org/people/petebuchwald/sounds/271355/)) | CC0 1.0 |  |
| `sky-zoom.mp3` | "NASA Artemis II Moon Rocket Launch" by qubodup ([source](https://freesound.org/people/qubodup/sounds/849949/)) | CC0 1.0 |  |
| `sky-eclipse.mp3` | "End Or Beginning_Processed Gong" by cabled_mess ([source](https://freesound.org/people/cabled_mess/sounds/372008/)) | CC0 1.0 |  |
| `sky-saturn.mp3` | "Saturn Radio Emissions (SaturnRadioSounds_nasa.mp3)" by NASA ([source](https://archive.org/details/SaturnRadioEmissions)) | Public domain (NASA) |  |
| `sky-aurora.mp3` | "Auroral Chorus I: The Music of the Magnetosphere" by (NASA magnetosphere recordings) ([source](https://archive.org/details/AuroralChorusITheMusicOfTheMagnetosphere)) | Public domain |  |
| `sky-rainbow.mp3` | "Wind chimes.wav" by Chelly01 ([source](https://freesound.org/people/Chelly01/sounds/541113/)) | CC0 1.0 |  |
| `sky-morning.mp3` | "Nightingale Singing" by hoshisato ([source](https://freesound.org/people/hoshisato/sounds/853566/)) | CC0 1.0 |  |
| `sky-night.mp3` | "WindSwellMildNovemberCricket2013.wav" by kvgarlic ([source](https://freesound.org/people/kvgarlic/sounds/208008/)) | CC0 1.0 |  |
| `sky-ufo.mp3` | "scifi_scare_a.aiff" by realtheremin ([source](https://freesound.org/people/realtheremin/sounds/119011/)) | CC0 1.0 | theremin performance |
| `sky-love.mp3` | "Harp Glissando Down.aiff" by Cunningar0807 ([source](https://freesound.org/people/Cunningar0807/sounds/436129/)) | CC0 1.0 |  |
| `sky-confetti.mp3` | "partypopper.flac" by Streety ([source](https://freesound.org/people/Streety/sounds/26349/)) | CC0 1.0 |  |
| `sky-fuming.mp3` | "Earth-01.wav" by Halion ([source](https://freesound.org/people/Halion/sounds/17785/)) | CC0 1.0 |  |
| `sky-bigfoot.mp3` | "FOLEY - Treading on dry leaves and stomping on the ground.wav" by Odalvos ([source](https://freesound.org/people/Odalvos/sounds/688109/)) | CC0 1.0 |  |
| `strange.mp3` | "Bowing metal stairs with cello bow 7" by giddster ([source](https://freesound.org/people/giddster/sounds/805634/)) | CC0 1.0 |  |
| `legend.mp3` | "drone7_bowed_cymbal3.wav" by decembered ([source](https://freesound.org/people/decembered/sounds/372207/)) | CC0 1.0 |  |
| `scared.mp3` | "Bush Rustle.m4a" by RoyalRose ([source](https://freesound.org/people/RoyalRose/sounds/560261/)) | CC0 1.0 |  |
| `ambush.mp3` | "Scuttling in the Bushes" by FairhavenCollection ([source](https://freesound.org/people/FairhavenCollection/sounds/874461/)) | CC0 1.0 |  |
| `rain-roof.mp3` | "Ambiance_Rain_Inside_Car_Close_Roof_Loop_Stereo.wav" by Nox_Sound ([source](https://freesound.org/people/Nox_Sound/sounds/535870/)) | CC0 1.0 | 14 s crossfade loop |
| `fireplace / room-fireplace.mp3` | "Fire crackling in fireplace" by NomadApe ([source](https://freesound.org/people/NomadApe/sounds/444920/)) | CC0 1.0 | 14 s loop + 2 s one-shot |
| `night-hum.mp3` | "Steel mill low frequency drone" by sarana ([source](https://freesound.org/people/sarana/sounds/567148/)) | CC0 1.0 | pitched down; harmonics layer added |
| `door-bell` | "shop_door_bell.wav" by 3bagbrew ([Freesound](https://freesound.org/people/3bagbrew/sounds/57743/)) | CC0 1.0 | first jingle |
| `shutter` | "Old SLR film camera - Quick series of shutter cocking and pressing" by khenshom ([Freesound](https://freesound.org/people/khenshom/sounds/516484/)) | CC0 1.0 | one advance + click |
| `drive` | "auto performance corvette ext start, drive slow turn around on gravel" by kyles ([Freesound](https://freesound.org/people/kyles/sounds/637186/)) | CC0 1.0 | start + pull-away |
| `cash` | "Cha Ching.wav" by deleted_user_96253 ([Freesound](https://freesound.org/people/deleted_user_96253/sounds/351304/)) | CC0 1.0 |  |
| `voice / voice-<character>` | "Pop.wav" by KeeKee ([Freesound](https://freesound.org/people/KeeKee/sounds/394601/)) | CC0 1.0 | one pop isolated; pitch-shifted per character |
| `room-typewriter` | "Typing on a typewriter" by videog ([Freesound](https://freesound.org/people/videog/sounds/240839/)) | CC0 1.0 | burst ending on the bell |
| `room-grandfather-clock` | "grandfather clock.wav" by babues ([Freesound](https://freesound.org/people/babues/sounds/546962/)) | CC0 1.0 | one chime sequence |
| `clock-tick` | "Loopable Ticking Clock" by OwlStorm ([Freesound](https://freesound.org/people/OwlStorm/sounds/212181/)) | CC0 1.0 | crossfade loop |
| `aquarium-bubbles / room-lake-aquarium` | "Motor and bubbles in a petting tank at an aquarium" by RavenWolfProds ([Freesound](https://freesound.org/s/503656/)) | CC0 1.0 | loop + one-shot trim |
| `room-ham-radio` | "Short Wave Radio Noise 4" by zmobie ([Freesound](https://freesound.org/people/zmobie/sounds/257877/)) | CC0 1.0 |  |
| `room-jukebox` | "Rock Riff" by Dusk225 ([Freesound](https://freesound.org/people/Dusk225/sounds/253076/)) | CC0 1.0 | first riff phrase |
| `room-grand-piano` | "Piano _ Passage.wav" by owstu ([Freesound](https://freesound.org/people/owstu/sounds/639877/)) | CC0 1.0 |  |
| `room-rocker` | "SFX2 - rocking chair creak.wav" by JK129645 ([Freesound](https://freesound.org/people/JK129645/sounds/547466/)) | CC0 1.0 |  |
| `room-chest-wood / room-chest-trunk` | "Chest Opening.wav" by spookymodem ([Freesound](https://freesound.org/people/spookymodem/sounds/202092/)) | CC0 1.0 | trunk is pitch-lowered |
| `room-beaded-curtain` | "Bead Curtain" by poorenglishjuggler ([Freesound](https://freesound.org/people/poorenglishjuggler/sounds/183612/)) | CC0 1.0 | one pass-through |
| `room-hay-bale` | "Dry Grass Rustle.wav" by TheSupremeMuffinPooter ([Freesound](https://freesound.org/people/TheSupremeMuffinPooter/sounds/525268/)) | CC0 1.0 |  |
| `room-scratching-post` | "Cat Scratching A Post" by Samantha_Dolman ([Freesound](https://freesound.org/people/Samantha_Dolman/sounds/490730/)) | CC0 1.0 | one burst |
| `room-crystal-chandelier` | "Glass Chandelier Rattle" by PhilllChabbb ([Freesound](https://freesound.org/people/PhilllChabbb/sounds/345745/)) | CC0 1.0 |  |
| `room-survey-buoy` | "Surf with buoy bell" by KM10 ([Freesound](https://freesound.org/people/KM10/sounds/822501/)) | CC0 1.0 |  |
| `room-lookout-bell` | "Ship Bell Single Ring" by Sojan ([Freesound](https://freesound.org/people/Sojan/sounds/353233/)) | CC0 1.0 |  |
| `room-specimen-shelf` | "Glass Bottle Clink" by twohoursago ([Freesound](https://freesound.org/people/twohoursago/sounds/135039/)) | CC0 1.0 |  |
| `room-telescope / room-gilded-telescope` | "Telescope_Open.mp3" by taure ([Freesound](https://freesound.org/people/taure/sounds/362779/)) | CC0 1.0 | foley: metal ring on tongs; gilded pitch-raised |
| `room-coffee-table` | "Paper slide" by Kingofgamers_cz ([Freesound](https://freesound.org/people/Kingofgamers_cz/sounds/352914/)) | CC0 1.0 |  |
| `room-pack-hook` | "ClothBathpackFoley.mp3" by RandomWizKid ([Freesound](https://freesound.org/people/RandomWizKid/sounds/706112/)) | CC0 1.0 |  |
| `room-icebox` | "fridge door open close quick slight rattle" by kyles ([Freesound](https://freesound.org/people/kyles/sounds/451878/)) | CC0 1.0 | close thunk |
| `room-camp-stove` | "1124_gas_stove_1" by lonerdroner ([Freesound](https://freesound.org/people/lonerdroner/sounds/712350/)) | CC0 1.0 | ignition |
| `room-computer-desk` | "Old desktop pc booting" by 607freesound ([Freesound](https://freesound.org/people/607freesound/sounds/550456/)) | CC0 1.0 | boot beeps |
| `room-oil-lamp / room-lava-lamp / room-brass-lantern` | "Switch.Lamp.Metallic.Antique.wav" by jessepash ([Freesound](https://freesound.org/people/jessepash/sounds/139961/)) | CC0 1.0 | single click; pitch variants |
| `room-woodstove` | "Wood_Door_Latch_02" by Patitodilluvio_ ([Freesound](https://freesound.org/people/Patitodilluvio_/sounds/881834/)) | CC0 1.0 | wood clank layered over fireplace (see fireplace row) |
| `room-spirit-table` | "Steel mill low frequency drone" by sarana ([Freesound](https://freesound.org/people/sarana/sounds/567148/)) | CC0 1.0 | harmonics layer added |
| `room-great-lens` | "BELLLrg_Herz-Jesu Church Single Low Bell Close" by JakobGille ([Freesound](https://freesound.org/people/JakobGille/sounds/693718/)) | CC0 1.0 | decay tail |
| `hoax` | "Clown_Horn.mp3" by inplay ([Freesound](https://freesound.org/people/inplay/sounds/251611/)) | CC0 1.0 |  |
| `got-away` | "wah wah sad trombone.wav" by kirbydx ([Freesound](https://freesound.org/people/kirbydx/sounds/175409/)) | CC0 1.0 |  |
| `bluff.mp3` | card shove 1 ([casino-audio](https://kenney.nl/assets/casino-audio)) | CC0 1.0 |  |
| `card-draw.mp3` | card slide 1 ([casino-audio](https://kenney.nl/assets/casino-audio)) | CC0 1.0 |  |
| `card-face-down.mp3` | card place 2 ([casino-audio](https://kenney.nl/assets/casino-audio)) | CC0 1.0 | lowered 5 dB |
| `card-flip.mp3` | card fan 1 ([casino-audio](https://kenney.nl/assets/casino-audio)) | CC0 1.0 |  |
| `card-place.mp3` | card place 1 ([casino-audio](https://kenney.nl/assets/casino-audio)) | CC0 1.0 |  |
| `clash.mp3` | impactSoft heavy 000 ([impact-sounds](https://kenney.nl/assets/impact-sounds)) | CC0 1.0 |  |
| `pack-common.mp3` | glass 001 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `pack-gold.mp3` | jingles HIT15 ([music-jingles](https://kenney.nl/assets/music-jingles)) | CC0 1.0 |  |
| `pack-legendary.mp3` | jingles STEEL07 ([music-jingles](https://kenney.nl/assets/music-jingles)) | CC0 1.0 |  |
| `pack-rare.mp3` | glass 003 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `pack-sacred.mp3` | bong 001 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) + glass 001 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 | layered |
| `pack-ultra.mp3` | glass 004 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `pack-uncommon.mp3` | glass 002 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `proof.mp3` | confirmation 001 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `room-antler-throne.mp3` | creak3 ([rpg-audio](https://kenney.nl/assets/rpg-audio)) | CC0 1.0 |  |
| `room-bookshelf.mp3` | bookFlip2 ([rpg-audio](https://kenney.nl/assets/rpg-audio)) | CC0 1.0 |  |
| `room-chest-strongbox.mp3` | metalLatch ([rpg-audio](https://kenney.nl/assets/rpg-audio)) + metalClick ([rpg-audio](https://kenney.nl/assets/rpg-audio)) | CC0 1.0 | sequenced |
| `room-cot.mp3` | creak2 ([rpg-audio](https://kenney.nl/assets/rpg-audio)) | CC0 1.0 |  |
| `room-fire-finder.mp3` | interface-sounds_tick_001 | CC0 1.0 | repeated |
| `room-lumber-recliner.mp3` | creak1 ([rpg-audio](https://kenney.nl/assets/rpg-audio)) + cloth2 ([rpg-audio](https://kenney.nl/assets/rpg-audio)) | CC0 1.0 | sequenced |
| `room-open-sign.mp3` | creak3 ([rpg-audio](https://kenney.nl/assets/rpg-audio)) | CC0 1.0 | pitch raised |
| `room-trophy-shelf.mp3` | glass 004 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `sheet.mp3` | maximize 001 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `shuffle.mp3` | card shuffle ([casino-audio](https://kenney.nl/assets/casino-audio)) | CC0 1.0 | trimmed to 1.4 s |
| `tap.mp3` | click 001 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
| `win.mp3` | jingles HIT11 ([music-jingles](https://kenney.nl/assets/music-jingles)) + glass 004 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 | layered |
| `wound.mp3` | impactSoft medium 001 ([impact-sounds](https://kenney.nl/assets/impact-sounds)) | CC0 1.0 |  |
| `your-turn.mp3` | confirmation 002 ([interface-sounds](https://kenney.nl/assets/interface-sounds)) | CC0 1.0 |  |
