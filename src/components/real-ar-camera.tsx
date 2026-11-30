/**
 * The cryptid camera in real AR (the Android app, with ARCore; see src/lib/real-ar.ts).
 *
 * The phone finds the ground, and the creature stands on it a few meters ahead as a cutout that
 * always turns to face you, so you can walk up to it and around it. The camera picture is drawn by
 * the phone behind this page; the phone also lays the trail-cam blur over it (the view copied tiny
 * and stretched back), and the grain and tint here sit on top. The shutter takes the sharp picture
 * underneath, and the photo gets the same treatment as the tilt camera's: almost always a bad one,
 * and a clear one only on the hidden dice roll.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCreatureArt } from "@/lib/cryptid-art";
import { blobShape, loadImage, outlineSprite, stampText, type Sprite } from "@/lib/cryptid-sprite";
import { allowCamera } from "@/lib/mic";
import { useBackClose } from "@/lib/sheet-back";
import { fitLens, useGadgets } from "@/lib/hunt-gadgets";
import { wornEffects } from "@/lib/hunt-charms";
import { FILTERS, FRAMES, savedLevel, type FilterId, type FrameId } from "@/lib/hunt-level";
import { RealAr, trackingNote } from "@/lib/real-ar";
import { sizeTraitFor } from "@/lib/cryptids";
import { movesFor, shiftClarity, sizeOf, framed, LO_W, LOOK_FILTER, lookPass, pickSaved, rollOdds, SHOTS } from "@/lib/cryptid-photo";
import type { CameraProps } from "@/components/cryptid-camera";

/** How wide the live picture is drawn (pixels) before it's stretched back: much rougher than the tilt camera. */
const AR_LO = 80;

/** The page's own background, put back on the web view after. */
const PAGE_BG = "#121410";

/** The creature's picture as a PNG (the phone draws it), at most 512 tall. */
function spritePng(img: Sprite): string {
  const w0 = img.width || 1;
  const h0 = img.height || 1;
  const k = Math.min(1, 512 / h0);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

/** A tint over the live camera for each look (the picture under the page can't be filtered). */
const LOOK_TINT: Record<FilterId, string> = {
  trail: "rgba(110,95,60,0.28)",
  vhs: "rgba(40,0,80,0.14)",
  sepia: "rgba(120,80,30,0.32)",
  infrared: "rgba(200,0,110,0.3)",
};

export function RealArCamera({ creature, seed, onSnap, onFled, onClose, onTilt }: CameraProps & { onTilt: (failed: boolean) => void }) {
  useBackClose(onClose);
  const gadgets = useGadgets();
  const [stage, setStage] = useState<"starting" | "looking" | "placed">("starting");
  const [floor, setFloor] = useState(false);
  const [seen, setSeen] = useState<{ inView: boolean; dist: number; bearing?: number } | null>(null);
  const seenRef = useRef(seen);
  seenRef.current = seen;
  /** How good a moment it is for a clear shot (shifts each time it moves, like the tilt camera). */
  const clarity = useRef(0.7 + Math.random() * 0.6);
  /** It just moved off somewhere (shows which way). */
  const [wentOff, setWentOff] = useState(0);
  const [backedOff, setBackedOff] = useState(0);
  const [lost, setLost] = useState<string | null>(null);
  const [allShots] = useState(() => SHOTS + wornEffects().shots);
  const [shots, setShots] = useState(allShots);
  const [note, setNote] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [developing, setDeveloping] = useState(false);
  const [stamp, setStamp] = useState(stampText());
  const myLevel = savedLevel();
  const [look] = useState<FilterId>(() => pickSaved("hunt-look", FILTERS, myLevel));
  const [frameId] = useState<FrameId>(() => pickSaved("hunt-frame", FRAMES, myLevel));
  const grain = useRef<HTMLCanvasElement>(null);
  const placing = useRef(false);
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const onTiltRef = useRef(onTilt);
  onTiltRef.current = onTilt;

  // Its picture: the drawing if there is one, else its outline, else a shape.
  const art = useCreatureArt(creature.id, "full");
  const [sprite, setSprite] = useState<Sprite | null>(null);
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => live && setSprite((s) => s ?? blobShape()), 4000);
    void (async () => {
      let next: Sprite | null = null;
      if (art) next = await loadImage(art).catch(() => null);
      if (!next) next = await outlineSprite(creature).catch(() => null);
      if (live) setSprite(next ?? blobShape());
    })();
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [art, creature]);

  // Start the AR camera once the picture's ready; put everything back after.
  useEffect(() => {
    if (!sprite) return;
    let live = true;
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    const fail = (why: string) => {
      if (!live) return;
      console.warn("Real AR:", why);
      onTiltRef.current(true);
    };
    void (async () => {
      try {
        await allowCamera();
      } catch {
        fail("no camera");
        return;
      }
      if (!live) return;
      handles.push(RealAr.addListener("floor", (e) => setFloor(e.found)));
      handles.push(RealAr.addListener("view", (e) => setSeen(e)));
      handles.push(RealAr.addListener("tracking", (e) => setLost(trackingNote(e.reason))));
      handles.push(RealAr.addListener("failed", (e) => fail(e.message)));
      const body = sizeOf(creature, sizeTraitFor(creature, seed));
      try {
        await RealAr.start({ image: spritePng(sprite), tall: body.tall, up: body.up, restoreColor: PAGE_BG, fuzz: AR_LO });
      } catch (err) {
        fail(String((err as Error)?.message ?? err));
        return;
      }
      if (!live) {
        void RealAr.stop();
        return;
      }
      document.documentElement.classList.add("real-ar");
      setStage("looking");
    })();
    return () => {
      live = false;
      document.documentElement.classList.remove("real-ar");
      handles.forEach((h) => void h.then((x) => x.remove()).catch(() => {}));
      void RealAr.stop().catch(() => {});
    };
  }, [sprite, creature, seed]);

  // Once there's ground: stand it out there (keep trying until a spot ahead is on the ground).
  useEffect(() => {
    if (stage !== "looking" || !floor) return;
    const t = window.setInterval(() => {
      if (placing.current || stageRef.current !== "looking") return;
      placing.current = true;
      void RealAr.place()
        .then((r) => {
          if (r.placed) {
            setStage("placed");
            setNote(null);
          }
        })
        .catch(() => {})
        .finally(() => (placing.current = false));
    }, 700);
    return () => window.clearInterval(t);
  }, [stage, floor]);

  // How it moves once it's out there: its own way (still, drifts, dashes, peeks), each move a new
  // moment for a clear shot; and too close, it backs off.
  useEffect(() => {
    if (stage !== "placed") return;
    const style = movesFor(creature);
    const steady = wornEffects().steady;
    let busyUntil = Date.now() + 2500;
    let nextAt = Date.now() + 3000;
    let peekUp = true;
    let alive = true;
    const at = () => seenRef.current;
    const go = async (bearing: number, dist: number, seconds: number) => {
      const r = await RealAr.moveTo({ bearing, dist: Math.max(1.8, Math.min(12, dist)), seconds }).catch(() => ({ moved: false }));
      if (r.moved) {
        busyUntil = Date.now() + seconds * 1000 + 200;
        clarity.current = shiftClarity(clarity.current);
      }
      return r.moved;
    };
    const side = () => (Math.random() < 0.5 ? -1 : 1);
    const t = window.setInterval(() => {
      const s = at();
      const now = Date.now();
      if (!alive || !s || s.dist <= 0 || now < busyUntil) return;
      const b = s.bearing ?? 0;
      // Too close: it backs away, and sometimes ducks off somewhere else after.
      if (s.dist < 1.5) {
        setBackedOff(now);
        void go(b, 6 + Math.random() * 2, 1.3).then(async (moved) => {
          if (!moved || Math.random() < 0.5) return;
          await new Promise((r) => window.setTimeout(r, 1400));
          if (!alive) return;
          await RealAr.duck({ up: false, seconds: 0.3 });
          await new Promise((r) => window.setTimeout(r, 900));
          if (!alive) return;
          await go(b + side() * (30 + Math.random() * 60), 4 + Math.random() * 4, 0);
          await RealAr.duck({ up: true, seconds: 0.4 });
          setWentOff(Date.now());
        });
        return;
      }
      if (now < nextAt) return;
      if (style === "still") {
        // A shuffle where it stands.
        void go(b + (Math.random() - 0.5) * 6, s.dist + (Math.random() - 0.5) * 0.6, 1.6);
        nextAt = now + 8000 + Math.random() * 6000;
      } else if (style === "drift") {
        void go(b + side() * (5 + Math.random() * 12), s.dist + (Math.random() - 0.5) * 1.4, 3.5 + Math.random() * 1.5);
        nextAt = now + 5000 + Math.random() * 3000;
      } else if (style === "dash") {
        nextAt = now + 1000;
        if (Math.random() < 0.12 * (1 - steady)) {
          void go(b + side() * (40 + Math.random() * 110), 3.5 + Math.random() * 4.5, 0.8 + Math.random() * 0.4).then((moved) => moved && setWentOff(Date.now()));
        }
      } else {
        // Peeks: up a while, ducks down, comes up again a little way off.
        if (peekUp) {
          void RealAr.duck({ up: false, seconds: 0.35 });
          busyUntil = now + 1200 + Math.random() * 900;
          nextAt = busyUntil;
          peekUp = false;
        } else {
          void go(b + side() * (12 + Math.random() * 40), s.dist + (Math.random() - 0.5) * 2, 0).then(() => RealAr.duck({ up: true, seconds: 0.45 }));
          busyUntil = now + 600;
          nextAt = now + 2500 + Math.random() * 2500;
          peekUp = true;
        }
      }
    }, 250);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [stage, creature]);

  // The grain over the live picture, and the clock.
  useEffect(() => {
    const c = grain.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    c.width = LO_W;
    c.height = Math.round((LO_W * window.innerHeight) / Math.max(1, window.innerWidth));
    const img = ctx.createImageData(c.width, c.height);
    const t = window.setInterval(() => {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 70;
      }
      ctx.putImageData(img, 0, 0);
    }, 90);
    const clock = window.setInterval(() => setStamp(stampText()), 1000);
    return () => {
      window.clearInterval(t);
      window.clearInterval(clock);
    };
  }, []);

  /** The photo from the phone's picture: the usual bad one, or (rarely) a clear one. */
  async function develop(shot: string, clear: boolean): Promise<string> {
    const img = await loadImage(shot);
    const W = 720;
    const H = Math.round((W * img.height) / Math.max(1, img.width));
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const ctx = out.getContext("2d")!;
    if (!clear) {
      // Through the trail-cam filter: tiny, soft and grainy, like the live view.
      const lo = document.createElement("canvas");
      lo.width = AR_LO;
      lo.height = Math.max(1, Math.round((AR_LO * H) / W));
      const l = lo.getContext("2d")!;
      l.filter = `${look === "infrared" ? "grayscale(1) brightness(2.4)" : LOOK_FILTER[look]} brightness(0.84) blur(0.8px)`;
      l.drawImage(img, 0, 0, lo.width, lo.height);
      l.filter = "none";
      const px = l.getImageData(0, 0, lo.width, lo.height);
      for (let i = 0; i < px.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 60;
        px.data[i] += n;
        px.data[i + 1] += n;
        px.data[i + 2] += n;
      }
      l.putImageData(px, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.filter = "blur(6px)";
      ctx.drawImage(lo, 0, 0, W, H);
      ctx.filter = "none";
      lookPass(ctx, look, W, H, 0);
    } else {
      ctx.filter = look === "infrared" ? "grayscale(1) brightness(2.2)" : LOOK_FILTER[look];
      ctx.drawImage(img, 0, 0, W, H);
      ctx.filter = "none";
      lookPass(ctx, look, W, H, 0);
    }
    ctx.font = `bold ${Math.round(W * 0.04)}px ui-monospace, monospace`;
    ctx.fillStyle = "#ffb43a";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 4;
    ctx.fillText(stampText(), W * 0.05, H - W * 0.06);
    return framed(out, frameId, clear ? `${creature.name}!` : `${creature.name}?`).toDataURL("image/jpeg", 0.82);
  }

  async function shoot() {
    if (developing || shots <= 0 || stage === "starting") return;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);
    let shot: { image: string; inView: boolean; dist: number };
    try {
      shot = await RealAr.snap();
    } catch {
      setNote("The camera jammed. Try again.");
      return;
    }
    if (stage !== "placed" || !shot.inView) {
      const left = shots - 1;
      setShots(left);
      if (left <= 0) {
        setNote("It bolted. Gone for now.");
        window.setTimeout(onFled, 1400);
      } else setNote(stage !== "placed" ? "Nothing yet. Find the ground first." : "Just trees. It's not in the frame.");
      return;
    }
    const { odds, clear } = rollOdds(creature, await fitLens().catch(() => false), clarity.current);
    setDeveloping(true);
    setNote(null);
    const photo = { url: await develop(shot.image, clear), clear, odds, at: Date.now() };
    const ok = await onSnap(photo).catch(() => false);
    if (!ok) {
      setDeveloping(false);
      setShots((n) => Math.max(0, n - 1));
    }
  }

  const tip =
    lost ??
    (stage === "starting"
      ? "Starting the camera…"
      : stage === "looking"
        ? floor
          ? "Found the ground. Keep it pointed ahead…"
          : "Point at the ground ahead and sweep slowly"
        : Date.now() - backedOff < 2500
          ? "Too close! It backed off."
          : seen && !seen.inView
            ? Date.now() - wentOff < 4000
              ? "Something moved…"
              : "It's out there. Look around."
            : null);
  // Which way to look, when it's off the screen.
  const arrow = stage === "placed" && seen && !seen.inView && seen.bearing != null && Math.abs(seen.bearing) > 12 ? (seen.bearing < 0 ? "left" : "right") : null;

  return createPortal(
    <div role="dialog" aria-label="Cryptid camera" className="real-ar-layer fixed inset-0 z-[72] touch-none text-white select-none">
      <canvas ref={grain} className="pointer-events-none absolute inset-0 size-full opacity-45" style={{ imageRendering: "pixelated", mixBlendMode: "normal" }} />
      <div className="pointer-events-none absolute inset-0" style={{ background: LOOK_TINT[look] }} />
      <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.7) 100%)" }} />
      {look === "vhs" ? <div className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0 1px, transparent 1px 3px)" }} /> : null}
      {flash ? <div className="pointer-events-none absolute inset-0 bg-white/80" /> : null}

      <div className="safe-top absolute inset-x-0 top-0 flex items-start justify-between p-4 font-mono text-[13px]">
        <div>
          <p className="flex items-center gap-1.5 font-bold text-[#ff4b3a]">
            <span className="size-2.5 animate-pulse rounded-full bg-[#ff4b3a]" /> REC · AR
          </p>
          <p className="mt-0.5 text-[#ffb43a]">{stamp}</p>
          {(gadgets?.lens.ready ?? 0) > 0 ? <p className="mt-1 text-[#9fe3ff]">Clear lens fitted ({gadgets?.lens.ready})</p> : null}
          {seen && seen.dist > 0 && stage === "placed" ? <p className="mt-1 text-white/70">~{Math.max(1, Math.round(seen.dist))} m away</p> : null}
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => onTilt(false)} className="rounded-full bg-black/55 px-3 py-1.5 text-xs">
              Tilt camera
            </button>
            {stage === "placed" ? (
              <button type="button" onClick={() => setStage("looking")} className="rounded-full bg-black/55 px-3 py-1.5 text-xs">
                Move it
              </button>
            ) : null}
          </div>
        </div>
        <button type="button" aria-label="Put the camera away" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-black/40">
          <X className="size-5" />
        </button>
      </div>

      {arrow ? (
        <div className={"pointer-events-none absolute top-1/2 -translate-y-1/2 animate-pulse text-white/85 " + (arrow === "left" ? "left-1" : "right-1")} aria-label={`Look ${arrow}`}>
          {arrow === "left" ? <ChevronLeft className="size-14 drop-shadow" /> : <ChevronRight className="size-14 drop-shadow" />}
        </div>
      ) : null}
      {tip ? <p className="pointer-events-none absolute inset-x-6 top-[40%] text-center font-mono text-sm text-white/90 [text-shadow:0_1px_3px_#000]">{tip}</p> : null}

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 pb-[calc(env(safe-area-inset-bottom)+28px)]">
        {note ? <p className="rounded-full bg-black/55 px-3 py-1 font-mono text-sm">{note}</p> : null}
        {developing ? <p className="rounded-full bg-black/55 px-3 py-1 font-mono text-sm">Developing…</p> : null}
        <div className="flex items-center gap-6">
          <p className="w-16 text-right font-mono text-xs text-white/80" aria-label={`${shots} shots left`}>
            {"●".repeat(shots)}
            <span className="text-white/25">{"●".repeat(Math.max(0, allShots - shots))}</span>
          </p>
          <button
            type="button"
            aria-label="Take the shot"
            disabled={developing || shots <= 0 || stage === "starting"}
            onClick={() => void shoot()}
            className="grid size-[76px] place-items-center rounded-full border-4 border-white/90 disabled:opacity-50"
          >
            <span className="size-[58px] rounded-full bg-white/90" />
          </button>
          <span className="w-16" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
