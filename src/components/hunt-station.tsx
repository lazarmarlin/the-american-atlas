/**
 * The Station tab (in your bag): your field station, its room (furniture and decorations, which
 * make your pet's boost stronger), and your pets: adopt, name, dress, feed, bring one along, and
 * see it in the app or in AR. Friends see your room and pet when they visit.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { StationView } from "@/components/hunt-money";
import { PetAr } from "@/components/pet-ar";
import { loadDen, useDen } from "@/lib/hunt-den";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { money } from "@/lib/photo-market";
import type { Den } from "@/lib/pets";
import {
  ACCESSORIES,
  COATS,
  comfortX,
  DECOR,
  decorById,
  FED_MS,
  PETS,
  SLOTS,
  SPECIES,
  TREAT_PRICE,
  coatFilter,
  petStrength,
  styleItem,
  wearing,
  petLevel,
  petXpFor,
  PET_MAX_LEVEL,
  BREEDS,
  breedOf,
  petGlyph,
  petLabel,
  type DecorSlot,
  type Pet,
  type Room,
} from "@/lib/station";

const SLOT_NAMES: Record<DecorSlot, string> = { wall: "On the wall", floor: "On the floor", desk: "On the desk" };

/** A pet's picture: its glyph (or emoji) in its coat, with its accessory. */
export function PetPortrait({ pet, size }: { pet: Pick<Pet, "species" | "coat" | "accessory"> & { breed?: string | null }; size: number }) {
  const kind = PETS[pet.species];
  const breed = breedOf(pet.species, pet.breed);
  const acc = ACCESSORIES.find((a) => a.id === pet.accessory);
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <span style={{ filter: coatFilter(pet.coat) }} className="inline-grid place-items-center">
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

/** The room: three rows of slots, a picker for each, and the comfort it adds up to. */
function RoomView({ room, owned, comfort, editable, setNote }: { room: Room; owned: string[]; comfort: number; editable: boolean; setNote: (s: string | null) => void }) {
  const [pick, setPick] = useState<{ slot: DecorSlot; index: number } | null>(null);
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">The room</p>
        <p className="text-xs text-muted">
          Comfort {comfort} · pet boost ×{comfortX(comfort).toFixed(2)}
        </p>
      </div>
      {(Object.keys(SLOTS) as DecorSlot[]).map((slot) => (
        <div key={slot} className="mt-2">
          <p className="text-[11px] text-faint">{SLOT_NAMES[slot]}</p>
          <div className="mt-1 flex gap-2">
            {room[slot].map((id, i) => {
              const d = id ? decorById.get(id) : null;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!editable}
                  aria-label={d ? `${d.name} (${SLOT_NAMES[slot].toLowerCase()})` : `Empty spot ${SLOT_NAMES[slot].toLowerCase()}`}
                  onClick={() => setPick({ slot, index: i })}
                  className={"grid h-20 flex-1 place-items-center rounded-lg border text-center " + (d ? "border-line bg-elevated" : "border-dashed border-line")}
                >
                  {d ? (
                    <span className="grid justify-items-center gap-0.5">
                      <Glyph name={`decor-${d.id}`} emoji={d.emoji} size={40} />
                      <span className="max-w-[9rem] truncate text-[11px]">{d.name}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-faint">{editable ? "Empty · tap" : "Empty"}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {pick ? (
        <div className="mt-3 rounded-lg border border-line p-2">
          <p className="text-sm">{SLOT_NAMES[pick.slot]}:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => (void act((b) => b.placeDecor({ data: { ...pick, id: null } }), setNote), setPick(null))} className="rounded-full border border-line px-3 py-1.5 text-sm">
              Empty
            </button>
            {DECOR.filter((d) => d.slot === pick.slot && owned.includes(d.id)).map((d) => (
              <button key={d.id} type="button" onClick={() => (void act((b) => b.placeDecor({ data: { ...pick, id: d.id } }), setNote), setPick(null))} className="rounded-full border border-line px-3 py-1.5 text-sm">
                {d.emoji} {d.name}
              </button>
            ))}
          </div>
          {!DECOR.some((d) => d.slot === pick.slot && owned.includes(d.id)) ? <p className="mt-2 text-xs text-muted">Nothing for here yet: see the furniture below.</p> : null}
        </div>
      ) : null}
    </div>
  );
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
    <div role="dialog" aria-label={`Customize ${pet.name}`} className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-bg">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 font-serif text-2xl">Customize</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
          <X className="size-5" />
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
              <span className="text-[11px] text-muted">{tag("coat", c.id, c.price)}</span>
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
        <p className="mt-3 text-xs text-muted">Coats and accessories are bought, sold and traded on the market (Money tab).</p>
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
      setNote(`${pet.name} is up for sale on the friends market at ${money(Number(ask))}. Their coat and accessory stay with you.`);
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
          <p className="text-xs text-muted">Level {lv} · up for sale on the friends market</p>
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
          <p className="mt-1 text-sm">{kind.boost}</p>
          <p className={"mt-1 text-xs " + (s ? "text-accent" : "text-muted")}>{s ? `Fed: boost on ×${s.toFixed(2)} for ${hungryIn} more ${hungryIn === 1 ? "hour" : "hours"}` : "Hungry: no boost until it's fed"}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void act((b) => b.feedPet({ data: { id: pet.id } }), setNote, `${pet.name} happily ate the treats.`)} className="h-10 rounded-full border border-ink px-3 text-sm font-semibold">
          Feed · {money(TREAT_PRICE)}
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
export function StationTab() {
  const den = useDen((s) => s.den);
  const wallet = useWallet((s) => s.wallet);
  const [note, setNote] = useState<string | null>(null);
  const [edit, setEdit] = useState<Pet | null>(null);
  const [ar, setAr] = useState<Pet | null>(null);
  const [adoptName, setAdoptName] = useState("");
  const [breedPick, setBreedPick] = useState<Record<string, string>>({});
  useEffect(() => {
    void loadDen();
    void loadWallet();
  }, []);
  const pets = den?.pets ?? [];
  return (
    <section className="mt-4 grid gap-3">
      <StationView friendId="" />
      {note ? <p className="rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Your pets</p>
        <p className="text-xs text-muted">One comes along on hunts. Fed, it gives you a boost; a comfortable station makes it stronger.</p>
        <div className="mt-2 grid gap-2">
          {pets.length ? (
            [...pets].sort((a, b) => Number(b.active) - Number(a.active)).map((p) => <PetCard key={p.id} pet={p} comfort={den?.comfort ?? 0} onEdit={() => setEdit(p)} onAr={() => setAr(p)} setNote={setNote} />)
          ) : (
            <p className="rounded-card border border-dashed border-line p-3 text-sm text-muted">No pets yet. Adopt one below.</p>
          )}
        </div>
      </div>
      <div className="rounded-card border border-line bg-surface">
        <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Adopt</p>
        <label className="mx-3 mt-2 flex h-10 items-center gap-2 rounded-lg border border-line px-2 text-sm">
          <span className="text-muted">Name:</span>
          <input value={adoptName} onChange={(e) => setAdoptName(e.target.value.slice(0, 24))} placeholder="(you can change it)" className="min-w-0 flex-1 bg-transparent outline-none" aria-label="New pet's name" />
        </label>
        <ul className="mt-1 divide-y divide-line">
          {SPECIES.map((sp) => {
            const breeds = BREEDS[sp];
            const breed = breeds ? (breeds.find((b) => b.id === breedPick[sp]) ?? breeds[0]!) : null;
            const price = breed?.price ?? PETS[sp].price;
            return (
              <li key={sp} className="px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <PetPortrait pet={{ species: sp, breed: breed?.id, coat: "natural", accessory: "none" }} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{breed ? `${breed.name}` : PETS[sp].name}</span>
                    <span className="block text-xs text-muted">{PETS[sp].boost}</span>
                  </span>
                  <button
                    type="button"
                    disabled={(wallet?.cash ?? 0) < price}
                    onClick={() => void act((b) => b.adoptPet({ data: { species: sp, breed: breed?.id, name: adoptName } }), setNote, `Welcome home, ${adoptName || breed?.name || PETS[sp].name}!`).then(() => setAdoptName(""))}
                    className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint"
                  >
                    {money(price)}
                  </button>
                </div>
                {breeds ? (
                  <div className="mt-2 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                    {breeds.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={breed?.id === b.id}
                        onClick={() => setBreedPick((cur) => ({ ...cur, [sp]: b.id }))}
                        className={"shrink-0 rounded-full border px-2.5 py-1 text-xs " + (breed?.id === b.id ? "border-accent" : "border-line")}
                      >
                        {b.name} · {money(b.price)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      {den ? <RoomView room={den.room} owned={den.owned} comfort={den.comfort} editable setNote={setNote} /> : null}
      <div className="rounded-card border border-line bg-surface">
        <p className="px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Furniture and decorations</p>
        <ul className="mt-1 divide-y divide-line">
          {DECOR.map((d) => {
            const owned = den?.owned.includes(d.id) ?? false;
            return (
              <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
                <Glyph name={`decor-${d.id}`} emoji={d.emoji} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{d.name}</span>
                  <span className="block text-xs text-muted">
                    {SLOT_NAMES[d.slot]} · comfort +{d.comfort}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={owned || (wallet?.cash ?? 0) < d.price}
                  onClick={() => void act((b) => b.buyDecor({ data: { id: d.id } }), setNote, `${d.name}: it's in your station.`)}
                  className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint"
                >
                  {owned ? "Owned" : money(d.price)}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {edit ? <PetEditor pet={edit} onClose={() => setEdit(null)} /> : null}
      {ar ? <PetAr pet={ar} onClose={() => setAr(null)} /> : null}
    </section>
  );
}

/** A friend's room and pet, for visiting. */
export function FriendDen({ friendId, name }: { friendId: string; name: string }) {
  const [den, setDen] = useState<{ room: Room; comfort: number; pet: Pet | null } | null>(null);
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
      <RoomView room={den.room} owned={[]} comfort={den.comfort} editable={false} setNote={() => {}} />
      {ar && den.pet ? <PetAr pet={den.pet} onClose={() => setAr(false)} /> : null}
    </div>
  );
}
