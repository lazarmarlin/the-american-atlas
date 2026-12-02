/**
 * Your pet, out in the world: in real AR where the phone can (the Android app with ARCore: it
 * stands on the ground and you can walk around it), else over the camera (drag it where you like),
 * else over a field if there's no camera. Snap a picture together and share it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Move, X } from "lucide-react";
import { RealAr, realArAvailable, trackingNote } from "@/lib/real-ar";
import { allowCamera } from "@/lib/mic";
import { GLYPH_NAMES } from "@/lib/glyph-names";
import { ACCESSORIES, breedOf, coatFilter, petGlyph, PETS, type Pet } from "@/lib/station";

const PAGE_BG = "#121410";
/** The picture's height over the pet's shoulder height (the head sits above the shoulders). */
const HEAD_ROOM = 1.2;

/**
 * The pet as a transparent PNG: its picture in its coat, and its accessory. With `trim`, cut down
 * to just the animal (no empty square around it): real AR sizes the whole picture to the pet's
 * height, so a long, low dog in a square used to come out a fraction of its size.
 */
async function petPng(pet: Pick<Pet, "species" | "breed" | "coat" | "accessory">, size = 512, trim = false): Promise<string> {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d")!;
  g.filter = coatFilter(pet.coat);
  const name = petGlyph(pet.species, pet.breed);
  let drawn = false;
  if (GLYPH_NAMES.has(name)) {
    const img = new Image();
    img.src = `/hunt-glyphs/${name}.webp`;
    try {
      await img.decode();
      const s = Math.min(size / img.naturalWidth, size / img.naturalHeight) * 0.92;
      const w = img.naturalWidth * s;
      const h = img.naturalHeight * s;
      g.drawImage(img, (size - w) / 2, size - h, w, h);
      drawn = true;
    } catch {
      /* the emoji, then */
    }
  }
  if (!drawn) {
    g.font = `${Math.round(size * 0.78)}px "Apple Color Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "bottom";
    g.fillText(breedOf(pet.species, pet.breed)?.emoji ?? PETS[pet.species]?.emoji ?? "🐾", size / 2, size * 0.98);
  }
  g.filter = "none";
  const acc = ACCESSORIES.find((a) => a.id === pet.accessory)?.emoji;
  if (acc) {
    g.font = `${Math.round(size * 0.24)}px "Apple Color Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(acc, size * 0.72, size * 0.3);
  }
  return trim ? trimmed(c) : c.toDataURL("image/png");
}

/** The canvas cut down to what's drawn on it (a few pixels to spare). */
function trimmed(c: HTMLCanvasElement): string {
  const g = c.getContext("2d")!;
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  let top = height, left = width, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 12) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return c.toDataURL("image/png");
  const pad = 2;
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  right = Math.min(width - 1, right + pad);
  bottom = Math.min(height - 1, bottom + pad);
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext("2d")!.drawImage(c, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

async function share(pet: Pet, dataUrl: string, setNote: (s: string) => void) {
  try {
    const { sharePhoto } = await import("@/lib/share-file");
    const how = await sharePhoto(`${pet.name}.jpg`, dataUrl, pet.name);
    if (how === "saved") setNote("Saved.");
  } catch {
    setNote("Couldn't share it.");
  }
}

export function PetAr({ pet, onClose }: { pet: Pet; onClose: () => void }) {
  const [mode, setMode] = useState<"ar" | "camera" | null>(null);
  useEffect(() => {
    let live = true;
    void realArAvailable().then((ok) => live && setMode(ok ? "ar" : "camera"));
    return () => {
      live = false;
    };
  }, []);
  const fallback = useCallback(() => setMode("camera"), []);
  if (mode === null) return createPortal(<div role="dialog" aria-label={`${pet.name} in AR`} className="fixed inset-0 z-[90] bg-black" />, document.body);
  return mode === "ar" ? <RealPet pet={pet} onClose={onClose} onFallback={fallback} /> : <CameraPet pet={pet} onClose={onClose} />;
}

/** Real AR: on the ground, where you point. */
function RealPet({ pet, onClose, onFallback }: { pet: Pet; onClose: () => void; onFallback: () => void }) {
  const [floor, setFloor] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const placing = useRef(false);
  // The AR session starts once, for this pet, and runs until you close it. (It used to restart
  // whenever the Station screen behind it redrew, which it does often: pet moods, the room, the
  // wallet. Every restart stopped the camera and started it again: a flash, and never any ground.)
  const petRef = useRef(pet);
  const fallbackRef = useRef(onFallback);
  fallbackRef.current = onFallback;
  useEffect(() => {
    const pet = petRef.current;
    const onFallback = () => fallbackRef.current();
    let live = true;
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    void (async () => {
      try {
        await allowCamera();
        const image = await petPng(pet, 512, true);
        handles.push(RealAr.addListener("floor", (e) => setFloor(e.found)));
        handles.push(RealAr.addListener("tracking", (e) => setLost(trackingNote(e.reason))));
        handles.push(RealAr.addListener("failed", () => live && onFallback()));
        // The heights in station.ts are to the shoulder; the picture goes to the top of the head.
        await RealAr.start({ image, tall: (breedOf(pet.species, pet.breed)?.tall ?? PETS[pet.species]?.tall ?? 0.4) * HEAD_ROOM, up: 0, restoreColor: PAGE_BG, fuzz: 0 });
        if (!live) {
          void RealAr.stop();
          return;
        }
        document.documentElement.classList.add("real-ar");
      } catch {
        if (live) onFallback();
      }
    })();
    return () => {
      live = false;
      document.documentElement.classList.remove("real-ar");
      handles.forEach((h) => void h.then((x) => x.remove()).catch(() => {}));
      void RealAr.stop().catch(() => {});
    };
  }, [pet.id]);
  // Once there's ground, set it down where you're pointing.
  useEffect(() => {
    if (!floor || placed) return;
    const t = window.setInterval(() => {
      if (placing.current) return;
      placing.current = true;
      void RealAr.place()
        .then((r) => r.placed && setPlaced(true))
        .catch(() => {})
        .finally(() => {
          placing.current = false;
        });
    }, 800);
    return () => window.clearInterval(t);
  }, [floor, placed]);
  return createPortal(
    <div role="dialog" aria-label={`${pet.name} in AR`} className="real-ar-layer fixed inset-0 z-[90] text-white select-none">
      <div className="safe-top flex items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 truncate rounded-full bg-black/55 px-3 py-1.5 text-sm">
          {lost ?? (placed ? `There's ${pet.name}! Walk around them.` : floor ? "Setting them down…" : "Point the camera at the ground")}
        </p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-black/55">
          <X className="size-5" />
        </button>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-6 pb-[calc(env(safe-area-inset-bottom)+28px)]">
        <button type="button" disabled={!floor} onClick={() => void RealAr.place().then((r) => r.placed && setPlaced(true))} className="flex h-12 items-center gap-2 rounded-full bg-black/55 px-4 text-sm disabled:opacity-50">
          <Move className="size-4" /> Here
        </button>
        <button
          type="button"
          aria-label="Snap a picture"
          disabled={!placed}
          onClick={() =>
            void RealAr.snap()
              .then((s) => share(pet, s.image, setNote))
              .catch(() => setNote("The camera jammed."))
          }
          className="grid size-[72px] place-items-center rounded-full border-4 border-white/90 disabled:opacity-50"
        >
          <Camera className="size-7" />
        </button>
      </div>
      {note ? <p className="absolute inset-x-0 bottom-32 text-center text-sm">{note}</p> : null}
    </div>,
    document.body,
  );
}

/** Over the camera (or a field, with no camera): drag them where you like. */
function CameraPet({ pet, onClose }: { pet: Pet; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [cam, setCam] = useState<boolean | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0.5, y: 0.78 });
  const [note, setNote] = useState<string | null>(null);
  const drag = useRef(false);
  useEffect(() => {
    void petPng(pet).then(setImg);
    // (Once a pet: not every time the screen behind redraws.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pet.id, pet.coat, pet.accessory]);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let live = true;
    void (async () => {
      try {
        await allowCamera();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setCam(true);
      } catch {
        if (live) setCam(false);
      }
    })();
    return () => {
      live = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const size = Math.round(Math.min(window.innerWidth, 480) * (0.35 + (breedOf(pet.species, pet.breed)?.tall ?? PETS[pet.species]?.tall ?? 0.4) * 0.6));
  async function snap() {
    if (!img) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    const v = video.current;
    if (cam && v && v.videoWidth) {
      const s = Math.max(W / v.videoWidth, H / v.videoHeight);
      g.drawImage(v, (W - v.videoWidth * s) / 2, (H - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
    } else {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, "#9cc3e0");
      grd.addColorStop(0.6, "#d8e6c8");
      grd.addColorStop(0.61, "#6f8f4a");
      grd.addColorStop(1, "#4d6a32");
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
    }
    const pic = new Image();
    pic.src = img;
    await pic.decode();
    g.drawImage(pic, pos.x * W - size / 2, pos.y * H - size, size, size);
    await share(pet, c.toDataURL("image/jpeg", 0.88), setNote);
  }
  return createPortal(
    <div
      role="dialog"
      aria-label={`${pet.name} in AR`}
      className="fixed inset-0 z-[90] touch-none overflow-hidden bg-black text-white select-none"
      onPointerMove={(e) => {
        if (!drag.current) return;
        setPos({ x: Math.min(0.95, Math.max(0.05, e.clientX / window.innerWidth)), y: Math.min(0.98, Math.max(0.3, (e.clientY + size / 2) / window.innerHeight)) });
      }}
      onPointerUp={() => (drag.current = false)}
    >
      <video ref={video} muted playsInline className={"absolute inset-0 h-full w-full object-cover " + (cam ? "" : "hidden")} />
      {cam === false ? <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,#9cc3e0,#d8e6c8 60%,#6f8f4a 61%,#4d6a32)" }} /> : null}
      {img ? (
        <img
          src={img}
          alt={pet.name}
          draggable={false}
          onPointerDown={() => (drag.current = true)}
          className="absolute animate-[pet-bob_2.4s_ease-in-out_infinite] cursor-grab"
          style={{ width: size, height: size, left: `calc(${pos.x * 100}% - ${size / 2}px)`, top: `calc(${pos.y * 100}% - ${size}px)` }}
        />
      ) : null}
      <div className="safe-top relative flex items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 truncate rounded-full bg-black/55 px-3 py-1.5 text-sm">{cam === false ? `${pet.name} in the field (no camera)` : `Drag ${pet.name} where you like`}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full bg-black/55">
          <X className="size-5" />
        </button>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex justify-center pb-[calc(env(safe-area-inset-bottom)+28px)]">
        <button type="button" aria-label="Snap a picture" onClick={() => void snap()} className="grid size-[72px] place-items-center rounded-full border-4 border-white/90 bg-black/30">
          <Camera className="size-7" />
        </button>
      </div>
      {note ? <p className="absolute inset-x-0 bottom-32 text-center text-sm">{note}</p> : null}
    </div>,
    document.body,
  );
}
