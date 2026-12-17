/**
 * Group hunts (hunt.ts gatherHere / groupShot / catchGroup): gather at the hunt spot you're
 * standing at; with a friend there too (inside 20 minutes) a legendary may turn up for the group.
 * It's a team photo: the first shot starts a minute, everyone gathered has to get theirs in, and
 * the best one is everyone's. Three of you, one of the rarest. A badge: Expedition.
 */
import { useEffect, useRef, useState } from "react";
import { Users } from "lucide-react";
import { CryptidCamera } from "@/components/cryptid-camera";
import { creatureById, GROUP_MINUTES, TEAM_SHOT_MS, type HuntSpot, type Specimen } from "@/lib/cryptids";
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
  // The team shot's minute ticking: look every 2 seconds (else every 30) and redraw the countdown.
  const [now, setNow] = useState(() => Date.now());
  const running = Boolean(g?.team && !g.team.done && !g.caught && now < g.team.endsAt);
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
    const t = window.setInterval(() => document.visibilityState !== "hidden" && look(), running ? 2_000 : 30_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [spot, preview, running]);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [running]);
  // Waiting for the next window (or today's legendary to wear off): the countdown, by the minute.
  const nextAt = g?.quiet ? g.nextAt : undefined;
  useEffect(() => {
    if (!nextAt) return;
    setNow(Date.now());
    const t = window.setInterval(() => {
      setNow(Date.now());
      // Time's up: see what's here now.
      if (Date.now() >= nextAt)
        void import("@/lib/hunt")
          .then(({ gatheringNow }) => gatheringNow({ data: { spot: spot[0], preview } }))
          .then(setG)
          .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(t);
  }, [nextAt, spot, preview]);
  const again = nextAt ? untilText(nextAt - now) : null;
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
  /** Your shot goes in (the first one starts everyone's minute). */
  async function snap(photo: HuntPhoto): Promise<boolean> {
    try {
      const { groupShot } = await import("@/lib/hunt");
      const r = await groupShot({ data: { ...where, photo: photo.url, clear: photo.clear, odds: photo.odds, ...(photo.shot ?? {}) } });
      setG(r);
      setNow(Date.now());
      setCamera(false);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "It got away.");
      setCamera(false);
      return false;
    }
  }
  // Everyone's shot in: take the catch, with the group's best photo.
  const claiming = useRef(false);
  useEffect(() => {
    if (!g?.team?.done || g.caught || !joined || claiming.current) return;
    claiming.current = true;
    void (async () => {
      try {
        const { catchGroup } = await import("@/lib/hunt");
        const sp = await catchGroup({ data: { ...where, county: await county().catch(() => "") } });
        if (sp.photo) {
          const { url, clear, odds, at, shot } = sp.photo;
          await saveHuntPhoto(sp.id, { url, clear, odds, at, shot: { clarity: shot.clarity ?? 1, framing: shot.framing ?? 0.5, lens: shot.lens, tripod: shot.tripod } });
          void import("@/lib/bounty")
            .then(({ filePhoto }) => filePhoto({ data: { id: sp.id, clear, ...shot } }))
            .catch(() => {});
        }
        setG((cur) => (cur ? { ...cur, caught: true } : cur));
        const best = sp.photo ? `${sp.photo.by}'s shot was the best${sp.photo.clear ? "" : " (a little blurry)"}, and it's everyone's.` : "";
        onCaught(sp, `A team shot with ${sp.members.join(", ")}. ${best || "Everyone got one."} Expedition badge.`);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "It got away.");
      } finally {
        claiming.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g?.team?.done, g?.caught, joined]);
  // Real map spots only (not the test app's practice trail).
  if (!/^\d+\/\d+$/.test(tile)) return null;
  const others = (g?.here ?? []).filter((h) => !h.me);
  const creature = g?.creature ? creatureById.get(g.creature) : undefined;
  const team = g?.team;
  const iShot = Boolean(team?.members.some((m) => m.me && m.shot));
  const waitingOn = (team?.members ?? []).filter((m) => !m.shot && !m.me).map((m) => m.name);
  const left = team ? Math.max(0, Math.ceil((team.endsAt - now) / 1000)) : 0;
  const ticking = team && !team.done && left > 0;
  const status = !joined
    ? others.length
      ? `${others.map((o) => o.name).join(", ")} ${others.length === 1 ? "is" : "are"} gathered here. Join them.`
      : `Gather here with friends: two of you inside ${GROUP_MINUTES} minutes might draw out a legendary.`
    : !others.length
      ? "You're gathered. Waiting for a friend to get here…"
      : g?.quiet === "rested"
        ? `With ${names(others)}. You've had your legendary with friends today.${again ? ` Your next one ${again}.` : " Another tomorrow."}`
        : g?.quiet === "nothing"
          ? `With ${names(others)}. Nothing big turned up here this time. Try another spot, or come back${again ? `: next window ${again}` : " next window"}.${others.length < 2 ? " A third friend gives it another chance." : ""}`
          : g?.quiet === "missed"
            ? `The minute ran out before everyone got a shot, and it slipped away. It'll be back next window${again ? `, ${again}` : ""}.`
            : creature && !g?.caught
              ? team?.done
                ? "Everyone got their shot. Developing the best one…"
                : ticking
                  ? iShot
                    ? `Your shot's in. Waiting on ${waitingOn.join(", ") || "the others"}: ${left}s left.`
                    : `Take your shot: ${left}s left.${waitingOn.length ? ` Still to shoot: ${waitingOn.join(", ")}.` : ""}`
                  : `A team photo: once someone shoots, everyone here has ${TEAM_SHOT_MS / 1000} seconds to get theirs. The best shot counts for all of you.`
              : `With ${names(others)}.${others.length < 2 ? " A third friend might draw out a rarer one." : ""}`;
  return (
    <div className="mt-3 rounded-xl border border-dashed border-line p-2">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-elevated">
          <Users className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium">{creature && !g?.caught ? `Something big is here for the group` : "Group hunt"}</p>
          <p className="text-xs text-muted" aria-live="polite">
            {status}
          </p>
          {team && creature && !g?.caught && !team.done ? (
            <ul className="mt-1 flex flex-wrap gap-1" aria-label="Team shot">
              {team.members.map((m) => (
                <li key={m.id} className={"rounded-full px-2 py-0.5 text-[11px] " + (m.shot ? "bg-accent/15 text-accent" : "bg-elevated text-muted")}>
                  {m.shot ? "✓ " : ""}
                  {m.me ? "You" : m.name}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {!joined ? (
          <button type="button" disabled={busy} onClick={() => void gather()} className="h-11 shrink-0 rounded-full border border-ink px-4 text-sm font-semibold disabled:opacity-50">
            Gather
          </button>
        ) : creature && !g?.caught && !iShot && !team?.done && (!team || ticking) ? (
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

function names(people: { name: string }[]) {
  return people.map((p) => p.name).join(", ");
}

/** "in 47 min", "in 1 h 12 min", "in about 9 h"; under a minute, "any moment now". */
export function untilText(ms: number) {
  if (ms < 60_000) return "any moment now";
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `in ${min} min`;
  if (min >= 180) return `in about ${Math.round(min / 60)} h`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `in ${h} h ${m} min` : `in ${h} h`;
}
