/**
 * Mark your home (the Yours tab and Settings → Atlas): where you are now, a pin on the map, or an
 * address. Only you see it; Cryptid Hunt reads it (your chest opens only at home).
 */
import { useEffect, useState } from "react";
import { Crosshair, House, Loader2, MapPin, Search } from "lucide-react";
import { useHome, loadHome } from "@/lib/home-store";
import { HOME_MOVE_DAYS } from "@/lib/home";
import { readExactLocation } from "@/lib/nearby";

type Found = { name: string; lat: number; lon: number };

const day = (t: number) => new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export function HomeCard({ onPickOnMap, className = "" }: { onPickOnMap?: () => void; className?: string }) {
  const home = useHome((s) => s.home);
  const show = useHome((s) => s.show);
  const setShow = useHome((s) => s.setShow);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  useEffect(() => {
    void loadHome();
  }, []);

  const save = async (spot: { lat: number; lon: number; accuracy?: number | null }, how: "here" | "map" | "address") => {
    setBusy(true);
    setNote(null);
    try {
      const { setHome } = await import("@/lib/home");
      useHome.getState().set(await setHome({ data: { lat: spot.lat, lon: spot.lon, accuracy: spot.accuracy ?? null, how } }));
      setEditing(false);
      setSearching(false);
      setFound(null);
      setNote("Home is set. Only you can see it.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't save your home.");
    } finally {
      setBusy(false);
    }
  };
  const here = async () => {
    setBusy(true);
    setNote(null);
    try {
      const fix = await readExactLocation();
      await save({ lat: fix.lat, lon: fix.lon, accuracy: fix.feet / 3.28 }, "here");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't read your location.");
      setBusy(false);
    }
  };
  // Addresses are looked up from this phone (OpenStreetMap), so the address itself never reaches our server.
  const lookUp = async () => {
    const text = q.trim();
    if (text.length < 4) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=us&limit=5&q=${encodeURIComponent(text)}`, { headers: { Accept: "application/json" } });
      const rows = res.ok ? ((await res.json()) as { display_name: string; lat: string; lon: string }[]) : [];
      setFound(rows.map((r) => ({ name: r.display_name.replace(/, United States$/, ""), lat: Number(r.lat), lon: Number(r.lon) })));
    } catch {
      setNote("Couldn't look that up. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    setBusy(true);
    try {
      const { clearHome } = await import("@/lib/home");
      useHome.getState().set(await clearHome());
      setNote("Home cleared.");
    } finally {
      setBusy(false);
    }
  };

  const at = home?.at ?? null;
  const locked = (home?.moveAt ?? 0) > Date.now();
  const choosing = !at || editing;
  return (
    <section className={"rounded-card border border-line bg-surface p-3 " + className} aria-label="Your home">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-elevated">
          <House className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium">{at ? "Home" : "Mark your home"}</p>
          <p className="text-xs text-muted">
            {at
              ? `Set ${day(at.setAt)} · ${at.how === "here" ? "where you were" : at.how === "address" ? "from an address" : "a pin on the map"}. Only you can see it.`
              : "Only you can see it. In Cryptid Hunt, your chest opens only at home."}
          </p>
        </div>
      </div>
      {choosing ? (
        locked && at ? (
          <p className="mt-3 text-xs text-muted">Home can move once every {HOME_MOVE_DAYS} days. Next: {day(home!.moveAt)}.</p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button type="button" disabled={busy} onClick={() => void here()} className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-line px-1 text-xs disabled:opacity-50">
                <Crosshair className="size-4" aria-hidden />
                I'm home now
              </button>
              <button type="button" disabled={busy || !onPickOnMap} onClick={onPickOnMap} className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-line px-1 text-xs disabled:opacity-50">
                <MapPin className="size-4" aria-hidden />
                Pick on the map
              </button>
              <button type="button" disabled={busy} onClick={() => setSearching((v) => !v)} aria-pressed={searching} className={"flex h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 text-xs disabled:opacity-50 " + (searching ? "border-ink bg-elevated" : "border-line")}>
                <Search className="size-4" aria-hidden />
                An address
              </button>
            </div>
            {searching ? (
              <form
                className="mt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void lookUp();
                }}
              >
                <div className="flex gap-2">
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Street, town, state" autoComplete="street-address" className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-base outline-none" />
                  <button type="submit" disabled={busy || q.trim().length < 4} className="h-11 shrink-0 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink disabled:opacity-50">
                    Find
                  </button>
                </div>
                {found && !found.length ? <p className="mt-2 text-xs text-muted">Nothing found. Try adding the town and state.</p> : null}
                {found?.length ? (
                  <ul className="mt-2 grid gap-1">
                    {found.map((f) => (
                      <li key={`${f.lat},${f.lon}`}>
                        <button type="button" disabled={busy} onClick={() => void save(f, "address")} className="w-full rounded-lg border border-line px-3 py-2 text-left text-sm disabled:opacity-50">
                          {f.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </form>
            ) : null}
            {at ? (
              <button type="button" onClick={() => setEditing(false)} className="mt-2 h-9 w-full text-sm text-muted">
                Keep it where it is
              </button>
            ) : null}
          </>
        )
      ) : null}
      {at && !editing ? (
        <div className="mt-3 grid gap-2">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Show it on my map</span>
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setEditing(true)} className="h-10 min-w-0 flex-1 rounded-lg border border-line text-sm disabled:opacity-50">
              {locked ? `Move (from ${day(home!.moveAt)})` : "Move it"}
            </button>
            <button type="button" disabled={busy} onClick={() => void clear()} className="h-10 shrink-0 rounded-lg border border-line px-4 text-sm text-muted disabled:opacity-50">
              Clear
            </button>
          </div>
        </div>
      ) : null}
      {busy ? <Loader2 className="mt-2 size-4 animate-spin text-muted" aria-label="Working" /> : null}
      {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
    </section>
  );
}
