/**
 * Group hunts (hunt.ts gatherHere / catchGroup): gather at the hunt spot you're standing at;
 * with a friend there too (inside 20 minutes) a legendary turns up for the group, and each of
 * you photographs your own. Three of you, one of the rarest. A badge: Expedition.
 */
import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { CryptidCamera } from "@/components/cryptid-camera";
import { creatureById, GROUP_MINUTES, type HuntSpot, type Specimen } from "@/lib/cryptids";
import type { Gathering } from "@/lib/hunt";
import { saveHuntPhoto, type HuntPhoto } from "@/lib/hunt-photos";

export function GroupHunt({
  spot,
  tile,
  fix,
  preview,
  county,
  onCaught,
}: {
  spot: HuntSpot;
  tile: string;
  fix: { lat: number; lon: number; accuracy?: number | null };
  preview: boolean;
  county: () => Promise<string>;
  onCaught: (specimen: Specimen, note: string) => void;
}) {
  const [g, setG] = useState<Gathering | null>(null);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const where = { spot: spot[0], tile, lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy ?? null, preview };
  // Who's here: once on arriving, then every 30 seconds after you've gathered.
  useEffect(() => {
    let live = true;
    const look = () =>
      void import("@/lib/hunt")
        .then(({ gatheringNow }) => gatheringNow({ data: { spot: spot[0], preview } }))
        .then((r) => {
          if (!live) return;
          setG(r);
          if (r.here.some((h) => h.me)) setJoined(true);
        })
        .catch(() => {});
    look();
    const t = window.setInterval(() => document.visibilityState !== "hidden" && look(), 30_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [spot, preview]);
  async function gather() {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const { gatherHere } = await import("@/lib/hunt");
      setG(await gatherHere({ data: where }));
      setJoined(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't gather here.");
    } finally {
      setBusy(false);
    }
  }
  async function snap(photo: HuntPhoto): Promise<boolean> {
    try {
      const { catchGroup } = await import("@/lib/hunt");
      const sp = await catchGroup({ data: { ...where, county: await county().catch(() => "") } });
      await saveHuntPhoto(sp.id, photo);
      void import("@/lib/bounty")
        .then(({ filePhoto }) => filePhoto({ data: { id: sp.id, clear: photo.clear, ...(photo.shot ?? {}) } }))
        .catch(() => {});
      setG((cur) => (cur ? { ...cur, caught: true } : cur));
      onCaught(sp, `A group catch with ${sp.members.join(", ")}: everyone gets their own. Expedition badge.`);
      setCamera(false);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "It got away.");
      setCamera(false);
      return false;
    }
  }
  // Real map spots only (not the test app's practice trail).
  if (!/^\d+\/\d+$/.test(tile)) return null;
  const others = (g?.here ?? []).filter((h) => !h.me);
  const creature = g?.creature ? creatureById.get(g.creature) : undefined;
  return (
    <div className="mt-3 rounded-xl border border-dashed border-line p-2">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-elevated">
          <Users className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium">{creature && !g?.caught ? `Something big is here for the group` : "Group hunt"}</p>
          <p className="text-xs text-muted">
            {!joined
              ? others.length
                ? `${others.map((o) => o.name).join(", ")} ${others.length === 1 ? "is" : "are"} gathered here. Join them.`
                : `Gather here with friends: two of you inside ${GROUP_MINUTES} minutes might draw out a legendary.`
              : others.length
                ? g?.quiet === "rested"
                  ? `With ${others.map((o) => o.name).join(", ")}. You've had your legendary with friends today: another tomorrow.`
                  : g?.quiet === "nothing"
                    ? `With ${others.map((o) => o.name).join(", ")}. Nothing big turned up here this time. Try another spot, or come back next window.${others.length < 2 ? " A third friend gives it another chance." : ""}`
                    : `With ${others.map((o) => o.name).join(", ")}.${others.length < 2 ? " A third friend might draw out a rarer one." : ""}`
                : "You're gathered. Waiting for a friend to get here…"}
          </p>
        </div>
        {!joined ? (
          <button type="button" disabled={busy} onClick={() => void gather()} className="h-11 shrink-0 rounded-full border border-ink px-4 text-sm font-semibold disabled:opacity-50">
            Gather
          </button>
        ) : creature && !g?.caught ? (
          <button type="button" onClick={() => setCamera(true)} className="h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink">
            Camera
          </button>
        ) : g?.caught ? (
          <span className="text-xs font-semibold text-accent">Caught</span>
        ) : null}
      </div>
      {err ? <p className="mt-1 text-xs text-accent">{err}</p> : null}
      {camera && creature ? <CryptidCamera creature={creature} seed={`${spot[0]}|group`} onSnap={snap} onFled={() => (setCamera(false), setErr("It slipped away. It's still around: try again."))} onClose={() => setCamera(false)} /> : null}
    </div>
  );
}
