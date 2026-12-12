// Then and now: an old photo of an explorer place, and yours from the same spot, with a slider between them.
// Old photos come from the Library of Congress and Wikimedia Commons (then-now.ts); yours stays on this phone.
import { useEffect, useRef, useState } from "react";
import { Camera, History } from "lucide-react";
import type { OldPhoto } from "@/lib/then-now";
import { kvStore } from "@/lib/idb-kv";

const store = kvStore("atlas-then-now");
type Kept = { blob: Blob; at: number };

export function ThenNow({ placeId, name }: { placeId: string; name: string }) {
  const [photos, setPhotos] = useState<OldPhoto[] | null | undefined>(undefined);
  const [pick, setPick] = useState(0);
  const [mine, setMine] = useState<string | null>(null);
  const [split, setSplit] = useState(50);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    setPhotos(undefined);
    setPick(0);
    void (async () => {
      try {
        const { oldPhotos } = await import("@/lib/then-now");
        const res = await oldPhotos({ data: { placeId } });
        if (live) setPhotos(res.photos);
      } catch {
        if (live) setPhotos(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [placeId]);

  useEffect(() => {
    let live = true;
    let url: string | null = null;
    setMine(null);
    void store
      .get<Kept>(placeId)
      .then((kept) => {
        if (!live || !kept?.blob) return;
        url = URL.createObjectURL(kept.blob);
        setMine(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [placeId]);

  async function keep(file: File) {
    // Down to about 1600 px, so a few dozen places don't fill the phone.
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    if (!blob) return;
    await store.put(placeId, { blob, at: Date.now() } satisfies Kept).catch(() => undefined);
    setMine((cur) => {
      if (cur) URL.revokeObjectURL(cur);
      return URL.createObjectURL(blob);
    });
    setSplit(50);
  }

  async function forget() {
    await store.drop([placeId]).catch(() => undefined);
    setMine((cur) => {
      if (cur) URL.revokeObjectURL(cur);
      return null;
    });
  }

  if (photos === undefined) return null;
  if (!photos?.length) return null;
  const old = photos[Math.min(pick, photos.length - 1)]!;

  return (
    <div className="mt-3" data-testid="then-now">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <History className="size-4 text-muted" aria-hidden /> Then and now
      </p>
      {photos.length > 1 ? (
        <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Old photos">
          {photos.map((p, i) => (
            <button
              key={p.src}
              type="button"
              aria-label={`Old photo${p.year ? `, ${p.year}` : ""}`}
              aria-pressed={i === pick}
              onClick={() => setPick(i)}
              className={"relative size-14 shrink-0 overflow-hidden rounded-md border-2 " + (i === pick ? "border-accent" : "border-transparent")}
            >
              <OldImg photo={p} className="size-full object-cover sepia-[.3]" />
              {p.year ? <span className="absolute inset-x-0 bottom-0 bg-black/55 text-[10px] text-white">{p.year}</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {mine ? (
        <div className="mt-1.5">
          <div className="relative aspect-[4/3] w-full touch-pan-y overflow-hidden rounded-lg bg-black" data-testid="then-now-compare">
            <img src={mine} alt={`${name} now (your photo)`} className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <OldImg photo={old} className="size-full object-cover" alt={`${name}${old.year ? ` in ${old.year}` : ""}`} />
            </div>
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${split}%` }} />
            <span className="absolute top-1.5 left-1.5 rounded bg-black/60 px-1.5 text-xs text-white">{old.year ?? "Then"}</span>
            <span className="absolute top-1.5 right-1.5 rounded bg-black/60 px-1.5 text-xs text-white">Now</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
            aria-label="Slide between then and now"
            className="mt-2 w-full accent-[var(--color-accent)]"
          />
        </div>
      ) : (
        <div className="mt-1.5 overflow-hidden rounded-lg bg-black">
          <OldImg photo={old} className="max-h-64 w-full object-contain" alt={`${name}${old.year ? ` in ${old.year}` : ""}`} />
        </div>
      )}
      <p className="mt-1 text-xs leading-snug text-muted">
        {old.year ? `${old.year} · ` : ""}
        <a href={old.link} target="_blank" rel="noreferrer" className="underline">
          {old.credit}
        </a>
      </p>

      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="then-now-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void keep(f);
          e.target.value = "";
        }}
      />
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => input.current?.click()} className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-line text-sm">
          <Camera className="size-4" /> {mine ? "Retake mine" : "Take yours from the same spot"}
        </button>
        {mine ? (
          <button type="button" onClick={() => void forget()} className="h-9 rounded-full border border-line px-3 text-sm">
            Remove mine
          </button>
        ) : null}
      </div>
      {!mine ? <p className="mt-1 text-xs text-muted">Stand where the old photographer stood: line up the hills, the road or a corner that's still there.</p> : null}
    </div>
  );
}

/** An old photo, falling back to its small copy if the big one won't load. */
function OldImg({ photo, className, alt = "" }: { photo: OldPhoto; className: string; alt?: string }) {
  const [src, setSrc] = useState(photo.src);
  useEffect(() => setSrc(photo.src), [photo.src]);
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" className={className} onError={() => photo.thumb && src !== photo.thumb && setSrc(photo.thumb)} />;
}
