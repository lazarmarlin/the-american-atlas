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
import { blobShape, grainTiles, loadImage, outlineSprite, stampText, type Sprite } from "@/lib/cryptid-sprite";
import type { HuntPhoto } from "@/lib/hunt-photos";
import { allowCamera } from "@/lib/mic";
import { useBackClose } from "@/lib/sheet-back";
import { fitLens, useGadgets } from "@/lib/hunt-gadgets";
import { wornEffects } from "@/lib/hunt-charms";
import { clearMultiplier, FILTERS, FRAMES, savedLevel, type FilterId, type FrameId } from "@/lib/hunt-level";

// --- The dice.

/** The chance of a clear photo, by how rare it is. */
const CLEAR_CHANCE: Record<Creature["tier"], number> = { common: 1 / 12, regional: 1 / 25, legendary: 1 / 60 };

/** A clear lens fitted: a much better chance. */
const LENS_BOOST = 2.5;
/** Clarity: every time it moves, a little better or worse for a clear shot (never said, only hinted by how sharp it looks). */
const CLARITY_MIN = 0.55;
const CLARITY_MAX = 1.7;
const shiftClarity = (c: number) => Math.min(CLARITY_MAX, Math.max(CLARITY_MIN, c * (0.8 + Math.random() * 0.45)));
/** This shot's odds: the creature's, by its clarity right now, a lens and your level. */
function rollOdds(creature: Creature, lens = false, clarity = 1) {
  // Higher levels: a little likelier.
  // Keen eyes (a charm): likelier still.
  const chance = Math.min(0.9, CLEAR_CHANCE[creature.tier] * clarity * (lens ? LENS_BOOST : 1) * clearMultiplier() * (1 + wornEffects().keen));
  const odds = Math.max(2, Math.round(1 / chance));
  return { odds, clear: Math.random() < 1 / odds };
}

// --- Looks and frames (unlocked by level).

/** The camera's color for each look (blur added on top live). */
const LOOK_FILTER: Record<FilterId, string> = {
  trail: "grayscale(0.6) sepia(0.4) contrast(1.3) brightness(0.88)",
  vhs: "saturate(1.6) contrast(1.15) brightness(0.95) hue-rotate(-10deg)",
  sepia: "sepia(1) contrast(1.15) brightness(0.92)",
  infrared: "grayscale(1) contrast(1.6) brightness(1.1)",
};

/** A look's finishing touches, over the whole picture. */
function lookPass(ctx: CanvasRenderingContext2D, look: FilterId, w: number, h: number, frame: number) {
  if (look === "vhs") {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
    if (frame % 40 < 6) {
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(0, (h * 0.7 + ((frame * 5) % (h * 0.3))) | 0, w, Math.max(2, h * 0.02));
    }
  } else if (look === "infrared") {
    // Heat colors, by how bright it is.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#3a0ca3");
    g.addColorStop(0.5, "#d00070");
    g.addColorStop(1, "#ff9500");
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (look === "sepia") {
    const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
    v.addColorStop(0, "rgba(60,30,0,0)");
    v.addColorStop(1, "rgba(60,30,0,0.45)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}

/** A frame around the photo. */
function framed(photo: HTMLCanvasElement, frame: FrameId, caption: string): HTMLCanvasElement {
  if (frame === "none") return photo;
  const W = photo.width;
  const H = photo.height;
  const pad = frame === "evidence" ? Math.round(W * 0.03) : Math.round(W * 0.05);
  const bottom = frame === "polaroid" ? Math.round(W * 0.18) : frame === "guide" ? Math.round(W * 0.12) : Math.round(W * 0.09);
  const out = document.createElement("canvas");
  out.width = W + pad * 2;
  out.height = H + pad + bottom;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = frame === "polaroid" ? "#f7f5ef" : frame === "guide" ? "#f3e9d2" : "#111";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(photo, pad, pad);
  if (frame === "polaroid") {
    ctx.fillStyle = "#2a2a2a";
    ctx.font = `${Math.round(W * 0.06)}px "Bradley Hand", "Segoe Print", cursive`;
    ctx.fillText(caption, pad, H + pad + bottom * 0.6);
  } else if (frame === "guide") {
    ctx.strokeStyle = "#2a241c";
    ctx.lineWidth = 2;
    ctx.strokeRect(pad - 6, pad - 6, W + 12, H + 12);
    ctx.fillStyle = "#2a241c";
    ctx.font = `italic ${Math.round(W * 0.042)}px Georgia, serif`;
    ctx.fillText(`Fig. ${1 + Math.floor(Math.random() * 99)}. ${caption}`, pad, H + pad + bottom * 0.62);
  } else {
    const tagW = W * 0.62;
    ctx.fillStyle = "#f5d000";
    ctx.fillRect(pad, H + pad + bottom * 0.18, tagW, bottom * 0.64);
    ctx.fillStyle = "#111";
    ctx.font = `bold ${Math.round(W * 0.036)}px ui-monospace, monospace`;
    ctx.fillText(`EVIDENCE · CASE #${1000 + Math.floor(Math.random() * 9000)}`, pad + W * 0.02, H + pad + bottom * 0.62);
  }
  return out;
}

const pickSaved = <T extends string>(key: string, list: readonly { id: T; level: number }[], level: number): T => {
  let saved = "";
  try {
    saved = localStorage.getItem(key) ?? "";
  } catch {
    saved = "";
  }
  return (list.find((x) => x.id === saved && x.level <= level)?.id ?? list[0]!.id) as T;
};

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
  const gadgets = useGadgets();
  const video = useRef<HTMLVideoElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const [camera, setCamera] = useState<"starting" | "live" | "blind">("starting");
  // Patience (a charm): an extra shot or two.
  const [allShots] = useState(() => SHOTS + wornEffects().shots);
  const [shots, setShots] = useState(allShots);
  const [note, setNote] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [developing, setDeveloping] = useState(false);
  const [hint, setHint] = useState<"left" | "right" | "steady" | null>(null);
  const [stamp, setStamp] = useState(stampText());
  // Your camera look and photo frame (the ones your level has unlocked).
  const myLevel = savedLevel();
  const [look, setLook] = useState<FilterId>(() => pickSaved("hunt-look", FILTERS, myLevel));
  const [frameId, setFrameId] = useState<FrameId>(() => pickSaved("hunt-frame", FRAMES, myLevel));
  const lookRef = useRef(look);
  lookRef.current = look;
  const cycle = <T extends string>(list: readonly { id: T; level: number }[], cur: T, key: string, set: (v: T) => void) => {
    const open = list.filter((x) => x.level <= myLevel);
    const next = open[(open.findIndex((x) => x.id === cur) + 1) % open.length]!.id;
    set(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Not kept.
    }
  };
  const [sensors, setSensors] = useState<boolean | null>(null);

  // Its art: the drawing if there is one, else a silhouette of its outline, else a shape.
  const art = useCreatureArt(creature.id, "full");
  const sprite = useRef<Sprite | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      let next: Sprite | null = null;
      if (art) next = await loadImage(art).catch(() => null);
      if (!next) next = await outlineSprite(creature);
      if (live) sprite.current = next ?? sprite.current ?? blobShape();
    })();
    if (!sprite.current) sprite.current = blobShape();
    return () => {
      live = false;
    };
  }, [art, creature]);

  // Where you're pointing (smoothed), and where it is.
  const aim = useRef({ heading: 0, pitch: 0, ready: false });
  const where = useRef<Where | null>(null);
  /** How wide the view is, in degrees (from the camera picture once it's running). */
  const viewDeg = useRef(VIEW_DEG);
  const moves = useRef(movesFor(creature));
  /** Steady (a charm): it dashes off less. */
  const steadyRef = useRef(wornEffects().steady);
  /** How good a moment it is for a clear shot (shifts each time it moves). */
  const clarity = useRef(0.7 + Math.random() * 0.6);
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
      // Its moves (and each one shifts its clarity a little).
      if (moves.current === "drift") {
        it.heading = norm(it.heading + Math.sin(t * 0.35) * 0.08);
        if (frame % 180 === 0) clarity.current = shiftClarity(clarity.current);
      }
      if (moves.current === "dash" && frame % 60 === 0 && Math.random() < 0.12 * (1 - steadyRef.current)) {
        it.heading = norm(it.heading + (Math.random() < 0.5 ? -1 : 1) * (25 + Math.random() * 45));
        it.dist = 4 + Math.random() * 6;
        it.shown = 0;
        clarity.current = shiftClarity(clarity.current);
      }
      if (moves.current === "still" && frame % 300 === 150) {
        // A shuffle where it stands.
        it.heading = norm(it.heading + (Math.random() - 0.5) * 3);
        clarity.current = shiftClarity(clarity.current);
      }
      const target = moves.current === "peek" ? (Math.sin(t * 1.4) > -0.2 ? 1 : 0) : 1;
      // Peeking back out: a new look.
      if (moves.current === "peek" && target === 1 && it.shown < 0.1) clarity.current = shiftClarity(clarity.current);
      it.shown += (target - it.shown) * 0.08;
      // Sharper when it's a better moment, softer when it's worse.
      const soft = 1.5 - ((clarity.current - CLARITY_MIN) / (CLARITY_MAX - CLARITY_MIN));

      // A little hand shake.
      const sx = Math.sin(t * 7.3) * 0.6;
      const sy = Math.cos(t * 5.1) * 0.6;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.filter = `${LOOK_FILTER[lookRef.current]} blur(0.7px)`;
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
        // Warm-blooded under infrared: it glows.
        ctx.filter = `${lookRef.current === "infrared" ? "grayscale(1) brightness(2.4)" : LOOK_FILTER[lookRef.current]} brightness(0.85) blur(${soft.toFixed(2)}px)`;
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
      lookPass(ctx, lookRef.current, w, h, frame);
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
      // Sharp, in your camera's look.
      ctx.filter = LOOK_FILTER[look];
      const fed = camera === "live" && video.current ? drawCover(ctx, video.current, W, H) : false;
      if (!fed) drawBlind(ctx, W, H, aim.current.heading, viewDeg.current);
      ctx.filter = look === "infrared" ? "grayscale(1) brightness(2.2)" : LOOK_FILTER[look];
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
      ctx.filter = "none";
      lookPass(ctx, look, W, H, 0);
    }
    // The date stamp, burned in.
    ctx.font = `bold ${Math.round(W * 0.04)}px ui-monospace, monospace`;
    ctx.fillStyle = "#ffb43a";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 4;
    ctx.fillText(stampText(), W * 0.05, H - W * 0.06);
    return framed(out, frameId, clear ? `${creature.name}!` : `${creature.name}?`).toDataURL("image/jpeg", 0.82);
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
    const { odds, clear } = rollOdds(creature, await fitLens().catch(() => false), clarity.current);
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
          {(gadgets?.lens.ready ?? 0) > 0 ? <p className="mt-1 text-[#9fe3ff]">Clear lens fitted ({gadgets?.lens.ready})</p> : null}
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
        <div className="flex gap-2 font-mono text-xs">
          <button type="button" aria-label="Camera look" onClick={() => cycle(FILTERS, look, "hunt-look", setLook)} className="rounded-full bg-black/55 px-3 py-1.5">
            🎞 {FILTERS.find((f) => f.id === look)?.name}
            {FILTERS.some((f) => f.level <= myLevel && f.id !== look) ? " ›" : ""}
          </button>
          <button type="button" aria-label="Photo frame" onClick={() => cycle(FRAMES, frameId, "hunt-frame", setFrameId)} className="rounded-full bg-black/55 px-3 py-1.5">
            🖼 {FRAMES.find((f) => f.id === frameId)?.name}
            {FRAMES.some((f) => f.level <= myLevel && f.id !== frameId) ? " ›" : ""}
          </button>
        </div>
        <div className="flex items-center gap-6">
          <p className="w-16 text-right font-mono text-xs text-white/80" aria-label={`${shots} shots left`}>
            {"●".repeat(shots)}
            <span className="text-white/25">{"●".repeat(Math.max(0, allShots - shots))}</span>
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
