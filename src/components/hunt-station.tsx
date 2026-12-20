/**
 * The Station tab (in your bag): your field station, its room (furniture and decorations, which
 * make your pet's boost stronger), and your pets: adopt, name, dress, feed, bring one along, and
 * see it in the app or in AR. Friends see your room and pet when they visit.
 */
import { IsoRoom } from "@/components/hunt-room";
import { ResearchTree } from "@/components/hunt-research";
import { INGREDIENT_NAMES } from "@/lib/hunt-recipes";
import type { Gift } from "@/lib/room-life";
import { ChestSheet } from "@/components/hunt-chest";
import type { HuntBag } from "@/lib/hunt";
import type { Den } from "@/lib/pets";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "@/lib/sheet-back";
import { X, ArrowLeft } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { goToScreen, ScreenTabs, useScreens, type Screen } from "@/components/screen-tabs";
import { StationView } from "@/components/hunt-money";
import { PetAr } from "@/components/pet-ar";
import { loadDen, useDen } from "@/lib/hunt-den";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { money, STATIONS } from "@/lib/photo-market";
import {
  ACCESSORIES,
  BOND_START,
  moodOf,
  PAIRS,
  pairsOn,
  PLAY_MS,
  variantById,
  BREED_PERK,
  BREEDS,
  COATS,
  DECOR,
  decorById,
  FED_MS,
  PETS,
  TREAT_PRICE,
  coatFilter,
  petStrength,
  styleItem,
  wearing,
  petLevel,
  petXpFor,
  PET_MAX_LEVEL,
  breedOf,
  petGlyph,
  petLabel,
  type DecorSlot,
  type Pet,
  type Room,
  type Layout,
  type SetId,
  takesRoom,
  resaleOf,
  SETS,
  setsOut,
  petFurnitureOut,
  PET_FURNITURE_COMFORT,
  quirkOf,
} from "@/lib/station";

const SLOT_NAMES: Record<DecorSlot, string> = { wall: "On the wall", floor: "On the floor", desk: "Small, for a corner or a desk" };

/** A pet's picture: its glyph (or emoji) in its coat, with its accessory. */
export function PetPortrait({ pet, size }: { pet: Pick<Pet, "species" | "coat" | "accessory"> & { breed?: string | null; variant?: string | null }; size: number }) {
  const kind = PETS[pet.species];
  const breed = breedOf(pet.species, pet.breed);
  const acc = ACCESSORIES.find((a) => a.id === pet.accessory);
  // A rare look it was born with, under whatever coat it's wearing.
  const rare = pet.variant ? variantById.get(pet.variant)?.filter : undefined;
  const filter = [rare, coatFilter(pet.coat)].filter((f) => f && f !== "none").join(" ") || "none";
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <span style={{ filter }} className="inline-grid place-items-center">
        <Glyph name={petGlyph(pet.species, pet.breed)} emoji={breed?.emoji ?? kind?.emoji ?? "🐾"} size={size} paper />
      </span>
      {acc?.emoji ? (
        <span className="absolute -right-1 -bottom-1" style={{ fontSize: Math.round(size * 0.32) }} aria-label={acc.name}>
          {acc.emoji}
        </span>
      ) : null}
    </span>
  );
}

const PLAY_LINES: Partial<Record<string, string>> = {
  hound: "Fetch, twice, then a nap.",
  cat: "It batted the string exactly four times and walked off. A triumph.",
  raven: "It hid your keys. You found them. It seemed pleased.",
  owl: "It swiveled its head at you for a full minute. That's affection.",
  ferret: "It did the weasel war dance across the whole room.",
  bat: "It hung upside down from your finger. Delightful.",
  tortoise: "You raced. It won, somehow.",
  possum: "It played dead. Then it played alive. Then dead again.",
  raccoon: "It washed a grape for you. Don't ask where it got the grape.",
  skunk: "Tail up, a little hop, no incident. Close call.",
  goat: "It headbutted the couch, then you, gently.",
  pig: "Belly rubs. Many belly rubs.",
  jackalope: "It sang a cowboy song. Badly. You clapped anyway.",
  parrot: "It told you a joke. You're pretty sure it was about Bigfoot.",
};

/** A pet's mood and how close you are. */
function PetMood({ pet }: { pet: Pet }) {
  const mood = moodOf(pet.bond);
  const bond = pet.bond ?? BOND_START;
  const tint = mood.id === "devoted" ? "#e2554f" : mood.id === "happy" ? "#4caf6e" : mood.id === "lonely" ? "#c9a54a" : "#8a8f98";
  return (
    <div className="mt-1" aria-label={`${mood.name}, bond ${bond} of 100`}>
      <p className="text-xs">
        <b style={{ color: tint }}>{mood.id === "devoted" ? "❤️ " : mood.id === "sulking" ? "💢 " : ""}{mood.name}</b> <span className="text-muted">· {mood.line}</span>
      </p>
      <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-elevated">
        <div className="h-full" style={{ width: `${bond}%`, background: tint }} />
      </div>
    </div>
  );
}

/** Pets at home together pick up knacks: the pairs that are on, and ones you could make. */
function PairsCard({ pets }: { pets: Pet[] }) {
  const on = pairsOn(pets);
  const have = new Set(pets.filter((p) => !p.listed).map((p) => p.species));
  const close = PAIRS.filter((x) => !on.includes(x) && (have.has(x.a) || have.has(x.b))).slice(0, 3);
  if (!on.length && !close.length) return null;
  return (
    <div className="rounded-card border border-line bg-surface p-3" role="region" aria-label="Pairs">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Pairs at home</p>
      <p className="text-xs text-muted">Two pets together, both fed and neither sulking, pick up a knack, whoever comes hunting.</p>
      <ul className="mt-2 grid gap-1.5 text-[13px]">
        {on.map((x) => (
          <li key={x.name} className="flex items-start gap-2">
            <span className="text-[#4caf6e]">●</span>
            <span><b>{x.name}</b> ({PETS[x.a].name} + {PETS[x.b].name}): {x.perk}</span>
          </li>
        ))}
        {close.map((x) => (
          <li key={x.name} className="flex items-start gap-2 text-muted">
            <span>○</span>
            <span><b>{x.name}</b>: {have.has(x.a) ? `add a ${PETS[x.b].name.toLowerCase()}` : `add a ${PETS[x.a].name.toLowerCase()}`} for {x.perk.charAt(0).toLowerCase() + x.perk.slice(1)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function act(run: (b: typeof import("@/lib/pets")) => Promise<Den>, setNote: (s: string | null) => void, done?: string) {
  setNote(null);
  try {
    const den = await run(await import("@/lib/pets"));
    useDen.getState().set(den);
    void loadWallet();
    if (done) setNote(done);
  } catch (e) {
    setNote(e instanceof Error ? e.message : "That didn't work.");
  }
}

/** Customizing a pet: name, coat, accessory. Coats and accessories come from the market (Money tab). */
function PetEditor({ pet, onClose }: { pet: Pet; onClose: () => void }) {
  const den = useDen((s) => s.den);
  const [name, setName] = useState(pet.name);
  const [coat, setCoat] = useState(pet.coat);
  const [acc, setAcc] = useState(pet.accessory);
  const [note, setNote] = useState<string | null>(null);
  // Free ones, or one you own that isn't on another pet.
  const others = (den?.pets ?? []).filter((p) => p.id !== pet.id);
  const free = (kind: "coat" | "acc", id: string, price: number) => price === 0 || (den?.styles[styleItem(kind, id)] ?? 0) > wearing(others, styleItem(kind, id));
  const owned = (kind: "coat" | "acc", id: string) => (den?.styles[styleItem(kind, id)] ?? 0) > 0;
  const tag = (kind: "coat" | "acc", id: string, price: number) => (price === 0 ? "Free" : free(kind, id, price) ? "Yours" : owned(kind, id) ? "On another pet" : "On the market");
  const ok = free("coat", coat, COATS.find((c) => c.id === coat)!.price) && free("acc", acc, ACCESSORIES.find((a) => a.id === acc)!.price);
  return createPortal(
    <div role="dialog" aria-label={`Customize ${pet.name}`} className="journal hollow-paper fixed inset-0 z-[80] flex flex-col overflow-x-hidden overflow-y-auto journal-screen bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 font-serif text-2xl">Customize</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="screen-back">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </div>
      <div className="grid justify-items-center px-4 py-5">
        <PetPortrait pet={{ species: pet.species, breed: pet.breed, coat, accessory: acc }} size={160} />
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} aria-label="Name" className="mt-4 h-11 w-full max-w-xs rounded-lg border border-line bg-surface px-3 text-center font-serif text-xl" />
      </div>
      <div className="px-4">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Coat</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {COATS.map((c) => (
            <button key={c.id} type="button" aria-pressed={coat === c.id} onClick={() => setCoat(c.id)} className={"grid justify-items-center rounded-lg border p-2 " + (coat === c.id ? "border-accent" : "border-line")}>
              <PetPortrait pet={{ species: pet.species, breed: pet.breed, coat: c.id, accessory: "none" }} size={56} />
              <span className="mt-1 text-xs">{c.name}</span>
              <span className="text-[12px] text-muted">{tag("coat", c.id, c.price)}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">Accessory</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {ACCESSORIES.map((a) => (
            <button key={a.id} type="button" aria-pressed={acc === a.id} onClick={() => setAcc(a.id)} className={"rounded-full border px-3 py-1.5 text-sm " + (acc === a.id ? "border-accent" : "border-line")}>
              {a.emoji} {a.name}
              {a.price ? <span className="ml-1 text-xs text-muted">· {tag("acc", a.id, a.price)}</span> : null}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">Coats and accessories are bought, sold and traded on the market (Bev’s animal rescue).</p>
        <div className="mt-4 mb-[calc(env(safe-area-inset-bottom)+20px)] grid gap-2">
          <button
            type="button"
            disabled={!ok}
            onClick={() => void act((b) => b.customizePet({ data: { id: pet.id, name, coat, accessory: acc } }), setNote).then(onClose)}
            className="h-12 rounded-full bg-accent text-sm font-semibold text-accent-ink disabled:opacity-50"
          >
            {ok ? "Save" : "Get it on the market first"}
          </button>
          {note ? <p className="text-center text-sm text-muted">{note}</p> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PetCard({ pet, comfort, onEdit, onAr, setNote }: { pet: Pet; comfort: number; onEdit: () => void; onAr: () => void; setNote: (s: string | null) => void }) {
  const kind = PETS[pet.species];
  const s = petStrength(pet, comfort);
  const lv = petLevel(pet.xp);
  const from = petXpFor(lv);
  const to = petXpFor(lv + 1);
  const [selling, setSelling] = useState(false);
  const [ask, setAsk] = useState(String(Math.round(((breedOf(pet.species, pet.breed)?.price ?? kind.price) * (1 + (lv - 1) * 0.25)))));
  async function list() {
    setNote(null);
    try {
      const { listPet } = await import("@/lib/bounty");
      await listPet({ data: { id: pet.id, price: Number(ask) } });
      await loadDen();
      setSelling(false);
      setNote(`${pet.name} is up on Squatchslist (pets) at ${money(Number(ask))}. Their coat and accessory stay with you.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't list.");
    }
  }
  async function takeDown() {
    try {
      const b = await import("@/lib/bounty");
      const board = await b.marketBoard();
      const l = board.mine.find((x) => x.pet?.id === pet.id);
      if (l) await b.cancelListing({ data: { id: l.id } });
      await loadDen();
      setNote(`${pet.name} is staying.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    }
  }
  if (pet.listed)
    return (
      <div className="flex items-center gap-3 rounded-card border border-dashed border-line bg-surface p-3">
        <PetPortrait pet={pet} size={56} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg">{pet.name}</p>
          <p className="text-xs text-muted">Level {lv} · up on Squatchslist</p>
        </div>
        <button type="button" onClick={() => void takeDown()} className="h-10 rounded-full border border-line px-3 text-sm">
          Take it down
        </button>
      </div>
    );
  const hungryIn = Math.max(0, Math.round((pet.fedAt + FED_MS - Date.now()) / 3_600_000));
  return (
    <div className={"rounded-card border p-3 " + (pet.active ? "border-accent bg-surface" : "border-line bg-surface")}>
      <div className="flex items-center gap-3">
        <PetPortrait pet={pet} size={pet.active ? 96 : 64} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-xl">{pet.name}</p>
          <p className="text-xs text-muted">
            {petLabel(pet.species, pet.breed)} · level {lv}
            {pet.active ? " · comes along on hunts" : ""}
          </p>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-elevated" aria-label={lv >= PET_MAX_LEVEL ? "Top level" : `${pet.xp - from} of ${to - from} XP to level ${lv + 1}`}>
            <div className="h-full bg-accent" style={{ width: `${lv >= PET_MAX_LEVEL ? 100 : Math.round(((pet.xp - from) / (to - from)) * 100)}%` }} />
          </div>
          {pet.variant && variantById.get(pet.variant) ? <p className="text-xs font-medium text-[#c9a54a]">✨ {variantById.get(pet.variant)!.name} (rare): boost +10%</p> : null}
          {quirkOf(pet.quirk) ? (
            <p className="text-xs font-medium text-[#a66bd3]">
              🦶 {quirkOf(pet.quirk)!.name}: {quirkOf(pet.quirk)!.line}
            </p>
          ) : null}
          <PetMood pet={pet} />
          <p className="mt-1 text-sm">{kind.boost}</p>
          {BREED_PERK[breedOf(pet.species, pet.breed)?.id ?? ""] && BREEDS[pet.species] ? <p className="mt-0.5 text-sm text-accent">{petLabel(pet.species, pet.breed)}: {BREED_PERK[breedOf(pet.species, pet.breed)!.id]!.perk}</p> : null}
          <p className={"mt-1 text-xs " + (s ? "text-accent" : "text-muted")}>{s ? `Fed: boost on ×${s.toFixed(2)} for ${hungryIn} more ${hungryIn === 1 ? "hour" : "hours"}` : "Hungry: no boost until it's fed"}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void act((b) => b.feedPet({ data: { id: pet.id } }), setNote, `${pet.name} happily ate the treats.`)} className="h-10 rounded-full border border-ink px-3 text-sm font-semibold">
          Feed · {money(TREAT_PRICE)}
        </button>
        <button
          type="button"
          disabled={Boolean(pet.playedAt && Date.now() - pet.playedAt < PLAY_MS)}
          onClick={() => void act((b) => b.playPet({ data: { id: pet.id } }), setNote, `You played with ${pet.name}. ${PLAY_LINES[pet.species] ?? "They loved it."}`)}
          className="h-10 rounded-full border border-line px-3 text-sm disabled:text-faint"
        >
          {pet.playedAt && Date.now() - pet.playedAt < PLAY_MS ? `Played · again in ${Math.ceil((pet.playedAt + PLAY_MS - Date.now()) / 3_600_000)}h` : "Play"}
        </button>
        <button type="button" onClick={onEdit} className="h-10 rounded-full border border-line px-3 text-sm">
          Customize
        </button>
        <button type="button" onClick={onAr} className="h-10 rounded-full border border-line px-3 text-sm">
          See in AR
        </button>
        {!pet.active ? (
          <button type="button" onClick={() => void act((b) => b.bringPet({ data: { id: pet.id } }), setNote, `${pet.name} will come along.`)} className="h-10 rounded-full border border-line px-3 text-sm">
            Bring along
          </button>
        ) : null}
        <button type="button" aria-expanded={selling} onClick={() => setSelling((v) => !v)} className="h-10 rounded-full border border-line px-3 text-sm">
          Sell
        </button>
      </div>
      {selling ? (
        <div className="mt-2 flex items-center gap-2">
          <label className="flex h-10 flex-1 items-center gap-1 rounded-lg border border-line px-2 text-sm">
            $<input inputMode="numeric" aria-label={`Price for ${pet.name}`} value={ask} onChange={(e) => setAsk(e.target.value.replace(/\D/g, "").slice(0, 7))} className="w-full bg-transparent outline-none" />
          </label>
          <button type="button" disabled={!Number(ask)} onClick={() => void list()} className="h-10 rounded-lg border border-ink px-3 text-sm font-semibold">
            List for friends
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The bag's Station tab. */
/** Station, in screens: Home (your tent, the room, gifts, storage), Pets, Furniture, Research, Trophies. */
export type StationView_ = "home" | "pets" | "shop" | "research" | "trophies";
const STATION_VIEWS: Screen<StationView_>[] = [
  { id: "home", label: "Home", emoji: "🏕️" },
  { id: "pets", label: "Pets", emoji: "🐾" },
  { id: "shop", label: "Furniture", emoji: "🛋️" },
  { id: "research", label: "Research", emoji: "🔬" },
  { id: "trophies", label: "Trophies", emoji: "🏆" },
];
// (A function: the furniture groups are defined further down.)
const stationSubs = (): Partial<Record<StationView_, { id: string; label: string }[]>> => ({ shop: GROUPS.map((g) => ({ id: g.id, label: g.short })) });
/** Open Station on a screen from elsewhere in the app. */
export const openStation = (view: StationView_, sub?: string) => goToScreen("station", view, sub);

export function StationTab({ onBag, tall = false, only, onlySub, uses, onUse }: { onBag?: (bag: HuntBag) => void; /** Hollow Creek: the room drawn portrait, with tall walls. */ tall?: boolean; /** Hollow Creek: just this screen, no tabs. */ only?: StationView_; onlySub?: string; /** Room pieces you can tap to open something (Hollow Creek). */ uses?: Record<string, string>; onUse?: (id: string) => void } = {}) {
  const den = useDen((s) => s.den);
  const wallet = useWallet((s) => s.wallet);
  const [note, setNote] = useState<string | null>(null);
  const [edit, setEdit] = useState<Pet | null>(null);
  const [ar, setAr] = useState<Pet | null>(null);
  const [petOpen, setPetOpen] = useState<string | null>(null);
  const [chestOpen, setChestOpen] = useState<string | null>(null);
  const screens = useScreens<StationView_>("station", STATION_VIEWS, stationSubs());
  const { pick, pickSub, subs } = screens;
  const view = only ?? screens.view;
  const [onlyPick, setOnlyPick] = useState<string | undefined>(onlySub);
  const sub = only ? (onlyPick ?? subs?.[0]?.id ?? screens.sub) : screens.sub;

  useEffect(() => {
    void loadDen();
    void loadWallet();
  }, []);
  const pets = den?.pets ?? [];
  // A parrot repeats your latest hoax.
  const parrot = pets.some((p) => p.species === "parrot");
  const [hoax, setHoax] = useState<string | null>(null);
  useEffect(() => {
    if (!parrot) return;
    void import("@/lib/bounty")
      .then(({ myLastHoax }) => myLastHoax())
      .then(async (kind) => setHoax(kind ? ((await import("@/lib/cryptids")).creatureById.get(kind)?.name ?? null) : null))
      .catch(() => {});
  }, [parrot]);
  return (
    <>
    {only ? (
      subs?.length ? (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Which kind">
          {subs.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={sub === x.id} onClick={() => setOnlyPick(x.id)} className="journal-tab h-10 px-3 text-[13px] font-semibold">
              {x.label}
            </button>
          ))}
        </div>
      ) : null
    ) : (
      <ScreenTabs label="Station" screens={STATION_VIEWS} view={view} onPick={pick} subs={subs} sub={sub} onSub={pickSub} />
    )}
    <section className="mt-3 grid gap-3">
      {note ? <p className="rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      {/* Hollow Creek (tall): the room comes first, the station's stats after it. */}
      {view === "home" && !tall ? <StationView friendId="" /> : null}
      {view === "pets" ? (
      <>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Your pets</p>
        <p className="text-xs text-muted">One comes along on hunts. Fed, it gives you a boost; a comfortable station makes it stronger.</p>
        <div className="mt-2 grid gap-2">
          {pets.length ? (
            [...pets].sort((a, b) => Number(b.active) - Number(a.active)).map((p) => <PetCard key={p.id} pet={p} comfort={(den?.comfort ?? 0) + (den && petFurnitureOut(den.layout, p.species) ? PET_FURNITURE_COMFORT : 0)} onEdit={() => setEdit(p)} onAr={() => setAr(p)} setNote={setNote} />)
          ) : (
            <p className="rounded-card border border-dashed border-line p-3 text-sm text-muted">No pets yet. Adopt one at the Pet shop.</p>
          )}
        </div>
      </div>
      <PairsCard pets={pets} />
      <p className="rounded-card border border-dashed border-line p-3 text-sm text-muted">
        New pets are at the <b>Pet shop</b> (Bev’s animal rescue). Now and then one turns up on its own: strays hang around places to eat in town, and every so often a Delivery System drops one off.
      </p>
      </>
      ) : null}
      {view === "home" && den?.gifts?.length ? <GiftsCard gifts={den.gifts} setNote={setNote} /> : null}
      {view === "home" && den ? (
        <IsoRoom
          tall={tall}
          uses={uses}
          onUse={onUse}
          squawk={hoax}
          onPeek={async (slot, kind) => {
            try {
              const { snapPeek } = await import("@/lib/pets");
              const r = await snapPeek({ data: { slot, kind, dev: import.meta.env.DEV && Boolean((globalThis as { __peekDev?: boolean }).__peekDev) } });
              setNote(`📸 Got it: a ${r.name} at your window. ${r.fresh ? `First one you've seen here: ${money(r.pay)}.` : `${money(r.pay)} from the Bureau.`}`);
              useDen.getState().set({ ...useDen.getState().den!, peeked: [...new Set([...(useDen.getState().den?.peeked ?? []), r.kind])] });
              void loadWallet();
            } catch (e) {
              setNote(e instanceof Error ? e.message : "Too slow. It's gone.");
            }
          }}
          onPet={(p) => setPetOpen(p.id)}
          onChest={(id) => setChestOpen(id)}
          finish={den.finish}
          finishes={den.finishes}
          onBuyFinish={async (kind, id) => {
            try {
              const { buyFinish } = await import("@/lib/pets");
              useDen.getState().set(await buyFinish({ data: { kind, id } }));
              void import("@/lib/hunt-wallet").then(({ loadWallet }) => loadWallet());
              return null;
            } catch (e) {
              return e instanceof Error ? e.message : "Couldn't buy that.";
            }
          }}
          layout={den.layout}
          station={den.station}
          owned={den.owned.filter((id) => !den.unit.includes(id))}
          pets={pets}
          editable
          onSave={async (layout) => {
            try {
              const { arrangeRoom } = await import("@/lib/pets");
              useDen.getState().set(await arrangeRoom({ data: layout }));
              return null;
            } catch (e) {
              return e instanceof Error ? e.message : "Couldn't save the room.";
            }
          }}
        />
      ) : null}
      {view === "home" && tall ? <StationView friendId="" /> : null}
      {view === "home" && den ? <StorageCard den={den} setNote={setNote} /> : null}
      {view === "shop" ? <FurnitureShop group={sub ?? "furniture"} owned={den?.owned ?? []} cash={wallet?.cash ?? 0} sets={den ? setsOut(den.layout) : []} setNote={setNote} /> : null}
      {view === "research" ? <ResearchTree /> : null}
      {view === "trophies" ? <TrophyCase owned={den?.owned ?? []} feathers={den?.feathers ?? 0} peeked={den?.peeked?.length ?? 0} /> : null}
      {petOpen && den?.pets.find((p) => p.id === petOpen) ? (
        <PetSheet note={note} onClose={() => setPetOpen(null)}>
          {(() => {
            const p = den.pets.find((x) => x.id === petOpen)!;
            return <PetCard pet={p} comfort={den.comfort + (petFurnitureOut(den.layout, p.species) ? PET_FURNITURE_COMFORT : 0)} onEdit={() => setEdit(p)} onAr={() => setAr(p)} setNote={setNote} />;
          })()}
        </PetSheet>
      ) : null}
      {chestOpen ? <ChestSheet name={decorById.get(chestOpen)?.name ?? "Your chest"} onBag={onBag} onClose={() => setChestOpen(null)} /> : null}
      {edit ? <PetEditor pet={edit} onClose={() => setEdit(null)} /> : null}
      {ar ? <PetAr pet={ar} onClose={() => setAr(null)} /> : null}
    </section>
    </>
  );
}

/** A friend's room and pet, for visiting. */
export function FriendDen({ friendId, name }: { friendId: string; name: string }) {
  const [den, setDen] = useState<{ room: Room; layout?: Layout; station?: string; comfort: number; pet: Pet | null; pets?: Pet[] } | null>(null);
  const [ar, setAr] = useState(false);
  useEffect(() => {
    let live = true;
    void import("@/lib/pets")
      .then(({ friendDen }) => friendDen({ data: { friendId } }))
      .then((d) => live && setDen(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [friendId]);
  if (!den) return null;
  return (
    <div className="mt-4 grid gap-3">
      {den.pet ? (
        <div className="flex items-center gap-3 rounded-card bg-white/10 p-3">
          <PetPortrait pet={den.pet} size={80} />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-xl">{den.pet.name}</p>
            <p className="text-xs text-white/70">{name}'s {petLabel(den.pet.species, den.pet.breed).toLowerCase()}</p>
          </div>
          <button type="button" onClick={() => setAr(true)} className="h-10 rounded-full border border-white/40 px-3 text-sm">
            See in AR
          </button>
        </div>
      ) : null}
      {den.layout ? <IsoRoom layout={den.layout} station={den.station ?? "tent"} pets={den.pets ?? (den.pet ? [den.pet] : [])} /> : null}
      {ar && den.pet ? <PetAr pet={den.pet} onClose={() => setAr(false)} /> : null}
    </div>
  );
}

function giftWords(g: Gift) {
  if (g.kind === "ing") return { glyph: g.ing, emoji: "🧺", text: INGREDIENT_NAMES[g.ing] ?? g.ing };
  if (g.kind === "feather") return { glyph: "decor-feather-jar", emoji: "🪶", text: "A feather" };
  return { glyph: `decor-${g.id}`, emoji: decorById.get(g.id)?.emoji ?? "🎁", text: decorById.get(g.id)?.name ?? "Something rare" };
}

/** What your pets left you overnight: tap to pick it all up. */
function GiftsCard({ gifts, setNote }: { gifts: NonNullable<Den["gifts"]>; setNote: (s: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const take = async () => {
    setBusy(true);
    try {
      const { takeGifts } = await import("@/lib/pets");
      const r = await takeGifts();
      const den = await loadDen();
      if (den) useDen.getState().set({ ...den, gifts: [] });
      setNote(r.full ? `Picked up. Your pantry was full, so ${r.full === 1 ? "one ingredient" : `${r.full} ingredients`} went to the pets.` : "Picked up. Ingredients are in your bag, keepsakes are in your room.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't pick those up.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-card border border-[#c9a54a] bg-[#c9a54a]/8 p-3" role="region" aria-label="Gifts from your pets">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Left for you overnight</p>
      <ul className="mt-2 grid gap-1.5">
        {gifts.map((g) => {
          const w = giftWords(g.gift);
          return (
            <li key={`${g.petId}-${g.day}`} className="flex min-w-0 items-center gap-2 text-[14px]">
              <Glyph name={w.glyph} emoji={w.emoji} size={26} />
              <span className="min-w-0 flex-1 truncate">
                <b>{g.pet}</b> brought {g.gift.kind === "keepsake" ? <b>{w.text.toLowerCase()}</b> : w.text.toLowerCase()}
                {g.gift.kind === "keepsake" ? " (rare!)" : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <button type="button" disabled={busy} onClick={take} className="mt-2 h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-bg disabled:opacity-50">
        Pick {gifts.length === 1 ? "it" : "them"} up
      </button>
    </div>
  );
}

const GROUPS: { id: string; short: string; title: string; note?: string; pick: (d: (typeof DECOR)[number]) => boolean }[] = [
  { id: "furniture", short: "Furniture", title: "Furniture and decorations", pick: (d) => !d.how && !d.set && !d.pets && !d.chest && !d.level && !d.only },
  { id: "sets", short: "Sets", title: "Sets", note: "Put every piece of a set out in the room for its bonus.", pick: (d) => Boolean(d.set) && !d.only },
  { id: "pets", short: "For pets", title: "For your pets", note: "Pets use their own furniture, and it makes them a little stronger.", pick: (d) => Boolean(d.pets) && !d.only },
  { id: "luxury", short: "Luxury", title: "Luxury", note: "For the well-off at higher levels. Mostly for show: comfort tops out at 10, so they won't make pets stronger than ordinary furniture can.", pick: (d) => Boolean(d.level) && !d.only },
  { id: "chests", short: "Chests", title: "Chests", note: "Keep what you can't carry. Put one in your room and tap it to open it, at home only.", pick: (d) => Boolean(d.chest) && !d.only },
];

/** Buying furniture: plain pieces, the sets (and whether yours is complete), and pet furniture. */
function FurnitureShop({ group, owned, cash, sets, setNote }: { group: string; owned: string[]; cash: number; sets: SetId[]; setNote: (s: string | null) => void }) {
  return (
    <>
      {GROUPS.filter((g) => g.id === group || (!GROUPS.some((x) => x.id === group) && g.id === "furniture")).map((g) => (
        <div key={g.title} className="rounded-card border border-line bg-surface">
          <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">{g.title}</p>
          {g.note ? <p className="px-3 text-xs text-muted">{g.note}</p> : null}
          {g.title === "Sets"
            ? (Object.keys(SETS) as SetId[]).map((id) => (
                <p key={id} className={"mx-3 mt-2 rounded-lg px-2 py-1.5 text-xs " + (sets.includes(id) ? "bg-[#4caf6e]/15 text-[#4caf6e]" : "bg-elevated text-muted")}>
                  <b>{SETS[id].name}</b>
                  {sets.includes(id) ? " · on: " : ": "}
                  {SETS[id].bonus}
                </p>
              ))
            : null}
          <ul className="mt-1 divide-y divide-line">
            {DECOR.filter(g.pick).map((d) => {
              const mine = owned.includes(d.id);
              return (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
                  <Glyph name={`decor-${d.id}`} emoji={d.emoji} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{d.name}</span>
                    <span className="block text-xs text-muted">
                      {d.set ? `${SETS[d.set].name} · ` : ""}
                      {d.forWho ? `${d.forWho} · ` : ""}
                      {d.chest ? `Holds ${d.chest} · ` : ""}
                      {SLOT_NAMES[d.slot]} · comfort +{d.comfort}
                      {d.level ? <b className="text-[#c9a54a]"> · level {d.level}+</b> : null}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={mine || cash < d.price}
                    onClick={() => void act((b) => b.buyDecor({ data: { id: d.id } }), setNote, `${d.name}: it's yours. (If your home's full, it's at the storage unit.)`)}
                    className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint"
                  >
                    {mine ? "Owned" : money(d.price)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Trophies (earned) and the piece that comes with each station look. */
function TrophyCase({ owned, feathers = 0, peeked = 0 }: { owned: string[]; feathers?: number; peeked?: number }) {
  const earned = DECOR.filter((d) => d.how && d.how !== "fixture");
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Trophies and keepsakes</p>
      <p className="text-xs text-muted">Earned, never bought. They go straight into your room.</p>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {earned.map((d) => {
          const mine = owned.includes(d.id);
          return (
            <li key={d.id} className={"grid justify-items-center gap-1 rounded-lg border p-2 text-center " + (mine ? "border-[#c9a54a]" : "border-dashed border-line")}>
              <span style={mine ? undefined : { filter: "grayscale(1) brightness(0.5)" }}>
                <Glyph name={`decor-${d.id}`} emoji={d.emoji} size={34} />
              </span>
              <span className="text-[12px] leading-tight font-medium">{d.name}</span>
              <span className="text-[12px] leading-tight text-muted">{mine && d.id === "feather-jar" ? `${feathers} feather${feathers === 1 ? "" : "s"}` : mine ? "Earned" : d.how === "station" ? `Comes with the ${STATIONS[d.earn as keyof typeof STATIONS]?.name ?? d.earn}` : d.earn}</span>
            </li>
          );
        })}
      </ul>
      {peeked ? <p className="mt-2 text-xs text-muted">At your window: {peeked} kind{peeked === 1 ? "" : "s"} photographed so far.</p> : null}
    </div>
  );
}

/** A pet's page, opened by tapping it in the room. */
function PetSheet({ note, onClose, children }: { note: string | null; onClose: () => void; children: React.ReactNode }) {
  useBackClose(onClose);
  return createPortal(
    <div role="dialog" aria-label="Your pet" className="journal hollow-paper fixed inset-0 z-[79] flex items-end bg-black/50" onClick={onClose}>
      <div className="max-h-[88dvh] w-full overflow-y-auto rounded-t-[22px] border-t border-line bg-bg px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+20px)]" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden />
        {children}
        {note ? <p className="mt-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      </div>
    </div>,
    document.body,
  );
}

/** How much your home holds, what's waiting at home, and Ridgeway Self-Storage. */
function StorageCard({ den, setNote }: { den: Den; setNote: (s: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const placed = new Set([...den.layout.floor.map((f) => f.id), ...den.layout.wall.map((w) => w.id)]);
  const spare = den.owned.filter((id) => takesRoom(id) && !den.unit.includes(id) && !placed.has(id));
  const go = async (fn: (p: typeof import("@/lib/pets")) => Promise<Den>, done: string) => {
    setBusy(true);
    try {
      useDen.getState().set(await fn(await import("@/lib/pets")));
      void import("@/lib/hunt-wallet").then(({ loadWallet }) => loadWallet());
      setNote(done);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  const full = den.atHome >= den.holds;
  const fee = den.bill.per * den.unit.length;
  const row = (id: string, actions: React.ReactNode) => (
    <li key={id} className="flex min-w-0 items-center gap-2 py-2">
      <Glyph name={`decor-${id}`} emoji={decorById.get(id)?.emoji ?? "📦"} size={30} />
      <span className="min-w-0 flex-1 truncate text-[14px]">{decorById.get(id)?.name}</span>
      {actions}
    </li>
  );
  const sell = (id: string) => (
    <button type="button" disabled={busy} onClick={() => void go((p) => p.sellDecor({ data: { id } }), `Sold the ${decorById.get(id)?.name.toLowerCase()} for $${resaleOf(id)}.`)} className="h-8 shrink-0 rounded-full border border-line px-3 text-xs disabled:opacity-50">
      Sell ${resaleOf(id)}
    </button>
  );
  if (!spare.length && !den.unit.length && !full) return null;
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Storage</p>
        <p className={"text-xs " + (full ? "text-accent" : "text-muted")}>
          Home holds {den.atHome} of {den.holds}
        </p>
      </div>
      {spare.length ? (
        <>
          <p className="mt-1 text-xs text-muted">At home, not out in the room:</p>
          <ul className="divide-y divide-line">
            {spare.map((id) =>
              row(
                id,
                <>
                  <button type="button" disabled={busy} onClick={() => void go((p) => p.toStorage({ data: { id } }), `The ${decorById.get(id)?.name.toLowerCase()} is at Ridgeway Self-Storage.`)} className="h-8 shrink-0 rounded-full border border-line px-3 text-xs disabled:opacity-50">
                    To storage
                  </button>
                  {sell(id)}
                </>,
              ),
            )}
          </ul>
        </>
      ) : null}
      {den.unit.length ? (
        <div className="mt-3 rounded-lg bg-elevated p-2.5">
          <p className="text-[14px] font-medium">Ridgeway Self-Storage</p>
          <p className="text-xs text-muted">
            ${den.bill.per} a piece every two weeks · ${fee} for {den.unit.length} · {den.bill.next ? `next bill ${new Date(den.bill.next).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}` : "billed in two weeks"}
          </p>
          <p className="text-[12px] text-faint italic">Rates indexed to an undisclosed commodity.</p>
          {den.bill.overdue ? (
            <div className="mt-2 rounded-md border border-[#9b2a1e] p-2 text-xs">
              <b className="text-accent">Overdue.</b> Your unit's locked until the bill's paid.
              <button type="button" disabled={busy} onClick={() => void go((p) => p.payStorage(), "Paid. Your unit's open again.")} className="mt-2 h-9 w-full rounded-full bg-accent text-sm font-medium text-accent-ink disabled:opacity-50">
                Pay ${fee}
              </button>
            </div>
          ) : null}
          <ul className="mt-1 divide-y divide-line">
            {den.unit.map((id) =>
              row(
                id,
                <>
                  <button type="button" disabled={busy || full || den.bill.overdue} onClick={() => void go((p) => p.fromStorage({ data: { id } }), `The ${decorById.get(id)?.name.toLowerCase()} is home.`)} className="h-8 shrink-0 rounded-full border border-line px-3 text-xs disabled:opacity-50">
                    Bring home
                  </button>
                  {sell(id)}
                </>,
              ),
            )}
          </ul>
        </div>
      ) : full ? (
        <p className="mt-2 text-xs text-muted">Your home's full. New furniture goes to a storage unit (a small fee every two weeks), or sell something back for half.</p>
      ) : null}
    </div>
  );
}
