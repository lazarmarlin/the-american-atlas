// Time capsules and geo-drops in a chat (src/lib/capsules.ts): a sealed envelope that opens when
// its time comes, or when you're standing where it was left. The maker is in the + menu.
import { useEffect, useState } from "react";
import { Clock, Lock, MapPin, Navigation } from "lucide-react";
import { LetterCard } from "@/components/chat-letter";
import { CAPSULE_MAX, openCapsule, readCapsule, unlockWords } from "@/lib/capsules";

// ---------------------------------------------------------------- words already opened (this phone)

const STORE = "atlas-capsules";
type Kept = Record<string, { w: string; t: number }>;
const loadKept = (): Kept => {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}") as Kept;
  } catch {
    return {};
  }
};
export function keepCapsuleWords(id: string, words: string) {
  try {
    const kept = loadKept();
    kept[id] = { w: words, t: Date.now() };
    const ids = Object.keys(kept);
    if (ids.length > 800) for (const old of ids.sort((a, b) => kept[a].t - kept[b].t).slice(0, ids.length - 800)) delete kept[old];
    localStorage.setItem(STORE, JSON.stringify(kept));
  } catch {
    /* storage full or blocked: it's asked for again next time */
  }
}
const keptWords = (id: string) => loadKept()[id]?.w ?? null;

// ---------------------------------------------------------------- the card

function untilText(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d >= 365) return `${Math.floor(d / 365)} yr ${Math.floor((d % 365) / 30)} mo`;
  if (d >= 2) return `${d} days`;
  if (d === 1) return `1 day ${h} hr`;
  if (h >= 1) return `${h} hr ${m} min`;
  if (m >= 1) return `${m} min`;
  return `${s} sec`;
}

const awayText = (meters: number) => (meters < 1609 ? `${Math.round(meters * 3.281).toLocaleString()} ft` : `${(meters / 1609.34).toFixed(meters < 16093 ? 1 : 0)} mi`);

export default function ChatCapsuleCard({ body, mine }: { body: string; mine: boolean }) {
  const tag = readCapsule(body);
  const [words, setWords] = useState<string | null>(() => (tag ? keptWords(tag.id) : null));
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const due = tag?.k === "time" && (tag.u ?? 0) <= now;

  // The countdown ticks (each second in the last hour, else each minute).
  useEffect(() => {
    if (!tag || tag.k !== "time" || words) return;
    const left = (tag.u ?? 0) - Date.now();
    if (left <= 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), left < 3600_000 ? 1000 : 30_000);
    return () => window.clearInterval(timer);
  }, [tag?.id, tag?.k, tag?.u, words, now < (tag?.u ?? 0) - 3600_000]);

  // Your own: your words are yours to see straight away (from the server if this phone lost them).
  useEffect(() => {
    if (!tag || words || !mine) return;
    void open(false);
  }, [tag?.id, mine]);

  if (!tag) return <p className="break-words">{body.split("\n")[0]}</p>;
  if (tag.k === "letter")
    return (
      <LetterCard
        tag={tag}
        mine={mine}
        words={words}
        onOpened={(text) => {
          keepCapsuleWords(tag.id, text);
          setWords(text);
        }}
      />
    );

  async function open(here: boolean) {
    if (!tag || busy) return;
    setBusy(true);
    setNote(null);
    try {
      let at: { lat: number; lon: number } | null = null;
      if (here) {
        // A fresh fix, not a remembered one: you may have just walked up.
        const { readDeviceLocation, readExactLocation } = await import("@/lib/nearby");
        const fix = await readExactLocation().catch(() => readDeviceLocation());
        at = { lat: fix.lat, lon: fix.lon };
      }
      const result = await openCapsule({ data: { id: tag.id, ...(at ?? {}) } });
      if (!result.open) {
        if (result.reason === "time") setNote(`Opens in ${untilText(result.unlockAt - Date.now())}.`);
        else setNote(result.meters === null ? "Couldn't tell where you are." : `You're ${awayText(result.meters)} away. Get within ${awayText(result.radius)}.`);
        return;
      }
      const text = await unlockWords(tag.c, result.key);
      keepCapsuleWords(tag.id, text);
      setFresh(!mine);
      setWords(text);
      if (!mine && tag.k === "place") window.dispatchEvent(new Event("atlas-capsule-opened"));
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setNote(/denied|blocked|permission/i.test(message) ? "Location is off for this app." : message && message.length < 80 ? message : "Couldn't open it just now.");
    } finally {
      setBusy(false);
    }
  }

  const place = tag.k === "place";
  const sealedFor = mine && (place || !due);
  return (
    <div className="min-w-56 py-0.5" data-testid="capsule-card" data-state={words && !sealedFor ? "open" : "sealed"}>
      <div className="flex items-center gap-2">
        <span className={`relative grid size-9 shrink-0 place-items-center rounded-full ${words && !sealedFor ? "bg-[#b9863c]/15 text-[#b9863c]" : "bg-[#9b2f2f] text-[#f4e3c8] shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]"}`}>
          {place ? <MapPin className="size-4" aria-hidden /> : words && !sealedFor ? <Clock className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold leading-tight">{place ? "Geo-drop" : "Time capsule"}</span>
          <span className="block truncate text-xs opacity-75">
            {place
              ? `At ${tag.n || "a spot on the map"}`
              : due
                ? `Opened ${new Date(tag.u ?? 0).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
                : `Opens in ${untilText((tag.u ?? 0) - now)}`}
          </span>
        </span>
      </div>
      {words ? (
        <div className={`mt-2 rounded-lg border border-dashed px-3 py-2 ${sealedFor ? "border-current/25 opacity-70" : "border-[#b9863c]/50"} ${fresh ? "animate-[capsule-open_700ms_ease-out]" : ""}`}>
          <p className="break-words whitespace-pre-line font-serif text-[15px] leading-relaxed" data-testid="capsule-words">
            {words}
          </p>
          {sealedFor ? <p className="mt-1 text-[11px] opacity-75">{place ? "Sealed for them until they're there." : "Sealed for them until then."}</p> : null}
        </div>
      ) : mine ? null : place ? (
        <button type="button" disabled={busy} onClick={() => void open(true)} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full border border-current/30 px-3 text-sm font-medium active:opacity-70 disabled:opacity-50">
          <Navigation className="size-3.5" aria-hidden /> {busy ? "Checking where you are…" : "I'm here, open it"}
        </button>
      ) : due ? (
        <button type="button" disabled={busy} onClick={() => void open(false)} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#9b2f2f] px-4 text-sm font-medium text-[#f4e3c8] active:opacity-80 disabled:opacity-50">
          {busy ? "Opening…" : "Break the seal"}
        </button>
      ) : (
        <p className="mt-2 text-xs opacity-75">Sealed. {new Date(tag.u ?? 0).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
      )}
      {note ? (
        <p className="mt-1.5 text-xs opacity-80" role="status">
          {note}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- making one

export type CapsuleDraft =
  | { kind: "time"; words: string; unlockAt: number }
  | { kind: "place"; words: string; lat: number; lon: number; radius: number; place: string };

const presets: [string, () => number][] = [
  ["Tomorrow morning", () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d.getTime();
  }],
  ["In a week", () => Date.now() + 7 * 86400_000],
  ["In a month", () => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.getTime();
  }],
  ["In a year", () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.getTime();
  }],
];
const radii: [string, number][] = [
  ["Right here", 60],
  ["Nearby", 250],
  ["Around town", 1500],
];

const localInput = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function CapsuleMaker({ onSend, start = "time" }: { onSend: (draft: CapsuleDraft) => void; start?: "time" | "place" }) {
  const [kind, setKind] = useState<"time" | "place">(start);
  const [words, setWords] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [spot, setSpot] = useState<{ lat: number; lon: number } | null>(null);
  const [placeName, setPlaceName] = useState("");
  const [radius, setRadius] = useState(250);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function here() {
    setLocating(true);
    setNote(null);
    try {
      const { readDeviceLocation } = await import("@/lib/nearby");
      const fix = await readDeviceLocation();
      setSpot({ lat: fix.lat, lon: fix.lon });
    } catch {
      setNote("Couldn't find where you are. Is location on?");
    } finally {
      setLocating(false);
    }
  }

  const text = words.trim();
  const ready = text && (kind === "time" ? at !== null && at > Date.now() : spot !== null);
  return (
    <div>
      <div className="grid grid-cols-2 gap-1 rounded-full border border-line p-1" role="tablist">
        {(["time", "place"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`h-9 rounded-full text-sm font-medium ${kind === k ? "bg-ink text-bg" : "text-muted"}`}>
            {k === "time" ? "Time capsule" : "Geo-drop"}
          </button>
        ))}
      </div>
      <textarea
        autoFocus
        value={words}
        onChange={(event) => setWords(event.target.value.slice(0, CAPSULE_MAX))}
        placeholder={kind === "time" ? "Write something for later" : "Write something to find there"}
        rows={4}
        className="mt-3 w-full resize-none rounded-lg border border-line bg-bg px-3 py-2 font-serif text-lg leading-snug outline-none placeholder:text-faint"
      />
      <p className="text-right text-[11px] text-faint">{CAPSULE_MAX - words.length}</p>
      {kind === "time" ? (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {presets.map(([label, when]) => (
              <button key={label} type="button" onClick={() => setAt(when())} className="h-9 shrink-0 rounded-full border border-line px-3 text-sm text-muted active:bg-elevated">
                {label}
              </button>
            ))}
          </div>
          <label className="mt-2 block text-xs text-muted">
            Opens
            <input
              type="datetime-local"
              aria-label="Opens"
              value={at ? localInput(at) : ""}
              min={localInput(Date.now() + 60_000)}
              onChange={(event) => setAt(event.target.value ? new Date(event.target.value).getTime() : null)}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none"
            />
          </label>
        </>
      ) : (
        <>
          <button type="button" onClick={() => void here()} disabled={locating} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm font-medium active:bg-elevated disabled:opacity-60">
            <Navigation className="size-4" aria-hidden />
            {locating ? "Finding you…" : spot ? `Left here (${spot.lat.toFixed(4)}, ${spot.lon.toFixed(4)})` : "Leave it where I am"}
          </button>
          <input value={placeName} onChange={(event) => setPlaceName(event.target.value.slice(0, 60))} placeholder="Name the spot (they'll see this)" className="mt-2 h-11 w-full rounded-lg border border-line bg-bg px-3 text-base outline-none placeholder:text-faint" />
          <div className="mt-2 flex gap-2">
            {radii.map(([label, m]) => (
              <button key={label} type="button" aria-pressed={radius === m} onClick={() => setRadius(m)} className={`h-9 flex-1 rounded-full border text-sm ${radius === m ? "border-ink bg-ink text-bg" : "border-line text-muted"}`}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
      <button
        type="button"
        disabled={!ready}
        onClick={() => {
          if (!ready) return;
          if (kind === "time" && at) onSend({ kind, words: text, unlockAt: at });
          else if (spot) onSend({ kind: "place", words: text, lat: spot.lat, lon: spot.lon, radius, place: placeName.trim() });
        }}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#9b2f2f] text-base font-medium text-[#f4e3c8] disabled:opacity-40"
      >
        <Lock className="size-4" aria-hidden /> Seal and send
      </button>
      <p className="mt-2 text-center text-xs text-faint">{kind === "time" ? "Their app can't open it before then." : "It opens only when they're standing there."}</p>
    </div>
  );
}
