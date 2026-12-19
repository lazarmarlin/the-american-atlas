/**
 * Bev's kennels: a wall of kennel doors, one for each kind of animal looking for a home. Tap a door and
 * Bev brings them out: what they help with on a hunt, the breeds for a dog or a cat, a name, and the fee.
 */
import { useEffect, useState } from "react";
import { PetPortrait } from "@/components/hunt-station";
import { BREED_PERK, BREEDS, PETS, petShopPrice, SPECIES, type Species } from "@/lib/station";
import { marketDay, money } from "@/lib/photo-market";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { loadDen, useDen } from "@/lib/hunt-den";
import { CARD, GameFrame, GOLD, INK, MUTED, Toast } from "@/components/hollow-games/frame";
import * as sfx from "@/lib/sfx";

export function Kennels({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const pets = useDen((s) => s.den?.pets.length ?? null);
  const day = marketDay();
  const [at, setAt] = useState<Species>("hound");
  const [breeds, setBreeds] = useState<Partial<Record<Species, string>>>({});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => void loadDen(), []);
  const kind = PETS[at];
  const list = BREEDS[at];
  const breed = list ? (list.find((b) => b.id === breeds[at]) ?? list[0]!) : null;
  const price = petShopPrice(at, breed?.id, day);
  const label = breed?.name ?? kind.name;
  const full = pets != null && pets >= 6;
  const adopt = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { adoptPet } = await import("@/lib/pets");
      const den = await adoptPet({ data: { species: at, breed: breed?.id ?? null, name } });
      useDen.getState().set(den);
      void loadWallet();
      sfx.cash();
      setToast(`Welcome home, ${name || label}! They're at your station.`);
      setName("");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
      window.setTimeout(() => setToast(null), 2800);
    }
  };
  return (
    <GameFrame
      title="The kennels"
      sub={`Bev's animal rescue${pets != null ? ` · room for ${Math.max(0, 6 - pets)} more at your station` : ""}`}
      keeper={{ who: "Bev Calloway", says: "They all came in this month. Tap a door and I'll bring them out so you can meet properly.", mark: "B", tint: "#5a3a22" }}
      onBack={onBack}
    >
      <main className="mx-2.5 grid min-h-0 flex-1 grid-cols-3 content-start gap-2 overflow-y-auto rounded-lg p-2 [scrollbar-width:none]" style={{ background: "#6b4a2a", backgroundImage: "repeating-linear-gradient(90deg, rgba(0,0,0,.08) 0 2px, transparent 2px 38px)", boxShadow: "inset 0 0 0 3px #4a3018" }}>
        {SPECIES.map((sp) => {
          const on = sp === at;
          const b = BREEDS[sp]?.find((x) => x.id === breeds[sp]) ?? BREEDS[sp]?.[0] ?? null;
          return (
            <button key={sp} type="button" onClick={() => setAt(sp)} aria-pressed={on} aria-label={`${PETS[sp].name}, ${money(petShopPrice(sp, b?.id, day))}`} className="overflow-hidden rounded-[5px] text-center" style={{ background: "#4a3018", outline: on ? `3px solid ${GOLD}` : undefined, outlineOffset: 1 }}>
              <span className="relative grid h-[92px] place-items-end justify-center overflow-hidden rounded-t" style={{ background: "#2a2016" }}>
                <span className="mb-[-4px]">
                  <PetPortrait pet={{ species: sp, breed: b?.id, coat: "natural", accessory: "none" }} size={78} />
                </span>
                <span aria-hidden className="absolute inset-0" style={{ backgroundImage: on ? "none" : "repeating-linear-gradient(90deg, rgba(200,190,160,.5) 0 2px, transparent 2px 12px), repeating-linear-gradient(0deg, rgba(200,190,160,.5) 0 2px, transparent 2px 12px)" }} />
              </span>
              <span className="block border-t-2 px-0.5 pt-0.5 pb-1" style={{ background: "#d9c49a", borderColor: "#4a3018" }}>
                <span className="block truncate font-serif text-[14px] leading-tight font-semibold" style={{ color: "#2a2016" }}>
                  {PETS[sp].name}
                </span>
                <span className="block text-[10.5px]" style={{ color: "#5a4128" }}>
                  {money(petShopPrice(sp, b?.id, day))}
                </span>
              </span>
            </button>
          );
        })}
      </main>
      <div className="mx-2.5 mt-2 shrink-0 rounded-md p-3" style={{ background: CARD, boxShadow: "0 2px 6px rgba(0,0,0,.2)" }}>
        <div className="flex items-center gap-3">
          <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border-[3px]" style={{ borderColor: INK, background: "#efe7d4" }}>
            <PetPortrait pet={{ species: at, breed: breed?.id, coat: "natural", accessory: "none" }} size={58} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-[19px] leading-tight font-semibold">{label}</p>
            <p className="text-[12.5px] leading-snug">{kind.boost}</p>
            {breed && BREED_PERK[breed.id] ? (
              <p className="mt-0.5 text-[11.5px]" style={{ color: "#3f5a3c" }}>
                {breed.name}: {BREED_PERK[breed.id]!.perk}
              </p>
            ) : null}
          </div>
        </div>
        {list ? (
          <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            {list.map((b) => (
              <button key={b.id} type="button" aria-pressed={breed?.id === b.id} onClick={() => setBreeds((cur) => ({ ...cur, [at]: b.id }))} className="h-8 shrink-0 rounded-full border-[1.5px] px-3 text-[12px] font-semibold" style={{ borderColor: INK, background: breed?.id === b.id ? INK : "transparent", color: breed?.id === b.id ? CARD : INK }}>
                {b.name} · {money(petShopPrice(at, b.id, day))}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mt-2 flex items-center gap-2">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5 text-[14px]" style={{ borderColor: "#cdbf98" }}>
            <span style={{ color: MUTED }}>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} placeholder="(you can change it)" aria-label="Their name" className="font-hand min-w-0 flex-1 bg-transparent text-[20px] outline-none" style={{ color: "#1f2a44" }} />
          </label>
          <button type="button" disabled={busy || full || !wallet || wallet.cash < price} onClick={() => void adopt()} className="h-11 shrink-0 rounded-lg px-3.5 text-[13px] leading-tight font-semibold disabled:opacity-50" style={{ background: INK, color: CARD }}>
            {full ? "Station's full" : `Adopt · ${money(price)}`}
          </button>
        </div>
      </div>
      <Toast text={toast} />
    </GameFrame>
  );
}
