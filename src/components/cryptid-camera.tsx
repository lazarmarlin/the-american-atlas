/**
 * The cryptid camera: the catch is a photo.
 *
 * The phone's camera fills the screen through a cheap, grainy "trail cam" filter. The creature is
 * out there somewhere around you (the gyro and compass keep it at a fixed direction, so you turn to
 * find it; with no motion sensors you drag). It moves about in its own way: stays put, drifts,
 * dashes off or peeks out. You get three shots. A shot with it in the frame is the catch.
 *
 * Every photo comes out as bad as the rest of cryptid evidence, except for a small chance of a clear
 * one. That chance is a dice roll by how rare the creature is (the "hold steady" hints are just for
 * show), and the photo keeps the odds (never shown: players aren't told there are any). Photos stay on the phone (IndexedDB).
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Creature } from "@/lib/cryptids";
import { useCreatureArt } from "@/lib/cryptid-art";
import { OUTLINES } from "@/lib/cryptid-outlines";
import type { HuntPhoto } from "@/lib/hunt-photos";
import { allowCamera } from "@/lib/mic";
import { useBackClose } from "@/lib/sheet-back";

// --- The dice.

/** The chance of a clear photo, by how rare it is. */
const CLEAR_CHANCE: Record<Creature["tier"], number> = { common: 1 / 12, regional: 1 / 25, legendary: 1 / 60 };

/** This shot's odds: the creature's, nudged a little either way so it reads as conditions. */
function rollOdds(creature: Creature) {
  const chance = CLEAR_CHANCE[creature.tier] * (0.7 + Math.random() * 0.6);
  const odds = Math.max(2, Math.round(1 / chance));
  return { odds, clear: Math.random() < 1 / odds };
}

// --- How it moves.

type Moves = "still" | "drift" | "dash" | "peek";
function movesFor(creature: Creature): Moves {
  let h = 0;
  for (const ch of creature.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const kinds: Moves[] = creature.tier === "legendary" ? ["dash", "peek"] : ["still", "drift", "dash", "peek"];
  return kinds[h % kinds.length]!;
}

/** What the long side of a phone camera's picture takes in, in degrees (roughly). */
const LONG_FOV = 66;
/** Until the camera says otherwise: how wide the view is, in degrees (a tall phone, cropped). */
const VIEW_DEG = 30;
/** The low-res picture the filter draws (its width, in pixels): smaller is fuzzier. */
const LO_W = 110;
/** How high the phone is held, in meters. */
const EYE_M = 1.4;
/** How tall each kind is, and how far off the ground it hovers (meters). */
const BODY_M: Record<Creature["body"], { tall: number; up: number }> = {
  biped: { tall: 2.2, up: 0 },
  beast: { tall: 1.4, up: 0 },
  hound: { tall: 0.9, up: 0 },
  small: { tall: 0.55, up: 0 },
  hopper: { tall: 0.5, up: 0 },
  serpent: { tall: 1.1, up: 0 },
  winged: { tall: 1.6, up: 2.5 },
  glow: { tall: 0.6, up: 1.2 },
};

type Where = { heading: number; dist: number; shown: number };

/**
 * Where it is on screen: a very simple floor. The phone's tilt says where the horizon is; held at
 * eye height over flat ground, something standing `dist` meters away has its feet that far below
 * the horizon (and hoverers float above them). Size falls off with distance.
 */
function placeOf(it: Where, creature: Creature, aimAt: { heading: number; pitch: number }, w: number, h: number, viewDeg: number, aspect: number) {
  const px = w / viewDeg;
  const { tall, up } = BODY_M[creature.body] ?? BODY_M.beast;
  const deg = (m: number) => (Math.atan2(m - EYE_M, it.dist) * 180) / Math.PI;
  const feetY = h / 2 - (deg(up) - aimAt.pitch) * px;
  const headY = h / 2 - (deg(up + tall) - aimAt.pitch) * px;
  const ih = Math.max(1, feetY - headY);
  return { x: w / 2 + norm(it.heading - aimAt.heading) * px, feetY, ih, iw: ih * aspect, grounded: up === 0 };
}
const SHOTS = 3;

const norm = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Which way the back camera points: compass heading and tilt, in degrees (from the W3C rotation). */
function aimOf(alpha: number, beta: number, gamma: number) {
  const a = rad(alpha);
  const b = rad(beta);
  const g = rad(gamma);
  const vx = -(Math.cos(g) * Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.sin(g));
  const vy = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.cos(g) * Math.sin(b));
  const vz = -Math.cos(b) * Math.cos(g);
  const heading = (Math.atan2(vx, vy) * 180) / Math.PI;
  const pitch = (Math.asin(Math.max(-1, Math.min(1, vz))) * 180) / Math.PI;
  return { heading, pitch };
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("no image"));
    img.src = src;
  });
}

/** A dark silhouette of a picture (for creatures with only an outline so far). */
function silhouette(img: HTMLImageElement, color = "#15120d") {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/** No drawing and no outline yet: a dark shape with eyes. */
function blobShape() {
  const c = document.createElement("canvas");
  c.width = 200;
  c.height = 300;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#15120d";
  ctx.beginPath();
  ctx.ellipse(100, 170, 70, 120, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(100, 60, 45, 50, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8d27a";
  ctx.fillRect(80, 52, 10, 5);
  ctx.fillRect(110, 52, 10, 5);
  return c;
}

/** Tiles of film grain, cycled. */
function grainTiles() {
  return Array.from({ length: 4 }, () => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const data = ctx.createImageData(64, 64);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = Math.random() * 255;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = 95;
    }
    ctx.putImageData(data, 0, 0);
    return c;
  });
}

/** "NOV 29 2026  2:20:05 PM", camcorder style. */
function stampText(now = new Date()) {
  const month = now.toLocaleString("en-US", { month: "short" }).toUpperCase();
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
  return `${month} ${now.getDate()} ${now.getFullYear()}  ${time}`;
}

type Sprite = HTMLImageElement | HTMLCanvasElement;

/** The camera feed drawn to fill a box (cropped, like object-fit: cover). */
function drawCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, w: number, h: number) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return false;
  const scale = Math.max(w / vw, h / vh);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
  return true;
}

/** No camera: the dark woods at night (a gradient), for shooting blind. */
function drawBlind(ctx: CanvasRenderingContext2D, w: number, h: number, heading: number, viewDeg: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#1d2a22");
  g.addColorStop(0.55, "#0f1712");
  g.addColorStop(1, "#070a08");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // A few tree trunks that move as you turn.
  ctx.fillStyle = "#050806";
  for (let i = 0; i < 14; i++) {
    const deg = i * 26;
    const x = ((norm(deg - heading) / viewDeg) * w + w / 2) | 0;
    if (x < -40 || x > w + 40) continue;
    ctx.fillRect(x, 0, 6 + (i % 3) * 5, h);
  }
}

export function CryptidCamera({
  creature,
  onSnap,
  onFled,
  onClose,
}: {
  creature: Creature;
  /** A shot with it in the frame: catch it (true when it's caught; the camera then closes). */
  onSnap: (photo: HuntPhoto) => Promise<boolean>;
  /** Out of shots. */
  onFled: () => void;
  onClose: () => void;
}) {
  useBackClose(onClose);
  const video = useRef<HTMLVideoElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const [camera, setCamera] = useState<"starting" | "live" | "blind">("starting");
  const [shots, setShots] = useState(SHOTS);
  const [note, setNote] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [developing, setDeveloping] = useState(false);
  const [hint, setHint] = useState<"left" | "right" | "steady" | null>(null);
  const [stamp, setStamp] = useState(stampText());
  const [sensors, setSensors] = useState<boolean | null>(null);

  // Its art: the drawing if there is one, else a silhouette of its outline, else a shape.
  const art = useCreatureArt(creature.id, "full");
  const sprite = useRef<Sprite | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      let next: Sprite | null = null;
      if (art) next = await loadImage(art).catch(() => null);
      if (!next && OUTLINES.has(creature.id)) {
        const img = await loadImage(`/hunt-outlines/${creature.id}.webp`).catch(() => null);
        if (img) next = silhouette(img);
      }
      if (live) sprite.current = next ?? sprite.current ?? blobShape();
    })();
    if (!sprite.current) sprite.current = blobShape();
    return () => {
      live = false;
    };
  }, [art, creature.id]);

  // Where you're pointing (smoothed), and where it is.
  const aim = useRef({ heading: 0, pitch: 0, ready: false });
  const where = useRef<Where | null>(null);
  /** How wide the view is, in degrees (from the camera picture once it's running). */
  const viewDeg = useRef(VIEW_DEG);
  const moves = useRef(movesFor(creature));
  const drag = useRef<{ x: number; y: number } | null>(null);

  // The camera.
  useEffect(() => {
    let dead = false;
    let media: MediaStream | null = null;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("none");
        await Promise.race([allowCamera(), new Promise<void>((r) => window.setTimeout(r, 15000))]).catch(() => {});
        const tries: MediaTrackConstraints[] = [{ facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, { facingMode: { ideal: "environment" } }];
        for (const wanted of tries) {
          try {
            media = await Promise.race([
              navigator.mediaDevices.getUserMedia({ video: wanted, audio: false }),
              new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 8000)),
            ]);
            break;
          } catch {
            media = null;
          }
        }
        if (!media) throw new Error("no camera");
        if (dead) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        const node = video.current!;
        node.srcObject = media;
        await node.play().catch(() => {});
        setCamera("live");
      } catch {
        if (!dead) setCamera("blind");
      }
    })();
    return () => {
      dead = true;
      media?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // The motion sensors (none on a computer: drag to look around instead).
  useEffect(() => {
    let got = false;
    const onTurn = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      got = true;
      setSensors(true);
      const next = aimOf(e.alpha, e.beta, e.gamma);
      const cur = aim.current;
      if (!cur.ready) {
        aim.current = { ...next, ready: true };
        return;
      }
      // Smoothed, the short way round.
      cur.heading = norm(cur.heading + norm(next.heading - cur.heading) * 0.25);
      cur.pitch += (next.pitch - cur.pitch) * 0.25;
    };
    const absolute = "ondeviceorientationabsolute" in window;
    const name = (absolute ? "deviceorientationabsolute" : "deviceorientation") as "deviceorientation";
    window.addEventListener(name, onTurn);
    const timer = window.setTimeout(() => {
      if (!got) {
        setSensors(false);
        aim.current.ready = true;
      }
    }, 1200);
    return () => {
      window.removeEventListener(name, onTurn);
      window.clearTimeout(timer);
    };
  }, []);

  // A note fades after a moment.
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 2500);
    return () => window.clearTimeout(timer);
  }, [note]);

  // The timestamp ticks.
  useEffect(() => {
    const timer = window.setInterval(() => setStamp(stampText()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Drawing: every frame, the feed (or the dark woods) and the creature, small and grainy.
  const grain = useRef<HTMLCanvasElement[] | null>(null);
  const lastHint = useRef<string | null>(null);
  useEffect(() => {
    grain.current ??= grainTiles();
    let frame = 0;
    let raf = 0;
    const t0 = performance.now();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = view.current;
      if (!canvas || !aim.current.ready) return;
      const rect = canvas.getBoundingClientRect();
      const w = LO_W;
      const h = Math.max(1, Math.round((LO_W * rect.height) / Math.max(1, rect.width)));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d")!;
      const t = (performance.now() - t0) / 1000;
      const { heading, pitch } = aim.current;
      // How wide the view is: the camera picture's long side takes in LONG_FOV, cropped to the screen.
      const vid = video.current;
      if (camera === "live" && vid?.videoWidth) {
        const scale = Math.max(w / vid.videoWidth, h / vid.videoHeight);
        viewDeg.current = (w * LONG_FOV) / (Math.max(vid.videoWidth, vid.videoHeight) * scale);
      } else viewDeg.current = (w * LONG_FOV) / Math.max(w, h);

      // It turns up off to one side of where you started, a few steps out.
      if (!where.current) {
        const side = Math.random() < 0.5 ? -1 : 1;
        where.current = { heading: norm(heading + side * (35 + Math.random() * 85)), dist: 4 + Math.random() * 6, shown: 1 };
      }
      const it = where.current;
      // Its moves.
      if (moves.current === "drift") it.heading = norm(it.heading + Math.sin(t * 0.35) * 0.08);
      if (moves.current === "dash" && frame % 60 === 0 && Math.random() < 0.12) {
        it.heading = norm(it.heading + (Math.random() < 0.5 ? -1 : 1) * (25 + Math.random() * 45));
        it.dist = 4 + Math.random() * 6;
        it.shown = 0;
      }
      const target = moves.current === "peek" ? (Math.sin(t * 1.4) > -0.2 ? 1 : 0) : 1;
      it.shown += (target - it.shown) * 0.08;

      // A little hand shake.
      const sx = Math.sin(t * 7.3) * 0.6;
      const sy = Math.cos(t * 5.1) * 0.6;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.filter = "grayscale(0.6) sepia(0.4) contrast(1.3) brightness(0.88) blur(0.7px)";
      const fed = camera === "live" && vid ? drawCover(ctx, vid, w, h) : false;
      if (!fed) drawBlind(ctx, w, h, heading, viewDeg.current);
      ctx.restore();

      // The creature, standing on the ground where it is (or hovering over it).
      const img = sprite.current;
      const dx = norm(it.heading - heading);
      if (img && it.shown > 0.02) {
        const at = placeOf(it, creature, { heading, pitch }, w, h, viewDeg.current, (img.width || 1) / (img.height || 1));
        const bob = at.grounded ? 0 : Math.sin(t * 2.1) * at.ih * 0.05;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.globalAlpha = Math.min(1, it.shown);
        if (at.grounded) {
          // Its shadow on the ground.
          ctx.fillStyle = "rgba(0,0,0,0.35)";
          ctx.beginPath();
          ctx.ellipse(at.x, at.feetY, at.iw * 0.32, Math.max(0.8, at.ih * 0.035), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = Math.min(1, it.shown) * 0.9;
        ctx.filter = "grayscale(0.45) sepia(0.3) contrast(1.05) brightness(0.78) blur(1px)";
        ctx.drawImage(img, at.x - at.iw / 2, at.feetY - at.ih + bob, at.iw, at.ih);
        ctx.restore();
      }

      // Grain, a dark edge and a soft wobble.
      const tile = grain.current![frame % 4]!;
      ctx.save();
      ctx.globalCompositeOperation = "overlay";
      for (let x = 0; x < w; x += 64) for (let y = 0; y < h; y += 64) ctx.drawImage(tile, x, y);
      ctx.restore();
      const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.85);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,0.75)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, w, h);
      if (frame % 90 < 4) {
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(0, ((frame * 7) % h) | 0, w, 3);
      }
      frame++;

      // Which way to turn (once it's had a moment to be found), or "hold steady" when it's close.
      if (frame % 10 === 0) {
        const off = Math.abs(dx) > viewDeg.current * 0.4;
        const next = t < 2.5 ? null : off ? (dx < 0 ? "left" : "right") : Math.abs(dx) < viewDeg.current / 4 && it.shown > 0.5 ? "steady" : null;
        if (next !== lastHint.current) {
          lastHint.current = next;
          setHint(next);
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [camera, creature]);

  /** Is it in the frame right now (and showing): its middle on screen? */
  function inFrame() {
    const it = where.current;
    const lo = view.current;
    if (!it || !lo || it.shown < 0.45) return false;
    const img = sprite.current;
    const at = placeOf(it, creature, aim.current, lo.width, lo.height, viewDeg.current, img ? (img.width || 1) / (img.height || 1) : 0.6);
    const midY = at.feetY - at.ih / 2;
    return at.x > lo.width * 0.06 && at.x < lo.width * 0.94 && midY > 0 && midY < lo.height;
  }

  /** The photo: the bad one as it looked on screen, or (rarely) a clear one. */
  function develop(clear: boolean): string {
    const lo = view.current!;
    const W = 720;
    const H = Math.round((W * lo.height) / lo.width);
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const ctx = out.getContext("2d")!;
    if (!clear) {
      ctx.imageSmoothingEnabled = true;
      ctx.filter = "blur(3px)";
      ctx.drawImage(lo, 0, 0, W, H);
      ctx.filter = "none";
    } else {
      const fed = camera === "live" && video.current ? drawCover(ctx, video.current, W, H) : false;
      if (!fed) drawBlind(ctx, W, H, aim.current.heading, viewDeg.current);
      const img = sprite.current;
      if (img) {
        const at = placeOf(where.current!, creature, aim.current, W, H, viewDeg.current, (img.width || 1) / (img.height || 1));
        if (at.grounded) {
          ctx.fillStyle = "rgba(0,0,0,0.3)";
          ctx.beginPath();
          ctx.ellipse(at.x, at.feetY, at.iw * 0.32, Math.max(2, at.ih * 0.035), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.drawImage(img, at.x - at.iw / 2, at.feetY - at.ih, at.iw, at.ih);
      }
    }
    // The date stamp, burned in.
    ctx.font = `bold ${Math.round(W * 0.04)}px ui-monospace, monospace`;
    ctx.fillStyle = "#ffb43a";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 4;
    ctx.fillText(stampText(), W * 0.05, H - W * 0.06);
    return out.toDataURL("image/jpeg", 0.82);
  }

  async function shoot() {
    if (developing || shots <= 0) return;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);
    if (!inFrame()) {
      const left = shots - 1;
      setShots(left);
      if (left <= 0) {
        setNote("It bolted. Gone for now.");
        window.setTimeout(onFled, 1400);
      } else {
        const it = where.current;
        setNote(it && it.shown < 0.45 && Math.abs(norm(it.heading - aim.current.heading)) < viewDeg.current / 2 ? "It ducked out of sight." : "Just trees. It's not in the frame.");
      }
      return;
    }
    const { odds, clear } = rollOdds(creature);
    const photo: HuntPhoto = { url: develop(clear), clear, odds, at: Date.now() };
    setDeveloping(true);
    setNote(null);
    const ok = await onSnap(photo).catch(() => false);
    if (!ok) {
      setDeveloping(false);
      setShots((n) => Math.max(0, n - 1));
    }
  }

  // No sensors: drag to look around.
  function onDown(e: ReactPointerEvent) {
    if (sensors) return;
    drag.current = { x: e.clientX, y: e.clientY };
  }
  function onMove(e: ReactPointerEvent) {
    if (sensors || !drag.current) return;
    const w = view.current?.getBoundingClientRect().width || 390;
    const degPerPx = viewDeg.current / w;
    aim.current.heading = norm(aim.current.heading - (e.clientX - drag.current.x) * degPerPx);
    aim.current.pitch = Math.max(-60, Math.min(60, aim.current.pitch + (e.clientY - drag.current.y) * degPerPx));
    drag.current = { x: e.clientX, y: e.clientY };
  }

  return createPortal(
    <div role="dialog" aria-label="Cryptid camera" className="fixed inset-0 z-[72] touch-none bg-black text-white select-none">
      <video ref={video} muted playsInline className="hidden" />
      <canvas
        ref={view}
        className="absolute inset-0 size-full"
        style={{ imageRendering: "auto" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      {flash ? <div className="pointer-events-none absolute inset-0 bg-white/80" /> : null}

      <div className="safe-top absolute inset-x-0 top-0 flex items-start justify-between p-4 font-mono text-[13px]">
        <div>
          <p className="flex items-center gap-1.5 font-bold text-[#ff4b3a]">
            <span className="size-2.5 animate-pulse rounded-full bg-[#ff4b3a]" /> REC
          </p>
          <p className="mt-0.5 text-[#ffb43a]">{stamp}</p>
          {camera === "blind" ? <p className="mt-1 text-white/70">No camera: shooting blind</p> : null}
          {sensors === false ? <p className="mt-1 text-white/70">Drag to look around</p> : null}
        </div>
        <button type="button" aria-label="Put the camera away" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-black/40">
          <X className="size-5" />
        </button>
      </div>

      {hint === "left" || hint === "right" ? (
        <div className={"pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center gap-1 font-mono text-sm text-white/85 " + (hint === "left" ? "left-2" : "right-2 flex-row-reverse")}>
          {hint === "left" ? <ChevronLeft className="size-8 animate-pulse" /> : <ChevronRight className="size-8 animate-pulse" />}
          <span>Something moved</span>
        </div>
      ) : null}
      {hint === "steady" && !developing ? <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center font-mono text-sm text-white/85">Hold steady…</p> : null}

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 pb-[calc(env(safe-area-inset-bottom)+28px)]">
        {note ? <p className="rounded-full bg-black/55 px-3 py-1 font-mono text-sm">{note}</p> : null}
        {developing ? <p className="rounded-full bg-black/55 px-3 py-1 font-mono text-sm">Developing…</p> : null}
        <div className="flex items-center gap-6">
          <p className="w-16 text-right font-mono text-xs text-white/80" aria-label={`${shots} shots left`}>
            {"●".repeat(shots)}
            <span className="text-white/25">{"●".repeat(SHOTS - shots)}</span>
          </p>
          <button
            type="button"
            aria-label="Take the shot"
            disabled={developing || shots <= 0 || camera === "starting"}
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
