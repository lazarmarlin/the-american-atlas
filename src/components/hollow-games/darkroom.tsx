/**
 * The darkroom at your station (claude/long-road-outdoors.md, "Developing at home"): the photos from
 * your outings, still undeveloped, a tray each. Develop one and watch it come up out of the white,
 * then sell it the normal way. The reason to open the app at home, so it should feel good.
 */
import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { GameFrame } from "@/components/hollow-games/frame";
import { creatureById, type Specimen } from "@/lib/cryptids";
import { getHuntPhoto, saveHuntPhoto, type HuntPhoto } from "@/lib/hunt-photos";
import { DevelopBench, type DevelopMode } from "@/components/hollow-games/develop-bench";
import * as sfx from "@/lib/sfx";
import { carriedSet, developedSet, markCarried, markDeveloped } from "@/lib/developed";

const developed = developedSet;

/** A roll: a catch's photo, or a trail cam shot you kept (its film comes here too). */
type Roll = { sp: Pick<Specimen, "id" | "kind" | "spotName" | "state">; photo: HuntPhoto };

export function Darkroom({ onBack, onDesk }: { onBack: () => void; /** The photo desk at the Bureau, where photos are sold. */ onDesk: () => void }) {
  const [rolls, setRolls] = useState<Roll[] | null>(null);
  const [open, setOpen] = useState<Roll | null>(null);
  const [up, setUp] = useState(false);
  /** Opened undeveloped: it comes up out of the white. */
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    let dead = false;
    void (async () => {
      const { mySpecimens } = await import("@/lib/hunt");
      const mine = await mySpecimens({ data: {} }).catch(() => [] as Specimen[]);
      const out: Roll[] = [];
      for (const sp of mine.slice(0, 60)) {
        const photo = await getHuntPhoto(sp.id);
        if (photo && !photo.sold && !photo.bought) out.push({ sp, photo });
      }
      // Trail cam shots you kept for the photo desk: developed here first, like any film.
      const { myCollection } = await import("@/lib/bounty");
      const owned = await myCollection().catch(() => []);
      for (const o of owned) {
        if (!o.specimenId.startsWith("tc-") || o.grade != null || o.listed) continue;
        const photo = await getHuntPhoto(o.specimenId);
        if (photo?.url && !photo.sold) out.push({ sp: { id: o.specimenId, kind: o.kind, spotName: "Trail cam", state: "" }, photo });
      }
      // Developed and carried down to the photo desk: they're at the Bureau now.
      const carried = carriedSet();
      if (!dead) setRolls(out.filter((r) => !carried.has(r.sp.id)));
    })();
    return () => {
      dead = true;
    };
  }, []);
  const done = developed();
  const [result, setResult] = useState<string | null>(null);
  const develop = (r: Roll) => {
    setOpen(r);
    setResult(null);
    setUp(done.has(r.sp.id));
    setFresh(false);
  };
  const developed_ = async (mode: DevelopMode, score: number) => {
    if (!open) return;
    setFresh(true);
    sfx.shutter();
    let line = "";
    try {
      const { developPhoto } = await import("@/lib/bounty");
      const r = await developPhoto({ data: { id: open.sp.id, mode, score } });
      if (r.saved) {
        const photo = { ...open.photo, clear: true };
        await saveHuntPhoto(open.sp.id, photo);
        setOpen({ ...open, photo });
        line = "Saved, just: it came out clear. Not pretty, but clear.";
      } else line = mode === "quick" ? "Developed." : r.added ? `A good develop: a little better than it was shot.` : "It came out as it was shot.";
    } catch (e) {
      const why = e instanceof Error ? e.message : "";
      // The server's own reasons are final (it's been developed, graded, listed or sold, or isn't yours);
      // anything else is the connection, and it can be tried again.
      const final = /Already developed|Too late to develop|isn't yours|Unknown (catch|photo|creature)/.exec(why);
      if (!final) {
        setFresh(false);
        return setResult("The darkroom’s light came on: no connection. Try again.");
      }
      if (!/Already/.test(why)) {
        markDeveloped(open.sp.id);
        setFresh(false);
        return setResult(/Too late/.test(why) ? "Too late to develop that one: it’s been graded, listed or sold." : why);
      }
      line = "Already developed.";
    }
    window.setTimeout(() => {
      markDeveloped(open.sp.id);
      setUp(true);
      setResult(line);
    }, 3200);
  };
  const name = (sp: Roll["sp"]) => creatureById.get(sp.kind)?.name ?? "Something";
  /**
   * Down to the photo desk with prints: the one in your hands, or (from the rolls) every developed
   * one. They leave the darkroom, so walking back you find only what's still to develop.
   */
  const toDesk = (ids: string[]) => {
    markCarried(ids);
    setRolls((cur) => cur?.filter((r) => !ids.includes(r.sp.id)) ?? cur);
    setOpen(null);
    onDesk();
  };
  return (
    <GameFrame title="The darkroom" sub="Your photos from outside, developed here" keeper={{ who: "The darkroom", says: "Red light on. Pick a roll, and give it a minute in the tray.", mark: "D", tint: "#7a1f1a" }} onBack={onBack}>
      <main className="mx-2.5 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto rounded-lg p-3 pb-6 [scrollbar-width:none]" style={{ background: "#2a1412", boxShadow: "inset 0 0 0 3px #4a1f1a" }}>
        {open ? (
          <section aria-label="In the tray" className="dev-bench grid gap-3">
            {!up && !fresh ? (
              <DevelopBench url={open.photo.url} blurry={!open.photo.clear} onDeveloped={(m, s) => void developed_(m, s)} />
            ) : (
            <div className="relative overflow-hidden rounded-md p-3" style={{ background: "#5a5040", boxShadow: "inset 0 0 0 4px #3a3328" }}>
              <div className="relative overflow-hidden" style={{ background: "#f4efe4", padding: 10 }}>
                <img src={open.photo.url} alt={`${name(open.sp)} at ${open.sp.spotName}`} className="mx-auto block max-h-[52dvh] w-auto max-w-full" style={fresh ? { animation: "develop 3.2s ease-in forwards" } : undefined} />
              </div>
            </div>
            )}
            {result ? (
              <p role="status" className="text-center text-[14px] text-[#f1d9c9]">
                {result}
              </p>
            ) : null}
            {up || fresh ? <p className="text-center font-serif text-[18px] text-[#f1d9c9]">{up ? `${name(open.sp)}, ${open.sp.spotName}` : "Developing…"}</p> : null}
            {up ? (
              <button type="button" onClick={() => toDesk([open.sp.id])} className="h-12 rounded-full text-[15px] font-semibold" style={{ background: "#f1d9c9", color: "#2a1412" }}>
                Take it to the photo desk
              </button>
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
                  <span className="truncate text-[12px]" style={{ color: "#c9a99a" }}>
                    {r.sp.spotName}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      {open ? null : (
        // Down the road: where developed photos are sold, graded and listed.
        <button type="button" onClick={() => toDesk((rolls ?? []).filter((r) => done.has(r.sp.id)).map((r) => r.sp.id))} className="mx-2.5 mt-2 flex min-h-14 items-center gap-3 rounded-lg px-3.5 py-2 text-left" style={{ background: "#f1d9c9", color: "#2a1412" }}>
          <span className="min-w-0 flex-1">
            <span className="block font-serif text-[17px] leading-tight font-semibold">The photo desk</span>
            <span className="block text-[12.5px] opacity-75">At the Bureau: sell, grade and list your photos</span>
          </span>
          <MapPin className="size-5 shrink-0" aria-hidden />
        </button>
      )}
    </GameFrame>
  );
}
