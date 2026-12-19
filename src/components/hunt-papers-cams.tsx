/**
 * Cryptid Hunt's trail cams and newspapers: the screens (the logic is in trail-cams.ts and
 * newspapers.ts, all on the phone).
 */
import { Glyph } from "@/components/glyph";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Camera, Hammer, RefreshCw, Trash2, X } from "lucide-react";
import { creatureById } from "@/lib/cryptids";
import { allowCamera } from "@/lib/mic";
import { useBackClose } from "@/lib/sheet-back";
import { buildTime } from "@/lib/hunt-level";
import { drawPaperPhoto, keepPaperPhoto, markRead, outNow, useIssues, type Issue } from "@/lib/newspapers";
import { BATTERY_MS, BUILD_MS, camLive, camShots, drawSighting, MAX_OUT, markKept, markSeen, nightAt, removeCam, useTrailCams, type Sighting, type TrailCam } from "@/lib/trail-cams";
import { saveHuntPhoto } from "@/lib/hunt-photos";
import { useWallet } from "@/lib/hunt-wallet";
import { ListPhoto, SellPhoto } from "@/components/hunt-money";

const PAPER = "#f3ecdc";
const INK = "#1f1c17";

function Screen({ title, onClose, back, children }: { title: string; onClose: () => void; back?: boolean; children: React.ReactNode }) {
  useBackClose(onClose);
  return createPortal(
    <div role="dialog" aria-label={title} className="journal hollow-paper fixed inset-0 z-[66] flex flex-col journal-screen bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        {back ? (
          <button type="button" aria-label="Back" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
            <ArrowLeft className="size-5" />
          </button>
        ) : null}
        <h2 className="min-w-0 flex-1 truncate font-serif text-2xl leading-tight">{title}</h2>
        {back ? null : (
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
            <X className="size-5" />
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-10">{children}</div>
    </div>,
    document.body,
  );
}

const longDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const shortWhen = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// --- Newspapers

export function NewspapersScreen({ openId, onShowPlace, onClose }: { openId?: string | null; onShowPlace?: (issue: Issue) => void; onClose: () => void }) {
  const issues = useIssues();
  const out = outNow(issues);
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const issue = out.find((i) => i.id === open) ?? null;
  return (
    <Screen title="Newspapers" onClose={onClose}>
      {out.length === 0 ? (
        <p className="mt-6 text-sm text-muted">No paper yet. Hunt around town for a bit and the local paper will start reporting what's been seen near you.</p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {out.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => setOpen(i.id)} className="flex w-full items-start gap-3 rounded-xl border border-line p-3 text-left" style={{ background: i.read ? undefined : `${PAPER}` , color: i.read ? undefined : INK }}>
                <span className="text-2xl" aria-hidden>
                  📰
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs tracking-wide uppercase opacity-70">
                    {i.paper} · {new Date(i.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </span>
                  <span className="mt-0.5 block font-serif text-lg leading-tight">{i.headline}</span>
                </span>
                {!i.read ? <span className="mt-1 size-2.5 shrink-0 rounded-full bg-accent" aria-label="Unread" /> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {issue ? <Article issue={issue} onShowPlace={onShowPlace} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}

function Article({ issue, onShowPlace, onClose }: { issue: Issue; onShowPlace?: (issue: Issue) => void; onClose: () => void }) {
  useBackClose(onClose);
  const creature = creatureById.get(issue.kind);
  const [photo, setPhoto] = useState<string | null>(issue.photo ?? null);
  useEffect(() => {
    if (!issue.read) void markRead(issue.id);
    if (issue.photo || !creature) return;
    let live = true;
    void drawPaperPhoto(issue, creature).then((url) => {
      if (!live) return;
      setPhoto(url);
      void keepPaperPhoto(issue.id, url);
    });
    return () => {
      live = false;
    };
  }, [issue, creature]);
  return createPortal(
    <div role="dialog" aria-label={issue.headline} className="fixed inset-0 z-[67] overflow-y-auto" style={{ background: PAPER, color: INK }}>
      <div className="safe-top mx-auto max-w-md px-5 pb-12">
        <div className="flex items-center justify-between pt-3">
          <button type="button" aria-label="Back" onClick={onClose} className="grid size-10 place-items-center rounded-full border" style={{ borderColor: `${INK}33` }}>
            <ArrowLeft className="size-5" />
          </button>
          <span className="text-xs tracking-wide uppercase opacity-70">{new Date(issue.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
        </div>
        <p className="mt-3 border-y-2 py-2 text-center font-serif text-3xl leading-none font-bold tracking-tight" style={{ borderColor: INK }}>
          {issue.paper}
        </p>
        <p className="mt-1 text-center text-[11px] tracking-widest uppercase opacity-70">{longDate(issue.at)} · Five cents</p>
        <h1 className="mt-5 font-serif text-[28px] leading-[1.1] font-bold">{issue.headline}</h1>
        {photo ? <img src={photo} alt={`A grainy photo, supposedly of a ${creature?.name ?? "creature"}`} className="mt-4 w-full" /> : <div className="mt-4 aspect-[3/2] w-full animate-pulse" style={{ background: `${INK}22` }} />}
        <p className="mt-1 text-xs italic opacity-70">Photo submitted by a reader.</p>
        <p className="mt-4 font-serif text-[17px] leading-relaxed">{issue.body}</p>
        {issue.byline ? (
          <div className="mt-5 border-t-2 pt-3" style={{ borderColor: INK }}>
            <p className="text-xs font-bold tracking-widest uppercase">From our readers</p>
            <h2 className="mt-1 font-serif text-xl leading-tight font-bold">{issue.byline.headline}</h2>
            <p className="mt-1 font-serif text-[16px] leading-relaxed">{issue.byline.body}</p>
          </div>
        ) : null}
        <div className="mt-5 border-t-2 pt-3" style={{ borderColor: INK }}>
          <p className="text-xs font-bold tracking-widest uppercase">Hunter's tip</p>
          <p className="mt-1 font-serif text-[16px] leading-relaxed">{issue.tip}</p>
        </div>
        {onShowPlace ? (
          <div className="mt-5 rounded-xl border-2 border-dashed p-3" style={{ borderColor: `${INK}55` }}>
            <p className="text-xs font-bold tracking-widest uppercase">Where it was seen</p>
            <p className="mt-1 font-serif text-[16px] leading-snug">{issue.spot || "The spot in the story"}</p>
            <button type="button" onClick={() => onShowPlace(issue)} className="mt-2.5 h-11 w-full rounded-full text-[15px] font-semibold" style={{ background: INK, color: PAPER }}>
              📍 Show me where
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

// --- Trail cams

export function TrailCamsScreen({ openCam, onClose }: { openCam?: string | null; onClose: () => void }) {
  const state = useTrailCams();
  const [open, setOpen] = useState<string | null>(openCam ?? null);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  // Trail cameras in the bag (bought, or picked up at outdoor stores) go out the same way.
  const [inBag, setInBag] = useState(0);
  useEffect(() => {
    void import("@/lib/hunt")
      .then(({ huntBag }) => huntBag())
      .then((bag) => setInBag(bag.gear["trail-cam"] ?? 0))
      .catch(() => undefined);
  }, []);
  const now = Date.now();
  const cam = state?.cams.find((c) => c.id === open) ?? null;
  const live = state?.cams.filter((c) => camLive(c, now)).length ?? 0;
  return (
    <Screen title="Trail cams" onClose={onClose}>
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl border border-line p-3">
          <p className="text-2xl font-semibold">{(state?.ready ?? 0) + inBag}</p>
          <p className="text-muted">ready to place{inBag ? ` (${inBag} in your bag)` : ""}</p>
        </div>
        <div className="rounded-xl border border-line p-3">
          <p className="text-2xl font-semibold">
            {live}/{MAX_OUT}
          </p>
          <p className="text-muted">out now</p>
        </div>
      </div>
      {state?.builds.length ? (
        <ul className="mt-3 grid gap-1.5">
          {state.builds.map((b) => {
            const left = Math.max(0, b.at + buildTime(BUILD_MS) - now);
            return (
              <li key={b.id} className="flex items-center gap-3 rounded-xl border border-line p-2.5 text-sm">
                <Hammer className="size-5 text-muted" aria-hidden />
                <span className="min-w-0 flex-1 truncate">Building at {b.storeName || "the hardware store"}</span>
                <span className="text-muted">{Math.ceil(left / 60_000)} min</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="mt-3 text-xs text-muted">Build trail cams at hardware stores (about an hour, quicker as you level up), or use a trail camera from your bag (bought, or picked up at an outdoor store). Place one from the hunt card: it'll ask for a photo of the spot, then let you know when something walks past. Batteries last 3 days.</p>
      <h3 className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">Your trail cams</h3>
      {state && openCam && open === openCam && !cam ? (
        <p role="status" className="mt-2 rounded-xl border border-line p-3 text-sm text-muted">
          That trail cam's photos aren't on this phone anymore (trail cams are kept on the phone that placed them).
        </p>
      ) : null}
      {!state ? (
        <p className="mt-2 text-sm text-muted">Opening your trail cams…</p>
      ) : state.cams.length ? (
        <ul className="mt-2 grid gap-2">
          {state.cams.map((c) => {
            const shots = camShots(c, now);
            const unseen = shots.filter((s) => !s.seen).length;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => setOpen(c.id)} className="flex w-full items-center gap-3 rounded-xl border border-line p-2 text-left">
                  <img src={c.photo} alt="" className="size-14 rounded-lg object-cover grayscale" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      Cam {c.n}
                      {c.near ? ` · ${c.near}` : ""}
                    </span>
                    <span className="block text-xs text-muted">
                      {c.broken ? c.broken.why : camLive(c, now) ? `Battery: ${Math.ceil((c.at + BATTERY_MS - now) / 3_600_000)} h left` : "Battery dead"} · {shots.length} {shots.length === 1 ? "photo" : "photos"}
                    </span>
                  </span>
                  {unseen ? <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">{unseen} new</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">None out yet.</p>
      )}
      {cam ? <CamPage cam={cam} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}

function CamPage({ cam, onClose }: { cam: TrailCam; onClose: () => void }) {
  const shots = camShots(cam).sort((a, b) => b.at - a.at);
  const [view, setView] = useState<Sighting | null>(null);
  const [sure, setSure] = useState(false);
  return (
    <Screen title={`Cam ${cam.n}${cam.near ? ` · ${cam.near}` : ""}`} onClose={onClose} back>
      <img src={cam.photo} alt="Where this trail cam is" className="mt-4 max-h-48 w-full rounded-xl object-cover" />
      <p className="mt-2 text-xs text-muted">
        Placed {shortWhen(cam.at)} · {cam.broken ? `wrecked ${shortWhen(cam.broken.at)}` : camLive(cam) ? `battery ${Math.ceil((cam.at + BATTERY_MS - Date.now()) / 3_600_000)} h left` : "battery dead"}
      </p>
      {cam.broken ? <p className="mt-2 flex items-center gap-3 rounded-xl bg-elevated px-3 py-2 text-sm"><Glyph name={/lightning/i.test(cam.broken.why) ? "mishap-lightning-cam" : /snow|iced/i.test(cam.broken.why) ? "mishap-snow-cam" : "mishap-raccoon"} size={56} paper className="shrink-0 rounded-md" /><span>{cam.broken.why} Build a new one at a hardware store{" "}(trail cam housings from the outfitters keep the weather off, but not lightning).</span></p> : null}
      <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Caught on film · {shots.length}</h3>
      {shots.length ? (
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {shots.map((s) => (
            <li key={s.at}>
              <button type="button" onClick={() => setView(s)} className="relative block w-full overflow-hidden rounded-xl border border-line text-left">
                {s.shot ? <img src={s.shot} alt="" className="aspect-[3/4] w-full object-cover" /> : <span className="grid aspect-[3/4] w-full place-items-center bg-black text-2xl">{nightAt(s.at, cam.lon) ? "🌙" : "📷"}</span>}
                <span className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-1 font-mono text-[11px] text-white">{shortWhen(s.at)}</span>
                {!s.seen ? <span className="absolute top-1.5 right-1.5 rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-ink">NEW</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">{camLive(cam) ? "Nothing yet. You'll get a notification when something walks past." : "It didn't catch anything."}</p>
      )}
      <button
        type="button"
        onClick={() => (sure ? void removeCam(cam.id).then(onClose) : setSure(true))}
        className="mt-8 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-line text-sm text-muted"
      >
        <Trash2 className="size-4" /> {sure ? "Tap again: take it down (its photos go too)" : "Take this trail cam down"}
      </button>
      {view ? <ShotView cam={cam} sighting={view} onClose={() => setView(null)} /> : null}
    </Screen>
  );
}

function ShotView({ cam, sighting, onClose }: { cam: TrailCam; sighting: Sighting; onClose: () => void }) {
  useBackClose(onClose);
  const creature = creatureById.get(sighting.kind);
  const [shot, setShot] = useState<string | null>(sighting.shot ?? null);
  // A new sighting: XP (up to 10 a day).
  useEffect(() => {
    if (sighting.seen) return;
    void import("@/lib/hunt").then(({ awardXp }) => awardXp({ data: { source: "sighting", ref: `${cam.id}:${sighting.at}` } })).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (sighting.shot) {
      if (!sighting.seen) void markSeen(cam.id, sighting.at);
      return;
    }
    let live = true;
    void drawSighting(cam, sighting).then((url) => {
      if (!live) return;
      setShot(url);
      void markSeen(cam.id, sighting.at, url);
    });
    return () => {
      live = false;
    };
  }, [cam, sighting]);
  const night = nightAt(sighting.at, cam.lon);
  return createPortal(
    <div role="dialog" aria-label="Trail cam photo" className="fixed inset-0 z-[68] flex flex-col overflow-y-auto bg-black text-white" onClick={onClose}>
      <div className="safe-top flex justify-end p-3">
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className="grid flex-1 place-items-center px-3">
        {shot ? <img src={shot} alt="Trail cam photo" className="max-h-[70vh] w-full object-contain" /> : <RefreshCw className="size-6 animate-spin opacity-60" />}
      </div>
      <div className="px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] text-center">
        <p className="font-serif text-xl">Is that a {creature?.name ?? "something"}?</p>
        <p className="mt-1 text-sm text-white/70">
          {night ? "Caught at night" : "Caught in daylight"}, {shortWhen(sighting.at)}
          {sighting.spot ? ` near ${sighting.spot}` : ""}. It may come back around the same time.
        </p>
        {shot && creature && !creature.sacred ? <SellShot cam={cam} sighting={sighting} shot={shot} /> : null}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Selling a trail cam photo: kept first (filed with the server and saved to your collection, Money ›
 * collection), then the Bureau buys it (for less than a camera photo: it's trail cam footage) or it
 * goes up on Squatchslist at your price.
 */
function SellShot({ cam, sighting, shot }: { cam: TrailCam; sighting: Sighting; shot: string }) {
  const [id, setId] = useState<string | null>(sighting.kept ?? null);
  const [panel, setPanel] = useState<"sell" | "list" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const where = useWallet((s) => s.where);
  async function keep(next: "sell" | "list") {
    if (id) {
      setPanel((v) => (v === next ? null : next));
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const { fileCamShot } = await import("@/lib/bounty");
      const got = await fileCamShot({ data: { camId: cam.id, at: sighting.at, kind: sighting.kind, lat: cam.lat, lon: cam.lon } });
      await saveHuntPhoto(got.id, { url: shot, clear: false, odds: 0, at: sighting.at });
      await markKept(cam.id, sighting.at, got.id);
      setId(got.id);
      setPanel(next);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "No connection: buyers need one.");
    } finally {
      setBusy(false);
    }
  }
  return (
    // Taps in here don't close the photo.
    <div className="mt-4" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap justify-center gap-2">
        {(["sell", "list"] as const).map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy}
            aria-expanded={panel === p}
            onClick={() => void keep(p)}
            className="rounded-full border border-white/60 px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {p === "sell" ? "Sell" : "List on Squatchslist"}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-white/55">Trail cam footage sells for less than a camera photo. Kept photos are at the photo desk in the Bureau too.</p>
      {note ? <p className="mt-2 text-xs text-white/80">{note}</p> : null}
      {id && panel === "sell" ? <SellPhoto specimenId={id} clear={false} state={where.state} paper={where.paper} /> : null}
      {id && panel === "list" ? <ListPhoto specimenId={id} clear={false} /> : null}
    </div>
  );
}

// --- Placing a trail cam: a photo of the spot first.

export function PlaceCam({ onPlace, onClose }: { onPlace: (photo: string) => Promise<string | null>; onClose: () => void }) {
  useBackClose(onClose);
  const video = useRef<HTMLVideoElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [live, setLive] = useState<"starting" | "live" | "none">("starting");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (photo) return;
    let dead = false;
    let media: MediaStream | null = null;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("none");
        await Promise.race([allowCamera(), new Promise<void>((r) => window.setTimeout(r, 15000))]).catch(() => {});
        media = await Promise.race([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 10000)),
        ]);
        if (dead) return media.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = media;
        await video.current!.play().catch(() => {});
        setLive("live");
      } catch {
        if (!dead) setLive("none");
      }
    })();
    return () => {
      dead = true;
      media?.getTracks().forEach((t) => t.stop());
    };
  }, [photo]);

  /** A picture, as a JPEG no wider than 720. */
  function fromSource(src: CanvasImageSource, w: number, h: number) {
    const W = Math.min(720, w);
    const H = Math.round((W * h) / w);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    c.getContext("2d")!.drawImage(src, 0, 0, W, H);
    return c.toDataURL("image/jpeg", 0.8);
  }

  function snap() {
    const v = video.current;
    if (!v?.videoWidth) return;
    setPhoto(fromSource(v, v.videoWidth, v.videoHeight));
  }

  function picked(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setPhoto(fromSource(img, img.naturalWidth, img.naturalHeight));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  async function place() {
    if (!photo) return;
    setBusy(true);
    setError(null);
    const err = await onPlace(photo);
    setBusy(false);
    if (err) setError(err);
  }

  return createPortal(
    <div role="dialog" aria-label="Place a trail cam" className="fixed inset-0 z-[72] flex flex-col bg-black text-white">
      <div className="safe-top flex items-center justify-between p-4">
        <p className="font-serif text-xl">{photo ? "Put it here?" : "Take a photo of the spot"}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        {photo ? (
          <img src={photo} alt="The spot" className="absolute inset-0 size-full object-cover" />
        ) : (
          <video ref={video} muted playsInline className="absolute inset-0 size-full object-cover" />
        )}
        {!photo && live === "none" ? (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div>
              <p className="text-white/80">The camera didn't start.</p>
              <button type="button" onClick={() => pick.current?.click()} className="mt-3 h-11 rounded-full bg-white px-5 font-semibold text-black">
                Use the phone's camera
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <input ref={pick} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => picked(e.target.files?.[0])} />
      <div className="flex flex-col items-center gap-3 p-5 pb-[calc(env(safe-area-inset-bottom)+20px)]">
        {error ? <p className="rounded-full bg-white/10 px-3 py-1 text-sm">{error}</p> : null}
        {photo ? (
          <div className="flex w-full max-w-sm gap-3">
            <button type="button" onClick={() => setPhoto(null)} className="h-12 flex-1 rounded-full border border-white/40">
              Retake
            </button>
            <button type="button" disabled={busy} onClick={() => void place()} className="h-12 flex-1 rounded-full bg-accent font-semibold text-accent-ink disabled:opacity-60">
              {busy ? "Setting it up…" : "Place the trail cam"}
            </button>
          </div>
        ) : (
          <>
            <p className="text-center text-sm text-white/70">Point it where something might walk past: a trail, a clearing, the edge of the woods.</p>
            <button type="button" aria-label="Take the photo" disabled={live !== "live"} onClick={snap} className="grid size-[72px] place-items-center rounded-full border-4 border-white disabled:opacity-40">
              <Camera className="size-7" />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
