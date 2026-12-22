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
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from "lucide-react";
import { sizeTraitFor, type Creature } from "@/lib/cryptids";
import { useCreatureArt } from "@/lib/cryptid-art";
import { blobShape, grainTiles, loadImage, outlineSprite, stampText, type Sprite } from "@/lib/cryptid-sprite";
import type { HuntPhoto } from "@/lib/hunt-photos";
import { takeShot, useWallet } from "@/lib/hunt-wallet";
import { hasKit, kitQ, petAlong } from "@/lib/hunt-kit";
import { GHILLIE_SHOTS } from "@/lib/photo-market";
import { possumShots } from "@/lib/station";
import { allowCamera } from "@/lib/mic";
import { useBackClose } from "@/lib/sheet-back";
import { fitLens, useGadgets } from "@/lib/hunt-gadgets";
import { wornEffects } from "@/lib/hunt-charms";
import { FILTERS, FRAMES, savedLevel, type FilterId, type FrameId } from "@/lib/hunt-level";
import { ShotLamps } from "@/components/hunt-journal";
import { movesFor, sizeOf, CLARITY_MAX, CLARITY_MIN, framed, LO_W, LOOK_FILTER, lookPass, pickSaved, rollOdds, shiftClarity, SHOTS } from "@/lib/cryptid-photo";
import { prefersRealAr, realArAvailable, setPrefersRealAr } from "@/lib/real-ar";
import { RealArCamera } from "@/components/real-ar-camera";
import { printUrl, trailFor, type Trail } from "@/lib/hunt-prints";

// --- How it moves.

/** What the long side of a phone camera's picture takes in, in degrees (roughly). */
const LONG_FOV = 66;
/** Until the camera says otherwise: how wide the view is, in degrees (a tall phone, cropped). */
const VIEW_DEG = 30;
/** How high the phone is held, in meters. */
const EYE_M = 1.4;

type Where = { heading: number; dist: number; shown: number };

/**
 * Where it is on screen: a very simple floor. The phone's tilt says where the horizon is; held at
 * eye height over flat ground, something standing `dist` meters away has its feet that far below
 * the horizon (and hoverers float above them). Size falls off with distance.
 */
function placeOf(it: Where, dims: { tall: number; up: number }, aimAt: { heading: number; pitch: number }, w: number, h: number, viewDeg: number, aspect: number) {
  const px = w / viewDeg;
  const { tall, up } = dims;
  const deg = (m: number) => (Math.atan2(m - EYE_M, it.dist) * 180) / Math.PI;
  const feetY = h / 2 - (deg(up) - aimAt.pitch) * px;
  const headY = h / 2 - (deg(up + tall) - aimAt.pitch) * px;
  const ih = Math.max(1, feetY - headY);
  return { x: w / 2 + norm(it.heading - aimAt.heading) * px, feetY, ih, iw: ih * aspect, grounded: up === 0 };
}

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
function drawCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, w: number, h: number, zoom = 1, turn = 0) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return false;
  if (turn) {
    // The view is turned on its side on screen (binoculars, phone held sideways but the screen
    // not): the feed comes the phone's way up, so it's drawn turned back the other way.
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((-turn * Math.PI) / 180);
    ctx.translate(-h / 2, -w / 2);
    drawCover(ctx, video, h, w, zoom);
    ctx.restore();
    return true;
  }
  // Zoomed (binoculars): the middle of the picture, blown up.
  const scale = Math.max(w / vw, h / vh) * zoom;
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
  return true;
}

/**
 * Which way the binocular view is turned on screen (deg, clockwise): held sideways with the screen
 * still upright (rotation locked, or the app is), the view turns to match; the screen turned with
 * the phone, it doesn't. From which edge of the phone points up.
 */
function useBinoTurn(on: boolean) {
  const [turn, setTurn] = useState<0 | 90 | -90>(0);
  const [upright, setUpright] = useState(false);
  useEffect(() => {
    if (!on) return;
    let last: 90 | -90 = 90;
    const pick = (e: DeviceOrientationEvent | null) => {
      if (window.innerWidth > window.innerHeight) {
        setTurn(0);
        setUpright(false);
        return;
      }
      if (e && e.beta != null && e.gamma != null) {
        // How far the phone's right edge points up (1: straight up; -1: straight down).
        const rightUp = -Math.cos(rad(e.beta)) * Math.sin(rad(e.gamma));
        if (rightUp > 0.55) last = 90;
        else if (rightUp < -0.55) last = -90;
        setUpright(Math.abs(rightUp) < 0.35 && Math.abs(e.beta) > 45);
      }
      setTurn(last);
    };
    const onTurn = (e: DeviceOrientationEvent) => pick(e);
    const onSize = () => pick(null);
    pick(null);
    const name = ("ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation") as "deviceorientation";
    window.addEventListener(name, onTurn);
    window.addEventListener("resize", onSize);
    return () => {
      window.removeEventListener(name, onTurn);
      window.removeEventListener("resize", onSize);
    };
  }, [on]);
  return { turn: on ? turn : 0, upright: on && upright };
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

export type CameraProps = {
  creature: Creature;
  /** A shot with it in the frame: catch it (true when it's caught; the camera then closes). */
  onSnap: (photo: HuntPhoto) => Promise<boolean>;
  /** Out of shots. */
  onFled: () => void;
  /** Your very first catch: it doesn't bolt (out of shots, you get another). */
  forgiving?: boolean;
  /** A Long Road stakeout played first: won (steadier, a clearer chance), the legend version won (more so), or lost (skittish: a shot short). */
  stakeout?: "won" | "lost" | "legend";
  onClose: () => void;
  /** Its catch seed (catchSeed): sets the size it shows at (its size trait). */
  seed?: string;
  /** Spotting from afar (a spot you can't get to): through binoculars, phone held sideways. */
  binoculars?: boolean;
  /** The gear this catch uses, its brands (brands.ts gearClearX): clear photos likelier with good gear. */
  gearClear?: number;
};

/** How much binoculars bring it closer. */
const BINO_ZOOM = 3;

/** The camera: real AR where the phone can (Android app with ARCore), else the tilt camera. */
export function CryptidCamera(props: CameraProps) {
  const [canAr, setCanAr] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"ar" | "tilt" | null>(null);
  useEffect(() => {
    let live = true;
    void realArAvailable().then((ok) => {
      if (!live) return;
      setCanAr(ok);
      setMode(ok && prefersRealAr() ? "ar" : "tilt");
    });
    return () => {
      live = false;
    };
  }, []);
  // Binoculars: always the tilt camera, looking through them.
  if (props.binoculars) return <TiltCamera {...props} />;
  if (mode === null) return createPortal(<div role="dialog" aria-label="Cryptid camera" className="fixed inset-0 z-[72] bg-black" />, document.body);
  if (mode === "ar")
    return (
      <RealArCamera
        {...props}
        onTilt={(failed) => {
          if (!failed) setPrefersRealAr(false);
          setMode("tilt");
        }}
      />
    );
  return (
    <TiltCamera
      {...props}
      onRealAr={
        canAr
          ? () => {
              setPrefersRealAr(true);
              setMode("ar");
            }
          : undefined
      }
    />
  );
}

function TiltCamera({ creature, seed, onSnap, onFled, onClose, onRealAr, binoculars = false, gearClear: gearBase = 1, forgiving = false, stakeout }: CameraProps & { onRealAr?: () => void }) {
  const gearClear = gearBase * (stakeout === "legend" ? 1.35 : stakeout === "won" ? 1.2 : 1);
  useBackClose(onClose);
  const zoom = binoculars ? BINO_ZOOM : 1;
  // Binoculars are held sideways: the view turns itself to match (no need to turn the screen).
  const { turn, upright } = useBinoTurn(binoculars);
  const turnRef = useRef(turn);
  turnRef.current = turn;
  // How big it is: its own size, by the size trait it'll have.
  const [dims] = useState(() => sizeOf(creature, sizeTraitFor(creature, seed)));
  const gadgets = useGadgets();
  const video = useRef<HTMLVideoElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const [camera, setCamera] = useState<"starting" | "live" | "blind">("starting");
  // Patience (a charm): an extra shot or two.
  // An opossum along (fed): one more shot.
  // A ghillie suit (kit) buys a shot or two more.
  const [allShots] = useState(() => SHOTS + wornEffects().shots + possumShots(petAlong("possum")) + (kitQ("ghillie-suit") ? GHILLIE_SHOTS(kitQ("ghillie-suit")) : 0));
  const film = useWallet((st) => st.wallet?.film ?? null);
  const [shots, setShots] = useState(() => (stakeout === "lost" ? Math.max(1, allShots - 1) : allShots));
  const [note, setNote] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [developing, setDeveloping] = useState(false);
  const [hint, setHint] = useState<"left" | "right" | "up" | "down" | "steady" | null>(null);
  // Before it's seen: look down for tracks, follow them, look up (then it's there).
  // (Through binoculars it's already in sight: no tracks to follow.)
  const [tracking, setTracking] = useState<"down" | "tracks" | "stop" | "up" | null>(binoculars ? null : "down");
  const trackRef = useRef<{ step: "down" | "tracks" | "stop" | "up" | null; at: number; side: number }>({ step: binoculars ? null : "down", at: 0, side: 1 });
  const trailPlan = useMemo(() => trailFor(creature, dims.tall), [creature, dims]);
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
  const sensorsRef = useRef(sensors);
  sensorsRef.current = sensors;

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
  const steadyRef = useRef(Math.min(1, wornEffects().steady + (stakeout === "won" || stakeout === "legend" ? 0.25 : 0)));
  /** How good a moment it is for a clear shot (shifts each time it moves). */
  const clarity = useRef(0.7 + Math.random() * 0.6);
  // The gauge on the housing: how sharp the picture is right now (soft, fair, sharp), read twice a second.
  const [focus, setFocus] = useState(1);
  useEffect(() => {
    const t = window.setInterval(() => setFocus(Math.max(0, Math.min(2, Math.floor(((clarity.current - CLARITY_MIN) / (CLARITY_MAX - CLARITY_MIN)) * 3)))), 500);
    return () => window.clearInterval(t);
  }, []);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // The camera.
  useEffect(() => {
    let dead = false;
    let media: MediaStream | null = null;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("none");
        await Promise.race([allowCamera(), new Promise<void>((r) => window.setTimeout(r, 15000))]).catch(() => {});
        // The main back camera if the chat camera's found it (not the ultra-wide), else any back camera.
        const main = (await import("@/lib/camera-controls")).rememberedMainBack();
        const tries: MediaTrackConstraints[] = [
          ...(main ? [{ deviceId: { exact: main }, width: { ideal: 1280 }, height: { ideal: 720 } }] : []),
          { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          { facingMode: { ideal: "environment" } },
        ];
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
      // (Its size before it's turned on screen.)
      const rect = { width: canvas.offsetWidth, height: canvas.offsetHeight };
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
        const [fw, fh] = turnRef.current ? [vid.videoHeight, vid.videoWidth] : [vid.videoWidth, vid.videoHeight];
        const scale = Math.max(w / fw, h / fh);
        viewDeg.current = (w * LONG_FOV) / (Math.max(vid.videoWidth, vid.videoHeight) * scale) / zoom;
      } else viewDeg.current = (w * LONG_FOV) / Math.max(w, h) / zoom;

      // It turns up off to one side of where you started, a few steps out.
      if (!where.current) {
        const side = Math.random() < 0.5 ? -1 : 1;
        // Through binoculars: farther out (past the fence), and in sight from the start: no tracks.
        where.current = binoculars
          ? { heading: norm(heading + side * (20 + Math.random() * 60)), dist: 18 + Math.random() * 14, shown: 0 }
          : { heading: norm(heading + side * (35 + Math.random() * 85)), dist: 4 + Math.random() * 6, shown: 0 };
        trackRef.current = { step: binoculars ? null : "down", at: t, side };
      }
      const it = where.current;
      // Its moves (and each one shifts its clarity a little).
      if (moves.current === "drift") {
        it.heading = norm(it.heading + Math.sin(t * 0.35) * 0.08);
        if (frame % 180 === 0) clarity.current = shiftClarity(clarity.current);
      }
      // A dasher bolts when it's spotted (in view and out of hiding), not while you're still turning to find it,
      // so the arrows don't send you left, then right, then left again.
      if (moves.current === "dash" && frame % 60 === 0 && it.shown > 0.5 && Math.abs(norm(it.heading - aim.current.heading)) < viewDeg.current * 0.6 && Math.random() < 0.12 * (1 - steadyRef.current)) {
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
      // The tracks first: down, follow, where they stop, look up.
      const tr = trackRef.current;
      if (tr.step) {
        const since = t - tr.at;
        const turnTo = norm(it.heading - heading);
        const step = (next: "down" | "tracks" | "stop" | "up" | null) => {
          tr.step = next;
          tr.at = t;
          setTracking(next);
        };
        if (tr.step === "down" && ((pitch < -22 && since > 0.6) || since > 6 || sensorsRef.current === false)) {
          tr.side = turnTo < 0 ? -1 : 1;
          step("tracks");
        } else if (tr.step === "tracks" && ((since > 2.6 && Math.abs(turnTo) < viewDeg.current / 3) || since > 20)) step("stop");
        else if (tr.step === "stop" && since > 1.3) {
          step("up");
          void import("@/lib/case-files").then(({ logTracks }) => logTracks(creature.id));
          try {
            navigator.vibrate?.([60, 80, 120]);
          } catch {
            // No buzz.
          }
        } else if (tr.step === "up" && since > 1.6) step(null);
      }
      const hidden = tr.step !== null && tr.step !== "up";
      const target = hidden ? 0 : moves.current === "peek" ? (Math.sin(t * 1.4) > -0.2 ? 1 : 0) : 1;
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
      const fed = camera === "live" && vid ? drawCover(ctx, vid, w, h, zoom, turnRef.current) : false;
      if (!fed) drawBlind(ctx, w, h, heading, viewDeg.current);
      ctx.restore();

      // The creature, standing on the ground where it is (or hovering over it).
      const img = sprite.current;
      const dx = norm(it.heading - heading);
      if (img && it.shown > 0.02) {
        const at = placeOf(it, dims, { heading, pitch }, w, h, viewDeg.current, (img.width || 1) / (img.height || 1));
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
        // Up or down: where its middle is on screen (up a tree, flying, or you're still looking at the ground).
        const at = placeOf(it, dims, { heading, pitch }, w, h, viewDeg.current, img ? (img.width || 1) / (img.height || 1) : 0.6);
        const midY = at.feetY - at.ih / 2;
        const vert = midY < h * 0.08 ? "up" : midY > h * 0.92 ? "down" : null;
        // Right behind you, left and right are a coin toss: keep the way it was already pointing.
        const prev = lastHint.current;
        const side = Math.abs(dx) > 150 && (prev === "left" || prev === "right") ? prev : dx < 0 ? "left" : "right";
        const next =
          t < 2.5 || trackRef.current.step === "down" || trackRef.current.step === "tracks" || trackRef.current.step === "stop"
            ? off && trackRef.current.step === "tracks"
              ? side
              : null
            : off
              ? side
              : vert
                ? vert
                : // "Hold steady" only when a shot now would have it in the frame (the same test the shutter uses).
                  Math.abs(dx) < viewDeg.current / 4 && it.shown > 0.5 && inFrame()
                  ? "steady"
                  : null;
        if (next !== lastHint.current) {
          lastHint.current = next;
          setHint(next);
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [camera, creature, dims]);

  /** Is it in the frame right now (and showing): its middle on screen? */
  function inFrame() {
    const it = where.current;
    const lo = view.current;
    if (!it || !lo || it.shown < 0.45) return false;
    const img = sprite.current;
    const at = placeOf(it, dims, aim.current, lo.width, lo.height, viewDeg.current, img ? (img.width || 1) / (img.height || 1) : 0.6);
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
      const fed = camera === "live" && video.current ? drawCover(ctx, video.current, W, H, zoom, turnRef.current) : false;
      if (!fed) drawBlind(ctx, W, H, aim.current.heading, viewDeg.current);
      ctx.filter = look === "infrared" ? "grayscale(1) brightness(2.2)" : LOOK_FILTER[look];
      const img = sprite.current;
      if (img) {
        const at = placeOf(where.current!, dims, aim.current, W, H, viewDeg.current, (img.width || 1) / (img.height || 1));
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
    if (!(await takeShot())) {
      setNote("Out of film. Buy a roll in your phone’s Wallet.");
      return;
    }
    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);
    if (!inFrame()) {
      const left = shots - 1;
      setShots(left);
      if (left <= 0 && forgiving) {
        // A first catch: it stays put for one more try.
        setShots(1);
        setNote("Missed, but it’s still there. Line it up in the frame and try again.");
      } else if (left <= 0) {
        setNote("It bolted. Gone for now.");
        window.setTimeout(onFled, 1400);
      } else {
        const it = where.current;
        const lo = view.current;
        const at = it && lo ? placeOf(it, dims, aim.current, lo.width, lo.height, viewDeg.current, sprite.current ? (sprite.current.width || 1) / (sprite.current.height || 1) : 0.6) : null;
        const midY = at ? at.feetY - at.ih / 2 : 0;
        const across = it ? Math.abs(norm(it.heading - aim.current.heading)) < viewDeg.current / 2 : false;
        setNote(
          trackRef.current.step && trackRef.current.step !== "up"
            ? "Nothing yet. Follow the tracks."
            : it && it.shown < 0.45 && across
              ? "It ducked out of sight."
              : at && lo && across && midY <= 0
                ? "Too low: it's higher up. Tilt up."
                : at && lo && across && midY >= lo.height
                  ? "Too high: tilt down."
                  : "Just trees. It's not in the frame.",
        );
      }
      return;
    }
    // How well framed: centered and big in the frame is best.
    const lo = view.current!;
    const it = where.current!;
    const img = sprite.current;
    const at = placeOf(it, dims, aim.current, lo.width, lo.height, viewDeg.current, img ? (img.width || 1) / (img.height || 1) : 0.6);
    const framing = Math.max(0, 1 - Math.abs(at.x - lo.width / 2) / (lo.width / 2)) * 0.6 + Math.min(1, at.ih / (lo.height * 0.6)) * 0.4;
    const lens = await fitLens().catch(() => false);
    const { odds, clear } = rollOdds(creature, lens, clarity.current * gearClear);
    const shotFacts = { clarity: clarity.current, framing, lens, tripod: hasKit("tripod") };
    const photo: HuntPhoto = { url: develop(clear), clear, odds, at: Date.now(), shot: shotFacts };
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

  // Binoculars: which way it's pointing, along the top.
  const [facing, setFacing] = useState<number | null>(null);
  useEffect(() => {
    if (!binoculars) return;
    const t = window.setInterval(() => setFacing(aim.current.ready ? aim.current.heading : null), 200);
    return () => window.clearInterval(t);
  }, [binoculars]);
  // Held upright (for a moment, not just passing through): a word to turn it sideways. The view's
  // already turned for it, so nothing waits on it.
  const [turnTip, setTurnTip] = useState(false);
  useEffect(() => {
    if (!upright) {
      setTurnTip(false);
      return;
    }
    const t = window.setTimeout(() => setTurnTip(true), 700);
    return () => window.clearTimeout(t);
  }, [upright]);

  const canvasEl = (
    <canvas
      ref={view}
      className="absolute inset-0 size-full"
      style={{ imageRendering: "auto" }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    />
  );
  const shutter = (size: number) => (
    <button
      type="button"
      aria-label="Take the shot"
      disabled={developing || shots <= 0 || camera === "starting"}
      onClick={() => void shoot()}
      className="grid place-items-center rounded-full border-4 border-[#e9e2c8] disabled:opacity-50"
      style={{ width: size, height: size, boxShadow: "0 0 0 2px #2c2b1d" }}
    >
      <span className="rounded-full bg-[#8a3b2e]" style={{ width: size - 18, height: size - 18, boxShadow: "inset 0 -3px 0 rgba(0,0,0,.25), inset 0 2px 0 rgba(255,255,255,.2)" }} />
    </button>
  );
  const lookButtons = (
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
  );

  if (binoculars) {
    // The whole view, turned on its side when the phone is held sideways but the screen isn't.
    const stage =
      turn === 0
        ? { position: "absolute" as const, inset: 0 }
        : { position: "absolute" as const, width: "100dvh", height: "100dvw", left: "50%", top: "50%", transform: `translate(-50%, -50%) rotate(${turn}deg)` };
    return createPortal(
      <div role="dialog" aria-label="Cryptid camera" data-turn={turn} className="fixed inset-0 z-[72] touch-none overflow-hidden bg-black text-white select-none">
        <video ref={video} muted playsInline className="hidden" />
        <div style={stage} data-testid="bino-stage">
          {canvasEl}
          <BinocularMask />
          <Reticle />
          {flash ? <div className="pointer-events-none absolute inset-0 bg-white/80" /> : null}
          {/* Along the top, inside the dark: power, the stamp, and which way you're looking. */}
          <div className="absolute inset-x-0 top-0 flex items-start justify-between px-5 pt-3 font-mono text-[12px]">
            <div className="flex flex-col gap-1">
              <p className="font-bold tracking-wide text-[#e9e2c8]">{BINO_ZOOM}× · Binoculars</p>
              <p className="inline-block w-fit rounded-sm bg-black/35 px-1.5 py-0.5 tracking-wider text-[#ffb43a]" aria-label="Date stamp">{stamp}</p>
              {camera === "blind" ? <p className="text-white/70">No camera: looking blind</p> : null}
              {(gadgets?.lens.ready ?? 0) > 0 ? <p className="text-[#9fe3ff]">Clear lens fitted ({gadgets?.lens.ready})</p> : null}
              {sensors === false ? <p className="text-white/70">Drag to look around</p> : null}
            </div>
            <HeadingTape heading={facing} />
            <button type="button" aria-label="Put the binoculars away" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-black/50">
              <X className="size-5" />
            </button>
          </div>
      {tracking === "tracks" || tracking === "stop" ? <TrackTrail plan={trailPlan} side={trackRef.current.side} /> : null}
      {tracking ? (
        <p className="pointer-events-none absolute inset-x-6 top-[30%] text-center font-mono text-sm text-white/90 [text-shadow:0_1px_3px_#000]">
          {tracking === "down"
            ? "Look down… check the ground for tracks."
            : tracking === "tracks"
              ? `Fresh tracks! They head off to the ${trackRef.current.side < 0 ? "left" : "right"}…`
              : tracking === "stop"
                ? "They stop here…"
                : creature.body === "winged"
                  ? "…wait. Look UP."
                  : "…wait. Look up."}
        </p>
      ) : null}
      {hint === "left" || hint === "right" ? (
        <div className={"pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center gap-1 font-mono text-sm text-white/85 " + (hint === "left" ? "left-2" : "right-2 flex-row-reverse")}>
          {hint === "left" ? <ChevronLeft className="size-8 animate-pulse" /> : <ChevronRight className="size-8 animate-pulse" />}
          <span>{tracking === "tracks" ? "This way" : "Something moved"}</span>
        </div>
      ) : null}
      {hint === "up" || hint === "down" ? (
        <div className={"pointer-events-none absolute inset-x-0 flex flex-col items-center gap-0.5 font-mono text-sm text-white/85 " + (hint === "up" ? "top-[16%]" : "bottom-[30%] flex-col-reverse")}>
          {hint === "up" ? <ChevronUp className="size-8 animate-pulse" /> : <ChevronDown className="size-8 animate-pulse" />}
          <span>{hint === "up" ? "Higher" : "Lower"}</span>
        </div>
      ) : null}
      {hint === "steady" && !developing ? <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center font-mono text-sm text-white/85">Hold steady…</p> : null}

          {/* The shutter at your right thumb; the rest along the bottom. */}
          <div className="absolute top-1/2 right-4 flex -translate-y-1/2 flex-col items-center gap-2">
            <ClarityGauge value={focus} />
            {shutter(70)}
            <p className="flex flex-col items-center gap-1 font-mono text-[10px] text-[#e9e2c8]" aria-label={`${shots} shots left`}>
              <ShotLamps left={shots} of={Math.max(allShots, shots)} />
              {film != null ? <span className="opacity-75">{film} film</span> : null}
            </p>
          </div>
          <div className="absolute bottom-3 left-5 flex flex-col items-start gap-2">
            {note ? <p className="rounded-full bg-black/60 px-3 py-1 font-mono text-sm">{note}</p> : null}
            {developing ? <p className="rounded-full bg-black/60 px-3 py-1 font-mono text-sm">Developing…</p> : null}
            {lookButtons}
          </div>
          {turnTip ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-16 flex justify-center" role="status">
              <p className="flex items-center gap-2 rounded-full bg-black/70 px-3.5 py-1.5 text-[13px]">
                <span className="relative block h-5 w-3 rotate-90 rounded-[3px] border-[1.5px] border-white/85" aria-hidden />
                Turn your phone sideways, like binoculars
              </p>
            </div>
          ) : null}
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div role="dialog" aria-label="Cryptid camera" className="fixed inset-0 z-[72] touch-none bg-black text-white select-none">
      <video ref={video} muted playsInline className="hidden" />
      {canvasEl}
      <TrailCamHousing />
      {flash ? <div className="pointer-events-none absolute inset-0 bg-white/80" /> : null}

      <div className="safe-top absolute inset-x-0 top-[38px] flex items-start justify-between px-[52px] pt-3 pb-4 font-mono text-[13px]">
        <div>
          {binoculars ? (
            <p className="font-bold text-white/90">🔭 Binoculars · {BINO_ZOOM}×</p>
          ) : (
            <p className="flex items-center gap-1.5 font-bold text-[#ff4b3a]">
              <span className="size-2.5 animate-pulse rounded-full bg-[#ff4b3a]" /> REC
            </p>
          )}
          <p className="mt-0.5 inline-block rounded-sm bg-black/35 px-1.5 py-0.5 tracking-wider text-[#ffb43a]" aria-label="Date stamp">{stamp}</p>
          {camera === "blind" ? <p className="mt-1 text-white/70">No camera: shooting blind</p> : null}
          {(gadgets?.lens.ready ?? 0) > 0 ? <p className="mt-1 text-[#9fe3ff]">Clear lens fitted ({gadgets?.lens.ready})</p> : null}
          {sensors === false ? <p className="mt-1 text-white/70">Drag to look around</p> : null}
          {onRealAr ? (
            <button type="button" onClick={onRealAr} className="mt-2 rounded-full bg-black/55 px-3 py-1.5 text-xs text-white">
              Switch to real AR
            </button>
          ) : null}
        </div>
        <button type="button" aria-label="Put the camera away" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-black/40">
          <X className="size-5" />
        </button>
      </div>

      {tracking === "tracks" || tracking === "stop" ? <TrackTrail plan={trailPlan} side={trackRef.current.side} /> : null}
      {tracking ? (
        <p className="pointer-events-none absolute inset-x-6 top-[30%] text-center font-mono text-sm text-white/90 [text-shadow:0_1px_3px_#000]">
          {tracking === "down"
            ? "Look down… check the ground for tracks."
            : tracking === "tracks"
              ? `Fresh tracks! They head off to the ${trackRef.current.side < 0 ? "left" : "right"}…`
              : tracking === "stop"
                ? "They stop here…"
                : creature.body === "winged"
                  ? "…wait. Look UP."
                  : "…wait. Look up."}
        </p>
      ) : null}
      {hint === "left" || hint === "right" ? (
        <div className={"pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center gap-1 font-mono text-sm text-white/85 " + (hint === "left" ? "left-2" : "right-2 flex-row-reverse")}>
          {hint === "left" ? <ChevronLeft className="size-8 animate-pulse" /> : <ChevronRight className="size-8 animate-pulse" />}
          <span>{tracking === "tracks" ? "This way" : "Something moved"}</span>
        </div>
      ) : null}
      {hint === "up" || hint === "down" ? (
        <div className={"pointer-events-none absolute inset-x-0 flex flex-col items-center gap-0.5 font-mono text-sm text-white/85 " + (hint === "up" ? "top-[16%]" : "bottom-[30%] flex-col-reverse")}>
          {hint === "up" ? <ChevronUp className="size-8 animate-pulse" /> : <ChevronDown className="size-8 animate-pulse" />}
          <span>{hint === "up" ? "Higher" : "Lower"}</span>
        </div>
      ) : null}
      {hint === "steady" && !developing ? <p className="pointer-events-none absolute inset-x-0 top-[38%] text-center font-mono text-sm text-white/85">Hold steady…</p> : null}

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 pb-[calc(env(safe-area-inset-bottom)+54px)]">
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
        <div className="flex items-center gap-5 rounded-[26px] px-5 py-2.5" style={{ background: "linear-gradient(#5b5a45, #45442f)", boxShadow: "0 0 0 2px #2c2b1d, inset 0 1px 0 rgba(255,255,255,.12), 0 6px 14px rgba(0,0,0,.4)" }}>
          <p className="flex w-20 flex-col items-end gap-1 font-mono text-[10px] text-[#e9e2c8]" aria-label={`${shots} shots left`}>
            <ShotLamps left={shots} of={Math.max(allShots, shots)} />
            <span className="tracking-wide uppercase opacity-75">shots</span>
            {film != null ? <span className="opacity-75">{film} film</span> : null}
          </p>
          <button
            type="button"
            aria-label="Take the shot"
            disabled={developing || shots <= 0 || camera === "starting"}
            onClick={() => void shoot()}
            className="grid size-[76px] place-items-center rounded-full border-4 border-[#e9e2c8] disabled:opacity-50"
            style={{ boxShadow: "0 0 0 2px #2c2b1d" }}
          >
            <span className="size-[58px] rounded-full bg-[#8a3b2e]" style={{ boxShadow: "inset 0 -3px 0 rgba(0,0,0,.25), inset 0 2px 0 rgba(255,255,255,.2)" }} />
          </button>
          <ClarityGauge value={focus} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Looking through binoculars: the two eyepieces as one opening (two circles run together), soft at
 * the edge, in a rubber eyecup, a faint glare on the glass. Fills the (sideways) view.
 */
function BinocularMask() {
  return (
    <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden data-testid="bino-mask">
      <defs>
        <mask id="bino-holes">
          <rect width="160" height="90" fill="white" />
          <circle cx="60" cy="45" r="39" fill="black" />
          <circle cx="100" cy="45" r="39" fill="black" />
        </mask>
        {/* The same, its edge blurred: the dark creeping in softly round the outside only. */}
        <filter id="bino-blur" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
        <mask id="bino-soft">
          <rect width="160" height="90" fill="white" />
          <g filter="url(#bino-blur)">
            <circle cx="60" cy="45" r="36.5" fill="black" />
            <circle cx="100" cy="45" r="36.5" fill="black" />
          </g>
        </mask>
        <linearGradient id="bino-glare" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.14" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="bino-tint" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fc4ff" stopOpacity="0.06" />
          <stop offset="1" stopColor="#ffd28a" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      {/* The glass: a touch of coating color, soft dark edges, a glare up top. */}
      <rect width="160" height="90" fill="url(#bino-tint)" />
      <rect width="160" height="90" fill="#000" fillOpacity="0.85" mask="url(#bino-soft)" />
      <path d="M 34 22 A 33 33 0 0 1 62 10" stroke="url(#bino-glare)" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M 74 14 A 33 33 0 0 1 100 10" stroke="#fff" strokeOpacity="0.06" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* The body around them, and the rubber eyecups. */}
      <rect width="160" height="90" fill="#0b0b09" mask="url(#bino-holes)" />
      {/* (Only the outside of the two together: no line across the middle.) */}
      <g mask="url(#bino-holes)" fill="none">
        <circle cx="60" cy="45" r="39.8" stroke="#34322c" strokeWidth="1.6" />
        <circle cx="100" cy="45" r="39.8" stroke="#34322c" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

/** The fine crosshair in the middle, with ticks for judging how far off it is. */
function Reticle() {
  const ticks = [-4, -3, -2, -1, 1, 2, 3, 4];
  return (
    <svg className="pointer-events-none absolute top-1/2 left-1/2 size-[180px] -translate-x-1/2 -translate-y-1/2" viewBox="-90 -90 180 180" aria-hidden data-testid="bino-reticle">
      <g stroke="#e9e2c8" strokeOpacity="0.7" strokeWidth="1" fill="none">
        <line x1="-90" y1="0" x2="-12" y2="0" />
        <line x1="12" y1="0" x2="90" y2="0" />
        <line x1="0" y1="-90" x2="0" y2="-12" />
        <line x1="0" y1="12" x2="0" y2="90" />
        {ticks.map((k) => (
          <line key={`h${k}`} x1={k * 18} y1={k % 2 ? -3 : -6} x2={k * 18} y2={k % 2 ? 3 : 6} />
        ))}
        {ticks.map((k) => (
          <line key={`v${k}`} x1={k % 2 ? -3 : -6} y1={k * 18} x2={k % 2 ? 3 : 6} y2={k * 18} />
        ))}
        <circle r="3" strokeOpacity="0.9" />
      </g>
    </svg>
  );
}

/** Which way you're looking: a strip of compass marks sliding under a center line. */
function HeadingTape({ heading }: { heading: number | null }) {
  const h = heading == null ? null : ((heading % 360) + 360) % 360;
  const PX = 3; // per degree
  const marks: { deg: number; label?: string }[] = [];
  if (h != null) for (let d = Math.floor((h - 40) / 5) * 5; d <= h + 40; d += 5) {
    const n = ((d % 360) + 360) % 360;
    const name = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" }[n];
    marks.push({ deg: d, label: name ?? (n % 30 === 0 ? String(n) : undefined) });
  }
  return (
    <div className="relative mt-1 h-9 w-[220px] overflow-hidden font-mono text-[11px] text-[#e9e2c8]" aria-label={h == null ? "Compass" : `Looking ${Math.round(h)} degrees`} style={{ maskImage: "linear-gradient(90deg, transparent, #000 22%, #000 78%, transparent)" }}>
      {marks.map((m) => (
        <span key={m.deg} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: 110 + (m.deg - h!) * PX }}>
          <span className={"w-px bg-[#e9e2c8] " + (m.label ? "h-2.5 opacity-90" : "h-1.5 opacity-50")} />
          {m.label ? <span className={/^[NSEW]/.test(m.label) ? "font-bold" : "opacity-70"}>{m.label}</span> : null}
        </span>
      ))}
      <span className="absolute top-0 left-1/2 h-3.5 w-0.5 -translate-x-1/2 bg-[#ffb43a]" />
    </div>
  );
}

/** The tilt camera's tracks: a trail of prints across the bottom of the screen, heading off to one side, popping in one by one. */
function TrackTrail({ plan, side }: { plan: Trail; side: number }) {
  const n = 7;
  const px = plan.pattern === "line" ? 96 : plan.pattern === "steps" ? 74 : 80;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-label="Tracks">
      {Array.from({ length: n }, (_, i) => {
        const k = i / (n - 1);
        // From near you (bottom middle) off toward the side and into the distance.
        const x = 50 + side * (k * 42) + (plan.pattern === "steps" ? (i % 2 ? 1 : -1) * 3 * (1 - k * 0.6) : plan.pattern === "line" ? 0 : Math.sin(i * 2.3) * 5);
        const y = 92 - k * 30;
        const scale = 1 - k * 0.55;
        const flip = plan.pattern === "steps" && i % 2 === 0;
        const turn = Math.atan2(side * 42, 30 * 0.6) * (180 / Math.PI) * (plan.pattern === "scatter" || plan.pattern === "spots" ? 0 : 1) + (plan.pattern === "scatter" || plan.pattern === "spots" ? i * 73 : 0);
        const name = plan.prints[i % plan.prints.length]!;
        return (
          <img
            key={i}
            src={printUrl(name)}
            alt=""
            className="absolute opacity-0"
            style={{
              left: `${x}%`,
              top: `${y}%`,
              width: px * scale,
              height: px * scale,
              transform: `translate(-50%, -50%) perspective(500px) rotateX(38deg) rotate(${turn}deg) scaleX(${flip ? -1 : 1})`,
              animation: `track-in 0.25s ease-out ${i * 0.26}s forwards`,
              filter: "brightness(0.95) contrast(1.15) drop-shadow(0 1px 1px rgba(0,0,0,0.5))",
            }}
          />
        );
      })}
    </div>
  );
}

/** The trail cam you're looking through: the painted olive housing (public/hunt-ui/viewfinder-frame) stretched
 * round the picture, its screws in the corners. */
function TrailCamHousing() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 70px rgba(0,0,0,.5)" }} />
      <div
        className="absolute inset-0"
        style={{
          borderStyle: "solid",
          borderWidth: "40px 42px 42px",
          borderImageSource: "url(/hunt-ui/viewfinder-frame.webp)",
          borderImageSlice: "130 140 130 140",
          borderImageRepeat: "stretch",
        }}
      />
      {/* Corner marks of the viewfinder. */}
      {(["top-[22%] left-[14%] border-t-2 border-l-2", "top-[22%] right-[14%] border-t-2 border-r-2", "bottom-[34%] left-[14%] border-b-2 border-l-2", "right-[14%] bottom-[34%] border-b-2 border-r-2"] as const).map((c) => (
        <span key={c} className={"absolute size-6 border-[#e9e2c8]/70 " + c} />
      ))}
    </div>
  );
}

/** How sharp the picture is right now: three bars on the housing (soft, fair, sharp). */
function ClarityGauge({ value }: { value: number }) {
  const word = ["soft", "fair", "sharp"][value]!;
  return (
    <p className="flex w-20 flex-col items-start gap-1 font-mono text-[10px] text-[#e9e2c8]" role="meter" aria-label={`Picture: ${word}`} aria-valuemin={0} aria-valuemax={2} aria-valuenow={value}>
      <span className="flex items-end gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="block w-2.5 rounded-sm" style={{ height: 6 + i * 4, background: i <= value ? (value === 2 ? "#9fd08a" : value === 1 ? "#ffb43a" : "#d9765f") : "#2c2b1d" }} />
        ))}
      </span>
      <span className="tracking-wide uppercase opacity-75">{word}</span>
    </p>
  );
}
