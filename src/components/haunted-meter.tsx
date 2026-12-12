// A ghost town after dark in Cryptid Hunt: the EMF meter. Bars climb as you walk toward whatever's
// haunting the place tonight, and at five you can take a spirit photo.
import { useEffect, useRef, useState } from "react";
import { Camera, Ghost } from "lucide-react";
import type { Creature, HuntSpot } from "@/lib/cryptids";

/** How far the meter picks up a haunted town (feet): half a mile, a mile with your own EMF meter. */
export const HAUNT_RANGE_FEET = 2640;

/** 0–5 bars for how far the ghost is (no ghost: static, 0–1). */
export function emfLevel(feet: number | null, jitter: number) {
  if (feet == null) return jitter > 0.8 ? 1 : 0;
  const base = feet <= 60 ? 5 : feet <= 200 ? 4 : feet <= 500 ? 3 : feet <= 1000 ? 2 : 1;
  // A flicker: one bar up or down now and then, never to 5 from far off.
  const wobble = jitter > 0.85 ? 1 : jitter < 0.12 ? -1 : 0;
  return Math.max(base === 5 ? 5 : 0, Math.min(base === 5 ? 5 : 4, base + wobble));
}

const BAR_COLORS = ["#4fae7a", "#9cc35a", "#e0c040", "#e88a3c", "#e8505f"];
const WORDS = ["Quiet", "A faint reading", "Something's here somewhere", "Getting stronger", "Very close", "It's right here"];

export function HauntedMeter({
  town,
  ghostFeet,
  ghost,
  range,
}: {
  /** The haunted ghost town you're in or near. */
  town: HuntSpot;
  /** How far the ghost is, if one is here tonight. */
  ghostFeet: number | null;
  ghost: Creature | null;
  range: number;
}) {
  const [jitter, setJitter] = useState(0.5);
  useEffect(() => {
    const id = window.setInterval(() => setJitter(Math.random()), 700);
    return () => window.clearInterval(id);
  }, []);
  const level = emfLevel(ghostFeet != null && ghostFeet <= range ? ghostFeet : null, jitter);
  const buzzed = useRef(false);
  useEffect(() => {
    if (level === 5 && !buzzed.current) {
      buzzed.current = true;
      try {
        navigator.vibrate?.([80, 60, 80, 60, 200]);
      } catch {
        /* no buzz on this phone */
      }
    }
    if (level < 4) buzzed.current = false;
  }, [level]);

  return (
    <div data-testid="emf-meter" aria-label="EMF meter" className="mt-3 rounded-xl border border-line bg-elevated p-2">
      <div className="flex items-center gap-2">
        <Ghost className="size-4 text-muted" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium">Haunted tonight:</span> {town[2]}
        </p>
      </div>
      <div className="mt-2 flex items-end gap-1" role="meter" aria-valuemin={0} aria-valuemax={5} aria-valuenow={level} aria-label={`EMF ${level} of 5`}>
        {BAR_COLORS.map((c, i) => (
          <span
            key={c}
            className="flex-1 rounded-sm transition-colors"
            style={{ height: 10 + i * 5, background: i < level ? c : "var(--color-line, #ccc)", boxShadow: i < level && level === 5 ? `0 0 8px ${c}` : undefined }}
          />
        ))}
        <span className="ml-2 w-6 text-right font-mono text-sm font-bold">{level}</span>
      </div>
      <p className="mt-1 text-xs text-muted">{WORDS[level]}</p>
      {level === 5 && ghost ? <SpiritPhoto town={town[2]} ghost={ghost} /> : null}
    </div>
  );
}

/** A photo from your camera with a figure in it that wasn't there. Kept on the phone (download or share). */
function SpiritPhoto({ town, ghost }: { town: string; ghost: Creature }) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function take(file: File) {
    setBusy(true);
    try {
      const img = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext("2d")!;
      g.drawImage(img, 0, 0, w, h);
      drawSpirit(g, w, h, ghost.color ?? "#cfe6ff");
      // Grain and a cold cast, like an old film camera.
      g.globalCompositeOperation = "overlay";
      g.fillStyle = "rgba(120,150,200,0.18)";
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "source-over";
      for (let i = 0; i < (w * h) / 400; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
      }
      const stamp = `${town} · ${new Date().toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
      g.font = `${Math.round(h / 40)}px ui-monospace, monospace`;
      g.fillStyle = "rgba(255,170,60,0.9)";
      g.fillText(stamp, Math.round(w / 40), h - Math.round(h / 40));
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.88));
      if (blob) setUrl(URL.createObjectURL(blob));
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!url) return;
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], `spirit-photo-${town.replace(/\W+/g, "-").toLowerCase()}.jpg`, { type: "image/jpeg" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `Spirit photo, ${town}` }).catch(() => undefined);
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
  }

  return (
    <div className="mt-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="spirit-photo-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void take(f);
          e.target.value = "";
        }}
      />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-accent text-sm font-medium text-accent">
        <Camera className="size-4" /> {busy ? "Developing…" : url ? "Take another spirit photo" : "Take a spirit photo"}
      </button>
      {url ? (
        <div className="mt-2">
          <img src={url} alt={`Spirit photo at ${town}`} data-testid="spirit-photo" className="max-h-44 w-full rounded-lg object-cover" />
          <button type="button" onClick={() => void share()} className="mt-2 h-9 w-full rounded-full border border-line text-sm">
            Save or share
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** A faint standing figure, off to one side, blurred and glowing in the creature's color. */
function drawSpirit(g: CanvasRenderingContext2D, w: number, h: number, color: string) {
  const x = w * (0.62 + Math.random() * 0.2);
  const y = h * 0.62;
  const s = h / 3.2;
  g.save();
  g.filter = `blur(${Math.round(s / 14)}px)`;
  g.globalAlpha = 0.42;
  const glow = g.createRadialGradient(x, y - s * 0.3, 0, x, y - s * 0.3, s * 0.9);
  glow.addColorStop(0, color);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(x - s, y - s * 1.3, s * 2, s * 2);
  g.globalAlpha = 0.5;
  g.fillStyle = "rgba(235,245,255,0.9)";
  // Head, then a body that fades out toward the ground.
  g.beginPath();
  g.ellipse(x, y - s * 0.78, s * 0.11, s * 0.14, 0, 0, Math.PI * 2);
  g.fill();
  const body = g.createLinearGradient(x, y - s * 0.62, x, y + s * 0.3);
  body.addColorStop(0, "rgba(235,245,255,0.85)");
  body.addColorStop(1, "rgba(235,245,255,0)");
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(x - s * 0.12, y - s * 0.62);
  g.quadraticCurveTo(x - s * 0.3, y - s * 0.1, x - s * 0.22, y + s * 0.3);
  g.lineTo(x + s * 0.22, y + s * 0.3);
  g.quadraticCurveTo(x + s * 0.3, y - s * 0.1, x + s * 0.12, y - s * 0.62);
  g.closePath();
  g.fill();
  g.restore();
}
