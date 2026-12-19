/**
 * The darkroom at your station (claude/long-road-outdoors.md, "Developing at home"): the photos from
 * your outings, still undeveloped, a tray each. Develop one and watch it come up out of the white,
 * then sell it the normal way. The reason to open the app at home, so it should feel good.
 */
import { useEffect, useState } from "react";
import { GameFrame } from "@/components/hollow-games/frame";
import { SellPhoto } from "@/components/hunt-money";
import { creatureById, type Specimen } from "@/lib/cryptids";
import { getHuntPhoto, type HuntPhoto } from "@/lib/hunt-photos";
import { useWallet } from "@/lib/hunt-wallet";
import * as sfx from "@/lib/sfx";

const KEY = "hunt-developed";
const developed = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
};
const markDeveloped = (id: string) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([...developed(), id].slice(-300)));
  } catch {
    // Fine: it can be developed again.
  }
};

type Roll = { sp: Specimen; photo: HuntPhoto };

export function Darkroom({ onBack }: { onBack: () => void }) {
  const [rolls, setRolls] = useState<Roll[] | null>(null);
  const [open, setOpen] = useState<Roll | null>(null);
  const [up, setUp] = useState(false);
  /** Opened undeveloped: it comes up out of the white. */
  const [fresh, setFresh] = useState(false);
  const where = useWallet((s) => s.where);
  useEffect(() => {
    let dead = false;
    void (async () => {
      const { mySpecimens } = await import("@/lib/hunt");
      const mine = await mySpecimens({ data: {} }).catch(() => [] as Specimen[]);
      const done = developed();
      const out: Roll[] = [];
      for (const sp of mine.slice(0, 60)) {
        const photo = await getHuntPhoto(sp.id);
        if (photo && !photo.sold && !photo.bought) out.push({ sp, photo });
      }
      if (!dead) setRolls(out);
    })();
    return () => {
      dead = true;
    };
  }, []);
  const done = developed();
  const develop = (r: Roll) => {
    setOpen(r);
    setUp(done.has(r.sp.id));
    setFresh(!done.has(r.sp.id));
    if (!done.has(r.sp.id)) {
      sfx.shutter();
      window.setTimeout(() => {
        setUp(true);
        markDeveloped(r.sp.id);
      }, 3200);
    }
  };
  const name = (sp: Specimen) => creatureById.get(sp.kind)?.name ?? "Something";
  return (
    <GameFrame title="The darkroom" sub="Your photos from outside, developed here" keeper={{ who: "The darkroom", says: "Red light on. Pick a roll, and give it a minute in the tray.", mark: "D", tint: "#7a1f1a" }} onBack={onBack}>
      <main className="mx-2.5 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto rounded-lg p-3 pb-6 [scrollbar-width:none]" style={{ background: "#2a1412", boxShadow: "inset 0 0 0 3px #4a1f1a" }}>
        {open ? (
          <section aria-label="In the tray" className="grid gap-3">
            <div className="relative overflow-hidden rounded-md p-3" style={{ background: "#5a5040", boxShadow: "inset 0 0 0 4px #3a3328" }}>
              <div className="relative overflow-hidden" style={{ background: "#f4efe4", padding: 10 }}>
                <img src={open.photo.url} alt={`${name(open.sp)} at ${open.sp.spotName}`} className="block w-full" style={fresh ? { animation: "develop 3.2s ease-in forwards" } : undefined} />
              </div>
            </div>
            <p className="text-center font-serif text-[18px] text-[#f1d9c9]">{up ? `${name(open.sp)}, ${open.sp.spotName}` : "Developing…"}</p>
            {up ? (
              <div className="text-white">
                <SellPhoto specimenId={open.sp.id} clear={open.photo.clear} state={where.state || open.sp.state} paper={where.paper} />
              </div>
            ) : null}
            <button type="button" onClick={() => setOpen(null)} className="h-11 rounded-full border text-[14px] font-semibold text-[#f1d9c9]" style={{ borderColor: "#f1d9c955" }}>
              Back to the rolls
            </button>
          </section>
        ) : rolls === null ? (
          <p className="text-center text-[14px] text-[#f1d9c9]">Finding your film…</p>
        ) : !rolls.length ? (
          <p className="text-center text-[14px] text-[#f1d9c9]">No film to develop. Get out there and shoot some.</p>
        ) : (
          <ul aria-label="Your rolls" className="grid grid-cols-2 gap-2.5">
            {rolls.map((r) => (
              <li key={r.sp.id}>
                <button type="button" onClick={() => develop(r)} className="grid w-full gap-1 rounded-md p-2 text-left" style={{ background: "#3a1c18", color: "#f1d9c9" }}>
                  <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-sm" style={{ background: done.has(r.sp.id) ? "#f4efe4" : "#120808" }}>
                    {done.has(r.sp.id) ? <img src={r.photo.url} alt="" className="size-full object-cover" /> : <span className="font-hand text-[22px] opacity-70">undeveloped</span>}
                  </span>
                  <span className="truncate text-[13px] font-semibold">{done.has(r.sp.id) ? name(r.sp) : "A roll of film"}</span>
                  <span className="truncate text-[11.5px]" style={{ color: "#c9a99a" }}>
                    {r.sp.spotName}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </GameFrame>
  );
}
